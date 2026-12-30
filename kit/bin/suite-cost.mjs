#!/usr/bin/env node
// Flow: sample a process tree, limit competing work and compare costs with earlier runs.
// Works with: the suite runner and its shared slot directory.
// bin/suite-cost.mjs - WHAT A SUITE COSTS THE MACHINE, AND NO RUN HOGS IT (rule P-26). The wall limits (P-9) only stop
// a
// suite that is stuck; one that is slow but working passes every guard, and one browser drawing a 3D board without a
// GPU kept 6.5 of 28 threads busy. So:
//
//   1. measure   every suite's CPU seconds and its peak threads, from its process tree (/proc on Linux; on Windows one
//                PowerShell for the whole run reads the process table);
// 2. budget    each suite's budget is 1.5 times its usual CPU (the median of its last ten); a suite over it is a tier
// 1
//                speed fault named at the end of the run; one averaging more than AVG_THREADS_LIMIT threads gets a note
//                (how wide a suite runs mostly says how many threads the machine had free, lesson CI-183);
//   3. estimate  before a run, its minutes and CPU from the usual figures;
//   4. alert     when a run passes its estimate by OVER_SHARE, it says so at once and names the suite running;
// 5. cap       a heavy suite (one that averages HEAVY_THREADS or more) waits for one of the machine's few heavy slots,
//                shared by every run on the machine, so six never draw at once.
//
// It measures and reports; it never fails a suite or cuts a check (a check cut to save time is a check lost).
//
// node harness/bin/suite-cost.mjs watch <rootPid> <markerFile> <outFile>   the gate: sample the suites loop's tree
// (and say
// at once when SUITE_ESTIMATE_SEC is passed by a quarter)
// node harness/bin/suite-cost.mjs report <outFile> [historyFile]           the gate: the costs, the faults
// (::warning::)
//   node harness/bin/suite-cost.mjs take <suite> <ownerPid> | release <suite> the gate: a heavy slot around one suite
// node harness/bin/suite-cost.mjs idle <suite> <ownerPid>               a needs-idle suite: a heavy slot, then idle
// cores
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

// Milliseconds between process-tree samples.
export const SAMPLE_MS = 2000;
export const WATCH_MS = 200;     // how often the watcher reads which suite is running
// Scale the median CPU cost to allow for ordinary run variation.
export const BUDGET_FACTOR = 1.5;
export const BUDGET_FLOOR_SEC = 30;      // under this a suite's cost is noise, never a fault
// Report sustained use above this mean thread count.
export const AVG_THREADS_LIMIT = 4;
// Suites at this average need a shared heavy-work slot.
export const HEAVY_THREADS = 2;
// Allow this fraction of extra time before reporting a late run.
export const OVER_SHARE = 0.25;
export const MAX_UNKNOWN_SHARE = 0.2;   // an estimate with more suites than this unknown is not one
// Retain this many recent measurements per suite.
export const HISTORY = 10;
// A suite whose whole process tree has used no CPU at all for this long is named as possibly stuck, once, long before
// its
// wall limit (rule P-30, from pstack's "stuck by side effects, not by status"). It only says so; it never stops a
// suite.
export const STALL_SEC = 300;
const TICK = 100;                        // USER_HZ: /proc's clock ticks a second on Linux

/** One /proc/<pid>/stat line: { pid, ppid, cpu, kids, start } in ticks: its own user and system time, its reaped
 * children's, and when it started. */
export function parseStat(text) {
  const close = text.lastIndexOf(')');
  if (close < 0) return null;
  const f = text.slice(close + 2).split(' ');
  return { pid: Number(text.slice(0, text.indexOf(' '))), ppid: Number(f[1]), cpu: Number(f[11]) + Number(f[12]), kids: (Number(f[13]) + Number(f[14])) || 0, start: Number(f[19]) || 0 };
}
// Read a process snapshot for Linux tree accounting.
function procTable(proc = '/proc') {
  const out = new Map();
  let names = [];
  try { names = fs.readdirSync(proc); } catch (err) { return out; }
  for (const n of names) {
    if (!/^\d+$/.test(n)) continue;
    try { const s = parseStat(fs.readFileSync(path.join(proc, n, 'stat'), 'utf8')); if (s) out.set(s.pid, s); } catch (err) { /* gone */ }
  }
  return out;
}
/**
 * WINDOWS (rule P-26): Windows has no /proc, so one PowerShell, started for the first meter and
 * stopped after the last, prints the process table (pid, parent, user plus kernel time in 100 ns units) every
 * SAMPLE_MS, and the meters read the newest table. Windows does not add a finished child's time to its parent's, so a
 * process that starts and ends between two samples is not counted: on Windows a suite's cost is a floor.
 */
export const WIN_UNIT = 1e7 / TICK;      // Win32_Process times are in 100 ns units; the meter counts in ticks
/** The PowerShell table: lines "pid ppid time100ns", ended by "--". */
export function parseWinTable(text) {
  const out = new Map();
  for (const l of String(text).split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s*$/.exec(l);
    if (m) out.set(Number(m[1]), { pid: Number(m[1]), ppid: Number(m[2]), cpu: Number(m[3]) / WIN_UNIT, kids: 0 });
  }
  return out;
}
export const WIN_SCRIPT = '$ErrorActionPreference = "Stop"; while ($true) { $t = Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,UserModeTime,KernelModeTime | '
  + 'ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $([uint64]$_.UserModeTime + [uint64]$_.KernelModeTime)" }; '
  + '[Console]::Out.WriteLine(($t -join "`n") + "`n--"); [Console]::Out.Flush(); Start-Sleep -Milliseconds ' + SAMPLE_MS + ' }';
const win = { child: null, shutdown: null, users: 0, table: null, buf: '' };
// Share one Windows sampler among the active meters.
function winStart(run = spawn) {
  win.users++;
  if (win.child) return;
  try {
    win.child = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN_SCRIPT], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  } catch (err) { win.child = null; return; }
  const child = win.child;
  // A delayed exit or chunk from the old meter must not touch the next one.
  const shutdown = () => { try { child.kill(); } catch { /* already gone */ } };
  win.shutdown = shutdown;
  process.once('exit', shutdown);
  const clear = () => {
    process.off('exit', shutdown);
    if (win.child !== child) return;
    win.shutdown = null;
    win.child = null; win.table = null; win.buf = '';
  };
  child.once('error', clear);
  child.once('exit', clear);
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { if (win.child === child) winFeed(chunk); });
  if (win.child.unref) win.child.unref();
  if (win.child.stdout.unref) win.child.stdout.unref();
}
// Release the Windows sampler when the last meter stops.
function winStop() {
  win.users = Math.max(0, win.users - 1);
  if (win.users) return;
  if (!win.child) { win.table = null; win.buf = ''; return; }
  process.off('exit', win.shutdown);
  win.shutdown();
  win.shutdown = null;
  win.child = null; win.table = null; win.buf = '';
}
/** PowerShell's output as it comes, in pieces of any size: each table is taken when its "--" line is in. */
export function winFeed(d) {
  win.buf += d;
  if (win.buf.length > 4194304) { win.buf = ''; win.table = null; return; }
  let end;
  while ((end = win.buf.search(/(^|\n)--\r?\n/)) >= 0) {
    win.table = parseWinTable(win.buf.slice(0, end));
    win.buf = win.buf.slice(win.buf.indexOf('\n', end + 2) + 1);
  }
}
/** The newest Windows table, or null until the first one is in. */
export const winTable = () => win.table;
export const meterHere = (platform = process.platform) => platform === 'linux' || platform === 'win32';

/** The pids under root (root among them) in one table. */
export function treeOf(table, root) {
  const kids = new Map();
  for (const s of table.values()) { if (!kids.has(s.ppid)) kids.set(s.ppid, []); kids.get(s.ppid).push(s.pid); }
  const seen = new Set(), todo = [root];
  while (todo.length) { const p = todo.pop(); if (seen.has(p) || !table.has(p)) continue; seen.add(p); todo.push(...(kids.get(p) || [])); }
  return seen;
}

/**
 * A meter on one process tree. What the tree has used is every live member's own time plus what its reaped children
 * used (the kernel adds a child's whole time to its parent's when the parent waits for it), so nothing that ends
 * between samples is lost; only a process that leaves the tree (reparented to init) takes its time with it. The meter
 * reads that total at its start and again at each sample: the cost is the difference, the peak the steepest step.
 */
export function meter(rootPid, { every = SAMPLE_MS, read, now = Date.now, self = process.pid, platform = process.platform } = {}) {
  const onWin = !read && platform === 'win32';
  if (onWin) { winStart(); read = winTable; }
  read = read || procTable;
  // null: no table yet (Windows' first one is about a second away), so this sample is not counted
  const used = () => {
    const table = read();
    if (!table || !table.has(rootPid)) return null;
    let n = 0;
    for (const pid of treeOf(table, rootPid)) if (pid !== self) { const x = table.get(pid); n += x.cpu + (x.kids || 0); }
    return n;
  };
  let t0, base, stopped = false;
  try { t0 = now(); base = used(); } catch (err) { if (onWin) winStop(); throw err; }
  let last = base, top = base, peak = 0, t = t0, timer = null, grew = t0;
  const sample = () => {
    const n = used(), at = now(), dt = (at - t) / 1000;
    if (n === null) return;
    if (base === null) { base = last = top = n; t0 = t = grew = at; return; }
    if (n > top) { if (dt > 0) peak = Math.max(peak, (n - Math.max(last, base)) / TICK / dt); top = n; grew = at; }
    last = n; t = at;
  };
  return {
    sample,
    /** Seconds since the tree last used any CPU (0 until the first table is in). */
    quietSec() { return base === null ? 0 : Math.max(0, (now() - grew) / 1000); },
    start() {
      if (timer || stopped) return this;
      timer = setInterval(sample, every);
      if (timer.unref) timer.unref();
      return this;
    },
    stop() {
      if (!stopped) {
        stopped = true;
        if (timer) clearInterval(timer);
        timer = null;
        try { sample(); } finally { if (onWin) winStop(); }
      }
      if (base === null) return null;   // no table ever came (no PowerShell there): no cost, never a cost of 0
      const wallSec = Math.max(0.001, (t - t0) / 1000), cpuSec = Math.max(0, top - base) / TICK;
      return { cpuSec: Math.round(cpuSec), wallSec: Math.round(wallSec), avg: Math.round((cpuSec / wallSec) * 10) / 10, peak: Math.round(peak * 10) / 10 };
    },
  };
}

const median = (xs) => { const s = xs.slice(-HISTORY).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const lowest = (xs) => (xs.length ? Math.min(...xs.slice(-HISTORY)) : null);
const highest = (xs) => (xs.length ? Math.max(...xs.slice(-HISTORY)) : null);
/** Usual figures from the past costs of each suite: Map suite -> { n, cpuSec, wallSec, avg, lo, hi } (medians of its
 * last
 * ten, and the lowest and highest CPU among them: the spread a new figure is read against, rule P-30). */
export function usualCosts(rows) {
  const per = new Map();
  for (const r of rows || []) {
    if (!r || !r.s || !r.cost || typeof r.cost.cpuSec !== 'number') continue;
    if (!per.has(r.s)) per.set(r.s, []);
    per.get(r.s).push(r.cost);
  }
  const out = new Map();
  for (const [s, xs] of per) out.set(s, { n: xs.length, cpuSec: median(xs.map((x) => x.cpuSec)), wallSec: median(xs.map((x) => x.wallSec)), avg: median(xs.map((x) => x.avg)), lo: lowest(xs.map((x) => x.cpuSec)), hi: highest(xs.map((x) => x.cpuSec)) });
  return out;
}
/** A suite's CPU budget in seconds: 1.5 times its usual, never under the floor; null until it has three runs. */
export function budgetOf(usual) {
  return usual && usual.n >= 3 ? Math.max(BUDGET_FLOOR_SEC, Math.round(usual.cpuSec * BUDGET_FACTOR)) : null;
}
/** The faults in one suite's cost: over its budget. Width alone is a note (notesOf), never a fault (CI-183). */
export function faultsOf(suite, cost, usual) {
  const out = [];
  if (!cost) return out;
  const b = budgetOf(usual);
  // The spread goes with the figure (rule P-30): a fault inside the suite's own last ten is still a fault, but the
// reader
  // is told it may be noise before chasing it; one above all ten is not noise.
  const range = usual && typeof usual.lo === 'number' && typeof usual.hi === 'number' ? `; its last ${Math.min(usual.n, HISTORY)} used ${usual.lo} to ${usual.hi}` : '';
  const inside = range && cost.cpuSec <= usual.hi ? ', inside that spread: check it is not noise before chasing it' : (range ? ', above all of them' : '');
  if (b !== null && cost.cpuSec > b) out.push(`${suite} used ${cost.cpuSec} CPU s, over its budget of ${b} (1.5 times its usual ${usual.cpuSec}${range}${inside})`);
  return out;
}
/** The notes on one suite's cost: above AVG_THREADS_LIMIT threads on average, worth a look but not a fault. */
export function notesOf(suite, cost) {
  return cost && cost.cpuSec >= BUDGET_FLOOR_SEC && cost.avg > AVG_THREADS_LIMIT ? [`${suite} kept ${cost.avg} threads busy on average (above ${AVG_THREADS_LIMIT}; peak ${cost.peak})`] : [];
}
export const isHeavy = (usual) => !!usual && usual.avg >= HEAVY_THREADS;

/** A run's estimate from the usual seconds of the suites it will run: { minutes, cpuMinutes, unknown }. */
export function estimate(suites, usualSec, costs) {
  let sec = 0, cpu = 0, unknown = 0;
  for (const s of suites) {
    const u = usualSec.get(s);
    if (typeof u === 'number') sec += u; else unknown++;
    const c = costs.get(s);
    if (c && typeof c.cpuSec === 'number') cpu += c.cpuSec;
  }
  // A figure for under four in five of the suites would undercount the run and cry wolf: it is said, and never alerts.
  const whole = suites.length > 0 && unknown <= suites.length * MAX_UNKNOWN_SHARE;
  return { minutes: Math.round(sec / 60), cpuMinutes: Math.round(cpu / 60), unknown, sec, whole };
}
/** True once a run's elapsed seconds pass its estimate by OVER_SHARE (an estimate under a minute never alerts). */
export const overEstimate = (elapsedSec, est) => est.whole !== false && est.sec >= 60 && elapsedSec > est.sec * (1 + OVER_SHARE);

// THE HEAVY SLOTS: one folder per slot under the machine's /tmp; a slot is taken by creating it (atomic) with
// its owner's pid inside, and a slot whose owner is gone is free again. Every run on the machine shares them.
export const slotsHere = (env = process.env, cpus = os.cpus().length) => {
  const n = Number(env.SUITE_HEAVY_SLOTS);
  return Number.isInteger(n) && n > 0 ? n : Math.max(1, Math.floor(cpus / 8));
};
// The machine's /tmp, never TMPDIR: each run (and each suite) gets its own TMPDIR, and the slots must be one set for
// all.
export const SLOT_DIR = process.env.SUITE_SLOT_DIR || (process.platform === 'win32' ? path.join(os.tmpdir(), 'suite-heavy-slots') : '/tmp/suite-heavy-slots');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (err) { return err.code === 'EPERM'; } };
// WHO HOLDS A SLOT, ACROSS A RESTART (rule P-26): /tmp can outlive the machine's boot (a container restart,
// a bare-metal reboot with a kept /tmp), and a pid is reused after one: the slot of check:holidays's pid 275 stayed
// "held" by a kernel thread of the next boot, and every heavy suite waited on it for good. So an owner is the pid with
// this boot's id and the pid's start time (/proc/<pid>/stat, field 22); a slot written in another boot, or whose pid
// started at another time, is free. Without /proc (macOS, Windows) the pid alone decides, as before.
const bootId = () => { try { return fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(); } catch (err) { return ''; } };
/** When this boot began (ms), from /proc/stat's btime, or 0 where /proc does not say. */
export const bootAt = () => { try { return Number((/^btime (\d+)$/m.exec(fs.readFileSync('/proc/stat', 'utf8')) || [])[1] || 0) * 1000; } catch (err) { return 0; } };
/** The pid's stamp, "<boot id>/<start time>", or '' where /proc does not say. */
export const stampOf = (pid) => {
  const boot = bootId();
  if (!boot) return '';
  try { const s = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); const start = s.slice(s.lastIndexOf(')') + 2).split(' ')[19]; return start ? boot + '/' + start : ''; } catch (err) { return ''; }
};
/** Try once for a slot: the slot's folder, or null when all are held by live owners. */
export function trySlot(suite, owner, { dir = SLOT_DIR, slots = slotsHere(), live = alive, stamp = stampOf, booted = bootAt } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  try { fs.chmodSync(dir, 0o1777); } catch (err) { /* another user made it open already */ }
  for (let i = 0; i < slots; i++) {
    const p = path.join(dir, 'slot-' + i);
    try { fs.mkdirSync(p); fs.writeFileSync(path.join(p, 'owner'), owner + ' ' + suite + ' ' + (stamp(owner) || '-') + '\n'); return p; } catch (err) { if (err.code !== 'EEXIST') throw err; }
    let line = null, at = 0;
    try { line = fs.readFileSync(path.join(p, 'owner'), 'utf8').trim().split(' '); at = fs.statSync(path.join(p, 'owner')).mtimeMs; } catch (err) { /* being written */ continue; }
    if (line.length < 2) continue;
    const held = Number(line[0]), was = line[2] || '', boot = booted();
    // A stamped slot is held only by that same process (same boot, same start time); one with no stamp (written by an
    // older kit, or where /proc says nothing) by its pid, unless it was written before this boot began.
    const gone = !held || !live(held) || (was && was !== '-' ? stamp(held) !== was : (boot > 0 && at < boot));
    if (gone) { fs.rmSync(p, { recursive: true, force: true }); i--; }
  }
  return null;
}
/** Wait for a slot (polling), saying once what it waits for. */
export async function takeSlot(suite, owner, opts = {}) {
  const say = opts.say || (() => {});
  let told = false;
  for (;;) {
    const got = trySlot(suite, owner, opts);
    if (got) return got;
    if (!told) { say(`${suite} is heavy, so it waits for one of the machine's ${opts.slots || slotsHere()} heavy slot(s) (rule P-26)`); told = true; }
    await new Promise((r) => setTimeout(r, opts.pollMs || 2000));
  }
}
// Remove the reservation held by a finished suite.
export function releaseSlot(p) { if (p) fs.rmSync(p, { recursive: true, force: true }); }
// THE IDLE WAIT (rule T-37): a suite that times its own work (a VR suite's frame time, any frame-time check) measures
// the machine when other work holds the cores, and fails for it. Such a suite is named in the needs-idle list; it
// takes a heavy slot first (no other heavy suite on the machine starts beside it) and then waits until the machine has
// idleNeed() cores idle (half the machine) over a short sample, at most IDLE_WAIT_MS, before it runs. Past that it
// runs anyway and says so,
// and the suite itself judges whether it could prove anything (a VR suite fails "machine busy, frame time not proven").
// Nothing is skipped or cut: the suite only starts later.
export const IDLE_CORES = 2;
// A share of the machine, not a fixed count (CI-378): 2 idle cores is always true on a 28-thread machine even at load
// 19,
// so a fixed 2 never held anything back. Half the cores must be idle, at least IDLE_CORES, at most all but one.
export const IDLE_SHARE = 0.5;
export const idleNeed = (cores = os.cpus().length) => Math.max(1, Math.min(cores - 1, Math.max(IDLE_CORES, Math.ceil(cores * IDLE_SHARE))));
export const IDLE_WAIT_MS = 15 * 60 * 1000;
export const IDLE_SAMPLE_MS = 3000;
const cpuTimes = () => os.cpus().reduce((t, c) => { const v = c.times; t.idle += v.idle; t.all += v.user + v.nice + v.sys + v.idle + v.irq; return t; }, { idle: 0, all: 0 });
/** How many cores sat idle, on average, over `ms`. */
export async function idleCores(ms = IDLE_SAMPLE_MS) {
  const a = cpuTimes();
  await new Promise((r) => setTimeout(r, ms));
  const b = cpuTimes(), all = b.all - a.all;
  return all > 0 ? (b.idle - a.idle) / all * os.cpus().length : os.cpus().length;
}
/**
 * THE STRESS A NEEDS-IDLE SUITE GETS (rule T-37): a stress run proves a suite under the load the gate can give it. The
 * gate
 * starts a needs-idle suite only once idleNeed() cores are idle, so beside it there is at most cores - idleNeed() of
 * other work; a stress of every core but one measured a frame budget no gate run ever asks of it (casino-vr: 40 ms a
 * frame under 27 busy processes, 2.6 ms idle). Such a suite gets min(n, cores - idleNeed(cores)), at least 1; every
 * other suite gets n. Nothing is cut: every check still runs; a frame time over budget under this load is measured,
 * not judged, and must pass
 * on the quiet run of the same tree (the kit's vr/run.mjs reads HARNESS_STRESS_LOAD).
 */
export function stressFor(suite, n, needsIdle = [], cores = os.cpus().length) {
  if (!n || !needsIdle.includes(suite)) return n;
  return Math.max(1, Math.min(n, cores - idleNeed(cores)));
}

/** The suites in a needs-idle list ({ "suites": [...] }, or a plain array), or [] when there is none. */
export function needsIdleOf(text) {
  if (!text) return [];
  try { const j = JSON.parse(text); const l = Array.isArray(j) ? j : (j && (j.suites || j.needsIdle)) || []; return l.filter((s) => typeof s === 'string'); } catch (err) { return []; }
}
/** Waits until `need` cores are idle (or `maxMs` passes): { idle, waitedMs, gaveUp }. `sample` is for the selftest. */
const spanOf = (ms) => (ms >= 120000 ? Math.round(ms / 60000) + ' min' : Math.round(ms / 1000) + ' s');
/**
 * WHAT HOLDS THE CORES (rule T-37): the processes outside this run's own tree that used the most CPU over `ms`, busiest
 * first, as { pid, cores, cmd }; [] off Linux. An idle wait that gives up says only a count otherwise, and carrier AN's
 * stress lost 30 min to 11 cores of other work no log named.
 */
export async function otherWork({ ms = IDLE_SAMPLE_MS, top = 5, root = process.pid, read = procTable, cmds = procCmdlines, wait = (t) => new Promise((r) => setTimeout(r, t)), tick = TICK } = {}) {
  const a = read();
  if (!a.size) return [];
  await wait(ms);
  const b = read(), own = treeOf(b, root);
  const out = [];
  for (const [pid, s] of b) {
    if (own.has(pid) || pid === root) continue;
    const was = a.get(pid);
    const used = was && was.start === s.start ? s.cpu - was.cpu : 0;
    if (used > 0) out.push({ pid, cores: used / tick / (ms / 1000) });
  }
  out.sort((x, y) => y.cores - x.cores);
  const names = new Map(cmds().map((c) => [c.pid, c.cmd]));
  return out.slice(0, top).filter((x) => x.cores >= 0.2).map((x) => ({ pid: x.pid, cores: Math.round(x.cores * 10) / 10, cmd: String(names.get(x.pid) || '?').slice(0, 120) }));
}
/** One line for otherWork's answer. */
export const otherWorkText = (list) => (list && list.length ? 'held by ' + list.map((x) => x.pid + ' ' + x.cores + ' cores (' + x.cmd + ')').join('; ') : 'no single process outside this run used a core');
// Wait for spare cores before starting an idle-sensitive check.
export async function waitIdle(suite, { need = Number(process.env.SUITE_IDLE_CORES) || idleNeed(), maxMs = Number(process.env.SUITE_IDLE_WAIT_MS) || IDLE_WAIT_MS, sample = idleCores, say = () => {}, now = Date.now, strict = false, stopped = () => false, who = null } = {}) {
  const t0 = now();
  let told = false, idle = 0;
  for (;;) {
    idle = await sample();
    // a run that is stopping does not wait out the idle wait (rule P-46): the suite does not run
    if (stopped()) return { idle, waitedMs: now() - t0, gaveUp: true, stopped: true };
    if (idle >= need) { if (told) say(`${suite} starts: ${idle.toFixed(1)} cores idle after ${Math.round((now() - t0) / 1000)} s`); return { idle, waitedMs: now() - t0, gaveUp: false }; }
    if (now() - t0 >= maxMs) {
      say(strict ? `${suite} does not run: after ${spanOf(maxMs)} only ${idle.toFixed(1)} of ${need} cores are idle, so what it times would read other work (not run, not a pass)`
        : `${suite} starts after ${spanOf(maxMs)} with only ${idle.toFixed(1)} of ${need} cores idle: what it times may read the machine (it says so if it does)`);
      if (who) say(`${suite}: what held the cores at the end: ${otherWorkText(await who())}`);
      return { idle, waitedMs: now() - t0, gaveUp: true };
    }
    if (!told) {
      say(`${suite} times its own work, so it waits for ${need} idle cores (${idle.toFixed(1)} now; at most ${spanOf(maxMs)})`); told = true;
      if (who) say(`${suite}: what holds the cores: ${otherWorkText(await who())}`);
    }
  }
}
/**
 * THE STRICT IDLE WAIT (rule T-37): past maxMs a strict wait does not hand the suite to a busy machine; it gives up
 * and the caller records the suite as not run (red, never a pass). `need` counts the load the run adds itself: a stress
 * run that will start `load` busy processes waits for idleNeed() + load idle cores first, so the gate's share is what
 * is
 * left beside the suite, not the share less someone else's job.
 */
export const strictNeed = (load = 0, cores = os.cpus().length) => Math.max(1, Math.min(cores - 1, idleNeed(cores) + (load || 0)));
/**
 * Watches the machine while a needs-idle suite runs: every `everyMs` it samples idle cores, and a run of two samples
 * where other work held more than `floor` cores (half of what the suite's own load leaves) means other work arrived
 * mid-run (a gate job that took the runner, another precheck). Other work is what is busy outside this run's own
 * process tree (`own`: the cumulative CPU ticks of the runner, its suite and its stress, read from /proc on Linux):
 * the suite and the load the run put beside it are never other work (rule T-37: a stress pass called a VR suite's own
 * renderer, 11 cores beside 14 busy processes, other work, and wrote a real red down as not proven). Where the tree
 * cannot be read (`own` null) the watch reads idle cores alone, as before: busy when fewer than `floor` sit idle.
 * stop() returns { busy, worst, other, samples }: worst idle cores and most cores of other work. A failed suite with
 * busy true proved nothing.
 */
export const busyFloor = (load = 0, cores = os.cpus().length) => Math.max(1, Math.floor((cores - (load || 0)) / 2));
/** The CPU ticks this run's own process tree (root among it) has used so far, reaped children included; null off
 * Linux. */
export function ownTicks(root = process.pid, read = procTable) {
  const table = read();
  if (!table || !table.has(root)) return null;
  let n = 0;
  for (const pid of treeOf(table, root)) { const x = table.get(pid); n += x.cpu + (x.kids || 0); }
  return n;
}
/**
 * THE RUN'S OWN TICKS, KEPT ACROSS SAMPLES (rule T-37): a meter that returns the CPU ticks this run's own work has used
 * so far, for watchIdle. ownTicks reads the tree afresh each time, so a process that leaves it took its whole time
 * with it:
 * Chrome closing a page leaves its GPU and renderer processes to init for a moment, the run's own total fell by
 * minutes of CPU, the window read 0 of the run's own cores and every busy core as other work (a stress pass of a VR
 * suite read "up to 21.9 cores of other work" on a machine with nothing else on it). Here a process once in
 * the tree stays the run's own while it lives (and so do its children), known by its pid and start time so a reused pid
 * is never taken for it; each sample adds only what each process used since the last one, and what a reaped child used
 * is counted once (its reaper's reaped time less what the child was already counted for). Null while the root is
 * unread.
 */
export function ownMeter(root = process.pid, read = procTable) {
  let ours = null, total = 0;
  const key = (x) => x.pid + ':' + (x.start || 0);
  return () => {
    const table = read();
    if (!table || !table.has(root)) return ours ? total : null;
    const cur = new Set(treeOf(table, root));
    if (ours) for (const [, x] of ours) { const y = table.get(x.pid); if (y && key(y) === key(x)) for (const pid of treeOf(table, x.pid)) cur.add(pid); }
    const next = new Map();
    for (const pid of cur) { const x = table.get(pid); next.set(key(x), x); }
    if (ours) {
      let add = 0;
      for (const [k, x] of next) { const p = ours.get(k); add += p ? Math.max(0, x.cpu - p.cpu) + Math.max(0, x.kids - p.kids) : x.cpu + x.kids; }
      // a child that ended since the last sample: its reaper's reaped time now holds all of it, of which this much was
// counted
      for (const [k, p] of ours) if (!next.has(k) && cur.has(p.ppid)) add -= p.cpu + p.kids;
      total += Math.max(0, add);
    }
    ours = next;
    return total;
  };
}
// Monitor competing work while an idle-sensitive check runs.
export function watchIdle({ floor = busyFloor(), everyMs = 5000, sample = idleCores, own = process.platform === 'linux' ? ownMeter() : null, cores = os.cpus().length, now = Date.now } = {}) {
  let on = true, low = 0, busy = false, worst = Infinity, most = 0, samples = 0;
  const loop = (async () => {
    while (on) {
      const o0 = own ? own() : null, t0 = now();
      const idle = await sample(everyMs);
      if (!on) break;
      const o1 = own ? own() : null, sec = (now() - t0) / 1000;
      samples++; worst = Math.min(worst, idle);
      // the run's own cores over the same window; other work is what is busy beyond them
      const mine = o0 !== null && o1 !== null && sec > 0 ? Math.max(0, o1 - o0) / TICK / sec : null;
      const other = mine === null ? null : Math.max(0, cores - idle - mine);
      if (other !== null) most = Math.max(most, other);
      low = (other === null ? idle < floor : other > floor) ? low + 1 : 0;
      if (low >= 2) busy = true;
    }
  })();
  const r1 = (x) => Math.round(x * 10) / 10;
  return { async stop() { on = false; await loop; return { busy, worst: Number.isFinite(worst) ? r1(worst) : null, other: r1(most), samples }; } };
}
/** Take one Windows ancestry snapshot. Only process names and recognized runner labels leave PowerShell. */
function windowsJobs() {
  const script = String.raw`$ErrorActionPreference='Stop'
Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CommandLine | ForEach-Object {
  $label = $_.Name
  if ($label -match '^(node|nodejs)(\.exe)?$' -and $_.CommandLine -match '(?:^|[\\/ "])(bin[\\/]precheck)\.mjs(?:[ " ]|$)') {
    $label = $Matches[1] + '.mjs'
  }
  [Console]::WriteLine(("{0} {1} {2}" -f $_.ProcessId,$_.ParentProcessId,$label))
}`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, timeout: 5000, encoding: 'utf8', maxBuffer: 2097152, stdio: ['ignore','pipe','ignore'] });
  if (r.status !== 0) return [];
  const rows = [];
  for (const line of r.stdout.split(/\r?\n/)) {
    const match = /^(\d+) (\d+) (.+)$/.exec(line);
    if (match) rows.push({ pid: Number(match[1]), ppid: Number(match[2]), cmd: match[3] });
  }
  return rows;
}
/**
 * THE STRESS GUARDS (rules P-46, P-47). A stress run loads every core it can, so two other kinds of work spoil it
 * and are spoiled by it:
 * - a gate job (the GitHub runner's Runner.Worker) that starts while it runs: the two fight for the same cores and the
 *   gate's idle-sensitive suites can stall. Queue delays make scheduled start times unreliable.
 *   watchGate checks for an active runner and stops the local run while keeping completed results.
 * - heavy jobs that share the same machine or VM (a 3D scene export, a model build, a rig run): on a shared 16 GB
 * machine a stress run and a heavy job each take the memory and cores the other needs. stressBlocked() lists why a
 * stress run must not start: a heavy job named in the
 *   project's list, or less memory free than the floor. Memory is the one sign every distro on a shared VM sees;
 *   another distro's processes are not in this one's /proc, so the floor is the guard that always holds.
 * HARNESS_GATE_WATCH=0 turns the gate watch off (a test of the guard itself, never a real run).
 */
export function procCmdlines(dir = '/proc') {
  if (dir === '/proc' && process.platform === 'win32') return windowsJobs();
  let names = [];
  try { names = fs.readdirSync(dir); } catch (err) { return []; }
  const out = [];
  for (const n of names) {
    if (!/^\d+$/.test(n)) continue;
    let cmd = '';
    try { cmd = fs.readFileSync(path.join(dir, n, 'cmdline'), 'utf8').replace(/\0/g, ' ').trim(); } catch (err) { continue; }
    if (cmd) out.push({ pid: Number(n), cmd });
  }
  return out;
}
export const GATE_JOB = /(^|[\/\\ ])Runner\.Worker(\.exe|\.dll)?( |$)/;
/** The gate jobs running now, as { pid, cmd }, never this process. */
export function gateJobs(read = procCmdlines, self = process.pid) {
  return read().filter((x) => x.pid !== self && GATE_JOB.test(x.cmd));
}
/** The heavy jobs running now: each process whose command line matches one of `patterns` (regular expression sources,
 * case ignored). */
export function heavyJobs(patterns = [], read = procCmdlines, self = process.pid) {
  const res = patterns.map((p) => new RegExp(p, 'i'));
  if (!res.length) return [];
  return read().filter((x) => x.pid !== self && res.some((r) => r.test(x.cmd))).map((x) => ({ ...x, cmd: x.cmd.slice(0, 160) }));
}
/** Memory free now, in MB (MemAvailable of /proc/meminfo); null where it cannot be read. */
export function memAvailableMB(text) {
  if (text === undefined && process.platform === 'win32') return Math.floor(os.freemem() / 1048576);
  if (text === undefined) { try { text = fs.readFileSync('/proc/meminfo', 'utf8'); } catch (err) { return null; } }
  const m = /^MemAvailable:\s+(\d+)\s+kB/m.exec(String(text));
  return m ? Math.round(Number(m[1]) / 1024) : null;
}
/** A process's parent pid from /proc/<pid>/stat (0 where it cannot be read). */
export function ppidOf(pid, dir = '/proc') {
  if (dir === '/proc' && pid === process.pid) return process.ppid;
  try { const t = fs.readFileSync(path.join(dir, String(pid), 'stat'), 'utf8'); return Number(t.slice(t.lastIndexOf(')') + 2).split(' ')[1]) || 0; } catch (err) { return 0; }
}
export const FULL_RUN = /(^|[\/\\ ])bin[\/\\]precheck\.mjs( |$)/;
/** The other top-level runs on this machine now (rule P-47): a runner process that is not this one, not one of its
 * parents, not one it started (a run inside a suite) and not started by another runner found (its shell or node). */
export function otherRuns(read = procCmdlines, self = process.pid, parentOf = ppidOf, runner = FULL_RUN) {
  const rows = read();
  if (parentOf === ppidOf && process.platform === 'win32' && read === procCmdlines) {
    const parents = new Map(rows.map((row) => [row.pid, row.ppid]));
    parentOf = (pid) => parents.get(pid) || 0;
  }
  const up = (pid) => { const out = []; for (let p = pid, n = 0; p > 1 && n < 64; p = parentOf(p), n += 1) out.push(p); return out; };
  const mine = new Set(up(self));
  const runs = rows.filter((x) => runner.test(x.cmd) && !mine.has(x.pid) && !up(x.pid).includes(self));
  const ids = new Set(runs.map((x) => x.pid));
  return runs.filter((x) => !up(x.pid).slice(1).some((p) => ids.has(p))).map((x) => ({ ...x, cmd: x.cmd.slice(0, 160) }));
}
export const STRESS_MEM_FLOOR_MB = 4096;
/** Why a stress run must not start now: [] when nothing stops it. */
export function stressBlocked({ patterns = [], floorMB = Number(process.env.HARNESS_STRESS_MEM_FLOOR_MB) || STRESS_MEM_FLOOR_MB, read = procCmdlines, mem = memAvailableMB, self = process.pid } = {}) {
  const why = [];
  const gates = gateJobs(read, self);
  if (gates.length) why.push('a gate job is running (pid ' + gates.map((x) => x.pid).join(', ') + ')');
  const heavy = heavyJobs(patterns, read, self);
  if (heavy.length) why.push(heavy.length + ' heavy job(s) share this machine: ' + heavy.slice(0, 3).map((x) => 'pid ' + x.pid + ' ' + x.cmd.slice(0, 60)).join('; '));
  const free = mem();
  if (free !== null && free < floorMB) why.push('only ' + free + ' MB of memory free, under the ' + floorMB + ' MB floor');
  return why;
}
/** Look for a gate job every `everyMs` until stopped; `onFound(jobs)` once, the first time one is there. */
export function watchGate({ everyMs = 30000, find = gateJobs, onFound = () => {}, env = process.env } = {}) {
  if (env.HARNESS_GATE_WATCH === '0') return { stop() {}, off: true };
  let done = false;
  const look = () => { if (done) return; const jobs = find(); if (jobs.length) { done = true; clearInterval(t); onFound(jobs); } };
  const t = setInterval(look, everyMs);
  if (t.unref) t.unref();
  look();
  return { stop() { done = true; clearInterval(t); } };
}
// Release the named suite reservation after the run ends.
export function releaseSuite(suite, dir = SLOT_DIR) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (err) { return; }
  for (const n of names) {
    const p = path.join(dir, n);
    try { if (fs.readFileSync(path.join(p, 'owner'), 'utf8').trim().split(' ')[1] === suite) fs.rmSync(p, { recursive: true, force: true }); } catch (err) { /* free */ }
  }
}

// THE GATE: a watcher beside the suites loop. The loop writes the suite it starts into the marker file; the watcher
// meters the loop's process tree and writes one JSON line per suite when the marker moves on, and the last at the end.
function watch(rootPid, marker, out, env = process.env) {
  let suite = null, m = null, told = false, quietTold = false;
  const t0 = Date.now(), est = { sec: Number(env.SUITE_ESTIMATE_SEC) || 0 }, stall = Number(env.SUITE_STALL_SEC) || STALL_SEC;
  const flush = () => { const cost = suite && m ? m.stop() : null; if (cost) fs.appendFileSync(out, JSON.stringify({ s: suite, cost }) + '\n'); m = null; };
  const tick = () => {
    let now = null;
    try { now = fs.readFileSync(marker, 'utf8').trim() || null; } catch (err) { /* not yet */ }
    if (now !== suite) { flush(); suite = now; quietTold = false; if (suite) m = meter(rootPid).start(); }
    if (m && suite && !quietTold && m.quietSec() >= stall) {
      quietTold = true;
      console.log(`::warning::QUIET: ${suite} has used no CPU for ${Math.round(m.quietSec())} s; it may be stuck (waiting on a lock, a port or a prompt). Look now, before its wall limit (rule P-30). Nothing is stopped.`);
    }
    const el = (Date.now() - t0) / 1000;
    if (!told && overEstimate(el, est)) {
      told = true;
      console.log(`::warning::OVER ESTIMATE: the suites have run ${Math.round(el / 60)} min, past the ${Math.round(est.sec / 60)} min their records add up to; running now: ${suite || 'nothing'}. Find out why now, not at the end (rule P-26).`);
    }
    if (!alive(rootPid)) { flush(); process.exit(0); }
  };
  setInterval(tick, WATCH_MS);   // five times a second, so a suite under a second is metered too
  process.on('SIGTERM', () => { flush(); process.exit(0); });
  tick();
}
const readRows = (file) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (err) { return []; } };
// Compare observed suite costs with the recent run history.
function report(out, history) {
  const rows = readRows(out), usual = usualCosts(readRows(history));
  const faults = rows.flatMap((r) => faultsOf(r.s, r.cost, usual.get(r.s)));
  const cpu = rows.reduce((a, r) => a + r.cost.cpuSec, 0);
  console.log(`${rows.length} suites used ${Math.round(cpu / 60)} CPU minutes; ${faults.length ? faults.length + ' over budget (a tier 1 speed fault, rule P-26):' : 'none over budget.'}`);
  for (const f of faults) console.log((process.env.GITHUB_ACTIONS ? '::warning::' : '  ') + f);
  const notes = rows.flatMap((r) => notesOf(r.s, r.cost));
  if (notes.length) console.log('Wide suites (a note, not a fault): ' + notes.slice(0, 10).join('; '));
  const heavy = rows.filter((r) => r.cost.avg >= HEAVY_THREADS).sort((a, b) => b.cost.cpuSec - a.cost.cpuSec);
  if (heavy.length) console.log('Heavy suites: ' + heavy.slice(0, 10).map((r) => `${r.s} ${r.cost.cpuSec} CPU s, ${r.cost.avg} threads`).join('; '));
}

/**
 * THE NEEDS-IDLE SUITES TOGETHER (rule T-39): with lanes, each needs-idle suite drains every lane before it runs alone,
 * so three of them spread through the order cost three drains, each as long as the slowest suite then running. Run
 * back to back they cost one. Returns the order with the needs-idle suites gathered where the first of them was, or
 * just after the last `early` suite (the security block) when there is one, each keeping its place among the others.
 * Every suite still runs; only the order changes.
 */
export function idleTogether(order, idle, early = new Set()) {
  const isIdle = new Set(idle || []);
  const group = order.filter((s) => isIdle.has(s) && !early.has(s));
  if (group.length < 2) return order.slice();
  const inGroup = new Set(group);
  const rest = order.filter((s) => !inGroup.has(s));
  let lastEarly = -1;
  rest.forEach((s, i) => { if (early.has(s)) lastEarly = i; });
  const at = lastEarly >= 0 ? lastEarly + 1 : order.slice(0, order.findIndex((s) => inGroup.has(s))).length;
  return [...rest.slice(0, at), ...group, ...rest.slice(at)];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, a, b, c] = process.argv.slice(2);
  if (cmd === 'watch' && a && b && c) watch(Number(a), b, c);
  else if (cmd === 'report' && a) report(a, b);
  else if (cmd === 'take' && a && b) await takeSlot(a, Number(b), { say: (m) => console.log(m) });
  else if (cmd === 'release' && a) releaseSuite(a);
  else if (cmd === 'idle' && a && b) { const say = (m) => console.log(m); await takeSlot(a, Number(b), { say }); await waitIdle(a, { say }); }
  // together: the order on stdin, the needs-idle suites in HARNESS_IDLE_SUITES (or a), printed with those gathered
// (T-39)
  else if (cmd === 'together') { const order = fs.readFileSync(0, 'utf8').split(/\s+/).filter(Boolean); console.log(idleTogether(order, String(a || process.env.HARNESS_IDLE_SUITES || '').split(/\s+/).filter(Boolean)).join(' ')); }
  else { console.error('usage: node harness/bin/suite-cost.mjs watch <rootPid> <marker> <out> | report <out> [history] | take <suite> <ownerPid> | idle <suite> <ownerPid> | release <suite> | together [idle suites] < order'); process.exit(2); }
}
