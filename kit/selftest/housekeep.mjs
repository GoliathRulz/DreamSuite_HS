// Flow: Exercise housekeep behavior with controlled cases and report each assertion.
// Works with: ../bin/housekeep.mjs, ../bin/bounded-run.mjs, ../bin/mem-cap.mjs.
// harness/selftest/housekeep.mjs - R-16: a machine that runs checks cleans up on its own and says so before a disk
// fills. Pure: fake listings and stats. Proves what it removes and, above all, what it never removes.
import { isUnder, nameMatches, planSweeps, applyPlan, checkFloors, compactDue, guestMount, hostFloors, guestDiskDrives, uncoveredDrives, commitVerdict, orphanConsoles } from '../bin/housekeep.mjs';
import { treeOf, endTree, runBoundedSync, parseArgs as boundedArgs, TIMED_OUT } from '../bin/bounded-run.mjs';
import { parseCap, capCommand } from '../bin/mem-cap.mjs';
import { cloudRefusal, parseArgs } from '../bin/precheck.mjs';
import path from 'node:path';

// Milliseconds per day for comparing timestamps.
const DAY = 86400000, now = 100 * DAY;
// planSweeps joins with path.join, which writes backslashes on Windows: the fake listings are keyed the same way, so
// the
// test says the same thing on every system, including Windows.
const J = (...a) => path.join(...a);
const tree = { '/t': ['run-1', 'run-2', 'run-3', 'keepme', 'big'], '/w': ['repo', 'carrier-a'] };
const ages = { [J('/t', 'run-1')]: 5, [J('/t', 'run-2')]: 0.2, [J('/t', 'run-3')]: 9, [J('/t', 'keepme')]: 30, [J('/t', 'big')]: 40, [J('/w', 'repo')]: 50, [J('/w', 'carrier-a')]: 10 };
const stat = (p) => ({ newest: now - ages[p] * DAY, bytes: 1e6, complete: p !== J('/t', 'big') });
const list = (d) => tree[d] || [];
const exists = (p) => p === J('/t', 'run-3', '.running');

// Exercise housekeep behavior against controlled fixture data.
export function housekeepSelftest(check) {
  check('housekeep: a path is under itself and its parents only', isUnder('/a/b/c', '/a/b') && isUnder('/a/b', '/a/b') && !isUnder('/a/bc', '/a/b'));
  check('housekeep: Windows paths compare without case', isUnder('D:\\Games\\Shadows\\x', 'd:\\games\\shadows'));
  check('housekeep: name patterns are prefix*, * or exact', nameMatches('run-9', ['run-*']) && nameMatches('x', ['*']) && !nameMatches('keepme2', ['keepme']));
  const plan = planSweeps([{ dir: '/t', names: ['run-*', 'big'], days: 1, kind: 'temp' }, { dir: '/w', names: ['*'], days: 3, kind: 'checkout' }],
    { protect: ['/w/repo'], locks: ['.running'], now, list, stat, exists });
  const got = plan.map((e) => e.path).sort().join();
  check('housekeep: old matching entries are planned', got === [J('/t', 'run-1'), J('/w', 'carrier-a')].sort().join());
  check('housekeep: a young entry stays', !got.includes('run-2'));
  check('housekeep: an entry holding a lock file stays (a run still going)', !got.includes('run-3'));
  check('housekeep: a name no sweep matches stays', !got.includes('keepme'));
  check('housekeep: a tree too big to walk counts as new and stays', !got.includes('big'));
  check('housekeep: a protected path never enters a plan, whatever the sweep says', !got.includes('/w/repo'));
  check('housekeep: a sweep over a protected path\'s parent cannot take the parent', planSweeps([{ dir: '/', names: ['w'], days: 0 }], { protect: ['/w/repo'], now, list: () => ['w'], stat: () => ({ newest: 0, bytes: 1, complete: true }), exists }).length === 0);
  const gone = [];
  const r = applyPlan([...plan, { path: '/w/repo/sub', bytes: 5 }], { protect: ['/w/repo'], rm: (p) => gone.push(p) });
  check('housekeep: apply removes the plan and refuses a protected path again', r.removed === 2 && gone.join() === [J('/t', 'run-1'), J('/w', 'carrier-a')].join() && r.failed[0].why === 'protected');
  const r2 = applyPlan([{ path: '/x', bytes: 1 }], { rm: () => { const e = new Error('busy'); e.code = 'EBUSY'; throw e; } });
  check('housekeep: a failed remove is reported, not thrown', r2.removed === 0 && r2.failed[0].why === 'EBUSY');
  const fl = checkFloors([{ path: 'C:', minFreeGB: 30 }, { path: 'D:', minFreeGB: 30, minFreePct: 10 }, { path: 'Q:', minFreeGB: 1 }],
    (p) => { if (p === 'Q:') throw Object.assign(new Error('no'), { code: 'ENOENT' }); return p === 'C:' ? { bavail: 50e9, blocks: 500e9, bsize: 1 } : { bavail: 5e9, blocks: 156e9, bsize: 1 }; });
  check('housekeep: a drive above its floor is fine', fl[0].below === false && fl[0].freeGB === 50);
  check('housekeep: a drive under its floor is named with why', fl[1].below && /under the floor of 30 GB/.test(fl[1].why) && /%/.test(fl[1].why));
  check('housekeep: a drive that is not here is reported, not an alarm', fl[2].below === false && /not here/.test(fl[2].why));
  check('housekeep: compaction is due only past the slack', compactDue(77, 40, 20) && !compactDue(50, 40, 20) && !compactDue(null, 1));
  check('host: a host path maps to its guest mount', guestMount('E:\\') === '/mnt/e' && guestMount('D:\\tmp\\h.json') === '/mnt/d/tmp/h.json' && guestMount('/x') === null);
  const hf = hostFloors([{ path: 'E:\\', minFreeGB: 25 }, { path: 'Q:\\', minFreeGB: 1 }], { exists: (p) => p === '/mnt/e', statfs: (p) => (p === '/mnt/e' ? { bavail: 6e9, blocks: 2e12, bsize: 1 } : null) });
  check('host: a host drive under its floor is seen from the guest, by its host name; an unmounted one is skipped', hf.length === 1 && hf[0].path === 'E:\\' && hf[0].below);
  const reg = '    BasePath    REG_SZ    \\\\?\\E:\\WSL\\Ubuntu\r\n    BasePath    REG_EXPAND_SZ    C:\\Users\\u\\CI\\wsl\r\n';
  check('host: the drives under WSL disks and the default swap are read', guestDiskDrives(reg, '', 'D:\\Temp').join() === 'C,D,E');
  check('host: a swapFile in .wslconfig wins over the default', guestDiskDrives('', '[wsl2]\nSwapFile = "F:\\\\swap.vhdx"\n', 'C:\\T').join() === 'F');
  check('host: a WSL disk drive with no floor is named', uncoveredDrives(['C', 'E'], [{ path: 'C:\\' }, { path: 'D:\\' }]).join() === 'E');
  const at = new Date(1e12).toISOString();
  const hi = commitVerdict({ at, commitGB: 52.1, limitGB: 56.1, top: [{ name: 'vmmemWSL', gb: 16 }] }, { now: 1e12 });
  check('host: commit at or over the ceiling refuses and names the biggest', hi.below && /93%/.test(hi.why) && /vmmemWSL 16\.0 GB/.test(hi.why));
  check('host: commit under the ceiling runs', commitVerdict({ at, commitGB: 37.8, limitGB: 56.1 }, { now: 1e12 }).below === false);
  check('host: no reading or an old one is said, not a refusal', !commitVerdict(null).below && /not watched/.test(commitVerdict({ at, commitGB: 55, limitGB: 56 }, { now: 1e12 + 600000 }).why));
  check('mem-cap: needs a size and a command', parseCap(['--gb', '8', '--', 'python3', 'x.py']).ok && !parseCap(['--', 'x']).ok && !parseCap(['--gb', '8']).ok);
  const sd = capCommand(2, ['job'], (t) => t === 'systemd-scope'), pl = capCommand(2, ['job'], (t) => t === 'prlimit');
  check('mem-cap: a systemd scope with no swap first, else an address-space limit, else nothing', sd[0] === 'systemd-run' && sd[1].includes('MemorySwapMax=0') && pl[0] === 'prlimit' && pl[1][0] === '--as=' + 2 * 1024 ** 3 && capCommand(2, ['job'], () => false) === null);
  check('local: a cloud precheck that reports needs a reason (R-1)', !!cloudRefusal('cloud', parseArgs([])));
  check('local: with --cloud-why it runs, and the owner\'s machine needs none', cloudRefusal('cloud', parseArgs(['--cloud-why', 'owner machine overloaded'])) === null && cloudRefusal('local', parseArgs([])) === null);
  check('local: a dry or --no-send run is not a precheck', cloudRefusal('cloud', parseArgs(['--dry'])) === null && cloudRefusal('cloud', parseArgs(['--no-send'])) === null);
  // R-16: a timed child leaves nothing behind (bin/bounded-run.mjs), and orphaned console hosts are counted
  const M = 60000, T0 = 1000 * M;
  const rows = [
    { id: 10, parent: 1, name: 'node.exe', at: T0 - 60 * M },
    { id: 20, parent: 10, name: 'wsl.exe', at: T0 },
    { id: 21, parent: 20, name: 'conhost.exe', at: T0 + 5 },
    { id: 22, parent: 20, name: 'wslhost.exe', at: T0 + 9 },
    { id: 23, parent: 22, name: 'conhost.exe', at: T0 + 12 },
    { id: 24, parent: 20, name: 'conhost.exe', at: T0 - 90 * M },
  ];
  const tree = treeOf(rows, 20, T0).map((r) => r.id).sort();
  check('bounded-run: a timed-out child\'s tree is it and what it started since, at any depth; an older process that took a reused id is not', tree.join() === '20,21,22,23');
  const freed = [...rows.filter((r) => r.id !== 20), { id: 20, parent: 3, name: 'other.exe', at: T0 + 2 * M }, { id: 25, parent: 20, name: 'conhost.exe', at: T0 + 2 * M + 5 }];
  const reused = treeOf(freed, 20, T0, T0 + M).map((r) => r.id).sort();
  check('bounded-run: once the child has gone, a process that took its id later, and what that process started, are left alone; the child\'s own are still found', reused.join() === '21,22,23');
  const middle = [{ id: 20, parent: 10, name: 'wsl.exe', at: T0 }, { id: 31, parent: 30, name: 'conhost.exe', at: T0 + 100 }, { id: 32, parent: 30, name: 'helper.exe', at: T0 + 120 }];
  const seen = treeOf(middle, 20, T0, T0 + M, new Map([[30, T0 + 50]])).map((r) => r.id).sort();
  check('bounded-run: a helper whose parent (seen earlier in the tree) already exited is still the call\'s', seen.join() === '20,31,32' && treeOf(middle, 20, T0, T0 + M).length === 1);
  const ended = [];
  let reads = 0;
  const flaky = endTree({ root: 20, startedAt: T0, killedAt: T0 + M, table: () => (++reads === 1 ? null : reads === 2 ? rows : rows.filter((r) => ![20, 21, 22, 23].includes(r.id))), end: (ids) => { ended.push(...ids); return ids; } });
  check('bounded-run: at the limit the tree is ended and checked again; a failed table read is retried', flaky.error === null && ended.sort().join() === '20,21,22,23' && reads === 3);
  const blind = endTree({ root: 20, startedAt: T0, killedAt: T0 + M, table: () => null, end: () => [] });
  check('bounded-run: a table that cannot be read is reported, never taken for nothing to end', /could not be read/.test(blind.error) && blind.reaped.length === 0);
  const fine = runBoundedSync('x', [], { timeoutMs: 5 }, { platform: 'linux', spawn: () => ({ status: 0 }) });
  check('bounded-run: elsewhere a call that finishes in time is spawnSync\'s answer', !fine.timedOut && fine.status === 0 && fine.reaped.length === 0);
  const viaGuard = runBoundedSync('wsl.exe', ['-d', 'X'], { timeoutMs: 5, input: 'R' }, { platform: 'win32', spawn: (c, a, o) => ({ pid: 9, status: 124, cmd: c, args: a, opts: o }), report: () => JSON.stringify({ timedOut: true, reaped: [20, 21], error: null }) });
  check('bounded-run: on Windows the call runs under the guard (input passed on) and a timeout reads as spawnSync\'s, with what was ended', viaGuard.timedOut && viaGuard.error.code === 'ETIMEDOUT' && viaGuard.status === null && viaGuard.reaped.length === 2 && viaGuard.args.includes('--guard') && viaGuard.opts.input === 'R' && viaGuard.opts.windowsHide === true);
  const noReport = runBoundedSync('wsl.exe', [], { timeoutMs: 5 }, { platform: 'win32', spawn: () => ({ status: 1 }), report: () => { throw new Error('none'); } });
  check('bounded-run: a guard that wrote no report says so', /no report/.test(noReport.reapError));
  const ca = boundedArgs(['--timeout-s', '30', '--', 'wsl.exe', '-d', 'X']);
  check('bounded-run: the command line takes --timeout-s and the command after --, and a timeout exits 124', ca.timeoutMs === 30000 && ca.cmd.join(' ') === 'wsl.exe -d X' && TIMED_OUT === 124);
  const pile = [{ id: 5, parent: 0, name: 'svchost.exe', at: 1 }, { id: 6, parent: 99, name: 'conhost.exe', at: T0 - 40 * M }, { id: 7, parent: 99, name: 'conhost.exe', at: T0 - 5 * M },
    { id: 8, parent: 5, name: 'conhost.exe', at: T0 - 40 * M }, { id: 9, parent: 30, name: 'ConHost.exe', at: T0 - 40 * M }, { id: 30, parent: 5, name: 'cmd.exe', at: T0 - 2 * M }];
  const orphans = orphanConsoles(pile, { now: T0, minAgeMs: 30 * M }).map((r) => r.id).sort();
  check('housekeep: an orphaned conhost.exe is one whose parent is gone or newer than it, and old enough; a young one and one with its parent are not', orphans.join() === '6,9');
}
