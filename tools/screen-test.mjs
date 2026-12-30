// Automated screen test. Opens the app's real window page (ui/index.html) in a browser with the Tauri bridge mocked,
//   then visits every screen in the side menu and every pop-out window, at the app's default size and its smallest
//   allowed size, twice: once with no data (every command refused, as on a fresh install) and once full (sample books
//   from tools/screen-fixtures.mjs plus the kit's own Amazing3D and VR lists). It fails on any script error, a screen
//   that does not show, sideways overflow, "undefined", "NaN" or "[object Object]" on screen, a button with no name, or
//   a full chart screen with no chart. The page never reaches the real Rust side here: this proves the screens draw and
//   behave, not that the commands work (cargo test and the real-run test cover those; the owner's Windows checklist
//   covers the two together). Accessibility: in the full state at the default size, and in every pop-out, each screen
//   is also checked with axe-core (pinned dev dependency, the WCAG 2.0, 2.1 and 2.2 A and AA rules); any violation
//   fails the test with the rule, its impact and the first elements it found.
//
//   node tools/screen-test.mjs [--browser msedge] [--shots <folder>]
//
// --browser msedge uses the installed Microsoft Edge (the same engine as the app's WebView2; the Windows build uses
//   it). Without it, Playwright's own Chromium is used. --shots saves a picture of every screen for a person to look
//   at.
// Flow: start a browser, serve ui/ from a fake origin (http://app.local, because ES modules do not load from file://),
//   inject the mock bridge, then for each state and size: load, click each menu button, check, record faults; print
//   every fault and exit 1 on any, 0 when clean.
// Works with: package.json (npm run test:screens, and npm test runs it), .github/workflows/build.yml (Windows build
//   runs it with Edge), tools/screen-fixtures.mjs, ui/app.js (VIEWS, go, POPS), ui/console.js.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtures } from './screen-fixtures.mjs';

// The repository and window folders, the made-up address, the window sizes, the pop-out views, the accessibility rules
// checked, the charted screens and the file types served.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UI = path.join(ROOT, 'ui');
const ORIGIN = 'http://app.local';
const SIZES = [
  { name: 'default', width: 1180, height: 760 },
  { name: 'smallest', width: 860, height: 560 },
];
const POPS = [
  'home',
  'missions',
  'runs',
  'line',
  'suites',
  'speed',
  'team',
  'chan',
  'reactor',
  'vr',
  'a3d',
  'gate',
  'rel',
  'pc',
  'play',
  'map',
  'devices',
  'rules',
  'data',
  'tech',
  'sec',
  'brief',
  'help',
];
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AXE = fs.readFileSync(createRequire(path.join(ROOT, 'package.json')).resolve('axe-core/axe.min.js'), 'utf8');
const CHARTED = ['runs', 'line', 'suites', 'speed', 'team', 'chan', 'vr'];
const TYPES = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

// Reads the command line: which browser to use and where to save pictures, if anywhere.
function options(argv) {
  const o = { browser: null, shots: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--browser') o.browser = argv[++i];
    else if (argv[i] === '--shots') o.shots = path.resolve(argv[++i]);
    else throw new Error('unknown option ' + argv[i]);
  }
  return o;
}

// Loads Playwright from the project's own dev dependencies, with a plain message when it is missing.
function playwright() {
  try {
    return createRequire(path.join(ROOT, 'package.json'))('playwright');
  } catch {
    console.error('screen test: Playwright is not installed. Run npm ci first.');
    process.exit(1);
  }
}

// Asks the kit itself for one section's list (a3d or vr), as the app's console_view would, with an empty mission.
function kitSection(section) {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-screen-'));
  try {
    const src =
      fs.readFileSync(path.join(ROOT, 'src-tauri', 'engine', 'shared-runs.mjs'), 'utf8') +
      '\n' +
      fs.readFileSync(path.join(ROOT, 'src-tauri', 'engine', 'console-view.mjs'), 'utf8');
    const out = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', src, path.join(ROOT, 'kit'), empty, section],
      { maxBuffer: 1 << 27 },
    );
    return JSON.parse(out.toString());
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
}

// Serves a file from ui/ for the fake origin, refusing anything outside that folder.
async function serve(route) {
  const rel = decodeURIComponent(new URL(route.request().url()).pathname);
  const file = path.join(UI, rel);
  if (!file.startsWith(UI + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile())
    return route.fulfill({ status: 404, body: '' });
  return route.fulfill({
    body: fs.readFileSync(file),
    contentType: TYPES[path.extname(file)] || 'application/octet-stream',
  });
}

// A Section 508 view as the kit's switch gives it: a failed run with one finding, half the manual list ticked, one
// badge out of date, so every part of the screen draws.
function s508Sample(now) {
  const at = new Date(now - 3600000).toISOString();
  return {
    installed: true,
    on: true,
    config: 'adaptive.config.mjs',
    script: true,
    pages: 'public',
    run: {
      runId: '20261216100000-abc123',
      sha256: 'f'.repeat(64),
      verdict: 'fail',
      build: 'a1b2c3d',
      started: at,
      screens: ['start', 'menu-open'],
      sizes: ['desktop', 'phone'],
    },
    counts: { required: 1, optional: 0, helpful: 0, accepted: 1 },
    findings: [
      {
        screen: 'start',
        size: 'phone',
        rule: 'S508-SCAN',
        sc: '1.4.3',
        tier: 'required',
        what: 'text with too little contrast',
        target: '.hint',
        fix: 'darken the text or lighten its ground to 4.5:1',
      },
    ],
    loop: { forAi: 0, forPerson: 1, fixed: 2, proposed: 1 },
    manual: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
      n,
      text: 'Manual check ' + n + '.',
      by: n < 4 ? 'Pat' : '',
      at: n < 4 ? at : '',
    })),
    designs: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ n, name: 'Design ' + n, shape: 'wide' })),
    badges: [{ file: 's508-badge-1.svg', design: 1, run: '20261215100000-def456', stale: true }],
  };
}

// The mock Tauri bridge put in the page before its scripts run: console_view answers from the sample data in the
// full state; every other command is refused, as the app would see with no vault, mission or network.
function bridge(data) {
  window.__TAURI__ = {
    core: {
      invoke: (cmd, args) =>
        cmd === 'console_view' && data && data[args && args.section]
          ? Promise.resolve(data[args.section])
          : cmd === 's508_view' && data && data.s508
            ? Promise.resolve(data.s508)
            : Promise.reject('screen test: ' + cmd + ' is not mocked'),
    },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ label: 'main', listen: () => Promise.resolve(() => {}) }) },
  };
}

// Checks the screen now showing and returns its faults as plain sentences.
function inspect(args) {
  const [view, charted] = args;
  const faults = [];
  const shown = (el) =>
    !!el &&
    !el.hidden &&
    el.checkVisibility({ checkVisibilityCSS: true, contentVisibilityAuto: true }) &&
    el.getClientRects().length > 0;
  const sec = document.querySelector('.view[data-view="' + view + '"]');
  if (!shown(sec)) faults.push('the screen did not show');
  const others = [...document.querySelectorAll('.view')]
    .filter((v) => v !== sec && shown(v))
    .map((v) => v.dataset.view);
  if (others.length) faults.push('other screens show too: ' + others.join(', '));
  const doc = document.documentElement;
  if (doc.scrollWidth > window.innerWidth + 1)
    faults.push('the window scrolls sideways (' + doc.scrollWidth + ' px wide in ' + window.innerWidth + ')');
  const stage = document.getElementById('stage');
  if (stage && stage.scrollWidth > stage.clientWidth + 1)
    faults.push('the screen scrolls sideways (' + stage.scrollWidth + ' px in ' + stage.clientWidth + ')');
  const text = document.body.innerText || '';
  for (const bad of ['undefined', 'NaN', '[object Object]']) {
    const at = text.search(new RegExp('(^|[^A-Za-z])' + bad.replace(/[[\]]/g, '\\$&') + '([^A-Za-z]|$)'));
    if (at >= 0)
      faults.push(
        '"' +
          bad +
          '" on screen near: ' +
          JSON.stringify(text.slice(Math.max(0, at - 40), at + 40).replace(/\s+/g, ' ')),
      );
  }
  const nameless = [...document.querySelectorAll('button, [role="button"], a[href]')]
    .filter(
      (b) =>
        shown(b) &&
        !(b.innerText || '').trim() &&
        !b.getAttribute('aria-label') &&
        !b.getAttribute('aria-labelledby') &&
        !b.getAttribute('title'),
    )
    .map((b) => b.id || b.className || b.tagName.toLowerCase());
  if (nameless.length) faults.push('buttons with no name: ' + [...new Set(nameless)].slice(0, 6).join(', '));
  if (charted && sec && !sec.querySelector('.cv__charts svg, svg.cv__chart'))
    faults.push('no chart drew with sample data');
  return faults;
}

// Runs axe-core on the screen showing now (its section and the bars around it) and returns each violation as a
// sentence.
async function a11y(page, view) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: AXE });
  const v = await page.evaluate(
    async ([view, tags]) => {
      const sec = document.querySelector('.view[data-view="' + view + '"]') || document.body;
      const r = await window.axe.run(
        { include: [[sec === document.body ? 'body' : '.view[data-view="' + view + '"]'], ['header'], ['nav']] },
        { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] },
      );
      return r.violations.map(
        (x) =>
          x.id +
          ' (' +
          x.impact +
          '): ' +
          x.help +
          ' at ' +
          x.nodes
            .slice(0, 3)
            .map((n) => n.target.join(' '))
            .join(' | '),
      );
    },
    [view, AXE_TAGS],
  );
  return v.map((x) => 'accessibility ' + x);
}

// Visits every menu screen in one state at one size and returns its faults, labelled.
async function sweep(browser, state, size, data, shots) {
  const page = await browser.newPage({ viewport: { width: size.width, height: size.height } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('script error: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/is not mocked/.test(m.text()))
      errors.push(
        'console error: ' + m.text() + (m.location().url ? ' (' + m.location().url.replace(ORIGIN, '') + ')' : ''),
      );
  });
  await page.route(ORIGIN + '/**', serve);
  await page.addInitScript(bridge, data);
  await page.goto(ORIGIN + '/index.html');
  await page.waitForTimeout(1200);
  const views = await page.$$eval('.nav__b[data-go]', (bs) => bs.map((b) => b.dataset.go));
  const faults = [];
  if (views.length < 20) faults.push(state + '/' + size.name + ': only ' + views.length + ' menu buttons found');
  for (const view of views) {
    errors.length = 0;
    await page.evaluate((v) => {
      document.querySelectorAll('.nav__grp[aria-expanded="false"]').forEach((g) => g.click());
      document.querySelector('.nav__b[data-go="' + v + '"]').click();
    }, view);
    await page.waitForTimeout(350);
    const found = await page.evaluate(inspect, [view, state === 'full' && CHARTED.includes(view)]);
    if (state === 'full' && size.name === 'default') found.push(...(await a11y(page, view)));
    for (const f of found.concat(errors)) faults.push(state + '/' + size.name + '/' + view + ': ' + f);
    if (shots) await page.screenshot({ path: path.join(shots, state + '-' + size.name + '-' + view + '.png') });
  }
  await page.close();
  return faults;
}

// Exercise keyboard placement with one display, a disconnected display and a successful retry.
async function placement(browser, data) {
  const page = await browser.newPage();
  try {
    await page.route(ORIGIN + '/**', serve);
    await page.addInitScript(bridge, data);
    await page.addInitScript(() => {
      const core = window.__TAURI__.core;
      const base = core.invoke;
      window.moves = [];
      window.count = 1;
      core.invoke = async (cmd, args) => {
        if (cmd === 'screens_list')
          return Array.from({ length: window.count }, (_, index) => ({ index, width: 1920, height: 1080 }));
        if (cmd === 'main_place') {
          window.moves.push(args.screen);
          if (args.screen >= window.count) throw Error('Screen disconnected');
          return;
        }
        return base(cmd, args);
      };
    });
    await page.goto(ORIGIN + '/index.html');
    await page.waitForTimeout(1200);
    await page.evaluate(() => document.getElementById('nav-setup').click());
    const move = page.locator('#move-private');
    await move.press('Enter', { timeout: 5000 });
    await page.waitForSelector('#move-screen option', { state: 'attached' });
    if (!(await page.isDisabled('#move-go'))) throw Error('Move enabled with one display');
    await page.keyboard.press('Escape');
    await page.evaluate(() => (window.count = 2));
    await move.press('Enter');
    await page.selectOption('#move-screen', '1');
    await page.evaluate(() => (window.count = 1));
    await page.press('#move-go', 'Enter');
    await page.getByText('Error: Screen disconnected', { exact: true }).waitFor({ timeout: 3000 });
    await page.evaluate(() => (window.count = 2));
    await page.press('#move-go', 'Enter');
    await page.waitForSelector('#move-private-dialog', { state: 'hidden', timeout: 3000 });
    if ((await page.evaluate(() => window.moves.join())) !== '1,1') throw Error('Wrong target display');
  } finally {
    await page.close();
  }
}

// Opens every pop-out window's page (?pop=<section>) once with the full data and returns its faults.
async function pops(browser, data) {
  const faults = [];
  for (const view of POPS) {
    const page = await browser.newPage({ viewport: { width: 900, height: 640 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push('script error: ' + e.message));
    await page.route(ORIGIN + '/**', serve);
    await page.addInitScript(bridge, data);
    await page.goto(ORIGIN + '/index.html?pop=' + view);
    await page.waitForTimeout(900);
    const found = await page.evaluate(inspect, [view, false]);
    found.push(...(await a11y(page, view)));
    for (const f of found.concat(errors)) faults.push('pop-out/' + view + ': ' + f);
    await page.close();
  }
  return faults;
}

// Opens every dialog in the page once (empty state) and checks it with axe-core.
async function dialogs(browser) {
  const page = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  await page.route(ORIGIN + '/**', serve);
  await page.addInitScript(bridge, null);
  await page.goto(ORIGIN + '/index.html');
  await page.waitForTimeout(1200);
  await page.addScriptTag({ content: AXE });
  const faults = [];
  for (const id of await page.$$eval('dialog[id]', (d) => d.map((x) => x.id))) {
    const v = await page.evaluate(
      async ([id, tags]) => {
        document.querySelectorAll('dialog[open]').forEach((d) => d.close());
        const d = document.getElementById(id);
        try {
          d.showModal();
        } catch {
          d.setAttribute('open', '');
        }
        const r = await window.axe.run('#' + id, {
          runOnly: { type: 'tag', values: tags },
          resultTypes: ['violations'],
        });
        d.close();
        return r.violations.map(
          (x) =>
            x.id +
            ' (' +
            x.impact +
            '): ' +
            x.help +
            ' at ' +
            x.nodes
              .slice(0, 3)
              .map((n) => n.target.join(' '))
              .join(' | '),
        );
      },
      [id, AXE_TAGS],
    );
    for (const f of v) faults.push('dialog/' + id + ': accessibility ' + f);
  }
  await page.close();
  return faults;
}

// KEYBOARD: on every menu screen, with the full data, Tab from the screen's menu button must reach every control the
// screen shows, each with a visible focus mark, and leave the screen again (no trap); the menu buttons open their
// screen with Enter. Every dialog keeps Tab inside it and closes with Esc, unless it is one that must not (KEEP_OPEN,
// each with its reason).
const KEEP_OPEN = {};
// Lists the focusable controls a screen shows, and the ones Tab reached, from inside the page.
function focusables(sel) {
  const root = document.querySelector(sel);
  if (!root) return [];
  const shown = (el) =>
    !el.hidden &&
    el.checkVisibility({ checkVisibilityCSS: true }) &&
    el.getClientRects().length > 0 &&
    !el.closest('[inert],[hidden],details:not([open]) > :not(summary)');
  return [
    ...root.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, summary, [tabindex]'),
  ].filter((el) => shown(el) && !el.disabled && el.tabIndex >= 0);
}
// Works every screen and dialog by keyboard alone and returns its faults.
async function keyboard(browser, data) {
  const page = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  await page.route(ORIGIN + '/**', serve);
  await page.addInitScript(bridge, data);
  await page.goto(ORIGIN + '/index.html');
  await page.waitForTimeout(1200);
  const faults = [];
  // Only the menu buttons a person can see (VR's stay hidden until VR is added).
  const views = await page.$$eval('.nav__b[data-go]', (bs) =>
    bs.filter((b) => b.checkVisibility()).map((b) => b.dataset.go),
  );
  for (const view of views) {
    // Opens the screen from the keyboard: focus its menu button and press Enter.
    await page.evaluate((v) => {
      document.querySelectorAll('dialog[open]').forEach((d) => d.close());
      document.querySelectorAll('.nav__grp[aria-expanded="false"]').forEach((g) => g.click());
      document.querySelector('.nav__b[data-go="' + v + '"]').focus();
    }, view);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const opened = await page.evaluate((v) => {
      const s = document.querySelector('.view[data-view="' + v + '"]');
      return !!s && !s.hidden && s.getClientRects().length > 0;
    }, view);
    if (!opened) {
      faults.push('keyboard/' + view + ': Enter on its menu button did not open it');
      continue;
    }
    const sel = '.view[data-view="' + view + '"]';
    const want = await page.evaluate(
      ([f, sel]) => {
        const fn = new Function('return ' + f)();
        const list = fn(sel);
        list.forEach((el, i) => el.setAttribute('data-kb', String(i)));
        return list.length;
      },
      [focusables.toString(), sel],
    );
    await page.evaluate((v) => document.querySelector('.nav__b[data-go="' + v + '"]').focus(), view);
    const reached = new Set();
    const noMark = new Set();
    let left = false;
    for (let i = 0; i < want + 60 && i < 400; i++) {
      await page.keyboard.press('Tab');
      const r = await page.evaluate((sel) => {
        const a = document.activeElement;
        if (!a || a === document.body) return { out: true };
        const inside = !!a.closest(sel);
        const ring = (e) => {
          const c = getComputedStyle(e);
          return (
            (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0) || (c.boxShadow && c.boxShadow !== 'none')
          );
        };
        // A search box draws its ring on the box around it (:focus-within), so its holder counts too.
        const mark = ring(a) || (a.parentElement && a.parentElement.matches(':focus-within') && ring(a.parentElement));
        return {
          inside,
          kb: a.getAttribute('data-kb'),
          mark,
          name:
            a.id || a.getAttribute('aria-label') || (a.innerText || '').trim().slice(0, 30) || a.tagName.toLowerCase(),
        };
      }, sel);
      if (r.out || (!r.inside && reached.size)) {
        left = true;
        break;
      }
      if (r.kb != null) {
        reached.add(r.kb);
        if (!r.mark) noMark.add(r.name);
      }
    }
    // A radio group is one Tab stop (the arrows move inside it, as browsers do), so one radio reached covers its group.
    const missed = await page.evaluate(
      (reached) =>
        [...document.querySelectorAll('[data-kb]')]
          .filter(
            (el) =>
              !reached.includes(el.getAttribute('data-kb')) &&
              !(
                el.type === 'radio' &&
                el.name &&
                [...document.querySelectorAll('input[type=radio][name="' + el.name + '"][data-kb]')].some((r) =>
                  reached.includes(r.getAttribute('data-kb')),
                )
              ),
          )
          .map(
            (el) =>
              el.id ||
              el.getAttribute('aria-label') ||
              (el.innerText || '').trim().slice(0, 30) ||
              el.tagName.toLowerCase(),
          ),
      [...reached],
    );
    await page.evaluate(() => document.querySelectorAll('[data-kb]').forEach((el) => el.removeAttribute('data-kb')));
    if (missed.length)
      faults.push(
        'keyboard/' +
          view +
          ': Tab never reaches ' +
          [...new Set(missed)].slice(0, 6).join(', ') +
          (missed.length > 6 ? ' (and ' + (missed.length - 6) + ' more)' : ''),
      );
    if (noMark.size)
      faults.push('keyboard/' + view + ': no visible focus mark on ' + [...noMark].slice(0, 6).join(', '));
    if (!left && want) faults.push('keyboard/' + view + ': Tab never leaves the screen (a trap)');
  }
  // Dialogs: Tab stays inside, Esc closes.
  for (const id of await page.$$eval('dialog[id]', (d) => d.map((x) => x.id))) {
    const r = await page.evaluate((id) => {
      document.querySelectorAll('dialog[open]').forEach((d) => d.close());
      const d = document.getElementById(id);
      try {
        d.showModal();
      } catch {
        return 'cannot open';
      }
      return '';
    }, id);
    if (r) continue;
    let outside = false;
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      if (
        await page.evaluate((id) => {
          const a = document.activeElement;
          return !!a && a !== document.body && !a.closest('#' + id);
        }, id)
      ) {
        outside = true;
        break;
      }
    }
    if (outside) faults.push('keyboard/dialog ' + id + ': Tab leaves the open dialog');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    const still = await page.evaluate((id) => document.getElementById(id).open, id);
    if (still && !KEEP_OPEN[id]) faults.push('keyboard/dialog ' + id + ': Esc does not close it');
    await page.evaluate((id) => {
      const d = document.getElementById(id);
      if (d.open) d.close();
    }, id);
  }
  await page.close();
  return faults;
}

// SAMANTHA TALKS TO ME (ui/narrate.js): Off says nothing by itself; Guide me says a screen's name and tip when the
// user opens it; a robot line reaches the screen reader's live region; every screen's name and tip has its clip.
async function narration(browser, data) {
  const page = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  await page.route(ORIGIN + '/**', serve);
  await page.addInitScript(bridge, data);
  await page.goto(ORIGIN + '/index.html');
  await page.waitForTimeout(1200);
  const faults = [];
  const said = () => page.evaluate(() => window.__said.splice(0));
  await page.evaluate(() => {
    window.__said = [];
    window.SamStage.speak = (t) => window.__said.push(t);
    document.querySelectorAll('.nav__grp[aria-expanded="false"]').forEach((g) => g.click());
  });
  const open = async (v) => {
    await page.click('.nav__b[data-go="' + v + '"]');
    await page.waitForTimeout(150);
  };
  await open('rules');
  if ((await said()).length) faults.push('narration: Off still spoke when a screen opened');
  await open('settings');
  await page.check('#narr input[value="guide"]');
  if ((await page.evaluate(() => localStorage.getItem('ds.narrate'))) !== 'guide')
    faults.push('narration: picking Guide me did not save it');
  await open('rules');
  const got = await said();
  const want = await page.evaluate(() => [window.DS_VIEWS.rules[0], window.DS_VIEWS.rules[3]]);
  if (JSON.stringify(got) !== JSON.stringify([want])) faults.push('narration: Guide me said ' + JSON.stringify(got));
  await page.evaluate(() => window.Bot.come('wave', 'A test line.', { always: true }));
  await page.waitForTimeout(200);
  if ((await page.textContent('#sr-live')) !== 'A test line.')
    faults.push('narration: a robot line did not reach the live region');
  const missing = await page.evaluate(() => {
    const V = (window.SAMANTHA_VOICE && window.SAMANTHA_VOICE.lines) || {};
    const lines = Object.values(window.DS_VIEWS).flatMap((v) => [v[0], v[3]]);
    return lines.concat(Object.values(window.Narrate.LINES)).filter((t) => !V[t]);
  });
  if (missing.length) faults.push('narration: no recorded clip for ' + JSON.stringify(missing.slice(0, 3)));
  await page.close();
  return faults;
}

// Checks search focus and stale AI context after closing a run.
async function runContext(browser, full) {
  const page = await browser.newPage();
  await page.route(ORIGIN + '/**', serve);
  await page.addInitScript(bridge, full);
  await page.goto(ORIGIN + '/index.html');
  const go = async (v) => page.evaluate((id) => document.querySelector('.nav__b[data-go="' + id + '"]').click(), v);
  await page.waitForSelector('.nav__b[data-go="runs"]', { state: 'attached' });
  await go('runs');
  const input = page.locator('#cv-runs input').first();
  await input.fill('feature-');
  await page.waitForTimeout(550);
  await page.keyboard.type('7');
  const issues = [];
  if ((await input.inputValue()) !== 'feature-7') issues.push('Runs search lost keyboard focus');
  await input.fill('');
  await page.waitForTimeout(550);
  await page.locator('#cv-runs tbody tr').first().press('Enter');
  await page
    .locator('#cv-runs aside button')
    .first()
    .evaluate((b) => b.click());
  await go('suites');
  await page.locator('#tb-ask').evaluate((b) => b.click());
  if ((await page.innerText('#ask-chips')).includes('Open item:')) issues.push('Closed item attached to draft');
  await page.close();
  return issues;
}
// Exercise the report reader with new, failing and passing Missions.
async function reportStates(browser, full) {
  for (const status of ['empty', 'fail', 'pass']) {
    const data = structuredClone(full);
    const v = data.s508;
    if (status === 'empty') Object.assign(v, { on: false, script: false, run: null });
    if (status === 'pass') {
      v.run.verdict = 'pass';
      v.counts.required = 0;
      v.findings = [];
    }
    const page = await browser.newPage();
    await page.route(ORIGIN + '/**', serve);
    await page.addInitScript(bridge, data);
    await page.goto(ORIGIN + '/index.html');
    await page.locator('.nav__b[data-go="s508"]').evaluate((b) => b.click());
    await page.waitForSelector(status === 'empty' ? '#s5-none' : '#s5-from');
    await page.locator('#s5-again').click({ timeout: 3500 });
    const summary = await page.locator('#s5-summary').innerText({ timeout: 1800 });
    if (status === 'empty') {
      if (!summary.includes('No report') || (await page.isVisible('#s5-run')))
        throw Error('Unrun Mission shows a result');
    } else {
      if (!summary.includes('3 of 7') || !summary.includes(status === 'fail' ? 'Failed' : 'Passed'))
        throw Error('Manual and automatic results disagree');
      if ((await page.isVisible('#s5-findings')) !== (status === 'fail')) throw Error('Wrong 508 findings visibility');
      if (status === 'fail' && !(await page.innerText('#s5-rows')).includes('4.5:1'))
        throw Error('Missing contrast fix');
    }
    await page.close();
  }
}
// Check the real shared mode controls and inert source preview across reloads.
async function codeControls(browser, full) {
  const p = await browser.newPage({ viewport: { width: 860, height: 560 } });
  p.setDefaultTimeout(4000);
  await p.route(ORIGIN + '/**', serve);
  await p.addInitScript(bridge, full);
  await p.goto(ORIGIN + '/index.html');
  await p.check('#advanced-code');
  if ((await p.inputValue('#mrev-mode')) !== 'code' || !(await p.isChecked('#crew-code')))
    throw Error('Mode disagrees with Crew or Missions');
  await p.reload();
  await p.click('#source-open');
  await p.setInputFiles('#source-pick', {
    name: 'demo.js',
    mimeType: 'text/javascript',
    buffer: Buffer.from('<img src=x>\nconst x=1;'),
  });
  await p.waitForFunction(() => document.getElementById('source-lines').textContent.includes('const x=1;'));
  if (await p.locator('#source-lines img').count()) throw Error('Source interpreted as markup');
  await p.click('#source-close');
  if (await p.textContent('#source-lines')) throw Error('Source retained on close');
  await p.uncheck('#advanced-code');
  if ((await p.isVisible('#source-open')) || (await p.inputValue('#mrev-mode')) !== 'guided')
    throw Error('Guided mode failed');
  await p.close();
}
// A hidden chart must resume, but a replaced canvas must release its animation loop.
async function chartLifetime(browser) {
  const page = await browser.newPage();
  try {
    await page.route(ORIGIN + '/**', serve);
    await page.route(ORIGIN + '/chart-test', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<body></body>' }),
    );
    await page.goto(ORIGIN + '/chart-test');
    const result = await page.evaluate(async () => {
      if (!document.createElement('canvas').getContext('webgl2')) return 'WebGL2 unavailable';
      const { walls, columns } = await import('./chart3d.js');
      const pending = new Map();
      let id = 0;
      window.requestAnimationFrame = (fn) => {
        pending.set(++id, fn);
        return id;
      };
      window.cancelAnimationFrame = (key) => pending.delete(key);
      // Advance a single frame, preserving callbacks scheduled for the next one.
      function tick() {
        const callbacks = [...pending.values()];
        pending.clear();
        callbacks.forEach((fn) => fn(performance.now()));
      }
      for (const create of [walls, columns]) {
        const canvas = document.body.appendChild(document.createElement('canvas'));
        canvas.hidden = true;
        const chart = await create(canvas);
        tick();
        if (!pending.size) throw Error('Hidden chart stopped');
        canvas.hidden = false;
        tick();
        if (!pending.size) throw Error('Visible chart stopped');
        canvas.remove();
        tick();
        if (pending.size) throw Error('Removed chart still schedules frames');
        chart.dispose();
      }
      return 'passed';
    });
    console.log('Chart lifetime:', result);
  } finally {
    await page.close();
  }
}

// Runs the full screen test suite.
async function main() {
  const o = options(process.argv.slice(2));
  if (o.shots) fs.mkdirSync(o.shots, { recursive: true });
  const { chromium } = playwright();
  const full = Object.assign(fixtures(Date.now()), {
    a3d: kitSection('a3d'),
    vr: kitSection('vr'),
    s508: s508Sample(Date.now()),
  });
  const browser = await chromium.launch(o.browser ? { channel: o.browser } : {});
  const started = Date.now();
  let faults = [];
  try {
    await chartLifetime(browser);
    await codeControls(browser, full);
    await reportStates(browser, full);
    await placement(browser, full);
    faults = faults.concat(await runContext(browser, full));
    console.log('Run interaction faults', faults);
    for (const size of SIZES) {
      faults = faults.concat(await sweep(browser, 'empty', size, null, o.shots));
      faults = faults.concat(await sweep(browser, 'full', size, full, o.shots));
    }
    faults = faults.concat(await pops(browser, full));
    faults = faults.concat(await dialogs(browser));
    faults = faults.concat(await keyboard(browser, full));
    faults = faults.concat(await narration(browser, full));
  } finally {
    await browser.close();
  }
  const secs = Math.round((Date.now() - started) / 1000);
  if (faults.length) {
    console.error('screen test: ' + faults.length + ' fault(s) in ' + secs + ' s');
    for (const f of faults) console.error('  ' + f);
    process.exit(1);
  }
  console.log(
    'screen test: every screen passed, empty and full, at ' +
      SIZES.map((s) => s.width + 'x' + s.height).join(' and ') +
      ', plus ' +
      POPS.length +
      ' pop-out windows and every dialog, with no accessibility violations (WCAG A and AA, axe-core), every screen and dialog worked by keyboard and Samantha talks to me checked (' +
      secs +
      ' s)',
  );
}

main().catch((e) => {
  console.error('screen test: ' + ((e && e.stack) || e));
  process.exit(1);
});
