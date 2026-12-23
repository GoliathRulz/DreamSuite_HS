// One release test at a time across cooperating suites on this machine.
// Flow: take a local exclusive slot, wait for memory, run fixed stages, record every result.
// Works with: package.json, test-memory.mjs and the isolated Admin test database.
import { spawn, execFile } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { readMemory, decide, configured, processReport } from './test-memory.mjs';
// Resolve paths against this checkout regardless of invocation directory.
const root = fileURLToPath(new URL('../', import.meta.url));
const windows = process.platform === 'win32';
const interval = 15000;
const scripts = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).scripts;
// Keep the original checks in order, with separate memory decisions for lint and compilation.
const platform = scripts['test:stages']
  .replace('npm run lint', scripts.lint)
  .split(' && ')
  .map((s) => s.split(' ').map((s) => s.replace(/^"|"$/g, '')));
// Use only the test runner and arguments from this checkout.
const admin = [
  ['node', 'server/build-core.mjs', '--debug'],
  ['node', '--test', '--test-concurrency=1', 'test/*.test.mjs'],
  ['node', 'test/link-e2e.mjs'],
];
const selection = process.argv[2] || 'platform';
if (!['platform', 'admin', 'tower', 'vr', 'status'].includes(selection)) throw new Error('Unknown suite');
if (['admin', 'tower'].includes(selection) && !process.env.DREAMSUITE_TEST_DB)
  throw new Error('Supply an isolated DREAMSUITE_TEST_DB for Admin tests.');
// Print timestamped summaries without credentials or environment variables.
function say(text) {
  console.log('[test queue]', new Date().toISOString(), text);
}
// The loopback slot accepts no commands and is released by the OS on process exit.
async function acquire() {
  for (;;) {
    const slot = createServer((socket) => socket.destroy());
    try {
      await new Promise((resolve, reject) => {
        slot.once('error', reject);
        slot.listen({ host: '127.0.0.1', port: 57338, exclusive: true }, resolve);
      });
      return slot;
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e;
      say('Waiting for the other test queue. Checking again in 15 seconds.');
      await delay(interval);
    }
  }
}
let hold = false;
// Stop admitting stages when counters are missing, with a visible reason.
async function check(name) {
  const ratio = await readMemory().catch(() => NaN);
  const lines = configured();
  const state = decide(ratio, hold, lines);
  hold = state.hold;
  say(
    name +
      ' / ' +
      (Number.isFinite(ratio) ? (ratio * 100).toFixed(1) + '% ' : '') +
      state.label +
      (hold ? ' / held until below ' + Math.round(lines.resume * 100) + '%' : ''),
  );
  return state;
}
// Emergency termination is limited to this child and its descendants.
function emergency(child) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  if (windows)
    execFile(
      path.join(process.env.SystemRoot, 'System32', 'taskkill.exe'),
      ['/PID', String(child.pid), '/T', '/F'],
      { windowsHide: true },
      (e) => {
        if (e) say('Check the interrupted child process.');
      },
    );
  else
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch (e) {
      if (e.code !== 'ESRCH') throw e;
    }
}
// Keep the application tests unchanged and never convert a failure into success.
async function run(args, index) {
  const isAdmin = admin.includes(args);
  const name = index + ' ' + (isAdmin ? 'Admin ' : '') + args.join(' ');
  for (;;) {
    const before = await check(name);
    if (before.start) break;
    say('Deferred. Next reading in 15 seconds.');
    await delay(interval);
  }
  const [program, ...params] = args;
  const env = { ...process.env, CARGO_BUILD_JOBS: '1', RUST_TEST_THREADS: '1' };
  if (!isAdmin || args[1] === 'server/build-core.mjs') delete env.DREAMSUITE_TEST_DB;
  else env.DREAMSUITE_REQUIRE_DB = '1';
  const cli = { eslint: 'eslint/bin/eslint.js', prettier: 'prettier/bin/prettier.cjs' }[program];
  if (cli) params.unshift(path.join(root, 'node_modules', cli));
  const child = spawn(program === 'node' || cli ? process.execPath : program, params, {
    env,
    stdio: 'inherit',
    windowsHide: true,
    detached: !windows,
    cwd: isAdmin ? path.join(root, 'web') : root,
  });
  const cancel = () => emergency(child);
  process.once('SIGINT', cancel);
  process.once('SIGTERM', cancel);
  let done = false;
  let critical = false;
  let timer, pending;
  // Wait for an in-flight measurement before releasing the slot.
  function schedule() {
    timer = setTimeout(() => {
      pending = monitor();
    }, interval);
  }
  // Keep a single pending timer per child even on hours-long test runs.
  async function monitor() {
    const state = await check('Running ' + name);
    if (done) return;
    if (state.stop) {
      critical = true;
      say('Emergency stop. Recording failure. Rerun after recovery.');
      emergency(child);
      return;
    }
    schedule();
  }
  try {
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
      schedule();
    });
    if (critical || code !== 0) throw new Error(name + ' failed (' + code + '). Remaining checks have not passed.');
    say('Passed ' + name);
  } finally {
    done = true;
    clearTimeout(timer);
    await pending;
    process.off('SIGINT', cancel);
    process.off('SIGTERM', cancel);
  }
}
if (selection === 'status') await check('Memory');
else {
  const slot = await acquire();
  try {
    const stages =
      selection === 'vr'
        ? [
            ['node', 'tools/vr-lab-test.mjs'],
            ['cargo', 'test', '--manifest-path', 'src-tauri/Cargo.toml', '-p', 'dreamsuite-core', 'initiate::'],
            ['node', 'kit/vr/run.mjs', '--config', 'src-tauri/vr-lab/checks.json'],
          ]
        : selection === 'admin'
          ? admin
          : selection === 'tower'
            ? [...platform, ...admin]
            : platform;
    for (const [i, args] of stages.entries()) await run(args, i + 1 + '/' + stages.length);
  } finally {
    try {
      await check('After workload');
      while (hold) {
        await delay(interval);
        await check('Recovery before releasing the queue');
      }
    } finally {
      slot.close();
    }
    if (windows)
      say('Process sampling (bytes, summed resident may include shared pages) ' + JSON.stringify(processReport()));
  }
}
