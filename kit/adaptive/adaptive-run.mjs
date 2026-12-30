#!/usr/bin/env node
// Flow: Open each configured viewport, run the scanner and save the evidence.
// Works with: ./adaptive-report.mjs.
/**
 * adaptive-run.mjs - the Adaptive Framework's test run. Produced by the Harness Kit.
 *
 *   node adaptive-run.mjs --config adaptive.config.mjs [--tier core|full] [--devices id,id] [--screens name,name]
 *                         [--out adaptive-report] [--transitions] [--cycles 3] [--fonts wide] [--reduce-motion]
 * node adaptive-run.mjs report --out adaptive-report      (rebuild report.html and report.pdf after notes.json changes)
 * node adaptive-run.mjs selftest                            (prove the scan finds planted faults and passes a clean
 * page)
 *
 * For every device in the matrix and every screen in your config, it opens the game in Chromium dressed as that device
 * (its size, its touch screen, its user agent, its safe-area insets and, for an iPhone held sideways, which side the
 * camera is on), brings the screen to the state you describe, waits until the page holds still, runs adaptive-scan.js,
 * scrolls and runs it again, takes a screenshot, and records console errors, failed requests and calls to other hosts.
 * Then it writes results.json, report.html and report.pdf into --out.
 *
 * It needs Node 18+ and Playwright's Chromium:  npm i -D playwright  and  npx playwright install chromium
 * (or PLAYWRIGHT_MODULE=<path to playwright>, CHROMIUM_PATH=<a Chrome or Chromium binary>).
 */
import './browser-guard.mjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { renderReport } from './adaptive-report.mjs';

// Directory of this module for resolving adjacent files.
const HERE = dirname(fileURLToPath(import.meta.url));
// In-page scanner injected into each test viewport.
const SCAN = readFileSync(join(HERE, 'adaptive-scan.js'), 'utf8');
// Profiles used to size the browser.
const MATRIX = JSON.parse(readFileSync(join(HERE, 'devices.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- arguments ---------------------------------------------------------------------------------------------------
const argv = process.argv.slice(2);
const cmd = argv[0] && !argv[0].startsWith('--') ? argv.shift() : 'run';
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };

// Resolve the browser driver from the installed dependencies.
async function loadPlaywright() {
  const tries = [process.env.PLAYWRIGHT_MODULE, 'playwright', 'playwright-core'].filter(Boolean);
  for (const t of tries) {
    try { return await import(t.startsWith('/') ? pathToFileURL(t).href : t); } catch (e) { /* next */ }
    try { return createRequire(join(process.cwd(), 'x.js'))(t); } catch (e) { /* next */ }
  }
  throw new Error('Playwright was not found: npm i -D playwright && npx playwright install chromium (or set PLAYWRIGHT_MODULE)');
}

// Pages already prepared for font measurement.
const FONTS_SET = new WeakSet();
// ---- one device's dress ------------------------------------------------------------------------------------------
async function dress(cdp, d, opts, notRun) {
  const mobile = !!d.touch && d.agent !== 'desktop';
  const metrics = { width: d.w, height: d.h, deviceScaleFactor: opts.dpr || 1, mobile, screenWidth: d.w, screenHeight: d.h };
  if (d.turn) metrics.screenOrientation = { type: d.turn === 90 ? 'landscapePrimary' : 'landscapeSecondary', angle: d.turn };
  else metrics.screenOrientation = d.w > d.h ? { type: 'landscapePrimary', angle: mobile ? 90 : 0 } : { type: 'portraitPrimary', angle: 0 };
  await cdp.send('Emulation.setDeviceMetricsOverride', metrics);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: !!d.touch, maxTouchPoints: d.touch ? 5 : 1 });
  await cdp.send('Emulation.setUserAgentOverride', { userAgent: MATRIX.agents[d.agent] || MATRIX.agents.desktop });
  const z = { top: 0, topMax: 0, left: 0, leftMax: 0, bottom: 0, bottomMax: 0, right: 0, rightMax: 0 };
  for (const k of ['top', 'left', 'bottom', 'right']) if (d.insets && d.insets[k]) { z[k] = d.insets[k]; z[k + 'Max'] = d.insets[k]; }
  try { await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: z }); }
  catch (e) { if (Object.values(d.insets || {}).some(Boolean)) notRun.add('safe-area insets: this Chromium cannot emulate them (Emulation.setSafeAreaInsetsOverride), so AF-SAFE and AF-JUMP were NOT RUN on devices with insets'); }
  const features = [{ name: 'prefers-reduced-motion', value: opts.reduceMotion ? 'reduce' : 'no-preference' }];
  await cdp.send('Emulation.setEmulatedMedia', { media: '', features }).catch(() => {});
  if (opts.fonts === 'wide' && !FONTS_SET.has(cdp)) {   // Chromium takes the font families once per page
    FONTS_SET.add(cdp);
    // a font changes every line's length, and the test machine's fonts are not the player's: measure in a wide sans
    // and serif too
    await cdp.send('Page.setFontFamilies', { fontFamilies: { standard: 'DejaVu Sans', sansSerif: 'DejaVu Sans', serif: 'DejaVu Serif' } }).catch(() => notRun.add('wide fonts: Page.setFontFamilies is not available'));
  }
}

// ---- waiting for a still page ------------------------------------------------------------------------------------
const STILL = `(() => {
  const busy = document.readyState !== 'complete' || (document.fonts && document.fonts.status !== 'loaded')
    || !!document.querySelector('[aria-busy="true"], [data-loading]')
    || document.getAnimations().some((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming && isFinite(a.effect.getComputedTiming().endTime));
  const sig = [...document.querySelectorAll('button, a[href], input, select, textarea, [role="button"], canvas, dialog[open]')].slice(0, 400)
    .map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.width) + ',' + Math.round(r.height); }).join(';');
  return JSON.stringify({ busy, sig, w: document.documentElement.clientWidth, h: innerHeight });
})()`;
// Wait for pending page layout work to finish.
async function settle(page, ready, limit = 20000) {
  const t0 = Date.now();
  let last = null, same = 0;
  while (Date.now() - t0 < limit) {
    let ok = true;
    if (ready) ok = await page.evaluate(ready).catch(() => false);
    const s = JSON.parse(await page.evaluate(STILL).catch(() => '{"busy":true}'));
    if (ok && !s.busy && last && s.sig === last.sig && s.w === last.w && s.h === last.h) { if (++same >= 2) return true; } else same = 0;
    last = s;
    await sleep(200);
  }
  return false;   // it never held still: recorded, and the scan still runs
}

// Collect rule violations from the loaded page.
async function scan(page, d, opts, config) {
  const so = Object.assign({}, config.scan || {}, opts.scan || {}, { touch: !!d.touch, cameraSide: d.camera || null });
  if (config.canvas) so.canvas = await page.evaluate(config.canvas).catch(() => null);
  return page.evaluate(`${SCAN}\n;adaptiveScan(${JSON.stringify(so)})`);
}

// Save a screenshot of the current viewport.
async function shoot(cdp, file) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' });   // CDP keeps the emulated turn; a page.screenshot may reset it
  writeFileSync(file, Buffer.from(r.data, 'base64'));
}

// ---- a tiny static server for the selftest (and for a game folder, with --serve <folder>) -------------------------
function serve(folder) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
  const root = resolve(folder);
  const server = createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = resolve(join(root, p));
    if (!f.startsWith(root)) { res.writeHead(403); res.end(); return; }
    // A folder (the site's root "/" included) serves its index.html, once: "/" used to become index.html/index.html
    // and answer 404, so every project whose screens start at "/" failed its device review (found by Dream Street).
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    try { const body = readFileSync(f); res.writeHead(200, { 'content-type': types[f.slice(f.lastIndexOf('.'))] || 'application/octet-stream' }); res.end(body); }
    catch (e) { res.writeHead(404); res.end('not found'); }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

// ---- the run -----------------------------------------------------------------------------------------------------
// Walk configured device profiles and collect results.
async function run(config, opts) {
  const out = resolve(opts.out || 'adaptive-report');
  if (existsSync(join(out, 'shots'))) rmSync(join(out, 'shots'), { recursive: true, force: true });
  mkdirSync(join(out, 'shots'), { recursive: true });
  const pw = await loadPlaywright();
  const chromium = pw.chromium || (pw.default && pw.default.chromium);
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  let local = null;
  let base = config.baseUrl;
  if (config.serve) { local = await serve(resolve(dirname(opts.configPath || '.'), config.serve)); base = local.base; }
  const tier = opts.tier || 'core';
  const want = opts.devices ? String(opts.devices).split(',') : null;
  const devices = MATRIX.devices.filter((d) => (want ? want.includes(d.id) : d.tiers.includes(tier)));
  // the lessons: what earlier runs taught, applied to this one (a device added, wide fonts, the turns, a stricter
  // option)
  const lessonsApplied = [];
  // accepted findings: a decision someone wrote down (a reason, and a date it runs out), never a silent pass
  const accepts = [...(config.accept || [])];
  const lessonFile = config.lessons ? resolve(dirname(opts.configPath || '.'), config.lessons) : join(dirname(opts.configPath || '.'), 'adaptive-lessons.json');
  if (!opts.noLessons && existsSync(lessonFile)) {
    for (const l of (JSON.parse(readFileSync(lessonFile, 'utf8')).lessons || [])) {
      const a = l.apply || {};
      const effect = [];
      for (const id of a.addDevices || []) { const d = MATRIX.devices.find((x) => x.id === id); if (d && !devices.includes(d) && !want) { devices.push(d); effect.push('adds ' + id); } }
      if (a.fonts && opts.fonts !== a.fonts) { opts.fonts = a.fonts; effect.push('fonts ' + a.fonts); }
      if (a.reduceMotion && !opts.reduceMotion) { opts.reduceMotion = true; effect.push('reduced motion'); }
      if (a.transitions && !opts.transitions) { opts.transitions = true; effect.push('turns and folds'); }
      if (a.cycles && Number(a.cycles) > Number(opts.cycles || 0)) { opts.cycles = a.cycles; effect.push(a.cycles + ' cycles'); }
      if (a.scan) { opts.scan = Object.assign(opts.scan || {}, a.scan); effect.push('scan ' + JSON.stringify(a.scan)); }
      if (a.accept) { for (const x of [].concat(a.accept)) accepts.push(Object.assign({ reason: l.title, from: l.id }, x)); effect.push('accepts ' + [].concat(a.accept).map((x) => x.rule + (x.key ? ' ' + x.key : '')).join(', ')); }
      if (effect.length) lessonsApplied.push({ id: l.id, title: l.title, effect: effect.join(', ') });
    }
  }
  const screens = (config.screens || []).filter((s) => !opts.screens || String(opts.screens).split(',').includes(s.name));
  const variants = config.variants && config.variants.length ? config.variants : [{ name: 'guest' }];
  const notRun = new Set();
  // the bigger-text rule (section 2.4): every screen is measured again at the game's largest text size
  if (!variants.some((v) => v.bigText)) notRun.add('the largest text size: no variant has bigText: true, so no screen was measured with the text made bigger (section 2.4)');
  const results = [];
  const started = new Date().toISOString();
  console.log(`\nThe Adaptive Framework: ${devices.length} devices x ${screens.length} screens x ${variants.length} variants on ${base}\n`);
  for (const d of devices) {
    const context = await browser.newContext({ viewport: null, ignoreHTTPSErrors: !!config.ignoreHTTPSErrors });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const errors = [], failed = [], foreign = new Set(), aborted = new Set();
    page.on('pageerror', (e) => errors.push(String(e && e.message || e).slice(0, 300)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    page.on('requestfailed', (r) => aborted.has(r.url()) || failed.push(r.url().slice(0, 200) + ' (' + (r.failure() ? r.failure().errorText : 'failed') + ')'));
    page.on('response', (r) => { if (r.status() >= 400) failed.push(r.url().slice(0, 200) + ' (' + r.status() + ')'); });
    if (config.blockExternal !== false) {
      const own = new URL(base).host;
      const allow = (config.allowHosts || []);
      await context.route('**/*', (route) => {
        const u = new URL(route.request().url());
        if (/^(data|blob):/.test(u.protocol) || u.host === own || allow.some((h) => u.host === h || u.host.endsWith('.' + h))) return route.continue();
        foreign.add(u.host); aborted.add(route.request().url()); return route.abort();
      });
    }
    await dress(cdp, d, opts, notRun);
    for (const s of screens) for (const v of variants) {
      errors.length = 0; failed.length = 0; foreign.clear(); aborted.clear();
      const label = `${d.id} / ${s.name}${variants.length > 1 ? ' / ' + v.name : ''}`;
      const rec = { device: d.id, deviceName: d.name, group: d.group, w: d.w, h: d.h, screen: s.name, variant: v.name, findings: [], still: true };
      const t0 = Date.now();
      try {
        await page.goto(base + (s.path || '/'), { waitUntil: 'load', timeout: 45000 });
        if (v.setup) await v.setup(page, { device: d, base });
        if (s.setup) await s.setup(page, { device: d, base, variant: v.name });
        rec.still = await settle(page, s.ready || config.ready);
        rec.ms = Date.now() - t0;   // from the address to a screen that holds still: the wait a player sees, roughly
        const a = await scan(page, d, opts, config);
        rec.measured = a.measured;
        rec.findings.push(...a.findings);
        const shot = `shots/${d.id}--${s.name}${variants.length > 1 ? '--' + v.name : ''}.png`.replace(/[^\w./-]+/g, '-');
        await shoot(cdp, join(out, shot));
        rec.shot = shot;
        // scrolled: what stays put as the page scrolls (a sticky bar over a list, a header under the camera)
        const scrolls = await page.evaluate(() => { const e = document.scrollingElement; if (e.scrollHeight <= e.clientHeight + 1) return false; e.scrollTop = e.scrollHeight; return true; });
        if (scrolls) {
          await settle(page, null, 4000);
          const b = await scan(page, d, opts, config);
          const seenKeys = new Set(rec.findings.map((f) => f.rule + '|' + f.what));
          for (const f of b.findings) if (!seenKeys.has(f.rule + '|' + f.what)) rec.findings.push(Object.assign(f, { scrolled: true }));
          await page.evaluate(() => { document.scrollingElement.scrollTop = 0; });
        }
      } catch (e) {
        rec.findings.push({ rule: 'AF-ERROR', severity: 'P1', what: 'the screen could not be reached: ' + String(e.message || e).split('\n')[0].slice(0, 200), key: 'run' });
      }
      if (!rec.still) rec.findings.push({ rule: 'AF-STILL', severity: 'P3', what: 'the screen never held still within 20 s (a running animation or a layout that keeps moving): measured as it stood', key: 'settle' });
      for (const e of new Set(errors)) rec.findings.push({ rule: 'AF-ERROR', severity: 'P1', what: 'console: ' + e, key: 'console' });
      for (const f of new Set(failed)) rec.findings.push({ rule: 'AF-ERROR', severity: 'P2', what: 'request failed: ' + f, key: 'network' });
      for (const h of foreign) rec.findings.push({ rule: 'AF-ERROR', severity: 'P3', what: 'asked another host (blocked in the test): ' + h, key: 'network' });
      results.push(rec);
      const p1 = rec.findings.filter((f) => f.severity === 'P1').length, p2 = rec.findings.filter((f) => f.severity === 'P2').length;
      console.log(`  ${rec.findings.length ? (p1 ? 'FAIL' : 'warn') : 'ok  '} ${label}${rec.findings.length ? ` - ${p1} P1, ${p2} P2, ${rec.findings.length - p1 - p2} P3` : ''}`);
    }
    // the turn and the fold: the same page, a new shape, no reload, the same game state
    if (opts.transitions && config.transitions) {
      for (const t of config.transitions.filter((t) => t.from === d.id)) {
        const to = MATRIX.devices.find((x) => x.id === t.to);
        const s = screens.find((x) => x.name === t.screen) || screens[0];
        if (!to || !s) continue;
        const rec = { device: d.id + ' <> ' + to.id, deviceName: d.name + ' and back to ' + to.name, group: 'transition', w: d.w, h: d.h, screen: s.name, variant: 'turn', findings: [], still: true };
        try {
          await page.goto(base + (s.path || '/'), { waitUntil: 'load' });
          if (s.setup) await s.setup(page, { device: d, base });
          await settle(page, s.ready || config.ready);
          await page.evaluate(() => { window.__afSentinel = 'kept'; });
          const before = config.fingerprint ? await page.evaluate(config.fingerprint) : null;
          const cycles = Number(opts.cycles || t.cycles || 3);
          for (let c = 0; c < cycles; c++) {
            for (const dev of [to, d]) {
              await dress(cdp, dev, opts, notRun);
              await settle(page, s.ready || config.ready, 10000);
              const kept = await page.evaluate(() => window.__afSentinel === 'kept');
              if (!kept) { rec.findings.push({ rule: 'AF-STATE', severity: 'P1', what: `the page reloaded on the turn to ${dev.name} (cycle ${c + 1})`, key: 'reload' }); break; }
              const now = config.fingerprint ? await page.evaluate(config.fingerprint) : null;
              if (config.fingerprint && JSON.stringify(now) !== JSON.stringify(before)) rec.findings.push({ rule: 'AF-STATE', severity: 'P1', what: `the game's state changed on the turn to ${dev.name} (cycle ${c + 1}): ${JSON.stringify(before).slice(0, 80)} became ${JSON.stringify(now).slice(0, 80)}`, key: 'state' });
              const a = await scan(page, dev, opts, config);
              for (const f of a.findings) if (f.severity === 'P1') rec.findings.push(Object.assign(f, { what: f.what + ` (after the turn to ${dev.name}, cycle ${c + 1})` }));
            }
          }
          const shot = `shots/${d.id}--turn--${to.id}.png`;
          await shoot(cdp, join(out, shot));
          rec.shot = shot;
        } catch (e) { rec.findings.push({ rule: 'AF-ERROR', severity: 'P1', what: 'the turn could not run: ' + String(e.message || e).slice(0, 200), key: 'run' }); }
        const seenKeys = new Set();
        rec.findings = rec.findings.filter((f) => { const k = f.rule + '|' + f.what.replace(/ \(after the turn.*$/, ''); if (seenKeys.has(k)) return false; seenKeys.add(k); return true; });
        results.push(rec);
        await dress(cdp, d, opts, notRun);
        console.log(`  ${rec.findings.length ? 'FAIL' : 'ok  '} turn ${d.id} <> ${to.id} / ${s.name}`);
      }
    }
    await context.close();
  }
  await browser.close();
  if (local) local.server.close();
  // the run before this one is kept for the comparison (fixed, back again, flaky): the newest 20, no more
  if (existsSync(join(out, 'results.json'))) {
    mkdirSync(join(out, 'history'), { recursive: true });
    const prev = JSON.parse(readFileSync(join(out, 'results.json'), 'utf8'));
    writeFileSync(join(out, 'history', (prev.started || 'run').replace(/[:.]/g, '-') + '.json'), JSON.stringify(prev));
    const old = readdirSync(join(out, 'history')).filter((f) => f.endsWith('.json')).sort();
    for (const f of old.slice(0, Math.max(0, old.length - 20))) rmSync(join(out, 'history', f));
  }
  const today = started.slice(0, 10);
  for (const r of results) {
    r.accepted = [];
    r.findings = r.findings.filter((f) => {
      const a = accepts.find((x) => (!x.rule || x.rule === f.rule) && (!x.key || f.key === x.key || String(f.what).includes(x.key))
        && (!x.screen || x.screen === r.screen) && (!x.device || x.device === r.device || x.device === r.group));
      if (!a) return true;
      if (a.until && String(a.until) < today) { f.acceptExpired = `${a.reason || 'accepted'} (accepted until ${a.until})`; return true; }
      r.accepted.push(Object.assign(f, { accepted: a.reason || 'accepted', until: a.until || null }));
      return false;
    });
  }
  const data = { game: config.name || 'the game', build: config.build || process.env.GIT_COMMIT || '', base, started, finished: new Date().toISOString(), tier, options: { fonts: opts.fonts || 'default', reduceMotion: !!opts.reduceMotion, transitions: !!opts.transitions }, notRun: [...notRun], lessonsApplied, devices: devices.map((d) => d.id), screens: screens.map((s) => s.name), variants: variants.map((v) => v.name), results };
  if (config.estimate) data.estimate = config.estimate;   // the team's own hours, for the report's estimate
  writeFileSync(join(out, 'results.json'), JSON.stringify(data, null, 2));
  await renderReport(out, { chromium, executablePath: process.env.CHROMIUM_PATH });
  const all = results.flatMap((r) => r.findings);
  console.log(`\n${all.filter((f) => f.severity === 'P1').length} P1, ${all.filter((f) => f.severity === 'P2').length} P2, ${all.filter((f) => f.severity === 'P3').length} P3 across ${results.length} views.`);
  console.log(`Report: ${relative(process.cwd(), join(out, 'report.html'))} and report.pdf. Look at every screenshot, then add notes.json and run: node adaptive-run.mjs report --out ${relative(process.cwd(), out) || '.'}\n`);
  return data;
}

// ---- the selftest: the scan finds every planted fault and passes the clean page -----------------------------------
async function selftest(opts) {
  const config = {
    name: 'Adaptive Framework selftest', serve: join(HERE, 'selftest'),
    screens: [{ name: 'faults', path: '/faults.html' }, { name: 'clean', path: '/clean.html' }],
    accept: [
      { rule: 'AF-CUT', device: 'iphone-14-up', screen: 'faults', reason: 'selftest: an accepted finding leaves the count and keeps its reason' },
      { rule: 'AF-NAME', device: 'iphone-14-up', screen: 'faults', reason: 'selftest: an acceptance past its date counts again', until: '2000-01-01' },
    ],
  };
  const out = resolve(opts.out || join(HERE, 'selftest-report'));
  const data = await run(config, { ...opts, out, devices: 'iphone-14-up,iphone-14-side-l,pc-1280x720', configPath: HERE });
  const by = (screen, dev) => data.results.find((r) => r.screen === screen && r.device === dev).findings;
  const has = (list, rule, text) => list.some((f) => f.rule === rule && (!text || f.what.includes(text)));
  const checks = [];
  const t = (name, ok) => { checks.push({ name, ok }); console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}`); };
  console.log('\nselftest\n');
  // The review's own server: the site root and a folder each serve their index.html (LESSONS.md P-45).
  const site = join(out, 'site');
  mkdirSync(join(site, 'sub'), { recursive: true });
  writeFileSync(join(site, 'index.html'), 'root page'); writeFileSync(join(site, 'sub', 'index.html'), 'sub page');
  const srv = await serve(site);
  const get = async (u) => { const r = await fetch(srv.base + u); return r.status === 200 ? await r.text() : String(r.status); };
  t('the site root "/" serves index.html', (await get('/')) === 'root page');
  t('a folder serves its index.html, with or without the slash', (await get('/sub/')) === 'sub page' && (await get('/sub')) === 'sub page');
  t('a missing page is 404', (await get('/nope.html')) === '404');
  srv.server.close(); rmSync(site, { recursive: true, force: true });
  const fp = by('faults', 'pc-1280x720'), fu = by('faults', 'iphone-14-up'), fs = by('faults', 'iphone-14-side-l');
  t('a button over another button', has(fp, 'AF-OVERLAP', 'over the control'));
  t('a button over words', has(fp, 'AF-OVERLAP', 'over the words'));
  t('a button under a layer that takes its press', has(fp, 'AF-OVERLAP', '(a press there goes to it)'));
  t('a word under 13 px', has(fp, 'AF-TEXT'));
  t('on a phone a word under the floor is P2 (hard to read)', fu.some((f) => f.rule === 'AF-TEXT' && f.severity === 'P2'));
  t('on a computer it is P3 (a computer is more flexible)', fp.some((f) => f.rule === 'AF-TEXT' && f.severity === 'P3') && !fp.some((f) => f.rule === 'AF-TEXT' && f.severity !== 'P3'));
  t('a button under 44 px', has(fp, 'AF-TARGET', 'at least 44'));
  t('a typing box under 16 px', has(fp, 'AF-INPUT'));
  t('the page scrolls sideways', has(fp, 'AF-OFFSCREEN', 'scrolls sideways'));
  t('words cut off', has(fp, 'AF-CUT'));
  t('a control with no name', has(fp, 'AF-NAME'));
  t('a viewport line that stops zoom', has(fp, 'AF-VIEWPORT'));
  const fuRec = data.results.find((r) => r.screen === 'faults' && r.device === 'iphone-14-up');
  t('an accepted finding leaves the count and keeps its reason', !has(fu, 'AF-CUT') && fuRec.accepted.some((f) => f.rule === 'AF-CUT' && f.accepted.startsWith('selftest')));
  t('an acceptance past its date counts again', fu.some((f) => f.rule === 'AF-NAME' && f.acceptExpired));
  const safeRan = !data.notRun.some((n) => n.startsWith('safe-area'));
  if (safeRan) {
    t('upright: a control under the camera\'s band', has(fu, 'AF-SAFE', 'outside the safe area'));
    t('upright: words under the camera\'s band', has(fu, 'AF-SAFE', 'camera\'s band'));
    t('upright: a page with no scroll padding for a jump', has(fu, 'AF-JUMP'));
    t('sideways: a control on the camera\'s side', has(fs, 'AF-SAFE', 'left'));
    t('a touch screen: a control under 48 px is a warning', has(fu, 'AF-TARGET', 'on a touch screen'));
  } else console.log('  NOT RUN the safe-area cases: this Chromium cannot emulate the insets');
  for (const dev of ['pc-1280x720', 'iphone-14-up', 'iphone-14-side-l']) {
    const clean = by('clean', dev).filter((f) => f.severity !== 'P3' || f.rule !== 'AF-ERROR');
    t(`the clean page passes on ${dev}${clean.length ? ': ' + clean.map((f) => f.rule + ' ' + f.what).join(' | ') : ''}`, clean.length === 0);
  }
  const bad = checks.filter((c) => !c.ok).length;
  console.log(`\nselftest: ${checks.length - bad} passed, ${bad} failed.\n`);
  process.exitCode = bad ? 1 : 0;
}

// ---- main --------------------------------------------------------------------------------------------------------
const opts = { tier: arg('tier'), devices: arg('devices'), screens: arg('screens'), out: arg('out'), transitions: !!arg('transitions'), cycles: arg('cycles'), fonts: arg('fonts'), reduceMotion: !!arg('reduce-motion'), dpr: Number(arg('dpr', 1)), noLessons: !!arg('no-lessons') };
if (cmd === 'report') {
  const pw = await loadPlaywright();
  await renderReport(resolve(opts.out || 'adaptive-report'), { chromium: pw.chromium || pw.default.chromium, executablePath: process.env.CHROMIUM_PATH });
  console.log('report.html and report.pdf rebuilt.');
} else if (cmd === 'selftest') {
  await selftest(opts);
} else {
  const configPath = resolve(String(arg('config', 'adaptive.config.mjs')));
  const config = (await import(pathToFileURL(configPath).href)).default;
  const data = await run(config, { ...opts, configPath });
  const p1 = data.results.flatMap((r) => r.findings).filter((f) => f.severity === 'P1').length;
  process.exitCode = p1 ? 1 : 0;
}
