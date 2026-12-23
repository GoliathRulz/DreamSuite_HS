// Private reporting. Restrict synced results to fixed labels and group only Missions already authorized.
// Flow: signed device update -> portfolio -> fresh second factor -> audited summary.
// Works with: portfolio.mjs, routes.mjs, db.mjs, validation.rs and portfolio.js.
import { log } from './audit.mjs';
import { q } from './db.mjs';
import { need } from './roles.mjs';
import { refuseSecrets } from './guard.mjs';

// The report channels accept no free-form findings.
const keys = [
  'code-review',
  'accessibility',
  'usability',
  'functional',
  'integration',
  'regression',
  'compatibility',
  'security',
  'memory',
  'cpu',
  'data-integrity',
  'sync',
  'performance',
  'memory-optimization',
  'cpu-optimization',
];
const states = ['passed', 'failed', 'missing', 'stale', 'incomplete'];
// Expire stale device data even when sync continues to carry the same cached object.
export function normalize(value, now = Date.now()) {
  if (!Number.isSafeInteger(value?.checkedAt) || value.checkedAt <= 0 || value.checkedAt > Math.floor(now / 1000) + 60)
    return null;
  const stale = now - value.checkedAt * 1000 > 20 * 60 * 1000;
  const areas = Object.fromEntries(
    keys.map((k) => [k, stale ? 'stale' : states.includes(value.areas?.[k]) ? value.areas[k] : 'missing']),
  );
  if (Object.hasOwn(value.areas || {}, 'vr')) {
    areas.vr = stale ? 'stale' : states.includes(value.areas.vr) ? value.areas.vr : 'missing';
  }
  const complete =
    (!areas.vr || areas.vr === 'passed') &&
    value.complete === true &&
    value.current === true &&
    keys.every((k) => areas[k] === 'passed');
  return { areas, complete, checkedAt: value.checkedAt, current: !stale && value.current === true };
}
// Counts only, including unreported Missions in the denominator.
export function aggregate(rows) {
  const counts = Object.fromEntries(keys.map((key) => [key, 0]));
  const vr = { reported: 0, passed: 0 };
  let complete = 0;
  for (const row of rows) {
    const r = row.validation;
    if (r?.areas?.vr) {
      vr.reported++;
      if (r.current && r.areas.vr === 'passed') vr.passed++;
    }
    if (r?.complete) complete++;
    for (const key of keys) if (r?.current && r.areas[key] === 'passed') counts[key]++;
  }
  return { total: rows.length, complete, counts, vr };
}
// Short internal grouping labels. Never include them in any export.
function label(raw) {
  if (typeof raw !== 'string' || !/^[-\p{L}\p{N} .&()]{0,60}$/u.test(raw))
    throw Object.assign(new Error('Use a short group label without private details.'), { status: 400 });
  refuseSecrets(raw, 'label');
  return raw.trim();
}
// Grouping changes and every print authorization require a new authenticator code.
export async function output(s, a, ip, view) {
  need(s, 'portfolio_view');
  if (!['group', 'print', 'pdf'].includes(a.action))
    throw Object.assign(new Error('Unknown report action.'), { status: 400 });
  const grouping = a.action === 'group';
  if (grouping && !['owner', 'admin'].includes(s.role))
    throw Object.assign(new Error('Only an administrator may assign reporting groups.'), { status: 403 });
  const data = await view(s, { client: a.client });
  const action = 'portfolio_' + a.action;
  if (grouping && !data.missions.some((m) => m.id === a.mission))
    throw Object.assign(new Error('Mission unavailable.'), { status: 403 });
  s.vault.stepUp(String(a.code || ''), action);
  if (grouping) {
    const product = label(a.product),
      office = label(a.office);
    await q('UPDATE missions SET product_label=$1,office_label=$2 WHERE id=$3 AND archived IS NULL', [
      product,
      office,
      a.mission,
    ]);
    await log(s.id, action, true, 'Reporting labels changed', ip);
    return {};
  }
  const totals = aggregate(data.missions);
  await log(s.id, action, true, 'Summary authorized for ' + totals.total + ' Missions', ip);
  return totals;
}
