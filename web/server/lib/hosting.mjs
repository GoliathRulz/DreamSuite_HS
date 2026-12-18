// Mission server requests contain provider choices only, never credentials.
// Flow: record a first request per environment and check approved production actions.
// Works with: rhe.mjs, missions.mjs, link.mjs and the Mission setup forms.
import { q, tx } from './db.mjs';
const providers = ['aws', 'azure', 'render'];
// Allow one optional managed provider per environment.
export function choices(plan) {
  const requests = [];
  for (const [key, name] of [
    ['devHost', 'server dev/test'],
    ['prodHost', 'server prod'],
  ]) {
    const value = plan?.[key];
    if (value === undefined || value === '' || value === 'local') continue;
    if (!providers.includes(value))
      throw Object.assign(new Error('Choose AWS, Azure, Render or local.'), { status: 400 });
    requests.push([name, value]);
  }
  return requests;
}
// Use only the latest governance decision for each environment.
export function authorized(rows, action) {
  return rows.some(
    (r) =>
      r.name === 'server prod' &&
      r.state === 'approved' &&
      providers.includes(r.component) &&
      action === 'deploy_' + r.component,
  );
}
// Keep decisions in the same signed context as other governance data.
export async function servers(mission) {
  if (!mission) return [];
  return q(
    "SELECT DISTINCT ON (name) id,name,component,state FROM mission_tech WHERE mission=$1 AND name IN ('server prod','server dev/test') ORDER BY name,id DESC",
    [mission],
  );
}
// The first proposal is automatic. Replacements require explicit review in Admin.
export async function request(run, id, account, pairs) {
  for (const [name, provider] of pairs) {
    await run(
      'INSERT INTO mission_tech(mission,name,component,author,reason) SELECT $1,$2,$3,$4,$5 WHERE NOT EXISTS (SELECT 1 FROM mission_tech WHERE mission=$1 AND name=$2)',
      [id, name, provider, account, 'Mission setup. Confirm target, access, encryption and recovery before approval.'],
    );
  }
}
// Only an assigned signed PC with a matching Mission and repository can submit initial choices.
export async function fromDevice(d, info, plan, repositoryKey) {
  const pairs = choices(plan);
  if (!pairs.length || !info.repoKey || info.pack) return;
  await tx(async (run) => {
    const [m] = await run(
      'SELECT m.id,m.repo FROM missions m JOIN mission_devices md ON md.mission=m.id JOIN mission_people mp ON mp.mission=m.id WHERE md.device=$1 AND mp.account=$2 AND lower(m.name)=lower($3) AND m.archived IS NULL FOR UPDATE OF m',
      [d.id, d.account, info.mission],
    );
    if (m && repositoryKey(m.repo) === info.repoKey) await request(run, m.id, d.account, pairs);
  });
}
