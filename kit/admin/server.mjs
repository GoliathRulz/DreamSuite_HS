// Flow: Authenticate requests and route them to authorized administrative services.
// Works with: ../console/server.mjs, ../console/auth.mjs, ../console/book.mjs.
// harness/admin/server.mjs - THE ADMIN: the home with a tile for each part, the Console (the four lights, the runs and
// the runner keys) as its first tile, the Team board between the owner and the AI agents, the audit log, and the
// project's own tiles, and the kit's Security, Server health, Page errors and Kit tiles (harness/admin/security.mjs,
// health.mjs, errors.mjs), the staff Accounts, Invite codes and the four inboxes (accounts.mjs, codes.mjs, inbox.mjs:
// Access requests, Contact, Help desk, Feedback). One Node process, no packages. It replaces `harness:console`: same
// owner, same sign-in, same
// book, same runner keys, so moving from one to the other loses nothing.
//
//   npm run harness:admin                           start it (HARNESS_ADMIN_PORT, default 8787, on 127.0.0.1)
//   node harness/console/server.mjs --reset-owner   on its own machine only: forget the owner's sign-in (shared)
//
// IT NEVER RUNS A CHECK (LESSONS.md P-8): it keeps the record, so it can sit on the same host as your app.
//
// THE LOCKS, on top of the console's (harness/console/server.mjs: the owner made with a one-time setup code, password
// and authenticator, sessions as hashes, sign-in throttled, strict page policy):
//   - every route names one capability in harness/admin/roles.mjs and is refused without it; a session is the owner's;
//   - every write the owner makes here (a Team board post or reply, an agent key made or cancelled) takes a fresh
//     authenticator code and the page's own header, and lands in the audit log;
//   - an AGENT KEY (ha_...) is the identity of one AI agent on the Team board: it reads the board and writes as that
//     agent, nothing else (no run, no key, no tile). It is shown once, kept as its SHA-256, 10 at most, 240 posts an
//     hour; 10 bad keys from one address in 15 minutes wait 15 minutes;
//   - a project tile is served only from its own folder, only the files it lists, only the routes it declares, each
//     behind its capability, checked before the tile's code runs (harness/admin/tiles.mjs).
//
// SETTINGS (environment): HARNESS_ADMIN_PORT (8787; HARNESS_CONSOLE_PORT is read when it is unset), HARNESS_ADMIN_HOST
// (127.0.0.1; put the Admin behind your https proxy and keep this), HARNESS_CONSOLE_DATA (the book's folder, default
// .harness-console beside harness/), HARNESS_TRUST_PROXY=1 (read the client's address and https from your proxy).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createConsole } from '../console/server.mjs';
import * as A from '../console/auth.mjs';
import { text } from '../console/book.mjs';
import { kitVersion, readChangelog } from '../bin/version.mjs';
import * as T from './team.mjs';
import { withProjectCapabilities, can } from './roles.mjs';
import { loadTiles, readSettings, TYPES } from './tiles.mjs';
import { createAudit } from './audit.mjs';
import { createSecurity } from './security.mjs';
import { createHealth } from './health.mjs';
import { createErrors } from './errors.mjs';
import { createAccounts } from './accounts.mjs';
import { createCodes } from './codes.mjs';
import { createInbox, KINDS } from './inbox.mjs';
import { readRoles, rolesView, usageView, FILE as AI_FILE } from '../ai/roles.mjs';
import * as desk from '../amazing3d/desk.mjs';
import { studioRoute } from './amazing3d-studio.mjs';
import * as CH from './channels.mjs';
import { createReleases } from './releases.mjs';
import { devicesView, devicesShot } from './devices.mjs';
import { playtestView, playtestRun, playtestShot } from './playtest.mjs';
import { logicView } from './logicmap.mjs';
import { lint as reactorLint } from '../bin/reactor.mjs';

// Directory of this module for resolving adjacent files.
const HERE = path.dirname(fileURLToPath(import.meta.url));
// Directory containing the administrative browser assets.
const PUBLIC = path.join(HERE, 'public');
// Harness location used to find installed resources.
const KIT = path.dirname(HERE);
// Storage filename for the administrative ledger.
const BOOK_FILE = 'admin.json';
// Size limit for an incoming request body.
const MAX_BODY = 64 * 1024;
// Maximum registered agents allowed in the ledger.
const MAX_AGENTS = 10;
// Hourly request budget for an individual agent.
const RATE_PER_HOUR = 240;
// Interval over which rejected credentials accumulate.
const FAIL_WINDOW_MS = 15 * 60 * 1000;
// Failure threshold for temporarily blocking an address.
const FAIL_LIMIT = 10;
// Required syntax of an agent credential.
export const AGENT_KEY_SHAPE = /^ha_[A-Za-z0-9_-]{43}$/;
// Content policy sent with the administrative pages.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; " +
  "frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
// Page routes and their access requirements.
const PAGES = {
  '/': ['index.html', TYPES.html], '/index.html': ['index.html', TYPES.html], '/admin.js': ['admin.js', TYPES.js], '/admin.css': ['admin.css', TYPES.css],
  '/team.html': ['team.html', TYPES.html], '/team.js': ['team.js', TYPES.js],
  '/security.html': ['security.html', TYPES.html], '/health.html': ['health.html', TYPES.html], '/errors.html': ['errors.html', TYPES.html],
  '/kit.html': ['kit.html', TYPES.html], '/ai.html': ['ai.html', TYPES.html], '/tiles.js': ['tiles.js', TYPES.js],
  '/reactor.html': ['reactor.html', TYPES.html], '/amazing3d.html': ['amazing3d.html', TYPES.html],
  '/accounts.html': ['accounts.html', TYPES.html], '/codes.html': ['codes.html', TYPES.html], '/access.html': ['access.html', TYPES.html],
  '/contact.html': ['contact.html', TYPES.html], '/helpdesk.html': ['helpdesk.html', TYPES.html], '/feedback.html': ['feedback.html', TYPES.html],
  '/channels.html': ['channels.html', TYPES.html], '/channels.js': ['channels.js', TYPES.js], '/releases.html': ['releases.html', TYPES.html], '/devices.html': ['devices.html', TYPES.html], '/devices.js': ['devices.js', TYPES.js], '/playtest.html': ['playtest.html', TYPES.html], '/playtest.js': ['playtest.js', TYPES.js], '/logicmap.html': ['logicmap.html', TYPES.html], '/logicmap.js': ['logicmap.js', TYPES.js],
  '/people.js': ['people.js', TYPES.js], '/join.html': ['join.html', TYPES.html], '/signin.html': ['signin.html', TYPES.html], '/staff.js': ['staff.js', TYPES.js],
};
// Cookie name for identifying a staff session.
const STAFF_COOKIE = 'hs_staff';
// the page errors reporter, which your site copies: served to anyone, it holds nothing of the Admin's
const PUBLIC_FILES = { '/report-errors.js': ['report-errors.js', TYPES.js], '/send-form.js': ['send-form.js', TYPES.js] };

// Create the administrative server and its services.
export function createAdmin(opts) {
  const o = opts || {};
  if (!o.dir || !o.root) throw new Error('the Admin needs its book folder (dir) and the repository (root)');
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const log = typeof o.log === 'function' ? o.log : (line) => console.log(line);
  const project = text(o.project || '', 80);
  const version = kitVersion(KIT);
  const audit = createAudit(path.join(o.dir, 'audit'), now);
  const file = path.join(o.dir, BOOK_FILE);

  // ---- the book: agent keys and the board's items, written whole and atomically, one change at a time (S-13) ----
  let book = { v: 1, agents: [], items: [] };
  let damaged = false;
  fs.mkdirSync(o.dir, { recursive: true, mode: 0o700 });
  try {
    const p = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!p || p.v !== 1 || !Array.isArray(p.agents) || !Array.isArray(p.items)) throw new Error('not an Admin book');
    book = p;
  } catch (err) {
    if (err && err.code !== 'ENOENT') { damaged = true; log('[admin] ' + file + ' could not be read (' + err.message + '); it is left alone and nothing is written until it is fixed or moved'); }
  }
  let queue = Promise.resolve();
  // Serialize a change to the stored state.
  function change(fn) {
    const job = queue.then(async () => {
      if (damaged) throw Object.assign(new Error('the book is damaged'), { reason: 'book-damaged' });
      const before = JSON.stringify(book);
      const result = fn(book);
      const tmp = file + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
      try { await fsp.writeFile(tmp, JSON.stringify(book), { mode: 0o600 }); await fsp.rename(tmp, file); }
      catch (err) { book = JSON.parse(before); try { await fsp.rm(tmp, { force: true }); } catch (e) { /* not there */ } throw Object.assign(err, { reason: 'not-saved' }); }
      return result;
    });
    queue = job.catch(() => {});
    return job;
  }
  const liveAgents = () => book.agents.filter((a) => !a.revokedAt);
  const parties = () => [T.OWNER].concat(liveAgents().map((a) => a.party));
  // the board works on the book's own array, so it is made again after a change that replaced the book (a failed save)
  const board = () => T.createBoard(book.items, now, parties);

  // ---- the tiles and the capability table -------------------------------------------------------------------------
  let table, tiles, site = {};
  // Restore saved records before handling requests.
  function loadAll() {
    const read = readSettings(o.root);
    site = read.settings.site || {};
    const caps = withProjectCapabilities(read.settings.capabilities);
    const loaded = loadTiles(o.root, caps.table);
    table = caps.table;
    tiles = loaded.tiles;
    const problems = caps.problems.concat(loaded.problems);
    for (const p of problems) log('[admin] tile settings: ' + p);
    return problems;
  }
  let problems = loadAll();

  // ---- requirements channels, one file each, and the major releases read from the project's notes (CHANNELS.md) ----
  const channels = CH.createChannelStore(o.dir, now, log);
  const releases = createReleases(o.root, o.releases);

  // ---- a red run from the gate goes on the board as tier 1, to the owner (LESSONS.md P-27) ------------------------
  /** An item from the line (the gate, the audit, the smoke test) to the owner, once per `ref`. */
  async function fromLine(fields, action, target) {
    const c = T.cleanItem(Object.assign({ to: T.OWNER, type: 'review' }, fields), T.LINE, parties());
    if (!c.ok) { log('[admin] an item from the line was refused (' + c.field + ')'); return; }
    await change(() => board().post(c.item, T.LINE));
    audit.add({ by: T.LINE, action, target }).catch(() => {});
  }
  // Update administrative state from a completed run.
  async function onRun(run) {
    if (run.kind !== 'gate') return;
    // a default-branch gate run of a squash merge "(#N)" notes the merge on pull request N's open channels
    // (CHANNELS.md)
    const merged = /\(#(\d{1,7})\)\s*$/.exec(run.git.subject || '');
    if (merged && run.git.branch === (o.branch || 'main') && !(run.github && run.github.event === 'pull_request')) {
      await channels.change((ch) => ch.merged(Number(merged[1]), run.git.commit.slice(0, 12), 'merged; the default branch\'s gate ' + (run.result === 'pass' ? 'passed' : 'went ' + run.result))).catch((err) => log('[admin] a channel merge note was not saved (' + (err.reason || err.message) + ')'));
    }
    const reds = (run.suites || []).filter((s) => s.r === 'fail').map((s) => s.s);
    if (run.result !== 'fail' && !reds.length) return;
    const commit = run.git.commit.slice(0, 12);
    const evidence = [{ kind: 'commit', ref: commit }];
    if (run.github && run.github.repo && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(run.github.repo)) evidence.push({ kind: 'link', ref: 'https://github.com/' + run.github.repo + '/actions/runs/' + run.github.run, note: 'the gate run' });
    if (run.git.pr) evidence.push({ kind: 'pr', ref: String(run.git.pr) });
    await fromLine({ tier: 1, title: 'Red at ' + commit.slice(0, 7) + (reds.length ? ': ' + reds.slice(0, 4).join(', ') + (reds.length > 4 ? ' and ' + (reds.length - 4) + ' more' : '') : ''), body: 'The gate went red. Find the cause, fix it and write the lesson in the same change (LESSONS.md W-12).', evidence, ref: 'red-' + commit + '-' + (run.github ? run.github.run : 'run') }, 'team.red', commit);
  }

  // ---- the kit's own tiles: Security, Server health, Page errors ---------------------------------------------------
  const ticks = o.ticks !== false;
  const health = createHealth({ dir: o.dir, site: () => site, now, log, fetch: o.fetch, statfs: o.statfs, ticks, waits: o.smokeWaits,
    onSmokeFail: (row) => fromLine({ tier: 1, title: 'Deploy ' + row.commit.slice(0, 7) + ' failed its smoke test', body: row.detail + ' Look at the host\'s log for this deploy, roll back if users are hit, then fix and write the lesson.', evidence: [{ kind: 'commit', ref: row.commit.slice(0, 12) }], ref: 'smoke-' + row.commit.slice(0, 12) }, 'health.smoke.failed', row.commit.slice(0, 12)) });
  const con = createConsole({ dir: o.dir, project, branch: o.branch, speed: o.speed, now, log, onSetupCode: o.onSetupCode, trustProxy: o.trustProxy === true, onRun, onDeploy: (d) => { health.smoke(d); if (d && /^[0-9a-f]{7,40}$/.test(String(d.commit || ''))) channels.change((ch) => ch.deployed(d.commit.slice(0, 12), 'went live')).catch((err) => log('[admin] a channel deploy note was not saved (' + (err.reason || err.message) + ')')); } });
  const security = createSecurity({
    dir: o.dir, root: o.root, site: () => site, now, log, ticks, fetch: o.fetch, rawGet: o.rawGet, dns: o.dns, certificate: o.certificate, git: o.git, nodeVersion: o.nodeVersion,
    self: typeof o.self === 'function' ? o.self : () => null,
    facts: () => ({ owner: !!con.owner(), host: o.host || '127.0.0.1', trustProxy: o.trustProxy === true, runnerKeys: con.keys(), agentKeys: book.agents.map((a) => ({ name: a.party, at: a.at, lastAt: a.lastAt, revokedAt: a.revokedAt })) }),
    onFinding: (a) => fromLine({ tier: a.status === 'red' ? 1 : 2, title: 'The security audit says ' + a.status.toUpperCase() + ': ' + a.counts.critical + ' critical, ' + a.counts.serious + ' serious', body: 'Open the Security tile: each failing check says what to do. ' + a.results.filter((r) => r.ok === false && r.level !== 'warning').slice(0, 4).map((r) => r.id).join(', ') + '.', ref: 'security-' + a.id }, 'security.finding', a.id),
  });
  const errors = createErrors({ dir: o.dir, site: () => site, now, log });
  // ---- the people tiles: staff accounts, invite codes, and the four inboxes
  // ------------------------------------------
  const accounts = createAccounts({ dir: o.dir, now, log, project });
  const codes = createCodes({ dir: o.dir, now, log });
  const inbox = createInbox({ dir: o.dir, site: () => site, now, log });
  inbox.sweep().catch(() => {});
  let sweeper = null;
  if (ticks) { sweeper = setInterval(() => { inbox.sweep().catch(() => {}); }, 86400000); sweeper.unref(); }
  security.start();
  health.start();

  // ---- who is asking ----------------------------------------------------------------------------------------------
  const badKeys = new Map();
  const perAgent = new Map();
  // Check whether this address reached its failure limit.
  function blockedIp(ip) { const l = (badKeys.get(ip) || []).filter((t) => now() - t < FAIL_WINDOW_MS); badKeys.set(ip, l); return l.length >= FAIL_LIMIT; }
  // Count a rejected key against the originating address.
  function noteBad(ip) { const l = (badKeys.get(ip) || []).filter((t) => now() - t < FAIL_WINDOW_MS); l.push(now()); badKeys.set(ip, l); if (badKeys.size > 10000) badKeys.delete(badKeys.keys().next().value); }
  // Resolve the requesting agent from its credentials.
  function agentOf(req) {
    const m = /^Bearer (\S+)$/.exec(String(req.headers.authorization || ''));
    if (!m) return { none: true };
    if (!AGENT_KEY_SHAPE.test(m[1])) return { bad: true };
    const h = A.sha256(m[1]);
    const a = liveAgents().find((x) => A.sameHash(x.hash, h));
    return a ? { agent: a } : { bad: true };
  }
  // Extract a named cookie from the request.
  function cookieOf(req, name) {
    for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim(); }
    return '';
  }
  const isSecure = (req) => !!(req.socket && req.socket.encrypted) || (o.trustProxy === true && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https');
  const staffCookie = (req, token, maxAge) => STAFF_COOKIE + '=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + (isSecure(req) ? '; Secure' : '');
  /** { who, role, agent } or null. The owner's session, a staff session, or an agent key; never from the body. */
  function viewerOf(req) {
    const s = con.sessionOf(req);
    if (s) { const ow = con.owner(); return { who: T.OWNER, role: 'owner', name: ow ? ow.name : 'owner' }; }
    const st = accounts.sessionOf(cookieOf(req, STAFF_COOKIE));
    if (st) return { who: 'staff:' + st.name, role: st.role, name: st.name, staff: st };
    const k = agentOf(req);
    if (k.agent) return { who: k.agent.party, role: null, agent: k.agent };
    if (k.bad) return { bad: true };
    return null;
  }
  const allows = (v, cap) => !!v && !v.bad && (v.role ? can(table, v.role, cap) : ['team:read', 'team:write', 'channels:read', 'channels:write'].includes(cap));

  // Send a structured response with the requested status.
  function json(req, res, status, payload, extra) {
    if (res.headersSent) return;
    const body = JSON.stringify(payload);
    res.writeHead(status, con.headers(req, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' }, extra || {})));
    res.end(body);
  }
  const fail = (req, res, status, reason, extra) => json(req, res, status, Object.assign({ ok: false, reason }, extra || {}));
  // Collect the request body within the byte limit.
  function readBody(req, max) {
    return new Promise((resolve) => {
      const chunks = []; let size = 0, done = false;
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
  /** The raw body as text, `max` bytes at most: { text } or { tooBig }. */
  function readRaw(req, max) {
    return new Promise((resolve) => {
      const chunks = []; let size = 0, done = false;
      req.on('data', (c) => { if (done) return; size += c.length; if (size > max) { done = true; resolve({ tooBig: true }); req.resume(); return; } chunks.push(c); });
      req.on('end', () => { if (!done) { done = true; resolve({ text: Buffer.concat(chunks).toString('utf8') }); } });
      req.on('error', () => { if (!done) { done = true; resolve({ text: '' }); } });
    });
  }
  // Check the submission quota for this agent.
  function overRate(agent) {
    const l = (perAgent.get(agent.id) || []).filter((t) => now() - t < 3600000);
    if (l.length >= RATE_PER_HOUR) { perAgent.set(agent.id, l); return true; }
    l.push(now()); perAgent.set(agent.id, l); return false;
  }
  const agentView = (a) => ({ id: a.id, name: a.party, at: a.at, lastAt: a.lastAt || null, revokedAt: a.revokedAt || null });

  /**
   * Who may write, checked before the body is read for meaning (S-15): the owner from the page (its header, its origin)
   * or an agent's key under its hourly limit. Returns the viewer, or answers the refusal and returns null.
   */
  function writer(req, res, cap) {
    const ip = con.ipOf(req);
    if (blockedIp(ip)) { fail(req, res, 429, 'throttled'); return null; }
    const v = viewerOf(req);
    if (v && v.bad) { noteBad(ip); fail(req, res, 401, 'bad-key'); return null; }
    if (!v) { fail(req, res, 401, 'sign-in'); return null; }
    if (v.role && !con.fromPage(req)) { fail(req, res, 403, 'not-from-the-page'); return null; }
    if (!allows(v, cap)) { fail(req, res, 403, 'not-allowed'); return null; }
    if (v.agent && overRate(v.agent)) { fail(req, res, 429, 'rate'); return null; }
    return v;
  }
  /** The owner's writes take a fresh authenticator code, good once. */
  async function codeOk(v, body) {
    if (!v.role) return true;
    if (v.staff) return accounts.freshCode(v.staff.id, body.code).catch(() => false);
    return con.freshCode(body.code).catch(() => false);
  }

  /** The signed-in staff viewer allowed `cap`, or answers the refusal and returns null; a POST must come from the
   * page. */
  function staff(req, res, cap) {
    const v = viewerOf(req);
    if (!v || v.bad || !v.role) { fail(req, res, 401, 'sign-in'); return null; }
    if (!can(table, v.role, cap)) { fail(req, res, 403, 'not-allowed'); return null; }
    if (req.method === 'POST' && !con.fromPage(req)) { fail(req, res, 403, 'not-from-the-page'); return null; }
    return v;
  }
  // Dispatch requests to an installed tile service.
  async function tileApi(req, res, p, search) {
    const ip = con.ipOf(req);
    if (p === '/api/admin/security') {
      if (req.method !== 'GET') return fail(req, res, 405, 'method');
      if (!staff(req, res, 'security:read')) return;
      const id = new URLSearchParams(search || '').get('audit');
      if (id) { const a = security.audit(id); return a ? json(req, res, 200, { ok: true, audit: a }) : fail(req, res, 404, 'not-found'); }
      return json(req, res, 200, security.view());
    }
    if (p === '/api/admin/security/run' || p === '/api/admin/security/review') {
      if (req.method !== 'POST') return fail(req, res, 405, 'method');
      const v = staff(req, res, 'security:read');
      if (!v) return;
      const body = await readBody(req, 4096);
      if (body.tooBig || !body.value) return fail(req, res, 400, 'bad-json');
      if (p === '/api/admin/security/run') {
        const r = await security.runNow(v.name);
        if (!r.ok) return fail(req, res, r.reason === 'too-soon' ? 429 : r.reason === 'running' ? 409 : 503, r.reason, r.from ? { from: r.from } : null);
        await audit.add({ by: v.who, action: 'security.run', target: r.audit.id, ip, detail: r.audit.status }).catch(() => {});
        return json(req, res, 200, Object.assign(security.view(), { ran: r.audit.id }));
      }
      let r;
      try { r = await security.review(String(body.value.id || ''), v.name, body.value.note); } catch (err) { return fail(req, res, 503, err.reason || 'not-saved'); }
      if (!r.ok) return fail(req, res, 404, r.reason);
      await audit.add({ by: v.who, action: 'security.review', target: String(body.value.id), ip }).catch(() => {});
      return json(req, res, 200, Object.assign(security.view(), { reviewedId: String(body.value.id) }));
    }
    if (p === '/api/admin/health') {
      if (req.method !== 'GET') return fail(req, res, 405, 'method');
      if (!staff(req, res, 'server:read')) return;
      return json(req, res, 200, await health.view());
    }
    if (p === '/api/admin/errors') {
      if (req.method !== 'GET') return fail(req, res, 405, 'method');
      if (!staff(req, res, 'errors:read')) return;
      return json(req, res, 200, errors.view());
    }
    if (p === '/api/admin/errors/fixed') {
      if (req.method !== 'POST') return fail(req, res, 405, 'method');
      const v = staff(req, res, 'errors:read');
      if (!v) return;
      const body = await readBody(req, 1024);
      if (body.tooBig || !body.value) return fail(req, res, 400, 'bad-json');
      let r;
      try { r = await errors.fixed(String(body.value.key || '')); } catch (err) { return fail(req, res, 503, err.reason || 'not-saved'); }
      if (!r.ok) return fail(req, res, 404, r.reason);
      await audit.add({ by: v.who, action: 'errors.fixed', target: String(body.value.key), ip }).catch(() => {});
      return json(req, res, 200, errors.view());
    }
    if (p === '/api/admin/kit') {
      if (req.method !== 'GET') return fail(req, res, 405, 'method');
      if (!staff(req, res, 'kit:read')) return;
      let entries = [];
      try { entries = readChangelog(await fsp.readFile(path.join(KIT, 'CHANGELOG.md'), 'utf8')).slice(0, 30); } catch (err) { entries = []; }
      return json(req, res, 200, { ok: true, version: version ? version.version : null, date: version ? version.date : null, entries, upgrade: 'harness/UPGRADE.md', manual: 'harness/admin/README.md' });
    }
    if (p === '/api/admin/ai') {
      if (req.method !== 'GET') return fail(req, res, 405, 'method');
      if (!staff(req, res, 'ai:read')) return;
      // read fresh each time: the file is edited by hand or by the setup page. Only variable NAMES and set/not set
      // leave here.
      const r = readRoles(o.root);
      return json(req, res, 200, { ok: true, file: AI_FILE, found: r.found, problems: r.problems, all: r.config.all, roles: rolesView(r.config, o.env || process.env), usage: usageView(o.dir, now()), guide: 'harness/ai/README.md' });
    }
    if (p === '/api/admin/reactor') {
      if (req.method !== 'GET') return fail(req, res, 405, 'method');
      if (!staff(req, res, 'reactor:read')) return;
      // read fresh each time: the tables are the project's own file, edited in pull requests (harness/REACTOR.md)
      const file = path.join(o.root, 'harness', 'reactor.json');
      let spec = null, problems = [];
      try { spec = JSON.parse(await fsp.readFile(file, 'utf8')); problems = reactorLint(spec); } catch (err) { problems = [err.code === 'ENOENT' ? 'no harness/reactor.json yet: npm run harness:reactor -- init --tables harness/reactor.json' : 'harness/reactor.json is not JSON']; }
      const tables = spec && spec.tables && typeof spec.tables === 'object' ? Object.entries(spec.tables).slice(0, 60).map(([name, t]) => ({
        name, hit: String(t.hit || ''), otherwise: t.otherwise && t.otherwise.kind ? { kind: String(t.otherwise.kind), text: String(t.otherwise.text || '').slice(0, 400) } : null,
        rows: (Array.isArray(t.rows) ? t.rows : []).slice(0, 200).map((r) => ({ id: String(r.id || ''), rule: String(r.rule || ''), kind: r.then && r.then.kind ? String(r.then.kind) : (r.then && r.then.case ? 'CASE ' + String(r.then.case) : ''), text: String((r.then && r.then.text) || '').slice(0, 400), when: JSON.stringify(r.when || {}).slice(0, 300) })),
      })) : [];
      const drive = spec && Array.isArray(spec.drive) ? spec.drive.slice(0, 20).map((d) => ({ id: String(d.id || ''), says: String(d.says || '').slice(0, 400), by: String(d.by || ''), measure: String(d.measure || '').slice(0, 200) })) : [];
      return json(req, res, 200, { ok: true, file: 'harness/reactor.json', found: !!spec, problems, start: spec && Array.isArray(spec.start) ? spec.start.map(String) : [], drive, tables, guide: 'harness/REACTOR.md', channels: 'harness/CHANNELS.md' });
    }
    if (p === '/api/admin/amazing3d') {
      if (req.method !== 'GET') return fail(req, res, 405, 'method');
      if (!staff(req, res, 'amazing3d:read')) return;
      const q = new URLSearchParams(search || '');
      const pick = (k, list) => { const v = String(q.get(k) || ''); return v && list.includes(v) ? v : undefined; };
      let l, hits, src;
      try { l = desk.lists(); src = desk.source(); hits = desk.find(String(q.get('q') || '').slice(0, 200), { kind: pick('kind', l.kinds), area: pick('area', l.areas), tag: pick('tag', l.tags), limit: 100 }); } catch (err) { return fail(req, res, 503, 'amazing3d-not-installed'); }
      return json(req, res, 200, { ok: true, count: desk.load().count, source: src, lists: l, hits, checklist: desk.checklist(), guide: 'harness/amazing3d/README.md' });
    }
    if (p === '/api/admin/amazing3d/audit') {
      if (req.method !== 'POST') return fail(req, res, 405, 'method');
      if (!staff(req, res, 'amazing3d:read')) return;
      const body = await readBody(req, desk.AUDIT_MAX_BYTES);
      if (body.tooBig) return fail(req, res, 413, 'too-big');
      if (!body.value) return fail(req, res, 400, 'bad-json');
      const r = desk.audit(body.value.audit);   // nothing pasted is kept
      if (!r.ok) return fail(req, res, 400, r.reason);
      return json(req, res, 200, { ok: true, result: r.result });
    }
    return null;
  }

  /** Your app's server spends an invite code with its site key (harness/admin/codes.mjs). */
  const perSiteKey = new Map();
  // Handle a request to redeem a code.
  async function redeem(req, res) {
    const ip = con.ipOf(req);
    if (req.method !== 'POST') return fail(req, res, 405, 'method');
    if (blockedIp(ip)) return fail(req, res, 429, 'throttled');
    const m = /^Bearer (\S+)$/.exec(String(req.headers.authorization || ''));
    const k = m ? codes.keyOf(m[1]) : null;
    if (!k) { noteBad(ip); return fail(req, res, 401, 'bad-key'); }
    const l = (perSiteKey.get(k.id) || []).filter((t) => now() - t < 3600000);
    if (l.length >= 600) { perSiteKey.set(k.id, l); return fail(req, res, 429, 'rate'); }
    l.push(now()); perSiteKey.set(k.id, l);
    const body = await readBody(req, 1024);
    if (body.tooBig || !body.value) return fail(req, res, 400, 'bad-json');
    codes.used(k);
    let r;
    try { r = await codes.redeem(body.value.code); } catch (err) { return fail(req, res, 503, 'not-saved'); }
    if (!r.ok) { noteBad(ip); return fail(req, res, 404, 'no-such-code'); }
    await audit.add({ by: 'site:' + k.name, action: 'code.redeemed', target: r.label, ip }).catch(() => {});
    return json(req, res, 200, { ok: true, label: r.label });
  }

  // ---- staff sign-in, accounts, invite codes and the inboxes -------------------------------------------------------
  async function staffRoute(req, res, p) {
    const ip = con.ipOf(req);
    if (p === '/api/staff/me' && req.method === 'GET') {
      const v = viewerOf(req);
      return json(req, res, 200, { ok: true, signedIn: !!(v && v.role), name: v && v.role ? v.name : null, role: v && v.role ? v.role : null, project });
    }
    if (req.method !== 'POST') return fail(req, res, 405, 'method');
    if (!con.fromPage(req)) return fail(req, res, 403, 'not-from-the-page');
    if (blockedIp(ip)) return fail(req, res, 429, 'throttled');
    const body = await readBody(req, 4096);
    if (body.tooBig || !body.value) return fail(req, res, 400, 'bad-json');
    const b = body.value;
    try {
      if (p === '/api/staff/join/start') {
        const r = accounts.joinStart(b.code, b.password);
        if (!r.ok) { if (r.reason === 'bad-join-code') noteBad(ip); return fail(req, res, r.reason === 'password' ? 400 : 403, r.reason, r.detail ? { detail: r.detail } : null); }
        return json(req, res, 200, r);
      }
      if (p === '/api/staff/join/finish') {
        const r = await accounts.joinFinish(b.code, b.totp);
        if (!r.ok) { noteBad(ip); return fail(req, res, 403, r.reason); }
        await audit.add({ by: 'staff:' + r.account.name, action: 'account.joined', target: r.account.id, ip }).catch(() => {});
        return json(req, res, 200, { ok: true, name: r.account.name });
      }
      if (p === '/api/staff/signin') {
        const r = await accounts.signin(b.name, b.password, b.code);
        if (!r.ok) { noteBad(ip); log('[admin] a staff sign-in was refused from ' + ip); return fail(req, res, r.reason === 'locked' ? 429 : 403, r.reason, r.until ? { until: r.until } : null); }
        await audit.add({ by: 'staff:' + r.account.name, action: 'account.signin', target: r.account.id, ip }).catch(() => {});
        return json(req, res, 200, { ok: true, name: r.account.name, role: r.account.role }, { 'Set-Cookie': staffCookie(req, r.token, r.maxAge) });
      }
      if (p === '/api/staff/signout') {
        await accounts.signout(cookieOf(req, STAFF_COOKIE));
        return json(req, res, 200, { ok: true }, { 'Set-Cookie': staffCookie(req, '', 0) });
      }
    } catch (err) { return fail(req, res, 503, err.reason || 'not-saved'); }
    return fail(req, res, 404, 'not-found');
  }

  /** The code-checked writes: the viewer, its capability, the page, a fresh code. Answers a refusal and returns
   * null. */
  async function codedWrite(req, res, cap, max) {
    const ip = con.ipOf(req);
    if (req.method !== 'POST') { fail(req, res, 405, 'method'); return null; }
    if (blockedIp(ip)) { fail(req, res, 429, 'throttled'); return null; }
    const v = staff(req, res, cap);
    if (!v) return null;
    const body = await readBody(req, max || 4096);
    if (body.tooBig || !body.value) { fail(req, res, 400, 'bad-json'); return null; }
    if (!(await codeOk(v, body.value))) { noteBad(ip); fail(req, res, 403, 'code'); return null; }
    return { v, b: body.value, ip };
  }
  // Route account and invitation management requests.
  async function peopleApi(req, res, p, search) {
    const ip = con.ipOf(req);
    const saved = (fn) => fn().catch((err) => ({ ok: false, reason: err.reason || 'not-saved', status: 503 }));
    const answer = (r, okStatus) => (r.ok ? json(req, res, okStatus || 200, r) : fail(req, res, r.status || (r.reason === 'not-found' ? 404 : 400), r.reason));
    if (p === '/api/admin/accounts' && req.method === 'GET') { if (!staff(req, res, 'accounts:read')) return; return json(req, res, 200, { ok: true, accounts: accounts.list(), roles: ['admin', 'staff', 'viewer'], damaged: accounts.damaged() }); }
    if (p === '/api/admin/accounts') {
      const w = await codedWrite(req, res, 'accounts:write'); if (!w) return;
      const r = await saved(() => accounts.create(w.b.name, w.b.role));
      if (r.ok) await audit.add({ by: w.v.who, action: 'account.made', target: r.account.name, ip, detail: r.account.role }).catch(() => {});
      return answer(r, 201);
    }
    if (p === '/api/admin/accounts/update') {
      const w = await codedWrite(req, res, 'accounts:write'); if (!w) return;
      const r = await saved(() => accounts.update(String(w.b.id || ''), String(w.b.action || ''), String(w.b.role || '')));
      if (r.ok) await audit.add({ by: w.v.who, action: 'account.' + String(w.b.action), target: r.account.name, ip, detail: w.b.action === 'role' ? r.account.role : null }).catch(() => {});
      return answer(r);
    }
    if (p === '/api/admin/codes' && req.method === 'GET') { if (!staff(req, res, 'codes:read')) return; return json(req, res, 200, codes.view()); }
    if (p === '/api/admin/codes') {
      const w = await codedWrite(req, res, 'codes:write'); if (!w) return;
      const r = await saved(() => codes.create(w.b.label, w.b.uses, w.b.days, w.v.name));
      if (r.ok) await audit.add({ by: w.v.who, action: 'code.made', target: r.row.id, ip, detail: r.row.label }).catch(() => {});
      return answer(r, 201);
    }
    if (p === '/api/admin/codes/revoke') {
      const w = await codedWrite(req, res, 'codes:write'); if (!w) return;
      const r = await saved(() => codes.revoke(String(w.b.id || '')));
      if (r.ok) await audit.add({ by: w.v.who, action: 'code.cancelled', target: r.row.id, ip }).catch(() => {});
      return answer(r);
    }
    if (p === '/api/admin/codes/keys' || p === '/api/admin/codes/keys/revoke') {
      // the site key opens redemption from your app's server: the owner's alone, like every key
      const w = await codedWrite(req, res, 'agents:write'); if (!w) return;
      const r = await saved(() => (p === '/api/admin/codes/keys' ? codes.makeKey(w.b.name) : codes.revokeKey(String(w.b.id || ''))));
      if (r.ok) await audit.add({ by: w.v.who, action: p === '/api/admin/codes/keys' ? 'site.key.made' : 'site.key.cancelled', target: r.row.name, ip }).catch(() => {});
      return answer(r, p === '/api/admin/codes/keys' ? 201 : 200);
    }
    if (p === '/api/admin/feedback/shot') {
      if (req.method !== 'GET') return fail(req, res, 405, 'method');
      if (!staff(req, res, 'feedback:read')) return;
      const id = new URLSearchParams(search || '').get('id') || '';
      const s = /^[0-9a-f]{12}$/.test(id) ? await inbox.shot(id) : null;
      if (!s) return fail(req, res, 404, 'not-found');
      res.writeHead(200, con.headers(req, { 'Content-Type': s.type, 'Content-Length': s.buf.length, 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'", 'Content-Disposition': 'inline' }));
      return res.end(s.buf);
    }
    const m = /^\/api\/admin\/inbox\/([a-z]+)(?:\/(update|decide|forget))?$/.exec(p);
    if (m && KINDS[m[1]]) {
      const kind = m[1];
      if (!m[2]) { if (req.method !== 'GET') return fail(req, res, 405, 'method'); if (!staff(req, res, kind + ':read')) return; return json(req, res, 200, inbox.list(kind)); }
      if (m[2] === 'update') {
        if (req.method !== 'POST') return fail(req, res, 405, 'method');
        const v = staff(req, res, kind + ':write'); if (!v) return;
        const body = await readBody(req, 8192);
        if (body.tooBig || !body.value) return fail(req, res, 400, 'bad-json');
        const r = await saved(() => inbox.update(kind, String(body.value.id || ''), body.value, v.name));
        if (r.ok) await audit.add({ by: v.who, action: kind + '.update', target: String(body.value.id), ip, detail: [body.value.status && 'to ' + body.value.status, body.value.note && 'a note', body.value.reply && 'a reply'].filter(Boolean).join(', ') }).catch(() => {});
        return answer(r);
      }
      if (m[2] === 'decide') {
        if (kind !== 'access') return fail(req, res, 404, 'not-found');
        const w = await codedWrite(req, res, 'access:write'); if (!w) return;
        const r = await saved(() => inbox.decide(String(w.b.id || ''), String(w.b.decision || ''), w.v.name, (label) => codes.create(label, 1, 30, w.v.name)));
        if (r.ok) await audit.add({ by: w.v.who, action: 'access.' + w.b.decision, target: String(w.b.id), ip }).catch(() => {});
        return answer(r);
      }
      // forgetting a person is the owner's: it cannot be undone
      const w = await codedWrite(req, res, 'accounts:write'); if (!w) return;
      const r = await saved(() => inbox.forget(kind, String(w.b.id || ''), w.v.name));
      if (r.ok) await audit.add({ by: w.v.who, action: kind + '.forgotten', target: String(w.b.id), ip }).catch(() => {});
      return answer(r);
    }
    return null;
  }

  // Dispatch requests for the main administrative interface.
  async function adminRoute(req, res, p, search) {
    const ip = con.ipOf(req);
    if (/^\/api\/admin\/(accounts|codes|inbox|feedback)(\/|$)/.test(p)) { const r = await peopleApi(req, res, p, search); if (r !== null || res.headersSent) return; return fail(req, res, 404, 'not-found'); }
    if (/^\/api\/admin\/(security|health|errors|kit|ai|reactor|amazing3d)(\/|$)/.test(p)) { const r = await tileApi(req, res, p, search); if (r !== null || res.headersSent) return; return fail(req, res, 404, 'not-found'); }
    if (p === '/api/admin/home' && req.method === 'GET') {
      const v = viewerOf(req);
      if (!v || v.bad || !v.role) return fail(req, res, 401, 'sign-in');
      return json(req, res, 200, {
        ok: true, project, version: version ? version.version : null, name: v.name,
        role: v.role, tiles: tiles.filter((t) => can(table, v.role, t.capability)).map((t) => ({ id: t.id, name: t.name, line: t.line, href: t.href, own: t.own })),
        problems: v.role === 'owner' ? problems : [], waits: can(table, v.role, 'team:read') ? board().needs(T.OWNER).length : 0,
        agents: can(table, v.role, 'agents:write') ? book.agents.map(agentView) : null, damaged,
        inbox: Object.fromEntries(Object.entries(inbox.waiting()).filter(([k]) => can(table, v.role, k + ':read'))),
      });
    }
    if (p === '/api/admin/audit' && req.method === 'GET') {
      const v = viewerOf(req);
      if (!v || v.bad || !v.role || !can(table, v.role, 'security:read')) return fail(req, res, 401, 'sign-in');
      return json(req, res, 200, { ok: true, entries: await audit.recent(200) });
    }
    if (p === '/api/admin/agents' || p === '/api/admin/agents/revoke') {
      if (req.method !== 'POST') return fail(req, res, 405, 'method');
      const v = writer(req, res, 'agents:write');
      if (!v) return;
      if (!v.role) return fail(req, res, 403, 'not-allowed');
      const body = await readBody(req, 4096);
      if (body.tooBig || !body.value) return fail(req, res, 400, 'bad-json');
      if (!(await codeOk(v, body.value))) { noteBad(ip); return fail(req, res, 403, 'code'); }
      if (p === '/api/admin/agents') {
        const party = String(body.value.name || '').trim().toLowerCase();
        if (!T.AGENT_SHAPE.test(party) || party === T.OWNER || party === T.LINE) return fail(req, res, 400, 'name');
        if (liveAgents().some((a) => a.party === party)) return fail(req, res, 409, 'name-taken');
        if (liveAgents().length >= MAX_AGENTS) return fail(req, res, 409, 'too-many-agents');
        const key = 'ha_' + crypto.randomBytes(32).toString('base64url');
        const row = { id: crypto.randomBytes(6).toString('hex'), party, hash: A.sha256(key), at: new Date(now()).toISOString() };
        try { await change((bk) => { bk.agents.push(row); }); } catch (err) { return fail(req, res, 503, err.reason || 'not-saved'); }
        await audit.add({ by: T.OWNER, action: 'agent.key.made', target: party, ip }).catch(() => {});
        return json(req, res, 201, { ok: true, key, row: agentView(row) });
      }
      const id = String(body.value.id || '');
      const a = book.agents.find((x) => x.id === id);
      if (!a) return fail(req, res, 404, 'not-found');
      if (!a.revokedAt) {
        try { await change((bk) => { bk.agents.find((x) => x.id === id).revokedAt = new Date(now()).toISOString(); }); } catch (err) { return fail(req, res, 503, err.reason || 'not-saved'); }
        await audit.add({ by: T.OWNER, action: 'agent.key.cancelled', target: a.party, ip }).catch(() => {});
      }
      return json(req, res, 200, { ok: true, row: agentView(book.agents.find((x) => x.id === id)) });
    }
    return fail(req, res, 404, 'not-found');
  }

  // Handle reads and changes to the team board.
  async function teamRoute(req, res, p) {
    const ip = con.ipOf(req);
    if (p === '/api/team' && req.method === 'GET') {
      if (blockedIp(ip)) return fail(req, res, 429, 'throttled');
      const v = viewerOf(req);
      if (v && v.bad) { noteBad(ip); return fail(req, res, 401, 'bad-key'); }
      if (!allows(v, 'team:read')) return fail(req, res, 401, 'sign-in');
      if (v.agent) change((bk) => { const a = bk.agents.find((x) => x.id === v.agent.id); if (a) a.lastAt = new Date(now()).toISOString(); }).catch(() => {});
      return json(req, res, 200, Object.assign({ ok: true, you: v.who, needs: board().needs(v.who).map((x) => x.id) }, board().view()));
    }
    if (p !== '/api/team/items' && p !== '/api/team/reply') return fail(req, res, 404, 'not-found');
    if (req.method !== 'POST') return fail(req, res, 405, 'method');
    const v = writer(req, res, 'team:write');
    if (!v) return;
    const body = await readBody(req, MAX_BODY);
    if (body.tooBig) return fail(req, res, 413, 'too-big');
    if (!body.value) return fail(req, res, 400, 'bad-json');
    if (!(await codeOk(v, body.value))) { noteBad(ip); return fail(req, res, 403, 'code'); }
    let out;
    if (p === '/api/team/items') {
      const c = T.cleanItem(body.value.item, v.who, parties());
      if (!c.ok) return fail(req, res, 400, 'bad-item', { field: c.field });
      try { out = await change(() => board().post(c.item, v.who)); } catch (err) { return fail(req, res, 503, err.reason || 'not-saved'); }
      if (!out.ok) return fail(req, res, 409, out.reason);
      if (!out.existing) await audit.add({ by: v.who, action: 'team.post', target: out.row.id, ip, detail: out.row.type + ' to ' + out.row.to }).catch(() => {});
      return json(req, res, out.existing ? 200 : 201, { ok: true, existing: out.existing, item: T.itemView(out.row) });
    }
    const c = T.cleanReply(body.value.reply);
    if (!c.ok) return fail(req, res, 400, 'bad-reply', { field: c.field });
    const id = String(body.value.id || '');
    try { out = await change(() => board().reply(id, c.reply, v.who)); } catch (err) { return fail(req, res, 503, err.reason || 'not-saved'); }
    if (!out.ok) return fail(req, res, out.reason === 'not-found' ? 404 : 409, out.reason);
    await audit.add({ by: v.who, action: 'team.reply', target: id, ip, detail: [c.reply.status && 'to ' + c.reply.status, c.reply.goAhead !== null && (c.reply.goAhead ? 'go ahead' : 'not now'), c.reply.choice !== null && 'picked ' + c.reply.choice].filter(Boolean).join(', ') || null }).catch(() => {});
    return json(req, res, 200, { ok: true, item: T.itemView(out.row) });
  }

  // ---- requirements channels: the owner (with a fresh code) and the agents' keys; only the owner approves or
  // closes ----
  async function channelRoute(req, res, p) {
    const ip = con.ipOf(req);
    if (p === '/api/channels' && req.method === 'GET') {
      if (blockedIp(ip)) return fail(req, res, 429, 'throttled');
      const v = viewerOf(req);
      if (v && v.bad) { noteBad(ip); return fail(req, res, 401, 'bad-key'); }
      if (!allows(v, 'channels:read')) return fail(req, res, 401, 'sign-in');
      return json(req, res, 200, Object.assign({ ok: true, you: v.who, damaged: channels.damaged() }, channels.view()));
    }
    const m = /^\/api\/channels\/(open|contract|note|act)$/.exec(p);
    if (!m) return fail(req, res, 404, 'not-found');
    if (req.method !== 'POST') return fail(req, res, 405, 'method');
    const v = writer(req, res, 'channels:write');
    if (!v) return;
    const body = await readBody(req, MAX_BODY);
    if (body.tooBig) return fail(req, res, 413, 'too-big');
    if (!body.value) return fail(req, res, 400, 'bad-json');
    if (!(await codeOk(v, body.value))) { noteBad(ip); return fail(req, res, 403, 'code'); }
    const who = v.role ? CH.OWNER : v.who;
    const name = v.role ? v.name : v.who;
    const id = String(body.value.id || '');
    if (m[1] !== 'open' && !CH.ID_SHAPE.test(id)) return fail(req, res, 400, 'bad-id');
    let c;
    if (m[1] === 'open') c = CH.cleanOpen(body.value.channel, who);
    else if (m[1] === 'contract') c = CH.cleanContract(body.value.contract);
    else if (m[1] === 'note') c = CH.cleanNote(body.value.note);
    else { if (who !== CH.OWNER) return fail(req, res, 403, 'owner-only'); c = CH.cleanAct(body.value.act); }
    if (!c.ok) return fail(req, res, 400, 'bad-' + m[1], { field: c.field });
    let out;
    try {
      out = await channels.change((ch) => (m[1] === 'open' ? ch.open(c.channel, who, name) : m[1] === 'contract' ? ch.contract(id, c.contract, who, name)
        : m[1] === 'note' ? ch.note(id, c.note, who, name) : ch.act(id, c.act, name)));
    } catch (err) { return fail(req, res, 503, err.reason || 'not-saved'); }
    if (!out.ok) return fail(req, res, out.reason === 'not-found' ? 404 : 409, out.reason, out.words ? { words: out.words } : undefined);
    await audit.add({ by: v.who, action: 'channel.' + (m[1] === 'act' ? c.act.act : m[1]), target: out.row.id, ip }).catch(() => {});
    return json(req, res, m[1] === 'open' ? 201 : 200, { ok: true, channel: CH.channelView(out.row) });
  }
  // device review: the last size walk's findings and pictures, and the headset stand-ins' pictures (devices.mjs)
  function deviceRoute(req, res, p, search) {
    if (req.method !== 'GET') return fail(req, res, 405, 'method');
    if (!staff(req, res, 'devices:read')) return;
    if (p === '/api/devices') return json(req, res, 200, Object.assign({ ok: true }, devicesView(o.root)));
    const q = new URLSearchParams(search || '');
    const b = devicesShot(o.root, q.get('kind'), q.get('i'));
    if (!b) return fail(req, res, 404, 'not-found');
    res.writeHead(200, con.headers(req, { 'Content-Type': 'image/png', 'Content-Length': b.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }));
    return res.end(b);
  }
  // play tests: the play tester's runs, one run's numbers and findings, and its pictures by number (playtest.mjs)
  function playRoute(req, res, p, search) {
    if (req.method !== 'GET') return fail(req, res, 405, 'method');
    if (!staff(req, res, 'playtest:read')) return;
    if (p === '/api/playtest') return json(req, res, 200, Object.assign({ ok: true }, playtestView(o.root)));
    const q = new URLSearchParams(search || '');
    if (p === '/api/playtest/run') {
      const run = playtestRun(o.root, q.get('game'), q.get('run'));
      return run ? json(req, res, 200, { ok: true, run }) : fail(req, res, 404, 'not-found');
    }
    const b = playtestShot(o.root, q.get('game'), q.get('run'), q.get('i'));
    if (!b) return fail(req, res, 404, 'not-found');
    res.writeHead(200, con.headers(req, { 'Content-Type': 'image/jpeg', 'Content-Length': b.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }));
    return res.end(b);
  }
  // Serve the available release history to the client.
  function releaseRoute(req, res) {
    if (req.method !== 'GET') return fail(req, res, 405, 'method');
    if (!staff(req, res, 'releases:read')) return;
    return json(req, res, 200, Object.assign({ ok: true }, releases()));
  }

  // ---- a project's own tiles ------------------------------------------------------------------------------------
  const modules = new Map();
  // Resolve the requested tile resource and permissions.
  async function tileRoute(req, res, p) {
    const route = tiles.flatMap((t) => (t.routes || []).map((r) => ({ t, r }))).find((x) => x.r.path === p);
    if (!route) return fail(req, res, 404, 'not-found');
    if (req.method !== route.r.method) return fail(req, res, 405, 'method');
    const v = viewerOf(req);
    if (!v || v.bad || !v.role) return fail(req, res, 401, 'sign-in');
    if (!can(table, v.role, route.r.capability)) return fail(req, res, 403, 'not-allowed');
    if (req.method === 'POST' && !con.fromPage(req)) return fail(req, res, 403, 'not-from-the-page');
    let mod = modules.get(route.t.id);
    if (!mod) {
      const f = fs.realpathSync(path.join(route.t.dir, route.t.server));
      if (!f.startsWith(fs.realpathSync(route.t.dir) + path.sep)) return fail(req, res, 500, 'tile-outside-its-folder');
      mod = await import(pathToFileURL(f).href);
      modules.set(route.t.id, mod);
    }
    if (typeof mod.handle !== 'function') return fail(req, res, 500, 'tile-has-no-handle');
    const ctx = {
      req, res, route: route.r.path, viewer: { role: v.role, name: v.name },
      json: (status, payload) => json(req, res, status, payload), readBody: (max) => readBody(req, Math.min(max || MAX_BODY, MAX_BODY)),
      freshCode: (code) => con.freshCode(code), audit: (entry) => audit.add(Object.assign({}, entry, { by: v.who, ip: con.ipOf(req) })),
      dataDir: path.join(o.dir, 'tiles', route.t.id),
    };
    fs.mkdirSync(ctx.dataDir, { recursive: true, mode: 0o700 });
    await mod.handle(ctx);
    if (!res.headersSent) fail(req, res, 500, 'tile-answered-nothing');
  }

  // the Amazing3D studio's models and library: a signed-in owner or staff member with amazing3d:read
  function studioAllowed(req) {
    const v = viewerOf(req);
    if (!v || v.bad || !v.role) return 'sign-in';
    return can(table, v.role, 'amazing3d:read') ? 'ok' : 'not-allowed';
  }

  // Serve a local file with its declared content type.
  async function sendFile(req, res, file, type) {
    let body;
    try { body = await fsp.readFile(file); } catch (err) { res.writeHead(404, con.headers(req, { 'Content-Type': 'text/plain; charset=utf-8' })); res.end('Not found'); return; }
    res.writeHead(200, con.headers(req, { 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP }));
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  // Route incoming requests through the administrative services.
  async function handle(req, res) {
    let url;
    try { url = new URL(req.url, 'http://admin.local'); } catch (err) { res.writeHead(400); res.end(); return; }
    const p = url.pathname;
    if (p === '/api/errors') return errors.report(req, res, con.ipOf(req), (max) => readRaw(req, max));
    const pub = /^\/api\/public\/([a-z]+)(?:\/([a-z]+))?$/.exec(p);
    if (pub) return inbox.intake(req, res, pub[1], pub[2] || null, con.ipOf(req), (max) => readRaw(req, max));
    if (p === '/api/codes/redeem') return redeem(req, res);
    if (p.startsWith('/api/staff/')) return staffRoute(req, res, p);
    if (p.startsWith('/api/admin/')) return adminRoute(req, res, p, url.search);
    if (p === '/api/team' || p.startsWith('/api/team/')) return teamRoute(req, res, p);
    if (p === '/api/channels' || p.startsWith('/api/channels/')) return channelRoute(req, res, p);
    if (p === '/api/releases') return releaseRoute(req, res);
    if (p === '/api/devices' || p === '/api/devices/shot') return deviceRoute(req, res, p, url.search);
    if (p === '/api/playtest' || p === '/api/playtest/run' || p === '/api/playtest/shot') return playRoute(req, res, p, url.search);
    if (p === '/api/logicmap') {
      // the logic map: a run's suites and how they tie together, read from this machine's .harness/ (logicmap.mjs)
      if (req.method !== 'GET') return fail(req, res, 405, 'method');
      if (!staff(req, res, 'logicmap:read')) return;
      return json(req, res, 200, Object.assign({ ok: true }, logicView(o.root)));
    }
    if (p.startsWith('/api/tiles/')) return tileRoute(req, res, p);
    if (await studioRoute(req, res, p, { root: o.root, headers: con.headers, allowed: studioAllowed })) return;
    if (PAGES[p] && (req.method === 'GET' || req.method === 'HEAD')) return sendFile(req, res, path.join(PUBLIC, PAGES[p][0]), PAGES[p][1]);
    if (PUBLIC_FILES[p] && (req.method === 'GET' || req.method === 'HEAD')) return sendFile(req, res, path.join(PUBLIC, PUBLIC_FILES[p][0]), PUBLIC_FILES[p][1]);
    const m = /^\/tiles\/([a-z][a-z0-9-]{1,30})\/([a-z0-9][a-z0-9._-]{0,60})$/.exec(p);
    if (m && (req.method === 'GET' || req.method === 'HEAD')) {
      const t = tiles.find((x) => x.own && x.id === m[1]);
      const v = viewerOf(req);
      if (!t || !t.files.includes(m[2])) { res.writeHead(404, con.headers(req, { 'Content-Type': 'text/plain; charset=utf-8' })); res.end('Not found'); return; }
      if (!v || v.bad || !v.role || !can(table, v.role, t.capability)) { res.writeHead(401, con.headers(req, { 'Content-Type': 'text/plain; charset=utf-8' })); res.end('Sign in first'); return; }
      return sendFile(req, res, path.join(t.dir, m[2]), TYPES[m[2].split('.').pop()] || 'application/octet-stream');
    }
    return con.handle(req, res);
  }

  return {
    handle,
    reload: () => { problems = loadAll(); return problems; },
    describe: () => '[admin] ' + (damaged ? 'its book is damaged: nothing is written; ' : '') + tiles.length + ' tiles, ' + liveAgents().length + ' agent keys, ' + book.items.filter((x) => x.status !== 'resolved').length + ' open on the Team board; ' + con.describe(),
    flush: async () => { await queue; await con.flush(); await audit.flush(); await security.flush(); await health.flush(); await errors.flush(); await accounts.flush(); await codes.flush(); await inbox.flush(); await channels.flush(); },
    stop: () => { security.stop(); health.stop(); if (sweeper) clearInterval(sweeper); },
    security, health, errors, accounts, codes, inbox,
  };
}

// Load project settings from the selected workspace.
function readProject(root) {
  try { const c = JSON.parse(fs.readFileSync(path.join(root, 'harness.config.json'), 'utf8')); return { project: c.project || '', branch: c.defaultBranch || 'main', speed: c.speed || null, releases: c.releases || null }; } catch (err) { return { project: '', branch: 'main', speed: null, releases: null }; }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.dirname(KIT);
  if (process.argv.includes('--reset-owner')) {
    console.log('[admin] the Admin and the console share the owner: run node harness/console/server.mjs --reset-owner');
    process.exit(2);
  }
  const dir = process.env.HARNESS_CONSOLE_DATA ? path.resolve(process.env.HARNESS_CONSOLE_DATA) : path.join(root, '.harness-console');
  const { project, branch, speed, releases } = readProject(root);
  const port = Number(process.env.HARNESS_ADMIN_PORT || process.env.HARNESS_CONSOLE_PORT || 8787);
  const host = process.env.HARNESS_ADMIN_HOST || process.env.HARNESS_CONSOLE_HOST || '127.0.0.1';
  // the Security audit asks the Admin itself, over this machine, for its routes with no sign-in
  const selfHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host.includes(':') ? '[' + host + ']' : host;
  const app = createAdmin({ dir, root, project, branch, speed, releases, host, trustProxy: process.env.HARNESS_TRUST_PROXY === '1', self: () => 'http://' + selfHost + ':' + port });
  const server = http.createServer((req, res) => {
    app.handle(req, res).catch((err) => {
      console.error('[admin] unhandled ' + (err && err.message));
      if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{"ok":false,"reason":"server-error"}'); }
    });
  });
  server.headersTimeout = 20000;
  server.requestTimeout = 60000;
  server.listen(port, host, () => console.log(app.describe() + '; listening on http://' + host + ':' + port + '/'));
}
