// Flow: Group incoming browser faults and retain bounded examples for review.
// Works with: ./store.mjs.
// harness/admin/errors.mjs - THE PAGE ERRORS TILE: what broke in your users' browsers, grouped, before they tell you.
//
//   POST /api/errors              anyone, from a site listed in admin.tiles.json "site.errorsFrom" only
//                                 { v: 1, page, kind, message, file, line, col, stack } -> 204 (kept or dropped alike)
//                                 | 400 | 403 (not a listed site) | 405 | 413 | 429
//   GET  /api/admin/errors        (errors:read)  the groups
//   POST /api/admin/errors/fixed  (errors:read)  { key }: marked fixed; it opens again if it happens after
//
// THE REPORTER is harness/admin/public/report-errors.js: copy it into your site and load it first in each page's head
// with the Admin's address, <script src="/report-errors.js" data-to="https://admin.example.org"></script>. It sends no
// cookie and nothing about who, at most 5 reports a page load, each once, and only errors in your own site's files.
//
// WHAT IS KEPT, and nothing more (LESSONS.md S-8): the page's path (no query, no hash), the kind (error or rejection),
// the message (300 characters at most, anything like an address, a long token or a link's query taken out), the file
// and line (a listed site's files only, as a path), up to five frames of the stack in those files, the browser's name
// and major version and the system's family read from the User-Agent header (never the header itself), and the UTC
// day. The visitor's address is used in memory for the rate limit and never kept. An error with no file or frame of a
// listed site (a browser extension, "Script error.") is dropped.
//
// THE GROUPS: one per kind, file and message (numbers and ids folded, so "row 12" and "row 13" are one), each with its
// count, first and last time, latest example, pages and browsers (PER_GROUP each, the rest "(other)") and count by day.
//
// THE CEILINGS: per address IP_LIMIT reports in IP_WINDOW_MS (429); DAY_KEPT reports kept a UTC day for the whole site,
// the rest counted as dropped; a body over MAX_BODY is refused before it is read in full; MAX_GROUPS groups, a new one
// past that pushing out the one seen longest ago. A group not seen for KEEP_DAYS days is deleted (it is not an audit
// or a security record), so the privacy page can say 30 days.
//
// THE BOOK: errors.json in the Admin's folder (0600, atomic, harness/admin/store.mjs), written WRITE_MS after a change.
import path from 'node:path';
import crypto from 'node:crypto';
import { createStore } from './store.mjs';

// Supported categories of browser failure.
export const KINDS = Object.freeze(['error', 'rejection']);
// Request size limit for incoming reports.
export const MAX_BODY = 4 * 1024;
// Number of reports allowed per address.
export const IP_LIMIT = 30;
// Time window for per-address report limits.
export const IP_WINDOW_MS = 10 * 60 * 1000;
// Daily storage budget for reported faults.
export const DAY_KEPT = 5000;
// Limit on distinct error groups retained.
export const MAX_GROUPS = 500;
// Example budget for each error group.
export const PER_GROUP = 8;
// Age limit for saved error reports.
export const KEEP_DAYS = 30;
// Character limit for displayed error messages.
const MESSAGE_MAX = 300;
// Maximum frames retained from a stack trace.
const FRAMES_MAX = 5;
// Path length limit for reported locations.
const PATH_MAX = 200;
// Delay for combining changes into one write.
const WRITE_MS = 30 * 1000;
// Milliseconds per day for comparing timestamps.
const DAY_MS = 86400000;
// Fallback group for unmatched error reports.
const OTHER = '(other)';

/** A message as it is kept: one line, no control characters, no address, token or query string. */
export function cleanMessage(m) {
  return String(m == null ? '' : m)
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]+/g, ' ')
    .replace(/[^\s@'"<>()]+@[^\s@'"<>()]+\.[a-z]{2,}/gi, '(an address)')
    .replace(/(https?:\/\/[^\s'"<>)?#]+)[?#][^\s'"<>)]*/gi, '$1')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '(a token)')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MESSAGE_MAX);
}
/** The message with its numbers and ids folded, so the same bug at another row is the same group. */
export function foldMessage(m) {
  return cleanMessage(m)
    .replace(/https?:\/\/[^\s'"<>)]+/gi, (u) => { try { return new URL(u).pathname; } catch (err) { return '(a link)'; } })
    .replace(/\b[0-9a-f]{8,}\b/gi, ':id')
    .replace(/\d+(?:\.\d+)?/g, '#');
}
/** A page's path as it is kept: no query or hash, "/x/index.html" as "/x/", or null. */
export function cleanPage(p) {
  let s = String(p == null ? '' : p).split(/[?#]/)[0];
  if (!s.startsWith('/') || s.length > PATH_MAX || s.includes('..') || /[^A-Za-z0-9._~\-/%]/.test(s)) return null;
  if (s.endsWith('/index.html')) s = s.slice(0, -'index.html'.length);
  return s;
}
/** "Chrome 141 on Android": the browser's name and major version and the system's family, never the header itself. */
export function browserOf(ua) {
  const s = String(ua || '').slice(0, 512);
  const pick = (re) => { const x = re.exec(s); return x ? x[1] : null; };
  let name = null, v = null;
  if ((v = pick(/\bEdg(?:e|A|iOS)?\/(\d+)/))) name = 'Edge';
  else if ((v = pick(/\bSamsungBrowser\/(\d+)/))) name = 'Samsung Internet';
  else if ((v = pick(/\bOPR\/(\d+)/))) name = 'Opera';
  else if ((v = pick(/\b(?:Firefox|FxiOS)\/(\d+)/))) name = 'Firefox';
  else if ((v = pick(/\bCriOS\/(\d+)/))) name = 'Chrome';
  else if ((v = pick(/Chrome\/(\d+)/))) name = 'Chrome';
  else if ((v = pick(/\bVersion\/(\d+)[\d.]*(?: Mobile\/\S+)? Safari\//))) name = 'Safari';
  const os = /iPhone|iPod/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows'
    : /CrOS/.test(s) ? 'ChromeOS' : /Mac OS X|Macintosh/.test(s) ? 'Mac' : /Linux/.test(s) ? 'Linux' : 'another system';
  return (name ? name + ' ' + v : 'another browser') + ' on ' + os;
}
/** The listed sites' origins from admin.tiles.json "site": errorsFrom, else the site's own address. */
export function originsOf(site) {
  const raw = Array.isArray(site && site.errorsFrom) ? site.errorsFrom : site && site.url ? [site.url] : [];
  const out = [];
  for (const x of raw.slice(0, 20)) { try { const u = new URL(String(x)); if (u.protocol === 'https:' || u.protocol === 'http:') out.push(u.origin); } catch (err) { /* not an address */ } }
  return Array.from(new Set(out));
}
const dayOf = (t) => new Date(Math.floor(t / DAY_MS) * DAY_MS).toISOString().slice(0, 10);

/** `o`: dir, site () -> admin.tiles.json "site", now, log. */
export function createErrors(opts) {
  const o = opts || {};
  if (!o.dir) throw new Error('the Page errors tile needs the Admin\'s folder (dir)');
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const log = typeof o.log === 'function' ? o.log : () => {};
  const siteOf = typeof o.site === 'function' ? o.site : () => ({});
  const store = createStore(path.join(o.dir, 'errors.json'), { v: 1, groups: {}, days: {} }, log);
  const perIp = new Map();
  let timer = null;

  /** A frame or file of a listed site, as "/path" or "/path:line:col"; null when it is another site's. */
  function own(u, origins, withPlace) {
    const m = withPlace ? /^(https?:\/\/[^/\s]+)(\/[^:\s]{0,200}):(\d{1,7}):(\d{1,7})$/.exec(String(u || '')) : /^(https?:\/\/[^/\s]+)(\/[^\s]{0,200})$/.exec(String(u || ''));
    if (!m || !origins.includes(m[1].toLowerCase())) return null;
    const p = cleanPage(m[2]);
    if (!p) return null;
    return withPlace ? p + ':' + Number(m[3]) + ':' + Number(m[4]) : p;
  }
  const lineNo = (x) => { const n = Number(x); return Number.isInteger(n) && n >= 0 && n <= 1e7 ? n : 0; };
  // Count occurrences in the matching error group.
  function tally(m, k) {
    if (Object.prototype.hasOwnProperty.call(m, k) || Object.keys(m).filter((x) => x !== OTHER).length < PER_GROUP) m[k] = (m[k] || 0) + 1;
    else m[OTHER] = (m[OTHER] || 0) + 1;
  }
  // Remove expired groups and trim excess records.
  function prune(bk) {
    const t = now();
    const cut = new Date(t - KEEP_DAYS * DAY_MS).toISOString();
    const firstDay = dayOf(t - (KEEP_DAYS - 1) * DAY_MS);
    for (const [k, g] of Object.entries(bk.groups)) {
      if (g.last < cut) { delete bk.groups[k]; continue; }
      for (const d of Object.keys(g.days)) if (d < firstDay) delete g.days[d];
    }
    for (const d of Object.keys(bk.days)) if (d < firstDay) delete bk.days[d];
  }
  // Mark the error collection for persistence.
  function changed() {
    if (timer || store.damaged()) return;
    timer = setTimeout(() => { timer = null; store.change(prune).catch((err) => log('[errors] the book could not be written: ' + (err && err.message))); }, WRITE_MS);
    timer.unref();
  }

  /** One report, already parsed: { kept, key } or { kept: false, why }. */
  function take(b, ua, origins) {
    if (!b || typeof b !== 'object') return { kept: false, why: 'bad-shape' };
    if (!KINDS.includes(b.kind)) return { kept: false, why: 'bad-kind' };
    const page = cleanPage(b.page);
    if (!page) return { kept: false, why: 'bad-page' };
    const file = own(b.file, origins, false);
    const frames = [];
    for (const f of Array.isArray(b.stack) ? b.stack.slice(0, FRAMES_MAX * 2) : []) { const x = own(f, origins, true); if (x) frames.push(x); if (frames.length >= FRAMES_MAX) break; }
    const where = file || (frames.length ? frames[0].replace(/:\d+:\d+$/, '') : null);
    if (!where) return { kept: false, why: 'not-ours' };
    const message = cleanMessage(b.message) || '(no message)';
    const t = now();
    const bk = store.get();
    const day = dayOf(t);
    const dc = bk.days[day] || (bk.days[day] = { kept: 0, dropped: 0 });
    if (dc.kept >= DAY_KEPT) { dc.dropped++; changed(); return { kept: false, why: 'full-day' }; }
    dc.kept++;
    const key = crypto.createHash('sha256').update([b.kind, where, foldMessage(message)].join('\n')).digest('hex').slice(0, 16);
    let g = bk.groups[key];
    if (!g) {
      if (Object.keys(bk.groups).length >= MAX_GROUPS) {
        let oldest = null;
        for (const k of Object.keys(bk.groups)) if (!oldest || bk.groups[k].last < bk.groups[oldest].last) oldest = k;
        if (oldest) delete bk.groups[oldest];
      }
      g = bk.groups[key] = { key, kind: b.kind, file: where, first: new Date(t).toISOString(), count: 0, pages: {}, browsers: {}, days: {}, fixedAt: null };
    }
    g.count++;
    g.last = new Date(t).toISOString();
    g.message = message;
    g.line = file ? lineNo(b.line) : Number((frames[0] || '').split(':')[1]) || 0;
    g.col = file ? lineNo(b.col) : Number((frames[0] || '').split(':')[2]) || 0;
    g.stack = frames;
    tally(g.pages, page);
    tally(g.browsers, browserOf(ua));
    g.days[day] = (g.days[day] || 0) + 1;
    changed();
    return { kept: true, key };
  }

  /** The public route. Answers itself; never throws. */
  async function report(req, res, ip, readRaw) {
    const origins = originsOf(siteOf());
    const origin = String(req.headers.origin || '').toLowerCase();
    const listed = origins.includes(origin);
    const cors = listed ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    const answer = (status, extra) => { res.writeHead(status, Object.assign({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Length': 0 }, cors, extra || {})); res.end(); };
    if (req.method === 'OPTIONS') return listed ? answer(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' }) : answer(403);
    if (req.method !== 'POST') return answer(405, { Allow: 'POST, OPTIONS' });
    if (!listed) { req.resume(); return answer(403); }
    const t = now();
    const l = (perIp.get(ip) || []).filter((x) => t - x < IP_WINDOW_MS);
    if (l.length >= IP_LIMIT) { perIp.set(ip, l); req.resume(); return answer(429, { 'Retry-After': String(Math.ceil(IP_WINDOW_MS / 1000)) }); }
    l.push(t); perIp.set(ip, l);
    if (perIp.size > 10000) perIp.delete(perIp.keys().next().value);
    if (Number(req.headers['content-length'] || 0) > MAX_BODY) { req.resume(); return answer(413); }
    const raw = await readRaw(MAX_BODY);
    if (raw.tooBig) return answer(413);
    let b = null;
    try { b = JSON.parse(raw.text); } catch (err) { b = null; }
    if (!b || typeof b !== 'object' || Array.isArray(b) || b.v !== 1) return answer(400);
    take(b, req.headers['user-agent'], origins);
    return answer(204);
  }

  const status = (g) => (!g.fixedAt ? 'open' : g.last > g.fixedAt ? 'back' : 'fixed');
  const sumDays = (days, from) => Object.entries(days || {}).reduce((s, [d, n]) => s + (d >= from ? n : 0), 0);
  const listOf = (m) => Object.entries(m || {}).sort((a, b) => b[1] - a[1] || (a[0] === OTHER) - (b[0] === OTHER)).map(([k, n]) => ({ name: k, n }));
  // Prepare grouped errors for the dashboard.
  function view() {
    const bk = store.get();
    prune(bk);
    const t = now();
    const today = dayOf(t), week = dayOf(t - 6 * DAY_MS);
    const groups = Object.values(bk.groups).map((g) => ({
      key: g.key, kind: g.kind, message: g.message, file: g.file, line: g.line, col: g.col, stack: g.stack || [], count: g.count,
      today: sumDays(g.days, today), week: sumDays(g.days, week), first: g.first, last: g.last, pages: listOf(g.pages), browsers: listOf(g.browsers),
      status: status(g), fixedAt: g.fixedAt || null,
    })).sort((a, b) => (a.status === 'fixed') - (b.status === 'fixed') || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0));
    const days = [];
    for (let i = 13; i >= 0; i--) { const d = dayOf(t - i * DAY_MS); const c = bk.days[d] || { kept: 0, dropped: 0 }; days.push({ day: d, kept: c.kept, dropped: c.dropped }); }
    return { ok: true, from: originsOf(siteOf()), groups, days, open: groups.filter((g) => g.status !== 'fixed').length, keepDays: KEEP_DAYS, damaged: store.damaged() };
  }
  // Record that a reported issue was addressed.
  async function fixed(key) {
    if (!/^[0-9a-f]{16}$/.test(String(key || '')) || !store.get().groups[key]) return { ok: false, reason: 'not-found' };
    await store.change((bk) => { bk.groups[key].fixedAt = new Date(now()).toISOString(); });
    return { ok: true };
  }
  // Write pending error changes to storage.
  async function flush() { if (timer) { clearTimeout(timer); timer = null; try { await store.change(prune); } catch (err) { /* logged by the next write */ } } await store.flush(); }
  return { report, take, view, fixed, flush, damaged: () => store.damaged() };
}
