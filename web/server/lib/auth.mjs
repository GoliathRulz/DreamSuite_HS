// auth.mjs - who is signed in. There is no open sign-up: the owner is made once with a one-time setup code that only
// the server's console shows, and everyone else by an invite the owner makes with a fresh 2FA Auth Code. Each account
// IS a DreamSuite vault: signing in opens that person's vault with their passphrase and a 2FA Auth Code (Argon2id,
// AES-256-GCM, RFC 6238, the desktop core's own code), and signing out, 30 quiet minutes or 12 hours close it again.
// Open vaults live only in this process's memory, so a restart signs everyone out. A lost authenticator is set up again
// with the passphrase and one recovery code (recoverStart); the Owner and Admins list people, remove or let them back
// in and change their role (people, personSet, roleSet; lib/roles.mjs decides); each person manages their own account
// (account, recoveryNew, passChange, signOutAll).
// Flow: routes.mjs calls setupStart, inviteMake/inviteStart, recoverStart, confirm, signIn, signOut and session();
// every call is written to the audit table (lib/audit.mjs).
// Works with: lib/core.mjs (vaults), lib/db.mjs (accounts, sessions, invites, tries), lib/http.mjs, routes.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { q, tx } from './db.mjs';
import { get, vaultFor, validId } from './core.mjs';
import { log } from './audit.mjs';
import { need, mayHandle, ROLES, GIVEN } from './roles.mjs';

// A random id: 16 bytes as hex (accounts) or 32 bytes base64url (sessions, invites, setup).
const hex = (n) => crypto.randomBytes(n).toString('hex');
const token = () => crypto.randomBytes(32).toString('base64url');
// What is stored for a secret token: its SHA-256, so a copied database holds no live session or invite.
export const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
// Compares two strings in constant time.
const same = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// An account name: 2 to 32 lower-case letters, digits, dots, dashes or underscores, starting with a letter or digit.
export function nameOk(n) {
  return /^[a-z0-9][a-z0-9._-]{1,31}$/.test(String(n));
}

const sessions = new Map(); // session id hash -> { id, name, role, vault, csrf, created, seen }
const pending = new Map(); // pending enrolment id -> { kind, id, name, vault, invite, until }
let setup = null; // { code, tries, until } while no owner exists

// True while the server has no owner yet.
export async function needsOwner() {
  return (await q("SELECT 1 FROM accounts WHERE role = 'owner'")).length === 0;
}

// Makes (or remakes) the one-time setup code and prints it on the console only; it lasts one hour and 10 tries.
export function newSetupCode() {
  const code = crypto
    .randomBytes(9)
    .toString('base64url')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, 'X')
    .match(/.{1,4}/g)
    .join('-');
  setup = { code, tries: 0, until: Date.now() + 60 * 60 * 1000 };
  console.log(
    '\n  DreamSuite setup code (one time, 1 hour): ' +
      code +
      '\n  Open the site and type it to make the owner account.\n',
  );
  return code;
}

// Fails after too many wrong tries for one name or address, kept in PostgreSQL so a restart does not reset it.
export async function gate(who) {
  const r = await q('SELECT fails, until FROM tries WHERE who = $1', [who]);
  if (r.length && new Date(r[0].until) > new Date())
    throw Object.assign(
      new Error('Too many tries. Wait ' + Math.ceil((new Date(r[0].until) - Date.now()) / 1000) + ' seconds.'),
      { status: 429 },
    );
}
// Counts one wrong try: after 5 in a row the wait is 30 seconds, doubling to at most 15 minutes.
export async function failed(who) {
  const r = await q(
    `INSERT INTO tries (who, fails) VALUES ($1, 1) ON CONFLICT (who) DO UPDATE SET fails = tries.fails + 1 RETURNING fails`,
    [who],
  );
  const n = r[0].fails;
  if (n >= 5) {
    const s = Math.min(900, 30 * 2 ** (n - 5));
    await q('UPDATE tries SET until = now() + make_interval(secs => $2) WHERE who = $1', [who, s]);
  }
}
// Clears the wrong-try count after a success.
async function passed(who) {
  await q('DELETE FROM tries WHERE who = $1', [who]);
}

// Starts a session for an open vault: the cookie value goes to the browser once; only its hash is kept.
async function begin(acc, vault, ip) {
  const sid = token();
  const s = { id: acc.id, name: acc.name, role: acc.role, vault, csrf: token(), created: Date.now(), seen: Date.now() };
  sessions.set(hash(sid), s);
  await q('INSERT INTO sessions (id_hash, account, ip) VALUES ($1, $2, $3)', [hash(sid), acc.id, ip]);
  return { sid, s };
}

// The session for a cookie, or null; a session past 30 quiet minutes or 12 hours is closed here. A background refresh
// (touch false) reads the session without counting as the person being there.
export async function session(config, sid, touch = true) {
  if (!sid) return null;
  const h = hash(sid);
  const s = sessions.get(h);
  if (!s) return null;
  const now = Date.now();
  if (now - s.seen > config.idleMs || now - s.created > config.maxMs) {
    await end(h, 'timed out');
    return null;
  }
  if (touch) s.seen = now;
  return s;
}

// Preview reads never extend the Admin idle timer.
export function present(config, s) {
  return (
    Date.now() - s.seen <= config.idleMs &&
    Date.now() - s.created <= config.maxMs &&
    Array.from(sessions.values()).includes(s)
  );
}
// Closes one session: its vault locks and its row is marked ended.
async function end(h, why) {
  const s = sessions.get(h);
  sessions.delete(h);
  if (s) {
    try {
      s.vault.lock();
    } catch {
      /* already closed */
    }
    await log(s.id, 'sign-out', true, why);
  }
  await q('UPDATE sessions SET ended = now() WHERE id_hash = $1 AND ended IS NULL', [h]);
}

// Signs out the session behind a cookie.
export async function signOut(sid) {
  if (sid) await end(hash(sid), 'signed out');
}

// Closes every quiet or expired session (run each minute), so a vault never stays open unattended.
export async function sweep(config) {
  const now = Date.now();
  for (const [h, s] of sessions)
    if (now - s.seen > config.idleMs || now - s.created > config.maxMs) await end(h, 'timed out');
  for (const [id, p] of pending) if (now > p.until) pending.delete(id);
}

// Reserve before password work. A short, fixed window cannot be extended by rejected attempts.
// Separate names behind one proxy share a wider source budget. Cross-source pressure adds delay only.
async function reserve(ip, name, purpose = 'signin') {
  const pair = 'login-pair:' + hash(JSON.stringify([purpose, ip, name]));
  const source = 'login-source:' + hash(ip);
  const target = 'login-target:' + hash(name);
  const take = async (run, key, limit) => {
    const rows = await run(
      `INSERT INTO tries (who,fails,until) VALUES ($1,1,now()+interval '30 seconds')
      ON CONFLICT (who) DO UPDATE SET
        fails = CASE WHEN tries.until <= now() THEN 1 ELSE tries.fails+1 END,
        until = CASE WHEN tries.until <= now() THEN excluded.until ELSE tries.until END
      WHERE tries.until <= now() OR tries.fails < $2 RETURNING fails`,
      [key, limit],
    );
    if (!rows.length) throw Object.assign(new Error('Too many tries. Wait 30 seconds.'), { status: 429 });
    return rows[0].fails;
  };
  // Roll back the source reservation when a blocked pair retries on a shared network.
  const count = await tx(async (run) => {
    await take(run, source, 20);
    await take(run, pair, 5);
    return take(run, target, 2147483647);
  });
  if (count > 5) await new Promise((resolve) => setTimeout(resolve, Math.min(3000, (count - 5) * 500)));
  if (crypto.randomInt(32) === 0)
    await q("DELETE FROM tries WHERE who LIKE 'login-%' AND until < now() - interval '5 minutes'");
  return pair;
}

// Signs in: name, passphrase and 2FA Auth Code open that person's vault. Every refusal reads the same.
export async function signIn(config, { name, pass, code }, ip) {
  const pair = await reserve(ip, typeof name === 'string' ? name.slice(0, 32) : '');
  const bad = async (why) => {
    await log('', 'sign-in', false, why, ip);
    throw Object.assign(new Error('That did not match.'), { status: 401 });
  };
  if (typeof name !== 'string' || !nameOk(name) || typeof pass !== 'string' || !/^[0-9]{6}$/.test(String(code)))
    return bad('bad form');
  const r = await q('SELECT id, name, role, disabled FROM accounts WHERE name = $1', [name]);
  if (!r.length || r[0].disabled) {
    get().dummyPassword(pass);
    return bad('no such account');
  }
  const vault = vaultFor(config, r[0].id);
  try {
    vault.unlock(pass, String(code));
  } catch (e) {
    return bad(e.message);
  }
  await passed(pair);
  await log(r[0].id, 'sign-in', true, '', ip);
  return begin(r[0], vault, ip);
}

// Owner setup, step 1: the console's setup code, a name and a passphrase; returns the authenticator to scan, once.
export async function setupStart(config, { setupCode, name, pass }, ip) {
  if (!(await needsOwner())) throw Object.assign(new Error('This server already has an owner.'), { status: 409 });
  if (!setup || Date.now() > setup.until) newSetupCode();
  await gate('ip:' + ip);
  if (
    !same(
      String(setupCode || '')
        .trim()
        .toUpperCase(),
      setup.code,
    )
  ) {
    setup.tries++;
    await failed('ip:' + ip);
    await log('', 'owner setup', false, 'wrong setup code', ip);
    if (setup.tries >= 10) newSetupCode();
    throw Object.assign(new Error("That setup code did not match. Look on the server's console for it."), {
      status: 401,
    });
  }
  return enrol(config, 'owner', { name, pass }, null);
}

// Makes a pending account and its vault's authenticator; nothing is written until the first code confirms it.
function enrol(config, role, { name, pass }, invite) {
  if (!nameOk(name))
    throw Object.assign(new Error('Pick a name of 2 to 32 lower-case letters, digits, dots, dashes or underscores.'), {
      status: 400,
    });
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
  if (!p || Date.now() > p.until)
    throw Object.assign(new Error('Start again: that setup has run out.'), { status: 410 });
  await gate('ip:' + ip);
  try {
    p.vault.confirm(String(code || ''));
  } catch (e) {
    await failed('ip:' + ip);
    // Five wrong codes end this set-up, so nobody can keep guessing a code for it.
    p.tries = (p.tries || 0) + 1;
    if (p.tries >= 5) {
      pending.delete(pid);
      p.vault.lock();
      throw Object.assign(new Error('Too many wrong codes. Start again.'), { status: 410 });
    }
    throw Object.assign(new Error(e.message), { status: 401 });
  }
  pending.delete(pid);
  if (p.kind === 'recover') {
    // The new authenticator is written; every session that opened the vault with the old one is closed. Someone
    // removed while the set-up was open is not signed in.
    const still = await q('SELECT 1 FROM accounts WHERE id = $1 AND NOT disabled', [p.id]);
    if (!still.length) {
      p.vault.lock();
      throw Object.assign(new Error('That did not match.'), { status: 401 });
    }
    await endAccount(p.id, 'authenticator set up again');
    await passed(p.pair);
    await log(p.id, 'authenticator set up again', true, p.name, ip);
    return begin({ id: p.id, name: p.name, role: p.role }, p.vault, ip);
  }
  try {
    if (p.role === 'owner' && !(await needsOwner())) throw new Error('This server already has an owner.');
    await q('INSERT INTO accounts (id, name, role) VALUES ($1, $2, $3)', [p.id, p.name, p.role]);
    if (p.invite) {
      const u = await q(
        'UPDATE invites SET used = now() WHERE token_hash = $1 AND used IS NULL AND expires > now() RETURNING made_by',
        [p.invite],
      );
      if (!u.length) {
        await q('DELETE FROM accounts WHERE id = $1', [p.id]);
        throw new Error('That invite was already used or has run out.');
      }
    }
  } catch (e) {
    p.vault.lock();
    if (validId(p.id)) fs.rmSync(path.join(config.vaults, p.id + '.json'), { force: true });
    throw Object.assign(
      new Error(/duplicate key/.test(e.message) ? 'That name is taken. Start again with another.' : e.message),
      { status: 409 },
    );
  }
  if (p.role === 'owner') setup = null;
  await log(p.id, p.role === 'owner' ? 'owner made' : 'account made', true, p.name, ip);
  return begin({ id: p.id, name: p.name, role: p.role }, p.vault, ip);
}

// The Owner or an Admin makes an invite for one role with a fresh 2FA Auth Code: a link that works once, for 72
// hours. An Admin invites only the roles below Admin.
export async function inviteMake(config, s, { code, role }, ip) {
  need(s, 'people_manage');
  const r = String(role || 'power');
  if (!GIVEN.includes(r)) throw Object.assign(new Error('Pick a role for the invite.'), { status: 400 });
  if (!mayHandle(s, r)) throw Object.assign(new Error('Only the Owner invites Admins.'), { status: 403 });
  s.vault.stepUp(String(code || ''), 'web_invite');
  const t = token();
  await q("INSERT INTO invites (token_hash, made_by, expires, role) VALUES ($1, $2, now() + interval '72 hours', $3)", [
    hash(t),
    s.id,
    r,
  ]);
  await log(s.id, 'invite made', true, ROLES[r], ip);
  return { link: config.origin + '/web/invite.html#' + t, hours: 72, role: r };
}

// An invitee's step 1: a live invite link, a name and a passphrase; returns the authenticator to scan, once.
export async function inviteStart(config, { invite, name, pass }, ip) {
  await gate('ip:' + ip);
  const h = hash(String(invite || ''));
  const r = await q('SELECT role FROM invites WHERE token_hash = $1 AND used IS NULL AND expires > now()', [h]);
  if (!r.length) {
    await failed('ip:' + ip);
    throw Object.assign(new Error('That invite was already used or has run out. Ask the owner for a new one.'), {
      status: 410,
    });
  }
  return enrol(config, r[0].role, { name, pass }, h);
}

// Closes every session of one account (removed, new role, new authenticator, Sign out everywhere).
async function endAccount(id, why) {
  for (const [h, s] of sessions) if (s.id === id) await end(h, why);
}
// Closes every session of one role (a switch for that role changed), so nobody keeps the old switches.
export async function endRole(role, why) {
  for (const [h, s] of sessions) if (s.role === role) await end(h, why);
}

// Lost authenticator, step 1: name, passphrase and one unused recovery code start a new authenticator set-up for that
// vault (new secret and new recovery codes, shown once). Step 2 is confirm(). Every refusal reads the same.
export async function recoverStart(config, { name, pass, recovery }, ip) {
  const pair = await reserve(ip, typeof name === 'string' ? name.slice(0, 32) : '', 'recovery');
  const bad = async (why) => {
    await log('', 'authenticator reset', false, why, ip);
    throw Object.assign(new Error('That did not match.'), { status: 401 });
  };
  if (
    typeof name !== 'string' ||
    !nameOk(name) ||
    typeof pass !== 'string' ||
    typeof recovery !== 'string' ||
    recovery.length > 40
  )
    return bad('bad form');
  const r = await q('SELECT id, name, role, disabled FROM accounts WHERE name = $1', [name]);
  if (!r.length || r[0].disabled) {
    get().dummyPassword(pass);
    return bad('no such account');
  }
  const vault = vaultFor(config, r[0].id);
  let en;
  try {
    en = vault.reenrol(pass, recovery, name + '@' + config.host);
  } catch (e) {
    return bad(e.message);
  }
  const pid = token();
  pending.set(pid, {
    kind: 'recover',
    pair,
    role: r[0].role,
    id: r[0].id,
    name: r[0].name,
    vault,
    until: Date.now() + 10 * 60 * 1000,
  });
  return { pending: pid, secret: en.secret, uri: en.uri, qr: en.qr, qr_size: en.qr_size, recovery: en.recovery };
}

// OWNER AND ADMINS (people_view): everyone who has an account, with role, whether they are signed in now and their
// last sign-in, and the open invites.
export async function people(s) {
  need(s, 'people_view');
  const on = new Set([...sessions.values()].map((x) => x.id));
  const rows = await q(
    "SELECT a.id, a.name, a.role, a.created, a.disabled, (SELECT max(created) FROM sessions WHERE account = a.id) AS last FROM accounts a ORDER BY array_position(ARRAY['owner','admin','lead','power','viewer','client'], a.role), a.name",
  );
  const inv = await q('SELECT count(*)::int AS n FROM invites WHERE used IS NULL AND expires > now()');
  return {
    roles: Object.entries(ROLES).map(([id, label]) => ({ id, label, give: mayHandle(s, id) })),
    people: rows.map((r) => ({
      id: r.id,
      name: r.name,
      role: r.role,
      created: r.created,
      removed: r.disabled,
      last: r.last,
      on: on.has(r.id),
      me: r.id === s.id,
      handle: r.role !== 'owner' && r.id !== s.id && mayHandle(s, r.role),
    })),
    invites: inv[0].n,
  };
}

// The account behind an id that this person may change, or an error: never the Owner, never themselves, and an Admin
// only the roles below Admin.
async function target(s, id) {
  const r = await q('SELECT id, name, role FROM accounts WHERE id = $1', [String(id || '')]);
  if (!r.length) throw Object.assign(new Error('No one by that id.'), { status: 404 });
  if (r[0].role === 'owner') throw Object.assign(new Error('The Owner cannot be removed or changed.'), { status: 400 });
  if (r[0].id === s.id)
    throw Object.assign(new Error('You cannot change your own role or remove yourself.'), { status: 400 });
  if (!mayHandle(s, r[0].role))
    throw Object.assign(new Error('Only the Owner changes or removes Admins.'), { status: 403 });
  return r[0];
}

// OWNER AND ADMINS (people_manage): removes a person (signed out at once, cannot sign in) or lets them back in, with
// a fresh code.
export async function personSet(s, { id, removed, code }, ip) {
  need(s, 'people_manage');
  const r = await target(s, id);
  s.vault.stepUp(String(code || ''), removed ? 'web_person_remove' : 'web_person_restore');
  await q('UPDATE accounts SET disabled = $2, officer=false WHERE id = $1', [r.id, !!removed]);
  if (removed) await endAccount(r.id, 'removed');
  await log(s.id, removed ? 'person removed' : 'person let back in', true, r.name, ip);
  return people(s);
}

// OWNER AND ADMINS (roles_manage): gives a person another role with a fresh code; they are signed out so the new role
// holds from their next sign-in. An Admin gives only the roles below Admin.
export async function roleSet(s, { id, role, code }, ip) {
  need(s, 'roles_manage');
  const r = await target(s, id);
  const to = String(role || '');
  if (!GIVEN.includes(to)) throw Object.assign(new Error('Pick a role.'), { status: 400 });
  if (!mayHandle(s, to)) throw Object.assign(new Error('Only the Owner makes Admins.'), { status: 403 });
  if (to === r.role) return people(s);
  s.vault.stepUp(String(code || ''), 'web_role_set');
  await q('UPDATE accounts SET role = $2, officer=false WHERE id = $1', [r.id, to]);
  await endAccount(r.id, 'role changed');
  await log(s.id, 'role changed', true, r.name + ': ' + ROLES[r.role] + ' -> ' + ROLES[to], ip);
  return people(s);
}

// OWNER AND ADMINS (people_manage): cancels every invite link that has not been used yet, with a fresh code.
export async function invitesCancel(s, { code }, ip) {
  need(s, 'people_manage');
  s.vault.stepUp(String(code || ''), 'web_invites_cancel');
  const r = await q('UPDATE invites SET expires = now() WHERE used IS NULL AND expires > now() RETURNING token_hash');
  await log(s.id, 'invites cancelled', true, String(r.length), ip);
  return people(s);
}

// The ids of the people signed in now (the inventory).
export function onlineIds() {
  return new Set([...sessions.values()].map((x) => x.id));
}

// The signed-in person's own account: name, role, recovery codes left and open sessions.
export function account(s) {
  const st = s.vault.status();
  return {
    name: s.name,
    role: s.role,
    recovery_left: st.recovery_left,
    sessions: [...sessions.values()].filter((x) => x.id === s.id).length,
  };
}

// New recovery codes for the signed-in person, with a fresh code; the old ones stop working. Shown once.
export async function recoveryNew(s, { code }, ip) {
  const codes = s.vault.newRecovery(String(code || ''));
  await log(s.id, 'recovery codes made', true, '', ip);
  return { recovery: codes };
}

// Keep only the trusted session used for recovery.
export async function closeOthers(s, sid) {
  const keep = hash(sid);
  const others = [...sessions].filter(([h, x]) => x.id === s.id && h !== keep);
  await Promise.all(others.map(([h]) => end(h, 'lost phone')));
  return others.length;
}

// A new passphrase for the signed-in person: the current one and a fresh code; their other sessions are closed.
export async function passChange(s, { old, pass, code }, ip, sid) {
  if (typeof old !== 'string' || typeof pass !== 'string')
    throw Object.assign(new Error('Type both passphrases.'), { status: 400 });
  try {
    s.vault.changePass(old, pass, String(code || ''));
  } catch (e) {
    await log(s.id, 'passphrase changed', false, e.message, ip);
    throw e;
  }
  const keep = hash(sid);
  for (const [h, x] of sessions) if (x.id === s.id && h !== keep) await end(h, 'passphrase changed');
  await log(s.id, 'passphrase changed', true, '', ip);
  return account(s);
}

// Signs the person out on every device and browser, this one too.
export async function signOutAll(s) {
  await endAccount(s.id, 'signed out everywhere');
}

// How many sessions are open (Server health).
export function openCount() {
  return sessions.size;
}
