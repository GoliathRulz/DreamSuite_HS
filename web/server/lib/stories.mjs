// stories.mjs - the Requirements tab's work: stories of seven kinds (Initiative > Epic > Feature > Story > Task, plus
// Bug and Spike), each with "As a ... I want ... so that ...", acceptance criteria, points, priority, an owner, its
// parent, links to its pull requests and releases, comments and a timeline. Where a story sits: Inbox (ideas),
// Backlog (ranked), Parking lot (not now), Out of scope (no, with the reason kept), Sprint (To do, Doing, Review,
// Done), UAT, Released.
// People decide: only someone who may decide on that Mission (story_decide, or a Product Owner or Scrum Master there)
// ranks the backlog, parks or rules out a story, plans it into a sprint, merges a duplicate or releases. Writing and
// moving work through the sprint needs story_edit or a Developer, Tester or Product Owner role there. Testers mark
// each acceptance criterion pass or fail in UAT; a fail with a note becomes a new Inbox bug. Duplicates are flagged by
// an offline word match (no AI, no network) and only a decider merges them. Text that looks like a key is refused.
// Flow: routes.mjs web_reqs, web_story_*, web_uat_mark, web_reqs_release, web_reqs_export call here; every call
// asks agile.access() and agile.live() first.
// Works with: lib/agile.mjs, lib/words.mjs, lib/helpdesk.mjs (storyMoved), lib/db.mjs (stories, story_criteria,
// story_uat, story_notes, sprints, tickets), lib/audit.mjs, web/public/reqs.js, docs/WEB-EDITION.md.
import { q, tx } from './db.mjs';
import { log } from './audit.mjs';
import { wordsOf, alike } from './words.mjs';
import { storyMoved } from './helpdesk.mjs';
import { access, live, needPower, newId, on, sprints, team, text, TEAM } from './agile.mjs';

// The kinds of work, biggest first, with the words people see.
export const KINDS = {
  initiative: 'Initiative',
  epic: 'Epic',
  feature: 'Feature',
  story: 'Story',
  task: 'Task',
  bug: 'Bug',
  spike: 'Spike',
};
// Where a story can sit, with the words people see.
export const PLACES = {
  inbox: 'Inbox',
  backlog: 'Backlog',
  parking: 'Parking lot',
  out: 'Out of scope',
  sprint: 'Sprint',
  uat: 'UAT',
  released: 'Released',
};
// The sprint board's columns.
export const COLS = { todo: 'To do', doing: 'Doing', review: 'Review', done: 'Done' };
// The most acceptance criteria one story holds.
const MAX_CRITERIA = 20;
// Words too common to tell two stories apart.
// How alike two stories must be (shared words over all words) to be flagged as a possible duplicate.
const ALIKE = 0.5;

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });

// A link to a pull request or release: a plain https://github.com/ address, nothing else.
function link(u) {
  const t = String(u || '').trim();
  let x;
  try {
    x = new URL(t);
  } catch {
    throw fail(400, 'A link is a GitHub address, like https://github.com/you/app/pull/12.');
  }
  if (x.protocol !== 'https:' || x.hostname !== 'github.com' || x.username || x.password || t.length > 200)
    throw fail(400, 'A link is a GitHub address, like https://github.com/you/app/pull/12.');
  return x.href;
}

// The story's fields from what the page sent, checked. Only the fields sent are returned.
function fields(a) {
  const f = {};
  if (a.kind !== undefined) {
    if (!Object.hasOwn(KINDS, String(a.kind))) throw fail(400, 'No such kind of work.');
    f.kind = String(a.kind);
  }
  if (a.title !== undefined) {
    f.title = text(a.title, 120, 'title');
    if (!f.title) throw fail(400, 'Give it a title.');
  }
  if (a.as_a !== undefined) f.as_a = text(a.as_a, 200, '"As a" part');
  if (a.i_want !== undefined) f.i_want = text(a.i_want, 500, '"I want" part');
  if (a.so_that !== undefined) f.so_that = text(a.so_that, 500, '"so that" part');
  if (a.details !== undefined) f.details = text(a.details, 4000, 'details', true);
  if (a.points !== undefined) {
    const p = a.points === null || a.points === '' ? null : Number(a.points);
    if (p !== null && (!Number.isInteger(p) || p < 0 || p > 100)) throw fail(400, 'Story points are 0 to 100.');
    f.points = p;
  }
  if (a.priority !== undefined) {
    const p = Number(a.priority);
    if (!Number.isInteger(p) || p < 1 || p > 4) throw fail(400, 'Priority is 1 (highest) to 4.');
    f.priority = p;
  }
  if (a.links !== undefined) {
    const l = (Array.isArray(a.links) ? a.links : []).filter((x) => String(x || '').trim());
    if (l.length > 10) throw fail(400, 'A story holds up to 10 links.');
    f.links = l.map(link);
  }
  if (a.criteria !== undefined) {
    const c = (Array.isArray(a.criteria) ? a.criteria : [])
      .map((x) => text(x, 300, 'acceptance criterion'))
      .filter(Boolean);
    if (c.length > MAX_CRITERIA) throw fail(400, 'A story holds up to ' + MAX_CRITERIA + ' acceptance criteria.');
    f.criteria = c;
  }
  return f;
}

// Open stories on the Mission that read like this one (an offline word match), most alike first.
async function dupes(mission, id, title, want) {
  const me = wordsOf(title + ' ' + want);
  const rows = await q(
    "SELECT id, title, i_want, place FROM stories WHERE mission = $1 AND id <> $2 AND place NOT IN ('out', 'released')",
    [mission, id],
  );
  return rows
    .map((r) => ({
      id: r.id,
      title: r.title,
      place: PLACES[r.place],
      score: alike(me, wordsOf(r.title + ' ' + r.i_want)),
    }))
    .filter((r) => r.score >= ALIKE)
    .sort((x, y) => y.score - x.score)
    .slice(0, 5)
    .map((r) => ({ id: r.id, title: r.title, place: r.place }));
}

// Adds one line to a story's timeline.
async function event(run, story, who, words) {
  await run("INSERT INTO story_notes (story, who, kind, words) VALUES ($1, $2, 'event', $3)", [
    story,
    who,
    String(words).slice(0, 2000),
  ]);
}

// The stories of a Mission with their criteria and UAT marks (each criterion: passes, fails, this person's mark).
async function storiesOf(mission, s) {
  const me = s.id;
  const rows = await q(
    `SELECT t.*, a.name AS owner_name, sp.name AS sprint_name FROM stories t
       LEFT JOIN accounts a ON a.id = t.owner LEFT JOIN sprints sp ON sp.id = t.sprint
      WHERE t.mission = $1 ORDER BY t.place, t.rank, t.made, t.id`,
    [mission],
  );
  const crit = await q(
    `SELECT c.id, c.story, c.n, c.words,
            count(u.*) FILTER (WHERE u.result = 'pass')::int AS pass,
            count(u.*) FILTER (WHERE u.result = 'fail')::int AS fail,
            max(u.result) FILTER (WHERE u.account = $2) AS mine
       FROM story_criteria c JOIN stories t ON t.id = c.story LEFT JOIN story_uat u ON u.criterion = c.id
      WHERE t.mission = $1 GROUP BY c.id ORDER BY c.story, c.n`,
    [mission, me],
  );
  const by = new Map();
  for (const c of crit) {
    if (!by.has(c.story)) by.set(c.story, []);
    by.get(c.story).push({ id: String(c.id), words: c.words, pass: c.pass, fail: c.fail, mine: c.mine || '' });
  }
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    parent: r.parent,
    title: r.title,
    as_a: r.as_a,
    i_want: r.i_want,
    so_that: r.so_that,
    details: r.details,
    points: r.points,
    priority: r.priority,
    owner: s.role === 'client' ? null : r.owner,
    owner_name: s.role === 'client' ? '' : r.owner_name || '',
    place: r.place,
    col: r.col,
    sprint: r.sprint,
    sprint_name: r.sprint_name || '',
    out_why: r.out_why,
    links: s.role === 'client' ? [] : r.links,
    release: r.release,
    source: r.source,
    changed: r.changed,
    criteria: by.get(r.id) || [],
  }));
}

// EVERYONE ON THE MISSION: its Requirements: the stories, sprints, velocity, team and what this person may do.
export async function view(s, { mission }, lab) {
  const a = await access(s, mission);
  await live(a);
  return {
    mission: {
      id: a.m.id,
      name: a.m.name,
      archived: !!a.m.archived,
      ready: a.m.ready,
      done_def: a.m.done_def,
    },
    may: { edit: a.edit, decide: a.decide, uat: a.uat, manage: a.manage },
    my_team_role: TEAM[a.team] || '',
    team: s.role === 'client' ? [] : await team(a.m.id),
    stories: (await storiesOf(a.m.id, s)).map((t) => {
      if (t.place === 'uat' && a.uat && a.team === 'tester' && lab?.describe(s, t.id)) t.build = lab.describe(s, t.id);
      return t;
    }),
    sprints: await sprints(a.m.id),
  };
}

// Recheck the story and explicit tester role on launch and each protected resource.
export async function testing(s, id) {
  const { t, a } = await story(s, id);
  return t.place === 'uat' && a.uat && a.team === 'tester';
}
// Issue one private launch or attach feedback to the exact build in the story timeline.
export async function testBuild(lab, s, { id, build, feedback }, ip) {
  if (!lab || !(await testing(s, id)) || !build || lab.describe(s, id) !== build)
    throw fail(403, 'Refresh your Test Lab invitation.');
  if (feedback !== undefined) {
    const words = text(feedback, 1200, 'test feedback', true);
    if (!words) throw fail(400, 'Describe what happened first.');
    await note(s, { id, words: 'Test Lab ' + build.slice(0, 16) + ' | ' + words }, ip);
    return true;
  }
  await log(s.id, 'Test Lab launch requested', true, id + ' ' + build, ip);
  return lab.issue(s, id);
}

// The story by id with the access of this person to its Mission (a 404 when they may not see it).
async function story(s, id) {
  const r = await q('SELECT * FROM stories WHERE id = $1', [String(id || '')]);
  if (!r.length) throw fail(404, 'No story by that id.');
  let a;
  try {
    a = await access(s, r[0].mission);
  } catch {
    throw fail(404, 'No story by that id.');
  }
  await live(a);
  return { t: r[0], a };
}

// Checks a parent: on the same Mission, not the story itself.
async function parentOk(mission, id, parent) {
  if (!parent) return null;
  const p = await q('SELECT id FROM stories WHERE id = $1 AND mission = $2', [String(parent), mission]);
  if (!p.length || p[0].id === id) throw fail(400, 'Pick a parent on the same Mission.');
  return p[0].id;
}
// Checks an owner: someone on the Mission.
async function ownerOk(mission, owner) {
  if (!owner) return null;
  const p = await q('SELECT account FROM mission_people WHERE mission = $1 AND account = $2', [mission, String(owner)]);
  if (!p.length) throw fail(400, 'The owner must be someone on this Mission.');
  return p[0].account;
}
// Replaces a story's acceptance criteria (UAT marks go with the old ones).
async function setCriteria(run, story, list) {
  await run('DELETE FROM story_criteria WHERE story = $1', [story]);
  for (let i = 0; i < list.length; i++)
    await run('INSERT INTO story_criteria (story, n, words) VALUES ($1, $2, $3)', [story, i + 1, list[i]]);
}

// A WRITER: adds work. It lands in the Inbox, or in the Backlog (at the bottom) when a decider asks for that. Returns
// the new id and any open stories that read like it.
export async function make(s, a, ip) {
  const ac = await access(s, a.mission);
  await live(ac);
  needPower(ac, 'edit', 'writing stories');
  const f = fields({ kind: a.kind || 'story', ...a });
  if (!f.title) throw fail(400, 'Give it a title.');
  const place = a.place === 'backlog' && ac.decide ? 'backlog' : 'inbox';
  const id = newId();
  const parent = await parentOk(ac.m.id, id, a.parent);
  const owner = await ownerOk(ac.m.id, a.owner);
  await tx(async (run) => {
    await run('SELECT id FROM missions WHERE id=$1 FOR UPDATE', [ac.m.id]);
    const rank = (
      await run('SELECT coalesce(max(rank), 0) + 1 AS r FROM stories WHERE mission = $1 AND place = $2', [
        ac.m.id,
        place,
      ])
    )[0].r;
    await run(
      `INSERT INTO stories (id, mission, kind, parent, title, as_a, i_want, so_that, details, points, priority, rank,
                            owner, place, links, made_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [
        id,
        ac.m.id,
        f.kind,
        parent,
        f.title,
        f.as_a || '',
        f.i_want || '',
        f.so_that || '',
        f.details || '',
        f.points ?? null,
        f.priority || 3,
        rank,
        owner,
        place,
        f.links || [],
        s.id,
      ],
    );
    await setCriteria(run, id, f.criteria || []);
    await event(run, id, s.id, s.name + ' wrote it (' + PLACES[place] + ')');
  });
  await log(s.id, 'story written', true, ac.m.name + ': ' + KINDS[f.kind], ip);
  return { id, dupes: await dupes(ac.m.id, id, f.title, f.i_want || '') };
}

// A WRITER: changes a story's words, points, priority, owner, parent, links or criteria. Changing the criteria clears
// their UAT marks.
export async function set(s, a, ip) {
  const { t, a: ac } = await story(s, a.id);
  needPower(ac, 'edit', 'editing stories');
  if (t.place === 'released') throw fail(400, 'A released story is kept as it shipped. Write a new one.');
  const f = fields(a);
  const parent = a.parent !== undefined ? await parentOk(ac.m.id, t.id, a.parent) : t.parent;
  const owner = a.owner !== undefined ? await ownerOk(ac.m.id, a.owner) : t.owner;
  await tx(async (run) => {
    await run(
      `UPDATE stories SET kind = $2, title = $3, as_a = $4, i_want = $5, so_that = $6, details = $7, points = $8,
              priority = $9, owner = $10, parent = $11, links = $12, changed = now() WHERE id = $1`,
      [
        t.id,
        f.kind ?? t.kind,
        f.title ?? t.title,
        f.as_a ?? t.as_a,
        f.i_want ?? t.i_want,
        f.so_that ?? t.so_that,
        f.details ?? t.details,
        f.points !== undefined ? f.points : t.points,
        f.priority ?? t.priority,
        owner,
        parent,
        f.links ?? t.links,
      ],
    );
    if (f.criteria) await setCriteria(run, t.id, f.criteria);
    await event(run, t.id, s.id, s.name + ' edited it' + (f.criteria ? ' (acceptance criteria changed)' : ''));
  });
  await log(s.id, 'story edited', true, ac.m.name, ip);
  return storiesOf(ac.m.id, s).then((l) => l.find((x) => x.id === t.id));
}

// What a story still lacks to enter a sprint (the built-in Definition of Ready for a Story: who wants it and why, at
// least one acceptance criterion, and points). Tasks, bugs and spikes need only points.
async function notReady(t) {
  const lacks = [];
  if (t.points == null) lacks.push('story points');
  if (t.kind === 'story') {
    if (!t.as_a || !t.i_want) lacks.push('"As a ... I want ..."');
    const n = (await q('SELECT count(*)::int AS n FROM story_criteria WHERE story = $1', [t.id]))[0].n;
    if (!n) lacks.push('at least one acceptance criterion');
  }
  return lacks;
}

// Moves a story: between Inbox, Backlog, Parking lot and Out of scope (a decider; Out of scope keeps the reason);
// into a planned or active sprint (a decider, once it is ready); across the sprint board (a writer); from the sprint
// to UAT, or from UAT back into the active sprint (a writer).
export async function move(s, { id, place, why, sprint, col }, ip) {
  const { t, a } = await story(s, id);
  const to = String(place || t.place);
  if (!Object.hasOwn(PLACES, to) || to === 'released') throw fail(400, 'Use Release to release stories.');
  if (t.place === 'released') throw fail(400, 'A released story stays released.');
  let set2 = { place: to, col: t.col, sprint: t.sprint, out_why: t.out_why };
  let words;
  if (to === 'sprint' && t.place === 'sprint') {
    needPower(a, 'edit', 'moving work across the sprint board');
    if (!Object.hasOwn(COLS, String(col))) throw fail(400, 'No such column.');
    set2.col = String(col);
    words = s.name + ' moved it to ' + COLS[set2.col];
  } else if (to === 'sprint') {
    const fromUat = t.place === 'uat';
    needPower(a, fromUat ? 'edit' : 'decide', fromUat ? 'sending work back to the sprint' : 'planning sprints');
    const sp = await q(
      fromUat
        ? "SELECT id, name FROM sprints WHERE mission = $1 AND state = 'active'"
        : "SELECT id, name FROM sprints WHERE id = $2 AND mission = $1 AND state IN ('planned', 'active')",
      fromUat ? [a.m.id] : [a.m.id, String(sprint || '')],
    );
    if (!sp.length)
      throw fail(400, fromUat ? 'There is no active sprint to send it back to.' : 'Pick a planned or active sprint.');
    const lacks = fromUat ? [] : await notReady(t);
    if (lacks.length) throw fail(400, 'Not ready for a sprint yet. It needs ' + lacks.join(', ') + '.');
    set2 = { ...set2, sprint: sp[0].id, col: fromUat ? 'doing' : 'todo' };
    words = s.name + (fromUat ? ' sent it back to ' : ' planned it into ') + sp[0].name;
  } else if (to === 'uat') {
    needPower(a, 'edit', 'sending work to UAT');
    if (t.place !== 'sprint') throw fail(400, 'Work goes to UAT from the sprint.');
    words = s.name + ' sent it to UAT';
  } else {
    needPower(a, 'decide', 'sorting the Inbox and the backlog');
    if (to === 'out') {
      set2.out_why = text(why, 300, 'reason');
      if (!set2.out_why) throw fail(400, 'Say why it is out of scope. The reason is kept.');
    }
    set2 = { ...set2, sprint: null, col: 'todo' };
    words = s.name + ' moved it to ' + PLACES[to] + (to === 'out' ? ': ' + set2.out_why : '');
  }
  await tx(async (run) => {
    await run('SELECT id FROM missions WHERE id=$1 FOR UPDATE', [a.m.id]);
    const [latest] = await run('SELECT rank,place FROM stories WHERE id=$1', [t.id]);
    if (!latest || latest.place !== t.place) throw fail(409, 'Story moved. Reload the board.');
    t.rank = latest.rank;
    const rank =
      to !== t.place
        ? (
            await run('SELECT coalesce(max(rank), 0) + 1 AS r FROM stories WHERE mission = $1 AND place = $2', [
              a.m.id,
              to,
            ])
          )[0].r
        : t.rank;
    await run(
      'UPDATE stories SET place = $2, col = $3, sprint = $4, out_why = $5, rank = $6, changed = now() WHERE id = $1',
      [t.id, set2.place, set2.col, set2.sprint, set2.out_why, rank],
    );
    await event(run, t.id, s.id, words);
  });
  await log(s.id, 'story moved', true, a.m.name + ': ' + PLACES[t.place] + ' to ' + PLACES[to], ip);
  if (to !== t.place) await storyMoved(t.id, to, '', s.id);
  return { ok: true };
}

// A DECIDER: moves a backlog story up or down one place, or to the top.
export async function rank(s, { id, dir }, ip) {
  const { t, a } = await story(s, id);
  needPower(a, 'decide', 'ranking the backlog');
  if (t.place !== 'backlog') throw fail(400, 'Only the backlog is ranked.');
  const d = String(dir || '');
  if (!['up', 'down', 'top'].includes(d)) throw fail(400, 'Move it up, down or to the top.');
  await tx(async (run) => {
    await run('SELECT id FROM missions WHERE id=$1 FOR UPDATE', [a.m.id]);
    const [latest] = await run('SELECT rank,place FROM stories WHERE id=$1', [t.id]);
    if (!latest || latest.place !== t.place) throw fail(409, 'Story moved. Reload the board.');
    t.rank = latest.rank;
    if (d === 'top') {
      const r = (
        await run("SELECT coalesce(min(rank), 0) - 1 AS r FROM stories WHERE mission = $1 AND place = 'backlog'", [
          a.m.id,
        ])
      )[0].r;
      await run('UPDATE stories SET rank = $2 WHERE id = $1', [t.id, r]);
      return;
    }
    const n = await run(
      d === 'up'
        ? "SELECT id, rank FROM stories WHERE mission = $1 AND place = 'backlog' AND (rank, made) < ($2, $3) ORDER BY rank DESC, made DESC LIMIT 1"
        : "SELECT id, rank FROM stories WHERE mission = $1 AND place = 'backlog' AND (rank, made) > ($2, $3) ORDER BY rank, made LIMIT 1",
      [a.m.id, t.rank, t.made],
    );
    if (!n.length) return;
    const other = n[0].rank === t.rank ? t.rank + (d === 'up' ? 0.5 : -0.5) : t.rank;
    await run('UPDATE stories SET rank = $2 WHERE id = $1', [t.id, n[0].rank]);
    await run('UPDATE stories SET rank = $2 WHERE id = $1', [n[0].id, other]);
  });
  await log(s.id, 'backlog ranked', true, a.m.name, ip);
  return { ok: true };
}

// ANYONE ON THE MISSION: one story with its full timeline and comments, and the work under it.
export async function get(s, { id }) {
  const { t, a } = await story(s, id);
  const notes = await q(
    `SELECT n.id, n.at, n.kind, n.words, a.name FROM story_notes n LEFT JOIN accounts a ON a.id = n.who
      WHERE n.story = $1 ORDER BY n.id DESC LIMIT 200`,
    [t.id],
  );
  const kids = await q('SELECT id, kind, title, place FROM stories WHERE parent = $1 ORDER BY made', [t.id]);
  const all = await storiesOf(a.m.id, s);
  return {
    story: all.find((x) => x.id === t.id),
    notes:
      s.role === 'client'
        ? []
        : notes.map((n) => ({ at: n.at, kind: n.kind, who: n.name || 'Someone who left', words: n.words })),
    children: kids.map((k) => ({ id: k.id, kind: KINDS[k.kind], title: k.title, place: PLACES[k.place] })),
    dupes: t.place === 'out' || t.place === 'released' ? [] : await dupes(a.m.id, t.id, t.title, t.i_want),
  };
}

// ANYONE ON THE MISSION (not archived): a comment on a story. Keys are refused.
export async function note(s, { id, words }, ip) {
  const { t, a } = await story(s, id);
  if (a.m.archived) throw fail(403, 'This Mission is archived.');
  const w = text(words, 2000, 'comment', true);
  if (!w) throw fail(400, 'Write a comment first.');
  await q("INSERT INTO story_notes (story, who, kind, words) VALUES ($1, $2, 'comment', $3)", [t.id, s.id, w]);
  await log(s.id, 'story comment', true, a.m.name, ip);
  return get(s, { id: t.id });
}

// A DECIDER: a duplicate goes Out of scope as "Duplicate of ...", its criteria join the story it repeats, and both
// timelines say so.
export async function merge(s, { id, into }, ip) {
  const { t, a } = await story(s, id);
  needPower(a, 'decide', 'merging duplicates');
  const k = await q(
    "SELECT id, title FROM stories WHERE id = $1 AND mission = $2 AND place NOT IN ('out', 'released')",
    [String(into || ''), a.m.id],
  );
  if (!k.length || k[0].id === t.id) throw fail(400, 'Pick an open story on the same Mission to merge into.');
  await tx(async (run) => {
    const n = (await run('SELECT coalesce(max(n), 0) AS n FROM story_criteria WHERE story = $1', [k[0].id]))[0].n;
    await run('UPDATE story_criteria SET story = $2, n = n + $3 WHERE story = $1', [t.id, k[0].id, n]);
    await run('UPDATE tickets SET story = $2 WHERE story = $1', [t.id, k[0].id]);
    await run(
      "UPDATE stories SET place = 'out', out_why = $2, sprint = NULL, col = 'todo', changed = now() WHERE id = $1",
      [t.id, ('Duplicate of: ' + k[0].title).slice(0, 300)],
    );
    await event(run, t.id, s.id, s.name + ' merged it into "' + k[0].title + '"');
    await event(run, k[0].id, s.id, s.name + ' merged "' + t.title + '" into it');
  });
  await log(s.id, 'story merged', true, a.m.name, ip);
  return { ok: true };
}

// A TESTER: marks one acceptance criterion of a story in UAT as pass or fail. A fail with a note becomes a new Inbox
// bug under that story, so the feedback is never lost.
export async function uatMark(s, { criterion, result, note: n }, ip) {
  const c = await q('SELECT c.id, c.words, c.story FROM story_criteria c WHERE c.id = $1', [
    /^\d{1,18}$/.test(String(criterion)) ? String(criterion) : '0',
  ]);
  if (!c.length) throw fail(404, 'No acceptance criterion by that id.');
  const { t, a } = await story(s, c[0].story);
  needPower(a, 'uat', 'testing in UAT');
  if (t.place !== 'uat') throw fail(400, 'This story is not in UAT.');
  const r = String(result || '');
  if (!['pass', 'fail'].includes(r)) throw fail(400, 'Mark it pass or fail.');
  const w = text(n, 300, 'UAT note');
  await tx(async (run) => {
    await run('SELECT id FROM missions WHERE id=$1 FOR UPDATE', [a.m.id]);
    await run(
      `INSERT INTO story_uat (criterion, account, result, note) VALUES ($1, $2, $3, $4)
       ON CONFLICT (criterion, account) DO UPDATE SET result = EXCLUDED.result, note = EXCLUDED.note, at = now()`,
      [c[0].id, s.id, r, w],
    );
    await event(run, t.id, s.id, s.name + ' marked "' + c[0].words.slice(0, 80) + '" ' + r);
    if (r === 'fail' && w) {
      const bug = newId();
      await run(
        `INSERT INTO stories (id, mission, kind, parent, title, details, source, made_by,rank)
         VALUES ($1, $2, 'bug', $3, $4, $5, 'uat', $6,(SELECT coalesce(max(rank),0)+1 FROM stories WHERE mission=$2 AND place='inbox'))`,
        [
          bug,
          a.m.id,
          t.id,
          ('UAT: ' + c[0].words).slice(0, 120),
          'From UAT of "' + t.title + '". ' + s.name + ' said: ' + w,
          s.id,
        ],
      );
      await event(run, bug, s.id, 'Made from a failed UAT check on "' + t.title + '"');
    }
  });
  await log(s.id, 'uat marked', true, a.m.name + ': ' + r, ip);
  return { ok: true };
}

// A DECIDER: releases every UAT story whose acceptance criteria all passed (at least one pass each, no fail; a story
// with none has nothing to test), names the release on them, and drafts release notes from what shipped.
export async function release(s, { mission, release: name }, ip) {
  const a = await access(s, mission);
  await live(a);
  needPower(a, 'decide', 'releasing');
  const r = text(name, 40, 'release name');
  if (!r) throw fail(400, 'Name the release, like 1.2.0.');
  const ready = await q(
    `SELECT t.id, t.kind, t.title FROM stories t WHERE t.mission = $1 AND t.place = 'uat' AND NOT EXISTS (
       SELECT 1 FROM story_criteria c WHERE c.story = t.id AND (
         EXISTS (SELECT 1 FROM story_uat u WHERE u.criterion = c.id AND u.result = 'fail')
         OR NOT EXISTS (SELECT 1 FROM story_uat u WHERE u.criterion = c.id AND u.result = 'pass')))
     ORDER BY t.kind, t.title`,
    [a.m.id],
  );
  if (!ready.length) throw fail(400, 'Nothing in UAT has passed every acceptance criterion yet.');
  await tx(async (run) => {
    for (const t of ready) {
      await run("UPDATE stories SET place = 'released', release = $2, changed = now() WHERE id = $1", [t.id, r]);
      await event(run, t.id, s.id, s.name + ' released it in ' + r);
    }
  });
  await log(s.id, 'stories released', true, a.m.name + ': ' + r + ', ' + ready.length, ip);
  for (const t of ready) await storyMoved(t.id, 'released', r, s.id);
  const group = (k) => ready.filter((t) => k.includes(t.kind)).map((t) => '- ' + t.title);
  const parts = [
    ['## New', group(['initiative', 'epic', 'feature', 'story'])],
    ['## Fixed', group(['bug'])],
    ['## Also done', group(['task', 'spike'])],
  ].filter(([, l]) => l.length);
  return {
    released: ready.length,
    notes: ['# ' + a.m.name + ' ' + r, '', ...parts.flatMap(([h, l]) => [h, ...l, ''])].join('\n').trim(),
  };
}

// A spreadsheet cell: quoted, and a leading = + - @ made plain text so a spreadsheet never runs it.
export function cell(v) {
  let t = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return '"' + t.replace(/"/g, '""') + '"';
}

// Keep only enumerated classifications and numeric measures in portable reports.
export async function exportAll(s, { mission, format }, ip) {
  const a = await access(s, mission);
  await live(a);
  const list = await storiesOf(a.m.id, s);
  const stories = list.map((t) => ({
    kind: KINDS[t.kind],
    place: PLACES[t.place],
    column: t.place === 'sprint' ? COLS[t.col] : '',
    points: Number.isInteger(t.points) ? t.points : null,
    priority: Number.isInteger(t.priority) ? t.priority : null,
  }));
  await log(s.id, 'requirements summary exported', true, format === 'json' ? 'JSON' : 'CSV', ip);
  if (format === 'json') return { name: 'requirements-summary.json', body: JSON.stringify({ stories }, null, 2) };
  const rows = [['Kind', 'Where', 'Column', 'Points', 'Priority'], ...stories.map((t) => Object.values(t))];
  return { name: 'requirements-summary.csv', body: rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n' };
}

// Flight Deck: stories waiting in UAT for this person's test on the Missions they are on (where they may test and
// Requirements are on), with at least one acceptance criterion they have not marked yet. Titles only, newest first.
export async function toTest(s) {
  if (!(await on())) return [];
  const mine = await q(
    `SELECT m.id FROM missions m JOIN mission_people p ON p.mission = m.id AND p.account = $1
      WHERE m.archived IS NULL AND m.agile`,
    [s.id],
  );
  const out = [];
  for (const r of mine) {
    const a = await access(s, r.id);
    if (!a.uat) continue;
    const rows = await q(
      `SELECT t.id, t.title FROM stories t WHERE t.mission = $1 AND t.place = 'uat' AND EXISTS (
         SELECT 1 FROM story_criteria c WHERE c.story = t.id AND NOT EXISTS (
           SELECT 1 FROM story_uat u WHERE u.criterion = c.id AND u.account = $2))
       ORDER BY t.changed DESC LIMIT 20`,
      [a.m.id, s.id],
    );
    for (const t of rows) out.push({ mission: a.m.id, mission_name: a.m.name, id: t.id, title: t.title });
  }
  return out.slice(0, 20);
}

// DEVICE SYNC: one story an agent on a linked PC suggests (suggest_story). It lands in the Inbox of the Mission the
// device has open, marked as the agent's, and waits there like any idea: only a person who decides moves it on.
// Refused unless the device's person is on that Mission with Requirements on and may write stories there.
export async function fromAgent(device, missionName, a, ip) {
  try {
    if (!(await on())) return { ok: false, text: 'Requirements are switched off on the web Admin.' };
    const m = await q(
      `SELECT m.id FROM missions m JOIN mission_people p ON p.mission = m.id AND p.account = $1
        WHERE lower(m.name) = lower($2) AND m.archived IS NULL AND m.agile`,
      [device.account, String(missionName || '')],
    );
    if (!m.length) return { ok: false, text: 'This device is not on that Mission, or its Requirements are off.' };
    const who = (await q('SELECT id, name, role FROM accounts WHERE id = $1 AND NOT disabled', [device.account]))[0];
    if (!who) return { ok: false, text: "This device's person cannot sign in any more." };
    const ac = await access(who, m[0].id);
    if (!ac.edit) return { ok: false, text: "This device's person may not write stories on that Mission." };
    const f = fields({ kind: 'story', ...(a || {}), points: undefined, links: undefined, owner: undefined });
    if (!f.title) return { ok: false, text: 'A suggested story needs a title.' };
    const agent =
      String((a && a.agent) || 'agent')
        .replace(/[^\w .()-]/g, '')
        .slice(0, 60) || 'agent';
    const id = newId();
    await tx(async (run) => {
      await run('SELECT id FROM missions WHERE id=$1 FOR UPDATE', [ac.m.id]);
      const rank = (
        await run("SELECT coalesce(max(rank), 0) + 1 AS r FROM stories WHERE mission = $1 AND place = 'inbox'", [
          ac.m.id,
        ])
      )[0].r;
      await run(
        `INSERT INTO stories (id, mission, kind, title, as_a, i_want, so_that, details, rank, place, source, made_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'inbox', 'agent', $10)`,
        [id, ac.m.id, f.kind, f.title, f.as_a || '', f.i_want || '', f.so_that || '', f.details || '', rank, who.id],
      );
      await setCriteria(run, id, f.criteria || []);
      await event(run, id, who.id, 'Suggested by ' + agent + ' on ' + device.name + ' (a draft: a person decides)');
    });
    await log(who.id, 'story suggested by agent', true, ac.m.name + ': ' + agent, ip);
    return { ok: true, text: 'In the Inbox of ' + ac.m.name + ' as a suggestion. A person on the team decides.' };
  } catch (e) {
    return { ok: false, text: String(e.message || e).slice(0, 300) };
  }
}
