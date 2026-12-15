import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env;

export const dbConfigured = Boolean(DB_HOST && DB_USER && DB_NAME);

let pool = null;
let schemaReady = false;
let schemaPromise = null;

function getPool() {
  if (!dbConfigured) return null;
  if (!pool) {
    pool = mysql.createPool({
      host: DB_HOST,
      port: Number(DB_PORT || 3306),
      user: DB_USER,
      password: DB_PASSWORD || '',
      database: DB_NAME,
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      connectTimeout: 15_000,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10_000,
      dateStrings: true, // DATE volta como 'YYYY-MM-DD'
      multipleStatements: false,
    });
  }
  return pool;
}

// Erros típicos de banco dormindo / conexão derrubada: vale tentar de novo,
// a nova tentativa acorda o MySQL (Railway) e reconecta.
const RETRYABLE = new Set([
  'PROTOCOL_CONNECTION_LOST',
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'ER_SERVER_SHUTDOWN',
  'ER_CON_COUNT_ERROR',
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Banco dormindo (Railway grátis) leva dezenas de segundos para acordar:
// a 1ª tentativa dispara a subida e as seguintes esperam com backoff,
// até ~60s no total. O front aguenta 90s e avisa "acordando o servidor…".
const RETRY_DEADLINE_MS = 60_000;

async function rawQuery(sql, params, { retry = true } = {}) {
  const p = getPool();
  if (!p) {
    const err = new Error('Banco de dados não configurado (DB_HOST/DB_USER/DB_NAME).');
    err.code = 'DB_NOT_CONFIGURED';
    throw err;
  }
  const deadline = Date.now() + RETRY_DEADLINE_MS;
  let delay = 1500;
  for (;;) {
    try {
      return await p.query(sql, params);
    } catch (err) {
      if (!retry || !RETRYABLE.has(err.code) || Date.now() + delay > deadline) throw err;
      await sleep(delay);
      delay = Math.min(delay * 1.8, 12_000);
    }
  }
}

/** Garante o schema (idempotente). Não derruba o servidor se o banco dormir. */
export async function ensureSchema() {
  if (schemaReady || !dbConfigured) return schemaReady;
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const sql = await readFile(path.join(__dirname, 'schema.sql'), 'utf8');
      const statements = sql
        .split(/;\s*\n/)
        .map((s) => s.replace(/^--.*$/gm, '').trim())
        .filter(Boolean);
      for (const stmt of statements) await rawQuery(stmt);
      // Migração: coluna do bônus de domingo em bancos já existentes.
      const [cols] = await rawQuery(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'configuracoes'
            AND COLUMN_NAME = 'bonus_domingo'`);
      if (!cols.length) {
        await rawQuery(
          'ALTER TABLE configuracoes ADD COLUMN bonus_domingo DECIMAL(10, 2) NOT NULL DEFAULT 50.00');
      }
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

/** Query com schema garantido antes. Lança erro com .code em caso de falha. */
export async function query(sql, params = []) {
  await ensureSchema();
  const [rows] = await rawQuery(sql, params);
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
