// Flow: Compare saved inputs with the current revision and record the resulting gate evidence.
// Works with: ./config.mjs, ./suite-cost.mjs, ./red-first.mjs.
// harness/bin/proven-gate.mjs - THE GATE'S STEPS AROUND THE CHOOSER (LESSONS.md P-4). harness/bin/proven-suites.mjs
// decides what a pass is and which passes a run keeps; it is a key file, so any change to it voids every pass on
// record. What only fetches, trusts, estimates, forecasts or writes out lives here instead, so a change to it keeps
// them: reading the gate's records from the CI host (and trying again on a brief fault), the cost estimate, the
// forecast before a label, and writing this run's record. The commands are still run as
// `node harness/bin/proven-suites.mjs list|reset-paths|select|record|forecast`, which hands them to cli() here.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { loadConfig, keyFiles } from './config.mjs';
import { usualCosts, isHeavy, estimate } from './suite-cost.mjs';
import { redHistory, changedReads, depsOf, redFirstOrder, checkedOrder } from './red-first.mjs';
import { keyValue, sparseList, suiteRunPart, indexState, fingerprint, sameFingerprint, choose, parseTrace, scriptsGap, recordEntries } from './proven-suites.mjs';

// Artifact name for evidence from earlier checks.
const ARTIFACT = 'harness-proof';
// Number of previous runs considered for reuse.
const CANDIDATES = 8;
// Each record is filed under its runner image (harness-proof-<image>-<version>). A hosted CI can run two images side by
// side while it rolls a new one out, and a record only counts on the image that made it, so a run asks for its own
// image's records (LESSONS.md P-6).
export const artifactName = (env = process.env) => `${ARTIFACT}-${String(env.ImageOS || 'unknown').replace(/[^A-Za-z0-9._-]/g, '_')}-${String(env.ImageVersion || 'unknown').replace(/[^A-Za-z0-9._-]/g, '_')}`;

// What a merge would keep (rule P-4), asked before a pull request is labelled: on a trial merge's checkout, against the
// gate's recent records (each a harness-proof file, or the artifact's zip). The machine half of the fingerprint is the
// first record's, since only the gate's runner can measure it; the key files are this checkout's; the newest pass in
// the record stands for now, so the answer is what the gate keeps if it starts at once. It also counts the inputs that
// void the most passes, so a pull request that changes a file most suites read waits for, or batches with, the one
// ahead of it.
export function forecast(order, records, state, freshHours = 24, always = new Set()) {
  // a record read from a file carries no checkout list of its own: it is taken as this checkout's (P-32)
  const proofs = (records || []).filter((p) => p && p.fingerprint && p.suites).map((p) => (p.sparse === undefined ? Object.assign({}, p, { sparse: state.sparse === undefined ? null : state.sparse }) : p));
  const first = proofs[0] || { fingerprint: {}, suites: {} };
  const fp = Object.assign({}, first.fingerprint, state.keys);
  const keyChanged = Object.keys(state.keys).filter((f) => first.fingerprint[f] !== state.keys[f]);
  const times = proofs.flatMap((p) => Object.values(p.suites).map((e) => Date.parse(e.at))).filter(Number.isFinite);
  const now = times.length ? Math.max(...times) : 0;
  const { reused, why } = choose(order, proofs, state, fp, now, freshHours, always);
  const voids = new Map();
  for (const s of order) {
    if (reused.has(s) || always.has(s)) continue;
    // the newest pass on record for the suite: what it read then and reads differently now
    const e = proofs.map((p) => p.suites[s]).filter((x) => x && x.result === 'pass').sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    if (!e) continue;
    for (const k of Object.keys(e.inputs || {})) if (state.value(k) !== e.inputs[k]) voids.set(k.slice(2), (voids.get(k.slice(2)) || 0) + 1);
  }
  const top = [...voids].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return { kept: reused.size, run: order.length - reused.size, total: order.length, keyChanged, why, voids: top };
}

/** A record from a file: the ci-proof JSON itself, or the artifact's zip holding it. */
export function readRecord(file, name = 'harness-proof.json') {
  const buf = fs.readFileSync(file);
  return JSON.parse((buf.length > 3 && buf.readUInt32LE(0) === 0x04034b50 ? unzipOne(buf, name) : buf).toString('utf8'));
}

/** The forecast in words: the counts, any key file that makes the gate run everything, and the inputs that void
 * most. */
export function forecastText(f, runs, limit = 10) {
  const out = [`Forecast against ${runs || 'no record'}: ${f.kept} of ${f.total} suites keep their pass, ${f.run} run.`];
  if (f.keyChanged.length) out.push(`  ${f.keyChanged.join(', ')} differ from the record's: the gate runs every suite once.`);
  if (f.voids.length) out.push('  The inputs that void the most passes:', ...f.voids.slice(0, limit).map(([k, n]) => `  ${String(n).padStart(5)} ${k}`));
  return out.join('\n');
}

// The one file in an artifact's zip (upload-artifact stores or deflates it).
export function unzipOne(buf, name) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('not a zip');
  let at = buf.readUInt32LE(eocd + 16);
  for (let i = 0, n = buf.readUInt16LE(eocd + 10); i < n; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('bad zip directory');
    const method = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28), extraLen = buf.readUInt16LE(at + 30), noteLen = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    if (buf.toString('utf8', at + 46, at + 46 + nameLen) === name) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      return method === 0 ? data : zlib.inflateRawSync(data);
    }
    at += 46 + nameLen + extraLen + noteLen;
  }
  throw new Error(name + ' is not in the zip');
}

/** GitHub's brief faults: a busy or restarting front end, or the rate limit. Anything else is an answer. */
export const TRANSIENT = new Set([429, 500, 502, 503, 504]);

/**
 * A CALL TO GITHUB TRIES AGAIN ON A BRIEF FAULT (rule P-4). One 502 for one file's contents once threw away a whole
 * run's kept passes, so a run of about half an hour took two hours. A 429, 5xx or a dropped connection is tried again
 * after 1, 3 and 9 s; a fault still there after that, or any other answer, goes to the caller as before, so a record is
 * dropped exactly when it was dropped before.
 */
export async function withRetry(once, { tries = 4, wait = (k) => 1000 * 3 ** k, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), say = () => {} } = {}) {
  for (let k = 0; ; k++) {
    try { return await once(); } catch (err) {
      if (!err || !err.transient || k >= tries - 1) throw err;
      say(`${err.message}; trying again in ${wait(k) / 1000} s (${k + 2} of ${tries})`);
      await sleep(wait(k));
    }
  }
}

// Make the requested GitHub API call for gate evidence.
function github() {
  const repo = process.env.GITHUB_REPOSITORY, token = process.env.GH_TOKEN;
  if (!repo || !token) return null;
  return (endpoint, raw = false) => withRetry(async () => {
    let res;
    try {
      res = await fetch(`${process.env.GITHUB_API_URL || 'https://api.github.com'}/repos/${repo}/${endpoint}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
        signal: AbortSignal.timeout(60000),
      });
    } catch (err) { throw Object.assign(new Error(`no answer from GitHub for ${endpoint.split('?')[0]} (${err.message})`), { transient: true }); }
    if (!res.ok) throw Object.assign(new Error(`GitHub answered ${res.status} for ${endpoint.split('?')[0]}`), { transient: TRANSIENT.has(res.status) });
    return raw ? Buffer.from(await res.arrayBuffer()) : res.json();
  }, { say: (m) => console.log(m) });
}

const temp = (...p) => path.join(process.env.RUNNER_TEMP || process.env.TMPDIR || '/tmp', ...p);
const summary = (line) => { if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + '\n'); };

/** THE GATE'S ESTIMATE AND HEAVY SUITES (rule P-26), from the costs in the records this run trusts. */
export function costRows(proofs) {
  const seen = new Set(), rows = [];
  for (const p of proofs) for (const [s, e] of Object.entries(p.suites || {})) {
    if (!e || !e.cost || seen.has(s + ' ' + e.ran)) continue;
    seen.add(s + ' ' + e.ran);
    rows.push({ s, cost: e.cost });
  }
  return rows;
}
// Estimate execution cost for the selected suites.
function costPlan(running, proofs, needsIdle = []) {
  const rows = costRows(proofs), usual = usualCosts(rows);
  const wall = new Map([...usual].map(([s, u]) => [s, u.wallSec]));
  const est = estimate(running, wall, usual);
  const heavy = running.filter((s) => isHeavy(usual.get(s)));
  fs.writeFileSync(temp('harness-proven', 'costs.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
  const idle = running.filter((s) => needsIdle.includes(s));
  if (process.env.GITHUB_ENV) fs.appendFileSync(process.env.GITHUB_ENV, `SUITE_ESTIMATE_SEC=${est.whole ? est.sec : 0}\n` + (heavy.length ? `HARNESS_HEAVY_SUITES=${heavy.join(' ')}\n` : '') + (idle.length ? `HARNESS_IDLE_SUITES=${idle.join(' ')}\n` : ''));
  console.log(!est.whole ? `No estimate yet: ${est.unknown} of ${running.length} suites that run have no cost on record, so the over-estimate warning waits until they do.` : `Estimate: about ${est.minutes} min and ${est.cpuMinutes} CPU min for the ${running.length} suites that run (${est.unknown} with no cost on record); ${heavy.length} heavy (they wait for a heavy slot, rule P-26)${heavy.length ? ': ' + heavy.join(' ') : ''}.`);
}

/**
 * A RED THAT ENDS THE ANSWER (rule P-27). A pull request's run whose security suite fails, or whose suite fails again
 * after failing on this pull request's last run, cannot go green; such a red stops the run after the early block (the
 * security suites and the week's likely reds), so one run still names every likely red. A run started by hand, a push
 * and a refresh run everything. Returns { on, why, early, stop, repeat }.
 */
export function stopPlan(wanted, earlyReds, proofs, env = {}, always = new Set()) {
  const off = (why) => ({ on: false, why, early: [], stop: [], repeat: [] });
  if (env.GITHUB_EVENT_NAME !== 'pull_request') return off(`a ${env.GITHUB_EVENT_NAME || 'local'} run`);
  if (env.HARNESS_REFRESHING || env.CI_REFRESHING) return off('a refresh');
  const ref = env.GITHUB_REF || '';
  const newest = new Map();
  for (const p of proofs || []) {
    if (!p || !p.run || p.run.ref !== ref || String(p.run.id) === String(env.GITHUB_RUN_ID || '')) continue;
    for (const [s, e] of Object.entries(p.suites || {})) {
      if (!e || !e.at || e.ran !== p.run.url) continue;   // only what that run itself ran, never a pass it carried
      const was = newest.get(s);
      if (!was || e.at > was.at) newest.set(s, e);
    }
  }
  const repeat = wanted.filter((s) => newest.has(s) && newest.get(s).result === 'fail');
  const early = wanted.filter((s) => always.has(s) || earlyReds.includes(s));
  const stop = wanted.filter((s) => always.has(s) || repeat.includes(s));
  return { on: true, why: '', early, stop, repeat };
}

/** THE LIKELY REDS FIRST (rule P-27, bin/red-first.mjs): the loop's order, and the week's reds `record` carries on. */
function redPlan(order, proofs, state, now, always) {
  const reds = redHistory(proofs, now);
  const wanted = redFirstOrder(order, { always, reds, changed: changedReads(order, proofs, state), deps: depsOf(proofs) });
  fs.writeFileSync(temp('harness-proven', 'reds.json'), JSON.stringify(reds));
  fs.writeFileSync(temp('harness-proven', 'order.txt'), wanted.join(' ') + '\n');
  const early = wanted.filter((s) => !always.has(s) && reds[s]);
  // A red that ends the answer (rule P-27): the loop stops after the early block when one of these fails.
  const plan = stopPlan(wanted, early, proofs, process.env, always);
  if (process.env.GITHUB_ENV && plan.on) fs.appendFileSync(process.env.GITHUB_ENV, `HARNESS_EARLY_SUITES=${plan.early.join(' ')}\nHARNESS_STOP_SUITES=${plan.stop.join(' ')}\n`);
  console.log(plan.on ? `A run stops after its first ${plan.early.length} suites if a security suite${plan.repeat.length ? ' or a suite red on this pull request\'s last run (' + plan.repeat.join(', ') + ')' : ''} fails (rule P-27).` : `Every suite runs whatever goes red: ${plan.why} (rule P-27).`);
  console.log(early.length ? `Red in the last 7 days, so run first after the security suites (rule P-27): ${early.map((s) => s + ' (' + reds[s].length + ')').join(', ')}.` : 'No suite went red in the last 7 days on record: after the security suites, the suites that read the most of what changed run first (rule P-27).');
}

/** The order the loop runs: the one `select` chose when it is exactly the config's suites, security first (rule
 * P-27). */
export function loopOrder(config, file = temp('harness-proven', 'order.txt')) {
  let wanted = null;
  try { wanted = fs.readFileSync(file, 'utf8').trim().split(/\s+/).filter(Boolean); } catch { /* none chosen */ }
  const c = wanted ? checkedOrder(config.suites, wanted, new Set(config.alwaysRun)) : { order: config.suites, why: 'no order chosen' };
  if (c.why) console.error(`proven-suites order: the config's order (${c.why}; rule P-27)`);
  return c.order;
}

// Choose suites whose earlier evidence cannot be reused.
async function select(config) {
  const order = config.suites;
  const files = keyFiles(config);
  fs.mkdirSync(temp('harness-proven'), { recursive: true });
  fs.writeFileSync(temp('harness-proven', 'reused.json'), '{}');
  if (process.env.GITHUB_EVENT_NAME === 'workflow_dispatch') return console.log('A run started by hand checks every suite.');
  const api = github();
  if (!api) return console.log('No CI token: every suite runs.');
  const state = indexState(process.cwd(), files);
  const fp = fingerprint(state.keys, files);
  const repo = process.env.GITHUB_REPOSITORY;
  const now = Date.now();
  const list = await api(`actions/artifacts?name=${encodeURIComponent(artifactName())}&per_page=50`);
  const candidates = (list.artifacts || []).filter((a) => !a.expired && a.workflow_run && now - Date.parse(a.created_at) < config.freshHours * 3600e3
    && a.workflow_run.head_repository_id === a.workflow_run.repository_id
    // this run's own record only from an earlier attempt: a re-run of a red job keeps the first attempt's passes
    // (CI-135)
    && (String(a.workflow_run.id) !== String(process.env.GITHUB_RUN_ID) || (Number(process.env.GITHUB_RUN_ATTEMPT) || 1) > 1))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  // a fixed red run reruns only its fails: the pull request's own newest record is read even past the newest
  // CANDIDATES, so a busy line never pushes it out while the fix is written (1.10.7)
  const top = candidates.slice(0, CANDIDATES), own = process.env.GITHUB_HEAD_REF && candidates.find((a) => a.workflow_run.head_branch === process.env.GITHUB_HEAD_REF);
  if (own && !top.includes(own)) top.push(own);
  // IN PARALLEL (P-39): the runs, the key files at each run's commit and the records are all reads; one after another
  // they took minutes before the first suite. Each commit's key files are read at once and every candidate at once; the
  // verdicts are the same and the proofs keep the candidates' order.
  const keyed = new Map(), sparseAt = new Map();
  const keysAt = (sha) => {
    if (!keyed.has(sha)) keyed.set(sha, (async () => {
      const bodies = await Promise.all(files.map((f) => api(`contents/${f}?ref=${sha}`).catch((err) => { if (/ 404 /.test(err.message)) return null; throw err; })));
      for (let i = 0; i < files.length; i++) {
        const f = files[i], c = bodies[i];
        if (c && c.encoding !== 'base64') return false;
        const body = c ? Buffer.from(c.content, 'base64').toString('utf8') : null;
        if (keyValue(f, body) !== state.keys[f]) return false;
        // the checkout list the record ran under, held against this run's in choose (P-32)
        if (body !== null && suiteRunPart(body) !== null) sparseAt.set(sha, sparseList(body));
      }
      return true;
    })());
    return keyed.get(sha);
  };
  const one = async (a) => {
    try {
      const run = await api(`actions/runs/${a.workflow_run.id}`);
      if (run.path !== config.workflow || run.repository?.full_name !== repo || run.head_repository?.full_name !== repo) return null;
      // The tools that wrote this record, read from the CI host at the recording run's own commit.
      if (!(await keysAt(run.head_sha))) return null;
      const proof = JSON.parse(unzipOne(await api(`actions/artifacts/${a.id}/zip`, true), 'harness-proof.json').toString('utf8'));
      if (proof.v !== 1 || String(proof.run?.id) !== String(run.id) || !sameFingerprint(proof.fingerprint, fp)) return null;
      proof.sparse = sparseAt.has(run.head_sha) ? sparseAt.get(run.head_sha) : null;
      return proof;
    } catch (err) {
      console.log(`Record ${a.id} from run ${a.workflow_run.id} not used: ${err.message}`);
      return null;
    }
  };
  const proofs = (await Promise.all(top.map(one))).filter(Boolean);
  const { reused, why } = choose(order, proofs, state, fp, now, config.freshHours, new Set(config.alwaysRun));
  const running = order.filter((s) => !reused.has(s));
  fs.writeFileSync(temp('harness-proven', 'reused.json'), JSON.stringify(Object.fromEntries(reused)));
  redPlan(order, proofs, state, now, new Set(config.alwaysRun));
  costPlan(running, proofs, config.needsIdle || []);
  fs.writeFileSync(temp('harness-proven', 'reused.txt'), [...reused].map(([s, e]) => `${s} ${e.ran} ${e.at}`).join('\n') + '\n');
  if (process.env.GITHUB_ENV && reused.size) fs.appendFileSync(process.env.GITHUB_ENV, `HARNESS_KEPT=${[...reused.keys()].join(' ')}\n`);
  console.log(`${proofs.length} trusted record(s) of ${top.length} recent. Running ${running.length} of ${order.length} suites; ${reused.size} keep a pass whose files are unchanged.`);
  for (const s of running) console.log(`  run  ${s}: ${why.get(s)}`);
  summary(`**Suites:** ${running.length} of ${order.length} run on this commit; ${reused.size} keep a pass from a run less than ${config.freshHours} hours old in which every file they read was the same.\n`);
}

// Save the gate evidence for subsequent runs.
function record(config) {
  const order = config.suites;
  const files = keyFiles(config);
  const dir = temp('harness-trace');
  const results = {};
  const resultsFile = path.join(dir, 'results.txt');
  if (fs.existsSync(resultsFile)) {
    for (const line of fs.readFileSync(resultsFile, 'utf8').split('\n')) {
      const [s, r, at] = line.trim().split(' ');
      if (s && r && at) results[s] = { result: r === 'pass' ? 'pass' : 'fail', at };
    }
  }
  // Who reads what another wrote follows the order the suites RAN (results.txt is written as each ends; rule P-27).
  const runOrder = [...Object.keys(results), ...order.filter((s) => !results[s])];
  const traces = {};
  const scripts = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts || {};
  for (const s of Object.keys(results)) {
    const f = path.join(dir, s + '.txt');
    if (!fs.existsSync(f)) continue;
    traces[s] = parseTrace(fs.readFileSync(f, 'utf8'));
    const gap = scriptsGap(scripts, s);
    if (gap) traces[s].opaque.add(gap);
  }
  const state = indexState(process.cwd(), files);
  const runUrl = `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`;
  const entries = recordEntries(runOrder, traces, results, state, runUrl, config.resetPaths);
  // What each suite cost the runner (rule P-26, bin/suite-cost.mjs watch): the next run's budgets and estimate.
  try {
    for (const l of fs.readFileSync(temp('suite-cost.jsonl'), 'utf8').split('\n')) {
      if (!l) continue;
      const c = JSON.parse(l);
      if (entries[c.s] && c.cost) entries[c.s].cost = c.cost;
    }
  } catch { /* no costs measured (not Linux, or the watcher did not start): the record holds none */ }
  let carried = {};
  try { carried = JSON.parse(fs.readFileSync(temp('harness-proven', 'reused.json'), 'utf8')); } catch { /* nothing reused */ }
  const suites = {};
  for (const s of order) if (entries[s] || carried[s]) suites[s] = entries[s] || carried[s];
  let before = {};
  try { before = JSON.parse(fs.readFileSync(temp('harness-proven', 'reds.json'), 'utf8')); } catch { /* none read */ }
  const reds = redHistory([{ reds: before, suites: entries }]);
  const proof = {
    v: 1,
    run: { id: process.env.GITHUB_RUN_ID, url: runUrl, sha: process.env.GITHUB_SHA, event: process.env.GITHUB_EVENT_NAME, ref: process.env.GITHUB_REF },
    fingerprint: fingerprint(state.keys, files), suites, reds,
  };
  fs.mkdirSync(temp('harness-proof'), { recursive: true });
  fs.writeFileSync(temp('harness-proof', 'harness-proof.json'), JSON.stringify(proof));
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `artifact=${artifactName()}\n`);
  const ran = Object.values(entries);
  console.log(`Recorded ${ran.length} executed suite(s) (${ran.filter((e) => e.result === 'pass').length} passed), ${Object.keys(carried).length} kept, ${Object.keys(suites).length} in all.`);
  for (const [s, e] of Object.entries(entries)) if (e.opaque.length) console.log(`  always runs: ${s} (${e.opaque.join('; ')})`);
  for (const [s, e] of Object.entries(entries)) if (e.deps.length) console.log(`  ${s} reads what ${e.deps.join(', ')} wrote`);
}

/** The gate's recent records from the CI host (a token in GH_TOKEN, the repository in GITHUB_REPOSITORY), newest
 * first. */
async function fetchRecords(api, freshHours, now = Date.now()) {
  const list = await api('actions/artifacts?per_page=100');
  const fresh = (list.artifacts || []).filter((a) => a && !a.expired && a.workflow_run && String(a.name).startsWith(ARTIFACT + '-')
    && a.workflow_run.head_repository_id === a.workflow_run.repository_id && now - Date.parse(a.created_at) < freshHours * 3600e3)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, CANDIDATES);
  const out = [];
  for (const a of fresh) {
    try { out.push(JSON.parse(unzipOne(await api(`actions/artifacts/${a.id}/zip`, true), 'harness-proof.json').toString('utf8'))); }
    catch (err) { console.log(`Record ${a.id} not read: ${err.message}`); }
  }
  return out;
}

// Dispatch the requested gate operation from command arguments.
export async function cli(argv) {
  const cmd = argv[2];
  let config;
  try { config = loadConfig(process.cwd()); } catch (err) { console.error(err.message); process.exit(2); }
  if (cmd === 'list') {
    process.stdout.write(config.suites.join(' ') + '\n');
  } else if (cmd === 'order') {
    process.stdout.write(loopOrder(config).join(' ') + '\n');
  } else if (cmd === 'reset-paths') {
    process.stdout.write(config.resetPaths.join(' ') + '\n');
  } else if (cmd === 'select') {
    select(config).catch((err) => console.log(`No usable record (${err.message}): every suite runs.`));
  } else if (cmd === 'record') {
    record(config);
  } else if (cmd === 'forecast' && argv[3]) {
    const api = argv[3] === '--fetch' ? github() : null;
    if (argv[3] === '--fetch' && !api) { console.error('forecast --fetch needs GH_TOKEN and GITHUB_REPOSITORY'); process.exit(2); }
    const proofs = api ? await fetchRecords(api, config.freshHours) : argv.slice(3).map((f) => readRecord(f));
    const f = forecast(config.suites, proofs, indexState(process.cwd(), keyFiles(config)), config.freshHours, new Set(config.alwaysRun));
    console.log(forecastText(f, proofs.map((p) => (p.run && p.run.url) || '?').join(', ')));
  } else {
    console.error('usage: node harness/bin/proven-suites.mjs list|order|reset-paths|select|record|forecast --fetch|<harness-proof.json or its zip>...');
    process.exit(2);
  }
}
