// THE LESSONS TEST (Goliath, 2026-12-14: "make sure all the lessons actually work"). Plays every lesson the app
// teaches, in Chromium, on the real page with sample data, the way a person would, pressing Next with the mouse:
//   - every Samantha walkthrough (ui/tours.js): each stop opens its screen, rings a thing that is there, has her
//     recorded line, and the last stop ends the tour;
//   - every Samantha lesson (a help section with steps, ui/help-pack.js, played by SamStage.train): each step shows,
//     each step's words have her recorded voice, and Next, Back and Stop the lesson work;
//   - every lesson in the training course (docs/TRAINING.md): each screen or button it names in bold exists in the app,
//     and every heading Samantha presents beside in the PDF manual is still there.
// Flow: start a page per walkthrough, press Next to the end; train each lesson, Next/Back/Stop; read TRAINING.md.
// Fails with one plain sentence per fault. Run with npm test (after the screen test).
// Works with: ui/demo.js (Tour), ui/samstage.js (SamStage.train), ui/voice/lines.js, tools/screen-fixtures.mjs.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtures } from './screen-fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UI = path.join(ROOT, 'ui');
const ORIGIN = 'http://app.local';
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ogg': 'audio/ogg' };

// Loads Playwright from the app's own dev dependencies.
function playwright() { return createRequire(path.join(ROOT, 'package.json'))('playwright'); }

// Serves a file from ui/ for the fake origin, refusing anything outside that folder; audio answers empty (not played).
async function serve(route) {
  const rel = decodeURIComponent(new URL(route.request().url()).pathname);
  const file = path.join(UI, rel);
  if (!file.startsWith(UI + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: '' });
  if (file.endsWith('.ogg')) return route.fulfill({ status: 200, body: '', contentType: 'audio/ogg' });
  return route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
}

// The mock Tauri bridge: console_view answers from the sample data, every other command is refused.
function bridge(data) {
  try { localStorage.setItem('ds.tour.done', '1'); localStorage.setItem('ds.tour.voice', 'off'); } catch (e) { /* fresh page */ }
  window.__TAURI__ = {
    core: { invoke: (cmd, args) => (cmd === 'console_view' && data && data[args && args.section]) ? Promise.resolve(data[args.section]) : Promise.reject('lessons test: ' + cmd + ' is not mocked') },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ label: 'main', listen: () => Promise.resolve(() => {}) }) },
  };
}

// Opens a fresh page with the sample data and returns it with its script errors.
async function fresh(browser, data) {
  const page = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('script error: ' + e.message));
  await page.route(ORIGIN + '/**', serve);
  await page.addInitScript(bridge, data);
  await page.goto(ORIGIN + '/index.html');
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  return { page, errors };
}

// Plays every walkthrough stop by stop and returns its faults.
async function tours(browser, data) {
  const faults = [];
  const voiceDir = path.join(UI, 'voice');
  const { page, errors } = await fresh(browser, data);
  const ids = await page.evaluate(() => Object.keys(window.DS_TOURS || {}));
  if (!ids.length) faults.push('tours: no walkthroughs found');
  await page.close();
  for (const id of ids) {
    const { page: p, errors: errs } = await fresh(browser, data);
    const stops = await p.evaluate((id) => window.DS_TOURS[id].stops.map((s) => ({ view: s.view, spot: s.spot || null, sam: s.sam, last: !!s.last })), id);
    await p.evaluate((id) => { window.Tour.start(null, id); }, id);
    for (let i = 0; i < stops.length; i++) {
      const s = stops[i];
      await p.waitForTimeout(250);
      const r = await p.evaluate(([s, i, n]) => {
        const out = [];
        const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && e.checkVisibility({ checkVisibilityCSS: true });
        const card = document.querySelector('section.tour');
        if (!shown(card)) out.push('the tour card is not showing');
        else if (!(card.querySelector('.tour__n') || {}).textContent?.startsWith((i + 1) + ' of ' + n)) out.push('the card does not say stop ' + (i + 1) + ' of ' + n);
        if (s.view && !shown(document.querySelector('.view[data-view="' + s.view + '"]'))) out.push('its screen ' + s.view + ' did not open');
        if (s.spot && !shown(document.getElementById(s.spot))) out.push('the thing it rings (#' + s.spot + ') is not on screen');
        const V = window.SAMANTHA_VOICE && window.SAMANTHA_VOICE.lines;
        const clip = V && V[s.sam];
        return { out, clip: clip || null };
      }, [s, i, stops.length]);
      for (const f of r.out) faults.push('tour ' + id + ' stop ' + (i + 1) + ': ' + f);
      if (!r.clip) faults.push('tour ' + id + ' stop ' + (i + 1) + ': Samantha\'s line has no recording');
      else if (!fs.existsSync(path.join(voiceDir, r.clip))) faults.push('tour ' + id + ' stop ' + (i + 1) + ': recording ' + r.clip + ' is missing');
      const label = s.last ? 'Finish' : 'Next';
      const b = p.locator('section.tour .tour__foot button', { hasText: label });
      if (!(await b.count())) { faults.push('tour ' + id + ' stop ' + (i + 1) + ': no ' + label + ' button'); break; }
      if (s.last) {
        await Promise.all([p.waitForEvent('load', { timeout: 5000 }).catch(() => null), b.first().click()]);
        await p.waitForTimeout(400);
        const ended = await p.evaluate(() => !document.querySelector('section.tour') && localStorage.getItem('ds.tour.done') === '1');
        if (!ended) faults.push('tour ' + id + ': Finish did not end the tour');
      } else await b.first().click();
    }
    for (const e of errs) faults.push('tour ' + id + ': ' + e);
    await p.close();
  }
  return faults;
}

// Plays every Samantha lesson (help sections with steps) and returns its faults.
async function lessons(browser, data) {
  const faults = [];
  const { page, errors } = await fresh(browser, data);
  const list = await page.evaluate(() => (window.HELP_PACK.entries || []).filter((e) => e.steps && e.steps.length).map((e) => ({ id: e.id, steps: e.steps.map((s) => [s.title, s.text]) })));
  if (!list.length) faults.push('lessons: no help section has steps');
  for (const l of list) {
    await page.evaluate((id) => { window.SamStage.close(); window.SamStage.train(id); }, l.id);
    for (let i = 0; i < l.steps.length; i++) {
      await page.waitForTimeout(120);
      const r = await page.evaluate(([i, n, words]) => {
        const steps = [...document.querySelectorAll('.sam__step')];
        const last = steps[steps.length - 1];
        const out = [];
        if (!last || !last.textContent.startsWith('Step ' + (i + 1) + ' of ' + n)) out.push('step ' + (i + 1) + ' did not show');
        // Every sentence she says has its recording (the whole line, or each sentence of it).
        const V = window.SAMANTHA_VOICE.lines; const keys = Object.keys(V);
        const clip = (t) => { const s = String(t).trim(); return V[s] || (keys.find((k) => k.startsWith(s)) ? 1 : null); };
        // Pieces with no letters ("0." of v1.0.0) and web addresses are never spoken: the voice tool leaves them out (unread).
        const cut = (t) => (String(t).match(/[^.!?]+[.!?]*\s*/g) || [String(t)]).map((s) => s.trim()).filter((s) => /[a-z]/i.test(s) && !/https?:|doi\.|\/\/|www\./i.test(s));
        for (const w of words) if (!clip(w) && cut(w).some((s) => !clip(s))) out.push('step ' + (i + 1) + ' has words with no recording: ' + JSON.stringify(cut(w).find((s) => !clip(s)).slice(0, 60)));
        return out;
      }, [i, l.steps.length, l.steps[i]]);
      for (const f of r) faults.push('lesson ' + l.id + ': ' + f);
      const label = i < l.steps.length - 1 ? 'Next' : 'Stop the lesson';
      const chip = page.locator('.sam__chips button, .sam button', { hasText: label }).last();
      if (!(await chip.count())) { faults.push('lesson ' + l.id + ' step ' + (i + 1) + ': no ' + label + ' button'); break; }
      if (i === 1) {
        // Back once, on the second step, then forward again.
        const back = page.locator('.sam button', { hasText: 'Back' }).last();
        if (await back.count()) { await back.click(); await page.waitForTimeout(100); const ok = await page.evaluate(() => { const s = [...document.querySelectorAll('.sam__step')]; return s[s.length - 1].textContent.startsWith('Step 1 '); }); if (!ok) faults.push('lesson ' + l.id + ': Back did not go to step 1'); await page.locator('.sam button', { hasText: 'Next' }).last().click(); await page.waitForTimeout(100); }
      }
      await chip.click();
    }
  }
  for (const e of errors) faults.push('lessons: ' + e);
  await page.close();
  return faults;
}

// Checks every bold screen or button name in the training course against the app's page.
function training() {
  const faults = [];
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'TRAINING.md'), 'utf8');
  const app = ['index.html', 'app.js', 'wizard.js', 'missions.js', 'data.js', 'console.js', 'team.js', 'comms.js', 'crew.js', 'carriers.js', 'rulestudio.js', 'initiate.js', 'samstage.js', 'demo.js', 'help.html']
    .map((f) => fs.readFileSync(path.join(UI, f), 'utf8')).join('\n').replace(/&amp;/g, '&').replace(/\\'/g, '\'');
  // Bold names that are not DreamSuite's own words, each with where it lives instead.
  const ELSEWHERE = {
    'Download ZIP': 'GitHub\'s own button', 'Node 20 or newer': 'a requirement, not a control',
    '1 of 2 suites': 'the kit\'s precheck output', 'Mission complete!': 'the Dream Street game',
    'Turn on saving with Windows Hello': 'the Dream Street game', 'Continue my saved game': 'the Dream Street game',
  };
  // Text the training names that the page fills in as it runs (the version on the Publish button).
  const live = (n) => /^Publish v\d+\.\d+\.\d+$/.test(n) && app.includes('id="pub-go">Publish <span id="pub-ver">');
  const names = [...doc.matchAll(/\*\*([^*\n]{2,60})\*\*/g)].map((m) => m[1].replace(/[.:]$/, '').trim())
    // "Menu, Amazing3D Studio" is a path: each part must be there.
    .flatMap((n) => /^Menu, /.test(n) ? n.split(', ') : [n]);
  const seen = new Set();
  for (const n of names) {
    if (seen.has(n)) continue; seen.add(n);
    // Only names that read as a screen or a control (capitalised words, no full sentence).
    if (!/^[A-Z0-9]/.test(n) || /\s(is|are|the|a|you|your|it)\s/i.test(' ' + n + ' ') && n.split(' ').length > 5) continue;
    if (/^(Lesson|Step|Part|Goal|Why|Try|Check|Note|Tip|Example|Answer|Task|Result|Before|After|Done when)\b/i.test(n)) continue;
    if (ELSEWHERE[n] || live(n) || /^[A-Z]{1,4}-\d+$/.test(n)) continue; // rule ids like HH-1 are the sample's own
    if (!app.includes(n)) faults.push('training: "' + n + '" is named in docs/TRAINING.md but no screen or button has it');
  }
  return faults;
}

// Checks that every heading Samantha presents beside in the PDF manual (docs/manual/samantha.json) is still a heading
// of the manual (part p1) or the course (p2), named the way docs/manual/build.py names them; the PDF build stops on a
// missing one, and the course's Finished heading once went missing unnoticed.
function manualSpots() {
  const faults = [];
  const slug = (part, v) => part + '-' + v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const heads = new Set();
  [['p1', 'USER-MANUAL.md'], ['p2', 'TRAINING.md']].forEach(([part, f]) => {
    for (const m of fs.readFileSync(path.join(ROOT, 'docs', f), 'utf8').matchAll(/^#{1,6} (.+)$/gm)) heads.add(slug(part, m[1].replace(/[*`]/g, '')));
  });
  const spots = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'manual', 'samantha.json'), 'utf8')).spots;
  for (const sp of spots) if (!heads.has(sp.after)) faults.push('manual: Samantha presents beside heading ' + sp.after + ', which is not in the manual or course (the PDF will not build)');
  return faults;
}

// Runs every part and reports.
async function main() {
  const { chromium } = playwright();
  const data = fixtures(Date.now());
  const browser = await chromium.launch();
  const started = Date.now();
  let faults = [];
  try {
    faults = faults.concat(await tours(browser, data));
    faults = faults.concat(await lessons(browser, data));
  } finally { await browser.close(); }
  faults = faults.concat(training(), manualSpots());
  const secs = Math.round((Date.now() - started) / 1000);
  if (faults.length) {
    console.error('lessons test: ' + faults.length + ' fault(s) in ' + secs + ' s');
    for (const f of faults) console.error('  ' + f);
    process.exit(1);
  }
  console.log('lessons test: every walkthrough, Samantha lesson and training-course name works (' + secs + ' s)');
}

main().catch((e) => { console.error('lessons test: ' + (e && e.stack || e)); process.exit(1); });
