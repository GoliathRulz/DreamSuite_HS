// Check the invitation and story feedback on a running Admin.
// Flow: use the enrolled tester and check revocation on the first new read.
// Works with: web.test.mjs and server/lib/lab.mjs.
import assert from 'node:assert/strict';
// Keep the original acceptance tests on the same story.
export async function labCase(pat, vic, lee, ids, apollo, s1) {
  // UAT: a fail with a note becomes an Inbox bug; release waits until every criterion passes.
  // Bind the test preview to the signed-in tester, current story, invitation and actual bytes.
  const { createLab } = await import('../server/lib/lab.mjs');
  const { session } = await import('../server/lib/auth.mjs');
  const stories = await import('../server/lib/stories.mjs');
  const tester = await session({ idleMs: 60000, maxMs: 3600000 }, pat.cookie.split('=')[1], false);
  const lab = createLab(
    { origin: 'https://admin.example.org' },
    [
      {
        origin: 'https://demo.example.org',
        story: s1.id,
        testers: [ids.pat],
        assets: new Map([['/index.html', Buffer.from('sample')]]),
      },
    ],
    stories.testing,
  );
  const build = (await stories.view(tester, { mission: apollo }, lab)).stories.find((t) => t.id === s1.id).build;
  assert.equal(build.length, 64);
  await assert.rejects(stories.testBuild(lab, tester, { id: s1.id, build: 'old' }, '127.0.0.1'), { status: 403 });
  const preview = await stories.testBuild(lab, tester, { id: s1.id, build }, '127.0.0.1');
  const play = await lab.claim('demo.example.org', new URL(preview.url).hash.slice(1));
  assert.ok(play);
  await stories.testBuild(lab, tester, { id: s1.id, build, feedback: 'Mobile controls are clear.' }, '127.0.0.1');
  assert.ok(JSON.stringify(await vic.val('web_story_get', { id: s1.id })).includes('Mobile controls are clear.'));
  await lee.val('web_team_role', { mission: apollo, account: ids.pat, role: '' });
  assert.equal(await lab.read('demo.example.org', play, '/index.html'), null);
  await lee.val('web_team_role', { mission: apollo, account: ids.pat, role: 'tester' });
}
