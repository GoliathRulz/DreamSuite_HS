// Flow: Issue limited invitations and site keys, then record use or revocation.
// Works with: ../console/auth.mjs, ../console/book.mjs, ./store.mjs.
// harness/admin/codes.mjs - THE INVITE CODES TILE: who may sign up to your app while its doors are mostly shut.
//
// A code is made here (a label, how many uses, how many days), shown ONCE, and kept only as its SHA-256. Your app's
// own sign-up checks it with your server's SITE KEY (hs_..., made here, shown once, kept as its hash):
//
//   POST /api/codes/redeem   Authorization: Bearer hs_...   { "code": "ABCD-EFGH-JKLM" }
//     200 { ok: true, label }                     a use is spent
//     404 { ok: false, reason: "no-such-code" }   wrong, used up, past its date or cancelled (one answer for all four)
//     401 bad or no key; 429 too many tries
//
// The key belongs on your app's SERVER only (an environment variable), never in a page: a page's key is anyone's.
// An approved access request makes a one-use code for that person (harness/admin/inbox.mjs).
//
// THE BOOK: codes.json in the Admin's folder (0600, atomic). A code past its date stays listed, so you can see what
// it was for; nothing about who redeemed it is kept but the time.
import path from 'node:path';
import crypto from 'node:crypto';
import * as A from '../console/auth.mjs';
import { text } from '../console/book.mjs';
import { createStore } from './store.mjs';

// Expected format of a site access key.
export const SITE_KEY_SHAPE = /^hs_[A-Za-z0-9_-]{43}$/;
// Upper bound on stored invitations.
export const MAX_CODES = 2000;
// Upper bound on issued site keys.
export const MAX_SITE_KEYS = 5;
// Largest permitted redemption count per code.
export const MAX_USES = 1000;
// Maximum validity period for issued codes.
export const MAX_DAYS = 365;
// Recent redemptions retained for review.
const KEEP_USES = 50;

// Create the invitation and site key registry.
export function createCodes(opts) {
  const o = opts || {};
  if (!o.dir) throw new Error('the Invite codes tile needs the Admin\'s folder (dir)');
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const log = typeof o.log === 'function' ? o.log : () => {};
  const store = createStore(path.join(o.dir, 'codes.json'), { v: 1, codes: [], keys: [] }, log);
  const stamp = () => new Date(now()).toISOString();
  const live = (c) => !c.revokedAt && c.used < c.uses && Date.parse(c.exp) > now();
  const view = (c) => ({ id: c.id, label: c.label, start: c.start, uses: c.uses, used: c.used, exp: c.exp, at: c.at, by: c.by, revokedAt: c.revokedAt || null,
    lastUsedAt: c.usedAt && c.usedAt.length ? c.usedAt[c.usedAt.length - 1] : null, state: c.revokedAt ? 'cancelled' : c.used >= c.uses ? 'used up' : Date.parse(c.exp) <= now() ? 'past its date' : 'live' });
  const keyView = (k) => ({ id: k.id, name: k.name, at: k.at, lastAt: k.lastAt || null, revokedAt: k.revokedAt || null });

  /** { ok, code, row }: the code is shown once. */
  async function create(label, uses, days, by) {
    const l = text(label, 80);
    const u = Number(uses), d = Number(days);
    if (!l) return { ok: false, reason: 'label' };
    if (!Number.isInteger(u) || u < 1 || u > MAX_USES) return { ok: false, reason: 'uses' };
    if (!Number.isInteger(d) || d < 1 || d > MAX_DAYS) return { ok: false, reason: 'days' };
    if (store.get().codes.filter(live).length >= MAX_CODES) return { ok: false, reason: 'too-many-codes' };
    const code = A.newSetupCode();
    const row = { id: crypto.randomBytes(6).toString('hex'), label: l, start: code.slice(0, 4), hash: A.sha256(code), uses: u, used: 0, usedAt: [], exp: new Date(now() + d * 86400000).toISOString(), at: stamp(), by: text(by, 60) };
    await store.change((bk) => { bk.codes.push(row); });
    return { ok: true, code, row: view(row) };
  }
  // Withdraw an invitation before its next use.
  async function revoke(id) {
    const c = store.get().codes.find((x) => x.id === id);
    if (!c) return { ok: false, reason: 'not-found' };
    if (!c.revokedAt) await store.change(() => { c.revokedAt = stamp(); });
    return { ok: true, row: view(c) };
  }
  /** Spends one use of a live code: { ok, label } or { ok: false }. */
  async function redeem(code) {
    const h = A.sha256(String(code || '').trim().toUpperCase());
    const c = store.get().codes.find((x) => live(x) && A.sameHash(x.hash, h));
    if (!c) return { ok: false, reason: 'no-such-code' };
    await store.change(() => { c.used++; c.usedAt = (c.usedAt || []).concat(stamp()).slice(-KEEP_USES); });
    return { ok: true, label: c.label };
  }
  // Create a site key for future requests.
  async function makeKey(name) {
    const n = text(name, 60);
    if (!n) return { ok: false, reason: 'name' };
    if (store.get().keys.filter((k) => !k.revokedAt).length >= MAX_SITE_KEYS) return { ok: false, reason: 'too-many-keys' };
    const key = 'hs_' + crypto.randomBytes(32).toString('base64url');
    const row = { id: crypto.randomBytes(6).toString('hex'), name: n, hash: A.sha256(key), at: stamp() };
    await store.change((bk) => { bk.keys.push(row); });
    return { ok: true, key, row: keyView(row) };
  }
  // Prevent further use of a site key.
  async function revokeKey(id) {
    const k = store.get().keys.find((x) => x.id === id);
    if (!k) return { ok: false, reason: 'not-found' };
    if (!k.revokedAt) await store.change(() => { k.revokedAt = stamp(); });
    return { ok: true, row: keyView(k) };
  }
  /** The live site key a bearer token is, or null. */
  function keyOf(token) {
    if (!SITE_KEY_SHAPE.test(String(token || ''))) return null;
    const h = A.sha256(token);
    return store.get().keys.find((k) => !k.revokedAt && A.sameHash(k.hash, h)) || null;
  }
  // Save the time of the latest key use.
  function used(k) { store.change(() => { k.lastAt = stamp(); }).catch(() => {}); }
  const viewAll = () => ({ ok: true, codes: store.get().codes.slice().reverse().slice(0, 500).map(view), keys: store.get().keys.map(keyView), damaged: store.damaged() });
  return { create, revoke, redeem, makeKey, revokeKey, keyOf, used, view: viewAll, flush: () => store.flush(), damaged: () => store.damaged() };
}
