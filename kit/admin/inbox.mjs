// Flow: Validate public submissions and organize them for staff follow-up.
// Works with: ../console/auth.mjs, ./store.mjs.
// harness/admin/inbox.mjs - THE FOUR INBOX TILES: Access requests, Contact, Help desk and Feedback. Each takes what
// people send from your site, and each is worked by your staff here.
//
//   POST /api/public/<kind>             anyone, from a site in admin.tiles.json "site.formsFrom" (or "site.url") only
//                                       kind: access | contact | helpdesk | feedback; the fields are in KINDS below
// -> 201 { ok, id } (helpdesk also { token }) | 400 { field } | 403 | 413 | 429 | 503
//   POST /api/public/helpdesk/view      { id, token } -> the ticket's state and the replies, for the person who sent it
//   POST /api/public/helpdesk/reply     { id, token, message } -> the person answers back
//   GET  /api/admin/inbox/<kind>        (<kind>:read)   the items, newest first, and the count by state
//   POST /api/admin/inbox/<kind>/update (<kind>:write)  { id, status?, note?, reply? } a state, a staff note, a reply
//   POST /api/admin/inbox/access/decide (access:write, a fresh code) { id, decision }: approved makes an invite code
//   POST /api/admin/inbox/<kind>/forget (owner, a fresh code) { id }: what names the person is wiped (S-16)
//   GET  /api/admin/feedback/shot?id=   (feedback:read) a feedback's screenshot
//
// THE ADMIN SENDS NOTHING. It never mails anyone: an answer to a contact message goes out from your own mailbox, an
// approved access request's invite code is handed over by your staff, and a help desk reply is read by the person on
// your site with the ticket's private token (harness/admin/public/send-form.js shows how).
//
// THE LIMITS, each for its own abuse (LESSONS.md S-8, S-14): only the sites you list; a hidden "website" field that
// only a robot fills (the item is dropped and answered as if kept); per address PER_IP_HOUR sends an hour; per kind a
// DAY_CAP a UTC day and OPEN_CAP open items, past which it refuses (503) and never trims; a body over the kind's size
// is refused before it is read in full. A screenshot is a PNG, JPEG or WebP data URL checked by its first bytes.
//
// KEEPING (S-7, the number is here and nowhere else): an item closed (or decided) KEEP_DAYS ago is deleted with its
// screenshot. Open items stay. Say so on your privacy page. The owner can forget a person's item at any time.
//
// THE BOOKS: inbox-<kind>.json in the Admin's folder, screenshots in feedback-shots/ (0600, atomic).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import * as A from '../console/auth.mjs';
import { createStore } from './store.mjs';

const line = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const para = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

/** Each kind: its fields (name, max, required, multi-line), its states (the first is new, the last ones close it). */
export const KINDS = Object.freeze({
  access: { name: 'Access requests', fields: [['name', 80, true], ['contact', 120, true], ['about', 1000, false, true]], statuses: ['waiting', 'waitlist', 'approved', 'denied'], closed: ['approved', 'denied'], keepDays: 365, maxBody: 8 * 1024, perIp: 3, dayCap: 300 },
  contact: { name: 'Contact', fields: [['name', 80, true], ['contact', 120, true], ['subject', 120, false], ['message', 3000, true, true]], statuses: ['new', 'review', 'responded', 'closed'], closed: ['closed'], keepDays: 365, maxBody: 8 * 1024, perIp: 5, dayCap: 500 },
  helpdesk: { name: 'Help desk', fields: [['name', 80, true], ['contact', 120, false], ['subject', 120, true], ['message', 3000, true, true]], statuses: ['open', 'answered', 'waiting', 'closed'], closed: ['closed'], keepDays: 365, maxBody: 8 * 1024, perIp: 5, dayCap: 500 },
  feedback: { name: 'Feedback', fields: [['page', 200, false], ['build', 40, false], ['message', 2000, true, true]], statuses: ['new', 'seen', 'done'], closed: ['done'], keepDays: 180, maxBody: 600 * 1024, perIp: 20, dayCap: 1000 },
});
export const PER_IP_WINDOW_MS = 3600000;
export const OPEN_CAP = 5000;
export const MAX_SHOT = 400 * 1024;
const MAX_NOTES = 50;
const MAX_REPLIES = 100;
const NOTE_MAX = 2000;
const DAY_MS = 86400000;
const SHOT_TYPES = { png: [0x89, 0x50, 0x4e, 0x47], jpeg: [0xff, 0xd8, 0xff], webp: [0x52, 0x49, 0x46, 0x46] };

/** The sites that may send forms: "formsFrom", else the site's own address. */
export function formOrigins(site) {
  const raw = Array.isArray(site && site.formsFrom) ? site.formsFrom : site && site.url ? [site.url] : [];
  const out = [];
  for (const x of raw.slice(0, 20)) { try { const u = new URL(String(x)); if (u.protocol === 'https:' || u.protocol === 'http:') out.push(u.origin); } catch (err) { /* not an address */ } }
  return Array.from(new Set(out));
}

/** A screenshot from a data URL: { ext, buf } or null when it is not a picture of a kind it takes. */
export function cleanShot(v) {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ''));
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > MAX_SHOT) return null;
  const want = SHOT_TYPES[m[1]];
  if (!want.every((b, i) => buf[i] === b)) return null;
  if (m[1] === 'webp' && buf.subarray(8, 12).toString('latin1') !== 'WEBP') return null;
  return { ext: m[1] === 'jpeg' ? 'jpg' : m[1], buf };
}

/** `o`: dir, site () -> admin.tiles.json "site", now, log. */
export function createInbox(opts) {
  const o = opts || {};
  if (!o.dir) throw new Error('the inbox tiles need the Admin\'s folder (dir)');
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const log = typeof o.log === 'function' ? o.log : () => {};
  const siteOf = typeof o.site === 'function' ? o.site : () => ({});
  const shots = path.join(o.dir, 'feedback-shots');
  fs.mkdirSync(shots, { recursive: true, mode: 0o700 });
  const stores = {};
  for (const k of Object.keys(KINDS)) stores[k] = createStore(path.join(o.dir, 'inbox-' + k + '.json'), { v: 1, items: [], days: {} }, log);
  const perIp = new Map();
  const stamp = () => new Date(now()).toISOString();
  const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
  const find = (kind, id) => stores[kind].get().items.find((x) => x.id === id) || null;

  /** Deletes what is past its keeping time: an item closed KEEP_DAYS ago, its screenshot, old day counts. */
  function prune(kind, bk) {
    const cut = now() - KINDS[kind].keepDays * DAY_MS;
    const gone = bk.items.filter((x) => x.closedAt && Date.parse(x.closedAt) < cut);
    if (gone.length) bk.items = bk.items.filter((x) => !gone.includes(x));
    for (const x of gone) if (x.shot) fsp.rm(path.join(shots, x.shot), { force: true }).catch(() => {});
    const first = dayOf(now() - 30 * DAY_MS);
    for (const d of Object.keys(bk.days || {})) if (d < first) delete bk.days[d];
    return gone.length;
  }
  const view = (kind, x) => {
    const out = { id: x.id, at: x.at, status: x.status, closedAt: x.closedAt || null, forgotten: !!x.forgotten, notes: x.notes || [], fields: x.fields };
    if (kind === 'helpdesk') out.replies = x.replies || [];
    if (kind === 'feedback') out.shot = !!x.shot;
    if (kind === 'access') out.code = x.code || null;
    return out;
  };

  // ---- what anyone may send ----------------------------------------------------------------------------------------
  /** The public routes. Answers itself; never throws. */
  async function intake(req, res, kind, sub, ip, readRaw) {
    const origins = formOrigins(siteOf());
    const origin = String(req.headers.origin || '').toLowerCase();
    const listed = origins.includes(origin);
    const cors = listed ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    const answer = (status, payload, extra) => {
      const body = payload ? JSON.stringify(payload) : '';
      res.writeHead(status, Object.assign({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Length': Buffer.byteLength(body) }, payload ? { 'Content-Type': 'application/json; charset=utf-8' } : {}, cors, extra || {}));
      res.end(body);
    };
    const K = KINDS[kind];
    if (!K || (sub && !(kind === 'helpdesk' && (sub === 'view' || sub === 'reply')))) { req.resume(); return answer(404, { ok: false, reason: 'not-found' }); }
    if (req.method === 'OPTIONS') return listed ? answer(204, null, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' }) : answer(403);
    if (req.method !== 'POST') { req.resume(); return answer(405, { ok: false, reason: 'method' }, { Allow: 'POST, OPTIONS' }); }
    if (!listed) { req.resume(); return answer(403, { ok: false, reason: 'not-a-listed-site' }); }
    const t = now();
    const rk = kind + (sub ? '/' + sub : '') + ' ' + ip;
    const limit = sub === 'view' ? 60 : sub === 'reply' ? 20 : K.perIp;
    const l = (perIp.get(rk) || []).filter((x) => t - x < PER_IP_WINDOW_MS);
    if (l.length >= limit) { perIp.set(rk, l); req.resume(); return answer(429, { ok: false, reason: 'rate' }, { 'Retry-After': '3600' }); }
    l.push(t); perIp.set(rk, l);
    if (perIp.size > 20000) perIp.delete(perIp.keys().next().value);
    const max = sub ? 8 * 1024 : K.maxBody;
    if (Number(req.headers['content-length'] || 0) > max) { req.resume(); return answer(413, { ok: false, reason: 'too-big' }); }
    const raw = await readRaw(max);
    if (raw.tooBig) return answer(413, { ok: false, reason: 'too-big' });
    let b = null;
    try { b = JSON.parse(raw.text); } catch (err) { b = null; }
    if (!b || typeof b !== 'object' || Array.isArray(b)) return answer(400, { ok: false, reason: 'bad-json' });
    const store = stores[kind];
    if (store.damaged()) return answer(503, { ok: false, reason: 'unavailable' });

    if (sub) {
      const x = typeof b.id === 'string' ? find(kind, b.id) : null;
      if (!x || !x.token || x.forgotten || !A.sameHash(x.token, A.sha256(String(b.token || '')))) return answer(404, { ok: false, reason: 'not-found' });
      if (sub === 'reply') {
        const msg = para(b.message, 3000);
        if (!msg) return answer(400, { ok: false, reason: 'bad-field', field: 'message' });
        if ((x.replies || []).length >= MAX_REPLIES) return answer(409, { ok: false, reason: 'too-many-replies' });
        try { await store.change(() => { x.replies = (x.replies || []).concat({ from: 'person', at: stamp(), text: msg }); x.status = 'open'; x.closedAt = null; }); } catch (err) { return answer(503, { ok: false, reason: 'not-saved' }); }
      }
      return answer(200, { ok: true, id: x.id, status: x.status, subject: x.fields.subject, at: x.at, replies: (x.replies || []).map((r) => ({ from: r.from === 'person' ? 'you' : 'the team', at: r.at, text: r.text })) });
    }

    if (b.website) return answer(201, { ok: true, id: crypto.randomBytes(6).toString('hex') });   // a robot: dropped
    const fields = {};
    for (const [name, maxLen, required, multi] of K.fields) {
      const v = multi ? para(b[name], maxLen) : line(b[name], maxLen);
      if (required && !v) return answer(400, { ok: false, reason: 'bad-field', field: name });
      if (v) fields[name] = v;
    }
    if (kind === 'feedback' && b.rating != null) { const r = Number(b.rating); if (!Number.isInteger(r) || r < 1 || r > 5) return answer(400, { ok: false, reason: 'bad-field', field: 'rating' }); fields.rating = r; }
    let shot = null;
    if (kind === 'feedback' && b.screenshot) { shot = cleanShot(b.screenshot); if (!shot) return answer(400, { ok: false, reason: 'bad-field', field: 'screenshot' }); }
    const bk = store.get();
    const day = dayOf(t);
    if (((bk.days || {})[day] || 0) >= K.dayCap) return answer(503, { ok: false, reason: 'full-today' });
    if (bk.items.filter((x) => !x.closedAt).length >= OPEN_CAP) return answer(503, { ok: false, reason: 'full' });
    const id = crypto.randomBytes(6).toString('hex');
    const token = kind === 'helpdesk' ? A.newToken() : null;
    const item = { id, at: stamp(), status: K.statuses[0], fields, notes: [] };
    if (token) { item.token = A.sha256(token); item.replies = []; }
    try {
      if (shot) { item.shot = id + '.' + shot.ext; await fsp.writeFile(path.join(shots, item.shot), shot.buf, { mode: 0o600 }); }
      await store.change((x) => { x.days = x.days || {}; x.days[day] = (x.days[day] || 0) + 1; x.items.push(item); prune(kind, x); });
    } catch (err) {
      if (item.shot) fsp.rm(path.join(shots, item.shot), { force: true }).catch(() => {});
      return answer(503, { ok: false, reason: 'not-saved' });
    }
    return answer(201, Object.assign({ ok: true, id }, token ? { token } : {}));
  }

  // ---- what staff do ---------------------------------------------------------------------------------------------
  function list(kind) {
    const bk = stores[kind].get();
    const counts = {};
    for (const s of KINDS[kind].statuses) counts[s] = 0;
    for (const x of bk.items) counts[x.status] = (counts[x.status] || 0) + 1;
    return { ok: true, kind, name: KINDS[kind].name, statuses: KINDS[kind].statuses, keepDays: KINDS[kind].keepDays, counts, from: formOrigins(siteOf()),
      items: bk.items.slice().reverse().slice(0, 500).map((x) => view(kind, x)), damaged: stores[kind].damaged() };
  }
  /** A state, a note and (help desk) a reply, by `by`. { ok, item } or { ok: false, reason }. */
  async function update(kind, id, change, by) {
    const K = KINDS[kind];
    const x = find(kind, id);
    if (!x) return { ok: false, reason: 'not-found' };
    if (x.forgotten) return { ok: false, reason: 'forgotten' };
    const status = change.status == null || change.status === '' ? null : String(change.status);
    if (status && (!K.statuses.includes(status) || (kind === 'access' && (status === 'approved' || status === 'denied')))) return { ok: false, reason: 'status' };
    const note = para(change.note, NOTE_MAX);
    const reply = kind === 'helpdesk' ? para(change.reply, 3000) : '';
    if (!status && !note && !reply) return { ok: false, reason: 'nothing' };
    if (note && (x.notes || []).length >= MAX_NOTES) return { ok: false, reason: 'too-many-notes' };
    if (reply && (x.replies || []).length >= MAX_REPLIES) return { ok: false, reason: 'too-many-replies' };
    await stores[kind].change(() => {
      if (note) x.notes = (x.notes || []).concat({ by, at: stamp(), text: note });
      if (reply) x.replies = (x.replies || []).concat({ from: 'staff', by, at: stamp(), text: reply });
      const next = status || (reply ? 'answered' : null);
      if (next) { x.status = next; x.closedAt = K.closed.includes(next) ? stamp() : null; }
    });
    return { ok: true, item: view(kind, x) };
  }
  /** An access request decided: approved, denied or waitlist. `makeCode` (label) -> { code } for an approval. */
  async function decide(id, decision, by, makeCode) {
    const x = find('access', id);
    if (!x) return { ok: false, reason: 'not-found' };
    if (x.forgotten) return { ok: false, reason: 'forgotten' };
    if (!['approved', 'denied', 'waitlist'].includes(decision)) return { ok: false, reason: 'decision' };
    if (x.status === 'approved') return { ok: false, reason: 'decided-already' };
    let code = null;
    if (decision === 'approved') { const c = await makeCode('access request ' + x.id + ': ' + (x.fields.name || '')); if (!c.ok) return c; code = c.code; }
    await stores.access.change(() => {
      x.status = decision; x.closedAt = KINDS.access.closed.includes(decision) ? stamp() : null;
      x.notes = (x.notes || []).concat({ by, at: stamp(), text: decision === 'approved' ? 'Approved: a one-use invite code was made, good for 30 days.' : decision === 'denied' ? 'Denied.' : 'Put on the waitlist.' });
      if (code) x.code = code.slice(0, 4) + '...';
    });
    return Object.assign({ ok: true, item: view('access', x) }, code ? { code } : {});
  }
  /** Wipes what names the person (S-16): the fields, the replies, the screenshot. The item's id, state and dates
   * stay. */
  async function forget(kind, id, by) {
    const x = find(kind, id);
    if (!x) return { ok: false, reason: 'not-found' };
    if (x.shot) await fsp.rm(path.join(shots, x.shot), { force: true }).catch(() => {});
    await stores[kind].change(() => {
      x.fields = {}; x.replies = x.replies ? [] : undefined; x.token = null; x.shot = null; x.forgotten = true;
      x.notes = [{ by, at: stamp(), text: 'Forgotten: what named the person was wiped.' }];
      if (!x.closedAt) { x.status = KINDS[kind].closed[KINDS[kind].closed.length - 1]; x.closedAt = stamp(); }
    });
    return { ok: true, item: view(kind, x) };
  }
  /** A feedback's screenshot: { type, buf } or null. */
  async function shot(id) {
    const x = find('feedback', id);
    if (!x || !x.shot || !/^[0-9a-f]{12}\.(png|jpg|webp)$/.test(x.shot)) return null;
    try { return { type: { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[x.shot.split('.')[1]], buf: await fsp.readFile(path.join(shots, x.shot)) }; } catch (err) { return null; }
  }
  /** Runs the keeping rule on every kind (the Admin calls it once a day and at start). */
  async function sweep() { for (const k of Object.keys(KINDS)) { if (stores[k].damaged()) continue; const bk = stores[k].get(); const before = bk.items.length; prune(k, bk); if (bk.items.length !== before) await stores[k].change(() => {}).catch(() => {}); } }
  const waiting = () => ({ access: stores.access.get().items.filter((x) => x.status === 'waiting').length, contact: stores.contact.get().items.filter((x) => x.status === 'new').length,
    helpdesk: stores.helpdesk.get().items.filter((x) => x.status === 'open').length, feedback: stores.feedback.get().items.filter((x) => x.status === 'new').length });
  return { intake, list, update, decide, forget, shot, sweep, waiting, flush: async () => { for (const k of Object.keys(stores)) await stores[k].flush(); } };
}
