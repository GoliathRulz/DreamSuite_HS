// Flow: Exercise speed behavior with controlled cases and report each assertion.
// Works with: ../console/book.mjs, ../console/speed.mjs.
// harness/selftest/speed.mjs - the console's speed chart, double green and let-through lists (LESSONS.md P-40), on a
// made-up book: each kind of miss once, a run outside its allowance, and the limits' own checks.
import * as B from '../console/book.mjs';
import { speed, letThrough, limitsOf, LIMITS } from '../console/speed.mjs';

// Milliseconds per hour for timing fixtures.
const HOUR = 3600000;
// Exercise speed behavior against controlled fixture data.
export async function speedSelftest(check) {
  console.log('\nThe speed chart, double green and what our checks let through (P-40)');
  const t = Date.parse('2026-12-11T12:00:00Z');
  let n = 0;
  const at = (h) => new Date(t - h * HOUR).toISOString();
  const run = (o) => Object.assign({ id: (++n).toString(16).padStart(18, '0'), place: 'local', kind: 'precheck', result: 'pass', seconds: 600,
    git: { branch: 'feat', commit: 'c' + n, tree: 't' + n, pr: null, subject: '' }, suites: [] }, o);
  const suites = (r, sec) => [{ s: 'check:a', r, sec }, { s: 'check:b', r: 'pass', sec }];
  const runs = [];
  // usual times: three passes of check:a and check:b at 300 s on the hosted CI
  for (let i = 0; i < 3; i++) runs.push(run({ place: 'hosted', kind: 'gate', started: at(200 + i), seconds: 600, git: { branch: 'x' + i, commit: 'u' + i, pr: 90 + i }, suites: suites('pass', 300) }));
  // #1: precheck green, gate green = double green
  runs.push(run({ started: at(20), git: { branch: 'one', commit: 'a1', pr: 1 }, suites: suites('pass', 290) }));
  runs.push(run({ place: 'hosted', kind: 'gate', started: at(19), git: { branch: 'one', commit: 'a1', pr: 1 }, suites: suites('pass', 300) }));
  // #2: precheck green, gate red on check:a = an escape, let through as passed here
  runs.push(run({ started: at(18), git: { branch: 'two', commit: 'b1', pr: 2 }, suites: suites('pass', 290) }));
  runs.push(run({ place: 'hosted', kind: 'gate', result: 'fail', started: at(17), git: { branch: 'two', commit: 'b1', pr: 2 }, suites: suites('fail', 300) }));
  // #3: no precheck, gate on the own runner green = runner
  runs.push(run({ place: 'own-runner', kind: 'gate', started: at(16), git: { branch: 'three', commit: 'c1', pr: 3 }, suites: suites('pass', 300) }));
  // #4: precheck that never ran check:a, then a gate red on it and slow: let through as not run here, and outside
  runs.push(run({ started: at(15), git: { branch: 'four', commit: 'd1', pr: 4 }, suites: [{ s: 'check:b', r: 'pass', sec: 290 }] }));
  runs.push(run({ place: 'hosted', kind: 'gate', result: 'fail', started: at(14), seconds: 3000, git: { branch: 'four', commit: 'd1', pr: 4 }, suites: suites('fail', 1400) }));
  // #5: gate failed and passed on the same commit = flake
  runs.push(run({ started: at(13), git: { branch: 'five', commit: 'e1', pr: 5 }, suites: suites('pass', 290) }));
  runs.push(run({ place: 'hosted', kind: 'gate', result: 'fail', started: at(12), git: { branch: 'five', commit: 'e1', pr: 5 }, suites: suites('fail', 300) }));
  runs.push(run({ place: 'hosted', kind: 'gate', started: at(11), git: { branch: 'five', commit: 'e1', pr: 5 }, suites: suites('pass', 300) }));
  const list = B.builds(runs, [], t, 'main');
  const sp = speed(runs, list, t, null, 'main');
  const kinds = Object.fromEntries(sp.double.items.map((x) => [x.pr, x.kind]));
  check('double green: #1 double, #2 escape, #3 runner, #4 escape, #5 flake', kinds[1] === 'double' && kinds[2] === 'escape' && kinds[3] === 'runner' && kinds[4] === 'escape' && kinds[5] === 'flake', JSON.stringify(kinds));
  check('double green counts two green of five, 40%', sp.double.counted === 5 && sp.double.green === 2 && sp.double.percent === 40, JSON.stringify(sp.double.counts));
  check('the worst miss comes first (the flake)', sp.double.items[0].kind === 'flake');
  check('the flake is answered: a later gate run on the same pull request passed', sp.double.items[0].open === false);
  const slow = sp.points.find((p) => p.pr === 4 && p.kind === 'gate');
  check('a run at 50 minutes where its suites usually take 10 is outside 150% plus 10', slow && slow.expected === 10 && slow.allowed === 25 && slow.outside === true, JSON.stringify(slow));
  check('the slower suites are named, most over first', slow && slow.slow.length === 2 && slow.slow[0].sec === 1400);
  check('a run at its usual time is inside', sp.points.filter((p) => p.pr === 1).every((p) => !p.outside));
  check('What needs you: under 98% with misses open, and the slow run', sp.needs.length === 2 && /Double green is 40%/.test(sp.needs[0].title) && /50 minutes/.test(sp.needs[1].title), JSON.stringify(sp.needs.map((x) => x.title)));
  const lt = letThrough(runs, list, t, 'main');
  const how = lt.map((x) => x.pr + ' ' + x.s + ' ' + x.how).sort();
  check('let through: #2 check:a passed here, #4 check:a not run here, #5 check:a passed here', JSON.stringify(how) === JSON.stringify(['2 check:a passed-here', '4 check:a not-run-here', '5 check:a passed-here']), JSON.stringify(how));
  check('a let-through red stays open until the pull request passes that suite', lt.find((x) => x.pr === 2).open === true && lt.find((x) => x.pr === 5).open === false);
  const usualOnly = speed(runs.slice(0, 3), B.builds(runs.slice(0, 3), [], t, 'main'), t, null, 'main');
  check('a week of runs with no pull request counted: no percent, no need', usualOnly.double.percent === null && usualOnly.needs.length === 0);
  check('limits: left out, the starting values', JSON.stringify(limitsOf(null).limits) === JSON.stringify(LIMITS));
  check('limits: one out of range keeps its starting value and says so', limitsOf({ allowancePercent: 50, slackMinutes: 5 }).limits.allowancePercent === 150 && limitsOf({ slackMinutes: 5 }).limits.slackMinutes === 5 && limitsOf({ allowancePercent: 50 }).problems.length === 1);
  check('a project\'s own target is used', speed(runs, list, t, { doubleGreenPercent: 30 }, 'main').needs.filter((x) => /Double green/.test(x.title)).length === 0);
}
