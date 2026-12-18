import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, pingDb, dbConfigured } from './db.js';
import {
  requireAuth, verifyGoogleCredential, setSessionCookie, clearSessionCookie, GOOGLE_CLIENT_ID,
} from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, '..', 'dist');

const num = (v) => (v === null || v === undefined ? undefined : Number(v));
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function bad(res, msg) {
  return res.status(400).json({ error: msg });
}

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Valida/normaliza um registro de entrega vindo do cliente. Lança Error com msg pt-BR. */
function parseRecord(r) {
  if (!r || typeof r !== 'object') throw new Error('Registro inválido.');
  if (!r.id || typeof r.id !== 'string' || r.id.length > 64) throw new Error('Registro sem id válido.');
  if (!DATE_RE.test(r.date || '')) throw new Error(`Data inválida no registro ${r.id}.`);
  if (r.platform !== 'imile' && r.platform !== 'jt') throw new Error(`Transportadora inválida no registro ${r.id}.`);
  for (const f of ['packages', 'pricePerPackage', 'packagesValue', 'grossEarning']) {
    if (!isNum(r[f]) || r[f] < 0) throw new Error(`Campo ${f} inválido no registro ${r.id}.`);
  }
  const opt = (f) => (r[f] === undefined || r[f] === null ? null : isNum(r[f]) && r[f] >= 0 ? r[f] : (() => { throw new Error(`Campo ${f} inválido no registro ${r.id}.`); })());
  // No backup antigo `bonus` é o VALOR em R$ (20/50/70), não 0/1. O valor
  // vai para bonus_valor; `bonus` no banco continua sendo a flag 0/1.
  const diff = Math.round((r.grossEarning - r.packagesValue) * 100) / 100;
  const bonusAmount = Math.max(
    opt('jtBonusAmount') ?? 0,
    isNum(r.bonus) && r.bonus > 1 ? r.bonus : 0,
    diff > 0 ? diff : 0,
  );
  return {
    id: r.id,
    date: r.date,
    platform: r.platform,
    packages: Math.round(r.packages),
    packagesOut: opt('packagesOut') === null ? null : Math.round(r.packagesOut),
    pricePerPackage: r.pricePerPackage,
    packagesValue: r.packagesValue,
    bonus: bonusAmount > 0 ? 1 : 0,
    jtBonusAmount: bonusAmount > 0 ? bonusAmount : null,
    grossEarning: r.grossEarning,
    km: opt('km'),
    fuelCost: opt('fuelCost'),
  };
}

function parseFuelFill(f) {
  if (!f || typeof f !== 'object') throw new Error('Abastecimento inválido.');
  if (!f.id || typeof f.id !== 'string' || f.id.length > 64) throw new Error('Abastecimento sem id válido.');
  if (!DATE_RE.test(f.date || '')) throw new Error(`Data inválida no abastecimento ${f.id}.`);
  for (const field of ['totalCost', 'pricePerLiter', 'liters']) {
    if (!isNum(f[field]) || f[field] < 0) throw new Error(`Campo ${field} inválido no abastecimento ${f.id}.`);
  }
  const opt = (field) => (f[field] === undefined || f[field] === null ? null : isNum(f[field]) && f[field] >= 0 ? f[field] : (() => { throw new Error(`Campo ${field} inválido no abastecimento ${f.id}.`); })());
  return {
    id: f.id,
    date: f.date,
    totalCost: f.totalCost,
    pricePerLiter: f.pricePerLiter,
    liters: f.liters,
    odometer: opt('odometer'),
    kmSinceLast: opt('kmSinceLast'),
  };
}

const rowToRecord = (row) => {
  // Registros importados antes da correção têm bonus=1 e bonus_valor NULL:
  // o valor do bônus é recuperável por bruto − valor dos pacotes.
  const diff = Math.round((num(row.bruto) - num(row.valor_pacotes)) * 100) / 100;
  const bonusAmount = Math.max(num(row.bonus_valor) ?? 0, diff > 0 ? diff : 0);
  return {
    id: row.id,
    date: row.data,
    platform: row.plataforma,
    packages: Number(row.pacotes),
    ...(row.pacotes_saidos !== null ? { packagesOut: Number(row.pacotes_saidos) } : {}),
    pricePerPackage: num(row.preco_pacote),
    packagesValue: num(row.valor_pacotes),
    bonus: bonusAmount,
    ...(bonusAmount > 0 ? { jtBonusAmount: bonusAmount } : {}),
    grossEarning: num(row.bruto),
    ...(row.km !== null ? { km: num(row.km) } : {}),
    ...(row.combustivel !== null ? { fuelCost: num(row.combustivel) } : {}),
  };
};

const rowToFuelFill = (row) => ({
  id: row.id,
  date: row.data,
  totalCost: num(row.valor_total),
  pricePerLiter: num(row.preco_litro),
  liters: num(row.litros),
  ...(row.odometro !== null ? { odometer: num(row.odometro) } : {}),
  ...(row.km_desde_ultimo !== null ? { kmSinceLast: num(row.km_desde_ultimo) } : {}),
});

const RECORD_UPSERT = `
  INSERT INTO registros
    (user_id, id, data, plataforma, pacotes, pacotes_saidos, preco_pacote,
     valor_pacotes, bonus, bonus_valor, bruto, km, combustivel)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
  ON CONFLICT (user_id, id) DO UPDATE SET
    data = EXCLUDED.data, plataforma = EXCLUDED.plataforma, pacotes = EXCLUDED.pacotes,
    pacotes_saidos = EXCLUDED.pacotes_saidos, preco_pacote = EXCLUDED.preco_pacote,
    valor_pacotes = EXCLUDED.valor_pacotes, bonus = EXCLUDED.bonus,
    bonus_valor = EXCLUDED.bonus_valor, bruto = EXCLUDED.bruto,
    km = EXCLUDED.km, combustivel = EXCLUDED.combustivel`;

const recordParams = (userId, r) => [
  userId, r.id, r.date, r.platform, r.packages, r.packagesOut, r.pricePerPackage,
  r.packagesValue, r.bonus, r.jtBonusAmount, r.grossEarning, r.km, r.fuelCost,
];

const FUEL_UPSERT = `
  INSERT INTO abastecimentos
    (user_id, id, data, valor_total, preco_litro, litros, odometro, km_desde_ultimo)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  ON CONFLICT (user_id, id) DO UPDATE SET
    data = EXCLUDED.data, valor_total = EXCLUDED.valor_total,
    preco_litro = EXCLUDED.preco_litro, litros = EXCLUDED.litros,
    odometro = EXCLUDED.odometro, km_desde_ultimo = EXCLUDED.km_desde_ultimo`;

const fuelParams = (userId, f) => [
  userId, f.id, f.date, f.totalCost, f.pricePerLiter, f.liters, f.odometer, f.kmSinceLast,
];

const DEFAULT_SETTINGS = { rates: { imile: 2.2, jt: 2.3 }, bonusAmount: 10, bonusMinPackagesOut: 120, sundayBonusAmount: 50 };

function wrap(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      if (err.code === 'DB_NOT_CONFIGURED') {
        return res.status(503).json({ error: 'Banco de dados não configurado no servidor.' });
      }
      console.error('[api]', req.method, req.path, err.code || err.message);
      return res.status(503).json({ error: 'Servidor/banco indisponível no momento. Tente de novo em instantes.' });
    }
  };
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' })); // backup importado pode ser grande
  // Dados nunca em cache (navegador/SW/proxy): lista velha depois de importar.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // ---- health (sem auth) ----
  app.get('/api/health', async (_req, res) => {
    res.json({
      ok: true,
      db: await pingDb(),
      googleLogin: Boolean(GOOGLE_CLIENT_ID),
      time: new Date().toISOString(),
    });
  });

  // ---- auth ----
  app.post('/api/auth/google', wrap(async (req, res) => {
    const g = await verifyGoogleCredential(req.body?.credential);
    await query(
      `INSERT INTO usuarios (google_sub, email, nome, foto_url) VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET google_sub = EXCLUDED.google_sub, nome = EXCLUDED.nome, foto_url = EXCLUDED.foto_url`,
      [g.sub, g.email, g.nome, g.foto],
    );
    const [user] = await query('SELECT id, email, nome FROM usuarios WHERE email = $1', [g.email]);
    setSessionCookie(req, res, user);
    res.json({ user: { id: user.id, email: user.email, nome: user.nome } });
  }));

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.status(204).end();
  });

  // ---- registros ----
  app.get('/api/records', requireAuth, wrap(async (req, res) => {
    const rows = await query(
      'SELECT * FROM registros WHERE user_id = $1 ORDER BY data, id', [req.user.id]);
    res.json(rows.map(rowToRecord));
  }));

  app.post('/api/records', requireAuth, wrap(async (req, res) => {
    let record;
    try { record = parseRecord(req.body); } catch (e) { return bad(res, e.message); }
    await query(RECORD_UPSERT, recordParams(req.user.id, record));
    res.status(201).json(record);
  }));

  app.put('/api/records/:id', requireAuth, wrap(async (req, res) => {
    let record;
    try { record = parseRecord({ ...req.body, id: req.params.id }); } catch (e) { return bad(res, e.message); }
    await query(RECORD_UPSERT, recordParams(req.user.id, record));
    res.json(record);
  }));

  app.delete('/api/records/:id', requireAuth, wrap(async (req, res) => {
    await query('DELETE FROM registros WHERE user_id = $1 AND id = $2', [req.user.id, req.params.id]);
    res.status(204).end();
  }));

  app.post('/api/records/import', requireAuth, wrap(async (req, res) => {
    const list = req.body?.records;
    if (!Array.isArray(list)) return bad(res, 'Esperado { records: [...] }.');
    let parsed;
    try { parsed = list.map(parseRecord); } catch (e) { return bad(res, e.message); }
    for (const r of parsed) await query(RECORD_UPSERT, recordParams(req.user.id, r));
    res.json({ imported: parsed.length });
  }));

  // ---- abastecimentos ----
  app.get('/api/fuel-fills', requireAuth, wrap(async (req, res) => {
    const rows = await query(
      'SELECT * FROM abastecimentos WHERE user_id = $1 ORDER BY data, id', [req.user.id]);
    res.json(rows.map(rowToFuelFill));
  }));

  app.post('/api/fuel-fills', requireAuth, wrap(async (req, res) => {
    let fill;
    try { fill = parseFuelFill(req.body); } catch (e) { return bad(res, e.message); }
    await query(FUEL_UPSERT, fuelParams(req.user.id, fill));
    res.status(201).json(fill);
  }));

  app.put('/api/fuel-fills/:id', requireAuth, wrap(async (req, res) => {
    let fill;
    try { fill = parseFuelFill({ ...req.body, id: req.params.id }); } catch (e) { return bad(res, e.message); }
    await query(FUEL_UPSERT, fuelParams(req.user.id, fill));
    res.json(fill);
  }));

  app.delete('/api/fuel-fills/:id', requireAuth, wrap(async (req, res) => {
    await query('DELETE FROM abastecimentos WHERE user_id = $1 AND id = $2', [req.user.id, req.params.id]);
    res.status(204).end();
  }));

  app.post('/api/fuel-fills/import', requireAuth, wrap(async (req, res) => {
    const list = req.body?.fuelFills;
    if (!Array.isArray(list)) return bad(res, 'Esperado { fuelFills: [...] }.');
    let parsed;
    try { parsed = list.map(parseFuelFill); } catch (e) { return bad(res, e.message); }
    for (const f of parsed) await query(FUEL_UPSERT, fuelParams(req.user.id, f));
    res.json({ imported: parsed.length });
  }));

  // ---- configurações ----
  app.get('/api/settings', requireAuth, wrap(async (req, res) => {
    const [row] = await query('SELECT * FROM configuracoes WHERE user_id = $1', [req.user.id]);
    if (!row) return res.json(DEFAULT_SETTINGS);
    res.json({
      rates: { imile: num(row.tarifa_imile), jt: num(row.tarifa_jt) },
      bonusAmount: num(row.bonus_valor),
      bonusMinPackagesOut: Number(row.bonus_min_saidos),
      sundayBonusAmount: num(row.bonus_domingo) ?? 50,
    });
  }));

  app.put('/api/settings', requireAuth, wrap(async (req, res) => {
    const s = req.body || {};
    const rates = s.rates || {};
    if (!isNum(rates.imile) || rates.imile < 0 || !isNum(rates.jt) || rates.jt < 0
      || !isNum(s.bonusAmount) || s.bonusAmount < 0
      || !isNum(s.bonusMinPackagesOut) || s.bonusMinPackagesOut < 0
      || (s.sundayBonusAmount !== undefined && (!isNum(s.sundayBonusAmount) || s.sundayBonusAmount < 0))) {
      return bad(res, 'Configurações inválidas.');
    }
    await query(
      `INSERT INTO configuracoes (user_id, tarifa_imile, tarifa_jt, bonus_valor, bonus_min_saidos, bonus_domingo)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id) DO UPDATE SET tarifa_imile = EXCLUDED.tarifa_imile, tarifa_jt = EXCLUDED.tarifa_jt,
         bonus_valor = EXCLUDED.bonus_valor, bonus_min_saidos = EXCLUDED.bonus_min_saidos,
         bonus_domingo = EXCLUDED.bonus_domingo`,
      [req.user.id, rates.imile, rates.jt, s.bonusAmount, Math.round(s.bonusMinPackagesOut),
        s.sundayBonusAmount ?? 50],
    );
    res.json({
      rates: { imile: rates.imile, jt: rates.jt },
      bonusAmount: s.bonusAmount,
      bonusMinPackagesOut: Math.round(s.bonusMinPackagesOut),
      sundayBonusAmount: s.sundayBonusAmount ?? 50,
    });
  }));

  // ---- marcas de pagamento ----
  const listMarks = async (userId) => {
    const rows = await query(
      'SELECT chave, pago_em FROM pagamentos_marcados WHERE user_id = $1', [userId]);
    const marks = {};
    for (const row of rows) {
      // pago_em volta 'YYYY-MM-DD HH:mm:ss' em UTC (parser no db.js); normaliza p/ ISO.
      marks[row.chave] = { paidAt: new Date(String(row.pago_em).replace(' ', 'T') + 'Z').toISOString() };
    }
    return marks;
  };

  app.get('/api/payment-marks', requireAuth, wrap(async (req, res) => {
    res.json(await listMarks(req.user.id));
  }));

  app.put('/api/payment-marks', requireAuth, wrap(async (req, res) => {
    const { key, paid } = req.body || {};
    if (!key || typeof key !== 'string' || key.length > 64) return bad(res, 'Chave de pagamento inválida.');
    if (paid) {
      await query(
        `INSERT INTO pagamentos_marcados (user_id, chave, pago_em) VALUES ($1, $2, now())
         ON CONFLICT (user_id, chave) DO UPDATE SET pago_em = now()`,
        [req.user.id, key],
      );
    } else {
      await query('DELETE FROM pagamentos_marcados WHERE user_id = $1 AND chave = $2', [req.user.id, key]);
    }
    res.json(await listMarks(req.user.id));
  }));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

  // ---- front (dist/) com fallback SPA ----
  app.use(express.static(DIST, {
    index: false,
    maxAge: '1h',
    setHeaders(res, filePath) {
      // SW e HTML sempre frescos, senão o celular fica preso na versão velha.
      if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(DIST, 'index.html'));
  });

  return app;
}

export { dbConfigured, parseRecord, rowToRecord, RECORD_UPSERT, recordParams, FUEL_UPSERT, fuelParams };
