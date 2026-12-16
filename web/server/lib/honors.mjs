// honors.mjs - Crew Honors: points and badges for the people whose Help desk tickets help a Mission, switchable per
// Mission (on by default; off hides it and keeps everything). Points come only from outcomes the team decided, never
// from filing: a ticket accepted as a story, a confirmed bug, a ticket planned into a sprint, a ticket that shipped,
// and a repeat of a real ticket (Seconded, for the second finder; the first finder gets the full points). Every honor
// is given by an audited team move (helpdesk.mjs, stories.mjs) and says what it was for. Badges: First Contact (first
// ticket accepted), Star Spotter (5 accepted), Co-pilot (3 confirmed bugs), Navigator (10 shipped) and Mission Legend
// (the most points in a release).
// Flow: helpdesk.mjs toStory, duplicate and storyMoved call award(); routes.mjs web_honors, web_honors_mine and
// web_honors_switch call board(), mine() and setSwitch().
// Works with: lib/db.mjs (honors, badges, missions.honors), lib/agile.mjs (access), lib/bell.mjs, lib/audit.mjs,
// web/public/desk.js (the Mission's board), web/public/flight.js (your honors).
import { q } from './db.mjs';
import { log } from './audit.mjs';
import { access } from './agile.mjs';
import { ring } from './bell.mjs';

// What each outcome is worth, with the words people see.
export const POINTS = {
  accepted: { points: 10, words: 'Ticket accepted as a story' },
  bug: { points: 5, words: 'Confirmed bug' },
  sprint: { points: 5, words: 'Planned into a sprint' },
  shipped: { points: 25, words: 'Shipped in a release' },
  seconded: { points: 2, words: 'Seconded a real ticket' },
};
// The badges, what each says, and the outcome count that earns it (Mission Legend is given per release).
export const BADGES = {
  first_contact: { name: 'First Contact', why: 'Your first ticket accepted as a story', kind: 'accepted', count: 1 },
  star_spotter: { name: 'Star Spotter', why: '5 of your tickets accepted as stories', kind: 'accepted', count: 5 },
  co_pilot: { name: 'Co-pilot', why: '3 confirmed bugs you found', kind: 'bug', count: 3 },
  navigator: { name: 'Navigator', why: '10 of your tickets shipped', kind: 'shipped', count: 10 },
  legend: { name: 'Mission Legend', why: 'The most points in a release', kind: null, count: 0 },
};

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });

// True when Crew Honors is on for the Mission.
async function on(mission) {
  const r = await q('SELECT honors FROM missions WHERE id = $1', [mission]);
  return !!(r.length && r[0].honors);
}

// Gives one honor for an outcome on a ticket (once per ticket, person and kind), then any badge it completes. "by" is
// the person whose team move caused it. Does nothing when Crew Honors is off for the Mission.
export async function award({ mission, account, kind, ticket, title, release, by }) {
  if (!account || !Object.hasOwn(POINTS, kind) || !(await on(mission))) return;
  const r = await q(
    `INSERT INTO honors (mission, account, kind, points, ticket, title, release, by_account)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (ticket, account, kind) DO NOTHING RETURNING id`,
    [mission, account, kind, POINTS[kind].points, ticket, String(title || '').slice(0, 120), release || '', by || null],
  );
  if (!r.length) return;
  await log(by || account, 'honor given', true, POINTS[kind].words + ' (+' + POINTS[kind].points + ')', '');
  for (const [id, b] of Object.entries(BADGES)) {
    if (b.kind !== kind) continue;
    const n = (
      await q('SELECT count(*)::int AS n FROM honors WHERE mission = $1 AND account = $2 AND kind = $3', [
        mission,
        account,
        kind,
      ])
    )[0].n;
    if (n >= b.count) await badge(mission, account, id, '');
  }
}

// Gives a badge once (per release for Mission Legend) and rings the person's bell.
async function badge(mission, account, id, release) {
  const r = await q(
    `INSERT INTO badges (mission, account, badge, release) VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING RETURNING at`,
    [mission, account, id, release],
  );
  if (!r.length) return;
  const m = (await q('SELECT name FROM missions WHERE id = $1', [mission]))[0];
  await ring(
    account,
    'honor',
    'You earned the ' +
      BADGES[id].name +
      ' badge on ' +
      (m ? m.name : 'a Mission') +
      (release ? ' (' + release + ')' : '') +
      '. ' +
      BADGES[id].why +
      '.',
    '/web/flight.html',
  );
}

// After a release: the person with the most points from tickets shipped in it becomes its Mission Legend (none on a
// tie for first, so nobody is picked by chance).
export async function legend(mission, release) {
  if (!release || !(await on(mission))) return;
  const r = await q(
    `SELECT account, sum(points)::int AS p FROM honors WHERE mission = $1 AND ticket IN (
       SELECT ticket FROM honors WHERE mission = $1 AND release = $2 AND kind = 'shipped')
     GROUP BY account ORDER BY p DESC LIMIT 2`,
    [mission, release],
  );
  if (r.length && (r.length === 1 || r[0].p > r[1].p)) await badge(mission, r[0].account, 'legend', release);
}

// One person's honors on one Mission: points, badges with what each was for, and the latest honors.
async function person(mission, account) {
  const pts = (
    await q('SELECT coalesce(sum(points), 0)::int AS p FROM honors WHERE mission = $1 AND account = $2', [
      mission,
      account,
    ])
  )[0].p;
  const bs = await q('SELECT badge, release, at FROM badges WHERE mission = $1 AND account = $2 ORDER BY at', [
    mission,
    account,
  ]);
  return {
    points: pts,
    badges: bs.map((b) => ({
      id: b.badge,
      name: BADGES[b.badge].name,
      why: BADGES[b.badge].why + (b.release ? ' (' + b.release + ')' : ''),
      at: b.at,
    })),
  };
}

// ANYONE ON THE MISSION: its Crew Honors board, everyone with points or badges, most points first.
export async function board(s, { mission }) {
  const a = await access(s, mission);
  const honors = await on(a.m.id);
  if (!honors) return { on: false, manage: a.manage, crew: [] };
  const rows = await q(
    `SELECT a.id, a.name FROM accounts a WHERE a.id IN (
       SELECT account FROM honors WHERE mission = $1 UNION SELECT account FROM badges WHERE mission = $1)`,
    [a.m.id],
  );
  const crew = [];
  for (const r of rows) crew.push({ name: r.name, me: r.id === s.id, ...(await person(a.m.id, r.id)) });
  crew.sort((x, y) => y.points - x.points || x.name.localeCompare(y.name));
  return { on: true, manage: a.manage, crew, points: POINTS, badges: BADGES };
}

// EACH PERSON: their own honors on every Mission they are on (Flight Deck), with the latest honors and what for.
export async function mine(s) {
  const ms = await q(
    `SELECT m.id, m.name FROM missions m JOIN mission_people p ON p.mission = m.id AND p.account = $1
      WHERE m.honors AND m.archived IS NULL ORDER BY m.name`,
    [s.id],
  );
  const out = [];
  for (const m of ms) {
    const p = await person(m.id, s.id);
    if (!p.points && !p.badges.length) continue;
    const latest = await q(
      'SELECT kind, points, title, release, at FROM honors WHERE mission = $1 AND account = $2 ORDER BY id DESC LIMIT 5',
      [m.id, s.id],
    );
    out.push({
      mission: m.name,
      ...p,
      latest: latest.map((h) => ({
        words: POINTS[h.kind].words + (h.release ? ' ' + h.release : '') + ': ' + h.title,
        points: h.points,
        at: h.at,
      })),
    });
  }
  return out;
}

// A MISSION'S MANAGER: switches Crew Honors on or off for the Mission (off hides it and keeps every honor).
export async function setSwitch(s, { mission, on: want }, ip) {
  const a = await access(s, mission);
  if (!a.manage) throw fail(403, "Your role does not allow changing this Mission's Crew Honors.");
  await q('UPDATE missions SET honors = $2 WHERE id = $1', [a.m.id, !!want]);
  await log(s.id, want ? 'crew honors switched on' : 'crew honors switched off', true, a.m.name, ip);
  return { on: !!want };
}
