import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const { Pool, types: pgTypes } = pg;

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Migração MySQL (Railway) -> Postgres (Supabase), aprovada em 18/12/2026.
// Conexão pela DATABASE_URL do pooler do Supabase (SSL); fallback PG*
// (PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE) para uso local/teste.
const { DATABASE_URL, PGHOST, PGUSER, PGDATABASE } = process.env;

export const dbConfigured = Boolean(DATABASE_URL || (PGHOST && PGUSER && PGDATABASE));

// --- Parsers de tipos: preservar o que o código esperava do mysql2 ---
// mysql2 estava com dateStrings:true: DATE e DATETIME/TIMESTAMP voltavam
// como string ('YYYY-MM-DD' e 'YYYY-MM-DD HH:mm:ss'). O app usa row.data
// direto como string e faz String(pago_em).replace(' ','T') + 'Z'
// (pago_em era gravado com UTC_TIMESTAMP, ou seja, UTC sem fuso).
// No pg, sem parser, DATE/TIMESTAMP/TIMESTAMPTZ voltam como Date — quebraria
// os dois usos. Então:
// - DATE (1082): string 'YYYY-MM-DD', como veio do banco.
// - TIMESTAMP (1114): string sem fração de segundo.
// - TIMESTAMPTZ (1184): convertido para string UTC 'YYYY-MM-DD HH:mm:ss',
//   independente do fuso da sessão — mesma semântica do UTC_TIMESTAMP.
// - BIGINT (20): Number (ids pequenos; mysql2 devolvia number e o id vai
//   para o JWT/JSON). Sem isso, usuarios.id/user_id voltariam como string.
// - DECIMAL/NUMERIC (1700): fica string, igual ao mysql2; todo uso
//   monetário no app já passa por num() = Number(v) antes de somar/exibir.
export const typeParsers = {
  1082: (v) => v,
  1114: (v) => v.replace(/\.\d+$/, ''),
  1184: (v) => {
    // Postgres devolve 'YYYY-MM-DD HH:mm:ss[.ffffff]+00'; o Date do JS
    // exige offset '+00:00', então normaliza antes de converter p/ UTC.
    const iso = v.replace(' ', 'T').replace(/([+-]\d{2})(?::?(\d{2}))?(?::?\d{2})?$/, '$1:$2')
      .replace(/:$/, ':00');
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? v : d.toISOString().slice(0, 19).replace('T', ' ');
  },
  20: (v) => Number(v),
};

const types = {
  getTypeParser: (oid, format) => typeParsers[oid] || pgTypes.getTypeParser(oid, format),
};

let pool = null;
let schemaReady = false;
let schemaPromise = null;

function sslConfig() {
  if (!DATABASE_URL) return undefined; // PG* local: sem SSL forçado
  if (/sslmode=disable/i.test(DATABASE_URL)) return undefined;
  if (/@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(DATABASE_URL)) return undefined;
  // Pooler do Supabase exige SSL; a cadeia não valida com o CA padrão do
  // Node em todos os ambientes, então não rejeita certificado inválido.
  return { rejectUnauthorized: false };
}

function getPool() {
  if (!dbConfigured) return null;
  if (!pool) {
    pool = new Pool({
      ...(DATABASE_URL ? { connectionString: DATABASE_URL } : {}),
      ssl: sslConfig(),
      types,
      max: 5,
      connectionTimeoutMillis: 15_000,
      idleTimeoutMillis: 30_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      // Sem named prepared statements (name:): o pooler em modo
      // transaction (Supavisor/PgBouncer) não os suporta entre conexões.
    });
    // Cliente ocioso derrubado pelo pooler não pode derrubar o processo.
    pool.on('error', (err) => {
      console.warn(`[db] erro em conexão ociosa (${err.code || err.message}); pool segue.`);
    });
  }
  return pool;
}

// Erros típicos de banco dormindo / conexão derrubada: vale tentar de novo,
// a nova tentativa acorda o banco e reconecta. Equivalentes pg dos códigos
// mysql2 antigos (PROTOCOL_CONNECTION_LOST, ER_SERVER_SHUTDOWN etc.).
const RETRYABLE = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  '08000', // connection_exception
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08003', // connection_does_not_exist
  '08004', // sqlserver_rejected_establishment_of_sqlconnection
  '08006', // connection_failure
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now (banco acordando)
  '53300', // too_many_connections
]);

function isRetryable(err) {
  if (RETRYABLE.has(err.code)) return true;
  // pg nem sempre põe .code quando a conexão cai no meio da query.
  return /connection terminated|terminating connection|server closed the connection/i
    .test(err.message || '');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Banco dormindo leva dezenas de segundos para acordar: a 1ª tentativa
// dispara a subida e as seguintes esperam com backoff, até ~60s no total.
// O front aguenta 90s e avisa "acordando o servidor…".
const RETRY_DEADLINE_MS = 60_000;

async function rawQuery(sql, params, { retry = true } = {}) {
  const p = getPool();
  if (!p) {
    const err = new Error('Banco de dados não configurado (DATABASE_URL ou PG*).');
    err.code = 'DB_NOT_CONFIGURED';
    throw err;
  }
  const deadline = Date.now() + RETRY_DEADLINE_MS;
  let delay = 1500;
  for (;;) {
    try {
      // params undefined -> query simples; com params, placeholders $1..$n
      // (sem name:, nada de prepared statement nomeado no pooler).
      return await p.query(sql, params);
    } catch (err) {
      if (!retry || !isRetryable(err) || Date.now() + delay > deadline) throw err;
      await sleep(delay);
      delay = Math.min(delay * 1.8, 12_000);
    }
  }
}

// Divide o schema.sql em comandos respeitando blocos $$...$$ (função do
// trigger) e strings '...' — o split antigo por ";\n" cortaria a função
// no meio. Comentários de linha são removidos fora de strings.
export function splitStatements(sql) {
  const statements = [];
  let current = '';
  let i = 0;
  while (i < sql.length) {
    if (sql.startsWith('$$', i)) {
      const end = sql.indexOf('$$', i + 2);
      const stop = end === -1 ? sql.length : end + 2;
      current += sql.slice(i, stop);
      i = stop;
    } else if (sql[i] === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") { j += 2; continue; }
          j += 1;
          break;
        }
        j += 1;
      }
      current += sql.slice(i, j);
      i = j;
    } else if (sql.startsWith('--', i)) {
      const end = sql.indexOf('\n', i);
      i = end === -1 ? sql.length : end;
    } else if (sql[i] === ';') {
      if (current.trim()) statements.push(current.trim());
      current = '';
      i += 1;
    } else {
      current += sql[i];
      i += 1;
    }
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

/** Garante o schema (idempotente). Não derruba o servidor se o banco dormir. */
export async function ensureSchema() {
  if (schemaReady || !dbConfigured) return schemaReady;
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const sql = await readFile(path.join(__dirname, 'schema.sql'), 'utf8');
      for (const stmt of splitStatements(sql)) await rawQuery(stmt);
      // Migração: coluna do bônus de domingo em bancos já existentes
      // (o schema.sql já a cria; isto cobre banco criado antes dela).
      await rawQuery(
        'ALTER TABLE configuracoes ADD COLUMN IF NOT EXISTS bonus_domingo DECIMAL(10, 2) NOT NULL DEFAULT 50.00');
      schemaReady = true;
      console.log('[db] schema OK');
      return true;
    })().catch((err) => {
      schemaPromise = null;
      console.warn(`[db] schema ainda não aplicado (${err.code || err.message}); tento de novo no próximo uso.`);
      return false;
    });
  }
  return schemaPromise;
}

/**
 * Query com schema garantido antes. Retorna as linhas (rows), igual à
 * interface antiga. Nenhum chamador usa affectedRows/insertId (conferido
 * em server/ e scripts/ na migração); se um dia precisar, o pg expõe
 * rowCount no resultado — aqui ele é descartado de propósito para manter
 * o retorno sendo só o array de linhas. Lança erro com .code em falha.
 */
export async function query(sql, params = []) {
  await ensureSchema();
  const { rows } = await rawQuery(sql, params);
  return rows;
}

/** Ping curto para o healthcheck; nunca lança nem espera o banco acordar. */
export async function pingDb() {
  if (!dbConfigured) return 'not_configured';
  try {
    await Promise.race([
      rawQuery('SELECT 1', undefined, { retry: false }),
      sleep(4000).then(() => { throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }); }),
    ]);
    return 'up';
  } catch {
    return 'down';
  }
}

export async function closeDb() {
  if (pool) await pool.end().catch(() => {});
  pool = null;
}
