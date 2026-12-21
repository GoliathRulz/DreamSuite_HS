// review.mjs - the AI-supported review of Help desk tickets, switchable per Mission (off by default). Three steps, a
// person deciding at each:
// 1. Roll-up: open tickets that read alike are grouped on the server by an offline word match (no AI, no network, no
//    tokens), with who filed each.
// 2. Brief: a person who triages asks for a brief on a group. The team's own agent on a linked PC writes it (the web
//    Admin never holds an AI key): the ask travels with that PC's next sync, with the tickets' titles and descriptions
//    after personal data and keys are removed, and the agent answers through DreamSuite's suggest tools. Every
//    sentence must name the tickets it comes from (#12), or the answer is refused. The answer records which agent,
//    on which device, when, and which tickets went in.
// 3. Idea: once the team likes it, a person who decides asks "Show me the idea": the agent drafts a concept (a flow
//    or picture in words, where it sits, what data it touches, risks, how to roll it out). It never touches code.
//    The team then picks Plan it (an Inbox story on Requirements), Explore deeper (a new ask with the question) or
//    Park it. Every step is audited and rings the asker's bell.
// Flow: routes.mjs web_review*, link.mjs sync() calls asksFor() and answer().
// Works with: lib/helpdesk.mjs, lib/words.mjs, lib/chatguard.mjs (redact), lib/agile.mjs, lib/bell.mjs,
// lib/db.mjs (reviews), src-tauri/src/keyhand_bridge.rs (review_asks, answer_review), web/public/desk.js.
import { q, tx } from './db.mjs';
import { log } from './audit.mjs';
import { access, newId, text, on as agileOn } from './agile.mjs';
import { can } from './roles.mjs';
import { ring } from './bell.mjs';
import { wordsOf, alike } from './words.mjs';
import { redact } from './chatguard.mjs';
import { get as core } from './core.mjs';

// The kinds of ask, with the words people see.
export const KINDS = { brief: 'Brief on a group of tickets', idea: 'Show me the idea' };
// The states of an ask, with the words people see.
export const STATES = {
  waiting: 'Waiting for an agent',
  answered: 'Answered: the team decides',
  planned: 'Planned (a story on Requirements)',
  explore: 'Explored deeper (a new ask)',
  parked: 'Parked',
};
// How alike two tickets must read to share a roll-up group, the most tickets in one ask, the longest answer, and how
// long an ask waits for an agent before it lapses.
const GROUP_ALIKE = 0.3;
const ASK_TICKETS = 20;
const ANSWER_MAX = 8000;
const ASK_DAYS = 7;

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });

// The Mission's review powers for this person: { a, on, triage, decide }.
async function powers(s, mission) {
  const a = await access(s, mission);
  const r = await q('SELECT ai_review, helpdesk FROM missions WHERE id = $1', [a.m.id]);
  const member = !!a.m.member;
  const triage =
    !a.m.archived &&
    (can(s, 'people_view') || (member && can(s, 'desk_triage')) || (member && ['po', 'sm'].includes(a.team)));
  return { a, on: r[0].ai_review && r[0].helpdesk, triage, decide: triage && a.decide };
}

// One ask as the pages show it.
function shape(r) {
  return {
    id: r.id,
    kind: r.kind,
    kind_words: KINDS[r.kind],
    state: r.state,
    state_words: STATES[r.state],
    title: r.title,
    note: r.note,
    tickets: r.nos.map(Number),
    asked_by: r.asked_name || 'Someone who left',
    asked_at: r.asked_at,
    body: r.body,
    agent: r.agent,
    device: r.device_name || '',
    answered_at: r.answered_at,
    decided_by: r.decided_name || '',
    decided_at: r.decided_at,
    parent: r.parent,
  };
}
// The SELECT the views share: an ask with its people, device and ticket numbers.
const SELECT = `SELECT r.*, a.name AS asked_name, d.name AS decided_name, v.name AS device_name,
       ARRAY(SELECT t.no FROM tickets t WHERE t.id = ANY(r.tickets) ORDER BY t.no) AS nos
  FROM reviews r LEFT JOIN accounts a ON a.id = r.asked_by LEFT JOIN accounts d ON d.id = r.decided_by
  LEFT JOIN devices v ON v.id = r.device`;

// A PERSON WHO TRIAGES: the roll-up (open tickets grouped by an offline word match) and every ask on the Mission.
export async function view(s, { mission }) {
  const p = await powers(s, mission);
  if (!p.on) return { on: false, manage: p.a.manage, groups: [], asks: [] };
  if (!p.triage) throw fail(403, 'Only people who triage the Help desk see the AI review.');
  await q(
    "UPDATE reviews SET state = 'parked', note = 'No agent answered within 7 days' WHERE mission = $1 AND state = 'waiting' AND asked_at < now() - make_interval(days => $2)",
    [p.a.m.id, ASK_DAYS],
  );
  const open = await q(
    `SELECT t.id, t.no, t.title, t.kind, f.name AS filer FROM tickets t LEFT JOIN accounts f ON f.id = t.filer
      WHERE t.mission = $1 AND t.status IN ('new', 'review', 'waiting') ORDER BY t.no LIMIT 300`,
    [p.a.m.id],
  );
  const groups = [];
  const words = open.map((t) => wordsOf(t.title));
  const used = new Set();
  open.forEach((t, i) => {
    if (used.has(i)) return;
    const g = [i];
    for (let j = i + 1; j < open.length; j++)
      if (!used.has(j) && g.some((k) => alike(words[k], words[j]) >= GROUP_ALIKE)) g.push(j);
    if (g.length < 2) return;
    g.forEach((k) => used.add(k));
    groups.push(
      g.map((k) => ({ id: open[k].id, no: Number(open[k].no), title: open[k].title, filer: open[k].filer || '' })),
    );
  });
  const asks = await q(SELECT + ' WHERE r.mission = $1 ORDER BY r.asked_at DESC LIMIT 50', [p.a.m.id]);
  return {
    on: true,
    manage: p.a.manage,
    decide: p.decide,
    agile: (await agileOn()) && !!p.a.m.agile,
    groups,
    singles: open.filter((t, i) => !used.has(i)).map((t) => ({ id: t.id, no: Number(t.no), title: t.title })),
    asks: asks.map(shape),
    kinds: KINDS,
    states: STATES,
  };
}

// A PERSON WHO TRIAGES (brief) or DECIDES (idea): asks the team's agent. Tickets must be open tickets of the Mission.
export async function ask(s, { mission, kind, tickets, title, note }, ip) {
  const p = await powers(s, mission);
  if (!p.on) throw fail(404, 'The AI review is switched off for this Mission.');
  const k = String(kind);
  if (!Object.hasOwn(KINDS, k)) throw fail(400, 'Ask for a brief or an idea.');
  if (k === 'brief' ? !p.triage : !p.decide)
    throw fail(
      403,
      k === 'brief'
        ? 'Only people who triage ask for a brief.'
        : 'Only a Mission lead or Product Owner asks for an idea.',
    );
  const ids = [...new Set((Array.isArray(tickets) ? tickets : []).map(String))].slice(0, ASK_TICKETS);
  const ok = ids.length ? await q('SELECT id FROM tickets WHERE mission = $1 AND id = ANY($2)', [p.a.m.id, ids]) : [];
  if (!ok.length || ok.length !== ids.length) throw fail(400, 'Pick tickets of this Mission.');
  const t = text(title, 120, 'title');
  if (!t) throw fail(400, 'Give the ask a short title.');
  const n = text(note, 600, 'question', true);
  const id = newId();
  await q(
    'INSERT INTO reviews (id, mission, kind, title, note, tickets, asked_by) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [id, p.a.m.id, k, t, n, ids, s.id],
  );
  await log(s.id, 'ai review asked', true, p.a.m.name + ': ' + KINDS[k] + ', ' + ids.length + ' tickets', ip);
  return view(s, { mission: p.a.m.id });
}

// A PERSON WHO DECIDES: Plan it (an Inbox story with the draft), Explore deeper (a new ask with the question, the
// answer kept) or Park it, for an answered ask.
export async function decide(s, { id, decision, question }, ip) {
  const r = await q('SELECT * FROM reviews WHERE id = $1', [String(id || '')]);
  if (!r.length) throw fail(404, 'No ask by that id.');
  const x = r[0];
  const p = await powers(s, x.mission);
  if (!p.on) throw fail(404, 'The AI review is switched off for this Mission.');
  if (!p.decide) throw fail(403, 'Only a Mission lead or Product Owner decides on an AI draft.');
  const d = String(decision);
  if (!['planned', 'explore', 'parked'].includes(d)) throw fail(400, 'Pick Plan it, Explore deeper or Park it.');
  if (d !== 'parked' && x.state !== 'answered') throw fail(400, 'Only an answered ask can be planned or explored.');
  if (!['waiting', 'answered'].includes(x.state)) throw fail(400, 'This ask is decided already.');
  if (d === 'planned' && (!(await agileOn()) || !p.a.m.agile))
    throw fail(400, 'Switch Requirements on for this Mission first.');
  await tx(async (run) => {
    await run('SELECT id FROM missions WHERE id=$1 FOR UPDATE', [x.mission]);
    const [current] = await run('SELECT state FROM reviews WHERE id=$1 FOR UPDATE', [x.id]);
    if (!current || current.state !== x.state) throw fail(409, 'Review changed. Reload it.');
    if (d === 'planned') {
      await run(
        `INSERT INTO stories (id, mission, kind, title, details, source, made_by, rank)
       VALUES ($1, $2, 'feature', $3, $4, 'review', $5,
               (SELECT coalesce(max(rank), 0) + 1 FROM stories WHERE mission = $2 AND place = 'inbox'))`,
        [
          newId(),
          x.mission,
          x.title,
          ('From the AI review (' + (x.agent || 'agent') + '), checked by ' + s.name + '.\n\n' + x.body).slice(0, 4000),
          s.id,
        ],
      );
    }
    if (d === 'explore') {
      const qn = text(question, 600, 'question');
      if (!qn) throw fail(400, 'Say what to explore deeper.');
      await run(
        'INSERT INTO reviews (id, mission, kind, title, note, tickets, asked_by, parent) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [newId(), x.mission, x.kind, x.title, qn, x.tickets, s.id, x.id],
      );
    }
    await run('UPDATE reviews SET state = $2, decided_by = $3, decided_at = now() WHERE id = $1', [x.id, d, s.id]);
  });
  await log(s.id, 'ai review decided', true, p.a.m.name + ': ' + STATES[d], ip);
  if (x.asked_by && x.asked_by !== s.id)
    await ring(
      x.asked_by,
      'review',
      s.name + ' decided on the AI ' + x.kind + ' "' + x.title + '": ' + STATES[d],
      '/web/desk.html?m=' + x.mission,
    );
  return view(s, { mission: x.mission });
}

// A MISSION'S MANAGER: switches the AI review on or off for the Mission (off hides it and keeps every answer).
export async function setSwitch(s, { mission, on: want }, ip) {
  const a = await access(s, mission);
  if (!a.manage) throw fail(403, "Your role does not allow changing this Mission's AI review.");
  await q('UPDATE missions SET ai_review = $2 WHERE id = $1', [a.m.id, !!want]);
  await log(s.id, want ? 'ai review switched on' : 'ai review switched off', true, a.m.name, ip);
  return { on: !!want };
}

// The Mission a device's person has open, by name, when that person is on it, can still sign in, may triage there and
// its AI review is on; else null. A device answers and reads only what its own person could on the web.
async function deviceMission(device, missionName) {
  if (!missionName) return null;
  const m = await q(
    `SELECT m.id, m.name FROM missions m JOIN mission_people p ON p.mission = m.id AND p.account = $1
      WHERE lower(m.name) = lower($2) AND m.archived IS NULL`,
    [device.account, String(missionName)],
  );
  const who = (await q('SELECT id, name, role FROM accounts WHERE id = $1 AND NOT disabled', [device.account]))[0];
  if (!m.length || !who) return null;
  const p = await powers(who, m[0].id).catch(() => null);
  return p && p.on && p.triage ? m[0] : null;
}

// DEVICE SYNC: the asks waiting for an agent on the Mission this device has open, when its person is on that Mission
// and may triage it. Ticket text goes with personal data and keys removed; nothing else about the team.
export async function asksFor(device, missionName) {
  const m = await deviceMission(device, missionName);
  if (!m) return [];
  const rows = await q(
    "SELECT id, kind, title, note, tickets FROM reviews WHERE mission = $1 AND state = 'waiting' ORDER BY asked_at LIMIT 5",
    [m.id],
  );
  // The key scanner; without it nothing leaves for an agent (fails closed).
  let keys;
  try {
    core().secretKinds('');
    keys = (t) => core().secretKinds(t);
  } catch {
    return [];
  }
  const out = [];
  for (const r of rows) {
    const t = await q('SELECT no, title, body, kind FROM tickets WHERE id = ANY($1) ORDER BY no', [r.tickets]);
    out.push({
      id: r.id,
      kind: r.kind,
      title: r.title,
      question: r.note,
      tickets: t.map((x) => ({
        no: Number(x.no),
        kind: x.kind,
        title: redact(x.title, keys),
        body: redact(x.body, keys).slice(0, 2000),
      })),
    });
  }
  return out;
}

// True when every sentence of a brief names at least one of the ask's tickets (#12); headings and list markers alone
// do not count as sentences.
export function cited(body, nos) {
  const ok = new Set(nos.map(String));
  const sentences = String(body)
    .split(/(?<=[.!?])\s+|\n+/)
    .map((x) => x.replace(/^[#>*\-\d. ]+/, '').trim())
    .filter((x) => x.length > 12);
  return sentences.length > 0 && sentences.every((x) => (x.match(/#(\d+)/g) || []).some((n) => ok.has(n.slice(1))));
}

// DEVICE SYNC: one agent's answer to an ask. Refused unless the ask waits on that device's Mission, its person may
// triage there, the text is clean, and (a brief) every sentence names its tickets, or (an idea) it names at least one.
export async function answer(device, missionName, a, ip) {
  const r = await q(SELECT + " WHERE r.id = $1 AND r.state = 'waiting'", [String((a && a.id) || '')]);
  if (!r.length) return { ok: false, text: 'That ask is not waiting any more.' };
  const x = r[0];
  const dm = await deviceMission(device, missionName);
  if (!dm || dm.id !== x.mission)
    return { ok: false, text: "This device's person may not answer on that Mission, or its AI review is off." };
  const m = [dm];
  const body = String((a && a.text) || '').trim();
  if (!body || body.length > ANSWER_MAX) return { ok: false, text: 'An answer is 1 to 8000 characters.' };
  // eslint-disable-next-line no-control-regex -- refuses control characters in an agent's answer, on purpose
  if (/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body))
    return { ok: false, text: 'An answer is plain text: no angle brackets or control characters.' };
  let kinds;
  try {
    kinds = core().secretKinds(body);
  } catch {
    return { ok: false, text: 'The web Admin could not check the answer for keys, so it was not saved.' };
  }
  if (kinds.length) return { ok: false, text: 'That answer holds something shaped like a key. It was not saved.' };
  const nos = x.nos.map(String);
  if (x.kind === 'brief' ? !cited(body, nos) : !(body.match(/#(\d+)/g) || []).some((n) => nos.includes(n.slice(1))))
    return {
      ok: false,
      text:
        x.kind === 'brief'
          ? 'Every sentence of a brief names the tickets it comes from, like #12. Tickets here: #' +
            nos.join(', #') +
            '.'
          : 'Name at least one of the tickets the idea comes from, like #' + nos[0] + '.',
    };
  const agent =
    String((a && a.agent) || 'agent')
      .replace(/[^\w .()-]/g, '')
      .slice(0, 60) || 'agent';
  await q(
    "UPDATE reviews SET state = 'answered', body = $2, agent = $3, device = $4, answered_at = now() WHERE id = $1 AND state = 'waiting'",
    [x.id, body, agent, device.id],
  );
  await log(device.account, 'ai review answered', true, m[0].name + ': ' + KINDS[x.kind] + ' by ' + agent, ip);
  if (x.asked_by)
    await ring(
      x.asked_by,
      'review',
      'The agent answered "' + x.title + '" on ' + m[0].name + ': the team decides',
      '/web/desk.html?m=' + x.mission,
    );
  return { ok: true, text: 'Saved on the web Admin. The team decides what happens next.' };
}
