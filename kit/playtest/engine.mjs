// Flow: Launch a test page, interact with its controls and collect screen evidence.
// Works with: ./contract.mjs.
// harness/playtest/engine.mjs - THE WEB ENGINE: plays a page in a real Chromium (Playwright), the way a player's
// hands would, dressed as one device of the size walk (harness/adaptive/devices.json).
//
// It plays only a local copy of the project: the address in adaptive.config.mjs (baseUrl) must be this machine
// (localhost, 127.0.0.1, ::1) unless the config says `playtest: { remote: true }`, and with `serve` the engine serves
// the folder itself on 127.0.0.1. Every request to any other host is refused in the browser before it leaves and said
// as a problem, except the hosts the config lists in allowHosts (the size walk's own list).
//
//   const site = await openSite({ config, configPath })     the server (when `serve`) and Chromium; site.close()
//   const game = await openGame(site, { path: '/', device, variant, shots })
//
// THE GAME OBJECT a harness gets:
//   reads    game.look()          the screen: path, title, headings, every control a player could press (with an id for
//                                 this look), the big canvas when there is one, open dialogs
//            game.signature()     { dom, vis }: what the screen says (digits folded) and how it looks (a 64-bit picture
//                                 hash), to tell whether a move did anything
//            game.layout()        the size walk's rules on this screen (harness/adaptive/adaptive-scan.js)
//            game.eval(expr)      an expression's value in the page (reads only: a harness never writes game state)
//   hands    game.click(id)       presses a control from the latest look, at its middle, with a real tap or click
//            game.tap(x, y)       a tap (touch devices) or a click at a point
//            game.press(key)      Enter, Escape, Space, Tab or an arrow
//            game.type(text)      types into whatever has the focus
//            game.goto(path)      opens a page of this site (never another site)
//   time     game.settle(ms)      waits until the network and the page are still, up to ms
//            game.t               seconds since the page opened
//   record   game.shot(name)      a JPEG of the screen into the run's pictures (at most maxShots)
//            game.problems        what went wrong on its own: script errors, files that failed, a 500, a dialog the
//                                 page opened, a new window, a request to another site
import '../bin/browser-guard.mjs';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Result } from './contract.mjs';

// Directory of this module for resolving adjacent files.
const HERE = path.dirname(fileURLToPath(import.meta.url));
// Directory containing device and layout checks.
const ADAPTIVE = path.join(HERE, '..', 'adaptive');
// Device profiles for browser emulation.
export const MATRIX = JSON.parse(fs.readFileSync(path.join(ADAPTIVE, 'devices.json'), 'utf8'));
// Layout scanner loaded into the game page.
const SCAN = fs.readFileSync(path.join(ADAPTIVE, 'adaptive-scan.js'), 'utf8');
// Bound on reported browser issues.
const MAX_PROBLEMS = 60;
// Loopback names allowed for local playtests.
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clip = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// Find the installed browser automation library.
export async function loadPlaywright() {
  const tries = [process.env.PLAYWRIGHT_MODULE, 'playwright', 'playwright-core'].filter(Boolean);
  for (const t of tries) {
    try { return await import(t.startsWith('/') ? pathToFileURL(t).href : t); } catch (e) { /* next */ }
    try { return createRequire(path.join(process.cwd(), 'x.js'))(t); } catch (e) { /* next */ }
  }
  throw new Error('Playwright was not found: npm i -D playwright && npx playwright install chromium (or set PLAYWRIGHT_MODULE)');
}

/** A device of the walk by id (devices.json), or null. */
export const deviceOf = (id) => MATRIX.devices.find((d) => d.id === id) || null;

// Start the local server for the game under test.
function serve(folder) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
  const root = path.resolve(folder);
  const server = createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (err) { res.writeHead(400); res.end(); return; }
    let f = path.resolve(path.join(root, p));
    if (f !== root && !f.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
    try { if (fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); } catch (err) { /* 404 below */ }
    try { const body = fs.readFileSync(f); res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(body); }
    catch (e) { res.writeHead(404); res.end('not found'); }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

/** The server (with `serve`) and Chromium. close() stops both. */
export async function openSite({ config, configPath = '.' }) {
  let local = null;
  let base = config.baseUrl;
  if (config.serve) { local = await serve(path.resolve(path.dirname(configPath), config.serve)); base = local.base; }
  if (!base) throw new Error('adaptive.config.mjs gives neither baseUrl nor serve');
  const u = new URL(base);
  if (!LOCAL.has(u.hostname) && !(config.playtest && config.playtest.remote === true)) {
    if (local) local.server.close();
    throw new Error('the play tester plays only a copy on this machine (localhost), never ' + u.host + ': set playtest: { remote: true } in the config only for a test server you own');
  }
  const pw = await loadPlaywright();
  const chromium = pw.chromium || (pw.default && pw.default.chromium);
  let browser;
  try { browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}); }
  catch (err) { if (local) local.server.close(); throw err; }
  return {
    base: u.origin + (u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '')), origin: u.origin, browser, config,
    async close() { try { await browser.close(); } finally { if (local) local.server.close(); } },
  };
}

// ---- a small PNG reader, for the picture hash (Chromium's screenshots: 8-bit RGB or RGBA, not interlaced)
// ------------

// Decode the screenshot into pixel data.
export function decodePng(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  let off = 8, w = 0, h = 0, depth = 0, type = 0, laced = 0;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const kind = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (kind === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; type = data[9]; laced = data[12]; }
    else if (kind === 'IDAT') idat.push(data);
    else if (kind === 'IEND') break;
    off += 12 + len;
  }
  if (depth !== 8 || laced !== 0 || (type !== 2 && type !== 6) || !w || !h) return null;
  const bpp = type === 6 ? 4 : 3, stride = w * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev ? prev[x] : 0, c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[x] = v & 255;
    }
  }
  return { w, h, bpp, data: out };
}

/** A 64-bit average hash (16 hex) of a decoded picture: each of 8 x 8 blocks lighter or darker than the whole. */
export function pictureHash(img) {
  if (!img) return '';
  const cells = new Array(64).fill(0), counts = new Array(64).fill(0);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    const i = (y * img.w + x) * img.bpp;
    const g = 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
    const k = Math.min(7, Math.floor((y * 8) / img.h)) * 8 + Math.min(7, Math.floor((x * 8) / img.w));
    cells[k] += g; counts[k]++;
  }
  const avg = cells.map((v, k) => (counts[k] ? v / counts[k] : 0));
  const mean = avg.reduce((t, v) => t + v, 0) / 64;
  let hex = '';
  for (let k = 0; k < 64; k += 4) hex += (((avg[k] > mean) << 3) | ((avg[k + 1] > mean) << 2) | ((avg[k + 2] > mean) << 1) | (avg[k + 3] > mean)).toString(16);
  return hex;
}

/** How many of the 64 bits two picture hashes differ in (64 when either is missing). */
export function pictureDistance(a, b) {
  if (!a || !b || a.length !== b.length) return 64;
  let n = 0;
  for (let i = 0; i < a.length; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } }
  return n;
}

// ---- what the page is showing
// ------------------------------------------------------------------------------------------

/** Read in the page: the controls a player could press now, the headings, the big canvas, the open dialogs. */
const LOOK = `(() => {
  const R = window.__playtest || (window.__playtest = { els: [] });
  R.els = [];
  const vw = innerWidth, vh = innerHeight;
  const shown = (el) => { if (!el.getClientRects().length || el.closest('[hidden], [inert], [aria-hidden="true"]')) return false; const cs = getComputedStyle(el); return !(cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0 || cs.pointerEvents === 'none'); };
  const words = (s) => String(s || '').replace(/\\s+/g, ' ').trim();
  const name = (el) => words(el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.getAttribute('alt') || el.value || el.id).slice(0, 60);
  const controls = [];
  for (const el of document.querySelectorAll('button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="link"], summary, select, input[type="checkbox"], input[type="radio"], input[type="button"], input[type="submit"]')) {
    if (controls.length >= 150 || !shown(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const state = ['aria-pressed', 'aria-checked', 'aria-expanded', 'aria-selected', 'aria-current'].map((a) => el.getAttribute(a) || '-').join('') + (el.checked ? 'c' : '');
    controls.push({ id: R.els.push(el) - 1, kind: el.tagName.toLowerCase() + (el.type && el.tagName === 'INPUT' ? ':' + el.type : ''), label: name(el), href: el.tagName === 'A' ? el.href : '', target: el.getAttribute('target') || '', state,
      x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), onScreen: r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw });
  }
  const heads = [...document.querySelectorAll('h1, h2, h3, [role="heading"], legend')].filter(shown).map((h) => words(h.textContent).slice(0, 60)).filter(Boolean).slice(0, 12);
  let canvas = null;
  for (const c of document.querySelectorAll('canvas')) {
    if (!shown(c)) continue;
    const r = c.getBoundingClientRect();
    const area = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    if (!canvas || area > canvas.area) canvas = { x: Math.round(Math.max(0, r.left)), y: Math.round(Math.max(0, r.top)), w: Math.round(Math.min(r.right, vw) - Math.max(r.left, 0)), h: Math.round(Math.min(r.bottom, vh) - Math.max(r.top, 0)), area };
  }
  const dialogs = [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]')].filter(shown).map((d) => words(d.getAttribute('aria-label') || (d.querySelector('h1, h2, h3') || {}).textContent || '').slice(0, 60));
  return JSON.stringify({ path: location.pathname, hash: location.hash, title: document.title.slice(0, 80), heads, controls, canvas: canvas && canvas.area >= 0.25 * vw * vh ? canvas : null, dialogs, vw, vh });
})()`;

/** How many slides and fades that end within 3 s are under way (a glow that loops for ever does not hold a run up). */
const MOVING = `(() => { try { let n = 0; for (const a of document.getAnimations()) { if (a.playState !== 'running' || !a.effect) continue; const t = a.effect.getComputedTiming(); const left = t.endTime - (a.currentTime || 0); if (Number.isFinite(left) && left > 0 && left < 3000) n++; } return n; } catch (err) { return 0; } })()`;

/** The screen's words as one key: digits folded (a counter ticking is the same screen), then hashed short. */
export function screenKey(look) {
  if (!look) return 'none';
  const fold = (s) => String(s).toLowerCase().replace(/\d+/g, '#');
  const parts = [look.path, look.hash.replace(/\d+/g, '#'), ...look.heads.map(fold), ...look.dialogs.map(fold), ...look.controls.filter((c) => c.onScreen).map((c) => fold(c.label) + ':' + c.state).sort()];
  return crypto.createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 12);
}

// Keyboard inputs available to the test driver.
const KEYS = new Set(['Enter', 'Escape', 'Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/**
 * Opens one page as one device of the walk, in a fresh browser context. variant: an entry of the config's variants
 * (its setup(page, { device, base }) signs in a TEST account, never a real one). shots: the folder for its pictures.
 */
export async function openGame(site, { path: pagePath = '/', device, variant = { name: 'guest' }, shots = null, maxShots = 24 }) {
  const d = typeof device === 'string' ? deviceOf(device) : device;
  if (!d) throw new Error('no device ' + JSON.stringify(device) + ' in harness/adaptive/devices.json');
  if (!/^\/[A-Za-z0-9._\/?=&%-]*$/.test(String(pagePath || ''))) throw new Error('not a page of this site: ' + JSON.stringify(pagePath));
  const { browser, origin, config } = site;
  const mobile = !!d.touch && d.agent !== 'desktop';
  const allow = config.allowHosts || [];
  const own = new URL(origin).host;
  const context = await browser.newContext({ viewport: { width: d.w, height: d.h }, hasTouch: !!d.touch, isMobile: mobile, userAgent: MATRIX.agents[d.agent] || MATRIX.agents.desktop, ignoreHTTPSErrors: !!config.ignoreHTTPSErrors });
  const problems = [];
  const seen = new Set();
  const t0 = Date.now();
  const problem = (kind, what, detail) => {
    const k = kind + '|' + what;
    if (seen.has(k) || problems.length >= MAX_PROBLEMS) return;
    seen.add(k);
    problems.push({ kind, what: clip(what, 240), detail: detail ? clip(detail, 240) : null, t: Math.round((Date.now() - t0) / 100) / 10 });
  };
  const short = (u) => { try { const x = new URL(u); return x.origin === origin ? x.pathname : x.host + x.pathname; } catch (err) { return clip(u, 120); } };
  await context.route('**/*', (route) => {
    let u;
    try { u = new URL(route.request().url()); } catch (err) { return route.abort(); }
    if (/^(data|blob):/.test(u.protocol) || u.host === own || allow.some((h) => u.host === h || u.host.endsWith('.' + h))) return route.continue();
    problem('the page asked another site', u.host, 'refused by the play tester: a test sends nothing out');
    return route.abort('blockedbyclient');
  });
  let page = null;
  context.on('page', (p) => { if (page && p !== page) { problem('a new window opened', short(p.url() || 'about:blank'), 'closed by the play tester'); p.close().catch(() => {}); } });
  page = await context.newPage();
  let inflight = 0, lastNet = Date.now(), shotCount = 0;
  page.on('request', () => { inflight++; lastNet = Date.now(); });
  const doneReq = () => { inflight = Math.max(0, inflight - 1); lastNet = Date.now(); };
  page.on('requestfinished', doneReq);
  page.on('requestfailed', (r) => { doneReq(); const f = r.failure(); if (f && !/BLOCKED_BY_CLIENT|ERR_ABORTED/.test(f.errorText) && short(r.url()).startsWith('/')) problem('a file did not load', short(r.url()), f.errorText); });
  page.on('response', (r) => { const s = r.status(); if (s >= 400 && r.url().startsWith(origin)) problem(s >= 500 ? 'the server failed' : 'a file did not load', short(r.url()), 'answered ' + s); });
  page.on('pageerror', (e) => problem('a script error', String((e && e.message) || e).split('\n')[0], null));
  page.on('dialog', (dlg) => { problem('the page opened a browser dialog', dlg.type() + ': ' + dlg.message(), null); (dlg.type() === 'alert' ? dlg.accept() : dlg.dismiss()).catch(() => {}); });
  const cdp = await context.newCDPSession(page);
  const z = { top: 0, topMax: 0, left: 0, leftMax: 0, bottom: 0, bottomMax: 0, right: 0, rightMax: 0 };
  for (const k of ['top', 'left', 'bottom', 'right']) if (d.insets && d.insets[k]) { z[k] = d.insets[k]; z[k + 'Max'] = d.insets[k]; }
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: z }).catch(() => {});

  // Run the requested evaluation in the game page.
  async function evaluate(expression) { return page.evaluate(expression); }
  // Wait for the game to finish updating.
  async function settle(maxMs = 4000, quiet = 400) {
    let still = 0;
    for (const end = Date.now() + maxMs; Date.now() < end; await sleep(50)) {
      if (!(inflight === 0 && Date.now() - lastNet >= quiet)) { still = 0; continue; }
      const moving = await page.evaluate(MOVING).catch(() => 0);
      if (moving) { still = 0; continue; }
      if (!still) still = Date.now();
      else if (Date.now() - still >= 150) return true;
    }
    return false;
  }
  // Send a tap at the chosen screen position.
  async function tap(x, y) {
    x = Math.max(0, Math.min(d.w - 1, x)); y = Math.max(0, Math.min(d.h - 1, y));
    if (d.touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  }
  const base = site.base;
  const game = {
    device: d, size: { id: d.id, label: d.name }, side: variant.name, path: pagePath, origin, problems,
    get t() { return Math.round((Date.now() - t0) / 100) / 10; },
    get url() { return page.url(); },
    get offSite() { try { return new URL(page.url()).origin !== origin; } catch (err) { return true; } },
    eval: evaluate,
    settle,
    tap,
    async look() { const v = await page.evaluate(LOOK).catch(() => null); return v ? JSON.parse(v) : null; },
    async signature() {
      const look = await game.look();
      let vis = '';
      try { vis = pictureHash(decodePng(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: d.w, height: d.h }, scale: 'css', animations: 'allow' }))); } catch (err) { vis = ''; }
      return { look, dom: screenKey(look), vis };
    },
    async layout() {
      const so = Object.assign({}, config.scan || {}, { touch: !!d.touch, cameraSide: d.camera || null });
      const r = await page.evaluate(`${SCAN}\n;adaptiveScan(${JSON.stringify(so)})`).catch(() => null);
      return r ? { findings: (r.findings || []).slice(0, 40).map((f) => ({ rule: f.rule, severity: f.severity, what: clip(f.what, 160) })) } : null;
    },
    async click(id) {
      if (!Number.isInteger(id) || id < 0) return Result.fail('no such control');
      const v = await page.evaluate(`(() => { const el = window.__playtest && window.__playtest.els[${id}]; if (!el || !el.isConnected) return null; el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); const said = (n) => String((n && (n.getAttribute && n.getAttribute('aria-label') || n.textContent || n.tagName)) || '').replace(/\\s+/g, ' ').trim().slice(0, 40); return JSON.stringify({ x, y, covered: !!hit && hit !== el && !el.contains(hit) && !hit.contains(el), by: said(hit) }); })()`).catch(() => null);
      if (!v) return Result.fail('the control was gone');
      const at = JSON.parse(v);
      await tap(at.x, at.y);
      return Result.ok(at.covered ? 'pressed, but its middle was under ' + at.by : 'pressed', at);
    },
    async press(key) {
      if (!KEYS.has(key)) throw new Error('no key ' + key + ': ' + [...KEYS].join(', '));
      await page.keyboard.press(key === 'Space' ? ' ' : key);
    },
    async type(text) { await page.keyboard.insertText(clip(text, 200)); },
    async goto(to) {
      const u = new URL(to, base + '/');
      if (u.origin !== origin) throw new Error('the play tester opens only pages of its own site');
      await page.goto(u.href, { waitUntil: 'load', timeout: 45000 }).catch((err) => problem('a page did not open', short(u.href), String(err.message || err).split('\n')[0]));
      await settle(15000, 600);
    },
    async shot(name) {
      if (!shots || shotCount >= maxShots) return null;
      let buf = null;
      try { buf = await page.screenshot({ type: 'jpeg', quality: 60 }); } catch (err) { return null; }
      shotCount++;
      const file = String(shotCount).padStart(2, '0') + '-' + (String(name || 'screen').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'screen') + '.jpg';
      fs.writeFileSync(path.join(shots, file), buf, { mode: 0o600 });
      return file;
    },
    async brokenPictures() {
      const v = await page.evaluate(`JSON.stringify([...document.images].filter((i) => i.complete && (i.currentSrc || i.src) && !/^data:/.test(i.currentSrc || i.src) && !(i.naturalWidth > 0)).map((i) => i.currentSrc || i.src).slice(0, 20))`).catch(() => '[]');
      for (const b of JSON.parse(v || '[]')) problem('a broken picture', short(b), 'drawn with nothing in it');
    },
    async close() { await context.close().catch(() => {}); },
  };
  await game.goto(pagePath);
  if (typeof variant.setup === 'function') { await variant.setup(page, { device: d, base }); await settle(8000, 400); }
  return game;
}
