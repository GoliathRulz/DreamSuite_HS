// Fixed catalog and device inventory contract.
// Flow: reject unrelated packages, downgrades and counterfeit success before dispatch.
// Works with: server/lib/toolsets.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalog, selection, results, planState, legacyVersion } from '../server/lib/toolsets.mjs';
test('remote installs accept only reviewed versions, never shell text or unknown ids', () => {
  assert.equal(catalog.filter((x) => !x.client).length, 5);
  const item = catalog[0];
  const key = item.id + '@' + item.version;
  assert.deepEqual(selection([key]), [key]);
  for (const list of [[], [key, key], [key + ' --force'], ['random'], [item.id + '@0.0.1']])
    assert.throws(() => selection(list));
  assert.equal(results([{ id: item.id, version: '0.0.1', state: 'verified' }])[0].state, 'different');
  assert.equal(results([{ id: item.id, version: item.version, state: 'verified' }])[0].state, 'verified');
  assert.equal(results([{ id: 'arbitrary', version: item.version, state: 'verified' }]).length, 0);
});

test('governance distinguishes late receipts, queued expiry and confirmed results', () => {
  const plan = { until: 100, state: 'started' };
  assert.equal(planState(plan, 99), 'started');
  assert.equal(planState(plan, 100), 'unconfirmed');
  assert.equal(planState({ ...plan, state: 'queued' }, 100), 'expired');
  assert.equal(planState({ ...plan, state: 'verified' }, 101), 'verified');
});

test('legacy Gemini inventory is version-only and cannot authorize an install', () => {
  assert.equal(legacyVersion('0.44.1'), '0.44.1');
  for (const item of ['0.1.2/path', '1', null, ['1.2.3'], '1.2.3' + '0'.repeat(40)])
    assert.equal(legacyVersion(item), '');
  assert.throws(() => selection(['@google/gemini-cli@0.44.1']));
});
