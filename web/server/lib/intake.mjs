// Remote Mission requests originate only from signed, paired PCs.
// Flow: management enables intake, reviews one immutable request and authorizes one pickup.
// Works with: link.mjs, routes.mjs and the Admin Missions page.
import { requireAllowed } from './policy.mjs';
import { box } from './sealbox.mjs';
let sealer;
// Keep client details encrypted separately from the database, bound to this device and request.
export function start(config) {
  sealer = box(config.data, 'intake.key');
}
const binding = (device, id, agent) => JSON.stringify(['intake', device, id, agent]);
import { tx, q } from './db.mjs';
import { log } from './audit.mjs';
import { can } from './roles.mjs';
import { refuseSecrets } from './guard.mjs';
const fail = (status, message) => Object.assign(new Error(message), { status });
import { choices } from './hosting.mjs';
const limits = {
  name: 60,
  purpose: 300,
  kind: 60,
  devHost: 6,
  prodHost: 6,
  stage: 24,
  client: 100,
  customer: 100,
  uat: 150,
  requirements: 600,
  checks: 400,
  rules: 600,
  stack: 160,
};
// Never interpret client details or rule proposals as paths, HTML or commands.
export function validatePlan(p) {
  choices(p);
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw fail(400, 'Missing Mission plan.');
  for (const [key, v] of Object.entries(p)) {
    if (!Object.hasOwn(limits, key) || typeof v !== 'string' || v.length > limits[key] || /[\p{Cc}\p{Cf}]/u.test(v))
      throw fail(400, 'Invalid Mission detail.');
    refuseSecrets(v, 'Mission details');
  }
  if (
    !p.name?.trim() ||
    !p.kind?.trim() ||
    !p.purpose?.trim() ||
    !['internal prototype', 'internal project', 'customer project', 'undecided'].includes(p.stage)
  )
    throw fail(400, 'Supply the Mission name, purpose, starter and audience.');
  return p;
}
// The same lock orders disabling intake, human approval and the single signed collection.
export async function pickup(d, v) {
  const plan = validatePlan(v.plan);
  if (
    typeof v.id !== 'string' ||
    !/^[a-f0-9]{64}$/.test(v.id) ||
    typeof v.agent !== 'string' ||
    !/^[a-z0-9._ -]{1,40}$/i.test(v.agent)
  )
    throw fail(400, 'Invalid Mission request.');
  return tx(async (run) => {
    await requireAllowed(run, d.account, 'remote-intake');
    const [policy] = await run('SELECT enabled FROM intake_policy WHERE singleton FOR UPDATE');
    if (!policy.enabled) return { state: 'disabled' };
    const [device] = await run(
      "SELECT id FROM devices WHERE id=$1 AND account=$2 AND unlinked IS NULL AND pqkey IS NOT NULL AND info->>'pack' IS DISTINCT FROM 'true' FOR UPDATE",
      [d.id, d.account],
    );
    if (!device) throw fail(403, 'A paired PC with both signing keys is required.');
    await run("UPDATE intake_requests SET state='expired' WHERE state IN ('waiting','approved') AND expires<=now()");
    const inserted = await run(
      "INSERT INTO intake_requests(id,device,agent,plan) SELECT $1,$2,$3,$4 WHERE NOT EXISTS (SELECT 1 FROM intake_requests WHERE device=$2 AND state IN ('waiting','approved')) ON CONFLICT DO NOTHING RETURNING id",
      [v.id, d.id, v.agent, sealer.seal(binding(d.id, v.id, v.agent), JSON.stringify(plan))],
    );
    if (inserted.length) {
      const managers = await run("SELECT id,role FROM accounts WHERE role IN ('owner','admin') AND NOT disabled");
      for (const manager of managers)
        if (can(manager, 'missions_make'))
          await run(
            "INSERT INTO bells(account,kind,words,link) VALUES($1,'mission','A linked PC requests a new Mission. Review in Missions within five minutes.','/web/missions.html#intake-panel')",
            [manager.id],
          );
    }
    const [row] = await run(
      'SELECT state,plan FROM intake_requests WHERE id=$1 AND device=$2 AND agent=$3 FOR UPDATE',
      [v.id, d.id, v.agent],
    );
    if (!row || sealer.open(binding(d.id, v.id, v.agent), row.plan) !== JSON.stringify(plan))
      throw fail(409, 'Another request is pending or details changed.');
    if (row.state !== 'approved') return { state: row.state };
    const used = await run(
      "UPDATE intake_requests SET state='collected' WHERE id=$1 AND expires>clock_timestamp() RETURNING id",
      [v.id],
    );
    return { state: used.length ? 'authorized' : 'expired', id: v.id };
  });
}
// Linked clients cache this setting for offline use. An unset policy allows 21 live projects.
export async function missionLimit(run = q) {
  const [setting] = await run("SELECT value FROM admin_settings WHERE key='mission_limit'");
  return setting?.value ?? 21;
}
// Only a manager with Mission creation rights may see or decide these requests.
export async function manage(s, a, ip) {
  if (!['owner', 'admin'].includes(s.role) || !can(s, 'missions_make')) throw fail(403, 'Mission management required.');
  const action = a.action || 'view';
  if (action === 'count') {
    const [count] = await q(
      "SELECT count(*)::int AS waiting FROM intake_requests r JOIN devices d ON d.id=r.device WHERE r.state='waiting' AND r.expires>now() AND d.unlinked IS NULL",
    );
    return count;
  }
  if (action !== 'view') {
    await tx(async (run) => {
      const [p] = await run('SELECT enabled FROM intake_policy WHERE singleton FOR UPDATE');
      if (action === 'capacity') {
        if (!Number.isInteger(a.limit) || a.limit < 1 || a.limit > 1637)
          throw fail(400, 'Choose 1 to 1637 active Missions.');
        if (a.expected !== (await missionLimit(run))) throw fail(409, 'Refresh the current Mission limit.');
        s.vault.stepUp(String(a.code || ''), 'web_intake');
        await run(
          "INSERT INTO admin_settings(key,value,set_by) VALUES ('mission_limit',to_jsonb($1::int),$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value,set_by=excluded.set_by,set_at=now()",
          [a.limit, s.id],
        );
      } else if (['enable', 'disable'].includes(action)) {
        if (typeof a.expected !== 'boolean' || p.enabled !== a.expected) throw fail(409, 'Refresh the current policy.');
        s.vault.stepUp(String(a.code || ''), 'web_intake');
        await run('UPDATE intake_policy SET enabled=$1 WHERE singleton', [action === 'enable']);
        if (action === 'disable')
          await run("UPDATE intake_requests SET state='cancelled' WHERE state IN ('waiting','approved')");
      } else {
        if (!['approve', 'reject', 'reviewed'].includes(action)) throw fail(400, 'Unknown review action.');
        const follow = action === 'reviewed';
        if (!follow && !p.enabled) throw fail(409, 'Remote creation is disabled.');
        const [r] = await run(
          "SELECT r.*,d.account FROM intake_requests r JOIN devices d ON d.id=r.device WHERE r.id=$1 AND d.unlinked IS NULL AND (( $2 AND r.state='collected' AND r.follow_up) OR (NOT $2 AND r.state='waiting' AND r.expires>now())) FOR UPDATE",
          [a.id, follow],
        );
        if (!r) throw fail(409, 'Request unavailable or expired.');
        if (action === 'approve') await requireAllowed(run, r.account, 'remote-intake');
        s.vault.stepUp(String(a.code || ''), 'web_intake');
        if (follow) await run('UPDATE intake_requests SET follow_up=false WHERE id=$1', [a.id]);
        else
          await run('UPDATE intake_requests SET state=$1,reviewer=$2 WHERE id=$3', [
            action === 'approve' ? 'approved' : 'rejected',
            s.id,
            a.id,
          ]);
      }
    });
    await log(
      s.id,
      'Mission intake ' + action,
      true,
      action === 'capacity' ? String(a.expected) + ' to ' + String(a.limit) : String(a.id || '').slice(0, 64),
      ip,
    );
  }
  const [policy] = await q('SELECT enabled FROM intake_policy WHERE singleton');
  const requests = await q(
    "SELECT r.id,r.agent,r.plan,r.state,r.expires,r.device,d.name FROM intake_requests r JOIN devices d ON d.id=r.device WHERE d.unlinked IS NULL AND ((r.state='waiting' AND r.expires>now()) OR (r.state='collected' AND r.follow_up)) ORDER BY (r.state='waiting') DESC,r.expires DESC LIMIT 100",
  );
  return {
    ...policy,
    missionLimit: await missionLimit(),
    requests: requests.map((r) => {
      const plain = sealer.open(binding(r.device, r.id, r.agent), r.plan);
      if (!plain) throw fail(409, 'Cannot verify the request. Check the Admin data key.');
      return { ...r, plan: JSON.parse(plain) };
    }),
  };
}
