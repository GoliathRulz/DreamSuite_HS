// Remote Mission requests on two temporary devices with real signatures and synthetic data.
// Flow: off, enable, request, verify binding, approve, collect once and disable.
// Works with: web.test.mjs and server/lib/intake.mjs.
import assert from 'node:assert/strict';

// Use isolated authenticator periods so a prior test cannot authorize this decision.
export async function exerciseIntake({ inv, tower, phone, en, totp, admin }) {
  const id = '1'.repeat(64);
  const plan = {
    name: 'Stock sample',
    kind: 'blank',
    purpose: 'Check keyboard access',
    stage: 'internal prototype',
    client: 'Operations',
    customer: 'Warehouse staff',
    uat: '',
  };
  const send = (d = tower, p = plan, n = id) => d.call('/api/link/intake', { id: n, agent: 'codex', plan: p });
  const decide = async (action, params) => {
    await new Promise((r) => setTimeout(r, 30000 - (Date.now() % 30000) + 250));
    const result = await inv('web_intake', { action, ...params, code: totp(en.secret, 1) });
    assert.equal(result.status, 200, JSON.stringify(result.json));
    return result.json.value;
  };
  assert.equal((await inv('web_intake', {})).json.value.missionLimit, 21);
  assert.equal((await inv('web_intake', { action: 'capacity', limit: 0, expected: 21 })).status, 400);
  assert.equal((await inv('web_intake', { action: 'capacity', limit: 25, expected: 20 })).status, 409);
  assert.ok((await inv('web_intake', { action: 'capacity', limit: 25, expected: 21, code: 'invalid' })).status >= 400);
  const prototypeReport = { id, description: 'Puzzle controls', revision: '' };
  const sync = () => tower.call('/api/link/sync', { prototypeReport, info: { app: '2.0.0' }, wait: false });
  assert.equal((await decide('capacity', { limit: 25, expected: 21 })).missionLimit, 25);
  assert.equal((await sync()).json.missionLimit, 25);
  assert.equal((await decide('capacity', { limit: 21, expected: 25 })).missionLimit, 21);
  assert.equal((await sync()).json.prototypeStatus.state, 'testing');
  prototypeReport.revision = 'b'.repeat(64);
  assert.equal((await sync()).json.prototypeStatus.state, 'requested');
  const [experiment] = (await inv('web_prototypes', {})).json.value;
  assert.equal(experiment.description, prototypeReport.description);
  assert.equal(experiment.device, undefined);
  assert.equal(
    (await inv('web_prototypes', { action: 'approve', num: experiment.num, revision: experiment.revision })).status,
    409,
  );
  assert.notEqual(
    (
      await inv('web_prototypes', {
        action: 'architecture',
        num: experiment.num,
        revision: experiment.revision,
        code: '',
      })
    ).status,
    200,
  );
  assert.equal((await send()).json.state, 'disabled');
  assert.equal((await decide('enable', { expected: false })).enabled, true);
  assert.equal((await send(tower, { ...plan, code: '123456' })).status, 400);
  assert.equal((await send()).json.state, 'waiting');
  assert.equal((await send()).json.state, 'waiting');
  assert.equal((await admin.query("SELECT id FROM bells WHERE kind='mission'")).rows.length, 1);
  assert.equal(
    (await admin.query("SELECT link FROM bells WHERE kind='mission'")).rows[0].link,
    '/web/missions.html#intake-panel',
  );
  assert.deepEqual((await inv('web_intake', { action: 'count' })).json.value, { waiting: 1 });
  const view = (await inv('web_intake')).json.value;
  assert.deepEqual(view.requests[0].plan, plan);
  const stored = (await admin.query('SELECT plan FROM intake_requests WHERE id=$1', [id])).rows[0].plan;
  assert.ok(Buffer.isBuffer(stored) && !stored.includes('Warehouse staff'));
  assert.equal((await inv('web_intake', { action: 'approve', id, code: 'bad' })).status, 400);
  assert.equal((await send()).json.state, 'waiting');
  await decide('approve', { id });
  assert.deepEqual((await inv('web_intake', { action: 'count' })).json.value, { waiting: 0 });
  assert.equal((await send(phone)).status, 409);
  assert.equal((await send(tower, { ...plan, name: 'Other' })).status, 409);
  assert.deepEqual((await send()).json, { state: 'authorized', id });
  assert.equal((await send()).json.state, 'collected');
  const next = '2'.repeat(64);
  assert.equal((await send(tower, plan, next)).json.state, 'waiting');
  await admin.query("UPDATE intake_requests SET expires=now()-interval '1 minute' WHERE id=$1", [next]);
  assert.equal((await send(tower, plan, next)).json.state, 'expired');
  const last = '3'.repeat(64);
  assert.equal((await send(tower, plan, last)).json.state, 'waiting');
  assert.equal((await decide('disable', { expected: true })).enabled, false);
  assert.equal((await send(tower, plan, last)).json.state, 'disabled');
  assert.equal((await admin.query('SELECT state FROM intake_requests WHERE id=$1', [last])).rows[0].state, 'cancelled');
}
