// Check rule proposals and technology holds against the live test database.
// Flow: use three different accounts and an isolated Mission.
// Works with: web.test.mjs and lib/rhe.mjs.
import assert from 'node:assert/strict';

// Check independent management approval and Mission scoping.
export async function governance({ own, pat, vic, apollo, en, totp }) {
  const completed = await vic.val('web_learning', { action: 'save', code: 'DU1-20-0-6-1' });
  assert.ok(completed.some((item) => item.course === 20 && item.done));
  await vic.val('web_learning', { action: 'forget', code: 'DU1-20-0-0-0' });
  assert.equal((await vic.val('web_learning', { action: 'captions', value: 'off' })).captions, 'off');
  assert.equal((await own.val('web_learning', { action: 'profile' })).captions, 'default');
  assert.equal((await own.inv('web_learning', { action: 'captions', value: 'ja', account: 'vic' })).status, 400);
  assert.equal((await vic.val('web_learning', { action: 'profile' })).captions, 'off');
  assert.equal((await vic.val('web_learning', { action: 'captions', value: 'default' })).captions, 'default');
  const saved = await vic.val('web_learning', { action: 'save', code: 'DU1-18-0-3-0' });
  assert.deepEqual(saved, [{ course: 18, lesson: 0, step: 3, done: false }]);
  assert.deepEqual(await own.val('web_learning', {}), []);
  assert.equal((await own.inv('web_learning', { account: 'vic' })).status, 400);
  await own.val('web_learning', { action: 'forget', code: 'DU1-18-0-0-0' });
  assert.deepEqual(await vic.val('web_learning', {}), saved);
  await vic.val('web_learning', { action: 'save', code: 'DU1-18-0-6-1' });
  assert.equal((await vic.val('web_learning', { action: 'save', code: 'DU1-18-0-0-0' }))[0].done, true);
  assert.deepEqual(await vic.val('web_learning', { action: 'forget', code: 'DU1-18-0-0-0' }), []);
  assert.equal((await own.val('web_intake', {})).enabled, false);
  assert.equal((await vic.inv('web_intake', {})).status, 403);
  assert.equal((await vic.inv('web_intake', { action: 'count' })).status, 403);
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

// Verify separate provider requests when an Admin sets up the project.
export async function makeHosted(admin) {
  const ms = await admin.val('web_mission_make', {
    name: 'Apollo',
    repo: 'https://github.com/example/apollo',
    devHost: 'azure',
    prodHost: 'render',
  });
  const apollo = ms.missions[0].id;
  const hosts = (await admin.val('web_rhe_view', { scope: apollo })).tech;
  assert.deepEqual(
    hosts.map((t) => [t.name, t.component, t.state]),
    [
      ['server dev/test', 'azure', 'review'],
      ['server prod', 'render', 'review'],
    ],
  );
  assert.equal(
    (
      await admin.inv('web_technology', {
        scope: apollo,
        name: 'server prod',
        component: 'https://example.org',
        reason: 'Invalid hosting option',
      })
    ).status,
    400,
  );
  return ms;
}

// Check automatic requests on an assigned PC without provisioning a real server.
export async function syncHosting(own, scope, tower, en, totp, pat) {
  const { repositoryKey } = await import('../server/lib/rhe.mjs');
  const { adminVersion } = await import('../server/lib/link.mjs');
  const repo = 'https://github.com/example/apollo';
  await own.val('web_mission_set', { id: scope, repo });
  const latest = async () =>
    (await own.val('web_rhe_view', { scope })).tech.filter((t) => t.name.startsWith('server '));
  const send = async (repoKey, prodHost) => {
    const r = await tower.call('/api/link/sync', {
      info: { app: adminVersion(), mission: 'Apollo' },
      revisionReport: { repoKey },
      hosting: { devHost: 'aws', prodHost },
    });
    assert.equal(r.status, 200, JSON.stringify(r.json));
  };
  await send(repositoryKey(repo), 'azure');
  assert.deepEqual(await latest(), [], 'A legacy signature cannot request hosting.');
  tower.pq = tower.own;
  await send(repositoryKey('example/wrong'), 'azure');
  assert.deepEqual(await latest(), []);
  await send(repositoryKey(repo), 'azure');
  const requests = await latest();
  assert.deepEqual(
    requests.map((t) => [t.name, t.component, t.state]),
    [
      ['server dev/test', 'aws', 'review'],
      ['server prod', 'azure', 'review'],
    ],
  );
  await send(repositoryKey(repo), 'render');
  assert.deepEqual(await latest(), requests);
  await own.val('web_mission_set', { id: scope, repo: 'https://github.com/example/changed' });
  assert.notEqual((await latest())[1].id, requests[1].id);
  const memory = {
    on: true,
    held: false,
    share: 0.87,
    lines: [80, 85, 90, 95],
    request: { id: 'b'.repeat(32), lines: [70, 80, 85, 90] },
  };
  const report = await tower.call('/api/link/sync', { info: { app: adminVersion(), mission: 'Apollo' }, memory });
  assert.equal(report.status, 200);
  assert.deepEqual(report.json.memory.lines, memory.lines);
  assert.equal(report.json.memory.pending, true);
  assert.equal((await pat.inv('web_oversight', {})).status, 403);
  const aggregate = await own.val('web_oversight', {});
  assert.deepEqual(Object.keys(aggregate), ['counts']);
  assert.ok(aggregate.counts.decisions >= 1);
  assert.equal((await own.inv('web_oversight', { action: 'unlock', code: 'bad' })).status, 400);
  await new Promise((r) => setTimeout(r, 30000 - (Date.now() % 30000) + 250));
  const board = await own.val('web_oversight', { action: 'unlock', code: totp(en.secret, 1) });
  const pc = board.devices.find((d) => d.id === tower.id);
  assert.equal(pc.guard.report.share, 87);
  assert.equal(pc.guard.pending.id, memory.request.id);
  assert.equal(Object.hasOwn(pc, 'ip'), false);
  assert.equal(
    (await own.inv('web_oversight', { action: 'approve', device: tower.id, id: memory.request.id })).status,
    403,
  );
  assert.equal((await own.inv('web_oversight', { action: 'approve', device: tower.id, id: 'stale' })).status, 409);
  assert.deepEqual(Object.keys(await own.val('web_oversight', {})), ['counts']);
}

// Verify designation, fresh step-up and immediate revocation with synthetic private course data.
export async function securityCases(own, ad, en, totp, id, dir) {
  const { writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  writeFileSync(
    join(dir, 'officer-course.json'),
    JSON.stringify([['Practice', 'Synthetic text', 'Question', ['A', 'B'], 0, 'Test answer']]),
  );
  const invoke = (person, args) => person.inv('web_officer', args);
  const wait = async () => new Promise((r) => setTimeout(r, 30000 - (Date.now() % 30000) + 300));
  assert.equal((await own.val('web_officer', {})).officer, false);
  assert.equal((await invoke(ad.b, { action: 'directory' })).status, 403);
  assert.equal((await invoke(ad.b, { action: 'course' })).status, 403);
  assert.equal((await invoke(ad.b, { action: 'export', days: 1, ack: true, user: 'ada' })).status, 403);
  await wait();
  await own.val('web_officer', { action: 'designate', grant: true, id, code: totp(en.secret, 1) });
  assert.equal((await ad.b.val('web_officer', {})).officer, true);
  assert.equal((await invoke(ad.b, { action: 'export', days: 1, user: 'ada' })).status, 400);
  const lesson = await ad.b.val('web_officer', { action: 'course', code: totp(ad.secret, 1) });
  assert.equal(lesson.course[0][1], 'Synthetic text');
  await wait();
  await ad.b.val('web_officer', { action: 'export', days: 1, user: 'ada', ack: true, code: totp(ad.secret, 1) });
  assert.ok((await own.val('web_audit')).some((r) => r.what === 'officer package export'));
  await own.val('web_officer', { action: 'designate', grant: false, id, code: totp(en.secret, 1) });
  assert.equal((await invoke(ad.b, { action: 'course' })).status, 403);
  assert.equal((await invoke(ad.b, { action: 'view', days: 1 })).status, 403);
}

// Repeated reads must not create new database row versions.
export async function stableReads(db, pat, apolloChat) {
  const marks = async () => (await db.query('SELECT xmin::text FROM chat_reads ORDER BY chat, account')).rows;
  const beforePoll = await marks();
  assert.ok(beforePoll.length);
  await pat.val('web_chat_open', { chat: apolloChat.id });
  assert.deepEqual(await marks(), beforePoll, 'unchanged polls do not rewrite read markers');
}
