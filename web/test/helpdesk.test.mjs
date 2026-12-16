// helpdesk.test.mjs - the Help desk, the bell and Flight Deck end to end against a real PostgreSQL and the real core
// add-on: filing from the Mission's own team only, the thank-you, the area owner's bell, who sees which ticket,
// triage and "Waiting on you", comments, screenshots drawn again as WebP (and only for people who may see them),
// duplicates a person confirms, a ticket turned into a story that the ticket then follows, the per-Mission switch and
// Flight Deck's counts. Needs DREAMSUITE_TEST_DB and the add-on, like web.test.mjs; without them it skips.
// Flow: node --test test/ -> start() on a free port -> fetch like a browser would.
// Works with: web/server/lib/helpdesk.mjs, lib/bell.mjs, lib/stories.mjs, src-tauri/napi (image_clean).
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
const CORE = path.join(HERE, '..', 'server', 'native', 'dreamsuite.node');
const skip = !DB
  ? 'set DREAMSUITE_TEST_DB to an empty PostgreSQL database'
  : !fs.existsSync(CORE)
    ? 'build the core first: npm run build-core -- --debug'
    : false;
// A one-pixel PNG, as a browser would send a pasted screenshot (base64).
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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

test('Help desk, the bell and Flight Deck', { skip }, async () => {
  const pg = (await import('pg')).default;
  const db = new pg.Client({ connectionString: DB });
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
    const lee = await join((await own.val('web_invite', { code: totp(en.secret, 0), role: 'lead' })).link, 'lee');
    const pat = await join((await own.val('web_invite', { code: totp(en.secret, 1), role: 'power' })).link, 'pat');
    await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
    const vic = await join((await own.val('web_invite', { code: totp(en.secret, 1), role: 'viewer' })).link, 'vic');
    await new Promise((r) => setTimeout(r, (30 - ((Date.now() / 1000) % 30)) * 1000 + 200));
    const cli = await join((await own.val('web_invite', { code: totp(en.secret, 1), role: 'client' })).link, 'cli');
    const apollo = (await own.val('web_mission_make', { name: 'Apollo' })).missions[0].id;
    const ids = Object.fromEntries((await own.val('web_directory')).map((p) => [p.name, p.id]));
    for (const n of ['lee', 'pat', 'vic'])
      await own.val('web_mission_person', { mission: apollo, account: ids[n], on: true });

    // FILING: only the Mission's own team. cli is not on Apollo and sees nothing of it.
    assert.equal((await cli.inv('web_desk', { mission: apollo })).status, 404);
    assert.equal((await cli.inv('web_ticket_file', { mission: apollo, title: 'x' })).status, 404);
    const desk = await vic.val('web_desk', { mission: apollo });
    assert.equal(desk.may.file, true);
    assert.equal(desk.may.triage, false);
    assert.equal((await vic.inv('web_ticket_file', { mission: apollo, title: '' })).status, 400, 'title needed');
    assert.equal(
      (await vic.inv('web_ticket_file', { mission: apollo, title: 'key', body: 'ghp_' + 'a'.repeat(36) })).status,
      400,
      'a key in a ticket is refused',
    );
    const t1 = await vic.val('web_ticket_file', {
      mission: apollo,
      kind: 'bug',
      title: 'Sign in button freezes on phone',
      body: 'Tap it, nothing happens.',
    });
    let g = await vic.val('web_ticket_get', { id: t1.id });
    assert.equal(g.ticket.status, 'new');
    assert.equal(g.ticket.assignee, null, "no area: the team's box");
    assert.equal(g.notes[0].kind, 'thanks');
    assert.equal(g.may.triage, false);

    // AREAS: lee (lead, desk_triage) adds Sign-in owned by pat; a ticket naming it goes to pat and rings pat's bell.
    assert.equal((await vic.inv('web_desk_area', { mission: apollo, name: 'Sign-in' })).status, 403);
    const d2 = await lee.val('web_desk_area', { mission: apollo, name: 'Sign-in', owner: ids.pat });
    const area = d2.areas[0].id;
    assert.equal((await lee.inv('web_desk_area', { mission: apollo, name: 'Sign-in' })).status, 409);
    const t2 = await vic.val('web_ticket_file', { mission: apollo, title: 'Sign in freezes on phone', area });
    assert.deepEqual(
      t2.dupes.map((d) => d.no),
      [t1.no],
      'reads like the first ticket',
    );
    g = await pat.val('web_ticket_get', { id: t2.id });
    assert.equal(g.ticket.assignee, ids.pat);
    assert.equal(g.may.triage, true, 'an area owner triages');
    const pb = await pat.val('web_bells');
    assert.equal(pb.unread, 1);
    assert.match(pb.bells[0].words, /New ticket #\d+ on Apollo/);
    assert.match(pb.bells[0].link, /^\/web\/desk\.html\?t=[0-9a-f]{24}$/);

    // WHO SEES WHAT: the Owner every ticket; pat (story_edit) every ticket on Apollo; cli none.
    assert.equal((await own.val('web_tickets', {})).length, 2);
    assert.equal((await pat.val('web_tickets', { mission: apollo })).length, 2);
    assert.equal((await cli.val('web_tickets', {})).length, 0);
    assert.equal((await cli.inv('web_ticket_get', { id: t1.id })).status, 404);
    assert.equal((await pat.val('web_tickets', { mission: apollo, words: 'button' })).length, 1);
    assert.equal((await pat.val('web_tickets', { mission: apollo, words: '%' })).length, 0, 'wildcards are plain');
    assert.equal((await pat.val('web_tickets', { mission: apollo, area })).length, 1);

    // TRIAGE: vic may not; lee asks vic a question (Waiting on you), vic's answer puts it back under review.
    assert.equal((await vic.inv('web_ticket_set', { id: t1.id, status: 'resolved' })).status, 403);
    assert.equal((await lee.inv('web_ticket_set', { id: t1.id, status: 'sprint' })).status, 400);
    g = await lee.val('web_ticket_set', { id: t1.id, status: 'waiting', why: 'Which phone?' });
    assert.equal(g.ticket.status, 'waiting');
    assert.match((await vic.val('web_bells')).bells[0].words, /needs your answer/);
    g = await vic.val('web_ticket_comment', { id: t1.id, words: 'An iPhone 16 Pro Max.' });
    assert.equal(g.ticket.status, 'review');
    assert.equal((await lee.inv('web_ticket_set', { id: t1.id, assignee: ids.cli })).status, 400, 'not on Apollo');
    g = await lee.val('web_ticket_set', { id: t1.id, assignee: ids.pat });
    assert.equal(g.ticket.assignee, ids.pat);
    assert.equal((await lee.inv('web_ticket_set', { id: t1.id, status: 'archived' })).status, 400, 'open: no archive');

    // SCREENSHOTS: drawn again as WebP; anything else refused; only people who see the ticket get the bytes.
    g = await vic.val('web_ticket_image', { id: t1.id, data: PNG });
    assert.equal(g.images.length, 1);
    assert.equal(
      (await vic.inv('web_ticket_image', { id: t1.id, data: Buffer.from('GIF89a').toString('base64') })).status,
      400,
    );
    assert.equal(
      (await vic.inv('web_ticket_get', { id: t1.id, pad: 'x'.repeat(70 * 1024) })).status,
      413,
      'only the screenshot upload takes a large body',
    );
    const img = await vic.get('/api/ticket-image/' + g.images[0].id);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/webp');
    assert.match(img.headers.get('cache-control'), /no-store/);
    const bytes = Buffer.from(await img.arrayBuffer());
    assert.equal(bytes.subarray(8, 12).toString(), 'WEBP');
    assert.equal((await cli.get('/api/ticket-image/' + g.images[0].id)).status, 404);
    assert.equal((await browser().get('/api/ticket-image/' + g.images[0].id)).status, 401);

    // DUPLICATES: a person confirms; the original notes the second.
    const t3 = await vic.val('web_ticket_file', { mission: apollo, title: 'Phone sign in page freezes' });
    assert.equal((await vic.inv('web_ticket_duplicate', { id: t3.id, of: t2.id })).status, 403);
    g = await lee.val('web_ticket_duplicate', { id: t3.id, of: t2.id });
    assert.equal(g.ticket.status, 'duplicate');
    assert.ok((await lee.val('web_ticket_get', { id: t2.id })).notes.some((n) => /seconded/.test(n.words)));

    // TO A STORY: needs Requirements on, and someone who decides; the ticket then follows its story.
    assert.equal((await lee.inv('web_ticket_story', { id: t1.id })).status, 400, 'Requirements off');
    await own.val('web_agile_set', { on: true });
    assert.equal((await pat.inv('web_ticket_story', { id: t1.id })).status, 403, 'writers do not decide');
    const st = await lee.val('web_ticket_story', { id: t1.id });
    const reqs = await lee.val('web_reqs', { mission: apollo });
    assert.ok(JSON.stringify(reqs).includes(st.story));
    assert.equal((await db.query('SELECT source FROM stories WHERE id = $1', [st.story])).rows[0].source, 'desk');
    assert.equal((await lee.inv('web_ticket_story', { id: t1.id })).status, 409);
    await lee.val('web_story_move', { id: st.story, place: 'out', why: 'Phones are out of scope for this release' });
    g = await vic.val('web_ticket_get', { id: t1.id });
    assert.equal(g.ticket.status, 'cancelled', 'the ticket follows its story');
    assert.match((await vic.val('web_bells')).bells[0].words, /ruled out of scope/);
    g = await lee.val('web_ticket_set', { id: t1.id, status: 'archived' });
    assert.equal(g.ticket.status, 'archived');

    // FLIGHT DECK and the bell.
    const fl = await pat.val('web_flight');
    assert.equal(fl.tickets.assigned, 1);
    assert.ok(fl.bell >= 1);
    assert.equal((await pat.val('web_bells_read', {})).unread, 0);
    assert.equal((await vic.val('web_flight')).tickets.filed, 1);
    // A notice can only be marked read by its own person.
    const vb = (await vic.val('web_bells')).bells[0];
    await pat.val('web_bells_read', { id: vb.id });
    assert.equal((await vic.val('web_bells')).bells[0].read, false);

    // THE SWITCH: off hides everything and keeps every ticket; only a manager flips it.
    assert.equal((await vic.inv('web_desk_switch', { mission: apollo, on: false })).status, 403);
    await lee.val('web_desk_switch', { mission: apollo, on: false });
    assert.equal((await vic.inv('web_tickets', { mission: apollo })).status, 404);
    assert.equal((await vic.inv('web_ticket_get', { id: t2.id })).status, 404);
    assert.equal((await own.val('web_tickets', {})).length, 0);
    await lee.val('web_desk_switch', { mission: apollo, on: true });
    assert.equal((await own.val('web_tickets', {})).length, 2, 'kept: t2 and t3 (t1 archived)');
    assert.match(JSON.stringify(await own.val('web_audit')), /ticket filed/);
  } finally {
    await db.end();
    await new Promise((r) => srv.close(r));
    fs.rmSync(data, { recursive: true, force: true });
  }
});
