// Verify only the offered work can be authorized and consumed.
// Flow: test clocks, revocation and binding independently of the live Admin.
// Works with: remote-work.mjs and the signed device integration tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { claimable } from '../server/lib/remote-work.mjs';

test('Remote work needs fresh device contact and the exact approved revision', () => {
  const now = Date.now();
  const row = {
    state: 'approved',
    expires: new Date(now + 300000),
    seen: new Date(now - 5000),
    device: 'tower',
    revision: 'v1',
    head: 'commit',
    id: 'job',
  };
  const request = { device: 'tower', revision: 'v1', head: 'commit', id: 'job' };
  assert.equal(claimable(row, request, now), true);
  for (const key of Object.keys(request)) assert.equal(claimable(row, { ...request, [key]: 'changed' }, now), false);
  for (const state of ['ready', 'off', 'claimed', 'passed', 'failed', 'expired'])
    assert.equal(claimable({ ...row, state }, request, now), false);
  assert.equal(claimable(row, request, now + 300000), false);
  assert.equal(claimable(row, request, now + 120000), false);
});
