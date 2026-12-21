// helpdesk.mjs - the Help desk package: tickets per Mission, filed by people on that Mission's team (DreamSuite
// accounts with 2FA; never an open form), switchable per Mission (off hides it and keeps every ticket). A ticket lands
// in the team box, or with the owner of the area it names; whoever triages may reassign it (audited). Statuses: New,
// Under review, Waiting on you (the filer), Included in sprint, Resolved, Duplicate, Cancelled, Archived. Filer and
// team talk in two-way comments; every step rings the bell of the people it concerns (lib/bell.mjs; no email).
// Screenshots: images only (PNG, JPEG, WebP), decoded and drawn again as a fresh WebP by the core (no hidden data
// survives), the original never kept. Possible duplicates are flagged by an offline word match; a person confirms.
// People decide: only someone who decides on the Mission's Requirements turns a ticket into a story (audited), and
// the ticket follows that story (planned into a sprint, released) by itself.
// Who sees what: the filer their own tickets; the assignee theirs; triagers (desk_triage, a Product Owner or Scrum
// Master there, an area owner) and writers (story_edit, a Developer or Tester there) every ticket on the Mission; the
// Owner and Admins every ticket everywhere.
// Flow: routes.mjs web_desk*, web_ticket* and GET /api/ticket-image/<id> call here; stories.mjs calls storyMoved.
// Works with: lib/agile.mjs (access, text, newId), lib/bell.mjs, lib/honors.mjs (award), lib/words.mjs,
// lib/core.mjs (imageClean), lib/db.mjs (desk_areas, tickets, ticket_notes, ticket_images), web/public/desk.js,
// docs/WEB-EDITION.md.
import { q, tx } from './db.mjs';
import { log } from './audit.mjs';
import { can } from './roles.mjs';
import { access, newId, text, on as agileOn } from './agile.mjs';
import { ring } from './bell.mjs';
import { wordsOf, alike } from './words.mjs';
import { get as core } from './core.mjs';
import { award, legend } from './honors.mjs';

// The statuses with the words people see.
export const STATUS = {
  new: 'New',
  review: 'Under review',
  waiting: 'Waiting on you',
  sprint: 'Included in sprint',
  resolved: 'Resolved',
  duplicate: 'Duplicate',
  cancelled: 'Cancelled',
  archived: 'Archived',
};
// The kinds of ticket with the words people see.
export const KIND = { bug: 'Something is broken', idea: 'An idea', question: 'A question' };
// The statuses that still need someone.
const OPEN = ['new', 'review', 'waiting', 'sprint'];
// The most screenshots on one ticket, and the largest picture sent (before it is drawn again).
const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
// How alike two tickets must read to be flagged as a possible duplicate.
const ALIKE = 0.5;
// The most tickets one list returns.
const LIST_MAX = 200;

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });
// True when this person sees every Mission (Owner and Admins).
const seesAll = (s) => can(s, 'people_view');

// The Mission's Help desk powers for this person: { a (agile access), file, triage, see, desk (switch on) }.
async function powers(s, mission) {
  const a = await access(s, mission);
  const r = await q('SELECT helpdesk FROM missions WHERE id = $1', [a.m.id]);
  const member = !!a.m.member;
  const open = !a.m.archived;
  const areaOwner = (await q('SELECT 1 FROM desk_areas WHERE mission = $1 AND owner = $2', [a.m.id, s.id])).length > 0;
  const triage =
    open && (seesAll(s) || (member && can(s, 'desk_triage')) || (member && ['po', 'sm'].includes(a.team)) || areaOwner);
  const see = seesAll(s) || triage || (member && (can(s, 'story_edit') || ['dev', 'tester'].includes(a.team)));
  return { a, desk: r[0].helpdesk, file: open && member && can(s, 'desk_file'), triage, see };
}
// Throws unless the Mission's Help desk is on.
function live(p) {
  if (!p.desk) throw fail(404, 'The Help desk is switched off for this Mission.');
}

// The ticket by id with this person's powers; a 404 when they may not see it.
async function ticket(s, id) {
  const r = await q('SELECT * FROM tickets WHERE id = $1', [String(id || '')]);
  if (!r.length) throw fail(404, 'No ticket by that id.');
  let p;
  try {
    p = await powers(s, r[0].mission);
  } catch {
    throw fail(404, 'No ticket by that id.');
  }
  live(p);
  const t = r[0];
  if (!p.see && t.filer !== s.id && t.assignee !== s.id) throw fail(404, 'No ticket by that id.');
  return { t, p };
}

// Adds one line to a ticket's notes (comment, event or the thank-you).
async function note(run, ticket2, who, kind, words) {
  await run('INSERT INTO ticket_notes (ticket, who, kind, words) VALUES ($1, $2, $3, $4)', [
    ticket2,
    who,
    kind,
    String(words).slice(0, 2000),
  ]);
}

// One ticket as the pages show it (names, words, counts; never image bytes).
function shape(r) {
  return {
    id: r.id,
    no: Number(r.no),
    mission: r.mission,
    mission_name: r.mission_name,
    title: r.title,
    kind: r.kind,
    kind_words: KIND[r.kind],
    status: r.status,
    status_words: STATUS[r.status],
    area: r.area,
    area_name: r.area_name || '',
    filer: r.filer,
    filer_name: r.filer_name || 'Someone who left',
    assignee: r.assignee,
    assignee_name: r.assignee_name || '',
    story: r.story,
    dup_of: r.dup_of,
    images: r.images,
    made: r.made,
    changed: r.changed,
  };
}
// The SELECT the lists share: a ticket with its Mission, area, people and screenshot count.
const SELECT = `SELECT t.*, m.name AS mission_name, d.name AS area_name, f.name AS filer_name, g.name AS assignee_name,
       (SELECT count(*)::int FROM ticket_images i WHERE i.ticket = t.id) AS images
  FROM tickets t JOIN missions m ON m.id = t.mission LEFT JOIN desk_areas d ON d.id = t.area
  LEFT JOIN accounts f ON f.id = t.filer LEFT JOIN accounts g ON g.id = t.assignee`;

// The Mission's Help desk: areas, people to assign, and what this person may do.
export async function desk(s, { mission }) {
  const p = await powers(s, mission);
  live(p);
  const areas = await q(
    'SELECT d.id, d.name, d.owner, a.name AS owner_name FROM desk_areas d LEFT JOIN accounts a ON a.id = d.owner WHERE d.mission = $1 ORDER BY d.name',
    [p.a.m.id],
  );
  const team = p.triage
    ? await q(
        'SELECT a.id, a.name FROM mission_people x JOIN accounts a ON a.id = x.account WHERE x.mission = $1 AND NOT a.disabled ORDER BY a.name',
        [p.a.m.id],
      )
    : [];
  return {
    mission: { id: p.a.m.id, name: p.a.m.name, archived: !!p.a.m.archived },
    may: { file: p.file, triage: p.triage, see_all: p.see, story: p.a.decide && (await agileOn()) && p.a.m.agile },
    areas: areas.map((x) => ({
      id: x.id,
      name: x.name,
      owner: s.role === 'client' ? null : x.owner,
      owner_name: s.role === 'client' ? '' : x.owner_name || '',
    })),
    team: team.map((x) => ({ id: x.id, name: x.name })),
    statuses: STATUS,
    kinds: KIND,
  };
}

// Tickets to show: one Mission's (everything this person may see there) or, with no Mission, every ticket this person
// filed or holds, plus every ticket everywhere for the Owner and Admins. Filters: status (or 'open'), area, mine
// (filed or assigned), words in the title.
export async function list(s, { mission, status, area, mine, words }) {
  const where = [];
  const args = [];
  const arg = (v) => {
    args.push(v);
    return '$' + args.length;
  };
  if (mission) {
    const p = await powers(s, mission);
    live(p);
    where.push('t.mission = ' + arg(p.a.m.id));
    if (!p.see) where.push('(t.filer = ' + arg(s.id) + ' OR t.assignee = $' + args.length + ')');
  } else if (!seesAll(s)) where.push('(t.filer = ' + arg(s.id) + ' OR t.assignee = $' + args.length + ')');
  where.push('m.helpdesk');
  const st = String(status || '');
  if (st === 'open') where.push("t.status IN ('new', 'review', 'waiting', 'sprint')");
  else if (Object.hasOwn(STATUS, st)) where.push('t.status = ' + arg(st));
  else where.push("t.status <> 'archived'");
  if (area) where.push('t.area = ' + arg(String(area)));
  if (mine) where.push('(t.filer = ' + arg(s.id) + ' OR t.assignee = $' + args.length + ')');
  const w = String(words || '').trim();
  if (w) where.push("t.title ILIKE '%' || " + arg(w.slice(0, 60).replace(/[\\%_]/g, (c) => '\\' + c)) + " || '%'");
  const rows = await q(SELECT + ' WHERE ' + where.join(' AND ') + ' ORDER BY t.changed DESC LIMIT ' + LIST_MAX, args);
  return rows.map(shape);
}

// Open tickets on the Mission that read like this one, most alike first.
async function dupes(mission, id, title) {
  const me = wordsOf(title);
  const rows = await q(
    "SELECT id, no, title FROM tickets WHERE mission = $1 AND id <> $2 AND status IN ('new', 'review', 'waiting', 'sprint')",
    [mission, id],
  );
  return rows
    .map((r) => ({ id: r.id, no: Number(r.no), title: r.title, score: alike(me, wordsOf(r.title)) }))
    .filter((r) => r.score >= ALIKE)
    .sort((x, y) => y.score - x.score)
    .slice(0, 5)
    .map(({ id, no, title }) => ({ id, no, title }));
}

// ANYONE ON THE MISSION'S TEAM: files a ticket. It goes to the owner of the area it names, else to the team box; the
// filer gets a thank-you and the owner's bell rings.
export async function file(s, { mission, kind, title, body, area }, ip) {
  const p = await powers(s, mission);
  live(p);
  if (!p.file) throw fail(403, "Only people on this Mission's team file tickets here.");
  const k = Object.hasOwn(KIND, String(kind)) ? String(kind) : 'bug';
  const t = text(title, 120, 'title');
  if (!t) throw fail(400, 'Give the ticket a short title.');
  const b = text(body, 4000, 'description', true);
  let ar = null;
  if (area) {
    const x = await q('SELECT id, owner FROM desk_areas WHERE id = $1 AND mission = $2', [String(area), p.a.m.id]);
    if (!x.length) throw fail(400, 'Pick an area of this Mission.');
    ar = x[0];
  }
  const owner =
    ar && ar.owner
      ? (await q('SELECT account FROM mission_people WHERE mission = $1 AND account = $2', [p.a.m.id, ar.owner]))[0]
      : null;
  const id = newId();
  const no = await tx(async (run) => {
    const r = await run(
      `INSERT INTO tickets (id, mission, area, title, body, kind, filer, assignee)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING no`,
      [id, p.a.m.id, ar && ar.id, t, b, k, s.id, owner ? owner.account : null],
    );
    await note(
      run,
      id,
      null,
      'thanks',
      'Thanks, ' +
        s.name +
        '. Your ticket is in' +
        (owner ? ' with the owner of its area' : " in the team's box") +
        '. The team reviews it and you will hear back here.',
    );
    return Number(r[0].no);
  });
  if (owner && owner.account !== s.id)
    await ring(owner.account, 'ticket', 'New ticket #' + no + ' on ' + p.a.m.name + ': ' + t, '/web/desk.html?t=' + id);
  await log(s.id, 'ticket filed', true, p.a.m.name + ' #' + no, ip);
  return { id, no, dupes: await dupes(p.a.m.id, id, t) };
}

// ANYONE WHO SEES IT: one ticket with its description, notes, screenshots (ids only) and possible duplicates.
export async function get(s, { id }) {
  const { t, p } = await ticket(s, id);
  const r = (await q(SELECT + ' WHERE t.id = $1', [t.id]))[0];
  const notes = await q(
    `SELECT n.at, n.kind, n.words, a.name FROM ticket_notes n LEFT JOIN accounts a ON a.id = n.who
      WHERE n.ticket = $1 ORDER BY n.id LIMIT 300`,
    [t.id],
  );
  const imgs = await q('SELECT id, width, height FROM ticket_images WHERE ticket = $1 ORDER BY id', [t.id]);
  return {
    ticket: { ...shape(r), body: t.body },
    notes: notes.map((n) => ({
      at: n.at,
      kind: n.kind,
      who: n.kind === 'thanks' ? 'DreamSuite' : n.name || 'Someone who left',
      words: n.words,
    })),
    images: imgs.map((i) => ({ id: String(i.id), width: i.width, height: i.height })),
    dupes: p.triage && OPEN.includes(t.status) ? await dupes(t.mission, t.id, t.title) : [],
    may: {
      triage: p.triage,
      comment: !p.a.m.archived,
      image: !p.a.m.archived && (t.filer === s.id || p.see) && imgs.length < MAX_IMAGES,
      story: p.triage && p.a.decide && !t.story && OPEN.includes(t.status) && (await agileOn()) && p.a.m.agile,
      answer: t.filer === s.id && t.status === 'waiting',
    },
  };
}

// ANYONE WHO SEES IT: a comment. The filer's answer to "Waiting on you" puts the ticket back under review.
export async function comment(s, { id, words }, ip) {
  const { t, p } = await ticket(s, id);
  if (p.a.m.archived) throw fail(403, 'This Mission is archived.');
  const w = text(words, 2000, 'comment', true);
  if (!w) throw fail(400, 'Write a comment first.');
  const back = t.filer === s.id && t.status === 'waiting';
  await tx(async (run) => {
    await note(run, t.id, s.id, 'comment', w);
    await run('UPDATE tickets SET changed = now()' + (back ? ", status = 'review'" : '') + ' WHERE id = $1', [t.id]);
    if (back) await note(run, t.id, s.id, 'event', s.name + ' answered: back to Under review');
  });
  const link = '/web/desk.html?t=' + t.id;
  if (t.filer && t.filer !== s.id) await ring(t.filer, 'ticket', s.name + ' commented on your ticket #' + t.no, link);
  if (t.assignee && t.assignee !== s.id && t.assignee !== t.filer)
    await ring(t.assignee, 'ticket', s.name + ' commented on ticket #' + t.no, link);
  await log(s.id, 'ticket comment', true, p.a.m.name + ' #' + t.no, ip);
  return get(s, { id: t.id });
}

// A TRIAGER: sets the status (Under review, Waiting on you, Resolved, Cancelled, Archived; Included in sprint comes
// from the story), the area or the assignee (someone on the Mission, or the team box). Every change is audited and
// rings the filer's bell; a new assignee's bell rings too.
export async function set(s, { id, status, area, assignee, why }, ip) {
  const { t, p } = await ticket(s, id);
  if (!p.triage) throw fail(403, 'Your role on this Mission does not allow triaging tickets.');
  const next = { status: t.status, area: t.area, assignee: t.assignee };
  const said = [];
  if (status !== undefined && String(status) !== t.status) {
    const st = String(status);
    if (!['review', 'waiting', 'resolved', 'cancelled', 'archived', 'new'].includes(st))
      throw fail(
        400,
        'Set Under review, Waiting on you, Resolved, Cancelled or Archived. Duplicate and sprint come from their own buttons.',
      );
    if (st === 'archived' && OPEN.includes(t.status))
      throw fail(400, 'Resolve or cancel a ticket before archiving it.');
    next.status = st;
    said.push('status ' + STATUS[st]);
  }
  if (area !== undefined && String(area || '') !== String(t.area || '')) {
    if (area) {
      const x = await q('SELECT id, name FROM desk_areas WHERE id = $1 AND mission = $2', [String(area), t.mission]);
      if (!x.length) throw fail(400, 'Pick an area of this Mission.');
      next.area = x[0].id;
      said.push('area ' + x[0].name);
    } else {
      next.area = null;
      said.push('no area');
    }
  }
  if (assignee !== undefined && String(assignee || '') !== String(t.assignee || '')) {
    if (assignee) {
      const x = await q(
        'SELECT a.id, a.name FROM mission_people x JOIN accounts a ON a.id = x.account WHERE x.mission = $1 AND x.account = $2 AND NOT a.disabled',
        [t.mission, String(assignee)],
      );
      if (!x.length) throw fail(400, 'Assign someone on this Mission.');
      next.assignee = x[0].id;
      said.push('assigned to ' + x[0].name);
    } else {
      next.assignee = null;
      said.push("back to the team's box");
    }
  }
  if (!said.length) return get(s, { id: t.id });
  const w = text(why, 300, 'reason');
  await tx(async (run) => {
    await run('UPDATE tickets SET status = $2, area = $3, assignee = $4, changed = now() WHERE id = $1', [
      t.id,
      next.status,
      next.area,
      next.assignee,
    ]);
    await note(run, t.id, s.id, 'event', s.name + ': ' + said.join(', ') + (w ? '. ' + w : ''));
  });
  const link = '/web/desk.html?t=' + t.id;
  if (t.filer && t.filer !== s.id && next.status !== t.status)
    await ring(
      t.filer,
      'ticket',
      'Your ticket #' +
        t.no +
        ' is now ' +
        STATUS[next.status] +
        (next.status === 'waiting' ? ': the team needs your answer' : ''),
      link,
    );
  if (next.assignee && next.assignee !== t.assignee && next.assignee !== s.id)
    await ring(next.assignee, 'ticket', 'Ticket #' + t.no + ' is assigned to you', link);
  await log(s.id, 'ticket triaged', true, p.a.m.name + ' #' + t.no + ': ' + said.join(', '), ip);
  return get(s, { id: t.id });
}

// A TRIAGER: confirms a duplicate. This ticket becomes Duplicate of the open one it repeats; both note it and the
// filer's bell rings.
export async function duplicate(s, { id, of }, ip) {
  const { t, p } = await ticket(s, id);
  if (!p.triage) throw fail(403, 'Your role on this Mission does not allow triaging tickets.');
  const o = await q('SELECT id, no, title FROM tickets WHERE id = $1 AND mission = $2', [String(of || ''), t.mission]);
  if (!o.length || o[0].id === t.id) throw fail(400, 'Pick another ticket on the same Mission.');
  await tx(async (run) => {
    await run("UPDATE tickets SET status = 'duplicate', dup_of = $2, changed = now() WHERE id = $1", [t.id, o[0].id]);
    await note(run, t.id, s.id, 'event', s.name + ' marked it a duplicate of #' + o[0].no + ' ' + o[0].title);
    await note(run, o[0].id, s.id, 'event', '#' + t.no + ' reported the same thing (seconded)');
  });
  if (t.filer && t.filer !== s.id)
    await ring(
      t.filer,
      'ticket',
      'Your ticket #' + t.no + ' is the same as #' + o[0].no + ', which the team is on',
      '/web/desk.html?t=' + o[0].id,
    );
  await log(s.id, 'ticket duplicate', true, p.a.m.name + ' #' + t.no + ' of #' + o[0].no, ip);
  await award({ mission: t.mission, account: t.filer, kind: 'seconded', ticket: t.id, title: o[0].title, by: s.id });
  return get(s, { id: t.id });
}

// A PERSON WHO DECIDES (Requirements on): turns a ticket into an Inbox story. Never automatic; audited. From then on
// the ticket follows its story.
export async function toStory(s, { id }, ip) {
  const { t, p } = await ticket(s, id);
  if (!p.triage || !p.a.decide) throw fail(403, 'Only a Mission lead or Product Owner turns a ticket into a story.');
  if (!(await agileOn()) || !p.a.m.agile) throw fail(400, 'Switch Requirements on for this Mission first.');
  if (t.story) throw fail(409, 'This ticket is a story already.');
  if (!OPEN.includes(t.status)) throw fail(400, 'Only an open ticket becomes a story.');
  const sid = newId();
  await tx(async (run) => {
    await run('SELECT id FROM missions WHERE id=$1 FOR UPDATE', [t.mission]);
    const [ticket] = await run('SELECT story,status FROM tickets WHERE id=$1 FOR UPDATE', [t.id]);
    if (!ticket || ticket.story || !OPEN.includes(ticket.status)) throw fail(409, 'Ticket changed. Reload the desk.');
    await run(
      `INSERT INTO stories (id, mission, kind, title, details, source, made_by, rank)
       VALUES ($1, $2, $3, $4, $5, 'desk', $6, (SELECT coalesce(max(rank), 0) + 1 FROM stories WHERE mission = $2 AND place = 'inbox'))`,
      [
        sid,
        t.mission,
        t.kind === 'bug' ? 'bug' : 'story',
        t.title,
        ('From Help desk ticket #' + t.no + '. ' + t.body).slice(0, 4000),
        s.id,
      ],
    );
    await run("INSERT INTO story_notes (story, who, kind, words) VALUES ($1, $2, 'event', $3)", [
      sid,
      s.id,
      s.name + ' made it from Help desk ticket #' + t.no,
    ]);
    await run("UPDATE tickets SET story = $2, status = 'review', changed = now() WHERE id = $1", [t.id, sid]);
    await note(run, t.id, s.id, 'event', s.name + ' turned it into a story on the Requirements page');
  });
  if (t.filer && t.filer !== s.id)
    await ring(
      t.filer,
      'ticket',
      'Your ticket #' + t.no + ' is now a story the team will plan',
      '/web/desk.html?t=' + t.id,
    );
  await log(s.id, 'ticket to story', true, p.a.m.name + ' #' + t.no, ip);
  const base = { mission: t.mission, account: t.filer, ticket: t.id, title: t.title, by: s.id };
  await award({ ...base, kind: 'accepted' });
  if (t.kind === 'bug') await award({ ...base, kind: 'bug' });
  return { story: sid };
}

// Called by stories.mjs when a story moves: tickets made from it follow (planned into a sprint, released, or ruled
// out of scope) and their filers' bells ring.
export async function storyMoved(storyId, place, release, by) {
  const st = { sprint: 'sprint', released: 'resolved', out: 'cancelled' }[place];
  if (!st) return;
  const rows = await q(
    "UPDATE tickets SET status = $2, changed = now() WHERE story = $1 AND status IN ('new', 'review', 'waiting', 'sprint') AND status <> $2 RETURNING id, no, filer, mission, title",
    [storyId, st],
  );
  const words = {
    sprint: 'is included in the current sprint',
    resolved: 'is resolved: it shipped' + (release ? ' in ' + release : ''),
    cancelled: 'was ruled out of scope by the team (the reason is on its story)',
  }[st];
  for (const r of rows) {
    await q("INSERT INTO ticket_notes (ticket, who, kind, words) VALUES ($1, NULL, 'event', $2)", [
      r.id,
      'It ' + words,
    ]);
    if (r.filer) await ring(r.filer, 'ticket', 'Your ticket #' + r.no + ' ' + words, '/web/desk.html?t=' + r.id);
    if (st !== 'cancelled')
      await award({
        mission: r.mission,
        account: r.filer,
        kind: st === 'sprint' ? 'sprint' : 'shipped',
        ticket: r.id,
        title: r.title,
        release: st === 'resolved' ? release : '',
        by,
      });
  }
  if (st === 'resolved' && rows.length) await legend(rows[0].mission, release);
}

// A TRIAGER: adds an area with an owner (someone on the Mission), changes its owner, or removes it.
export async function areaSet(s, { mission, id, name, owner, remove }, ip) {
  const p = await powers(s, mission);
  live(p);
  if (!p.triage) throw fail(403, 'Your role on this Mission does not allow changing Help desk areas.');
  let who = null;
  if (owner) {
    const x = await q('SELECT account FROM mission_people WHERE mission = $1 AND account = $2', [
      p.a.m.id,
      String(owner),
    ]);
    if (!x.length) throw fail(400, 'An area owner must be on this Mission.');
    who = x[0].account;
  }
  if (id) {
    const x = await q('SELECT id, name FROM desk_areas WHERE id = $1 AND mission = $2', [String(id), p.a.m.id]);
    if (!x.length) throw fail(404, 'No area by that id.');
    if (remove) await q('DELETE FROM desk_areas WHERE id = $1', [x[0].id]);
    else await q('UPDATE desk_areas SET owner = $2 WHERE id = $1', [x[0].id, who]);
    await log(s.id, remove ? 'desk area removed' : 'desk area owner set', true, p.a.m.name + ': ' + x[0].name, ip);
  } else {
    const n = text(name, 40, 'area name');
    if (!n) throw fail(400, 'Name the area, like Sign-in or Payments.');
    try {
      await q('INSERT INTO desk_areas (id, mission, name, owner) VALUES ($1, $2, $3, $4)', [newId(), p.a.m.id, n, who]);
    } catch {
      throw fail(409, 'This Mission has an area by that name already.');
    }
    await log(s.id, 'desk area added', true, p.a.m.name + ': ' + n, ip);
  }
  return desk(s, { mission: p.a.m.id });
}

// A MISSION'S MANAGER: switches the Help desk on or off for the Mission (off hides it and keeps every ticket).
export async function deskSwitch(s, { mission, on: want }, ip) {
  const a = await access(s, mission);
  if (!a.manage) throw fail(403, "Your role does not allow changing this Mission's Help desk.");
  await q('UPDATE missions SET helpdesk = $2 WHERE id = $1', [a.m.id, !!want]);
  await log(s.id, want ? 'help desk switched on' : 'help desk switched off', true, a.m.name, ip);
  return { on: !!want };
}

// THE FILER OR THE TEAM: adds a screenshot. The core decodes it (PNG, JPEG or WebP only, size-limited) and draws it
// again as a fresh WebP, so nothing hidden in the original (place, camera, comments) survives; the original is never
// kept or written anywhere.
export async function image(s, { id, data }, ip) {
  const { t, p } = await ticket(s, id);
  if (p.a.m.archived) throw fail(403, 'This Mission is archived.');
  if (t.filer !== s.id && !p.see) throw fail(403, 'Only the filer and the team add screenshots.');
  const raw = Buffer.from(String(data || ''), 'base64');
  if (!raw.length) throw fail(400, 'Paste or pick a picture first.');
  if (raw.length > MAX_IMAGE_BYTES) throw fail(413, 'A screenshot is up to 3 MB.');
  const n = (await q('SELECT count(*)::int AS n FROM ticket_images WHERE ticket = $1', [t.id]))[0].n;
  if (n >= MAX_IMAGES) throw fail(400, 'A ticket holds up to ' + MAX_IMAGES + ' screenshots.');
  let clean;
  try {
    clean = core().imageClean(raw);
  } catch (e) {
    throw fail(400, String(e.message || e));
  }
  await tx(async (run) => {
    await run('INSERT INTO ticket_images (ticket, by_account, webp, width, height) VALUES ($1, $2, $3, $4, $5)', [
      t.id,
      s.id,
      clean.webp,
      clean.width,
      clean.height,
    ]);
    await run('UPDATE tickets SET changed = now() WHERE id = $1', [t.id]);
    await note(run, t.id, s.id, 'event', s.name + ' added a screenshot');
  });
  await log(s.id, 'ticket screenshot', true, p.a.m.name + ' #' + t.no, ip);
  return get(s, { id: t.id });
}

// ANYONE WHO SEES THE TICKET: the bytes of one of its screenshots (always the cleaned WebP), or a 404.
export async function imageBytes(s, id) {
  const r = await q('SELECT ticket, webp FROM ticket_images WHERE id = $1', [
    /^\d{1,18}$/.test(String(id)) ? String(id) : '0',
  ]);
  if (!r.length) throw fail(404, 'not found');
  await ticket(s, r[0].ticket);
  return r[0].webp;
}

// The counts Flight Deck and the PC need for one person: open tickets they filed, tickets waiting on them (their
// answer), and open tickets assigned to them.
export async function counts(s) {
  const r = await q(
    `SELECT count(*) FILTER (WHERE t.filer = $1 AND t.status IN ('new', 'review', 'waiting', 'sprint'))::int AS filed,
            count(*) FILTER (WHERE t.filer = $1 AND t.status = 'waiting')::int AS waiting,
            count(*) FILTER (WHERE t.assignee = $1 AND t.status IN ('new', 'review'))::int AS assigned
       FROM tickets t JOIN missions m ON m.id = t.mission WHERE m.helpdesk AND m.archived IS NULL`,
    [s.id],
  );
  return r[0];
}
