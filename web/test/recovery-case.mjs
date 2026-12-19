// Verify account recovery against two independent browsers.
// Flow: create codes, sign in elsewhere, contain, verify both cookies.
// Works with: web.test.mjs and recovery.mjs.
import assert from 'node:assert/strict';
// Keep the trusted session while removing the lost browser.
export async function recoveryCase(sam, re, browser, nextWindow, totp) {
  const nr = await sam.inv('web_recovery_new', { code: totp(re.secret, 1) });
  assert.equal(nr.json.value.recovery.length, 10);
  await nextWindow();
  await nextWindow();
  const lost = browser();
  assert.equal(
    (await lost.call('/api/signin', { name: 'sam', pass: 'a brand new passphrase', code: totp(re.secret, 0) })).status,
    200,
  );
  assert.equal((await lost.state()).signedIn, true);
  const secured = await sam.inv('web_lost_phone', { confirm: true, code: totp(re.secret, 1) });
  assert.equal(secured.status, 200, JSON.stringify(secured.json));
  assert.equal(secured.json.value.sessions, 1);
  assert.equal((await lost.state()).signedIn, false);
  assert.equal((await sam.state()).signedIn, true);
  await nextWindow();
  assert.equal((await sam.inv('web_signout_all')).status, 200);
  assert.equal((await sam.state()).signedIn, false);
  return nr;
}
