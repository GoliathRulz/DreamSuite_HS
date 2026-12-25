// Verify Mission isolation, encrypted storage, independent release and verified reuse.
// Flow: approve two Mission libraries, stage a private file and check every transition.
// Works with: policy.test.mjs and art.mjs.
import assert from 'node:assert/strict';
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
// Use only synthetic art and temporary keys.
export async function artCase(db, dir, user) {
  const art = await import('../server/lib/art.mjs');
  art.start({ data: dir });
  try {
    const m = 'a'.repeat(24),
      n = 'b'.repeat(24);
    await db.q("INSERT INTO accounts(id,name,role) VALUES ('art_admin','art_admin','owner')");
    await db.q("INSERT INTO missions(id,name,made_by) VALUES ($1,'North','art_admin'),($2,'South','art_admin')", [
      m,
      n,
    ]);
    await db.q(
      "INSERT INTO mission_people(mission,account,added_by) VALUES ($1,'policy_a','art_admin'),($2,'policy_b','art_admin')",
      [m, n],
    );
    const call = (id, action, data = {}) => art.manage(user(id), { mission: m, action, code: 'fresh', ...data });
    const file = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const input = {
      name: 'Star',
      rights: 'Original artwork for internal reuse',
      production: true,
      parts: {
        original: {
          size: Buffer.from(file, 'base64').length,
          ext: 'png',
          hash: (await import('node:crypto')).createHash('sha256').update(Buffer.from(file, 'base64')).digest('hex'),
        },
      },
    };
    await assert.rejects(call('policy_a', 'create', input));
    await assert.rejects(call('policy_a', 'enable', { production: true }));
    for (const mission of [m, n]) await call('art_admin', 'enable', { mission, production: true });
    await assert.rejects(call('policy_a', 'create', { ...input, production: false }));
    await assert.rejects(call('policy_a', 'create', { ...input, parts: { original: { size: 200, ext: 'glb' } } }));
    const { id } = await call('policy_a', 'create', input);
    let calls = 0;
    assert.equal(
      await art.screen('Ｓtar_Map', ['star - map'], async () => {
        calls++;
        return 'distinct';
      }),
      'Similar title',
    );
    assert.equal(calls, 0);
    assert.equal(await art.screen('Star', ['star'], async () => 'distinct'), 'Similar title');
    assert.equal(await art.screen('Star', [], async () => 'distinct'), 'Distinct label');
    assert.equal(await art.screen('Star', [], async () => 'no'), 'Possible overlap or uncertain quality');
    assert.ok(art.closeImage('00'.repeat(256), '01'.repeat(256)));
    assert.ok(!art.closeImage('00'.repeat(256), 'ff'.repeat(256)));
    assert.throws(() => art.inspect(Buffer.from('GPSLatitude')));
    assert.throws(() => art.inspect(Buffer.from('Exif\x00\x00')));
    const chunk = { id, part: 'original', seq: 0, data: file };
    await assert.rejects(call('policy_b', 'write', chunk));
    await assert.rejects(call('policy_a', 'finish', { id }));
    await call('policy_a', 'write', chunk);
    await call('policy_a', 'write', chunk);
    await assert.rejects(call('policy_a', 'finish', { id }), /scanner/i);
    await assert.rejects(call('policy_a', 'read', chunk));
    art.start({ data: dir }, null, async (blocks) => {
      for await (const part of blocks) assert.ok(part.length);
      return 'blocked';
    });
    await assert.rejects(call('policy_a', 'finish', { id }), /scanner/i);
    await assert.rejects(call('policy_a', 'read', chunk));
    art.start({ data: dir }, null, async (blocks) => {
      let total = 0;
      for await (const part of blocks) total += part.length;
      assert.equal(total, input.parts.original.size);
      return 'clean';
    });
    const { digest } = await call('policy_a', 'finish', { id });
    await assert.rejects(call('policy_a', 'create', input));
    assert.equal((await call('policy_b', 'list', { mission: n })).length, 0);
    await assert.rejects(call('policy_b', 'read', { mission: n, ...chunk }));
    await assert.rejects(call('policy_a', 'share', { id, digest }));
    await assert.rejects(call('art_admin', 'share', { id, digest, code: '' }));
    await assert.rejects(call('art_admin', 'share', { id, digest: 'wrong' }));
    await call('art_admin', 'share', { id, digest });
    assert.equal((await call('policy_b', 'read', { mission: n, ...chunk })).data, file);
    await call('art_admin', 'withdraw', { id, digest });
    await assert.rejects(call('policy_b', 'read', { mission: n, ...chunk }));
    await db.q("UPDATE art_chunks SET content='bad'");
    await assert.rejects(call('policy_a', 'read', chunk));
    const abandoned = await call('policy_a', 'create', input);
    await db.q("UPDATE art_sets SET created=now()-interval '25 hours' WHERE id=$1", [abandoned.id]);
    await art.sweep();
    assert.equal((await db.q('SELECT * FROM art_sets WHERE id=$1', [abandoned.id])).length, 0);
  } finally {
    unlinkSync(join(dir, 'art.key'));
  }
}
