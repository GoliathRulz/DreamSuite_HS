// Flow: Exercise flow behavior with controlled cases and report each assertion.
// Works with: ../console/flow.mjs, ../bin/precheck.mjs.
// harness/selftest/flow.mjs - the Flow log (LESSONS.md P-42) on a made-up book: a flaky suite that clears and comes
// back, an escape that tightens the precheck, a red default branch, a quiet run, a machine fault, and the rule that no
// action of the log loosens a check.
import { flowLog, flowNeeds, ACTIONS, CLEAN_RUNS, FORCE_DAYS } from '../console/flow.mjs';
import { pick } from '../bin/precheck.mjs';

// Milliseconds per hour for timing fixtures.
const HOUR = 3600000;
// Milliseconds per day for comparing timestamps.
const DAY = 24 * HOUR;
// Exercise flow behavior against controlled fixture data.
export function flowSelftest(check) {
  console.log('\nThe Flow log: the harness measures and corrects its own checks (P-42)');
  const t = Date.parse('2026-12-12T12:00:00Z');
  let n = 0;
  const at = (h) => new Date(t - h * HOUR).toISOString();
  const run = (o) => Object.assign({ id: (++n).toString(16).padStart(18, '0'), place: 'local', kind: 'precheck', result: 'pass', seconds: 60,
    where: { node: 'v24', chrome: '140', machine: 'box' }, git: { branch: 'feat', commit: 'c' + n, tree: 'tree' + n, pr: null, subject: '' }, suites: [] }, o);
  const runs = [];
  // check:flip passes and fails on tree F (same tools): a flip 200 h ago
  runs.push(run({ started: at(201), git: { branch: 'f', commit: 'cf', tree: 'F', pr: 7 }, suites: [{ s: 'check:flip', r: 'pass' }] }));
  runs.push(run({ started: at(200), result: 'fail', git: { branch: 'f', commit: 'cf', tree: 'F', pr: 7 }, suites: [{ s: 'check:flip', r: 'fail' }] }));
  // then 10 clean passes on 10 trees: fixed
  for (let i = 0; i < CLEAN_RUNS; i++) runs.push(run({ started: at(190 - i), git: { branch: 'g' + i, commit: 'cg' + i, tree: 'G' + i }, suites: [{ s: 'check:flip', r: 'pass' }] }));
  // then it flips again on tree H: reopened
  runs.push(run({ started: at(50), git: { branch: 'h', commit: 'ch', tree: 'H' }, suites: [{ s: 'check:flip', r: 'fail' }], result: 'fail' }));
  runs.push(run({ started: at(49), git: { branch: 'h', commit: 'ch', tree: 'H' }, suites: [{ s: 'check:flip', r: 'pass' }] }));
  // check:calm flips once on tree K, then 10 clean passes on 3 trees: fixed and helped
  runs.push(run({ started: at(100), git: { branch: 'k', commit: 'ck', tree: 'K' }, suites: [{ s: 'check:calm', r: 'fail' }], result: 'fail' }));
  runs.push(run({ started: at(99), git: { branch: 'k', commit: 'ck', tree: 'K' }, suites: [{ s: 'check:calm', r: 'pass' }] }));
  for (let i = 0; i < CLEAN_RUNS; i++) runs.push(run({ started: at(90 - i), git: { branch: 'l', commit: 'cl' + i, tree: 'L' + (i % 3) }, suites: [{ s: 'check:calm', r: 'pass' }] }));
  // an escape: #9's precheck green without check:esc, its gate failed check:esc on that commit 30 h ago
  runs.push(run({ started: at(31), git: { branch: 'e', commit: 'ce', tree: 'E', pr: 9 }, suites: [{ s: 'check:other', r: 'pass' }] }));
  runs.push(run({ started: at(30), place: 'hosted', kind: 'gate', result: 'fail', github: { run: 1, repo: 'o/r', event: 'pull_request' }, git: { branch: 'e', commit: 'ce', tree: 'E', pr: 9 }, suites: [{ s: 'check:esc', r: 'fail' }] }));
  // an old escape of check:old 20 days ago: the force ran out, fixed
  runs.push(run({ started: at(20 * 24 + 1), git: { branch: 'o', commit: 'co', tree: 'O', pr: 3 }, suites: [{ s: 'check:old', r: 'pass' }] }));
  runs.push(run({ started: at(20 * 24), place: 'hosted', kind: 'gate', result: 'fail', github: { run: 2, repo: 'o/r', event: 'pull_request' }, git: { branch: 'o', commit: 'co', tree: 'O', pr: 3 }, suites: [{ s: 'check:old', r: 'fail' }] }));
  // the default branch red 10 h ago, green 8 h ago
  runs.push(run({ started: at(10), place: 'hosted', kind: 'gate', result: 'fail', github: { run: 3, repo: 'o/r', event: 'push' }, git: { branch: 'main', commit: 'cm1', tree: 'M1' }, suites: [{ s: 'check:main', r: 'fail' }] }));
  runs.push(run({ started: at(8), place: 'hosted', kind: 'gate', result: 'pass', github: { run: 4, repo: 'o/r', event: 'push' }, git: { branch: 'main', commit: 'cm2', tree: 'M2' }, suites: [{ s: 'check:main', r: 'pass' }] }));
  // a run that never ended
  runs.push(run({ started: at(5), result: 'running', git: { branch: 'q', commit: 'cq', tree: 'Q' }, suites: [] }));
  // a machine fault: red on box2 for a missing tool, same tree passes elsewhere (not flaky)
  runs.push(run({ started: at(4), result: 'fail', where: { node: 'v24', chrome: '140', machine: 'box2' }, git: { branch: 'm', commit: 'cmf', tree: 'MF' }, suites: [{ s: 'check:tool', r: 'fail', tail: ['[missing tool] ffmpeg'] }] }));
  runs.push(run({ started: at(3), git: { branch: 'm', commit: 'cmf', tree: 'MF' }, suites: [{ s: 'check:tool', r: 'pass' }] }));

  const log = flowLog(runs, t, 'main');
  const rec = (id) => log.records.find((r) => r.id === id);
  const flip = rec('flaky check:flip');
  check('a flaky suite that came back after it cleared is reopened', flip && flip.state === 'reopened' && flip.reopens === 1 && flip.actions.some((a) => a.did === 'fixed'), JSON.stringify(flip && flip.actions.map((a) => a.did)));
  const calm = rec('flaky check:calm');
  check('a flaky suite with ' + CLEAN_RUNS + ' passes on 3 trees since its flip is fixed, and it helped', calm && calm.state === 'fixed' && calm.helped === true && calm.after.fails === 0, JSON.stringify(calm && { s: calm.state, b: calm.before, a: calm.after }));
  const esc = rec('escape check:esc');
  check('a suite the precheck never picked and the gate failed tightens the precheck', esc && esc.state === 'tightened' && /never picked/.test(esc.actions[0].note));
  check('the tightened suite is on the force list until ' + FORCE_DAYS + ' days after the escape', log.force.length === 1 && log.force[0].s === 'check:esc' && Date.parse(log.force[0].until) === t - 30 * HOUR + FORCE_DAYS * DAY, JSON.stringify(log.force));
  check('an escape whose force ran out with no new escape is fixed', rec('escape check:old') && rec('escape check:old').state === 'fixed');
  const red = log.records.find((r) => r.kind === 'main-red');
  check('a red default branch is held, then fixed at its next green gate', red && red.state === 'fixed' && red.actions.some((a) => a.did === 'hold') && red.failed[0] === 'check:main');
  check('a run quiet for 5 hours is counted as stopped and stays open', log.records.some((r) => r.kind === 'quiet' && r.state === 'open'));
  const mf = log.records.find((r) => r.kind === 'machine');
  check('a missing tool is a machine record, not a flaky one', mf && !rec('flaky check:tool'));
  check('open records come first', log.records.findIndex((r) => r.state === 'fixed') > log.records.findIndex((r) => r.state !== 'fixed'));
  check('every action on the log is a known one', log.records.every((r) => r.actions.every((a) => ACTIONS[a.did])));
  check('no action the log can take loosens a check (the owner, 2026-12-12)', Object.values(ACTIONS).every((a) => a.loosens === false) && /never/i.test(log.never));
  const needs = flowNeeds(log, t);
  check('What needs you names the correction that did not hold and the forced suite', needs.some((x) => x.level === 'red' && /check:flip/.test(x.title)) && needs.some((x) => /run in every precheck/.test(x.title)), JSON.stringify(needs.map((x) => x.title)));
  // the precheck runs a forced suite even when nothing it read changed, and it cannot keep an older pass
  const picked = pick(['check:a', 'check:esc'], [], { maps: new Map([['check:a', { keys: [] }], ['check:esc', { keys: [] }]]), reach: () => null, force: new Map([['check:esc', 'the precheck let it through once']]) });
  check('the precheck picks a suite on the force list, with why', picked.length === 1 && picked[0].s === 'check:esc' && /Flow log/.test(picked[0].why), JSON.stringify(picked));
  check('an empty book makes an empty log', flowLog([], t, 'main').records.length === 0);
}
