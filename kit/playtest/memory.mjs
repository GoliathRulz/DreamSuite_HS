// Flow: Load previous observations and persist what the current session learned.
// Works with: the playtest runtime and observation history.
// harness/playtest/memory.mjs - WHAT THE PLAY TESTER REMEMBERS ABOUT EACH GAME between runs, on the machine that plays.
//
// The idea is Autopilot's (autopilot/memory.py: a folder a game's runs learn into, reset by moving it aside, never
// deleting it); the code is ours. The memory never goes in git and never to the game server: it stays on the machine
// that plays.
//
//   <home>/<game>/stats.json      the picker's counts: which move worked how often, on which screen (picker.mjs)
//   <home>/<game>/notes.json      what the runs saw: every screen (its label, first and last seen), every control that
//                                 has never done anything, and how many runs there were
//   <home>/<game>/runs/<run id>/  each run's trace.jsonl, report.json, report.md and pictures (report.mjs)
//
// <home> is PLAYTEST_HOME, else playtest-report/ in the project (the setup page adds it to .gitignore). Files are
// written whole and renamed into place (a crash leaves the old copy), folders 0700, files 0600.
// NOTHING IS DELETED HERE: forget() moves a game's memory to <home>/.reset-backup/<game>/<time>/, and old runs stay
// until the owner removes them.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Format for identifying the game being tested.
export const GAME_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
// Valid run identifiers used for saved observations.
const RUN_ID = /^\d{8}-\d{6}-[0-9a-f]{6}$/;
// Files and folders containing learned observations.
const LEARNED = ['stats.json', 'notes.json', 'runs'];
// Backup location used when resetting observations.
export const RESET_BACKUP = '.reset-backup';

// Locate the storage directory for learned playtest data.
export function homeDir(env = process.env) {
  return path.resolve(env.PLAYTEST_HOME || path.join(process.cwd(), 'playtest-report'));
}

/** The folder of one game's memory (made 0700 when missing). game: a page folder's name, e.g. "mirelight", or
 * "main". */
export function gameDir(home, game) {
  if (!GAME_ID.test(String(game || ''))) throw new Error('a game is named by letters, digits and dashes: ' + JSON.stringify(game));
  const dir = path.join(home, game);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

// Load saved observations from a structured file.
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) {
    if (err && err.code === 'ENOENT') return fallback;
    // a damaged book is left where it is for a person to look at, and the run starts as on a new game
    const aside = file + '.damaged-' + Date.now();
    try { fs.renameSync(file, aside); } catch (e) { /* leave it */ }
    return fallback;
  }
}

/** Writes JSON whole: to a temp file beside it, then renamed over it (0600). */
export function writeJson(file, value) {
  const tmp = file + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export const loadStats = (dir) => readJson(path.join(dir, 'stats.json'), {});
export const saveStats = (dir, stats) => writeJson(path.join(dir, 'stats.json'), stats);
export const loadNotes = (dir) => Object.assign({ runs: 0, screens: {}, dead: {} }, readJson(path.join(dir, 'notes.json'), {}));
export const saveNotes = (dir, notes) => writeJson(path.join(dir, 'notes.json'), notes);

/** A new run id: the time (UTC) and six hex characters, e.g. 20261101-031500-a1b2c3. */
export function newRunId(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}-${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}-${crypto.randomBytes(3).toString('hex')}`;
}

/** The folder of one run (made 0700, with its pictures folder). */
export function runDir(dir, runId) {
  if (!RUN_ID.test(String(runId))) throw new Error('not a run id: ' + JSON.stringify(runId));
  const out = path.join(dir, 'runs', runId);
  fs.mkdirSync(path.join(out, 'shots'), { recursive: true, mode: 0o700 });
  return out;
}

/** A summary of a game's memory: { runs, screens, moves, situations }. All 0 means the next run starts as on a new
 * game. */
export function state(dir) {
  const stats = loadStats(dir);
  const notes = loadNotes(dir);
  let runs = 0;
  try { runs = fs.readdirSync(path.join(dir, 'runs')).filter((n) => RUN_ID.test(n)).length; } catch (err) { runs = 0; }
  const situations = Object.keys(stats).length;
  const moves = Object.values(stats).reduce((t, s) => t + Object.keys(s).length, 0);
  return { runs, screens: Object.keys(notes.screens || {}).length, moves, situations };
}

/**
 * Forgets what a game's runs learned, so the next run starts as on a new game: stats.json, notes.json and runs/ are
 * each renamed into <home>/.reset-backup/<game>/<time>/ (never copied, never deleted). All or nothing: when one cannot
 * move, those already moved are put back and the error is thrown. Returns the names moved.
 */
export function forget(home, game) {
  const dir = gameDir(home, game);
  const names = LEARNED.filter((n) => fs.existsSync(path.join(dir, n)));
  if (!names.length) return [];
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  let backup = path.join(home, RESET_BACKUP, game, stamp);
  for (let n = 1; fs.existsSync(backup); n++) backup = path.join(home, RESET_BACKUP, game, stamp + '-' + n);
  fs.mkdirSync(backup, { recursive: true, mode: 0o700 });
  const done = [];
  try {
    for (const n of names) { fs.renameSync(path.join(dir, n), path.join(backup, n)); done.push(n); }
  } catch (err) {
    for (const n of done.reverse()) fs.renameSync(path.join(backup, n), path.join(dir, n));
    fs.rmdirSync(backup);
    throw err;
  }
  return names;
}
