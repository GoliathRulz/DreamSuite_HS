#!/usr/bin/env node
// Flow: Read the memory ceiling and apply the available platform limits to the child command.
// Works with: ./mem-act.mjs.
// bin/mem-cap.mjs - A JOB THAT SHARES A MACHINE WITH THE CHECKS RUNS UNDER A MEMORY CAP (rule R-16). Several Linux
// guests of one virtual machine share its memory, and that machine shares its host's: one job that asks for far more
// than it needs can starve every guest at once and take the runner down mid-run. Under a cap the job alone fails, at
// once, with its own out-of-memory error.
//
//   node bin/mem-cap.mjs --gb 8 -- python3 build.py --all
//
// How it caps, best first: a systemd scope with MemoryMax and no swap (the kernel's cgroup counts everything the job
// and
// its children use) when a user systemd answers; else an address-space limit (prlimit --as), which a single huge ask
// trips at once but which also counts memory only reserved, so a browser or a JIT may need a higher number. It says
// which it used. Exit code: the job's own; 2 when it could not start the job.
//
//   node bin/mem-cap.mjs --gb 8 --pause-ok [--prio 1] [--name "faces"] -- python3 build.py
//
// --pause-ok registers the job with the host's watcher (bin/mem-act.mjs): when the host runs short of memory it may be
// paused, and ended at the last line, before the machine runs out. It runs in a process group of its own, so the pause
// holds its children too; a stop of mem-cap (Ctrl+C, SIGTERM) is passed on to that group. Lower --prio is paused first.
import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import { registerJob } from './mem-act.mjs';

// Convert the configured memory ceiling into a numeric limit.
export function parseCap(argv) {
  const i = argv.indexOf('--');
  const head = i < 0 ? argv : argv.slice(0, i), cmd = i < 0 ? [] : argv.slice(i + 1);
  const val = (f) => { const at = head.indexOf(f); return at >= 0 ? head[at + 1] : undefined; };
  const gb = Number(val('--gb'));
  const prio = val('--prio') === undefined ? 1 : Number(val('--prio'));
  return { gb, cmd, pauseOk: head.includes('--pause-ok'), prio, name: val('--name') || cmd.join(' ').slice(0, 80), ok: Number.isFinite(gb) && gb > 0 && cmd.length > 0 && Number.isInteger(prio) && prio >= 0 && prio <= 8 };
}

/** The command line that runs `cmd` under `gb` GB: [file, args, how]. `has(name)` says whether a tool answers. */
export function capCommand(gb, cmd, has = haveTool) {
  const bytes = Math.floor(gb * 1024 ** 3);
  if (has('systemd-scope')) return ['systemd-run', ['--user', '--scope', '--quiet', '-p', 'MemoryMax=' + bytes, '-p', 'MemorySwapMax=0', '--', ...cmd], 'systemd scope MemoryMax ' + gb + ' GB, no swap'];
  if (has('prlimit')) return ['prlimit', ['--as=' + bytes, '--', ...cmd], 'address-space limit ' + gb + ' GB (prlimit --as)'];
  return null;
}

// Check whether the required system utility is available.
function haveTool(name) {
  if (name === 'systemd-scope') return spawnSync('systemd-run', ['--user', '--scope', '--quiet', '-p', 'MemoryMax=1G', '--', 'true'], { stdio: 'ignore', timeout: 15000 }).status === 0;
  return spawnSync(name, ['--version'], { stdio: 'ignore', timeout: 15000 }).status === 0;
}

// Launch the command with the selected memory ceiling.
async function main(argv) {
  const a = parseCap(argv);
  if (!a.ok) { console.error('usage: node bin/mem-cap.mjs --gb <GB> [--pause-ok] [--prio 0-8] [--name text] -- <command> [args...]'); return 2; }
  const c = capCommand(a.gb, a.cmd);
  if (!c) { console.error('[mem-cap] neither a user systemd nor prlimit is here; the job was not started uncapped'); return 2; }
  console.error('[mem-cap] ' + c[2] + ': ' + a.cmd.join(' '));
  return await new Promise((resolve) => {
    const p = spawn(c[0], c[1], { stdio: 'inherit', detached: a.pauseOk });
    let unregister = null;
    if (a.pauseOk) {
      unregister = registerJob({ pid: p.pid, prio: a.prio, name: a.name });
      console.error('[mem-cap] ' + (unregister ? 'the host\'s watcher may pause it (priority ' + a.prio + ') when memory runs short' : 'could not register it with the host\'s watcher; it runs, but will not be paused'));
      for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { try { process.kill(-p.pid, 'SIGCONT'); process.kill(-p.pid, sig); } catch { /* gone */ } });
    }
    p.on('error', (err) => { if (unregister) unregister(); console.error('[mem-cap] could not start: ' + err.message); resolve(2); });
    p.on('exit', (code, sig) => { if (unregister) unregister(); resolve(code ?? 128 + (os.constants.signals[sig] || 0)); });
  });
}

if (process.argv[1] && /mem-cap\.mjs$/.test(process.argv[1])) main(process.argv.slice(2)).then((c) => process.exit(c));
