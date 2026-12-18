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
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, GH_TOKEN: token } = process.env;
  if (!repo || !token || !/^[0-9a-f]{40}$/.test(sha)) throw Error('Missing GitHub release context');
  const response = await fetch('https://api.github.com/repos/' + repo + '/commits/' + sha + '/status', {
    headers: { Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok || !approved(await response.json(), sha, repo.split('/')[0]))
    throw Error('A fresh Tower pass on this exact revision is required. See docs/RELEASING.md.');
  console.log('Verified Tower pass for this revision');
}
