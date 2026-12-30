// Flow: Group checks by revision and compare the time needed to reach a passing result.
// Works with: the console dashboard and run ledger.
// harness/console/speed.mjs - THE SPEED CHART, DOUBLE GREEN AND WHAT OUR CHECKS LET THROUGH (LESSONS.md P-40), counted
// from the console's book and nothing else (W-1: no usual time is guessed).
//
// Ported from the proving ground's own console (its Scheduling and Suites tabs), where the owner asked for them: "We
// should
// be doing a speed chart ... If something is going outside the speed allowance parameters for normal it needs to be
// looked at and a root cause analysis done" and "target 100% double green as a goal with 2% allowance for new reds".
// The limits are the project's own (harness.config.json "speed"); with none set, the starting values below.

// Milliseconds per day for comparing timestamps.
const DAY_MS = 86400000;
export const SPEED_DAYS = 14;        // the chart's days
export const USUAL_SAMPLES = 3;      // a suite's usual time on a machine needs this many timed runs there in 30 days
export const USUAL_COVER = 0.8;      // a run is judged only when its suites with a usual time hold this share of them
export const SLOW_SECONDS = 60;      // a suite this much over its usual time is named as slower (a normal spread is less)
// Thresholds used to classify timing results.
export const LIMITS = { allowancePercent: 150, slackMinutes: 10, doubleGreenPercent: 98 };

/** The project's limits, checked: a number out of range keeps the starting value and says so. */
export function limitsOf(raw) {
  const out = Object.assign({}, LIMITS); const problems = [];
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const take = (k, lo, hi) => {
    if (r[k] == null) return;
    if (Number.isFinite(r[k]) && r[k] >= lo && r[k] <= hi) out[k] = r[k]; else problems.push('speed.' + k + ': a number from ' + lo + ' to ' + hi);
  };
  take('allowancePercent', 100, 1000); take('slackMinutes', 0, 240); take('doubleGreenPercent', 0, 100);
  return { limits: out, problems };
}

// Calculate the midpoint of the timing samples.
function median(xs) {
  if (!xs.length) return null;
  const a = xs.slice().sort((x, y) => x - y); const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
// Identify the pull request associated with a merge.
function mergedPr(run) { const m = /\(#(\d{1,7})\)\s*$/.exec((run.git && run.git.subject) || ''); return m ? Number(m[1]) : null; }
const asc = (a, b) => (a.started < b.started ? -1 : a.started > b.started ? 1 : 0);
const done = (r) => r.result === 'pass' || r.result === 'fail';

// Collect the gate runs used for timing comparisons.
function gates(branch) {
  const main = branch || 'main';
  const isMainGate = (r) => r.kind === 'gate' && r.git && r.git.branch === main && !(r.github && r.github.event === 'pull_request');
  const isPrGate = (r) => r.kind === 'gate' && !!r.git && !isMainGate(r);
  return { isMainGate, isPrGate };
}

/**
 * A red is answered once a later gate run of the same pull request (its own, or the default branch's run for it)
 * passed that suite or kept its pass; with no suite, passed whole. With no pull request, a later default-branch run
 * did.
 */
function answeredBy(runs, g) {
  return (pr, at, suite) => runs.some((r) => r.kind === 'gate' && r.started > at
    && (pr ? (g.isPrGate(r) && r.git.pr === pr) || (g.isMainGate(r) && mergedPr(r) === pr) : g.isMainGate(r))
    && (suite ? (r.suites || []).some((x) => x.s === suite && (x.r === 'pass' || x.r === 'kept')) : r.result === 'pass'));
}

/**
 * WHAT OUR CHECKS LET THROUGH, the last 30 days: a suite that failed on a pull request's gate run after our own
 * precheck before it passed that suite ("passed-here": the two machines differ) or never ran it ("not-run-here": the
 * precheck did not pick it). Newest first; `open` until a later gate run of that pull request passed the suite.
 */
export function letThrough(runs, buildList, t, branch) {
  const g = gates(branch); const answered = answeredBy(runs, g);
  const byId = new Map(runs.map((r) => [r.id, r])); const out = [];
  for (const b of buildList || []) {
    const rs = (b.runs || []).map((id) => byId.get(id)).filter(Boolean).sort(asc);
    for (const gr of rs) {
      if (!g.isPrGate(gr) || gr.result !== 'fail' || Date.parse(gr.started) < t - 30 * DAY_MS) continue;
      const ours = rs.filter((r) => r.kind === 'precheck' && r.started < gr.started && r.result !== 'running').pop() || null;
      if (!ours) continue;
      for (const s of gr.suites || []) {
        if (s.r !== 'fail') continue;
        const here = (ours.suites || []).find((x) => x.s === s.s);
        if (here && here.r === 'fail') continue;
        out.push({ s: s.s, pr: b.pr, at: gr.started, run: gr.id, precheck: ours.id, how: here ? 'passed-here' : 'not-run-here', place: gr.place,
          open: !answered(b.pr, gr.started, s.s) });
      }
    }
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : -1));
}

/**
 * THE SPEED CHART AND DOUBLE GREEN:
 * points    every finished run of the last SPEED_DAYS days that ran a suite, oldest first: its minutes and the minutes
 *             its suites usually take in that place (each suite's median of the last 30 days there; null when too few
 *             of its suites have one); `outside` when it took more than allowancePercent of that plus slackMinutes
 * outside   the last 7 days' runs outside the allowance, newest first, each with up to three suites slower than usual,
 *             the most over first: where the root cause analysis starts
 *   double    the last 7 days' pull requests, each once. Double green: our precheck before its first gate run was green
 * and that gate run was green. Otherwise, worst first: main-red (the default branch's run for it failed), flake
 * (its first gate run failed and passed again on the same commit), escape (precheck green, gate red: a gap in
 *             our checks), runner-red (no precheck, its first gate run on the project's own runner, its newest gate run
 *             red), unchecked (a red precheck before the gate), no-precheck (a gate run off the own runner with none).
 *             With no precheck, a first gate run on the project's own runner is the check: green once its newest gate
 *             run is ("runner"). A default-branch push that failed with no pull request counts as main-red.
 *   needs     lines for What needs you: the week under its target with misses still open; a run in the last 3 days
 *             outside its allowance
 */
export function speed(runs, buildList, t, limits, branch) {
  const lim = Object.assign({}, LIMITS, limits || {});
  const g = gates(branch); const answered = answeredBy(runs, g);
  const ranSec = (r) => (r.suites || []).filter((x) => (x.r === 'pass' || x.r === 'fail') && typeof x.sec === 'number');
  const samples = new Map();
  for (const r of runs) {
    if (Date.parse(r.started) < t - 30 * DAY_MS) continue;
    for (const x of ranSec(r)) { const k = r.place + ' ' + x.s; if (!samples.has(k)) samples.set(k, []); samples.get(k).push(x.sec); }
  }
  const usual = new Map();
  for (const [k, xs] of samples) usual.set(k, xs.length >= USUAL_SAMPLES ? median(xs) : null);
  const usualOf = (place, s) => usual.get(place + ' ' + s) ?? null;
  const tenth = (x) => Math.round(x * 10) / 10;
  const points = runs.filter((r) => done(r) && Date.parse(r.started) >= t - SPEED_DAYS * DAY_MS && ranSec(r).length).sort(asc).map((r) => {
    const ran = ranSec(r);
    const known = ran.map((x) => ({ x, u: usualOf(r.place, x.s) })).filter((y) => y.u != null);
    const expected = known.length >= Math.ceil(ran.length * USUAL_COVER) ? tenth(known.reduce((n, y) => n + y.u, 0) / 60) : null;
    const minutes = tenth((r.seconds || 0) / 60);
    const cap = expected == null ? null : tenth(expected * lim.allowancePercent / 100 + lim.slackMinutes);
    const slow = known.filter((y) => y.x.sec - y.u >= SLOW_SECONDS).map((y) => ({ s: y.x.s, sec: y.x.sec, usual: y.u }))
      .sort((a, b) => (b.sec - b.usual) - (a.sec - a.usual)).slice(0, 3);
    return { run: r.id, at: r.started, kind: r.kind, place: r.place, pr: (r.git && r.git.pr) || mergedPr(r), main: g.isMainGate(r), result: r.result,
      minutes, expected, allowed: cap, outside: cap != null && minutes > cap, suites: ran.length, slow };
  });
  const outside = points.filter((p) => p.outside && Date.parse(p.at) >= t - 7 * DAY_MS).reverse();

  const byId = new Map(runs.map((r) => [r.id, r]));
  const from = t - 7 * DAY_MS;
  const items = []; const seen = new Set();
  const failedOf = (r) => (r.suites || []).filter((x) => x.r === 'fail').map((x) => x.s).slice(0, 3);
  const mergedAt = (pr) => runs.some((r) => g.isMainGate(r) && mergedPr(r) === pr);
  for (const b of buildList || []) {
    if (!b.pr || seen.has(b.pr)) continue;
    const rs = (b.runs || []).map((id) => byId.get(id)).filter(Boolean).sort(asc);
    const gs = rs.filter((r) => g.isPrGate(r) && r.git.pr === b.pr && done(r));
    const mainRed = rs.filter((r) => g.isMainGate(r) && r.result === 'fail' && Date.parse(r.started) >= from).pop() || null;
    const first = gs[0] || null;
    if (!mainRed && !(first && Date.parse(first.started) >= from)) continue;
    seen.add(b.pr);
    let pre = null;
    if (first) {
      const before = rs.filter((r) => r.kind === 'precheck' && done(r) && r.started < first.started);
      const same = before.filter((r) => r.git && first.git && r.git.commit === first.git.commit);
      const use = same.length ? same : before;
      const last = new Map();
      for (const r of use) for (const x of r.suites || []) if (x.r === 'pass' || x.r === 'fail' || x.r === 'kept') last.set(x.s, x.r);
      if (last.size) pre = { green: ![...last.values()].includes('fail'), run: use[use.length - 1].id };
    }
    let kind;
    if (mainRed) kind = 'main-red';
    else if (first.result === 'fail' && gs.some((r) => r !== first && r.result === 'pass' && r.git.commit === first.git.commit)) kind = 'flake';
    else if (!pre && first.place === 'own-runner') kind = gs[gs.length - 1].result === 'pass' ? 'runner' : 'runner-red';
    else if (first.result === 'fail') kind = pre && pre.green ? 'escape' : pre ? 'unchecked' : 'no-precheck';
    else kind = pre && pre.green ? 'double' : pre ? 'unchecked' : 'no-precheck';
    const at = mainRed || (kind === 'runner' || kind === 'runner-red' ? gs[gs.length - 1] : first);
    // A red miss stays open until a later run went green; a precheck miss until the pull request merged. The percent
    // keeps every miss: it is the week's record.
    const open = kind === 'double' || kind === 'runner' ? false : kind === 'unchecked' || kind === 'no-precheck' ? !mergedAt(b.pr)
      : !(kind === 'main-red' ? answered(null, at.started, null) : answered(b.pr, at.started, null));
    items.push({ pr: b.pr, kind, at: at.started, run: at.id, precheck: pre ? pre.run : null, failed: at.result === 'fail' ? failedOf(at) : [], open });
  }
  for (const r of runs) {
    if (g.isMainGate(r) && r.result === 'fail' && Date.parse(r.started) >= from && !mergedPr(r)) {
      items.push({ pr: null, kind: 'main-red', at: r.started, run: r.id, precheck: null, failed: failedOf(r), open: !answered(null, r.started, null) });
    }
  }
  const RANK = { 'main-red': 0, flake: 1, escape: 2, 'runner-red': 3, unchecked: 4, 'no-precheck': 5, runner: 6, double: 7 };
  items.sort((a, b) => RANK[a.kind] - RANK[b.kind] || (a.at < b.at ? 1 : -1));
  const green = items.filter((x) => x.kind === 'double' || x.kind === 'runner').length;
  const counts = {}; for (const k of Object.keys(RANK)) counts[k] = items.filter((x) => x.kind === k).length;
  const percent = items.length ? Math.round((green / items.length) * 1000) / 10 : null;
  const double = { counted: items.length, green, percent, target: lim.doubleGreenPercent, counts, items: items.slice(0, 30) };

  const needs = [];
  const name = (x) => (x.pr ? '#' + x.pr : 'a push to the default branch');
  const fl = (x) => (x.failed.length ? ' (' + x.failed.join(', ') + ')' : '');
  // Readable labels for the timing view.
  const WORDS = {
    'main-red': (x) => name(x) + ' went red on the default branch' + fl(x),
    flake: (x) => name(x) + ' failed and passed on the same code' + fl(x),
    escape: (x) => name(x) + ' passed our precheck and failed its gate run' + fl(x),
    'runner-red': (x) => name(x) + ' is red on the project\'s own runner' + fl(x),
    unchecked: (x) => name(x) + ' went to the gate after a red precheck',
    'no-precheck': (x) => name(x) + ' had no precheck logged',
  };
  const miss = items.filter((x) => x.open);
  if (percent != null && percent < lim.doubleGreenPercent && miss.length) {
    needs.push({ level: miss.some((x) => x.kind === 'main-red') ? 'red' : 'amber',
      title: 'Double green is ' + percent + '% this week (' + green + ' of ' + items.length + '; the target is ' + lim.doubleGreenPercent + '%), with ' + (miss.length === 1 ? 'one miss' : miss.length + ' misses') + ' still open',
      act: miss.slice(0, 3).map((x) => WORDS[x.kind](x)).join('; ') + (miss.length > 3 ? '; and ' + (miss.length - 3) + ' more' : '') + '. Find each cause and fix the checks or the code (LESSONS.md P-40).' });
  }
  // Names of the environments used for comparison.
  const PLACE = { 'own-runner': 'the project\'s own runner', hosted: 'the hosted CI', cloud: 'a cloud session', local: 'a local machine' };
  for (const p of outside.filter((x) => Date.parse(x.at) >= t - 3 * DAY_MS).slice(0, 2)) {
    needs.push({ level: 'amber',
      title: 'A ' + (p.kind === 'gate' ? 'gate run' : 'precheck') + (p.pr ? ' for #' + p.pr : '') + ' on ' + (PLACE[p.place] || p.place) + ' took ' + Math.round(p.minutes) + ' minutes, where its ' + p.suites + ' suites usually take about ' + Math.round(p.expected),
      act: 'The allowance is ' + lim.allowancePercent + '% and ' + lim.slackMinutes + ' minutes' + (p.slow.length ? '; slower than usual: ' + p.slow.map((x) => x.s + ' ' + Math.round(x.sec / 60) + ' against ' + Math.round(x.usual / 60) + ' minutes').join(', ') : '') + '. Find the root cause and fix it (LESSONS.md P-40).' });
  }
  return { allowance: { percent: lim.allowancePercent, slack: lim.slackMinutes }, days: SPEED_DAYS, points, outside: outside.slice(0, 10), double, needs };
}
