// Flow: Validate incoming run records and summarize recent activity.
// Works with: the console dashboard and run ledger.
// harness/console/book.mjs - what the console keeps and how it reads it: the shape of a run, the builds with their four
// lights, the meters and "what needs you". Pure functions of the book and the clock, so the selftest can prove each
// one.
//
// WHAT A RUN IS (cleanRun, the one shape the senders and the page share): where it ran (`place`: local, cloud,
// own-runner, hosted), what kind (`kind`: precheck, our own checks before the hosted CI; gate, the workflow), the code
// (branch, commit, tree, the commit's first line, the pull request), each suite's result and seconds, and for a failed
// suite the last lines it printed. Every string is cut to its length and stripped of control and direction characters;
// the page writes them with textContent. Anything not named here is dropped; anything named here of the wrong shape
// refuses the whole run, so the log never holds half a run.
//
// THE FOUR LIGHTS (builds): every run is filed under its change, and the change gets four lights: our checks, the gate
// on the pull request, the gate on the default branch, live. Green passed, red failed, yellow running, grey not run.
// Live is green when the host's deploy step said the commit (or a later one on the default branch) went live
// (`send-run.mjs --deploy`), yellow for 30 minutes after the default branch passed, red after that.
//
// KEEPING (LESSONS.md W-14): 3,000 runs at most and 400 days; a failed suite's last lines 30 days; our own prechecks 90
// days; 400 deploys. A security or audit record is never deleted automatically: this book holds none.
import zlib from 'node:zlib';

// Recent run history retained in the ledger.
export const KEEP = 3000;
// A red whose tail names a tool missing on that machine ("[missing tool] ...") is the machine's, not the suite's: it
// never counts toward flaky (LESSONS.md T-12). The suite still fails; only the flaky list leaves it out.
export const MACHINE_FAULT = /\[missing tool\]/;
const machineFault = (s) => s.r === 'fail' && Array.isArray(s.tail) && s.tail.some((l) => MACHINE_FAULT.test(String(l)));
export const KEEP_DAYS = 400;
export const TAIL_DAYS = 30;
export const PRECHECK_DAYS = 90;
export const KEEP_DEPLOYS = 400;
export const MAX_SUITES = 400;
export const MAX_TAIL_LINES = 60;
export const MAX_LINE = 400;
export const MAX_MAP_BYTES = 2 * 1024 * 1024;
export const MAX_MAP_OPEN = 32 * 1024 * 1024;
export const MAX_MAP_KEYS = 200000;
export const STALE_RUNNING_MS = 3 * 60 * 60 * 1000;
export const DEPLOY_WAIT_MS = 30 * 60 * 1000;
// A hosted runner's listed rate for a 2-core Linux machine, in US dollars a minute: an ESTIMATE the page labels as
// one, used only to say what our own minutes would have cost there. Change it to your host's price.
export const HOSTED_PER_MIN = 0.006;
const DAY_MS = 86400000;

// Execution locations recognized in incoming records.
export const PLACES = ['local', 'cloud', 'own-runner', 'hosted'];
// Types of work recorded in the ledger.
export const KINDS = ['precheck', 'gate'];
// Valid overall outcomes for a run.
export const RESULTS = ['pass', 'fail', 'cancelled', 'skipped', 'running'];
// Recognized outcomes of individual suite checks.
export const SUITE_RESULTS = ['pass', 'fail', 'kept', 'skip'];
// Permitted characters in a suite name.
const SUITE_NAME = /^check:[a-z0-9][a-z0-9-]{0,63}$/;
// Pattern for a complete revision identifier.
const HEX40 = /^[0-9a-f]{40}$/;
// Expected owner and repository name format.
const REPO_SHAPE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
// Allowed syntax for a source control reference.
const REF_SHAPE = /^[0-9a-f]{16,40}$/;

/** A string from outside: control and direction characters out, cut to `max`, '' for anything not a string or
 * number. */
export function text(v, max) {
  if (typeof v === 'number' && Number.isFinite(v)) v = String(v);
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\r?\n/g, ' ').trim().slice(0, max);
}
// Validate a nonnegative integer from a run record.
function wholeNumber(v, lo, hi) {
  const n = Number(v);
  return Number.isFinite(n) && Math.floor(n) === n && n >= lo && n <= hi ? n : null;
}
// Normalize a recorded timestamp for the ledger.
function isoTime(v) {
  if (typeof v !== 'string' || v.length > 40) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Returns { ok: true, run } or { ok: false, field }. */
export function cleanRun(input) {
  const r = input && typeof input === 'object' && !Array.isArray(input) ? input : null;
  if (!r) return { ok: false, field: 'run' };
  const bad = (field) => ({ ok: false, field });
  if (!PLACES.includes(r.place)) return bad('place');
  if (!KINDS.includes(r.kind)) return bad('kind');
  if (!RESULTS.includes(r.result)) return bad('result');
  const started = isoTime(r.started);
  if (!started) return bad('started');
  const seconds = wholeNumber(r.seconds, 0, 7 * 86400);
  if (seconds === null) return bad('seconds');
  const g = r.git && typeof r.git === 'object' && !Array.isArray(r.git) ? r.git : null;
  if (!g) return bad('git');
  const commit = String(g.commit || '').toLowerCase();
  if (!HEX40.test(commit)) return bad('git.commit');
  const tree = g.tree == null || g.tree === '' ? null : String(g.tree).toLowerCase();
  if (tree !== null && !HEX40.test(tree)) return bad('git.tree');
  const pr = g.pr == null || g.pr === '' ? null : wholeNumber(g.pr, 1, 1e7);
  if (g.pr != null && g.pr !== '' && pr === null) return bad('git.pr');
  const w = r.where && typeof r.where === 'object' && !Array.isArray(r.where) ? r.where : {};
  const cores = w.cores == null ? null : wholeNumber(w.cores, 1, 1024);
  let github = null;
  if (r.github != null) {
    const gh = r.github && typeof r.github === 'object' && !Array.isArray(r.github) ? r.github : null;
    if (!gh) return bad('github');
    const run = wholeNumber(gh.run, 1, Number.MAX_SAFE_INTEGER);
    const attempt = gh.attempt == null ? 1 : wholeNumber(gh.attempt, 1, 1000);
    const repo = String(gh.repo || '');
    if (run === null) return bad('github.run');
    if (attempt === null) return bad('github.attempt');
    if (!REPO_SHAPE.test(repo)) return bad('github.repo');
    github = { run, attempt, repo, event: text(gh.event, 40), runner: text(gh.runner, 80) };
  }
  if (r.kind === 'gate' && !github) return bad('github');
  if (!Array.isArray(r.suites) || r.suites.length > MAX_SUITES) return bad('suites');
  const suites = [];
  const seen = new Set();
  for (const s of r.suites) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return bad('suites');
    if (!SUITE_NAME.test(String(s.s || '')) || seen.has(s.s)) return bad('suites.s');
    if (!SUITE_RESULTS.includes(s.r)) return bad('suites.r');
    const sec = s.sec == null ? null : wholeNumber(s.sec, 0, 86400);
    if (s.sec != null && sec === null) return bad('suites.sec');
    let tail;
    if (s.tail != null) {
      if (!Array.isArray(s.tail) || s.tail.length > MAX_TAIL_LINES) return bad('suites.tail');
      tail = s.tail.map((line) => text(line, MAX_LINE));
    }
    seen.add(s.s);
    const out = { s: s.s, r: s.r };
    if (sec !== null) out.sec = sec;
    if (tail && tail.length) out.tail = tail;
    // What the suite left in its temp folder (LESSONS.md T-32): suites must clean up, and this shows which do not.
    if (s.left != null) {
      const files = s.left && typeof s.left === 'object' ? wholeNumber(s.left.files, 0, 1e7) : null;
      const kb = s.left && typeof s.left === 'object' ? wholeNumber(s.left.kb, 0, 1e9) : null;
      if (files === null || kb === null) return bad('suites.left');
      if (files) out.left = { files, kb };
    }
    suites.push(out);
  }
  let ref = null;
  if (r.ref != null && r.ref !== '') {
    ref = String(r.ref).toLowerCase();
    if (!REF_SHAPE.test(ref)) return bad('ref');
  }
  return {
    ok: true,
    run: {
      ref, place: r.place, kind: r.kind, result: r.result, started, seconds,
      why: text(r.why, 200),
      where: { machine: text(w.machine, 60), os: text(w.os, 60), node: text(w.node, 20), chrome: text(w.chrome, 60), cores },
      git: { branch: text(g.branch, 160), commit, tree, subject: text(g.subject, 200), pr, dirty: g.dirty === true },
      github,
      suites,
    },
  };
}

/** A read map as sent (gzip, base64), opened and checked whole: { ok, suites, keys, run, sha } or { ok: false, field
 * }. */
export function cleanMap(gz) {
  if (typeof gz !== 'string' || !gz || gz.length > MAX_MAP_BYTES || !/^[A-Za-z0-9+/]+={0,2}$/.test(gz)) return { ok: false, field: 'gz' };
  let map = null;
  try { map = JSON.parse(zlib.gunzipSync(Buffer.from(gz, 'base64'), { maxOutputLength: MAX_MAP_OPEN }).toString('utf8')); } catch (err) { return { ok: false, field: 'gz' }; }
  if (!map || map.v !== 1 || !Array.isArray(map.keys) || map.keys.length > MAX_MAP_KEYS || !map.suites || typeof map.suites !== 'object' || Array.isArray(map.suites)) return { ok: false, field: 'map' };
  // eslint-disable-next-line no-control-regex
  if (!map.keys.every((k) => typeof k === 'string' && k.length <= 1200 && /^[rdDCgn] \S/.test(k) && !/[\u0000-\u001f\u007f]/.test(k))) return { ok: false, field: 'keys' };
  const names = Object.keys(map.suites);
  if (!names.length || names.length > MAX_SUITES || !names.every((s) => SUITE_NAME.test(s))) return { ok: false, field: 'suites' };
  for (const s of names) {
    const e = map.suites[s];
    if (!e || !Array.isArray(e.k) || !e.k.every((i) => Number.isInteger(i) && i >= 0 && i < map.keys.length)) return { ok: false, field: 'suites' };
  }
  return { ok: true, suites: names.length, keys: map.keys.length, run: text(map.run, 300), sha: HEX40.test(String(map.sha || '')) ? map.sha : null };
}

/** Where a sender's second post goes: the run it replaces (the same CI run and attempt, or the same `ref`), or -1. */
export function sameRunIndex(runs, run) {
  return runs.findIndex((r) => (run.github && r.github && r.github.repo === run.github.repo && r.github.run === run.github.run && r.github.attempt === run.github.attempt)
    || (run.ref && r.ref === run.ref));
}

/** The book after its keeping times (LESSONS.md W-14). Returns how many of each it let go. */
export function prune(book, now) {
  const before = { runs: book.runs.length, deploys: book.deploys.length };
  const cut = now - KEEP_DAYS * DAY_MS, tailCut = now - TAIL_DAYS * DAY_MS, preCut = now - PRECHECK_DAYS * DAY_MS;
  book.runs = book.runs.filter((r) => { const t = Date.parse(r.started); return t >= cut && !(r.kind === 'precheck' && t < preCut); });
  for (const r of book.runs) if (Date.parse(r.started) < tailCut) for (const s of r.suites || []) delete s.tail;
  if (book.runs.length > KEEP) book.runs = book.runs.slice(book.runs.length - KEEP);
  book.deploys = book.deploys.filter((d) => Date.parse(d.at) >= cut).slice(-KEEP_DEPLOYS);
  return { runs: before.runs - book.runs.length, deploys: before.deploys - book.deploys.length };
}

// Count outcomes in the supplied run results.
export function countsOf(run) {
  const c = { pass: 0, fail: 0, kept: 0, skip: 0, total: 0 };
  for (const s of run.suites || []) { c[s.r] = (c[s.r] || 0) + 1; c.total++; }
  return c;
}
// Find the central value of the recorded samples.
function median(xs) {
  if (!xs.length) return null;
  const a = xs.slice().sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
}

/**
 * THE METERS, counted from the book's runs at `t` and nothing else (LESSONS.md W-1: a day with no run is a zero, never
 * a guess). week: runs, passes, fails, pass rate, our minutes and the hosted CI's, our share, and what our minutes
 * would
 * have cost on the hosted CI (an estimate). days: the last 14 UTC days. caught: our own failed prechecks in 30 days,
 * each a red found before the hosted CI saw it. slowest: the ten suites with the longest median seconds in 30 days.
 * flaky: suites that failed and passed on the same code (git tree) with the same tools (LESSONS.md T-12). kept: passes
 * the gate kept in 30 days, and the minutes they would have taken at each suite's median. week.byPlace: the week's
 * runs and
 * minutes in each place (HARNESS.md "Where work runs", rule R-14), and hostedCost what the hosted minutes cost (an
 * estimate).
 */
export function stats(runs, t) {
  const since = (days) => t - days * DAY_MS;
  const inLast = (days) => runs.filter((r) => Date.parse(r.started) >= since(days));
  const ours = (r) => r.place !== 'hosted';
  const week = inLast(7);
  const mins = (rs) => Math.round(rs.reduce((n, r) => n + (r.seconds || 0), 0) / 6) / 10;
  const passes = week.filter((r) => r.result === 'pass').length;
  const fails = week.filter((r) => r.result === 'fail').length;
  const ourMin = mins(week.filter(ours));
  const hostedMin = mins(week.filter((r) => !ours(r)));
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(t - i * DAY_MS).toISOString().slice(0, 10);
    const rs = runs.filter((r) => r.started.slice(0, 10) === d);
    days.push({ day: d, pass: rs.filter((r) => r.result === 'pass').length, fail: rs.filter((r) => r.result === 'fail').length,
      runs: rs.length, ourMinutes: mins(rs.filter(ours)), hostedMinutes: mins(rs.filter((r) => !ours(r))) });
  }
  const month = inLast(30);
  const per = new Map();
  // Group run references, then release each environment's suite counters. A global
  // suite/tree map can exhaust 256 MB before reaching the retained-history limit.
  const groups = new Map();
  let keptCount = 0;
  for (const r of month) {
    if (r.git && r.git.tree) {
      const w = r.where || {};
      const key = r.git.tree + ' ' + (w.node || '') + ' ' + (w.chrome || '');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    for (const s of r.suites || []) {
      if ((s.r === 'pass' || s.r === 'fail') && typeof s.sec === 'number') {
        if (!per.has(s.s)) per.set(s.s, []);
        per.get(s.s).push(s.sec);
      }
      if (s.r === 'kept' && r.kind === 'gate') keptCount++;
    }
  }
  let keptSeconds = 0;
  // A median is constant for this response, not another sort for each kept pass.
  const medians = new Map([...per].map(([s, xs]) => [s, median(xs)]));
  for (const r of month) for (const s of r.suites || []) if (s.r === 'kept' && r.kind === 'gate' && medians.has(s.s)) keptSeconds += medians.get(s.s);
  const slowest = [...per.entries()].map(([s, xs]) => ({ s, median: median(xs), runs: xs.length }))
    .sort((a, b) => b.median - a.median || (a.s < b.s ? -1 : 1)).slice(0, 10);
  const flakyBy = new Map();
  for (const group of groups.values()) {
    const onTree = new Map();
    for (const r of group) for (const s of r.suites || []) {
      if ((s.r !== 'pass' && s.r !== 'fail') || machineFault(s)) continue;
      const v = onTree.get(s.s) || { s: s.s, pass: false, fail: false };
      v[s.r] = true;
      onTree.set(s.s, v);
    }
    for (const v of onTree.values()) if (v.pass && v.fail) flakyBy.set(v.s, (flakyBy.get(v.s) || 0) + 1);
  }
  const flaky = [...flakyBy.entries()].map(([s, trees]) => ({ s, trees })).sort((a, b) => b.trees - a.trees || (a.s < b.s ? -1 : 1));
  const finished = month.filter((r) => r.result === 'pass' || r.result === 'fail').map((r) => r.seconds);
  return {
    week: {
      runs: week.length, passes, fails,
      passRate: passes + fails ? Math.round((passes / (passes + fails)) * 1000) / 10 : null,
      ourMinutes: ourMin, hostedMinutes: hostedMin,
      ourShare: ourMin + hostedMin ? Math.round((ourMin / (ourMin + hostedMin)) * 1000) / 10 : null,
      ourMinutesAtHostedRate: Math.round(ourMin * HOSTED_PER_MIN * 100) / 100,
      hostedCost: Math.round(hostedMin * HOSTED_PER_MIN * 100) / 100,
      byPlace: PLACES.map((place) => ({ place, runs: week.filter((r) => r.place === place).length, minutes: mins(week.filter((r) => r.place === place)) })),
    },
    days,
    caught: month.filter((r) => ours(r) && r.kind === 'precheck' && r.result === 'fail' && (r.suites || []).some((s) => s.r === 'fail')).length,
    kept: { passes: keptCount, minutes: Math.round(keptSeconds / 6) / 10 },
    slowest,
    flaky,
    median: median(finished),
    hostedPerMinute: HOSTED_PER_MIN,
  };
}

// Reduce the recorded runs to console totals.
export function summary(run) {
  return {
    id: run.id, at: run.at, ref: run.ref || null, place: run.place, kind: run.kind, result: run.result, started: run.started,
    seconds: run.seconds, why: run.why, where: run.where, git: run.git, github: run.github, counts: countsOf(run),
    failed: (run.suites || []).filter((s) => s.r === 'fail').map((s) => s.s),
  };
}

/** The pull request a run on the default branch came from: a squash merge's subject ends "(#360)". */
function mergedPr(run) {
  const m = /\(#(\d{1,7})\)\s*$/.exec((run.git && run.git.subject) || '');
  return m ? Number(m[1]) : null;
}
// Determine the end time of a run.
function endOf(r) { return Date.parse(r.started) + (r.seconds || 0) * 1000; }

// Choose the indicator for the recorded outcome.
export function lightOf(run, t) {
  if (!run) return { light: 'grey', word: 'none' };
  if (run.result === 'pass') return { light: 'green', word: 'pass' };
  if (run.result === 'fail') return { light: 'red', word: 'fail' };
  if (run.result === 'running') return t - Date.parse(run.started) > STALE_RUNNING_MS ? { light: 'grey', word: 'quiet' } : { light: 'yellow', word: 'running' };
  return { light: 'grey', word: run.result };
}

/**
 * Every run filed under its change: a run naming its pull request, or a default-branch run whose squash merge names
 * one, under that pull request; our own run on a commit a pull request's gate also ran, under that pull request; else
 * under the open pull request of the same branch at that time; else under its commit. Four stages, each the newest run
 * of its kind: ours, pr, main (the default branch's gate) and live. The build's light is its furthest stage's.
 */
export function builds(runs, deploys, t, branch, limit) {
  const main = branch || 'main';
  const isMainGate = (r) => r.kind === 'gate' && r.git && r.git.branch === main && !(r.github && r.github.event === 'pull_request');
  const isPrGate = (r) => r.kind === 'gate' && !isMainGate(r);
  const by = new Map();
  const asc = runs.slice().sort((a, b) => (a.started < b.started ? -1 : a.started > b.started ? 1 : 0));
  const prOfCommit = new Map();
  for (const r of asc) if (isPrGate(r) && r.git.pr) prOfCommit.set(r.git.commit, r.git.pr);
  const prSpans = new Map();
  for (const r of asc) {
    const pr = r.git.pr || (isMainGate(r) ? mergedPr(r) : null);
    if (!pr) continue;
    const sp = prSpans.get(pr) || { branch: '', mergedAt: null };
    if (isPrGate(r) && r.git.branch) sp.branch = r.git.branch;
    if (isMainGate(r) && !sp.mergedAt) sp.mergedAt = r.started;
    prSpans.set(pr, sp);
  }
  // Build the lookup identity for a run.
  function keyOf(r) {
    if (r.git.pr) return 'pr:' + r.git.pr;
    if (isMainGate(r)) { const m = mergedPr(r); return m ? 'pr:' + m : 'commit:' + r.git.commit; }
    if (prOfCommit.has(r.git.commit)) return 'pr:' + prOfCommit.get(r.git.commit);
    if (r.git.branch && r.git.branch !== main) {
      let best = null;
      for (const [pr, sp] of prSpans) if (sp.branch === r.git.branch && (!sp.mergedAt || sp.mergedAt >= r.started) && (!best || pr > best)) best = pr;
      if (best) return 'pr:' + best;
    }
    return 'commit:' + r.git.commit;
  }
  for (const r of asc) {
    const k = keyOf(r);
    const b = by.get(k) || { key: k, pr: k.indexOf('pr:') === 0 ? Number(k.slice(3)) : null, runs: [] };
    b.runs.push(r);
    by.set(k, b);
  }
  const mainOrder = asc.filter(isMainGate).map((r) => ({ commit: r.git.commit, started: r.started }));
  const deployOf = (commit) => (deploys || []).find((d) => d.commit === commit) || null;
  const liveAfter = (m0) => {
    for (const m of mainOrder) {
      if (m.started < m0.started) continue;
      const d = deployOf(m.commit);
      if (d) return { deploy: d, same: m.commit === m0.git.commit };
    }
    return null;
  };
  const anyDeploy = (deploys || []).length > 0;
  const out = [];
  for (const b of by.values()) {
    const newestOf = (pred) => { let x = null; for (const r of b.runs) if (pred(r) && (!x || r.started > x.started)) x = r; return x; };
    const ours = newestOf((r) => r.kind === 'precheck');
    const pr = newestOf(isPrGate);
    const mg = newestOf(isMainGate);
    const stages = { ours: lightOf(ours, t), pr: lightOf(pr, t), main: lightOf(mg, t), live: { light: 'grey', word: 'waits' } };
    if (ours) stages.ours.run = ours.id;
    if (pr) stages.pr.run = pr.id;
    if (mg) stages.main.run = mg.id;
    if (mg && mg.result === 'pass') {
      const live = liveAfter(mg);
      if (live) stages.live = { light: 'green', word: live.same ? 'live' : 'live-later', at: live.deploy.at, commit: live.deploy.commit };
      else if (!anyDeploy) stages.live = { light: 'grey', word: 'not-told' };
      else if (t - endOf(mg) <= DEPLOY_WAIT_MS) stages.live = { light: 'yellow', word: 'deploying' };
      else stages.live = { light: 'red', word: 'not-live', minutes: Math.round((t - endOf(mg)) / 60000) };
    } else if (mg && mg.result === 'fail') stages.live = { light: 'grey', word: 'held' };
    const furthest = mg ? (mg.result === 'pass' ? stages.live : stages.main) : pr ? stages.pr : stages.ours;
    const newest = b.runs[b.runs.length - 1];
    const titled = mg || pr || newest;
    out.push({
      key: b.key, pr: b.pr,
      title: titled.git.subject || titled.git.branch || titled.git.commit.slice(0, 7),
      branch: (pr && pr.git.branch) || (ours && ours.git.branch) || newest.git.branch,
      commit: (mg || newest).git.commit,
      repo: (b.runs.find((r) => r.github && r.github.repo) || { github: { repo: null } }).github.repo,
      at: b.runs.reduce((n, r) => Math.max(n, endOf(r)), 0),
      light: furthest.light,
      stages,
      runs: b.runs.map((r) => r.id).reverse(),
    });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, limit || 200).map((b) => Object.assign(b, { at: new Date(b.at).toISOString() }));
}

/**
 * WHAT NEEDS YOU: the few lines the owner should act on, each with what to do. Counted from the book, nothing guessed.
 * A red gate on the default branch; a change not live 30 minutes after its gate passed; a run still "running" after 3
 * hours; flaky suites; a hosted run that failed on a change whose own precheck passed (the precheck missed something);
 * no runner key yet; no run in 7 days.
 */
export function insights(runs, buildList, st, keys, t) {
  const out = [];
  const add = (level, title, act) => out.push({ level, title, act });
  for (const b of buildList.slice(0, 50)) {
    if (b.stages.main.light === 'red') add('red', 'The default branch\'s gate failed on "' + b.title + '"', 'Open the run, read the failed suite\'s last lines, fix it on a branch. Nothing deploys until it passes.');
    if (b.stages.live.word === 'not-live') add('red', '"' + b.title + '" passed its gate ' + b.stages.live.minutes + ' minutes ago and is not live', 'Look at your host\'s deploy log. The deploy step tells the console with send-run.mjs --deploy.');
  }
  const quiet = runs.filter((r) => r.result === 'running' && t - Date.parse(r.started) > STALE_RUNNING_MS);
  if (quiet.length) add('amber', quiet.length + ' run(s) started and never said how they ended', 'Its machine stopped or its last step did not send. Check the run on the CI host.');
  if (st.flaky.length) add('amber', st.flaky.length + ' flaky suite(s): failed and passed on the same code with the same tools', 'Flake is not a root cause (LESSONS.md T-3): ' + st.flaky.slice(0, 3).map((f) => f.s).join(', '));
  const missed = buildList.filter((b) => b.stages.ours.light === 'green' && b.stages.pr.light === 'red').length;
  if (missed) add('amber', missed + ' change(s) passed our checks and then failed the gate', 'Our precheck missed a suite: run the gate\'s failed suite locally and see why it was not picked.');
  if (!keys.filter((k) => !k.revokedAt).length) add('grey', 'No runner key yet', 'Make one under Runner keys, put it in the CI secret HARNESS_KEY and on each machine as HARNESS_KEY.');
  if (!runs.some((r) => t - Date.parse(r.started) < 7 * DAY_MS)) add('grey', 'No run in the last 7 days', 'Run npm run harness:check with HARNESS_KEY and HARNESS_URL set, or push to a labelled pull request.');
  return out;
}
