// Flow: Open each configured scene and evaluate its behavior for the selected headset.
// Works with: ./checks.mjs, ./chrome.mjs, ./serve.mjs.
// harness/vr/run.mjs - `node harness/vr/run.mjs`: THE VR CHECKS, played in a stand-in Meta Quest 3 and a stand-in Apple
// Vision Pro (harness/vr/headset.js) in a headless Chrome, against every page harness.vr.json names (a page's
// "headsets"
// can name one). Make it one of your suites: add
// "check:vr": "node harness/vr/run.mjs" to package.json and "check:vr" to harness.config.json's suites.
//
//   node harness/vr/run.mjs                     every page in harness.vr.json
//   node harness/vr/run.mjs --only trigger,pinch   just these checks (the page visits they need)
//   node harness/vr/run.mjs --shots out/vr      also keep a picture of each eye pair (passthrough as a checkerboard)
//   node harness/vr/run.mjs --init              write a starting harness.vr.json (never over one that is there)
//
// harness/vr/checks.mjs lists every check, how hard it is and the rule it comes from; harness/vr/README.md is the
// guide.
// It only ever opens 127.0.0.1: a folder it serves itself ("root") or your own server on the loopback ("base").
// Exit 1 when a must check fails; a should check only warns. A page from a module can call runVr() directly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHECKS, BY_ID, HEADSETS, playedOn, pageConfig } from './checks.mjs';
import { launch } from './chrome.mjs';
import { serve } from './serve.mjs';

// Directory of this module for resolving adjacent files.
const HERE = path.dirname(fileURLToPath(import.meta.url));
// Project directory containing the headset configuration.
export const ROOT = path.dirname(path.dirname(HERE));
// File specifying pages and checks for this run.
export const CONFIG_FILE = 'harness.vr.json';
// Headset simulation injected into the test page.
const HEADSET = fs.readFileSync(path.join(HERE, 'headset.js'), 'utf8');
// each stand-in's user agent, as headset.js gives it
const UA = { quest3: /QUEST3 = \{[\s\S]*?userAgent: '([^']+)'/.exec(HEADSET)[1], visionpro: /VISIONPRO = \{[\s\S]*?userAgent: '([^']+)'/.exec(HEADSET)[1] };
const LOOPBACK = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The busy processes a stress run put beside this suite (rule T-37), 0 in a gate or plain run: frame time is then
// measured,
// not judged. A CI job (GITHUB_ACTIONS) never takes it, whatever its machine's environment holds: the gate always
// judges.
const LOAD = process.env.GITHUB_ACTIONS === 'true' ? 0 : Number(process.env.HARNESS_STRESS_LOAD) || 0;
/** A frame time against its budget (rule T-37): null within it, 'over' over it, 'load' over it under a stress run's
 * load. */
export const frameTimeUnderLoad = (p95, budget, load = LOAD) => (p95 <= budget ? null : load > 0 ? 'load' : 'over');
// Wait until the supplied condition is satisfied.
async function until(fn, ms) { const t0 = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(40); } }
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const pct = (a, p) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const f1 = (n) => (Math.round(n * 10) / 10).toString();
// the middle value: half are at or below it (for an even count, the mean of the two in the middle)
const middle = (a) => { if (!a.length) return 0; const o = a.slice().sort((x, y) => x - y), h = o.length >> 1; return o.length % 2 ? o[h] : (o[h - 1] + o[h]) / 2; };

/** Flashes in the worst second of one eye's series of { t, lum } (WCAG 2.3.1: a flash is a pair of opposing changes of
 * at least a tenth of full brightness, the darker side below 0.8). Measured on the eye's whole picture, a
 * simplification. */
export function worstFlashes(series) {
  const turns = [];
  let lo = null, hi = null, dir = 0;
  for (const s of series) {
    if (lo === null) { lo = hi = s; continue; }
    if (dir >= 0) { if (s.lum > hi.lum) hi = s; if (hi.lum - s.lum >= 0.1 && Math.min(hi.lum, s.lum) < 0.8) { turns.push(s.t); dir = -1; lo = s; } }
    if (dir <= 0) { if (s.lum < lo.lum) lo = s; if (s.lum - lo.lum >= 0.1 && Math.min(lo.lum, s.lum) < 0.8) { turns.push(s.t); dir = 1; hi = s; } }
  }
  let worst = 0;
  for (let i = 0; i < turns.length; i++) { let j = i; while (j < turns.length && turns[j] - turns[i] <= 1000) j++; worst = Math.max(worst, Math.floor((j - i) / 2)); }
  return worst;
}

const shownJs = (sel) => `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return { found: false, shown: false };
  el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
  const shown = !el.closest('[hidden],[inert]') && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05 && r.width > 1 && r.height > 1 && !el.disabled;
  const x = r.left + r.width / 2, y = r.top + r.height / 2, hit = shown ? document.elementFromPoint(x, y) : null;
  const covered = !!(shown && hit && !el.contains(hit));
  const by = covered ? hit.tagName.toLowerCase() + (hit.id ? '#' + hit.id : '') + (typeof hit.className === 'string' && hit.className.trim() ? '.' + hit.className.trim().split(/\s+/).join('.') : '') : '';
  return { found: true, shown, covered, by, x, y }; })()`;

/** Plays every check against every page. opts: { base | root, pages, only, shots, chrome, out }. Resolves the
 * results. */
export async function runVr(opts) {
  const out = opts.out || ((l) => console.log(l));
  const only = opts.only && opts.only.length ? new Set(opts.only) : null;
  if (only) for (const id of only) if (!BY_ID.has(id)) throw new Error('there is no check ' + id + ' (harness/vr/checks.mjs lists them)');
  const pages = (opts.pages || []).map(pageConfig);
  if (!pages.length) throw new Error('no pages to check: list them in ' + CONFIG_FILE + ' (node harness/vr/run.mjs --init writes a start)');
  let server = null, base = opts.base;
  if (base) { base = String(base).replace(/\/+$/, ''); if (!LOOPBACK.test(base)) throw new Error('base must be a server on this machine (127.0.0.1, localhost or [::1]): the VR checks never open another address'); }
  else if (opts.root) { server = await serve(opts.root); base = server.base; }
  else throw new Error('say where the pages are: "root" (a folder to serve) or "base" (your own server on 127.0.0.1)');
  const browser = await launch({ chrome: opts.chrome });
  const results = [];
  try {
    for (const pg of pages) {
      // each page on each headset it names; the checks that need no headset once, with the first
      for (const [k, h] of pg.headsets.entries()) {
        out('\nVR checks: ' + pg.name + ' (' + pg.path + ') on ' + HEADSETS[h] + '\n');
        // a page that stops (a call past its deadline, a step that never came) fails its unreached checks with the
        // reason,
        // and the run goes on to the next page, instead of the whole suite stopping with no word of where (CI-379)
        let res;
        try { res = await checkPage(browser, base, pg, only, opts.shots, h, k === 0); }
        catch (err) {
          const why = 'the page stopped: ' + String(err && err.message || err).split('\n')[0];
          out('  FAIL ' + pg.name + ' on ' + HEADSETS[h] + ': ' + why);
          res = new Map();
          for (const c of CHECKS) if (playedOn(c, h) && !(only && !only.has(c.id)) && !(c.once && k > 0)) res.set(c.id, { status: c.level === 'must' ? 'fail' : 'warn', detail: why });
        }
        for (const c of CHECKS) {
          if ((only && !only.has(c.id)) || !playedOn(c, h) || (c.once && k > 0)) continue;
          const r = res.get(c.id) || { status: 'skip', detail: 'not reached' };
          results.push({ page: pg.name, headset: h, id: c.id, level: c.level, status: r.status, detail: r.detail });
          const word = { ok: '  ok  ', fail: '  FAIL', warn: '  warn', skip: '  skip', load: '  load' }[r.status];
          out(word + ' ' + c.id + ': ' + c.name + (r.detail ? (r.status === 'fail' || r.status === 'warn' || r.status === 'load' ? '\n         ' + r.detail : ' - ' + r.detail) : ''));
        }
      }
    }
  } finally {
    await browser.close();
    if (server) await server.close();
  }
  const count = (s) => results.filter((r) => r.status === s).length;
  const summary = { passed: count('ok'), failed: count('fail'), warned: count('warn'), skipped: count('skip'), underLoad: count('load') };
  out('\n' + summary.passed + ' passed, ' + summary.failed + ' failed, ' + summary.warned + ' warned, ' + summary.skipped + ' skipped' + (summary.underLoad ? ', ' + summary.underLoad + ' frame time(s) measured under load, not judged' : ''));
  return { results, summary };
}

// Exercise a project page in the simulated headset.
async function checkPage(browser, base, pg, only, shots, H, first) {
  const Q = H === 'quest3';
  const res = new Map();
  const put = (id, status, detail) => { if (!res.has(id)) res.set(id, { status, detail: detail || '' }); };
  const ok = (id, d) => put(id, 'ok', d);
  const bad = (id, d) => put(id, BY_ID.get(id).level === 'must' ? 'fail' : 'warn', d);
  const judge = (id, good, okDetail, badDetail) => (good ? ok(id, okDetail) : bad(id, badDetail));
  const skip = (id, d) => put(id, 'skip', d);
  for (const [id, why] of Object.entries(pg.skip)) skip(id, 'skipped in ' + CONFIG_FILE + ': ' + why);
  const want = (...ids) => ids.some((id) => (!only || only.has(id)) && !res.has(id) && playedOn(BY_ID.get(id), H) && (first || !BY_ID.get(id).once));
  // Checks performed during the main visit.
  const MAIN = CHECKS.filter((c) => playedOn(c, H)).map((c) => c.id).filter((id) => !['no-webxr', 'no-headset', 'declined', 'ar-gating'].includes(id));

  const visit = async (headset) => {
    const page = await browser.newPage();
    const cfg = Object.assign({ headset: H }, headset);
    await page.prepare('window.__vrStandInConfig = ' + JSON.stringify(cfg) + ';\n' + HEADSET, UA[cfg.headset] || null);
    await page.goto(base + pg.path);
    if (pg.ready) await until(() => page.eval(pg.ready), 15000);
    // the steps a person takes before Enter VR shows (a Play button, a level picked): real presses, so the page has the
    // person's activation as it would (its sound may start on one), in every visit, the no-headset ones too
    for (const [i, st] of pg.before.entries()) {
      if (st.press) {
        // pressed once a person could: shown, and nothing over it (a fade, a curtain still going)
        const b = await until(async () => { const v = await page.eval(shownJs(st.press)); return v.shown && !v.covered ? v : null; }, 6000) || await page.eval(shownJs(st.press));
        if (!b.shown || b.covered) throw new Error(pg.name + ': before[' + i + '] ' + st.press + (b.shown ? ' stayed covered by ' + b.by : ' never showed'));
        await page.click(b.x, b.y);
      }
      else if (!(await until(() => page.eval(st.until), 15000))) throw new Error(pg.name + ': before[' + i + '] ' + st.until + ' never came true');
    }
    await sleep(pg.settleMs);
    return page;
  };
  const errs = (page, from) => page.errors.slice(from || 0).filter((e) => !pg.ignore.some((re) => re.test(e)));
  const shown = (page, sel, ms) => until(async () => { const v = await page.eval(shownJs(sel)); return v.shown ? v : null; }, ms).then((v) => v || page.eval(shownJs(sel)));
  const kit = (page, call) => page.eval('window.__vrKit.' + call);
  // what the page still holds on the GPU: garbage collected first, as the browser frees what nothing refers to
  const held = async (page) => { await page.send('HeapProfiler.collectGarbage'); await sleep(50); return kit(page, 'gl()'); };
  const frames = (page, n, ms) => page.eval(`new Promise((r) => { const k = window.__vrKit, s = k.frames(), t0 = performance.now();
    (function w() { if (k.frames() >= s + ${n} || k.ended() || performance.now() - t0 > ${ms || 8000}) r(k.frames() - s); else setTimeout(w, 8); })(); })`);
  const draws = async (page, n) => { const st = await kit(page, 'stats(' + Math.max(0, (await kit(page, 'frames()')) - n) + ')'); return mean(st.filter((x) => x.called).map((x) => x.left + x.right)); };
  const probe = (page) => (pg.probe ? page.eval('JSON.stringify(' + pg.probe + ')') : Promise.resolve(null));
  const snap = async (page, name) => {
    if (!shots) return;
    const url = await kit(page, 'snapshot()');
    if (!url) return;
    fs.mkdirSync(shots, { recursive: true });
    fs.writeFileSync(path.join(shots, pg.name.replace(/[^A-Za-z0-9._-]+/g, '-') + '-' + name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  };
  const enterAndWait = async (page, sel) => {
    const b = await shown(page, sel, 6000);
    if (!b.shown) return { b, session: null };
    await page.click(b.x, b.y);
    const session = await until(() => kit(page, 'session()'), 5000);
    return { b, session };
  };

  // ---- no WebXR, and WebXR with no headset ----------------------------------------------------------------------
  for (const [id, headset, said] of [['no-webxr', 'none', 'no navigator.xr'], ['no-headset', 'no-headset', 'navigator.xr with no headset']]) {
    if (!want(id)) continue;
    const page = await visit({ headset });
    try {
      const v = await page.eval(shownJs(pg.enter));
      const ar = pg.enterAr ? await page.eval(shownJs(pg.enterAr)) : { shown: false };
      const e = errs(page);
      judge(id, !v.shown && !ar.shown && !e.length, said + ': no Enter VR, no error', v.shown || ar.shown ? 'Enter ' + (v.shown ? 'VR' : 'passthrough') + ' shows with ' + said : 'the page threw with ' + said + ': ' + e.slice(0, 2).join(' | '));
    } finally { await page.close(); }
  }

  // ---- the main visit: a Quest 3 with controllers, or a Vision Pro with nothing in hand until a pinch ---------------
  let usesAr = !!pg.enterAr, mainMode = null;
  if (want(...MAIN)) {
    const page = await visit({});
    try { await mainVisit(page); } finally { await page.close(); }
  }
  // Run the primary visit for the chosen headset.
  async function mainVisit(page) {
    // what this visit could not reach; passthrough from its own control is tried on its own visit
    const rest = (why) => { for (const id of MAIN) if (!(id === 'see-through' && pg.enterAr)) skip(id, why); };
    const b = await shown(page, pg.enter, 6000);
    const asked = (await kit(page, 'log()')).asked;
    if (asked.some((a) => a.mode === 'immersive-ar')) usesAr = true;
    if (!b.shown) { bad('offers-vr', 'Enter VR (' + pg.enter + ') never showed ' + (b.found ? 'though it is in the page' : 'and is not in the page')); rest('Enter VR never showed'); return; }
    judge('offers-vr', !b.covered, 'it shows' + (asked.length ? ' (the page asked about ' + [...new Set(asked.map((a) => a.mode))].join(', ') + ')' : ''), 'Enter VR shows, but another element (' + b.by + ') covers its middle, so a press lands on that');
    const early = (await kit(page, 'log()')).requests;
    const e0 = page.errors.length;
    const tPress = await page.eval('performance.now()');
    await page.click(b.x, b.y);
    const session = await until(() => kit(page, 'session()'), 5000);
    const L = await kit(page, 'log()');
    const atPress = L.requests.slice(early.length);
    const noGesture = L.requests.filter((r) => r.mode !== 'inline' && r.activation === false);
    judge('press-only', !early.some((r) => r.mode !== 'inline') && !noGesture.length, 'asked ' + atPress.length + ' time' + (atPress.length === 1 ? '' : 's') + ', from the press',
      early.some((r) => r.mode !== 'inline') ? 'it asked for ' + early.filter((r) => r.mode !== 'inline').map((r) => r.mode).join(', ') + ' before anyone pressed (' + early.map((r) => r.result).join('; ') + ')' : 'it asked with no press behind it: ' + noGesture.map((r) => r.result).join('; '));
    const req = atPress.find((r) => r.result === 'ok') || atPress[atPress.length - 1];
    if (!session) {
      bad('features', req ? 'the session did not start: ' + req.result + ' (required: ' + (req.required.join(', ') || 'none') + ')' : 'the press asked for no session');
      rest('no session started'); return;
    }
    mainMode = session.mode;
    if (session.mode === 'immersive-ar') usesAr = true;
    ok('features', session.mode + '; required ' + (req.required.join(', ') || 'none') + '; given ' + session.enabled.join(', '));
    // the first picture
    const first = await until(async () => (await kit(page, 'stats(0)')).find((x) => x.left + x.right > 0), 10000);
    if (!first) { bad('first-frame', 'nothing was drawn in 10 seconds'); rest('nothing was drawn'); return; }
    judge('first-frame', first.t - tPress <= 4000, f1((first.t - tPress) / 1000) + ' s after the press', 'the first picture came ' + f1((first.t - tPress) / 1000) + ' s after the press (VRC.Quest.Performance.3 allows 4)');
    // two seconds of frames: both eyes, the layer only in frames, the work in each frame, flashes, passthrough
    await kit(page, 'sampling(true)');
    const n0 = await kit(page, 'frames()');
    await frames(page, 120, 15000);
    const win = (await kit(page, 'stats(' + n0 + ')')).filter((x) => x.called);
    const rate = (await kit(page, 'session()')).frameRate;
    const both = win.filter((x) => x.left > 0 && x.right > 0).length;
    judge('both-eyes', win.length >= 30 && both === win.length, both + ' of ' + win.length + ' frames', win.length < 30 ? 'only ' + win.length + ' frames came in two seconds' : 'only ' + both + ' of ' + win.length + ' frames drew both eyes (left ' + win.filter((x) => x.left > 0).length + ', right ' + win.filter((x) => x.right > 0).length + ')');
    const outside = await kit(page, 'outside()');
    judge('in-frame', outside === 0, 'every draw into the layer was inside a frame', outside + ' draws went into the headset\'s layer outside the session\'s frames (drawn from window.requestAnimationFrame?)');
    const work = win.map((x) => x.work), budget = pg.budget.frameMs || 1000 / rate;
    const dc = mean(win.map((x) => x.left + x.right)), tris = mean(win.map((x) => x.tris));
    const over = [];
    // UNDER A STRESS RUN'S LOAD THE FRAME TIME IS MEASURED, NOT JUDGED (rule T-37): beside busy processes it reads the
    // machine, not the page (one VR page: 3.5 ms of an 11.1 ms budget quiet, 7.8 to 21.7 ms under half load on the same
    // tree). A run that started busy processes beside the suite says how many in HARNESS_STRESS_LOAD; then a frame time
    // over budget is recorded as 'load', and the quiet pass of the same tree is where it must pass. Draw calls and
    // triangles do not move with load and are judged as always. A gate run never sets it.
    const slow = frameTimeUnderLoad(pct(work, 0.95), budget, LOAD);
    if (slow === 'over') over.push('95% of frames took up to ' + f1(pct(work, 0.95)) + ' ms of work, over ' + f1(budget) + ' ms (' + rate + ' Hz)');
    if (pg.budget.drawCalls && dc > pg.budget.drawCalls) over.push(f1(dc) + ' draw calls a frame, over the budget of ' + pg.budget.drawCalls);
    if (pg.budget.triangles && tris > pg.budget.triangles) over.push(Math.round(tris) + ' triangles a frame, over the budget of ' + pg.budget.triangles);
    if (slow === 'load' && !over.length) put('frame-time', 'load', 'under load (' + LOAD + ' busy processes beside it) 95% of frames took up to ' + f1(pct(work, 0.95)) + ' ms of work, over ' + f1(budget) + ' ms (' + rate + ' Hz): measured, not judged; it must pass on the quiet run of this tree');
    judge('frame-time', !over.length, 'work ' + f1(pct(work, 0.5)) + ' ms typical, ' + f1(pct(work, 0.95)) + ' ms at 95% (budget ' + f1(budget) + ' ms at ' + rate + ' Hz); ' + f1(dc) + ' draws, ' + Math.round(tris) + ' triangles a frame', over.join('; '));
    const flashes = Math.max(...[0, 1].map((e) => worstFlashes(win.filter((x) => x.lum).map((x) => ({ t: x.t, lum: x.lum[e] })))));
    judge('flashes', flashes <= 3, 'at most ' + flashes + ' in any second', flashes + ' flashes in one second (WCAG 2.3.1 allows 3)');
    if (session.mode === 'immersive-ar') {
      const blend = (await kit(page, 'session()')).blend, clear = [0, 1].map((e) => mean(win.filter((x) => x.clear).map((x) => x.clear[e])));
      judge('see-through', blend === 'alpha-blend' && Math.min(...clear) >= pg.expect.minClear, 'the room shows through ' + Math.round(Math.min(...clear) * 100) + '% of the view', 'only ' + Math.round(Math.min(...clear) * 100) + '% of the view lets the room through (at least ' + Math.round(pg.expect.minClear * 100) + '% expected): the page paints over passthrough');
    }
    // the window is read; from here a picture is read back only when keep() asks for one (CI-250)
    await kit(page, 'sampling(false)');
    await snap(page, session.mode === 'immersive-ar' ? 'passthrough' : 'vr');
    // its sound, once in
    const sounds = await until(async () => { const s = await kit(page, 'sound()'); return s.audible ? s : null; }, pg.expect.sound ? 3000 : 600) || await kit(page, 'sound()');
    const soundy = pg.expect.sound || sounds.contexts.length > 0 || sounds.media.length > 0;
    const waiting = sounds.contexts.filter((c) => c.state === 'suspended').length;
    if (!soundy) skip('sound-starts', 'no sound here (set expect.sound when the page should make some)');
    // a page that only makes sound on events (a tap, a catch) is quiet now, and that is fine: then only a context still
    // held for a press counts, as an effect played through it later would be silent
    else judge('sound-starts', (sounds.audible || !pg.expect.sound) && !waiting, sounds.audible ? 'playing, loudest ' + sounds.loudest.toFixed(3) : 'nothing held for a press (quiet now; expect.sound waits for sound)', waiting ? waiting + ' AudioContext' + (waiting > 1 ? 's are' : ' is') + ' still waiting for a press (made before it and never resumed)' : 'no sound plays in VR');
    // the head
    await kit(page, 'keep("a")'); await frames(page, 8); await kit(page, 'keep("b")');
    await kit(page, 'head({ yaw: 15 })'); await frames(page, 8); await kit(page, 'keep("c")');
    await kit(page, 'head({ yaw: 0 })'); await frames(page, 8); await kit(page, 'keep("d")');
    await kit(page, 'head({ x: 0.1 })'); await frames(page, 8); await kit(page, 'keep("e")');
    await kit(page, 'head({ x: 0 })'); await frames(page, 8); await kit(page, 'keep("t0")');
    await kit(page, 'head({ pitch: 10 })'); await frames(page, 8); await kit(page, 'keep("t1")');
    await kit(page, 'head({ pitch: 0 })'); await frames(page, 6);
    const still = await kit(page, 'diff("a", "b")'), turn = await kit(page, 'diff("b", "c")'), move = await kit(page, 'diff("d", "e")'), tilt = await kit(page, 'diff("t0", "t1")');
    if (!still) { bad('head-tracking', 'no picture could be read back'); skip('head-locked', 'no picture'); }
    else {
      const top = (d) => Math.max(d.left.diff, d.right.diff);
      const drawn = Math.max(still.left.drawn, still.right.drawn);
      const turned = top(turn) > 3 * top(still) + 0.002, moved = top(move) > 2 * top(still) + 0.001;
      judge('head-tracking', drawn > 0.005 && turned && moved, 'turning 15 degrees changed ' + (top(turn) * 100).toFixed(1) + '% and moving 10 cm ' + (top(move) * 100).toFixed(1) + '% (still: ' + (top(still) * 100).toFixed(1) + '%)',
        drawn <= 0.005 ? 'almost nothing is drawn, so nothing can follow the head' : (!turned ? 'turning the head 15 degrees barely changed the picture (' + (top(turn) * 100).toFixed(2) + '%)' : 'moving the head 10 cm barely changed the picture (' + (top(move) * 100).toFixed(2) + '%)') + ': is the view taken from the headset\'s pose?');
      // fixed to the face: detail that sat still in the same place when the head turned, when it moved and when it
      // tipped
      // (one or two alone can be fooled by a repeating pattern, such as a floor's squares, landing on itself: on the
      // Vision Pro's wider view the sample's own floor did, 17% for turn and move alone)
      const locked = ['left', 'right'].map((eye) => { let detail = 0, both = 0; for (let i = 0; i < turn[eye].map.length; i++) { if (turn[eye].map[i] === '.') continue; detail++; if (turn[eye].map[i] === 's' && move[eye].map[i] === 's' && tilt[eye].map[i] === 's') both++; } return { detail, share: detail ? both / detail : 0 }; });
      const worst = locked[0].share >= locked[1].share ? locked[0] : locked[1];
      judge('head-locked', !(worst.detail >= 12 && worst.share > 0.15), Math.round(worst.share * 100) + '% of the detail stayed put', Math.round(worst.share * 100) + '% of what is drawn stayed fixed to the face as the head turned, moved and tipped (a head-locked menu or text?)');
    }
    // the eyes agree: the head turned round, leant in and crouched, each pose held, and one picture of each compared
    // eye against eye; a near plane that cuts what the head came close to, or culling made for one eye, shows in one
    // alone
    if (want('eyes-agree')) {
      const home = await kit(page, 'head({})');
      const [hx, hy, hz] = home.p;
      const poses = [['turned right', { yaw: -90 }], ['turned round', { yaw: 180 }], ['turned left', { yaw: 90 }],
        ['leant in', { x: hx, y: hy - 0.1, z: hz - 0.35, pitch: -20 }], ['crouched', { x: hx, y: hy - 0.5, z: hz, pitch: -15 }]];
      let worst = null;
      for (const [say, p] of poses) {
        await kit(page, 'head(' + JSON.stringify(p) + ')'); await frames(page, 8); await kit(page, 'keep("ea")');
        const r = await kit(page, 'eyesAgree("ea")');
        if (r && r.blank) { worst = { blank: true }; break; }
        if (r && (!worst || r.share > worst.share)) worst = Object.assign({ say }, r);
      }
      await kit(page, 'head(' + JSON.stringify({ x: hx, y: hy, z: hz, yaw: 0, pitch: 0 }) + ')'); await frames(page, 6);
      if (!worst) skip('eyes-agree', 'no picture could be read back');
      else if (worst.blank) skip('eyes-agree', 'an eye drew nothing (both-eyes judges that)');
      else judge('eyes-agree', !(worst.cells >= 12 && worst.share > 0.04), 'at worst (' + worst.say + ') ' + (worst.share * 100).toFixed(1) + '% of the view differs between the eyes',
        (worst.share * 100).toFixed(1) + '% of the view ' + worst.say + ' is in one eye and not the other (a near plane cutting something close, or culling for one eye?)');
    }
    const selectHeard = (l) => !!(l.listens.select || l.listens.selectstart || l.listens.selectend);
    if (!Q) {
      // the Vision Pro: nothing in hand until a pinch, which is a select from a transient pointer along the gaze. A
      // look
      // and a pinch from each hand, with the gaze alone and then with the two tracked hands too (given only when the
      // page asked for hand-tracking); no input has a gamepad, so a page that reads one gets nothing, or throws
      const e = page.errors.length, changed = [];
      for (const inp of ['gaze', 'gaze-hands']) {
        await kit(page, 'input("' + inp + '")'); await frames(page, 10);
        for (const hand of ['left', 'right']) { const p0 = await probe(page); await kit(page, `press("${hand}", "pinch", 4)`); await frames(page, 10); const p1 = await probe(page); changed.push({ inp, hand, ok: pg.probe ? p0 !== p1 : true }); }
      }
      await kit(page, 'input("gaze")'); await frames(page, 6);
      const l = await kit(page, 'log()'), pe = errs(page, e), missed = changed.filter((c) => !c.ok);
      const tracked = (await kit(page, 'session()')).enabled.includes('hand-tracking');
      if (!selectHeard(l)) bad('look-pinch', 'the page never listens for select: on a Vision Pro a pinch is a select from a transient pointer, and no input has a gamepad to read');
      else judge('look-pinch', !pe.length && !missed.length, 'both hands, ' + (tracked ? 'with the hands tracked and without' : 'by gaze (the page asked for no hand tracking)') + (pg.probe ? ', the probe moved each time' : ''),
        pe.length ? 'a pinch threw: ' + pe[0] : 'a pinch did nothing: ' + missed.map((c) => c.hand + (c.inp === 'gaze-hands' ? ' with the hands tracked' : ' by gaze')).join(', ') + ' (the probe stayed the same)');
    } else {
      // the controllers
      const arDraws = (k) => (mainMode === 'immersive-ar' ? '; in passthrough the person sees their own, so if the page draws none on purpose set expect.' + k + ' to false' : '');
      // with nothing in hand, then with the input, until two such pairs agree (three at most): in a lively scene
      // (things
      // coming and going) the count moves meanwhile, so one pair alone could say either. The middle counts are the
      // ones said
      const pairs = async (inp) => {
        const n0 = [], w = [];
        const yes = () => w.filter((x, k) => x > n0[k]).length;
        while (n0.length < 3 && yes() < 2 && n0.length - yes() < 2) {
          await kit(page, 'input("none")'); await frames(page, 12); n0.push(await draws(page, 8));
          await kit(page, 'input("' + inp + '")'); await frames(page, 12); w.push(await draws(page, 8));
        }
        return { none: middle(n0), with: middle(w), more: yes() >= 2 };
      };
      // and does the picture follow them: with the input in hand and the head still, the hands are moved up and aside
      // and back. A page that draws at the hands changes where they went more than the scene changes on its own in
      // the same frames; a page that swaps its own things as the input comes (a dock shown only with nothing in hand)
      // can hide what it draws from a count but still show a change between the input frames.
      const follows = async (inp) => {
        await kit(page, 'input("' + inp + '")'); await frames(page, 12);
        const got = [];
        for (let k = 0; k < 3 && got.filter((x) => x.yes).length < 2 && got.filter((x) => !x.yes).length < 2; k++) {
          await kit(page, 'keep("fa")'); await frames(page, 6); await kit(page, 'keep("fb")');
          await kit(page, 'reach(0.12, 0.15, 0)'); await frames(page, 6); await kit(page, 'keep("fc")');
          await kit(page, 'reach(0, 0, 0)'); await frames(page, 6); await kit(page, 'keep("fd")');
          const d = async (a, b) => { const x = await kit(page, 'diff("' + a + '", "' + b + '")'); return x ? Math.max(x.left.diff, x.right.diff) : 0; };
          const still = await d('fa', 'fb'), went = await d('fb', 'fc'), back = await d('fc', 'fd');
          got.push({ still, went, back, yes: Math.min(went, back) > 2 * still + 0.0015 });
        }
        return { yes: got.filter((x) => x.yes).length >= 2, got };
      };
      const eIn = page.errors.length;
      const P1 = await pairs('controllers'), none = P1.none, withPads = P1.with;
      const F1 = P1.more ? null : await follows('controllers');
      if (!pg.expect.drawsControllers) skip('controllers', 'the project says it draws no controllers (expect.drawsControllers)');
      else judge('controllers', (P1.more || (F1 && F1.yes)) && !errs(page, eIn).length, P1.more ? f1(withPads - none) + ' more draws a frame with both in hand' : 'the picture follows the hands as they move (as many draws with as without: the page swaps its own things as they come)', errs(page, eIn).length ? 'the page threw as they arrived: ' + errs(page, eIn)[0] : 'nothing more is drawn with the controllers in hand (' + f1(none) + ' draws without, ' + f1(withPads) + ' with), and the picture does not follow them as they move' + arDraws('drawsControllers'));
      await snap(page, 'controllers');
      const pressBoth = async (button, id) => {
        const e = page.errors.length, changed = [];
        for (const hand of ['left', 'right']) { const p0 = await probe(page); await kit(page, `press("${hand}", "${button}", 4)`); await frames(page, 10); const p1 = await probe(page); changed.push(pg.probe ? p0 !== p1 : true); }
        return { e: errs(page, e), changed, l: await kit(page, 'log()') };
      };
      let t = await pressBoth('trigger', 'trigger');
      if (!selectHeard(t.l) && !t.l.reads.trigger) bad('trigger', 'the page never listens for select and never reads the trigger');
      else judge('trigger', !t.e.length && t.changed.every(Boolean), 'both hands' + (pg.probe ? ', the probe moved each time' : ''), t.e.length ? 'a press threw: ' + t.e[0] : 'the ' + ['left', 'right'].filter((h, i) => !t.changed[i]).join(' and ') + ' trigger did nothing (the probe stayed the same)');
      t = await pressBoth('squeeze', 'grip');
      judge('grip', !!(t.l.listens.squeeze || t.l.listens.squeezestart || t.l.listens.squeezeend || t.l.reads.squeeze) && !t.e.length, 'heard', t.e.length ? 'a squeeze threw: ' + t.e[0] : 'the page never listens for squeeze and never reads the grip');
      // the thumbstick
      if (pg.expect.snapTurn === false) skip('snap-turn', 'the project says the view does not turn by stick (expect.snapTurn)');
      else if (mainMode === 'immersive-ar' && pg.expect.snapTurn !== true) skip('snap-turn', 'a passthrough session: the room itself is the view, so a stick turn would swing the page\'s things against the real room (the kit\'s call; expect.snapTurn true checks it anyway)');
      else {
        await kit(page, 'keep("f")'); await frames(page, 6); await kit(page, 'keep("g")');
        await kit(page, 'stick("right", 1, 0, 12)'); await frames(page, 24); await kit(page, 'keep("h")');
        await kit(page, 'stick("right", -1, 0, 12)'); await frames(page, 24);
        const s0 = await kit(page, 'diff("f", "g")'), s1 = await kit(page, 'diff("g", "h")');
        const top = (d) => (d ? Math.max(d.left.diff, d.right.diff) : 0);
        judge('snap-turn', top(s1) > 3 * top(s0) + 0.002, 'pushing it right turned the view', 'pushing the right thumbstick did not turn the view' + ((await kit(page, 'log()')).reads.axes ? '' : ' (the page never reads the sticks)'));
      }
      const hp = (await kit(page, 'log()')).haptics, badHp = hp.filter((h) => !h.ok);
      judge('haptics', !badHp.length, hp.length ? hp.length + ' buzzes, all well formed' : 'sends none', badHp.length + ' buzzes out of shape: ' + badHp.slice(0, 3).map((h) => 'pulse(' + h.intensity + ', ' + h.duration + ')').join(', '));
      // hands: each count is set against ones with nothing in hand taken between, as a press may change the scene
      const eHands = page.errors.length;
      const P2 = await pairs('hands'), noneH = P2.none, withHands = P2.with;
      const F2 = P2.more ? null : await follows('hands');
      await snap(page, 'hands');
      t = await pressBoth('pinch', 'pinch');
      if (!selectHeard(t.l) && !t.l.reads.pinch) bad('pinch', 'the page never listens for select, so a pinch does nothing');
      else judge('pinch', !t.e.length && t.changed.every(Boolean), 'both hands' + (pg.probe ? ', the probe moved each time' : ''), t.e.length ? 'a pinch threw: ' + t.e[0] : 'a ' + ['left', 'right'].filter((h, i) => !t.changed[i]).join(' and ') + ' pinch did nothing (the probe stayed the same)');
      const P3 = await pairs('controllers');
      // the controllers must come back only if they were drawn at first
      const drawnFirst = P1.more || !!(F1 && F1.yes);
      const back3 = !drawnFirst || P3.more || (!P1.more && (await follows('controllers')).yes);
      if (!pg.expect.drawsHands) skip('hands', 'the project says it draws no hands (expect.drawsHands)');
      else {
        const he = errs(page, eHands);
        const H2 = P2.more || (F2 && F2.yes);
        judge('hands', H2 && back3 && !he.length, (P2.more ? f1(withHands - noneH) + ' more draws a frame with hands' : 'the picture follows the hands as they move') + ', and the controllers came back',
          he.length ? 'the switch threw: ' + he[0] : !H2 ? 'nothing more is drawn with hands, and the picture does not follow them (' + f1(noneH) + ' draws without, ' + f1(withHands) + ' with)' + arDraws('drawsHands') : 'the controllers were not drawn again after the hands');
      }
      // the system menu, opened with the controllers in hand and then with the hands: the poses stop, and whatever the
      // page drew at them must go. With the menu still open the input is put down, and the frames just before and just
      // after are set side by side: what the page left at the hands goes with them, while the scene and any pause panel
      // stay in both. An opening counts only when the scene held still through both (every frame alike on each side, as
      // things coming and going in a lively scene say nothing of the hands), until two such agree, five openings at
      // most;
      // when the scene never holds still twice alike, most openings decide, each read at the frames nearest the switch
      const eFocus = page.errors.length;
      const frameDraws = async (from) => (await kit(page, 'stats(' + from + ')')).filter((x) => x.called).map((x) => x.left + x.right);
      const flat = (a) => a.length > 0 && Math.max(...a) === Math.min(...a);
      const opening = async (inp) => {
        await kit(page, 'input("' + inp + '")'); await frames(page, 12);
        await kit(page, 'visibility("visible-blurred")'); await frames(page, 4);
        let from = await kit(page, 'frames()'); await frames(page, 9); const held = await frameDraws(from);
        await kit(page, 'input("none")'); await frames(page, 4);
        from = await kit(page, 'frames()'); await frames(page, 9); const put = await frameDraws(from);
        await kit(page, 'press("right", "trigger", 3)'); await frames(page, 6);
        await kit(page, 'visibility("visible")'); await frames(page, 8);
        const still = flat(held) && flat(put);
        return { drew: held.length >= 6 && put.length >= 6 && Math.min(...held, ...put) > 0, d: middle(held), still,
          more: still ? held[0] - put[0] : middle(held.slice(-5)) - middle(put.slice(0, 5)) };
      };
      const leftAt = async (inp) => {
        const got = [];
        while (got.length < 5) {
          got.push(await opening(inp));
          const still = got.filter((o) => o.still), yes = still.filter((o) => o.more > 0);
          if (yes.length >= 2) return { left: true, more: middle(yes.map((o) => o.more)), got };
          if (still.length - yes.length >= 2) return { left: false, got };
        }
        const yes = got.filter((o) => o.more >= 2);
        return { left: yes.length > got.length / 2, more: yes.length ? middle(yes.map((o) => o.more)) : 0, got, lively: true };
      };
      const FP = await leftAt('controllers'), FH = await leftAt('hands');
      await kit(page, 'input("controllers")'); await frames(page, 12);
      const tries = FP.got.length + FH.got.length, lively = FP.lively || FH.lively ? '; the scene never held still, so most openings decided' : '';
      const stillOn = [FP.left ? 'controllers (' + f1(FP.more) + ' more draws a frame while they were held than once they were put down)' : '',
        FH.left ? 'hands (' + f1(FH.more) + ' more while they were held)' : ''].filter(Boolean);
      const kept = FP.got.concat(FH.got).every((o) => o.drew), fe = errs(page, eFocus);
      judge('focus', kept && !stillOn.length && !fe.length, 'kept drawing (' + f1(FP.got[0].d) + ' draws a frame with the menu open), and left nothing at the controllers or the hands (' + tries + ' openings' + lively + ')',
        !kept ? 'it stopped drawing with the system menu open (VRC.Quest.Input.4: keep drawing)' : fe.length ? 'it threw: ' + fe[0] : 'still drawn with the system menu open: ' + stillOn.join('; ') + lively);
    }
    // the headset off and on
    const eHide = page.errors.length;
    // a page's sound may come and go (notes, beats): wait a little for it before taking the headset off
    const loudBefore = !!(await until(async () => (await kit(page, 'sound()')).audible, 3000));
    await kit(page, 'visibility("hidden")'); await sleep(1000);
    const quietOff = !(await kit(page, 'sound()')).audible;
    await kit(page, 'visibility("visible")');
    const resumed = await frames(page, 10, 5000);
    const back = async (ms) => !!(await until(async () => (await kit(page, 'sound()')).audible, ms));
    let loudAgain = loudBefore ? await back(2500) : true, pressedBack = false;
    // a page may wait, paused, for the person to carry on (a pause screen, maybe a short count): one press then must
    // bring the sound back within 6 s
    if (loudBefore && !loudAgain) { pressedBack = true; await kit(page, Q ? 'press("right", "trigger", 3)' : 'press("right", "pinch", 3)'); await frames(page, 6); loudAgain = await back(6000); }
    judge('hidden', resumed >= 10 && !errs(page, eHide).length, 'frames came back', resumed < 10 ? 'only ' + resumed + ' frames came back after the headset went back on' : 'it threw: ' + errs(page, eHide)[0]);
    if (pg.expect.hiddenSound === 'any') skip('hidden-quiet', 'the project lets sound go on with the headset off (expect.hiddenSound)');
    else if (!loudBefore) skip('hidden-quiet', 'no sound was playing to stop');
    else judge('hidden-quiet', quietOff && loudAgain, 'quiet while off, back once on' + (pressedBack ? ' and the person carried on with one ' + (Q ? 'trigger' : 'pinch') : ''), !quietOff ? 'the sound went on with the headset off' : 'the sound did not come back once the headset was on again, nor after one ' + (Q ? 'trigger' : 'pinch'));
    // sound placed in the room
    const l0 = await kit(page, 'listener()');
    if (!l0 || !l0.panners) skip('spatial', 'no sound placed in the room');
    else if (l0.forward[0] === null) skip('spatial', 'this browser gives no listener orientation to read');
    else {
      await kit(page, 'head({ yaw: 90 })'); await frames(page, 10); await sleep(300);
      const l1 = await kit(page, 'listener()');
      await kit(page, 'head({ yaw: 0 })'); await frames(page, 6);
      const n = (v) => { const m = Math.hypot(...v) || 1; return v.map((x) => x / m); };
      const dot = n(l0.forward).reduce((s, x, i) => s + x * n(l1.forward)[i], 0);
      judge('spatial', dot < 0.5, 'the listener turned with the head', 'the listener faced the same way after a quarter turn of the head, so placed sounds stay put in the ears');
    }
    const rates = (await kit(page, 'log()')).rates;
    judge('frame-rate', rates.every((r) => r.ok), rates.length ? 'asked for ' + rates.map((r) => r.rate).join(', ') : 'asks for none: the headset runs at ' + rate + ' Hz', 'asked for ' + rates.filter((r) => !r.ok).map((r) => r.rate).join(', ') + ', which the headset does not have (' + ((await kit(page, 'facts')).frameRates || ['none: it sets its own']).join(', ') + ')');
    // a recentre: the person steps off and turns a quarter, then holds the Meta button (Meta's "reset your view"). The
    // world must come back to where it was in front of them (VRC.Quest.Functional.9), whether the page draws with the
    // space the reset moved (its view from the head is as it was) or puts its things back itself (the picture is)
    const eRe = page.errors.length;
    const h0 = await kit(page, 'head({})'); await frames(page, 6);
    await kit(page, 'keep("rc0")'); const v0 = await kit(page, 'view()');
    await kit(page, `head({ x: ${h0.p[0] + 0.6}, z: ${h0.p[2] + 0.4}, yaw: 90 })`); await frames(page, 8);
    await kit(page, 'keep("rc1")'); const v1 = await kit(page, 'view()');
    const spaces = await kit(page, 'recenter()'); const after = await frames(page, 10, 5000); await frames(page, 6);
    await kit(page, 'keep("rc2")'); const v2 = await kit(page, 'view()');
    const near = (a, b) => !!(a && b) && Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) < 0.05 && Math.abs(((a.yaw - b.yaw + 540) % 360) - 180) < 3;
    const away = await kit(page, 'diff("rc0", "rc1")'), home = await kit(page, 'diff("rc0", "rc2")');
    const pic = (d) => (d ? (d.left.diff + d.right.diff) / 2 : null);
    const pictureBack = pic(away) !== null && pic(home) !== null && pic(away) > 0.01 && pic(home) < pic(away) * 0.25;
    const poseBack = near(v0, v2) && !near(v0, v1);
    // stand the person back where they began and recentre there, so what follows starts as it did
    await kit(page, `head({ x: ${h0.p[0]}, z: ${h0.p[2]}, yaw: 0 })`); await kit(page, 'recenter()'); await frames(page, 6);
    const rcBad = after < 10 ? 'the frames stopped after a recentre' : errs(page, eRe).length ? 'it threw: ' + errs(page, eRe)[0]
      : 'after a step aside, a quarter turn and a recentre the world stayed where it was, not in front of the person again (' + (v2 ? 'the head stood ' + f1(Math.hypot(v2.p[0] - (v0 ? v0.p[0] : 0), v2.p[2] - (v0 ? v0.p[2] : 0))) + ' m and ' + f1(Math.abs(((v2.yaw - (v0 ? v0.yaw : 0) + 540) % 360) - 180)) + ' degrees off where it began' : 'the page drew no view') + '): draw with the reference space the headset resets, or put the world back on its reset event';
    judge('recenter', after >= 10 && !errs(page, eRe).length && (poseBack || pictureBack), 'reset sent to ' + spaces + ' reference space' + (spaces === 1 ? '' : 's') + ', and after a step aside and a quarter turn the world came back in front of the person (' + (poseBack ? 'the view from the head as it began' : 'the picture as it began') + ')', rcBad);
    // ---- placement: the scene, a menu, the table (the kit's: the person decides where things stand). Each move the
    // page
    // names is played with the controllers and then with the hands, the head still, then played backwards to put things
    // back. Before it, the same holds and lets go with the hands kept still (a pinch is also a select, which may change
    // the picture on its own); the move must change the picture more than twice that, and the picture must stay so
    if (Q && want('move-scene', 'move-menus', 'on-table')) {
      const eP = page.errors.length;
      const d = async (a, b) => { const x = await kit(page, 'diff("' + a + '", "' + b + '")'); return x ? Math.max(x.left.diff, x.right.diff) : 0; };
      const letGo = async () => { for (const b of ['squeeze', 'trigger']) await kit(page, 'hold("both", "' + b + '", false)'); await kit(page, 'reach(0, 0, 0)'); await frames(page, 10); };
      const play = async (steps) => {
        for (const st of steps) {
          if (st.reach) await kit(page, 'reach(' + st.reach.join(', ') + ')');
          else if (st.hold) await kit(page, 'hold("' + (st.hand || 'right') + '", "' + st.hold + '", true)');
          else if (st.release) await kit(page, 'hold("' + (st.hand || 'right') + '", "' + st.release + '", false)');
          await frames(page, st.frames || 4);
        }
        await letGo();
      };
      // the same steps backwards: from where the hands ended, each hold a let go and each let go a hold
      const backwards = (steps) => {
        const at = []; let p = [0, 0, 0];
        for (const st of steps) { at.push(p); if (st.reach) p = st.reach; }
        const out = [{ reach: p }];
        for (let i = steps.length - 1; i >= 0; i--) {
          const st = steps[i];
          if (st.reach) out.push({ reach: at[i] });
          else if (st.hold) out.push({ release: st.hold, hand: st.hand });
          else if (st.release) out.push({ hold: st.release, hand: st.hand });
          else out.push(st);
        }
        return out;
      };
      const trial = async (steps) => {
        const still = steps.filter((st) => !st.reach);
        const got = [];
        for (let k = 0; k < 3 && got.filter((x) => x.yes).length < 2 && got.filter((x) => !x.yes).length < 2; k++) {
          await kit(page, 'keep("m0")'); await play(still); await kit(page, 'keep("m1")');
          await play(steps); await kit(page, 'keep("m2")'); await frames(page, 24); await kit(page, 'keep("m3")');
          const own = await d('m0', 'm1'), went = await d('m1', 'm2'), after = await d('m2', 'm3');
          got.push({ own, went, after, yes: went > 2 * own + 0.001 && after < went * 0.5 });
          await play(backwards(steps));
        }
        return { yes: got.filter((x) => x.yes).length >= 2, got };
      };
      const both = async (steps) => {
        const out = {};
        for (const inp of ['controllers', 'hands']) { await kit(page, 'input("' + inp + '")'); await frames(page, 12); await letGo(); out[inp] = await trial(steps); }
        await kit(page, 'input("controllers")'); await frames(page, 8);
        return out;
      };
      const say = (r) => ['controllers', 'hands'].filter((k) => !r[k].yes);
      const why = (r, k) => { const g = r[k].got[r[k].got.length - 1]; return g.went <= 2 * g.own + 0.001 ? 'the picture changed by ' + f1(g.went * 1000) + ' (the holds alone ' + f1(g.own * 1000) + ')' : 'it went back within a second (' + f1(g.after * 1000) + ' of ' + f1(g.went * 1000) + ')'; };
      for (const [id, key, what] of [['move-scene', 'scene', 'the scene'], ['move-menus', 'menus', 'the menu']]) {
        if (!want(id)) continue;
        const steps = pg.moves[key];
        if (!steps) { bad(id, 'the project names no way to move ' + what + ' (moves.' + key + ': the steps a person takes in the headset, such as a grip held and carried)' + (key === 'menus' ? '; a page that puts up no menu or panel in the headset skips move-menus with why' : '')); continue; }
        const r = await both(steps), no = say(r);
        judge(id, !no.length && !errs(page, eP).length, what + ' moved and stayed, with the controllers and with the hands (' + steps.length + ' steps)', errs(page, eP).length ? 'it threw: ' + errs(page, eP)[0] : what + ' did not move and stay with the ' + no.join(' or the ') + ': ' + no.map((k) => k + ', ' + why(r, k)).join('; '));
      }
      if (want('on-table')) {
        const steps = pg.moves.table, en = (await kit(page, 'session()')).enabled, finds = en.includes('plane-detection') || en.includes('hit-test');
        if (!steps) bad('on-table', 'the project names no way to set the game on a table (moves.table: [] when the page finds the table itself, or the steps that carry it there); a scene to walk around in, not a game on one spot, skips on-table with why');
        else if (!finds && !steps.length) bad('on-table', 'moves.table says the page finds the table itself, but the session has neither plane-detection nor hit-test');
        else if (!finds) {
          const r = await both(steps), no = say(r);
          judge('on-table', !no.length && !errs(page, eP).length, 'carried by hand (the session asks for no plane-detection or hit-test, so the page cannot find the table itself), with the controllers and with the hands', errs(page, eP).length ? 'it threw: ' + errs(page, eP)[0] : 'the game did not move and stay with the ' + no.join(' or the '));
        } else {
          const lay = async (y, name) => { await kit(page, 'table(' + y + ')'); await frames(page, 20); if (steps.length) await play(steps); await frames(page, 6); await kit(page, 'keep("' + name + '")'); };
          await lay(0.74, 't0'); await frames(page, 6); await kit(page, 'keep("t1")');
          await lay(0.95, 't2'); await lay(0.74, 't3');
          const own = await d('t0', 't1'), up = await d('t1', 't2'), down = await d('t2', 't3');
          judge('on-table', Math.min(up, down) > 2 * own + 0.001 && !errs(page, eP).length, 'the game rose with the table (0.74 to 0.95 m) and came down with it, found by ' + en.filter((f) => f === 'plane-detection' || f === 'hit-test').join(' and '),
            errs(page, eP).length ? 'it threw: ' + errs(page, eP)[0] : 'with the table raised 21 cm the picture changed by ' + f1(up * 1000) + ' and back by ' + f1(down * 1000) + ' (on its own ' + f1(own * 1000) + '): the game does not stand on the table it found');
        }
      }
    }
    // leaving, and a second visit
    const eLeave = page.errors.length;
    await kit(page, 'end()');
    await until(() => kit(page, 'ended()'), 3000);
    const backBtn = await shown(page, pg.enter, 4000);
    await sleep(800);
    const quietAfter = !(await kit(page, 'sound()')).audible;
    const glA = await held(page);
    let second = null;
    if (backBtn.shown) {
      const s2 = await enterAndWait(page, pg.enter);
      // the second visit puts the controllers down for hands and takes them up again, as the first did, so what a page
      // makes for each hand that comes is counted too
      if (s2.session) { const drawn = await until(async () => (await kit(page, 'stats(0)')).some((x) => x.left + x.right > 0), 5000); for (const inp of Q ? ['controllers', 'hands', 'controllers'] : ['gaze-hands', 'gaze']) { await kit(page, 'input("' + inp + '")'); await frames(page, 8); if (!Q) { await kit(page, 'press("right", "pinch", 3)'); await frames(page, 8); } } await frames(page, 12); await kit(page, 'end()'); await until(() => kit(page, 'ended()'), 3000); await shown(page, pg.enter, 4000); await sleep(800); second = { drawn: !!drawn, gl: await held(page) }; }
      else second = { drawn: false };
    }
    const le = errs(page, eLeave);
    judge('leave', backBtn.shown && second && second.drawn && !le.length, 'Enter VR came back and a second visit drew', le.length ? 'leaving threw: ' + le[0] : !backBtn.shown ? 'Enter VR did not come back after the session ended from the headset' : 'the second visit did not start or drew nothing');
    if (pg.expect.exitSound === 'any') skip('exit-quiet', 'the project lets sound go on after VR (expect.exitSound)');
    else if (!soundy) skip('exit-quiet', 'no sound here');
    else judge('exit-quiet', quietAfter, 'quiet once out', 'the VR sound went on after leaving VR');
    if (!second || !second.gl) skip('gl-leaks', 'no second visit');
    else {
      const grew = Object.keys(glA).filter((k) => second.gl[k] - glA[k] > pg.budget.leaks).map((k) => k + ' ' + glA[k] + ' to ' + second.gl[k]);
      judge('gl-leaks', !grew.length, 'none more after a second visit (' + Object.entries(second.gl).filter(([, v]) => v).map(([k, v]) => v + ' ' + k).join(', ') + ')', 'a second visit left more alive: ' + grew.join(', '));
    }
  }

  // ---- passthrough from its own control -----------------------------------------------------------------------
  if (pg.enterAr && want('see-through')) {
    const page = await visit({ headset: 'quest3' });
    try {
      const s = await enterAndWait(page, pg.enterAr);
      if (!s.b.shown) bad('see-through', 'the passthrough control (' + pg.enterAr + ') never showed');
      else if (!s.session || s.session.mode !== 'immersive-ar') bad('see-through', s.session ? 'the passthrough control started ' + s.session.mode : 'the passthrough control started no session');
      else {
        await until(async () => (await kit(page, 'stats(0)')).some((x) => x.left + x.right > 0), 5000);
        await kit(page, 'sampling(true)'); const n = await kit(page, 'frames()'); await frames(page, 30);
        const w = (await kit(page, 'stats(' + n + ')')).filter((x) => x.clear);
        const clear = [0, 1].map((e) => mean(w.map((x) => x.clear[e])));
        judge('see-through', s.session.blend === 'alpha-blend' && Math.min(...clear) >= pg.expect.minClear, 'the room shows through ' + Math.round(Math.min(...clear) * 100) + '% of the view', 'only ' + Math.round(Math.min(...clear) * 100) + '% of the view lets the room through (at least ' + Math.round(pg.expect.minClear * 100) + '% expected): the page paints over passthrough');
        await snap(page, 'passthrough');
        await kit(page, 'end()');
      }
    } finally { await page.close(); }
  }
  if (!usesAr) { skip('see-through', 'the page offers no passthrough'); skip('ar-gating', 'the page offers no passthrough'); }
  else if (mainMode !== 'immersive-ar' && !pg.enterAr) skip('see-through', 'the page asks whether passthrough exists but its Enter VR starts ' + mainMode);

  // ---- a headset with no passthrough ------------------------------------------------------------------------
  if (usesAr && want('ar-gating')) {
    // a Quest 3 told it has no passthrough; a Vision Pro as it is (its Safari gives none)
    const page = await visit(Q ? { modes: ['inline', 'immersive-vr'] } : {});
    try {
      const ar = pg.enterAr ? await page.eval(shownJs(pg.enterAr)) : { shown: false };
      const b = await page.eval(shownJs(pg.enter));
      if (b.shown) { await page.click(b.x, b.y); await sleep(900); }
      const asked = (await kit(page, 'log()')).requests.filter((r) => r.mode === 'immersive-ar');
      judge('ar-gating', !ar.shown && !asked.length, b.shown ? 'Enter VR asked for immersive-vr only' : 'nothing offered for a headset with no passthrough', ar.shown ? 'the passthrough control shows on a headset with no passthrough' : 'it asked a headset with no passthrough for it: ' + asked.map((r) => r.result).join('; '));
      if (b.shown && (await kit(page, 'session()'))) await kit(page, 'end()');
    } finally { await page.close(); }
  }

  // ---- the person says no ---------------------------------------------------------------------------------------
  if (want('declined')) {
    const page = await visit({ refuse: true });
    try {
      const b = await shown(page, pg.enter, 6000);
      if (!b.shown) skip('declined', 'Enter VR never showed');
      else {
        const e = page.errors.length;
        await page.click(b.x, b.y); await sleep(900);
        const again = await page.eval(shownJs(pg.enter));
        const refused = (await kit(page, 'log()')).requests.some((r) => /^SecurityError/.test(r.result));
        const er = errs(page, e);
        judge('declined', refused && again.shown && !er.length, 'no error, and Enter VR is still there', !refused ? 'the press asked for no session' : er.length ? 'the refusal was not caught: ' + er[0] : 'Enter VR is gone (or disabled) after the person said no');
      }
    } finally { await page.close(); }
  }
  return res;
}

// ---- the command line -------------------------------------------------------------------------------------------
const STARTER = {
  note: 'The VR checks (node harness/vr/run.mjs). harness/vr/README.md explains each setting.',
  root: 'public',
  pages: [{ name: 'game', path: '/index.html', enter: '#enter-vr', enterAr: null, before: [], probe: null,
    expect: { drawsControllers: true, drawsHands: true, snapTurn: null, sound: false, hiddenSound: 'silent', exitSound: 'any', minClear: 0.2 },
    budget: { frameMs: null, drawCalls: null, triangles: null, leaks: 0 }, skip: {} }],
};
// Read the project settings for headset checks.
export function loadVrConfig(file = path.join(ROOT, CONFIG_FILE)) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { throw new Error(CONFIG_FILE + ' could not be read (' + (err.code === 'ENOENT' ? 'there is none: node harness/vr/run.mjs --init writes a start' : err.message) + ')'); }
  if (raw.root) raw.root = path.resolve(path.dirname(file), raw.root);
  return raw;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  try {
    if (argv.includes('--init')) {
      const file = path.join(ROOT, CONFIG_FILE);
      if (fs.existsSync(file)) { console.log(CONFIG_FILE + ' is already there; nothing written.'); process.exit(0); }
      fs.writeFileSync(file, JSON.stringify(STARTER, null, 2) + '\n');
      console.log('Wrote ' + CONFIG_FILE + ': set "root" (or "base"), each page\'s path and its Enter VR selector, then run node harness/vr/run.mjs');
      process.exit(0);
    }
    const cfg = loadVrConfig(arg('--config') ? path.resolve(arg('--config')) : undefined);
    const { summary } = await runVr({ base: cfg.base, root: cfg.root, pages: cfg.pages, only: (arg('--only') || '').split(',').filter(Boolean), shots: arg('--shots') });
    process.exit(summary.failed ? 1 : 0);
  } catch (err) { console.error('VR checks stopped: ' + (err && err.message ? err.message : err)); process.exit(1); }
}
