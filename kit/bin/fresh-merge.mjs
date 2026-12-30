#!/usr/bin/env node
// Flow: Compare the checked revision with the latest candidate for integration.
// Works with: the harness runner and its project configuration.
// TEST WHAT WILL LAND (LESSONS.md P-34). A pull request's gate run checks out GitHub's test merge as it stood when the
// event fired. When that test merge was built on an older main (the pull request was labelled seconds after another
// merge), the run proves a tree that never lands, and main's own run then reruns every suite that reads both changes.
// This step, run after the checkout in a pull request's gate, waits up to 3 minutes for GitHub to rebuild the test
// merge on main's head and checks that one out.
// It never takes a newer head of the pull request (that head has its own run, LESSONS.md P-24); a pull request that no
// longer merges stops here at once (it cannot land, so hours of suites would prove nothing); with no answer it says so
// and the run goes on as before. It reads with the run's read-only token and changes nothing on GitHub.
//
//   node harness/bin/fresh-merge.mjs          (env: GH_TOKEN, PR, PR_HEAD, GITHUB_REPOSITORY)
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * What to do with one look at the pull request: { act, why }. act is 'go' (the checkout is already on main's head),
 * 'take' (check out sha), 'wait', 'stop' (fail: it no longer merges) or 'leave' (go on with the checkout as it is).
 * base: the checkout's first parent; main: main's head now; pr: { mergeable, merge_commit_sha, head: { sha } };
 * parents: the parents of pr.merge_commit_sha once fetched, or null.
 */
export function plan({ base, main, prHead, pr, parents }) {
  if (!main) return { act: 'leave', why: 'no answer from GitHub for main\'s head' };
  if (base === main) return { act: 'go', why: `the test merge is built on main's head ${main.slice(0, 8)}` };
  if (!pr) return { act: 'wait', why: 'no answer from GitHub for the pull request' };
  if (pr.head && pr.head.sha && pr.head.sha !== prHead) return { act: 'leave', why: `the pull request's head moved to ${pr.head.sha.slice(0, 8)}; its own run checks it (LESSONS.md P-24)` };
  if (pr.mergeable === false) return { act: 'stop', why: `it no longer merges with main ${main.slice(0, 8)}: merge main into it and push` };
  if (pr.mergeable !== true || !pr.merge_commit_sha) return { act: 'wait', why: 'GitHub is still building the test merge' };
  if (!parents) return { act: 'take', sha: pr.merge_commit_sha, why: 'a new test merge to fetch' };
  if (parents[0] === main && parents[1] === prHead) return { act: 'take', sha: pr.merge_commit_sha, why: `the test merge on main's head ${main.slice(0, 8)}` };
  return { act: 'wait', why: `the test merge ${pr.merge_commit_sha.slice(0, 8)} is not yet on main's head` };
}

// Check the candidate against the latest merge base.
async function main() {
  const { GH_TOKEN: token, PR: num, PR_HEAD: prHead, GITHUB_REPOSITORY: repo } = process.env;
  if (!num || !prHead || !repo) return console.log('[fresh-merge] not a pull request run: nothing to do');
  const git = (args, env) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } }).trim();
  const api = async (p) => {
    if (!token) return null;
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/${p}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20000) });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  };
  let base = '';
  try { base = git(['rev-parse', 'HEAD^1']); } catch { return console.log('[fresh-merge] the checkout has no first parent: going on as it is'); }
  // the read-only token reaches git through the environment, never a command line (GIT_CONFIG_*)
  const auth = token ? { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader', GIT_CONFIG_VALUE_0: 'AUTHORIZATION: basic ' + Buffer.from('x-access-token:' + token).toString('base64') } : {};
  const until = Date.now() + 180000;
  for (;;) {
    const ref = await api('git/ref/heads/main');
    const mainSha = ref && ref.object && ref.object.sha;
    const pr = await api(`pulls/${num}`);
    let step = plan({ base, main: mainSha, prHead, pr, parents: null });
    if (step.act === 'take') {
      let parents = null, got = '';
      try {
        git(['fetch', '-q', '--no-tags', '--depth=2', 'origin', `refs/pull/${num}/merge`], auth);
        got = git(['rev-parse', 'FETCH_HEAD']);
        parents = git(['rev-list', '--parents', '-n', '1', got]).split(' ').slice(1);
      } catch (err) { step = { act: 'wait', why: 'the new test merge could not be fetched yet' }; }
      if (parents) step = plan({ base, main: mainSha, prHead, pr: { ...pr, merge_commit_sha: got }, parents });
      if (step.act === 'take') {
        git(['checkout', '-q', '--detach', step.sha]);
        return console.log(`[fresh-merge] now testing ${step.sha.slice(0, 8)}: ${step.why}; the checkout was built on ${base.slice(0, 8)} (LESSONS.md P-34)`);
      }
    }
    if (step.act === 'go') return console.log(`[fresh-merge] ${step.why}: nothing to do`);
    if (step.act === 'stop') { console.log(`::error::#${num} ${step.why} (LESSONS.md P-34)`); process.exit(1); }
    if (step.act === 'leave' || Date.now() > until) {
      return console.log(`::warning::#${num} is tested on main ${base.slice(0, 8)}, not main's head: ${step.act === 'leave' ? step.why : 'no fresh test merge in 3 minutes'}; main's own run will rerun what both changes touch (LESSONS.md P-34)`);
    }
    console.log(`[fresh-merge] ${step.why}; asking again in 10 s`);
    await new Promise((r) => setTimeout(r, 10000));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
