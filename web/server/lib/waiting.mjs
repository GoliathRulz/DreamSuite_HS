// waiting.mjs - what waits on one person, short enough to travel to their linked PCs with each sync: a count and a
// few plain lines (ticket numbers and titles, work and handoff titles, how many chat messages are unread), never a
// ticket's description, a comment, a message or a key. The PC shows them in a pop-up with Open in Admin; everything
// is answered on the web Admin.
// Flow: link.mjs sync() calls forAccount() for the device's own account; Flight Deck shows the same things in full.
// Works with: lib/helpdesk.mjs (tickets), lib/work.mjs (work, handoffs), lib/chat.mjs (unread), lib/link.mjs,
// src-tauri/src/link.rs (Waiting), ui/waiting.js.
import { q } from './db.mjs';
import { unread } from './chat.mjs';

// The most lines sent to a PC, and the longest a line may be.
const LINES = 12;
const LINE_MAX = 160;

// Cuts a line to the length a PC shows.
const cut = (t) => (t.length > LINE_MAX ? t.slice(0, LINE_MAX - 1) + '…' : t);

// What waits on this account now: { total, lines: [{ kind, words }] }, newest first within each kind. Work given to
// them by someone else shows for 2 days; handoffs, tickets and unread chat until they are answered.
export async function forAccount(account) {
  const lines = [];
  const add = (kind, words) => lines.push({ kind, words: cut(words) });
  const hand = await q(
    `SELECT w.title, m.name AS mission FROM work w JOIN missions m ON m.id = w.mission
      WHERE w.handoff_to = $1 AND w.state = 'open' AND m.archived IS NULL ORDER BY w.changed DESC LIMIT 20`,
    [account],
  );
  for (const r of hand) add('handoff', 'Handoff waiting: ' + r.title + ' on ' + r.mission);
  const tix = await q(
    `SELECT t.no, t.title, t.status, t.filer = $1 AS filed, m.name AS mission
       FROM tickets t JOIN missions m ON m.id = t.mission
      WHERE m.helpdesk AND m.archived IS NULL AND (
        (t.filer = $1 AND t.status = 'waiting') OR (t.assignee = $1 AND t.status IN ('new', 'review')))
      ORDER BY t.changed DESC LIMIT 20`,
    [account],
  );
  for (const r of tix)
    add(
      'ticket',
      (r.filed && r.status === 'waiting' ? 'Your answer needed: ticket #' : 'Ticket assigned to you: #') +
        r.no +
        ' ' +
        r.title +
        ' on ' +
        r.mission,
    );
  const work = await q(
    `SELECT w.title, m.name AS mission FROM work w JOIN missions m ON m.id = w.mission
      WHERE w.owner = $1 AND w.state = 'open' AND m.archived IS NULL
        AND EXISTS (
          SELECT 1 FROM work_events e WHERE e.work = w.id AND e.who <> $1 AND e.at > now() - interval '2 days'
            AND e.kind IN ('made', 'owner', 'handoff'))
      ORDER BY w.changed DESC LIMIT 20`,
    [account],
  );
  for (const r of work) add('work', 'Work given to you: ' + r.title + ' on ' + r.mission);
  const chat = await unread({ id: account });
  if (chat) add('chat', chat + ' unread chat message' + (chat === 1 ? '' : 's'));
  const total = lines.length;
  return { total, lines: lines.slice(0, LINES) };
}
