// Publish a minimal commit status after a clean, guarded Tower run on Windows.
// Flow: require the owner, pin the revision, run all stages and check evidence before marking green.
// Works with: test-queue.mjs, check-tower-status.mjs and docs/RELEASING.md.
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
// Use the release checkout regardless of the caller's working directory.
const root = fileURLToPath(new URL('../', import.meta.url));
const run = (bin, ...args) => execFileSync(bin, args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
const repo = 'GoliathRulz/DreamSuite_HS';
const sha = run('git', 'rev-parse', 'HEAD');
// Refuse changes to the tested checkout or a stale main revision.
function verify() {
  if (
    run('git', 'status', '--porcelain') ||
    run('git', 'rev-parse', 'HEAD') !== sha ||
    run('gh', 'api', 'repos/' + repo + '/commits/main', '--jq', '.sha') !== sha
  )
    throw Error('Use a clean checkout of the current public main commit.');
}
// Send only a fixed summary. Host logs, credentials, memory values and test records stay private.
function status(state, description) {
  run(
    'gh',
    'api',
    '-X',
    'POST',
    'repos/' + repo + '/statuses/' + sha,
    '-f',
    'context=DreamSuite/Tower',
    '-f',
    'state=' + state,
    '-f',
    'description=' + description,
    '--silent',
  );
}
if (
  process.platform !== 'win32' ||
  !process.env.DREAMSUITE_TEST_DB ||
  run('gh', 'api', 'user', '--jq', '.login') !== repo.split('/')[0]
)
  throw Error('Use the owner Tower with the isolated Admin test database.');
verify();
status('pending', 'Guarded memory, integrity, screen and sync tests running');
try {
  const child = spawn(process.execPath, ['tools/test-queue.mjs', 'tower'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true,
  });
  const checks = [
    /Passed .*test-memory.test.mjs/,
    /Passed .*refresh-test.mjs/,
    /Passed .*screen-test.mjs/,
    /a_backup_test_restores_file_for_file_and_restore_never_overwrites/,
    /Passed .*cargo test --workspace/,
    /Passed .*test\/\*.test.mjs/,
    /link e2e: .*paired, synced/,
    /Passed .*link-e2e.mjs/,
    /After workload \/ [\d.]+%/,
    /Process sampling .*"samples":[1-9]/,
  ];
  let skipped = false;
  const output = createInterface({ input: child.stdout });
  output.on('line', (line) => {
    console.log(line);
    if (/skipped [1-9]|# SKIP\b|Emergency stop/i.test(line)) skipped = true;
    for (let i = checks.length - 1; i >= 0; i--) if (checks[i].test(line)) checks.splice(i, 1);
  });
  const exit = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  if (exit !== 0 || skipped || checks.length)
    throw Error('Tower incomplete. Check local log and required evidence: ' + checks.join(', '));
  verify();
  status('success', 'Tower passed: memory recovery, data integrity, accessibility and Admin sync');
  console.log('Tower evidence recorded for ' + sha);
} catch (err) {
  status('failure', 'Tower failed or evidence incomplete');
  throw err;
}
