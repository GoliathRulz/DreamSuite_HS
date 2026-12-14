// setup-auto.mjs - DreamSuite's "Set it up": does the kit's setup steps for the user, in one go, through the kit's
// own setup handler (start.mjs createSetup), so every check the kit makes on its setup page is made here too.
// The app compiles this file into itself and runs it with its bundled Node, only after the kit passes its manifest
// check and the user gives a fresh authenticator code. It is never read from disk at run time.
//
//   node --input-type=module -e <this file> <kit folder> <project folder> <job as JSON>
//
// It listens on nothing: the kit's handler is called in this process with requests built here. It never asks for,
// writes or prints a password, a key or a token. Prints one line of JSON: { did: [...], steps: [...] }.
// Flow: lib.rs runs it with the bundled Node; it calls the kit's setup handler step by step and prints what it did
// and the steps' states as JSON.
// Works with: lib.rs (setup_run), kit start.mjs createSetup, ui/app.js (Set it up).
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const [kit, target, jobText] = process.argv.slice(1);
const job = JSON.parse(jobText);
const { createSetup, steps } = await import(pathToFileURL(path.join(kit, 'start.mjs')).href);
const { KIT_TILES } = await import(pathToFileURL(path.join(kit, 'admin', 'tiles.mjs')).href);

const PORT = 1; // never listened on: only the Host header the kit's handler expects
const app = createSetup({ target, port: PORT });
let cookie = '';

// Sends one request to the kit's setup handler in this process and returns its answer.
function call(method, url, body) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = { host: '127.0.0.1:' + PORT, 'x-harness-setup': '1', 'content-type': 'application/json', cookie };
    let status = 0, headers = {}, text = '';
    const res = { headersSent: false, writeHead(s, h) { status = s; headers = h || {}; this.headersSent = true; }, end(b) { text = b ? String(b) : ''; let v = null; try { v = JSON.parse(text); } catch (err) { v = null; } resolve({ status, headers, body: v }); } };
    app.handle(req, res).catch((err) => resolve({ status: 500, headers: {}, body: { ok: false, reason: String(err && err.message) } }));
    setImmediate(() => { if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body))); req.emit('end'); });
  });
}

const did = [];
const note = (id, ok, what) => did.push({ id, ok, what });
const why = (r) => (r.body && (r.body.detail || r.body.reason)) || ('status ' + r.status);

const open = await call('POST', '/api/open', { code: app.code });
const m = /hs=([A-Za-z0-9_-]{43})/.exec(String(open.headers['Set-Cookie'] || ''));
if (!m) { note('open', false, 'the kit\'s setup did not open'); finish(); }
cookie = 'hs=' + m[1];

// 1 This machine: the project folder must be a git repository. A new one is made here, on the branch the user named.
if (!fs.existsSync(path.join(target, '.git'))) {
  fs.mkdirSync(target, { recursive: true });
  const g = spawnSync('git', ['init', '-b', job.branch], { cwd: target, encoding: 'utf8' });
  if (g.error) { note('machine', false, 'Git is not installed. Install it from https://git-scm.com, then press Set it up again.'); finish(); }
  note('machine', g.status === 0, g.status === 0 ? 'made a new git repository on ' + job.branch : 'git init failed: ' + String(g.stderr).trim());
  if (g.status !== 0) finish();
}
// 2 Install the kit (the kit refuses a downgrade itself).
let r = await call('POST', '/api/install', { dry: false });
note('install', r.status === 200, r.status === 200 ? 'installed ' + ((r.body.done || []).length) + ' files' : why(r));
if (r.status !== 200) finish();
// 3 The project.
r = await call('POST', '/api/project', { project: job.project, branch: job.branch, marker: job.marker || '' });
note('project', r.status === 200, r.status === 200 ? 'named "' + job.project + '" on ' + job.branch : why(r));
// 4 The Admin's tiles: every tile that is ready, unless the user already chose.
if (!fs.existsSync(path.join(target, 'admin.tiles.json'))) {
  r = await call('POST', '/api/tiles', { on: KIT_TILES.filter((t) => t.ready).map((t) => t.id) });
  note('tiles', r.status === 200, r.status === 200 ? 'every ready tile on' : why(r));
}
// 6 Where the checks run.
r = await call('POST', '/api/runner', { runner: job.runner });
note('runner', r.status === 200, r.status === 200 ? 'checks run: ' + job.runner : why(r));
// 9 Device review (kit 2.4.0 and later): a project with pages gets the device size walk as its check:devices suite, so
// every precheck and gate shows it at phone, tablet, laptop and desktop sizes (Goliath, 2026-12-11: automatic for any
// project with an interface). A kit without the step, or a project with no pages, has nothing to do here.
{
  let list = [];
  try { list = steps(target); } catch (err) { list = []; }
  const dv = list.find((s) => s.id === 'devices');
  if (dv && dv.state === 'todo') {
    r = await call('POST', '/api/devices', {});
    note('devices', r.status === 200, r.status === 200 ? 'device review set up: ' + ((r.body.done || []).join(', ') || 'already there') + '; it needs Playwright\'s Chromium once: ' + r.body.needs : why(r));
  }
}
// 9b GitHub's four settings, when the owner says in the setup wizard that each is made (the kit's own "I set all four";
// the settings live on github.com, where only the owner can make them).
if (job.github) {
  r = await call('POST', '/api/github', {});
  note('github', r.status === 200, r.status === 200 ? 'GitHub\'s four settings marked made' : why(r));
}
// 10 The proof: the kit's own selftest, when asked for.
if (job.proof) {
  r = await call('POST', '/api/proof', {});
  const passed = r.status === 200 && r.body && r.body.passed;
  note('proof', !!passed, passed ? 'the selftest passed' : r.status === 200 ? 'the selftest failed: ' + proofWhy(r.body.tail) : why(r));
}
finish();

// Picks the lines that say why the selftest failed: its FAIL lines or the error itself, never the stack's last frames
// (Goliath's setup, 2026-12-14, showed only "at ... run.mjs:65:3 / Node.js v26.15.0").
function proofWhy(tail) {
  const lines = String(tail || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const said = lines.filter((l) => /^FAIL |^\w*Error\b|^Error:/.test(l));
  return (said.length ? said.slice(0, 3) : lines.filter((l) => !/^at |^Node\.js v/.test(l)).slice(-3)).join(' / ') || 'no output';
}

// Prints what was done and every step's state as JSON, then exits.
function finish() {
  let list = [];
  try { list = steps(target); } catch (err) { list = []; }
  process.stdout.write(JSON.stringify({ did, steps: list.map((s) => ({ id: s.id, state: s.state, title: s.title, detail: String(s.detail) })) }) + '\n');
  process.exit(0);
}
