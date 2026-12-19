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

// This folder, the throwaway test database, and the built native core.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DB = process.env.DREAMSUITE_TEST_DB;
// A test database behind TLS (web/test/pg-versions.sh): its authority's certificate, so the server checks it.
const TLS_DB = process.env.DREAMSUITE_TEST_DB_CA ? { DATABASE_CA: process.env.DREAMSUITE_TEST_DB_CA } : {};
// The same for the test's own connection that empties the database.
const TLS_PG = process.env.DREAMSUITE_TEST_DB_CA
  ? { ssl: { ca: fs.readFileSync(process.env.DREAMSUITE_TEST_DB_CA, 'utf8'), rejectUnauthorized: true } }
  : {};
const CORE = path.join(HERE, '..', 'server', 'native', 'dreamsuite.node');
const skip = !DB
  ? 'set DREAMSUITE_TEST_DB to an empty PostgreSQL database'
  : !fs.existsSync(CORE)
    ? 'build the core first: npm run build-core -- --debug'
    : false;

if (skip && process.env.DREAMSUITE_REQUIRE_DB === '1') throw new Error(skip);

// RFC 6238 code for a base32 secret at a step offset from now (the vault accepts one step either side, once each).
function totp(b32, offset = 0) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of b32.replace(/=+$/, '')) bits += A.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const c = Buffer.alloc(8);
  c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30) + offset));
  const h = crypto.createHmac('sha1', key).update(c).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}

// Reads the current Rules of Behavior and accepts them, as every person must before any other command.
async function agree(inv) {
  const r = await inv('web_rules', {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const ok = await inv('web_rules_accept', { version: r.json.value.version });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
}

test('the web edition, end to end', { skip }, async () => {
  const pg = (await import('pg')).default;
  const admin = new pg.Client({ connectionString: DB, ...TLS_PG });
  await admin.connect();
  await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await admin.end();
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-web-'));
  const port = 30000 + Math.floor(Math.random() * 20000);
  const origin = 'http://localhost:' + port;
  let setupCode = '';
  const log = console.log;
  console.log = (...a) => {
    const m = /setup code \(one time, 1 hour\): (\S+)/.exec(a.join(' '));
    if (m) setupCode = m[1];
  };
  const { start } = await import('../server/server.mjs');
  const srv = await start({
    DREAMSUITE_ORIGIN: origin,
    DATABASE_URL: DB,
    ...TLS_DB,
    DREAMSUITE_DATA: data,
    PORT: String(port),
    DREAMSUITE_CORE: CORE,
  });
  console.log = log;
  let cookie = '';
  const call = async (p, { method = 'GET', body, csrf, from = origin } = {}) => {
    const h = { Cookie: cookie };
    if (body) h['Content-Type'] = 'application/json';
    if (csrf) h['X-CSRF-Token'] = csrf;
    if (from) h.Origin = from;
    const r = await fetch(origin + p, { method, headers: h, body: body && JSON.stringify(body) });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: r.status, headers: r.headers, json: await r.json().catch(() => null) };
  };
  try {
    assert.ok(setupCode, 'the setup code went to the console');
    let st = await call('/api/state');
    assert.equal(st.json.owner, false);
    assert.match(st.headers.get('content-security-policy'), /default-src 'self'/);
    // Owner setup: a wrong setup code is refused; the right one gives an authenticator, written only on confirm.
    assert.equal(
      (
        await call('/api/setup/start', {
          method: 'POST',
          body: { setupCode: 'NOPE', name: 'owner', pass: 'correct horse battery staple' },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await call('/api/setup/start', {
          method: 'POST',
          body: { setupCode, name: 'owner', pass: 'correct horse battery staple' },
          from: 'https://evil.example',
        })
      ).status,
      403,
      'another site is refused',
    );
    const en = (
      await call('/api/setup/start', {
        method: 'POST',
        body: { setupCode, name: 'owner', pass: 'correct horse battery staple' },
      })
    ).json;
    assert.equal(en.recovery.length > 0, true);
    assert.equal(fs.readdirSync(path.join(data, 'vaults')).length, 0, 'nothing written before the code');
    const done = await call('/api/enrol/confirm', {
      method: 'POST',
      body: { pending: en.pending, code: totp(en.secret, -1) },
    });
    assert.equal(done.status, 200, JSON.stringify(done.json));
    assert.match(cookie, /^ds=/);
    st = await call('/api/state');
    assert.equal(st.json.signedIn, true);
    assert.equal(st.json.role, 'owner');
    const csrf = st.json.csrf;
    // A second owner cannot be made.
    assert.equal(
      (
        await call('/api/setup/start', {
          method: 'POST',
          body: { setupCode, name: 'x2', pass: 'correct horse battery staple' },
        })
      ).status,
      409,
    );
    // Commands need the CSRF token and come from the fixed list.
    assert.equal((await call('/api/invoke/web_whoami', { method: 'POST', body: {} })).status, 403);
    const me = await call('/api/invoke/web_whoami', { method: 'POST', body: {}, csrf });
    assert.equal(me.json.value.mode, 'admin', 'Admin only is the default');
    assert.equal(
      me.json.value.version,
      JSON.parse(fs.readFileSync(path.join(HERE, '..', '..', 'package.json'), 'utf8')).version,
      "the web Admin reports the app's own version",
    );
    assert.equal(st.json.mode, 'admin');
    assert.ok(!st.json.commands.includes('vault_set'), 'Admin only lists no key command');
    // Admin only: the desktop app's commands are not served at all (keys, files and Missions stay on the PCs).
    for (const c of ['vault_status', 'vault_set', 'missions_list', 'app_info', 'setup_fix_git']) {
      const r = await call('/api/invoke/' + c, { method: 'POST', body: {}, csrf });
      assert.equal(r.status, 404, c);
      assert.match(r.json.error, /runs on your PC/);
    }
    // Rules of Behavior: nothing else answers until the owner accepts the current version.
    const gated = await call('/api/invoke/web_jobs', { method: 'POST', body: {}, csrf });
    assert.equal(gated.status, 403);
    assert.equal(gated.json.rules, true);
    const rv = (await call('/api/invoke/web_rules', { method: 'POST', body: {}, csrf })).json.value;
    assert.match(rv.body, /Rules of Behavior/);
    assert.equal(rv.accepted, false);
    assert.equal(rv.owner, true);
    const stale = await call('/api/invoke/web_rules_accept', {
      method: 'POST',
      body: { version: rv.version + 1 },
      csrf,
    });
    assert.equal(stale.status, 409, 'only the version on the page can be accepted');
    const yes = await call('/api/invoke/web_rules_accept', { method: 'POST', body: { version: rv.version }, csrf });
    assert.equal(yes.status, 200, JSON.stringify(yes.json));
    assert.equal((await call('/api/invoke/web_jobs', { method: 'POST', body: {}, csrf })).json.value.jobs.length, 0);
    // Invite with a fresh code; the invitee joins once.
    const inv = await call('/api/invoke/web_invite', { method: 'POST', body: { code: totp(en.secret, 0) }, csrf });
    assert.equal(inv.status, 200, JSON.stringify(inv.json));
    const token = inv.json.value.link.split('#')[1];
    const ownerCookie = cookie;
    cookie = '';
    const en2 = (
      await call('/api/invite/start', {
        method: 'POST',
        body: { invite: token, name: 'sam', pass: 'another long passphrase' },
      })
    ).json;
    assert.equal(
      (await call('/api/enrol/confirm', { method: 'POST', body: { pending: en2.pending, code: totp(en2.secret, -1) } }))
        .status,
      200,
    );
    st = await call('/api/state');
    assert.equal(st.json.role, 'power');
    await agree((c, a) => call('/api/invoke/' + c, { method: 'POST', body: a, csrf: st.json.csrf }));
    assert.equal(
      (await call('/api/invoke/web_audit', { method: 'POST', body: {}, csrf: st.json.csrf })).status,
      403,
      'members cannot read the audit log',
    );
    cookie = '';
    assert.equal(
      (
        await call('/api/invite/start', {
          method: 'POST',
          body: { invite: token, name: 'sam2', pass: 'another long passphrase' },
        })
      ).status,
      410,
      'an invite works once',
    );
    // Sign-in: wrong code refused with the same words; the right one works.
    const bad = await call('/api/signin', {
      method: 'POST',
      body: { name: 'owner', pass: 'correct horse battery staple', code: '000000' },
    });
    assert.equal(bad.status, 401);
    assert.equal(bad.json.error, 'That did not match.');
    assert.equal(
      (
        await call('/api/signin', {
          method: 'POST',
          body: { name: 'nobody', pass: 'correct horse battery staple', code: '123456' },
        })
      ).json.error,
      'That did not match.',
    );
    cookie = ownerCookie;
    const audit = await call('/api/invoke/web_audit', { method: 'POST', body: {}, csrf });
    assert.ok(audit.json.value.some((r) => r.what === 'sign-in' && !r.ok));
    assert.ok(!JSON.stringify(audit.json.value).includes('correct horse'), 'no passphrase in the audit log');
    // "/" opens Home for a signed-in person.
    const homeIn = await fetch(origin + '/', { redirect: 'manual', headers: { Cookie: cookie } });
    assert.equal(homeIn.headers.get('location'), '/web/home.html');
    // Sign out ends the session.
    assert.equal((await call('/api/signout', { method: 'POST', body: {}, csrf })).status, 200);
    assert.equal((await call('/api/state')).json.signedIn, false);
    // Files, Admin only: "/" sends a visitor without a session to sign-in; from ui/ only what its pages share with
    // the app.
    const home = await fetch(origin + '/', { redirect: 'manual' });
    assert.equal(home.status, 302);
    assert.equal(home.headers.get('location'), '/web/start.html');
    for (const p of [
      '/web/home.html',
      '/web/account.html',
      '/web/account.js',
      '/web/devices.html',
      '/web/jobs.html',
      '/web/team.html',
      '/web/missions.html',
      '/web/missions.js',
      '/web/board.html',
      '/web/board.js',
      '/web/report.html',
      '/web/report.js',
      '/web/brief.html',
      '/web/brief.js',
      '/web/help.html',
      '/web/shell.js',
      '/web/websam.js',
      '/samantha.css',
      '/sam/smirk-rest.webp',
      '/bot/wave.webp',
      '/voice/lines.js',
      '/help-pack.js',
      '/webtours.js',
      '/avalon/avalon.js',
      '/fonts/Orbitron.ttf',
      '/admin-suite.svg',
      '/mark.svg',
    ])
      assert.equal((await fetch(origin + p)).status, 200, p);
    for (const p of [
      '/index.html',
      '/help.html',
      '/app.js',
      '/missions.js',
      '/vendor/',
      '/sam/../app.js',
      '/../package.json',
      '/%2e%2e/web/package.json',
      '/.git/config',
      '/web/../server/server.mjs',
    ])
      assert.equal((await fetch(origin + p, { redirect: 'manual' })).status === 200, false, p);
    for (const p of ['/../package.json', '/%2e%2e/web/package.json', '/.git/config', '/web/../server/server.mjs'])
      assert.equal((await fetch(origin + p)).status, 404, p);
  } finally {
    await new Promise((r) => srv.close(r));
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test('versions: same, behind, ahead, too old or unknown', async () => {
  const { versionState, vcmp, LINK_MIN } = await import('../server/lib/link.mjs');
  assert.equal(vcmp('1.10.0', '1.9.9'), 1);
  assert.equal(vcmp('1.2.0', '1.2.0'), 0);
  assert.equal(vcmp('1.2', '1.2.0'), null);
  assert.equal(versionState('1.2.0', '1.2.0'), 'same');
  assert.equal(versionState('1.1.0', '1.2.0'), 'behind');
  assert.equal(versionState('1.3.0', '1.2.0'), 'ahead');
  assert.equal(versionState('1.0.3', '1.2.0'), 'old', 'older than ' + LINK_MIN + ' gets no jobs');
  assert.equal(versionState('', '1.2.0'), 'unknown');
  assert.equal(versionState('1.2.0-x; drop', '1.2.0'), 'unknown');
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
  assert.equal(ok.https, true);
  assert.equal(ok.listen, '0.0.0.0');
  assert.equal(load({ ...base, DREAMSUITE_ORIGIN: 'http://localhost:8080' }).listen, '127.0.0.1');
  assert.equal(load({ ...base, DREAMSUITE_ORIGIN: 'http://localhost:8080' }).mode, 'admin', 'Admin only by default');
  assert.equal(load({ ...base, DREAMSUITE_ORIGIN: 'http://localhost:8080', DREAMSUITE_MODE: 'Full' }).mode, 'full');
  assert.throws(
    () => load({ ...base, DREAMSUITE_ORIGIN: 'http://localhost:8080', DREAMSUITE_MODE: 'everything' }),
    /DREAMSUITE_MODE/,
  );
  // A cloud database's own certificate authority: checked as a PEM file, turns TLS checks on, never mixed with sslmode.
  const lh = { ...base, DREAMSUITE_ORIGIN: 'http://localhost:8080' };
  const pem = path.join(data, 'ca.pem');
  fs.writeFileSync(pem, '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n');
  const withCa = load({ ...lh, DATABASE_CA: pem });
  assert.equal(withCa.dbSsl, 'require');
  assert.match(withCa.dbCa, /BEGIN CERTIFICATE/);
  assert.throws(() => load({ ...lh, DATABASE_CA: path.join(data, 'none.pem') }), /DATABASE_CA/);
  fs.writeFileSync(path.join(data, 'bad.pem'), 'not a certificate');
  assert.throws(() => load({ ...lh, DATABASE_CA: path.join(data, 'bad.pem') }), /PEM/);
  assert.throws(
    () => load({ ...lh, DATABASE_URL: 'postgresql://x@y/z?sslmode=no-verify', DATABASE_SSL: 'require' }),
    /sslmode/,
  );
  assert.equal(load(lh).dbSsl, 'auto');
  fs.rmSync(data, { recursive: true, force: true });
});

// True when this Node.js can make ML-DSA keys (24 and later), for the post-quantum checks.
const PQ_OK = (() => {
  try {
    crypto.generateKeyPairSync('ml-dsa-65');
    return true;
  } catch {
    return false;
  }
})();

// A linked device as the desktop app signs (src-tauri/src/link.rs): Ed25519 over the fixed lines in lib/link.mjs and,
// with pq, ML-DSA-65 beside it (1.9 and later); without, a device from before 1.9, which can turn pq on later.
function device(origin, signedFor = origin, { pq = false } = {}) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pub = publicKey.export({ format: 'jwk' }).x;
  const pqPair = PQ_OK ? crypto.generateKeyPairSync('ml-dsa-65') : null;
  const pqSign = (text) => crypto.sign(null, Buffer.from(text), pqPair.privateKey).toString('base64url');
  let seq = Date.now();
  const own = pqPair ? pqPair.publicKey.export({ format: 'jwk' }).pub : null;
  const d = { pub, id: '', own, pq: pq ? own : null };
  // Pairs with a code, signed by the device's key.
  d.pair = async (code, name) => {
    const text = ['dreamsuite-pair/1', code.toUpperCase().replace(/[^A-Z0-9]/g, ''), name, signedFor].join('\n');
    const sig = crypto.sign(null, Buffer.from(text), privateKey).toString('base64url');
    const r = await fetch(origin + '/api/link/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name, pubkey: pub, sig, ...(d.pq ? { pqkey: d.pq, pqsig: pqSign(text) } : {}) }),
    });
    const j = await r.json();
    if (r.ok) d.id = j.device;
    return { status: r.status, json: j };
  };
  // One signed call; `again` sends the exact same headers a second time (a copied call).
  // pqOff leaves the post-quantum signature out; pqWrong sends one made over other text.
  d.call = async (p, body, { again = false, tamper = false, pqOff = false, pqWrong = false } = {}) => {
    const bytes = Buffer.from(JSON.stringify(body));
    const s = String(again ? seq : ++seq);
    const at = String(Math.floor(Date.now() / 1000));
    const text = [
      'dreamsuite-link/1',
      'POST',
      p,
      d.id,
      s,
      at,
      crypto.createHash('sha256').update(bytes).digest('hex'),
    ].join('\n');
    const sig = crypto.sign(null, Buffer.from(text), privateKey).toString('base64url');
    const r = await fetch(origin + p, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-DS-Device': d.id,
        'X-DS-Seq': s,
        'X-DS-At': at,
        'X-DS-Sig': sig,
        ...(d.pq && !pqOff ? { 'X-DS-PQ-Key': d.pq, 'X-DS-Sig-PQ': pqSign(pqWrong ? text + 'x' : text) } : {}),
      },
      body: tamper ? JSON.stringify({ ...body, info: { app: 'evil' } }) : bytes,
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  return d;
}

test('several devices, one Admin: pairing, signed sync, jobs and unlink', { skip }, async () => {
  const pg = (await import('pg')).default;
  const admin = new pg.Client({ connectionString: DB, ...TLS_PG });
  await admin.connect();
  await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-web-'));
  const port = 30000 + Math.floor(Math.random() * 20000);
  const origin = 'http://localhost:' + port;
  let setupCode = '';
  const log = console.log;
  console.log = (...a) => {
    const m = /setup code \(one time, 1 hour\): (\S+)/.exec(a.join(' '));
    if (m) setupCode = m[1];
  };
  const { start } = await import('../server/server.mjs');
  const srv = await start({
    DREAMSUITE_ORIGIN: origin,
    DATABASE_URL: DB,
    ...TLS_DB,
    DREAMSUITE_DATA: data,
    PORT: String(port),
    DREAMSUITE_CORE: CORE,
  });
  console.log = log;
  let cookie = '';
  const call = async (p, body, csrf) => {
    const h = { Cookie: cookie, 'Content-Type': 'application/json', Origin: origin };
    if (csrf) h['X-CSRF-Token'] = csrf;
    const r = await fetch(origin + p, { method: 'POST', headers: h, body: JSON.stringify(body || {}) });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  // A fresh 2FA Auth Code each time (each one works once): steps -1, 0, 1 in turn, then wait for the next window.
  try {
    const en = (await call('/api/setup/start', { setupCode, name: 'owner', pass: 'correct horse battery staple' }))
      .json;
    assert.equal((await call('/api/enrol/confirm', { pending: en.pending, code: totp(en.secret, -1) })).status, 200);
    const csrf = (await (await fetch(origin + '/api/state', { headers: { Cookie: cookie } })).json()).csrf;
    const inv = (cmd, args) => call('/api/invoke/' + cmd, args, csrf);
    await agree(inv);
    // A pairing code needs a fresh code; it works once, for the device that signs it.
    assert.equal((await inv('web_pair_make', { code: '000000' })).status, 400);
    const pc = await inv('web_pair_make', { code: totp(en.secret, 0) });
    assert.equal(pc.status, 200, JSON.stringify(pc.json));
    assert.match(pc.json.value.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const tower = device(origin);
    const laptop = device(origin);
    const forged = device(origin);
    // a pairing signed for another Admin's address is refused, and does not use up the code
    assert.equal((await device(origin, 'https://other.example').pair(pc.json.value.code, 'Tower')).status, 401);
    const p1 = await tower.pair(pc.json.value.code.toLowerCase(), 'Tower');
    assert.equal(p1.status, 200, JSON.stringify(p1.json));
    assert.equal((await forged.pair(pc.json.value.code, 'Forged')).status, 410, 'a pairing code works once');
    const pc2 = await inv('web_pair_make', { code: totp(en.secret, 1) });
    assert.equal((await laptop.pair(pc2.json.value.code, 'Laptop')).status, 200);
    // Signed sync: saves what the device says; a copied, tampered or unsigned call is refused.
    const s1 = await tower.call('/api/link/sync', {
      info: { app: '1.1.0', mission: 'dream-street', missions: ['dream-street'], vault: true },
    });
    assert.equal(s1.status, 200, JSON.stringify(s1.json));
    assert.equal(s1.json.linked, true);
    assert.deepEqual(s1.json.waiting, { total: 0, lines: [] }, 'nothing waits on the owner yet');
    assert.equal(
      (await tower.call('/api/link/sync', { info: {} }, { again: true })).status,
      401,
      'a copied call is refused',
    );
    assert.equal(
      (await tower.call('/api/link/sync', { info: { app: 'x' } }, { tamper: true })).status,
      401,
      'a changed body is refused',
    );
    assert.equal(
      (
        await fetch(origin + '/api/link/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        })
      ).status,
      401,
    );
    await laptop.call('/api/link/sync', { info: { app: '1.1.0', mission: 'notes' } });
    let list = (await inv('web_devices')).json.value;
    assert.deepEqual(
      list.devices.map((d) => [d.name, d.online, d.info.mission]),
      [
        ['Tower', true, 'dream-street'],
        ['Laptop', true, 'notes'],
      ],
    );
    assert.equal(list.devices[0].info.app, '1.1.0', 'the tampered body did not land');
    // Versions: each device's against this Admin's, and the sync tells the device the Admin's version.
    assert.equal(s1.json.admin, list.admin);
    assert.equal(s1.json.minimum, '1.1.0');
    assert.equal(list.devices[0].version, '1.1.0');
    assert.equal(list.devices[0].vstate, list.admin === '1.1.0' ? 'same' : 'behind');
    // A job: asked, approved with the device's code, collected by its waiting sync, then reported.
    assert.equal((await inv('web_job_ask', { id: tower.id, action: 'rm_rf' })).status, 400, 'only jobs on the list');
    list = (await inv('web_job_ask', { id: tower.id, action: 'push_branch' })).json.value;
    const job = list.devices[0].jobs[0];
    assert.equal(job.state, 'waiting');
    const waiting = tower.call('/api/link/sync', { info: { app: '1.1.0' }, wait: true });
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((await inv('web_job_approve', { job: job.id, code: '12345' })).status, 400);
    assert.equal((await inv('web_job_approve', { job: job.id, code: '654321' })).status, 200);
    const got = await waiting;
    assert.deepEqual(
      got.json.jobs.map((j) => [j.action, j.code]),
      [['push_branch', '654321']],
      'the waiting sync got the job at once',
    );
    const rows = await admin.query('SELECT * FROM jobs');
    assert.ok(!JSON.stringify(rows.rows).includes('654321'), 'no code in the database');
    assert.equal(
      (await laptop.call('/api/link/sync', { info: {} })).json.jobs.length,
      0,
      'jobs go only to their device',
    );
    await tower.call('/api/link/sync', { info: {}, results: [{ job: job.id, ok: true, text: 'Pushed claude/x.' }] });
    list = (await inv('web_devices')).json.value;
    assert.deepEqual([list.devices[0].jobs[0].state, list.devices[0].jobs[0].result], ['done', 'Pushed claude/x.']);
    // A device too old for the link gets no jobs: approving is refused until it is updated.
    await laptop.call('/api/link/sync', { info: { app: '1.0.3' } });
    const j0 = (await inv('web_job_ask', { id: laptop.id, action: 'send_test_email' })).json.value.devices[1].jobs[0];
    const old = await inv('web_job_approve', { job: j0.id, code: '222222' });
    assert.equal(old.status, 426);
    assert.match(old.json.error, /Update it/);
    assert.equal((await inv('web_job_cancel', { job: j0.id })).status, 200);
    await laptop.call('/api/link/sync', { info: { app: '1.1.0' } });
    // A device that is off cannot be approved; the job waits.
    await admin.query("UPDATE devices SET seen = now() - interval '5 minutes' WHERE id = $1", [laptop.id]);
    const j2 = (await inv('web_job_ask', { id: laptop.id, action: 'deploy_render' })).json.value.devices[1].jobs[0];
    assert.equal((await inv('web_job_approve', { job: j2.id, code: '111111' })).status, 409);
    assert.equal((await inv('web_job_cancel', { job: j2.id })).status, 200);
    // POST-QUANTUM (1.9): a device that pairs with an ML-DSA-65 key must sign every call with it as well; one from
    // before 1.9 adds its key in a call its Ed25519 key signs, and from then on it can never leave it out.
    if (PQ_OK) {
      await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
      const pc3 = await inv('web_pair_make', { code: totp(en.secret, 1) });
      assert.equal(pc3.status, 200, JSON.stringify(pc3.json));
      const bad = device(origin, origin, { pq: true });
      const badPair = await fetch(origin + '/api/link/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: pc3.json.value.code, name: 'Bad', pubkey: bad.pub, pqkey: bad.pq, pqsig: 'AAAA' }),
      });
      assert.equal(badPair.status, 401, 'a pairing whose post-quantum half does not hold is refused');
      const phone = device(origin, origin, { pq: true });
      assert.equal((await phone.pair(pc3.json.value.code, 'Phone')).status, 200);
      assert.equal((await phone.call('/api/link/sync', { info: { app: '1.9.0' } })).status, 200);
      assert.equal((await phone.call('/api/link/sync', { info: {} }, { pqOff: true })).status, 401, 'no way back');
      assert.equal((await phone.call('/api/link/sync', { info: {} }, { pqWrong: true })).status, 401);
      assert.equal((await phone.call('/api/link/sync', { info: {} })).status, 200);
      // This PC paired without one (as before 1.9): it adds its key once, then must keep using it.
      assert.equal((await tower.call('/api/link/sync', { info: {} })).status, 200, 'Ed25519 alone, before 1.9');
      const towerPq = device(origin, origin, { pq: true }).pq;
      tower.pq = towerPq;
      assert.equal(
        (await tower.call('/api/link/sync', { info: {} })).status,
        401,
        'a key it cannot sign with is not taken',
      );
      tower.pq = tower.own;
      assert.equal((await tower.call('/api/link/sync', { info: {} })).status, 200, 'its own key is added');
      assert.equal((await tower.call('/api/link/sync', { info: {} }, { pqOff: true })).status, 401, 'and kept');
      tower.pq = towerPq;
      assert.equal((await tower.call('/api/link/sync', { info: {} })).status, 401, 'never swapped for another');
      tower.pq = tower.own;
      const keyed = (await admin.query('SELECT name, pqkey IS NOT NULL AS pq FROM devices ORDER BY name')).rows;
      assert.deepEqual(
        keyed.map((r) => [r.name, r.pq]),
        [
          ['Laptop', false],
          ['Phone', true],
          ['Tower', true],
        ],
      );
      list = (await inv('web_devices')).json.value;
      assert.deepEqual(
        list.devices.map((d) => d.pq),
        [true, false, true],
      );
      await (await import('./contracts.mjs')).exerciseContracts({ inv, tower, phone, en, totp });
      const { exerciseIntake } = await import('./intake.mjs');
      await exerciseIntake({ inv, tower, phone, en, totp, admin });
      const { exerciseTools } = await import('./tool-plan.mjs');
      await exerciseTools({ inv, tower, phone, en, totp, version: list.admin });
      assert.equal((await phone.call('/api/link/unlink', {})).status, 200);
    }
    const { exerciseRollout } = await import('./rollout.mjs');
    await exerciseRollout({ tower, laptop, inv, list, origin, totp, en });
    // Rename and unlink: an unlinked device is refused from its next call.
    assert.equal((await inv('web_device_rename', { id: laptop.id, name: '<b>x</b>' })).status, 400);
    assert.equal(
      (await inv('web_device_rename', { id: laptop.id, name: 'Work laptop' })).json.value.devices[1].name,
      'Work laptop',
    );
    await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
    assert.equal((await inv('web_device_unlink', { id: laptop.id, code: totp(en.secret, 1) })).status, 200);
    assert.equal((await laptop.call('/api/link/sync', { info: {} })).status, 401);
    assert.equal((await tower.call('/api/link/unlink', {})).status, 200);
    assert.equal((await inv('web_devices')).json.value.devices.length, 0);
    const audit = JSON.stringify((await inv('web_audit')).json.value);
    assert.match(audit, /device linked/);
    assert.ok(!audit.includes('654321'), 'no code in the audit log');
  } finally {
    await admin.end();
    await new Promise((r) => srv.close(r));
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test('people, your account and a lost authenticator', { skip }, async () => {
  const pg = (await import('pg')).default;
  const admin = new pg.Client({ connectionString: DB, ...TLS_PG });
  await admin.connect();
  await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await admin.end();
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-web-'));
  const port = 30000 + Math.floor(Math.random() * 20000);
  const origin = 'http://localhost:' + port;
  let setupCode = '';
  const log = console.log;
  console.log = (...a) => {
    const m = /setup code \(one time, 1 hour\): (\S+)/.exec(a.join(' '));
    if (m) setupCode = m[1];
  };
  const { start } = await import('../server/server.mjs');
  const srv = await start({
    DREAMSUITE_ORIGIN: origin,
    DATABASE_URL: DB,
    ...TLS_DB,
    DREAMSUITE_DATA: data,
    PORT: String(port),
    DREAMSUITE_CORE: CORE,
  });
  console.log = log;
  // Two browsers: the owner's and the member's, each with its own cookie.
  const browser = () => {
    const b = { cookie: '', csrf: '' };
    b.call = async (p, body) => {
      const h = { Cookie: b.cookie, 'Content-Type': 'application/json', Origin: origin };
      if (b.csrf) h['X-CSRF-Token'] = b.csrf;
      const r = await fetch(origin + p, { method: 'POST', headers: h, body: JSON.stringify(body || {}) });
      const sc = r.headers.get('set-cookie');
      if (sc) b.cookie = sc.split(';')[0];
      return { status: r.status, json: await r.json().catch(() => null) };
    };
    b.state = async () => {
      const s = await (await fetch(origin + '/api/state', { headers: { Cookie: b.cookie } })).json();
      b.csrf = s.csrf || '';
      return s;
    };
    b.inv = (cmd, args) => b.call('/api/invoke/' + cmd, args);
    return b;
  };
  // Waits for the start of the next 30-second code window, so each step gets codes it has not used yet.
  const nextWindow = () => new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
  const own = browser();
  const sam = browser();
  try {
    const en = (await own.call('/api/setup/start', { setupCode, name: 'owner', pass: 'correct horse battery staple' }))
      .json;
    assert.equal(
      (await own.call('/api/enrol/confirm', { pending: en.pending, code: totp(en.secret, -1) })).status,
      200,
    );
    await own.state();
    await agree(own.inv);
    const link = (await own.inv('web_invite', { code: totp(en.secret, 0) })).json.value.link;
    const en2 = (
      await sam.call('/api/invite/start', { invite: link.split('#')[1], name: 'sam', pass: 'another long passphrase' })
    ).json;
    assert.equal(
      (await sam.call('/api/enrol/confirm', { pending: en2.pending, code: totp(en2.secret, -1) })).status,
      200,
    );
    await sam.state();
    await agree(sam.inv);
    // People: the owner sees everyone and the open invites; a member cannot list or remove anyone.
    let pp = (await own.inv('web_people')).json.value;
    assert.deepEqual(
      pp.people.map((p) => [p.name, p.role, p.on]),
      [
        ['owner', 'owner', true],
        ['sam', 'power', true],
      ],
    );
    assert.equal(pp.invites, 0);
    assert.equal((await sam.inv('web_people')).status, 403);
    const samId = pp.people[1].id;
    const ownerId = pp.people[0].id;
    assert.equal(
      (await own.inv('web_person_set', { id: ownerId, removed: true, code: totp(en.secret, 1) })).status,
      400,
      'the owner cannot be removed',
    );
    assert.equal(
      (await own.inv('web_person_set', { id: samId, removed: true, code: '000000' })).status,
      400,
      'a fresh code is needed',
    );
    pp = (await own.inv('web_person_set', { id: samId, removed: true, code: totp(en.secret, 1) })).json.value;
    assert.equal(pp.people[1].removed, true);
    assert.equal((await sam.state()).signedIn, false, 'a removed member is signed out at once');
    await nextWindow();
    assert.equal(
      (await sam.call('/api/signin', { name: 'sam', pass: 'another long passphrase', code: totp(en2.secret, 0) }))
        .status,
      401,
      'and cannot sign in',
    );
    pp = (await own.inv('web_person_set', { id: samId, removed: false, code: totp(en.secret, 1) })).json.value;
    assert.equal(pp.people[1].removed, false);
    const audit = (await own.inv('web_audit')).json.value;
    assert.ok(
      audit.some((r) => r.what === 'person removed' && r.name === 'owner'),
      'the audit log names who did it',
    );
    // A lost authenticator: passphrase plus one recovery code sets up a new one; the old one and that code stop
    // working.
    assert.equal(
      (
        await sam.call('/api/recover/start', {
          name: 'sam',
          pass: 'another long passphrase',
          recovery: 'AAAA-BBBB-CCCC',
        })
      ).status,
      401,
    );
    const re = (
      await sam.call('/api/recover/start', { name: 'sam', pass: 'another long passphrase', recovery: en2.recovery[0] })
    ).json;
    assert.ok(re.pending && re.secret !== en2.secret && re.recovery.length === 10, JSON.stringify(re));
    assert.equal(
      (await sam.call('/api/enrol/confirm', { pending: re.pending, code: totp(re.secret, -1) })).status,
      200,
    );
    assert.equal((await sam.state()).signedIn, true);
    assert.equal(
      (
        await sam.call('/api/recover/start', {
          name: 'sam',
          pass: 'another long passphrase',
          recovery: en2.recovery[1],
        })
      ).status,
      401,
      'the old recovery codes stop working',
    );
    // Your account: codes left, a new passphrase (other sign-ins close), Sign out everywhere.
    assert.equal((await sam.inv('web_account')).json.value.recovery_left, 10);
    assert.equal(
      (
        await sam.inv('web_pass_change', {
          old: 'wrong passphrase here',
          pass: 'a brand new passphrase',
          code: totp(re.secret, 0),
        })
      ).status,
      400,
    );
    const pc = await sam.inv('web_pass_change', {
      old: 'another long passphrase',
      pass: 'a brand new passphrase',
      code: totp(re.secret, 0),
    });
    assert.equal(pc.status, 200, JSON.stringify(pc.json));
    const nr = await sam.inv('web_recovery_new', { code: totp(re.secret, 1) });
    assert.equal(nr.json.value.recovery.length, 10);
    assert.equal((await sam.inv('web_signout_all')).status, 200);
    assert.equal((await sam.state()).signedIn, false);
    await nextWindow();
    assert.equal(
      (await sam.call('/api/signin', { name: 'sam', pass: 'another long passphrase', code: totp(re.secret, 0) }))
        .status,
      401,
      'the old passphrase is gone',
    );
    assert.equal(
      (await sam.call('/api/signin', { name: 'sam', pass: 'a brand new passphrase', code: totp(re.secret, 1) })).status,
      200,
    );
    // A set-up ends after five wrong codes, so nobody can keep guessing.
    const re2 = (
      await sam.call('/api/recover/start', {
        name: 'sam',
        pass: 'a brand new passphrase',
        recovery: nr.json.value.recovery[0],
      })
    ).json;
    for (let i = 0; i < 4; i++)
      assert.equal((await sam.call('/api/enrol/confirm', { pending: re2.pending, code: '000000' })).status, 401);
    assert.equal((await sam.call('/api/enrol/confirm', { pending: re2.pending, code: '000000' })).status, 410);
  } finally {
    await new Promise((r) => srv.close(r));
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test('roles, switches, Missions and the inventory', { skip }, async () => {
  const pg = (await import('pg')).default;
  const db = new pg.Client({ connectionString: DB, ...TLS_PG });
  await db.connect();
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.end();
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-web-'));
  const port = 30000 + Math.floor(Math.random() * 20000);
  const origin = 'http://localhost:' + port;
  let setupCode = '';
  const log = console.log;
  console.log = (...a) => {
    const m = /setup code \(one time, 1 hour\): (\S+)/.exec(a.join(' '));
    if (m) setupCode = m[1];
  };
  const { start } = await import('../server/server.mjs');
  const srv = await start({
    DREAMSUITE_ORIGIN: origin,
    DATABASE_URL: DB,
    ...TLS_DB,
    DREAMSUITE_DATA: data,
    PORT: String(port),
    DREAMSUITE_CORE: CORE,
  });
  console.log = log;
  // One browser per person, each with its own cookie.
  const browser = () => {
    const b = { cookie: '', csrf: '' };
    b.call = async (p, body) => {
      const h = { Cookie: b.cookie, 'Content-Type': 'application/json', Origin: origin };
      if (b.csrf) h['X-CSRF-Token'] = b.csrf;
      const r = await fetch(origin + p, { method: 'POST', headers: h, body: JSON.stringify(body || {}) });
      const sc = r.headers.get('set-cookie');
      if (sc) b.cookie = sc.split(';')[0];
      return { status: r.status, json: await r.json().catch(() => null) };
    };
    b.state = async () => {
      const s = await (await fetch(origin + '/api/state', { headers: { Cookie: b.cookie } })).json();
      b.csrf = s.csrf || '';
      return s;
    };
    b.inv = (cmd, args) => b.call('/api/invoke/' + cmd, args);
    b.val = async (cmd, args) => {
      const r = await b.inv(cmd, args);
      assert.equal(r.status, 200, cmd + ': ' + JSON.stringify(r.json));
      return r.json.value;
    };
    return b;
  };
  const nextWindow = () => new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
  // Joins one person from an invite link; returns their browser and authenticator secret.
  const join = async (link, name) => {
    const b = browser();
    const en = (
      await b.call('/api/invite/start', { invite: link.split('#')[1], name, pass: 'a long passphrase for ' + name })
    ).json;
    assert.equal(
      (await b.call('/api/enrol/confirm', { pending: en.pending, code: totp(en.secret, -1) })).status,
      200,
      name,
    );
    await b.state();
    await agree(b.inv);
    return { b, secret: en.secret };
  };
  const own = browser();
  try {
    const en = (await own.call('/api/setup/start', { setupCode, name: 'owner', pass: 'correct horse battery staple' }))
      .json;
    assert.equal(
      (await own.call('/api/enrol/confirm', { pending: en.pending, code: totp(en.secret, -1) })).status,
      200,
    );
    await own.state();
    await agree(own.inv);
    assert.equal((await own.val('web_officer', {})).officer, true);
    // Invites carry a role. The Owner invites an Admin and a Mission lead; the Admin invites a Viewer and a Power user
    // but not another Admin.
    const ad = await join((await own.val('web_invite', { code: totp(en.secret, 0), role: 'admin' })).link, 'ada');
    const ld = await join((await own.val('web_invite', { code: totp(en.secret, 1), role: 'lead' })).link, 'lee');
    assert.equal(
      (await ad.b.inv('web_invite', { code: totp(ad.secret, 0), role: 'admin' })).status,
      403,
      'only the Owner invites Admins',
    );
    const vw = await join((await ad.b.val('web_invite', { code: totp(ad.secret, 0), role: 'viewer' })).link, 'vic');
    const pw = await join((await ad.b.val('web_invite', { code: totp(ad.secret, 1), role: 'power' })).link, 'pat');
    assert.equal((await own.state()).role, 'owner');
    assert.equal((await vw.b.state()).role, 'viewer');
    // Memory Guard (lib/health.mjs): the Owner and Admins read Server health; at 90% sign-ins wait with a 503, and
    // under 80% they work again.
    const hv = await ad.b.val('web_health');
    assert.equal(hv.lines.pause, 90);
    assert.ok(hv.limit > 0 && hv.readings.length >= 1, 'the server took its first reading at start');
    const guard = await import('../server/lib/health.mjs');
    guard.tick({ used: 92, limit: 100 });
    const held = await browser().call('/api/signin', { name: 'lee', pass: 'x', code: '000000' });
    assert.equal(held.status, 503, 'a sign-in waits while memory is held');
    assert.match(held.json.error, /nearly out of memory/);
    guard.tick({ used: 50, limit: 100 });
    assert.notEqual((await browser().call('/api/signin', { name: 'lee', pass: 'x', code: '000000' })).status, 503);
    assert.ok((await own.val('web_health')).actions.some((a) => a.act === 'hold'));
    // Account management data stays out of reach of the roles below Admin.
    for (const [who, b] of [
      ['lead', ld.b],
      ['power', pw.b],
      ['viewer', vw.b],
    ]) {
      for (const cmd of [
        'web_people',
        'web_inventory',
        'web_audit',
        'web_switches',
        'web_device_unlink_any',
        'web_rollout',
        'web_health',
      ])
        assert.equal((await b.inv(cmd, {})).status, 403, who + ' ' + cmd);
      const me = await b.val('web_whoami');
      assert.ok(
        !me.perms.some((p) =>
          ['people_view', 'people_manage', 'roles_manage', 'audit_view', 'devices_all'].includes(p),
        ),
        who + ' has no account switch',
      );
    }
    assert.equal((await vw.b.inv('web_devices')).status, 403, 'a Viewer links no devices');
    assert.equal((await pw.b.inv('web_devices')).status, 200, 'a Power user has their own devices');
    assert.equal((await vw.b.inv('web_directory')).status, 403);
    // The inventory: every account with role, Missions and devices.
    const iv = await ad.b.val('web_inventory');
    assert.deepEqual(
      iv.people.map((p) => [p.name, p.role]),
      [
        ['owner', 'owner'],
        ['ada', 'admin'],
        ['lee', 'lead'],
        ['pat', 'power'],
        ['vic', 'viewer'],
      ],
    );
    // Missions: an Admin makes one; a lead on it adds and removes people; others see only the Missions they are on.
    assert.equal((await ld.b.inv('web_mission_make', { name: 'Apollo' })).status, 403);
    assert.equal(
      (await ad.b.inv('web_mission_make', { name: 'Bad', repo: 'http://example.com' })).status,
      400,
      'https only',
    );
    let ms = await (await import('./governance.mjs')).makeHosted(ad.b);
    const apollo = ms.missions[0].id;
    const ids = Object.fromEntries((await ad.b.val('web_directory')).map((p) => [p.name, p.id]));
    assert.equal(
      (await ld.b.inv('web_mission_person', { mission: apollo, account: ids.vic, on: true })).status,
      403,
      'a lead not on the Mission cannot change it',
    );
    await ad.b.val('web_mission_person', { mission: apollo, account: ids.lee, on: true });
    ms = await ld.b.val('web_mission_person', { mission: apollo, account: ids.vic, on: true });
    assert.equal(ms.missions[0].manage, true);
    assert.deepEqual(
      (await vw.b.val('web_missions')).missions.map((m) => [m.name, m.manage]),
      [['Apollo', false]],
    );
    assert.equal(
      (await vw.b.inv('web_mission_person', { mission: apollo, account: ids.pat, on: true })).status,
      403,
      'a Viewer cannot change a Mission',
    );
    assert.deepEqual((await pw.b.val('web_missions')).missions, [], 'not on it, not shown');
    await ld.b.val('web_mission_person', { mission: apollo, account: ids.vic, on: false });
    assert.deepEqual((await vw.b.val('web_missions')).missions, []);
    assert.deepEqual(
      (await ad.b.val('web_inventory')).people.find((p) => p.name === 'lee').missions.map((m) => m.name),
      ['Apollo'],
    );
    // Switches: locked account switches never turn on below Admin; only the Owner changes Admin switches.
    assert.equal(
      (await ad.b.inv('web_switch_set', { role: 'lead', perm: 'people_view', on: true, code: '123456' })).status,
      400,
    );
    assert.equal(
      (await ad.b.inv('web_switch_set', { role: 'admin', perm: 'audit_view', on: false, code: '123456' })).status,
      403,
    );
    // Roles: never the Owner, and an Admin never makes Admins.
    assert.equal((await ad.b.inv('web_role_set', { id: ids.owner, role: 'viewer', code: '123456' })).status, 400);
    assert.equal((await ad.b.inv('web_role_set', { id: ids.lee, role: 'admin', code: '123456' })).status, 403);
    await nextWindow();
    // The Owner lets Viewers link devices: everyone with that role is signed out so the new switch holds.
    const sw = await own.val('web_switch_set', {
      role: 'viewer',
      perm: 'devices_own',
      on: true,
      code: totp(en.secret, 1),
    });
    assert.equal(sw.grid.find((g) => g.role === 'viewer').perms.find((p) => p.perm === 'devices_own').on, true);
    assert.equal((await vw.b.state()).signedIn, false, 'a switch change signs that role out');
    assert.equal((await ld.b.state()).signedIn, true, 'other roles stay signed in');
    // An Admin makes a Power user a Viewer: they are signed out, and the inventory shows the new role.
    await ad.b.val('web_role_set', { id: ids.pat, role: 'viewer', code: totp(ad.secret, 1) });
    assert.equal((await pw.b.state()).signedIn, false);
    assert.equal((await ad.b.val('web_inventory')).people.find((p) => p.name === 'pat').role, 'viewer');
    const audit = await own.val('web_audit');
    assert.ok(
      audit.some((r) => r.what === 'role changed' && r.name === 'ada'),
      'the audit log names who changed the role',
    );
    assert.ok(audit.some((r) => r.what === 'switch on' && r.name === 'owner'));
    await (await import('./governance.mjs')).securityCases(own, ad, en, totp, ids.ada, data);
  } finally {
    await new Promise((r) => srv.close(r));
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test("who's on what, handoffs and Mission briefs", { skip }, async () => {
  const pg = (await import('pg')).default;
  const db = new pg.Client({ connectionString: DB, ...TLS_PG });
  await db.connect();
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-web-'));
  const port = 30000 + Math.floor(Math.random() * 20000);
  const origin = 'http://localhost:' + port;
  let setupCode = '';
  const log = console.log;
  console.log = (...a) => {
    const m = /setup code \(one time, 1 hour\): (\S+)/.exec(a.join(' '));
    if (m) setupCode = m[1];
  };
  const { start } = await import('../server/server.mjs');
  const srv = await start({
    DREAMSUITE_ORIGIN: origin,
    DATABASE_URL: DB,
    ...TLS_DB,
    DREAMSUITE_DATA: data,
    PORT: String(port),
    DREAMSUITE_CORE: CORE,
  });
  console.log = log;
  // One browser per person, each with its own cookie.
  const browser = () => {
    const b = { cookie: '', csrf: '' };
    b.call = async (p, body) => {
      const h = { Cookie: b.cookie, 'Content-Type': 'application/json', Origin: origin };
      if (b.csrf) h['X-CSRF-Token'] = b.csrf;
      const r = await fetch(origin + p, { method: 'POST', headers: h, body: JSON.stringify(body || {}) });
      const sc = r.headers.get('set-cookie');
      if (sc) b.cookie = sc.split(';')[0];
      return { status: r.status, json: await r.json().catch(() => null) };
    };
    b.state = async () => {
      const s = await (await fetch(origin + '/api/state', { headers: { Cookie: b.cookie } })).json();
      b.csrf = s.csrf || '';
      return s;
    };
    b.inv = (cmd, args) => b.call('/api/invoke/' + cmd, args);
    b.val = async (cmd, args) => {
      const r = await b.inv(cmd, args);
      assert.equal(r.status, 200, cmd + ': ' + JSON.stringify(r.json));
      return r.json.value;
    };
    return b;
  };
  // Joins one person from an invite link.
  const join = async (link, name) => {
    const b = browser();
    const en = (
      await b.call('/api/invite/start', { invite: link.split('#')[1], name, pass: 'a long passphrase for ' + name })
    ).json;
    assert.equal(
      (await b.call('/api/enrol/confirm', { pending: en.pending, code: totp(en.secret, -1) })).status,
      200,
      name,
    );
    await b.state();
    await agree(b.inv);
    return b;
  };
  const own = browser();
  try {
    const en = (await own.call('/api/setup/start', { setupCode, name: 'owner', pass: 'correct horse battery staple' }))
      .json;
    assert.equal(
      (await own.call('/api/enrol/confirm', { pending: en.pending, code: totp(en.secret, -1) })).status,
      200,
    );
    await own.state();
    await agree(own.inv);
    const lee = await join((await own.val('web_invite', { code: totp(en.secret, 0), role: 'lead' })).link, 'lee');
    const pat = await join((await own.val('web_invite', { code: totp(en.secret, 1), role: 'power' })).link, 'pat');
    await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
    const vic = await join((await own.val('web_invite', { code: totp(en.secret, 1), role: 'viewer' })).link, 'vic');
    const apollo = (await own.val('web_mission_make', { name: 'Apollo' })).missions[0].id;
    const { governance } = await import('./governance.mjs');
    await governance({ own, pat, vic, apollo, en, totp });
    const ids = Object.fromEntries((await own.val('web_directory')).map((p) => [p.name, p.id]));
    for (const n of ['lee', 'pat', 'vic'])
      await own.val('web_mission_person', { mission: apollo, account: ids[n], on: true });
    // REQUIREMENTS. Off on a fresh install: nothing answers until the Owner switches it on.
    assert.equal((await own.val('web_agile')).on, false);
    assert.equal((await own.val('web_whoami')).agile, false);
    assert.equal((await lee.inv('web_reqs', { mission: apollo })).status, 404);
    assert.equal((await lee.inv('web_agile_set', { on: true })).status, 403, 'only the Owner switches it');
    assert.equal((await own.val('web_agile_set', { on: true })).on, true);
    // Team roles: the lead makes vic (a Viewer) Product Owner and pat Tester. A Viewer has no story switches, but as
    // Product Owner vic decides on Apollo; pat (Power user) writes and tests.
    await lee.val('web_team_role', { mission: apollo, account: ids.vic, role: 'po' });
    await lee.val('web_team_role', { mission: apollo, account: ids.pat, role: 'tester' });
    assert.equal((await pat.inv('web_team_role', { mission: apollo, account: ids.pat, role: 'po' })).status, 403);
    let rq = await vic.val('web_reqs', { mission: apollo });
    assert.deepEqual(rq.may, { edit: true, decide: true, uat: true, manage: false });
    assert.equal(rq.my_team_role, 'Product Owner');
    assert.equal((await vic.inv('web_people')).status, 403, 'a team role never opens account data');
    // A story lands in the Inbox; a near copy is flagged, never merged by itself.
    const s1 = await pat.val('web_story_make', {
      mission: apollo,
      title: 'Sign in with a passkey',
      as_a: 'returning member',
      i_want: 'to sign in with a passkey',
      so_that: 'I never type a password',
      criteria: ['A passkey prompt shows on the sign-in page', 'Sign-in takes under 10 seconds'],
    });
    assert.deepEqual(s1.dupes, []);
    const s2 = await pat.val('web_story_make', {
      mission: apollo,
      title: 'Passkey sign in',
      i_want: 'sign in with passkey',
    });
    assert.deepEqual(
      s2.dupes.map((d) => d.id),
      [s1.id],
    );
    assert.equal((await pat.inv('web_story_move', { id: s1.id, place: 'backlog' })).status, 403, 'writers do not sort');
    assert.equal(
      (await vic.inv('web_story_make', { mission: apollo, title: 'k', details: 'sk-' + 'a'.repeat(40) })).status,
      400,
    );
    await vic.val('web_story_merge', { id: s2.id, into: s1.id });
    await vic.val('web_story_move', { id: s1.id, place: 'backlog' });
    const s3 = (
      await vic.val('web_story_make', {
        mission: apollo,
        kind: 'task',
        title: 'Write the sign-in tests',
        place: 'backlog',
      })
    ).id;
    await vic.val('web_story_rank', { id: s3, dir: 'top' });
    rq = await vic.val('web_reqs', { mission: apollo });
    const order = rq.stories.filter((t) => t.place === 'backlog').map((t) => t.id);
    assert.deepEqual(order, [s3, s1.id], 'ranked to the top');
    assert.equal(rq.stories.find((t) => t.id === s2.id).out_why, 'Duplicate of: Sign in with a passkey');
    assert.equal((await vic.inv('web_story_move', { id: s1.id, place: 'out' })).status, 400, 'out needs a reason');
    // Sprint: not ready without points; then planned, started, worked, closed.
    const sp = (
      await vic.val('web_sprint_make', {
        mission: apollo,
        name: 'Sprint 1',
        goal: 'Passkeys',
        starts: '2026-12-16',
        ends: '2026-12-30',
      })
    ).id;
    const nr = await vic.inv('web_story_move', { id: s1.id, place: 'sprint', sprint: sp });
    assert.equal(nr.status, 400);
    assert.match(nr.json.error, /story points/);
    await pat.val('web_story_set', { id: s1.id, points: 5 });
    await pat.val('web_story_set', { id: s3, points: 2 });
    await vic.val('web_story_move', { id: s1.id, place: 'sprint', sprint: sp });
    await vic.val('web_story_move', { id: s3, place: 'sprint', sprint: sp });
    await vic.val('web_sprint_set', { id: sp, state: 'active' });
    await vic.val('web_standup', { sprint: sp, words: 'Did the prompt. Next the tests. No blockers.' });
    await pat.val('web_story_move', { id: s1.id, place: 'sprint', col: 'done' });
    await vic.val('web_sprint_set', {
      id: sp,
      state: 'closed',
      review: 'Passkeys work.',
      retro: 'Tests came late.',
      actions: ['Write tests first'],
    });
    rq = await vic.val('web_reqs', { mission: apollo });
    const byId = Object.fromEntries(rq.stories.map((t) => [t.id, t]));
    assert.equal(byId[s1.id].place, 'uat', 'finished work goes to UAT');
    assert.equal(byId[s3].place, 'backlog', 'unfinished work goes back to the backlog');
    assert.equal(rq.sprints.velocity, 5);
    assert.ok(rq.stories.some((t) => t.source === 'retro' && t.title === 'Write tests first' && t.place === 'inbox'));
    // UAT: a fail with a note becomes an Inbox bug; release waits until every criterion passes.
    const [c1, c2] = byId[s1.id].criteria;
    await pat.val('web_uat_mark', { criterion: c1.id, result: 'pass' });
    await pat.val('web_uat_mark', { criterion: c2.id, result: 'fail', note: 'Took 14 seconds on the phone' });
    rq = await vic.val('web_reqs', { mission: apollo });
    const bug = rq.stories.find((t) => t.source === 'uat');
    assert.equal(bug.kind, 'bug');
    assert.equal(bug.parent, s1.id);
    assert.equal((await vic.inv('web_reqs_release', { mission: apollo, release: '1.0.0' })).status, 400);
    await pat.val('web_uat_mark', { criterion: c2.id, result: 'pass' });
    const rel = await vic.val('web_reqs_release', { mission: apollo, release: '1.0.0' });
    assert.equal(rel.released, 1);
    assert.match(rel.notes, /## New\n- Sign in with a passkey/);
    // Comments, timeline, export (spreadsheet cells never run as formulas).
    await pat.val('web_story_note', { id: s3, words: '=HYPERLINK("x") looks odd' });
    await pat.val('web_story_set', { id: s3, title: '=cmd|calc' });
    const one = await pat.val('web_story_get', { id: s3 });
    assert.ok(one.notes.some((n) => n.kind === 'comment'));
    const csv = (await pat.val('web_reqs_export', { mission: apollo, format: 'csv' })).body;
    assert.match((await import('../server/lib/stories.mjs')).cell(one.story.title), /"'=cmd\|calc"/);
    assert.doesNotMatch(csv, /cmd|calc|Apollo/);
    assert.equal(
      JSON.parse((await pat.val('web_reqs_export', { mission: apollo, format: 'json' })).body).stories.length,
      rq.stories.length,
    );
    // A Mission's own switch hides it; the Owner's switch hides it everywhere and keeps every story.
    await lee.val('web_mission_agile', {
      mission: apollo,
      agile: false,
      ready: 'Points and criteria',
      done_def: 'Tested',
    });
    assert.equal((await pat.inv('web_reqs', { mission: apollo })).status, 404);
    await lee.val('web_mission_agile', { mission: apollo, agile: true });
    await own.val('web_agile_set', { on: false });
    assert.equal((await pat.inv('web_story_get', { id: s3 })).status, 404);
    await own.val('web_agile_set', { on: true });
    assert.equal((await pat.val('web_reqs', { mission: apollo })).mission.done_def, 'Tested');
    // TEAM CHAT. Apollo's own chat holds everyone on Apollo; a message passes the guardrails, is stored sealed, counts
    // as unread for the others until they open it, and never reaches the audit log.
    const apolloChat = (await lee.val('web_chats')).find((c) => c.kind === 'mission');
    assert.equal(apolloChat.name, 'Apollo');
    await lee.val('web_chat_send', { chat: apolloChat.id, text: 'Hello team, the build is green.' });
    assert.equal(await pat.val('web_chat_unread'), 1);
    assert.equal(await lee.val('web_chat_unread'), 0, 'your own message is never unread');
    const seen = await pat.val('web_chat_open', { chat: apolloChat.id });
    assert.deepEqual(
      seen.messages.map((m) => [m.who, m.text, m.mine]),
      [['lee', 'Hello team, the build is green.', false]],
    );
    assert.equal(seen.keep_days, 7);
    assert.equal(await pat.val('web_chat_unread'), 0, 'opening marks it read');
    await (await import('./governance.mjs')).stableReads(db, pat, apolloChat);
    const raw = (await db.query('SELECT sealed FROM chat_messages')).rows[0].sealed;
    assert.ok(!raw.toString('latin1').includes('build is green'), 'stored sealed, never as text');
    for (const [text, why] of [
      ['```\nconst a = 1;\n```', /code/],
      ['const a = 1;\nlet b = 2;\nreturn a + b;', /code/],
      ['my key sk-ant-api03-' + 'x'.repeat(40), /key/],
      ['ssn 123-45-6789', /Social Security/],
      ['mail me at someone@example.com', /email/],
      ['card 4111 1111 1111 1111', /card/],
      ['x'.repeat(2001), /2000/],
    ]) {
      const r = await lee.inv('web_chat_send', { chat: apolloChat.id, text });
      assert.equal(r.status, 400, text.slice(0, 30));
      assert.match(r.json.error, why);
      assert.ok(!r.json.error.includes('123-45-6789') && !r.json.error.includes('sk-ant'), 'never echoes it');
    }
    // A direct chat is one per pair and only its two people read it.
    const dm = (await pat.val('web_chat_direct', { name: 'vic' })).id;
    assert.equal((await vic.val('web_chat_direct', { name: 'pat' })).id, dm, 'one direct chat per pair');
    await pat.val('web_chat_send', { chat: dm, text: 'Can you test the login page today?' });
    assert.notEqual((await lee.inv('web_chat_open', { chat: dm })).status, 200, 'not in that chat');
    assert.notEqual((await lee.inv('web_chat_send', { chat: dm, text: 'hi' })).status, 200);
    assert.equal((await lee.inv('web_chat_direct', { name: 'nobody' })).status, 404);
    // A group needs a name and at least two others; only a group can be left.
    assert.equal((await lee.inv('web_chat_group', { name: 'Testers', people: ['vic'] })).status, 400);
    const grp = (await lee.val('web_chat_group', { name: 'Testers', people: ['vic', 'pat'] })).id;
    assert.ok((await vic.val('web_chats')).some((c) => c.id === grp && c.name === 'Testers'));
    await vic.val('web_chat_leave', { chat: grp });
    assert.ok(!(await vic.val('web_chats')).some((c) => c.id === grp));
    assert.equal((await pat.inv('web_chat_leave', { chat: apolloChat.id })).status, 400);
    // Report hides a message at once; only chat_review (Owner, Admins) sees reports, then keeps or removes.
    const msg = seen.messages[0].id;
    await vic.val('web_chat_report', { id: msg });
    assert.equal((await pat.val('web_chat_open', { chat: apolloChat.id })).messages.length, 0, 'hidden for everyone');
    assert.equal((await pat.inv('web_chat_reports')).status, 403);
    assert.equal((await lee.inv('web_chat_review', { id: msg, keep: true })).status, 403);
    const reps = await own.val('web_chat_reports');
    assert.deepEqual(
      reps.map((r) => [r.who, r.reporter, r.text]),
      [['lee', 'vic', 'Hello team, the build is green.']],
    );
    await own.val('web_chat_review', { id: msg, keep: true });
    assert.equal((await pat.val('web_chat_open', { chat: apolloChat.id })).messages.length, 1, 'kept: shown again');
    await vic.val('web_chat_report', { id: msg });
    await own.val('web_chat_review', { id: msg, keep: false });
    assert.equal((await db.query('SELECT count(*)::int AS n FROM chat_messages WHERE id = $1', [msg])).rows[0].n, 0);
    // 7 days: an older message is never shown, and the delete job removes it for good.
    await pat.val('web_chat_send', { chat: apolloChat.id, text: 'An old note.' });
    await db.query("UPDATE chat_messages SET sent = now() - interval '8 days' WHERE chat = $1", [apolloChat.id]);
    assert.equal((await lee.val('web_chat_open', { chat: apolloChat.id })).messages.length, 0);
    await (await import('../server/lib/chat.mjs')).purge();
    assert.equal(
      (await db.query('SELECT count(*)::int AS n FROM chat_messages WHERE chat = $1', [apolloChat.id])).rows[0].n,
      0,
    );
    const chatAudit = JSON.stringify(await own.val('web_audit'));
    assert.match(chatAudit, /chat message sent/);
    assert.match(chatAudit, /chat message reported/);
    assert.ok(
      !chatAudit.includes('build is green') && !chatAudit.includes('login page'),
      'no message text in the audit log',
    );
    // A project PC, on Apollo, reports its open branch: name, commits not pushed, pushed or not. Nothing else
    // lands.
    await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
    const tower = device(origin);
    assert.equal(
      (await tower.pair((await own.val('web_pair_make', { code: totp(en.secret, 1) })).code, 'Tower')).status,
      200,
    );
    await own.val('web_mission_device', { mission: apollo, device: tower.id, on: true });
    let s = await tower.call('/api/link/sync', {
      info: {
        app: '1.4.0',
        mission: 'apollo',
        work: { branch: 'feature/sign-in', ahead: 2, pushed: true, code: 'secret()' },
      },
    });
    assert.equal(s.status, 200, JSON.stringify(s.json));
    assert.deepEqual(
      (await db.query('SELECT info FROM devices')).rows[0].info.work,
      { branch: 'feature/sign-in', ahead: 2, pushed: true },
      'only the three facts are kept',
    );
    assert.deepEqual(s.json.brief, { mission: 'Apollo', version: '', body: '', at: null }, 'no brief yet');
    // Work: a Viewer reads only; a Power user adds; bad branch names and secrets are refused.
    assert.equal((await vic.inv('web_work_make', { mission: apollo, title: 'Nope' })).status, 403);
    assert.equal((await pat.inv('web_work_make', { mission: apollo, title: 'Sign-in', branch: '../etc' })).status, 400);
    assert.equal(
      (await pat.inv('web_work_make', { mission: apollo, title: 'token ghp_' + 'a'.repeat(36) })).status,
      400,
      'a token in a title is refused',
    );
    let b = await pat.val('web_work_make', {
      mission: apollo,
      title: 'Sign-in page',
      owner: ids.pat,
      device: tower.id,
      branch: 'feature/sign-in',
    });
    const w = b.items[0];
    assert.deepEqual([w.stage, w.owner.name, w.device.name, w.evidence.level], ['dev', 'pat', 'Tower', 'warn']);
    assert.match(w.evidence.words, /2 commits on Tower not pushed yet/);
    await tower.call('/api/link/sync', {
      info: { app: '1.4.0', mission: 'apollo', work: { branch: 'feature/sign-in', ahead: 0, pushed: true } },
    });
    assert.equal(
      (await vic.val('web_board', { mission: apollo })).items[0].evidence.level,
      'ok',
      'a Viewer reads the board',
    );
    assert.equal((await vic.val('web_board', { mission: apollo })).edit, false);
    // Handoff: offered with why and what is owed, accepted only by the person it waits on.
    assert.equal((await pat.inv('web_handoff', { id: w.id, to: ids.lee, why: '' })).status, 400, 'a reason is needed');
    b = await pat.val('web_handoff', {
      id: w.id,
      to: ids.lee,
      why: 'Pat is out Friday',
      owed: 'Tests for the sign-in form',
    });
    assert.equal(b.items[0].handoff.to.name, 'lee');
    assert.equal((await vic.inv('web_handoff_answer', { id: w.id, accept: true })).status, 403);
    assert.equal((await lee.val('web_my_work')).waiting.length, 1);
    const mine = await lee.val('web_handoff_answer', { id: w.id, accept: true });
    assert.deepEqual([mine.mine.length, mine.waiting.length], [1, 0]);
    b = await lee.val('web_work_set', { id: w.id, stage: 'preprod' });
    assert.equal(b.items[0].stage, 'preprod');
    assert.deepEqual(b.items[0].events.map((e) => e.words).slice(0, 2), [
      'Moved to Pre-production',
      'Accepted: lee owns it now',
    ]);
    const rep = await vic.val('web_report');
    assert.deepEqual(
      [rep.missions[0].name, rep.missions[0].counts.preprod, rep.missions[0].items[0].owner.name],
      ['Apollo', 1, 'lee'],
    );
    // Brief: a lead saves versions; a Power user suggests; a Viewer only reads; keys are refused.
    assert.equal((await vic.inv('web_brief_save', { mission: apollo, body: 'x' })).status, 403);
    assert.equal(
      (await lee.inv('web_brief_save', { mission: apollo, body: '-----BEGIN OPENSSH PRIVATE KEY-----\nabc' })).status,
      400,
    );
    let br = await lee.val('web_brief_save', {
      mission: apollo,
      body: 'Apollo is a sign-in service.\nFor small teams.',
      note: 'first',
    });
    assert.equal(br.current.body, 'Apollo is a sign-in service.\nFor small teams.');
    br = await pat.val('web_brief_suggest', {
      mission: apollo,
      body: 'Apollo is a sign-in service with passkeys.',
      note: 'passkeys',
    });
    assert.equal(br.suggestions.length, 1);
    assert.equal(br.edit, false);
    br = await lee.val('web_brief_answer', { id: br.suggestions[0].id, accept: true });
    assert.equal(br.current.body, 'Apollo is a sign-in service with passkeys.');
    assert.equal(br.versions.length, 2, 'the old version is kept');
    assert.equal(
      (await vic.val('web_brief_version', { id: br.versions[1].id })).body,
      'Apollo is a sign-in service.\nFor small teams.',
    );
    // A linked PC gets the brief for its open Mission, then only the version once it has it.
    s = await tower.call('/api/link/sync', { info: { app: '1.4.0', mission: 'Apollo' } });
    assert.equal(s.json.brief.body, 'Apollo is a sign-in service with passkeys.');
    s = await tower.call('/api/link/sync', {
      info: { app: '1.4.0', mission: 'Apollo' },
      brief_have: s.json.brief.version,
    });
    assert.equal(s.json.brief.body, null, 'no text when the PC holds that version');
    // An agent on the PC suggests through DreamSuite: it waits for a person's yes; a key in it is refused.
    s = await tower.call('/api/link/sync', {
      info: { app: '1.4.0', mission: 'Apollo' },
      suggestions: [{ mission: 'Apollo', body: 'Add: AKIA' + 'ABCDEFGHIJKLMNOP', note: 'x' }],
    });
    assert.equal(s.json.said[0].ok, false);
    s = await tower.call('/api/link/sync', {
      info: { app: '1.4.0', mission: 'Apollo' },
      suggestions: [
        {
          mission: 'Apollo',
          body: 'Apollo is a sign-in service with passkeys and magic links.',
          note: 'from the agent',
        },
      ],
    });
    assert.equal(s.json.said[0].ok, true, JSON.stringify(s.json.said));
    br = await lee.val('web_brief', { mission: apollo });
    assert.equal(br.suggestions[0].agent, true);
    assert.match(br.suggestions[0].by, /Tower/);
    assert.equal(br.current.body, 'Apollo is a sign-in service with passkeys.', 'nothing changes before a yes');
    br = await lee.val('web_brief_answer', { id: br.suggestions[0].id, accept: false });
    assert.equal(br.suggestions.length, 0);
    // A person not on the Mission sees none of it.
    const audit = JSON.stringify(await own.val('web_audit'));
    assert.match(audit, /brief suggestion declined/);
    assert.ok(!audit.includes('passkeys'), 'no brief text in the audit log');
    // Deleting a Mission: only an archived one, by an Owner or Admin, with its name typed exactly and a fresh 2FA Auth
    // Code; its work, timeline, briefs, people and devices go with it, and the audit log says so.
    assert.equal(
      (await lee.inv('web_mission_delete', { id: apollo, name: 'Apollo', code: '123456' })).status,
      403,
      'a lead cannot delete',
    );
    assert.equal(
      (await own.inv('web_mission_delete', { id: apollo, name: 'Apollo', code: '123456' })).status,
      400,
      'not archived yet',
    );
    if (PQ_OK) await (await import('./governance.mjs')).syncHosting(own, apollo, tower, en, totp, pat);
    await own.val('web_mission_set', { id: apollo, archived: true });
    assert.equal(
      (await own.inv('web_mission_delete', { id: apollo, name: 'apollo', code: '123456' })).status,
      400,
      'the name must match exactly',
    );
    assert.equal(
      (await own.inv('web_mission_delete', { id: apollo, name: 'Apollo', code: '000000' })).status,
      400,
      'a wrong code',
    );
    await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
    const left = await own.val('web_mission_delete', { id: apollo, name: 'Apollo', code: totp(en.secret, 1) });
    assert.equal(left.missions.length, 0);
    for (const t of [
      'work',
      'work_events',
      'mission_briefs',
      'mission_people',
      'mission_devices',
      'stories',
      'sprints',
      'story_criteria',
      'story_notes',
      'standups',
      'tickets',
      'ticket_notes',
      'desk_areas',
    ])
      assert.equal((await db.query('SELECT count(*)::int AS n FROM ' + t)).rows[0].n, 0, t + ' emptied');
    assert.match(JSON.stringify(await own.val('web_audit')), /mission deleted/);
  } finally {
    await db.end();
    await new Promise((r) => srv.close(r));
    fs.rmSync(data, { recursive: true, force: true });
  }
});
