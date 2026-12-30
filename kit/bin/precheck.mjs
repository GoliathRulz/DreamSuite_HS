// Flow: Select required suites, schedule available lanes and preserve the run record.
// Works with: ./checkout-bytes.mjs, ./hybrid-sig.mjs, ./headless-environment.mjs.
// harness/bin/precheck.mjs - OUR OWN CHECKS BEFORE THE HOSTED CI, logged in the Harness Console (`npm run
// harness:check`).
// This is step 1 of the spending procedure (HARNESS.md) as one command, on whatever machine runs it: an AI agent's
// session, a build box, a laptop.
//
//   npm run harness:check                         the suites that read the changed files, and the alwaysRun suites
//   npm run harness:check -- --all                every suite in harness.config.json
//   npm run harness:check -- check:a check:b      these suites only
//   npm run harness:check -- --dry --why          which suites, and why each, without running them
// npm run harness:check -- --pr 12              name the pull request (else the console matches it by commit and
// branch)
//   npm run harness:check -- --base origin/main   what "changed" is measured against (default: origin/<defaultBranch>)
//   npm run harness:check -- --no-keep            run every picked suite, even one whose pass here still holds
//   npm run harness:check -- --no-send            run and keep the local log, send nothing
// npm run harness:check -- --cloud-why "..."     in a cloud session: why the owner's machine cannot take this run (R-1)
// npm run harness:check -- --lanes=2            how many suites run side by side (default 4 on 16+ threads, else 1;
// P-41)
//
// WHICH SUITES (the default): the alwaysRun suites, which run every time, then each suite that READ something this
// change touched, by its read map: the files, folders and npm script the suite read on its last traced run (this
// machine's own, else the gate's newest, which the console keeps), compared between the merge base and the tree on disk
// now (committed, staged, unstaged and new). A suite with no map yet, or whose trace was incomplete, RUNS: when the
// evidence is missing, the harness checks more, never less (LESSONS.md P-16).
// THEN THE KEEP RULE (LESSONS.md P-4): a picked suite that passed on this machine less than freshHours ago, with every
// file it read unchanged and the same tools, keeps that pass and is not run again (`kept`). alwaysRun suites never keep
// one. Every suite this runner starts is traced (harness/bin/trace-reads.cjs, as on the hosted CI) and its reads and
// result are kept in .harness/local-map.json.
//
// EACH SUITE STARTS WITH NO resetPaths FOLDERS, as on the hosted CI. The folders this machine had are moved aside first
// and put back at the end, also on Ctrl+C. It refuses to run where a refuseOnEnv variable is set (a production host):
// there those folders hold real data.
//
// A pass that skipped a part is not a pass: a suite whose output has a line starting "skip  " (two spaces) or
// "(skipped:" is counted as NOT RUN IN FULL, and the run fails (LESSONS.md T-24).
//
// THE LOG: every run is written to .harness/runs.jsonl (git-ignored), with each suite's output in .harness/logs/. Each
// run starts by tidying it: log folders older than 14 days go, and runs.jsonl keeps its newest 500 runs (LESSONS.md
// W-14). HARNESS_HOME puts that folder somewhere else. With HARNESS_KEY and HARNESS_URL set, each run is also sent to
// the console: "running" at the start, the outcome at the end. Exit 1 when a suite failed, so it can stand in front of
// a push.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { requireCheckoutBytes } from './checkout-bytes.mjs';
import { signedRun } from './hybrid-sig.mjs';
import { requireHeadlessEnvironment } from './headless-environment.mjs';
import { loadConfig, keyFiles, productionMarker, ROOT as HARNESS_ROOT } from './config.mjs';
import { indexState, parseTrace, scriptsGap, recordEntries, choose as keepChoose, fingerprint, sameFingerprint, chromeVersion } from './proven-suites.mjs';
import { send, sayResult, tailOf, getMap, getFlow, expandMap } from './send-run.mjs';
import { suiteEnv, leftIn, removeAll, chromeKillsWithoutStop } from './suite-env.mjs';
import { meter, meterHere, usualCosts, faultsOf, notesOf, isHeavy, estimate, overEstimate, takeSlot, releaseSlot, waitIdle, otherWork } from './suite-cost.mjs';

// Days to retain detailed execution logs.
export const LOG_DAYS = 14;
// Recent results to keep in the run ledger.
export const KEEP_RUNS = 500;

// Project location used for local checks.
const ROOT = process.env.HARNESS_ROOT ? path.resolve(process.env.HARNESS_ROOT) : HARNESS_ROOT;
// Directory containing the local run history.
const HOME = process.env.HARNESS_HOME ? path.resolve(process.env.HARNESS_HOME) : path.join(ROOT, '.harness');
const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (err) { return ''; } };
const gitRaw = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 << 20 }); } catch (err) { return ''; } };

// Move a working directory between suite runs.
function moveDir(from, to) {
  try { fs.renameSync(from, to); } catch (err) {
    if (err.code !== 'EXDEV') throw err;
    fs.cpSync(from, to, { recursive: true, preserveTimestamps: true });
    fs.rmSync(from, { recursive: true, force: true });
  }
}

/** Old log folders out, and runs.jsonl down to its newest KEEP_RUNS. A kept-aside data folder is never touched. */
export function tidyHome(home, now) {
  let logs = 0, runs = 0;
  const dir = path.join(home, 'logs');
  let names = [];
  try { names = fs.readdirSync(dir); } catch (err) { names = []; }
  for (const n of names) {
    const p = path.join(dir, n);
    try {
      const st = fs.statSync(p);
      if (st.isDirectory() && now - st.mtimeMs > LOG_DAYS * 86400000) { fs.rmSync(p, { recursive: true, force: true }); logs++; }
    } catch (err) { /* gone already */ }
  }
  const file = path.join(home, 'runs.jsonl');
  try {
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    if (lines.length > KEEP_RUNS) {
      const tmp = file + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, lines.slice(-KEEP_RUNS).join('\n') + '\n');
      fs.renameSync(tmp, file);
      runs = lines.length - KEEP_RUNS;
    }
  } catch (err) { /* no log yet */ }
  return { logs, runs };
}

/** Every file that differs from the merge base: committed, staged, unstaged and new. NUL-separated (`-z`), so a name
 *  with a space, a quote or a letter outside ASCII comes back as itself, never in git's quoted form. */
export function changedFiles(base) {
  const out = new Set();
  const mb = git('merge-base', 'HEAD', base);
  const add = (text) => { for (const f of String(text || '').split('\0')) if (f) out.add(f); };
  if (mb) add(gitRaw('diff', '--name-only', '-z', mb, 'HEAD'));
  add(gitRaw('diff', '--name-only', '-z', 'HEAD'));
  add(gitRaw('diff', '--name-only', '-z', '--cached'));
  add(gitRaw('ls-files', '-z', '--others', '--exclude-standard'));
  return [...out].sort();
}

/** The first read-map key whose value differs between two states, or null. A key either side cannot read counts. */
export function firstChanged(keys, before, now) {
  for (const k of keys) {
    let a, b;
    try { a = before.value(k); b = now.value(k); } catch (err) { return k; }
    if (a !== b) return k;
  }
  return null;
}

/** Each suite's read map: this machine's own trace when it passed, else the gate's, else this machine's last. */
export function mapsFor(names, book, gate) {
  const out = new Map();
  const local = (e, what) => ({ keys: Object.keys(e.inputs || {}), opaque: !!(e.opaque && e.opaque.length), from: what + ' ' + String(e.at || '').slice(0, 16).replace('T', ' ') + 'Z' });
  for (const s of names) {
    const e = book && book[s];
    if (e && e.result === 'pass' && e.inputs) out.set(s, local(e, 'its trace here,'));
    else if (gate && gate.has(s)) out.set(s, Object.assign({ from: 'the gate\'s trace' }, gate.get(s)));
    else if (e && e.inputs) out.set(s, local(e, 'its last trace here,'));
  }
  return out;
}

/**
 * The suites to run, each with why. opts: { all, only, changedScripts, maps, reach, always, force }. A suite with no
 * map,
 * or a map whose trace was incomplete, runs: the harness never guesses a suite out. `force` (suite -> why) holds the
 * suites the Flow log tightened after the precheck let them through (console/flow.mjs, LESSONS.md P-42): they run
 * every time until their date, and never keep an older pass.
 */
export function pick(order, changed, opts) {
  const o = opts || {};
  const always = o.always || new Set();
  const out = [];
  for (const s of order) {
    if (o.only && o.only.length) { if (o.only.includes(s)) out.push({ s, why: 'named' }); continue; }
    if (o.all) { out.push({ s, why: typeof o.all === 'string' ? o.all : 'every suite (--all)' }); continue; }
    if (always.has(s)) { out.push({ s, why: 'runs on every push (alwaysRun)' }); continue; }
    if (o.force && o.force.has(s)) { out.push({ s, why: 'the Flow log tightened it: ' + o.force.get(s) + ' (P-42)' }); continue; }
    if ((o.changedScripts || []).includes(s)) { out.push({ s, why: 'its npm script changed' }); continue; }
    const m = o.maps && o.maps.get(s);
    if (!m) { out.push({ s, why: 'no read map yet: it runs, and its trace makes one' }); continue; }
    if (m.opaque) { out.push({ s, why: 'its trace is incomplete (it runs a program or reads the network), so it always runs' }); continue; }
    const hit = o.reach ? o.reach(m.keys) : (changed.length ? 'unknown' : null);
    if (hit) out.push({ s, why: 'it read ' + hit.slice(2) + ', which changed (' + m.from + ')' });
  }
  return out;
}

// Determine whether prior results remain usable here.
export function keepHere(picked, book, state, fp, now, freshHours, always) {
  const usable = {};
  for (const [s, e] of Object.entries(book || {})) if (sameFingerprint(e.fp, fp)) usable[s] = e;
  return keepChoose(picked, [{ fingerprint: fp, suites: usable }], state, fp, now, freshHours, always);
}

/**
 * WHY NO PASS HERE IS KEPT, SAID ONCE (rule P-4): a pass under freshHours old made under another identity (another
 * Node, Chrome or key file) is never kept, and a run that ran everything for that reason said nothing, so its owner
 * asked whether a keep was lost. Returns { suites, parts: [[part, count]] }, most common first, or null. It only says.
 */
export function keepLost(picked, book, fp, now, freshHours = 24, always = new Set()) {
  if (!fp) return null;
  const parts = new Map();
  let suites = 0;
  for (const s of picked) {
    const e = book && book[s];
    if (always.has(s) || !e || e.result !== 'pass' || !e.fp || now - Date.parse(e.at || 0) >= freshHours * 3600e3 || sameFingerprint(e.fp, fp)) continue;
    const differ = [...new Set(Object.keys(fp).concat(Object.keys(e.fp)))].filter((k) => JSON.stringify(e.fp[k]) !== JSON.stringify(fp[k]));
    if (!differ.length) continue;
    suites++;
    for (const k of differ) parts.set(k, (parts.get(k) || 0) + 1);
  }
  return suites ? { suites, parts: [...parts].sort((a, b) => b[1] - a[1]) } : null;
}

// Load the record of recent local passes.
export function readBook(home) {
  try { const b = JSON.parse(fs.readFileSync(path.join(home, 'local-map.json'), 'utf8')); return b && b.v === 1 && b.suites ? b.suites : {}; } catch (err) { return {}; }
}
/**
 * THE LIVE FILE: .harness/live.json, the run playing now, rewritten whole as each suite starts and
 * ends, so a screen on this machine can draw the run as it goes (the Admin's Logic map, the desktop studio). It holds
 * only what the console is told anyway: the run's ref, when it started, why each suite was picked and each one's
 * state (waiting, running, pass, fail, kept, skip) and seconds. Never a key, a variable or a log line.
 */
export function liveOf(run, picked, running, state) {
  const done = new Map(run.suites.map((x) => [x.s, x]));
  return {
    v: 1, ref: run.ref, kind: run.kind, started: run.started, state, result: state === 'done' ? run.result : null,
    branch: run.git && run.git.branch, commit: run.git && run.git.commit ? String(run.git.commit).slice(0, 12) : null,
    estimate: run.estimate || null, running,
    suites: picked.map((p) => {
      const d = done.get(p.s);
      // running: the suites running now, "check:a, check:b" when lanes run them side by side (P-41)
      return { s: p.s, why: String(p.why || '').slice(0, 200), state: d ? d.r : String(running || '').split(', ').includes(p.s) ? 'running' : 'waiting', sec: d && d.sec != null ? d.sec : null };
    }),
  };
}
// Publish progress for the active precheck.
export function writeLive(home, live) {
  try {
    const file = path.join(home, 'live.json');
    const tmp = file + '.' + process.pid + '.tmp';
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(live));
    fs.renameSync(tmp, file);
  } catch (err) { /* the run never fails for its live file */ }
}
// Persist the local record of suite results.
function writeBook(home, suites) {
  const file = path.join(home, 'local-map.json');
  const tmp = file + '.' + process.pid + '.tmp';
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify({ v: 1, suites }));
  fs.renameSync(tmp, file);
}

/** The lines where a suite says it skipped a part. Any one makes its pass "not run in full". */
export function skipLines(text) {
  return String(text || '').replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/)
    .filter((l) => /^\s*skip {2}\S/.test(l) || /^\s*\(skipped:/.test(l)).map((l) => l.trim().slice(0, 400));
}

/** A temporary git index: `rev`'s tree, or (no rev) the tree on disk now, new files included. */
function tempIndex(rev) {
  const file = path.join(os.tmpdir(), 'harness-index-' + process.pid + '-' + crypto.randomBytes(4).toString('hex'));
  const env = Object.assign({}, process.env, { GIT_INDEX_FILE: file });
  const done = () => { try { fs.rmSync(file, { force: true }); } catch (err) { /* gone */ } };
  try {
    if (rev) execFileSync('git', ['read-tree', rev], { cwd: ROOT, env, stdio: 'ignore' });
    else {
      const idx = path.resolve(ROOT, git('rev-parse', '--git-path', 'index'));
      if (fs.existsSync(idx)) fs.copyFileSync(idx, file);
      execFileSync('git', ['add', '-A'], { cwd: ROOT, env, stdio: 'ignore' });
    }
    return { env, done };
  } catch (err) { done(); return null; }
}
// Get the tree identity for a revision.
function treeOf(idx) {
  try { return idx ? execFileSync('git', ['write-tree'], { cwd: ROOT, env: idx.env, encoding: 'utf8' }).trim() : null; } catch (err) { return null; }
}

// Identify the machine running the precheck.
function machine() {
  let osName = os.type() + ' ' + os.release();
  try { const m = /PRETTY_NAME="([^"]+)"/.exec(fs.readFileSync('/etc/os-release', 'utf8')); if (m) osName = m[1]; } catch (err) { /* not Linux */ }
  const chrome = chromeVersion();
  return { machine: os.hostname().slice(0, 60), os: osName, node: process.versions.node, chrome: chrome === 'none' ? '' : chrome, cores: os.cpus().length };
}

// Classify the environment for reporting this run.
function placeHere(env) {
  const p = String(env.HARNESS_PLACE || '').toLowerCase();
  if (['cloud', 'own-runner', 'local'].includes(p)) return p;
  return env.CLAUDE_CODE_REMOTE === 'true' || env.CODESPACES === 'true' ? 'cloud' : 'local';
}

/** R-1: "local" is the owner's machine. A precheck that reports, started in a cloud session, says why that machine
 *  cannot take it (overloaded or unreachable); the reason goes in its record. Returns the refusal, or null. */
export function cloudRefusal(place, o) {
  if (place !== 'cloud' || !o.send || o.dry || o.cloudWhy) return null;
  return 'This is a cloud session, and "local" means the owner\'s machine (LESSONS.md R-1): run the precheck there. Only when it is overloaded or cannot be reached, run it here with --cloud-why "<why>"; the reason goes in the run\'s record.';
}

// Parse suite selection and execution options.
export function parseArgs(argv) {
  const o = { all: false, dry: false, why: false, send: true, keep: true, pr: null, base: null, only: [], cloudWhy: null, lanes: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--all') o.all = true;
    else if (a === '--dry') o.dry = true;
    else if (a === '--why') o.why = true;
    else if (a === '--no-send') o.send = false;
    else if (a === '--no-keep') o.keep = false;
    else if (a === '--pr') o.pr = Number(argv[++i]) || null;
    else if (a === '--base') o.base = argv[++i] || null;
    else if (a === '--cloud-why') o.cloudWhy = String(argv[++i] || '').trim() || null;
    else if (/^--lanes=[1-8]$/.test(a)) o.lanes = Number(a.slice(8));
    else if (/^check:[a-z0-9-]+$/.test(a)) o.only.push(a);
    else { console.error('unknown argument: ' + a); process.exit(2); }
  }
  return o;
}

// LANES (LESSONS.md P-41): one suite at a time leaves most of a big machine idle while the gate runs lanes side by
// side. Up to N suites run at once, each lane in its own worktree of the same commit (lane 0 is this checkout), so no
// suite sees another's resetPaths or files; a heavy suite still takes a machine slot and a needs-idle suite runs
// alone. N is --lanes=N, else HARNESS_LANES, else 4 on a machine of 16 threads or more and 1 below that or on Windows
// (its heavy slots do not hold). HARNESS_LANES=1 is the rollback. A checkout with uncommitted work runs one lane.
export function laneCount(o, cpus, env = process.env, platform = process.platform) {
  if (o && o.lanes) return o.lanes;
  if (/^[1-8]$/.test(String(env.HARNESS_LANES || ''))) return Number(env.HARNESS_LANES);
  return (cpus || 1) >= 16 && platform !== 'win32' ? 4 : 1;
}
/** Beside the checkout, never inside it (a suite that walks the repository would find them) nor in the temp folder (a
 * trace counts what is under its root as the repository's). */
export function laneHome(root) { return path.join(path.dirname(root), '.' + path.basename(root) + '-lanes'); }
// Release the working copies used by parallel lanes.
function dropLanes(roots, dir) {
  for (const d of roots) { try { execFileSync('git', ['worktree', 'remove', '--force', d], { cwd: ROOT, stdio: 'ignore' }); } catch (err) { /* removed below */ } }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) { /* gone */ }
  try { execFileSync('git', ['worktree', 'prune'], { cwd: ROOT, stdio: 'ignore' }); } catch (err) { /* nothing to prune */ }
}
// Prepare isolated working copies for suite execution.
function makeLanes(n, dir, say) {
  const roots = [];
  dropLanes([], dir); // what a run killed hard left behind
  fs.mkdirSync(dir, { recursive: true });
  let pats = '';
  try { pats = execFileSync('git', ['sparse-checkout', 'list'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (err) { pats = ''; }
  for (let i = 1; i < n; i++) {
    const d = path.join(dir, String(i));
    try {
      execFileSync('git', ['worktree', 'add', '-q', '--no-checkout', '--detach', d, 'HEAD'], { cwd: ROOT, stdio: 'ignore' });
      if (pats.trim()) execFileSync('git', ['-C', d, 'sparse-checkout', 'set', '--no-cone', '--stdin'], { input: pats, stdio: ['pipe', 'ignore', 'ignore'] });
      execFileSync('git', ['-C', d, 'checkout', '-q', '--detach', 'HEAD'], { stdio: 'ignore' });
      if (fs.existsSync(path.join(ROOT, 'node_modules'))) fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(d, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
      roots.push(d);
    } catch (err) { say('lane ' + i + ' could not be made (' + String(err && err.message).split('\n')[0] + '), so this run goes on without it (P-41)'); }
  }
  return roots;
}

/** Each suite's usual cost here (LESSONS.md P-26): the medians of its last ten measured runs in runs.jsonl. */
export function costsHere(home) {
  let lines = [];
  try { lines = fs.readFileSync(path.join(home, 'runs.jsonl'), 'utf8').split('\n').filter(Boolean); } catch (err) { return new Map(); }
  const rows = [];
  for (const l of lines) { let r; try { r = JSON.parse(l); } catch (err) { continue; } if (r && !r.stress && Array.isArray(r.suites)) rows.push(...r.suites.filter((x) => x && x.r === 'pass')); }
  return usualCosts(rows);
}

/**
 * A STOPPED RUN KEEPS WHAT IT FINISHED (LESSONS.md P-46). A stop halts the suites running now (each ends as a stop,
 * neither
 * a pass nor a fail, T-12) instead of waiting for them, and the run writes partial-<ref>.json after each suite ends,
 * so a
 * run killed hard before its end still keeps every suite it finished: the next run logs a leftover once and sends it.
 */
const LIVE = new Set();
// Stop active suites when the precheck is cancelled.
export function haltSuites() { let n = 0; for (const c of LIVE) { try { c.kill('SIGTERM'); n++; } catch (err) { /* gone */ } } return n; }
export const partialFile = (home, ref) => path.join(home, 'partial-' + ref + '.json');
// Extract recoverable results from an interrupted run.
export function partialOf(run, rows, now = Date.now()) {
  return { ...run, suites: rows.filter(Boolean), result: 'cancelled', seconds: Math.round((now - Date.parse(run.started)) / 1000), why: run.why + '; stopped before its end, so it holds the suites that finished (P-46)' };
}
// Reuse eligible results from an interrupted precheck.
export function adoptPartials(home) {
  let names = [];
  try { names = fs.readdirSync(home).filter((n) => /^partial-[0-9a-f]+\.json$/.test(n)); } catch (err) { return []; }
  const file = path.join(home, 'runs.jsonl');
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (err) { text = ''; }
  const out = [];
  for (const n of names) {
    const p = path.join(home, n);
    let r = null;
    try { r = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (err) { r = null; }
    if (r && r.ref && !text.includes('"ref":"' + r.ref + '"')) { fs.appendFileSync(file, JSON.stringify(signedRun(r)) + '\n'); out.push(r); }
    fs.rmSync(p, { force: true });
  }
  return out;
}
// Run an individual suite and record its outcome.
function runSuite(s, logFile, env, { root = ROOT, quiet = false } = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const out = fs.createWriteStream(logFile);
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const child = spawn(npm, ['run', '--silent', s], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
    LIVE.add(child);
    // WHAT IT COSTS (LESSONS.md P-26): its whole process tree's CPU, sampled every 2 s (Linux; elsewhere no figure).
    const cost = meterHere() && child.pid ? meter(child.pid).start() : null;
    const done = (ok) => { LIVE.delete(child); out.end(); resolve({ ok, sec: Math.round((Date.now() - t0) / 1000), cost: cost ? cost.stop() : null }); };
    // quiet (lanes, P-41): the output goes to the suite's log only, so suites side by side never interleave on screen
    child.stdout.on('data', (d) => { if (!quiet) process.stdout.write(d); out.write(d); });
    child.stderr.on('data', (d) => { if (!quiet) process.stderr.write(d); out.write(d); });
    child.on('close', (code) => done(code === 0));
    child.on('error', () => done(false));
  });
}

/** The gate's newest read map: from the console, else the copy fetched last time. { map, how }. */
/**
 * THE FLOW LOG'S FORCE LIST (LESSONS.md P-42): the suites the precheck let through lately, from the console, kept here
 * so a run offline still uses the last list until each suite's date. Only suites in harness.config.json count. It can
 * only add suites to a run, never take one away.
 */
export function forceOf(list, entries, now) {
  const out = new Map();
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e || typeof e.s !== 'string' || !list.includes(e.s)) continue;
    const until = Date.parse(e.until);
    if (!Number.isFinite(until) || until <= now) continue;
    out.set(e.s, String(e.why || 'the precheck let it through').slice(0, 160) + ', until ' + new Date(until).toISOString().slice(0, 10));
  }
  return out;
}
// Select checks required by recent missed failures.
async function flowForce(list) {
  const cache = path.join(HOME, 'flow-force.json');
  const r = await getFlow();
  if (r.ok) {
    try { fs.mkdirSync(HOME, { recursive: true }); fs.writeFileSync(cache, JSON.stringify({ at: new Date().toISOString(), force: r.force })); } catch (err) { /* used, not kept */ }
    return forceOf(list, r.force, Date.now());
  }
  try { return forceOf(list, JSON.parse(fs.readFileSync(cache, 'utf8')).force, Date.now()); } catch (err) { return new Map(); }
}

// Load the gate record of suite inputs.
async function gateMap() {
  const cache = path.join(HOME, 'gate-map.json');
  const r = await getMap();
  if (r.ok) {
    try { fs.mkdirSync(HOME, { recursive: true }); fs.writeFileSync(cache, JSON.stringify({ at: r.at, run: r.run, map: r.map })); } catch (err) { /* used, not kept */ }
    return { map: expandMap(r.map), how: 'the gate\'s read map from the console (' + String(r.at || '').slice(0, 16).replace('T', ' ') + 'Z)' };
  }
  try {
    const c = JSON.parse(fs.readFileSync(cache, 'utf8'));
    const m = expandMap(c.map);
    if (m) return { map: m, how: 'the gate\'s read map kept here from ' + String(c.at || '').slice(0, 16).replace('T', ' ') + 'Z' };
  } catch (err) { /* none kept */ }
  return { map: null, how: 'no gate read map yet (' + (r.reason || r.status) + ')' };
}

// Select the required checks and coordinate execution.
async function main() {
  requireHeadlessEnvironment();
  requireCheckoutBytes(ROOT);
  const o = parseArgs(process.argv.slice(2));
  const refusal = cloudRefusal(placeHere(process.env), o);
  if (refusal) { console.error('[harness] ' + refusal); return 2; }
  const config = loadConfig(ROOT);
  const marker = productionMarker(config, process.env);
  if (marker) {
    console.error('[harness] ' + marker + ' is set: this is a production host. The checks empty ' + config.resetPaths.join(', ') + ' before every suite, and here that is real data, so no check runs here.');
    return 2;
  }
  const files = keyFiles(config);
  const always = new Set(config.alwaysRun);
  const list = config.suites;
  if (!list.length) { console.log('[harness] harness.config.json lists no suites yet: add your checks to "suites" (HARNESS.md, step 3 of the install).'); return 0; }
  const unknown = o.only.filter((s) => !list.includes(s));
  if (unknown.length) { console.error('[harness] not in harness.config.json suites: ' + unknown.join(', ')); return 2; }
  // A checkout that fetched only its own branch keeps an old origin/<default>: the change is then measured against an
  // older base and runs more suites than it needs. A run that reports fetches the default branch first; a failed fetch
  // only warns, since an old base can only pick more suites, never fewer (kit 2.2.1).
  if (!o.all && !o.only.length && !o.base && o.send && !o.dry) {
    const ref = 'refs/heads/' + config.defaultBranch;
    try {
      execFileSync('git', ['fetch', '-q', '--no-tags', 'origin', '+' + ref + ':refs/remotes/origin/' + config.defaultBranch], { cwd: ROOT, stdio: ['ignore', 'ignore', 'pipe'], timeout: 120000 });
    } catch (err) { console.error('[harness] could not fetch ' + config.defaultBranch + ', so changes are measured against the copy this checkout has: ' + String(err.stderr || err.message).trim().split('\n')[0]); }
  }
  const base = o.base || (git('rev-parse', '--verify', '-q', 'origin/' + config.defaultBranch) ? 'origin/' + config.defaultBranch : config.defaultBranch);
  const changed = changedFiles(base);
  const mb = git('merge-base', 'HEAD', base);
  let before = {};
  try { before = JSON.parse(git('show', mb + ':package.json') || '{}').scripts || {}; } catch (err) { before = {}; }
  let scripts = {};
  try { scripts = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts || {}; } catch (err) { scripts = {}; }
  const changedScripts = list.filter((s) => before[s] !== scripts[s]);
  const byChange = !o.all && !o.only.length;

  const nowIdx = tempIndex(null);
  const baseIdx = byChange && mb ? tempIndex(mb) : null;
  try {
    let nowState = null, baseState = null;
    try { nowState = nowIdx ? indexState(ROOT, files, nowIdx.env) : null; baseState = baseIdx ? indexState(ROOT, files, baseIdx.env) : null; } catch (err) {
      console.log('[harness] git could not read the tree (' + String(err && err.message).split('\n')[0] + '): every suite runs, and nothing is recorded'); nowState = null; baseState = null;
    }
    const book = readBook(HOME);
    let maps = null;
    if (byChange && nowState && baseState) {
      const g = await gateMap();
      maps = mapsFor(list, book, g.map);
      console.log('[harness] read maps: ' + list.filter((s) => book[s] && book[s].inputs).length + ' suites traced here, and ' + g.how + '; ' + (list.length - maps.size) + ' suites have neither, so they run.');
    }
    const force = byChange ? await flowForce(list) : new Map();
    if (force.size) console.log('[harness] the Flow log runs ' + force.size + ' suite(s) the precheck let through lately: ' + [...force.keys()].join(', '));
    const strict = new Set([...always, ...force.keys()]);
    const picked = pick(list, changed, { force, all: o.all || (byChange && !(nowState && baseState) ? 'every suite: nothing to compare with (no merge base with ' + base + ', or git could not read the tree)' : false), only: o.only, changedScripts, maps, always, reach: maps ? (keys) => firstChanged(keys, baseState, nowState) : null });
    const fp = nowState ? fingerprint(nowState.keys, files) : null;
    const keep = byChange && o.keep && nowState ? keepHere(picked.map((p) => p.s), book, nowState, fp, Date.now(), config.freshHours, strict) : { reused: new Map(), why: new Map() };
    const kept = keep.reused;
    const how = o.all ? 'every suite' : byChange && !(nowState && baseState) ? 'every suite, as there is nothing to compare with' : o.only.length ? 'the named suites' : 'the suites that read what the ' + changed.length + ' changed file' + (changed.length === 1 ? '' : 's') + ' touched (against ' + base + '), and the alwaysRun suites';
    console.log('[harness] ' + picked.length + ' of ' + list.length + ' suites: ' + how + '.' + (kept.size ? ' ' + kept.size + ' of them keep a pass from this machine (every file they read unchanged), so ' + (picked.length - kept.size) + ' run.' : ''));
    const lost = byChange && o.keep && fp ? keepLost(picked.map((p) => p.s).filter((s) => !kept.has(s)), book, fp, Date.now(), config.freshHours, strict) : null;
    if (lost) console.log('[harness] ' + lost.suites + ' suite(s) passed here lately under another identity, so none of those passes is kept: ' + lost.parts.map(([w, n]) => w + ' (' + n + ')').join(', ') + '. It runs them once and keeps from this run on.');
    if (o.why || o.dry) for (const p of picked) console.log('  ' + p.s.padEnd(28) + ' ' + (kept.has(p.s) ? 'kept: passed here at ' + String(kept.get(p.s).at).slice(0, 16).replace('T', ' ') + 'Z, every file it read unchanged' : p.why));
    if (o.dry) return 0;

    const tidy = tidyHome(HOME, Date.now());
    if (tidy.logs || tidy.runs) console.log('[harness] tidied the log folder: ' + tidy.logs + ' old log folder(s), ' + tidy.runs + ' old line(s) of runs.jsonl');
    // a run stopped hard before this one: what it finished is logged and sent now, once (P-46)
    if (o.send) for (const r of adoptPartials(HOME)) { console.log('[harness] a run stopped before its end (' + r.ref.slice(0, 8) + ') left ' + r.suites.filter((x) => x.r === 'pass').length + ' finished pass(es): logged now (P-46)'); console.log(sayResult(await send(r), 'that stopped run')); }
    const run = {
      ref: crypto.randomBytes(12).toString('hex'),
      place: placeHere(process.env),
      ...(o.cloudWhy ? { cloudWhy: o.cloudWhy } : {}),
      kind: 'precheck',
      result: 'running',
      started: new Date().toISOString(),
      seconds: 0,
      why: how,
      where: machine(),
      git: { branch: git('rev-parse', '--abbrev-ref', 'HEAD'), commit: git('rev-parse', 'HEAD'), tree: treeOf(nowIdx) || git('rev-parse', 'HEAD^{tree}') || null, subject: git('log', '-1', '--format=%s'), pr: o.pr, dirty: !!git('status', '--porcelain') },
      // what bin/green-receipt.mjs reads (LESSONS.md P-36): how the suites were chosen, and against which merge base
      scope: { mode: o.all || (byChange && !(nowState && baseState)) ? 'all' : o.only.length ? 'named' : 'changed', base, mergeBase: mb || null, picked: picked.map((p) => p.s) },
      suites: [],
    };
    if (o.send) console.log(sayResult(await send(run), 'the start of this run'));
    const live = (state) => writeLive(HOME, liveOf(run, picked, running, state));

    // The resetPaths folders this machine had, kept aside for the run and put back after it.
    const logs = path.join(HOME, 'logs', run.started.replace(/[:.]/g, '-'));
    fs.mkdirSync(logs, { recursive: true });
    const aside = config.resetPaths.map((p) => ({ live: path.join(ROOT, p), kept: path.join(HOME, 'kept-' + process.pid + '-' + p.replace(/[\\/]/g, '_')), moved: false }));
    for (const a of aside) if (fs.existsSync(a.live)) { moveDir(a.live, a.kept); a.moved = true; console.log('[harness] ' + path.relative(ROOT, a.live) + ' is kept aside in ' + a.kept + ' and comes back at the end'); }
    const clear = (root = ROOT) => { for (const a of aside) { try { fs.rmSync(path.join(root, path.relative(ROOT, a.live)), { recursive: true, force: true }); } catch (err) { /* nothing there */ } } };
    const putBack = () => { clear(); for (const a of aside) if (a.moved && fs.existsSync(a.kept)) { moveDir(a.kept, a.live); a.moved = false; } };
    let stopped = false;
    const onSignal = () => { if (stopped) return; stopped = true; const n = haltSuites(); console.log('[harness] stop requested; ' + n + ' running suite(s) halted, each finished suite keeps its row (P-46)'); };
    process.on('SIGINT', onSignal);
    process.on('SIGTERM', onSignal);

    // The run's own temp folder (T-32): every suite's folder sits in it, and it goes when the run ends.
    const runTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-run-'));
    fs.chmodSync(runTmp, 0o711);   // others may pass through to a suite's folder, never list the run's (T-32)
    const tracer = path.join(ROOT, 'harness', 'bin', 'trace-reads.cjs');
    // NODE_OPTIONS eats a Windows path's backslashes and splits it at a space: forward slashes, in quotes (P-4).
    const preload = '--require=' + JSON.stringify(tracer.replace(/\\/g, '/'));
    const traces = {}, results = {};
    const t0 = Date.now();
    let failed = 0, notRun = 0, mapSaid = false;
    // THE ESTIMATE, THE ALERT AND THE HEAVY SLOTS (LESSONS.md P-26): what this run should take, said before it starts;
    // a line at once when it passes that by a quarter, naming the suite running; a heavy suite waits for a machine
    // slot.
    const costs = costsHere(HOME);
    const toRun = picked.filter((x) => !kept.has(x.s)).map((x) => x.s);
    const est = estimate(toRun, new Map([...costs].map(([s, u]) => [s, u.wallSec])), costs);
    run.estimate = { minutes: est.minutes, cpuMinutes: est.cpuMinutes, unknown: est.unknown };
    console.log('[harness] ' + (est.whole ? 'estimate: ' + toRun.length + ' suites, about ' + est.minutes + ' min and ' + est.cpuMinutes + ' CPU min from their usual figures here'
      + (est.unknown ? ' (' + est.unknown + ' with none yet)' : '') + '; past ' + Math.round(est.minutes * 1.25) + ' min it says so at once (LESSONS.md P-26)'
      : 'no estimate yet: ' + est.unknown + ' of ' + toRun.length + ' suites have no usual time here, so the over-estimate alert waits until they do (LESSONS.md P-26)'));
    const runningNow = new Set();
    let running = null, alerted = false;
    const setRunning = () => { running = runningNow.size ? [...runningNow].join(', ') : null; };
    live('running');
    const alarm = setInterval(() => {
      const el = (Date.now() - t0) / 1000;
      if (alerted || !overEstimate(el, est)) return;
      alerted = true;
      run.over = { at: new Date().toISOString(), minutes: Math.round(el / 60), running };
      console.log('\n[harness] OVER ESTIMATE: ' + Math.round(el / 60) + ' min, past the ' + est.minutes + ' min this run should take; running now: ' + (running || 'nothing')
        + '. A run that hogs the machine is a speed fault: find out why now, not at the end (LESSONS.md P-26)');
    }, 30000);
    if (alarm.unref) alarm.unref();
    // LANES (P-41): each lane its own copy of the code and its own resetPaths; rows go back in the picked order.
    let lanes = laneCount(o, os.cpus().length);
    if (lanes > 1 && run.git.dirty) { console.log('[harness] lanes: 1, because the checkout has uncommitted changes and a lane is a copy of the last commit (P-41)'); lanes = 1; }
    const laneDir = lanes > 1 ? laneHome(ROOT) : null;
    const laneRoots = laneDir ? makeLanes(lanes, laneDir, (m) => console.log('[harness] ' + m)) : [];
    const laneList = [{ lane: 0, root: ROOT, quiet: laneRoots.length > 0 }].concat(laneRoots.map((root, i) => ({ lane: i + 1, root, quiet: true })));
    run.lanes = laneList.length;
    if (laneList.length > 1) console.log('[harness] lanes: up to ' + laneList.length + ' suites at once, each in its own copy of the code; output goes to each suite\'s log in ' + logs + ' (P-41)');
    const slots = new Array(picked.length).fill(null), order = new Map(picked.map((p, i) => [p, i]));
    const part = o.send ? partialFile(HOME, run.ref) : null;
    const put = (p, row) => { slots[order.get(p)] = row; if (part) { try { fs.writeFileSync(part, JSON.stringify(partialOf(run, slots)) + '\n'); } catch (err) { /* the end writes it whole */ } } };
    // Distribute the selected checks across available lanes.
    async function runPicked(p, ln) {
      if (kept.has(p.s)) { put(p, { s: p.s, r: 'kept' }); console.log('\n[harness] ' + p.s + ' kept: every file it read is unchanged since it passed here'); return; }
      if (stopped) { put(p, { s: p.s, r: 'skip' }); return; }
      clear(ln.root);
      console.log('\n[harness] ' + p.s + ' (' + p.why + ')');
      const logFile = path.join(logs, p.s.replace(':', '-') + '.log');
      const traceFile = path.join(logs, p.s.replace(':', '-') + '.trace');
      const at = new Date().toISOString();
      // The suite sees a named list of this machine's variables, never the harness's keys (R-11), and runs in a temp
      // folder of its own inside the run's (T-32).
      const own = fs.mkdtempSync(path.join(runTmp, p.s.replace(/[^A-Za-z0-9_-]/g, '-') + '-'));
      // Open like the machine's /tmp: mkdtemp makes it 0700, and a suite that runs a program as another user (a
      // database that refuses root, say) could not reach its own files in it (T-32).
      fs.chmodSync(own, 0o1777);
      const base = Object.assign(suiteEnv(process.env, config.suiteEnv), { TMPDIR: own, TMP: own, TEMP: own, NODE_COMPILE_CACHE: path.join(runTmp, 'node-compile-cache') });
      const env = nowState ? Object.assign(base, { CI_TRACE_FILE: traceFile, CI_TRACE_ROOT: ln.root, NODE_OPTIONS: ((base.NODE_OPTIONS || '') + ' ' + preload).trim() }) : base;
      runningNow.add(p.s); setRunning();
      live('running');
      // a needs-idle suite (rule T-37) takes a heavy slot and then waits for idle cores; a heavy one takes a slot
      const idleOne = (config.needsIdle || []).includes(p.s), sayH = (m) => console.log('[harness] ' + m);
      const slot = (idleOne || isHeavy(costs.get(p.s))) && process.platform !== 'win32' ? await takeSlot(p.s, process.pid, { say: sayH }) : null;
      if (idleOne) await waitIdle(p.s, { say: sayH, stopped: () => stopped, who: process.platform === 'linux' ? () => otherWork() : null });
      if (stopped) { releaseSlot(slot); runningNow.delete(p.s); setRunning(); put(p, { s: p.s, r: 'skip' }); return; }
      if (laneList.length > 1) sayH(p.s + ' starts in lane ' + ln.lane);
      const r = await runSuite(p.s, logFile, env, { root: ln.root, quiet: ln.quiet }).finally(() => { releaseSlot(slot); runningNow.delete(p.s); setRunning(); });
      const left = leftIn(own);
      removeAll(own);
      // A suite a stop cut short is neither a pass nor a fail (LESSONS.md T-12). One that finished first keeps its
      // pass.
      const cut = stopped && !r.ok;
      // A suite that leaves files in its temp folder fails, whatever its own verdict (LESSONS.md T-32).
      if (left.files && !cut) r.ok = false;
      const row = { s: p.s, r: cut ? 'skip' : r.ok ? 'pass' : 'fail', sec: r.sec };
      if (r.cost) {
        row.cost = r.cost;
        const f = faultsOf(p.s, r.cost, costs.get(p.s));
        if (f.length) { row.costFaults = f; console.log('[harness] SPEED FAULT (LESSONS.md P-26): ' + f.join('; ')); }
        const n = notesOf(p.s, r.cost);
        if (n.length) console.log('[harness] note (not a fault, P-26): ' + n.join('; '));
      }
      if (left.files) {
        row.left = { files: left.files, kb: Math.round(left.bytes / 1024) };
        console.log('[harness] ' + p.s + ' left ' + left.files + ' file' + (left.files === 1 ? '' : 's') + ' (' + row.left.kb + ' KB) in its temp folder, removed now, so it FAILS: a suite removes what it makes (LESSONS.md T-32): ' + left.names.join(', '));
      }
      if (!r.ok && !cut) { failed++; const t = tailOf(logFile); if (t && t.length) row.tail = t; }
      let skips = [];
      if (r.ok) { try { skips = skipLines(fs.readFileSync(logFile, 'utf8')); } catch (err) { /* no log */ } }
      if (skips.length) { row.r = 'skip'; row.tail = skips.slice(0, 40); notRun++; }
      put(p, row);
      if (!stopped) {
        results[p.s] = { result: row.r === 'pass' ? 'pass' : 'fail', at };
        try {
          traces[p.s] = parseTrace(fs.readFileSync(traceFile, 'utf8'));
          const gap = scriptsGap(scripts, p.s);
          if (gap) traces[p.s].opaque.add(gap);
        } catch (err) { /* no trace: recorded as one that always runs */ }
        // Each suite's evidence is kept as soon as it ends, so a crash later in the run loses none of it, and the suite
        // that was running when it crashed is never written down as a pass.
        if (nowState) {
          try {
            const entries = recordEntries(list, traces, results, nowState, 'local ' + run.ref, config.resetPaths);
            for (const [s, e] of Object.entries(entries)) book[s] = Object.assign(e, { fp });
            writeBook(HOME, book);
          } catch (err) { if (!mapSaid) console.log('[harness] the read map here was not updated: ' + String(err && err.message).split('\n')[0]); mapSaid = true; }
        }
      }
      live('running');
      console.log('[harness] ' + p.s + ' ' + (cut ? 'stopped' : row.r === 'skip' ? 'NOT RUN IN FULL (it skipped: ' + skips[0] + ')' : r.ok ? 'passed' : 'FAILED') + ' in ' + r.sec + ' s');
    }
    // A needs-idle suite runs alone: it waits for the other lanes to finish theirs, and no lane starts one meanwhile.
    const queue = picked.slice(), until = (ok) => new Promise((resolve) => { const t = () => (ok() ? resolve() : setTimeout(t, 250)); t(); });
    let active = 0, alone = false;
    // Take the next suite until the lane is idle.
    async function laneLoop(ln) {
      while (queue.length) {
        const p = queue.shift();
        const solo = (config.needsIdle || []).includes(p.s) && !kept.has(p.s) && laneList.length > 1;
        if (solo) { await until(() => !alone); alone = true; await until(() => active === 0); } else await until(() => !alone);
        active++;
        try { await runPicked(p, ln); } finally { active--; if (solo) alone = false; }
      }
    }
    try {
      await Promise.all(laneList.map(laneLoop));
      run.suites.push(...slots.filter(Boolean));
    } finally {
      clearInterval(alarm);
      if (laneDir) dropLanes(laneRoots, laneDir);
      putBack();
      removeAll(runTmp);
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
    }
    run.seconds = Math.round((Date.now() - t0) / 1000);
    // A file that starts Chrome and kills it bare leaves its profile behind on a busy machine (T-32): named, and the
    // run fails until it uses stopProcess.
    const bare = [];
    for (const f of gitRaw('ls-files', '-z', '*.mjs', '*.cjs', '*.js').split('\0').filter((x) => x && !x.includes('node_modules/'))) {
      let text = '';
      try { text = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (err) { continue; }
      if (text.includes('--user-data-dir')) for (const b of chromeKillsWithoutStop(text)) bare.push(f + ':' + b.line + ' ' + (b.never ? b.handle + ' is never stopped with stopProcess' : b.handle + '.kill()'));
    }
    if (bare.length) { console.log('\n[harness] these files start Chrome and stop it without stopProcess, so its profile can outlive the suite (LESSONS.md T-32); the run FAILS until they use bin/suite-env.mjs:\n  ' + bare.join('\n  ')); }
    run.result = stopped ? 'cancelled' : failed || notRun || bare.length ? 'fail' : 'pass';
    live('done');
    fs.appendFileSync(path.join(HOME, 'runs.jsonl'), JSON.stringify(signedRun(run)) + '\n');
    if (part) fs.rmSync(part, { force: true });
    const leaky = run.suites.filter((x) => x.left);
    if (leaky.length) console.log('\n[harness] ' + leaky.length + ' suite' + (leaky.length === 1 ? '' : 's') + ' left files in the temp folder and failed for it (removed; each must clean up after itself, T-32): ' + leaky.map((x) => x.s + ' ' + x.left.files + ' files, ' + x.left.kb + ' KB').join('; '));
    const hogs = run.suites.filter((x) => x.costFaults);
    const cpuAll = run.suites.reduce((a, x) => a + ((x.cost && x.cost.cpuSec) || 0), 0);
    console.log('\n[harness] cost: ' + Math.round(cpuAll / 60) + ' CPU min in ' + Math.round(run.seconds / 60) + ' min (estimate ' + est.minutes + ' min); '
      + (hogs.length ? hogs.length + ' suite' + (hogs.length === 1 ? '' : 's') + ' over budget, a speed fault to fix now (LESSONS.md P-26): ' + hogs.map((x) => x.costFaults.join('; ')).join(' | ') : 'none over budget') + '.');
    const keptN = run.suites.filter((x) => x.r === 'kept').length;
    console.log('\n[harness] ' + run.result.toUpperCase() + ': ' + run.suites.filter((x) => x.r === 'pass').length + ' passed, ' + (keptN ? keptN + ' kept, ' : '') + failed + ' failed' + (notRun ? ', ' + notRun + ' not run in full (a skipped part is not a pass)' : '') + ', in ' + run.seconds + ' s. Logged in ' + path.join(HOME, 'runs.jsonl') + '.');
    if (o.send) console.log(sayResult(await send(run), 'this run\'s outcome'));
    return failed || notRun || stopped ? 1 : 0;
  } finally {
    if (nowIdx) nowIdx.done();
    if (baseIdx) baseIdx.done();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main().then((code) => process.exit(code), (err) => { console.error('[harness] ' + (err && err.message || err)); process.exit(1); });
