// Flow: Exercise scope skip behavior with controlled cases and report each assertion.
// Works with: ../bin/scope-skip.mjs.
// harness/selftest/scope-skip.mjs - P-37: a feature's suites run only when the change touches what launches it. Pure:
// no git, no files. Proves what it skips and, above all, what it never skips.
import { pathWords, scopeTouched, splitByScope } from '../bin/scope-skip.mjs';

const scope = { suites: ['check:a-vr', 'check:b-vr'], pathWords: ['vr', 'xr'], files: ['js/tier.js', '*/vendor/engine.js'], tokens: ['navigator.xr'] };
const texts = { 'head:js/main.js': 'if (navigator.xr) start();', 'base:js/old.js': 'navigator.xr.requestSession()', 'head:js/old.js': 'nothing' };
const text = (rev, f) => texts[rev + ':' + f] ?? null;

// Exercise scope skip behavior against controlled fixture data.
export function scopeSkipSelftest(check) {
  check('scope: path words split at / _ . -', pathWords('js/village-vr.js').join(' ') === 'js village vr js');
  check('scope: a change to shared code only touches nothing', scopeTouched(['js/cards.js', 'index.html'], scope, { text }) === null);
  check('scope: a path naming the feature touches it', /vr/.test(scopeTouched(['js/village-vr.js'], scope, { text }) || ''));
  check('scope: a word inside another word does not ("overlay" is not "vr")', scopeTouched(['js/overlay.js', 'js/server.js'], scope, { text }) === null);
  check('scope: a listed launch file touches it', /launches/.test(scopeTouched(['js/tier.js'], scope, { text }) || ''));
  check('scope: "*/" matches a vendored copy in any folder', /launches/.test(scopeTouched(['game/vendor/engine.js'], scope, { text }) || ''));
  check('scope: a changed file holding the launch code touches it', /holds navigator\.xr/.test(scopeTouched(['js/main.js'], scope, { text }) || ''));
  check('scope: removing the launch code touches it too', /held navigator\.xr/.test(scopeTouched(['js/old.js'], scope, { text }) || ''));
  check('scope: a note named for the feature launches nothing (P-38)', scopeTouched(['docs/changes/claude-vr-harness-fix.md'], Object.assign({ notes: ['docs/changes/'] }, scope), { text }) === null);
  check('scope: outside the notes folders the same name still touches it', /vr/.test(scopeTouched(['docs/vr-fix.md'], Object.assign({ notes: ['docs/changes/'] }, scope), { text }) || ''));
  check('scope: the scope file itself touches it', /scope itself/.test(scopeTouched(['docs/scope.json'], scope, { text, scopeFile: 'docs/scope.json' }) || ''));
  check('scope: a changed script line of a scoped suite touches it',
    /script line of check:a-vr/.test(scopeTouched([], scope, { text, scriptsBase: { 'check:a-vr': 'node a.mjs' }, scriptsHead: { 'check:a-vr': 'node a2.mjs' } }) || ''));
  check('scope: the change that brings the scope file in touches nothing', scopeTouched(['docs/scope.json'], scope, { text, scopeFile: 'docs/scope.json', scopeFileNew: true }) === null);
  check('scope: a new scoped suite\'s script line touches nothing', scopeTouched([], scope, { text, scriptsBase: {}, scriptsHead: { 'check:a-vr': 'node a.mjs' } }) === null);
  check('scope: removing a scoped suite\'s script line touches it', /script line of check:a-vr/.test(scopeTouched([], scope, { text, scriptsBase: { 'check:a-vr': 'node a.mjs' }, scriptsHead: {} }) || ''));
  check('scope: an unknown change list counts as touched', !!scopeTouched(null, scope, { text }));
  const s1 = splitByScope(['check:a-vr', 'check:c', 'check:b-vr'], scope, null, () => 'pass');
  check('scope: untouched, the scoped suites are left out and the others run', s1.run.join() === 'check:c' && s1.left.map((x) => x.s).join() === 'check:a-vr,check:b-vr');
  const s2 = splitByScope(['check:a-vr', 'check:c'], scope, 'js/village-vr.js', () => 'pass');
  check('scope: touched, everything picked runs', s2.run.length === 2 && !s2.left.length);
  const s3 = splitByScope(['check:a-vr', 'check:b-vr'], scope, null, (s) => (s === 'check:a-vr' ? 'fail' : undefined));
  check('scope: a fail always runs (a red stays red); a suite with no record yet is left out like a pass', s3.run.join() === 'check:a-vr' && s3.left.map((x) => x.s).join() === 'check:b-vr' && /none yet/.test(s3.left[0].why));
}
