// Account-scoped Client Lobby, Mission intake and client-facing delivery summaries.
// Flow: retain sealed revisions, review with EA, promote once and require client acceptance.
// Works with: db.mjs, clients.mjs, routes.mjs and public/lobby.js.
import { randomBytes } from 'node:crypto';
import { tx } from './db.mjs';
import { can } from './roles.mjs';
import { lobbyBox, on } from './clients.mjs';
import { missionName } from './missions.mjs';
import { refuseSecrets } from './guard.mjs';
import { get as core } from './core.mjs';

// Reject before writing or opening another account's data.
function check(ok, message = 'This action is unavailable.', status = 403) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
// Require plain bounded text with no recognized secrets.
function text(value, max = 800, required = false) {
  const t = String(value ?? '').trim();
  check(t.length <= max && (!required || t.length), 'Check required fields and lengths.', 400);
  refuseSecrets(t, 'entry');
  return t;
}
// Seal each record under its own purpose and revision.
function seal(id, obj) {
  return lobbyBox().seal('mif:' + id, JSON.stringify(obj));
}
// Verify the sealed record before using its contents.
function read(id, bytes) {
  const s = lobbyBox().open('mif:' + id, bytes);
  check(s, 'This record could not be verified.', 409);
  return JSON.parse(s);
}
// The form is deliberately short. All other properties are discarded.
function form(fields = {}, complete = false) {
  const result = {};
  for (const name of [
    'title',
    'program',
    'need',
    'stakeholders',
    'first',
    'success',
    'look',
    'firstDate',
    'due',
    'support',
    'existing',
    'reuse',
    'constraints',
  ]) {
    result[name] = text(
      fields[name],
      name === 'title' ? 60 : 800,
      complete && ['title', 'program', 'need', 'stakeholders', 'first', 'success'].includes(name),
    );
  }
  for (const d of [result.firstDate, result.due])
    if (d)
      check(
        /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d),
        'Choose valid dates.',
        400,
      );
  check(
    !result.due || !result.firstDate || result.due >= result.firstDate,
    'Completion must follow the first features.',
    400,
  );
  check(['', 'Yes', 'Maybe', 'No'].includes(result.existing), 'Choose a current tool option.', 400);
  if (!['Yes', 'Maybe'].includes(result.existing)) result.reuse = '';
  return result;
}
// Client transitions never create or release a Mission.
const clientSteps = {
  draft: ['draft', 'draft'],
  submit: ['draft', 'review'],
  reply: ['clarify', 'review'],
  accept: ['ready', 'accepted'],
  revise: ['ready', 'mission'],
  cancel: ['review clarify hangar', 'scrap'],
};
// Staff transitions are limited to EA managers.
const eaSteps = {
  ask: ['review', 'clarify'],
  park: ['review', 'hangar'],
  resume: ['hangar', 'review'],
  decline: ['review hangar', 'scrap'],
  approve: ['review', 'mission'],
  ready: ['mission', 'ready'],
  launch: ['accepted', 'launched'],
};
// Only explicit EA authorization creates a client-linked Mission shell.
async function transition(run, s, a, manager) {
  check(/^[a-f0-9]{24}$/.test(a.id), 'Invalid intake reference.', 400);
  const [old] = await run('SELECT * FROM lobby_requests WHERE id=$1 FOR UPDATE', [a.id]);
  const steps = manager ? eaSteps : clientSteps;
  check(Object.hasOwn(steps, a.action) && (!old || manager || old.sender === s.id));
  const [from, state] = steps[a.action];
  check(
    from.split(' ').includes(old?.state ?? 'draft') && a.version === (old?.version ?? 0),
    'This request changed. Refresh and review.',
    409,
  );
  const revision = a.version + 1;
  let mission = old?.mission;
  const edits = ['draft', 'submit', 'reply'].includes(a.action);
  const note = text(a.note, 800, !['draft', 'submit'].includes(a.action));
  let data;
  if (edits) data = form(a.form, a.action !== 'draft');
  else {
    const [prior] = await run('SELECT body FROM lobby_events WHERE request=$1 AND revision=$2', [a.id, a.version]);
    data = read(a.id + ':' + a.version, prior.body).form;
  }
  if (manager || ['accept', 'cancel'].includes(a.action)) s.vault.stepUp(String(a.code || ''), 'web_lobby_decision');
  if (a.action === 'approve') {
    const [client] = await run('SELECT id FROM clients WHERE id=$1 AND archived IS NULL FOR SHARE', [a.client]);
    check(client, 'Choose an active client.', 400);
    mission = randomBytes(12).toString('hex');
    const name = missionName(text(a.name || data.title, 60, true));
    const rows = await run(
      "INSERT INTO missions(id,name,repo,made_by,client) VALUES($1,$2,'',$3,$4) ON CONFLICT DO NOTHING RETURNING id",
      [mission, name, s.id, client.id],
    );
    check(rows.length, 'Choose another Mission name.', 409);
    await run('INSERT INTO mission_people(mission,account,added_by) VALUES($1,$2,$2)', [mission, s.id]);
  }
  if (old?.mission) {
    check(
      (
        await run(
          'SELECT m.id FROM missions m JOIN clients c ON c.id=m.client WHERE m.id=$1 AND m.client=$2 AND m.archived IS NULL AND c.archived IS NULL FOR SHARE',
          [old.mission, old.approved_client],
        )
      ).length,
      'The Mission client changed. Contact EA before continuing.',
      409,
    );
  }
  if (['ready', 'accept', 'launch'].includes(a.action)) {
    check(
      mission && (await run('SELECT id FROM missions WHERE id=$1 AND archived IS NULL FOR SHARE', [mission])).length,
    );
    const status = (await progress(run, [mission])).get(mission);
    check(!status.failed && !status.waiting, 'Resolve outstanding acceptance checks first.', 409);
  }
  if (old)
    await run('UPDATE lobby_requests SET version=$1,state=$2,mission=$3,approved_client=$5,changed=now() WHERE id=$4', [
      revision,
      state,
      mission,
      a.id,
      a.action === 'approve' ? a.client : old.approved_client,
    ]);
  else
    check(
      (
        await run(
          'INSERT INTO lobby_requests(id,sender,state,version) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',
          [a.id, s.id, state, revision],
        )
      ).length,
      'Already saved. Refresh.',
      409,
    );
  await run('INSERT INTO lobby_events(request,revision,actor,state,body) VALUES($1,$2,$3,$4,$5)', [
    a.id,
    revision,
    s.id,
    state,
    seal(a.id + ':' + revision, {
      form: data,
      note,
      ...(a.action === 'draft' && typeof a.cursor === 'string' && Object.hasOwn(data, a.cursor)
        ? { cursor: a.cursor }
        : {}),
    }),
  ]);
}
// Current criteria count once. A failing vote takes precedence over a passing one.
async function progress(run, ids) {
  const stats = await run(
    `WITH scoped AS (SELECT id,mission,col,place FROM stories WHERE mission=ANY($1::text[]) AND place NOT IN ('out','parking','inbox') AND kind IN ('story','bug','task')),
 checks AS (SELECT s.mission,c.id,bool_or(u.result='fail') AS failed FROM scoped s JOIN story_criteria c ON c.story=s.id LEFT JOIN story_uat u ON u.criterion=c.id GROUP BY s.mission,c.id),
 counts AS (SELECT mission,count(*)::int AS total,count(*) FILTER(WHERE col='done' OR place='released')::int AS done FROM scoped GROUP BY mission)
 SELECT m.id,coalesce(n.total,0) AS total,coalesce(n.done,0) AS done,
 count(c.id) FILTER(WHERE failed IS TRUE)::int AS failed,count(c.id) FILTER(WHERE failed IS FALSE)::int AS passed,count(c.id) FILTER(WHERE failed IS NULL)::int AS waiting
 FROM unnest($1::text[]) m(id) LEFT JOIN counts n ON n.mission=m.id LEFT JOIN checks c ON c.mission=m.id GROUP BY m.id,n.total,n.done`,
    [ids],
  );
  return new Map(stats.map((row) => [row.id, row]));
}
// A client sees only their own linked intake or explicitly assigned Missions.
async function scope(run, user, staff) {
  return run(
    `SELECT m.id,m.name,c.title AS client,EXISTS(SELECT 1 FROM lobby_requests a WHERE a.mission=m.id AND a.approved_client=c.id) AS approved
 FROM missions m LEFT JOIN clients c ON c.id=m.client AND c.archived IS NULL
 WHERE m.archived IS NULL AND ($1 OR EXISTS(SELECT 1 FROM mission_people p WHERE p.mission=m.id AND p.account=$2)
 OR EXISTS(SELECT 1 FROM lobby_requests r WHERE r.mission=m.id AND r.sender=$2 AND r.approved_client=c.id))
 ORDER BY m.name`,
    [staff, user],
  );
}
// Only a recorded policy can waive a sign-off. No implicit or retroactive publication.
async function policy(run, mission) {
  const [row] = await run(
    'SELECT p.id,p.mode,a.name,p.made FROM lobby_policies p JOIN accounts a ON a.id=p.actor WHERE mission=$1 ORDER BY p.id DESC LIMIT 1',
    [mission],
  );
  return row || { mode: 'dual', id: '0' };
}
// Validate client-visible cumulative metrics in hours, metered units and US dollars.
function totals(m = {}) {
  const clean = {};
  for (const field of ['hours', 'team', 'ai', 'cloud', 'budget', 'tokens', 'cloudHours', 'users']) {
    const n = m[field];
    if (n === undefined || n === null || n === '') continue;
    check(
      typeof n === 'number' &&
        Number.isFinite(n) &&
        n >= 0 &&
        n <= 1e12 &&
        (!['tokens', 'users'].includes(field) || Number.isInteger(n)),
      'Use nonnegative totals.',
      400,
    );
    clean[field] = n;
  }
  check(Object.keys(clean).length, 'Report at least one figure.', 400);
  return clean;
}
// Store an immutable update or sign the precise pending item under the current policy.
async function delivery(run, s, a, manager) {
  const [entry] = a.item ? await run('SELECT mission FROM lobby_updates WHERE id=$1', [a.item]) : [];
  const mission = entry?.mission || a.mission;
  const [m] = await run('SELECT id FROM missions WHERE id=$1 AND archived IS NULL FOR UPDATE', [mission]);
  check(m);
  const duty = manager ? 'admin' : 'lead';
  if (!manager)
    check(
      (await run('SELECT 1 FROM mission_people WHERE mission=$1 AND account=$2 FOR SHARE', [mission, s.id])).length,
    );
  const p = await policy(run, mission);
  if (a.action === 'sign' || a.action === 'policy' || a.share === true)
    check(a.policy === p.id, 'Review the latest policy.', 409);
  if (a.action === 'policy') {
    check(manager && ['dual', 'lead', 'off', 'defer'].includes(a.mode));
    check(
      (await run('SELECT id FROM lobby_requests WHERE mission=$1', [mission])).length,
      'A Mission needs EA approval first.',
      409,
    );
    s.vault.stepUp(String(a.code || ''), 'web_lobby_policy');
    await run('INSERT INTO lobby_policies(mission,actor,mode) VALUES($1,$2,$3)', [mission, s.id, a.mode]);
    return;
  }
  if (a.action === 'sign' || a.action === 'withdraw') {
    const [row] = await run(
      "SELECT * FROM lobby_updates WHERE id=$1 AND mission=$2 AND kind='release' AND NOT withdrawn FOR UPDATE",
      [a.item, mission],
    );
    check(row);
    if (a.action === 'withdraw') {
      check(manager || row.actor === s.id);
      s.vault.stepUp(String(a.code || ''), 'web_lobby_withdraw');
      await run('UPDATE lobby_updates SET withdrawn=true WHERE id=$1', [row.id]);
      return;
    }
    check(!row.published && p.mode !== 'defer' && (p.mode !== 'lead' || duty === 'lead'));
    s.vault.stepUp(String(a.code || ''), 'web_lobby_sign');
    const added = await run(
      'INSERT INTO lobby_signoffs(item,duty,actor,policy_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING duty',
      [a.item, duty, s.id, p.id],
    );
    check(added.length, 'This decision is already recorded.', 409);
    const votes = await run('SELECT duty FROM lobby_signoffs WHERE item=$1 AND policy_id=$2', [a.item, p.id]);
    if (p.mode !== 'dual' || votes.length === 2)
      await run('UPDATE lobby_updates SET published=now(),policy=$2 WHERE id=$1', [a.item, p.id === '0' ? null : p.id]);
    return;
  }
  check(['release', 'metrics'].includes(a.action));
  const metrics = a.action === 'metrics';
  check(!metrics || manager);
  if (metrics) {
    const [latest] = await run(
      "SELECT id FROM lobby_updates WHERE mission=$1 AND kind='metrics' ORDER BY id DESC LIMIT 1",
      [mission],
    );
    check(latest?.id === a.baseline, 'The totals changed. Refresh and review the latest figures.', 409);
  }
  const body = metrics
    ? totals(a.metrics)
    : { title: text(a.title, 100, true), note: text(a.note, 800, true), alt: text(a.alt, 200, !!a.image) };
  let picture = null;
  if (!metrics && a.image) {
    const raw = Buffer.from(String(a.image), 'base64');
    check(raw.length && raw.length <= 3 * 1024 * 1024, 'Use a picture up to 3 MB.', 400);
    try {
      picture = Buffer.from(core().imageClean(raw).webp);
    } catch {
      check(false, 'Choose a valid PNG, JPEG or WebP screenshot.', 400);
    }
  }
  if (a.previous) {
    check(!metrics);
    const [old] = await run(
      "UPDATE lobby_updates SET withdrawn=true WHERE id=$1 AND mission=$2 AND kind='release' AND NOT withdrawn AND ($3 OR actor=$4) RETURNING id",
      [a.previous, mission, manager, s.id],
    );
    check(old);
  }
  const publish = metrics || (p.mode === 'off' && a.share === true);
  s.vault.stepUp(String(a.code || ''), 'web_lobby_update');
  const [{ id }] = await run("SELECT nextval(pg_get_serial_sequence('lobby_updates','id')) AS id");
  await run(
    'INSERT INTO lobby_updates(id,mission,actor,kind,body,image,previous,policy,published) VALUES($1,$2,$3,$4,$5,$6,$7,$8,CASE WHEN $9 THEN now() END)',
    [
      id,
      mission,
      s.id,
      a.action,
      seal('update:' + id, body),
      picture ? seal('image:' + id, picture.toString('base64')) : null,
      a.previous || null,
      p.id === '0' ? null : p.id,
      publish,
    ],
  );
}
// Send only high-level evidence to the client. Never include internal names in meeting mode.
async function dashboard(run, user, manager, lead, a) {
  const internal = manager || lead;
  const missions = await scope(run, user, manager);
  const ids = missions.map((m) => m.id);
  const updates = [];
  if (a.action === 'image') {
    const [row] = await run(
      'SELECT id,image FROM lobby_updates WHERE id=$1 AND mission=ANY($2) AND NOT withdrawn AND ($3 OR published IS NOT NULL)',
      [a.item, ids, internal],
    );
    check(row?.image);
    return { image: read('image:' + row.id, row.image) };
  }
  const stats = await progress(run, ids);
  const latest = await run(
    "SELECT DISTINCT ON (mission) mission,id,body,made FROM lobby_updates WHERE mission=ANY($1) AND kind='metrics' ORDER BY mission,id DESC",
    [ids],
  );
  const amounts = new Map(latest.map((row) => [row.mission, row]));
  const controls = internal
    ? await run(
        'SELECT DISTINCT ON (mission) mission,p.id,p.mode,a.name,p.made FROM lobby_policies p JOIN accounts a ON a.id=p.actor WHERE mission=ANY($1) ORDER BY mission,p.id DESC',
        [ids],
      )
    : [];
  const policies = new Map(controls.map((row) => [row.mission, row]));
  for (const m of missions) {
    Object.assign(m, stats.get(m.id));
    const metric = amounts.get(m.id);
    if (metric) {
      m.metrics = read('update:' + metric.id, metric.body);
      m.asOf = metric.made;
      if (internal) m.baseline = metric.id;
    }
    if (internal) m.policy = policies.get(m.id) || { mode: 'dual', id: '0' };
  }
  const rows = await run(
    `SELECT u.id,u.actor,u.mission,u.made,u.published,u.body,u.image IS NOT NULL AS picture,u.withdrawn,
 u.policy,a.name AS author FROM lobby_updates u JOIN accounts a ON a.id=u.actor
 WHERE mission=ANY($1) AND kind='release' AND (($2 AND NOT withdrawn) OR (NOT withdrawn AND published IS NOT NULL)) ORDER BY u.id DESC`,
    [ids, internal],
  );
  const votes = internal
    ? await run(
        'SELECT item,duty,a.name,v.made,v.policy_id FROM lobby_signoffs v JOIN accounts a ON a.id=v.actor WHERE item=ANY($1::bigint[]) ORDER BY v.made',
        [rows.map((row) => row.id)],
      )
    : [];
  const signoffs = Map.groupBy(votes, (v) => v.item);
  for (const r of rows) {
    const item = {
      id: r.id,
      mission: r.mission,
      published: r.published,
      picture: r.picture,
      ...read('update:' + r.id, r.body),
    };
    if (internal) {
      item.author = r.author;
      item.mine = r.actor === user;
      item.made = r.made;
      item.votes = signoffs.get(r.id) || [];
      item.policy = r.policy || '0';
    }
    updates.push(item);
  }
  const requests = [];
  if (!lead) {
    const records = await run(
      "SELECT r.id,r.state,r.version,r.mission,r.changed,r.sender,a.name FROM lobby_requests r JOIN accounts a ON a.id=r.sender WHERE ($1 AND r.state<>'draft') OR (NOT $1 AND r.sender=$2 AND (NOT $3 OR r.state<>'draft')) ORDER BY changed DESC",
      [manager, user, !!a.as],
    );
    const eventsByRequest = Map.groupBy(
      await run(
        "SELECT e.request,e.revision,e.state,e.body,e.made FROM lobby_events e JOIN lobby_requests r ON e.request=r.id WHERE e.request=ANY($1) AND (e.state<>'draft' OR ($2 AND e.revision=r.version)) AND e.revision<=r.version ORDER BY e.revision DESC",
        [records.map((row) => row.id), !manager && !a.as],
      ),
      (event) => event.request,
    );
    for (const r of records) {
      const events = eventsByRequest.get(r.id) || [];
      const history = events.map((e) => ({ ...e, ...read(r.id + ':' + e.revision, e.body), body: undefined }));
      const first = history[0];
      if (!first) continue;
      requests.push({
        id: r.id,
        state: r.state,
        version: r.version,
        mission: r.mission,
        changed: r.changed,
        form: first.form,
        ...(r.state === 'draft' ? { cursor: first.cursor } : {}),
        history: history.map(({ made, state, note }) => ({ made, state, note })),
        ...(manager ? { sender: r.sender, name: r.name } : {}),
      });
    }
  }
  const result = { missions, requests, updates, role: manager ? 'admin' : lead ? 'lead' : 'client' };
  if (a.as) result.viewer = (await run('SELECT name FROM accounts WHERE id=$1', [user]))[0].name;
  if (manager) {
    result.clients = await run('SELECT id,title FROM clients WHERE archived IS NULL ORDER BY title');
    result.people = await run("SELECT id,name FROM accounts WHERE role='client' AND NOT disabled ORDER BY name");
    result.audit = await run(
      `SELECT p.mission,p.mode,p.made,a.name FROM lobby_policies p JOIN accounts a ON a.id=p.actor ORDER BY p.id DESC LIMIT 200`,
    );
  }
  return result;
}
// Authenticate in the regular Admin session and authorize again before each operation.
export async function lobby(s, a = {}, ip = '') {
  check(s?.id && (await on()));
  const manager = ['owner', 'admin'].includes(s.role) && can(s, 'clients_manage') && can(s, 'missions_make');
  const lead = s.role === 'lead';
  check(manager || lead || s.role === 'client');
  const action = a.action || 'view';
  return tx(async (run) => {
    let user = s.id;
    if (a.as) {
      check(manager && ['view', 'image'].includes(action));
      const [client] = await run("SELECT id FROM accounts WHERE id=$1 AND role='client' AND NOT disabled", [a.as]);
      check(client);
      user = client.id;
      if (action === 'view')
        await run("INSERT INTO audit(account,what,ok,detail,ip) VALUES($1,'client view',true,$2,$3)", [s.id, user, ip]);
    }
    if (action === 'find') {
      check(
        Array.isArray(a.terms) &&
          a.terms.length > 0 &&
          a.terms.length <= 6 &&
          a.terms.every((t) => typeof t === 'string' && /^[a-z0-9]{2,48}$/.test(t)),
        'Use short search terms.',
        400,
      );
      const rows = await scope(run, user, manager);
      return {
        matches: rows
          .filter((m) => a.terms.some((t) => m.name.toLowerCase().includes(t)))
          .slice(0, 5)
          .map(({ id, name }) => ({ id, label: name })),
      };
    }
    if (!['view', 'image'].includes(action)) {
      if (['release', 'metrics', 'sign', 'withdraw', 'policy'].includes(action)) {
        check(manager || lead);
        await delivery(run, s, a, manager);
      } else {
        check(!lead);
        await transition(run, s, a, manager);
      }
      await run("INSERT INTO audit(account,what,ok,detail,ip) VALUES($1,'client lobby',true,$2,$3)", [
        s.id,
        action +
          ' ' +
          String(a.id || a.item || a.mission || '')
            .replace(/[^a-f0-9]/g, '')
            .slice(0, 24),
        ip,
      ]);
    }
    return dashboard(run, user, manager && !a.as, lead, a);
  });
}
