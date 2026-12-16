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

    // WHAT A LINKED PC IS TOLD: counts and titles only, for the device's own person.
    const { forAccount } = await import('../server/lib/waiting.mjs');
    const stories = await import('../server/lib/stories.mjs');
    const pw = await forAccount(ids.pat);
    assert.ok(
      pw.lines.some(
        (l) => l.kind === 'ticket' && /^Ticket assigned to you: #\d+ Sign in freezes on phone on Apollo$/.test(l.words),
      ),
    );
    assert.equal(pw.total, pw.lines.length);
    assert.ok(!JSON.stringify(pw).includes('nothing happens'), 'never a description');
    assert.deepEqual(await forAccount(ids.cli), { total: 0, lines: [] });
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

    // CREW HONORS: points only for outcomes a person on the team caused. vic's t1 was accepted as a story (a bug: +10
    // and +5, First Contact) and t3 seconded t2 (+2); filing alone earned nothing.
    let mine = await vic.val('web_honors_mine');
    assert.equal(mine.length, 1);
    assert.equal(mine[0].points, 17);
    assert.deepEqual(
      mine[0].badges.map((b) => b.name),
      ['First Contact'],
    );
    assert.ok((await vic.val('web_bells')).bells.some((b) => /First Contact badge on Apollo/.test(b.words)));
    assert.deepEqual(await pat.val('web_honors_mine'), [], 'no outcomes, no honors');
    const hb = await pat.val('web_honors', { mission: apollo });
    assert.deepEqual(
      hb.crew.map((c) => [c.name, c.points]),
      [['vic', 17]],
    );
    assert.equal((await cli.inv('web_honors', { mission: apollo })).status, 404, 'not on the Mission');
    assert.equal((await vic.inv('web_honors_switch', { mission: apollo, on: false })).status, 403);
    await lee.val('web_honors_switch', { mission: apollo, on: false });
    assert.equal((await vic.val('web_honors', { mission: apollo })).on, false);
    assert.deepEqual(await vic.val('web_honors_mine'), [], 'off hides');
    await lee.val('web_honors_switch', { mission: apollo, on: true });
    assert.equal((await vic.val('web_honors_mine'))[0].points, 17, 'kept');

    // AI REVIEW: off by default; a person who triages asks; only a linked PC of someone who triages gets the asks,
    // with personal data removed; a brief must cite its tickets; the team decides.
    assert.equal((await lee.val('web_review', { mission: apollo })).on, false);
    assert.equal((await vic.inv('web_review_switch', { mission: apollo, on: true })).status, 403);
    await lee.val('web_review_switch', { mission: apollo, on: true });
    assert.equal((await vic.inv('web_review', { mission: apollo })).status, 403, 'viewers do not triage');
    const t4 = await vic.val('web_ticket_file', {
      mission: apollo,
      title: 'Sign in freezes on tablet',
      body: 'Mail me at sam@example.com or call 555-123-4567.',
    });
    let rv = await lee.val('web_review', { mission: apollo });
    assert.ok(
      rv.groups.some((g) => g.map((t) => t.id).includes(t2.id) && g.map((t) => t.id).includes(t4.id)),
      'the two freezes are rolled up together',
    );
    assert.equal(
      (await lee.inv('web_review_ask', { mission: apollo, kind: 'brief', tickets: ['f'.repeat(24)], title: 'x' }))
        .status,
      400,
      'only tickets of the Mission',
    );
    rv = await lee.val('web_review_ask', { mission: apollo, kind: 'brief', tickets: [t2.id, t4.id], title: 'Freezes' });
    const askId = rv.asks[0].id;
    assert.equal(rv.asks[0].state, 'waiting');
    const dev = async (account, name) => {
      const id = crypto.randomBytes(12).toString('hex');
      await db.query('INSERT INTO devices (id, account, name, pubkey) VALUES ($1, $2, $3, $4)', [
        id,
        account,
        name,
        crypto.randomBytes(32).toString('hex'),
      ]);
      return { id, account, name };
    };
    const leePc = await dev(ids.lee, 'Lee PC');
    const vicPc = await dev(ids.vic, 'Vic PC');
    const review = await import('../server/lib/review.mjs');
    assert.deepEqual(await review.asksFor(vicPc, 'Apollo'), [], "a viewer's PC gets no ticket text");
    assert.deepEqual(await review.asksFor(leePc, 'Zeus'), [], 'only the Mission it has open');
    const asks = await review.asksFor(leePc, 'apollo');
    assert.equal(asks.length, 1);
    assert.equal(asks[0].id, askId);
    const sent = JSON.stringify(asks);
    assert.ok(!sent.includes('sam@example.com') && !sent.includes('555-123-4567'), 'personal data removed');
    assert.ok(sent.includes('Sign in freezes on tablet'));
    const n2 = asks[0].tickets[0].no;
    const n4 = asks[0].tickets[1].no;
    assert.equal(
      (await review.answer(vicPc, 'Apollo', { id: askId, text: 'Both freeze (#' + n2 + ').' }, '')).ok,
      false,
      'a viewer cannot answer',
    );
    let ans = await review.answer(leePc, 'Apollo', { id: askId, text: 'Phones and tablets freeze on sign in.' }, '');
    assert.equal(ans.ok, false, 'a brief cites its tickets');
    ans = await review.answer(
      leePc,
      'Apollo',
      { id: askId, text: 'Key ghp_' + 'a'.repeat(36) + ' (#' + n2 + ').' },
      '',
    );
    assert.equal(ans.ok, false, 'no key shapes');
    ans = await review.answer(
      leePc,
      'Apollo',
      {
        id: askId,
        text:
          'Sign in freezes on phones (#' + n2 + ') and tablets (#' + n4 + ').\nBoth stop at the button (#' + n2 + ').',
        agent: 'claude-code<script>',
      },
      '',
    );
    assert.equal(ans.ok, true, JSON.stringify(ans));
    assert.equal((await review.answer(leePc, 'Apollo', { id: askId, text: 'Again (#' + n2 + ').' }, '')).ok, false);
    rv = await lee.val('web_review', { mission: apollo });
    assert.equal(rv.asks[0].state, 'answered');
    assert.equal(rv.asks[0].agent, 'claude-codescript');
    assert.equal(rv.asks[0].device, 'Lee PC');
    assert.equal((await pat.inv('web_review_decide', { id: askId, decision: 'planned' })).status, 403);
    rv = await lee.val('web_review_decide', { id: askId, decision: 'explore', question: 'Which browsers?' });
    assert.equal(rv.asks.find((a) => a.id === askId).state, 'explore');
    assert.equal(rv.asks.find((a) => a.parent === askId).state, 'waiting', 'a new ask with the question');
    assert.equal((await lee.inv('web_review_decide', { id: askId, decision: 'parked' })).status, 400, 'decided');

    // AGENT STORY DRAFTS: an Inbox draft, marked as the agent's, only from someone who may write stories.
    const sug = { title: 'Retry sign in after a freeze', as_a: 'tester', i_want: 'a retry', so_that: 'I can go on' };
    assert.equal((await stories.fromAgent(vicPc, 'Apollo', { ...sug, agent: 'claude' }, '')).ok, false);
    const fa = await stories.fromAgent(leePc, 'Apollo', { ...sug, points: 99, agent: 'claude' }, '');
    assert.equal(fa.ok, true, JSON.stringify(fa));
    const sr = (
      await db.query("SELECT source, place, points FROM stories WHERE title = 'Retry sign in after a freeze'")
    ).rows[0];
    assert.deepEqual([sr.source, sr.place, sr.points], ['agent', 'inbox', null]);

    // THE SWITCH: off hides everything and keeps every ticket; only a manager flips it.
    assert.equal((await vic.inv('web_desk_switch', { mission: apollo, on: false })).status, 403);
    await lee.val('web_desk_switch', { mission: apollo, on: false });
    assert.equal((await vic.inv('web_tickets', { mission: apollo })).status, 404);
    assert.equal((await vic.inv('web_ticket_get', { id: t2.id })).status, 404);
    assert.equal((await own.val('web_tickets', {})).length, 0);
    await lee.val('web_desk_switch', { mission: apollo, on: true });
    assert.equal((await own.val('web_tickets', {})).length, 3, 'kept: t2, t3 and t4 (t1 archived)');
    assert.match(JSON.stringify(await own.val('web_audit')), /ticket filed/);
  } finally {
    await db.end();
    await new Promise((r) => srv.close(r));
    fs.rmSync(data, { recursive: true, force: true });
  }
});
