// Flow: Probe services on a schedule and save availability and outage history.
// Works with: ../console/book.mjs, ./store.mjs.
// harness/admin/health.mjs - THE SERVER HEALTH TILE: is the live site up, how fast, since when; did the last deploy
// pass its smoke test; and the Admin's own machine (memory, CPU, disk).
//
//   GET /api/admin/health   (server:read)  uptime by day for 30 days, the outages, the smoke tests, the machine
//
// UPTIME. Every PROBE_MS (a minute) the Admin asks the site's health address (admin.tiles.json "site.url" plus
// "site.health", "/" by default) the way a visitor would, with no cookie: an answer of 200 to 399 within TIMEOUT_MS is
// up, anything else (a 5xx, a timeout, no answer) is down. DOWN_AFTER downs in a row open an outage, the first up after
// it closes it. Each probe folds into its UTC hour (count, ups, total and slowest time), HOURS of them kept, so the 30
// day chart survives a restart. The Admin measures from where it runs: a fault between it and the site reads as down
// too, and a minute the Admin itself was not running is not counted at all, never as up.
//
// THE SMOKE TEST. When a runner reports a deploy (POST /api/harness/deploys, the console's `onDeploy`), the Admin waits
// SMOKE_WAIT_MS, then asks the health address and the front page, up to SMOKE_TRIES times SMOKE_GAP_MS apart. A deploy
// that never answers goes on the Team board to the owner as tier 1, with its commit (LESSONS.md P-27).
//
// THE MACHINE: the Admin process's memory, the machine's memory and load, and the free space on the disk that holds
// the Admin's books (fs.statfs). Read when the page asks; nothing kept.
//
// BACKUPS are not in this version: the tile says so. Until they arrive, back up the Admin's folder with your host's
// own snapshots (harness/admin/README.md, "Where things are kept").
//
// THE BOOK: health.json in the Admin's folder (0600, atomic, harness/admin/store.mjs), written at most every WRITE_MS
// and whenever an outage opens or closes.
import os from 'node:os';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { text } from '../console/book.mjs';
import { createStore } from './store.mjs';

// Interval between service availability checks.
export const PROBE_MS = 60 * 1000;
// Deadline for a single availability request.
export const TIMEOUT_MS = 10 * 1000;
// Consecutive failures required to mark an outage.
export const DOWN_AFTER = 2;
// Hourly history window displayed by the tile.
export const HOURS = 30 * 24;
// Recent outages retained for investigation.
export const KEEP_DOWNS = 200;
// Recent smoke checks kept for comparison.
export const KEEP_SMOKES = 50;
// Delay before checking a deployment.
export const SMOKE_WAIT_MS = 60 * 1000;
// Pause between attempts to verify a deployment.
export const SMOKE_GAP_MS = 20 * 1000;
// Retry budget for a deployment check.
export const SMOKE_TRIES = 3;
// Interval for saving updated health records.
const WRITE_MS = 10 * 60 * 1000;
// Milliseconds per day for comparing timestamps.
const DAY_MS = 86400000;
// Milliseconds per hourly history bucket.
const HOUR_MS = 3600000;

const hourKey = (t) => new Date(Math.floor(t / HOUR_MS) * HOUR_MS).toISOString().slice(0, 13);
const dayKey = (t) => new Date(t).toISOString().slice(0, 10);
const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms).unref()) : Promise.resolve());

/** The site's health address from its settings, or null. */
export function healthUrl(site) {
  try {
    const u = new URL(String((site && site.url) || ''));
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const p = typeof site.health === 'string' && /^\/[^\s?#]{0,200}$/.test(site.health) ? site.health : '/';
    return u.origin + p;
  } catch (err) { return null; }
}

/**
 * `o`: dir (the Admin's folder), site () -> admin.tiles.json "site", onSmokeFail (smoke) -> called for a deploy that
 * never answered, fetch, now, log, statfs, ticks (false: no probing on a timer; tests call probe()), waits ({ wait,
 * gap } in ms, for tests).
 */
export function createHealth(opts) {
  const o = opts || {};
  if (!o.dir) throw new Error('the Server health tile needs the Admin\'s folder (dir)');
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const log = typeof o.log === 'function' ? o.log : () => {};
  const siteOf = typeof o.site === 'function' ? o.site : () => ({});
  const doFetch = o.fetch || (typeof fetch === 'function' ? fetch : null);
  const statfs = o.statfs || ((d) => fsp.statfs(d));
  const waits = Object.assign({ wait: SMOKE_WAIT_MS, gap: SMOKE_GAP_MS }, o.waits || {});
  const store = createStore(path.join(o.dir, 'health.json'), { v: 1, hours: {}, downs: [], smokes: [], since: null }, log);
  const started = now();
  let state = { up: null, since: null, streak: 0, last: null };
  let dirty = false, lastWrite = 0, timer = null, probing = null;

  /** One ask: { up, ms, status, why }. Never throws. */
  async function ask(url) {
    if (!url || !doFetch) return { up: false, ms: 0, status: null, why: 'no address' };
    const t0 = now();
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await doFetch(url, { method: 'GET', redirect: 'manual', cache: 'no-store', signal: ctl.signal, headers: { 'user-agent': 'harness health probe' } });
      try { await res.arrayBuffer(); } catch (err) { /* the body is not needed */ }
      const ms = Math.max(0, now() - t0);
      const up = res.status >= 200 && res.status < 400;
      return { up, ms, status: res.status, why: up ? null : 'answered ' + res.status };
    } catch (err) {
      return { up: false, ms: Math.max(0, now() - t0), status: null, why: err && err.name === 'AbortError' ? 'no answer in ' + TIMEOUT_MS / 1000 + ' s' : 'could not connect' };
    } finally { clearTimeout(t); }
  }

  // Persist the current service health history.
  async function save(force) {
    if (!dirty || store.damaged()) return;
    if (!force && now() - lastWrite < WRITE_MS) return;
    dirty = false; lastWrite = now();
    try { await store.change(() => {}); } catch (err) { dirty = true; log('[health] the book could not be written: ' + (err && err.message)); }
  }

  /** One probe of the site, folded into its hour and the outage state. Returns the answer, or null with no address. */
  async function probe() {
    const url = healthUrl(siteOf());
    if (!url) return null;
    if (probing) return probing;
    probing = (async () => {
      const r = await ask(url);
      const t = now();
      const bk = store.get();
      if (!bk.since) bk.since = new Date(t).toISOString();
      const h = bk.hours[hourKey(t)] || (bk.hours[hourKey(t)] = { n: 0, up: 0, ms: 0, max: 0 });
      h.n++;
      if (r.up) { h.up++; h.ms += r.ms; h.max = Math.max(h.max, r.ms); }
      const keys = Object.keys(bk.hours).sort();
      for (const k of keys.slice(0, Math.max(0, keys.length - HOURS))) delete bk.hours[k];
      let turned = false;
      if (r.up) {
        const open = bk.downs.length ? bk.downs[bk.downs.length - 1] : null;
        if (open && !open.to) { open.to = new Date(t).toISOString(); turned = true; log('[health] the site is up again after ' + Math.round((t - Date.parse(open.from)) / 60000) + ' min'); }
        state = { up: true, since: state.up === true ? state.since : new Date(t).toISOString(), streak: 0, last: r };
      } else {
        state.streak++;
        state.last = r;
        if (state.streak === DOWN_AFTER) {
          const from = t - (DOWN_AFTER - 1) * PROBE_MS;
          bk.downs.push({ from: new Date(from).toISOString(), to: null, why: text(r.why, 80) });
          if (bk.downs.length > KEEP_DOWNS) bk.downs = bk.downs.slice(-KEEP_DOWNS);
          state.up = false; state.since = new Date(from).toISOString();
          turned = true;
          log('[health] the site is down: ' + r.why);
        }
      }
      dirty = true;
      await save(turned);
      return r;
    })();
    try { return await probing; } finally { probing = null; }
  }

  /** After a deploy: the health address and the front page, a few tries apart. Resolves with the smoke row. */
  async function smoke(deploy) {
    const site = siteOf();
    const url = healthUrl(site);
    const commit = String((deploy && deploy.commit) || '').slice(0, 40);
    if (!url) return null;
    const front = new URL('/', url).href;
    await sleep(waits.wait);
    let last = null;
    for (let i = 0; i < SMOKE_TRIES; i++) {
      if (i) await sleep(waits.gap);
      const a = await ask(url);
      const b = front === url ? a : await ask(front);
      last = { health: a, front: b };
      if (a.up && b.up) break;
    }
    const ok = last.health.up && last.front.up;
    const row = { commit, at: new Date(now()).toISOString(), ok, ms: last.health.ms, detail: ok ? 'The health address and the front page answered.' : text([!last.health.up && 'the health address ' + last.health.why, !last.front.up && 'the front page ' + last.front.why].filter(Boolean).join('; '), 200) };
    try { await store.change((bk) => { bk.smokes.push(row); if (bk.smokes.length > KEEP_SMOKES) bk.smokes = bk.smokes.slice(-KEEP_SMOKES); }); } catch (err) { log('[health] the smoke test could not be written: ' + (err && err.message)); }
    log('[health] smoke test of ' + commit.slice(0, 7) + ': ' + (ok ? 'passed' : 'FAILED, ' + row.detail));
    if (!ok && typeof o.onSmokeFail === 'function') { try { await o.onSmokeFail(row); } catch (err) { log('[health] the failed smoke test could not go on the board: ' + (err && err.message)); } }
    return row;
  }

  // Collect local resource readings for the health view.
  async function machine() {
    const mem = process.memoryUsage();
    let disk = null;
    try { const s = await statfs(o.dir); disk = { total: s.blocks * s.bsize, free: s.bavail * s.bsize }; } catch (err) { disk = null; }
    const cores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
    return {
      adminRss: mem.rss, adminHeap: mem.heapUsed, total: os.totalmem(), free: os.freemem(), cores,
      load: process.platform === 'win32' ? null : os.loadavg().map((x) => Math.round(x * 100) / 100),
      disk, adminUp: Math.round((now() - started) / 1000), node: process.version, platform: process.platform,
    };
  }

  // Prepare probe history for dashboard display.
  async function view() {
    const t = now();
    const bk = store.get();
    const days = [];
    for (let i = 29; i >= 0; i--) {
      const d = dayKey(t - i * DAY_MS);
      let n = 0, up = 0, ms = 0, max = 0;
      for (const [k, h] of Object.entries(bk.hours)) if (k.startsWith(d)) { n += h.n; up += h.up; ms += h.ms; max = Math.max(max, h.max); }
      days.push({ day: d, probes: n, up, share: n ? up / n : null, avgMs: up ? Math.round(ms / up) : null, maxMs: up ? max : null });
    }
    const share = (from) => { let n = 0, up = 0; for (const [k, h] of Object.entries(bk.hours)) if (k >= hourKey(from)) { n += h.n; up += h.up; } return n ? up / n : null; };
    const url = healthUrl(siteOf());
    return {
      ok: true, url, on: !!url && o.ticks !== false, since: bk.since,
      now: { up: state.up, since: state.since, last: state.last },
      uptime: { day: share(t - DAY_MS), week: share(t - 7 * DAY_MS), month: share(t - 30 * DAY_MS) },
      days, downs: bk.downs.slice().reverse().slice(0, 50), smokes: bk.smokes.slice().reverse(),
      machine: await machine(), backups: { on: false, why: 'Backups are not in this version of the kit. Use your host\'s own snapshots of the Admin\'s folder until they arrive.' },
      damaged: store.damaged(),
    };
  }

  // Schedule recurring availability probes for configured services.
  function start() {
    if (o.ticks === false || timer) return;
    timer = setInterval(() => { probe().catch(() => {}); }, PROBE_MS);
    timer.unref();
    setTimeout(() => { probe().catch(() => {}); }, 5000).unref();
  }
  // Cancel scheduled work when monitoring ends.
  function stop() { if (timer) clearInterval(timer); timer = null; }
  return { probe, smoke, view, start, stop, flush: async () => { await save(true); await store.flush(); }, damaged: () => store.damaged() };
}
