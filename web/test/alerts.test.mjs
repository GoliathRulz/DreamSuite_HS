// Browser push privacy and route boundaries using synthetic subscriptions.
// Flow: validate provider origins and simulate a worker receiving and opening a notice.
// Works with: phone.mjs, alerts-worker.js and start.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { check } from '../server/lib/phone.mjs';
test('notifications accept supported push providers only', () => {
  const sub = { endpoint: 'https://web.push.apple.com/a1_9', keys: { auth: 'a'.repeat(22), p256dh: 'a'.repeat(87) } };
  assert.deepEqual(check(sub), sub);
  for (const endpoint of [
    'https://example.com/a',
    'https://fcm.googleapis.com.example.com/1',
    'http://web.push.apple.com/test',
    'https://web.push.apple.com@invalid.example/a',
  ])
    assert.throws(() => check({ ...sub, endpoint }));
});
test('lock screen has no request details, sign in uses only fixed categories', async () => {
  const events = {};
  let notice, path;
  const self = {
    addEventListener: (type, f) => (events[type] = f),
    registration: {
      showNotification: (title, value) => {
        notice = value;
      },
    },
    clients: {
      openWindow: (url) => {
        path = url;
      },
    },
  };
  vm.runInNewContext(readFileSync(new URL('../public/alerts-worker.js', import.meta.url), 'utf8'), { self });
  for (const kind of ['contracts', 'devices', 'policy', 'https://wrong.example']) {
    events.push({ data: { text: () => kind }, waitUntil: () => {} });
    assert.equal(notice.body, 'Something needs your attention. Open Admin to review.');
    events.notificationclick({ notification: { ...notice, close() {} }, waitUntil: () => {} });
    assert.equal(path, '/web/start.html#alert-' + (kind.startsWith('https') ? 'bell' : kind));
  }
});
