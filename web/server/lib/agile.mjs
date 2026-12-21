// agile.mjs - the Requirements package's switches, access and sprints. Agile project management is a component the
// Owner switches on for the whole Admin (off on a fresh install, so someone working alone never sees it); then each
// Mission has its own switch, its Definition of Ready and Definition of Done, and a team role for each person on it
// (Product Owner, Scrum Master, Developer, Tester, Stakeholder). Switched off, everything is hidden and kept.
// Who may do what on a Mission's Requirements: the role switches (story_edit, story_decide, uat_test) on any Mission
// the person is on, plus what their team role there adds. A team role never opens account data: those switches are
// locked in roles.mjs and nothing here reads them.
// Sprints: planned, then one active at a time, then closed. Closing records the points finished (for velocity), sends
// finished stories to UAT and unfinished ones back to the top of the backlog, and turns retrospective actions into
// Inbox stories.
// Flow: routes.mjs web_agile*, web_mission_agile, web_team_role, web_sprint_*, web_standup call here; stories.mjs
// asks access() and live() before every story command.
// Works with: lib/db.mjs (admin_settings, missions, mission_people, sprints, standups, stories), lib/roles.mjs,
// lib/guard.mjs, lib/audit.mjs, lib/stories.mjs, web/public/reqs.js, docs/WEB-EDITION.md.
import crypto from 'node:crypto';
import { q, tx } from './db.mjs';
import { log } from './audit.mjs';
import { can } from './roles.mjs';
import { refuseSecrets } from './guard.mjs';

// The team roles on one Mission, with the words people see.
export const TEAM = {
  po: 'Product Owner',
  sm: 'Scrum Master',
  dev: 'Developer',
  tester: 'Tester',
  stakeholder: 'Stakeholder',
};
// What each team role adds on its Mission: edit (write stories), decide (rank, park, rule out, plan, release), uat.
const ADDS = {
  po: ['edit', 'decide', 'uat'],
  sm: ['edit', 'decide'],
  dev: ['edit'],
  tester: ['edit', 'uat'],
  stakeholder: ['uat'],
};
// The role switch behind each of the three powers.
const SWITCH = { edit: 'story_edit', decide: 'story_decide', uat: 'uat_test' };
// How many closed sprints velocity averages over.
const VELOCITY_OF = 3;

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });
// A fresh id: 24 hex characters.
export const newId = () => crypto.randomBytes(12).toString('hex');

// Text people type: trimmed, control characters and angle brackets refused, at most n characters, no secrets.
// `lines` keeps line breaks (for longer text); otherwise spaces are tidied into one line.
export function text(t, n, what, lines = false) {
  let v = String(t ?? '').replace(/\r\n/g, '\n');
  v = lines ? v.trim() : v.trim().replace(/\s+/g, ' ');
  // eslint-disable-next-line no-control-regex -- refuses control characters in text people type, on purpose
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/.test(v))
    throw fail(400, 'The ' + what + ' cannot hold < or > or control characters.');
  if (v.length > n) throw fail(400, 'The ' + what + ' is up to ' + n + ' characters.');
  refuseSecrets(v, what);
  return v;
}

// The system switch: true when the Owner has switched Agile project management on.
export async function on() {
  const r = await q("SELECT value FROM admin_settings WHERE key = 'agile'");
  return !!(r.length && r[0].value === true);
}

// The system switch for the page, with whether this person may change it (the Owner only).
export async function view(s) {
  return { on: await on(), may: s.role === 'owner' };
}

// THE OWNER: switches Agile project management on or off for the whole Admin. Off hides it and keeps every story.
export async function set(s, { on: want }, ip) {
  if (s.role !== 'owner') throw fail(403, 'Only the Owner switches Agile project management on or off.');
  await q(
    `INSERT INTO admin_settings (key, value, set_by) VALUES ('agile', $1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, set_by = EXCLUDED.set_by, set_at = now()`,
    [JSON.stringify(!!want), s.id],
  );
  await log(s.id, want ? 'agile switched on' : 'agile switched off', true, 'whole Admin', ip);
  return view(s);
}

// True when this person sees every Mission (Owner, Admins and anyone who may make Missions).
const seesAll = (s) => can(s, 'missions_make') || can(s, 'people_view');

// The Mission and what this person may do on its Requirements: { m, team, edit, decide, uat, manage }. A 404 when
// they may not see the Mission (so its name never leaks).
export async function access(s, mission) {
  const r = await q(
    `SELECT m.id, m.name, m.archived, m.agile, m.ready, m.done_def, p.account AS member, p.team_role
       FROM missions m LEFT JOIN mission_people p ON p.mission = m.id AND p.account = $2
      WHERE m.id = $1`,
    [String(mission || ''), s.id],
  );
  if (!r.length || (!r[0].member && !seesAll(s))) throw fail(404, 'No Mission by that id.');
  const m = r[0];
  const team = m.team_role || '';
  const adds = ADDS[team] || [];
  const open = !m.archived;
  const has = (k) => open && (adds.includes(k) || ((!!m.member || seesAll(s)) && can(s, SWITCH[k])));
  const manage = open && (can(s, 'missions_make') || (can(s, 'missions_members') && !!m.member));
  return { m, team, edit: has('edit'), decide: has('decide'), uat: has('uat'), manage };
}

// Throws unless Agile is on for the Admin and for this Mission (so a switched-off package answers nothing).
export async function live(a) {
  if (!(await on())) throw fail(404, 'Agile project management is switched off for this Admin.');
  if (!a.m.agile) throw fail(404, 'Requirements are switched off for this Mission.');
}

// Throws a 403 with a plain sentence unless the person has that power on the Mission.
export function needPower(a, k, words) {
  if (!a[k]) throw fail(403, 'Your role on this Mission does not allow ' + words + '.');
}

// A MISSION'S MANAGER (or a decider): its own switch, Definition of Ready and Definition of Done.
export async function missionSet(s, { mission, agile, ready, done_def: doneDef }, ip) {
  if (!(await on())) throw fail(404, 'Agile project management is switched off for this Admin.');
  const a = await access(s, mission);
  if (!a.manage && !a.decide) throw fail(403, "Your role does not allow changing this Mission's Requirements.");
  const next = {
    agile: agile === undefined ? a.m.agile : !!agile,
    ready: ready === undefined ? a.m.ready : text(ready, 2000, 'Definition of Ready', true),
    done: doneDef === undefined ? a.m.done_def : text(doneDef, 2000, 'Definition of Done', true),
  };
  await q('UPDATE missions SET agile = $2, ready = $3, done_def = $4 WHERE id = $1', [
    a.m.id,
    next.agile,
    next.ready,
    next.done,
  ]);
  await log(s.id, 'mission requirements set', true, a.m.name + (next.agile ? '' : ' (switched off)'), ip);
  return { agile: next.agile, ready: next.ready, done_def: next.done };
}

// A MISSION'S MANAGER: gives a person on the Mission a team role, or none.
export async function teamRole(s, { mission, account, role }, ip) {
  if (!(await on())) throw fail(404, 'Agile project management is switched off for this Admin.');
  const a = await access(s, mission);
  if (!a.manage) throw fail(403, 'Your role does not allow changing team roles on this Mission.');
  const r = String(role || '');
  if (r && !Object.hasOwn(TEAM, r)) throw fail(400, 'No such team role.');
  const done = await q(
    'UPDATE mission_people p SET team_role = $3 FROM accounts x WHERE x.id = p.account AND p.mission = $1 AND p.account = $2 RETURNING x.name',
    [a.m.id, String(account || ''), r],
  );
  if (!done.length) throw fail(404, 'That person is not on this Mission.');
  await log(s.id, 'team role set', true, a.m.name + ': ' + done[0].name + ' ' + (TEAM[r] || 'none'), ip);
  return team(a.m.id);
}

// Everyone on a Mission with their team role (names and team role words only).
export async function team(mission) {
  const rows = await q(
    'SELECT a.id, a.name, p.team_role FROM mission_people p JOIN accounts a ON a.id = p.account WHERE p.mission = $1 AND NOT a.disabled ORDER BY a.name',
    [mission],
  );
  return rows.map((r) => ({ id: r.id, name: r.name, team_role: r.team_role, team_words: TEAM[r.team_role] || '' }));
}

// The Mission's sprints, newest first, with their points and stand-up notes of the active one.
export async function sprints(mission) {
  const rows = await q(
    `SELECT s.id, s.name, s.goal, s.starts, s.ends, s.state, s.review, s.retro, s.done_points, s.closed,
            coalesce((SELECT sum(coalesce(points, 0)) FROM stories t WHERE t.sprint = s.id), 0)::int AS planned
       FROM sprints s WHERE s.mission = $1 ORDER BY s.made DESC`,
    [mission],
  );
  const active = rows.find((r) => r.state === 'active');
  const notes = active
    ? await q(
        `SELECT a.name, u.day, u.words FROM standups u JOIN accounts a ON a.id = u.account
          WHERE u.sprint = $1 ORDER BY u.day DESC, a.name LIMIT 60`,
        [active.id],
      )
    : [];
  const closed = rows.filter((r) => r.state === 'closed' && r.done_points != null).slice(0, VELOCITY_OF);
  return {
    list: rows.map((r) => ({
      id: r.id,
      name: r.name,
      goal: r.goal,
      starts: r.starts ? r.starts.toISOString().slice(0, 10) : '',
      ends: r.ends ? r.ends.toISOString().slice(0, 10) : '',
      state: r.state,
      review: r.review,
      retro: r.retro,
      planned: r.planned,
      done_points: r.done_points,
    })),
    standups: notes.map((n) => ({ who: n.name, day: n.day.toISOString().slice(0, 10), words: n.words })),
    velocity: closed.length ? Math.round(closed.reduce((n, r) => n + r.done_points, 0) / closed.length) : null,
  };
}

// A date as people pick it (YYYY-MM-DD), or null.
function day(d, what) {
  const v = String(d || '').trim();
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z')))
    throw fail(400, 'The ' + what + ' is a date like 2026-12-31.');
  return v;
}

// A DECIDER: plans a new sprint (name, goal, start and end dates).
export async function sprintMake(s, { mission, name, goal, starts, ends }, ip) {
  const a = await access(s, mission);
  await live(a);
  needPower(a, 'decide', 'planning sprints');
  const n = text(name, 60, 'sprint name');
  if (!n) throw fail(400, 'Give the sprint a name.');
  const st = day(starts, 'start date');
  const en = day(ends, 'end date');
  if (st && en && en < st) throw fail(400, 'A sprint ends after it starts.');
  const id = newId();
  await q('INSERT INTO sprints (id, mission, name, goal, starts, ends, made_by) VALUES ($1, $2, $3, $4, $5, $6, $7)', [
    id,
    a.m.id,
    n,
    text(goal, 300, 'sprint goal'),
    st,
    en,
    s.id,
  ]);
  await log(s.id, 'sprint planned', true, a.m.name + ': ' + n, ip);
  return { id };
}

// A DECIDER: starts a planned sprint (one active at a time), or closes the active one. Closing keeps the review and
// retrospective, records the points finished, sends finished stories to UAT and the rest back to the top of the
// backlog, and makes each retrospective action an Inbox story.
export async function sprintSet(s, { id, state, review, retro, actions }, ip) {
  const sp = await q('SELECT id, mission, name, state FROM sprints WHERE id = $1', [String(id || '')]);
  if (!sp.length) throw fail(404, 'No sprint by that id.');
  const a = await access(s, sp[0].mission);
  await live(a);
  needPower(a, 'decide', 'starting or closing sprints');
  const want = String(state || '');
  if (want === 'active') {
    if (sp[0].state !== 'planned') throw fail(400, 'Only a planned sprint can start.');
    if ((await q("SELECT 1 FROM sprints WHERE mission = $1 AND state = 'active'", [a.m.id])).length)
      throw fail(409, 'Close the active sprint first. One sprint runs at a time.');
    await q("UPDATE sprints SET state = 'active' WHERE id = $1", [sp[0].id]);
    await log(s.id, 'sprint started', true, a.m.name + ': ' + sp[0].name, ip);
    return { ok: true };
  }
  if (want !== 'closed') throw fail(400, 'A sprint can be started (active) or closed.');
  if (sp[0].state === 'closed') throw fail(400, 'That sprint is closed already.');
  const rv = text(review, 4000, 'sprint review', true);
  const rt = text(retro, 4000, 'retrospective', true);
  const acts = (Array.isArray(actions) ? actions : []).slice(0, 20).map((x) => text(x, 120, 'retrospective action'));
  await tx(async (run) => {
    await run('SELECT id FROM missions WHERE id=$1 FOR UPDATE', [a.m.id]);
    const [current] = await run('SELECT state FROM sprints WHERE id=$1 FOR UPDATE', [sp[0].id]);
    if (!current || current.state === 'closed') throw fail(409, 'This sprint has already closed.');
    const done = await run(
      "SELECT coalesce(sum(coalesce(points, 0)), 0)::int AS n FROM stories WHERE sprint = $1 AND place = 'sprint' AND col = 'done'",
      [sp[0].id],
    );
    const top = (
      await run("SELECT coalesce(min(rank), 0) AS r FROM stories WHERE mission = $1 AND place = 'backlog'", [a.m.id])
    )[0].r;
    await run(
      "UPDATE stories SET place = 'uat', changed = now() WHERE sprint = $1 AND place = 'sprint' AND col = 'done'",
      [sp[0].id],
    );
    await run(
      `WITH returning_stories AS (
      SELECT id,row_number() OVER(ORDER BY rank DESC,made DESC,id DESC) AS n FROM stories WHERE sprint=$1 AND place='sprint')
      UPDATE stories s SET place='backlog',col='todo',sprint=NULL,rank=$2::double precision - r.n,changed=now()
      FROM returning_stories r WHERE s.id=r.id`,
      [sp[0].id, top],
    );
    await run(
      "UPDATE sprints SET state = 'closed', closed = now(), review = $2, retro = $3, done_points = $4 WHERE id = $1",
      [sp[0].id, rv, rt, done[0].n],
    );
    for (const t of acts.filter(Boolean))
      await run(
        "INSERT INTO stories (id, mission, kind, title, source, made_by, details,rank) VALUES ($1, $2, 'task', $3, 'retro', $4, $5,(SELECT coalesce(max(rank),0)+1 FROM stories WHERE mission=$2 AND place='inbox'))",
        [newId(), a.m.id, t, s.id, 'From the retrospective of ' + sp[0].name + '.'],
      );
  });
  await log(s.id, 'sprint closed', true, a.m.name + ': ' + sp[0].name, ip);
  return { ok: true };
}

// ANYONE ON THE MISSION: today's stand-up note in the active sprint (what I did, what I will do, what blocks me).
export async function standup(s, { sprint, words }, ip) {
  const sp = await q("SELECT id, mission, name FROM sprints WHERE id = $1 AND state = 'active'", [
    String(sprint || ''),
  ]);
  if (!sp.length) throw fail(404, 'No active sprint by that id.');
  const a = await access(s, sp[0].mission);
  await live(a);
  if (a.m.archived) throw fail(403, 'This Mission is archived.');
  const w = text(words, 600, 'stand-up note', true);
  if (!w) throw fail(400, 'Write what you did, what you will do and what blocks you.');
  await q(
    `INSERT INTO standups (sprint, account, day, words) VALUES ($1, $2, current_date, $3)
     ON CONFLICT (sprint, account, day) DO UPDATE SET words = EXCLUDED.words, at = now()`,
    [sp[0].id, s.id, w],
  );
  await log(s.id, 'stand-up note', true, a.m.name + ': ' + sp[0].name, ip);
  return (await sprints(a.m.id)).standups;
}
