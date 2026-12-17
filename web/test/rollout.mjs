// Managed devices on the isolated Admin with real signatures and test authenticator.
// Flow: exercise consent, device approval, baseline and stale-device refusal before unlinking.
// Works with: web.test.mjs and server/lib/link.mjs.
import assert from 'node:assert/strict';

// Use the signed device fixtures from the existing database session.
export async function exerciseRollout({ tower, laptop, inv, list, origin, totp, en }) {
  // Rollout consent, 2FA, target binding, restricted locked polling and stale versions.
  const token = 'f'.repeat(64);
  const awayHash = (await import('node:crypto')).createHash('sha256').update(token).digest('hex');
  const baseline = '2.28.1/bundled/none';
  const sync = (app) => tower.call('/api/link/sync', { info: { app }, awayHash, shared: baseline });
  const poll = async (key) =>
    (await fetch(origin + '/api/link/away', { method: 'POST', headers: { Authorization: 'Bearer ' + key } })).json();
  const valid = async (stamp) =>
    (
      await fetch(origin + '/api/link/policy', { method: 'POST', headers: { Authorization: 'Bearer ' + stamp } })
    ).json();
  const initial = (await sync('1.12.4')).json;
  assert.equal((await valid(initial.stamp)).valid, true);
  const change = (operation, code, target = list.admin) =>
    inv('web_rollout', { id: tower.id, operation, code, target, reference: laptop.id, baseline });
  assert.equal((await change('approve', '123', list.admin)).status, 400);
  assert.equal((await change('approve', '123', '99.99.99')).status, 409);
  assert.deepEqual(await poll(token), { target: '' });
  await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
  const approval = await change('approve', totp(en.secret, 1));
  assert.equal(approval.status, 200, JSON.stringify(approval.json));
  assert.deepEqual(await poll(token), { target: list.admin });
  assert.deepEqual(await poll('a'.repeat(64)), { target: '' });
  assert.equal((await change('enforce', '123')).status, 409);
  await laptop.call('/api/link/sync', { info: { app: list.admin }, shared: baseline });
  await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
  assert.equal((await change('enforce', totp(en.secret, 1))).status, 200);
  const oldReport = (await sync('1.12.4')).json;
  assert.equal(oldReport.managed, true);
  assert.equal((await valid(initial.stamp)).valid, false);
  assert.equal((await valid(oldReport.stamp)).valid, true);
  assert.equal(oldReport.current, false);
  const device = async () =>
    (await inv('web_inventory')).json.value.people.flatMap((p) => p.devices).find((d) => d.id === tower.id);
  assert.equal((await device()).confirmed, false);
  assert.match(oldReport.revision, /^[a-f0-9]{24}$/);
  assert.equal((await sync(list.admin)).json.current, true);
  assert.equal((await device()).confirmed, false);
  await tower.call('/api/link/sync', { info: { app: list.admin }, shared: baseline, applied: oldReport.revision });
  assert.equal((await device()).confirmed, true);
  assert.equal((await device()).installed, true);
  const own = (await inv('web_devices')).json.value.devices.find((d) => d.id === tower.id);
  for (const field of [
    'policy',
    'confirmed',
    'installed',
    'aligned',
    'shared',
    'adminVersion',
    'away',
    'target',
    'baseline',
  ])
    assert.equal(own[field], (await device())[field], field);
  assert.equal(own.baseline, baseline);
  assert.ok(!JSON.stringify(own).includes(oldReport.stamp));
  await tower.call('/api/link/sync', { info: { app: list.admin } });
  assert.deepEqual(await poll(token), { target: '' });
}
