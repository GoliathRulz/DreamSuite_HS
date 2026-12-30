// Flow: Exercise the headset checks against working and intentionally broken scenes.
// Works with: ./run.mjs, ./checks.mjs, ./serve.mjs.
// harness/vr/selftest.mjs - `node harness/vr/selftest.mjs`: PROVES THE VR CHECKS ON THIS MACHINE. A check that cannot
// fail proves nothing, so the sample page (harness/vr/sample/) is played as it is, where every check must pass, and
// then broken on purpose in 52 ways over nineteen runs (four on the stand-in Vision Pro), where each check must fail
// (or, for a should check, warn) exactly when its own fault is in, and only then. One of those runs is behind a Play
// button its before step presses, and one
// more short run leaves the press out, so Enter VR never shows. Also the small parts: the flash count, the file
// server's
// fence, the settings, and that README.md's table is the check list.
// It opens only 127.0.0.1. Exit 1 on any difference. VR_SELFTEST_SHOTS=<folder> keeps the pictures of the good run.
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runVr, worstFlashes, frameTimeUnderLoad } from './run.mjs';
import { CHECKS, pageConfig } from './checks.mjs';
import { fileFor, serve } from './serve.mjs';
import { findChrome, NO_CHROME, launch } from './chrome.mjs';

// Directory of this module for resolving adjacent files.
const HERE = path.dirname(fileURLToPath(import.meta.url));
// Sample project used to exercise each headset check.
const SAMPLE = path.join(HERE, 'sample');
// Each software-rendered Chrome has renderer, GPU and raster workers. One browser per CPU starves frame resumption.
// Budget four available CPUs per browser, at most four browsers; even a small machine still runs every case.
const browserLanes = (cores) => Math.max(1, Math.min(4, Math.floor(cores / 4)));
let pass = 0, fail = 0;
const check = (name, good, detail) => { if (good) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (detail ? '\n         ' + detail : '')); } };

console.log('\nThe small parts');
{
  check('browser concurrency leaves CPU capacity for rendering on small and large hosts',
    [[1, 1], [2, 1], [4, 1], [8, 2], [16, 4], [28, 4], [128, 4]].every(([cores, lanes]) => browserLanes(cores) === lanes));
  const at = (lums, step) => lums.map((lum, i) => ({ t: i * (step || 1000 / 60), lum }));
  const strobe = at(Array.from({ length: 120 }, (_, i) => (Math.floor(i / 3) % 2 ? 0.9 : 0.05)));
  check('a white and black strobe at 10 a second counts as more than three flashes a second', worstFlashes(strobe) > 3, 'counted ' + worstFlashes(strobe));
  check('a slow fade and small flicker count as none', worstFlashes(at(Array.from({ length: 120 }, (_, i) => 0.2 + 0.3 * i / 120 + (i % 2) * 0.05))) === 0);
  check('a frame time over budget fails, and under a stress run\'s load is measured, not judged (T-37); within budget it passes either way',
    frameTimeUnderLoad(12.1, 11.1, 0) === 'over' && frameTimeUnderLoad(12.1, 11.1, 14) === 'load' && frameTimeUnderLoad(3.6, 11.1, 0) === null && frameTimeUnderLoad(3.6, 11.1, 14) === null);
  check('two flashes a second stay under the limit', worstFlashes(at(Array.from({ length: 120 }, (_, i) => (Math.floor(i / 15) % 2 ? 0.9 : 0.05)))) <= 3);
  const root = path.join(os.tmpdir(), 'no-such-site');
  check('the file server serves inside its folder', fileFor(root, '/js/app.js?v=1') === path.join(root, 'js', 'app.js'));
  check('the file server refuses a climb out, plain or encoded, and every dot name', ['/../etc/passwd', '/a/%2e%2e/%2e%2e/x', '/a/..%2f..%2fx', '/.git/config', '/.env', '/a/.hidden/x', '/%00'].every((p) => fileFor(root, p) === null));
  let threw = '';
  try { pageConfig({ name: 'x', path: 'no-slash', enter: '', skip: { 'not-a-check': 'because' } }, 0); } catch (err) { threw = err.message; }
  check('a page entry of the wrong shape is refused with every problem named', /path/.test(threw) && /enter/.test(threw) && /no check not-a-check/.test(threw), threw);
  threw = '';
  try { pageConfig({ name: 'x', path: '/', enter: '#e', skip: { trigger: '' } }, 0); } catch (err) { threw = err.message; }
  check('a skipped check must say why', /say why/.test(threw), threw);
  threw = '';
  try { pageConfig({ name: 'x', path: '/', enter: '#e', expect: { snapTurn: 'yes', drawsHands: 1 } }, 0); } catch (err) { threw = err.message; }
  check('an expect setting of the wrong kind is refused', /snapTurn/.test(threw) && /drawsHands/.test(threw), threw);
  threw = '';
  try { pageConfig({ name: 'x', path: '/', enter: '#e', before: [{ press: '#play', until: 'x' }, { click: '#a' }, 'press #b'] }, 0); } catch (err) { threw = err.message; }
  check('a before step of the wrong shape is refused', /before: a list of steps/.test(threw), threw);
  check('the stick-turn setting takes true, false or nothing', [true, false, undefined].every((v) => { try { pageConfig({ name: 'x', path: '/', enter: '#e', expect: v === undefined ? {} : { snapTurn: v } }, 0); return true; } catch (err) { return false; } }));
  let refused = '';
  try { await runVr({ base: 'https://example.com', pages: [{ name: 'x', path: '/', enter: '#e' }], out: () => {} }); } catch (err) { refused = err.message; }
  check('it never opens an address off this machine', /never open another address/.test(refused), refused);
}

// The sample broken in nineteen runs: each fault names the checks it must make fail (and warn), and no check is the
// target of
// two faults in one run, so each failure has one cause. The strobe runs apart from the heavy frames: a page slowed to a
// few frames a second shows fewer flashes than it draws, as a headset dropping frames would.
const RUNS = [
  // (with dark signs fixed in the room, each with a bright mark: comparing light as the screen codes it, they move
  // as the
  // head turns; compared in linear light, their dark cells landing on the dark sky once read as fixed to the face)
  { name: 'kept', faults: [], signs: true, fails: [], warns: [] },
  { name: 'hidden button', faults: ['never-show'], fails: ['offers-vr', 'see-through'], warns: [] },
  { name: 'entry', faults: ['require-depth', 'show-without-xr', 'uncaught-decline'], fails: ['features', 'no-webxr', 'declined'], warns: [] },
  { name: 'getting in and out', faults: ['show-without-headset', 'auto-start', 'slow-start', 'one-eye', 'draw-outside', 'wrong-rate', 'leave-stuck', 'ar-anyway'],
    fails: ['no-headset', 'press-only', 'first-frame', 'both-eyes', 'in-frame', 'frame-rate', 'leave', 'ar-gating'], warns: [] },
  // (and behind a Play press that its before step makes, and quiet, its sound only effects so nothing is heard on
  // entering:
  // so sound-starts passes said to expect none, and the controls show only after the press)
  { name: 'comfort', faults: ['heavy', 'frozen-view', 'one-eye-thing'], play: true, quiet: true, before: [{ press: '#play' }], expect: { sound: false },
    fails: ['frame-time', 'head-tracking'], warns: ['head-locked', 'snap-turn', 'eyes-agree'] },
  // (said to make no sound in VR, so the context held since load fails sound-starts all the same; and two misses real
  // pages showed: only the hands left drawn with the system menu open, and something kept each time a hand comes)
  { name: 'hands and events', expect: { sound: false }, faults: ['hud', 'no-controllers', 'right-only', 'no-pinch', 'bad-haptics', 'reset-throws', 'hidden-throws', 'no-resume', 'hands-not-focus-aware', 'leak-per-hand'],
    fails: ['controllers', 'trigger', 'pinch', 'haptics', 'recenter', 'hidden', 'sound-starts', 'focus', 'gl-leaks'], warns: ['head-locked'] },
  // (no grip at all: the sample's grab is the grip too, so this runs on its own, the moves left out)
  { name: 'no grip on a Quest 3', faults: ['no-grip'], fails: [], warns: ['grip'], only: ['grip'] },
  { name: 'focus leaks sound and passthrough', faults: ['no-hands', 'no-snap', 'not-focus-aware', 'leak', 'loud-hidden', 'loud-after', 'deaf-listener', 'opaque-ar', 'strobe'],
    fails: ['hands', 'focus', 'gl-leaks', 'hidden-quiet', 'exit-quiet', 'see-through', 'flashes'], warns: ['snap-turn', 'spatial'] },
  // behind a Play press with no before step to press it, Enter VR never shows (so the comfort run's press is what
  // let it
  // show): one check is all this needs
  // on the stand-in Vision Pro: the sample as it is, then two pages made only for controllers (presses read from a
  // gamepad, or a gamepad taken for granted), which the Quest 3 run after them passes and the Vision Pro catches; and
  // passthrough offered where Safari gives none
  { name: 'kept on a Vision Pro', headsets: ['visionpro'], faults: [], signs: true, fails: [], warns: [] },
  { name: 'no gamepad on a Vision Pro', headsets: ['visionpro'], faults: ['gamepad-only', 'ar-anyway'], fails: ['look-pinch', 'ar-gating', 'no-headset'], warns: [] },
  { name: 'a gamepad taken for granted on a Vision Pro', headsets: ['visionpro'], faults: ['gamepad-assumed'], fails: ['look-pinch'], warns: [], only: ['look-pinch'] },
  { name: 'made for controllers on a Quest 3', faults: ['gamepad-only', 'gamepad-assumed'], fails: [], warns: [], only: ['controllers', 'trigger', 'pinch', 'haptics'] },
  // the headset off and back on: a page that stays paused until the person carries on keeps the rule (one press brings
  // its sound back), one whose sound never comes back does not, on either headset
  { name: 'paused until a pinch on a Vision Pro', headsets: ['visionpro'], faults: ['pause-on-hide'], fails: [], warns: [], only: ['hidden-quiet'], passes: { 'hidden-quiet': /carried on with one pinch/ } },
  { name: 'paused until a trigger on a Quest 3', faults: ['pause-on-hide'], fails: [], warns: [], only: ['hidden-quiet'], passes: { 'hidden-quiet': /carried on with one trigger/ } },
  { name: 'quiet after the headset on a Quest 3', faults: ['quiet-after-hide'], fails: ['hidden-quiet'], warns: [], only: ['hidden-quiet'] },
  // a page that swaps its own things as the controllers come (a dock shown only with nothing in hand): the same draws
  // with them as without, so the picture must follow them; and the same page drawing no controllers still fails
  { name: 'a dock that goes as the controllers come', faults: ['swap-dock'], fails: [], warns: [], only: ['controllers'], passes: { controllers: /the picture follows the hands/ } },
  { name: 'a dock that goes and no controllers drawn', faults: ['swap-dock', 'no-controllers'], fails: ['controllers'], warns: [], only: ['controllers'] },
  { name: 'a recentre undone on a Quest 3', faults: ['recenter-ignored'], fails: ['recenter'], warns: [], only: ['recenter'] },
  // placement: a scene, a menu and a board that never move (each check's own fault in one run), a grab that only the
  // controllers can make (the hands must move them too), and a scene that goes back once let go
  { name: 'nothing moves on a Quest 3', faults: ['scene-fixed', 'menu-fixed', 'table-ignored'], fails: ['move-scene', 'move-menus', 'on-table'], warns: [], only: ['move-scene', 'move-menus', 'on-table'] },
  { name: 'a grab for the controllers only', faults: ['grab-controllers-only'], fails: ['move-scene', 'move-menus'], warns: [], only: ['move-scene', 'move-menus'] },
  { name: 'a scene that goes back when let go', faults: ['scene-snaps-back'], fails: ['move-scene'], warns: [], only: ['move-scene'] },
  { name: 'behind a play button nobody presses', faults: [], play: true, before: [], only: ['offers-vr'], fails: ['offers-vr'], warns: [], skipped: 'any' },
];
const query = (r) => [r.faults.length ? 'break=' + r.faults.join(',') : '', r.play ? 'play=1' : '', r.quiet ? 'quiet=1' : '', r.signs ? 'signs=1' : ''].filter(Boolean).join('&');
const page = (r) => ({ name: 'sample ' + r.name, headsets: r.headsets || ['quest3'], path: '/index.html' + (query(r) ? '?' + query(r) : ''), enter: '#enter-vr', enterAr: '#enter-ar', before: r.before || [],
  probe: 'window.sample.selects + ":" + window.sample.squeezes', ready: 'window.sample && window.sample.ready', settleMs: 150,
  // the sample's moves: a grip held and carried 15 cm up moves the scene; the same grab started at the menu's handle
  // (25 cm right, 25 cm on) carries the menu 20 cm further right; the board finds the table itself
  moves: { scene: [{ hold: 'squeeze' }, { reach: [0, 0.15, 0] }, { release: 'squeeze' }], menus: [{ reach: [0.25, -0.05, -0.25] }, { hold: 'squeeze' }, { reach: [0.45, -0.05, -0.25] }, { release: 'squeeze' }], table: [] },
  expect: Object.assign({ sound: true, exitSound: 'silent' }, r.expect) });

{
  // the guide says what the code holds: its table is the check list, and its count of faults is the selftest's
  const guide = fs.readFileSync(path.join(HERE, 'README.md'), 'utf8');
  const rows = [...guide.matchAll(/^\| `([a-z-]+)` \| (must|should) \| (.+?) \| (.+?) \|$/gm)].map((m) => m.slice(1, 5).join(' | '));
  const want = CHECKS.map((c) => [c.id, c.level, c.name, c.rule].join(' | '));
  check('the guide\'s table of checks is checks.mjs, row for row', JSON.stringify(rows) === JSON.stringify(want), 'differs at: ' + (want.find((w, i) => rows[i] !== w) || rows[want.length] || ''));
  const faults = RUNS.flatMap((r) => r.faults).length;
  check('the guide counts the selftest\'s faults (' + faults + ')', guide.includes('broken on purpose in ' + faults + ' ways'));
}

if (!findChrome()) {
  console.log('\n' + NO_CHROME);
  check('a Chrome to play the checks in', false, 'without one the checks cannot be proved here');
} else {
  // EVERY CALL HAS A DEADLINE (kit 1.14.1): a promise that never settles used to hold the suite for good with no CPU
  {
    const b = await launch({ callMs: 3000 });
    const t = Date.now();
    let said = '';
    try { const p = await b.newPage(); await p.eval('new Promise(() => {})', 1000); } catch (err) { said = String(err.message); }
    const s = Math.round((Date.now() - t) / 1000);
    await b.close();
    check('a Chrome call that never answers fails by its deadline, naming the call and what it ran (' + s + ' s)', /Runtime\.evaluate of "[^"]+": no answer from Chrome in 16 s/.test(said) && s < 40, said || 'it answered');
  }
  // A FRAME WAITS FOR THE LAST ONE TO BE DRAWN (CI-380): after quiet seconds in the headset, keeping a picture
  // answers at
  // once, because no queue of undrawn frames built up behind it (it took 14 s, and 37.6 s, before)
  {
    const srv = await serve(path.join(HERE, 'sample'));
    const b = await launch();
    let ms = null, fenced = 0, frames = 0, said = '';
    try {
      const p = await b.newPage();
      await p.prepare('window.__vrStandInConfig = {"headset":"quest3"};\n' + fs.readFileSync(path.join(HERE, 'headset.js'), 'utf8'));
      await p.goto(srv.base + '/index.html');
      for (let i = 0; i < 100 && !(await p.eval('!!(window.sample && window.sample.ready)')); i++) await new Promise((r) => setTimeout(r, 50));
      const at = await p.eval('(() => { const r = document.getElementById("enter-vr").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()');
      await p.click(at.x, at.y);
      for (let i = 0; i < 100 && !(await p.eval('!!window.__vrKit.session()')); i++) await new Promise((r) => setTimeout(r, 50));
      await new Promise((r) => setTimeout(r, 4000));
      const t = Date.now();
      await p.eval('window.__vrKit.keep("pace")');
      ms = Date.now() - t;
      const st = await p.eval('window.__vrKit.session()'); fenced = st.fenced || 0; frames = st.frames || 0;
    } catch (err) { said = String(err.message); }
    await b.close(); await srv.close();
    check('a frame waits for the last one to be drawn: ' + fenced + ' of ' + frames + ' frames left a fence, and keeping a picture after 4 quiet seconds took ' + ms + ' ms', ms !== null && ms < 3000 && frames > 10 && fenced >= frames - 2, said || fenced + ' fences, ' + frames + ' frames, ' + ms + ' ms');
  }
  console.log('\nThe checks, each proved on the sample kept and broken');
  const every = new Set(CHECKS.map((c) => c.id));
  const caught = new Set(RUNS.flatMap((r) => r.fails.concat(r.warns)));
  check('every check is the target of at least one fault', [...every].every((id) => caught.has(id)), [...every].filter((id) => !caught.has(id)).join(', '));
  // Keep every scenario in the queue, but avoid making the healthy sample compete with 21 other renderers.
  const lanes = Math.min(RUNS.length, browserLanes(os.availableParallelism?.() || os.cpus().length || 1));
  const queue = RUNS.slice(), done = [];
  const t0 = Date.now();
  await Promise.all(Array.from({ length: lanes }, async () => {
    for (let r; (r = queue.shift());) {
      const lines = [];
      const shots = r === RUNS[0] && process.env.VR_SELFTEST_SHOTS ? process.env.VR_SELFTEST_SHOTS : null;
      const t1 = Date.now();
      try { const out = await runVr({ root: SAMPLE, pages: [page(r)], only: r.only, out: (l) => lines.push(l), shots }); done.push({ r, results: out.results, lines, s: Math.round((Date.now() - t1) / 1000) }); }
      catch (err) { done.push({ r, error: err.message, lines }); }
    }
  }));
  for (const r of RUNS) {
    const d = done.find((x) => x.r === r);
    if (d.error) { check(r.name + ': the run finished', false, d.error); continue; }
    const got = (s) => d.results.filter((x) => x.status === s).map((x) => x.id).sort();
    const want = (a) => a.slice().sort();
    const skipped = r.skipped || [], kept = !r.faults.length && skipped !== 'any';
    const label = r.faults.length ? 'broken (' + r.faults.join(', ') + ')' : skipped === 'any' ? 'Enter VR never shows'
      : 'kept: ' + (skipped.length ? 'every check passes but ' + skipped.join(', ') + ' (left out)' : 'all ' + d.results.length + ' checks pass');
    const bad = [];
    if (JSON.stringify(got('fail')) !== JSON.stringify(want(r.fails))) bad.push('failed: ' + (got('fail').join(', ') || 'none') + '; expected ' + (want(r.fails).join(', ') || 'none'));
    if (JSON.stringify(got('warn')) !== JSON.stringify(want(r.warns))) bad.push('warned: ' + (got('warn').join(', ') || 'none') + '; expected ' + (want(r.warns).join(', ') || 'none'));
    if (kept && JSON.stringify(got('skip')) !== JSON.stringify(want(skipped))) bad.push('skipped: ' + (got('skip').join(', ') || 'none') + '; expected ' + (skipped.join(', ') || 'none'));
    // a run may also say a check must pass, and in what words (so a skip, or a pass the other way, is a difference)
    for (const [id, words] of Object.entries(r.passes || {})) {
      const x = d.results.find((y) => y.id === id);
      if (!x || x.status !== 'ok' || !words.test(x.detail)) bad.push(id + ' was to pass saying ' + words + ', and it ' + (x ? x.status + ': ' + x.detail : 'never ran'));
    }
    const said = d.results.filter((x) => x.status === 'fail' || x.status === 'warn' || (kept && x.status !== 'ok' && !skipped.includes(x.id))).map((x) => x.id + ': ' + x.detail);
    check(r.name + ': ' + label + ' (' + d.s + ' s)', !bad.length, bad.concat(said.slice(0, 12)).join('\n         '));
  }
  console.log('\n  the runs took ' + Math.round((Date.now() - t0) / 1000) + ' s in ' + lanes + ' lane' + (lanes > 1 ? 's' : ''));
}
if (process.env.VR_SELFTEST_SHOTS) fs.mkdirSync(process.env.VR_SELFTEST_SHOTS, { recursive: true });
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
