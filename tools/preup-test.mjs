// THE UPDATE BEFORE SETUP WINDOW. Drives the "Updating before setup" box in Chromium against a stand-in for the app's
// commands that sends the same `update-progress` steps the app does, and checks what a person sees: each step, the
// megabytes and a real progress bar while the app downloads, Skip for now while checking or downloading and never while
// installing, help after 30 seconds with nothing coming in, and the right words at the end (newest version, skipped,
// could not update). Also a check that never answers: after Skip the box still closes.
// Flow: one fresh page per case; the test sends steps through the stand-in's listen and answers update_before_setup.
// Works with: ui/app.js (updateBeforeSetup), ui/app-rules.js (opens it while setup is left), safety.rs (the steps).
// Run with npm test.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The repository and window folders, the made-up address the pages load from, and the file types served.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UI = path.join(ROOT, 'ui');
const ORIGIN = 'http://app.local';
const TYPES = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.ogg': 'audio/ogg',
};

// Serves a file from ui/ for the fake origin, refusing anything outside that folder.
async function serve(route) {
  const file = path.join(UI, decodeURIComponent(new URL(route.request().url()).pathname));
  if (!file.startsWith(UI + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile())
    return route.fulfill({ status: 404, body: '' });
  return route.fulfill({
    body: fs.readFileSync(file),
    contentType: TYPES[path.extname(file)] || 'application/octet-stream',
  });
}

// The stand-in: setup is left, so the box opens; the test answers update_before_setup and sends the steps.
function standIn() {
  localStorage.setItem('ds.tour.done', '1');
  const ids = ['machine', 'install', 'project', 'tiles', 'runner', 'devices', 'proof', 'owner', 'github', 'ai'];
  const steps = ids.map((id) => ({ id, state: 'todo', title: id }));
  const T = (window.__T = { handlers: [], calls: [], answer: null });
  window.__TAURI__ = {
    event: {
      listen: (name, fn) => {
        if (name === 'update-progress') T.handlers.push(fn);
        return Promise.resolve(() => {
          T.handlers = T.handlers.filter((h) => h !== fn);
        });
      },
      emit: () => Promise.resolve(),
    },
    window: { getCurrentWindow: () => ({ label: 'main', listen: () => Promise.resolve(() => {}) }) },
    core: {
      invoke: async (c) => {
        T.calls.push(c);
        if (c === 'engine_status') return { running: true, workspace: 'C:\\DreamSuite', steps, kit: '2.24.0' };
        if (c === 'vault_status') return { exists: true, open: true, names: [] };
        if (c === 'optional_view' || c === 'first_run') return { asked: true };
        if (c === 'update_before_setup') return new Promise((res) => (T.answer = res));
        if (c === 'update_before_setup_skip') return null;
        throw 'not mocked ' + c;
      },
    },
  };
  window.__send = (p) => T.handlers.forEach((h) => h({ payload: Object.assign({ done: false, error: null }, p) }));
}

// What the box shows now: its status line, detail line, bar and the buttons a person can see.
function look(p) {
  return p.evaluate(() => {
    const d = document.querySelector('dialog.preup');
    if (!d) return null;
    const bar = d.querySelector('.progress');
    return {
      say: d.querySelector('[role=status]').textContent,
      det: d.querySelector('.preup__det').textContent,
      now: bar.getAttribute('aria-valuenow'),
      busy: bar.classList.contains('progress--busy'),
      buttons: [...d.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.textContent),
    };
  });
}

// One case on a fresh page; returns its faults as sentences.
async function run(browser, name, body) {
  const faults = [];
  const p = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.route(ORIGIN + '/**', serve);
  await p.addInitScript(standIn);
  await p.goto(ORIGIN + '/index.html');
  await p.waitForFunction(() => document.querySelector('dialog.preup') && window.__T.answer, null, { timeout: 15000 });
  const want = (ok, what) => {
    if (!ok) faults.push(name + ': ' + what);
  };
  try {
    await body(p, want);
  } catch (e) {
    faults.push(name + ': ' + (e.message || e));
  }
  for (const e of errs) faults.push(name + ': script error: ' + e);
  await p.close();
  return faults;
}

// Sends one step and lets the page draw it.
async function send(p, step) {
  await p.evaluate((s) => window.__send(s), step);
  await p.waitForTimeout(120);
}

// Answers update_before_setup and waits for the end words.
async function answer(p, r) {
  await p.evaluate((x) => window.__T.answer(x), r);
  await p.waitForTimeout(200);
  return look(p);
}

// Each case: its name, and what it sends and checks. Together they cover every step kind and every way the box ends.
const CASES = [
  [
    'the app downloads, installs and restarts',
    async (p, want) => {
      await send(p, { id: 'app', step: 'Checking for signed updates', pct: null });
      let v = await look(p);
      want(v.say === 'Checking for signed updates...', 'checking shows "' + v.say + '"');
      want(v.buttons.includes('Skip for now'), 'no Skip while checking');
      await send(p, { id: 'app', step: 'Downloading DreamSuite 1.11.0: 48 of 126 MB', pct: 38 });
      v = await look(p);
      want(v.say === 'Downloading DreamSuite 1.11.0...', 'the download step reads "' + v.say + '"');
      want(v.det === '48 of 126 MB (38%)', 'the detail reads "' + v.det + '"');
      want(v.now === '38' && !v.busy, 'the bar is not at 38%');
      want(v.buttons.includes('Skip for now'), 'no Skip while downloading');
      await send(p, { id: 'app', step: 'Downloading DreamSuite 1.11.0: 49 of 126 MB', pct: 39 });
      v = await look(p);
      want(v.say === 'Downloading DreamSuite 1.11.0...', 'each percent changed the spoken line');
      await send(p, { id: 'app', step: 'Installing DreamSuite 1.11.0; the app restarts by itself', pct: 100 });
      v = await look(p);
      want(!v.buttons.includes('Skip for now'), 'Skip shows while installing');
      v = await answer(p, { installed: [], failed: [], app: '1.11.0', skipped: null });
      want(v.say === 'You have the newest version.', 'the end reads "' + v.say + '"');
    },
  ],
  [
    'a content update names what it installs',
    async (p, want) => {
      await send(p, { id: 'amazing3d', step: 'Downloading', pct: 12 });
      const v = await look(p);
      want(v.say === 'Amazing3D: Downloading...', 'the step reads "' + v.say + '"');
      want(v.det === '(12%)' && v.now === '12', 'the percent is not shown');
      const end = await answer(p, { installed: ['Amazing3D 1.4.1'], failed: [], app: null, skipped: null });
      want(end.say === 'Installed Amazing3D 1.4.1.', 'the end reads "' + end.say + '"');
    },
  ],
  [
    'nothing comes in, then Skip for now',
    async (p, want) => {
      await send(p, { id: 'app', step: 'Downloading DreamSuite 1.11.0: 3 of 126 MB', pct: 2 });
      await p.waitForTimeout(31500);
      let v = await look(p);
      want(/Nothing has come in for 30 seconds/.test(v.det), 'no help after 30 seconds: "' + v.det + '"');
      want(v.buttons.includes('Try again') && v.buttons.includes('Skip for now'), 'no Try again and Skip');
      await p.click('dialog.preup button:has-text("Skip for now")');
      await p.waitForTimeout(150);
      want(await p.evaluate(() => window.__T.calls.includes('update_before_setup_skip')), 'Skip did not ask the app');
      v = await answer(p, {
        installed: [],
        failed: [],
        app: null,
        skipped: 'you chose Skip for now. Updates on Home installs it later',
      });
      want(/^Skipped: you chose Skip for now/.test(v.say), 'the end reads "' + v.say + '"');
    },
  ],
  [
    'a failed update says why and setup goes ahead',
    async (p, want) => {
      const v = await answer(p, { installed: [], failed: ['the app update: no connection'], app: null, skipped: null });
      want(/^Could not update: the app update: no connection\. Setup can still go ahead\.$/.test(v.say), v.say);
    },
  ],
  [
    'a check that never answers still closes after Skip',
    async (p, want) => {
      await send(p, { id: 'app', step: 'Checking for a signed DreamSuite update', pct: null });
      await p.click('dialog.preup button:has-text("Skip for now")');
      // The box gives up 5 s after its next 250 ms tick, so up to 5.25 s: wait for the words, at most 8 s.
      const said = 'Skipped for now. Updates on Home can install it later.';
      await p
        .waitForFunction((t) => document.querySelector('dialog.preup [role=status]')?.textContent === t, said, {
          timeout: 8000,
        })
        .catch(() => {});
      const v = await look(p);
      want(v && v.say === said, 'reads "' + (v && v.say) + '"');
      await p.waitForTimeout(1500);
      want((await look(p)) === null, 'the box stayed open');
    },
  ],
];

// The Updates card on Home after the app installed an update by itself: it must check again and stop offering the
// version that is now in, instead of keeping the old offer (whose Install now would then fail as already up to date).
function cardStandIn() {
  localStorage.setItem('ds.tour.done', '1');
  const ids = ['machine', 'install', 'project', 'tiles', 'runner', 'devices', 'proof', 'owner', 'github', 'ai'];
  const steps = ids.map((id) => ({ id, state: 'done', title: id }));
  const T = (window.__T = { handlers: [], checks: 0, installed: '1.19.0' });
  const item = () => ({
    id: 'rules',
    name: 'Rules package',
    installed: T.installed,
    latest: '1.24.1',
    newer: T.installed !== '1.24.1',
    deferred: false,
    error: null,
    required: false,
    why: null,
    action: 'install',
    source: 'the release page',
  });
  window.__TAURI__ = {
    event: {
      listen: (name, fn) => {
        if (name === 'update-progress') T.handlers.push(fn);
        return Promise.resolve(() => {});
      },
      emit: () => Promise.resolve(),
    },
    window: { getCurrentWindow: () => ({ label: 'main', listen: () => Promise.resolve(() => {}) }) },
    core: {
      invoke: async (c) => {
        if (c === 'engine_status') return { running: true, workspace: 'C:\\DreamSuite', steps, kit: '2.24.0' };
        if (c === 'vault_status') return { exists: true, open: true, names: [] };
        if (c === 'optional_view' || c === 'first_run') return { asked: true };
        if (c === 'updates_check') {
          T.checks += 1;
          if (T.runtime)
            return [
              {
                ...item(),
                id: 'node',
                name: 'Node.js (bundled)',
                newer: true,
                required: T.runtime === 'security',
                installed: '26.15.0',
                latest: '26.15.1',
              },
            ];
          return [item()];
        }
        throw 'not mocked ' + c;
      },
    },
  };
  window.__send = (p) => T.handlers.forEach((h) => h({ payload: Object.assign({ done: false, error: null }, p) }));
}

// Opens Home with a rules update on offer, lets the app install it by itself, and checks the card follows.
async function cardRefresh(browser) {
  const name = 'the Updates card after an install the app did by itself';
  const faults = [];
  const p = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.route(ORIGIN + '/**', serve);
  await p.addInitScript(cardStandIn);
  await p.goto(ORIGIN + '/index.html');
  const offer = () => p.evaluate(() => /Rules package 1\.24\.1/.test(document.getElementById('upd-list')?.textContent));
  try {
    await p.waitForFunction(() => window.__T.checks > 0, null, { timeout: 15000 });
    await p.waitForTimeout(500);
    if (!(await offer())) faults.push(name + ': the card never offered 1.24.1 to begin with');
    const before = await p.evaluate(() => window.__T.checks);
    await p.evaluate(() => {
      window.__T.installed = '1.24.1';
      window.__send({ id: 'rules', step: 'Installed', pct: 100, done: true });
    });
    await p.waitForTimeout(3000);
    if ((await p.evaluate(() => window.__T.checks)) <= before) faults.push(name + ': the card did not check again');
    if (await offer()) faults.push(name + ': the card still offers 1.24.1 after it was installed');
    for (const mode of ['info', 'security']) {
      await p.evaluate(async (value) => {
        window.__T.runtime = value;
        await window.DSApp.loadUpdates();
      }, mode);
      const message = await p.locator('#upd-list').textContent();
      if (!message.includes('DreamSuite uses') || !message.includes('system Node.js'))
        faults.push('Bundled runtime ownership unclear');
      if ((await p.locator('#upd-badge').evaluate((el) => el.hidden)) !== (mode === 'info'))
        faults.push('Incorrect runtime update count');
      if ((await p.locator('#req-bar').evaluate((el) => el.hidden)) !== (mode === 'info'))
        faults.push('Incorrect security banner');
    }
  } catch (e) {
    faults.push(name + ': ' + (e.message || e));
  }
  for (const e of errs) faults.push(name + ': script error: ' + e);
  await p.close();
  return faults;
}

// Runs every case and reports.
async function main() {
  const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright');
  const browser = await chromium.launch();
  const started = Date.now();
  let faults = [];
  try {
    for (const [name, body] of CASES) faults = faults.concat(await run(browser, name, body));
    faults = faults.concat(await cardRefresh(browser));
  } finally {
    await browser.close();
  }
  const s = Math.round((Date.now() - started) / 1000);
  if (faults.length) {
    console.log('update window test: ' + faults.length + ' fault(s) in ' + s + ' s');
    for (const f of faults) console.log('  ' + f);
    process.exit(1);
  }
  console.log(
    'update window test: ' +
      CASES.length +
      ' cases, every step, the bar, Skip and the end words, and the Updates card after a self-install (' +
      s +
      ' s)',
  );
}

main();
