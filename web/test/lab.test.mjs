// Test Lab checks for build isolation and private single-use launches.
// Flow: load a fake build and exercise its gate without real accounts.
// Works with: server/lib/lab.mjs and the Admin integration suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from '../server/lib/lab.mjs';

test('Test Lab requires a separate HTTPS host, an assigned tester and a live UAT story', async () => {
  const config = { origin: 'https://admin.example.org' };
  const assets = new Map([['/index.html', Buffer.from('game')]]);
  const plan = { origin: 'https://build.example.org', story: 's1', testers: ['p1'], assets };
  for (const origin of [
    config.origin,
    'http://test.example.org',
    'https://admin.example.org:8050',
    'https://build.example.org/path',
  ]) {
    assert.throws(() => createLab(config, [{ ...plan, origin }]));
  }
  let active = true;
  const lab = createLab(config, [plan], async () => active);
  assert.equal(lab.describe({ id: 'p2' }, 's1'), null);
  assert.equal(lab.describe({ id: 'p1' }, 's2'), null);
  const s = { id: 'p1' };
  assert.throws(() => lab.issue(s, 's2'));
  const first = lab.issue(s, 's1');
  const ticket = new URL(first.url).hash.slice(1);
  assert.equal(await lab.claim('unknown.example.org', ticket), null);
  const cookie = await lab.claim('build.example.org', ticket);
  assert.ok(cookie);
  assert.equal(await lab.claim('build.example.org', ticket), null);
  assert.equal(await lab.read('build.example.org', cookie, '/index.html').then((x) => x.toString()), 'game');
  assert.equal(await lab.read('build.example.org', cookie, '/../index.html'), null);
  assert.equal(await lab.read('build.example.org', ticket, '/index.html'), null);
  assert.equal(await lab.read('other.example.org', cookie, '/index.html'), null);
  active = false;
  assert.equal(await lab.read('build.example.org', cookie, '/index.html'), null);
  active = true;
  assert.equal(
    await lab.read('build.example.org', cookie, '/index.html'),
    null,
    'Revoked access requires a new launch',
  );
  active = false;
  assert.equal(await lab.read('build.example.org', cookie, '/index.html'), null);
  assert.equal(await lab.claim('build.example.org', new URL(lab.issue(s, 's1').url).hash.slice(1)), null);
});
