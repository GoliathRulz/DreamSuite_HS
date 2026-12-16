// bell.mjs - the in-app bell: short notices kept in the database for one person (a ticket answered, work assigned to
// them, a handoff waiting). Never email and never a push service: the page asks for the count while the person is
// signed in. A notice holds a sentence and a link inside the Admin, never a secret. Read notices go after 30 days,
// any notice after 90, by a job every hour.
// Flow: helpdesk.mjs and work.mjs call ring(); routes.mjs web_bells and web_bells_read call list() and read();
// server.mjs calls start() and stop().
// Works with: lib/db.mjs (bells), web/public/shell.js (the bell count), web/public/flight.js (the list).
import { q } from './db.mjs';

// How often the clean-up job runs.
const PURGE_MS = 60 * 60 * 1000;
// The most notices one list returns, newest first.
const SHOW = 100;

let timer = null;

// Rings one person's bell: kind (ticket, work, handoff), a sentence, and a link inside the Admin (/web/...).
export async function ring(account, kind, words, link) {
  if (!account) return;
  const l = /^\/web\/[a-z0-9._-]+\.html(\?[a-z]=[a-f0-9]{1,40})?$/.test(String(link || '')) ? link : '/web/flight.html';
  await q('INSERT INTO bells (account, kind, words, link) VALUES ($1, $2, $3, $4)', [
    account,
    String(kind || 'note').slice(0, 20),
    String(words || '').slice(0, 300),
    l,
  ]);
}

// This person's notices, newest first, with how many are unread.
export async function list(s) {
  const rows = await q(
    'SELECT id, at, kind, words, link, read FROM bells WHERE account = $1 ORDER BY id DESC LIMIT ' + SHOW,
    [s.id],
  );
  return {
    unread: await unread(s),
    bells: rows.map((r) => ({ id: String(r.id), at: r.at, kind: r.kind, words: r.words, link: r.link, read: r.read })),
  };
}

// How many unread notices this person has.
export async function unread(s) {
  return (await q('SELECT count(*)::int AS n FROM bells WHERE account = $1 AND NOT read', [s.id]))[0].n;
}

// Marks one notice (id) or all of this person's notices read; nobody can touch another person's bell.
export async function read(s, { id }) {
  if (id)
    await q('UPDATE bells SET read = true WHERE account = $1 AND id = $2', [
      s.id,
      /^\d{1,18}$/.test(String(id)) ? String(id) : '0',
    ]);
  else await q('UPDATE bells SET read = true WHERE account = $1 AND NOT read', [s.id]);
  return list(s);
}

// Deletes read notices older than 30 days and any notice older than 90; returns how many went.
export async function purge() {
  const r = await q(
    "DELETE FROM bells WHERE (read AND at < now() - interval '30 days') OR at < now() - interval '90 days' RETURNING id",
  );
  return r.length;
}

// Starts the hourly clean-up job.
export function start() {
  if (timer) return;
  purge().catch((e) => console.error('[web] bell clean-up: ' + e.message));
  timer = setInterval(() => purge().catch((e) => console.error('[web] bell clean-up: ' + e.message)), PURGE_MS);
  timer.unref();
}

// Stops the clean-up job (server close and tests).
export function stop() {
  clearInterval(timer);
  timer = null;
}
