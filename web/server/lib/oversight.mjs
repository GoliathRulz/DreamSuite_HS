// Executive overview and per-device memory governance. Never accept query text from a browser.
// Flow: authorize scope, project safe summaries, bind fresh decisions to a locked request.
// Works with: routes.mjs, link.mjs, db.mjs and web/public/oversight.js.
import { alias } from './security-officer.mjs';
import { randomBytes } from 'node:crypto';
import { q, tx } from './db.mjs';
import { can } from './roles.mjs';
import { team } from './rhe.mjs';
import { log } from './audit.mjs';
import { LINES } from './health.mjs';
const defaults = [LINES.resume, LINES.alert, LINES.pause, LINES.stop].map((x) => Math.round(x * 100));
const fail = (status, message) => Object.assign(new Error(message), { status });
// Use the same ordered percentage boundaries on both sides.
export function limits(v) {
  if (
    !Array.isArray(v) ||
    v.length !== 4 ||
    v.some((x, i) => !Number.isInteger(x) || x < 30 || x > 97 || (i && x <= v[i - 1]))
  )
    throw fail(400, 'Use four increasing whole percentages from 30 through 97.');
  return v;
}
// Require a different person for Enterprise approval.
export function decision(p, id, actor, multi) {
  if (!p || p.id !== id) throw fail(409, 'Refresh this request first.');
  if (multi && actor === p.by) throw fail(403, 'Another authorized manager must approve this change.');
  return limits(p.lines);
}
// Bind each request to the device row and a unique nonce.
function propose(by, lines, id = randomBytes(16).toString('hex')) {
  return { id, by, lines: limits(lines), at: Date.now() };
}
// Device reports contain no process names, paths or command lines.
export async function sync(d, v) {
  if (!d.hybrid || !v) return null;
  return tx(async (run) => {
    const [row] = await run('SELECT guard FROM devices WHERE id=$1 AND account=$2 AND unlinked IS NULL FOR UPDATE', [
      d.id,
      d.account,
    ]);
    if (!row) return null;
    const g = row.guard || {};
    const req = v.request;
    const previousId = g.last;
    const previous = g.report;
    if (req && /^[a-f0-9]{32}$/.test(String(req.id)) && typeof req.id === 'string' && req.id !== g.last && !g.pending) {
      const p = propose(d.account, req.lines, req.id);
      if (await team(run)) g.pending = p;
      else g.lines = p.lines;
      g.last = p.id;
    }
    g.report = {
      at: Date.now(),
      on: v.on === true,
      held: v.held === true,
      lines: limits(v.lines),
      share: Number.isFinite(v.share) && v.share >= 0 && v.share <= 1 ? Math.round(1000 * v.share) / 10 : null,
    };
    if (
      previousId !== g.last ||
      !previous ||
      g.report.at - previous.at >= 30000 ||
      previous.on !== g.report.on ||
      previous.held !== g.report.held ||
      previous.lines.join() !== g.report.lines.join() ||
      previous.share !== g.report.share
    )
      await run('UPDATE devices SET guard=$2 WHERE id=$1', [d.id, g]);
    return { lines: g.lines || defaults, ack: g.last || '', pending: !!g.pending };
  });
}
// Restrict fleet decisions to authorized device administrators.
function manager(s) {
  return ['owner', 'admin'].includes(s.role) && can(s, 'devices_all');
}
// Apply changes under a row lock. Stale screens cannot replace an outstanding proposal.
async function change(s, a, ip) {
  if (!manager(s)) throw fail(403, 'Device management required.');
  const event = await tx(async (run) => {
    const [d] = await run(
      "SELECT guard FROM devices WHERE id=$1 AND unlinked IS NULL AND pqkey IS NOT NULL AND COALESCE(info->>'pack','false') <> 'true' FOR UPDATE",
      [a.device],
    );
    if (!d) throw fail(409, 'Choose a current paired PC.');
    const g = d.guard || {},
      multi = await team(run);
    let p = g.pending;
    if (a.action === 'request') {
      if (p) throw fail(409, 'Resolve the current request first.');
      p = propose(s.id, a.lines);
      if (multi) g.pending = p;
      else g.lines = p.lines;
    } else {
      if (!p || p.id !== a.id) throw fail(409, 'Refresh this request.');
      if (a.action === 'approve') g.lines = decision(p, a.id, s.id, multi);
      else if (a.action !== 'reject') throw fail(400, 'Unknown decision.');
      delete g.pending;
    }
    s.vault.stepUp(String(a.code || ''), 'web_memory_policy');
    await run('UPDATE devices SET guard=$2 WHERE id=$1', [a.device, g]);
    return [a.device, p.id, p.by, p.lines.join('/')].join(' ');
  });
  await log(s.id, 'memory ' + a.action, true, event, ip);
}
// Return one row for the landing page. Never fetch the underlying identities or inventories.
async function countsOnly(fleet, account) {
  const [counts] = await q(
    `WITH visible AS (
 SELECT id,name FROM missions m WHERE archived IS NULL AND ($1 OR EXISTS
 (SELECT 1 FROM mission_people p WHERE p.mission=m.id AND p.account=$2))),
 pcs AS (SELECT d.id,d.seen,d.guard,d.info->>'result' AS verdict,d.info->>'mission' AS current_name
 FROM devices d WHERE d.unlinked IS NULL AND ($1 OR EXISTS(SELECT 1 FROM mission_devices md
 JOIN visible v ON md.mission=v.id WHERE md.device=d.id))),
 tech AS (SELECT DISTINCT ON(t.mission,t.name) t.state FROM mission_tech t JOIN visible v ON v.id=t.mission ORDER BY t.mission,t.name,t.id DESC)
 SELECT
 ((SELECT count(*) FROM rhe_rules WHERE state='pending' AND (scope='core' OR scope IN(SELECT id FROM visible)))+
 (SELECT count(*) FROM tech WHERE state='review')+
 CASE WHEN $1 THEN (SELECT count(*) FROM pcs WHERE guard ? 'pending')+
 (SELECT count(*) FROM jobs j JOIN pcs ON j.device=pcs.id WHERE j.state='waiting' AND j.expires>now())+
 (SELECT count(*) FROM intake_requests i JOIN pcs ON i.device=pcs.id WHERE i.state='waiting' AND i.expires>now()) ELSE 0 END)::int AS decisions,
 (SELECT count(*)::int FROM pcs WHERE seen IS NULL OR seen<now()-interval '90 seconds' OR guard#>>'{report,held}'='true'
 OR (guard#>>'{report,share}')::numeric>=COALESCE((guard#>>'{lines,1}')::numeric,$3)
 OR (verdict='fail' AND ($1 OR EXISTS(SELECT 1 FROM mission_devices md JOIN visible v ON md.mission=v.id WHERE md.device=pcs.id AND v.name=pcs.current_name)))) AS risk,
 (SELECT count(*)::int FROM accounts a WHERE NOT disabled AND ($1 OR EXISTS(SELECT 1 FROM mission_people mp JOIN visible v ON mp.mission=v.id WHERE mp.account=a.id))) AS people,
 (SELECT count(*)::int FROM pcs) AS devices,
 (SELECT count(*)::int FROM visible) AS missions,
 (SELECT count(*)::int FROM sprints WHERE state='active' AND mission IN(SELECT id FROM visible)) AS sprints,
 (SELECT count(*)::int FROM work WHERE state='done' AND mission IN(SELECT id FROM visible)) AS completed`,
    [fleet, account, defaults[1]],
  );
  return { counts };
}
// Group only the signed-in person's permitted Missions. No browser-supplied SQL.
export async function overview(s, a, ip) {
  const fleet = manager(s) && can(s, 'people_view');
  const lead = s.role === 'lead' && can(s, 'portfolio_view');
  if (!fleet && !lead) throw fail(403, 'Management access required.');
  if (!a.action) return countsOnly(fleet, s.id);
  if (a.action === 'unlock') {
    s.vault.stepUp(String(a.code || ''), 'web_oversight');
    s.oversightUntil = Date.now() + 300000;
    await log(s.id, 'protected dashboard opened', true, 'five minutes', ip);
  } else if (a.action) {
    if (!(s.oversightUntil > Date.now())) throw fail(403, 'Unlock the dashboard again.');
    await change(s, a, ip);
  }
  const missions = await q(
    `SELECT m.id,m.name,
 ARRAY(SELECT account FROM mission_people WHERE mission=m.id) AS people,
 ARRAY(SELECT device FROM mission_devices WHERE mission=m.id) AS devices
 FROM missions m WHERE archived IS NULL AND ($1 OR EXISTS(SELECT 1 FROM mission_people p WHERE p.mission=m.id AND p.account=$2)) ORDER BY m.name`,
    [fleet, s.id],
  );
  const ids = missions.map((m) => m.id);
  const people = await q(
    'SELECT id,name,role FROM accounts WHERE NOT disabled AND ($1 OR id=ANY($2::text[])) ORDER BY name',
    [fleet, missions.flatMap((m) => m.people)],
  );
  const devices = await q(
    `SELECT id,name,account,seen,info->>'app' AS app,info->>'runner' AS runner,
 (SELECT count(*)::int FROM jobs j WHERE j.device=devices.id AND j.state='waiting' AND j.expires>now()) AS jobs,
 (SELECT count(*)::int FROM intake_requests i WHERE i.device=devices.id AND i.state='waiting' AND i.expires>now()) AS intake,
 (SELECT count(*)::int FROM ai_uses x WHERE x.device=devices.id AND x.at>now()-interval '7 days') AS uses,
 (SELECT count(*)::int FROM ai_events e WHERE e.device=devices.id AND e.at>now()-interval '7 days' AND e.event IN ('lost','failed')) AS faults,
 info->>'result' AS result,info->>'mission' AS current,guard,tooling->'rows' AS tools,tooling->>'checked' AS checked
 FROM devices WHERE unlinked IS NULL AND ($1 OR id=ANY($2::text[])) ORDER BY name`,
    [fleet, missions.flatMap((m) => m.devices)],
  );
  const work = await q(
    `SELECT mission,owner,device,state,count(*)::int AS count,count(handoff_to)::int AS handoffs FROM work WHERE mission=ANY($1::text[]) GROUP BY mission,owner,device,state`,
    [ids],
  );
  const sprints = await q(
    `SELECT s.mission,s.id,s.state,ARRAY(SELECT DISTINCT owner FROM stories WHERE sprint=s.id AND owner IS NOT NULL) AS owners FROM sprints s WHERE mission=ANY($1::text[]) ORDER BY s.starts DESC`,
    [ids],
  );
  const tech = await q(
    "SELECT DISTINCT ON(mission,name) mission,CASE WHEN name IN ('server prod','server dev/test') THEN name ELSE 'Technology' END AS topic,state FROM mission_tech WHERE mission=ANY($1::text[]) ORDER BY mission,name,id DESC",
    [ids],
  );
  const rules = await q(
    "SELECT scope AS mission,state FROM rhe_rules WHERE state='pending' AND (scope=ANY($1::text[]) OR scope='core')",
    [ids],
  );
  const at = Date.now();
  const counts = {
    decisions:
      rules.length +
      tech.filter((t) => t.state === 'review').length +
      devices.filter((d) => d.guard?.pending && fleet).length +
      (fleet ? devices.reduce((count, d) => count + d.jobs + d.intake, 0) : 0),
    risk: devices.filter(
      (d) =>
        !d.seen ||
        at - new Date(d.seen).getTime() > 90000 ||
        d.guard?.report?.held ||
        d.guard?.report?.share >= (d.guard?.lines || defaults)[1] ||
        (d.result === 'fail' && (fleet || missions.some((m) => m.name === d.current && m.devices.includes(d.id)))),
    ).length,
    people: people.length,
    devices: devices.length,
    missions: missions.length,
    sprints: sprints.filter((t) => t.state === 'active').length,
    completed: work.filter((w) => w.state === 'done').reduce((sum, w) => sum + w.count, 0),
  };
  if (!a.action || !(s.oversightUntil > at)) return { counts };
  return {
    counts,
    remaining: s.oversightUntil - at,
    fleet,
    multi: await team(),
    me: s.id,
    defaults,
    missions,
    people: people.map((p) => ({ id: p.id, name: 'Member ' + alias(p.id) })),
    work,
    sprints,
    tech,
    rules,
    devices: devices.map(({ guard, tools, checked, ...d }) => {
      const visible = fleet || missions.some((m) => m.devices.includes(d.id) && m.name === d.current);
      return {
        ...d,
        name: 'Device ' + alias(d.id),
        jobs: fleet ? d.jobs : 0,
        intake: fleet ? d.intake : 0,
        uses: fleet ? d.uses : null,
        faults: fleet ? d.faults : null,
        current: visible && missions.some((m) => m.name === d.current) ? d.current : '',
        result: visible ? d.result : '',
        guard: { lines: guard?.lines || defaults, report: guard?.report, pending: fleet ? guard?.pending : undefined },
        tools: fleet ? tools : null,
        checked: fleet ? checked : null,
      };
    }),
  };
}
