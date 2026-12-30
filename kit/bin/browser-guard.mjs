// Flow: Track the browser process tree and release owned processes when the check ends.
// Works with: browser launches and process cleanup in the test runners.
// browser-guard.mjs - NOTHING A RUN STARTS OUTLIVES IT. One file, copied byte for byte wherever a tool that starts a
// browser ships; importing it is the whole of using it (import './browser-guard.mjs';).
//
// A tool stops its browser in a `finally`, but a launcher killed hard (a closed terminal, a SIGKILL, a wall limit on
// its parent) never reaches it, and its browser goes on under init, drawing: one such headless browser, its GPU
// process drawing in software, held 11 of a 28-thread machine's threads for hours and starved every check that waits
// for an idle machine. So on Linux the first import of this file starts one small watchdog beside the launcher,
// through a step that exits at once, so it is never the launcher's child (a launcher with a child can read as stuck
// in its exit) and sits outside its process group and its pipes. Once a second it notes the launcher's descendants
// (process id and start time; zombies skipped), and when the launcher is gone it waits 2 s, so a helper that ends
// as its browser closes is not taken for an orphan (Chrome's own wrapper script keeps two `cat` lines on its output
// until then: lesson CI-466), then stops the ones it noted that still live with the same start time (SIGTERM, then
// SIGKILL after 3 s), writes them to harness-orphans.log in the temp folder, and exits. It never stops a process the
// launcher did not start, and it ends after 24 hours at most.
// HARNESS_ORPHAN_GUARD=0 turns it off (the rollback).
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

// Destination for reporting browser processes left behind.
export const ORPHAN_LOG = path.join(os.tmpdir(), 'harness-orphans.log');
// Browser ownership checks injected into the worker.
export const GUARD_SOURCE = String.raw`
const fs = require('fs');
const [launcher, every, logFile, grace] = [Number(process.argv[1]), Number(process.argv[2]) || 1000, process.argv[3], Number(process.argv[4]) || 2000];
const stat = (pid) => { try { const t = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); const f = t.slice(t.lastIndexOf(')') + 2).split(' '); return f[0] === 'Z' ? null : { ppid: Number(f[1]), start: f[19] }; } catch (e) { return null; } };
const cmd = (pid) => { try { return fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').replace(/\0/g, ' ').trim().slice(0, 160); } catch (e) { return '?'; } };
const born = stat(launcher);
if (!born) process.exit(0);
let seen = new Map();
const end = Date.now() + 24 * 3600e3;
const tick = () => {
  const me = stat(launcher);
  if (me && me.start === born.start && Date.now() < end) {
    const all = new Map();
    for (const n of fs.readdirSync('/proc')) if (/^\d+$/.test(n)) { const s = stat(Number(n)); if (s) all.set(Number(n), s); }
    const kids = new Map();
    for (const [pid, s] of all) { if (!kids.has(s.ppid)) kids.set(s.ppid, []); kids.get(s.ppid).push(pid); }
    const now = new Map(), todo = [...(kids.get(launcher) || [])];
    while (todo.length) { const p = todo.pop(); if (now.has(p) || p === process.pid) continue; now.set(p, all.get(p).start); todo.push(...(kids.get(p) || [])); }
    seen = now;
    return setTimeout(tick, every);
  }
  setTimeout(judge, grace);
};
const judge = () => {
  const left = [...seen].filter(([pid, start]) => { const s = stat(pid); return s && s.start === start; });
  if (!left.length) process.exit(0);
  const said = left.map(([pid]) => pid + ' ' + cmd(pid));
  for (const [pid] of left) { try { process.kill(pid, 'SIGTERM'); } catch (e) { /* gone */ } }
  setTimeout(() => {
    for (const [pid, start] of left) { const s = stat(pid); if (s && s.start === start) { try { process.kill(pid, 'SIGKILL'); } catch (e) { /* gone */ } } }
    const line = new Date().toISOString() + ' launcher ' + launcher + ' is gone; stopped what it left: ' + said.join(' | ');
    try { fs.appendFileSync(logFile, line + '\n'); } catch (e) { /* nowhere to say it */ }
    process.exit(0);
  }, 3000);
};
tick();
`;
let guardStarted = false;
/** Starts the watchdog for this process (once). Returns its child process, or null where it does not run. */
export function guardLauncher({ env = process.env, platform = process.platform, every = 1000, grace = 2000, spawnFn = spawn } = {}) {
  if (guardStarted || platform !== 'linux' || env.HARNESS_ORPHAN_GUARD === '0') return null;
  guardStarted = true;
  try {
    // started through a step that exits at once, so the watchdog is never the launcher's child: a launcher with a child
    // never reads as stuck in its exit (lesson CI-147), and the watchdog is outside its group and its pipes
    const hop = "const c=require('child_process').spawn(process.execPath,process.argv.slice(1),{detached:true,stdio:'ignore'});c.unref();";
    const g = spawnFn(process.execPath, ['-e', hop, '--', '-e', GUARD_SOURCE, String(process.pid), String(every), ORPHAN_LOG, String(grace)], { detached: true, stdio: 'ignore', env: { PATH: env.PATH || '' } });
    g.unref();
    return g;
  } catch (err) { return null; }
}
guardLauncher();
