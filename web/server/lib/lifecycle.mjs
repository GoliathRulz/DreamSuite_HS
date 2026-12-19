// Inactivity policy for paired computers, including unattended runners.
// Flow: enforce on signed calls, sweep dormant links, allow authenticated renewal.
// Works with: policy.mjs, link.mjs, db.mjs and devices.js.
import { q, tx } from './db.mjs';
import { need } from './roles.mjs';
import { requireAllowed } from './policy.mjs';
const last = 'greatest(coalesce(seen,created),renewed)';
export const activeLink = `paused IS NULL AND NOT EXISTS (SELECT 1 FROM ea_active WHERE singleton AND ${last}<=now()-make_interval(days=>(plan->'idle'->>'pause')::int))`;

// Show the next deadline without treating renewal as an online heartbeat.
export function status(row, idle) {
  if (!idle && !row.paused) return null;
  const since = Math.max(+new Date(row.seen || row.created), +new Date(row.renewed || 0));
  const days = idle ? (row.paused ? idle.archive : idle.pause) : null;
  return { paused: !!row.paused, due: days ? new Date(since + days * 86400000).toISOString() : null };
}

// Keep history and withdraw outstanding orders on both transitions.
export async function sweep() {
  return tx(async (run) => {
    const [p] = await run('SELECT plan FROM ea_active WHERE singleton FOR SHARE');
    const idle = p.plan.idle;
    if (!idle) return;
    await run(
      `WITH upcoming AS (SELECT id, ${last}+make_interval(days=>CASE WHEN paused IS NULL THEN $1::int ELSE $2::int END) AS due FROM devices WHERE unlinked IS NULL AND ${last}<now()-interval '6 days'),
warn AS (UPDATE devices d SET idle_warning=u.due FROM upcoming u WHERE d.id=u.id AND u.due>now() AND u.due<=now()+interval '7 days' AND d.idle_warning IS DISTINCT FROM u.due RETURNING d.account,d.name,d.paused)
INSERT INTO bells(account,kind,words,link) SELECT account,'devices',name||CASE WHEN paused IS NULL THEN ' will pause within 7 days. Sync it to keep it active.' ELSE ' will be archived within 7 days. Renew with Admin 2FA to keep it linked.' END,'/web/devices.html' FROM warn`,
      [idle.pause, idle.archive],
    );
    const rows = await run(
      `UPDATE devices SET archived_idle=(${last}<=now()-make_interval(days=>$2)),paused=coalesce(paused,now()),unlinked=CASE WHEN ${last}<=now()-make_interval(days=>$2) THEN now() END,away_until=NULL,away_hash=NULL
WHERE unlinked IS NULL AND ((paused IS NULL AND ${last}<=now()-make_interval(days=>$1)) OR ${last}<=now()-make_interval(days=>$2)) RETURNING id,account,unlinked`,
      [idle.pause, idle.archive],
    );
    if (!rows.length) return;
    const ids = [rows.map((r) => r.id)];
    await run(
      "UPDATE jobs SET state='cancelled',ended=now() WHERE device=ANY($1) AND state IN ('waiting','approved')",
      ids,
    );
    await run(
      "UPDATE remote_work SET state='off',changed=now() WHERE device=ANY($1) AND state IN ('ready','approved')",
      ids,
    );
    await run(
      "UPDATE intake_requests SET state='cancelled',expires=now() WHERE device=ANY($1) AND state IN ('waiting','approved')",
      ids,
    );
    await run(
      "UPDATE contract_reviews SET state='expired',expires=now() WHERE device=ANY($1) AND state IN ('waiting','approved')",
      ids,
    );
    for (const r of rows) {
      await run("INSERT INTO bells(account,kind,words,link) VALUES($1,'devices',$2,'/web/devices.html')", [
        r.account,
        r.unlinked
          ? 'Inactive computer archived. Pair again with a new code.'
          : 'Inactive computer paused. Renew with Admin 2FA.',
      ]);
      await run('INSERT INTO audit(account,what,ok,detail) VALUES($1,$2,true,$3)', [
        r.account,
        r.unlinked ? 'Inactive device archived' : 'Inactive device paused',
        r.id,
      ]);
    }
  });
}

// Renew only a paused link before the absolute archive deadline.
export async function renew(s, { device, code }) {
  need(s, 'devices_own');
  s.vault.stepUp(String(code || ''), 'web_device_renew');
  await tx(async (run) => {
    await requireAllowed(run, s.id, 'pairing');
    const rows = await run(
      `UPDATE devices SET paused=NULL,renewed=now() FROM ea_active WHERE singleton AND id=$1 AND account=$2 AND paused IS NOT NULL AND unlinked IS NULL AND (NOT (plan ? 'idle') OR ${last}>now()-make_interval(days=>(plan->'idle'->>'archive')::int)) RETURNING id`,
      [device, s.id],
    );
    if (!rows.length)
      throw Object.assign(Error('Renewal unavailable. Check Devices or pair again with a new code.'), { status: 409 });
    await run("INSERT INTO audit(account,what,ok,detail) VALUES($1,'Inactive device renewed',true,$2)", [s.id, device]);
  });
}

// Read only the approved inactivity deadlines for device cards.
export async function settings() {
  return (await q('SELECT plan FROM ea_active WHERE singleton'))[0].plan.idle;
}
