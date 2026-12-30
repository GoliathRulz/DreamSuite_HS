// Flow: Enroll staff with a code, validate sign-in attempts and manage active sessions.
// Works with: ../console/auth.mjs, ../console/book.mjs, ./store.mjs.
// harness/admin/accounts.mjs - THE ACCOUNTS TILE's book: the staff who sign in to the Admin beside the owner, each with
// a role (admin, staff or viewer, harness/admin/roles.mjs), a password and an authenticator. App users are not here:
// this kit's first Admin has staff accounts only.
//
// HOW AN ACCOUNT IS MADE: the owner names it and picks its role (with a fresh code); the Admin shows a one-time join
// code ONCE, good for JOIN_HOURS. The owner hands it over in person or on a channel they trust. The new member opens
// /join.html, types the code and a password of 12 or more, adds the key it shows to an authenticator and types a code
// back. Until then the account cannot sign in. A lost password or authenticator is the same path: the owner resets the
// account, which ends its sessions and gives a new join code.
//
// THE LOCKS: passwords are scrypt hashes, codes are good once, sessions are random cookies (hs_staff: HttpOnly,
// SameSite=Strict, Secure on https) kept as their SHA-256 for SESSION_HOURS, at most MAX_SESSIONS an account.
// LOCK_AFTER
// wrong sign-ins lock the account for LOCK_MINUTES (the Admin also throttles each address). A disabled account signs in
// to nothing and its sessions end at once. Every change is the owner's, takes a fresh code and lands in the audit log.
//
// THE BOOK: accounts.json in the Admin's folder (0600, atomic, harness/admin/store.mjs).
import path from 'node:path';
import crypto from 'node:crypto';
import * as A from '../console/auth.mjs';
import { text } from '../console/book.mjs';
import { createStore } from './store.mjs';

// Roles allowed when provisioning staff accounts.
export const STAFF_ROLES = ['admin', 'staff', 'viewer'];
// Account name pattern checked before registration.
export const NAME_SHAPE = /^[a-z][a-z0-9._-]{1,30}$/;
// Account ceiling to bound the staff directory.
export const MAX_ACCOUNTS = 50;
// Lifetime in hours of a pending invitation.
export const JOIN_HOURS = 24;
// Hours before an authenticated session expires.
export const SESSION_HOURS = 12;
// Upper bound on retained login sessions.
export const MAX_SESSIONS = 5;
// Failed attempts that trigger a temporary lock.
export const LOCK_AFTER = 5;
// Minutes before a locked account can retry.
export const LOCK_MINUTES = 15;
// Time allowed to finish pending authentication.
const PENDING_MS = 10 * 60 * 1000;
// Names unavailable for ordinary staff accounts.
const RESERVED = ['owner', 'line', 'admin', 'root', 'system'];
/** A real hash to check a wrong name against, so a wrong name takes as long as a wrong password. */
const DUMMY = A.hashPassword(crypto.randomBytes(16).toString('hex'));

// Build the staff account and session service.
export function createAccounts(opts) {
  const o = opts || {};
  if (!o.dir) throw new Error('the Accounts tile needs the Admin\'s folder (dir)');
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const log = typeof o.log === 'function' ? o.log : () => {};
  const issuer = text(o.project || 'Admin', 40) || 'Admin';
  const store = createStore(path.join(o.dir, 'accounts.json'), { v: 1, accounts: [] }, log);
  const pending = new Map();   // account id -> { totp, pw, exp }: between the two join steps, never on disk

  const all = () => store.get().accounts;
  const find = (id) => all().find((a) => a.id === id) || null;
  const stamp = () => new Date(now()).toISOString();
  /** What a page may see of an account: never a hash, a secret or a session. */
  const view = (a) => ({ id: a.id, name: a.name, role: a.role, at: a.at, joinedAt: a.joinedAt || null, lastAt: a.lastAt || null, disabledAt: a.disabledAt || null,
    state: a.disabledAt ? 'disabled' : !a.pw ? (a.join && a.join.exp > now() ? 'waiting to join' : 'join code expired') : a.lockedUntil && a.lockedUntil > now() ? 'locked' : 'active',
    lockedUntil: a.lockedUntil && a.lockedUntil > now() ? new Date(a.lockedUntil).toISOString() : null, sessions: (a.sessions || []).filter((s) => s.exp > now()).length });
  // Issue a fresh enrollment code for the account.
  function joinCode(a) {
    const code = A.newSetupCode();
    a.join = { hash: A.sha256(code), exp: now() + JOIN_HOURS * 3600000 };
    return code;
  }
  const byJoin = (code) => { const h = A.sha256(String(code || '').trim().toUpperCase()); return all().find((a) => a.join && !a.disabledAt && a.join.exp > now() && A.sameHash(a.join.hash, h)) || null; };

  /** { ok, account, code } or { ok: false, reason }. The code is shown once and kept only as its hash. */
  async function create(name, role) {
    const n = String(name || '').trim().toLowerCase();
    if (!NAME_SHAPE.test(n) || RESERVED.includes(n)) return { ok: false, reason: 'name' };
    if (!STAFF_ROLES.includes(role)) return { ok: false, reason: 'role' };
    if (all().some((a) => a.name === n)) return { ok: false, reason: 'name-taken' };
    if (all().filter((a) => !a.disabledAt).length >= MAX_ACCOUNTS) return { ok: false, reason: 'too-many-accounts' };
    const a = { id: crypto.randomBytes(6).toString('hex'), name: n, role, at: stamp(), pw: null, totp: null, lastStep: null, sessions: [], failed: 0 };
    const code = joinCode(a);
    await store.change((bk) => { bk.accounts.push(a); });
    return { ok: true, account: view(a), code };
  }
  /** Step one of joining: the join code and a password. Returns the authenticator key to add. */
  function joinStart(code, password) {
    const a = byJoin(code);
    if (!a) return { ok: false, reason: 'bad-join-code' };
    const problem = A.passwordProblem(password, a.name);
    if (problem) return { ok: false, reason: 'password', detail: problem };
    const totp = A.newTotpSecret();
    pending.set(a.id, { totp, pw: A.hashPassword(password), exp: now() + PENDING_MS });
    return { ok: true, name: a.name, secret: totp, uri: A.otpauthUri(totp, a.name, issuer) };
  }
  /** Step two: the join code again and a code from the new authenticator. The account is then active. */
  async function joinFinish(code, totpCode) {
    const a = byJoin(code);
    const p = a && pending.get(a.id);
    if (!a || !p || p.exp < now()) return { ok: false, reason: a ? 'start-again' : 'bad-join-code' };
    const step = A.checkCode(p.totp, totpCode, now(), null);
    if (step === null) return { ok: false, reason: 'bad-code' };
    await store.change(() => { const x = find(a.id); x.pw = p.pw; x.totp = p.totp; x.lastStep = step; x.join = null; x.joinedAt = stamp(); x.failed = 0; x.lockedUntil = null; });
    pending.delete(a.id);
    return { ok: true, account: view(find(a.id)) };
  }
  /** A sign-in: { ok, token, account } or { ok: false, reason }. The password is always hashed, so a wrong name is
   * as slow. */
  async function signin(name, password, code) {
    const a = all().find((x) => x.name === String(name || '').trim().toLowerCase()) || null;
    const pwOk = A.checkPassword(String(password || ''), a && a.pw ? a.pw : DUMMY);
    if (!a || !a.pw || a.disabledAt) return { ok: false, reason: 'sign-in-refused' };
    if (a.lockedUntil && a.lockedUntil > now()) return { ok: false, reason: 'locked', until: new Date(a.lockedUntil).toISOString() };
    const step = pwOk ? A.checkCode(a.totp, code, now(), a.lastStep) : null;
    if (step === null) {
      await store.change(() => { const x = find(a.id); x.failed = (x.failed || 0) + 1; if (x.failed >= LOCK_AFTER) { x.lockedUntil = now() + LOCK_MINUTES * 60000; x.failed = 0; } }).catch(() => {});
      return { ok: false, reason: 'sign-in-refused' };
    }
    const token = A.newToken();
    await store.change(() => {
      const x = find(a.id);
      x.lastStep = step; x.failed = 0; x.lockedUntil = null; x.lastAt = stamp();
      x.sessions = (x.sessions || []).filter((s) => s.exp > now()).concat({ h: A.sha256(token), exp: now() + SESSION_HOURS * 3600000 }).slice(-MAX_SESSIONS);
    });
    return { ok: true, token, account: view(find(a.id)), maxAge: SESSION_HOURS * 3600 };
  }
  /** The live, enabled account a session token belongs to, or null. */
  function sessionOf(token) {
    if (!token || token.length > 100) return null;
    const h = A.sha256(token);
    return all().find((a) => !a.disabledAt && a.pw && (a.sessions || []).some((s) => s.exp > now() && A.sameHash(s.h, h))) || null;
  }
  // End the session associated with this token.
  async function signout(token) {
    const a = sessionOf(token);
    if (!a) return;
    const h = A.sha256(token);
    await store.change(() => { const x = find(a.id); x.sessions = x.sessions.filter((s) => !A.sameHash(s.h, h)); });
  }
  /** A fresh code from this account's authenticator: good once. */
  async function freshCode(id, code) {
    const a = find(id);
    if (!a || !a.totp) return false;
    const step = A.checkCode(a.totp, code, now(), a.lastStep);
    if (step === null) return false;
    await store.change(() => { find(id).lastStep = step; });
    return true;
  }
  /** The owner's changes: role, disable, enable, reset (a new join code). { ok, account, code? } */
  async function update(id, action, role) {
    const a = find(id);
    if (!a) return { ok: false, reason: 'not-found' };
    let code = null;
    if (action === 'role') { if (!STAFF_ROLES.includes(role)) return { ok: false, reason: 'role' }; await store.change(() => { find(id).role = role; }); }
    else if (action === 'disable') await store.change(() => { const x = find(id); x.disabledAt = stamp(); x.sessions = []; x.join = null; });
    else if (action === 'enable') await store.change(() => { const x = find(id); x.disabledAt = null; x.failed = 0; x.lockedUntil = null; });
    else if (action === 'reset') {
      if (a.disabledAt) return { ok: false, reason: 'disabled' };
      await store.change(() => { const x = find(id); x.pw = null; x.totp = null; x.lastStep = null; x.sessions = []; x.failed = 0; x.lockedUntil = null; code = joinCode(x); });
      pending.delete(id);
    } else if (action === 'signout') await store.change(() => { find(id).sessions = []; });
    else return { ok: false, reason: 'action' };
    return Object.assign({ ok: true, account: view(find(id)) }, code ? { code } : {});
  }
  return { create, joinStart, joinFinish, signin, sessionOf, signout, freshCode, update, list: () => all().map(view), find, view, flush: () => store.flush(), damaged: () => store.damaged() };
}
