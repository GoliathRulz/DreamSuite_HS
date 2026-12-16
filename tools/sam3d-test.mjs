// sam3d-test.mjs - Samantha in the headset, played in the kit's stand-in Meta Quest 3 (kit/vr/headset.js): opens the
//   app's own window page under the app's own content policy, draws the Logic map, presses Enter VR and checks that she
//   comes, speaks, moves her lips, answers when pointed at, goes when the session ends and leaves no GPU memory
//   behind. It proves the parts are wired right, never how a real headset shows her or how fast it runs.
//
//   node tools/sam3d-test.mjs [--browser msedge] [--shots <folder>]
//
// Flow: serve ui/ from a made-up address with the policy from tauri.conf.json, mock the Tauri bridge with a small run,
//   enter VR, read the page, print every fault and exit 1 on any, 0 when clean.
// Works with: package.json (npm test), ui/space.js, ui/sam3d.js, ui/samstage.js, ui/avatar.js, kit/vr/headset.js.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { logicView } from '../kit/admin/logicmap.mjs';

const ROOT = path.resolve(import.meta.dirname, '..'); // the repository
const UI = path.join(ROOT, 'ui'); // the app's pages
const ORIGIN = 'http://app.local'; // a made-up address only this browser answers
const WAIT = 60000; // the longest she may take to come on a slow machine with no GPU
// The file types served from ui/, by their ending.
const TYPES = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
};
// The content policy the app's window runs under, read from its own settings.
const POLICY = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8')).app.security.csp;
const HEADSET = fs.readFileSync(path.join(ROOT, 'kit/vr/headset.js'), 'utf8'); // the stand-in headset

const faults = [];
// Records a fault when something is not as it should be.
const must = (good, what) => {
  console.log((good ? '  ok   ' : '  FAIL ') + what);
  if (!good) faults.push(what);
};

// Serves one of the app's own files with the app's content policy, refusing anything outside ui/.
async function serve(route) {
  const file = path.join(UI, decodeURIComponent(new URL(route.request().url()).pathname));
  if (!file.startsWith(UI + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({
    body: fs.readFileSync(file),
    contentType: TYPES[path.extname(file)] || 'application/octet-stream',
    headers: { 'content-security-policy': POLICY },
  });
}

// Makes a small sample run and has the kit's own reader turn it into the map the app would show.
function sampleRun() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-sam3d-'));
  try {
    const now = new Date().toISOString();
    const names = ['lint', 'types', 'units', 'pages', 'server', 'phone', 'build', 'release'];
    const deps = {
      units: ['types'],
      pages: ['units'],
      server: ['units'],
      build: ['pages', 'server'],
      release: ['build'],
    };
    fs.mkdirSync(path.join(dir, '.harness'));
    const write = (name, data) => fs.writeFileSync(path.join(dir, '.harness', name), JSON.stringify(data));
    write('live.json', {
      v: 1,
      state: 'running',
      started: now,
      running: 'pages',
      suites: names.map((s, i) => ({ s, state: i < 3 ? 'pass' : i === 3 ? 'running' : 'waiting', sec: 4 + i })),
    });
    write('local-map.json', {
      v: 1,
      suites: Object.fromEntries(names.map((s) => [s, { result: 'pass', at: now, deps: deps[s] || [] }])),
    });
    return logicView(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Stands in for the Rust side: the sample map, and every other command refused, so her greeting
//   is the one for no runs yet.
function bridge(run) {
  window.__TAURI__ = {
    core: {
      invoke: (cmd) =>
        cmd === 'logicmap_view' ? Promise.resolve(run) : Promise.reject('sam3d test: ' + cmd + ' is not mocked'),
    },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ label: 'main', listen: () => Promise.resolve(() => {}) }) },
  };
  // what she says and the mouths she makes, kept for the checks
  window.heard = [];
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    window.heard.push(this.src);
    return play.call(this);
  };
}

// Runs the whole visit in one browser and reports.
async function main() {
  const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
  const shots = arg('--shots');
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({
    ...(arg('--browser') ? { channel: arg('--browser') } : {}),
    args: ['--enable-unsafe-swiftshader', '--mute-audio', '--js-flags=--expose-gc'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1180, height: 760 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (/Samantha could not|Content Security Policy|shader error|WebGL.*error/i.test(m.text())) errors.push(m.text());
    });
    await page.route(ORIGIN + '/**', serve);
    await page.addInitScript(bridge, sampleRun());
    await page.addInitScript('window.__vrStandInConfig = { headset: "quest3" };\n' + HEADSET);
    await page.goto(ORIGIN + '/index.html');
    await page.waitForTimeout(800);
    // Keeps the picture of one eye pair when pictures were asked for.
    const shot = async (name) => {
      if (!shots) return;
      const url = await page.evaluate(() => window.__vrKit.snapshot());
      if (url) fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
    };
    await page.evaluate(() => {
      document.body.classList.remove('novr');
      document.querySelectorAll('.nav__grp[aria-expanded="false"]').forEach((g) => g.click());
      document.querySelector('.nav__b[data-go="map"]').click();
    });
    await page.locator('#lm-vr').waitFor({ state: 'visible', timeout: WAIT });
    const early = await page.evaluate(() => performance.getEntriesByType('resource').some((r) => /sam3d/.test(r.name)));
    must(!early, 'her model is not loaded before Enter VR');

    for (const visit of [1, 2]) {
      await page.evaluate(() => (window.heard.length = 0));
      await page.locator('#lm-vr').click();
      const came = await page
        .waitForFunction(() => window.heard.length > 0, null, { timeout: WAIT })
        .then(() => true)
        .catch(() => false);
      must(came, 'visit ' + visit + ': she comes and speaks her greeting');
      if (!came) break;
      await page.evaluate(() => window.__vrKit.head({ yaw: -38 }));
      await page.waitForTimeout(900);
      await shot('visit' + visit + '-wave');
      const mouths = await page.evaluate(async () => {
        const seen = new Set();
        for (let i = 0; i < 80; i++) {
          seen.add(window.SamAvatar.mouth());
          await new Promise((r) => setTimeout(r, 40));
        }
        return [...seen];
      });
      must(mouths.length >= 3, 'visit ' + visit + ': her mouth changes while she talks (' + mouths.join(', ') + ')');
      await shot('visit' + visit + '-talk');
      const before = await page.evaluate(() => window.heard.length);
      await page.keyboard.press('h');
      await page.waitForTimeout(300);
      must((await page.evaluate(() => window.heard.length)) > before, 'visit ' + visit + ': H gets a line from her');
      await page.waitForTimeout(1500);
      await shot('visit' + visit + '-kiss');
      await page.evaluate(() => window.__vrKit.head({ yaw: 0 }));
      await page.waitForTimeout(200);
      await shot('visit' + visit + '-map');
      await page.evaluate(() => window.__vrKit.end());
      await page.waitForTimeout(600);
      must(
        await page.evaluate(() => window.SamAvatar.mouth() === null),
        'visit ' + visit + ': she stops talking when the session ends',
      );
      const held = await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) {
          window.gc();
          await new Promise((r) => setTimeout(r, 100));
        }
        return window.__vrKit.gl();
      });
      console.log('       GPU objects still held: ' + JSON.stringify(held));
      if (visit === 1) page.held = held;
      else
        must(
          Object.keys(held).every((k) => held[k] <= page.held[k] + 1),
          'a second visit leaves nothing more on the GPU than the first',
        );
    }
    must(errors.length === 0, 'no script, policy or drawing error' + (errors.length ? ': ' + errors.join(' | ') : ''));
  } finally {
    await browser.close();
  }
  if (faults.length) {
    console.error('sam3d test: ' + faults.length + ' fault(s)');
    process.exit(1);
  }
  console.log('sam3d test: Samantha works in the stand-in headset');
}

await main();
