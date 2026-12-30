// Flow: Choose a game harness and device profiles and execute the playtest.
// Works with: ./contract.mjs, ./picker.mjs, ./runtime.mjs.
// harness/playtest/play.mjs - THE PLAY TESTER: plays your game in a real Chromium at the size walk's devices, picks
// every
// move on this machine (no model, no tokens), and reports what went wrong plus the numbers it read while it played.
//
// node harness/playtest/play.mjs --config adaptive.config.mjs                    explore '/' on two devices, 60 s each
//   node harness/playtest/play.mjs --config adaptive.config.mjs --kind test --device iphone-14-up --seconds 120
// node harness/playtest/play.mjs --config adaptive.config.mjs --harness playtest/shop.mjs --kind goal --prompt "buy
// a hat"
//   node harness/playtest/play.mjs memory [game]      what it learned
// node harness/playtest/play.mjs forget <game>      start that game fresh (the old memory is moved aside, never
// deleted)
//   node harness/playtest/play.mjs selftest           proves itself on harness/playtest/selftest/ (needs Playwright)
//
// Options: --game <id> (letters, digits, dashes; default main), --page <path> (default /), --device <id> (again for
// more; ids in harness/adaptive/devices.json), --kind explore|test|verify|goal, --seconds 20-1800, --variant <name>
// (the config's variants: a TEST account only), --harness <module> (exports harness(o) returning a Harness), --prompt,
// --seed, --explore 0-0.5, --quiet. The site comes from adaptive.config.mjs (baseUrl on this machine, or serve).
//
// Each run writes <home>/<game>/runs/<run id>/ (report.md, report.json, trace.jsonl, live.json, shots/), <home> being
// PLAYTEST_HOME, else ./playtest-report. <home>/latest.json names the run playing now (or last), so a screen can
// follow it live. Exit codes: 0 finished, confirmed or achieved; 2 denied; 3 inconclusive; 1 not achieved or could
// not run.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { KINDS } from './contract.mjs';
import { createPicker } from './picker.mjs';
import { play } from './runtime.mjs';
import { homeDir, gameDir, loadStats, saveStats, loadNotes, saveNotes, newRunId, runDir, state, forget, writeJson, GAME_ID } from './memory.mjs';
import { buildReport, writeReport } from './report.mjs';
import { Explorer } from './explorer.mjs';

// Directory of this module for resolving adjacent files.
const HERE = path.dirname(fileURLToPath(import.meta.url));
// Ordering of exit outcomes across device runs.
const WORST = { 1: 4, 2: 3, 3: 2, 0: 0 };
// Device selection when no profiles are requested.
export const DEFAULT_DEVICES = ['iphone-14-up', 'laptop-1366x768'];

// Read project revision details for the report.
function git(args) { try { return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (err) { return ''; } }

// Parse playtest targets and execution options.
function args(argv) {
  const opt = (f) => { const i = argv.indexOf(f); return i !== -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : null; };
  const opts = (f) => argv.flatMap((a, i) => (a === f && argv[i + 1] ? [argv[i + 1]] : []));
  return { opt, opts, has: (f) => argv.includes(f) };
}

/** A request from the command line, checked; throws with what is wrong. */
export function requestFrom(argv, devices) {
  const a = args(argv);
  const req = {
    config: a.opt('--config') || 'adaptive.config.mjs', game: a.opt('--game') || 'main', path: a.opt('--page') || '/', kind: a.opt('--kind') || 'explore',
    devices: a.opts('--device'), variant: a.opt('--variant') || null, seconds: Number(a.opt('--seconds')) || 60, prompt: a.opt('--prompt') || '',
    harness: a.opt('--harness'), seed: a.opt('--seed'), explore: a.opt('--explore') == null ? null : Number(a.opt('--explore')),
  };
  if (!GAME_ID.test(req.game)) throw new Error('--game is letters, digits and dashes');
  if (!/^\/[A-Za-z0-9._\/?=&%-]*$/.test(req.path) || req.path.includes('..')) throw new Error('not a page of the site: ' + req.path);
  if (!Object.keys(KINDS).includes(req.kind)) throw new Error('a kind is ' + Object.keys(KINDS).join(', '));
  if ((req.kind === 'verify' || req.kind === 'goal') && !req.prompt) throw new Error('a ' + req.kind + ' run needs --prompt "<what to ' + req.kind + '>"');
  req.devices = req.devices.length ? req.devices : DEFAULT_DEVICES.slice();
  for (const d of req.devices) if (!devices.includes(d)) throw new Error('no device ' + d + ' in harness/adaptive/devices.json');
  if (!(req.seconds >= 20 && req.seconds <= 1800)) throw new Error('seconds go from 20 to 1800');
  if (req.explore != null && !(req.explore >= 0 && req.explore <= 0.5)) throw new Error('--explore goes from 0 to 0.5');
  return req;
}

// Select the game integration for a playtest.
async function harnessFor(req, notes, log) {
  if (req.harness) {
    const mod = await import(pathToFileURL(path.resolve(req.harness)).href);
    if (typeof mod.harness !== 'function') throw new Error(req.harness + ' exports no harness(o) function');
    const h = await mod.harness({ kind: req.kind, prompt: req.prompt, startPath: req.path, notes, log });
    if (h) return { harness: h, scripted: true };
  }
  const explorerKind = req.kind === 'explore' ? 'explore' : 'test';
  return { harness: new Explorer({ startPath: req.path, kind: explorerKind, notes, log }), scripted: req.kind === 'explore' || req.kind === 'test' };
}

/** Plays one request: every device in turn on one site, the memory saved after each. Returns { reports, exit }. */
export async function playRequest(req, opts = {}) {
  const log = opts.log || console.log;
  const { openSite, openGame } = await import('./engine.mjs');
  const configPath = path.resolve(req.config);
  const config = opts.config || (await import(pathToFileURL(configPath).href)).default;
  const home = opts.home || homeDir();
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const dir = gameDir(home, req.game);
  const stats = loadStats(dir);
  const notes = loadNotes(dir);
  const commit = git(['rev-parse', 'HEAD']) || null;
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']) || null;
  const variants = config.variants && config.variants.length ? config.variants : [{ name: 'guest' }];
  const variant = req.variant ? variants.find((v) => v.name === req.variant) : variants[0];
  if (!variant) throw new Error('no variant ' + req.variant + ' in the config: ' + variants.map((v) => v.name).join(', '));
  const reports = [];
  let worst = 0;
  const site = await openSite({ config, configPath });
  log(`The play tester: ${req.game} (${req.path}), ${req.kind}, ${req.devices.length} device${req.devices.length === 1 ? '' : 's'}, as ${variant.name}, ${req.seconds} s each, on ${site.base}. No model is asked anything.`);
  try {
    for (const deviceId of req.devices) {
      const runId = newRunId();
      const rdir = runDir(dir, runId);
      const traceFile = fs.openSync(path.join(rdir, 'trace.jsonl'), 'w', 0o600);
      const known = Object.keys(notes.screens || {});
      const started = new Date().toISOString();
      const latest = { game: req.game, runId, device: deviceId, kind: req.kind, started, state: 'playing' };
      writeJson(path.join(home, 'latest.json'), latest);
      let game = null, out, harness = null, scripted = true, points = [];
      try {
        game = await openGame(site, { path: req.path, device: deviceId, variant, shots: path.join(rdir, 'shots') });
        ({ harness, scripted } = await harnessFor(req, notes, opts.quiet ? () => {} : log));
        const picker = createPicker({ stats, seed: req.seed || runId, explore: req.explore == null ? 0.1 : req.explore });
        out = await play({
          game, harness, picker, seconds: req.seconds,
          trace: (e) => fs.writeSync(traceFile, JSON.stringify(e) + '\n'),
          live: (s) => {
            points.push(s.point);
            if (points.length > 1200) points = points.filter((p, i) => i % 2 === 0 || i === points.length - 1);
            writeJson(path.join(rdir, 'live.json'), { game: req.game, runId, device: deviceId, kind: req.kind, started, problems: game.problems.length, ticks: s.ticks, decisions: s.decisions, plan: s.plan, seconds: s.seconds, series: points });
          },
        });
        await game.brokenPictures();
      } catch (err) {
        out = { end: 'error', note: 'the game could not be opened: ' + String((err && err.message) || err).split('\n')[0].slice(0, 200), seconds: 0, moves: {}, plan: { done: [], at: null }, facts: {}, series: [] };
      } finally {
        fs.closeSync(traceFile);
      }
      const shots = fs.existsSync(path.join(rdir, 'shots')) ? fs.readdirSync(path.join(rdir, 'shots')).sort() : [];
      const size = game ? game.size : { id: deviceId, label: deviceId };
      const report = buildReport({ runId, game: req.game, path: req.path, kind: req.kind, prompt: req.prompt, size, side: variant.name, commit, branch, started, out, harness, problems: game ? game.problems : [], shots, known, noScript: !scripted });
      writeReport(rdir, report);
      writeJson(path.join(home, 'latest.json'), Object.assign(latest, { state: 'done', verdict: report.verdict, exit: report.exit }));
      reports.push(report);
      if (game) await game.close().catch(() => {});
      notes.runs = (notes.runs || 0) + 1;
      saveStats(dir, stats);
      saveNotes(dir, notes);
      if ((WORST[report.exit] || 0) > (WORST[worst] || 0)) worst = report.exit;
      const c = report.counts;
      log(`${deviceId}: ${report.verdict} (exit ${report.exit}), ${report.coverage.screens} screens, ${report.coverage.moves} moves; ${c.problem || 0} problems, ${(c.layout || 0) + (c.covered || 0) + (c.dead || 0)} leads${c.stuck ? ', stuck' : ''}. ${path.relative(process.cwd(), rdir)}/report.md`);
    }
  } finally {
    await site.close();
  }
  return { reports, exit: worst };
}

/** Plays the planted page in selftest/ and checks that every planted fault is found. Returns the number of misses. */
export async function selftest(log = console.log) {
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'playtest-selftest-'));
  try {
    const config = { serve: path.join(HERE, 'selftest'), allowHosts: [] };
    const req = { config: path.join(HERE, 'selftest', 'x.mjs'), game: 'selftest', path: '/', kind: 'test', devices: ['iphone-14-up'], seconds: 40, seed: 'selftest', explore: 0, harness: path.join(HERE, 'selftest', 'harness.mjs'), prompt: '' };
    const { reports } = await playRequest(req, { config, home: tmp, quiet: true, log: () => {} });
    const r = reports[0];
    const has = (kind, re) => r.findings.some((f) => f.kind === kind && re.test(f.what + ' ' + (f.detail || '')));
    const want = [
      ['a script error from the planted button', has('problem', /planted script error/)],
      ['the request to another site, refused', has('problem', /another site.*example\.invalid|example\.invalid/)],
      ['the broken picture', has('problem', /broken picture|missing\.png/)],
      ['the control that does nothing never worked', r.moves.some((m) => m.name === 'press_does_nothing' && m.tried >= 1 && m.worked === 0)],
      ['a size walk rule on a new screen', has('layout', /AF-/)],
      ['the second screen was found', r.coverage.screens >= 2],
      ['the project metrics were charted', r.stats.metrics.includes('coins') && r.stats.series.length >= 5],
      ['live.json was written', fs.existsSync(path.join(tmp, 'selftest', 'runs', r.runId, 'live.json'))],
      ['report.md was written', fs.existsSync(path.join(tmp, 'selftest', 'runs', r.runId, 'report.md'))],
    ];
    let miss = 0;
    for (const [what, ok] of want) { log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) miss++; }
    if (miss) log(JSON.stringify({ end: r.end, note: r.note, counts: r.counts, findings: r.findings.map((f) => f.kind + ': ' + f.what), moves: r.moves }, null, 1));
    return miss;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// Run the requested playtest and write its evidence.
async function main(argv) {
  const cmd = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'play';
  const rest = cmd === 'play' && argv[0] !== 'play' ? argv : argv.slice(1);
  const a = args(rest);
  if (cmd === 'memory') {
    const home = homeDir();
    const list = rest[0] && !rest[0].startsWith('--') ? [rest[0]] : (fs.existsSync(home) ? fs.readdirSync(home).filter((n) => GAME_ID.test(n)) : []);
    console.log('The play tester\'s memory: ' + home);
    for (const g of list) { const s = state(gameDir(home, g)); console.log(`  ${g.padEnd(12)} ${s.runs} runs, ${s.screens} screens, ${s.moves} moves learned on ${s.situations} screens`); }
    if (!list.length) console.log('  nothing yet: the first run of a game starts as on a new game');
    return 0;
  }
  if (cmd === 'forget') {
    if (!rest[0]) { console.error('forget which game?'); return 2; }
    const moved = forget(homeDir(), rest[0]);
    console.log(moved.length ? 'Moved aside (not deleted): ' + moved.join(', ') + ' into ' + path.join(homeDir(), '.reset-backup', rest[0]) : 'Nothing to forget for ' + rest[0]);
    return 0;
  }
  if (cmd === 'selftest') { const miss = await selftest(); console.log(miss ? miss + ' missed' : 'every planted fault was found'); return miss ? 1 : 0; }
  if (cmd === 'play') {
    const { MATRIX } = await import('./engine.mjs');
    let req;
    try { req = requestFrom(rest, MATRIX.devices.map((d) => d.id)); } catch (err) { console.error(err.message); return 2; }
    if (!fs.existsSync(req.config)) { console.error('no ' + req.config + ': the setup page writes it (Device review), or copy harness/adaptive/adaptive.config.example.mjs'); return 2; }
    const r = await playRequest(req, { quiet: a.has('--quiet') });
    return r.exit;
  }
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).slice(0, 20).map((l) => l.slice(3)).join('\n'));
  return 2;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main(process.argv.slice(2)).then((code) => process.exit(code), (err) => { console.error('The play tester could not run: ' + ((err && err.stack) || err)); process.exit(1); });
