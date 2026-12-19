// Contracts on a paired PC, reviewed by its Admin account.
// Flow: queue, challenge, decide, retry and acknowledge the exact revision.
// Works with: web.test.mjs and contracts.mjs.
import assert from 'node:assert/strict';

// Exercise real signatures, database transactions and the authenticator.
export async function exerciseContracts({ inv, tower, phone, en, totp }) {
  await (await import('./remote-case.mjs')).remoteCase({ tower, inv, en, totp });
  const id = 'e'.repeat(64);
  const revision = 'a'.repeat(64);
  const work = {
    mission: 'Example',
    contract: 'c123456789abc',
    title: 'Test',
    need: 'Confirm',
    scope: 'Demo',
    done: 'Ready',
    checks: 'Keyboard',
    waits_on: '',
  };
  const send = (d = tower, patch = {}) => d.call('/api/link/contracts', { id, revision, work, ...patch });
  const decide = (patch = {}) => inv('web_contracts', { action: 'approve', id, revision, ...patch });
  assert.equal((await send()).json.state, 'waiting');
  assert.equal((await decide({ action: 'approve-check' })).status, 409);
  const head = 'd'.repeat(40);
  const second = { id: '9'.repeat(64), work: { ...work, head } };
  assert.equal((await send(tower, second)).json.state, 'waiting');
  assert.equal((await decide({ id: second.id, action: 'approve-check', head: 'c'.repeat(40) })).status, 409);
  await new Promise((r) => setTimeout(r, 30250 - (Date.now() % 30000)));
  assert.equal((await decide({ id: second.id, action: 'approve-check', head, code: totp(en.secret, 1) })).status, 200);
  assert.equal((await send(tower, second)).json.report, true);
  assert.equal((await send(tower, { ...second, receipt: 'applied', result: 'passed' })).json.state, 'applied');
  assert.equal((await send(tower, second)).json.report, false);
  assert.equal((await send(tower, { work: { ...work, scope: 'Changed' } })).status, 409);
  assert.ok([403, 409].includes((await send(phone)).status));
  assert.equal((await send(tower, { receipt: 'applied' })).status, 409);
  assert.equal((await decide({ revision: 'b'.repeat(64) })).status, 409);
  assert.ok((await decide()).status >= 400);
  const rows = (await inv('web_contracts', {})).json.value;
  assert.deepEqual(rows.find((r) => r.id === id).work, work);
  await new Promise((r) => setTimeout(r, 30250 - (Date.now() % 30000)));
  assert.equal((await decide({ code: totp(en.secret, 1) })).status, 200);
  assert.equal((await decide()).status, 409);
  assert.equal((await send()).json.state, 'approved');
  assert.equal((await send()).json.state, 'approved');
  assert.equal((await send(tower, { receipt: 'applied' })).json.state, 'applied');
  assert.equal((await send()).json.state, 'applied');
  assert.equal((await send(tower, { id: 'f'.repeat(64) })).json.state, 'waiting');
  assert.equal((await send(tower, { id: 'f'.repeat(64), receipt: 'stale' })).json.state, 'stale');
}
