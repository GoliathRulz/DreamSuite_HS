// Enterprise tool inventory and one-time dispatch of reviewed Windows packages.
// Flow: read the fixed catalog, authenticate a device-specific plan and await signed receipts.
// Works with: toolsets.json, link.mjs, routes.mjs and web/public/tools.js.
import { record } from './security-officer.mjs';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tx, q } from './db.mjs';
import { log } from './audit.mjs';
import { can } from './roles.mjs';
export const catalog = JSON.parse(readFileSync(new URL('./toolsets.json', import.meta.url), 'utf8'));
const fail = (status, message) => Object.assign(new Error(message), { status });
// The catalog version forms part of the authorized action.
export function selection(ids) {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > catalog.length ||
    new Set(ids).size !== ids.length ||
    !ids.every((id) => catalog.some((t) => t.id + '@' + t.version === id))
  )
    throw fail(400, 'Choose current packages from this catalog.');
  return ids;
}
// Store only version evidence. Never accept installer output or local paths.
export function results(rows) {
  if (!Array.isArray(rows)) return [];
  return catalog.flatMap((t) => {
    const r = rows.find((x) => x?.id === t.id);
    if (!r) return [];
    const version =
      typeof r.version === 'string' && /^[0-9]+(?:\.[0-9]+){1,4}$/.test(r.version) && r.version.length < 32
        ? r.version
        : '';
    let state = ['missing', 'unknown', 'failed', 'blocked', 'different', 'verified', 'installed'].includes(r.state)
      ? r.state
      : 'unknown';
    if (['verified', 'installed'].includes(state) && version !== t.version) state = 'different';
    return [{ id: t.id, state, version }];
  });
}
// Keep a missing receipt distinct from a request that was never claimed.
export function planState(job, now = Date.now()) {
  if (job.until <= now) {
    if (job.state === 'started') return 'unconfirmed';
    if (job.state === 'queued') return 'expired';
  }
  return job.state;
}
// Treat legacy package metadata as untrusted and never include it in a plan.
export function legacyVersion(value) {
  return typeof value === 'string' && value.length < 32 && /^\d+\.\d+\.\d+$/.test(value) ? value : '';
}
// A paired PC opts in locally. A new consent generation invalidates old requests.
export async function exchange(d, v, version) {
  return tx(async (run) => {
    const [row] = await run(
      'SELECT info,tooling FROM devices WHERE id=$1 AND account=$2 AND unlinked IS NULL AND pqkey IS NOT NULL FOR UPDATE',
      [d.id, d.account],
    );
    if (!row || row.info?.pack || row.info?.app !== version)
      throw fail(403, 'Only a current paired PC may collect tooling.');
    const token = typeof v.consent === 'string' && /^[a-f0-9]{32}$/.test(v.consent) ? v.consent : '';
    const data = row.tooling?.consent === token && token ? row.tooling : {};
    data.consent = token;
    if (token) {
      data.contact = Date.now();
      if (v.report) {
        const rows = results(v.report.rows);
        if (rows.length !== catalog.length) throw fail(400, 'Incomplete inventory.');
        if (v.report.job && v.report.job !== data.job?.id) throw fail(409, 'Report does not match a tool plan.');
        const changed = rows.filter((r) => r.version !== (data.rows?.find((x) => x.id === r.id)?.version || ''));
        if (legacyVersion(v.report.gemini) !== (data.gemini || ''))
          changed.push({ id: 'Gemini CLI', version: legacyVersion(v.report.gemini) });
        await record(run, d.id, 'observed', changed);
        data.rows = rows;
        data.gemini = legacyVersion(v.report.gemini);
        data.checked = Date.now();
        if (v.report.job && data.job?.state === 'started') {
          data.job.state = data.job.ids.every((key) =>
            rows.some((x) => key === x.id + '@' + x.version && x.state === 'verified'),
          )
            ? 'verified'
            : 'review';
          for (const r of rows.filter((r) => data.job.ids.some((k) => k.startsWith(r.id + '@')))) {
            await record(run, d.id, 'receipt ' + r.state, [r], data.job.actor);
          }
        }
      }
    }
    const j = data.job;
    let job = null;
    if (j?.state === 'queued') {
      if (j.until <= Date.now() || j.app !== version) j.state = 'expired';
      else if (v.ready === true) {
        j.state = 'started';
        await record(
          run,
          d.id,
          'collected',
          j.ids.map((k) => {
            const [id, version] = k.split('@');
            return { id, version };
          }),
          j.actor,
        );
        job = { id: j.id, ids: selection(j.ids) };
      }
    }
    await run('UPDATE devices SET tooling=$2 WHERE id=$1', [d.id, data]);
    return { job };
  });
}
// Gate the fleet view and all changes with the existing device management permission.
export async function manage(s, a, ip, version) {
  if (!['owner', 'admin'].includes(s.role) || !can(s, 'devices_all'))
    throw fail(403, 'Device administration required.');
  if (a.action) {
    if (!['queue', 'cancel'].includes(a.action)) throw fail(400, 'Choose install or cancel.');
    await tx(async (run) => {
      const [d] = await run(
        'SELECT d.info,d.tooling FROM devices d JOIN accounts a ON a.id=d.account WHERE d.id=$1 AND d.unlinked IS NULL AND NOT a.disabled FOR UPDATE OF d',
        [a.device],
      );
      const t = d?.tooling;
      if (!t?.consent) throw fail(409, 'Confirm PC consent.');
      if (
        a.action === 'queue' &&
        (d.info?.pack || d.info?.app !== version || !t.contact || Date.now() - t.contact > 90000)
      )
        throw fail(409, 'Refresh the linked PC and confirm its consent.');
      if (a.action === 'queue') {
        if (
          (t.job?.state === 'queued' && t.job.until > Date.now()) ||
          (t.job?.state === 'started' && t.job.until > Date.now())
        )
          throw fail(409, 'A tool plan is already waiting or running.');
        t.job = {
          id: randomBytes(16).toString('hex'),
          ids: selection(a.ids),
          actor: s.id,
          state: 'queued',
          until: Date.now() + 900000,
          app: version,
        };
      } else {
        if (t.job?.state !== 'queued' || t.job.id !== a.job) throw fail(409, 'Only waiting requests can be cancelled.');
        t.job.state = 'cancelled';
      }
      s.vault.stepUp(String(a.code || ''), 'web_toolsets');
      await record(
        run,
        a.device,
        t.job.state,
        t.job.ids.map((k) => {
          const [id, version] = k.split('@');
          return { id, version };
        }),
        s.id,
      );
      await run('UPDATE devices SET tooling=$2 WHERE id=$1', [a.device, t]);
    });
    await log(
      s.id,
      'developer tools ' + a.action,
      true,
      a.device + ' / ' + (a.action === 'queue' ? a.ids.join(', ') : 'cancelled'),
      ip,
    );
  }
  const devices = await q(
    'SELECT d.id,d.name,d.info,d.tooling FROM devices d JOIN accounts a ON d.account=a.id WHERE d.unlinked IS NULL AND NOT a.disabled ORDER BY d.name,d.id',
  );
  return {
    catalog,
    devices: devices
      .filter((d) => !d.info?.pack)
      .map(({ id, name, info, tooling: t }) => ({
        id,
        name,
        allowed: !!t?.consent,
        ready: !!t?.consent && info?.app === version && Date.now() - t.contact <= 90000,
        checked: t?.checked || 0,
        rows: results(t?.rows),
        gemini: legacyVersion(t?.gemini),
        job: t?.job ? { id: t.job.id, ids: t.job.ids, until: t.job.until, state: planState(t.job) } : null,
      })),
  };
}
