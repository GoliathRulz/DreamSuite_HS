// Account containment and paired device guidance receipts.
// Flow: confirm identity, withdraw pending access and record totals.
// Works with: routes.mjs, auth.mjs, rhe.mjs and phone.js.
import { q, tx } from './db.mjs';
import { need } from './roles.mjs';
import * as rhe from './rhe.mjs';

// Cancel pending requests without claiming to stop running work.
export async function contain(s, a) {
  if (s.role === 'client' || a.confirm !== true)
    throw Object.assign(Error('Confirm the recovery steps first.'), { status: 403 });
  s.vault.stepUp(String(a.code || ''), 'web_lost_phone');
  return tx(async (run) => {
    const own = 'device IN (SELECT id FROM devices WHERE account=$1)';
    const count = async (sql) => (await run(sql, [s.id])).length;
    const phones = await count('DELETE FROM phone_subscriptions WHERE account=$1 RETURNING id');
    const pairs = await count(
      'UPDATE pairings SET used=now() WHERE made_by=$1 AND used IS NULL AND expires>now() RETURNING made_by',
    );
    const orders = await count(
      `UPDATE remote_work SET state='off',changed=now() WHERE (${own} OR reviewer=$1) AND state IN ('ready','approved') RETURNING id`,
    );
    const jobs = await count(
      `UPDATE jobs SET state='cancelled',ended=now() WHERE (${own} OR made_by=$1) AND state IN ('waiting','approved') RETURNING id`,
    );
    const intake = await count(
      `UPDATE intake_requests SET state='cancelled',expires=now() WHERE (${own} OR reviewer=$1) AND state IN ('waiting','approved') RETURNING id`,
    );
    const contracts = await count(
      `UPDATE contract_reviews SET state='expired',expires=now() WHERE (${own} OR reviewer=$1) AND state IN ('waiting','approved') RETURNING id`,
    );
    const claimed = await count(
      `SELECT id FROM remote_work WHERE (${own} OR reviewer=$1) AND state='claimed' UNION ALL SELECT id::text FROM jobs WHERE (${own} OR made_by=$1) AND state='sent'`,
    );
    const totals = { phones, pairs, orders, jobs, intake, contracts, claimed };
    await run("INSERT INTO audit(account,what,ok,detail) VALUES($1,'Lost phone response',true,$2)", [
      s.id,
      JSON.stringify(totals),
    ]);
    return totals;
  });
}

// Report expected lesson identifiers without exposing any lesson text.
export function receipt(packet, digest, online) {
  const state = !online
    ? 'offline'
    : !packet
      ? digest
        ? 'pending'
        : 'empty'
      : packet.digest === digest
        ? 'confirmed'
        : 'pending';
  const lessons = (JSON.parse(packet?.body || '{}').layers || [])
    .filter((r) => r.rule.startsWith('CREW-'))
    .map((r) => ({ role: r.rule.split('-')[1], rule: r.rule, revision: r.version }));
  return { state, lessons };
}

// Compare the caller's own device with its current signed snapshot.
export async function lessonStatus(s, { device }) {
  need(s, 'devices_own');
  const [row] = await q(
    "SELECT info,seen,seen>now()-interval '90 seconds' AS fresh FROM devices WHERE id=$1 AND account=$2 AND unlinked IS NULL",
    [device, s.id],
  );
  if (!row) throw Object.assign(Error('Device unavailable.'), { status: 404 });
  return { ...receipt(await rhe.snapshot(device, row.info?.mission), row.info?.digest, row.fresh), seen: row.seen };
}
