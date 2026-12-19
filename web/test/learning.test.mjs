// Student data must be numeric, minimal and independent of role or client-provided identity.
// Flow: parse course bookmarks and reject arbitrary fields or impossible combinations.
// Works with: lib/learning.mjs and governance.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bookmark } from '../server/lib/learning.mjs';
test('only a bounded course position and a completion flag can be saved', () => {
  assert.deepEqual(bookmark({ code: 'DU1-22-0-6-1' }), [22, 0, 6, true]);
  assert.throws(() => bookmark({ code: 'DU1-22-0-5-1' }));
  assert.deepEqual(bookmark({ code: 'DU1-21-0-6-1' }), [21, 0, 6, true]);
  assert.throws(() => bookmark({ code: 'DU1-21-0-5-1' }));
  assert.deepEqual(bookmark({ code: 'DU1-20-0-6-1' }), [20, 0, 6, true]);
  assert.throws(() => bookmark({ code: 'DU1-20-0-5-1' }));
  assert.deepEqual(bookmark({ code: 'DU1-18-0-4-0' }), [18, 0, 4, false]);
  for (const code of [
    'DU1-1-21-0-1',
    'DU1-999-0-0-0',
    'DU1-18-0-8-0',
    'DU1-18-3-3-0',
    'DU1-18-0-3-1',
    'https://example.org',
    'DU1-101-0-0-0\n',
  ])
    assert.throws(() => bookmark({ code }));
  assert.throws(() => bookmark({ code: 'DU1-18-0-6-1', account: 'another' }));
});

test('caption choices exclude identifiers and suggestions use only unstarted courses', async () => {
  const { caption, suggestion } = await import('../server/lib/learning.mjs');
  for (const value of ['off', 'en', 'es', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'default'])
    assert.equal(caption({ action: 'captions', value }), value);
  for (const value of ['EN', 'fr', null, '', true, {}, ['off']])
    assert.throws(() => caption({ action: 'captions', value }));
  assert.throws(() => caption({ action: 'captions', value: 'en', account: 'someone' }));
  assert.equal(suggestion([]), 101);
  assert.equal(suggestion([{ course: 101, done: false }]), 1);
  assert.equal(
    suggestion([101, 201, 202, ...Array.from({ length: 22 }, (_, i) => i + 1)].map((course) => ({ course }))),
    null,
  );
});
