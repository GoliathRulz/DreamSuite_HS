// link-e2e.mjs - the desktop app's own link code (src-tauri/src/link.rs, through the ignored Rust test
// the_link_against_a_running_web_admin) against a real web Admin: this script starts the server on localhost with an
// empty test database, makes the owner and a Mission with one AI review ask waiting, makes a pairing code, runs the
// Rust test (which answers the ask and suggests a story), and meanwhile asks the paired
// "Tower" for a push_branch job and approves it; at the end it checks the job's result landed and the device is gone.
// Run: DREAMSUITE_TEST_DB=postgresql://... node test/link-e2e.mjs (from web/). Not part of npm test: it builds Rust.
// Flow: build device -> start() -> setup + confirm -> web_pair_make -> cargo test with the test pairing code ->
// poll web_devices -> web_job_ask + web_job_approve -> check web_devices and the audit log.
// Works with: web/server/server.mjs, web/server/lib/link.mjs, src-tauri/src/lib.rs (tests), src-tauri/src/link.rs.
import { adminReady } from './admin-ready.mjs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// This folder and the throwaway test database; the test stops when none is given.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DB = process.env.DREAMSUITE_TEST_DB;
if (!DB) {
  console.error('set DREAMSUITE_TEST_DB to an empty PostgreSQL database');
  process.exit(2);
}

// RFC 6238 code for a base32 secret at a step offset from now.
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

// Build before starting Admin so compilation consumes neither the pairing code lifetime nor the sync deadline.
const deviceTest = [
  'test',
  '--manifest-path',
  path.join(HERE, '..', '..', 'src-tauri', 'Cargo.toml'),
  '-p',
  'dreamsuite-hs',
  '--lib',
  'the_link_against_a_running_web_admin',
];
const build = spawnSync('cargo', [...deviceTest, '--no-run'], { stdio: 'inherit' });
if (build.error) throw build.error;
assert.equal(build.status, 0, 'build the Rust device before pairing');

const pg = (await import('pg')).default;
const admin = new pg.Client({ connectionString: DB });
await admin.connect();
await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
await admin.end();
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-e2e-'));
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
  DREAMSUITE_DATA: data,
  PORT: String(port),
  DREAMSUITE_CORE: path.join(HERE, '..', 'server', 'native', 'dreamsuite.node'),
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
let code;
try {
  await adminReady();
  const en = (await call('/api/setup/start', { setupCode, name: 'owner', pass: 'correct horse battery staple' })).json;
  assert.equal((await call('/api/enrol/confirm', { pending: en.pending, code: totp(en.secret, -1) })).status, 200);
  const csrf = (await (await fetch(origin + '/api/state', { headers: { Cookie: cookie } })).json()).csrf;
  const inv = async (cmd, args) => {
    const r = await call('/api/invoke/' + cmd, args, csrf);
    if (r.status !== 200) throw new Error(cmd + ': ' + JSON.stringify(r.json));
    return r.json.value;
  };
  // Every person accepts the Rules of Behavior before any other command answers.
  await inv('web_rules_accept', { version: (await inv('web_rules')).version });
  // dream-street, with its Help desk, AI review and Requirements on, two tickets and one ask for a brief waiting
  const ms = (await inv('web_mission_make', { name: 'dream-street' })).missions;
  const ds = ms.find((m) => m.name === 'dream-street').id;
  const me = (await inv('web_directory')).find((p) => p.name === 'owner').id;
  await inv('web_mission_person', { mission: ds, account: me, on: true });
  await inv('web_review_switch', { mission: ds, on: true });
  await inv('web_agile_set', { on: true });
  await inv('web_mission_agile', { mission: ds, agile: true });
  const t1 = await inv('web_ticket_file', {
    mission: ds,
    title: 'Sign in freezes on phone',
    body: 'Write to me at sam@example.com',
  });
  const t2 = await inv('web_ticket_file', { mission: ds, title: 'Sign in freezes on tablet' });
  await inv('web_review_ask', { mission: ds, kind: 'brief', tickets: [t1.id, t2.id], title: 'Freezes' });
  const pc = await inv('web_pair_make', { code: totp(en.secret, 0) });
  const report = {
    runId: '20261216100001-abc121',
    verdict: 'pass',
    name: 'dream-street',
    build: 'b42',
    started: '2026-12-16T10:01:00Z',
    screens: ['start'],
    sizes: ['desktop', 'phone'],
    optional: [],
    helpful: [],
    findings: [],
  };
  report.sha256 = (await import('../server/lib/s508.mjs')).hashOf(report);
  const rust = spawn('cargo', [...deviceTest, '--', '--ignored', '--nocapture'], {
    env: { ...process.env, DS_LINK_ORIGIN: origin, DS_LINK_REPORT: JSON.stringify(report), DS_LINK_CODE: pc.code },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  rust.stdout.on('data', (d) => {
    out += d;
  });
  rust.stderr.on('data', (d) => {
    out += d;
  });
  let stopped = false;
  const ended = new Promise((resolve) => {
    rust.on('close', (code) => {
      stopped = true;
      resolve(code);
    });
  });
  // waits for the Rust side's Tower to show up on, then asks for a job and approves it with a made-up 6-digit code
  // (the device side here is the test, which takes any code; the app itself checks it against its vault)
  let tower = null;
  for (let i = 0; i < 600 && !tower && !stopped; i++) {
    await new Promise((r) => setTimeout(r, 500));
    tower = (await inv('web_devices')).devices.find((d) => d.name === 'Tower' && d.online);
  }
  assert.ok(tower, 'the Rust device paired and synced');
  assert.equal(tower.info.mission, 'dream-street');
  const asked = await inv('web_job_ask', { id: tower.id, action: 'push_branch' });
  await inv('web_job_approve', { job: asked.devices[0].jobs[0].id, code: '246810' });
  code = await ended;
  if (code !== 0) {
    console.error(out.split('\n').slice(-40).join('\n'));
    throw new Error('the Rust side failed');
  }
  const audit = JSON.stringify(await inv('web_audit'));
  assert.match(audit, /device job done/);
  assert.match(audit, /ai review answered/);
  assert.match(audit, /story suggested by agent/);
  const saved = (await inv('web_s508_list')).reports.find((item) => item.runId === report.runId);
  assert.equal(saved.missionName, 'dream-street');
  assert.equal(saved.verdict, 'pass');
  // Follow this same signed device report into the authenticated Admin table and details.
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const at = cookie.indexOf('=');
    await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: origin }]);
    const page = await context.newPage();
    await page.goto(origin + '/web/s508.html');
    const row = page.locator('#s5-rows tr').filter({ hasText: report.runId });
    await row.waitFor({ timeout: 10000 });
    assert.match(await row.innerText(), /b42/);
    await row.getByRole('button').press('Enter');
    await page.locator('#s5-r-t').filter({ hasText: 'dream-street, build b42' }).waitFor({ timeout: 10000 });
  } finally {
    await browser.close();
  }
  const rv = await inv('web_review', { mission: ds });
  assert.equal(rv.asks[0].state, 'answered');
  assert.equal(rv.asks[0].device, 'Tower');
  assert.match(audit, /device unlinked/);
  assert.equal((await inv('web_devices')).devices.length, 0, 'the device unlinked itself');
  console.log(
    'link e2e: the desktop link code paired, synced, answered an AI review ask, suggested a story, ran an approved job, reported it and unlinked against a real web Admin',
  );
} finally {
  await new Promise((r) => srv.close(r));
  fs.rmSync(data, { recursive: true, force: true });
}
