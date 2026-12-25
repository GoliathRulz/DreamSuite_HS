#!/usr/bin/env node
/**
 * run.mjs - the validation report's selftest: proves the scoring rules (README.md) and the readers of each source on
 * made-up inputs, then builds a whole report in a scratch git repository and checks its hash. Produced by the Harness
 * Kit. No network.
 *
 *   node harness/validation/selftest/run.mjs      (exit 0 when every case holds)
 *
 * Flow: cases -> scoring.mjs and validate.mjs -> expected answers. Works with: ../scoring.mjs, ../validate.mjs.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { score, mayExcept, activeException } from '../scoring.mjs';
import { fromRuns, from508, fromAudit, fromCrypto, areaOf, build, hashOf } from '../validate.mjs';

/** Cases that did not hold. */
const fails = [];
/** Records one case and prints whether it held. */
function expect(name, ok) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) fails.push(name);
}

/** A test item with the given parts. */
const item = (key, area, outcome, risk = 'high', extra = {}) => ({ key, area, test: key, what: key, outcome, risk, ...extra });

// Scoring
const day = '2026-12-17';
const all = [item('a', 'security', 'pass'), item('b', 'function', 'pass'), item('c', 'a11y', 'pass')];
let s = score(all, [], day);
expect('everything passed: 100 in each area, overall 100, green', s.overall === 100 && s.color === 'green' && !s.withExceptions);
s = score([...all, item('d', 'function', 'skipped', 'medium'), item('e', 'function', 'old', 'medium')], [], day);
expect('skipped and old tests are not passed: function 33, still green (no open Critical or High fail)', s.areas.function.score === 33 && s.areas.function.color === 'green' && s.overall === 33);
s = score([...all, item('f', 'security', 'fail', 'high')], [], day);
expect('an open High failure turns its area and overall red, whatever the score', s.areas.security.color === 'red' && s.color === 'red' && s.areas.security.score === 50);
s = score([...all, item('f', 'security', 'fail', 'high')], [{ key: 'f', state: 'approved', ends: '2026-12-31' }], day);
expect('an approved exception that has not run out: green, still not passed, marked with exceptions', s.color === 'green' && s.areas.security.score === 50 && s.areas.security.excepted === 1 && s.withExceptions);
s = score([...all, item('f', 'security', 'fail', 'high')], [{ key: 'f', state: 'approved', ends: '2026-12-01' }], day);
expect('a run-out exception counts for nothing', s.color === 'red');
s = score([...all, item('f', 'security', 'fail', 'high')], [{ key: 'f', state: 'asked', ends: '2026-12-31' }], day);
expect('an exception only asked for, not approved, counts for nothing', s.color === 'red');
s = score([...all, item('k', 'security', 'fail', 'critical', { noException: true })], [{ key: 'k', state: 'approved', ends: '2026-12-31' }], day);
expect('a leaked key cannot be excepted, even with an approved record', s.color === 'red' && s.areas.security.excepted === 0);
s = score([item('a', 'security', 'pass'), item('b', 'function', 'pass')], [], day);
expect('an area with nothing tested is red and leaves no overall score', s.areas.a11y.color === 'red' && s.overall === null && s.color === 'red');
s = score([...all, item('i', 'security', 'fail', 'info')], [], day);
expect('info items are not scored', s.areas.security.counted === 1 && s.areas.security.score === 100);
expect('an exception may be asked only for a failed test that is not noException', mayExcept(item('x', 'security', 'pass')) !== '' && mayExcept(item('x', 'security', 'fail', 'high', { noException: true })) !== '' && mayExcept(item('x', 'security', 'fail')) === '');
expect('an exception counts on its last day and not after', activeException({ state: 'approved', ends: day }, day) && !activeException({ state: 'approved', ends: '2026-12-16' }, day));

// Readers
expect('suite areas come from the config first, then the name', areaOf('check:secrets') === 'security' && areaOf('check:508') === 'a11y' && areaOf('test:unit') === 'function' && areaOf('test:unit', { 'test:unit': 'security' }) === 'security');
const runs = [
  JSON.stringify({ kind: 'precheck', result: 'pass', git: { commit: 'aaa' }, suites: [{ s: 'old', r: 'pass' }] }),
  JSON.stringify({ kind: 'precheck', result: 'fail', git: { commit: 'bbb' }, suites: [{ s: 'test:unit', r: 'pass' }, { s: 'check:secrets', r: 'fail' }, { s: 'lint', r: 'kept' }, { s: 'e2e', r: 'skip' }] }),
  JSON.stringify({ kind: 'precheck', result: 'running', git: { commit: 'bbb' }, suites: [] }),
].join('\n');
let r = fromRuns(runs, 'bbb');
const by = (k) => r.items.find((x) => x.key === k);
expect('the newest finished run is read; a running one is not', r.items.length === 4);
expect('pass and kept pass, fail fails, skip is skipped', by('suite:test:unit').outcome === 'pass' && by('suite:lint').outcome === 'pass' && by('suite:check:secrets').outcome === 'fail' && by('suite:e2e').outcome === 'skipped');
expect('a failed secrets check is High security and never excepted', by('suite:check:secrets').risk === 'high' && by('suite:check:secrets').area === 'security' && by('suite:check:secrets').noException);
r = fromRuns(runs, 'ccc');
expect('a run on an older commit than the build counts as old', r.items.every((x) => x.outcome === 'old'));
const s508 = from508({ verdict: 'fail', screens: ['home'], sizes: ['1280x800'], findings: [{ rule: 'S508-SCAN', tier: 'required', sc: '1.1.1', what: 'image has no text', screen: 'home', target: 'img' }, { rule: 'S508-WCAG21', tier: 'optional', what: 'x' }, { rule: 'S508-RUN', tier: 'note', what: 'n' }] });
expect('Section 508: the run, a required finding as High, an optional one as Low, notes left out', s508.length === 3 && s508[1].risk === 'high' && s508[2].risk === 'low');
const audit = fromAudit({ vulnerabilities: { lodash: { name: 'lodash', severity: 'moderate', range: '<4.17.21', via: [{ title: 'Prototype pollution' }], fixAvailable: { version: '4.17.21' } } } });
expect('npm audit: the summary fails and each package is an item with its risk and fix', audit[0].outcome === 'fail' && audit[1].risk === 'medium' && /4\.17\.21/.test(audit[1].fix));
expect('a clean npm audit passes', fromAudit({ vulnerabilities: {} })[0].outcome === 'pass');
const cr = fromCrypto({ level: 'pq', ok: false, findings: [{ rule: 'F3', file: 'a.js', line: 3, what: 'RC4', severity: 'block' }] });
expect('encryption scan: a blocking finding is High', cr[0].outcome === 'fail' && cr[1].risk === 'high');

// A whole report in a scratch repository
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'validation-'));
try {
  execFileSync('git', ['init', '-q', tmp]);
  execFileSync('git', ['-C', tmp, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'x']);
  const commit = execFileSync('git', ['-C', tmp, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  fs.mkdirSync(path.join(tmp, '.harness'));
  fs.writeFileSync(path.join(tmp, '.harness', 'runs.jsonl'), JSON.stringify({ kind: 'precheck', result: 'pass', git: { commit }, suites: [{ s: 'test', r: 'pass' }, { s: 'check:audit', r: 'pass' }, { s: 'check:508', r: 'pass' }] }) + '\n');
  fs.writeFileSync(path.join(tmp, 'harness.config.json'), JSON.stringify({ name: 'Sample' }));
  const rep = await build(tmp, { build: '1.0.0' });
  expect('a whole report: three areas from the run, green, named and built', rep.scores.color === 'green' && rep.scores.overall === 100 && rep.name === 'Sample' && rep.build === '1.0.0' && rep.commit === commit);
  expect('its hash proves it unchanged, and one changed item breaks it', hashOf(rep) === rep.sha256 && hashOf({ ...rep, items: rep.items.map((x, i) => (i ? x : { ...x, outcome: 'fail' })) }) !== rep.sha256);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(fails.length ? `\n${fails.length} case(s) failed` : '\nEvery case holds.');
process.exit(fails.length ? 1 : 0);
