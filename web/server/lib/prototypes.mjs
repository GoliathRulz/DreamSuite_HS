// Separate awareness records. No Mission, repository, staffing or production records are created.
// Flow: signed device summary, explicit request, architecture decision, management approval.
// Works with: db.mjs, link.mjs, routes.mjs and public/prototypes.js.
import { team } from './rhe.mjs';
import { tx, q } from './db.mjs';
import { can } from './roles.mjs';
import { log } from './audit.mjs';
import { refuseSecrets } from './guard.mjs';
const fail = (status, message) => Object.assign(new Error(message), { status });

// Keep free text short and reject common private contact and credential formats.
export function report(row) {
  if (
    !row ||
    typeof row !== 'object' ||
    Object.keys(row).sort().join() !== 'description,id,revision' ||
    typeof row.id !== 'string' ||
    !/^[a-f0-9]{64}$/.test(row.id) ||
    typeof row.revision !== 'string' ||
    !/^(?:[a-f0-9]{64})?$/.test(row.revision) ||
    typeof row.description !== 'string' ||
    row.description.length > 140 ||
    /[\p{C}@<>\\/]|https?:|\b(?:\d{1,3}\.){3}\d{1,3}\b/iu.test(row.description)
  )
    throw fail(400, 'Use a short public-safe prototype description.');
  refuseSecrets(row.description, 'Prototype description');
  return row;
}

// New revision or new description always restarts the decision chain.
export async function receive(device, raw) {
  if (!raw) return null;
  const r = report(raw);
  const [row] = await q(
    `INSERT INTO prototype_board(device,id,description,revision,state)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT(device,id) DO UPDATE SET
 description=EXCLUDED.description,revision=EXCLUDED.revision,state=EXCLUDED.state,
 architect=NULL,manager=NULL,updated=now()
 WHERE prototype_board.revision<>EXCLUDED.revision OR prototype_board.description<>EXCLUDED.description
 RETURNING id,state,revision`,
    [device, r.id, r.description, r.revision, r.revision ? 'requested' : 'testing'],
  );
  return row || (await q('SELECT id,state,revision FROM prototype_board WHERE device=$1 AND id=$2', [device, r.id]))[0];
}

// Reject out-of-order reviews even if the client displays an old button.
export function next(row, a, actor, solo = false) {
  if (!row?.revision || row.revision !== a.revision) throw fail(409, 'Refresh the request.');
  if (solo && a.action === 'architecture' && row.state === 'requested') return 'approved';
  if (a.action === 'architecture' && row.state === 'requested') return 'reviewed';
  if (a.action === 'approve' && row.state === 'reviewed' && row.architect && row.architect !== actor) return 'approved';
  if (a.action === 'decline' && ['requested', 'reviewed'].includes(row.state)) return 'declined';
  throw fail(409, 'A different manager must approve after architecture review.');
}

// Use management permissions and fresh two-factor codes on each decision.
export async function manage(s, a, ip) {
  if (!['owner', 'admin'].includes(s.role) || !can(s, 'missions_make')) throw fail(403, 'Mission management required.');
  if (a.action && a.action !== 'view') {
    await tx(async (run) => {
      const [r] = await run('SELECT * FROM prototype_board WHERE num=$1 FOR UPDATE', [a.num]);
      const state = next(r, a, s.id, s.role === 'owner' && !(await team(run)));
      s.vault.stepUp(String(a.code || ''), 'web_prototypes');
      await run(
        "UPDATE prototype_board SET state=$1,architect=CASE WHEN $1='reviewed' THEN $2 ELSE architect END, manager=CASE WHEN $1='approved' THEN $2 ELSE NULL END,updated=now() WHERE num=$3",
        [state, s.id, r.num],
      );
    });
    await log(s.id, 'Prototype ' + a.action, true, String(a.num).slice(0, 16), ip);
  }
  return q('SELECT num,description,state,revision,updated FROM prototype_board ORDER BY updated DESC LIMIT 200');
}
