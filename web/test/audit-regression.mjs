// Admin audit regressions on a disposable Mission.
// Flow: retain history, race two updates, then check the summary and nonmember roles.
// Works with: web.test.mjs and the local PostgreSQL test database.
import assert from 'node:assert/strict';
import * as work from '../server/lib/work.mjs';
import * as auth from '../server/lib/auth.mjs';
import * as stories from '../server/lib/stories.mjs';
import * as missions from '../server/lib/missions.mjs';
// A full pair window must not block a valid session from another source.
export async function separateSources(vaults, code) {
  const attempt = (ip, credentials = {}) => auth.signIn({ vaults }, { name: 'sam', ...credentials }, ip);
  for (let i = 0; i < 5; i++) await assert.rejects(attempt('192.0.2.1'), { status: 401 });
  await assert.rejects(attempt('192.0.2.1'), { status: 429 });
  const ok = await attempt('192.0.2.2', { pass: 'another long passphrase', code: code() });
  assert.equal(ok.s.role, 'power');
  await auth.signOut(ok.sid);
}

// Retain the previous version and reject a stale first save.
export async function briefHistory(lee, pat, vic, apollo) {
  let br = await lee.val('web_brief_save', {
    mission: apollo,
    body: 'Apollo is a sign-in service.\nFor small teams.',
    note: 'first',
  });
  assert.equal(br.current.body, 'Apollo is a sign-in service.\nFor small teams.');
  const saves = await Promise.all(
    Array.from({ length: 4 }, () => lee.inv('web_brief_save', { mission: apollo, body: 'Stale draft', base: null })),
  );
  assert.deepEqual(
    saves.map((x) => x.status),
    [409, 409, 409, 409],
  );
  br = await pat.val('web_brief_suggest', {
    mission: apollo,
    body: 'Apollo is a sign-in service with passkeys.',
    note: 'passkeys',
  });
  assert.equal(br.suggestions.length, 1);
  assert.equal(br.edit, false);
  br = await lee.val('web_brief_answer', { id: br.suggestions[0].id, accept: true, base: br.current.id });
  assert.equal(br.current.body, 'Apollo is a sign-in service with passkeys.');
  assert.equal(br.versions.length, 2, 'the old version is kept');
  assert.equal(
    (await vic.val('web_brief_version', { id: br.versions[1].id })).body,
    'Apollo is a sign-in service.\nFor small teams.',
  );
  return br;
}
// A concurrent writer must see a conflict. A client sees only the count summary.
export async function concurrentWrites({ lee, pat, apollo, db, br, ids }) {
  const writes = await Promise.all(
    Array.from({ length: 4 }, (_, i) =>
      lee.inv('web_brief_save', { mission: apollo, base: br.current.id, body: 'Draft ' + i }),
    ),
  );
  assert.deepEqual(writes.map((x) => x.status).sort(), [200, 409, 409, 409]);
  await Promise.all(
    Array.from({ length: 4 }, (_, i) =>
      pat.val('web_story_make', { mission: apollo, title: 'Parallel ' + i, i_want: 'Try ' + i }),
    ),
  );
  assert.equal(
    (
      await db.query(
        "SELECT COUNT(DISTINCT rank)::int AS n FROM stories WHERE mission=$1 AND title LIKE 'Parallel %'",
        [apollo],
      )
    ).rows[0].n,
    4,
  );
  const customer = { id: ids.vic, role: 'client' };
  const summary = (await missions.list(customer)).missions.find((m) => m.id === apollo);
  assert.deepEqual(summary.people, []);
  assert.deepEqual(summary.devices, []);
  assert.equal(summary.repo, '');
  const requirements = await stories.view(customer, { mission: apollo });
  assert.deepEqual(requirements.team, []);
  assert.ok(requirements.stories.length > 0);
  for (const story of requirements.stories) {
    assert.equal(story.owner, null);
    assert.equal(story.owner_name, '');
    assert.deepEqual(story.links, []);
  }
  const report = (await work.report(customer)).missions.find((m) => m.id === apollo);
  assert.deepEqual(report.items, []);
  assert.ok(report.counts);
  await assert.rejects(work.board(customer, { mission: apollo }), { status: 403 });
  const admin = { id: '00000000000000000000000000000000', role: 'admin' };
  assert.equal((await work.board(admin, { mission: apollo })).edit, false);
  await assert.rejects(work.make(admin, { mission: apollo, title: 'Unassigned' }), { status: 403 });
}
