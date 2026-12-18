// Require a recent owner-recorded Tower pass for the exact GitHub release revision.
// Flow: query commit statuses with read-only credentials and reject missing or stale results.
// Works with: mac-verify.yml, build.yml, tower-release.mjs and publisher-test.mjs.
import { pathToFileURL } from 'node:url';
// The newest status on the exact commit must be green, fresh and issued by the repository owner.
export function approved(data, sha, owner, now = Date.now()) {
  const record = data.statuses?.find((x) => x.context === 'DreamSuite/Tower');
  const age = now - Date.parse(record?.created_at);
  return (
    data.sha === sha &&
    record?.state === 'success' &&
    record.creator?.login === owner &&
    age >= 0 &&
    age <= 72 * 3600000
  );
}
// Bind the combined revision and newest detailed result using the same immutable status ID.
export function verifiedStatus(summary, rows, sha, owner) {
  const current = summary.statuses?.find((row) => row.context === 'DreamSuite/Tower');
  const latest = Array.isArray(rows) && rows.find((row) => row.context === 'DreamSuite/Tower');
  return (
    Number.isSafeInteger(current?.id) &&
    current.id === latest?.id &&
    current.state === 'success' &&
    approved({ sha: summary.sha, statuses: [latest] }, sha, owner)
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, GH_TOKEN: token } = process.env;
  if (!repo || !token || !/^[0-9a-f]{40}$/.test(sha)) throw Error('Missing GitHub release context');
  const base = 'https://api.github.com/repos/' + repo + '/commits/' + sha;
  const options = { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(20000) };
  const [summary, details] = await Promise.all([
    fetch(base + '/status', options),
    fetch(base + '/statuses?per_page=100', options),
  ]);
  if (
    !summary.ok ||
    !details.ok ||
    !verifiedStatus(await summary.json(), await details.json(), sha, repo.split('/')[0])
  )
    throw Error('A fresh Tower pass on this exact revision is required. See docs/RELEASING.md.');
  console.log('Verified Tower pass for this revision');
}
