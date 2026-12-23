// portfolio.mjs - the Portfolio Dashboard: one page that rolls up every Mission a person may see, in plain words.
// For each Mission: its health (On track, At risk or Off track, with the reason in one sentence, or Not measured and
// why), the active sprint's burndown, velocity and say/do over the last closed sprints, cycle time, bugs found and
// fixed per week, bugs that escaped to UAT or release, UAT pass rate and open feedback, progress of each Epic, and the
// latest gate results its linked PCs reported. Everything is counted here from the Mission's own records, with no
// AI; each number carries a one-line "what this means" on the page. Filter by client when Clients is on.
// Who sees it: the portfolio_view switch (Owner and Admins by default; every Mission for them, own Missions for
// anyone else the Owner gives it to).
// Flow: routes.mjs web_portfolio -> view(s, { client }) -> missionsFor -> one roll-up per Mission -> totals.
// Works with: lib/db.mjs (missions, stories, sprints, story_uat, tickets), lib/roles.mjs, lib/agile.mjs (on),
// lib/clients.mjs (on, titleOf), lib/link.mjs (gate reports), web/public/portfolio.js, docs/WEB-EDITION.md.
import { normalize, aggregate } from './validation.mjs';
import { q } from './db.mjs';
import { can, need } from './roles.mjs';
import { on as agileOn } from './agile.mjs';
import * as clients from './clients.mjs';

// The health words people see.
export const HEALTH = {
  on: 'On track',
  risk: 'At risk',
  off: 'Off track',
  none: 'Not measured',
};
// How many closed sprints velocity and say/do look back over, the weeks the bug chart shows, the days cycle time and
// the UAT pass rate look back over, and the fewest UAT results before a pass rate counts.
const SPRINTS_BACK = 6;
const WEEKS = 8;
const DAYS_BACK = 90;
const UAT_MIN = 5;

// The Missions this person may see on the dashboard, optionally for one client.
async function missionsFor(s, client) {
  const all = can(s, 'missions_make') || can(s, 'people_view');
  const args = [];
  let where = 'm.archived IS NULL';
  if (!all) {
    args.push(s.id);
    where += ' AND EXISTS (SELECT 1 FROM mission_people p WHERE p.mission = m.id AND p.account = $1)';
  }
  if (client) {
    args.push(String(client));
    where += ' AND m.client = $' + args.length;
  }
  return q(
    'SELECT m.id, m.name, m.agile, m.helpdesk, m.client, m.product_label, m.office_label, m.gate, m.gate_at FROM missions m WHERE ' +
      where +
      ' ORDER BY m.name',
    args,
  );
}

// The middle value of a list of numbers, or null for none.
function median(xs) {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const h = Math.floor(a.length / 2);
  return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
}

// The active sprint's burndown: points left at the end of each day from its start to today (or its end), with the
// ideal straight line from the planned points to zero on the end date.
async function burndown(sp) {
  const start = new Date(sp.started || sp.made);
  const end = sp.ends ? new Date(sp.ends) : null;
  const rows = await q('SELECT coalesce(points, 0)::int AS p, finished FROM stories WHERE sprint = $1', [sp.id]);
  const scope = rows.reduce((n, r) => n + r.p, 0);
  const planned = sp.planned_points ?? scope;
  const today = new Date();
  const last = end && end < today ? end : today;
  const days = [];
  const day = 86400000;
  const total = end ? Math.max(1, Math.round((end - start) / day)) : null;
  for (let t = start.getTime(), i = 0; t <= last.getTime() + day - 1 && i < 120; t += day, i++) {
    const eod = new Date(t + day);
    const done = rows.filter((r) => r.finished && new Date(r.finished) < eod).reduce((n, r) => n + r.p, 0);
    days.push({
      day: new Date(t).toISOString().slice(0, 10),
      left: Math.max(0, scope - done),
      ideal: total ? Math.max(0, Math.round(planned * (1 - (i + 1) / total) * 10) / 10) : null,
    });
  }
  const left = days.length ? days[days.length - 1].left : scope;
  const timeUsed = total ? Math.min(1, days.length / total) : null;
  const late = !!end && end.getTime() + day <= today.getTime() && left > 0;
  return {
    name: sp.name,
    ends: end ? end.toISOString().slice(0, 10) : null,
    planned,
    scope,
    left,
    days,
    timeUsed,
    late,
  };
}

// Works out one Mission's numbers, health and reason.
async function rollUp(m, agile) {
  const r = { id: m.id, name: m.name, client: '', agile };
  const reasons = { off: [], risk: [] };
  if (agile) {
    const act = (await q("SELECT * FROM sprints WHERE mission = $1 AND state = 'active' LIMIT 1", [m.id]))[0];
    r.sprint = act ? await burndown(act) : null;
    const closed = await q(
      "SELECT name, planned_points, done_points FROM sprints WHERE mission = $1 AND state = 'closed' ORDER BY closed DESC LIMIT $2",
      [m.id, SPRINTS_BACK],
    );
    r.velocity = closed.reverse().map((c) => ({ name: c.name, done: c.done_points ?? 0, planned: c.planned_points }));
    const v = r.velocity.map((x) => x.done);
    const mean = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    const sd = v.length ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) : 0;
    r.steady = v.length < 3 ? null : mean > 0 && sd / mean < 0.25;
    const said = r.velocity.filter((x) => x.planned);
    r.sayDo = said.length
      ? Math.round((100 * said.reduce((a, x) => a + x.done, 0)) / said.reduce((a, x) => a + x.planned, 0))
      : null;
    const cyc = await q(
      `SELECT extract(epoch FROM finished - started) / 86400 AS d FROM stories
        WHERE mission = $1 AND started IS NOT NULL AND finished > now() - make_interval(days => $2)`,
      [m.id, DAYS_BACK],
    );
    const med = median(cyc.map((x) => Number(x.d)));
    r.cycleDays = med === null ? null : Math.round(med * 10) / 10;
    r.epics = (
      await q(
        `SELECT e.title, coalesce(sum(coalesce(c.points, 1)), 0)::int AS total,
                coalesce(sum(coalesce(c.points, 1)) FILTER (WHERE c.finished IS NOT NULL), 0)::int AS done
           FROM stories e LEFT JOIN stories c ON c.parent = e.id AND c.place <> 'out'
          WHERE e.mission = $1 AND e.kind = 'epic' AND e.place <> 'out' GROUP BY e.id, e.title ORDER BY e.title LIMIT 12`,
        [m.id],
      )
    ).map((e) => ({
      title: e.title,
      done: e.done,
      total: e.total,
      pct: e.total ? Math.round((100 * e.done) / e.total) : 0,
    }));
    const uat = (
      await q(
        `SELECT count(*) FILTER (WHERE u.result = 'pass')::int AS pass, count(*)::int AS n
           FROM story_uat u JOIN story_criteria c ON c.id = u.criterion JOIN stories s ON s.id = c.story
          WHERE s.mission = $1 AND u.at > now() - make_interval(days => $2)`,
        [m.id, DAYS_BACK],
      )
    )[0];
    r.uat = { results: uat.n, passRate: uat.n >= UAT_MIN ? Math.round((100 * uat.pass) / uat.n) : null };
    if (r.sprint) {
      const sp = r.sprint;
      const late = sp.late;
      const behind = sp.timeUsed !== null && sp.planned > 0 ? sp.left / sp.planned - (1 - sp.timeUsed) : 0;
      if (late) reasons.off.push(sp.name + ' passed its end date with ' + sp.left + ' points not done');
      else if (behind > 0.5) reasons.off.push(sp.name + ' is far behind its plan (' + sp.left + ' points left)');
      else if (behind > 0.25) reasons.risk.push(sp.name + ' is behind its plan (' + sp.left + ' points left)');
    }
    if (r.uat.passRate !== null && r.uat.passRate < 80)
      reasons.risk.push('UAT passes only ' + r.uat.passRate + '% of its checks');
    if (r.sayDo !== null && r.sayDo < 70)
      reasons.risk.push('recent sprints finished ' + r.sayDo + '% of what they planned');
  }
  // Bugs: bug stories and bug tickets made each week, and bug stories finished each week.
  const weeks = await q(
    `SELECT w::date AS week,
       (SELECT count(*) FROM stories s WHERE s.mission = $1 AND s.kind = 'bug' AND s.source NOT IN ('desk')
          AND s.made >= w AND s.made < w + interval '7 days')::int
       + (SELECT count(*) FROM tickets t WHERE t.mission = $1 AND t.kind = 'bug'
          AND t.made >= w AND t.made < w + interval '7 days')::int AS found,
       (SELECT count(*) FROM stories s WHERE s.mission = $1 AND s.kind = 'bug'
          AND s.finished >= w AND s.finished < w + interval '7 days')::int AS fixed
     FROM generate_series(date_trunc('week', now()) - make_interval(weeks => $2 - 1), date_trunc('week', now()),
          interval '7 days') AS w ORDER BY w`,
    [m.id, WEEKS],
  );
  r.bugs = weeks.map((w) => ({ week: w.week.toISOString().slice(0, 10), found: w.found, fixed: w.fixed }));
  const open = (
    await q(
      `SELECT
         (SELECT count(*) FROM stories WHERE mission = $1 AND kind = 'bug' AND finished IS NULL
            AND place NOT IN ('out', 'released'))::int AS open,
         (SELECT count(*) FROM stories WHERE mission = $1 AND kind = 'bug' AND priority = 1 AND finished IS NULL
            AND place NOT IN ('out', 'released'))::int AS urgent,
         (SELECT count(*) FROM stories WHERE mission = $1 AND kind = 'bug' AND source IN ('uat', 'desk'))::int AS escaped,
         (SELECT count(*) FROM tickets WHERE mission = $1 AND status IN ('new', 'review', 'waiting'))::int AS feedback`,
      [m.id],
    )
  )[0];
  r.openBugs = open.open;
  r.escaped = open.escaped;
  r.feedback = m.helpdesk ? open.feedback : null;
  if (open.urgent >= 3) reasons.off.push(open.urgent + ' top-priority bugs are open');
  else if (open.urgent > 0)
    reasons.risk.push(open.urgent + ' top-priority bug' + (open.urgent === 1 ? ' is' : 's are') + ' open');
  // The latest gate results a linked PC on this Mission reported (counts only).
  const g = m.gate && typeof m.gate === 'object' ? m.gate : null;
  r.product = m.product_label || '';
  r.office = m.office_label || '';
  r.clientId = m.client || '';
  r.validation = normalize(g?.validation);
  r.gate = g ? { runs: g.runs ?? 0, passRate: g.passRate ?? null, fixing: g.fixing ?? 0, at: m.gate_at } : null;
  if (r.gate && r.gate.passRate !== null && r.gate.runs >= 5 && r.gate.passRate < 80)
    reasons.risk.push('only ' + r.gate.passRate + "% of this week's gate runs passed");
  if (!agile && !r.gate) {
    r.health = 'none';
    r.why = 'Switch Requirements on for this Mission, or link a PC that runs its line, to measure it.';
  } else if (reasons.off.length) {
    r.health = 'off';
    r.why = reasons.off.concat(reasons.risk).join('; ') + '.';
  } else if (reasons.risk.length) {
    r.health = 'risk';
    r.why = reasons.risk.join('; ') + '.';
  } else {
    r.health = 'on';
    r.why = r.sprint
      ? r.sprint.name + ' is on plan and nothing urgent is open.'
      : 'Nothing behind plan and nothing urgent is open.';
  }
  r.health_words = HEALTH[r.health];
  return r;
}

// ANYONE WITH portfolio_view: the dashboard for every Mission they may see, or one client's Missions.
export async function view(s, { client } = {}) {
  need(s, 'portfolio_view');
  const clientsOn = await clients.on();
  const ms = await missionsFor(s, clientsOn && client ? client : '');
  const agile = await agileOn();
  const titles = await clients.titleOf(ms.map((m) => m.id));
  const rows = [];
  for (const m of ms) rows.push({ ...(await rollUp(m, agile && !!m.agile)), client: titles[m.id] || '' });
  const count = (h) => rows.filter((r) => r.health === h).length;
  const list = clientsOn ? await q('SELECT id, title FROM clients WHERE archived IS NULL ORDER BY title') : [];
  return {
    at: new Date().toISOString(),
    health: HEALTH,
    totals: { missions: rows.length, on: count('on'), risk: count('risk'), off: count('off'), none: count('none') },
    clients: clientsOn ? list.map((c) => ({ id: c.id, title: c.title })) : null,
    client: clientsOn && client ? String(client) : '',
    validationKeys: Object.keys(aggregate([]).counts),
    canGroup: ['owner', 'admin'].includes(s.role),
    missions: rows,
  };
}

// DEVICE SYNC: keeps the gate results a linked PC reported for its open Mission (counts only), when the device's
// person is on that Mission.
export async function gateFromDevice(device, missionName, g) {
  if (!g || typeof g !== 'object' || !missionName) return;
  const n = (x, max) => Math.max(0, Math.min(max, Math.floor(Number(x) || 0)));
  const clean = {
    runs: n(g.runs, 100000),
    passRate: g.passRate === null || g.passRate === undefined ? null : n(g.passRate, 100),
    fixing: n(g.fixing, 10000),
    validation: normalize(g.validation),
  };
  await q(
    `UPDATE missions m SET gate = $3, gate_at = now() FROM mission_people p
      WHERE p.mission = m.id AND p.account = $1 AND lower(m.name) = lower($2) AND m.archived IS NULL AND ($4::bigint IS NULL OR COALESCE((m.gate->'validation'->>'checkedAt')::bigint,0) <= $4)
      AND 1=(SELECT count(*) FROM missions x JOIN mission_people y ON y.mission=x.id WHERE y.account=$1 AND lower(x.name)=lower($2) AND x.archived IS NULL)`,
    [device.account, String(missionName), JSON.stringify(clean), clean.validation?.checkedAt ?? null],
  );
}
