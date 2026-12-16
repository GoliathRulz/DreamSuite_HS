// chat.mjs - team chat on the web Admin: direct (two people), group (people you pick) and Mission chat (everyone on
// that Mission). Text only. Every message passes the guardrails (chatguard.mjs) on the server before it is saved, is
// stored sealed with AES-256-GCM under a key kept in the data folder (never in the database, so a database copy or
// backup holds no readable message), and is deleted for good 7 days after it was sent, by a job every hour; nothing
// older than 7 days is ever shown, even before the job runs. Nobody can change the 7 days. Message text never goes
// into a server log or the audit log; the audit log records only that a message was sent, reported or removed.
// Anyone in a chat can report a message: it is hidden at once until the Owner or an Admin (chat_review) keeps or
// removes it.
// Who may chat with whom: people who share a Mission, plus the Owner and Admins; the Owner and Admins (people_view)
// may start a chat with anyone. Everyone needs the chat_use switch, which every role has unless the Owner turns it off.
// Flow: server.mjs calls start(config); routes.mjs COMMANDS web_chats, web_chat_open, web_chat_send,
// web_chat_direct, web_chat_group, web_chat_leave, web_chat_people, web_chat_report, web_chat_reports,
// web_chat_review call here.
// Works with: lib/chatguard.mjs, lib/db.mjs (chats, chat_members, chat_messages, chat_reads), lib/roles.mjs,
// lib/core.mjs (secretKinds), lib/audit.mjs, web/public/chat.js, docs/WEB-EDITION.md, docs/THREAT-MODEL.md.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { q } from './db.mjs';
import { log } from './audit.mjs';
import { can, need, roleCan } from './roles.mjs';
import { get as core } from './core.mjs';
import { check } from './chatguard.mjs';

// How long a message lives: 7 days, fixed in code on purpose.
export const KEEP_DAYS = 7;
// How often the delete job runs.
const PURGE_MS = 60 * 60 * 1000;
// Messages shown when a chat opens, newest last.
const SHOW = 200;
// Messages one person may send in a minute.
const PER_MINUTE = 20;
// The most people in a group chat, the person who makes it included.
const GROUP_MAX = 30;

let key = null;
let timer = null;
const sends = new Map(); // account id -> times of their sends in the last minute

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });
// A fresh chat id: 24 hex characters.
const newId = () => crypto.randomBytes(12).toString('hex');

// Reads the sealing key from the data folder, making it (32 random bytes, owner-only) on the first start.
export function loadKey(dataDir) {
  const f = path.join(dataDir, 'chat.key');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32), { mode: 0o600, flag: 'wx' });
  if (fs.lstatSync(f).isSymbolicLink()) throw new Error('chat.key in the data folder is a link: remove it');
  const k = fs.readFileSync(f);
  if (k.length !== 32) throw new Error('chat.key in the data folder is damaged: it must be 32 bytes');
  key = k;
}

// Seals one message: 12-byte nonce, 16-byte tag, then the text, with the chat id bound in as extra data.
export function seal(chat, text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(chat));
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}

// Opens one sealed message, or null when it does not open (damaged, or moved to another chat).
export function open(chat, sealed) {
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12));
    d.setAAD(Buffer.from(chat));
    d.setAuthTag(sealed.subarray(12, 28));
    return Buffer.concat([d.update(sealed.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// Deletes every message older than 7 days and returns how many went (never what they said).
export async function purge() {
  const r = await q("DELETE FROM chat_messages WHERE sent < now() - interval '7 days' RETURNING id");
  if (r.length) console.log('[web] chat: deleted ' + r.length + ' messages older than 7 days');
  return r.length;
}

// Loads the key and starts the hourly delete job.
export function start(config) {
  loadKey(config.data);
  if (timer) return;
  purge().catch((e) => console.error('[web] chat delete job: ' + e.message));
  timer = setInterval(() => purge().catch((e) => console.error('[web] chat delete job: ' + e.message)), PURGE_MS);
  timer.unref();
}

// Stops the delete job (server close and tests).
export function stop() {
  clearInterval(timer);
  timer = null;
}

// The account ids this person may chat with: the Owner and Admins reach everyone; others reach the people they share
// a Mission with, and the Owner and Admins. Only active people whose role may chat.
async function reach(s) {
  const rows = can(s, 'people_view')
    ? await q('SELECT id, name, role FROM accounts WHERE NOT disabled AND id <> $1', [s.id])
    : await q(
        `SELECT DISTINCT a.id, a.name, a.role FROM accounts a
          WHERE NOT a.disabled AND a.id <> $1 AND (a.role IN ('owner', 'admin') OR a.id IN (
            SELECT p2.account FROM mission_people p1 JOIN mission_people p2 ON p2.mission = p1.mission
             WHERE p1.account = $1))`,
        [s.id],
      );
  return rows.filter((r) => roleCan(r.role, 'chat_use'));
}

// Makes sure every Mission this person is on has its chat.
async function missionChats(s) {
  await q(
    `INSERT INTO chats (id, kind, name, mission, made_by)
     SELECT substr(md5(random()::text || m.id), 1, 24), 'mission', '', m.id, $1 FROM missions m
      WHERE m.archived IS NULL AND NOT EXISTS (SELECT 1 FROM chats c WHERE c.mission = m.id)
        AND m.id IN (SELECT mission FROM mission_people WHERE account = $1)`,
    [s.id],
  );
}

// The chat if this person is in it (a Mission chat: on that Mission now), else a 404 that says nothing more.
async function chatFor(s, id) {
  const r = await q(
    `SELECT c.id, c.kind, c.name, c.mission, m.name AS mission_name FROM chats c
       LEFT JOIN missions m ON m.id = c.mission
      WHERE c.id = $1 AND (
        (c.kind = 'mission' AND m.archived IS NULL AND EXISTS (SELECT 1 FROM mission_people p WHERE p.mission = c.mission AND p.account = $2))
        OR (c.kind <> 'mission' AND EXISTS (SELECT 1 FROM chat_members x WHERE x.chat = c.id AND x.account = $2)))`,
    [String(id || ''), s.id],
  );
  if (!r.length) throw fail(404, 'That chat is not there, or you are not in it.');
  return r[0];
}

// Every chat this person is in, newest message first, each with its name, kind and unread count.
export async function list(s) {
  need(s, 'chat_use');
  await missionChats(s);
  const rows = await q(
    `SELECT c.id, c.kind, c.name, m.name AS mission_name,
            (SELECT string_agg(a.name, ', ' ORDER BY a.name) FROM chat_members x JOIN accounts a ON a.id = x.account
              WHERE x.chat = c.id AND x.account <> $1) AS others,
            (SELECT count(*) FROM chat_messages g WHERE g.chat = c.id AND NOT g.hidden AND g.sent > now() - interval '7 days'
               AND g.id > coalesce((SELECT last_id FROM chat_reads r WHERE r.chat = c.id AND r.account = $1), 0)
               AND g.author IS DISTINCT FROM $1)::int AS unread,
            (SELECT max(g.sent) FROM chat_messages g WHERE g.chat = c.id AND g.sent > now() - interval '7 days') AS last
       FROM chats c LEFT JOIN missions m ON m.id = c.mission
      WHERE (c.kind = 'mission' AND m.archived IS NULL AND EXISTS (SELECT 1 FROM mission_people p WHERE p.mission = c.mission AND p.account = $1))
         OR (c.kind <> 'mission' AND EXISTS (SELECT 1 FROM chat_members x WHERE x.chat = c.id AND x.account = $1))
      ORDER BY last DESC NULLS LAST, c.made DESC`,
    [s.id],
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    name: r.kind === 'mission' ? r.mission_name : r.kind === 'direct' ? r.others || 'Just you' : r.name,
    people: r.others || '',
    unread: r.unread,
    last: r.last,
  }));
}

// How many messages wait unread for this person across every chat (the menu's count).
export async function unread(s) {
  if (!can(s, 'chat_use')) return 0;
  return (await list(s)).reduce((n, c) => n + c.unread, 0);
}

// The last 7 days of one chat (at most 200 messages, oldest first), marked read up to the newest.
export async function read(s, { chat }) {
  need(s, 'chat_use');
  const c = await chatFor(s, chat);
  const rows = await q(
    `SELECT g.id, g.author, a.name, g.sealed, g.sent FROM chat_messages g LEFT JOIN accounts a ON a.id = g.author
      WHERE g.chat = $1 AND NOT g.hidden AND g.sent > now() - interval '7 days' ORDER BY g.id DESC LIMIT $2`,
    [c.id, SHOW],
  );
  rows.reverse();
  const top = rows.length ? rows[rows.length - 1].id : 0;
  if (top)
    await q(
      `INSERT INTO chat_reads (chat, account, last_id) VALUES ($1, $2, $3)
       ON CONFLICT (chat, account) DO UPDATE SET last_id = greatest(chat_reads.last_id, EXCLUDED.last_id)`,
      [c.id, s.id, top],
    );
  return {
    id: c.id,
    kind: c.kind,
    name: c.kind === 'mission' ? c.mission_name : c.name,
    keep_days: KEEP_DAYS,
    messages: rows.map((r) => ({
      id: String(r.id),
      who: r.name || 'Someone who left',
      mine: r.author === s.id,
      at: r.sent,
      text: open(c.id, r.sealed) ?? '(This message could not be opened.)',
    })),
  };
}

// Sends one message after the guardrails pass. The audit log gets that it was sent, never what it said.
export async function send(s, { chat, text }, ip) {
  need(s, 'chat_use');
  const c = await chatFor(s, chat);
  const now = Date.now();
  const recent = (sends.get(s.id) || []).filter((t) => now - t < 60000);
  if (recent.length >= PER_MINUTE)
    throw fail(429, 'That is a lot of messages at once. Wait a minute, then send again.');
  const t = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .trim();
  const why = check(t, (x) => core().secretKinds(x));
  if (why) {
    await log(s.id, 'chat message refused', false, c.kind + ' chat ' + c.id, ip);
    throw fail(400, why);
  }
  recent.push(now);
  sends.set(s.id, recent);
  const r = await q('INSERT INTO chat_messages (chat, author, sealed) VALUES ($1, $2, $3) RETURNING id, sent', [
    c.id,
    s.id,
    seal(c.id, t),
  ]);
  await log(s.id, 'chat message sent', true, c.kind + ' chat ' + c.id, ip);
  return { id: String(r[0].id), who: s.name, mine: true, at: r[0].sent, text: t };
}

// The people this person may start a chat with: names and role words only.
export async function people(s) {
  need(s, 'chat_use');
  return (await reach(s)).map((r) => ({ name: r.name })).sort((a, b) => a.name.localeCompare(b.name));
}

// Opens (or finds) the direct chat between this person and one other they may reach.
export async function direct(s, { name }, ip) {
  need(s, 'chat_use');
  const other = (await reach(s)).find((r) => r.name === String(name || ''));
  if (!other) throw fail(404, 'You can chat with people on your Missions, and the Owner and Admins.');
  const pair = [s.id, other.id].sort().join(':');
  const have = await q('SELECT id FROM chats WHERE pair = $1', [pair]);
  if (have.length) return { id: have[0].id };
  const id = newId();
  await q("INSERT INTO chats (id, kind, pair, made_by) VALUES ($1, 'direct', $2, $3) ON CONFLICT (pair) DO NOTHING", [
    id,
    pair,
    s.id,
  ]);
  const got = (await q('SELECT id FROM chats WHERE pair = $1', [pair]))[0].id;
  await q('INSERT INTO chat_members (chat, account) VALUES ($1, $2), ($1, $3) ON CONFLICT DO NOTHING', [
    got,
    s.id,
    other.id,
  ]);
  await log(s.id, 'chat started', true, 'direct chat ' + got, ip);
  return { id: got };
}

// Makes a group chat with a name and the people picked (each one this person may reach).
export async function group(s, { name, people: names }, ip) {
  need(s, 'chat_use');
  const n = String(name || '')
    // eslint-disable-next-line no-control-regex -- strips control characters from text people type, on purpose
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (n.length < 1 || n.length > 60) throw fail(400, 'Give the group a name of 1 to 60 characters.');
  const want = [...new Set((Array.isArray(names) ? names : []).map(String))];
  if (want.length < 2 || want.length > GROUP_MAX - 1)
    throw fail(400, 'Pick 2 to ' + (GROUP_MAX - 1) + ' people (for one person, start a direct chat).');
  const can_ = await reach(s);
  const ids = want.map((w) => can_.find((r) => r.name === w));
  if (ids.some((x) => !x)) throw fail(404, 'You can add people on your Missions, and the Owner and Admins.');
  const id = newId();
  await q("INSERT INTO chats (id, kind, name, made_by) VALUES ($1, 'group', $2, $3)", [id, n, s.id]);
  for (const a of [s.id, ...ids.map((x) => x.id)])
    await q('INSERT INTO chat_members (chat, account) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, a]);
  await log(s.id, 'chat started', true, 'group chat ' + id + ', ' + (ids.length + 1) + ' people', ip);
  return { id };
}

// Leaves a group chat (direct and Mission chats are left by leaving the person or the Mission).
export async function leave(s, { chat }, ip) {
  need(s, 'chat_use');
  const c = await chatFor(s, chat);
  if (c.kind !== 'group') throw fail(400, 'Only a group chat can be left.');
  await q('DELETE FROM chat_members WHERE chat = $1 AND account = $2', [c.id, s.id]);
  await log(s.id, 'chat left', true, 'group chat ' + c.id, ip);
  return null;
}

// Reports a message in a chat this person is in: it is hidden at once for everyone until it is reviewed.
export async function report(s, { id }, ip) {
  need(s, 'chat_use');
  const m = await q("SELECT chat FROM chat_messages WHERE id = $1 AND sent > now() - interval '7 days'", [
    /^\d{1,18}$/.test(String(id)) ? String(id) : '0',
  ]);
  if (!m.length) throw fail(404, 'That message is not there.');
  await chatFor(s, m[0].chat);
  await q('UPDATE chat_messages SET hidden = true, reported_by = $2, reported = now() WHERE id = $1', [
    String(id),
    s.id,
  ]);
  await log(s.id, 'chat message reported', true, 'message ' + id, ip);
  return null;
}

// THE OWNER AND ADMINS (chat_review): every reported message of the last 7 days, with its chat, who wrote it and who
// reported it, to keep or remove.
export async function reports(s) {
  need(s, 'chat_review');
  const rows = await q(
    `SELECT g.id, g.chat, c.kind, coalesce(m.name, c.name) AS chat_name, a.name AS author, r.name AS reporter,
            g.sealed, g.sent, g.reported
       FROM chat_messages g JOIN chats c ON c.id = g.chat LEFT JOIN missions m ON m.id = c.mission
       LEFT JOIN accounts a ON a.id = g.author LEFT JOIN accounts r ON r.id = g.reported_by
      WHERE g.hidden AND g.sent > now() - interval '7 days' ORDER BY g.reported DESC`,
  );
  return rows.map((r) => ({
    id: String(r.id),
    chat: r.kind === 'direct' ? 'A direct chat' : r.chat_name || 'A group chat',
    who: r.author || 'Someone who left',
    reporter: r.reporter || 'Someone who left',
    at: r.sent,
    reported: r.reported,
    text: open(r.chat, r.sealed) ?? '(This message could not be opened.)',
  }));
}

// THE OWNER AND ADMINS (chat_review): keeps a reported message (shown again) or removes it for good.
export async function review(s, { id, keep }, ip) {
  need(s, 'chat_review');
  const i = /^\d{1,18}$/.test(String(id)) ? String(id) : '0';
  const r = keep
    ? await q(
        'UPDATE chat_messages SET hidden = false, reported_by = NULL, reported = NULL WHERE id = $1 AND hidden RETURNING id',
        [i],
      )
    : await q('DELETE FROM chat_messages WHERE id = $1 AND hidden RETURNING id', [i]);
  if (!r.length) throw fail(404, 'That report is not there any more.');
  await log(s.id, keep ? 'chat report kept' : 'chat message removed', true, 'message ' + i, ip);
  return reports(s);
}
