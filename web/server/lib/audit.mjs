// audit.mjs - the web edition's audit log: one appended row per sign-in, sign-out, setup, invite and key action, with
// who, what, whether it passed and the caller's address. Never a passphrase, a code, a key or a cookie.
// Flow: auth.mjs and routes.mjs call log(); the owner reads the rows through the security_log command.
// Works with: lib/db.mjs (the audit table), lib/auth.mjs, routes.mjs.
import { q } from './db.mjs';

// Appends one row; a sentence longer than 300 characters is cut.
export async function log(account, what, ok, detail = '', ip = '') {
  await q('INSERT INTO audit (account, what, ok, detail, ip) VALUES ($1, $2, $3, $4, $5)', [
    String(account || ''),
    String(what).slice(0, 60),
    !!ok,
    String(detail || '').slice(0, 300),
    String(ip || '').slice(0, 64),
  ]);
}

// The newest rows, at most 200, each with the person's name.
export async function recent(limit = 200) {
  return q(
    "SELECT a.at, a.account, coalesce(c.name, '') AS name, a.what, a.ok, a.detail, a.ip FROM audit a LEFT JOIN accounts c ON c.id = a.account ORDER BY a.id DESC LIMIT $1",
    [Math.min(200, Math.max(1, limit | 0))],
  );
}
