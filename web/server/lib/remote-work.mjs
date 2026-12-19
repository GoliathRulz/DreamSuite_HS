// One keyless check offered by a paired PC and explicitly approved in Admin.
// Flow: signed offer, scoped heartbeat, fresh 2FA, atomic claim and bounded outcome.
// Works with: devices.js, security-officer.mjs, link.mjs and contract_review.rs.
import { requireAllowed } from './policy.mjs';
import { createHash } from 'node:crypto';
import { box } from './sealbox.mjs';
let sealer;
// Keep private work labels encrypted at rest.
export function start(config) {
  sealer = box(config.data, 'remote-work.key');
}
import { q, tx } from './db.mjs';
import { log } from './audit.mjs';
import { can } from './roles.mjs';
import { refuseSecrets } from './guard.mjs';
const refused = () => Object.assign(Error('Remote order unavailable. Refresh Devices.'), { status: 409 });
const digest = (value) => createHash('sha256').update(value).digest('hex');
const valid = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
// Missing or stale contact cannot start new work.
export function claimable(row, v, now = Date.now()) {
  return (
    row.state === 'approved' &&
    new Date(row.expires).getTime() > now &&
    new Date(row.seen).getTime() > now - 120000 &&
    ['device', 'id', 'revision', 'head'].every((key) => row[key] === v[key])
  );
}
// A new offer requires the device signing key. Replaying an old registration cannot renew it.
export async function register(d, v) {
  if (
    ![v.id, v.revision, v.proof].every(valid) ||
    typeof v.head !== 'string' ||
    !/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(v.head)
  )
    throw refused();
  for (const field of [v.mission, v.title]) {
    if (typeof field !== 'string' || !field.trim() || field.length > 150 || /[\p{Cc}\p{Cf}]/u.test(field))
      throw refused();
    refuseSecrets(field, 'Remote work');
  }
  const inserted = await tx(async (run) => {
    await requireAllowed(run, d.account, 'remote-work');
    const [device] = await run(
      "SELECT id FROM devices WHERE id=$1 AND account=$2 AND unlinked IS NULL AND pqkey IS NOT NULL AND info->>'pack' IS DISTINCT FROM 'true' FOR UPDATE",
      [d.id, d.account],
    );
    if (!device) throw refused();
    const [existing] = await run(
      "SELECT id FROM remote_work WHERE device=$1 AND state IN ('ready','approved','claimed') AND expires>now()",
      [d.id],
    );
    if (existing) throw refused();
    return run(
      'INSERT INTO remote_work(id,device,revision,proof,head,labels) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id',
      [v.id, d.id, v.revision, v.proof, v.head, sealer.seal(v.id, JSON.stringify([v.mission, v.title]))],
    );
  });
  if (!inserted.length) throw refused();
  await log(d.account, 'Remote work prepared', true, v.id);
  return { id: v.id };
}
// A device ticket is unable to create an offer, authorize an order or access the vault.
export async function contact(v) {
  if (!valid(v.token) || !valid(v.id) || !['poll', 'claim', 'passed', 'failed', 'stale'].includes(v.action))
    throw refused();
  return tx(async (run) => {
    const [r] = await run(
      `SELECT w.*,d.account FROM remote_work w JOIN devices d ON d.id=w.device JOIN accounts a ON a.id=d.account
 WHERE w.id=$1 AND w.proof=$2 AND w.expires>now() AND d.unlinked IS NULL AND d.pqkey IS NOT NULL
 AND NOT a.disabled AND a.role IN ('owner','admin') FOR UPDATE OF w,d`,
      [v.id, digest(v.token)],
    );
    if (!r || r.device !== v.device || r.revision !== v.revision || r.head !== v.head) throw refused();
    let state = r.state;
    if (v.action === 'claim') {
      await requireAllowed(run, r.account, 'remote-work');
      if (!claimable(r, v)) throw refused();
      state = 'claimed';
    } else if (v.action === 'stale' && ['ready', 'approved'].includes(state)) state = 'stale';
    else if (['passed', 'failed'].includes(v.action) && state === 'claimed') state = v.action;
    else if (v.action !== 'poll') throw refused();
    await run(
      'UPDATE remote_work SET seen=now(),state=$2,changed=CASE WHEN state=$2 THEN changed ELSE now() END WHERE id=$1',
      [r.id, state],
    );
    return { id: r.id, state };
  });
}
// Read only safe device metadata. The officer view needs a separate step-up and cannot be exported here.
export async function inventory(run = q, account = null) {
  const rows = await run(
    `SELECT DISTINCT ON(d.id) d.id AS device,d.name,r.id,r.head,r.revision,r.seen,r.decided,r.changed,r.expires,
 CASE WHEN r.state IN ('ready','approved') AND r.expires<=now() THEN 'expired' ELSE COALESCE(r.state,'off') END AS state,
 r.seen>now()-interval '2 minutes' AS fresh, a.name AS approver,
 CASE WHEN r.expires>now() THEN r.labels END AS labels
 FROM devices d LEFT JOIN remote_work r ON r.device=d.id LEFT JOIN accounts a ON a.id=r.reviewer
 WHERE d.unlinked IS NULL AND ($1::text IS NULL OR d.account=$1)
 ORDER BY d.id,r.created DESC LIMIT 500`,
    [account],
  );
  return rows.map(({ labels, approver, ...r }) => {
    const [mission, title] = labels ? JSON.parse(sealer.open(r.id, labels)) : [];
    return { ...r, mission, title, approver: account ? undefined : approver };
  });
}
// Each action is bound to the device, offer, contract revision and commit shown on screen.
export async function decide(s, v, ip) {
  if (!['owner', 'admin'].includes(s.role) || !can(s, 'missions_make') || !['authorize', 'off'].includes(v.action))
    throw refused();
  await tx(async (run) => {
    const [r] = await run(
      `SELECT w.* FROM remote_work w JOIN devices d ON d.id=w.device WHERE w.id=$1 AND d.id=$2 AND d.account=$3
 AND d.unlinked IS NULL AND d.pqkey IS NOT NULL AND w.expires>now() AND w.state IN ('ready','approved') FOR UPDATE`,
      [v.id, v.device, s.id],
    );
    if (!r || v.revision !== r.revision || v.head !== r.head) throw refused();
    if (v.action === 'authorize' && (r.state !== 'ready' || !claimable({ ...r, state: 'approved' }, v)))
      throw refused();
    if (v.action === 'authorize') await requireAllowed(run, s.id, 'remote-work');
    s.vault.stepUp(String(v.code || ''), 'web_remote_work');
    if (v.action === 'off') await run("UPDATE remote_work SET state='off',changed=now() WHERE id=$1", [r.id]);
    else
      await run(
        "UPDATE remote_work SET state='approved',reviewer=$2,decided=now(),changed=now(),expires=LEAST(expires,now()+interval '15 minutes') WHERE id=$1",
        [r.id, s.id],
      );
  });
  await log(s.id, 'Remote work ' + v.action, true, v.id, ip);
}
