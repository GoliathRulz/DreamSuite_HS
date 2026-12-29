#!/usr/bin/env node
// bin/bounded-run.mjs - A CHILD WITH A TIME LIMIT LEAVES NOTHING BEHIND WHEN THE LIMIT IS HIT (rule R-16).
//
// On Windows a time limit ends only the process it was set on. A console program started from a process with no
// console (a scheduled task, a service, a watcher) gets a console host of its own, conhost.exe, and programs it starts
// in turn; ending the child forcefully, which is what Node does for every signal there, leaves them running with no
// parent. A job that retried `wsl.exe` every few seconds while the Linux guest did not answer left 6,737 of them, about
// 7.8 GB, on one machine. So every call with a time limit goes through here, and on a timeout the child and everything
// it started are ended too.
//
// Flow: a guard (runGuarded) starts the child and looks at the process table 2.5 s in and then at doubling gaps, so it
// knows the child's tree even when a program in the middle of it exits early and leaves its own helpers behind. At
// the limit it reads the table once more while the child still runs, ends the whole tree (what it saw before and what
// it sees now, by parent id and start time), reads again and ends anything left, up to three rounds. A process counts
// only if it began after the call started and before the limit, so a process that took a freed id is left alone. A
// table that cannot be read is retried, then reported, never taken for "nothing to end". runBoundedSync is the
// synchronous form: on Windows it runs the guard as a small Node process and reads its report; elsewhere it is
// spawnSync with a timeout. Run as a command, the guard runs directly and exits with the child's code, or 124.
// Works with: bin/housekeep.mjs (orphanConsoles, the watch that counts what got away), the project's housekeeping.
//
//   node bin/bounded-run.mjs --timeout-s 30 -- wsl.exe -d Ubuntu --exec true
import { spawnSync, spawn as spawnAsync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The exit code a timed-out command reports, the same as coreutils `timeout`. */
export const TIMED_OUT = 124;
/** When the guard first looks at the child's tree, and the longest gap between later looks (each gap doubles). */
export const FIRST_LOOK_MS = 2500, LONGEST_GAP_MS = 60000;
/** How far a start time may sit from the call's own times and still count: clock rounding, and ps's whole seconds. */
const SLACK_MS = 1500;
/** How long after the call started the child itself may show as started (the spawn takes a moment). */
const ROOT_SLACK_MS = 2500;
/** This file, for running the guard as its own process from runBoundedSync. */
const SELF = fileURLToPath(import.meta.url);

/** The PowerShell that prints the process table as JSON: id, parent id, name and start time in ms since 1970 (UTC). */
export const PROCESS_TABLE_PS = "Get-CimInstance Win32_Process | ForEach-Object { [pscustomobject]@{ id = [int]$_.ProcessId; "
  + "parent = [int]$_.ParentProcessId; name = [string]$_.Name; at = if ($_.CreationDate) { [int64](($_.CreationDate.ToUniversalTime() "
  + "- [datetime]'1970-01-01').TotalMilliseconds) } else { 0 } } } | ConvertTo-Json -Compress";

/**
 * Reads the process table as rows of { id, parent, name, at } (at: start time, ms since 1970), or null when it cannot
 * be read. Windows asks PowerShell; elsewhere `ps` gives whole seconds since each start.
 */
export function tryProcessTable({ platform = process.platform, now = Date.now, run } = {}) {
  if (platform === 'win32') {
    const r = (run || ((cmd) => spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', cmd], { encoding: 'utf8', timeout: 30000, windowsHide: true })))(PROCESS_TABLE_PS);
    if (!r || r.error || r.status !== 0) return null;
    try {
      const j = JSON.parse(String(r.stdout || '').trim() || '[]');
      return (Array.isArray(j) ? j : [j]).filter((x) => x && Number.isFinite(x.id));
    } catch { return null; }
  }
  const r = (run || (() => spawnSync('ps', ['-eo', 'pid=,ppid=,etimes=,comm='], { encoding: 'utf8', timeout: 30000 })))();
  if (!r || r.error || r.status !== 0) return null;
  const t = now();
  return String(r.stdout || '').split('\n').map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean)
    .map((m) => ({ id: Number(m[1]), parent: Number(m[2]), name: m[4], at: t - Number(m[3]) * 1000 }));
}

/** Reads the Windows process table (rows of { id, parent, name, at }); [] when it cannot be read. */
export function readProcessTable(run) {
  return tryProcessTable({ platform: 'win32', run }) || [];
}

/** True when two start times are the same process's, within the table's rounding. */
const sameStart = (a, b) => Math.abs(a - b) <= SLACK_MS;

/**
 * The call's tree in `rows`: the child `rootPid` (only if it began within moments of `sinceMs`), every process it or
 * any member started, at any depth, that began between `sinceMs` and `untilMs`, and every process in `known` (seen in
 * the tree at an earlier look) still running with the same start time. Walking from `known` ids too finds a helper
 * whose parent has already exited. When an id now belongs to a process that is not the call's (a freed id taken
 * again), only children that began before that process are followed, since its own children are not the call's.
 */
export function treeOf(rows, rootPid, sinceMs, untilMs = Infinity, known = new Map()) {
  const from = sinceMs - SLACK_MS, to = untilMs + SLACK_MS;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const kids = new Map();
  for (const r of rows) { if (!kids.has(r.parent)) kids.set(r.parent, []); kids.get(r.parent).push(r); }
  const ours = (r) => (r.id === rootPid ? r.at >= from && r.at <= sinceMs + ROOT_SLACK_MS : r.at >= from && r.at <= to)
    || (known.has(r.id) && sameStart(known.get(r.id), r.at));
  const out = [], seen = new Set();
  const take = (r) => { if (!seen.has(r.id)) { seen.add(r.id); out.push(r); stack.push(r.id); } };
  const stack = [];
  for (const id of [rootPid, ...known.keys()]) {
    const r = byId.get(id);
    if (r && ours(r)) take(r); else stack.push(id);
  }
  const walked = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (walked.has(id)) continue;
    walked.add(id);
    const owner = byId.get(id);
    const stranger = owner && !ours(owner) ? owner : null;
    for (const r of kids.get(id) || []) {
      if (r.id === id || (stranger && r.at >= stranger.at) || r.at < from || r.at > to) continue;
      take(r);
    }
  }
  return out;
}

/** Ends processes by id, forcefully (taskkill /F on Windows, SIGKILL elsewhere); returns the ids asked to end. */
export function endProcesses(ids, run, platform = process.platform) {
  if (platform !== 'win32' && !run) {
    for (const id of ids) { try { process.kill(id, 'SIGKILL'); } catch { /* already gone */ } }
    return ids;
  }
  const go = run || ((args) => spawnSync('taskkill', args, { stdio: 'ignore', timeout: 30000, windowsHide: true }));
  for (let i = 0; i < ids.length; i += 50) go(ids.slice(i, i + 50).flatMap((id) => ['/PID', String(id)]).concat(['/F']));
  return ids;
}

/** Reads the table, trying up to `tries` times; null if every try failed. */
function readTable(table, tries = 3) {
  for (let i = 0; i < tries; i++) { const rows = table(); if (rows) return rows; }
  return null;
}

/**
 * Ends the call's tree at the limit and checks it went: up to `rounds` reads, each ending what is still there.
 * Returns { reaped: ids ended, error: why the table could not be read, or null }.
 */
export function endTree({ root, startedAt, killedAt, known = new Map(), table, end, rounds = 3 }) {
  const reaped = new Set();
  for (let i = 0; i < rounds; i++) {
    const rows = readTable(table);
    if (!rows) return { reaped: [...reaped], error: 'the process table could not be read; the tree may be left running' };
    const tree = treeOf(rows, root, startedAt, killedAt, known);
    if (!tree.length) break;
    for (const r of tree) { known.set(r.id, r.at); reaped.add(r.id); }
    end(tree.map((r) => r.id));
  }
  return { reaped: [...reaped], error: null };
}

/**
 * Runs a command with a time limit, looking at its tree as it runs; at the limit ends the whole tree. Resolves to
 * { timedOut, status, signal, reaped, error, spawnError }. deps: spawn, table, end, now, firstLookMs (for tests).
 */
export function runGuarded(cmd, args, { timeoutMs, stdio = 'inherit' } = {}, deps = {}) {
  if (!(timeoutMs > 0)) throw new Error('runGuarded needs a timeoutMs above 0');
  const now = deps.now || Date.now;
  const table = deps.table || (() => tryProcessTable());
  const end = deps.end || ((ids) => endProcesses(ids));
  const startedAt = now();
  const child = (deps.spawn || spawnAsync)(cmd, args, { stdio, windowsHide: true });
  const known = new Map();
  let lookError = null;
  /** One look at the table: remembers every process now in the child's tree. */
  const look = () => {
    const rows = readTable(table, 1);
    if (!rows) { lookError = 'the process table could not be read while the call ran'; return; }
    for (const r of treeOf(rows, child.pid, startedAt, now(), known)) known.set(r.id, r.at);
  };
  return new Promise((resolve) => {
    let gap = deps.firstLookMs ?? FIRST_LOOK_MS, timer = null, done = false;
    /** Sets the next look, each gap twice the last, up to the longest gap. */
    const schedule = () => { timer = setTimeout(() => { look(); gap = Math.min(gap * 2, LONGEST_GAP_MS); schedule(); }, gap); };
    /** Settles once, stopping the looks and the limit. */
    const finish = (res) => { if (done) return; done = true; clearTimeout(timer); clearTimeout(limit); resolve(res); };
    const limit = setTimeout(() => {
      if (done) return;
      clearTimeout(timer);
      const res = endTree({ root: child.pid, startedAt, killedAt: now(), known, table, end });
      try { child.kill('SIGKILL'); } catch { /* already gone */ }
      finish({ timedOut: true, status: null, signal: 'SIGKILL', reaped: res.reaped, error: res.error || lookError });
    }, timeoutMs);
    schedule();
    child.on('error', (e) => finish({ timedOut: false, status: null, reaped: [], error: null, spawnError: { code: e.code, message: e.message } }));
    child.on('exit', (code, signal) => finish({ timedOut: false, status: code, signal, reaped: [], error: null }));
  });
}

/**
 * spawnSync with a time limit that leaves nothing behind. Returns spawnSync's result, plus `timedOut`, `reaped` (the
 * ids ended after a timeout) and `reapError` (why the tree could not be read, if so). On Windows the call runs under
 * the guard, in a Node process of its own, and a timeout shows as spawnSync's does (error.code ETIMEDOUT, status
 * null). Options as spawnSync's, with timeoutMs required. deps: platform, spawn, report (for tests).
 */
export function runBoundedSync(cmd, args, opts = {}, deps = {}) {
  const { timeoutMs, ...rest } = opts;
  if (!(timeoutMs > 0)) throw new Error('runBoundedSync needs a timeoutMs above 0');
  const platform = deps.platform || process.platform;
  const spawn = deps.spawn || spawnSync;
  if (platform !== 'win32') {
    const r = spawn(cmd, args, { ...rest, timeout: timeoutMs, windowsHide: true }) || {};
    return Object.assign(r, { timedOut: !!(r.error && r.error.code === 'ETIMEDOUT'), reaped: [], reapError: null });
  }
  const report = path.join(os.tmpdir(), `bounded-run-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  const guard = [SELF, '--guard', '--report', report, '--timeout-ms', String(timeoutMs), '--', cmd, ...args];
  const r = spawn(process.execPath, guard, { ...rest, timeout: timeoutMs + 120000, windowsHide: true }) || {};
  let got = null;
  try { got = JSON.parse((deps.report || ((p) => fs.readFileSync(p, 'utf8')))(report)); } catch { got = null; }
  try { fs.rmSync(report, { force: true }); } catch { /* nothing to remove */ }
  if (!got) {
    const why = r.error ? r.error.message : 'the guard wrote no report (exit ' + r.status + ')';
    return Object.assign(r, { timedOut: !!(r.error && r.error.code === 'ETIMEDOUT'), reaped: [], reapError: why });
  }
  if (got.timedOut) Object.assign(r, { status: null, error: Object.assign(new Error(`spawnSync ${cmd} ETIMEDOUT`), { code: 'ETIMEDOUT' }) });
  else if (got.spawnError) Object.assign(r, { status: null, error: Object.assign(new Error(got.spawnError.message), { code: got.spawnError.code }) });
  return Object.assign(r, { timedOut: !!got.timedOut, reaped: got.reaped || [], reapError: got.error || null });
}

/** The command line: --timeout-s N (or --timeout-ms N), --guard, --report FILE, then -- command args... */
export function parseArgs(argv) {
  const sep = argv.indexOf('--');
  const head = sep < 0 ? argv : argv.slice(0, sep), cmd = sep < 0 ? [] : argv.slice(sep + 1);
  const val = (k) => { const i = head.indexOf(k); return i < 0 ? undefined : head[i + 1]; };
  const s = Number(val('--timeout-s')), ms = Number(val('--timeout-ms'));
  const timeoutMs = Number.isFinite(ms) && ms > 0 ? ms : Number.isFinite(s) && s > 0 ? s * 1000 : NaN;
  return { timeoutMs, cmd, guard: head.includes('--guard'), report: val('--report') || null, help: head.includes('--help') || head.includes('-h') };
}

/** Runs the command line under the guard and exits with the child's code, 124 on a timeout, 2 on a bad call. */
async function main(argv) {
  const a = parseArgs(argv);
  const usage = 'usage: node bin/bounded-run.mjs --timeout-s <seconds> -- <command> [args...]';
  if (a.help) { console.log(usage); process.exit(0); }
  if (!a.cmd.length || !Number.isFinite(a.timeoutMs)) { console.error(usage); process.exit(2); }
  const r = await runGuarded(a.cmd[0], a.cmd.slice(1), { timeoutMs: a.timeoutMs, stdio: 'inherit' });
  if (a.report) fs.writeFileSync(a.report, JSON.stringify(r));
  if (r.error) console.error(`bounded-run: ${r.error}`);
  if (r.timedOut) {
    if (!a.guard) console.error(`bounded-run: ${a.cmd[0]} passed ${a.timeoutMs / 1000} s and was ended${r.reaped.length ? `, with ${r.reaped.length} process(es) it started` : ''}`);
    process.exit(TIMED_OUT);
  }
  if (r.spawnError) { if (!a.guard) console.error(`bounded-run: ${r.spawnError.message}`); process.exit(1); }
  process.exit(r.status ?? 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) main(process.argv.slice(2));
