// Exercise group policy composition without using a live account.
// Flow: combine restrictions and narrow temporary relief.
// Works with: policy.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { effective, validate, decide } from '../server/lib/policy.mjs';
const base = {
  groups: [
    { name: 'Studio', members: ['jo'] },
    { name: 'Security', members: ['jo', 'lee'] },
  ],
  rules: [
    { group: '', key: 'remote-work', allow: [] },
    { group: 'Studio', key: 'review', allow: ['codex', 'claudecode'] },
    { group: 'Security', key: 'review', allow: ['codex', 'lmstudio'] },
  ],
};
test('inactive is empty, groups intersect regardless of order, exception scoped to one user and action', () => {
  assert.deepEqual(effective(null, 'jo'), {});
  validate(base);
  assert.deepEqual(effective(base, 'jo'), { 'remote-work': [], review: ['codex'] });
  assert.deepEqual(effective(base, 'lee').review, ['codex', 'lmstudio']);
  assert.deepEqual(effective(base, 'sam'), { 'remote-work': [] });
  assert.equal(decide(effective(base, 'jo'), 'remote-work'), false);
  assert.equal(decide(effective(base, 'jo'), 'review', 'lmstudio'), false);
  assert.equal(decide(effective(base, 'jo'), 'review', 'codex'), true);
  assert.equal(decide(effective(base, 'jo'), 'art', 'lmstudio'), true);
});
test('no scripts, unknown groups, duplicate scope, invalid models or implicit writer privileges', () => {
  for (const rule of [
    { key: 'build', allow: ['lmstudio'] },
    { key: 'shell' },
    { group: 'Missing' },
    { key: 'remote-work', allow: [] },
    { allow: ['other'] },
  ])
    assert.throws(() =>
      validate({ ...base, rules: [...base.rules, { group: '', key: 'test', allow: ['codex'], ...rule }] }),
    );
});
// Use an isolated test database for the approval boundary, including a real transaction rollback.
test(
  'EA and Security are independent even for dual-role staff',
  { skip: !process.env.DREAMSUITE_TEST_DB },
  async () => {
    const db = await import('../server/lib/db.mjs');
    const { manage, resolve, requireAllowed } = await import('../server/lib/policy.mjs');
    const { readFileSync } = await import('node:fs');
    const ca = process.env.DREAMSUITE_TEST_DB_CA;
    const schema = 'pol_' + (await import('node:crypto')).randomBytes(8).toString('hex');
    const url = new URL(process.env.DREAMSUITE_TEST_DB);
    url.searchParams.set('options', '-c search_path=' + schema);
    db.open({ db: url.href, dbSsl: ca ? 'require' : 'off', dbCa: ca ? readFileSync(ca, 'utf8') : undefined });
    const user = (id) => ({
      id,
      vault: {
        stepUp(code) {
          if (code !== 'fresh') throw Error('2FA required');
        },
      },
    });
    const { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'policy-help-'));
    const file = join(dir, 'officer-course.json');
    writeFileSync(file, JSON.stringify([['Team policy / Example', 'Example protected material']]));
    const call = (who, action, data = {}) => manage(user(who), { action, code: 'fresh', ...data }, dir);
    try {
      await db.q('CREATE SCHEMA ' + schema);
      await db.migrate();
      await db.q(
        "INSERT INTO accounts(id,name,role,ea,officer) VALUES ('policy_a','policy_a','power',true,false),('policy_b','policy_b','power',true,true),('policy_c','policy_c','power',false,true),('policy_d','policy_d','power',false,false)",
      );
      const a = 'policy_a',
        b = 'policy_b',
        c = 'policy_c',
        d = 'policy_d';
      const start = await call(a, 'open');
      assert.deepEqual(start.help, []);
      assert.ok((await call(c, 'open')).help.length);
      await assert.rejects(call(d, 'open'));
      await assert.rejects(call(b, 'open', { code: '' }));
      const plan = {
        groups: [{ name: 'Studio', members: [d] }],
        rules: [{ group: 'Studio', key: 'remote-work', allow: [] }],
      };
      const reason = 'Limit remote jobs during training';
      const result = await call(a, 'plan', { version: start.version, plan, reason });
      const { id } = result.requests.find((r) => r.author === a);
      await assert.rejects(call(a, 'ea', { id }));
      const { pending } = await import('../server/lib/phone.mjs');
      const alerts = (account) => pending({ account, ea: true, officer: true });
      assert.deepEqual(await alerts(a), []);
      assert.deepEqual(await alerts(b), [{ kind: 'policy', item: id }]);
      await call(b, 'ea', { id });
      assert.deepEqual(await alerts(b), []);
      assert.deepEqual(await alerts(c), [{ kind: 'policy', item: id }]);
      await assert.rejects(call(b, 'security', { id }));
      assert.deepEqual((await resolve(d)).rules, {});
      await call(c, 'security', { id });
      await assert.rejects(call(c, 'security', { id }));
      await assert.rejects(db.tx((run) => requireAllowed(run, d, 'remote-work')));
      assert.deepEqual((await resolve(c)).rules, {});
      const ex = await call(d, 'exception', { key: 'remote-work', reason });
      await call(c, 'security', ex);
      await assert.rejects(db.tx((run) => requireAllowed(run, d, 'remote-work')));
      await call(a, 'ea', ex);
      await db.tx((run) => requireAllowed(run, d, 'remote-work'));
      await call(c, 'revoke', ex);
      const rhe = await import('../server/lib/rhe.mjs');
      const manager = { ...user(b), role: 'owner' };
      for (const rule of ['CREW-ACCESSIBILITY-FOCUS', 'CREW-PERFORMANCE-PEAK', 'CREW-INTEGRITY-RETRY']) {
        const evidence = {
          failure: 'Focus lost',
          test: 'Keyboard navigation',
          result: 'Focus restored',
          reason: 'Prevent travel outside the modal',
        };
        await rhe.propose(
          { ...user(a), role: 'admin' },
          { ...evidence, scope: 'core', rule, body: 'Check focus when a modal closes.' },
          '',
        );
        const [proposal] = await db.q('SELECT id FROM rhe_rules WHERE rule=$1', [rule]);
        await rhe.decide(
          manager,
          { id: proposal.id, approve: true, verified: true, reason: 'Checked keyboard regression', code: 'fresh' },
          '',
        );
        assert.equal(await rhe.snapshot('demo', ''), null);
        const lesson = (await call(c, 'open')).requests.find((x) => x.kind === 'lesson');
        await call(c, 'security', { id: lesson.id });
        assert.equal(await rhe.snapshot('demo', ''), null);
        await call(b, 'ea', { id: lesson.id });
        const packet = JSON.parse((await rhe.snapshot('demo', '')).body);
        assert.equal(packet.layers[0].rule, rule);
        assert.equal(packet.layers[0].evidence, undefined);
        assert.equal(packet.layers[0].author, undefined);
        await call(c, 'revoke', { id: lesson.id });
        assert.equal(await rhe.snapshot('demo', ''), null);
      }
      const { contain, receipt } = await import('../server/lib/recovery.mjs');
      const device = 'd'.repeat(24);
      await db.q("INSERT INTO devices(id,account,name,pubkey) VALUES ($1,$2,'Training PC','synthetic')", [device, d]);
      await db.q(
        "INSERT INTO pairings(code_hash,made_by,expires) VALUES ('d',$1,now()+interval '1 minute'),('c',$2,now()+interval '1 minute')",
        [d, c],
      );
      await db.q(
        "INSERT INTO jobs(device,action,made_by,expires,state) VALUES ($1,'check',$2,now()+interval '1 hour','approved'),($1,'check',$2,now()+interval '1 hour','sent')",
        [device, d],
      );
      await db.q("INSERT INTO phone_subscriptions(id,account,secret) VALUES ('fake',$1,'x'),('other',$2,'y')", [d, c]);
      await db.q(
        "INSERT INTO remote_work(id,device,revision,proof,head,labels,state) VALUES ('one',$1,'a','test-1','b','x','approved'),('two',$1,'b','test-2','c','y','claimed')",
        [device],
      );
      await assert.rejects(contain(user(d), { confirm: true, code: '' }));
      assert.equal((await db.q('SELECT * FROM phone_subscriptions')).length, 2);
      const recovery = await contain(user(d), { confirm: true, code: 'fresh' });
      assert.equal(recovery.phones, 1);
      assert.equal(recovery.orders, 1);
      assert.equal(recovery.jobs, 1);
      assert.equal(recovery.claimed, 2);
      assert.equal((await db.q('SELECT account FROM phone_subscriptions'))[0].account, c);
      assert.equal((await db.q('SELECT made_by FROM pairings WHERE used IS NULL'))[0].made_by, c);
      assert.equal((await db.q("SELECT state FROM remote_work WHERE id='two'"))[0].state, 'claimed');
      assert.equal((await db.q('SELECT unlinked FROM devices WHERE id=$1', [device]))[0].unlinked, null);
      const payload = {
        digest: 'abc',
        body: JSON.stringify({ layers: [{ rule: 'CREW-ALL-FOCUS', version: '3', body: 'private' }] }),
      };
      assert.deepEqual(receipt(payload, 'abc', true), {
        state: 'confirmed',
        lessons: [{ role: 'ALL', rule: 'CREW-ALL-FOCUS', revision: '3' }],
      });
      assert.equal(receipt(payload, 'old', true).state, 'pending');
      assert.equal(receipt(payload, 'abc', false).state, 'offline');
      assert.equal(await rhe.snapshot('demo', ''), null);
      await assert.rejects(db.tx((run) => requireAllowed(run, d, 'remote-work')));
      const life = await import('../server/lib/lifecycle.mjs');
      const idle = { pause: 30, archive: 90 };
      validate({ groups: [], rules: [], idle });
      assert.throws(() => validate({ groups: [], rules: [], idle: { pause: 30, archive: 31 } }));
      await db.q("UPDATE devices SET seen=now()-interval '31 days' WHERE id=$1", [device]);
      await life.sweep();
      assert.equal((await db.q('SELECT paused FROM devices WHERE id=$1', [device]))[0].paused, null);
      await db.q('UPDATE ea_active SET plan=$1', [{ groups: [], rules: [], idle }]);
      await life.sweep();
      const owner = { ...user(d), role: 'owner' };
      await db.q("UPDATE devices SET seen=now()-interval '84 days' WHERE id=$1", [device]);
      await life.sweep();
      await life.sweep();
      assert.equal(
        (await db.q("SELECT * FROM bells WHERE account=$1 AND words LIKE '%within 7 days%'", [d])).length,
        1,
      );
      assert.equal((await db.q(`SELECT id FROM devices WHERE id=$1 AND ${life.activeLink}`, [device])).length, 0);
      assert.ok((await db.q('SELECT paused FROM devices WHERE id=$1', [device]))[0].paused);
      await assert.rejects(life.renew({ ...owner, id: c }, { device, code: 'fresh' }));
      await assert.rejects(life.renew(owner, { device, code: '' }));
      await life.renew(owner, { device, code: 'fresh' });
      await life.sweep();
      assert.equal((await db.q('SELECT paused FROM devices WHERE id=$1', [device]))[0].paused, null);
      await db.q(
        "UPDATE devices SET renewed=now()-interval '91 days',seen=now()-interval '91 days',created=now()-interval '92 days' WHERE id=$1",
        [device],
      );
      await assert.rejects(life.renew(owner, { device, code: 'fresh' }));
      await life.sweep();
      assert.ok((await db.q('SELECT unlinked FROM devices WHERE id=$1', [device]))[0].unlinked);
      await assert.rejects(life.renew(owner, { device, code: 'fresh' }));
      await (await import('./art-case.mjs')).artCase(db, dir, user);
    } finally {
      try {
        await db.q('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
      } finally {
        await db.close();
        unlinkSync(file);
        rmdirSync(dir);
      }
    }
  },
);
test('security and accessibility role templates permit read-only local models', () => {
  for (const key of ['security', 'accessibility', 'performance', 'integrity']) {
    const rule = { key, group: '', allow: ['lmstudio', 'codex'] };
    const p = { groups: [], rules: [rule] };
    validate(p);
    assert.equal(decide(effective(p, 'user'), key, 'codex'), true);
    assert.equal(decide(effective(p, 'user'), key, 'claudecode'), false);
  }
});
