// Security-approved team rules and single-account, revision-bound exceptions.
// Flow: stage a complete plan, obtain independent approval, resolve restrictions at use.
// Works with: db.mjs, routes.mjs, link.mjs and policy.js.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { q, tx } from './db.mjs';
import { team } from './rhe.mjs';
import { refuseSecrets } from './guard.mjs';
import { randomUUID } from 'node:crypto';
const writers = ['codex', 'claudecode', 'antigravity'];
const readers = [...writers, 'lmstudio', 'qwen2', 'qwen4'];
const catalog = Object.fromEntries(
  [
    'captain',
    'coordinate',
    'interface',
    'art',
    'sound',
    'build',
    'test',
    'review',
    'help',
    'security',
    'accessibility',
    'performance',
    'integrity',
  ].map((k) => [k, ['build', 'test', 'interface'].includes(k) ? writers : readers]),
);
for (const key of ['pairing', 'remote-jobs', 'remote-work', 'remote-intake', 'remote-contract', 'phone-alerts'])
  catalog[key] = [];
const deny = (status = 400, message = 'Review this request and try again.') =>
  Object.assign(Error(message), { status });
const unique = (a) => Array.isArray(a) && new Set(a).size === a.length;
const exact = (obj, keys) => obj && Object.keys(obj).sort().join(',') === keys;
// Accept only known operations and compatible agents. No scripts or arbitrary switches.
export function validate(p) {
  if (
    (!exact(p, 'groups,rules') &&
      !(
        exact(p, 'groups,idle,rules') &&
        exact(p.idle, 'archive,pause') &&
        Number.isInteger(p.idle.pause) &&
        Number.isInteger(p.idle.archive) &&
        p.idle.pause >= 14 &&
        p.idle.pause <= 180 &&
        p.idle.archive >= p.idle.pause + 14 &&
        p.idle.archive <= 365
      )) ||
    !Array.isArray(p.groups) ||
    p.groups.length > 32 ||
    !Array.isArray(p.rules) ||
    p.rules.length > 256
  )
    throw deny();
  const groups = new Set(['']);
  for (const g of p.groups) {
    if (
      !exact(g, 'members,name') ||
      typeof g.name !== 'string' ||
      !/^[A-Za-z][A-Za-z0-9 _-]{0,39}$/.test(g.name) ||
      g.name.trim() !== g.name ||
      [...groups].some((n) => n.toLowerCase() === g.name.toLowerCase()) ||
      !unique(g.members) ||
      g.members.length > 500 ||
      g.members.some((m) => typeof m !== 'string' || !m || m.length > 80)
    )
      throw deny();
    groups.add(g.name);
  }
  const keys = new Set();
  for (const r of p.rules) {
    if (
      !exact(r, 'allow,group,key') ||
      !groups.has(r.group) ||
      typeof r.key !== 'string' ||
      !Object.hasOwn(catalog, r.key) ||
      !unique(r.allow) ||
      r.allow.some((a) => !catalog[r.key].includes(a)) ||
      keys.has(r.group + '/' + r.key)
    )
      throw deny();
    keys.add(r.group + '/' + r.key);
  }
}
// A group can narrow an organization rule. Empty intersection means blocked.
export function effective(plan, user) {
  const out = {};
  if (!plan) return out;
  const scopes = new Set(['', ...plan.groups.filter((g) => g.members.includes(user)).map((g) => g.name)]);
  for (const r of plan.rules)
    if (scopes.has(r.group)) out[r.key] = (out[r.key] ?? catalog[r.key]).filter((a) => r.allow.includes(a));
  return out;
}
// An absent rule leaves the ordinary access and authentication checks intact.
export function decide(map, key, agent = '') {
  return !Object.hasOwn(map, key) || map[key].includes(agent);
}
// Resolve against one active revision. Never carry an exception to another plan.
export async function resolve(user, run = q) {
  const [p] = await run('SELECT version,plan FROM ea_active WHERE singleton FOR SHARE');
  const rules = effective(p.plan, user);
  const extra = Object.keys(rules).length
    ? await run(
        "SELECT body,expires FROM ea_requests WHERE kind='exception' AND author=$1 AND version=$2 AND state='approved' AND expires>now()",
        [user, p.version],
      )
    : [];
  for (const { body } of extra) {
    if (!Object.hasOwn(rules, body.key)) continue;
    if (body.agent) rules[body.key].push(body.agent);
    else delete rules[body.key];
  }
  return { rules, version: p.version, until: Math.min(Date.now() + 90000, ...extra.map((e) => Number(e.expires))) };
}
// Gate the operation in the same transaction as the protected state change.
export async function requireAllowed(run, user, key) {
  if (!decide((await resolve(user, run)).rules, key))
    throw deny(403, 'Restricted by team policy. Request an exception in Admin.');
}
// EA and Security review proposals. Only Security receives the private guide.
export async function manage(s, a, dir) {
  return tx(async (run) => {
    const [actor] = await run(
      "SELECT officer,ea,role FROM accounts WHERE id=$1 AND NOT disabled AND role<>'client' FOR SHARE",
      [s.id],
    );
    if (!actor) throw deny(403, 'Restricted.');
    const owner = actor.role === 'owner';
    const enabled = await team(run);
    if (a.action === 'status') return { enabled, review: enabled && (actor.officer || actor.ea || owner) };
    if (
      !enabled ||
      (!actor.officer && !actor.ea && a.action !== 'exception' && !(owner && ['open', 'designate'].includes(a.action)))
    )
      throw deny(403, 'Restricted.');
    if (!['open', 'designate', 'plan', 'exception', 'ea', 'security', 'reject', 'revoke'].includes(a.action))
      throw deny();
    s.vault.stepUp(String(a.code || ''), 'web_policy');
    const [p] = await run('SELECT version,plan FROM ea_active WHERE singleton FOR UPDATE');
    const people =
      actor.officer || actor.ea || owner
        ? await run("SELECT id,name,ea FROM accounts WHERE NOT disabled AND role<>'client' ORDER BY name")
        : [];
    const checkMembers = (plan) => {
      validate(plan);
      if (plan.groups.some((g) => g.members.some((id) => !people.some((m) => m.id === id))))
        throw deny(400, 'Refresh the staff list and review membership.');
    };
    let id = a.id;
    if (a.action === 'designate') {
      if (!owner || typeof a.grant !== 'boolean' || !people.some((m) => m.id === id && m.ea !== a.grant))
        throw deny(403);
      await run('UPDATE accounts SET ea=$2 WHERE id=$1', [id, a.grant]);
      await run("UPDATE ea_requests SET ea_by=NULL,ea_at=NULL WHERE ea_by=$1 AND state='pending'", [id]);
      people.find((m) => m.id === id).ea = a.grant;
    } else if (['plan', 'exception'].includes(a.action)) {
      const reason = String(a.reason || '').trim();
      if (reason.length < 8 || reason.length > 240) throw deny(400, 'Give a short reason (8 to 240 characters).');
      refuseSecrets(reason, 'Reason');
      let body;
      if (a.action === 'plan') {
        if (a.version !== p.version) throw deny(409, 'Plan changed. Reload before editing.');
        checkMembers(a.plan);
        body = a.plan;
      } else {
        const { key, agent = '' } = a;
        if (
          typeof key !== 'string' ||
          !Object.hasOwn(catalog, key) ||
          !(catalog[key].length ? catalog[key].includes(agent) : agent === '') ||
          decide(effective(p.plan, s.id), key, agent)
        )
          throw deny(400, 'Choose a restricted action and compatible agent.');
        body = { key, agent };
      }
      id = randomUUID();
      await run('INSERT INTO ea_requests(id,version,kind,author,reason,body) VALUES ($1,$2,$3,$4,$5,$6)', [
        id,
        p.version,
        a.action,
        s.id,
        reason,
        body,
      ]);
    } else if (a.action !== 'open') {
      const [r] = await run(
        "SELECT * FROM ea_requests WHERE id=$1 AND (version=$2 OR kind='lesson') AND ((state='pending' AND created>now()-interval '7 days') OR (kind='exception' AND state='approved' AND expires>now()) OR (kind='lesson' AND state='approved')) FOR UPDATE",
        [id, p.version],
      );
      if (!r || (a.action === 'revoke') !== (r.state === 'approved')) throw deny(409, 'Request expired or changed.');
      if (r.author === s.id && a.action !== 'revoke') throw deny(403, 'The requester cannot review their proposal.');
      if (a.action === 'revoke' && !actor.officer) throw deny(403, 'Security can revoke an exception.');
      if (['security', 'ea'].includes(a.action)) {
        const security = a.action === 'security';
        if (
          !(security ? actor.officer : actor.ea) ||
          r.ea_by === s.id ||
          r.security_by === s.id ||
          (security ? r.security_by : r.ea_by)
        )
          throw deny(403, 'Two separate reviewers are required.');
        await run(
          security
            ? 'UPDATE ea_requests SET security_by=$2,security_at=now() WHERE id=$1'
            : 'UPDATE ea_requests SET ea_by=$2,ea_at=now() WHERE id=$1',
          [id, s.id],
        );
        const other = security ? r.ea_by : r.security_by;
        if (other) {
          const [peer] = await run(
            "SELECT ea,officer FROM accounts WHERE id=$1 AND NOT disabled AND role<>'client' FOR SHARE",
            [other],
          );
          if (!peer || !(security ? peer.ea : peer.officer))
            throw deny(409, 'Previous reviewer no longer eligible. Reject and resubmit.');
        }
        if (other) {
          if (r.kind === 'plan') {
            checkMembers(r.body);
            await run('UPDATE ea_active SET version=version+1,plan=$1 WHERE singleton', [r.body]);
          }
          await run(
            "UPDATE ea_requests SET state='approved',reviewer=$2,decided=now(),expires=CASE WHEN kind='exception' THEN now()+interval '1 hour' END WHERE id=$1",
            [id, s.id],
          );
        }
      } else
        await run('UPDATE ea_requests SET state=$2,reviewer=$3,decided=now() WHERE id=$1', [
          id,
          a.action === 'reject' ? 'rejected' : 'revoked',
          s.id,
        ]);
    }
    await run('INSERT INTO audit(account,what,ok,detail) VALUES($1,$2,true,$3)', [
      s.id,
      'Policy ' + a.action,
      a.action === 'open' ? '' : id,
    ]);
    if (a.action === 'exception') return { id };
    if (!actor.ea && !actor.officer) return { owner, people };
    const [active] = await run('SELECT version,plan FROM ea_active WHERE singleton');
    const requests = await run(
      "SELECT r.*,a.name FROM ea_requests r JOIN accounts a ON a.id=r.author WHERE (version=$1 OR kind='lesson') AND (((state='pending' AND r.created>now()-interval '7 days') OR (kind='exception' AND state='approved' AND expires>now())) OR (kind='lesson' AND state='approved')) ORDER BY r.created LIMIT 100",
      [active.version],
    );
    return {
      ...active,
      people,
      requests,
      catalog,
      me: s.id,
      owner,
      ea: actor.ea,
      security: actor.officer,
      help: actor.officer ? guide(dir) : [],
    };
  });
}

// Load officer material only after the fresh role and authentication checks.
function guide(dir) {
  if (!dir) return [];
  try {
    const lessons = JSON.parse(readFileSync(join(dir, 'officer-course.json'), 'utf8'));
    return lessons
      .filter(
        (row) => typeof row?.[0] === 'string' && row[0].startsWith('Team policy / ') && typeof row[1] === 'string',
      )
      .slice(0, 30)
      .map((row) => row.slice(0, 2));
  } catch {
    return [];
  }
}
