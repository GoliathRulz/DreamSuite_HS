// Flow: Build the run event and send its result to the configured console.
// Works with: ./config.mjs.
// harness/bin/send-run.mjs - tells the Harness Console about a run, a read map or a deploy.
//
//   node harness/bin/send-run.mjs --github start     the workflow's first step: this run is "running"
//   node harness/bin/send-run.mjs --github finish    its last step: the outcome, every suite and its seconds, and the
// last lines a failed suite printed (the same run replaces "running"),
//                                                    then the read map of the run's record
//   node harness/bin/send-run.mjs --deploy <commit>  the host's deploy step: this commit is live now (the fourth light)
//   node harness/bin/send-run.mjs --stdin            one { run } from stdin (the precheck, behind a proxy)
//   node harness/bin/send-run.mjs --call             one { method, route, body } from stdin (the same, for the map)
//   import { send, putMap, getMap, sendDeploy } from './send-run.mjs'
//
// THE KEY is HARNESS_KEY: a runner key from the console's Runner keys (a CI secret, an environment variable on the
// machine; never in the code, never in a chat). THE ADDRESS is HARNESS_URL, the console's https address. No key or no
// address: one line saying so, and exit 0. A log never stops a check: every failure to send is one line and exit 0 (the
// workflow's step also sets continue-on-error). Node's fetch ignores HTTPS_PROXY unless NODE_USE_ENV_PROXY=1, so behind
// a proxy the send goes through a child Node with it set.
//
// THE READ MAP: the finish step also sends which files each suite read in this run (the record, without a single hash
// or byte of any file), and the console keeps the newest one. The precheck on a fresh machine fetches it, so it picks
// the suites a change can reach the way the gate does from its first run.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig, SUITE_NAME } from './config.mjs';

// Number of trailing log lines attached to a result.
const TAIL_LINES = 40;

/** The last lines a suite printed, from its log, as the console keeps them (60 at most, 400 characters each). */
export function tailOf(file, n) {
  try {
    const lines = fs.readFileSync(file, 'utf8').replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/).filter((l) => l.trim());
    return lines.slice(-(n || TAIL_LINES)).map((l) => l.slice(0, 400));
  } catch (err) { return null; }
}

/**
 * One request to the console with the runner key. Resolves { ok, status, json, reason? } and never throws. Behind a
 * proxy it goes through a child Node with NODE_USE_ENV_PROXY set.
 */
export async function call(method, route, payload, opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const key = String(o.key != null ? o.key : env.HARNESS_KEY || '').trim();
  const base = String(o.url || env.HARNESS_URL || '').replace(/\/+$/, '');
  if (!key) return { ok: false, status: 0, json: {}, reason: 'no-key' };
  if (!base) return { ok: false, status: 0, json: {}, reason: 'no-url' };
  if (!/^https:\/\//.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(base)) return { ok: false, status: 0, json: {}, reason: 'not-https' };
  if ((env.HTTPS_PROXY || env.https_proxy) && !env.NODE_USE_ENV_PROXY && !o.direct) {
    const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--call'], {
      input: JSON.stringify({ method, route, body: payload }), encoding: 'utf8', timeout: 30000, maxBuffer: 32 * 1024 * 1024,
      env: Object.assign({}, env, { NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1', HARNESS_URL: base, HARNESS_KEY: key }),
    });
    try { return JSON.parse(String(child.stdout || '').trim().split('\n').pop()); } catch (err) { return { ok: false, status: 0, json: {}, reason: 'send-failed' }; }
  }
  try {
    const res = await fetch(base + route, {
      method,
      headers: Object.assign({ Authorization: 'Bearer ' + key, 'User-Agent': 'harness-send' }, payload === undefined ? {} : { 'Content-Type': 'application/json' }),
      body: payload === undefined ? undefined : JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.status >= 200 && res.status < 300 && json.ok === true, status: res.status, json: json || {} };
  } catch (err) {
    return { ok: false, status: 0, json: {}, reason: (err && err.name === 'TimeoutError') ? 'timeout' : 'unreachable' };
  }
}

/** Sends { run }. Resolves { ok, status, id?, reason? } and never throws. */
export async function send(run, opts) {
  const r = await call('POST', '/api/harness/runs', { run }, opts);
  if (r.status === 0) return r;
  return { ok: r.status === 201 && r.json.ok === true, status: r.status, id: r.json.id, reason: r.json.reason, field: r.json.field };
}

/** Tells the console `commit` is live (the host's deploy step). */
export async function sendDeploy(commit, opts) {
  const r = await call('POST', '/api/harness/deploys', { commit: String(commit || '').toLowerCase(), host: String((opts && opts.host) || '').slice(0, 60) }, opts);
  if (r.status === 0) return r;
  return { ok: r.ok, status: r.status, reason: r.json.reason };
}

/**
 * The run's record as the map the console keeps: for each suite the trace keys of what it read ("r src/app.js",
 * "d lib", "n check:x"), whether its trace was incomplete, and nothing else (no hash, no content, no result).
 */
export function compactMap(proof) {
  const keys = [], at = new Map(), suites = {};
  for (const [s, e] of Object.entries((proof && proof.suites) || {})) {
    if (!SUITE_NAME.test(s) || !e || !e.inputs || typeof e.inputs !== 'object') continue;
    const k = [];
    for (const key of Object.keys(e.inputs)) { if (!at.has(key)) { at.set(key, keys.length); keys.push(key); } k.push(at.get(key)); }
    suites[s] = e.opaque && e.opaque.length ? { k, opaque: true } : { k };
  }
  return { v: 1, run: String((proof && proof.run && proof.run.url) || '').slice(0, 300), sha: String((proof && proof.run && proof.run.sha) || '').slice(0, 40), keys, suites };
}

/** A compact map back as Map(suite -> { keys: [key], opaque }), or null for anything that is not one. */
export function expandMap(map) {
  if (!map || map.v !== 1 || !Array.isArray(map.keys) || !map.suites || typeof map.suites !== 'object') return null;
  const out = new Map();
  for (const [s, e] of Object.entries(map.suites)) {
    if (!SUITE_NAME.test(s) || !e || !Array.isArray(e.k)) continue;
    out.set(s, { keys: e.k.map((i) => map.keys[i]).filter((k) => typeof k === 'string'), opaque: e.opaque === true });
  }
  return out;
}

/** Sends a compact map (gzip, base64). Resolves like send(). */
export async function putMap(map, opts) {
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(map))).toString('base64');
  const r = await call('POST', '/api/harness/map', { gz }, opts);
  if (r.status === 0) return r;
  return { ok: r.ok, status: r.status, reason: r.json.reason, bytes: gz.length };
}

/** The newest gate map the console keeps: resolves { ok, map, at, run, reason? } and never throws. */
export async function getMap(opts) {
  const r = await call('GET', '/api/harness/map', undefined, opts);
  if (!r.ok) return { ok: false, status: r.status, reason: r.reason || r.json.reason || 'no-map' };
  try {
    const map = JSON.parse(zlib.gunzipSync(Buffer.from(String(r.json.gz || ''), 'base64'), { maxOutputLength: 64 * 1024 * 1024 }).toString('utf8'));
    return expandMap(map) ? { ok: true, map, at: r.json.at, run: r.json.run } : { ok: false, status: r.status, reason: 'bad-map' };
  } catch (err) { return { ok: false, status: r.status, reason: 'bad-map' }; }
}

/** The Flow log's force list from the console (LESSONS.md P-42): { ok, force: [{ s, until, why }] } or { ok: false
 * }. */
export async function getFlow(opts) {
  const r = await call('GET', '/api/harness/flow', undefined, opts);
  if (!r.ok) return { ok: false, status: r.status, reason: r.reason || r.json.reason || 'no-flow' };
  const force = Array.isArray(r.json.force) ? r.json.force.slice(0, 400).filter((e) => e && /^check:[a-z0-9][a-z0-9-]{0,63}$/.test(String(e.s || ''))) : null;
  return force ? { ok: true, force } : { ok: false, status: r.status, reason: 'bad-flow' };
}

// Report the outcome of sending the run.
export function sayResult(r, what) {
  if (r.ok) return `[harness] ${what} sent${r.id ? ' (' + r.id + ')' : ''}`;
  if (r.reason === 'no-key') return `[harness] no HARNESS_KEY here, so ${what} was not sent (the console's Runner keys makes one)`;
  if (r.reason === 'no-url') return `[harness] no HARNESS_URL here, so ${what} was not sent`;
  return `[harness] ${what} was not sent: ${r.status || ''} ${r.reason || ''}${r.field ? ' (' + r.field + ')' : ''}`.replace(/\s+/g, ' ');
}

// Build the event describing a suite result.
function eventOf(env) {
  try { return JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')); } catch (err) { return {}; }
}

/**
 * This workflow run as the console keeps it. `phase` is start or finish. On a pull request the commit is the pull
 * request's own head (GITHUB_SHA there is the CI host's test merge, which nobody pushed).
 */
export function githubRun(phase, env, suites) {
  const e = env || process.env;
  const ev = eventOf(e);
  const pr = ev.pull_request || null;
  const started = e.HARNESS_STARTED || new Date().toISOString();
  const seconds = phase === 'start' ? 0 : Math.max(0, Math.round((Date.now() - Date.parse(started)) / 1000)) || 0;
  const status = String(e.JOB_STATUS || '').toLowerCase();
  const skipped = e.HARNESS_SKIPPED === 'true';
  const result = phase === 'start' ? 'running' : status === 'success' ? 'pass' : status === 'cancelled' ? 'cancelled' : 'fail';
  const commit = String((pr && pr.head && pr.head.sha) || e.GITHUB_SHA || '').toLowerCase();
  const subject = pr ? String(pr.title || '') : String((ev.head_commit && ev.head_commit.message) || '').split('\n')[0];
  const run = {
    place: e.RUNNER_ENVIRONMENT === 'self-hosted' ? 'own-runner' : 'hosted',
    kind: 'gate',
    result,
    started,
    seconds,
    why: skipped ? 'Already checked: the branch holds exactly its pull request\'s code, whose run passed'
      : e.GITHUB_EVENT_NAME === 'workflow_dispatch' ? 'Started by hand: every suite' : '',
    where: { machine: String(e.RUNNER_NAME || ''), os: [e.ImageOS, e.ImageVersion].filter(Boolean).join(' ') || String(e.RUNNER_OS || ''), node: process.versions.node, chrome: String(e.HARNESS_CHROME || '') },
    git: { branch: String(e.GITHUB_HEAD_REF || e.GITHUB_REF_NAME || ''), commit, subject, pr: pr ? pr.number : null, dirty: false },
    github: { run: Number(e.GITHUB_RUN_ID), attempt: Number(e.GITHUB_RUN_ATTEMPT || 1), repo: String(e.GITHUB_REPOSITORY || ''), event: String(e.GITHUB_EVENT_NAME || ''), runner: e.RUNNER_ENVIRONMENT === 'self-hosted' ? String(e.RUNNER_NAME || 'self-hosted') : 'hosted' },
    suites: [],
  };
  if (phase === 'finish' && !skipped) {
    const temp = e.RUNNER_TEMP || '';
    const seen = new Map();
    let lines = [];
    try { lines = fs.readFileSync(path.join(temp, 'harness-suites.txt'), 'utf8').split('\n'); } catch (err) { lines = []; }
    for (const line of lines) {
      const [s, r, sec, files, kb] = line.trim().split(/\s+/);
      if (!SUITE_NAME.test(s || '')) continue;
      const x = { s, r: r === 'pass' ? 'pass' : r === 'kept' ? 'kept' : 'fail' };
      if (sec && /^\d+$/.test(sec)) x.sec = Number(sec);
      if (/^[1-9]\d*$/.test(files || '') && /^\d+$/.test(kb || '')) x.left = { files: Number(files), kb: Number(kb) };
      // A red always says something (LESSONS.md T-12): with no log lines kept, it says so and where the whole output
      // is.
      if (x.r === 'fail') { const t = tailOf(path.join(temp, 'harness-trace', s + '.log')); x.tail = t && t.length ? t : ['no output kept for ' + s + '; the whole output is in the job log of run ' + String(process.env.GITHUB_RUN_ID || '?')]; }
      seen.set(s, x);
    }
    // A suite the run never reached (a failure before it, a cancel, the time limit) is listed as not run.
    for (const s of suites || []) if (!seen.has(s)) seen.set(s, { s, r: 'skip' });
    run.suites = [...seen.values()];
  }
  return run;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  if (args.includes('--call')) {
    let req = null;
    try { req = JSON.parse(fs.readFileSync(0, 'utf8')); } catch (err) { req = null; }
    const r = req && typeof req.route === 'string' && req.route.startsWith('/api/harness/') ? await call(req.method, req.route, req.body, { direct: true }) : { ok: false, status: 0, json: {}, reason: 'bad-input' };
    process.stdout.write(JSON.stringify(r) + '\n');
    process.exit(0);
  }
  if (args.includes('--stdin')) {
    let run = null;
    try { run = JSON.parse(fs.readFileSync(0, 'utf8')).run; } catch (err) { run = null; }
    const r = run ? await send(run, { direct: true }) : { ok: false, status: 0, reason: 'bad-input' };
    process.stdout.write(JSON.stringify(r) + '\n');
    process.exit(0);
  }
  if (args.includes('--deploy')) {
    const commit = args[args.indexOf('--deploy') + 1] || '';
    if (!/^[0-9a-f]{40}$/i.test(commit)) { console.log('[harness] --deploy takes the full 40-character commit that went live'); process.exit(0); }
    console.log(sayResult(await sendDeploy(commit, { host: process.env.HARNESS_HOST_NAME || '' }), 'this deploy (' + commit.slice(0, 7) + ')'));
    process.exit(0);
  }
  if (args.includes('--github')) {
    const phase = args.includes('start') ? 'start' : 'finish';
    let suites = [];
    try { suites = loadConfig(process.cwd()).suites; } catch (err) { suites = []; }
    const run = githubRun(phase, process.env, suites);
    const r = await send(run);
    console.log(sayResult(r, phase === 'start' ? 'this run\'s start' : 'this run\'s outcome (' + run.result + ', ' + run.suites.length + ' suites)'));
    const proofFile = path.join(process.env.RUNNER_TEMP || '', 'harness-proof', 'harness-proof.json');
    if (phase === 'finish' && r.status !== 0 && process.env.RUNNER_TEMP && fs.existsSync(proofFile)) {
      let map = null;
      try { map = compactMap(JSON.parse(fs.readFileSync(proofFile, 'utf8'))); } catch (err) { map = null; }
      const m = map && Object.keys(map.suites).length ? await putMap(map) : { ok: false, status: 0, reason: 'no-record' };
      console.log(m.ok ? `[harness] the read map sent (${Object.keys(map.suites).length} suites, ${map.keys.length} files and folders, ${m.bytes} bytes)` : sayResult(m, 'the read map'));
    }
    process.exit(0);
  }
  console.log('usage: node harness/bin/send-run.mjs --github start|finish | --deploy <commit> | --stdin');
  process.exit(0);
}
