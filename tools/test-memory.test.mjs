// Test release scheduling without filling memory on the test PC.
// Flow: replay physical and commit pressure, then verify recovery and emergency actions.
// Works with: test-memory.mjs and test-queue.mjs.
import { measure } from '../web/server/lib/health.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sample, decide, applied, summarize } from './test-memory.mjs';
test('native memory samples bypass container paths on desktop systems', () => {
  const { used, limit, source } = measure(null);
  assert.equal(source, 'machine');
  assert.ok(limit > 0 && used >= 0 && used <= limit);
});
test('larger physical or commit charge wins and invalid readings never start jobs', () => {
  assert.equal(sample(70, 100, 85, 100), 0.85);
  assert.equal(sample(90, 100, 30, 100), 0.9);
  for (const ratio of [NaN, Infinity, -1, sample(0, 0, 1, 10)]) assert.equal(decide(ratio, false).start, false);
});
test('warn at 80, alert at 85, hold at 90 and stop at 95 with recovery strictly below 80', () => {
  assert.equal(decide(0.8, false).label, 'watch');
  assert.equal(decide(0.85, false).label, 'yellow');
  assert.equal(decide(0.85, false).start, false);
  assert.equal(decide(0.9, false).hold, true);
  assert.equal(decide(0.95, false).stop, true);
  for (const value of [0.89, 0.85, 0.81, 0.8]) assert.equal(decide(value, true).start, false);
  assert.equal(decide(0.799, true).start, true);
  assert.equal(decide(0.81, false).start, true);
});

test('only the paired device policy or solo override affects scheduling', () => {
  const cfg = {
    local_memory: [60, 70, 80, 90],
    managed_memory: ['a', 'pc', [55, 65, 75, 85]],
    memory_request: ['a', 'pc', 'x', [51, 52, 53, 54]],
  };
  assert.equal(applied(cfg, null).resume, 0.6);
  assert.equal(applied(cfg, { origin: 'b', device: 'pc' }).resume, 0.8);
  const current = applied(cfg, { origin: 'a', device: 'pc' });
  assert.equal(current.resume, 0.55);
  assert.equal(decide(0.86, false, current).stop, true);
});

test('process samples keep constant space and only numeric peaks', () => {
  const totals = { samples: 0, peakProcesses: 0, peakPrivate: 0, peakResident: 0, peakSingle: 0 };
  for (let i = 1; i <= 10000; i++) summarize(totals, [i, 50000 - i, i * 3, i * 2]);
  assert.deepEqual(totals, {
    samples: 10000,
    peakProcesses: 10000,
    peakPrivate: 49999,
    peakResident: 30000,
    peakSingle: 20000,
  });
  assert.throws(() => summarize(totals, [1, NaN, 2, 3]));
  assert.throws(() => summarize(totals, [1, 2]));
});
