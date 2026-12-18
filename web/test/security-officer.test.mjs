// Protected reports use narrow fields, bounded time and explicit confirmation.
// Flow: prove secrets and device details cannot pass into the export.
// Works with: security-officer.mjs and the officer panel.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scope, project } from '../server/lib/security-officer.mjs';
test('investigations require bounded filters and an explicit export warning', () => {
  const request = { days: 7, user: 'example', package: 'OpenAI.Codex', action: 'export' };
  assert.throws(() => scope(request));
  assert.throws(() => scope({ ...request, ack: true, days: 999 }));
  assert.throws(() => scope({ ...request, ack: true, user: '%' }));
  assert.throws(() => scope({ ...request, ack: true, package: 'unknown' }));
  assert.equal(scope({ ...request, ack: true }).days, 7);
});
test('export includes the device owner and requester but no free text, raw IDs, addresses or secrets', () => {
  const row = project({
    at: new Date(0),
    owner: 'alice',
    actor: 'bob',
    event: 'queued',
    package: 'OpenAI.Codex',
    version: '1.0.0',
    device: 'raw-id',
    ip: '192.0.2.8',
    hook: 'private-token',
    details: 'notes',
  });
  assert.deepEqual(Object.keys(row).sort(), ['actor', 'at', 'deviceRef', 'event', 'owner', 'package', 'version']);
  assert.equal(row.owner, 'alice');
  assert.equal(row.actor, 'bob');
  assert.doesNotMatch(JSON.stringify(row), /192\.0|raw-id|private-token|notes/);
});
