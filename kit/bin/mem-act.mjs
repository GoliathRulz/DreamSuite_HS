// Flow: Read memory pressure and select actions for active jobs.
// Works with: the harness runner and its project configuration.
// bin/mem-act.mjs - THE HOST'S MEMORY IS ACTED ON BEFORE ANYTHING CRASHES (rule R-16). A guard that only refuses to
// start a run cannot protect a host that runs short of memory during an active job.
// The watcher therefore evaluates pressure repeatedly and reports transitions
// as it moves through these steps:
//
//   at `alert` (85%)  the Linux guests' page cache is dropped (clean cache only: nothing is lost), so the virtual
//                     machine gives that memory back to the host; at most once every 5 minutes
//   at `pause` (90%)  the job of lowest priority that asked to be paused is stopped where it is (SIGSTOP, its whole
//                     group), one per reading; runs start no new suite
//   at `stop` (95%)   a paused job, or the lowest running one, is ended (SIGTERM, then SIGKILL after 10 s); a stress
//                     run is ended last, and only gracefully (SIGTERM: it keeps the suites it finished)
//   under `resume` (80%) one paused job goes on (SIGCONT) per reading, most important first
//
// Only a job that registered itself is ever touched: `node bin/mem-cap.mjs --pause-ok` (or registerJob) writes
// <dir>/<pid> with its start time, priority and kind, and the action checks that the process still has that start time
// and belongs to the same user as the file, and never root. A gate job never registers, nor does a plain check run, and
// nothing outside the guests (the owner's own programs) is ever paused or ended. HARNESS_HOST_ACT=0 turns acting off.
import fs from 'node:fs';
import path from 'node:path';

// Pressure thresholds for managing active work.
export const MEMORY_LINES = Object.freeze({ alert: 0.85, pause: 0.90, stop: 0.95, resume: 0.80 });
// Directory with the records of active jobs.
export const JOBS_DIR = '/tmp/harness-jobs';
/** A stress run's priority: the last to be ended, never paused (a paused stress times nothing true). */
export const STRESS_PRIO = 9;

/** 0 under alert, 1 alert, 2 pause, 3 stop. */
export function memoryLevel(share, lines = MEMORY_LINES) {
  if (!Number.isFinite(share)) return 0;
  return share >= lines.stop ? 3 : share >= lines.pause ? 2 : share >= lines.alert ? 1 : 0;
}

/** Rows from the guests' `list`: "<prio> <pid> <state> <kind> <name...>", tagged with their guest. */
export function parseJobRows(text, distro) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const m = /^(\d+) (\d+) (\S) (job|stress) ?(.*)$/.exec(line.trim());
    if (m) out.push({ distro, prio: Number(m[1]), pid: Number(m[2]), paused: m[3] === 'T', kind: m[4], name: m[5].slice(0, 80) });
  }
  return out;
}

/**
 * What to do for one reading: a list of { verb: 'drop'|'pause'|'stop'|'resume', distro?, pid?, why }. `memo` is the
 * watcher's own state between readings ({ droppedAt }), updated here. Pure: the caller does it and says it.
 */
export function planActions(share, rows, memo, { lines = MEMORY_LINES, now = Date.now(), dropEveryMs = 300000, distros = [] } = {}) {
  const level = memoryLevel(share, lines), acts = [], pct = Math.round(100 * share) + '%';
  const jobs = rows.filter((r) => r.kind === 'job');
  const byPrio = (a, b) => a.prio - b.prio || a.pid - b.pid;
  if (level >= 1 && (memo.droppedAt == null || now - memo.droppedAt >= dropEveryMs)) {
    memo.droppedAt = now;
    for (const d of distros) acts.push({ verb: 'drop', distro: d, why: 'host memory at ' + pct + ': the guests\' clean page cache goes back to the host' });
  }
  if (level === 2) {
    const next = jobs.filter((r) => !r.paused).sort(byPrio)[0];
    if (next) acts.push({ verb: 'pause', distro: next.distro, pid: next.pid, why: 'host memory at ' + pct + ': ' + next.name + ' (priority ' + next.prio + ') waits until it is under ' + Math.round(100 * lines.resume) + '%' });
  }
  if (level === 3) {
    const next = jobs.filter((r) => r.paused).sort(byPrio)[0] || jobs.filter((r) => !r.paused).sort(byPrio)[0] || rows.filter((r) => r.kind === 'stress').sort(byPrio)[0];
    if (next) acts.push({ verb: 'stop', distro: next.distro, pid: next.pid, why: 'host memory at ' + pct + ': ' + next.name + (next.kind === 'stress' ? ' (a stress run, stopped gracefully: it keeps the suites it finished)' : ' (priority ' + next.prio + ') is ended before the machine runs out') });
  }
  if (share < lines.resume) {
    const back = jobs.filter((r) => r.paused).sort((a, b) => b.prio - a.prio || a.pid - b.pid)[0];
    if (back) acts.push({ verb: 'resume', distro: back.distro, pid: back.pid, why: 'host memory at ' + pct + ': ' + back.name + ' goes on' });
  }
  return acts;
}

/**
 * The guest's side, run as root with `sh -c GUEST_JOBS sh <verb> [pid]`: `list`, `drop`, `pause PID`, `stop PID`,
 * `resume PID`. A pid is acted on only while its registration holds: the same start time, a file owned by the same user
 * as the process, and that user is not root. A registered job leads its own process group (mem-cap starts it so), and
 * the whole group is signalled; a stress run gets one SIGTERM on its own process.
 */
export const GUEST_JOBS = [
  "set -u",
  "d=${HARNESS_JOBS_DIR:-__DIR__}",
  "verb=$1; want=${2:-}",
  "# the folder is root's, open to all with the sticky bit, so a job may add and remove only its own file",
  "if [ -d \"$d\" ] && [ ! -L \"$d\" ]; then chown 0:0 \"$d\" && chmod 1777 \"$d\"; elif [ ! -e \"$d\" ]; then mkdir -m 1777 \"$d\"; fi",
  "row() {",
  "  f=$1; pid=${f##*/}",
  "  case $pid in ''|*[!0-9]*) return 1;; esac",
  "  [ -f \"$f\" ] && [ ! -L \"$f\" ] || return 1",
  "  read -r start prio kind name < \"$f\" || return 1",
  "  st=$(cat /proc/$pid/stat 2>/dev/null) || { rm -f \"$f\"; return 1; }",
  "  rest=${st##*) }",
  "  set -- $rest",
  "  state=$1; pg=$3; now=${20}",
  "  [ \"$now\" = \"$start\" ] || { rm -f \"$f\"; return 1; }",
  "  fu=$(stat -c %u \"$f\"); pu=$(stat -c %u /proc/$pid)",
  "  [ \"$fu\" = \"$pu\" ] && [ \"$pu\" != 0 ] || return 1",
  "  echo \"$prio $pid $state $kind $pg $name\"",
  "}",
  "case $verb in",
  "  drop) sync; echo 1 > /proc/sys/vm/drop_caches && echo \"dropped\";;",
  "  list) [ -d \"$d\" ] || exit 0; for f in \"$d\"/*; do row \"$f\" | awk '{ $5 = \"\"; print }' | sed 's/  */ /g'; done; exit 0;;",
  "  pause|stop|resume)",
  "    case $want in ''|*[!0-9]*) echo \"no pid\"; exit 2;; esac",
  "    r=$(row \"$d/$want\") || { echo \"$want is not a registered job now\"; exit 3; }",
  "    set -- $r; kind=$4; pg=$5",
  "    if [ \"$kind\" = stress ]; then",
  "      [ \"$verb\" = stop ] || { echo \"a stress run is never paused\"; exit 3; }",
  "      kill -TERM \"$want\" && echo \"asked stress run $want to stop\"; exit 0",
  "    fi",
  "    tgt=$want; [ \"$pg\" = \"$want\" ] && tgt=-$want",
  "    case $verb in",
  "      pause) kill -STOP $tgt && echo \"paused $want\";;",
  "      resume) kill -CONT $tgt && echo \"resumed $want\";;",
  "      stop) kill -CONT $tgt 2>/dev/null; kill -TERM $tgt && echo \"stopped $want\"",
  "        i=0; while [ $i -lt 10 ] && row \"$d/$want\" > /dev/null; do sleep 1; i=$((i+1)); done",
  "        if row \"$d/$want\" > /dev/null; then kill -KILL $tgt && echo \"killed $want\"; fi",
  "        rm -f \"$d/$want\";;",
  "    esac;;",
  "  *) echo \"verb?\"; exit 2;;",
  "esac"
].join('\n').replace('__DIR__', JOBS_DIR) + '\n';

/**
 * Registers this process (or `pid`) as a job the host's watcher may pause or end: <dir>/<pid> holds its start time,
 * priority, kind and name. Linux only; returns a function that removes it (call it when the job ends), or null.
 */
export function registerJob({ pid = process.pid, prio = 1, kind = 'job', name = '', dir = JOBS_DIR, env = process.env } = {}) {
  if (process.platform !== 'linux' || env.GITHUB_ACTIONS === 'true') return null;
  try {
    const t = fs.readFileSync('/proc/' + pid + '/stat', 'utf8');
    const start = t.slice(t.lastIndexOf(')') + 2).split(' ')[19];
    try { fs.mkdirSync(dir, { mode: 0o1777 }); fs.chmodSync(dir, 0o1777); } catch { /* there already */ }
    const file = path.join(dir, String(pid));
    fs.writeFileSync(file, [start, Math.max(0, Math.min(9, Math.round(prio))), kind === 'stress' ? 'stress' : 'job', String(name).replace(/[\r\n]/g, ' ').slice(0, 80)].join(' ') + '\n', { mode: 0o644 });
    return () => { try { fs.rmSync(file, { force: true }); } catch { /* gone */ } };
  } catch { return null; }
}
