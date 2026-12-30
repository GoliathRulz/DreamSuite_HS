#!/usr/bin/env node
/**
 * s508-run.mjs - the Section 508 gate. Produced by the Harness Kit.
 *
 *   node s508-run.mjs --config section508.config.mjs [--out s508-report] [--screens name,name]
 *   node s508-run.mjs --config section508.config.mjs --only-failed      (again, just the screens that failed last time)
 *   node s508-run.mjs tick --item 1..7 --by "<who>" [--build <build>]   (tick one item of the manual list for a build)
 *   node s508-run.mjs badge --design 1..10 [--out s508-report]   (a badge from the latest run, only when it passed and
 *                                                                the manual list is ticked for its build)
 * (s508-switch.mjs turns it on or off for a project and reads where it stands.)
 * node s508-run.mjs selftest [--out s508-report/selftest]   (prove every planted fault is found and a clean page
 * passes)
 *
 * For every screen the config lists, at a desktop size and a phone size, it opens the page in Chromium, brings it to
 * the state the config describes, and checks it against RULES.md: axe-core's WCAG 2.0 A and AA rules (and 2.1 and 2.2
 * when the project asks for them), a keyboard walk with the Tab key (every control reached, no trap, focus visible),
 * motion that runs past 5 seconds, and captions on every video. It writes results.json (with a run id and a SHA-256 of
 * its findings), report.html (made for the screen and for print), report.md and acr-draft.md, and exits 1 when a
 * Required rule failed. Accepted findings (each with its reason and an end date) leave the verdict and stay on the
 * report.
 *
 * The config may be its own file or the device walk's adaptive.config.mjs: the gate reads baseUrl or serve, screens,
 * ready and allowHosts from it, and its own fields (optional, accept, motion, helpful) from `section508`.
 *
 * It needs Node 18+, Playwright's Chromium and axe-core:  npm i -D playwright axe-core  and  npx playwright install
 * chromium  (or PLAYWRIGHT_MODULE=<path to playwright>, AXE_PATH=<path to axe.min.js>, CHROMIUM_PATH=<a Chromium>).
 * Flow: config -> serve or reach the site -> each screen at each size: axe, keys, motion, media -> report -> exit code.
 * After each run the fix loop (s508-loop.mjs) writes fix-contract.md for the AI and the person, and proposes pre-check
 * rows for what got fixed.
 * Works with: RULES.md, s508-report.mjs, s508-loop.mjs, s508-lint.mjs, section508.config.example.mjs, selftest/,
 * ../adaptive/ (the same config).
 */
import './browser-guard.mjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { renderReport, renderMarkdown, renderAcr } from './s508-report.mjs';
import { update, tick, ticks } from './s508-loop.mjs';
import { canBadge, svg, DESIGNS } from './s508-badge.mjs';

// Directory of this module for resolving adjacent files.
const HERE = dirname(fileURLToPath(import.meta.url));
// The two sizes every screen is checked at: the keyboard walk runs at the desktop size only.
const SIZES = [
  { name: 'desktop', width: 1280, height: 800, touch: false },
  { name: 'phone', width: 390, height: 844, touch: true },
];
// The axe-core tags for the Required tier (WCAG 2.0 A and AA, which the Revised 508 Standards name) and the Optional
// WCAG 2.1 and 2.2 rules.
const TAGS_REQUIRED = ['wcag2a', 'wcag2aa'];
const TAGS_WCAG21 = ['wcag21a', 'wcag21aa', 'wcag22aa'];
// Longer than this, a running animation must stop under reduced motion or have a pause control (2.2.2).
const MOTION_MS = 5000;

const argv = process.argv.slice(2);
const cmd = argv[0] && !argv[0].startsWith('--') ? argv.shift() : 'run';
// Reads one --name value from the command line (true for a bare flag).
const arg = (k, d) => {
  const i = argv.indexOf('--' + k);
  return i < 0 ? d : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true;
};
// Waits the given milliseconds.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Finds Playwright: PLAYWRIGHT_MODULE, then the project's own install.
async function loadPlaywright() {
  for (const t of [process.env.PLAYWRIGHT_MODULE, 'playwright', 'playwright-core'].filter(Boolean)) {
    try { return await import(t.startsWith('/') ? pathToFileURL(t).href : t); } catch (e) { /* next */ }
    try { return createRequire(join(process.cwd(), 'x.js'))(t); } catch (e) { /* next */ }
  }
  throw new Error('Playwright was not found: npm i -D playwright && npx playwright install chromium (or set PLAYWRIGHT_MODULE)');
}
// Reads axe-core's browser script: AXE_PATH, then the project's own install.
function loadAxe() {
  if (process.env.AXE_PATH) return readFileSync(process.env.AXE_PATH, 'utf8');
  try { return readFileSync(createRequire(join(process.cwd(), 'x.js')).resolve('axe-core/axe.min.js'), 'utf8'); }
  catch (e) { throw new Error('axe-core was not found: npm i -D axe-core (or set AXE_PATH to axe.min.js)'); }
}

// A small static server for a folder of files (config `serve`, and the selftest), bound to this machine only.
function serveFolder(root) {
  root = resolve(root);
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.vtt': 'text/vtt', '.woff2': 'font/woff2' };
  const server = createServer((req, res) => {
    let f = resolve(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!f.startsWith(root)) { res.writeHead(403); res.end(); return; }
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    try { const body = readFileSync(f); res.writeHead(200, { 'content-type': types[f.slice(f.lastIndexOf('.'))] || 'application/octet-stream' }); res.end(body); }
    catch (e) { res.writeHead(404); res.end('not found'); }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

// The WCAG criterion an axe-core rule tests, from its tags (wcag143 -> 1.4.3); the first one when it has several.
function criterion(tags) {
  const t = (tags || []).find((x) => /^wcag\d{3,4}$/.test(x));
  return t ? t.slice(4, 5) + '.' + t.slice(5, 6) + '.' + t.slice(6) : '';
}

// ---- in the page: the keyboard walk's helpers ---------------------------------------------------------------------
// Marks every visible control a mouse can use and returns their ids, names and resting looks. Runs in the page.
function markControls() {
  const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex],[contenteditable=""],[contenteditable=true]';
  const shown = (el) => {
    if (el.closest('[inert],[aria-hidden="true"]')) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const look = (el) => { const s = getComputedStyle(el); return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor, s.backgroundColor, s.textDecorationLine, s.color].join('|'); };
  const out = [];
  let n = 0;
  for (const el of document.querySelectorAll(SEL)) {
    if (el.disabled || el.getAttribute('tabindex') === '-1' || !shown(el)) continue;
    el.dataset.s508 = String(++n);
    // A named radio group is one Tab stop (arrow keys move inside it), so its radios are reached together.
    const group = el.type === 'radio' && el.name ? 'radio:' + (el.form ? el.form.dataset.s508form || (el.form.dataset.s508form = String(++n)) : '') + ':' + el.name : '';
    out.push({ id: el.dataset.s508, name: (el.getAttribute('aria-label') || el.textContent || el.value || el.name || el.id || el.tagName).trim().slice(0, 60), tag: el.tagName.toLowerCase(), rest: look(el), group });
  }
  return out;
}
// The control that has focus now: its mark and its look. Runs in the page.
function focusNow() {
  const el = document.activeElement;
  if (!el || el === document.body) return { id: '' };
  const s = getComputedStyle(el);
  return { id: el.dataset.s508 || '?', look: [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor, s.backgroundColor, s.textDecorationLine, s.color].join('|') };
}
// Running animations longer than the limit (or endless): a short name for each. Runs in the page.
function longMotion(limit) {
  return document.getAnimations().filter((a) => {
    if (a.playState !== 'running') return false;
    const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : {};
    return t.iterations === Infinity || (t.endTime || 0) > limit;
  }).map((a) => { const el = a.effect && a.effect.target; return el ? el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : '') : 'an animation'; });
}
// Videos without a captions or subtitles track. Runs in the page.
function uncaptioned() {
  return [...document.querySelectorAll('video')].filter((v) => !v.querySelector('track[kind="captions"],track[kind="subtitles"]')).map((v) => 'video' + (v.id ? '#' + v.id : ''));
}

// ---- one screen at one size ---------------------------------------------------------------------------------------
// Opens a screen, brings it to its state and runs every check; returns its findings.
async function checkScreen(browser, base, cfg, screen, size, axe, opts) {
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: size.touch, isMobile: size.touch });
  const page = await ctx.newPage();
  const external = new Set();
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    const own = new URL(base);
    if (u.host === own.host || (cfg.allowHosts || []).includes(u.hostname) || u.protocol === 'data:') return route.continue();
    external.add(u.hostname);
    return route.abort();
  });
  const where = { screen: screen.name, size: size.name };
  const found = [];
  const add = (f) => found.push(Object.assign({}, where, f));
  try {
    await page.goto(new URL(screen.path || '/', base).href, { waitUntil: 'load' });
    if (screen.setup) await screen.setup(page, { base });
    const ready = screen.ready || cfg.ready;
    if (ready) await page.waitForFunction(ready, null, { timeout: 15000 }).catch(() => add({ rule: 'S508-RUN', tier: 'note', sc: '', what: 'the screen never said it was ready; checked as it stood' }));
    await sleep(300);
    // axe-core: the Required tags, plus WCAG 2.1 and 2.2 when the project asked for them.
    await page.addScriptTag({ content: axe });
    const tags = TAGS_REQUIRED.concat(opts.optional.includes('S508-WCAG21') ? TAGS_WCAG21 : []);
    const r = await page.evaluate((tags) => window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] }), tags);
    for (const v of r.violations) {
      const required = v.tags.some((t) => TAGS_REQUIRED.includes(t));
      for (const n of v.nodes.slice(0, 5)) add({ rule: required ? 'S508-SCAN' : 'S508-WCAG21', tier: required ? 'required' : 'optional', sc: criterion(v.tags), axe: v.id, impact: v.impact, what: v.help, target: n.target.join(' '), html: n.html.slice(0, 160), fix: (n.failureSummary || '').split('\n').slice(1, 3).join(' ').trim(), more: v.helpUrl });
    }
    // Captions on every video (1.2.2).
    for (const v of await page.evaluate(uncaptioned)) add({ rule: 'S508-CAPTIONS', tier: 'required', sc: '1.2.2', what: 'a video has no captions or subtitles track', target: v, fix: 'add <track kind="captions" src="..." srclang="en">' });
    // The keyboard walk (desktop only: a phone is checked with its own screen reader, on the manual list).
    if (size.name === 'desktop') for (const f of await keyWalk(page)) add(f);
    // Motion past 5 seconds must stop under reduced motion, unless the config names a pause control on the page.
    const moving = await page.evaluate(longMotion, MOTION_MS);
    if (moving.length) {
      const pause = cfg.section508 && cfg.section508.motion && cfg.section508.motion.pause;
      const hasPause = pause ? await page.locator(pause).count() > 0 : false;
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.reload({ waitUntil: 'load' });
      if (screen.setup) await screen.setup(page, { base });
      // the reloaded page has painted twice under reduced motion before motion is read (T-1: a state, not a sleep)
      await page.waitForFunction(() => document.readyState === 'complete' && new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))), null, { timeout: 10000 });
      const still = await page.evaluate(longMotion, MOTION_MS);
      if (still.length && !hasPause) add({ rule: 'S508-MOTION', tier: 'required', sc: '2.2.2', what: 'moves for more than 5 seconds, keeps moving under reduced motion, and has no pause control', target: still.slice(0, 5).join(', '), fix: 'stop it under @media (prefers-reduced-motion: reduce), or add a pause control and name it in section508.motion.pause' });
      if (opts.optional.includes('S508-REDUCED')) for (const t of still.slice(0, 5)) add({ rule: 'S508-REDUCED', tier: 'optional', sc: '2.3.3', what: 'still animating with reduced motion asked for', target: t });
    }
    // Reflow at 320 CSS pixels (Optional): a desktop window that narrow is what 400% zoom of 1280 pixels shows.
    if (opts.optional.includes('S508-REFLOW') && size.name === 'desktop') {
      await page.setViewportSize({ width: 320, height: 256 });
      // the layout has taken the new width and painted before its scroll width is read (T-1)
      await page.waitForFunction(() => window.innerWidth === 320 && new Promise((r) => requestAnimationFrame(() => r(true))), null, { timeout: 10000 });
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 1) add({ rule: 'S508-REFLOW', tier: 'optional', sc: '1.4.10', what: 'at 320 CSS pixels wide the screen scrolls sideways by ' + wide + ' px' });
    }
  } catch (e) {
    add({ rule: 'S508-RUN', tier: 'required', sc: '', what: 'the screen could not be checked: ' + String(e && e.message || e).split('\n')[0] });
  }
  if (external.size) add({ rule: 'S508-RUN', tier: 'note', sc: '', what: 'calls to other hosts were blocked: ' + [...external].slice(0, 5).join(', ') });
  await ctx.close();
  return found;
}

// THE KEYBOARD WALK: Tab from the top through the page; every control must be reached (2.1.1), Tab must never stick
// on one control while others are left (2.1.2), and each control must look different with focus (2.4.7).
async function keyWalk(page) {
  const out = [];
  const controls = await page.evaluate(markControls);
  if (!controls.length) return out;
  const byId = new Map(controls.map((c) => [c.id, c]));
  await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); window.focus(); });
  const seen = new Set();
  let last = '';
  let same = 0;
  const max = controls.length * 2 + 10;
  for (let i = 0; i < max && seen.size < controls.length; i++) {
    await page.keyboard.press('Tab');
    const f = await page.evaluate(focusNow);
    if (f.id === last && f.id) {
      if (++same >= 3) {
        const c = byId.get(f.id);
        out.push({ rule: 'S508-KEY-TRAP', tier: 'required', sc: '2.1.2', what: 'Tab stays on one control', target: c ? c.tag + ' "' + c.name + '"' : 'a control', fix: 'let Tab and Shift+Tab move on; never call preventDefault on Tab without moving focus' });
        break;
      }
      continue;
    }
    same = 0;
    last = f.id;
    const c = byId.get(f.id);
    if (!c || seen.has(f.id)) continue;
    seen.add(f.id);
    if (c.group) for (const o of controls) if (o.group === c.group) seen.add(o.id);
    if (f.look === c.rest) out.push({ rule: 'S508-FOCUS', tier: 'required', sc: '2.4.7', what: 'no visible change when it has the keyboard focus', target: c.tag + ' "' + c.name + '"', fix: 'give it a :focus-visible outline or ring with 3:1 contrast' });
  }
  if (!out.some((f) => f.rule === 'S508-KEY-TRAP')) for (const c of controls) if (!seen.has(c.id)) out.push({ rule: 'S508-KEY-REACH', tier: 'required', sc: '2.1.1', what: 'the Tab key never reaches it', target: c.tag + ' "' + c.name + '"', fix: 'use a real button or link, or give it tabindex="0" and key handlers' });
  return out;
}

// ---- the run ------------------------------------------------------------------------------------------------------
// Loads the config: its own file, or the device walk's, and returns it with the gate's own options.
async function loadConfig(file) {
  const path = resolve(file);
  const cfg = (await import(pathToFileURL(path).href)).default;
  cfg.__dir = dirname(path);
  return cfg;
}
// True while an accepted finding still applies to this one: same rule, screen and target text, date not passed.
function acceptedBy(list, f) {
  const today = new Date().toISOString().slice(0, 10);
  return (list || []).find((a) => a.rule === f.rule && (!a.screen || a.screen === f.screen) && (!a.target || String(f.target || '').includes(a.target)) && (!a.until || a.until >= today));
}
// Runs every screen at both sizes and writes the report; returns the results.
export async function run(cfg, opts) {
  const s5 = cfg.section508 || {};
  opts = Object.assign({ optional: s5.optional || [] }, opts);
  const out = resolve(opts.out || 's508-report');
  mkdirSync(out, { recursive: true });
  const axe = loadAxe();
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  let served = null;
  const started = new Date().toISOString();
  const findings = [];
  let screens = cfg.screens || [{ name: 'home', path: '/' }];
  if (opts.screens) screens = screens.filter((s) => opts.screens.split(',').includes(s.name));
  // The last run, for the fix loop; --only-failed checks again just the screens that had a Required finding.
  let previous = null;
  try { previous = JSON.parse(readFileSync(join(out, 'results.json'), 'utf8')); } catch (e) { /* first run */ }
  if (opts.onlyFailed && previous) {
    const bad = new Set(previous.findings.filter((f) => f.tier === 'required' && !f.accepted).map((f) => f.screen));
    screens = screens.filter((s) => bad.has(s.name));
  }
  try {
    let base = cfg.baseUrl;
    if (cfg.serve) { served = await serveFolder(resolve(cfg.__dir || '.', cfg.serve)); base = served.base; }
    if (!base) throw new Error('the config needs baseUrl or serve');
    for (const screen of screens) for (const size of SIZES) findings.push(...await checkScreen(browser, base, cfg, screen, size, axe, opts));
  } finally {
    await browser.close();
    if (served) served.server.close();
  }
  for (const f of findings) { const a = acceptedBy(s5.accept, f); if (a) f.accepted = a.reason + (a.until ? ' (until ' + a.until + ')' : ''); }
  const counted = findings.filter((f) => !f.accepted);
  const failed = counted.some((f) => f.tier === 'required') || counted.some((f) => f.tier === 'optional' && opts.optional.includes(f.rule));
  const body = { name: cfg.name || 'This project', build: cfg.build || '', started, screens: screens.map((s) => s.name), sizes: SIZES.map((s) => s.name), optional: opts.optional, helpful: s5.helpful || [], findings };
  const hash = createHash('sha256').update(JSON.stringify(body)).digest('hex');
  const project = cfg.__dir || process.cwd();
  const results = Object.assign({ runId: started.replace(/[^0-9]/g, '').slice(0, 14) + '-' + randomBytes(3).toString('hex'), verdict: failed ? 'fail' : 'pass', sha256: hash }, body, { manual: ticks(project, cfg.build || '') });
  writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2));
  writeFileSync(join(out, 'report.html'), renderReport(results));
  writeFileSync(join(out, 'report.md'), renderMarkdown(results));
  writeFileSync(join(out, 'acr-draft.md'), renderAcr(results));
  results.loop = update(out, results, project, previous);
  writeFileSync(join(out, 'loop.json'), JSON.stringify(Object.assign({ runId: results.runId }, results.loop), null, 2));
  return results;
}

// Makes badge design `n` (1 to 10) from the latest results in `out`, or throws the reason it cannot.
function makeBadge(project, out, n) {
  const i = Number(n) - 1;
  if (!(i >= 0 && i < DESIGNS.length)) throw new Error('badge takes --design 1 to ' + DESIGNS.length);
  const file = join(out, 'results.json');
  if (!existsSync(file)) throw new Error('no results.json in ' + out + ': run the gate first');
  const results = JSON.parse(readFileSync(file, 'utf8'));
  const why = canBadge(results, ticks(project, results.build || ''));
  if (why) throw new Error('no badge: ' + why);
  const target = join(out, 's508-badge-' + (i + 1) + '.svg');
  writeFileSync(target, svg(results, i));
  return target;
}

// ---- the selftest: every planted fault is found, and the clean page passes -----------------------------------------
async function selftest(opts) {
  // The add-ons page is checked with every add-on on and its panel open; setup records what each add-on did.
  const seen = [];
  const addonsOn = async (page) => {
    await page.click('[data-a11y-open]');
    await page.check('input[data-a11y="size"][value="150"]');
    for (const n of ['contrast', 'still', 'ruler']) await page.check('input[data-a11y="' + n + '"]');
    await page.check('input[data-a11y="narrate"][value="guide"]');
    await sleep(150);
    seen.push(await page.evaluate(() => {
      const root = document.documentElement;
      const spin = document.querySelector('.spin');
      return {
        expanded: document.querySelector('[data-a11y-open]').getAttribute('aria-expanded') === 'true',
        size: root.style.fontSize === '150%', contrast: root.classList.contains('a11y-contrast'),
        still: getComputedStyle(spin).animationPlayState === 'paused', ruler: !!document.querySelector('.a11y-ruler[aria-hidden="true"]'),
        live: /Narration: Guide me/.test(document.getElementById('a11y-live').textContent),
        kept: localStorage.getItem('a11y.size') === '150' && localStorage.getItem('a11y.narrate') === 'guide',
      };
    }));
  };
  const cfg = {
    name: 'Section 508 gate selftest', serve: HERE,
    screens: [{ name: 'faults', path: '/selftest/faults.html' }, { name: 'clean', path: '/selftest/clean.html' }, { name: 'addons', path: '/selftest/addons.html', setup: addonsOn }],
    section508: { optional: ['S508-REFLOW'], accept: [{ rule: 'S508-SCAN', screen: 'faults', target: '#accepted', reason: 'selftest: an accepted finding leaves the verdict and keeps its reason' }] },
  };
  const out = resolve(opts.out || join(HERE, 'selftest-report'));
  mkdirSync(out, { recursive: true });
  for (const f of ['results.json', 'attempts.json', 's508-proposed.json', 's508-manual.json']) rmSync(join(out, f), { force: true });
  cfg.__dir = out;
  cfg.build = 'selftest';
  const r = await run(cfg, { out });
  const contract = readFileSync(join(out, 'fix-contract.md'), 'utf8');
  const forAi = contract.split('## Waits for a person')[0];
  // The faults' screen fixed: run only the clean screen, as after a fix; what was there and is gone proposes rows.
  const r2 = await run(Object.assign({}, cfg, { screens: cfg.screens.filter((x) => x.name !== 'faults') }), { out });
  const proposed = JSON.parse(readFileSync(join(out, 's508-proposed.json'), 'utf8')).rows.map((x) => x.rule);
  const lint = (await import('./s508-lint.mjs')).lint;
  const rules = ['image-alt', 'button-name', 'label', 'html-has-lang'];
  const lf = lint(readFileSync(join(HERE, 'selftest', 'faults.html'), 'utf8'), rules).map((x) => x.rule);
  const lc = lint(readFileSync(join(HERE, 'selftest', 'clean.html'), 'utf8'), rules);
  tick(out, 'selftest', 1, 'Selftest');
  const refusedFail = canBadge(r, { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1 });
  let refusedTicks = '';
  try { makeBadge(out, out, 1); } catch (e) { refusedTicks = e.message; }
  for (let n = 2; n <= 7; n++) tick(out, 'selftest', n, 'Selftest');
  const badgeFile = makeBadge(out, out, 1);
  const badge = readFileSync(badgeFile, 'utf8');
  // The switch on a scratch project: on writes what is missing once, off keeps the files, view reads the run.
  const sw = await import('./s508-switch.mjs');
  const proj = join(out, 'switch-project');
  rmSync(proj, { recursive: true, force: true });
  mkdirSync(join(proj, 'harness', 'section508'), { recursive: true });
  mkdirSync(join(proj, 'public'), { recursive: true });
  writeFileSync(join(proj, 'harness', 'section508', 's508-run.mjs'), '');
  writeFileSync(join(proj, 'public', 'index.html'), '<!doctype html><title>x</title>');
  writeFileSync(join(proj, 'harness.config.json'), JSON.stringify({ project: 'Scratch', suites: [] }));
  writeFileSync(join(proj, 'package.json'), JSON.stringify({ name: 'scratch' }));
  const on1 = sw.on(proj);
  const on2 = sw.on(proj);
  const st1 = sw.state(proj);
  const off1 = sw.off(proj);
  const st2 = sw.state(proj);
  mkdirSync(join(proj, 's508-report'), { recursive: true });
  for (const f of ['results.json', 'loop.json', 's508-badge-1.svg']) writeFileSync(join(proj, 's508-report', f), readFileSync(join(out, f)));
  writeFileSync(join(proj, 's508-manual.json'), readFileSync(join(out, 's508-manual.json')));
  const noBadge = sw.badge(proj, 11);
  const swTick = sw.tick(proj, 3, 'Switch');
  const swBadge = sw.badge(proj, 6);
  const v = sw.view(proj);
  rmSync(proj, { recursive: true, force: true });
  const of = (screen) => r.findings.filter((f) => f.screen === screen && !f.accepted && f.tier !== 'note');
  const has = (rule, extra) => of('faults').some((f) => f.rule === rule && (!extra || extra(f)));
  const checks = [
    ['an image with no text alternative (1.1.1)', has('S508-SCAN', (f) => f.axe === 'image-alt')],
    ['a button with no name (4.1.2)', has('S508-SCAN', (f) => f.axe === 'button-name')],
    ['a field with no label', has('S508-SCAN', (f) => f.axe === 'label')],
    ['text with too little contrast (1.4.3)', has('S508-SCAN', (f) => f.axe === 'color-contrast')],
    ['a page with no language (3.1.1)', has('S508-SCAN', (f) => f.axe === 'html-has-lang')],
    ['a control with no visible focus (2.4.7)', has('S508-FOCUS')],
    ['a keyboard trap (2.1.2)', has('S508-KEY-TRAP')],
    ['endless motion that ignores reduced motion (2.2.2)', has('S508-MOTION')],
    ['a video with no captions (1.2.2)', has('S508-CAPTIONS')],
    ['a page that scrolls sideways at 320 px (1.4.10, asked for)', has('S508-REFLOW')],
    ['an accepted finding leaves the verdict and keeps its reason', r.findings.some((f) => f.accepted && f.accepted.startsWith('selftest'))],
    ['the clean page has no finding', of('clean').length === 0],
    ['the add-ons page, every add-on on and its panel open, has no finding', of('addons').length === 0 && r2.findings.filter((f) => f.screen === 'addons' && !f.accepted && f.tier !== 'note').length === 0],
    ['the add-ons work: text size, high contrast, motion paused, ruler, narration heard, choices kept', seen.length > 0 && seen.every((x) => Object.values(x).every(Boolean))],
    ['the faults fail the gate', r.verdict === 'fail'],
    ['results carry a run id and a SHA-256', /^\d{14}-[0-9a-f]{6}$/.test(r.runId) && /^[0-9a-f]{64}$/.test(r.sha256)],
    ['the fix contract gives the AI the mechanical fixes (a missing language, a focus ring)', /html-has-lang/.test(forAi) && /S508-FOCUS/.test(forAi)],
    ['the fix contract keeps judgment for a person (alt text, contrast)', !/image-alt|color-contrast/.test(forAi) && /image-alt/.test(contract)],
    ['what got fixed proposes pre-check rows', ['image-alt', 'button-name', 'label', 'html-has-lang'].every((x) => proposed.includes(x)) && r2.loop.fixed > 0],
    ['the pre-check finds the cheap faults in the file and passes the clean one', rules.every((x) => lf.includes(x)) && lc.length === 0],
    ['no badge from a failing run', /did not pass/.test(refusedFail)],
    ['no badge until the manual list is ticked', /items 2, 3, 4, 5, 6, 7 not ticked/.test(refusedTicks)],
    ['a passing, ticked run makes a badge that names its run and says not certified', r2.verdict === 'pass' && badge.includes(r2.runId) && badge.includes(r2.sha256) && /not certified/.test(badge) && !/certified|compliant/i.test(badge.replace(/not certified/g, ''))],
    ['the switch turns the gate on once (config, script, suite, ignore line) and off keeps the files', on1.ok && on1.done.length === 4 && on2.ok && on2.done.length === 0 && st1.on && off1.ok && !st2.on && st2.config === 'section508.config.mjs' && st2.script],
    ['the switch reads the run, the fix loop, the ticked list and the badge', !!(v.run && v.run.runId === r2.runId && v.loop && v.manual.every((m) => m.by) && v.manual[2].by === 'Switch' && v.manual.length === 7 && v.badges.length === 2 && v.badges.every((x) => !x.stale) && v.designs.length === 10)],
    ['the switch ticks for the run\'s build and makes a badge only for a real design', !noBadge.ok && swTick.ok && swTick.ticked === 7 && swBadge.ok && swBadge.svg.includes(r2.runId)],
    ['a tick is kept with who and when', !!(ticks(out, 'selftest')[1] && ticks(out, 'selftest')[1].by === 'Selftest')],
  ];
  console.log('\nselftest\n');
  let bad = 0;
  for (const [name, ok] of checks) { if (!ok) bad++; console.log((ok ? '  ok    ' : '  FAIL  ') + name); }
  if (seen.length && !seen.every((x) => Object.values(x).every(Boolean))) console.log('        add-ons: ' + JSON.stringify(seen[0]));
  for (const f of of('addons')) console.log('        add-ons page: ' + f.rule + ' ' + (f.axe || '') + ' ' + f.what + ' ' + (f.target || ''));
  if (of('clean').length) for (const f of of('clean')) console.log('        clean page: ' + f.rule + ' ' + (f.axe || '') + ' ' + f.what + ' ' + (f.target || ''));
  console.log(`\nselftest: ${checks.length - bad} passed, ${bad} failed.\n`);
  return bad;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (cmd === 'selftest') process.exitCode = (await selftest({ out: arg('out') })) ? 1 : 0;
    else if (cmd === 'tick') {
      const file = arg('config', existsSync('section508.config.mjs') ? 'section508.config.mjs' : 'adaptive.config.mjs');
      const cfg = await loadConfig(file);
      const done = tick(cfg.__dir, arg('build', cfg.build), arg('item'), arg('by'));
      console.log('Ticked. This build has ' + Object.keys(done).length + ' of 7 manual checks ticked.');
    }
    else if (cmd === 'badge') {
      const file = arg('config', existsSync('section508.config.mjs') ? 'section508.config.mjs' : 'adaptive.config.mjs');
      const cfg = await loadConfig(file);
      console.log('Badge written: ' + makeBadge(cfg.__dir, resolve(arg('out', 's508-report')), arg('design', 1)));
    }
    else if (cmd === 'run') {
      const file = arg('config', existsSync('section508.config.mjs') ? 'section508.config.mjs' : 'adaptive.config.mjs');
      const r = await run(await loadConfig(file), { out: arg('out'), screens: arg('screens'), onlyFailed: arg('only-failed') === true });
      const n = r.findings.filter((f) => !f.accepted && f.tier === 'required').length;
      console.log(`Section 508 gate: ${r.verdict.toUpperCase()}, ${n} Required finding(s) on ${r.screens.length} screen(s); report in ${resolve(arg('out', 's508-report'))}/report.html (run ${r.runId}).`);
      console.log(`Fix loop: ${r.loop.forAi} for the AI, ${r.loop.forPerson} for a person (fix-contract.md); ${r.loop.fixed} fixed since the last run, ${r.loop.proposed} new pre-check row(s) proposed (s508-proposed.json).`);
      process.exitCode = r.verdict === 'pass' ? 0 : 1;
    } else { console.error('usage: node s508-run.mjs [run] --config section508.config.mjs | tick | badge --design N | selftest'); process.exitCode = 2; }
  } catch (e) { console.error('Section 508 gate: ' + (e && e.message || e)); process.exitCode = 2; }
}
