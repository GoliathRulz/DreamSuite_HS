// Flow: Find saved game sessions and present their measurements and screenshots.
// Works with: the administrative dashboard and project state.
// harness/admin/playtest.mjs - PLAY TESTS: the play tester's runs (harness/playtest/, `npm run playtest`), read by the
// Admin (/playtest.html) and by anything else that shows them. The play tester writes playtest-report/latest.json (the
// run playing now, or the last one) and playtest-report/<game>/runs/<run id>/ (report.json once a run ends, live.json
// once a second while it plays, shots/*.jpg). This file only reads that one fixed folder of the project: a game and a
// run are named by the play tester's own patterns, and a picture is asked for by its number, never by a path.
import fs from 'node:fs';
import path from 'node:path';

// Report directory searched for recorded games.
export const HOME = 'playtest-report';
// Pattern for valid game directory names.
const GAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
// Pattern for identifying saved run folders.
const RUN = /^\d{8}-\d{6}-[0-9a-f]{6}$/;
// Filename pattern for captured game screens.
const SHOT = /^[0-9]{2}-[a-z0-9-]{1,40}\.jpg$/;
// Size ceiling for reading playtest reports.
const MAX_JSON = 4 * 1024 * 1024;
// Maximum bytes served for one captured image.
const MAX_SHOT = 8 * 1024 * 1024;
// Limit on recent runs returned for review.
const MAX_RUNS = 60;
// Character budget for displayed report excerpts.
const MAX_TEXT = 300;
// Sample limit for charting playtest measurements.
const MAX_POINTS = 1200;
const clip = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** True when f, links followed, is inside the project's playtest-report folder (which must itself be inside root). */
function inside(root, f) {
  try {
    const r = fs.realpathSync(root) + path.sep;
    const home = fs.realpathSync(path.join(root, HOME));
    return home.startsWith(r) && fs.realpathSync(f).startsWith(home + path.sep);
  } catch (err) { return false; }
}

// Read a saved playtest result as structured data.
function readJson(root, f) {
  try {
    if (!inside(root, f)) return null;
    const st = fs.lstatSync(f);
    if (!st.isFile() || st.size > MAX_JSON) return null;
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (err) { return null; }
}

// Collect the available runs for a game.
function runsOf(root, game) {
  try { return fs.readdirSync(path.join(root, HOME, game, 'runs')).filter((n) => RUN.test(n)).sort().reverse(); } catch (err) { return []; }
}

/** One series made safe: points of { t, own: { screens, moves, worked }, m: { name: number } }, at most MAX_POINTS. */
function seriesOf(s) {
  const pts = Array.isArray(s) ? s.slice(-MAX_POINTS) : [];
  return pts.map((p) => {
    const m = {};
    for (const [k, v] of Object.entries((p && p.m) || {}).slice(0, 12)) if (/^[A-Za-z][A-Za-z0-9 _-]{0,31}$/.test(k) && Number.isFinite(Number(v))) m[k] = Number(v);
    const own = (p && p.own) || {};
    return { t: num(p && p.t), own: { screens: num(own.screens), moves: num(own.moves), worked: num(own.worked) }, m };
  });
}

// Reduce a run to its report fields.
function summary(root, game, runId) {
  const dir = path.join(root, HOME, game, 'runs', runId);
  const r = readJson(root, path.join(dir, 'report.json'));
  if (r) {
    return { game, runId, state: 'done', device: clip(r.size && r.size.id), deviceName: clip(r.size && r.size.label), kind: clip(r.kind), side: clip(r.side), started: clip(r.started),
      seconds: num(r.seconds), verdict: clip(r.verdict), exit: num(r.exit), end: clip(r.end), counts: Object.fromEntries(Object.entries(r.counts || {}).slice(0, 8).map(([k, v]) => [clip(k), num(v)])),
      screens: num(r.coverage && r.coverage.screens), moves: num(r.coverage && r.coverage.moves), worked: num(r.coverage && r.coverage.worked) };
  }
  const l = readJson(root, path.join(dir, 'live.json'));
  if (!l) return null;
  const last = Array.isArray(l.series) && l.series.length ? l.series[l.series.length - 1] : { own: {} };
  return { game, runId, state: 'playing', device: clip(l.device), deviceName: clip(l.device), kind: clip(l.kind), side: '', started: clip(l.started), seconds: num(last.t),
    verdict: 'playing', exit: null, end: '', counts: { problem: num(l.problems) }, screens: num(last.own && last.own.screens), moves: num(last.own && last.own.moves), worked: num(last.own && last.own.worked) };
}

/** What the page lists: every run, newest first (at most MAX_RUNS), and which run is playing now. */
export function playtestView(root) {
  const home = path.join(root, HOME);
  let games = [];
  try { games = fs.readdirSync(home).filter((n) => GAME.test(n)); } catch (err) { return { found: false, runs: [], latest: null, installed: fs.existsSync(path.join(root, 'harness', 'playtest', 'play.mjs')) }; }
  const all = [];
  for (const g of games) for (const id of runsOf(root, g).slice(0, MAX_RUNS)) all.push([g, id]);
  all.sort((a, b) => (a[1] < b[1] ? 1 : -1));
  const runs = all.slice(0, MAX_RUNS).map(([g, id]) => summary(root, g, id)).filter(Boolean);
  const l = readJson(root, path.join(home, 'latest.json'));
  const latest = l && GAME.test(String(l.game)) && RUN.test(String(l.runId)) ? { game: l.game, runId: l.runId, state: l.state === 'playing' ? 'playing' : 'done' } : null;
  return { found: runs.length > 0, runs, latest, installed: fs.existsSync(path.join(root, 'harness', 'playtest', 'play.mjs')) };
}

/** One run in full: its summary (moves is the count), its numbers over time, findings, moveList (each move's record)
 * and
 * how many pictures. */
export function playtestRun(root, game, runId) {
  if (!GAME.test(String(game)) || !RUN.test(String(runId))) return null;
  const dir = path.join(root, HOME, game, 'runs', runId);
  const s = summary(root, game, runId);
  if (!s) return null;
  const r = readJson(root, path.join(dir, 'report.json'));
  const l = r ? null : readJson(root, path.join(dir, 'live.json'));
  const src = r ? (r.stats || {}) : (l || {});
  const series = seriesOf(src.series);
  const metrics = [...new Set(series.flatMap((p) => Object.keys(p.m)))].slice(0, 12);
  const out = Object.assign({}, s, { series, metrics, shots: shotsOf(root, game, runId).length });
  if (r) {
    out.note = clip(r.note);
    out.findings = (Array.isArray(r.findings) ? r.findings : []).slice(0, 80).map((f) => ({ kind: clip(f.kind), what: clip(f.what), where: clip(f.where), detail: clip(f.detail) }));
    out.moveList = (Array.isArray(r.moves) ? r.moves : []).slice(0, 40).map((m) => ({ name: clip(m.name), tried: num(m.tried), worked: num(m.worked), failed: num(m.failed), ms: num(m.ms) }));
    out.plan = { done: (r.plan && Array.isArray(r.plan.done) ? r.plan.done : []).slice(0, 40).map(clip), at: clip(r.plan && r.plan.at) };
  } else {
    out.findings = []; out.moveList = [];
    out.plan = { done: (l.plan && Array.isArray(l.plan.done) ? l.plan.done : []).slice(0, 40).map(clip), at: clip(l.plan && l.plan.at) };
  }
  return out;
}

// List the screenshots attached to a run.
function shotsOf(root, game, runId) {
  try { return fs.readdirSync(path.join(root, HOME, game, 'runs', runId, 'shots')).filter((n) => SHOT.test(n)).sort().slice(0, 40); } catch (err) { return []; }
}

/** A picture's bytes by its number in the run's list; null when none. Only JPEGs inside that run's own shots folder. */
export function playtestShot(root, game, runId, i) {
  const n = Number(i);
  if (!GAME.test(String(game)) || !RUN.test(String(runId)) || !Number.isInteger(n) || n < 0) return null;
  const name = shotsOf(root, game, runId)[n];
  if (!name) return null;
  const folder = path.join(root, HOME, game, 'runs', runId, 'shots');
  const f = path.join(folder, name);
  try {
    if (!inside(root, f) || !fs.realpathSync(f).startsWith(fs.realpathSync(folder) + path.sep)) return null;
    const st = fs.lstatSync(f);
    if (!st.isFile() || st.size > MAX_SHOT) return null;
    const b = fs.readFileSync(f);
    return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? b : null;
  } catch (err) { return null; }
}
