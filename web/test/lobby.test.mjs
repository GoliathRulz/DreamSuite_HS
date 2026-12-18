// Client Lobby authorization, sealed drafts, workflow and reporting regression tests.
// Flow: create isolated fixtures in the disposable test database and check both sides of the API.
// Works with: lobby.mjs, db.mjs and clients.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as db from '../server/lib/db.mjs';
import { start } from '../server/lib/clients.mjs';
import { load } from '../server/lib/core.mjs';
import { lobby } from '../server/lib/lobby.mjs';

// Run only against the explicit disposable test database.
const url = process.env.DREAMSUITE_TEST_DB;
test('client submissions, isolation, EA review, reporting and joint acceptance', { skip: !url }, async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-lobby-'));
  db.open({
    db: url,
    dbSsl: process.env.DREAMSUITE_TEST_DB_CA ? 'require' : undefined,
    dbCa: process.env.DREAMSUITE_TEST_DB_CA ? fs.readFileSync(process.env.DREAMSUITE_TEST_DB_CA, 'utf8') : undefined,
  });
  try {
    load();
    await db.migrate();
    start({ data });
    const roles = ['admin', 'client', 'client', 'viewer'];
    const users = roles.map((role) => ({
      id: randomBytes(12).toString('hex'),
      role,
      vault: {
        stepUp(code) {
          if (code !== 'fixture') throw Error('factor');
        },
      },
    }));
    for (const u of users) await db.q('INSERT INTO accounts(id,name,role) VALUES($1,$1,$2)', [u.id, u.role]);
    const [staff, a, b, v] = users;
    const call = (u, args = {}) => lobby(u, args, '');
    await db.q(
      "INSERT INTO admin_settings(key,value,set_by) VALUES('clients','true',$1) ON CONFLICT(key) DO UPDATE SET value='true'",
      [staff.id],
    );
    const form = {
      title: 'Stock count',
      program: 'Warehouse',
      need: 'Remove duplicate counts',
      stakeholders: 'Store leads',
      first: 'Scan cartons',
      success: 'Count each carton once',
    };
    await assert.rejects(call(v));
    await assert.rejects(call(a, { as: b.id }));
    await assert.rejects(call(a, { action: 'submit', form: {} }));
    const key = randomBytes(12).toString('hex');
    const send = (u, action, version, opts = {}) => call(u, { action, id: key, version, code: 'fixture', ...opts });
    await send(a, 'draft', 0, { form, cursor: 'need' });
    assert.equal((await call(a)).requests[0].cursor, 'need');
    assert.equal((await call(staff)).requests.length, 0);
    assert.equal((await call(b)).requests.length, 0);
    await assert.rejects(send(b, 'submit', 1, { form }));
    await send(a, 'submit', 1, { form });
    await assert.rejects(send(a, 'submit', 1, { form }));
    assert.equal((await call(staff, { as: a.id })).requests[0].state, 'review');
    await assert.rejects(send(staff, 'park', 2, { as: a.id, note: 'Next quarter' }));
    await assert.rejects(send(a, 'approve', 2));
    const client = randomBytes(12).toString('hex');
    await db.q('INSERT INTO clients(id,title,made_by) VALUES($1,$1,$2)', [client, staff.id]);
    const fields = { note: 'Next quarter', client, code: 'fixture' };
    await send(staff, 'park', 2, fields);
    await send(staff, 'resume', 3, fields);
    await assert.rejects(send(staff, 'approve', 4, { ...fields, code: '' }));
    await send(staff, 'approve', 4, fields);
    const view = await call(a);
    assert.equal(view.missions.length, 1);
    assert.equal((await call(b)).missions.length, 0);
    const mission = view.missions[0].id;
    const unrelated = randomBytes(12).toString('hex');
    await db.q("INSERT INTO missions(id,name,repo,made_by) VALUES($1,'A separate Mission','',$2)", [
      unrelated,
      staff.id,
    ]);
    // Read policy for the selected Mission even when another Mission sorts first.
    async function selectedPolicy() {
      const all = (await call(staff)).missions;
      assert.equal(all.find((m) => m.id === unrelated).policy.mode, 'dual');
      const selected = all.find((m) => m.id === mission);
      assert.ok(selected);
      return selected.policy;
    }
    assert.equal((await selectedPolicy()).mode, 'dual');
    assert.deepEqual(
      (await call(a)).missions.map((m) => m.id),
      [mission],
    );
    const find = { action: 'find', terms: ['stock'] };
    assert.equal((await call(a, find)).matches[0].id, mission);
    assert.deepEqual((await call(b, find)).matches, []);
    assert.equal((await call(staff, find)).matches[0].label, 'Stock count');
    await assert.rejects(call(staff, { ...find, as: b.id }));
    await assert.rejects(call(b, { action: 'metrics', mission, metrics: { hours: 10 } }));
    await call(staff, {
      action: 'metrics',
      mission,
      metrics: { hours: 10, ai: 0, cloud: 3, team: 10 },
      code: 'fixture',
    });
    assert.equal((await call(a)).missions[0].metrics.hours, 10);
    await assert.rejects(call(staff, { action: 'metrics', mission, metrics: { hours: 1 }, code: 'fixture' }));
    assert.equal((await call(a)).missions[0].metrics.hours, 10);
    const lead = { ...staff, id: randomBytes(12).toString('hex'), role: 'lead' };
    await db.q("INSERT INTO accounts(id,name,role) VALUES($1,$1,'lead')", [lead.id]);
    const publish = {
      action: 'release',
      mission,
      note: 'See the new count panel',
      title: 'First release',
      code: 'fixture',
    };
    const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    await assert.rejects(call(staff, { ...publish, image }));
    await call(staff, { ...publish, image, alt: 'Example pixel' });
    const item = (await call(staff)).updates[0].id;
    const preview = { action: 'image', item };
    await assert.rejects(call(a, preview));
    await assert.rejects(call(staff, { ...preview, as: a.id }));
    const sign = { action: 'sign', item, policy: '0', code: 'fixture' };
    await assert.rejects(call(staff, { ...sign, policy: undefined }));
    await assert.rejects(call(lead, sign));
    await db.q('INSERT INTO mission_people(mission,account,added_by) VALUES($1,$2,$3)', [mission, lead.id, staff.id]);
    await call(staff, sign);
    assert.equal((await call(a)).updates.length, 0);
    await assert.rejects(call(staff, sign));
    await assert.rejects(call(a, sign));
    await call(lead, sign);
    const displayed = Buffer.from((await call(a, preview)).image, 'base64');
    assert.equal(displayed.subarray(8, 12).toString(), 'WEBP');
    await assert.rejects(call(b, preview));
    assert.equal((await call(a)).updates.length, 1);
    assert.equal((await call(staff, { as: a.id })).updates.length, 1);
    assert.equal((await call(b)).updates.length, 0);
    await call(staff, { ...publish, previous: item, note: 'Revised' });
    assert.equal((await call(a)).updates.length, 0);
    await assert.rejects(call(lead, sign));
    const policy = { action: 'policy', policy: '0', mission, mode: 'lead', code: 'fixture' };
    await assert.rejects(call(lead, policy));
    await assert.rejects(call(staff, { ...policy, code: '' }));
    await call(staff, policy);
    assert.equal((await call(a)).updates.length, 0);
    await assert.rejects(call(lead, { ...sign, item: (await call(lead)).updates[0].id }));
    assert.equal((await selectedPolicy()).mode, 'lead');
    policy.policy = (await selectedPolicy()).id;
    await call(lead, { ...sign, policy: policy.policy, item: (await call(lead)).updates[0].id });
    assert.equal((await call(a)).updates.length, 1);
    await call(staff, { ...policy, mode: 'defer' });
    await call(staff, publish);
    await assert.rejects(call(lead, { ...sign, item: (await call(lead)).updates[0].id }));
    await assert.rejects(call(staff, { ...policy, mode: 'off' }));
    policy.policy = (await selectedPolicy()).id;
    assert.equal((await selectedPolicy()).mode, 'defer');
    await call(staff, { ...policy, mode: 'off' });
    assert.equal((await selectedPolicy()).mode, 'off');
    assert.equal((await call(a)).updates.length, 1);
    await assert.rejects(call(staff, { ...publish, share: true }));
    await call(staff, { ...publish, share: true, policy: (await selectedPolicy()).id });
    assert.equal((await call(a)).updates.length, 2);
    await db.q('UPDATE missions SET client=NULL WHERE id=$1', [mission]);
    assert.equal((await call(a)).missions.length, 0);
    assert.equal((await call(a)).updates.length, 0);
    await assert.rejects(send(staff, 'ready', 5, fields));
    await db.q('UPDATE missions SET client=$2 WHERE id=$1', [mission, client]);
    await assert.rejects(send(staff, 'launch', 5, fields));
    const story = randomBytes(12).toString('hex');
    await db.q("INSERT INTO stories(id,mission,title,place,made_by) VALUES($1,$2,'Private detail','uat',$3)", [
      story,
      mission,
      staff.id,
    ]);
    const [criterion] = await db.q(
      "INSERT INTO story_criteria(story,n,words) VALUES($1,1,'Private test') RETURNING id",
      [story],
    );
    assert.equal((await call(a)).missions[0].waiting, 1);
    await assert.rejects(send(staff, 'ready', 5, fields));
    await db.q("INSERT INTO story_uat(criterion,account,result) VALUES($1,$2,'fail'),($1,$3,'pass')", [
      criterion.id,
      staff.id,
      lead.id,
    ]);
    assert.equal((await call(a)).missions[0].failed, 1);
    await assert.rejects(send(staff, 'ready', 5, fields));
    await db.q("UPDATE story_uat SET result='pass' WHERE criterion=$1", [criterion.id]);
    assert.equal((await call(a)).missions[0].passed, 1);
    assert.ok(!JSON.stringify(await call(a)).includes('Private test'));
    await send(staff, 'ready', 5, fields);
    await assert.rejects(send(b, 'accept', 6, fields));
    await send(a, 'accept', 6, fields);
    await send(staff, 'launch', 7, fields);
    assert.equal((await call(a)).requests[0].state, 'launched');
    const raw = await db.q('SELECT * FROM lobby_events WHERE request=$1', [key]);
    assert.equal(raw.length, 8);
    assert.ok(!JSON.stringify(raw).includes('Stock count'));
  } finally {
    await db.close();
    fs.rmSync(data, { recursive: true, force: true });
  }
});
