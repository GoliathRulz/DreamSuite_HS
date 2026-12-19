// Exercise the private signed device, owner review and locked-client receipt path.
// Flow: prepare two different orders, revoke one and consume the second exactly once.
// Works with: contracts.mjs and web.test.mjs synthetic enrollment.
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
// Wait for a fresh authenticator step per decision.
async function fresh(en, totp) {
  await new Promise((r) => setTimeout(r, 30250 - (Date.now() % 30000)));
  return totp(en.secret, 1);
}
// Check the server gates and per-device statuses.
export async function remoteCase({ tower, inv, en, totp }) {
  for (const cancel of [true, false]) {
    const token = randomBytes(32).toString('hex');
    const proof = createHash('sha256').update(token).digest('hex');
    const id = randomBytes(32).toString('hex');
    const order = { device: tower.id, id, revision: 'c'.repeat(64), head: '1'.repeat(40) };
    const contact = (action) =>
      import('../server/lib/remote-work.mjs').then((m) => m.contact({ ...order, action, token }));
    const request = { ...order, mission: 'Game', title: 'Test the level', proof };
    assert.equal((await tower.call('/api/link/work-offer', request)).status, 200);
    assert.equal((await contact('poll')).state, 'ready');
    const decide = (patch) => inv('web_remote_work', { ...order, action: 'authorize', ...patch });
    assert.equal((await decide({ device: 'wrong' })).status, 409);
    assert.ok((await decide({})).status >= 400);
    const allowed = await decide({ code: await fresh(en, totp) });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.json.value.devices.find((d) => d.id === tower.id).remote.state, 'approved');
    if (cancel) {
      assert.equal((await decide({ action: 'off', code: await fresh(en, totp) })).status, 200);
      assert.equal((await contact('poll')).state, 'off');
      await assert.rejects(contact('claim'));
      continue;
    }
    const claims = await Promise.allSettled([contact('claim'), contact('claim')]);
    assert.equal(claims.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal((await contact('passed')).state, 'passed');
    await assert.rejects(contact('claim'));
  }
}
