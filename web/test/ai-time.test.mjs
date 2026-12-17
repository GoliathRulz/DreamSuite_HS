// Session timing for connection events with one-second precision.
// Flow: use the dashboard query's tie order and check elapsed time and close counts.
// Works with: server/lib/ai.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sessions } from '../server/lib/ai.mjs';

test('an instant client close does not run until the next PC sync', () => {
  const rows = [
    { t: 2, event: 'closed' },
    { t: 2, event: 'connected' },
  ];
  const quick = sessions(rows, 0, 3600);
  assert.deepEqual([quick.starts, quick.closed, quick.seconds, quick.drops], [1, 1, 0, 0]);
  const switched = sessions([{ t: 1, event: 'connected' }, ...rows], 0, 3600);
  assert.deepEqual([switched.starts, switched.closed, switched.seconds], [2, 1, 3599]);
});
