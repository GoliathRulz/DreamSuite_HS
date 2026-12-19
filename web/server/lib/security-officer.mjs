// Explicit designation for incident investigation, separate from management roles.
// Flow: owner assigns, officer verifies again, searches bounded records and confirms any disclosure.
// Works with: routes.mjs, db.mjs, toolsets.mjs and web/public/officer.js.
import { inventory as remoteInventory } from './remote-work.mjs';
import { createHash } from 'node:crypto';
import { team } from './rhe.mjs';
import { q, tx } from './db.mjs';
import path from 'node:path';
import { readFileSync } from 'node:fs';
const catalog = JSON.parse(readFileSync(new URL('./toolsets.json', import.meta.url), 'utf8'));
const fail = (status, message) => Object.assign(new Error(message), { status });
const names = [...catalog.map((t) => t.id), 'Gemini CLI'];
// Correlate a random device key without exposing its local name or actual identifier.
export function alias(device) {
  return createHash('sha256')
    .update('device-ref/' + device)
    .digest('hex')
    .slice(0, 12);
}
// Restrict logs and exports to explicit structured evidence. No arbitrary audit detail.
export function project(row) {
  return {
    at: new Date(row.at).toISOString(),
    owner: row.owner,
    actor: row.actor || null,
    deviceRef: alias(row.device),
    event: row.event,
    package: row.package,
    version: row.version,
  };
}
// An incident report is never a full database dump.
export function scope(a) {
  const user = String(a.user || '');
  const pkg = String(a.package || '');
  if (
    ![1, 7, 30, 90].includes(a.days) ||
    (user && !/^[a-z0-9][a-z0-9._-]{0,31}$/.test(user)) ||
    (pkg && !names.includes(pkg))
  )
    throw fail(400, 'Pick a time period and use an exact username or package.');
  if (a.action === 'export' && (a.ack !== true || (!user && !pkg)))
    throw fail(400, 'Choose a username or package and acknowledge the restricted export warning.');
  return { user, pkg, days: a.days };
}
// Record changes inside the same database transaction as the reported event.
export async function record(run, device, event, packages, actor = null) {
  if (!packages.length) return;
  await run(
    `INSERT INTO package_history(device,owner,actor,event,package,version)
 SELECT d.id,a.name,issuer.name,$2,p.id,p.version FROM devices d JOIN accounts a ON a.id=d.account
 LEFT JOIN accounts issuer ON issuer.id=$3 CROSS JOIN jsonb_to_recordset($4::jsonb) AS p(id text,version text)
 WHERE d.id=$1`,
    [device, event, actor, JSON.stringify(packages)],
  );
}
// Recheck live designation on every request, including export.
export async function officer(id) {
  const [row] = await q("SELECT officer FROM accounts WHERE id=$1 AND NOT disabled AND role<>'client'", [id]);
  return row?.officer === true;
}
// Commit access history with the decision or report query, never save the report itself.
async function trace(run, id, event, detail) {
  await run("INSERT INTO audit(account,what,ok,detail,ip) VALUES ($1,$2,true,$3,'')", [id, event, detail]);
}
// Granting this responsibility does not grant any cloud provider access.
export async function invoke(s, a, dir) {
  const owner = s.role === 'owner';
  const solo = owner && !(await team());
  if (!a.action) return { owner: owner && !solo, officer: solo || (await officer(s.id)), packages: names };
  if (a.action === 'directory' || a.action === 'designate') {
    if (!owner || solo) throw fail(403, 'Only the Owner can designate security personnel.');
    if (a.action === 'directory') s.vault.stepUp(String(a.code || ''), 'web_officer_directory');
    if (a.action === 'designate') {
      if (typeof a.grant !== 'boolean') throw fail(400, 'Choose grant or revoke.');
      await tx(async (run) => {
        const [target] = await run(
          "SELECT id,name,officer FROM accounts WHERE id=$1 AND NOT disabled AND role<>'client' FOR UPDATE",
          [a.id],
        );
        if (!target || target.officer === a.grant) throw fail(409, 'Refresh the account list.');
        s.vault.stepUp(String(a.code || ''), 'web_security_officer');
        await run('UPDATE accounts SET officer=$2 WHERE id=$1', [target.id, a.grant]);
        if (!a.grant)
          await run(
            "UPDATE ea_requests SET security_by=NULL,security_at=NULL WHERE security_by=$1 AND state='pending'",
            [target.id],
          );
        await trace(run, s.id, a.grant ? 'security officer granted' : 'security officer revoked', target.name);
      });
    }
    return {
      accounts: await q("SELECT id,name,officer FROM accounts WHERE NOT disabled AND role<>'client' ORDER BY name"),
    };
  }
  if (a.action === 'course') {
    return tx(async (run) => {
      const [caller] = await run(
        "SELECT officer FROM accounts WHERE id=$1 AND NOT disabled AND role<>'client' FOR SHARE",
        [s.id],
      );
      if (!caller || (!caller.officer && (!owner || (await team(run)))))
        throw fail(403, 'Security Officer training requires current designation.');
      s.vault.stepUp(String(a.code || ''), 'web_officer_course');
      let course;
      try {
        const file = path.join(dir, 'officer-course.json');
        course = JSON.parse(readFileSync(file, 'utf8'));
        if (
          !Array.isArray(course) ||
          course.length < 1 ||
          course.length > 30 ||
          course.some(
            (row) =>
              !Array.isArray(row) || row.length !== 6 || !Array.isArray(row[3]) || typeof row[3][row[4]] !== 'string',
          )
        )
          throw new Error();
      } catch {
        throw fail(503, 'Private training is not provisioned on this Admin.');
      }
      await trace(run, s.id, 'officer training opened', 'Private course');
      return { course };
    });
  }
  if (!['view', 'export'].includes(a.action)) throw fail(400, 'Choose view or export.');
  return tx(async (run) => {
    const [caller] = await run(
      "SELECT officer FROM accounts WHERE id=$1 AND NOT disabled AND role<>'client' FOR SHARE",
      [s.id],
    );
    if (!caller || (!caller.officer && (!owner || (await team(run))))) throw fail(403, 'Named Security Officers only.');
    const { days, user, pkg } = scope(a);
    s.vault.stepUp(String(a.code || ''), 'web_officer_' + a.action);
    const rows = await run(
      `SELECT at,owner,actor,device,event,package,version FROM package_history
 WHERE at>=now()-$1::integer * interval '1 day' AND ($2='' OR owner=$2 OR actor=$2)
 AND ($3='' OR package=$3) ORDER BY at DESC,id DESC LIMIT 501`,
      [days, user, pkg],
    );
    if (a.action === 'export' && rows.length > 500) throw fail(409, 'Narrow this search to 500 records or fewer.');
    await trace(
      run,
      s.id,
      'officer package ' + a.action,
      [days + ' days', user || 'all users', pkg || 'all packages', Math.min(500, rows.length) + ' records'].join(' / '),
    );
    return {
      remote: a.action === 'view' && !pkg && !user ? await remoteInventory(run) : undefined,
      rows: rows.slice(0, 500).map(project),
      more: rows.length > 500,
    };
  });
}
