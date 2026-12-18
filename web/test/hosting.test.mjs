// Mission server choices and production guard tests.
// Flow: check defaults, reject invalid targets and require the exact production decision.
// Works with: server/lib/hosting.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { choices, authorized } from '../server/lib/hosting.mjs';
test('Mission hosts default to local and cannot carry a URL or arbitrary target', () => {
  assert.deepEqual(choices({}), []);
  assert.throws(() => choices({ devHost: 'https://example.org' }));
  assert.throws(() => choices({ prodHost: 'AWS' }));
  assert.deepEqual(choices({ devHost: 'aws', prodHost: 'azure' }), [
    ['server dev/test', 'aws'],
    ['server prod', 'azure'],
  ]);
});
test('only a current approval for the exact production provider authorizes dispatch', () => {
  const approved = { name: 'server prod', component: 'aws', state: 'approved' };
  assert.equal(authorized([approved], 'deploy_aws'), true);
  assert.equal(authorized([approved], 'deploy_render'), false);
  assert.equal(authorized([{ ...approved, name: 'server dev/test' }], 'deploy_aws'), false);
  for (const state of ['removed', 'review', 'rejected'])
    assert.equal(authorized([{ ...approved, state }], 'deploy_aws'), false);
  assert.equal(authorized([], 'deploy_aws'), false);
});
