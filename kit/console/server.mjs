// Flow: Authenticate submissions and route console requests to the stored run data.
// Works with: ./auth.mjs, ./book.mjs, ./speed.mjs.
// harness/console/server.mjs - THE HARNESS CONSOLE: the log of every check run, ours and the hosted CI's, each change's
// four lights, the meters, "what needs you", the runner keys, and the manual. One Node process, no packages.
//
//   npm run harness:console                          start it (HARNESS_CONSOLE_PORT, default 8787, on 127.0.0.1)
//   node harness/console/server.mjs --reset-owner    on the console's own machine only: forget the owner's sign-in
//                                                    (runs and keys stay), so the next start prints a new setup code
//
// IT KEEPS THE LOG AND NEVER RUNS A CHECK (LESSONS.md P-8): it can sit on the same host as your app, because nothing
// here empties a folder or starts a suite.
//
// THE LOCKS (LESSONS.md S-1, S-2, S-10, S-15):
//   - one owner, made once with a one-time setup code that only the console's own log shows (60 minutes), a password
//     of 12 characters or more (scrypt) and an authenticator app (6-digit codes, each good once);
//   - sign-in takes all three; 10 failed tries from one address in 15 minutes, or 10 in a row on the account, wait 15
//     minutes; a session is a random cookie (HttpOnly, SameSite=Strict, Secure on https) kept as its SHA-256, 12 hours;
//   - making or cancelling a runner key takes a fresh code; a key is shown once and kept as its SHA-256; 10 at most;
//     each sends 240 runs an hour at most and can only add runs, deploys and the read map;
//   - every POST from the page carries the X-Harness-Console header and JSON, so another site's form cannot send one;
//     a request is checked for who sends it before its body is read for meaning;
//   - every page answer has a strict Content-Security-Policy (no inline script, nothing from another origin).
//
// THE ADMIN PACKAGE (harness/admin/server.mjs) runs this console inside it as its Console tile, at /console/, with the
// same owner, sessions and runner keys; `onRun` lets it put a red run on the Team board, `onDeploy` lets it
// smoke-test a deploy.
//
// SETTINGS (environment): HARNESS_CONSOLE_PORT (8787), HARNESS_CONSOLE_HOST (127.0.0.1; put the console behind your
// https proxy and keep this), HARNESS_CONSOLE_DATA (the book's folder, default .harness-console beside harness/),
// HARNESS_TRUST_PROXY=1 (read the client's address and https from your proxy's X-Forwarded-For and -Proto).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as A from './auth.mjs';
import * as B from './book.mjs';
import * as SP from './speed.mjs';
import * as FL from './flow.mjs';

// Directory of this module for resolving adjacent files.
const HERE = path.dirname(fileURLToPath(import.meta.url));
// Directory containing console assets for the browser.
const PUBLIC = path.join(HERE, 'public');
// Location of the installed reference manual.
const MANUAL = path.join(path.dirname(HERE), 'manual');
// Storage filename for run history.
const BOOK_FILE = 'console.json';
// Storage filename for the suite dependency map.
const MAP_FILE = 'map.json';
// Request size ceiling for incoming run reports.
const MAX_RUN_BODY = 512 * 1024;
// Byte limit for uploaded dependency maps.
const MAX_MAP_BODY = B.MAX_MAP_BYTES + 1024;
// Maximum size of an interactive form submission.
const MAX_FORM_BODY = 4096;
// Access key limit for this console.
const MAX_KEYS = 10;
// Hourly request quota for a client.
const RATE_PER_HOUR = 240;
// Lifetime of a signed-in session.
const SESSION_MS = 12 * 60 * 60 * 1000;
// Bound on concurrently stored sessions.
const MAX_SESSIONS = 20;
// Time allowed to complete console setup.
const SETUP_MS = 60 * 60 * 1000;
// Time allowed to finish sign-in.
const PENDING_MS = 10 * 60 * 1000;
// Window for counting authentication failures.
const FAIL_WINDOW_MS = 15 * 60 * 1000;
// Threshold for rejecting repeated failed attempts.
const FAIL_LIMIT = 10;
// Storage ceiling for the run ledger.
const MAX_BOOK_BYTES = 96 * 1024 * 1024;
// Name pattern used when registering access.
const NAME_SHAPE = /^[A-Za-z0-9._-]{3,40}$/;

// Allowlist of static resources served by the console.
const STATIC = {
  '/': [PUBLIC, 'index.html', 'text/html; charset=utf-8'],
  '/index.html': [PUBLIC, 'index.html', 'text/html; charset=utf-8'],
  '/console/': [PUBLIC, 'index.html', 'text/html; charset=utf-8'],
  '/console.js': [PUBLIC, 'console.js', 'text/javascript; charset=utf-8'],
  '/console.css': [PUBLIC, 'console.css', 'text/css; charset=utf-8'],
  '/manual/install.html': [MANUAL, 'install.html', 'text/html; charset=utf-8'],
  '/manual/design.html': [MANUAL, 'design.html', 'text/html; charset=utf-8'],
  '/manual/manual.css': [MANUAL, 'manual.css', 'text/css; charset=utf-8'],
  '/manual/studio-mark.png': [MANUAL, 'studio-mark.png', 'image/png'],
  '/manual/art/emblem.webp': [MANUAL, 'art/emblem.webp', 'image/webp'],
  '/manual/art/yard.jpg': [MANUAL, 'art/yard.jpg', 'image/jpeg'],
  '/manual/art/yardmaster-pass.webp': [MANUAL, 'art/yardmaster-pass.webp', 'image/webp'],
  '/manual/art/yardmaster-stop.webp': [MANUAL, 'art/yardmaster-stop.webp', 'image/webp'],
};
// Content policy applied to console responses.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; " +
  "frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

/** A counter of failures per name in a sliding window: `blocked(name)` once FAIL_LIMIT land inside FAIL_WINDOW_MS. */
function failures(now) {
  const seen = new Map();
  const live = (k) => (seen.get(k) || []).filter((t) => now() - t < FAIL_WINDOW_MS);
  return {
    note(k) { const l = live(k); l.push(now()); seen.set(k, l); if (seen.size > 10000) seen.delete(seen.keys().next().value); },
    blocked(k) { const l = live(k); seen.set(k, l); return l.length >= FAIL_LIMIT; },
    clear(k) { seen.delete(k); },
  };
}

// Create the local console and its request handlers.
export function createConsole(opts) {
  const o = opts || {};
  if (!o.dir) throw new Error('no folder for the console\'s book');
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const log = typeof o.log === 'function' ? o.log : (line) => console.log(line);
  const project = B.text(o.project || '', 80);
  const branch = String(o.branch || 'main');
  const limits = SP.limitsOf(o.speed).limits;   // harness.config.json "speed" (LESSONS.md P-40)
  const trustProxy = o.trustProxy === true;
  const file = path.join(o.dir, BOOK_FILE);
  const mapFile = path.join(o.dir, MAP_FILE);
  fs.mkdirSync(o.dir, { recursive: true, mode: 0o700 });

  let book = { v: 1, owner: null, sessions: [], keys: [], runs: [], deploys: [] };
  let damaged = false;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.runs) || !Array.isArray(parsed.keys)) throw new Error('not a console book');
    book = { v: 1, owner: parsed.owner || null, sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [], keys: parsed.keys, runs: parsed.runs, deploys: Array.isArray(parsed.deploys) ? parsed.deploys : [] };
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      damaged = true;
      log('[console] ' + file + ' could not be read (' + err.message + '); it is left alone and nothing is written until it is fixed or moved');
    }
  }

  // ONE CHANGE AT A TIME (LESSONS.md S-13): each change and its write run in one queue, so nothing lands between a
  // change and its write, and a failed write undoes only that change (the change returns its own undo).
  let queue = Promise.resolve();
  // Serialize updates to the console state.
  function change(fn) {
    const job = queue.then(async () => {
      if (damaged) throw Object.assign(new Error('the book is damaged'), { reason: 'book-damaged' });
      const undo = fn(book);
      const body = JSON.stringify(book);
      if (Buffer.byteLength(body) > MAX_BOOK_BYTES) { if (undo) undo(); throw Object.assign(new Error('the book is full'), { reason: 'book-full' }); }
      const tmp = file + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
      try {
        await fsp.writeFile(tmp, body, { mode: 0o600 });
        await fsp.rename(tmp, file);
      } catch (err) {
        if (undo) undo();
        try { await fsp.rm(tmp, { force: true }); } catch (e) { /* not there */ }
        throw Object.assign(err, { reason: 'not-saved' });
      }
    });
    queue = job.catch(() => {});
    return job;
  }

  // The first owner's one-time setup code: in memory and in this process's log only.
  let setup = null;
  let pending = null;
  // Prepare a fresh enrollment for console access.
  function newSetup() {
    const code = A.newSetupCode();
    setup = { hash: A.sha256(code), exp: now() + SETUP_MS };
    if (typeof o.onSetupCode === 'function') o.onSetupCode(code);
    else log('[console] No owner yet. Open the console and make the owner with this one-time setup code (good for 60 minutes; restart the console for a new one): ' + code);
  }
  if (!book.owner && !damaged) newSetup();

  const byIp = failures(now);
  const byAccount = failures(now);
  const perKey = new Map();

  // Resolve the originating address for a request.
  function ipOf(req) {
    if (trustProxy) {
      const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
      if (xff.length) return xff[xff.length - 1];
    }
    return (req.socket && req.socket.remoteAddress) || '';
  }
  const isSecure = (req) => !!(req.socket && req.socket.encrypted) || (trustProxy && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https');

  // Set the response policy for console resources.
  function headers(req, extra) {
    const h = {
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
      'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    };
    if (isSecure(req)) h['Strict-Transport-Security'] = 'max-age=31536000';
    return Object.assign(h, extra || {});
  }
  // Send structured data with the requested status.
  function json(req, res, status, payload, extra) {
    if (res.headersSent) return;
    const body = JSON.stringify(payload);
    res.writeHead(status, headers(req, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' }, extra || {})));
    res.end(body);
  }
  // Collect a request within its byte limit.
  function readBody(req, max) {
    return new Promise((resolve) => {
      const chunks = [];
      let size = 0, done = false;
      req.on('data', (c) => { if (done) return; size += c.length; if (size > max) { done = true; resolve({ tooBig: true }); req.resume(); return; } chunks.push(c); });
      req.on('end', () => {
        if (done) return; done = true;
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw) return resolve({ value: {} });
        try { const v = JSON.parse(raw); resolve({ value: v && typeof v === 'object' && !Array.isArray(v) ? v : null }); } catch (err) { resolve({ value: null }); }
      });
      req.on('error', () => { if (!done) { done = true; resolve({ value: null }); } });
    });
  }
  // Read the requested cookie from the incoming headers.
  function cookieOf(req, name) {
    for (const part of String(req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
    }
    return '';
  }
  // Find the active session for the request.
  function sessionOf(req) {
    const tok = cookieOf(req, 'hc_session');
    if (!tok || tok.length > 100 || !book.owner) return null;
    const h = A.sha256(tok);
    const s = book.sessions.find((x) => A.sameHash(x.h, h));
    return s && s.exp > now() ? s : null;
  }
  // Format the cookie for the current session.
  function sessionCookie(req, token, maxAge) {
    return 'hc_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + (isSecure(req) ? '; Secure' : '');
  }
  /** The page's POSTs: JSON with the console's own header, from this origin. Nothing else may change anything. */
  function fromPage(req) {
    if (req.headers['x-harness-console'] !== '1') return false;
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return false;
    const origin = req.headers.origin;
    if (origin && origin !== 'null') {
      try { if (new URL(origin).host !== req.headers.host) return false; } catch (err) { return false; }
    }
    return true;
  }
  // Register a session after successful authentication.
  async function newSession(req) {
    const token = A.newToken();
    await change((bk) => {
      const before = bk.sessions;
      bk.sessions = bk.sessions.filter((s) => s.exp > now()).concat({ h: A.sha256(token), exp: now() + SESSION_MS, at: new Date(now()).toISOString() }).slice(-MAX_SESSIONS);
      return () => { bk.sessions = before; };
    });
    return sessionCookie(req, token, SESSION_MS / 1000);
  }
  /** A fresh authenticator code for the owner: good once, then the step is spent. */
  async function freshCode(code) {
    const step = A.checkCode(book.owner.totp, code, now(), book.owner.lastStep);
    if (step === null) return false;
    await change((bk) => { const was = bk.owner.lastStep; bk.owner.lastStep = step; return () => { bk.owner.lastStep = was; }; });
    return true;
  }
  const keyView = (k) => ({ id: k.id, name: k.name, at: k.at, lastAt: k.lastAt || null, runs: k.runs || 0, revokedAt: k.revokedAt || null });
  // Resolve the key supplied with a request.
  function keyOf(req) {
    const m = /^Bearer (\S+)$/.exec(String(req.headers.authorization || ''));
    if (!m || !A.KEY_SHAPE.test(m[1])) return null;
    const h = A.sha256(m[1]);
    return book.keys.find((k) => !k.revokedAt && A.sameHash(k.hash, h)) || null;
  }
  // Check the quota for the requesting client.
  function overRate(key) {
    const list = (perKey.get(key.id) || []).filter((t) => now() - t < 3600000);
    if (list.length >= RATE_PER_HOUR) { perKey.set(key.id, list); return true; }
    list.push(now()); perKey.set(key.id, list);
    return false;
  }
  const fail = (req, res, status, reason, extra) => json(req, res, status, Object.assign({ ok: false, reason }, extra || {}));
  const saved = (err) => (err && err.reason) || 'not-saved';

  // ---- the runner keys' routes: add a run, a deploy, the read map --------------------------------------------------
  async function keyRoute(req, res, pathname) {
    const ip = ipOf(req);
    if (byIp.blocked('key ' + ip)) return fail(req, res, 429, 'throttled');
    const key = keyOf(req);
    if (!key) { byIp.note('key ' + ip); return fail(req, res, 401, 'no-key'); }
    if (pathname === '/api/harness/map' && req.method === 'GET') {
      try {
        const m = JSON.parse(await fsp.readFile(mapFile, 'utf8'));
        return json(req, res, 200, { ok: true, gz: m.gz, at: m.at, run: m.run });
      } catch (err) { return fail(req, res, 404, 'no-map'); }
    }
    // the Flow log's force list (LESSONS.md P-42): what every precheck must run now; a read, like the map
    if (pathname === '/api/harness/flow' && req.method === 'GET') return json(req, res, 200, { ok: true, force: FL.flowLog(book.runs, now(), branch).force });
    if (req.method !== 'POST') return fail(req, res, 405, 'method', { Allow: 'POST' });
    if (overRate(key)) return fail(req, res, 429, 'rate');
    const body = await readBody(req, pathname === '/api/harness/map' ? MAX_MAP_BODY : MAX_RUN_BODY);
    if (body.tooBig) return fail(req, res, 413, 'too-big');
    if (!body.value) return fail(req, res, 400, 'bad-json');
    const stamp = new Date(now()).toISOString();
    const used = (bk) => { const k = bk.keys.find((x) => x.id === key.id); const was = { lastAt: k.lastAt, runs: k.runs }; k.lastAt = stamp; k.runs = (k.runs || 0) + 1; return () => { k.lastAt = was.lastAt; k.runs = was.runs; }; };
    if (pathname === '/api/harness/runs') {
      const c = B.cleanRun(body.value.run);
      if (!c.ok) return fail(req, res, 400, 'bad-run', { field: c.field });
      const run = Object.assign({ id: crypto.randomBytes(9).toString('hex'), at: stamp, key: key.id }, c.run);
      try {
        await change((bk) => {
          // a sender's second post replaces its first, and only a run the same key sent
          const i = B.sameRunIndex(bk.runs.filter((r) => r.key === key.id), run);
          const at = i < 0 ? -1 : bk.runs.indexOf(bk.runs.filter((r) => r.key === key.id)[i]);
          const before = { runs: bk.runs.slice(), deploys: bk.deploys.slice() };
          if (at >= 0) { run.id = bk.runs[at].id; bk.runs[at] = run; } else bk.runs.push(run);
          B.prune(bk, now());
          const back = used(bk);
          return () => { bk.runs = before.runs; bk.deploys = before.deploys; back(); };
        });
      } catch (err) { return fail(req, res, err.reason === 'book-full' ? 409 : 503, saved(err)); }
      if (typeof o.onRun === 'function') { try { await o.onRun(run); } catch (err) { log('[console] the run hook failed: ' + (err && err.message)); } }
      return json(req, res, 201, { ok: true, id: run.id });
    }
    if (pathname === '/api/harness/deploys') {
      const commit = String(body.value.commit || '').toLowerCase();
      if (!/^[0-9a-f]{40}$/.test(commit)) return fail(req, res, 400, 'bad-commit');
      let fresh = false;
      try {
        await change((bk) => {
          const before = bk.deploys.slice();
          const last = bk.deploys[bk.deploys.length - 1];
          if (!last || last.commit !== commit) { bk.deploys.push({ commit, at: stamp, host: B.text(body.value.host, 60) }); fresh = true; }
          B.prune(bk, now());
          const back = used(bk);
          return () => { bk.deploys = before; back(); };
        });
      } catch (err) { return fail(req, res, 503, saved(err)); }
      // a new deploy, after it is saved: the Admin's Server health tile runs its smoke test on it (never awaited here)
      if (fresh && typeof o.onDeploy === 'function') { try { Promise.resolve(o.onDeploy({ commit, at: stamp })).catch((err) => log('[console] the deploy hook failed: ' + (err && err.message))); } catch (err) { log('[console] the deploy hook failed: ' + (err && err.message)); } }
      return json(req, res, 201, { ok: true });
    }
    if (pathname === '/api/harness/map') {
      const c = B.cleanMap(body.value.gz);
      if (!c.ok) return fail(req, res, 400, 'bad-map', { field: c.field });
      try {
        const tmp = mapFile + '.' + process.pid + '.tmp';
        await fsp.writeFile(tmp, JSON.stringify({ gz: body.value.gz, at: stamp, run: c.run, sha: c.sha, suites: c.suites, keys: c.keys }), { mode: 0o600 });
        await fsp.rename(tmp, mapFile);
        await change(used);
      } catch (err) { return fail(req, res, 503, saved(err)); }
      return json(req, res, 201, { ok: true });
    }
    return fail(req, res, 404, 'not-found');
  }

  // ---- the owner's routes ---------------------------------------------------------------------------------------
  async function pageRoute(req, res, pathname, search) {
    const ip = ipOf(req);
    if (pathname === '/api/session' && req.method === 'GET') {
      const s = sessionOf(req);
      return json(req, res, 200, { ok: true, owner: !!book.owner, signedIn: !!s, name: s ? book.owner.name : null, project, damaged });
    }
    if (req.method === 'POST') {
      if (!fromPage(req)) return fail(req, res, 403, 'not-from-the-console');
      if (byIp.blocked('page ' + ip)) return fail(req, res, 429, 'throttled');
    }
    if (pathname === '/api/setup/start' || pathname === '/api/setup/finish') {
      if (req.method !== 'POST') return fail(req, res, 405, 'method');
      if (book.owner) return fail(req, res, 409, 'owner-exists');
      const body = await readBody(req, MAX_FORM_BODY);
      if (body.tooBig || !body.value) return fail(req, res, 400, 'bad-json');
      const v = body.value;
      if (!setup || setup.exp < now() || !A.sameHash(setup.hash, A.sha256(String(v.setup || '').trim().toUpperCase()))) {
        byIp.note('page ' + ip);
        return fail(req, res, 403, setup && setup.exp < now() ? 'setup-code-expired' : 'bad-setup-code');
      }
      if (pathname === '/api/setup/start') {
        const name = String(v.name || '').trim();
        if (!NAME_SHAPE.test(name)) return fail(req, res, 400, 'bad-name');
        const problem = A.passwordProblem(v.password, name);
        if (problem) return fail(req, res, 400, 'weak-password', { need: problem });
        const secret = A.newTotpSecret();
        pending = { name, pw: A.hashPassword(v.password), totp: secret, exp: now() + PENDING_MS };
        return json(req, res, 200, { ok: true, secret, uri: A.otpauthUri(secret, name, project || 'Harness Console') });
      }
      if (!pending || pending.exp < now()) return fail(req, res, 409, 'start-again');
      const step = A.checkCode(pending.totp, v.code, now(), null);
      if (step === null) { byIp.note('page ' + ip); return fail(req, res, 403, 'bad-code'); }
      const owner = { name: pending.name, pw: pending.pw, totp: pending.totp, lastStep: step, at: new Date(now()).toISOString() };
      try { await change((bk) => { bk.owner = owner; return () => { bk.owner = null; }; }); } catch (err) { return fail(req, res, 503, saved(err)); }
      setup = null; pending = null;
      byIp.clear('page ' + ip);
      log('[console] the owner ' + owner.name + ' was made');
      return json(req, res, 200, { ok: true }, { 'Set-Cookie': await newSession(req) });
    }
    if (pathname === '/api/signin') {
      if (req.method !== 'POST') return fail(req, res, 405, 'method');
      const body = await readBody(req, MAX_FORM_BODY);
      if (body.tooBig || !body.value) return fail(req, res, 400, 'bad-json');
      if (!book.owner) return fail(req, res, 409, 'no-owner');
      if (byAccount.blocked('owner')) return fail(req, res, 429, 'throttled');
      const v = body.value;
      // the password is always hashed, so a wrong name takes as long as a wrong password
      const pwOk = A.checkPassword(String(v.password || ''), book.owner.pw);
      const nameOk = String(v.name || '').trim() === book.owner.name;
      const step = pwOk && nameOk ? A.checkCode(book.owner.totp, v.code, now(), book.owner.lastStep) : null;
      if (step === null) {
        byIp.note('page ' + ip); byAccount.note('owner');
        log('[console] a sign-in was refused from ' + ip);
        return fail(req, res, 403, 'sign-in-refused');
      }
      byIp.clear('page ' + ip); byAccount.clear('owner');
      try { await change((bk) => { const was = bk.owner.lastStep; bk.owner.lastStep = step; return () => { bk.owner.lastStep = was; }; }); } catch (err) { return fail(req, res, 503, saved(err)); }
      return json(req, res, 200, { ok: true }, { 'Set-Cookie': await newSession(req) });
    }
    // Everything below needs the owner's session, checked before any body is read (LESSONS.md S-15).
    const s = sessionOf(req);
    if (!s) return fail(req, res, 401, 'sign-in');
    if (pathname === '/api/signout') {
      if (req.method !== 'POST') return fail(req, res, 405, 'method');
      try { await change((bk) => { const before = bk.sessions; bk.sessions = bk.sessions.filter((x) => x !== s); return () => { bk.sessions = before; }; }); } catch (err) { /* the cookie goes anyway */ }
      return json(req, res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    }
    if (pathname === '/api/board' && req.method === 'GET') {
      // Expire revoked credentials only. Runs retain their original runner attribution.
      const expired = (k) => k.revokedAt && Number.isFinite(Date.parse(k.revokedAt)) && Date.parse(k.revokedAt) <= now() - 7 * 86400000;
      if (book.keys.some(expired)) {
        try { await change((bk) => { const before = bk.keys; bk.keys = before.filter((k) => !expired(k)); return () => { bk.keys = before; }; }); }
        catch (err) { return fail(req, res, 503, saved(err)); }
      }
      const t = now();
      const runs = book.runs;
      const st = B.stats(runs, t);
      const list = B.builds(runs, book.deploys, t, branch);
      let map = null;
      try { const m = JSON.parse(fs.readFileSync(mapFile, 'utf8')); map = { at: m.at, run: m.run, suites: m.suites, keys: m.keys }; } catch (err) { map = null; }
      const sp = SP.speed(runs, list, t, limits, branch);
      const flow = FL.flowLog(runs, t, branch);
      const needs = B.insights(runs, list, st, book.keys, t).concat(sp.needs, FL.flowNeeds(flow, t));
      delete sp.needs;
      return json(req, res, 200, {
        ok: true, project, branch, at: new Date(t).toISOString(),
        builds: list, stats: st, needs, speed: sp, flow, letThrough: SP.letThrough(runs, list, t, branch).slice(0, 30),
        runs: runs.slice(-300).reverse().map(B.summary),
        keys: book.keys.map(keyView), deploys: book.deploys.slice(-20).reverse(), map,
      });
    }
    if (pathname === '/api/run' && req.method === 'GET') {
      const id = new URLSearchParams(search || '').get('id') || '';
      const run = /^[0-9a-f]{18}$/.test(id) ? book.runs.find((r) => r.id === id) : null;
      return run ? json(req, res, 200, { ok: true, run }) : fail(req, res, 404, 'not-found');
    }
    if (pathname === '/api/keys' || pathname === '/api/keys/revoke') {
      if (req.method !== 'POST') return fail(req, res, 405, 'method');
      const body = await readBody(req, MAX_FORM_BODY);
      if (body.tooBig || !body.value) return fail(req, res, 400, 'bad-json');
      const v = body.value;
      if (!(await freshCode(v.code).catch(() => false))) { byIp.note('page ' + ip); return fail(req, res, 403, 'code'); }
      if (pathname === '/api/keys') {
        const name = B.text(v.name, 60);
        if (!name) return fail(req, res, 400, 'name');
        if (book.keys.filter((k) => !k.revokedAt).length >= MAX_KEYS) return fail(req, res, 409, 'too-many-keys');
        const key = A.newRunnerKey();
        const row = { id: crypto.randomBytes(6).toString('hex'), name, hash: A.sha256(key), at: new Date(now()).toISOString(), runs: 0 };
        try { await change((bk) => { bk.keys.push(row); return () => { bk.keys = bk.keys.filter((k) => k !== row); }; }); } catch (err) { return fail(req, res, 503, saved(err)); }
        log('[console] runner key "' + name + '" made');
        return json(req, res, 201, { ok: true, key, row: keyView(row) });
      }
      const k = book.keys.find((x) => x.id === String(v.id || ''));
      if (!k) return fail(req, res, 404, 'not-found');
      if (k.revokedAt) return json(req, res, 200, { ok: true, row: keyView(k) });
      const at = new Date(now()).toISOString();
      try { await change(() => { k.revokedAt = at; return () => { delete k.revokedAt; }; }); } catch (err) { return fail(req, res, 503, saved(err)); }
      log('[console] runner key "' + k.name + '" cancelled');
      return json(req, res, 200, { ok: true, row: keyView(k) });
    }
    return fail(req, res, 404, 'not-found');
  }

  // Serve an allowed console file from disk.
  async function staticRoute(req, res, pathname) {
    const entry = STATIC[pathname];
    if (!entry || (req.method !== 'GET' && req.method !== 'HEAD')) { res.writeHead(404, headers(req, { 'Content-Type': 'text/plain; charset=utf-8' })); res.end('Not found'); return; }
    let body;
    try { body = await fsp.readFile(path.join(entry[0], entry[1])); } catch (err) { res.writeHead(404, headers(req, { 'Content-Type': 'text/plain; charset=utf-8' })); res.end('Not found'); return; }
    res.writeHead(200, headers(req, { 'Content-Type': entry[2], 'Content-Length': body.length, 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP }));
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  // Dispatch the request to the matching console route.
  async function handle(req, res) {
    let url;
    try { url = new URL(req.url, 'http://console.local'); } catch (err) { res.writeHead(400); res.end(); return; }
    const p = url.pathname;
    if (p === '/healthz') { res.writeHead(200, headers(req, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })); res.end('ok'); return; }
    if (p.startsWith('/api/harness/')) return keyRoute(req, res, p);
    if (p.startsWith('/api/')) return pageRoute(req, res, p, url.search);
    return staticRoute(req, res, p);
  }

  return {
    handle,
    // For the Admin package (harness/admin/server.mjs), which runs this console as its Console tile and signs in with
    // its owner: the same session, the same fresh code, the same page check, the same headers. Nothing else is shared.
    sessionOf, freshCode, fromPage, headers, ipOf, owner: () => (book.owner ? { name: book.owner.name } : null),
    // what the Security tile reads: the runner keys' dates (never a hash) and whether the book is damaged
    keys: () => book.keys.map(keyView), damaged: () => damaged,
    describe: () => '[console] ' + (damaged ? 'its book is damaged: nothing is written' : book.owner ? 'owner ' + book.owner.name : 'no owner yet') + ', ' + book.runs.length + ' runs, ' + book.keys.filter((k) => !k.revokedAt).length + ' runner keys',
    flush: () => queue,
  };
}

// Read console settings for the project.
function readProject(root) {
  try { const c = JSON.parse(fs.readFileSync(path.join(root, 'harness.config.json'), 'utf8')); return { project: c.project || '', branch: c.defaultBranch || 'main', speed: c.speed || null }; } catch (err) { return { project: '', branch: 'main', speed: null }; }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.dirname(path.dirname(HERE));
  const dir = process.env.HARNESS_CONSOLE_DATA ? path.resolve(process.env.HARNESS_CONSOLE_DATA) : path.join(root, '.harness-console');
  if (process.argv.includes('--reset-owner')) {
    const f = path.join(dir, BOOK_FILE);
    const bk = JSON.parse(fs.readFileSync(f, 'utf8'));
    bk.owner = null; bk.sessions = [];
    fs.writeFileSync(f + '.tmp', JSON.stringify(bk), { mode: 0o600 });
    fs.renameSync(f + '.tmp', f);
    console.log('[console] the owner\'s sign-in is forgotten; runs and runner keys stay. Start the console for a new setup code.');
    process.exit(0);
  }
  const { project, branch, speed } = readProject(root);
  const app = createConsole({ dir, project, branch, speed, trustProxy: process.env.HARNESS_TRUST_PROXY === '1' });
  const port = Number(process.env.HARNESS_CONSOLE_PORT || 8787);
  const host = process.env.HARNESS_CONSOLE_HOST || '127.0.0.1';
  const server = http.createServer((req, res) => {
    app.handle(req, res).catch((err) => {
      console.error('[console] unhandled ' + (err && err.message));
      if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{"ok":false,"reason":"server-error"}'); }
    });
  });
  server.headersTimeout = 20000;
  server.requestTimeout = 60000;
  server.listen(port, host, () => console.log(app.describe() + '; listening on http://' + host + ':' + port + '/'));
}
