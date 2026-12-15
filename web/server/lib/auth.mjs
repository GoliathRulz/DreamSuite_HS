// auth.mjs - who is signed in. There is no open sign-up: the owner is made once with a one-time setup code that only
// the server's console shows, and everyone else by an invite the owner makes with a fresh 2FA Auth Code. Each account
// IS a DreamSuite vault: signing in opens that person's vault with their passphrase and a 2FA Auth Code (Argon2id,
// AES-256-GCM, RFC 6238, the desktop core's own code), and signing out, 30 quiet minutes or 12 hours close it again.
// Open vaults live only in this process's memory, so a restart signs everyone out.
// Flow: routes.mjs calls setupStart/setupConfirm, inviteMake/inviteStart/inviteConfirm, signIn, signOut and session();
// every call is written to the audit table (lib/audit.mjs).
// Works with: lib/core.mjs (vaults), lib/db.mjs (accounts, sessions, invites, tries), lib/http.mjs, routes.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { q } from './db.mjs';
import { vaultFor, validId } from './core.mjs';
import { log } from './audit.mjs';

// A random id: 16 bytes as hex (accounts) or 32 bytes base64url (sessions, invites, setup).
const hex = (n) => crypto.randomBytes(n).toString('hex');
const token = () => crypto.randomBytes(32).toString('base64url');
// What is stored for a secret token: its SHA-256, so a copied database holds no live session or invite.
export const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
// Compares two strings in constant time.
const same = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// An account name: 2 to 32 lower-case letters, digits, dots, dashes or underscores, starting with a letter or digit.
export function nameOk(n) { return /^[a-z0-9][a-z0-9._-]{1,31}$/.test(String(n)); }

const sessions = new Map();   // session id hash -> { id, name, role, vault, csrf, created, seen }
const pending = new Map();    // pending enrolment id -> { kind, id, name, vault, invite, until }
let setup = null;             // { code, tries, until } while no owner exists

// True while the server has no owner yet.
export async function needsOwner() { return (await q("SELECT 1 FROM accounts WHERE role = 'owner'")).length === 0; }

// Makes (or remakes) the one-time setup code and prints it on the console only; it lasts one hour and 10 tries.
export function newSetupCode() {
  const code = crypto.randomBytes(9).toString('base64url').toUpperCase().replace(/[^A-Z0-9]/g, 'X').match(/.{1,4}/g).join('-');
  setup = { code, tries: 0, until: Date.now() + 60 * 60 * 1000 };
  console.log('\n  DreamSuite setup code (one time, 1 hour): ' + code + '\n  Open the site and type it to make the owner account.\n');
  return code;
}

// Fails after too many wrong tries for one name or address, kept in PostgreSQL so a restart does not reset it.
export async function gate(who) {
  const r = await q('SELECT fails, until FROM tries WHERE who = $1', [who]);
  if (r.length && new Date(r[0].until) > new Date()) throw Object.assign(new Error('Too many tries. Wait ' + Math.ceil((new Date(r[0].until) - Date.now()) / 1000) + ' seconds.'), { status: 429 });
}
// Counts one wrong try: after 5 in a row the wait is 30 seconds, doubling to at most 15 minutes.
export async function failed(who) {
  const r = await q(`INSERT INTO tries (who, fails) VALUES ($1, 1) ON CONFLICT (who) DO UPDATE SET fails = tries.fails + 1 RETURNING fails`, [who]);
  const n = r[0].fails;
  if (n >= 5) { const s = Math.min(900, 30 * 2 ** (n - 5)); await q("UPDATE tries SET until = now() + make_interval(secs => $2) WHERE who = $1", [who, s]); }
}
// Clears the wrong-try count after a success.
async function passed(who) { await q('DELETE FROM tries WHERE who = $1', [who]); }

// Starts a session for an open vault: the cookie value goes to the browser once; only its hash is kept.
async function begin(acc, vault, ip) {
  const sid = token();
  const s = { id: acc.id, name: acc.name, role: acc.role, vault, csrf: token(), created: Date.now(), seen: Date.now() };
  sessions.set(hash(sid), s);
  await q('INSERT INTO sessions (id_hash, account, ip) VALUES ($1, $2, $3)', [hash(sid), acc.id, ip]);
  return { sid, s };
}

// The session for a cookie, or null; a session past 30 quiet minutes or 12 hours is closed here.
export async function session(config, sid) {
  if (!sid) return null;
  const h = hash(sid); const s = sessions.get(h);
  if (!s) return null;
  const now = Date.now();
  if (now - s.seen > config.idleMs || now - s.created > config.maxMs) { await end(h, 'timed out'); return null; }
  s.seen = now;
  return s;
}

// Closes one session: its vault locks and its row is marked ended.
async function end(h, why) {
  const s = sessions.get(h); sessions.delete(h);
  if (s) { try { s.vault.lock(); } catch (e) { /* already closed */ } await log(s.id, 'sign-out', true, why); }
  await q('UPDATE sessions SET ended = now() WHERE id_hash = $1 AND ended IS NULL', [h]);
}

// Signs out the session behind a cookie.
export async function signOut(sid) { if (sid) await end(hash(sid), 'signed out'); }

// Closes every quiet or expired session (run each minute), so a vault never stays open unattended.
export async function sweep(config) {
  const now = Date.now();
  for (const [h, s] of sessions) if (now - s.seen > config.idleMs || now - s.created > config.maxMs) await end(h, 'timed out');
  for (const [id, p] of pending) if (now > p.until) pending.delete(id);
}

// Signs in: name, passphrase and 2FA Auth Code open that person's vault. Every refusal reads the same.
export async function signIn(config, { name, pass, code }, ip) {
  await gate('ip:' + ip); await gate('name:' + String(name).slice(0, 32));
  const bad = async (why) => { await failed('ip:' + ip); await failed('name:' + String(name).slice(0, 32)); await log('', 'sign-in', false, why, ip); throw Object.assign(new Error('That did not match.'), { status: 401 }); };
  if (!nameOk(name) || typeof pass !== 'string' || !/^[0-9]{6}$/.test(String(code))) return bad('bad form');
  const r = await q('SELECT id, name, role, disabled FROM accounts WHERE name = $1', [name]);
  if (!r.length || r[0].disabled) return bad('no such account');
  const vault = vaultFor(config, r[0].id);
  try { vault.unlock(pass, String(code)); } catch (e) { return bad(e.message); }
  await passed('ip:' + ip); await passed('name:' + name);
  await log(r[0].id, 'sign-in', true, '', ip);
  return begin(r[0], vault, ip);
}

// Owner setup, step 1: the console's setup code, a name and a passphrase; returns the authenticator to scan, once.
export async function setupStart(config, { setupCode, name, pass }, ip) {
  if (!(await needsOwner())) throw Object.assign(new Error('This server already has an owner.'), { status: 409 });
  if (!setup || Date.now() > setup.until) newSetupCode();
  await gate('ip:' + ip);
  if (!same(String(setupCode || '').trim().toUpperCase(), setup.code)) {
    setup.tries++; await failed('ip:' + ip); await log('', 'owner setup', false, 'wrong setup code', ip);
    if (setup.tries >= 10) newSetupCode();
    throw Object.assign(new Error('That setup code did not match. Look on the server\'s console for it.'), { status: 401 });
  }
  return enrol(config, 'owner', { name, pass }, null);
}

// Makes a pending account and its vault's authenticator; nothing is written until the first code confirms it.
function enrol(config, role, { name, pass }, invite) {
  if (!nameOk(name)) throw Object.assign(new Error('Pick a name of 2 to 32 lower-case letters, digits, dots, dashes or underscores.'), { status: 400 });
  if (typeof pass !== 'string') throw Object.assign(new Error('Type a passphrase.'), { status: 400 });
  const id = hex(16);
  const vault = vaultFor(config, id);
  const en = vault.create(pass, name + '@' + config.host);
  const pid = token();
  pending.set(pid, { role, id, name, vault, invite, until: Date.now() + 10 * 60 * 1000 });
  return { pending: pid, secret: en.secret, uri: en.uri, qr: en.qr, qr_size: en.qr_size, recovery: en.recovery };
}

// Step 2 for the owner or an invitee: the first code from the authenticator writes the vault and the account, then
// signs them in. A name taken meanwhile, or a used invite, removes the new vault again.
export async function confirm(config, { pending: pid, code }, ip) {
  const p = pending.get(String(pid || ''));
  if (!p || Date.now() > p.until) throw Object.assign(new Error('Start again: that setup has run out.'), { status: 410 });
  await gate('ip:' + ip);
  try { p.vault.confirm(String(code || '')); } catch (e) { await failed('ip:' + ip); throw Object.assign(new Error(e.message), { status: 401 }); }
  pending.delete(pid);
  try {
    if (p.role === 'owner' && !(await needsOwner())) throw new Error('This server already has an owner.');
    await q('INSERT INTO accounts (id, name, role) VALUES ($1, $2, $3)', [p.id, p.name, p.role]);
    if (p.invite) {
      const u = await q('UPDATE invites SET used = now() WHERE token_hash = $1 AND used IS NULL AND expires > now() RETURNING made_by', [p.invite]);
      if (!u.length) { await q('DELETE FROM accounts WHERE id = $1', [p.id]); throw new Error('That invite was already used or has run out.'); }
    }
  } catch (e) {
    p.vault.lock();
    if (validId(p.id)) fs.rmSync(path.join(config.vaults, p.id + '.json'), { force: true });
    throw Object.assign(new Error(/duplicate key/.test(e.message) ? 'That name is taken. Start again with another.' : e.message), { status: 409 });
  }
  if (p.role === 'owner') setup = null;
  await log(p.id, p.role === 'owner' ? 'owner made' : 'account made', true, p.name, ip);
  return begin({ id: p.id, name: p.name, role: p.role }, p.vault, ip);
}

// The owner makes an invite with a fresh 2FA Auth Code: a link that works once, for 72 hours.
export async function inviteMake(config, s, code, ip) {
  if (s.role !== 'owner') throw Object.assign(new Error('Only the owner can invite people.'), { status: 403 });
  s.vault.stepUp(String(code || ''), 'web_invite');
  const t = token();
  await q("INSERT INTO invites (token_hash, made_by, expires) VALUES ($1, $2, now() + interval '72 hours')", [hash(t), s.id]);
  await log(s.id, 'invite made', true, '', ip);
  return { link: config.origin + '/web/invite.html#' + t, hours: 72 };
}

// An invitee's step 1: a live invite link, a name and a passphrase; returns the authenticator to scan, once.
export async function inviteStart(config, { invite, name, pass }, ip) {
  await gate('ip:' + ip);
  const h = hash(String(invite || ''));
  const r = await q('SELECT 1 FROM invites WHERE token_hash = $1 AND used IS NULL AND expires > now()', [h]);
  if (!r.length) { await failed('ip:' + ip); throw Object.assign(new Error('That invite was already used or has run out. Ask the owner for a new one.'), { status: 410 }); }
  return enrol(config, 'member', { name, pass }, h);
}

// How many sessions are open (Server health).
export function openCount() { return sessions.size; }
