// Flow: Start the local setup service and open the project configuration page.
// Works with: ./install.mjs, ./bin/version.mjs, ./admin/tiles.mjs.
// start.mjs - SHAAG SETUP: one command, then a page in your browser walks every step, checks each one, and says what
// is next. Run it from the unzipped kit (or, once installed, from harness/ with `npm run harness:setup`):
//
//   node harness-kit/start.mjs --target ../my-app             open the setup page (it prints the address and opens it)
//   node harness-kit/start.mjs --target ../my-app --status    print every step and where it stands, change nothing
//   node harness-kit/start.mjs --target ../my-app --port 8790 --no-open
//
// THE STEPS: 1 this machine (Node, git), 2 install the kit, 3 the project (name, branch, production marker), 4 the
// Admin's tiles, 5 the owner (made on the Admin itself), 6 where the checks run, 7 the AI roles, 8 GitHub's settings,
// 9 device review (a project with pages gets the device size walk as its check:devices suite), 10 the proof (the
// kit's selftest), then a one-page report in harness/SETUP-REPORT.md. Stop at any step and run this
// again: the page starts where you are, because each step's state is read from the repository, not remembered.
//
// THE LOCKS: the page listens on 127.0.0.1 only and answers only a request addressed to 127.0.0.1 or localhost on its
// own port (another site's page cannot reach it through a renamed address); it opens only with the one-time code this
// terminal prints (in the address's #part, which no browser sends to a server); 10 wrong codes and it stops; every
// change is a POST of JSON with the page's own header from its own origin; it never asks for, shows or keeps a
// password,
// a key or a token (the owner is made on the Admin, keys go in your CI host's settings); it stops itself after two
// hours.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { plan, upgradeInfo, OWNED } from './install.mjs';
import { kitVersion, kitFiles } from './bin/version.mjs';
import { KIT_TILES, cleanSite } from './admin/tiles.mjs';
import { readRoles, cleanRoles, providerFor, AI_ROLES, PROVIDERS, DEFAULT_KEY_ENV, FILE as AI_FILE } from './ai/roles.mjs';

// Directory containing the setup service and installer.
const KIT = path.dirname(fileURLToPath(import.meta.url));
// Location of setup page assets.
const PUBLIC = path.join(KIT, 'setup');
// Time before an unused setup session expires.
const LIFE_MS = 2 * 60 * 60 * 1000;
// Limit on failed attempts to access setup.
const FAIL_LIMIT = 10;
// Runner choices offered during initial configuration.
const RUNNERS = ['hosted', 'local', 'cloud'];
// Content policy for the local setup interface.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
// Resources the local setup server may return.
const FILES = { '/': ['index.html', 'text/html; charset=utf-8'], '/setup.js': ['setup.js', 'text/javascript; charset=utf-8'], '/setup.css': ['setup.css', 'text/css; charset=utf-8'] };

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (err) { return null; } };
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 2) + '\n'); fs.renameSync(f + '.tmp', f); };
const choicesFile = (target) => path.join(target, '.harness-console', 'setup.json');

/** The repository's GitHub owner and name from its origin remote, or null. */
export function githubOf(target) {
  const r = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: target, encoding: 'utf8' });
  const url = String(r.stdout || '').trim();
  const m = /github\.com[/:]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(\.git)?$/.exec(url);
  return m ? { owner: m[1], repo: m[2] } : null;
}

/** The project's pages, if it has any: the first folder of the usual ones holding an index.html, or null. */
export const PAGE_FOLDERS = ['public', 'static', 'www', 'dist', 'build', 'site', 'web', 'src', 'app', '.'];
// Choose the network interface for setup.
export function interfaceOf(target) {
  for (const f of PAGE_FOLDERS) if (fs.existsSync(path.join(target, f, 'index.html'))) return { folder: f, page: '/' };
  return null;
}
const DEVICES_SUITE = 'check:devices';
const DEVICES_SCRIPT = 'node harness/adaptive/adaptive-run.mjs --config adaptive.config.mjs';
const PLAY_SCRIPT = 'playtest';
const PLAY_RUN = 'node harness/playtest/play.mjs --config adaptive.config.mjs';
/** Device review as the repository has it: the config, the script and the suite, and the play tester's script. */
export function devicesOf(target) {
  let scripts = {};
  try { scripts = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8')).scripts || {}; } catch (err) { scripts = {}; }
  const cfg = readJson(path.join(target, 'harness.config.json')) || {};
  const inSuites = cfg.suites === 'package.json' ? !!scripts[DEVICES_SUITE] : Array.isArray(cfg.suites) && cfg.suites.includes(DEVICES_SUITE);
  return { config: fs.existsSync(path.join(target, 'adaptive.config.mjs')), script: !!scripts[DEVICES_SUITE], suite: inSuites, play: !!scripts[PLAY_SCRIPT] || !fs.existsSync(path.join(target, 'harness', 'playtest')) };
}
/** The device walk's starting config for a folder of static pages: every value a plain string, nothing run from it. */
export function devicesConfig(name, ui) {
  const q = (v) => JSON.stringify(String(v));
  return ['// adaptive.config.mjs - device review (the kit\'s size walk, harness/adaptive/README.md). Written by the setup page;',
    '// yours to change: add every screen and state people reach (ADAPTIVE-FRAMEWORK.md section 6). For an app that needs',
    '// its own server, start it and set baseUrl (127.0.0.1) in place of serve.',
    'export default {',
    '  name: ' + q(name) + ',',
    '  build: process.env.GIT_COMMIT || \'\',',
    '  serve: ' + q(ui.folder === '.' ? '.' : './' + ui.folder) + ',',
    '  allowHosts: [],',
    '  screens: [{ name: \'start\', path: ' + q(ui.page) + ' }],',
    '  lessons: \'./adaptive-lessons.json\',',
    '};', ''].join('\n');
}

/** The kit's own files that the installer puts in harness/ and that are not there now, as relative paths. */
export function missingKitFiles(target) {
  const dest = path.join(target, 'harness');
  return kitFiles(KIT).filter((r) => OWNED.includes(r.split('/')[0]) && !fs.existsSync(path.join(dest, r)));
}

/**
 * Every step and where it stands, read fresh from the repository: [{ id, title, state, detail }], state one of done,
 * todo or later (a part that arrives in a later kit version; it never blocks the steps after it).
 */
export function steps(target) {
  const out = [];
  const add = (id, title, state, detail, extra) => out.push(Object.assign({ id, title, state, detail }, extra || {}));
  const major = Number(process.versions.node.split('.')[0]);
  const git = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;
  const repo = fs.existsSync(path.join(target, '.git'));
  add('machine', 'This machine', major >= 20 && git && repo ? 'done' : 'todo',
    'Node ' + process.versions.node + (major >= 20 ? '' : ' (needs 20 or later)') + ', git ' + (git ? 'found' : 'not found') + ', ' + (repo ? 'a git repository at ' + target : target + ' is not the top of a git repository'));
  const kit = kitVersion(KIT);
  const installed = fs.existsSync(path.join(target, 'harness')) ? kitVersion(path.join(target, 'harness')) : null;
  // The same version is not enough: a kit file deleted or lost from harness/ also leaves this step to do (installing
  // again puts it back).
  const same = !!(installed && kit && installed.version === kit.version);
  const missing = same ? missingKitFiles(target) : [];
  add('install', 'Install the kit', same && !missing.length ? 'done' : 'todo',
    installed ? 'harness/ holds ' + installed.version + (kit && installed.version !== kit.version ? '; this kit is ' + kit.version : '') +
      (missing.length ? '; ' + missing.length + (missing.length === 1 ? ' kit file is' : ' kit files are') + ' missing (first: ' + missing[0] + '); install again to put ' + (missing.length === 1 ? 'it' : 'them') + ' back' : '') : 'not installed yet',
    { kit: kit ? kit.version : null });
  const cfg = readJson(path.join(target, 'harness.config.json')) || {};
  const choices = readJson(choicesFile(target)) || {};
  add('project', 'Your project', cfg.project && choices.project ? 'done' : 'todo', cfg.project ? 'name "' + cfg.project + '", branch ' + (cfg.defaultBranch || 'main') + (Array.isArray(cfg.refuseOnEnv) && cfg.refuseOnEnv.length ? ', production marker ' + cfg.refuseOnEnv.join(', ') : ', no production marker yet') : 'not named yet',
    { project: cfg.project || '', branch: cfg.defaultBranch || 'main', marker: Array.isArray(cfg.refuseOnEnv) ? cfg.refuseOnEnv.join(', ') : '' });
  const tiles = readJson(path.join(target, 'admin.tiles.json'));
  add('tiles', 'The Admin\'s tiles', tiles ? 'done' : 'todo', tiles ? 'chosen: ' + KIT_TILES.filter((t) => !(tiles.off || []).includes(t.id)).length + ' kit tiles on' : 'not chosen yet',
    { tiles: KIT_TILES.map((t) => ({ id: t.id, name: t.name, line: t.line, ready: t.ready, on: !(tiles && (tiles.off || []).includes(t.id)) })), site: (tiles && tiles.site) || {} });
  const book = readJson(path.join(target, '.harness-console', 'console.json'));
  add('owner', 'The owner', book && book.owner ? 'done' : 'todo', book && book.owner ? 'the owner is made' : 'no owner yet');
  add('runner', 'Where the checks run', RUNNERS.includes(choices.runner) ? 'done' : 'todo', RUNNERS.includes(choices.runner) ? { hosted: 'on the CI host\'s own machines', local: 'on a machine of yours', cloud: 'on a second cloud server' }[choices.runner] : 'not chosen yet', { runner: choices.runner || null });
  const ai = readRoles(target);
  const aiSet = AI_ROLES.map((r) => { const p = providerFor(ai.config, r.id); return r.name + ' ' + (p ? p.name : 'none'); });
  const aiDone = ai.found && !ai.problems.length && AI_ROLES.every((r) => providerFor(ai.config, r.id));
  add('ai', 'Your AI roles', aiDone ? 'done' : 'todo', ai.found ? (ai.problems.length ? ai.problems.length + ' problem(s) in ' + AI_FILE : aiSet.join(', ')) : 'not chosen yet',
    { ai: { found: ai.found, problems: ai.problems, config: ai.config, roles: AI_ROLES, providers: PROVIDERS, keyEnv: DEFAULT_KEY_ENV } });
  const gh = githubOf(target);
  add('github', 'GitHub\'s settings', choices.github ? 'done' : 'todo', gh ? gh.owner + '/' + gh.repo : 'no GitHub remote named origin yet', { gh });
  const ui = interfaceOf(target);
  const dv = devicesOf(target);
  const dvDone = dv.config && dv.script && dv.suite && dv.play;
  add('devices', 'Device review', !ui || dvDone ? 'done' : 'todo',
    !ui ? 'no pages found (no index.html in ' + PAGE_FOLDERS.join(', ') + '): nothing to review' : dvDone ? 'pages in ' + ui.folder + ': phones, tablets, laptops and desktops at every precheck and gate (' + DEVICES_SUITE + '), and the play tester (npm run ' + PLAY_SCRIPT + ')' : 'pages in ' + ui.folder + ', not reviewed on devices yet',
    { ui, devices: dv });
  const report = fs.existsSync(path.join(target, 'harness', 'SETUP-REPORT.md'));
  add('proof', 'The proof', report && choices.proof ? 'done' : 'todo', report && choices.proof ? 'the selftest passed ' + choices.proof : 'not run yet');
  return out;
}

/** The one-page report of what was set, written after the proof passes. No secret is ever in it. */
export function report(target, list, when) {
  const lines = ['# SHAAG setup report', '', 'Written by the setup page on ' + when + '. Run `npm run harness:setup` again to change anything; this file is rewritten then.', '', '| Step | State | What |', '| --- | --- | --- |'];
  for (const s of list) lines.push('| ' + s.title + ' | ' + s.state + ' | ' + String(s.detail).replace(/\|/g, '/') + ' |');
  lines.push('', 'Next: read harness/HARNESS.md (how the line runs), harness/LESSONS.md (the rules every agent reads) and harness/admin/README.md (the Admin and its tiles).', '');
  fs.writeFileSync(path.join(target, 'harness', 'SETUP-REPORT.md'), lines.join('\n'));
}

// Create the local project setup service.
export function createSetup(opts) {
  const target = path.resolve(opts.target);
  const port = opts.port;
  const now = opts.now || (() => Date.now());
  const code = opts.code || crypto.randomBytes(9).toString('base64url');
  const codeHash = crypto.createHash('sha256').update(code).digest();
  const sessions = new Set();
  let fails = 0;
  let proving = null;
  const stop = typeof opts.stop === 'function' ? opts.stop : () => {};

  const allowedHost = (h) => h === '127.0.0.1:' + port || h === 'localhost:' + port;
  // Set response headers for the setup interface.
  function headers(extra) { return Object.assign({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin' }, extra || {}); }
  // Send the requested status and structured response.
  function json(res, status, v, extra) { const b = JSON.stringify(v); res.writeHead(status, headers(Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(b) }, extra || {}))); res.end(b); }
  // Read the submitted setup form payload.
  function body(req) {
    return new Promise((resolve) => {
      const chunks = []; let size = 0;
      req.on('data', (c) => { size += c.length; if (size <= 8192) chunks.push(c); });
      req.on('end', () => { if (size > 8192) return resolve(null); try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : null); } catch (err) { resolve(null); } });
      req.on('error', () => resolve(null));
    });
  }
  const cookieOf = (req) => { const m = /(?:^|;\s*)hs=([A-Za-z0-9_-]{43})/.exec(String(req.headers.cookie || '')); return m ? m[1] : ''; };
  const signedIn = (req) => sessions.has(cookieOf(req));
  // Verify that the request originated from the setup page.
  function fromPage(req) {
    if (req.headers['x-harness-setup'] !== '1' || !/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return false;
    const origin = req.headers.origin;
    if (origin) { try { if (!allowedHost(new URL(origin).host)) return false; } catch (err) { return false; } }
    return true;
  }

  // Route requests to the appropriate setup operation.
  async function handle(req, res) {
    if (!allowedHost(String(req.headers.host || ''))) { res.writeHead(421, headers({ 'Content-Type': 'text/plain' })); res.end('This setup page answers only at 127.0.0.1:' + port); return; }
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;
    if (FILES[p] && req.method === 'GET') {
      const f = fs.readFileSync(path.join(PUBLIC, FILES[p][0]));
      res.writeHead(200, headers({ 'Content-Type': FILES[p][1], 'Content-Length': f.length, 'Content-Security-Policy': CSP }));
      res.end(f); return;
    }
    if (!p.startsWith('/api/')) { res.writeHead(404, headers({ 'Content-Type': 'text/plain' })); res.end('Not found'); return; }
    if (req.method === 'POST' && !fromPage(req)) return json(res, 403, { ok: false, reason: 'not-from-the-page' });
    if (p === '/api/open' && req.method === 'POST') {
      const v = await body(req);
      const given = crypto.createHash('sha256').update(String((v && v.code) || '')).digest();
      if (!crypto.timingSafeEqual(given, codeHash)) {
        fails++;
        if (fails >= FAIL_LIMIT) { json(res, 403, { ok: false, reason: 'stopped' }); stop('10 wrong codes: the setup page stopped. Run it again for a new code.'); return; }
        return json(res, 403, { ok: false, reason: 'bad-code' });
      }
      const tok = crypto.randomBytes(32).toString('base64url');
      sessions.add(tok);
      return json(res, 200, { ok: true }, { 'Set-Cookie': 'hs=' + tok + '; Path=/; HttpOnly; SameSite=Strict' });
    }
    if (!signedIn(req)) return json(res, 401, { ok: false, reason: 'code' });
    if (p === '/api/steps' && req.method === 'GET') return json(res, 200, { ok: true, target, steps: steps(target), proving: !!proving });
    if (req.method !== 'POST') return json(res, 405, { ok: false, reason: 'method' });
    const v = await body(req);
    if (!v) return json(res, 400, { ok: false, reason: 'bad-json' });
    const choices = readJson(choicesFile(target)) || {};
    const save = (k, val) => { choices[k] = val; writeJson(choicesFile(target), choices); };

    if (p === '/api/install') {
      if (!fs.existsSync(path.join(target, '.git'))) return json(res, 409, { ok: false, reason: 'not-a-repository' });
      if (path.resolve(KIT) === path.join(target, 'harness')) return json(res, 409, { ok: false, reason: 'run-from-the-kit' });
      const up = upgradeInfo(target);
      if (up.downgrade) return json(res, 409, { ok: false, reason: 'downgrade', from: up.from, to: up.to });
      const { rows } = plan(target, {});
      if (v.dry !== false) return json(res, 200, { ok: true, from: up.from, to: up.to, changes: up.changes, rows: rows.map((r) => ({ file: r.file, what: r.what })) });
      for (const r of rows) r.write();
      return json(res, 200, { ok: true, done: rows.map((r) => r.file) });
    }
    if (p === '/api/project') {
      const file = path.join(target, 'harness.config.json');
      const cfg = readJson(file);
      if (!cfg) return json(res, 409, { ok: false, reason: 'install-first' });
      const name = String(v.project || '').trim().slice(0, 80);
      const branch = String(v.branch || '').trim();
      const marker = String(v.marker || '').trim();
      if (!name) return json(res, 400, { ok: false, reason: 'name' });
      if (!/^[A-Za-z0-9._/-]{1,100}$/.test(branch)) return json(res, 400, { ok: false, reason: 'branch' });
      if (marker && !/^[A-Z][A-Z0-9_]{1,60}$/.test(marker)) return json(res, 400, { ok: false, reason: 'marker' });
      cfg.project = name; cfg.defaultBranch = branch; cfg.refuseOnEnv = marker ? [marker] : [];
      writeJson(file, cfg);
      save('project', true);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/tiles') {
      if (!fs.existsSync(path.join(target, 'harness'))) return json(res, 409, { ok: false, reason: 'install-first' });
      const on = Array.isArray(v.on) ? v.on.map(String) : [];
      const file = path.join(target, 'admin.tiles.json');
      const was = readJson(file) || { off: [], capabilities: {}, tiles: [] };
      was.off = KIT_TILES.map((t) => t.id).filter((id) => !on.includes(id));
      // the live site, for Security, Server health and Page errors: an empty address takes it out
      if (v.site && typeof v.site === 'object') {
        const problems = [];
        const url = String(v.site.url || '').trim();
        if (!url) delete was.site;
        else {
          const site = cleanSite({ url, health: String(v.site.health || '').trim() || undefined }, problems);
          if (problems.length) return json(res, 400, { ok: false, reason: 'site' });
          was.site = Object.assign({}, was.site || {}, site);
        }
      }
      writeJson(file, was);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/ai') {
      // the roles file: provider names, model names and key VARIABLE names only. A key typed here is refused.
      if (!fs.existsSync(path.join(target, 'harness'))) return json(res, 409, { ok: false, reason: 'install-first' });
      const raw = { v: 1, all: v.all || null, roles: {}, providers: {} };
      for (const name of PROVIDERS) { const x = v.providers && v.providers[name]; if (x && x.model) raw.providers[name] = { model: String(x.model).trim(), keyEnv: String(x.keyEnv || DEFAULT_KEY_ENV[name]).trim() }; }
      for (const r of AI_ROLES) if (v.roles && v.roles[r.id]) raw.roles[r.id] = String(v.roles[r.id]);
      const { config, problems } = cleanRoles(raw);
      if (problems.length) return json(res, 400, { ok: false, reason: 'ai', detail: problems.join('; ') });
      if (!AI_ROLES.every((r) => providerFor(config, r.id))) return json(res, 400, { ok: false, reason: 'ai', detail: 'every role needs a provider, its own or the one for all' });
      writeJson(path.join(target, AI_FILE), config);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/runner') {
      if (!RUNNERS.includes(v.runner)) return json(res, 400, { ok: false, reason: 'runner' });
      save('runner', v.runner);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/github') { save('github', true); return json(res, 200, { ok: true }); }
    if (p === '/api/devices') {
      // device review for a project with pages: the walk's config (never over yours), its script and its suite
      if (!fs.existsSync(path.join(target, 'harness', 'adaptive', 'adaptive-run.mjs'))) return json(res, 409, { ok: false, reason: 'install-first' });
      const ui = interfaceOf(target);
      if (!ui) return json(res, 409, { ok: false, reason: 'no-pages' });
      const cfgFile = path.join(target, 'harness.config.json');
      const cfg = readJson(cfgFile);
      if (!cfg) return json(res, 409, { ok: false, reason: 'install-first' });
      const pkgFile = path.join(target, 'package.json');
      const pkg = readJson(pkgFile) || {};
      const done = [];
      const conf = path.join(target, 'adaptive.config.mjs');
      if (!fs.existsSync(conf)) { fs.writeFileSync(conf, devicesConfig(cfg.project || path.basename(target), ui)); done.push('adaptive.config.mjs'); }
      pkg.scripts = pkg.scripts || {};
      if (!pkg.scripts[DEVICES_SUITE]) { pkg.scripts[DEVICES_SUITE] = DEVICES_SCRIPT; writeJson(pkgFile, pkg); done.push('package.json ' + DEVICES_SUITE); }
      if (fs.existsSync(path.join(target, 'harness', 'playtest', 'play.mjs')) && !pkg.scripts[PLAY_SCRIPT]) { pkg.scripts[PLAY_SCRIPT] = PLAY_RUN; writeJson(pkgFile, pkg); done.push('package.json ' + PLAY_SCRIPT); }
      if (Array.isArray(cfg.suites) && !cfg.suites.includes(DEVICES_SUITE)) { cfg.suites.push(DEVICES_SUITE); writeJson(cfgFile, cfg); done.push('harness.config.json suites'); }
      const ign = path.join(target, '.gitignore');
      for (const folder of ['adaptive-report', 'playtest-report']) {
        const ignText = fs.existsSync(ign) ? fs.readFileSync(ign, 'utf8') : '';
        if (!new RegExp('^\\/?' + folder + '\\/?$', 'm').test(ignText)) { fs.writeFileSync(ign, ignText + (ignText && !ignText.endsWith('\n') ? '\n' : '') + folder + '/\n'); done.push('.gitignore ' + folder + '/'); }
      }
      return json(res, 200, { ok: true, done, needs: 'npm i -D playwright && npx playwright install chromium' });
    }
    if (p === '/api/proof') {
      if (!fs.existsSync(path.join(target, 'harness', 'selftest', 'run.mjs'))) return json(res, 409, { ok: false, reason: 'install-first' });
      if (proving) return json(res, 409, { ok: false, reason: 'running' });
      proving = new Promise((resolve) => {
        const child = spawn(process.execPath, [path.join('harness', 'selftest', 'run.mjs')], { cwd: target, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        const keep = (c) => { out = (out + c.toString('utf8')).slice(-20000); };
        child.stdout.on('data', keep); child.stderr.on('data', keep);
        const timer = setTimeout(() => child.kill(), 15 * 60 * 1000);
        child.on('close', (status) => { clearTimeout(timer); resolve({ status, out }); });
      });
      const r = await proving;
      proving = null;
      const passed = r.status === 0;
      if (passed) { save('proof', new Date(now()).toISOString()); report(target, steps(target), new Date(now()).toISOString()); }
      return json(res, 200, { ok: true, passed, tail: r.out.split('\n').slice(-40).join('\n') });
    }
    return json(res, 404, { ok: false, reason: 'not-found' });
  }
  return { handle, code };
}

// Launch the local setup page in a browser.
function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try { const c = spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }); c.on('error', () => {}); c.unref(); } catch (err) { /* the address is printed anyway */ }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const at = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const target = path.resolve(at('--target') || (path.basename(KIT) === 'harness' ? path.dirname(KIT) : '.'));
  if (args.includes('--help') || args.includes('-h')) { console.log('usage: node harness-kit/start.mjs --target <repository> [--status] [--port 8790] [--no-open]'); process.exit(0); }
  if (args.includes('--status')) {
    for (const s of steps(target)) console.log((s.state === 'done' ? '  done   ' : s.state === 'later' ? '  later  ' : '  todo   ') + s.title + ': ' + s.detail);
    process.exit(0);
  }
  const port = Number(at('--port') || 8790);
  let server;
  const stop = (why) => { console.log('[setup] ' + why); setTimeout(() => process.exit(0), 200); };
  const app = createSetup({ target, port, stop });
  server = http.createServer((req, res) => { app.handle(req, res).catch((err) => { console.error('[setup] ' + err.message); if (!res.headersSent) { res.writeHead(500); res.end(); } }); });
  server.listen(port, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + port + '/#' + app.code;
    console.log('SHAAG setup for ' + target);
    console.log('Open this address in your browser (it holds a one-time code; never share it):');
    console.log('  ' + url);
    console.log('The page stops itself in two hours, or press Ctrl+C here. Run this again to pick up where you left off.');
    if (!args.includes('--no-open')) openBrowser(url);
  });
  setTimeout(() => stop('two hours are up: the setup page stopped. Run it again to go on.'), LIFE_MS).unref();
}
