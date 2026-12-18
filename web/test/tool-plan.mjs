// Isolated signed devices and synthetic 2FA, with no installation on the host.
// Flow: consent, review, cancel, authorize again, collect, verify and revoke.
// Works with: web.test.mjs, link.mjs and toolsets.mjs.
import assert from 'node:assert/strict';

// Use real authenticator periods and a second device that must never see the first one's plan.
export async function exerciseTools({ tower, phone, inv, en, totp, version }) {
  const device = tower.id;
  for (const d of [tower, phone])
    assert.equal((await d.call('/api/link/sync', { info: { app: version } })).status, 200);
  const consent = 'a'.repeat(32);
  const send = (d = tower, args = {}) => d.call('/api/link/tools', { consent, ready: true, ...args });
  const view = async () => {
    const r = await inv('web_toolsets', {});
    assert.equal(r.status, 200);
    return r.json.value;
  };
  const { catalog } = await view();
  const ids = [catalog[0].id + '@' + catalog[0].version];
  const issue = (action, params = {}) => inv('web_toolsets', { device, action, ids, ...params });
  const approve = async (action, params = {}) => {
    await new Promise((r) => setTimeout(r, 30000 - (Date.now() % 30000) + 250));
    const response = await issue(action, { ...params, code: totp(en.secret, 1) });
    assert.equal(response.status, 200, JSON.stringify(response.json));
    return response.json.value.devices.find((d) => d.id === device).job;
  };
  assert.equal((await issue('queue')).status, 409);
  assert.equal((await send()).status, 200);
  assert.equal((await issue('queue', { ids: ['not-approved'] })).status, 400);
  assert.equal((await issue('queue', { code: 'bad' })).status, 400);
  const cancelled = await approve('queue');
  assert.equal((await send(tower, { ready: false })).json.job, null);
  assert.equal((await approve('cancel', { job: cancelled.id })).state, 'cancelled');
  assert.equal((await send()).json.job, null);
  const next = await approve('queue');
  assert.equal((await send(phone)).json.job, null);
  assert.deepEqual((await send()).json.job, { id: next.id, ids });
  assert.equal((await send()).json.job, null);
  const rows = catalog.map((t) => ({ id: t.id, version: t.version, state: 'verified' }));
  assert.equal((await send(tower, { report: { rows, job: cancelled.id } })).status, 409);
  assert.equal((await send(tower, { report: { rows, job: next.id } })).status, 200);
  const done = (await view()).devices.find((d) => d.id === device);
  assert.equal(done.job.state, 'verified');
  assert.equal(done.rows.length, catalog.length);
  await new Promise((r) => setTimeout(r, 30000 - (Date.now() % 30000) + 250));
  const trace = await inv('web_officer', { action: 'view', days: 1, package: catalog[0].id, code: totp(en.secret, 1) });
  assert.equal(trace.status, 200, JSON.stringify(trace.json));
  const history = trace.json.value.rows;
  assert.ok(history.some((row) => row.event === 'receipt verified' && row.actor && row.owner));
  assert.ok(history.every((row) => row.package === catalog[0].id && row.deviceRef !== device));
  assert.equal(JSON.stringify(history).includes(consent), false);
  assert.equal(JSON.stringify(done).includes(consent), false);
  assert.equal((await send(tower, { consent: '' })).status, 200);
  assert.equal((await issue('queue')).status, 409);
}
