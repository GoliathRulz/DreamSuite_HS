// health.mjs - Memory Guard for the web Admin: the server's memory against its real limit, so the Admin acts before
// it runs out instead of being stopped by its host. On Render and in any container the limit is the container's
// cgroup (cgroup v2 memory.max, or v1 memory.limit_in_bytes), not the host machine's memory; without one it is the
// machine's. The page cache the kernel can drop at once (inactive_file) does not count as used, as docker stats
// counts it.
// Every 30 seconds it takes a reading, keeps two hours of them for the chart and acts on the same lines as the PC's
// guard (src-tauri/src/memguard.rs):
// - 85% (alert): a warning on the Admin's Home for the Owner and Admins.
// - 90% (hold): heavy work waits: each sign-in, setup, invite, recovery and device pairing opens an Argon2id vault
//   (64 MiB each), so those answer "busy, try again in a minute" instead of pushing the server over.
// - 95% (stop): devices waiting on a sync are let go early (they ask again by themselves), freeing what they hold.
// - under 80%: heavy work may run again.
// Flow: server.mjs calls start() once; routes.mjs calls heavy() before each heavy request and view() for web_health.
// Works with: server.mjs, lib/routes.mjs, lib/link.mjs (stopAll), web/public/home.js (the Server health chart),
// docs/WEB-EDITION.md, docs/THREAT-MODEL.md.
import fs from 'node:fs';
import os from 'node:os';

// The guard's lines, as shares of the limit: the same as the PC's guard and the Harness Kit's host guard.
export const LINES = { alert: 0.85, pause: 0.9, stop: 0.95, resume: 0.8 };
// How often memory is read.
const EVERY_MS = 30 * 1000;
// Readings kept for the chart (two hours) and actions kept for the list.
const KEEP_READINGS = 240;
const KEEP_ACTIONS = 40;
// A cgroup limit at or above this is no limit at all (cgroup v1 writes a huge number for "none").
const NO_LIMIT = 2 ** 60;

const readings = [];
const actions = [];
let held = false;
let timer = null;

// Reads one cgroup file, or null when it is not there.
function cg(file) {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return null;
  }
}

// One number from a cgroup memory.stat text, or 0.
function stat(text, key) {
  const m = text && new RegExp('^' + key + ' (\\d+)$', 'm').exec(text);
  return m ? Number(m[1]) : 0;
}

// The used bytes and limit from cgroup v2, v1 or the machine, with where they came from. `root` is only for tests.
export function measure(root = process.platform === 'linux' ? '/sys/fs/cgroup' : null) {
  if (!root) return { used: os.totalmem() - os.freemem(), limit: os.totalmem(), source: 'machine' };
  const v2max = cg(root + '/memory.max');
  const v2cur = cg(root + '/memory.current');
  if (v2max && v2cur && v2max !== 'max' && Number(v2max) < NO_LIMIT) {
    const used = Number(v2cur) - stat(cg(root + '/memory.stat'), 'inactive_file');
    return { used: Math.max(0, used), limit: Number(v2max), source: 'container (cgroup v2)' };
  }
  const v1max = cg(root + '/memory/memory.limit_in_bytes');
  const v1cur = cg(root + '/memory/memory.usage_in_bytes');
  if (v1max && v1cur && Number(v1max) < NO_LIMIT) {
    const used = Number(v1cur) - stat(cg(root + '/memory/memory.stat'), 'total_inactive_file');
    return { used: Math.max(0, used), limit: Number(v1max), source: 'container (cgroup v1)' };
  }
  return { used: os.totalmem() - os.freemem(), limit: os.totalmem(), source: 'machine' };
}

// The level a share is at: ok, alert, pause or stop.
export function level(share) {
  if (share >= LINES.stop) return 'stop';
  if (share >= LINES.pause) return 'pause';
  if (share >= LINES.alert) return 'alert';
  return 'ok';
}

// Decides the steps for one reading, pure: hold at 90%, release under 80%, let waiting syncs go at 95%.
export function plan(share, wasHeld) {
  const out = [];
  if (share >= LINES.pause && !wasHeld) out.push('hold');
  if (share < LINES.resume && wasHeld) out.push('release');
  if (share >= LINES.stop) out.push('free');
  return out;
}

// Notes one action for the list and the server log.
function note(act, words) {
  actions.unshift({ at: Math.floor(Date.now() / 1000), act, words });
  actions.length = Math.min(actions.length, KEEP_ACTIONS);
  console.log('[web] memory guard: ' + words);
}

// Takes one reading and acts on it. `free` lets waiting device syncs go. Exported for tests with a made-up reading.
export function tick(m, free = () => {}) {
  const share = m.limit > 0 ? Math.min(1, m.used / m.limit) : 0;
  const pct = Math.round(share * 100);
  readings.push({ at: Math.floor(Date.now() / 1000), share, used: m.used, limit: m.limit });
  if (readings.length > KEEP_READINGS) readings.shift();
  for (const a of plan(share, held)) {
    if (a === 'hold') {
      held = true;
      note('hold', 'Memory is at ' + pct + '%: sign-ins, invites and pairing wait until it is under 80%.');
    } else if (a === 'release') {
      held = false;
      note('release', 'Memory is down to ' + pct + '%: sign-ins, invites and pairing work again.');
    } else if (a === 'free') {
      free();
      note('free', 'Memory reached ' + pct + '%: let waiting device syncs go early to free memory.');
    }
  }
  return share;
}

// Starts the 30-second reading. `free` lets waiting device syncs go (link.stopAll).
export function start(free) {
  if (timer) return;
  const run = () => {
    try {
      tick(measure(), free);
    } catch (e) {
      console.error('[web] memory guard: ' + e.message);
    }
  };
  run();
  timer = setInterval(run, EVERY_MS);
  timer.unref();
}

// Stops the reading (tests and server close).
export function stop() {
  clearInterval(timer);
  timer = null;
}

// Throws a 503 with a plain sentence while heavy work is held.
export function heavy() {
  if (!held) return;
  const last = readings[readings.length - 1];
  const pct = last ? ' (' + Math.round(last.share * 100) + '%)' : '';
  throw Object.assign(
    new Error(
      "The Admin's server is nearly out of memory" +
        pct +
        ', so this waits to keep it running. Try again in a minute or two; it frees up by itself.',
    ),
    { status: 503 },
  );
}

// Clears the readings, the actions and the hold (tests).
export function reset() {
  readings.length = 0;
  actions.length = 0;
  held = false;
}

// Everything the Server health chart shows.
export function view() {
  const last = readings[readings.length - 1] || null;
  const m = last ? null : measure();
  return {
    held,
    level: last ? level(last.share) : 'ok',
    share: last ? last.share : null,
    used: last ? last.used : m.used,
    limit: last ? last.limit : m.limit,
    source: measure().source,
    rss: process.memoryUsage().rss,
    lines: Object.fromEntries(Object.entries(LINES).map(([k, v]) => [k, Math.round(v * 100)])),
    readings: readings.map((r) => ({ at: r.at, share: r.share })),
    actions: actions.slice(),
  };
}
