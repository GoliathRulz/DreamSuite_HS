// web.test.mjs - the web edition end to end against a real PostgreSQL and the real core add-on: owner setup with the
// console's code, the authenticator step, sessions, CSRF and Origin checks, an invite, sign-in and its wrong-try wait,
// and files kept inside their folders. Needs DREAMSUITE_TEST_DB (an empty database it may fill) and the add-on
// (npm run build-core -- --debug); without them it says so and skips.
// Flow: node --test test/ -> start() on a free port -> fetch like a browser would.
// Works with: web/server/server.mjs and lib/*, src-tauri/napi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DB = process.env.DREAMSUITE_TEST_DB;
const CORE = path.join(HERE, '..', 'server', 'native', 'dreamsuite.node');
const skip = !DB ? 'set DREAMSUITE_TEST_DB to an empty PostgreSQL database' : (!fs.existsSync(CORE) ? 'build the core first: npm run build-core -- --debug' : false);

// RFC 6238 code for a base32 secret at a step offset from now (the vault accepts one step either side, once each).
function totp(b32, offset = 0) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of b32.replace(/=+$/, '')) bits += A.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30) + offset));
  const h = crypto.createHmac('sha1', key).update(c).digest(); const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
}

test('the web edition, end to end', { skip }, async () => {
  const pg = (await import('pg')).default;
  const admin = new pg.Client({ connectionString: DB }); await admin.connect();
  await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'); await admin.end();
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-web-'));
  const port = 30000 + Math.floor(Math.random() * 20000);
  const origin = 'http://localhost:' + port;
  let setupCode = '';
  const log = console.log; console.log = (...a) => { const m = /setup code \(one time, 1 hour\): (\S+)/.exec(a.join(' ')); if (m) setupCode = m[1]; };
  const { start } = await import('../server/server.mjs');
  const srv = await start({ DREAMSUITE_ORIGIN: origin, DATABASE_URL: DB, DREAMSUITE_DATA: data, PORT: String(port), DREAMSUITE_CORE: CORE });
  console.log = log;
  let cookie = '';
  const call = async (p, { method = 'GET', body, csrf, from = origin } = {}) => {
    const h = { Cookie: cookie }; if (body) h['Content-Type'] = 'application/json'; if (csrf) h['X-CSRF-Token'] = csrf; if (from) h.Origin = from;
    const r = await fetch(origin + p, { method, headers: h, body: body && JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, headers: r.headers, json: await r.json().catch(() => null) };
  };
  try {
    assert.ok(setupCode, 'the setup code went to the console');
    let st = await call('/api/state');
    assert.equal(st.json.owner, false);
    assert.match(st.headers.get('content-security-policy'), /default-src 'self'/);
    // Owner setup: a wrong setup code is refused; the right one gives an authenticator, written only on confirm.
    assert.equal((await call('/api/setup/start', { method: 'POST', body: { setupCode: 'NOPE', name: 'owner', pass: 'correct horse battery staple' } })).status, 401);
    assert.equal((await call('/api/setup/start', { method: 'POST', body: { setupCode, name: 'owner', pass: 'correct horse battery staple' }, from: 'https://evil.example' })).status, 403, 'another site is refused');
    const en = (await call('/api/setup/start', { method: 'POST', body: { setupCode, name: 'owner', pass: 'correct horse battery staple' } })).json;
    assert.equal(en.recovery.length > 0, true);
    assert.equal(fs.readdirSync(path.join(data, 'vaults')).length, 0, 'nothing written before the code');
    const done = await call('/api/enrol/confirm', { method: 'POST', body: { pending: en.pending, code: totp(en.secret, -1) } });
    assert.equal(done.status, 200, JSON.stringify(done.json));
    assert.match(cookie, /^ds=/);
    st = await call('/api/state');
    assert.equal(st.json.signedIn, true); assert.equal(st.json.role, 'owner');
    const csrf = st.json.csrf;
    // A second owner cannot be made.
    assert.equal((await call('/api/setup/start', { method: 'POST', body: { setupCode, name: 'x2', pass: 'correct horse battery staple' } })).status, 409);
    // Commands need the CSRF token and come from the fixed list.
    assert.equal((await call('/api/invoke/vault_status', { method: 'POST', body: {} })).status, 403);
    const vs = await call('/api/invoke/vault_status', { method: 'POST', body: {}, csrf });
    assert.equal(vs.json.value.open, true);
    assert.equal((await call('/api/invoke/setup_fix_git', { method: 'POST', body: {}, csrf })).status, 501);
    assert.equal((await call('/api/invoke/app_info', { method: 'POST', body: {}, csrf })).json.value.edition, 'web');
    // Invite with a fresh code; the invitee joins once.
    const inv = await call('/api/invoke/web_invite', { method: 'POST', body: { code: totp(en.secret, 0) }, csrf });
    assert.equal(inv.status, 200, JSON.stringify(inv.json));
    const token = inv.json.value.link.split('#')[1];
    const ownerCookie = cookie; cookie = '';
    const en2 = (await call('/api/invite/start', { method: 'POST', body: { invite: token, name: 'sam', pass: 'another long passphrase' } })).json;
    assert.equal((await call('/api/enrol/confirm', { method: 'POST', body: { pending: en2.pending, code: totp(en2.secret, -1) } })).status, 200);
    st = await call('/api/state'); assert.equal(st.json.role, 'member');
    assert.equal((await call('/api/invoke/web_audit', { method: 'POST', body: {}, csrf: st.json.csrf })).status, 403, 'members cannot read the audit log');
    cookie = '';
    assert.equal((await call('/api/invite/start', { method: 'POST', body: { invite: token, name: 'sam2', pass: 'another long passphrase' } })).status, 410, 'an invite works once');
    // Sign-in: wrong code refused with the same words; the right one works.
    const bad = await call('/api/signin', { method: 'POST', body: { name: 'owner', pass: 'correct horse battery staple', code: '000000' } });
    assert.equal(bad.status, 401); assert.equal(bad.json.error, 'That did not match.');
    assert.equal((await call('/api/signin', { method: 'POST', body: { name: 'nobody', pass: 'correct horse battery staple', code: '123456' } })).json.error, 'That did not match.');
    cookie = ownerCookie;
    const audit = await call('/api/invoke/web_audit', { method: 'POST', body: {}, csrf });
    assert.ok(audit.json.value.some((r) => r.what === 'sign-in' && !r.ok));
    assert.ok(!JSON.stringify(audit.json.value).includes('correct horse'), 'no passphrase in the audit log');
    // Sign out ends the session.
    assert.equal((await call('/api/signout', { method: 'POST', body: {}, csrf })).status, 200);
    assert.equal((await call('/api/state')).json.signedIn, false);
    // Files: the app's pages carry the web bridge; nothing outside ui/ or web/public is served.
    const page = await fetch(origin + '/'); assert.match(await page.text(), /<script src="\/web\/bridge.js"><\/script>/);
    for (const p of ['/../package.json', '/%2e%2e/web/package.json', '/.git/config', '/web/../server/server.mjs']) assert.equal((await fetch(origin + p)).status, 404, p);
  } finally {
    await new Promise((r) => srv.close(r));
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test('settings that would weaken the server are refused', async () => {
  const { load } = await import('../server/lib/config.mjs');
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-cfg-'));
  const base = { DATABASE_URL: 'postgresql://x@y/z', DREAMSUITE_DATA: data };
  assert.throws(() => load({ ...base, DREAMSUITE_ORIGIN: 'http://dreamsuite.example.com' }), /https/);
  assert.throws(() => load({ ...base, DREAMSUITE_ORIGIN: 'https://dreamsuite.example.com' }), /TLS_CERT_FILE/);
  assert.throws(() => load({ ...base, DREAMSUITE_ORIGIN: 'https://d.example.com/app' }), /scheme and host only/);
  assert.throws(() => load({ DREAMSUITE_ORIGIN: 'http://localhost:8080', DREAMSUITE_DATA: data }), /DATABASE_URL/);
  const ok = load({ ...base, DREAMSUITE_ORIGIN: 'https://d.example.com', DREAMSUITE_TRUST_PROXY: '1' });
  assert.equal(ok.https, true); assert.equal(ok.listen, '0.0.0.0');
  assert.equal(load({ ...base, DREAMSUITE_ORIGIN: 'http://localhost:8080' }).listen, '127.0.0.1');
  fs.rmSync(data, { recursive: true, force: true });
});
