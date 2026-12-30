// Flow: Install the kit in a disposable project and exercise the bundled checks.
// Works with: ../bin/config.mjs, ../bin/suite-env.mjs, ../bin/proven-suites.mjs.
// harness/selftest/run.mjs - proves the kit works on this machine (`npm run harness:selftest`). Nothing here touches
// the repository it sits in: every case works in its own temp folder and its own git repository, and the console runs
// on a free port of the loopback.
//
// It proves: the settings check; the pass-reuse rules (a pass kept only when nothing it read changed, never for an
// alwaysRun suite, the suites that read each other's writes run together, never on a machine identity read in part,
// the key files read in one git batch); the authenticator codes against the
// standard's own test values; the console's whole life (the owner made with the setup code, sign-in with a code, a
// code good once, runner keys made and cancelled with a fresh code, runs and deploys sent, the four lights, the read
// map, and every refusal: no key, a cancelled key, a page POST without the console's header, a stranger's read, too
// many
// tries, a run of the wrong shape); the installer (and that a second install changes nothing it should not); and the
// precheck end to end in a real repository (a first run, a kept pass, a change that reruns it, a skipped part that is
// not a pass, and the refusal on a production host); the Admin, the Team board and the setup page (selftest/admin.mjs);
// and the play tester's picker, runtime and report on a made-up game (selftest/playtest.mjs).
// Exit 1 on any failure.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import vm from 'node:vm';
import Module from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkConfig } from '../bin/config.mjs';
import { stopProcess, removeTree, chromeKillsWithoutStop } from '../bin/suite-env.mjs';
import { spawn } from 'node:child_process';
import * as P from '../bin/proven-suites.mjs';
import * as G from '../bin/proven-gate.mjs';
import * as S from '../bin/send-run.mjs';
import * as A from '../console/auth.mjs';
import * as B from '../console/book.mjs';
import { createConsole } from '../console/server.mjs';
import { plan, upgradeInfo } from '../install.mjs';
import { pick, skipLines, costsHere } from '../bin/precheck.mjs';
import * as PC from '../bin/precheck.mjs';
import { adminSelftest, tilesSelftest, peopleSelftest } from './admin.mjs';
import { aiSelftest } from './ai.mjs';
import { partsSelftest } from './parts.mjs';
import { checkoutBytesSelftest } from './checkout-bytes.mjs';
import { headlessEnvironmentSelftest } from './headless-environment.mjs';
import { greenReceiptSelftest } from './green-receipt.mjs';
import { main as hybridSigMain } from '../bin/hybrid-sig.mjs';
import { playtestSelftest } from './playtest.mjs';
import { scopeSkipSelftest } from './scope-skip.mjs';
import { harnessAskSelftest } from './harness-ask.mjs';
import { speechSelftest } from './speech.mjs';
import { speedSelftest } from './speed.mjs';
import { flowSelftest } from './flow.mjs';
import { carrierSelftest } from './carrier.mjs';
import { housekeepSelftest } from './housekeep.mjs';
import { blocks as checkoutBlocks, reordered, addedLiterals } from '../bin/checkout-order.mjs';
import * as R from '../bin/reactor.mjs';

// Root of the kit used in the installation fixture.
const KIT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (detail ? ' - ' + detail : '')); } };
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-selftest-'));
const sh = (cwd, cmd, args, env) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, env || {}) });

try {
  checkoutBytesSelftest(check, temp);
  headlessEnvironmentSelftest(check);
  greenReceiptSelftest(check);
  check('hybrid-sig: Ed25519 + ML-DSA-65 sign and verify, both required; a changed record, another purpose or an untrusted key never verifies (S-21)', hybridSigMain(['selftest']) === 0);
  {
    const was = process.env.HARNESS_KEY_HOME;
    const home = path.join(temp, 'sign-home'), trustedFile = path.join(temp, 'sign-trusted.json');
    process.env.HARNESS_KEY_HOME = home;
    const first = hybridSigMain(['setup-runner', '--trusted', trustedFile]), second = hybridSigMain(['setup-runner', '--trusted', trustedFile]);
    const doc = JSON.parse(fs.readFileSync(trustedFile, 'utf8'));
    const mode = fs.statSync(path.join(home, 'runner-signing.key')).mode & 0o777;
    if (was === undefined) delete process.env.HARNESS_KEY_HOME; else process.env.HARNESS_KEY_HOME = was;
    check('hybrid-sig: setup-runner makes the key once (0600) and lists it once, so running it again changes nothing', first === 0 && second === 0 && doc.keys.length === 1 && (process.platform === 'win32' || mode === 0o600), 'keys ' + doc.keys.length + ', mode ' + mode.toString(8));
  }
  scopeSkipSelftest(check);
  harnessAskSelftest(check);
  await speechSelftest(check);
  await speedSelftest(check);
  flowSelftest(check);
  carrierSelftest(check);
  await playtestSelftest(check);
  housekeepSelftest(check);
  check('checkout preflight names all new literal files for effective-membership validation',
    JSON.stringify(addedLiterals(['/old'], ['/old', '/new/a.jpg', '!/new/', '/new/*.png', '/dir/'])) === '["new/a.jpg"]');
  const checkout = checkoutBlocks('with:\n  sparse-checkout: |\n    /a\n    /b\n  fetch-depth: 0\n');
  check('checkout-order reads only the block and rejects swaps and duplicate changes',
    JSON.stringify(checkout) === '[["/a","/b"]]' && reordered(checkout[0], ['/b', '/a'])
    && reordered(['/a', '/a', '/b'], ['/a', '/b'])
    && !reordered(checkout[0], ['/a', '/new', '/b'])
    && !reordered(checkout[0], ['/a']) && !reordered([], ['/new']));
  const memory = spawnSync(process.execPath, ['--max-old-space-size=256', path.join(KIT, 'selftest/memory.mjs')],
    { encoding: 'utf8', timeout: 30000, windowsHide: true });
  check('full retained history fits a 256 MB heap and preserves flaky results', memory.status === 0,
    String(memory.error || '') + memory.stdout + memory.stderr);
  // ---- the settings ---------------------------------------------------------------------------------------------
  console.log('\nThe settings');
  check('a good config passes', checkConfig({ suites: ['check:a', 'check:b'], alwaysRun: ['check:b'] }).problems.length === 0);
  check('alwaysRun must name listed suites', checkConfig({ suites: ['check:a'], alwaysRun: ['check:z'] }).problems.length === 1);
  check('needsIdle must name listed suites (rule T-37)', checkConfig({ suites: ['check:a'], needsIdle: ['check:a'] }).problems.length === 0 && checkConfig({ suites: ['check:a'], needsIdle: ['check:z'] }).problems.length === 1);
  check('a reset path cannot leave the repository', checkConfig({ suites: [], resetPaths: ['../x'] }).problems.length === 1 && checkConfig({ suites: [], resetPaths: ['.git'] }).problems.length === 1);
  check('a suite listed twice is refused', checkConfig({ suites: ['check:a', 'check:a'] }).problems.length === 1);
  {
    const pkg = JSON.stringify({ scripts: { 'check:a': 'x', start: 'y', 'check:off': 'x', 'check:b': 'x' } });
    const r = checkConfig({ suites: 'package.json', offGate: { 'check:off': 'red, being fixed' }, alwaysRun: ['check:b'] }, pkg);
    check('"suites": "package.json" takes every check script in its order, less offGate (P-25)', r.problems.length === 0 && r.config.suites.join() === 'check:a,check:b');
    check('  and an offGate name that is no check script is refused', checkConfig({ suites: 'package.json', offGate: { 'check:gone': 'removed' } }, pkg).problems.length === 1);
  }

  // ---- pass reuse ---------------------------------------------------------------------------------------------
  console.log('\nKeeping a pass only when nothing it read changed');
  {
    // a brief fault from the CI host's API is tried again; any other answer, or a fault that stays, reaches the
    // caller (P-4)
    const fault = (st) => Object.assign(new Error('answered ' + st), { transient: G.TRANSIENT.has(st) });
    const quick = { sleep: async () => {} };
    let n = 0;
    const got = await G.withRetry(async () => { n++; if (n === 1) throw fault(503); return 'ok'; }, quick);
    let m = 0;
    const lost = await G.withRetry(async () => { m++; throw fault(404); }, quick).catch((e) => e.message);
    let k = 0;
    const kept = await G.withRetry(async () => { k++; throw fault(502); }, quick).catch((e) => e.message);
    check('a 5xx from the CI host is tried again; a 404 is not; a fault that stays reaches the caller (P-4)', got === 'ok' && n === 2 && lost === 'answered 404' && m === 1 && kept === 'answered 502' && k === 4);
  }
  const blobs = new Map([['src/a.js', '100644:aaa'], ['src/b.js', '100644:bbb'], ['test/t.js', '100644:ttt']]);
  const state = P.makeState(blobs, () => '', { 'check:a': 'node test/t.js' }, {});
  const state2 = P.makeState(new Map([...blobs, ['src/a.js', '100644:AAA']]), () => '', { 'check:a': 'node test/t.js' }, {});
  const tr = P.parseTrace('r src/a.js\nr test/t.js\nd src\nw out/x.txt\n');
  check('a trace reads its files, folders and writes', tr.reads.has('r src/a.js') && tr.reads.has('d src') && tr.writes.has('repo out/x.txt'));
  const fp = { schema: 2, complete: true, node: 'v24', image: 'x', chrome: 'none' };
  check('graphics context changes or missing legacy context invalidate reuse (P-6)',
    !P.sameFingerprint({ ...fp, graphics: 'one' }, { ...fp, graphics: 'two' }) &&
    !P.sameFingerprint(fp, { ...fp, graphics: 'one' }));
  const now = Date.parse('2026-01-02T00:00:00Z');
  const entries = P.recordEntries(['check:a', 'check:b'], { 'check:a': tr, 'check:b': P.parseTrace('r out/x.txt\n') }, { 'check:a': { result: 'pass', at: '2026-01-01T12:00:00Z' }, 'check:b': { result: 'pass', at: '2026-01-01T12:00:00Z' } }, state, 'run 1', ['data']);
  check('a suite that reads another\'s write depends on it', entries['check:b'].deps.includes('check:a'));
  const proof = [{ fingerprint: fp, suites: entries }];
  check('the fingerprint keeps the kernel by its line, never its build tag (P-6)', P.kernelLine('6.18.44-fc-v445') === P.kernelLine('6.18.44-fc-v470') && P.kernelLine('6.8.0-87-generic') === '6.8');
  let c = P.choose(['check:a', 'check:b'], proof, state, fp, now, 24, new Set());
  check('unchanged files keep both passes', c.reused.size === 2, [...c.why].join('; '));
  c = P.choose(['check:a', 'check:b'], proof, state2, fp, now, 24, new Set());
  check('a changed file reruns its suite, and the suite that reads its writes', !c.reused.has('check:a') && !c.reused.has('check:b') && /changed: src\/a.js/.test(c.why.get('check:a')));
  c = P.choose(['check:a', 'check:b'], proof, state, fp, now, 24, new Set(['check:a']));
  check('an alwaysRun suite never keeps a pass', !c.reused.has('check:a'));
  c = P.choose(['check:a'], proof, state, fp, now + 30 * 3600e3, 24, new Set());
  check('a pass older than freshHours is not kept', c.reused.size === 0);
  c = P.choose(['check:a'], proof, state, Object.assign({}, fp, { chrome: 'other' }), now, 24, new Set());
  check('other tools keep nothing', c.reused.size === 0);
  c = P.choose(['check:a'], [{ fingerprint: Object.assign({}, fp, { complete: false }), suites: entries }], state, Object.assign({}, fp, { complete: false }), now, 24, new Set());
  check('a machine identity read in part keeps nothing, even matched with itself', c.reused.size === 0);
  const old1 = { node: 'v24', image: 'x', chrome: 'none' };
  c = P.choose(['check:a'], [{ fingerprint: old1, suites: entries }], state, old1, now, 24, new Set());
  check('a pass recorded before the whole identity was read is not kept', c.reused.size === 0);
  {
    // two records, as after a merge of the main branch: one holds the newer pass of each suite (rule P-4, the forecast)
    const other = P.recordEntries(['check:a', 'check:b'], { 'check:a': tr, 'check:b': P.parseTrace('r src/b.js\n') }, { 'check:a': { result: 'pass', at: '2026-01-01T13:00:00Z' }, 'check:b': { result: 'pass', at: '2026-01-01T13:00:00Z' } }, state2, 'run 2', ['data']);
    const both = [{ fingerprint: fp, suites: other, run: { url: 'run 2' } }, { fingerprint: fp, suites: entries, run: { url: 'run 1' } }];
    const st = Object.assign({}, state2, { keys: {} });
    let f = G.forecast(['check:a', 'check:b'], both, st, 24, new Set());
    const one = G.forecast(['check:a', 'check:b'], [both[1]], st, 24, new Set());
    check('the forecast keeps a pass from whichever record matches, and names the input that voids the rest', f.kept === 2 && one.kept === 0 && one.voids.length === 1 && one.voids[0][0] === 'src/a.js' && one.voids[0][1] === 1 && /changed: src\/a.js/.test(one.why.get('check:a')), JSON.stringify({ f: f.kept, one: one.kept, v: one.voids }));
    f = G.forecast(['check:a'], both, Object.assign({}, state2, { keys: { 'w.yml': 'wf:new' } }), 24, new Set());
    check('a key file unlike the record\'s keeps nothing, and the forecast says so', f.kept === 0 && f.keyChanged.join() === 'w.yml' && /w\.yml differ/.test(G.forecastText(f, 'run 2')));
    const zip = (name, data) => { const n = Buffer.from(name), d = Buffer.from(data); const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(n.length, 26);
      const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt32LE(d.length, 20); dir.writeUInt16LE(n.length, 28); dir.writeUInt32LE(0, 42);
      const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + n.length + d.length, 16);
      return Buffer.concat([loc, n, d, dir, n, end]); };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-forecast-'));
    try {
      fs.writeFileSync(path.join(tmp, 'r.zip'), zip('harness-proof.json', JSON.stringify(both[0])));
      fs.writeFileSync(path.join(tmp, 'r.json'), JSON.stringify(both[1]));
      check('a record is read from its file or from the artifact\'s zip', G.readRecord(path.join(tmp, 'r.zip')).run.url === 'run 2' && G.readRecord(path.join(tmp, 'r.json')).run.url === 'run 1');
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  const batch = (ids) => Buffer.concat(ids.map(([id, t]) => Buffer.from(id + ' blob ' + Buffer.byteLength(t) + '\n' + t + '\n')));
  const kb = new Map([['package.json', '100644:p1'], ['a.yml', '100644:w1'], ['b.yml', '100644:w1']]);
  const kt = P.keyTexts('.', kb, ['package.json', 'a.yml', 'b.yml', 'none.txt'], {}, () => batch([['p1', '{"x":"\u00e9 1"}'], ['w1', 'line\nline 2']]));
  check('the key files come from one git batch, each cut at its own length', kt('package.json') === '{"x":"\u00e9 1"}' && kt('b.yml') === 'line\nline 2' && kt('none.txt') === null);
  let cutRefused = false;
  try { P.keyTexts('.', kb, ['package.json', 'a.yml'], {}, () => batch([['p1', '{}']]).subarray(0, 12)); } catch (err) { cutRefused = true; }
  check('a git batch cut short is refused, never read in part', cutRefused);
  check('an npm script that runs a shell is a trace gap', P.scriptGap('node a.js && bash x.sh') !== null && P.scriptGap('node a.js && node b.js') === null);
  check('package.json is a key without its scripts', P.keyValue('package.json', '{"name":"x","scripts":{"a":"1"}}') === P.keyValue('package.json', '{"name":"x","scripts":{"a":"2"}}'));
  check('package.json is a key without its engines line (the identity holds the exact Node), every other field still counts', P.keyValue('package.json', '{"name":"x","engines":{"node":">=24"}}') === P.keyValue('package.json', '{"name":"x","engines":{"node":">=24.8.0"}}') && P.keyValue('package.json', '{"name":"x","type":"module"}') !== P.keyValue('package.json', '{"name":"x"}'));
  {
    const W = '.github/workflows/harness.yml', t = fs.readFileSync(new URL('../templates/harness.yml', import.meta.url), 'utf8'), k = P.keyValue(W, t);
    const keep = [t.replace('      - name: Node 24\n', '      # why\n      - name: Node 24\n'), t.replace('      - name: Tell the console how this run ended\n', '      - name: Tell the console how this run ended, at last\n'), t.replace('  push:\n', '  push:\n    tags: [x]\n')];
    const change = [t.replace('st="$RUNNER_TEMP/suite-tmp/', 'st="$RUNNER_TEMP/suite-tmpX/'), t.replace('      - name: Node 24\n', '      - name: Node 22\n')];
    check('the gate workflow is a key only by what decides how a suite runs: a comment, a trigger and the steps after the suites keep the passes (P-4)', keep.every((x) => x !== t && P.keyValue(W, x) === k) && change.every((x) => x !== t && P.keyValue(W, x) !== k));
  }
  // LANES (P-33): the template's own lane lines, run in bash with a stand-in suite: seven suites run once each, at
  // most three at a time, a lane only once its copy is ready, the needs-idle one alone in the workspace, and a red
  // still fails the job; 1, the default, is the loop as it was.
  if (process.platform !== 'win32') {
    const wf = fs.readFileSync(new URL('../templates/harness.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const lanes = wf.slice(wf.indexOf('          declare -a lane_pid=()'), wf.indexOf('          # The likely reds first (LESSONS.md P-27)'));
    const at = wf.indexOf('            if [ "$LANES" = 1 ]; then\n              one_suite'), dispatch = wf.slice(at, wf.indexOf('\n          done\n          reap all\n', at) + 1);
    check('lanes default to 1, take at most 8 and live in worktrees under RUNNER_TEMP that are removed at the end (P-33)',
      wf.includes('HARNESS_LANES: ${{ vars.HARNESS_LANES }}') && wf.includes('LANES="${HARNESS_LANES:-1}"; [[ "$LANES" =~ ^[1-8]$ ]] || LANES=1')
      && /git worktree add -q --no-checkout --detach "\$d" HEAD/.test(wf) && /git worktree remove --force "\$d"[^\n]*\n\s+done\n\s+git worktree prune/.test(wf)
      && /if \[ "\$LANES" = 1 \]; then\n\s+one_suite "\$s" "\$GITHUB_WORKSPACE" 0; after_suite "\$s"\n/.test(wf) && lanes.length > 0 && at > 0);
    const lb = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-lanes-'));
    fs.mkdirSync(path.join(lb, 'trace')); fs.mkdirSync(path.join(lb, 'lanes'));
    const script = 'set -o pipefail\nLANES=3\nGITHUB_WORKSPACE="' + lb + '"\nRUNNER_TEMP="' + lb + '"\ntrace="' + lb + '/trace"\nfail=0\nHARNESS_IDLE_SUITES="s5"\n'
      + 'lane_root() { if [ "$1" = 0 ]; then echo "$GITHUB_WORKSPACE"; else echo "$RUNNER_TEMP/lanes/$1"; fi; }\n'
      // A slow first suite must not release copies before s2 starts in lane zero (CI-361).
      + 'one_suite() { echo "start $1 $3" >> "' + lb + '/log"; touch "$trace/$1.started"; '
      + 'if [ "$1" = s1 ]; then sleep 1.5; fi; if [ "$1" = s2 ]; then touch "$RUNNER_TEMP/lanes/1.ready" "$RUNNER_TEMP/lanes/2.ready"; for ((n=0;n<200;n++)); do [ -f "$trace/s3.started" ] && break; sleep 0.01; done; fi; sleep 0.6; '
      + 'if [ "$1" = s3 ]; then echo "FAIL 1 0 0 0 -" > "$trace/$1.done"; else echo "pass 0 0 0 0 -" > "$trace/$1.done"; fi; echo "out of $1"; }\n'
      + 'after_suite() { read -r r _ < "$trace/$1.done"; if [ "$r" = FAIL ]; then fail=1; fi; echo "done $1 $r" >> "' + lb + '/log"; }\n'
      + lanes.replace(/^ {10}/gm, '') + 'for s in s1 s2 s3 s4 s5 s6 s7; do\n' + dispatch.replace(/^ {12}/gm, '') + 'done\nreap all\necho "fail $fail"\n';
    const r = spawnSync('bash', ['-c', script], { cwd: lb, encoding: 'utf8', timeout: 60000 });
    const out = (r.stdout || '') + (r.stderr || ''), log = fs.existsSync(path.join(lb, 'log')) ? fs.readFileSync(path.join(lb, 'log'), 'utf8') : '';
    const starts = [...log.matchAll(/^start (\S+) (\d)$/gm)], dones = [...log.matchAll(/^done (\S+) (\S+)$/gm)], s5 = starts.find((m) => m[1] === 's5');
    // at most three at a time: replay the log, counting what has started and not yet been reaped
    let running = 0, most = 0;
    for (const line of log.split('\n')) { if (line.startsWith('start ')) most = Math.max(most, ++running); else if (line.startsWith('done ')) running--; }
    try { check('three lanes run seven suites once each, at most three at a time, a lane only once its copy is ready, the needs-idle one alone, and a red fails the job (P-33): ' + log.replace(/\n/g, ' | '),
      /fail 1\n/.test(out) && starts.length === 7 && new Set(starts.map((m) => m[1])).size === 7 && dones.length === 7 && most <= 3 && most > 1
      && starts.filter((m) => m[1] === 's1' || m[1] === 's2').every((m) => m[2] === '0') && s5 && s5[2] === '0'
      && dones.some((m) => m[1] === 's3' && m[2] === 'FAIL') && (out.match(/out of s\d/g) || []).length === 7);
    } finally { fs.rmSync(lb, { recursive: true, force: true }); }
  }
  // THE NEEDS-IDLE SUITES TOGETHER (T-39): one drain of the lanes, not one each; every suite still runs.
  {
    const { idleTogether } = await import('../bin/suite-cost.mjs');
    const o = idleTogether(['a', 'v1', 'b', 'c', 'v2', 'd', 'v3'], ['v1', 'v2', 'v3']);
    check('idle together: the needs-idle suites run back to back where the first was, the rest in their order (T-39)', o.join(' ') === 'a v1 v2 v3 b c d');
    const e = idleTogether(['s1', 'seal', 's2', 'x', 'v1', 'y', 'v2'], ['seal', 'v1', 'v2'], new Set(['s1', 'seal', 's2']));
    check('  after the security block when there is one, a security suite that needs idle keeping its place', e.join(' ') === 's1 seal s2 v1 v2 x y');
    check('  one alone, or none, changes nothing, and no suite is lost', idleTogether(['a', 'v', 'b'], ['v']).join(' ') === 'a v b' && idleTogether(['a', 'b'], []).join(' ') === 'a b' && o.length === 7);
  }
  // TEST WHAT WILL LAND (P-34): the plan for a test merge built on an older default branch.
  {
    const { plan } = await import('../bin/fresh-merge.mjs');
    const M = 'a'.repeat(40), OLD = 'b'.repeat(40), H = 'c'.repeat(40), X = 'd'.repeat(40), N = 'e'.repeat(40);
    const pr = (o) => ({ mergeable: true, merge_commit_sha: X, head: { sha: H }, ...o });
    check('a test merge on the branch head is tested as it is; one on an older head waits, then takes the rebuilt merge only when its parents are the head and this run\'s commit (P-34)',
      plan({ base: M, main: M, prHead: H, pr: pr() }).act === 'go' && plan({ base: OLD, main: M, prHead: H, pr: pr({ mergeable: null }) }).act === 'wait'
      && plan({ base: OLD, main: M, prHead: H, pr: pr(), parents: [M, H] }).act === 'take' && plan({ base: OLD, main: M, prHead: H, pr: pr(), parents: [OLD, H] }).act === 'wait'
      && plan({ base: OLD, main: M, prHead: H, pr: pr(), parents: [M, N] }).act === 'wait');
    check('a newer head is left to its own run, one that no longer merges stops, and no answer leaves the checkout (P-34)',
      plan({ base: OLD, main: M, prHead: H, pr: pr({ head: { sha: N } }) }).act === 'leave' && plan({ base: OLD, main: M, prHead: H, pr: pr({ mergeable: false }) }).act === 'stop'
      && plan({ base: OLD, main: null, prHead: H, pr: pr() }).act === 'leave');
  }
  check('the settings are a key without the suite list', P.keyValue('harness.config.json', '{"suites":["check:a"],"resetPaths":["data"]}') === P.keyValue('harness.config.json', '{"suites":["check:a","check:b"],"resetPaths":["data"]}')
    && P.keyValue('harness.config.json', '{"resetPaths":["data"]}') !== P.keyValue('harness.config.json', '{"resetPaths":["state"]}'));
  const picks = pick(['check:a', 'check:b', 'check:c'], ['src/a.js'], { maps: new Map([['check:a', { keys: ['r src/a.js'], from: 'here' }], ['check:b', { keys: ['r src/b.js'], from: 'here' }]]), reach: (keys) => (keys.includes('r src/a.js') ? 'r src/a.js' : null), always: new Set() });
  check('the precheck runs what read the change, and any suite with no map', picks.map((p) => p.s).join() === 'check:a,check:c');
  check('a skipped part is found in a suite\'s output', skipLines('ok one\n  skip  the phone part (no browser)\n').length === 1 && skipLines('ok\nskipping nothing\n').length === 0);
  const map = S.compactMap({ run: { url: 'u', sha: 'a'.repeat(40) }, suites: entries });
  check('the read map carries names only, and opens again', S.expandMap(map).get('check:a').keys.includes('r src/a.js') && !JSON.stringify(map).includes('100644'));

  // ---- the authenticator --------------------------------------------------------------------------------------
  console.log('\nTwo-factor codes and passwords');
  const rfc = A.base32(Buffer.from('12345678901234567890'));
  check('the code at 59 s is the standard\'s (RFC 6238: 94287082, six digits 287082)', A.codeAt(rfc, 1) === '287082');
  check('the code at 1111111109 s is the standard\'s (07081804)', A.codeAt(rfc, Math.floor(1111111109 / 30)) === '081804');
  check('base32 goes there and back', A.unbase32(A.base32(Buffer.from('harness'))).toString() === 'harness');
  const step = A.checkCode(rfc, '287082', 59000, null);
  check('a code is good once', step === 1 && A.checkCode(rfc, '287082', 59000, step) === null);
  const pw = A.hashPassword('correct horse battery');
  check('a password is checked against its hash, and a wrong one fails', A.checkPassword('correct horse battery', pw) && !A.checkPassword('correct horse batterz', pw));
  check('a short password is refused', A.passwordProblem('short', 'x') !== null && A.passwordProblem('a good long passphrase', 'owner') === null);

  // ---- the book --------------------------------------------------------------------------------------------------
  console.log('\nThe console\'s book: runs, lights, meters, keeping');
  const sha = (ch) => ch.repeat(40);
  const run = (o) => Object.assign({ place: 'local', kind: 'precheck', result: 'pass', started: '2026-01-01T10:00:00Z', seconds: 60, git: { branch: 'feature', commit: sha('a'), tree: sha('b') }, suites: [{ s: 'check:a', r: 'pass', sec: 50 }] }, o);
  check('a good run is taken', B.cleanRun(run()).ok);
  check('a run with a bad commit is refused whole', B.cleanRun(run({ git: { commit: 'x' } })).field === 'git.commit');
  check('a gate run must name its CI run', B.cleanRun(run({ kind: 'gate' })).field === 'github');
  check('direction marks are taken out of a branch name', B.cleanRun(run({ git: { branch: 'a\u202Eb', commit: sha('a') } })).run.git.branch === 'ab');
  const gh = (o) => run(Object.assign({ kind: 'gate', place: 'hosted', github: { run: 7, attempt: 1, repo: 'o/r', event: 'pull_request' } }, o));
  const runs = [
    Object.assign(B.cleanRun(run()).run, { id: 'r1' }),
    Object.assign(B.cleanRun(gh({ started: '2026-01-01T11:00:00Z', git: { branch: 'feature', commit: sha('a'), pr: 5 } })).run, { id: 'r2' }),
    Object.assign(B.cleanRun(gh({ started: '2026-01-01T12:00:00Z', git: { branch: 'main', commit: sha('c'), subject: 'Add a thing (#5)' }, github: { run: 8, attempt: 1, repo: 'o/r', event: 'push' } })).run, { id: 'r3' }),
  ];
  const t = Date.parse('2026-01-01T12:10:00Z');
  let bl = B.builds(runs, [{ commit: sha('c'), at: '2026-01-01T12:05:00Z' }], t, 'main');
  check('one change, four green lights, once its commit is live', bl.length === 1 && ['ours', 'pr', 'main', 'live'].every((k) => bl[0].stages[k].light === 'green'), JSON.stringify(bl[0] && bl[0].stages));
  bl = B.builds(runs, [{ commit: sha('d'), at: '2026-01-01T10:00:00Z' }], Date.parse('2026-01-01T13:30:00Z'), 'main');
  check('a change that passed and is not live 30 minutes on is red', bl[0].stages.live.light === 'red');
  const st = B.stats(runs, t);
  check('the meters count only what the book holds', st.week.runs === 3 && st.week.ourMinutes === 1 && st.week.hostedMinutes === 2);
  const byPlace = Object.fromEntries(st.week.byPlace.map((p) => [p.place, p]));
  check('the week splits by place, and every place is listed (R-14)', st.week.byPlace.length === B.PLACES.length && byPlace.hosted.minutes === st.week.hostedMinutes
    && st.week.byPlace.filter((p) => p.place !== 'hosted').reduce((n, p) => n + p.minutes, 0) === st.week.ourMinutes && st.week.hostedCost === Math.round(st.week.hostedMinutes * B.HOSTED_PER_MIN * 100) / 100);
  const flakyRuns = [Object.assign(B.cleanRun(run()).run, { id: 'f1' }), Object.assign(B.cleanRun(run({ result: 'fail', suites: [{ s: 'check:a', r: 'fail', sec: 3 }] })).run, { id: 'f2' })];
  check('a suite that failed and passed on the same code with the same tools is flaky', B.stats(flakyRuns, t).flaky.length === 1);
  const toolRuns = [Object.assign(B.cleanRun(run()).run, { id: 'm1' }), Object.assign(B.cleanRun(run({ result: 'fail', suites: [{ s: 'check:a', r: 'fail', sec: 3, tail: ['[missing tool] PostgreSQL 18 was not found'] }] })).run, { id: 'm2' })];
  check('a red that names a tool missing on the machine is not flaky (T-12)', B.stats(toolRuns, t).flaky.length === 0);
  const bk = { runs: [Object.assign(run({ started: '2024-01-01T00:00:00Z' }), { id: 'old' }), Object.assign(run({ started: '2025-10-01T00:00:00Z', kind: 'precheck' }), { id: 'pre' })].concat(runs), deploys: [] };
  B.prune(bk, t);
  check('runs past 400 days, and prechecks past 90, are let go', bk.runs.length === 3);

  // ---- the console, end to end ---------------------------------------------------------------------------------
  console.log('\nThe console, end to end');
  let clock = Date.parse('2026-01-01T12:00:00Z');
  let setupCode = '';
  const app = createConsole({ dir: path.join(temp, 'console'), now: () => clock, log: () => {}, project: 'Selftest', onSetupCode: (code) => { setupCode = code; } });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const call = async (method, url, body, extra) => {
    const headers = Object.assign({}, cookie ? { Cookie: cookie } : {}, body !== undefined ? { 'Content-Type': 'application/json', 'X-Harness-Console': '1' } : {}, extra || {});
    const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let json = {};
    try { json = await res.json(); } catch (err) { json = {}; }
    return { status: res.status, json, headers: res.headers };
  };
  try {
    const page = await fetch(base + '/');
    check('the page has a strict policy: no inline script, no other origin', /script-src 'self'/.test(page.headers.get('content-security-policy') || '') && page.headers.get('x-frame-options') === 'DENY');
    check('a setup code is shown only to the console\'s own log', /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(setupCode));
    let r = await call('POST', '/api/setup/start', { setup: 'AAAA-BBBB-CCCC', name: 'owner', password: 'a good long passphrase' });
    check('a wrong setup code is refused', r.status === 403);
    r = await call('POST', '/api/setup/start', { setup: setupCode, name: 'owner', password: 'short' });
    check('a weak password is refused', r.status === 400 && r.json.reason === 'weak-password');
    r = await call('POST', '/api/setup/start', { setup: setupCode, name: 'owner', password: 'a good long passphrase' });
    const secret = r.json.secret;
    check('the owner gets an authenticator key', r.status === 200 && /^[A-Z2-7]{32}$/.test(secret) && /^otpauth:\/\/totp\//.test(r.json.uri));
    const codeNow = () => A.codeAt(secret, Math.floor(clock / 30000));
    r = await call('POST', '/api/setup/finish', { setup: setupCode, code: codeNow() });
    check('the owner is made and signed in', r.status === 200 && /^hc_session=/.test(cookie));
    r = await call('POST', '/api/setup/start', { setup: setupCode, name: 'other', password: 'another long passphrase' });
    check('a second owner cannot be made', r.status === 409);
    r = await call('GET', '/api/board');
    check('the owner reads the board', r.status === 200 && r.json.ok && Array.isArray(r.json.builds));
    r = await call('POST', '/api/keys', { name: 'ci', code: codeNow() });
    check('a code already used cannot make a key', r.status === 403);
    clock += 30000;
    r = await call('POST', '/api/keys', { name: 'ci', code: codeNow() });
    const key = r.json.key;
    check('a fresh code makes a runner key, shown once', r.status === 201 && A.KEY_SHAPE.test(key) && !JSON.stringify((await call('GET', '/api/board')).json).includes(key));
    const saved = cookie;
    cookie = '';
    r = await call('GET', '/api/board');
    check('a stranger cannot read the board', r.status === 401);
    r = await fetch(base + '/api/keys', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: saved }, body: JSON.stringify({ name: 'x', code: '123456' }) });
    check('a POST without the console\'s header is refused (another site\'s form)', r.status === 403);
    r = await fetch(base + '/api/keys', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Harness-Console': '1', Origin: 'https://evil.example', Cookie: saved }, body: '{}' });
    check('a POST from another origin is refused', r.status === 403);
    cookie = saved;
    const opts = { url: base, key, direct: true };
    let sr = await S.send(B.cleanRun(run({ started: new Date(clock).toISOString(), result: 'running', ref: 'ab'.repeat(12), suites: [] })).run, opts);
    check('a runner key sends a run', sr.ok && sr.status === 201);
    sr = await S.send(B.cleanRun(run({ started: new Date(clock).toISOString(), ref: 'ab'.repeat(12) })).run, opts);
    r = await call('GET', '/api/board');
    check('its second post replaces its first', sr.ok && r.json.runs.length === 1 && r.json.runs[0].result === 'pass');
    sr = await S.send({ place: 'mars' }, opts);
    check('a run of the wrong shape is refused whole', sr.status === 400 && sr.field === 'place');
    sr = await S.send(B.cleanRun(run()).run, { url: base, key: 'hk_' + 'x'.repeat(43), direct: true });
    check('an unknown key is refused', sr.status === 401);
    const mapOk = await S.putMap(map, opts);
    const got = await S.getMap(opts);
    check('the read map goes up and comes back', mapOk.ok && got.ok && S.expandMap(got.map).has('check:a'));
    check('a deploy is recorded', (await S.sendDeploy(sha('a'), opts)).ok);
    const keyId = (await call('GET', '/api/board')).json.keys[0].id;
    clock += 30000;
    r = await call('POST', '/api/keys/revoke', { id: keyId, code: codeNow() });
    const revokedAt = clock;
    sr = await S.send(B.cleanRun(run()).run, opts);
    check('a cancelled key stops at once', r.status === 200 && sr.status === 401);
    r = await call('POST', '/api/signout', {});
    check('sign-out ends the session', r.status === 200 && (await call('GET', '/api/board')).status === 401);
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await call('POST', '/api/signin', { name: 'owner', password: 'wrong password here', code: '000000' })).status;
    check('ten failed sign-ins wait 15 minutes', last === 429);
    clock += 16 * 60000;
    r = await call('POST', '/api/signin', { name: 'owner', password: 'a good long passphrase', code: codeNow() });
    check('the owner signs in again after the wait', r.status === 200);
    await app.flush();
    const bookText = fs.readFileSync(path.join(temp, 'console', 'console.json'), 'utf8');
    check('the book keeps no key, no session token and no password', !bookText.includes(key) && !bookText.includes('a good long passphrase') && !bookText.includes(cookie.split('=')[1]));
    clock = revokedAt + 7 * 86400000 - 30000;
    await call('POST', '/api/signin', { name: 'owner', password: 'a good long passphrase', code: codeNow() });
    check('cancelled keys stay in the trash for seven full days', (await call('GET', '/api/board')).json.keys.some((k) => k.id === keyId));
    clock += 30000;
    const expired = (await call('GET', '/api/board')).json;
    check('seven-day trash expiry preserves the run history', !expired.keys.some((k) => k.id === keyId) && expired.runs.length === 1);
    await app.flush();
    check('trash expiry is saved to disk', !JSON.parse(fs.readFileSync(path.join(temp, 'console', 'console.json'), 'utf8')).keys.some((k) => k.id === keyId));
  } finally {
    await new Promise((r) => server.close(r));
  }

  // ---- the installer and the precheck in a real repository -----------------------------------------------------
  console.log('\nThe installer and the precheck, in a fresh repository');
  const repo = path.join(temp, 'repo');
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'test'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'src', 'a.js'), 'module.exports = 1;\n');
  fs.writeFileSync(path.join(repo, 'src', 'b.js'), 'module.exports = 2;\n');
  fs.writeFileSync(path.join(repo, 'test', 'unit.cjs'), "const fs = require('fs'); fs.mkdirSync('data', { recursive: true }); fs.writeFileSync('data/x', '1'); if (require('../src/a.js') !== 1) process.exit(1); console.log('unit ok');\n");
  fs.writeFileSync(path.join(repo, 'test', 'other.cjs'), "if (require('../src/b.js') !== 2) process.exit(1); console.log('other ok');\n");
  fs.writeFileSync(path.join(repo, 'test', 'auth.cjs'), "console.log('auth ok');\n");
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'demo', private: true, scripts: { 'check:unit': 'node test/unit.cjs', 'check:other': 'node test/other.cjs', 'check:auth': 'node test/auth.cjs' } }, null, 2) + '\n');
  sh(repo, 'git', ['init', '-q', '-b', 'main']);
  sh(repo, 'git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '-A']);
  sh(repo, 'git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'start']);
  const first = plan(repo, { project: 'Demo' });
  for (const row of first.rows) row.write();
  const cfg = JSON.parse(fs.readFileSync(path.join(repo, 'harness.config.json'), 'utf8'));
  check('the installer finds the check: suites, and picks the auth one to run every push', cfg.suites.length === 3 && cfg.alwaysRun.join() === 'check:auth');
  check('it adds the scripts, the workflow, the template, CLAUDE.md and the ignores', ['harness/bin/precheck.mjs', '.github/workflows/harness.yml', '.github/pull_request_template.md', 'CLAUDE.md', 'PROJECT-LESSONS.md'].every((f) => fs.existsSync(path.join(repo, f)))
    && /harness:check/.test(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')) && /\.harness\//.test(fs.readFileSync(path.join(repo, '.gitignore'), 'utf8')));
  fs.writeFileSync(path.join(repo, 'CLAUDE.md'), fs.readFileSync(path.join(repo, 'CLAUDE.md'), 'utf8') + '\nmy own line\n');
  const again = plan(repo, { project: 'Demo' });
  check('a second install replaces only harness/ and keeps the project\'s files', again.rows.length === 1 && again.rows[0].file === 'harness/');
  sh(repo, 'git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '-A']);
  sh(repo, 'git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'harness']);
  sh(repo, 'git', ['branch', 'base']);
  {
    // LANES (P-41): on a clean checkout two suites run side by side, one in a worktree of the commit, rows in picked
    // order, the worktrees gone after; HARNESS_LANES picks the count, and 1 stays 1.
    const lr = path.join(temp, 'repo-lanes');
    // a clone keeps the committed LF bytes on Windows too, whatever core.autocrlf the machine sets (Git for Windows
    // turns it on): the precheck's checkout byte check refuses a converted clone, as it should
    sh(temp, 'git', ['-c', 'core.autocrlf=false', 'clone', '-q', '--config', 'core.autocrlf=false', repo, lr]);
    const lp = spawnSync(process.execPath, [path.join(lr, 'harness', 'bin', 'precheck.mjs'), '--no-send', 'check:unit', 'check:other'], { cwd: lr, encoding: 'utf8', env: Object.assign({}, process.env, { HARNESS_KEY: '', HARNESS_URL: '', NODE_OPTIONS: '', HARNESS_LANES: '2' }) });
    const lrun = (() => { try { return JSON.parse(fs.readFileSync(path.join(lr, '.harness', 'runs.jsonl'), 'utf8').trim().split('\n').pop()); } catch (err) { return {}; } })();
    check('lanes: two suites side by side on a clean checkout, rows in picked order, the lane worktrees gone after (P-41)', lp.status === 0 && /lanes: up to 2 suites at once/.test(lp.stdout) && /starts in lane 1/.test(lp.stdout)
      && lrun.lanes === 2 && (lrun.suites || []).map((x) => x.s + ' ' + x.r).join() === 'check:unit pass,check:other pass' && !fs.existsSync(PC.laneHome(lr)) && sh(lr, 'git', ['worktree', 'list']).trim().split('\n').length === 1, lp.stdout.slice(-800) + lp.stderr.slice(-300));
    check('lanes: 4 on 16 threads or more, 1 below that and on Windows, --lanes then HARNESS_LANES (P-41)', PC.laneCount({}, 28, {}, 'linux') === 4 && PC.laneCount({}, 8, {}, 'linux') === 1 && PC.laneCount({}, 28, {}, 'win32') === 1
      && PC.laneCount({ lanes: 2 }, 28, { HARNESS_LANES: '1' }, 'linux') === 2 && PC.laneCount({}, 28, { HARNESS_LANES: '1' }, 'linux') === 1 && PC.laneCount({}, 28, { HARNESS_LANES: '9' }, 'linux') === 4);
    fs.rmSync(lr, { recursive: true, force: true });
  }
  {
    // a pass lost to another identity is named once, by the part that differs (P-36); a match, an old pass or an
    // always-run suite is not counted
    const fpA = { schema: 2, complete: true, node: 'v1', keys: 'k1' }, fpB = { schema: 2, complete: true, node: 'v2', keys: 'k1' };
    const at = new Date(Date.now() - 3600e3).toISOString(), old = new Date(Date.now() - 48 * 3600e3).toISOString();
    const bk = { 'check:a': { result: 'pass', at, fp: fpA }, 'check:b': { result: 'pass', at, fp: fpB }, 'check:c': { result: 'pass', at: old, fp: fpA }, 'check:s': { result: 'pass', at, fp: fpA } };
    const kl = PC.keepLost(['check:a', 'check:b', 'check:c', 'check:s'], bk, fpB, Date.now(), 24, new Set(['check:s']));
    check('a run that keeps no pass because the identity changed names the part (P-4)', kl && kl.suites === 1 && kl.parts[0][0] === 'node' && PC.keepLost(['check:b'], bk, fpB, Date.now(), 24) === null, JSON.stringify(kl));
  }
  // Keep a real candidate delta: selection must still include unit before testing proof reuse.
  fs.appendFileSync(path.join(repo, 'src', 'a.js'), '\n// candidate delta\n');
  const pre = (args, env) => spawnSync(process.execPath, [path.join(repo, 'harness', 'bin', 'precheck.mjs'), '--no-send', '--base', 'base'].concat(args || []), { cwd: repo, encoding: 'utf8', env: Object.assign({}, process.env, { HARNESS_KEY: '', HARNESS_URL: '', NODE_OPTIONS: '', HARNESS_LANES: '1' }, env || {}) });
  fs.mkdirSync(path.join(repo, 'data'));
  fs.writeFileSync(path.join(repo, 'data', 'mine.txt'), 'local state');
  let p = pre();
  check('the first run runs every suite (no read map yet) and passes', p.status === 0 && /3 of 3 suites/.test(p.stdout), p.stdout.slice(-400) + p.stderr.slice(-400));
  check('the data folder this machine had comes back as it was', fs.readFileSync(path.join(repo, 'data', 'mine.txt'), 'utf8') === 'local state' && !fs.existsSync(path.join(repo, 'data', 'x')));
  const liveF = path.join(repo, '.harness', 'live.json');
  const liveJ = fs.existsSync(liveF) ? JSON.parse(fs.readFileSync(liveF, 'utf8')) : {};
  check('the run leaves its live file for the logic map: ended, with its result and every suite\'s state', liveJ.v === 1 && liveJ.state === 'done' && liveJ.result === 'pass' && liveJ.running === null && Array.isArray(liveJ.suites) && liveJ.suites.length === 3 && liveJ.suites.every((x) => x.state === 'pass'), JSON.stringify(liveJ).slice(0, 400));
  const hooks = typeof Module.registerHooks === 'function';
  const whole = P.fingerprint({}, []).complete;
  p = pre();
  if (hooks && whole) check('a second run on unchanged files keeps the passes (alwaysRun still runs)', p.status === 0 && /check:auth \(runs on every push/.test(p.stdout) && !/check:unit \(/.test(p.stdout), p.stdout.slice(-600));
  else check(hooks ? 'this machine\'s identity cannot be read whole (no font inventory, or Windows), so every suite runs again (never a guess)' : 'this Node cannot report module loads, so every suite runs again (never a guess)', p.status === 0 && /check:unit \(/.test(p.stdout), p.stdout.slice(-1800) + p.stderr.slice(-300));
  fs.writeFileSync(path.join(repo, 'src', 'a.js'), 'module.exports = 1; // changed\n');
  p = pre(['--dry', '--why']);
  check('a changed file picks the suite that read it, and not the one that did not', /check:unit\s+it read src\/a\.js/.test(p.stdout) && (!hooks || !/check:other\s+(it read|no read map)/.test(p.stdout)), p.stdout.slice(-600));
  fs.writeFileSync(path.join(repo, 'test', 'other.cjs'), "console.log('  skip  the part that needs a browser (none here)');\n");
  p = pre(['check:other']);
  check('a suite that skipped a part is not a pass', p.status === 1 && /NOT RUN IN FULL/.test(p.stdout));
  cfg.refuseOnEnv = ['PRODUCTION_HOST'];
  fs.writeFileSync(path.join(repo, 'harness.config.json'), JSON.stringify(cfg));
  p = pre([], { PRODUCTION_HOST: '1' });
  check('it refuses to run on a production host', p.status === 2 && /production host/.test(p.stderr));

  // A suite sees a named list of variables, never a key (R-11), and what it leaves in its temp folder is named and
  // removed (T-32).
  fs.writeFileSync(path.join(repo, 'test', 'leak.cjs'), "const fs = require('fs'), os = require('os'), path = require('path'); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-')); fs.writeFileSync(path.join(d, 'Cookies'), 'x'); fs.writeFileSync(path.join(os.tmpdir(), '.org.chromium.Chromium.Ab12Cd'), 'shm'); console.log('tmp mode ' + (fs.statSync(os.tmpdir()).mode & 0o7777).toString(8)); console.log('left at ' + d); console.log('seen: ' + JSON.stringify(Object.entries(process.env).filter(([, v]) => String(v).includes('dummy-')).map(([k]) => k))); console.log('mine: ' + process.env.MY_SETTING);\n");
  const pk = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
  pk.scripts['check:leak'] = 'node test/leak.cjs';
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify(pk, null, 2) + '\n');
  cfg.refuseOnEnv = [];
  cfg.suites = cfg.suites.concat(['check:leak']);
  cfg.suiteEnv = ['MY_SETTING'];
  fs.writeFileSync(path.join(repo, 'harness.config.json'), JSON.stringify(cfg));
  p = pre(['check:leak'], { HARNESS_KEY: 'dummy-hk', harness_key: 'dummy-lc', GH_TOKEN: 'dummy-gh', A_NEW_CLOUD_TOKEN: 'dummy-new', MY_SETTING: 'plain' });
  const leftAt = (/left at (\S+)/.exec(p.stdout) || [])[1] || '';
  check('a suite sees no key, in any case, and sees a variable the config names', /seen: \[\]/.test(p.stdout) && /mine: plain/.test(p.stdout), p.stdout.slice(-500) + p.stderr.slice(-300));
  check('what a suite leaves in its temp folder fails it, is named (not Chrome\'s own scratch) and removed, and the run\'s temp folder goes with the run', p.status === 1 && (process.platform === 'win32' || /tmp mode 1777/.test(p.stdout)) && /check:leak left 1 file \(\d+ KB\) in its temp folder, removed now, so it FAILS/.test(p.stdout) && !/Chromium/.test(p.stdout) && leftAt && !fs.existsSync(leftAt) && !fs.existsSync(path.dirname(path.dirname(leftAt))), leftAt + ' ' + p.stdout.slice(-400));
  {
    // A suite's own clean-up: stop a process that ignores SIGTERM and wait for it, then remove its folder (T-32).
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-stop-'));
    const kid = spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); require("fs").writeFileSync(process.argv[1] + "/f", "x"); setInterval(() => {}, 1000);', dir], { stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 300));
    const stopped = await stopProcess(kid, 500);
    check('a file that kills Chrome bare is named, a server killed beside it is not (T-32)', chromeKillsWithoutStop("const c = spawn(CHROME, [`--user-data-dir=${p}`]);\nc.kill();\n").length === 2 && chromeKillsWithoutStop("const s = spawn(node, ['server.js']);\nconst c = spawn(CHROME, [`--user-data-dir=${p}`]);\nawait stopProcess(c);\nfunction f() { const s = spawn(node, []); s.kill(); }\n").length === 0);
    check('stopProcess waits until a process that ignores SIGTERM is gone, and removeTree then leaves nothing', stopped && kid.exitCode === null && (process.platform === 'win32' ? ['SIGTERM', 'SIGKILL'].includes(kid.signalCode) : kid.signalCode === 'SIGKILL') && removeTree(dir) && !fs.existsSync(dir), String(kid.signalCode));
  }
  if (process.platform === 'linux') {
    // T-32: a launcher killed hard leaves nothing running; the watchdog its first import of suite-env started stops it
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-orphan-'));
    try {
      const lib = new URL('../bin/suite-env.mjs', import.meta.url).href;
      fs.writeFileSync(path.join(dir, 'launch.mjs'), "import { spawn } from 'node:child_process';\nconst { ORPHAN_LOG: at } = await import(" + JSON.stringify(lib) + ");\nconst k = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });\nconsole.log(k.pid + ' ' + at);\nsetInterval(() => {}, 1000);\n");
      // the launcher's temp folder is this test's own, so the watchdog's log goes with it (a suite removes what it
      // makes, CI-454)
      const L = spawn(process.execPath, [path.join(dir, 'launch.mjs')], { stdio: ['ignore', 'pipe', 'ignore'], env: Object.assign({}, process.env, { TMPDIR: dir, TMP: dir, TEMP: dir }) });
      const [kid, logAt] = await new Promise((res) => L.stdout.once('data', (d) => { const [k, ...f] = String(d).trim().split(' '); res([Number(k), f.join(' ')]); }));
      await new Promise((r) => setTimeout(r, 1600));
      const before = fs.existsSync(logAt) ? fs.readFileSync(logAt, 'utf8').length : 0;
      L.kill('SIGKILL');
      const live = () => { try { return !/\) Z /.test(fs.readFileSync('/proc/' + kid + '/stat', 'utf8')); } catch (e) { return false; } };
      const said = () => (fs.existsSync(logAt) ? fs.readFileSync(logAt, 'utf8').slice(before) : '');
      for (let i = 0; i < 40 && (live() || !said().includes('launcher ' + L.pid + ' ')); i++) await new Promise((r) => setTimeout(r, 250));
      const alive = live();
      if (alive) { try { process.kill(kid, 'SIGKILL'); } catch (e) { /* gone */ } }
      check('a launcher killed hard leaves nothing running, and the watchdog writes down what it stopped (T-32)', !alive && new RegExp('stopped what it left: ' + kid + ' ').test(said()), JSON.stringify({ alive, said: said() }));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  {
    // The lessons check (D-12) on a project's own lessons file: a stale holder and a missing "held by" are red.
    const ld = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-lessons-'));
    fs.writeFileSync(path.join(ld, 'package.json'), JSON.stringify({ scripts: { 'check:a': 'node a.js' } }));
    fs.writeFileSync(path.join(ld, 'L.md'), '# Rules\n\n- **A-1. Fine.** Why. *Held by:* `check:a`.\n- **A-2. Stale.** Why. *Held by:* `check:gone`.\n- **A-3. Unheld.** Why.\n');
    const run = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/lessons-check.mjs', import.meta.url)), '--root', ld, '--file', 'L.md', '--dir', 'lessons', ...a], { encoding: 'utf8' });
    const first = run('--write'), out = first.stdout;
    check('the lessons check finds a lesson held by a check that is gone and one that says nothing holds it, and writes its index (D-12)', first.status === 1 && /A-2 is held by check:gone/.test(out) && /A-3 does not say what holds it/.test(out) && fs.existsSync(path.join(ld, 'lessons', 'INDEX.md')) && !/A-1/.test(out.split('FAIL').slice(1).join('')), out.slice(-600));
    const indexBefore = fs.readFileSync(path.join(ld, 'lessons', 'INDEX.md'), 'utf8');
    const windowsLessons = fs.readFileSync(path.join(ld, 'L.md'), 'utf8').replace(/\n/g, '\r\n');
    fs.writeFileSync(path.join(ld, 'L.md'), windowsLessons);
    const windowsRun = run('--write');
    check('CRLF lessons retain the same index and reject stale and missing holders (D-12)', windowsRun.status === 1 && /A-2 is held by check:gone/.test(windowsRun.stdout) && /A-3 does not say what holds it/.test(windowsRun.stdout) && fs.readFileSync(path.join(ld, 'lessons', 'INDEX.md'), 'utf8') === indexBefore, windowsRun.stdout.slice(-600));
    fs.rmSync(ld, { recursive: true, force: true });
  }
  {
    // The clean code check (D-13) on a scratch repository: a file that keeps the standard passes, and a file with no
    // header, an uncommented function, a configured name and a dated note is red, every fault named by its line.
    const cd = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-clean-'));
    try {
      spawnSync('git', ['init', '-q'], { cwd: cd });
      fs.writeFileSync(path.join(cd, 'code-standard.json'), JSON.stringify({ names: ['\\bAlice\\b'] }));
      fs.writeFileSync(path.join(cd, 'good.js'), '// good.js: a small file that says what it is for.\n// Flow: nothing calls it; it holds one constant.\n// Works with: nothing else.\n// The answer the test reads, a plain number.\nconst ANSWER = 42;\n');
      const cc = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/clean-code.mjs', import.meta.url)), '--root', cd, ...a], { encoding: 'utf8' });
      const clean = cc();
      const day = ['2026', '01', '02'].join('-');
      fs.writeFileSync(path.join(cd, 'bad.js'), 'function f() { return 1; }\n' + '/' + '/ asked by Alice on ' + day + '\n');
      const red = cc('--all'), said = red.stdout + red.stderr;
      check('the clean code check passes a file that keeps the standard and names each fault of one that does not (D-13)', clean.status === 0 && red.status === 1 && /bad\.js:1 the header must say/.test(said) && /f\(\) needs a comment/.test(said) && /bad\.js:2 a person's name/.test(said) && /bad\.js:2 a history note/.test(said) && !/good\.js/.test(said), said.slice(-600));
    } finally { fs.rmSync(cd, { recursive: true, force: true }); }
  }
  check('a config that would hand a suite a key is refused', checkConfig({ suites: [], suiteEnv: ['DEPLOY_TOKEN'] }).problems.length === 1 && checkConfig({ suites: [], suiteEnv: ['MY_SETTING'] }).problems.length === 0);

  // An upgrade says which version is there and which it brings, refuses a downgrade, and adds only missing settings.
  const same = upgradeInfo(repo);
  check('an install records its version, and installing the same version again is a refresh', same.from && same.from === same.to && same.same && !same.downgrade, JSON.stringify(same));
  const vfile = path.join(repo, 'harness', 'VERSION.json');
  const vtext = fs.readFileSync(vfile, 'utf8');
  fs.writeFileSync(vfile, JSON.stringify({ kit: 'The Harness Kit', version: '1.0.0' }));
  const older = upgradeInfo(repo);
  check('an upgrade from an older version lists each newer version\'s changes and steps by hand', !older.downgrade && older.changes.length >= 1 && older.changes.every((c) => c.byHand.length) && older.changes[0].version === older.to, JSON.stringify(older.changes.map((c) => c.version)));
  fs.writeFileSync(vfile, JSON.stringify({ kit: 'The Harness Kit', version: '99.0.0' }));
  const down = spawnSync(process.execPath, [path.join(KIT, 'install.mjs'), '--target', repo, '--dry'], { encoding: 'utf8' });
  check('a newer kit is never replaced by an older one unless asked', upgradeInfo(repo).downgrade && down.status === 3 && /--allow-downgrade/.test(down.stderr), down.status + ' ' + down.stderr);
  fs.writeFileSync(vfile, vtext);
  const c2 = JSON.parse(fs.readFileSync(path.join(repo, 'harness.config.json'), 'utf8'));
  delete c2.suiteEnv;
  c2.freshHours = 12;
  fs.writeFileSync(path.join(repo, 'harness.config.json'), JSON.stringify(c2));
  const miss = upgradeInfo(repo);
  const addRows = plan(repo, { project: 'Demo', addConfigKeys: true }).rows.filter((r) => r.file === 'harness.config.json');
  for (const r of addRows) r.write();
  const c3 = JSON.parse(fs.readFileSync(path.join(repo, 'harness.config.json'), 'utf8'));
  check('a setting new in this version is named, and added with its default only when asked, keeping every value there', miss.configMissing.includes('suiteEnv') && addRows.length === 1 && Array.isArray(c3.suiteEnv) && c3.freshHours === 12, JSON.stringify([miss.configMissing, c3]));

  // ---- what a run costs -----------------------------------------------------------------------------------------
  console.log('\nWhat a run costs');
  {
    const ok = (cond, name) => check(name, !!cond);
    // WHAT A SUITE COSTS (LESSONS.md P-26): the meter counts a tree from when it starts, a process born later in
    // full, and
    // never the watcher itself; budgets come from three runs; faults name the budget or the threads; slots are shared.
    const C = await import('../bin/suite-cost.mjs');
    ok(JSON.stringify(C.parseStat('42 (a b) c) S 7 1 1 0 -1 0 0 0 0 0 150 50 0 0 20 0 1 0 777')) === '{"pid":42,"ppid":7,"cpu":200,"kids":0,"start":777}', 'a stat line with a ") " in its name is read from its last ")", its start time too');
    const tbl = (rows) => new Map(rows.map(([pid, ppid, cpu, kids = 0]) => [pid, { pid, ppid, cpu, kids }]));
    ok([...C.treeOf(tbl([[1, 0, 0], [2, 1, 0], [3, 2, 0], [4, 9, 0]]), 1)].sort().join() === '1,2,3', 'a tree is its root and everything under it');
    let clock = 0, table = tbl([[10, 1, 500], [11, 10, 300]]);
    const m = C.meter(10, { read: () => table, now: () => clock, self: 99 });
    m.start();                                   // the first sample notes 800 ticks already used: none counted
    clock = 2000; table = tbl([[10, 1, 600], [11, 10, 500], [12, 11, 200], [99, 10, 999]]);   // +100, +200, a new 200, the watcher
    m.sample();
    clock = 4000; table = tbl([[10, 1, 700], [11, 10, 500, 200]]);   // +100; 12 ended and 11 reaped its 200
    const got = m.stop();
    ok(got.cpuSec === 6 && got.wallSec === 4 && got.avg === 1.5 && got.peak === 2.5, 'the meter counts from its start, a new process in full, a reaped one through its parent, never itself: ' + JSON.stringify(got));
    const runs = (n, cpuSec, avg = 1) => Array.from({ length: n }, () => ({ s: 'check:x', cost: { cpuSec, wallSec: 60, avg } }));
    const costHome = path.join(temp, 'complete-costs');
    fs.mkdirSync(costHome);
    const costFile = path.join(costHome, 'runs.jsonl');
    const costRow = (r, cpuSec) => ({ s: 'check:complete', r, cost: { cpuSec, wallSec: cpuSec, avg: 1 } });
    const history = [{ suites: ['fail', 'cancelled', 'kept'].map((r) => costRow(r, 1)) }, { stress: 2, suites: [costRow('pass', 1)] }, { suites: [costRow('pass', 100), costRow('pass', 120)] }].map(JSON.stringify).join('\n');
    fs.writeFileSync(costFile, history);
    const complete = costsHere(costHome).get('check:complete');
    ok(complete.n === 2 && complete.cpuSec === 120 && C.budgetOf(complete) === null, 'incomplete and stress work cannot establish the CPU budget');
    ok(fs.readFileSync(costFile, 'utf8') === history, 'failed cost evidence is kept unchanged');
    fs.appendFileSync(costFile, '\n' + JSON.stringify({ suites: [costRow('pass', 110)] }));
    const ready = costsHere(costHome).get('check:complete');
    ok(ready.n === 3 && C.budgetOf(ready) === 165 && C.faultsOf('check:complete', { cpuSec: 166 }, ready).length === 1, 'three complete passes establish the unchanged budget and still catch regressions');
    const two = C.usualCosts(runs(2, 100)).get('check:x'), three = C.usualCosts(runs(3, 100)).get('check:x');
    ok(C.budgetOf(two) === null && C.budgetOf(three) === 150 && C.budgetOf(C.usualCosts(runs(3, 5)).get('check:x')) === C.BUDGET_FLOOR_SEC, 'a budget waits for three runs, is 1.5 times the usual, never under the floor');
    ok(C.faultsOf('check:x', { cpuSec: 151, avg: 1, peak: 2 }, three).length === 1 && C.faultsOf('check:x', { cpuSec: 150, avg: 1, peak: 2 }, three).length === 0
      && C.faultsOf('check:y', { cpuSec: 300, avg: 6.5, peak: 9 }, undefined).length === 0 && /threads busy/.test(C.notesOf('check:y', { cpuSec: 300, avg: 6.5, peak: 9 })[0] || '') && C.notesOf('check:y', { cpuSec: 20, avg: 9, peak: 9 }).length === 0,
      'a suite over its budget is a fault; above four threads on average is a note, never a fault; a short one gets neither');
    ok(C.isHeavy(C.usualCosts(runs(3, 300, 2.9)).get('check:x')) && !C.isHeavy(three), 'a suite that averages two threads or more is heavy');
    // THE IDLE WAIT (rule T-37): a needs-idle suite starts once enough cores are idle, waits while they are not, and
    // past
    // its most it starts anyway and says so; it is never skipped
    {
      let t = 0; const seq = [0.4, 0.8, 2.6], said = [];
      ok(C.strictNeed(14, 28) === 27 && C.strictNeed(0, 28) === 14 && C.busyFloor(14, 28) === 7 && C.busyFloor(0, 28) === 14,
        'a strict idle wait counts the run\'s own load, and a mid-run watch knows what its own load leaves idle');
      ok(C.stressFor('vr', 27, ['vr'], 28) === 14 && C.stressFor('other', 27, ['vr'], 28) === 27 && C.stressFor('vr', 5, ['vr'], 28) === 5
        && C.stressFor('vr', 3, ['vr'], 4) === 2 && C.stressFor('vr', 1, ['vr'], 2) === 1 && C.stressFor('vr', 0, ['vr'], 28) === 0,
        'a needs-idle suite under stress gets at most the load the gate lets beside it (28 threads, 27 asked: 14); others get all of it');
      ok(C.idleNeed(28) === 14 && C.idleNeed(4) === 2 && C.idleNeed(2) === 1 && C.idleNeed(1) === 1, 'the idle wait needs half the machine, not a fixed 2 (28 threads: 14; 4: 2; 2: 1)');
      const w = await C.waitIdle('check:vr', { need: 2, maxMs: 60000, now: () => t, sample: async () => { t += 3000; return seq.shift(); }, say: (m) => said.push(m) });
      ok(!w.gaveUp && w.idle === 2.6 && w.waitedMs === 9000 && said.length === 2 && /waits for 2 idle cores/.test(said[0]) && /starts/.test(said[1]), 'a needs-idle suite waits for its idle cores, says once what it waits for, and starts when they come: ' + JSON.stringify(w));
      t = 0; const said2 = [];
      const g = await C.waitIdle('check:vr', { need: 2, maxMs: 10000, now: () => t, sample: async () => { t += 3000; return 0.1; }, say: (m) => said2.push(m) });
      ok(g.gaveUp && g.waitedMs >= 10000 && /starts after/.test(said2[said2.length - 1]), 'past its most it starts anyway and says the machine stayed busy');
      {
        // T-37: the wait names what holds the cores, outside its own tree, busiest first, at its start and when it
        // gives up
        const t0 = new Map([[10, { pid: 10, ppid: 1, cpu: 0, start: 5 }], [11, { pid: 11, ppid: 1, cpu: 50, start: 6 }], [20, { pid: 20, ppid: 1, cpu: 0, start: 7 }], [21, { pid: 21, ppid: 20, cpu: 0, start: 8 }], [30, { pid: 30, ppid: 1, cpu: 0, start: 9 }]]);
        const t1 = new Map([[10, { pid: 10, ppid: 1, cpu: 300, start: 5 }], [11, { pid: 11, ppid: 1, cpu: 60, start: 6 }], [20, { pid: 20, ppid: 1, cpu: 0, start: 7 }], [21, { pid: 21, ppid: 20, cpu: 900, start: 8 }], [30, { pid: 30, ppid: 1, cpu: 900, start: 99 }]]);
        let k = 0;
        const held = await C.otherWork({ ms: 3000, root: 20, read: () => [t0, t1][k++], cmds: () => [{ pid: 10, cmd: 'blender -b scene.blend' }], wait: async () => {} });
        let tt = 0; const told = [];
        await C.waitIdle('check:vr', { need: 2, maxMs: 6000, now: () => tt, sample: async () => { tt += 3000; return 0.5; }, say: (m) => told.push(m), strict: true, who: async () => held });
        ok(held.length === 1 && held[0].pid === 10 && held[0].cores === 1 && C.otherWorkText(held) === 'held by 10 1 cores (blender -b scene.blend)'
          && told.filter((m) => /held by 10 1 cores/.test(m)).length === 2 && C.otherWorkText([]) === 'no single process outside this run used a core',
          'the idle wait names what holds the cores (own tree, a reused pid and a sliver left out): ' + JSON.stringify([held, told]));
      }
      {
        // the run's own tree is never other work (P-36): 3 idle of 28 with the run using 25 is quiet; using 14, busy
        const fake = (mine) => { let t = 0, ticks = 0; return { now: () => t, own: () => ticks, sample: async () => { await new Promise((r) => setTimeout(r, 2)); t += 1000; ticks += mine * 100; return 3; } }; };
        const a = fake(25), b = fake(14);
        const wa = C.watchIdle({ floor: 7, everyMs: 1, cores: 28, ...a }), wb = C.watchIdle({ floor: 7, everyMs: 1, cores: 28, ...b });
        await new Promise((r) => setTimeout(r, 30));
        const sa = await wa.stop(), sb = await wb.stop();
        ok(!sa.busy && sa.other === 0 && sb.busy && sb.other === 11, 'a mid-run watch counts only work outside the run\'s own tree (its suite and its stress) as other work: ' + JSON.stringify([sa, sb]));
      }
      {
        // CI-419 / T-37: a process once in the run's tree stays its own while it lives (Chrome's GPU process left to
        // init as
        // its browser closes), a reaped child is counted once, a short child whose whole life fell between samples is
        // counted through its reaper, and a reused pid is never the run's
        const P = (pid, ppid, cpu, kids = 0, start = pid) => [pid, { pid, ppid, cpu, kids, start }];
        const tables = [
          new Map([P(1, 0, 10), P(2, 1, 100), P(3, 2, 500)]),
          new Map([P(1, 0, 10), P(2, 1, 110), P(3, 2, 600)]),
          new Map([P(1, 0, 10, 110), P(3, 999, 700), P(999, 0, 0)]),
          new Map([P(1, 0, 10, 150), P(3, 500, 50, 0, 99), P(500, 0, 0), P(999, 0, 0, 800)]),
        ];
        let i = 0;
        const own = C.ownMeter(1, () => tables[Math.min(i++, tables.length - 1)]);
        const seen = [own(), own(), own(), own()];
        let j = 0;
        const fresh = [1, 2, 3].map(() => C.ownTicks(1, () => tables[j++]));
        ok(seen.join() === '0,110,210,250' && fresh[1] - fresh[0] === 110 && fresh[2] < fresh[1] && C.ownMeter(7, () => tables[0])() === null,
          'the run\'s own ticks keep a process that left its tree, count a reaped child once and a reused pid never (read afresh, the tree fell by ' + (fresh[1] - fresh[2]) + '): ' + seen.join());
      }
      ok(C.needsIdleOf('{"suites":["check:a"]}').join() === 'check:a' && C.needsIdleOf('["check:b"]').join() === 'check:b' && C.needsIdleOf('nonsense').length === 0 && C.needsIdleOf(null).length === 0, 'the needs-idle list reads as an object or a list, and nothing from nonsense');
    }
    {
      // P-47: the stress guard and the gate watch read the process table and the free memory; P-46: a stopping run
      // ends the idle wait
      const procs = [{ pid: 5, cmd: '/home/runner/bin/Runner.Worker spawnclient 1 2' }, { pid: 6, cmd: '/opt/blender/blender -b a.blend' }];
      const why = C.stressBlocked({ patterns: ['(^|[\\\\/ ])blender( |$)'], floorMB: 4096, read: () => procs, mem: () => 1024, self: 1 });
      const none = C.stressBlocked({ patterns: [], floorMB: 4096, read: () => [], mem: () => 8192, self: 1 });
      ok(why.length === 3 && !none.length && C.gateJobs(() => procs, 5).length === 0 && C.memAvailableMB('MemAvailable: 1048576 kB') === 1024,
        'a stress run names each reason it may not start: a gate job, a heavy job, memory under the floor (P-47)');
      let seenJobs = null;
      const w = C.watchGate({ everyMs: 5, find: () => procs.slice(0, 1), onFound: (j) => { seenJobs = j; } });
      w.stop();
      const stopped = await C.waitIdle('check:x', { sample: async () => 0, maxMs: 3600e3, stopped: () => true });
      ok(seenJobs && seenJobs[0].pid === 5 && C.watchGate({ env: { HARNESS_GATE_WATCH: '0' } }).off && stopped.stopped && stopped.gaveUp,
        'the gate watch says the first gate job it sees, and a stopping run ends the idle wait at once (P-46, P-47)');
      {
        // P-47: a run waits for another top-level run; its own parents, its own nested runs
        // and a runner's shell are not others
        const runs = [{ pid: 10, cmd: 'sh -c node harness/bin/precheck.mjs --pr 1' }, { pid: 11, cmd: 'node harness/bin/precheck.mjs --pr 1' },
          { pid: 20, cmd: 'node harness/bin/precheck.mjs --pr 2' }, { pid: 21, cmd: 'node harness/bin/precheck.mjs --pr 2' }, { pid: 30, cmd: 'node other.mjs' }];
        const parent = { 10: 5, 11: 10, 20: 2, 21: 20, 30: 20, 5: 1, 2: 1 };
        const seen = C.otherRuns(() => runs, 20, (p) => parent[p] || 0), all = C.otherRuns(() => runs, 99, (p) => parent[p] || 0);
        ok(seen.length === 1 && seen[0].pid === 10 && all.map((x) => x.pid).join() === '10,20' && C.ppidOf(process.pid) === process.ppid,
          'a run sees another top-level run as one, never itself, its parents or a run it started (P-47)');
      }
      const PC = await import('../bin/precheck.mjs');
      const h = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-part-'));
      try {
        const run = { ref: 'ab12', started: new Date(Date.now() - 5000).toISOString(), why: 'named', result: 'running', suites: [] };
        fs.writeFileSync(PC.partialFile(h, 'ab12'), JSON.stringify(PC.partialOf(run, [{ s: 'check:a', r: 'pass' }, null])));
        fs.writeFileSync(PC.partialFile(h, 'cd34'), JSON.stringify(PC.partialOf(Object.assign({}, run, { ref: 'cd34' }), [])));
        fs.writeFileSync(path.join(h, 'runs.jsonl'), JSON.stringify({ ref: 'cd34' }) + '\n');
        const got = PC.adoptPartials(h);
        ok(got.length === 1 && got[0].result === 'cancelled' && got[0].suites.length === 1 && run.result === 'running' && PC.adoptPartials(h).length === 0 && PC.haltSuites() === 0,
          'a run stopped hard leaves what it finished, logged once by the next run and never twice (P-46)');
      } finally { fs.rmSync(h, { recursive: true, force: true }); }
    }
    ok(C.WATCH_MS <= 250 && C.WATCH_MS < C.SAMPLE_MS, 'the watcher reads the running suite at least four times a second, so a short suite is metered');
    const est = C.estimate(['check:a', 'check:b', 'check:c'], new Map([['check:a', 600], ['check:b', 1200]]), new Map([['check:a', { cpuSec: 1200 }]]));
    ok(est.minutes === 30 && est.cpuMinutes === 20 && est.unknown === 1 && !C.overEstimate(2250, { ...est, whole: true }) && C.overEstimate(2251, { ...est, whole: true }) && !C.overEstimate(9999, { sec: 30 }),
      'the estimate adds the usual times; past it by a quarter it alerts, never for one under a minute: ' + JSON.stringify(est));
      const part = C.estimate(['check:a', 'check:b', 'check:c'], new Map([['check:a', 6000]]), new Map());
      ok(!part.whole && !C.overEstimate(99999, part) && est.whole === false && C.estimate(['check:a', 'check:b', 'check:c', 'check:d', 'check:e'], new Map([['check:a', 60], ['check:b', 60], ['check:c', 60], ['check:d', 60]]), new Map()).whole,
        'an estimate missing more than one suite in five is not one: it never alerts');
    const sd = fs.mkdtempSync(path.join(os.tmpdir(), 'slots-'));
    try {
      const live = (pid) => pid !== 4242;
      const a = C.trySlot('check:a', 1, { dir: sd, slots: 2, live }), b = C.trySlot('check:b', 2, { dir: sd, slots: 2, live });
      const full = C.trySlot('check:c', 3, { dir: sd, slots: 2, live });
      C.releaseSlot(a);
      const after = C.trySlot('check:c', 3, { dir: sd, slots: 2, live });
      fs.writeFileSync(path.join(b, 'owner'), '4242 check:b\n');   // its owner died
      const stale = C.trySlot('check:d', 5, { dir: sd, slots: 2, live });
      C.releaseSuite('check:c', sd);
      ok(a && b && full === null && after && stale && !fs.existsSync(after) && C.slotsHere({}, 28) === 3 && C.slotsHere({ SUITE_HEAVY_SLOTS: '1' }, 28) === 1 && C.slotsHere({}, 4) === 1,
        'heavy slots: taken by creating them, full is full, a released or orphaned slot is free again, three on 28 threads');
    } finally { fs.rmSync(sd, { recursive: true, force: true }); }
    // a slot across a restart (P-26): a live pid with another stamp, or a stampless slot from before this boot, is free
    const sd2 = fs.mkdtempSync(path.join(os.tmpdir(), 'slots-'));
    try {
      let stampNow = 'boot-a/100';
      const opts = { dir: sd2, slots: 1, live: () => true, stamp: () => stampNow, booted: () => 1000 };
      const first = C.trySlot('check:holidays', 275, opts), same = C.trySlot('check:x', 9, opts);
      stampNow = 'boot-b/7';
      const taken = C.trySlot('check:x', 9, opts);
      fs.writeFileSync(path.join(taken, 'owner'), '275 check:holidays\n');
      fs.utimesSync(path.join(taken, 'owner'), new Date(500), new Date(500));
      const old = C.trySlot('check:y', 10, opts);
      ok(first && same === null && taken && old, 'heavy slots across a restart: the same process holds, a reused pid or a slot from before this boot does not');
    } finally { fs.rmSync(sd2, { recursive: true, force: true }); }
    // the frame cap (LESSONS.md P-26): in a page with a 60 a second clock it lets 15 through, the real time, and a
    // cancel
    const R = await import('../bin/rendered-operation.mjs');
    {
      let frames = 0, finish;
      const work = new Promise(resolve => { finish = resolve; });
      const answer = await R.withRenderedFrames(() => work, () => {
        frames++;
        if (frames === 2) finish('measured');
      }, 1);
      ok(answer === 'measured' && frames === 2, 'real frames unblock a bounded assertion and stop when it settles');
      const failure = new Error('assertion failed');
      let received;
      try { await R.withRenderedFrames(() => Promise.reject(failure), () => { frames++; }, 1); }
      catch (err) { received = err; }
      ok(received === failure && frames === 2, 'an assertion failure remains the same failure and requests no later frames');
      let rejectWork;
      const blocked = new Promise((resolve, reject) => { rejectWork = reject; });
      received = null;
      try { await R.withRenderedFrames(() => blocked, () => { rejectWork(failure); return new Promise(() => {}); }, 1); }
      catch (err) { received = err; }
      ok(received === failure, 'a pending capture cannot hide the assertion deadline or its failure');
      const calls = [];
      let listener;
      const stop = await R.startCompositorFrames(async (method, params) => { calls.push({ method, params }); }, fn => { listener = fn; });
      listener({ method: 'Page.screencastFrame', params: { sessionId: 7, data: 'discarded' } });
      await stop();
      listener({ method: 'Page.screencastFrame', params: { sessionId: 8 } });
      ok(calls.map(call => call.method).join(',') === 'Page.enable,Page.startScreencast,Page.screencastFrameAck,Page.stopScreencast'
        && calls[1].params.maxWidth === 320 && calls[1].params.maxHeight === 200
        && calls[1].params.everyNthFrame === 1
        && calls[2].params.sessionId === 7 && !('data' in calls[2].params),
      'the output surface acknowledges frames, discards pixels and stops acknowledging after cleanup');
    }
    const F = await import('../bin/frame-cap.mjs');
    {
      const q = []; let now = 0, id = 0;
      const win = { requestAnimationFrame: (fn) => { q.push([++id, fn]); return id; }, cancelAnimationFrame: (k) => { const i = q.findIndex((x) => x[0] === k); if (i >= 0) q.splice(i, 1); } };
      vm.runInNewContext(F.frameCapSource(15), { window: win, setTimeout });
      let frames = 0, seen = 0, cancelled = 0;
      const loop = (t) => { frames++; seen = t; win.requestAnimationFrame(loop); };
      win.requestAnimationFrame(loop);
      win.cancelAnimationFrame(win.requestAnimationFrame(() => { cancelled++; }));
      for (let i = 0; i < 60; i++) { now += 1000 / 60; const due = q.splice(0); for (const [, fn] of due) fn(now); }
      ok(frames >= 14 && frames <= 16 && cancelled === 0 && seen > 900 && win.__frameCap === 15 && F.fpsFrom({}) === 15 && F.fpsFrom({ SUITE_FPS: '0' }) === 0 && F.fpsFrom({ SUITE_FPS: 'x' }) === 15,
        'the frame cap lets 15 of 60 frames through with the real time, a cancelled one never, and SUITE_FPS sets it: ' + frames);
    }
    const e = (ran, cpuSec) => ({ ran, cost: { cpuSec, wallSec: 10, avg: 1 } });
    ok(G.costRows([{ suites: { 'check:a': e('r1', 5), 'check:b': { ran: 'r1' } } }, { suites: { 'check:a': e('r1', 5) } }, { suites: { 'check:a': e('r2', 7) } }]).length === 2,
      'a cost carried from one run into several records counts once, and a suite with no cost is left out');
    // THE SPREAD AND THE QUIET SUITE (P-30): a fault carries the last ten's range and says when it sits inside it; a
    // tree that uses no CPU reads as quiet, one that does never, and nothing is stopped
    const ten = C.usualCosts([90, 100, 100, 100, 160, 100, 100, 100, 100, 100].map((cpuSec) => ({ s: 'check:x', cost: { cpuSec, wallSec: 60, avg: 1 } }))).get('check:x');
    const inside = C.faultsOf('check:x', { cpuSec: 155, avg: 1, peak: 1 }, ten)[0] || '', above = C.faultsOf('check:x', { cpuSec: 200, avg: 1, peak: 1 }, ten)[0] || '';
    ok(ten.lo === 90 && ten.hi === 160 && /used 90 to 160, inside that spread/.test(inside) && /above all of them/.test(above),
      'a fault names the last ten\'s spread, and whether it sits inside it (maybe noise) or above it: ' + inside);
    let qc = 0, qt = tbl([[20, 1, 100]]);
    const q = C.meter(20, { read: () => qt, now: () => qc, self: 99 });
    q.sample(); qc = 10000; q.sample();
    const quiet = q.quietSec();
    qt = tbl([[20, 1, 101]]); qc = 12000; q.sample();
    ok(quiet === 10 && q.quietSec() === 0 && C.STALL_SEC >= 60, 'a tree that used no CPU reads quiet for as long as it did; one tick of work resets it');
  }

  // ---- a change that loosens a gate, and the decision trail -------------------------------------------------------
  console.log('\nLoosening and the trail');
  {
    const ok = (cond, name) => check(name, !!cond);
    const L = await import('../bin/gate-loosen.mjs');
    // the markers are built in pieces, so this file is never itself read as a loosening
    const SK = '.sk' + 'ip(', CO = 'continue-on-' + 'error: true';
    const diff = (file, removed, added, extra = '') => `diff --git a/${file} b/${file}\n${extra}--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n${removed.map((l) => '-' + l).join('\n')}${removed.length ? '\n' : ''}${added.map((l) => '+' + l).join('\n')}\n`;
    const find = (text, opts) => L.findLoosening(L.parseDiff(text), opts);
    const raised = find(diff('.github/workflows/gate.yml', ['    timeout-minutes: 120  # why'], ['    timeout-minutes: ${{ vars.X == \'a\' && 180 || 120 }}']));
    const skipped = find(diff('src/app.test.js', [], ['  it' + SK + '\'works\', () => {});']));
    const step = find(diff('.github/workflows/gate.yml', [], ['      ' + CO]));
    const game = find(diff('src/rules.js', ['  max: 3,'], ['  max: 5,']));
    const docs = find(diff('docs/HOW.md', [], ['Add an ' + 'exemption here.']));
    const gone = find(diff('test/a.test.js', ['x'], [], 'deleted file mode 100644\n'));
    const conf = find('', { baseConfig: { suites: ['check:a', 'check:b'], alwaysRun: ['check:a'], freshHours: 24 }, headConfig: { suites: ['check:a'], alwaysRun: [], offGate: { 'check:c': 'why' }, freshHours: 48 } });
    const okd = find(diff('.github/workflows/gate.yml', [], ['      ' + CO]) + diff('NOTES.md', [], ['Gate loosening ' + 'OK: owner Sam, 2026-11-18, in chat; reviewed by the second agent']));
    ok(raised.found.length === 1 && /raised/.test(raised.found[0].why) && skipped.found.length === 1 && step.found.length === 1 && !step.ok,
      'a raised time limit (even rewritten as an expression), a skipped test and a step allowed to fail are each named');
    ok(!game.found.length && !docs.found.length, 'a number in the product\'s own rules and a word in the docs are not a loosening');
    ok(gone.found.length === 1 && conf.found.length === 4, 'a removed test file, and a suite taken out, out of alwaysRun, off the gate or kept fresher, are named');
    ok(okd.found.length === 1 && okd.ok && /OK line is on the branch/.test(L.words(okd)) && /Never write that line/.test(L.words(step)) && /No change/.test(L.words({ found: [], ok: false })),
      'an OK line naming the owner and a second reviewer is seen; without it the words say what is needed and never to forge it');
    ok(L.SELF.test('harness/bin/gate-loosen.mjs') && !L.SELF.test('harness/bin/other.mjs') && L.keyOf('  timeout-minutes: 5') === 'timeout-minutes' && L.keyOf('export const BUDGET_FACTOR = 1.5;') === 'BUDGET_FACTOR',
      'its own file is never read as a loosening, and a setting is known by its name');
    const extra = find(diff('ci/checks.js', ['const TIMEOUT_SEC = 60;'], ['const TIMEOUT_SEC = 90;']), { gateFiles: L.gatePaths('ci/,scripts/check-') });
    ok(extra.found.length === 1 && !find(diff('ci/checks.js', ['const TIMEOUT_SEC = 60;'], ['const TIMEOUT_SEC = 90;'])).found.length,
      'a project adds its own gate folders by path prefix, and only then is a limit there read');
    // T-1: an added fixed sleep after a resize or a navigation is named; one already there is left (the markers are
    // built
    // in pieces, so this file is never itself read as one)
    const FW = await import('../bin/fixed-wait-scan.mjs');
    const RS = 'await cdp.send("Emulation.setDevice' + 'MetricsOverride", m);', SL = 'await sle' + 'ep(500);', GO = 'await page.go' + 'to(url);';
    const hunk = (file, lines) => `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1,3 +1,4 @@\n` + lines.join('\n') + '\n';
    const addedAfter = FW.findWaits(FW.parseDiff(hunk('tools/check-a.mjs', [' ' + RS, '+' + SL])));
    const navAdded = FW.findWaits(FW.parseDiff(hunk('tools/check-b.mjs', ['+' + GO, ' const x = 1;', ' ' + SL])));
    const old = FW.findWaits(FW.parseDiff(hunk('tools/check-c.mjs', [' ' + RS, ' ' + SL, '+const y = 2;'])));
    const far = FW.findWaits(FW.parseDiff(hunk('tools/check-d.mjs', ['+' + RS, '+a();', '+b();', '+c();', '+' + SL])));
    const doc = FW.findWaits(FW.parseDiff(hunk('docs/HOW.md', ['+' + RS, '+' + SL])));
    ok(addedAfter.length === 1 && navAdded.length === 1 && !old.length && !far.length && !doc.length && /rule T-1/.test(FW.words(addedAfter)) && /No fixed sleep/.test(FW.words([])),
      'a fixed sleep added after a resize, or a navigation added before one, is named; one already there, one past three lines and a doc are not');
    const AN = 'scene.tweens.ad' + 'd({ targets: egg });', CM = '// let the reveal anim' + 'ation finish';
    const animCall = FW.findWaits(FW.parseDiff(hunk('tools/check-e.mjs', [' ' + AN, '+' + SL])));
    const animWord = FW.findWaits(FW.parseDiff(hunk('tools/check-f.mjs', ['+' + CM, '+' + SL])));
    const animOld = FW.findWaits(FW.parseDiff(hunk('tools/check-g.mjs', ['+' + AN, ' ' + SL])));
    ok(animCall.length === 1 && animCall[0].anim && animWord.length === 1 && !animOld.length && /game's own time/.test(FW.words(animCall)),
      'a fixed sleep added next to an animation (a call or the word) is named; an old sleep is left to its own fix');
    // T-1: a wait in a game's own time ends on its state, its budget, its wall cap or a clock that stood still
    const GT = await import('../bin/game-time-wait.mjs');
    const fake = (steps) => { let t = 0, i = 0; return { now: () => t, sleep: async (ms) => { t += ms; }, read: async () => { const s = steps(i++, t); if (s instanceof Error) throw s; return s; } }; };
    const quick = fake((i) => ({ gameMs: i * 250, frame: i, waves: Math.floor(i / 8) }));
    const done = await GT.waitGameTime(quick.read, { budgetMs: 60000, until: (s) => s.waves >= 3, now: quick.now, sleep: quick.sleep });
    const slow = fake((i) => ({ gameMs: i * 25, frame: i }));       // a loaded machine: a tenth of the wall's speed
    const slowR = await GT.waitGameTime(slow.read, { budgetMs: 2000, wallCapMs: 60000, now: slow.now, sleep: slow.sleep });
    const capped = fake((i) => ({ gameMs: i * 25 }));
    const capR = await GT.waitGameTime(capped.read, { budgetMs: 60000, wallCapMs: 10000, now: capped.now, sleep: capped.sleep });
    const stuck = fake((i) => (i < 4 ? { gameMs: i * 250 } : new Error('Target closed')));
    const stuckR = await GT.waitGameTime(stuck.read, { budgetMs: 60000, stallMs: 5000, now: stuck.now, sleep: stuck.sleep });
    const back = fake((i) => ({ gameMs: i < 4 ? 1000 + i * 250 : (i - 4) * 250 }));
    const backR = await GT.waitGameTime(back.read, { budgetMs: 2000, now: back.now, sleep: back.sleep });
    ok(done.ended === 'done' && done.last.waves === 3 && slowR.ended === 'budget' && slowR.wallMs >= 19000 && capR.ended === 'wall' &&
      stuckR.ended === 'stall' && /Target closed/.test(stuckR.words) && backR.ended === 'budget' && backR.wallMs < 3000 && /stood still/.test(stuckR.words),
      'a game-time wait ends on its state; a slow game gets its whole game budget; the wall cap and a still clock end it; a restarted clock carries on');
    ok(/requestAnimationFrame/.test(GT.PAGE_CLOCK) && /Math\.min\(200,/.test(GT.PAGE_CLOCK) && /Math\.min\(50,/.test(GT.pageClock(50)),
      'the page clock caps each frame\'s step like an engine');
    let threw = false; try { await GT.waitGameTime(async () => 0, {}); } catch { threw = true; }
    ok(threw, 'a game-time wait with no budget is refused');
    // T-41: a game's rules replay from a seed and a tape; a change meant to keep play keeps its fingerprint
    const SF = await import('../bin/sim-fingerprint.mjs');
    const r1 = SF.mulberry32(7), r2 = SF.mulberry32(7), r3 = SF.mulberry32(8);
    const seq = (r) => [r(), r(), r()].join(',');
    ok(seq(r1) === seq(r2) && seq(SF.mulberry32(7)) !== seq(r3) && SF.fnv1a('a') === 0xe40c292c,
      'the seeded draw repeats for one seed and differs for another; FNV-1a is the standard one');
    // a tiny game: a counter that moves by the player's adds, and breaks when it reaches 13
    const rules = (breakAt) => ({
      start: (seed) => ({ seed, step: 0, n: 0, rnd: SF.mulberry32(seed) }),
      move: (s, m) => { s.n += m; },
      step: (s) => { s.step++; s.n += s.rnd() < 0.5 ? 0 : 1; if (breakAt > 0 && s.n >= breakAt) throw new Error('n hit ' + breakAt); return s.step >= 50; },
      at: (s) => s.step,
    });
    const tp = SF.tape(3);
    tp.add(2, 4); tp.add(9, 5);
    const clean = SF.replay(tp, rules(-1));
    const broke = SF.replay(tp, rules(9));
    const upTo = SF.replay(tp, rules(-1), { until: 5 });
    const small = SF.tape(1, { maxChars: 60 });
    for (let i = 0; i < 20; i++) small.add(i, i);
    const cut = SF.replay(small, rules(-1));
    ok(clean.ran && clean.ended && clean.played === 2 && /look at the drawing/.test(clean.line) && broke.ran && /rules broke at step/.test(broke.line) && /n hit 9/.test(broke.error) &&
      !upTo.ended && upTo.at === 5 && upTo.played === 1 && !cut.ran && small.data.dropped > 0 && /cannot be replayed from the seed/.test(cut.line),
      'a tape replays on the rules alone: clean says look at the drawing, a break gives its step and stack, it stops where the page was, and a cut tape says it cannot replay');
    const play = (seed) => { const f = SF.fingerprint(), s = rules(-1).start(seed); for (let i = 0; i < 30; i++) { rules(-1).step(s); if (i % 10 === 9) f.line('t' + s.step + ' n' + s.n); } return f.digest(); };
    const g7 = play(7);
    const ok7 = SF.judgeGoldens([{ seed: 7, digests: [play(7), play(7)] }], { 7: g7 });
    const flaky = SF.judgeGoldens([{ seed: 7, digests: [g7, 'deadbeef:3'] }], { 7: g7 });
    const moved = SF.judgeGoldens([{ seed: 8, digests: [play(8), play(8)] }], { 8: g7 });
    const none = SF.judgeGoldens([{ seed: 9, digests: [play(9), play(9)] }], {});
    ok(/^[0-9a-f]{8}:3$/.test(g7) && ok7.pass && !flaky.pass && /not deterministic/.test(flaky.lines[0]) && !moved.pass && /changed play/.test(moved.lines[0]) &&
      !none.pass && /only with the reason/.test(none.lines[0]) && !SF.judgeGoldens([], {}).pass,
      'goldens pass only when each seed runs twice to the saved digest; a split run, a moved digest and a missing golden are red');
    // the page script: a seeded random and a clock that moves only by advance(), the same in any page
    const page = new Function('window', 'location', 'Math', 'Date', 'performance', SF.PAGE_DETERMINISM + '; return window.__harnessSim;');
    const fakePage = () => { const M = Object.create(Math), D = { now: () => 123 }, P = { now: () => 456 }, w = { performance: P }; return { w, M, D, P, sim: page(w, { search: '?seed=7' }, M, D, P) }; };
    const pa = fakePage(), pb = fakePage();
    const draws = (x) => [x.M.random(), x.M.random()].join(',');
    const sameDraws = draws(pa) === draws(pb) && draws(fakePage()) === [SF.mulberry32(7)(), (() => { const r = SF.mulberry32(7); r(); return r(); })()].join(',');
    pa.sim.advance(1000 / 60); pa.sim.advance(1000 / 60);
    pa.sim.line('a'); pb.sim.line('a');
    ok(sameDraws && Math.abs(pa.P.now() - 2000 / 60) < 1e-9 && pa.D.now() === 1700000000033 && pb.P.now() === 0 && pa.sim.digest() === pb.sim.digest() && /:1$/.test(pa.sim.digest()),
      'the page script seeds Math.random from ?seed and moves Date.now and performance.now only by the step');
    const D = await import('../bin/decision-log.mjs');
    const tf = path.join(temp, 'decisions', 'run.tsv');
    D.add(tf, ['merge', 'label #12', 'its precheck passed', 'run 41', '=green'], new Date('2026-11-18T10:00:00Z'));
    D.add(tf, ['merge', 'line\tone\nline two', 'why', '+1', 'ok']);
    const text = fs.readFileSync(tf, 'utf8'), rows = text.trim().split('\n');
    ok(rows[0] === D.HEADER && rows.length === 3 && rows[1].split('\t')[5] === "'=green" && rows[2].split('\t')[2] === 'line one line two' && rows[2].split('\t')[4] === "'+1" && !D.problems(text).length,
      'the trail writes its header once, keeps each cell one line with no tab, and never lets a cell read as a formula');
    ok(D.problems(D.HEADER + '\nnot a time\ta\tb\tc\td\te\n').length === 1 && D.problems('x\n').length === 1 && D.cell('a'.repeat(900)).length === D.MAX_CELL,
      'a row with no time, or a file with no header, is a fault; a long cell is capped');
  }

  // ---- the Admin, the Team board and the setup page (selftest/admin.mjs) ----------------------------------------
  await adminSelftest(check, temp);
  await tilesSelftest(check, temp);
  await peopleSelftest(check, temp);
  await aiSelftest(check, temp);
  await partsSelftest(check, temp);

  // A red that ends the answer (rule P-27, the source's lesson CI-282)
  {
    const always = new Set(['check:security']);
    const url = (id) => 'https://ci/runs/' + id;
    const own = { run: { id: '2', url: url('2'), ref: 'refs/pull/7/merge' }, suites: { 'check:a': { result: 'fail', at: '2026-11-22T10:00:00Z', ran: url('2') }, 'check:b': { result: 'fail', at: '2026-11-22T09:00:00Z', ran: url('1') } } };
    const env = { GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/7/merge', GITHUB_RUN_ID: '3' };
    const p = G.stopPlan(['check:security', 'check:a', 'check:b', 'check:c'], ['check:a'], [own], env, always);
    check('a security red or a repeat red stops a pull request\'s run after the early block; a carried red does not count, and a push never stops (P-27)',
      p.on && p.early.join() === 'check:security,check:a' && p.stop.join() === 'check:security,check:a' && p.repeat.join() === 'check:a'
        && !G.stopPlan(['check:a'], [], [own], Object.assign({}, env, { GITHUB_EVENT_NAME: 'push' }), always).on, JSON.stringify(p));
  }
  // The checkout list is not the whole workflow (rule P-32, the source's lesson CI-293)
  {
    const LIST = ['/*', '!/assets/', '/assets/a.css'];
    const st = Object.assign(P.makeState(new Map([['a/x.js', '100644:1'], ['assets/b.css', '100644:2']]), () => ''), { sparse: [...LIST, '/assets/b.css'] });
    const e = (inputs) => ({ result: 'pass', ran: 'r', at: '2026-11-23T10:00:00Z', inputs, opaque: [], deps: [] });
    const rec = { v: 1, run: { id: '1' }, fingerprint: { schema: 2, complete: true }, sparse: LIST, suites: { 'check:a': e({ 'r a/x.js': '100644:1' }), 'check:b': e({ 'r assets/b.css': '100644:2' }) } };
    const now = Date.parse('2026-11-23T11:00:00Z');
    const pk = P.choose(['check:a', 'check:b'], [rec], st, { schema: 2, complete: true }, now);
    const wf = '\n  harness-gate:\n    steps:\n      - uses: x\n        with:\n          sparse-checkout: |\n            /*\n            /a/\n      - run: y\n      - name: Record what each suite read\n';
    check('a plain line added to the checkout list reruns only the suites that read under it; a pattern keeps no record (P-32)',
      pk.reused.has('check:a') && !pk.reused.has('check:b')
        && P.choose(['check:a'], [rec], Object.assign({}, st, { sparse: [...LIST, '/assets/*.png'] }), { schema: 2, complete: true }, now).reused.size === 0
        && P.keyValue('.github/workflows/harness.yml', wf) === P.keyValue('.github/workflows/harness.yml', wf.replace('/a/\n', '/a/\n            /b/\n'))
        && P.sparseList(wf).join() === '/*,/a/', JSON.stringify([...pk.why]));
  }
  // ---- fit to ship -------------------------------------------------------------------------------------------------
  console.log('\nFit to ship');
  const files = [];
  const walk = (d) => { for (const n of fs.readdirSync(d)) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) walk(f); else files.push(f); } };
  walk(KIT);
  const dashed = files.filter((f) => /\.(m?js|cjs|md|html|css|json|yml)$/.test(f) && /[\u2013\u2014]/.test(fs.readFileSync(f, 'utf8')));
  // The chooser is a key file, so it holds only what makes or reads a pass; the gate's steps around it live in
  // bin/proven-gate.mjs, so a change to the estimate, the forecast or the CI host's calls keeps every pass (CI-184).
  const keyText = fs.readFileSync(path.join(KIT, 'bin', 'proven-suites.mjs'), 'utf8');
  check('the chooser holds only what makes or reads a pass; the gate\'s fetching, estimate, forecast and record writing are not in its key (P-4)',
    !/function (github|costPlan|select|record|fetchRecords|forecast)\(|withRetry|suite-cost\.mjs/.test(keyText) && typeof G.cli === 'function' && /import\('\.\/proven-gate\.mjs'\)/.test(keyText));
  // The merge line's record (console/merge-line.cjs, lesson CI-261): a thread notes and asks, the line OKs, a merge
  // leaves the line with its carries logged and makes a ping on a carried pull request fall due.
  {
    const ML = Module.createRequire(import.meta.url)('../console/merge-line.cjs');
    const rec = ML.freshRecord();
    const line = { order: [7, 8], ready: [7], slots: { 7: 1, 8: 2 }, carries: { 7: [3, 4] }, tiers: { 7: 1 }, batches: {} };
    const at = '2026-11-18T18:00:00.000Z';
    const note = ML.apply(rec, line, 'note', { pr: 7, words: 'ready' }, 'thread', at, 'asks');
    const hold = ML.apply(rec, line, 'note', { pr: 7, words: 'x', hold: true }, 'thread', at, 'asks');
    const ask = ML.apply(rec, line, 'full-run-ask', { pr: 7, why: 'key file', minutes: 30 }, 'thread', at, 'asks');
    const okByThread = ML.apply(rec, line, 'full-run-ok', { id: ask.id }, 'thread', at, 'asks');
    const ok = ML.apply(rec, line, 'full-run-ok', { id: ask.id }, 'line', at, 'line');
    const ping = ML.apply(rec, line, 'ping', { pr: 4, thread: 't', words: 'go' }, 'line', at, 'line');
    const merged = ML.apply(rec, line, 'merged', { pr: 7, sha: 'a'.repeat(40) }, 'line', at, 'line');
    const v = ML.view(rec, line, Date.parse(at));
    check('the merge line\'s record: a thread notes and asks, only the line OKs and holds, a merge leaves the line and a carried ping falls due (CI-261)',
      note.ok && !hold.ok && hold.reason === 'line-key-only' && ask.ok && !okByThread.ok && ok.ok && ping.ok && merged.ok && line.order.join() === '8' && v.merges[0].carries.join() === '3,4' && v.pingsOwed.length === 1 && v.pingsOwed[0].landedIn === 7,
      JSON.stringify({ note, hold, ask, okByThread, ok, merged, order: line.order, owed: v.pingsOwed.length }));
  }
  {
    // The Reactor (rule P-35): the seed lints clean, rows fire on facts, case goes one level deep only, a unique table
    // never guesses, an ASK is marked for a person, and the git facts and init work in a real repository.
    const seed = JSON.parse(fs.readFileSync(path.join(KIT, 'templates', 'reactor-seed.json'), 'utf8'));
    check('the Reactor: the seed lints clean and carries a driving statement', R.lint(seed).length === 0 && seed.drive.length >= 1, R.lint(seed).join('; '));
    const r1 = R.evaluate(seed, { changed: ['.github/workflows/gate.yml'], added: { 'a.txt': ['<<<<<<< HEAD'] }, clean: false });
    check('the Reactor: rows fire on facts; REFUSE fails the run; an ASK is marked for a person',
      !r1.ok && r1.outputs.some((o) => o.kind === 'REFUSE') && r1.outputs.some((o) => o.kind === 'ASK' && o.human) && r1.outputs.some((o) => o.row === 'dirty-tree'), JSON.stringify(r1.outputs));
    const r2 = R.evaluate(seed, { changed: ['README.md'], added: {}, clean: true });
    check('the Reactor: no row matched gives the otherwise, never silence', r2.ok && r2.outputs.length === 1 && r2.outputs[0].row === 'otherwise', JSON.stringify(r2.outputs));
    const row = (id, when, then) => ({ id, rule: 'T-1', when, then });
    const deep = { start: ['a'], tables: {
      a: { hit: 'collect', rows: [row('to-b', { always: true }, { case: 'b' })], otherwise: { kind: 'STEP', text: 'x' } },
      b: { hit: 'first', rows: [row('to-c', { always: true }, { case: 'c' })], otherwise: { kind: 'STEP', text: 'x' } },
      c: { hit: 'first', rows: [], otherwise: { kind: 'STEP', text: 'x' } } } };
    check('the Reactor: a case may not hand over again (one level deep)', R.lint(deep).some((p) => /one level deep/.test(p)));
    const uniq = { start: ['u'], tables: { u: { hit: 'unique', rows: [row('one', { always: true }, { kind: 'STEP', text: 'a' }), row('two', { always: true }, { kind: 'STEP', text: 'b' })], otherwise: { kind: 'STEP', text: 'x' } } } };
    const ru = R.evaluate(uniq, {});
    check('the Reactor: two matches in a unique table are an ERROR, never a guess', !ru.ok && ru.outputs[0].kind === 'ERROR');
    const bad = { start: ['t'], tables: { t: { hit: 'collect', rows: [{ id: 'X', rule: 'nope', when: { maybe: 1 }, then: { kind: 'SKIP', text: '' } }] } } };
    check('the Reactor: lint names a bad id, rule, condition, output and a missing otherwise', R.lint(bad).length >= 5, R.lint(bad).join('; '));
    check('the Reactor: globs', R.globRe('docs/**').test('docs/a/b.md') && R.globRe('**/*.pyc').test('x.pyc') && R.globRe('**/*.pyc').test('a/b/x.pyc') && !R.globRe('tools/ci-*').test('tools/ci/x.mjs'));
    const rd = path.join(temp, 'reactor-repo');
    fs.mkdirSync(rd, { recursive: true });
    const g = (...a) => execFileSync('git', a, { cwd: rd, stdio: 'pipe' });
    g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 'kit');
    fs.writeFileSync(path.join(rd, 'a.txt'), 'one\n'); g('add', '.'); g('commit', '-qm', 'one');
    g('checkout', '-qb', 'work'); fs.writeFileSync(path.join(rd, 'a.txt'), 'one\ntwo\n'); fs.writeFileSync(path.join(rd, 'b.txt'), 'new\n');
    const gf = R.gitFacts(rd, 'main');
    check('the Reactor: git facts name changed and untracked files, their added lines, and a dirty tree',
      gf.changed.join() === 'a.txt,b.txt' && gf.added['a.txt'].join() === 'two' && gf.added['b.txt'][0] === 'new' && gf.clean === false && gf.branch === 'work', JSON.stringify(gf));
    const seeded = path.join(rd, 'reactor.json');
    const cwd0 = process.cwd();
    const log0 = console.log; console.log = () => {};
    let first, again;
    try { first = await R.main(['init', '--tables', seeded]); again = await R.main(['init', '--tables', seeded]); } finally { console.log = log0; process.chdir(cwd0); }
    check('the Reactor: init writes the seed once and never overwrites a reactor', first === 0 && again === 1 && R.lint(JSON.parse(fs.readFileSync(seeded, 'utf8'))).length === 0);
    // the shadow (phase 2): one line appended a run, a day file past keepDays removed, a slow run skipped, never a
    // throw
    const sd = path.join(temp, 'shadow');
    let clockT = Date.parse('2026-12-02T10:00:00Z');
    const nowF = () => clockT;
    fs.mkdirSync(sd, { recursive: true });
    fs.writeFileSync(path.join(sd, 'reactor-shadow-2026-10-01.jsonl'), '{}\n');
    const s1 = R.shadow({ spec: seed, cwd: rd, base: 'main', dir: sd, now: nowF });
    const s2 = R.shadow({ spec: seed, cwd: rd, base: 'main', dir: sd, now: nowF });
    const day = fs.readFileSync(path.join(sd, 'reactor-shadow-2026-12-02.jsonl'), 'utf8').trim().split('\n');
    check('the Reactor shadow: one line appended a run, old day files pruned, its time said',
      day.length === 2 && !fs.existsSync(path.join(sd, 'reactor-shadow-2026-10-01.jsonl')) && / ms; recorded, never enforced\)/.test(s1.line) && Array.isArray(s2.record.would), s1.line);
    let tick = 0;
    const slow = R.shadow({ spec: seed, cwd: rd, base: 'main', dir: sd, capMs: 5, now: () => clockT + (tick += 10) });
    const broken = R.shadow({ specPath: path.join(temp, 'no-such.json'), cwd: rd, dir: sd, now: nowF });
    const t = R.shadowTally(sd);
    check('the Reactor shadow: a run past its cap is skipped as slow, a fault is recorded, neither throws; the tally counts them',
      slow.record.skipped === 'slow' && typeof broken.record.skipped === 'string' && t.runs === 4 && t.skipped === 2, JSON.stringify([slow.record, broken.record.skipped, t.runs, t.skipped]));
    const stopSpec = { start: ['t'], tables: { t: { hit: 'collect', rows: [{ id: 'always-no', rule: 'X-1', when: { always: true }, then: { kind: 'REFUSE', text: 'never this' } }], otherwise: { kind: 'STEP', text: 'go on' } } } };
    const free = R.shadow({ spec: stopSpec, cwd: rd, base: 'main', dir: sd, now: nowF });
    const hard = R.shadow({ spec: stopSpec, cwd: rd, base: 'main', dir: sd, now: nowF, enforce: ['always-no'] });
    let tick2 = 0;
    const hardSlow = R.shadow({ spec: stopSpec, cwd: rd, base: 'main', dir: sd, capMs: 5, now: () => clockT + (tick2 += 10), enforce: ['always-no'] });
    check('the Reactor hard stops: only a REFUSE row named in enforce stops, with its text; a skipped run stops nothing',
      free.stops.length === 0 && hard.stops.length === 1 && hard.stops[0].text === 'never this' && hard.record.stopped.join() === 'always-no' && /STOPPED on always-no \[X-1\]/.test(hard.line) && hardSlow.stops.length === 0 && !hardSlow.record.stopped,
      JSON.stringify([free.stops, hard.stops, hardSlow.record]));
  }
  check('no em or en dash in the kit (house style D-6)', !dashed.length, dashed.map((f) => path.relative(KIT, f)).join(', '));
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
