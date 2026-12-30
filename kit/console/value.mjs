// Flow: Compare performance with configured targets and identify deteriorating measures.
// Works with: ./book.mjs, ./speed.mjs, ./value-settings.mjs.
// harness/console/value.mjs - THE FIVE MEASURES (LESSONS.md P-44): efficiency, speed to release, accuracy, quality and
// security, counted from the console's book and nothing else, each this week against the week before, so a measure
// that is sliding is named before it falls under its target. Review performance alongside
// delivery speed, accuracy, quality and security when deciding how to respond.
//
//
//   efficiency  the share of suite results this week that were a kept pass (a pass whose files did not change, P-4):
//               work the line did not have to repeat
//   speed       the share of timed runs inside the speed allowance (P-40's allowance, the project's "speed" settings)
//   accuracy    the share of pull requests whose checks told the truth: no flake (failed and passed on the same code)
//               and no escape (our precheck green, the gate red)
//   quality     the share of the default branch's gate runs that passed: what reached the default branch held
//   security    the share of security suite results on gate runs that passed (suites named by "value.security",
//               else any suite whose name says security, audit, secret, vuln, osv or cve)
//
// Each measure is ok, watch (at or over its target but down WATCH_DROP points or more on last week, or within
// WATCH_NEAR points of the target and falling: act now, before it slips under) or act (under its target). A measure
// with nothing to count this week says so and is never guessed (W-1). The targets are the project's own
// (harness.config.json "value": { "targets": { ... } }); with none set, the starting values below. Nothing here
// changes a check: it measures and names, and the owner and the AI decide (P-42 keeps the only automatic actions).
import * as B from './book.mjs';
import { speed } from './speed.mjs';

import { MEASURES, TARGETS, settingsOf } from './value-settings.mjs';

export { MEASURES, TARGETS, settingsOf };
// Decline that triggers a performance warning.
export const WATCH_DROP = 5;
// Distance from a target that merits attention.
export const WATCH_NEAR = 3;
// Pattern identifying checks related to security.
export const SECURITY = /secur|audit|secret|vuln|osv|cve/i;
// Milliseconds per day for comparing timestamps.
const DAY = 24 * 60 * 60 * 1000;

// Labels for the tracked measures.
const WORDS = {
  efficiency: 'Efficiency (kept passes)',
  speed: 'Speed to release (runs inside the allowance)',
  accuracy: 'Accuracy (checks that told the truth)',
  quality: 'Quality (default branch gate runs green)',
  security: 'Security (security suites green)',
};
// Suggested corrections for declining measures.
const FIX = {
  efficiency: 'Look at why passes were not kept: a changed tool, a suite with no read map, or a file every suite reads (P-4).',
  speed: 'Open the speed chart: the slower suites are named on each run outside the allowance (P-40).',
  accuracy: 'Each flake and escape is on the Flow log with its suite: fix the check or the code before the next carrier (P-42, T-3).',
  quality: 'A red default branch holds deploys: find the change that broke it and fix it first (P-42).',
  security: 'A red security suite is never loosened or skipped: fix what it found (P-29).',
};

/** A percent to one decimal, or null when there is nothing to count. */
function pct(n, of) { return of ? Math.round((n / of) * 1000) / 10 : null; }

/** The five measures for the week that ends at t0. */
function week(runs, deploys, t0, cfg, branch, isSecurity) {
  const inWeek = (r) => { const at = Date.parse(r.started); return at < t0 && at >= t0 - 7 * DAY; };
  const done = (r) => r.result === 'pass' || r.result === 'fail';
  const these = runs.filter((r) => inWeek(r) && done(r));
  // efficiency: kept passes among every suite result
  let kept = 0, all = 0;
  for (const r of these) for (const x of r.suites || []) { if (x.r === 'pass' || x.r === 'fail' || x.r === 'kept') { all++; if (x.r === 'kept') kept++; } }
  const sp = speed(runs.filter((r) => Date.parse(r.started) < t0), B.builds(runs, deploys, t0, branch), t0, cfg.speed, branch);
  // speed: timed runs of this week inside the allowance
  const timed = sp.points.filter((p) => p.expected != null && Date.parse(p.at) >= t0 - 7 * DAY && Date.parse(p.at) < t0);
  // accuracy: pull requests with no flake and no escape
  const prs = sp.double.items.filter((x) => x.pr != null);
  const wrong = prs.filter((x) => x.kind === 'flake' || x.kind === 'escape').length;
  // quality: the default branch's gate runs that passed
  const main = branch || 'main';
  const mainGates = these.filter((r) => r.kind === 'gate' && r.git && r.git.branch === main && !(r.github && r.github.event === 'pull_request'));
  // security: security suite results on gate runs
  let secPass = 0, secAll = 0;
  for (const r of these.filter((x) => x.kind === 'gate')) for (const x of r.suites || []) {
    if (!isSecurity(x.s) || (x.r !== 'pass' && x.r !== 'fail' && x.r !== 'kept')) continue;
    secAll++; if (x.r !== 'fail') secPass++;
  }
  return {
    efficiency: { value: pct(kept, all), counted: all + ' suite results' },
    speed: { value: pct(timed.filter((p) => !p.outside).length, timed.length), counted: timed.length + ' timed runs' },
    accuracy: { value: pct(prs.length - wrong, prs.length), counted: prs.length + ' pull requests' },
    quality: { value: pct(mainGates.filter((r) => r.result === 'pass').length, mainGates.length), counted: mainGates.length + ' default branch gate runs' },
    security: { value: pct(secPass, secAll), counted: secAll + ' security suite results' },
  };
}

/**
 * The five measures now (the last 7 days) and the week before, each with its target, state and what to do.
 * runs and deploys are the book's; cfg is { speed, value } from harness.config.json; t is now in ms.
 */
export function value(runs, deploys, t, cfg, branch) {
  const c = cfg || {};
  const st = settingsOf(c.value);
  const isSecurity = (s) => (st.security ? st.security.includes(s) : SECURITY.test(String(s)));
  const now = week(runs, deploys || [], t, c, branch, isSecurity);
  const before = week(runs, deploys || [], t - 7 * DAY, c, branch, isSecurity);
  const measures = MEASURES.map((k) => {
    const v = now[k].value; const b = before[k].value; const target = st.targets[k];
    const change = v != null && b != null ? Math.round((v - b) * 10) / 10 : null;
    let state = 'none';
    if (v != null) {
      if (v < target) state = 'act';
      else if (change != null && (change <= -WATCH_DROP || (change < 0 && v - target <= WATCH_NEAR))) state = 'watch';
      else state = 'ok';
    }
    return { id: k, name: WORDS[k], value: v, before: b, change, target, state, counted: now[k].counted };
  });
  const needs = [];
  for (const m of measures) {
    if (m.state === 'act') needs.push({ level: m.id === 'security' || m.id === 'quality' ? 'red' : 'amber', measure: m.id,
      title: m.name + ' is ' + m.value + '%, under its target of ' + m.target + '%', act: FIX[m.id] });
    else if (m.state === 'watch') needs.push({ level: 'amber', measure: m.id,
      title: m.name + ' fell from ' + m.before + '% to ' + m.value + '% this week (target ' + m.target + '%): act before it slips under', act: FIX[m.id] });
  }
  // A gain bought with another measure is not a gain (the balance): name a measure that rose while another fell by
  // more.
  const up = measures.filter((m) => m.change != null && m.change >= WATCH_DROP);
  const down = measures.filter((m) => m.change != null && m.change <= -WATCH_DROP);
  if (up.length && down.length) {
    needs.push({ level: 'amber', measure: 'balance',
      title: up.map((m) => m.id).join(' and ') + ' rose while ' + down.map((m) => m.id).join(' and ') + ' fell',
      act: 'Check that one was not bought with the other: a saving never costs quality, accuracy or security (P-44).' });
  }
  return { days: 7, measures, needs, problems: st.problems };
}
