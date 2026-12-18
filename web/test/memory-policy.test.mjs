// Device limits and approval tests without changing system memory.
// Flow: validate lines, stale approvals and separation of duties.
// Works with: server/lib/oversight.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { limits, decision } from '../server/lib/oversight.mjs';
test('device lines stay ordered, integral and below exhaustion', () => {
  assert.deepEqual(limits([80, 85, 90, 95]), [80, 85, 90, 95]);
  assert.deepEqual(limits([70, 75, 80, 89]), [70, 75, 80, 89]);
  for (const bad of [null, [], [80, 80, 90, 95], [80, 85.5, 90, 95], [80, 85, 90, 100], ['80', 85, 90, 95]])
    assert.throws(() => limits(bad));
});
test('team decisions bind to one proposal and require a second manager', () => {
  const proposal = { id: 'a', by: 'one', lines: [75, 80, 85, 90] };
  assert.throws(() => decision(proposal, 'a', 'one', true));
  assert.throws(() => decision(proposal, 'b', 'two', true));
  assert.throws(() => decision(null, 'a', 'two', true));
  assert.deepEqual(decision(proposal, 'a', 'two', true), proposal.lines);
  assert.deepEqual(decision(proposal, 'a', 'one', false), proposal.lines);
});
