// Review a specific work contract from a paired PC.
// Flow: hold an encrypted snapshot, step up for a decision, await the device receipt.
// Works with: link.mjs, routes.mjs, contract-review.js and contract_review.rs.
import { tx, q } from './db.mjs';
import { box } from './sealbox.mjs';
import { log } from './audit.mjs';
import { can } from './roles.mjs';
import { requireAllowed } from './policy.mjs';
import { refuseSecrets } from './guard.mjs';
let sealer;
// Separate the key from database backups.
export function start(config) {
  sealer = box(config.data, 'contracts.key');
}
// Never log a title, a requirement or an authenticator.
const fail = (status, message) => Object.assign(new Error(message), { status });
// Bind the snapshot to the paired PC and the exact local revision.
const binding = (device, id, revision) => JSON.stringify(['contract', device, id, revision]);
// Only the displayed fields may leave the project.
const limits = { mission: 150, contract: 13, title: 140, need: 600, scope: 600, done: 600, checks: 600, waits_on: 300 };
// Reject extra fields and credentials before storing anything.
function snapshot(work) {
  if (!work || Object.keys(work).length !== Object.keys(limits).length + Number(Object.hasOwn(work, 'head')))
    throw fail(400, 'Invalid contract.');
  const clean = {};
  for (const [key, n] of Object.entries(limits)) {
    const value = work[key];
    if (typeof value !== 'string' || [...value].length > n || /[\p{Cc}\p{Cf}]/u.test(value))
      throw fail(400, 'Invalid contract field.');
    refuseSecrets(value, 'Contract');
    clean[key] = value;
  }
  if (!/^c[0-9a-f]{12}$/.test(clean.contract) || !clean.title.trim() || !clean.need.trim() || !clean.mission.trim())
    throw fail(400, 'Incomplete contract.');
  if (Object.hasOwn(work, 'head')) {
    if (typeof work.head !== 'string' || !/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(work.head))
      throw fail(400, 'Invalid commit.');
    clean.head = work.head;
  }
  return JSON.stringify(clean);
}
// A lost response may be retried without changing the decision.
export async function pickup(d, { id, revision, work, receipt, result }) {
  if (![id, revision].every((v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)))
    throw fail(400, 'Invalid review.');
  const context = binding(d.id, id, revision);
  const plain = receipt ? null : snapshot(work);
  return tx(async (run) => {
    if (!receipt) await requireAllowed(run, d.account, 'remote-contract');
    const [device] = await run(
      "SELECT id FROM devices WHERE id=$1 AND account=$2 AND unlinked IS NULL AND pqkey IS NOT NULL AND info->>'pack' IS DISTINCT FROM 'true' FOR UPDATE",
      [d.id, d.account],
    );
    if (!device) throw fail(403, 'Pair a full PC first.');
    const [row] = await run('SELECT *,expires<=now() AS expired FROM contract_reviews WHERE id=$1 FOR UPDATE', [id]);
    if (!row) {
      if (receipt === 'stale') return { id, revision, state: 'stale' };
      if (receipt) throw fail(409, 'No pending review.');
      await run('INSERT INTO contract_reviews(id,device,revision,work) VALUES ($1,$2,$3,$4)', [
        id,
        d.id,
        revision,
        sealer.seal(context, plain),
      ]);
      return { id, revision, state: 'waiting' };
    }
    if (
      row.device !== d.id ||
      row.revision !== revision ||
      (!receipt && !row.expired && sealer.open(context, row.work) !== plain)
    )
      throw fail(409, 'Different contract or device.');
    let state = row.state;
    if (!receipt && state === 'approved' && row.report) await requireAllowed(run, d.account, 'remote-work');
    if (receipt === 'applied' && state === 'approved') state = 'applied';
    else if (row.expired && ['waiting', 'approved'].includes(state)) state = 'expired';
    else if (receipt === 'stale' && ['waiting', 'approved'].includes(state)) state = 'stale';
    else if (receipt && receipt !== state) throw fail(409, 'Unexpected receipt.');
    if (state !== row.state) {
      if (state === 'applied' && row.report && !['passed', 'failed', 'unconfirmed'].includes(result))
        throw fail(409, 'Missing precheck result.');
      await run('UPDATE contract_reviews SET state=$2,result=$3 WHERE id=$1', [
        id,
        state,
        state === 'applied' && row.report ? result : null,
      ]);
    }
    return { id, revision, state, report: state === 'approved' && row.report };
  });
}
// A manager may review only contracts on PCs paired to their own account.
export async function manage(s, a, ip) {
  if (!['owner', 'admin'].includes(s.role) || !can(s, 'missions_make')) throw fail(403, 'Mission management required.');
  if (a.action) {
    if (!['approve', 'approve-check', 'decline'].includes(a.action)) throw fail(400, 'Choose approve or decline.');
    await tx(async (run) => {
      const [row] = await run(
        "SELECT r.* FROM contract_reviews r JOIN devices d ON d.id=r.device WHERE d.account=$1 AND d.unlinked IS NULL AND d.pqkey IS NOT NULL AND r.id=$2 AND r.revision=$3 AND r.state='waiting' AND r.expires>now() FOR UPDATE",
        [s.id, a.id, a.revision],
      );
      if (!row || !sealer.open(binding(row.device, row.id, row.revision), row.work))
        throw fail(409, 'Refresh this request.');
      if (a.action !== 'decline') await requireAllowed(run, s.id, 'remote-contract');
      if (a.action === 'approve-check') await requireAllowed(run, s.id, 'remote-work');
      const report = a.action === 'approve-check';
      if (
        report &&
        (!a.head || JSON.parse(sealer.open(binding(row.device, row.id, row.revision), row.work)).head !== a.head)
      )
        throw fail(409, 'Precheck was not offered for this commit.');
      s.vault.stepUp(String(a.code || ''), 'web_contracts');
      await run('UPDATE contract_reviews SET state=$2, reviewer=$3, report=$4, decided=now() WHERE id=$1', [
        row.id,
        a.action === 'decline' ? 'declined' : 'approved',
        s.id,
        report,
      ]);
    });
    await log(s.id, 'Work contract ' + a.action, true, a.id, ip);
  }
  // Keep the decision record, remove the encrypted work description after the review period.
  await q("UPDATE contract_reviews SET work=''::bytea WHERE expires<=now() AND octet_length(work)>0");
  const rows = await q(
    "SELECT r.*, d.name, r.expires<=now() AS expired FROM contract_reviews r JOIN devices d ON d.id=r.device WHERE d.account=$1 AND d.unlinked IS NULL AND d.pqkey IS NOT NULL ORDER BY (r.state='waiting' AND r.expires>now()) DESC,r.expires DESC LIMIT 100",
    [s.id],
  );
  return rows.map(({ device, name, id, revision, state, work, report, result, expired, expires, decided }) => {
    if (expired && ['waiting', 'approved'].includes(state)) state = 'expired';
    return {
      name,
      id,
      revision,
      state,
      expires,
      decided,
      report,
      result,
      work: state === 'waiting' ? JSON.parse(sealer.open(binding(device, id, revision), work)) : null,
    };
  });
}
