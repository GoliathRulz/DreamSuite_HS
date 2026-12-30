// Flow: Exercise green receipt behavior with controlled cases and report each assertion.
// Works with: ../bin/green-receipt.mjs, ../bin/hybrid-sig.mjs.
// harness/selftest/green-receipt.mjs - P-36: the green receipt, on the cases that let a release batch reach the gate
// red
// (a label on a running pass, a single red read as a pass, an environment red waved through, a fold after the pass, a
// focused run passed off as a preflight, a flaky suite never tried under load). Pure: no git, no files.
import { judgeReceipt, acceptedFor, sayReceipt } from '../bin/green-receipt.mjs';
import { hasMlDsa, generateKeys, parsePublic, signRecord, RUN_CTX } from '../bin/hybrid-sig.mjs';

const T = 'a'.repeat(40), MB = 'b'.repeat(40);
const run = (over) => Object.assign({ kind: 'precheck', ref: 'r1', place: 'cloud', result: 'pass', started: '2026-12-07T10:00:00Z', why: 'the suites that read what changed',
  scope: { mode: 'changed', base: 'origin/main', mergeBase: MB }, git: { commit: 'c'.repeat(40), tree: T, dirty: false }, suites: [{ s: 'check:a', r: 'pass' }, { s: 'check:b', r: 'kept' }] }, over || {});
const accepted = { entries: [
  { suite: 'check:vr', place: 'cloud', why: 'frame timing in a container', owner: 'Owner', accepted: '2026-12-07 card', gateGreen: 'gate run 1', expires: '2026-12-14' },
  { suite: 'check:pending', place: 'cloud', why: 'audio', owner: '', accepted: '', gateGreen: '', expires: '2026-12-14' },
] };

// Exercise green receipt behavior against controlled fixture data.
export function greenReceiptSelftest(check) {
  const base = { tree: T, mergeBase: MB, accepted, today: '2026-12-07', clean: true };
  check('receipt: a finished all-green changed-files run on this tree is GREEN', judgeReceipt({ ...base, runs: [run()] }).green);
  const running = judgeReceipt({ ...base, runs: [run({ result: 'running' })] });
  check('receipt: a pass still running is no receipt', !running.green && /still running/.test(running.reds[0]));
  const red = judgeReceipt({ ...base, runs: [run({ result: 'fail', suites: [{ s: 'check:seal', r: 'fail', tail: ['FAIL reads global.Cards'] }] })] });
  check('receipt: one failed suite is RED and named with its last line', !red.green && /check:seal FAILED: FAIL reads global\.Cards/.test(red.reds[0]));
  const folded = judgeReceipt({ ...base, tree: 'd'.repeat(40), runs: [run()] });
  check('receipt: a fold or commit after the pass makes it stale', !folded.green && /something was committed, folded or merged after it/.test(folded.reds[0]));
  const named = judgeReceipt({ ...base, runs: [run({ why: 'the named suites', scope: { mode: 'named' } })] });
  check('receipt: a run of named suites is a focused check, not a preflight', !named.green && /focused check/.test(named.reds[0]));
  const oldBase = judgeReceipt({ ...base, mergeBase: 'e'.repeat(40), runs: [run()] });
  check('receipt: a changed-files run on an older merge base is stale', !oldBase.green && /merge base is now/.test(oldBase.reds[0]));
  const noScope = judgeReceipt({ ...base, runs: [run({ scope: undefined })] });
  check('receipt: a changed-files run that does not record its base is refused', !noScope.green);
  check('receipt: an every-suite run needs no base', judgeReceipt({ ...base, mergeBase: 'e'.repeat(40), runs: [run({ why: 'every suite', scope: { mode: 'all' } })] }).green);
  const skip = judgeReceipt({ ...base, runs: [run({ result: 'fail', suites: [{ s: 'check:a', r: 'skip', tail: ['skip  no Chrome'] }] })] });
  check('receipt: a suite not run in full is RED', !skip.green && /NOT RUN IN FULL/.test(skip.reds[0]));
  const acc = judgeReceipt({ ...base, runs: [run({ result: 'fail', suites: [{ s: 'check:a', r: 'pass' }, { s: 'check:vr', r: 'fail' }] })] });
  check('receipt: an owner-accepted environment red for this place passes, and is said', acc.green && acc.notes.some((n) => /check:vr red here, accepted for cloud/.test(n)));
  const towerRed = judgeReceipt({ ...base, runs: [run({ place: 'tower', result: 'fail', suites: [{ s: 'check:vr', r: 'fail' }] })] });
  check('receipt: an accepted red counts only in the place it was accepted for', !towerRed.green);
  const pend = judgeReceipt({ ...base, runs: [run({ result: 'fail', suites: [{ s: 'check:pending', r: 'fail' }] })] });
  check('receipt: an entry without the owner\'s go-ahead accepts nothing', !pend.green && pend.notes.some((n) => /not accepted yet/.test(n)));
  const expired = judgeReceipt({ ...base, today: '2026-12-15', runs: [run({ result: 'fail', suites: [{ s: 'check:vr', r: 'fail' }] })] });
  check('receipt: an expired acceptance accepts nothing', !expired.green);
  check('receipt: acceptedFor lists what does not count and why', acceptedFor(accepted, 'cloud', '2026-12-07').not.length === 1);
  const flaky = judgeReceipt({ ...base, flaky: ['check:a'], runs: [run()] });
  check('receipt: a flaky suite with no pass under load is RED', !flaky.green && /stress pass of the flaky suites/.test(flaky.reds[0]) && /named suites keeps nothing/.test(flaky.reds[0]));
  const how = judgeReceipt({ ...base, flaky: ['check:a'], runs: [run()], stressHow: 'npm run harness:check -- --flaky' });
  check('receipt: the red line names the project\'s own stress command, the one that keeps unchanged passes', /run npm run harness:check -- --flaky \(it keeps/.test(how.reds[0]));
  check('receipt: a flaky suite that passed under --stress on this tree is GREEN', judgeReceipt({ ...base, flaky: ['check:a'], runs: [run({ ref: 's', stress: 3, suites: [{ s: 'check:a', r: 'pass' }] }), run()] }).green);
  check('receipt: a later --stress run of named suites adds evidence and does not replace the preflight', judgeReceipt({ ...base, flaky: ['check:a'], runs: [run(), run({ ref: 's', stress: 3, why: 'the named suites', scope: { mode: 'named' }, suites: [{ s: 'check:a', r: 'pass' }] })] }).green);
  check('receipt: a --stress run that kept the suite (a pass under the same load, every read file unchanged) is GREEN (P-36)', judgeReceipt({ ...base, flaky: ['check:a'], runs: [run({ ref: 's', stress: 3, suites: [{ s: 'check:a', r: 'kept' }] }), run()] }).green);
  check('receipt: a kept row in a plain run is no pass under load', !judgeReceipt({ ...base, flaky: ['check:a'], runs: [run({ suites: [{ s: 'check:a', r: 'kept' }] })] }).green);
  check('receipt: uncommitted changes are no receipt', !judgeReceipt({ ...base, clean: false, runs: [run()] }).green);
  check('receipt: sparse-checkout faults are RED', !judgeReceipt({ ...base, runs: [run({ result: 'fail', sparse: [{ s: 'check:a', n: 2 }] })] }).green);
  // S-21: with trusted runner keys, only runs signed by one of them (Ed25519 + ML-DSA-65, both verifying) count
  check('receipt: this Node signs with ML-DSA (S-21 needs Node 24.8 or later)', hasMlDsa(), 'Node ' + process.version);
  if (hasMlDsa()) {
    const mine = generateKeys(), other = generateKeys();
    const trusted = [parsePublic(mine.publicText)];
    const signedOk = signRecord(run(), RUN_CTX, mine.privateText);
    check('receipt: a run signed by a trusted runner key is GREEN', judgeReceipt({ ...base, trusted, runs: [signedOk] }).green);
    const unsigned = judgeReceipt({ ...base, trusted, runs: [run()] });
    check('receipt: with trusted keys, an unsigned run (a line written by hand) is RED and said', !unsigned.green && /not signed/.test(unsigned.notes.join(' ')) && /no run on this tree is signed/.test(unsigned.reds[0]));
    const edited = JSON.parse(JSON.stringify(signRecord(run({ result: 'fail', suites: [{ s: 'check:a', r: 'fail' }] }), RUN_CTX, mine.privateText)));
    edited.result = 'pass'; edited.suites[0].r = 'pass';
    check('receipt: a signed red run edited into a pass does not verify and is RED', !judgeReceipt({ ...base, trusted, runs: [edited] }).green);
    check('receipt: a run signed by a key that is not trusted here is RED', !judgeReceipt({ ...base, trusted, runs: [signRecord(run(), RUN_CTX, other.privateText)] }).green);
    check('receipt: with no trusted keys listed, an unsigned run counts as before', judgeReceipt({ ...base, trusted: [], runs: [run()] }).green);
  }
  const text = sayReceipt(red, T);
  const lines = text.split('\n');
  check('receipt: the block starts and ends with the verdict, so it cannot be misread', /PREFLIGHT RECEIPT: RED/.test(lines[1]) && /^RED: do not label/.test(lines[lines.length - 2]));
}
