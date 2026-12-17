// chat.test.mjs - the team chat guardrails on their own: everyday team talk passes, and code, keys, passwords and
// personal data are refused with a plain reason that never repeats what was found.
// Flow: node --test feeds check() lines -> null (may be saved) or a reason.
// Works with: web/server/lib/chatguard.mjs, web/test/web.test.mjs (the whole chat end to end).
import test from 'node:test';
import assert from 'node:assert/strict';
import { check, MAX } from '../server/lib/chatguard.mjs';

test('everyday team talk passes', () => {
  for (const t of [
    'Morning! The login page is ready for testing.',
    'Can you look at PR 42 before 3 PM? It fixes the menu.',
    'Build 1.5.0 is green on a test PC; deploying after lunch.',
    'Meeting moved to Tuesday.\nBring the sprint notes.',
    'We have 12 tickets left and 3 days.',
    'Use the Deploy button, then press Update on each PC.',
  ])
    assert.equal(check(t), null, t);
});

test('code, keys, passwords and personal data are refused, never echoed', () => {
  const cases = [
    ['', /Type a message/],
    ['x'.repeat(MAX + 1), /under 2000/],
    ['bell \u0007 here', /characters/],
    ['```js\nlet a = 1\n```', /code/],
    ['function go() {\n  return 1;\n}', /code/],
    ['-----BEGIN PRIVATE KEY-----\nabc', /key/],
    ['token sk-' + 'a'.repeat(40), /key/],
    ['password=hunter2hunter2', /password/],
    ['SSN 078-05-1120', /Social Security/],
    ['card 4111111111111111', /card/],
    ['IBAN GB82WEST12345698765432', /bank/],
    ['write to jo@example.org', /email/],
    ['call (555) 867-5309', /phone/],
  ];
  for (const [t, why] of cases) {
    const r = check(t);
    assert.ok(r, 'refused: ' + t.slice(0, 30));
    assert.match(r, why, t.slice(0, 30));
    for (const bit of ['078-05-1120', '4111111111111111', 'hunter2', 'jo@example.org', 'sk-aaaa'])
      assert.ok(!r.includes(bit), 'no echo of ' + bit);
  }
});

test("the desktop's own key scanner is asked too", () => {
  assert.match(
    check('plain words', () => ['GitHub token']),
    /GitHub token/,
  );
  assert.equal(
    check('plain words', () => []),
    null,
  );
});
