// db.mjs - the web edition's PostgreSQL: one pool, numbered migrations applied once each in a transaction, and small
// helpers. Every row is a record of its own that grows in small steps (accounts, sessions, invites, the audit log);
// nothing rewrites a whole table (the SOTC storage rule). Key values never reach the database: each person's keys
// stay in their own sealed vault file (lib/core.mjs).
// Flow: server.mjs calls open(config) then migrate(); routes call q() with parameters, never with built SQL text.
// Works with: lib/auth.mjs (accounts, sessions, invites), lib/audit.mjs, docs/WEB-EDITION.md ("Data").
import pg from 'pg';

// Each migration runs once, in order, inside one transaction; a new one is added at the end, never edited after release.
const MIGRATIONS = [
  `CREATE TABLE accounts (
     id text PRIMARY KEY,
     name text NOT NULL UNIQUE CHECK (name ~ '^[a-z0-9][a-z0-9._-]{1,31}$'),
     role text NOT NULL CHECK (role IN ('owner', 'member')),
     created timestamptz NOT NULL DEFAULT now(),
     disabled boolean NOT NULL DEFAULT false
   );
   CREATE UNIQUE INDEX accounts_one_owner ON accounts (role) WHERE role = 'owner';
   CREATE TABLE sessions (
     id_hash text PRIMARY KEY,
     account text NOT NULL REFERENCES accounts (id),
     created timestamptz NOT NULL DEFAULT now(),
     seen timestamptz NOT NULL DEFAULT now(),
     ended timestamptz,
     ip text NOT NULL DEFAULT ''
   );
   CREATE TABLE invites (
     token_hash text PRIMARY KEY,
     made_by text NOT NULL REFERENCES accounts (id),
     made timestamptz NOT NULL DEFAULT now(),
     expires timestamptz NOT NULL,
     used timestamptz
   );
   CREATE TABLE audit (
     id bigserial PRIMARY KEY,
     at timestamptz NOT NULL DEFAULT now(),
     account text NOT NULL DEFAULT '',
     what text NOT NULL,
     ok boolean NOT NULL,
     detail text NOT NULL DEFAULT '',
     ip text NOT NULL DEFAULT ''
   );
   CREATE TABLE tries (
     who text PRIMARY KEY,
     fails integer NOT NULL DEFAULT 0,
     until timestamptz NOT NULL DEFAULT now()
   );`,
];

let pool = null;

// Opens the pool from DATABASE_URL; TLS to the database is required when DATABASE_SSL=require.
export function open(config) {
  const ssl = config.dbSsl === 'require' ? { rejectUnauthorized: true } : (config.dbSsl === 'off' ? false : undefined);
  pool = new pg.Pool({ connectionString: config.db, ssl, max: 10, idleTimeoutMillis: 30000, statement_timeout: 15000 });
  pool.on('error', (e) => console.error('[db] idle connection error: ' + e.message));
  return pool;
}

// Runs one parameterised statement and returns its rows.
export async function q(text, params = []) { return (await pool.query(text, params)).rows; }

// Runs a function inside one transaction on one connection, rolling back on any error.
export async function tx(fn) {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await fn((t, p = []) => c.query(t, p).then((x) => x.rows)); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { c.release(); }
}

// Applies every migration not yet applied, each once, under an advisory lock so two servers never race.
export async function migrate() {
  await tx(async (run) => {
    await run('SELECT pg_advisory_xact_lock(784512)');
    await run('CREATE TABLE IF NOT EXISTS schema_version (n integer PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await run('SELECT n FROM schema_version')).map((r) => r.n));
    for (let i = 0; i < MIGRATIONS.length; i++) {
      if (done.has(i + 1)) continue;
      await run(MIGRATIONS[i]);
      await run('INSERT INTO schema_version (n) VALUES ($1)', [i + 1]);
    }
  });
}

// Closes the pool (shutdown and tests).
export async function close() { if (pool) await pool.end(); pool = null; }
