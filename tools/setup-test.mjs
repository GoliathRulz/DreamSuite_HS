// THE SETUP SCREEN. Holds four faults found in setup testing, each case failing on the old behaviour: the two forms'
// buttons have names of their own (Set up my project, Save local server), never two the same; Do it for me shows
// the form and puts the cursor in the code box; Set up my project shows each step live while it runs; and a project
// with its own serve.mjs keeps it when Node.js is picked as the local server (src-tauri/engine/local-serve.mjs).
// Flow: the page cases drive ui/index.html in Chromium against a stand-in for the app's commands; the server case
// runs local-serve.mjs on a throwaway folder it removes after.
// Works with: ui/app.js (the steps, Do it for me), ui/app-vault.js (Set up my project, setup-progress),
// src-tauri/engine/local-serve.mjs. Run with npm test.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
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

// The stand-in: setup is left with the kit to install, the vault is open, and setup_run waits until the test answers.
function standIn() {
  localStorage.setItem('ds.tour.done', '1');
  const ids = ['machine', 'install', 'project', 'tiles', 'runner', 'devices', 'proof', 'owner', 'github', 'ai'];
  const steps = ids.map((id) => ({ id, state: id === 'machine' ? 'done' : 'todo', title: 'Step ' + id, detail: '' }));
  const T = (window.__T = { steps, handlers: [], calls: [], answer: null });
  window.__TAURI__ = {
    event: {
      listen: (name, fn) => {
        if (name === 'setup-progress') T.handlers.push(fn);
        return Promise.resolve(() => {
          T.handlers = T.handlers.filter((h) => h !== fn);
        });
      },
      emit: () => Promise.resolve(),
    },
    window: { getCurrentWindow: () => ({ label: 'main', listen: () => Promise.resolve(() => {}) }) },
    core: {
      invoke: async (c, a) => {
        if (c === 'toolset') {
          T.tools = a.operation;
          T.chosen = a.ids;
          const catalog = ['Arduino', 'Python', 'Go'].map((name) => ({
            id: name,
            name,
            license: 'Open',
            version: '1.0.0',
          }));
          return {
            linked: true,
            allowed: a.operation === 'allow',
            catalog,
            rows: catalog.map((t) => ({ id: t.id, version: t.version, state: 'verified' })),
          };
        }
        T.calls.push(c);
        if (c === 'engine_status') return { running: true, workspace: 'C:\\DreamSuite', steps, kit: '2.28.1' };
        if (c === 'vault_status') return { exists: true, open: true, names: [] };
        if (c === 'optional_view' || c === 'first_run') return { asked: true };
        if (c === 'update_before_setup') return { installed: [], failed: [], app: null, skipped: null };
        if (c === 'setup_run') return new Promise((res) => (T.answer = res));
        throw 'not mocked ' + c;
      },
    },
  };
  window.__send = (p) => T.handlers.forEach((h) => h({ payload: p }));
}

// One page case on a fresh page; returns its faults as sentences.
async function run(browser, name, body) {
  const faults = [];
  const p = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.route(ORIGIN + '/**', serve);
  await p.addInitScript(standIn);
  await p.goto(ORIGIN + '/index.html');
  const want = (ok, what) => {
    if (!ok) faults.push(name + ': ' + what);
  };
  try {
    await p.waitForFunction(() => [...document.querySelectorAll('.step-go')].some((b) => b.offsetParent), null, {
      timeout: 15000,
    });
    // Wait for startup to finish and dismiss the wizard the same way an owner does.
    const wizard = p.locator('#wiz-dlg');
    await wizard.getByRole('button', { name: 'Close for now', exact: true }).click({ timeout: 15000 });
    await wizard.waitFor({ state: 'hidden' });
    await body(p, want);
  } catch (e) {
    faults.push(name + ': ' + (e.message || e));
  }
  for (const e of errs) faults.push(name + ': script error: ' + e);
  await p.close();
  return faults;
}

// Opens the form the way a person does: Do it for me on the first step that has it.
async function doItForMe(p) {
  await p.evaluate(() => {
    const b = [...document.querySelectorAll('.step-go')].find((x) => x.offsetParent);
    b.click();
  });
  await p.waitForTimeout(300);
}

// Each page case: its name and what it checks.
const CASES = [
  [
    'optional tools require exact selection and fresh owner approval',
    async (p, want) => {
      await p.locator('#dev-tools summary').click({ timeout: 3000 });
      const boxes = p.locator('#dev-list input');
      await boxes.first().waitFor({ timeout: 3000 });
      want((await boxes.count()) === 3, 'available options');
      want((await p.locator('#dev-list input:checked').count()) === 0, 'nothing preselected');
      await boxes.first().check();
      await boxes.last().check();
      await p.click('#dev-install');
      want((await p.evaluate(() => window.__T.tools)) === 'view', 'nothing runs without a code');
      await p.fill('#dev-code', '123456');
      await p.click('#dev-install');
      want(
        (await p.evaluate(() => window.__T.chosen.join(','))) === 'Arduino@1.0.0,Go@1.0.0',
        'only selected versions',
      );
      want((await p.inputValue('#dev-code')) === '', 'code removed');
      want((await p.innerText('#dev-message')).includes('2 of 2'), 'version receipt');
      await p.click('#dev-toggle');
      want((await p.evaluate(() => window.__T.tools)) === 'install', 'no reuse for Admin permission');
    },
  ],
  [
    'manual setup holds the proof and calls out optional roles',
    async (p, want) => {
      await doItForMe(p);
      await p.evaluate(() => {
        document.getElementById('a-project').value = 'Dream Street';
        document.getElementById('a-code').value = '123456';
        document.getElementById('a-run').click();
      });
      want(!(await p.locator('#steps').innerText()).includes('Step ai'), 'legacy role step remains');
      want(await p.isVisible('#setup-view'), 'setup should start visible');
      await p.waitForFunction(() => window.__T.answer !== null, null, { timeout: 3000 });
      await p.evaluate(() => {
        window.__send({ kind: 'step', at: { title: 'The proof', n: 4, of: 4 } });
        window.__send({ kind: 'tick', at: { secs: 25 } });
      });
      want(
        /self.test/i.test(await p.innerText('#a-now')) && /4 of 4/.test(await p.innerText('#a-now')),
        'proof progress is unclear',
      );
      await p.evaluate(() => {
        window.__T.steps.forEach((x) => {
          if (x.id !== 'ai') x.state = 'done';
        });
        window.__T.answer({ did: [{ ok: true, id: 'proof', what: 'the selftest passed' }] });
      });
      await p.waitForFunction(() => document.getElementById('a-dismiss').hidden === false, null, { timeout: 5000 });
      want(/optional/i.test(await p.innerText('#setup-note')), 'optional role is called finished');
      want((await p.isVisible('#a-summary')) && (await p.isVisible('#a-dismiss')), 'cannot review setup results');
      await p.click('#a-dismiss', { timeout: 2000 });
      want(!(await p.isVisible('#a-review')), 'dismiss did not close the results');
    },
  ],
  [
    'the two forms have buttons of their own',
    async (p, want) => {
      await doItForMe(p);
      const names = await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            '#setup button[type=submit], #auto button[type=submit], #local button[type=submit]',
          ),
        ]
          .filter((b) => b.offsetParent)
          .map((b) => b.textContent.trim()),
      );
      want(
        names.includes('Set up my project') && names.includes('Save local server'),
        'the buttons read ' + names.join(', '),
      );
      want(new Set(names).size === names.length, 'two buttons share a name: ' + names.join(', '));
    },
  ],
  [
    'Do it for me shows the form with the cursor in the code box',
    async (p, want) => {
      await doItForMe(p);
      const v = await p.evaluate(() => ({
        shown: !document.getElementById('auto').hidden,
        focus: (document.activeElement && (document.activeElement.id || document.activeElement.tagName)) || '',
      }));
      want(v.shown, 'the form did not show');
      want(v.focus === 'a-code', 'the cursor is in ' + (v.focus || 'nothing'));
    },
  ],
  [
    'Set up my project shows each step as it runs',
    async (p, want) => {
      await doItForMe(p);
      await p.evaluate(() => {
        document.getElementById('a-project').value = 'Dream Street';
        document.getElementById('a-code').value = '123456';
      });
      await p.evaluate(() => document.getElementById('a-run').click());
      await p.waitForFunction(() => !!window.__T.answer, null, { timeout: 5000 });
      await p.evaluate(() => window.__send({ kind: 'step', at: { title: 'Install the kit', n: 2, of: 6 } }));
      await p.waitForTimeout(100);
      let now = await p.textContent('#a-now');
      want(now === 'Now: Install the kit (step 2 of 6)...', 'the live line reads "' + now + '"');
      await p.evaluate(() => window.__send({ kind: 'tick', at: { secs: 12 } }));
      await p.waitForTimeout(100);
      now = await p.textContent('#a-now');
      want(now === 'Now: Install the kit, 12 seconds so far.', 'the tick reads "' + now + '"');
      await p.evaluate(() => window.__send({ kind: 'did', at: { ok: true, what: 'kit 2.28.1 installed' } }));
      await p.waitForTimeout(100);
      const did = await p.evaluate(() => [...document.querySelectorAll('#a-did li')].map((l) => l.textContent));
      want(did.includes('Done: kit 2.28.1 installed'), 'the done list reads ' + JSON.stringify(did));
      const btn = await p.textContent('#a-run');
      want(btn === 'Setting it up...', 'the button reads "' + btn + '" while it runs');
    },
  ],
];

// local-serve.mjs on a folder with the project's own serve.mjs: it is kept byte for byte and the start command uses
// the project's own script.
function ownServer() {
  const faults = [];
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-own-serve-'));
  try {
    const mine = "// the project's own server\nconsole.log('mine');\n";
    fs.writeFileSync(path.join(d, 'serve.mjs'), mine);
    fs.writeFileSync(
      path.join(d, 'package.json'),
      JSON.stringify({ name: 'own', scripts: { start: 'node serve.mjs' } }),
    );
    const code = fs.readFileSync(path.join(ROOT, 'src-tauri', 'engine', 'local-serve.mjs'), 'utf8');
    const out = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', code, d, JSON.stringify({ act: 'set', how: 'node', port: 8080 })],
      {
        encoding: 'utf8',
      },
    );
    const r = JSON.parse(out.trim().split('\n').pop());
    if (!r.ok) faults.push('own serve.mjs: setup stopped: ' + r.why);
    if (fs.readFileSync(path.join(d, 'serve.mjs'), 'utf8') !== mine) faults.push('own serve.mjs: it was changed');
    if (!(r.did || []).some((x) => /kept your own serve\.mjs/.test(x)))
      faults.push('own serve.mjs: it does not say it kept it');
    if (r.chosen && r.chosen.start !== 'npm run start')
      faults.push('own serve.mjs: start is "' + (r.chosen && r.chosen.start) + '"');
  } catch (e) {
    faults.push('own serve.mjs: ' + (e.message || e));
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
  return faults;
}

// Runs every case and reports.
async function main() {
  const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright');
  const browser = await chromium.launch();
  const started = Date.now();
  let faults = ownServer();
  try {
    for (const [name, body] of CASES) faults = faults.concat(await run(browser, name, body));
  } finally {
    await browser.close();
  }
  const s = Math.round((Date.now() - started) / 1000);
  if (faults.length) {
    console.log('setup screen test: ' + faults.length + ' fault(s) in ' + s + ' s');
    for (const f of faults) console.log('  ' + f);
    process.exit(1);
  }
  console.log(
    'setup screen test: ' +
      (CASES.length + 1) +
      ' cases, button names, Do it for me, live steps, own serve.mjs (' +
      s +
      ' s)',
  );
}

main();
