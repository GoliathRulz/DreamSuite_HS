// Flow: Exercise memory behavior with controlled cases and report each assertion.
// Works with: the harness self-test runner and isolated fixtures.
// harness/selftest/memory.mjs - statistics at the full retained-history limit in a 256 MB heap.
// A caller starts this file as a separate process with --max-old-space-size=256. It uses synthetic
// records only, writes no files and makes no requests. An optional module path tests the host's
// equivalent statistics. Proves bounded working memory without deleting history or hiding reds.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const imported = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : '../console/book.mjs');
const book = imported.default || imported;
const now = Date.parse('2026-11-19T12:00:00Z');
const runs = Array.from({ length: 3000 }, (_, i) => ({
  id: 'run-' + i, at: new Date(now - i * 60000).toISOString(),
  started: new Date(now - i * 60000).toISOString(), place: 'own-runner', kind: 'gate',
  result: i % 40 === 0 ? 'fail' : 'pass', seconds: 400,
  where: { node: '24.21.0', chrome: '141' },
  git: { tree: Math.floor(i / 2).toString(16).padStart(40, '0') },
  suites: Array.from({ length: 400 }, (_, j) => ({ s: 'check:memory-' + j,
    r: i % 40 === 0 && j === 0 ? 'fail' : 'pass', sec: 1,
    ...(i % 40 === 0 && j === 0 ? { tail: ['FAIL synthetic regression'] } : {}) })),
}));
const start = performance.now();
const result = book.stats(runs, now);
assert.equal(result.week.runs, 3000);
assert.equal(result.week.fails, 75);
assert.equal(result.flaky.length, 1);
assert.equal(result.flaky[0].s, 'check:memory-0');
assert.equal(result.flaky[0].trees, 75);
if ('last' in result.flaky[0]) assert.equal(result.flaky[0].last.run, 'run-0');
assert.equal(result.slowest[0].runs, 3000);
assert.equal(runs.length, 3000);
console.log('PASS: 3000 runs x 400 suites; 75 flaky environments preserved; ' + Math.round(performance.now() - start) + ' ms');
