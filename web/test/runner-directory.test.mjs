// Runner Directory checks. Separate private and shared stations on the same Mission.
// Flow: build the signed packet projection and verify runner and receipt isolation.
// Works with: server/lib/rhe.mjs and the Runner Pack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runnerDirectory } from '../server/lib/rhe.mjs';

// Unrelated devices, old reports and other owners cannot authorize a job.
test('directory limits visibility and lease selection to authorized PCs', () => {
  const pc = { id: 'pc', account: 'a', name: 'one', info: { selected: 'station', head: 'one' } };
  const other = { id: 'other', account: 'b', name: 'two', info: { selected: 'station', head: 'two' } };
  const station = {
    id: 'station',
    account: 'a',
    name: 'test',
    fresh: true,
    info: { pack: true, runner: 'running' },
    rollout: {},
  };
  const view = (id) => runnerDirectory([pc, other, station], id, 'repo');
  assert.deepEqual(view('other').runners, []);
  assert.deepEqual(
    view('station').receipts.map((r) => r.id),
    ['pc'],
  );
  assert.equal(view('pc').runners[0].shared, false);
  assert.deepEqual(view('missing').runners, []);
  station.rollout.runnerShare = 'repo';
  assert.equal(view('other').runners[0].shared, true);
  assert.deepEqual(
    view('station').receipts.map((r) => r.id),
    ['pc', 'other'],
  );
  assert.equal(JSON.stringify(view('other')).includes('account'), false);
  station.fresh = false;
  assert.equal(view('pc').runners[0].state, 'offline');
  station.rollout.runnerShare = 'another';
  assert.deepEqual(view('other').runners, []);
});
