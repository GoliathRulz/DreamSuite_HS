// portfolio.test.mjs - the Portfolio Dashboard and Clients end to end against a real PostgreSQL and the real core
// add-on: who may see the dashboard and which Missions, health and its reason, the burndown, velocity, say/do and
// cycle time from the database's own story and sprint times, bugs and UAT, gate results a linked PC reported, and
// Clients: the Owner's switch, flex fields of each kind, required fields, values sealed in the database, titles only
// for everyone else, the client filter and the audit log without values. Needs DREAMSUITE_TEST_DB and the add-on,
// like web.test.mjs; without them it skips.
// Flow: node --test test/ -> start() on a free port -> fetch like a browser would.
// Section 508 reports from a linked PC ride along (lib/s508.mjs, migration 11).
// Works with: web/server/lib/portfolio.mjs, lib/clients.mjs, lib/sealbox.mjs, lib/s508.mjs, lib/db.mjs.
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

test('the Portfolio Dashboard and Clients', { skip }, async () => {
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
    b.agree = async () => b.val('web_rules_accept', { version: (await b.val('web_rules')).version });
    b.get = (p) => fetch(origin + p, { headers: { Cookie: b.cookie } });
    return b;
  };
  // Joins one person from an invite link and accepts the Rules of Behavior.
  const join = async (link, name) => {
    const b = browser();
    const en = (
      await b.call('/api/invite/start', { invite: link.split('#')[1], name, pass: 'a long passphrase for ' + name })
    ).json;
    assert.equal((await b.call('/api/enrol/confirm', { pending: en.pending, code: totp(en.secret, -1) })).status, 200);
    await b.state();
    await b.agree();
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
    await own.agree();
    // Mission leads get the dashboard switch (a role's open sessions end when its switches change, so first).
    await own.val('web_switch_set', { role: 'lead', perm: 'portfolio_view', on: true, code: totp(en.secret, 0) });
    const lee = await join((await own.val('web_invite', { code: totp(en.secret, 1), role: 'lead' })).link, 'lee');
    await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
    const vic = await join((await own.val('web_invite', { code: totp(en.secret, 1), role: 'viewer' })).link, 'vic');
    const apollo = (await own.val('web_mission_make', { name: 'Apollo' })).missions[0].id;
    await own.val('web_mission_make', { name: 'Zeus' });
    const ids = Object.fromEntries((await own.val('web_directory')).map((p) => [p.name, p.id]));
    for (const n of ['lee', 'vic']) await own.val('web_mission_person', { mission: apollo, account: ids[n], on: true });

    // WHO SEES IT: the Owner every Mission; nobody else until the Owner gives a role the switch, then own Missions.
    let pf = await own.val('web_portfolio', {});
    assert.deepEqual(
      pf.missions.map((m) => [m.name, m.health]),
      [
        ['Apollo', 'none'],
        ['Zeus', 'none'],
      ],
    );
    assert.match(pf.missions[0].why, /Switch Requirements on/);
    assert.equal((await vic.inv('web_portfolio', {})).status, 403, 'not for Viewers');
    assert.deepEqual(
      (await lee.val('web_portfolio', {})).missions.map((m) => m.name),
      ['Apollo'],
      'own Missions only',
    );
    assert.equal((await own.inv('web_switch_set', { role: 'lead', perm: 'clients_manage', on: true })).status, 400);

    // REQUIREMENTS: a sprint with 8 points planned, 3 finished; times are set by the database on each move.
    await own.val('web_agile_set', { on: true });
    await lee.val('web_mission_agile', { mission: apollo, agile: true });
    const mk = async (title, extra) =>
      lee.val('web_story_make', {
        mission: apollo,
        title,
        as_a: 'member',
        i_want: title,
        so_that: 'it works',
        criteria: ['It works'],
        points: 3,
        place: 'backlog',
        ...extra,
      });
    const epic = await mk('Sign in', { kind: 'epic', points: null });
    const s1 = await mk('Passkeys', { parent: epic.id });
    const s2 = await mk('Magic links', { parent: epic.id, points: 5 });
    const sp = (await lee.val('web_sprint_make', { mission: apollo, name: 'Sprint 1', ends: '2099-01-01' })).id;
    for (const s of [s1, s2]) await lee.val('web_story_move', { id: s.id, place: 'sprint', sprint: sp });
    await lee.val('web_sprint_set', { id: sp, state: 'active' });
    await lee.val('web_story_move', { id: s1.id, place: 'sprint', col: 'doing' });
    await lee.val('web_story_move', { id: s1.id, place: 'sprint', col: 'done' });
    const times = (await db.query('SELECT started, finished FROM stories WHERE id = $1', [s1.id])).rows[0];
    assert.ok(times.started && times.finished, 'the database keeps when work started and finished');
    assert.equal(
      (await db.query('SELECT planned_points FROM sprints WHERE id = $1', [sp])).rows[0].planned_points,
      8,
      'planned points kept when the sprint starts',
    );
    pf = await own.val('web_portfolio', {});
    let ap = pf.missions.find((m) => m.name === 'Apollo');
    assert.equal(ap.health, 'on', ap.why);
    assert.equal(ap.sprint.planned, 8);
    assert.equal(ap.sprint.left, 5);
    assert.ok(ap.sprint.days.length >= 1);
    assert.equal(ap.cycleDays, 0);
    assert.deepEqual(ap.epics, [{ title: 'Sign in', done: 3, total: 8, pct: 38 }]);
    // An urgent bug puts it at risk, with the reason in words.
    await lee.val('web_story_make', { mission: apollo, kind: 'bug', title: 'Crash on start', priority: 1 });
    ap = (await own.val('web_portfolio', {})).missions.find((m) => m.name === 'Apollo');
    assert.equal(ap.health, 'risk');
    assert.match(ap.why, /1 top-priority bug is open/);
    assert.equal(ap.openBugs, 1);
    assert.equal(ap.bugs.length, 8);
    assert.equal(ap.bugs[7].found, 1, 'found this week');
    // Closing the sprint gives velocity and say/do.
    await lee.val('web_sprint_set', { id: sp, state: 'closed' });
    ap = (await own.val('web_portfolio', {})).missions.find((m) => m.name === 'Apollo');
    assert.deepEqual(ap.velocity, [{ name: 'Sprint 1', done: 3, planned: 8 }]);
    assert.equal(ap.sayDo, 38);
    assert.match(ap.why, /finished 38% of what they planned/);
    assert.equal(ap.sprint, null);

    // GATE RESULTS: a PC on Apollo reports counts; a PC whose person is not on Zeus cannot write Zeus.
    const { gateFromDevice } = await import('../server/lib/portfolio.mjs');
    await gateFromDevice({ account: ids.lee }, 'apollo', { runs: 12, passRate: 75, fixing: 2, extra: '<b>' });
    await gateFromDevice({ account: ids.lee }, 'Zeus', { runs: 9, passRate: 10 });
    pf = await own.val('web_portfolio', {});
    ap = pf.missions.find((m) => m.name === 'Apollo');
    assert.deepEqual([ap.gate.runs, ap.gate.passRate, ap.gate.fixing], [12, 75, 2]);
    assert.match(ap.why, /only 75% of this week's gate runs passed/);
    assert.equal(pf.missions.find((m) => m.name === 'Zeus').gate, null);

    // A late report must not overwrite newer evidence, even from another linked device.
    const checkedAt = Math.floor(Date.now() / 1000);
    for (const offset of [0, -90]) {
      await gateFromDevice({ account: ids.lee }, 'Apollo', {
        runs: 12,
        passRate: 75,
        fixing: 2,
        validation: {
          checkedAt: checkedAt + offset,
          current: true,
          complete: true,
          areas: { security: offset ? 'passed' : 'failed' },
        },
      });
    }
    const fresh = (await own.val('web_portfolio', {})).missions.find((m) => m.name === 'Apollo').validation;
    assert.equal(fresh.areas.security, 'failed');
    assert.equal(fresh.complete, false);
    assert.equal(fresh.checkedAt, checkedAt);
    // CLIENTS: off by default; only the Owner switches it; account switch, so a lead never manages it.
    assert.equal((await own.val('web_whoami')).clients, false);
    assert.equal((await own.inv('web_client_save', { title: 'Acme' })).status, 404);
    assert.equal((await lee.inv('web_clients')).status, 403);
    assert.equal((await own.inv('web_clients_switch', { on: true })).status, 200);
    await own.val('web_client_field', { n: 1, name: 'Contact phone', kind: 'text' });
    await own.val('web_client_field', {
      n: 2,
      name: 'Tier',
      kind: 'dropdown',
      choices: ['Gold', 'Silver'],
      required: true,
    });
    await own.val('web_client_field', { n: 3, name: 'Signed', kind: 'checkbox' });
    assert.equal((await own.inv('web_client_field', { n: 21, name: 'x', kind: 'text' })).status, 400);
    assert.equal(
      (await own.inv('web_client_field', { n: 4, name: 'x', kind: 'dropdown', choices: ['one'] })).status,
      400,
    );
    assert.equal(
      (await own.inv('web_client_save', { title: 'Acme', values: { 1: '555-0100' } })).status,
      400,
      'Tier required',
    );
    assert.equal(
      (await own.inv('web_client_save', { title: 'Acme', values: { 2: 'Bronze' } })).status,
      400,
      'only a listed choice',
    );
    let cv = await own.val('web_client_save', { title: 'Acme', values: { 1: '555-0100', 2: 'Gold', 3: 'yes' } });
    const acme = cv.clients[0];
    assert.deepEqual(acme.values, { 1: '555-0100', 2: 'Gold', 3: true });
    assert.equal((await own.inv('web_client_save', { title: 'acme', values: { 2: 'Gold' } })).status, 409);
    const raw = (await db.query('SELECT fields FROM clients WHERE id = $1', [acme.id])).rows[0].fields;
    assert.ok(!raw.toString('latin1').includes('555-0100'), 'values are sealed in the database');
    await own.val('web_mission_client', { mission: apollo, client: acme.id });
    const ml = await vic.val('web_missions');
    assert.equal(ml.missions.find((m) => m.id === apollo).client, 'Acme', 'a Viewer sees the title only');
    assert.ok(!JSON.stringify(ml).includes('555-0100'));
    pf = await own.val('web_portfolio', { client: acme.id });
    assert.deepEqual(
      pf.missions.map((m) => [m.name, m.client]),
      [['Apollo', 'Acme']],
    );
    assert.equal(pf.clients.length, 1);
    cv = await own.val('web_client_archive', { id: acme.id, archived: true });
    assert.equal(
      (await vic.val('web_missions')).missions.find((m) => m.id === apollo).client,
      '',
      'archived: no title',
    );
    const audit = JSON.stringify(await own.val('web_audit'));
    assert.match(audit, /client made/);
    assert.ok(!audit.includes('555-0100'), 'no value in the audit log');
    await own.val('web_clients_switch', { on: false });
    assert.equal((await own.val('web_portfolio', {})).clients, null);

    // SECTION 508 REPORTS: a run kept as sent and checked by its hash; a wrong hash, a key-shaped text and a Mission
    // the device's person is not on are refused; the report never changes; ticks are kept as first recorded; a badge
    // only for a passing run with all seven ticked, and none once a later run fails.
    const s5 = await import('../server/lib/s508.mjs');
    const pc = { id: 'dev-lee', account: ids.lee, name: 'Lee PC' };
    const runOf = (n, verdict, findings) => {
      const r = {
        runId: '2026121610000' + n + '-abc12' + n,
        verdict,
        sha256: '',
        name: 'Apollo',
        build: 'b' + n,
        started: new Date(Date.UTC(2026, 11, 16, 10, n)).toISOString(),
        screens: ['start'],
        sizes: ['desktop', 'phone'],
        optional: [],
        helpful: [],
        findings,
      };
      r.sha256 = s5.hashOf(r);
      return r;
    };
    const fault = {
      screen: 'start',
      size: 'phone',
      rule: 'S508-SCAN',
      tier: 'required',
      sc: '1.4.3',
      what: 'low contrast',
      target: '.x',
    };
    const r1 = runOf(1, 'fail', [fault]);
    for (const name of ['apollo', 'Apollo']) {
      assert.equal(
        await s5.fromDevice(pc, name, { text: JSON.stringify(r1), manual: {} }),
        r1.sha256,
        'Admin receipts include only stored evidence, including retries',
      );
    }
    const bad = Object.assign({}, runOf(2, 'pass', []), { sha256: 'a'.repeat(64) });
    assert.ok(!(await s5.fromDevice(pc, 'Apollo', { text: JSON.stringify(bad), manual: {} })));
    const keyed = runOf(3, 'pass', [Object.assign({}, fault, { tier: 'note', what: 'token=abcdefghijkl' })]);
    await s5.fromDevice(pc, 'Apollo', { text: JSON.stringify(keyed), manual: {} });
    await s5.fromDevice(pc, 'Zeus', { text: JSON.stringify(runOf(4, 'pass', [])), manual: {} });
    let rl = await vic.val('web_s508_list');
    assert.deepEqual(
      rl.reports.map((r) => [r.missionName, r.runId, r.verdict]),
      [['Apollo', r1.runId, 'fail']],
      'only the good run on a Mission the person is on',
    );
    const ticks = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [n, { by: 'Lee', at: '2026-12-16T10:30:00Z' }]));
    const r5 = runOf(5, 'pass', []);
    await s5.fromDevice(pc, 'Apollo', { text: JSON.stringify(r5), manual: { 1: ticks[1] } });
    const id5 = (await vic.val('web_s508_list')).reports[0].id;
    let rep = await vic.val('web_s508_report', { id: id5 });
    assert.equal(rep.verified, true);
    assert.equal(rep.badge.ok, false);
    assert.match(rep.badge.why, /items 2, 3, 4, 5, 6, 7 not ticked/);
    const changed = { ...r5, build: 'other' };
    changed.sha256 = s5.hashOf(changed);
    await s5.fromDevice(pc, 'Apollo', { text: JSON.stringify(changed), manual: { 2: ticks[2] } });
    assert.match((await vic.val('web_s508_report', { id: id5 })).badge.why, /items 2, 3, 4, 5, 6, 7 not ticked/);
    await s5.fromDevice(pc, 'Apollo', {
      text: JSON.stringify(r5),
      manual: Object.assign({}, ticks, { 1: { by: 'Someone else', at: '2026-12-16T11:00:00Z' } }),
    });
    rep = await vic.val('web_s508_report', { id: id5 });
    assert.equal(rep.manual[0].by, 'Lee', 'a tick is kept as first recorded');
    assert.equal(rep.badge.ok, true);
    const bdg = await vic.val('web_s508_badge', { id: id5, design: 3 });
    assert.ok(!bdg.svg.includes(r5.name));
    assert.equal(JSON.parse(bdg.svg.match(/<metadata>(.*?)<\/metadata>/)[1]).build, 'Verified build');
    assert.ok(bdg.svg.includes(r5.runId) && /not certified/.test(bdg.svg));
    assert.equal((await vic.inv('web_s508_badge', { id: id5, design: 11 })).status, 400);
    await assert.rejects(db.query("UPDATE s508_reports SET verdict = 'pass' WHERE id = $1", [id5]), /never changed/);
    await s5.fromDevice(pc, 'Apollo', { text: JSON.stringify(runOf(6, 'fail', [fault])), manual: {} });
    assert.equal(
      (await vic.inv('web_s508_badge', { id: id5, design: 3 })).status,
      409,
      'a later failed run holds badges',
    );
    assert.equal((await vic.inv('web_s508_report', { id: '999999' })).status, 404);
    const a5 = JSON.stringify(await own.val('web_audit'));
    assert.match(a5, /section 508 report kept/);
    assert.match(a5, /section 508 report refused/);
    assert.ok(!a5.includes('abcdefghijkl'), 'no key-shaped text in the audit log');

    // AI CONNECTIONS (lib/ai.mjs, migration 12): a linked PC's lights, connection events and AI requests.
    const ai = await import('../server/lib/ai.mjs');
    const devId = 'ab'.repeat(12);
    await db.query(
      "INSERT INTO devices (id, account, name, pubkey, seen) VALUES ($1, $2, 'Lee PC', 'test-key-ai', now())",
      [devId, ids.lee],
    );
    const t0 = Math.floor(Date.now() / 1000) - 3600;
    const ev = (dt, agent, event, reason, mission) => ({ at: t0 + dt, agent, event, reason, mission });
    await ai.fromDevice({ id: devId, account: ids.lee }, '1.12.2', {
      agents: { claudecode: 'green', codex: 'yellow', bogus: 'green' },
      states: { claudecode: 'active', codex: 'idle', ollama: 'empty', bogus: 'active', claude: 'untrusted' },
      missions: [
        { name: 'Apollo', listed: true, lights: { claudecode: 'green', codex: 'yellow' } },
        { name: 'Zeus', listed: false, lights: { claudecode: 'yellow' } },
      ],
      events: [
        ev(0, 'claudecode', 'connected', '', 'Apollo'),
        ev(600, 'claudecode', 'lost', 'no_answer', 'Apollo'),
        ev(660, 'claudecode', 'back', '', 'Apollo'),
        ev(900, 'codex', 'connected', '', 'Apollo'),
        ev(1200, 'codex', 'closed', '', 'Apollo'),
        ev(1300, 'codex', 'failed', 'wrong_project', 'Apollo'),
        ev(1400, 'gemini', 'connected', 'C:\\Users\\lee', 'Zeus'),
        ev(1500, 'claudecode', 'nonsense', '', 'Apollo'),
      ],
      uses: [
        { at: t0 + 100, agent: 'claudecode', action: 'push_branch', outcome: 'done', mission: 'Apollo' },
        { at: t0 + 200, agent: 'claudecode', action: 'open_pull_request', outcome: 'failed', mission: 'Apollo' },
        { at: t0 + 300, agent: 'codex', action: 'push_branch', outcome: 'refused', mission: 'Apollo' },
        { at: t0 + 400, agent: 'codex', action: 'rm -rf /', outcome: 'done', mission: 'Apollo' },
        { at: t0 + 500, agent: 'claudecode', action: 'deploy_render', outcome: 'done', mission: 'Zeus' },
      ],
    });
    const stored = (await db.query('SELECT reason FROM ai_events ORDER BY at')).rows.map((r) => r.reason);
    assert.equal(stored.length, 7, 'an unknown event is dropped');
    assert.ok(!stored.some((r) => r.includes('Users')), 'a reason outside the fixed list is emptied');
    assert.equal((await db.query('SELECT 1 FROM ai_uses')).rows.length, 4, 'an action that is not a word is dropped');
    // The same report again adds nothing (a PC resends after a restart).
    await ai.fromDevice({ id: devId, account: ids.lee }, '1.12.2', {
      events: [ev(0, 'claudecode', 'connected', '', 'Apollo')],
      uses: [{ at: t0 + 100, agent: 'claudecode', action: 'push_branch', outcome: 'done', mission: 'Apollo' }],
    });
    assert.equal((await db.query('SELECT 1 FROM ai_events')).rows.length, 7);
    assert.equal((await vic.inv('web_ai', {})).status, 403, 'not for Viewers');
    let av = await own.val('web_ai', { days: 1 });
    assert.deepEqual(av.now.find((d) => d.agents.codex)?.states, {
      claudecode: 'active',
      codex: 'idle',
      ollama: 'empty',
    });
    assert.equal(av.tiles.connected.now, 1, 'Claude Code is green now: ' + JSON.stringify(av.now));
    assert.equal(av.tiles.success.value, 67, 'done 2 of done plus failed 3; refused left out');
    assert.match(av.tiles.success.note, /only 3 so far/);
    assert.equal(av.outcomes.refused, 1);
    const cc = av.stability.find((r) => r.agent === 'claudecode');
    assert.deepEqual([cc.connections, cc.drops, cc.recovered, cc.drop_minutes], [1, 1, 1, [1]]);
    const cx = av.stability.find((r) => r.agent === 'codex');
    assert.deepEqual([cx.closed, cx.drops], [1, 0], 'a normal close is not a drop');
    assert.equal(av.activity_total, av.activity.length, 'the page says how many requests the period holds');
    // Stability is a cohort: a connection opened before the period that drops in it is counted apart.
    const co = ai.sessions(
      [
        { t: 10, event: 'connected' },
        { t: 110, event: 'lost' },
        { t: 120, event: 'connected' },
        { t: 130, event: 'lost' },
        { t: 140, event: 'back' },
        { t: 150, event: 'lost' },
        { t: 200, event: 'connected' },
      ],
      100,
      300,
    );
    assert.deepEqual([co.starts, co.startsLost, co.carryDrops, co.drops], [2, 1, 1, 3]);
    assert.ok(
      av.improve.some((f) => f.kind === 'wrong_project'),
      JSON.stringify(av.improve),
    );
    assert.ok(av.now[0].person === 'lee' && av.activity.some((a) => a.person === 'lee'), 'the Owner sees names');
    assert.ok(!JSON.stringify(av).includes('Users'), 'no path reaches the page');
    // A lead with the switch sees Apollo (their Mission) and not Zeus.
    const lv = await lee.val('web_ai', { days: 1 });
    assert.ok(
      lv.activity.length === 3 && lv.activity.every((a) => a.mission === 'Apollo'),
      JSON.stringify(lv.activity),
    );
    assert.ok(lv.now[0].missions.every((m) => m.name === 'Apollo'));
    assert.ok(
      lv.activity.every((a) => a.person === ''),
      'names only for people_view',
    );
    // A teammate's PC is visible only while both people share an active Mission.
    const peer = 'cd'.repeat(12);
    await db.query(
      "INSERT INTO devices (id, account, name, pubkey, seen) VALUES ($1, $2, 'Vic PC', 'peer-key-ai', now())",
      [peer, ids.vic],
    );
    const peerVisible = async () => (await lee.val('web_ai', { days: 1 })).now.some((r) => r.pc === 'Vic PC');
    assert.equal(await peerVisible(), true, 'active teammate');
    await db.query('UPDATE missions SET archived=now() WHERE id=$1', [apollo]);
    assert.equal(await peerVisible(), false, 'archived membership');
    await db.query('UPDATE missions SET archived=NULL WHERE id=$1', [apollo]);
    await db.query('DELETE FROM mission_people WHERE mission=$1 AND account=$2', [apollo, ids.vic]);
    assert.equal(await peerVisible(), false, 'unrelated device');
    assert.ok(!(await lee.val('web_ai', {})).access.some((x) => x.device === peer));
    // A device snapshot and decisions stay separate from successful executions.
    assert.equal(av.access.find((x) => x.device === devId).grants, null);
    const permit = { agent: 'codex', action: 'report_run', remaining: 123, detail: 'PRIVATE' };
    await ai.fromDevice({ id: devId }, '1.12.4', {
      agents: { codex: 'green' },
      grants: [permit, { ...permit, action: 'deploy_aws' }, { ...permit, remaining: 0 }],
      uses: ['asked', 'granted', 'reused', 'revoked'].map((outcome) => ({
        at: t0 + 500,
        agent: 'codex',
        action: 'report_run',
        outcome,
        mission: 'Apollo',
      })),
    });
    const updated = await own.val('web_ai', { days: 1 });
    const snapshotPC = updated.access.find((x) => x.device === devId);
    assert.equal(snapshotPC.grants.length, 1);
    assert.equal(snapshotPC.grants[0].action, 'report_run');
    assert.ok(!JSON.stringify(snapshotPC).includes('PRIVATE'));
    assert.equal(updated.tiles.success.value, 67);
    for (const outcome of ['asked', 'granted', 'reused', 'revoked'])
      assert.ok(updated.activity.some((x) => x.device === devId && x.outcome === outcome));
    await ai.fromDevice({ id: devId }, '1.12.4', { agents: {}, grants: [] });
    assert.deepEqual((await own.val('web_ai', {})).access.find((x) => x.device === devId).grants, []);
    await ai.fromDevice({ id: devId }, '1.12.4', { agents: { codex: 'green' }, states: { codex: 'active' } });
    // A device can keep syncing after the operator switches off AI reporting.
    await db.query("UPDATE devices SET ai=jsonb_set(ai,'{access,received}','1'::jsonb) WHERE id=$1", [devId]);
    const stale = (await own.val('web_ai', {})).now.find((d) => d.pc === 'Lee PC');
    assert.equal(stale.reported, 0);
    assert.deepEqual(stale.states, {});
    // An offline PC shows no data, not a failure.
    await db.query("UPDATE devices SET seen = now() - interval '1 hour' WHERE id = $1", [devId]);
    av = await own.val('web_ai', { days: 1 });
    assert.deepEqual([av.now[0].online, av.now[0].missions.length, av.tiles.connected.now], [false, 0, 0]);
  } finally {
    await db.end();
    await new Promise((r) => srv.close(r));
    fs.rmSync(data, { recursive: true, force: true });
  }
});
