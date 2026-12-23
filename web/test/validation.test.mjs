// Keep incomplete evidence and private data out of portfolio totals.
// Flow: normalize a simulated sync payload and check the safe totals.
// Works with: server/lib/validation.mjs and the portfolio integration test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregate, normalize } from '../server/lib/validation.mjs';

test('Validation summaries include missing reports without crediting them', () => {
  const now = 1800000000;
  const keys = Object.keys(aggregate([]).counts);
  assert.equal(keys.length, 15);
  const value = {
    checkedAt: now,
    current: true,
    complete: true,
    areas: Object.fromEntries(keys.map((k) => [k, 'passed'])),
  };
  const valid = normalize({ ...value, private: 'private example' }, now * 1000);
  assert.equal(valid.complete, true);
  assert(!JSON.stringify(valid).includes('private'));
  const stale = normalize(value, (now + 1201) * 1000);
  assert.equal(stale.complete, false);
  assert.equal(stale.areas.security, 'stale');
  assert.equal(normalize(value, (now - 61) * 1000), null);
  const partial = normalize({ ...value, areas: { ...value.areas, security: 'private example' } }, now * 1000);
  assert.equal(partial.areas.security, 'missing');
  assert.equal(partial.complete, false);
  const totals = aggregate([valid, stale, partial, null].map((validation) => ({ validation })));
  assert.equal(totals.total, 4);
  assert.equal(totals.complete, 1);
  assert.equal(totals.counts.security, 1);
  assert.equal(totals.counts.cpu, 2);
});
