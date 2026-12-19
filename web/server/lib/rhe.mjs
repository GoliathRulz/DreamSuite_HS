// RHE remains fixed. Common Core and Mission additions are revisioned decisions.
// Flow: propose with evidence, review the exact version, approve or reject with a fresh code.
// Works with: db.mjs, routes.mjs, link.mjs and the Missions page.
import * as hosting from './hosting.mjs';
import crypto from 'node:crypto';
import { q, tx } from './db.mjs';
import { log } from './audit.mjs';
import { can } from './roles.mjs';
import { refuseSecrets } from './guard.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status });
const digest = (value) => crypto.createHash('sha256').update(value).digest('hex');
const management = (s) => ['owner', 'admin'].includes(s.role) && can(s, 'missions_make');

// A single owner is Solo. Once another account exists, disabling it does not remove governance.
export async function team(run = q) {
  return (await run('SELECT id FROM accounts LIMIT 2')).length > 1;
}

// Track each technology revision and make a pending or rejected decision a production hold.
export async function hold(mission) {
  if (!mission || !(await team())) return [];
  const rows = await q(
    'SELECT DISTINCT ON (name) name,state,component FROM mission_tech WHERE mission=$1 ORDER BY name,id DESC',
    [mission],
  );
  return rows.filter((r) => r.state !== 'approved' && r.state !== 'removed');
}

// An assigned developer may trial technology. Only management may clear the production hold.
export async function technology(s, a, ip) {
  const scope = String(a.scope || '');
  if (scope === 'core') throw fail(400, 'Choose a Mission first.');
  await access(s, scope);
  if (!(await team())) throw fail(400, 'Solo Missions do not require technology approval.');
  const reason = field(a.reason, 8, 600);
  if (a.id) {
    if (!management(s)) throw fail(403, 'Management must decide production use.');
    if (!['approved', 'rejected', 'removed'].includes(a.state)) throw fail(400, 'Choose a decision.');
    await tx(async (run) => {
      await run('LOCK TABLE mission_tech IN SHARE ROW EXCLUSIVE MODE');
      const [row] = await run(
        'SELECT * FROM mission_tech t WHERE id=$1 AND mission=$2 AND NOT EXISTS (SELECT 1 FROM mission_tech n WHERE n.mission=t.mission AND n.name=t.name AND n.id>t.id)',
        [a.id, scope],
      );
      if (!row || row.state !== a.previous || row.state === a.state) throw fail(409, 'Refresh this technology first.');
      s.vault.stepUp(String(a.code || ''), 'web_tech_decision');
      await run('INSERT INTO mission_tech(mission,name,component,author,state,reason) VALUES ($1,$2,$3,$4,$5,$6)', [
        scope,
        row.name,
        row.component,
        s.id,
        a.state,
        reason,
      ]);
    });
  } else {
    const name = field(a.name, 2, 100).toLowerCase();
    const component = field(a.component, 2, 200);
    if (
      name.startsWith('server ') &&
      (!['server dev/test', 'server prod'].includes(name) || !['aws', 'azure', 'render'].includes(component))
    )
      throw fail(400, 'Choose server dev/test or server prod and aws, azure or render.');
    await q('INSERT INTO mission_tech(mission,name,component,author,reason) VALUES($1,$2,$3,$4,$5)', [
      scope,
      name,
      component,
      s.id,
      reason,
    ]);
  }
  await log(s.id, 'Mission technology', true, scope + ' / ' + (a.id ? a.state : 'review'), ip);
  return view(s, { scope });
}

// Only management or a developer on the exact Mission may change its rules.
async function access(s, scope) {
  if (scope === 'core') {
    if (!management(s) && !can(s, 'work_edit')) throw fail(403, 'A developer or manager must propose a core rule.');
    return;
  }
  const [row] = await q('SELECT id FROM missions WHERE id=$1 AND archived IS NULL', [scope]);
  if (!row) throw fail(404, 'Select an active Mission.');
  if (management(s)) return;
  if (
    !can(s, 'work_edit') ||
    !(await q('SELECT 1 FROM mission_people WHERE mission=$1 AND account=$2', [scope, s.id])).length
  )
    throw fail(403, 'Only assigned developers can change this Mission.');
}

// Reject free-form secrets and control characters before storing a proposal.
function field(value, min, max) {
  const text = String(value || '').trim();
  if (text.length < min || text.length > max)
    throw fail(400, 'Enter between ' + min + ' and ' + max + ' characters for each required field.');
  refuseSecrets(text, 'rule proposal');
  return text;
}

// Published revisions are append-only. A revocation supersedes the old text.
async function effective(scope, run = q) {
  return run(
    "SELECT DISTINCT ON (scope,rule) scope,rule,id::text AS version,body,retire FROM rhe_rules WHERE state='approved' AND scope IN ('core',$1) ORDER BY scope,rule,rhe_rules.id DESC",
    [scope],
  );
}

// Managers see every Mission. Members see only their own Missions.
export async function view(s, { scope = 'core' } = {}) {
  const manager = management(s);
  const missions = await q(
    'SELECT id,name FROM missions WHERE archived IS NULL AND ($1 OR id IN (SELECT mission FROM mission_people WHERE account=$2)) ORDER BY name',
    [manager, s.id],
  );
  if (scope !== 'core' && !missions.some((m) => m.id === scope)) throw fail(403, 'Choose an assigned Mission.');
  const current = (await effective(scope)).filter((r) => !r.retire);
  const history = await q(
    "SELECT r.*,a.name AS proposer,b.name AS reviewer FROM rhe_rules r JOIN accounts a ON a.id=r.author LEFT JOIN accounts b ON b.id=r.decided_by WHERE r.scope=$1 ORDER BY (r.state='pending') DESC,r.id DESC LIMIT 200",
    [scope],
  );
  const tech =
    scope === 'core'
      ? []
      : await q(
          'SELECT DISTINCT ON (name) id,name,component,reason,state FROM mission_tech WHERE mission=$1 ORDER BY name,id DESC',
          [scope],
        );
  return {
    team: await team(),
    tech,
    manager,
    missions,
    current,
    history,
    edit: manager || can(s, 'work_edit'),
    account: s.id,
  };
}

// Capture failure, test, result and why the scope is justified separately.
export async function propose(s, a, ip) {
  const scope = String(a.scope || '');
  await access(s, scope);
  const rule = field(a.rule, 2, 40).toUpperCase();
  if (!/^[A-Z][A-Z0-9_-]+$/.test(rule)) throw fail(400, 'Use letters, digits, underscores or dashes for the ID.');
  const retire = a.retire === true;
  if (rule.startsWith('CREW-') && !retire) {
    if (
      !/^CREW-(ALL|CAPTAIN|COORDINATE|INTERFACE|ART|SOUND|BUILD|TEST|REVIEW|HELP|SECURITY|ACCESSIBILITY|PERFORMANCE|INTEGRITY)-[A-Z0-9_-]+$/.test(
        rule,
      )
    )
      throw fail(400, 'Choose a crew role or ALL, then a short rule name.');
    const lesson = field(a.body, 8, 600);
    if (/https?:|@|[\\/]|\b\d{1,3}(?:\.\d{1,3}){3}\b/i.test(lesson))
      throw fail(400, 'Remove links, paths, addresses and identifiers before sharing.');
  }
  const old = (await effective(scope)).find((r) => r.rule === rule && r.scope === scope);
  if (retire && (!old || old.retire)) throw fail(409, 'Select a published rule to revoke.');
  if (retire && !management(s)) throw fail(403, 'Management must propose revocation.');
  const evidence = {
    failure: field(a.failure, 8, 600),
    test: field(a.test, 4, 300),
    result: field(a.result, 8, 600),
    reason: field(a.reason, 8, 600),
  };
  await q('INSERT INTO rhe_rules(scope,rule,body,retire,author,evidence,base) VALUES($1,$2,$3,$4,$5,$6,$7)', [
    scope,
    rule,
    retire ? old.body : field(a.body, 8, 1000),
    retire,
    s.id,
    JSON.stringify(evidence),
    old?.version || '',
  ]);
  await log(s.id, 'proposed RHE addition', true, scope + ' / ' + rule, ip);
  return view(s, { scope });
}

// Serialize decisions. A different manager must verify Common Core evidence.
export async function decide(s, { id, approve, reason, code, verified }, ip) {
  const note = field(reason, 8, 600);
  if (typeof approve !== 'boolean' || (approve && verified !== true))
    throw fail(400, 'Check the evidence before approving.');
  const scope = await tx(async (run) => {
    await run('LOCK TABLE rhe_rules IN SHARE ROW EXCLUSIVE MODE');
    const [r] = await run("SELECT * FROM rhe_rules WHERE id=$1 AND state='pending'", [id]);
    if (!r) throw fail(409, 'Refresh the rule history.');
    await access(s, r.scope);
    if ((r.scope === 'core' || r.retire) && !management(s)) throw fail(403, 'Management approval is required.');
    if (approve && r.scope === 'core' && s.id === r.author && (await team(run)))
      throw fail(403, 'A different manager must verify this core proposal.');
    const current = await effective(r.scope, run);
    const prior = current.find((x) => x.rule === r.rule && x.scope === r.scope);
    if (approve && prior?.retire && !management(s)) throw fail(403, 'Only management may reinstate a retired rule.');
    if (approve && (prior?.version || '') !== r.base)
      throw fail(409, 'The rule changed. Review and submit a new proposal.');
    if (approve && !r.retire) {
      const conflicts = await run(
        "SELECT DISTINCT ON (scope) scope,retire FROM rhe_rules WHERE rule=$1 AND state='approved' AND scope<>$2 AND (scope='core' OR $2='core') ORDER BY scope,id DESC",
        [r.rule, r.scope],
      );
      if (conflicts.some((c) => !c.retire)) throw fail(409, 'A Mission and Common Core cannot use the same rule ID.');
    }
    s.vault.stepUp(String(code || ''), 'web_rhe_decide');
    await run('UPDATE rhe_rules SET state=$2,decided_by=$3,reason=$4,decided=now() WHERE id=$1', [
      id,
      approve ? 'approved' : 'rejected',
      s.id,
      note,
    ]);
    if (approve && r.scope === 'core' && r.rule.startsWith('CREW-')) {
      await run(
        "UPDATE ea_requests SET state='superseded' WHERE kind='lesson' AND body->>'rule'=$1 AND state IN ('pending','approved')",
        [r.rule],
      );
      if (!r.retire)
        await run("INSERT INTO ea_requests(id,version,kind,author,reason,body) VALUES($1,-1,'lesson',$2,$3,$4)", [
          crypto.randomUUID(),
          r.author,
          'Check scope and remove any private details before enterprise distribution.',
          { rule: r.rule, text: r.body, revision: String(r.id), evidence: r.evidence },
        ]);
    }
    return r.scope;
  });
  await log(s.id, 'rule decision', true, scope + ' / ' + id + ' / ' + (approve ? 'approved' : 'rejected'), ip);
  return view(s, { scope });
}
// Only the assigned account can use a private station. Sharing stays bound to this repository.
export function runnerDirectory(group, device, repoKey) {
  const viewer = group.find((p) => p.id === device);
  if (!viewer) return { receipts: [], runners: [] };
  const shared = (p) => !!repoKey && p.rollout?.runnerShare === repoKey;
  const eligible = (p, station) => p.account === station.account || shared(station);
  const stations = group.filter((p) => p.info.pack && (viewer.info.pack ? p.id === device : eligible(viewer, p)));
  const receipts = group
    .filter((p) => !p.info.pack && (!viewer.info.pack || eligible(p, viewer)))
    .map(({ id, name, info }) => ({
      id,
      name,
      head: info.head,
      tested: info.tested,
      result: info.result,
      failed: info.failed,
      selected: stations.some((x) => x.id === info.selected) ? info.selected : '',
    }));
  const runners = stations.map((p) => ({
    id: p.id,
    name: p.name,
    repoKey,
    shared: shared(p),
    state: p.fresh ? p.info.runner : 'offline',
    usedBy: receipts.filter((x) => x.selected === p.id).map((x) => x.name),
  }));
  return { receipts, runners };
}

// Compare only canonical GitHub repository identities, never credentials or checkout paths.
export function repositoryKey(repo) {
  const match = /^(?:https:\/\/github\.com\/)?([a-z0-9_.-]+\/[a-z0-9_.-]+?)\/?$/i.exec(String(repo || '').trim());
  return match ? digest(match[1].toLowerCase().replace(/\.git$/, '')) : '';
}

// Only devices explicitly assigned to the Mission get its requirements and open handoffs.
export async function snapshot(device, name) {
  const [mission] = await q(
    'SELECT m.id,m.name,m.repo FROM missions m JOIN mission_devices md ON md.mission=m.id WHERE md.device=$1 AND lower(m.name)=lower($2) AND m.archived IS NULL',
    [device, name || ''],
  );
  const current = (await effective(mission?.id || 'core')).filter((r) => !r.retire);
  const shared = (r) => r.scope === 'core' && r.rule.startsWith('CREW-');
  const published = current.some(shared)
    ? await q("SELECT body->>'revision' AS revision FROM ea_requests WHERE kind='lesson' AND state='approved'")
    : [];
  const allowed = new Set(published.map((r) => r.revision));
  const layers = current.filter((r) => !shared(r) || allowed.has(r.version));
  if (!layers.length && !mission) return null;
  const tasks = mission
    ? await q(
        "SELECT id,title,branch,handoff_why AS reason,handoff_owed AS next,changed FROM work WHERE mission=$1 AND state<>'done' AND handoff_to IS NOT NULL ORDER BY id",
        [mission.id],
      )
    : [];
  const [brief] = mission
    ? await q("SELECT id::text AS version,body FROM mission_briefs WHERE mission=$1 AND state='current'", [mission.id])
    : [];
  const review = await hold(mission?.id);
  const repoKey = repositoryKey(mission?.repo);
  const peers =
    mission && repoKey
      ? await q(
          'SELECT d.id,d.account,d.name,d.info,d.rollout,(d.seen>now()-make_interval(secs=>90)) AS fresh FROM devices d JOIN mission_devices md ON md.device=d.id JOIN accounts a ON a.id=d.account WHERE md.mission=$1 AND d.unlinked IS NULL AND NOT a.disabled ORDER BY d.id',
          [mission.id],
        )
      : [];
  const group = peers.filter(
    (p) => p.info?.repoKey === repoKey && p.info.mission?.toLowerCase() === mission.name.toLowerCase(),
  );
  const { receipts, runners } = runnerDirectory(group, device, repoKey);
  const body = JSON.stringify({
    repoKey,
    runners,
    receipts,
    review,
    servers: await hosting.servers(mission?.id),
    mission: mission?.name || '',
    layers,
    tasks,
    brief: brief || null,
  });
  return { body, digest: digest(body) };
}
