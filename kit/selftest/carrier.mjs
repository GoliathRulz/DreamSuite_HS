// Flow: Exercise carrier behavior with controlled cases and report each assertion.
// Works with: ../bin/carrier.mjs, ../console/value.mjs, ../bin/config.mjs.
// harness/selftest/carrier.mjs - carriers (LESSONS.md P-43) and the five measures (P-44): names in order, the batch
// rules on made-up pull requests, a real plan and verify on a scratch git repository, and each measure's ok, watch and
// act on a made-up book.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { carrierName, nameIndex, nextName, matches, batches, plan, verify, settingsOf } from '../bin/carrier.mjs';
import { value, settingsOf as valueSettings } from '../console/value.mjs';
import { checkConfig } from '../bin/config.mjs';

/** Runs git in a scratch repository as a throwaway author and stops the selftest when it fails. */
function g(dir, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=Selftest', '-c', 'user.email=selftest@invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('git ' + args.join(' ') + ': ' + r.stderr);
  return r.stdout.trim();
}

/** The carrier and value checks, each reported through `check`. */
export function carrierSelftest(check) {
  console.log('\nCarriers (P-43) and the five measures (P-44)');
  check('names go A to Z, then AA, AB ... as the proving ground\'s line did', carrierName(0) === 'A' && carrierName(25) === 'Z' && carrierName(26) === 'AA' && carrierName(34) === 'AI' && carrierName(52) === 'BA');
  check('a name and its number agree both ways', [0, 25, 26, 34, 701, 702].every((n) => nameIndex(carrierName(n)) === n) && nameIndex('a') === -1);
  check('the next name follows the highest in history and branches', nextName(['Carrier AG: x', 'Carrier Z: y', 'Fix a thing'], ['refs/heads/claude/carrier-ai-17970']) === 'AJ' && nextName([], []) === 'A');
  check('globs: * stays in a folder, ** crosses folders', matches('docs/x.md', 'docs/*.md') && !matches('docs/a/x.md', 'docs/*.md') && matches('docs/a/x.md', 'docs/**') && matches('CHANGELOG.md', 'CHANGELOG.md'));
  const prs = [
    { n: 1, files: ['a.js'], clean: true, gate: false },
    { n: 2, files: ['a.js', 'b.js'], clean: true, gate: false },
    { n: 3, files: ['c.js'], clean: true, gate: true },
    { n: 4, files: ['d.js'], clean: false, gate: false },
    { n: 5, files: ['e.js'], clean: true, gate: false, stackedIn: 6 },
    { n: 6, files: ['e.js', 'f.js'], clean: true, gate: false },
    { n: 7, files: ['g.js'], clean: true, gate: false },
  ];
  const b = batches(prs, { batchMax: 5, alone: [7], combine: () => true });
  const shape = b.map((x) => (x.alone ? 'alone ' + x.prs[0] : x.prs.join('+'))).join(' | ');
  check('a gate change, a conflict and an asked-alone land alone; a stack rides inside its carrier', shape === '1+2 | alone 3 | alone 4 | 6 | alone 7', shape);
  check('a file two of them change is named on the carrier', JSON.stringify(b[0].shares) === '["a.js"]');
  check('batchMax caps a carrier', batches([1, 2, 3].map((n) => ({ n, files: [], clean: true, gate: false })), { batchMax: 2 }).map((x) => x.prs.length).join() === '2,1');
  check('a combined trial merge that conflicts starts a new carrier', batches([1, 2].map((n) => ({ n, files: [], clean: true, gate: false })), { combine: () => false }).length === 2);
  check('settings: a wrong one keeps its starting value and says so', settingsOf({ batchMax: 50 }).settings.batchMax === 5 && settingsOf({ batchMax: 50 }).problems.length === 1 && settingsOf({ prRef: 'refs/x' }).problems.length === 1);
  check('harness.config.json names a wrong carrier or value setting', checkConfig({ suites: [], carrier: { batchMax: 0 }, value: { targets: { speed: 200 } } }).problems.length === 2);

  // A real plan and verify on a scratch repository: main, two clean pull requests sharing a file, one that conflicts.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-carrier-'));
  try {
    g(dir, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'one\ntwo\nthree\nfour\nfive\n');
    fs.writeFileSync(path.join(dir, 'harness.config.json'), '{"suites": []}\n');
    g(dir, 'add', '-A'); g(dir, 'commit', '-q', '-m', 'base');
    const base = g(dir, 'rev-parse', 'HEAD');
    const branch = (n, edit) => { g(dir, 'checkout', '-q', '-b', 'pr' + n, base); edit(); g(dir, 'add', '-A'); g(dir, 'commit', '-q', '-m', 'pr ' + n); g(dir, 'update-ref', 'refs/carrier/pr/' + n, 'HEAD'); };
    branch(11, () => fs.writeFileSync(path.join(dir, 'a.txt'), 'ONE\ntwo\nthree\nfour\nfive\n'));
    branch(12, () => fs.writeFileSync(path.join(dir, 'a.txt'), 'one\ntwo\nthree\nfour\nFIVE\n'));
    g(dir, 'checkout', '-q', 'main');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'one\ntwo\nthree\nfour\nfive-main\n'); g(dir, 'commit', '-q', '-am', 'Carrier B: earlier work (#9)');
    g(dir, 'update-ref', 'refs/carrier/base', 'HEAD');
    branch(13, () => fs.writeFileSync(path.join(dir, 'b.txt'), 'new\n'));
    const config = { defaultBranch: 'main', suites: [], workflow: '.github/workflows/harness.yml' };
    const p = plan([11, 12, 13], { root: dir, config, noFetch: true });
    const by = Object.fromEntries(p.prs.map((x) => [x.n, x]));
    check('a trial merge: #11 is clean, #12 conflicts with the newest main in a.txt', by[11].clean && !by[12].clean && by[12].conflicts.includes('a.txt'), JSON.stringify(p.prs));
    const lay = p.carriers.map((x) => (x.alone ? 'alone ' + x.prs[0] : x.name + ' ' + x.prs.join('+'))).join(' | ');
    check('the plan: #12 alone until its conflict is fixed, the rest in the next carrier after B', p.next === 'C' && lay === 'C 11 | alone 12 | D 13', lay);
    // A carrier that merges #11 and #13 onto main is tight; one that leaves #13 out is not.
    g(dir, 'checkout', '-q', '-b', 'carrier-c', 'refs/carrier/base');
    g(dir, 'merge', '-q', '--no-edit', 'refs/carrier/pr/11'); g(dir, 'merge', '-q', '--no-edit', 'refs/carrier/pr/13');
    const v = verify('carrier-c', [11, 13], { root: dir, config, noFetch: true });
    check('verify: main and both heads inside, no markers: TIGHT', v.tight, JSON.stringify(v.lines));
    const loose = verify('carrier-c', [11, 12], { root: dir, config, noFetch: true });
    check('verify: a carried head that is not inside is LOOSE and named', !loose.tight && loose.lines.some((l) => !l.ok && /#12/.test(l.words)));
  } catch (err) {
    check('the scratch repository plan and verify ran', false, err.message);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // The five measures on a made-up book: last week fine, this week sliding.
  const DAY = 86400000; const t = Date.parse('2026-12-13T12:00:00Z'); let id = 0;
  const run = (daysAgo, o) => Object.assign({ id: (++id).toString(16).padStart(18, '0'), place: 'own-runner', kind: 'gate', result: 'pass', seconds: 600,
    started: new Date(t - daysAgo * DAY).toISOString(), git: { branch: 'main', commit: 'c' + id, tree: 't' + id, pr: null, subject: 'x' }, suites: [] }, o);
  const runs = [];
  for (let i = 0; i < 10; i++) runs.push(run(8 + i * 0.5, { suites: [{ s: 'check:security', r: 'pass', sec: 10 }, { s: 'check:a', r: 'kept' }, { s: 'check:b', r: 'pass', sec: 10 }] }));
  for (let i = 0; i < 10; i++) runs.push(run(1 + i * 0.5, { result: i < 1 ? 'fail' : 'pass', suites: [{ s: 'check:security', r: i < 1 ? 'fail' : 'pass', sec: 10 }, { s: 'check:a', r: i < 7 ? 'kept' : 'pass', sec: 10 }, { s: 'check:b', r: 'pass', sec: 10 }] }));
  const v = value(runs, [], t, {}, 'main');
  const m = Object.fromEntries(v.measures.map((x) => [x.id, x]));
  check('quality: 9 of 10 main gate runs green, under 95: act', m.quality.value === 90 && m.quality.state === 'act', JSON.stringify(m.quality));
  check('security: one red security result in ten: act, and it is a red need', m.security.value === 90 && m.security.state === 'act' && v.needs.some((x) => x.measure === 'security' && x.level === 'red'));
  check('efficiency: 7 kept of 30 results this week against 10 of 30 last week', m.efficiency.value === 23.3 && m.efficiency.before === 33.3, JSON.stringify(m.efficiency));
  check('a measure with nothing to count says so (no pull requests: accuracy none)', m.accuracy.value === null && m.accuracy.state === 'none');
  const easy = value(runs, [], t, { value: { targets: { efficiency: 20, quality: 80, security: 80 } } }, 'main');
  const e = Object.fromEntries(easy.measures.map((x) => [x.id, x]));
  check('watch: over its target but down 10 points on last week, named before it slips under', e.efficiency.state === 'watch' && easy.needs.some((x) => x.measure === 'efficiency' && /act before it slips under/.test(x.title)), JSON.stringify(e.efficiency));
  check('the project\'s own targets are used and checked', valueSettings({ targets: { speed: 101 } }).problems.length === 1 && valueSettings({ targets: { nope: 1 } }).problems.length === 1);
}
