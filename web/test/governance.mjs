// Check rule proposals and technology holds against the live test database.
// Flow: use three different accounts and an isolated Mission.
// Works with: web.test.mjs and lib/rhe.mjs.
import assert from 'node:assert/strict';

// Check independent management approval and Mission scoping.
export async function governance({ own, pat, vic, apollo, en, totp }) {
  assert.equal((await own.val('web_intake', {})).enabled, false);
  assert.equal((await vic.inv('web_intake', {})).status, 403);
  assert.equal((await pat.inv('web_intake', { action: 'enable' })).status, 403);
  assert.ok((await own.inv('web_intake', { action: 'enable', expected: false, code: 'invalid' })).status >= 400);
  assert.equal((await own.val('web_intake', {})).enabled, false);
  const proposal = {
    scope: 'core',
    rule: 'ACCESS01',
    body: 'Keep every action keyboard accessible.',
    failure: 'Keyboard focus was lost in two projects.',
    test: 'keyboard regression',
    result: 'Passed after restoring focus.',
    reason: 'Critical for all users across projects.',
  };
  assert.equal((await vic.inv('web_rhe_propose', proposal)).status, 403);
  assert.equal((await pat.inv('web_rhe_propose', { ...proposal, scope: apollo })).status, 403);
  const pending = await pat.val('web_rhe_propose', proposal);
  assert.equal(pending.current.length, 0);
  const decision = {
    id: pending.history[0].id,
    approve: true,
    verified: true,
    reason: 'Verified the failing and passing tests.',
  };
  assert.equal((await pat.inv('web_rhe_decide', decision)).status, 403);
  assert.equal((await own.inv('web_rhe_decide', { ...decision, verified: false })).status, 400);
  await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
  const published = await own.val('web_rhe_decide', { ...decision, code: totp(en.secret, 1) });
  assert.equal(published.current[0].body, proposal.body);
  assert.equal((await own.inv('web_rhe_decide', decision)).status, 409);
  assert.equal((await own.val('web_rhe_view', { scope: apollo })).current[0].rule, 'ACCESS01');

  const trial = {
    scope: apollo,
    name: 'Example store 3',
    component: 'save game',
    reason: 'Test recovery after network loss.',
  };
  const result = await own.val('web_technology', trial);
  assert.equal(result.tech[0].state, 'review');
  assert.equal((await own.inv('web_work_make', { mission: apollo, title: 'Held trial', stage: 'prod' })).status, 409);
  const publish = { ...trial, id: result.tech[0].id, state: 'approved', previous: 'review' };
  assert.equal((await pat.inv('web_technology', publish)).status, 403);
  await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
  const final = await own.val('web_technology', { ...publish, code: totp(en.secret, 1) });
  assert.equal(final.tech[0].state, 'approved');
  assert.equal((await own.inv('web_technology', publish)).status, 409);
}
