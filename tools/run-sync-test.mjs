// Check agreement between the four bundled readers on the same Mission history.
// Flow: mix current, repeated, stale and completed runs before reading every view.
// Works with: engine.rs, shared-runs.mjs and kit/console/book.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-records-'));
const kit = path.resolve('kit');
const engine = 'src-tauri/engine/';
const shared = engine + 'shared-runs.mjs';
// Use the same bundled script order as the Rust engine.
function read(file, arg) {
  const code =
    (fs.existsSync(shared) ? fs.readFileSync(shared, 'utf8') + '\n' : '') +
    fs.readFileSync(engine + file + '.mjs', 'utf8');
  return JSON.parse(
    execFileSync(process.execPath, ['--input-type=module', '-e', code, kit, dir, ...(arg ? [arg] : [])], {
      encoding: 'utf8',
    }),
  );
}
try {
  for (const d of ['.harness', '.harness-console']) fs.mkdirSync(path.join(dir, d));
  const base = {
    kind: 'precheck',
    place: 'local',
    result: 'running',
    started: new Date().toISOString(),
    git: { commit: 'a'.repeat(40), branch: 'main' },
    where: { machine: os.hostname() },
    ref: 'a'.repeat(16),
    seconds: 1,
    suites: [],
  };
  const done = { ...base, ref: 'b'.repeat(16) };
  const old = { ...base, ref: 'c'.repeat(16), started: new Date(Date.now() - 24 * 3600000).toISOString() };
  const hosted = {
    ...base,
    ref: 'd'.repeat(16),
    kind: 'gate',
    place: 'hosted',
    github: { repo: 'one/two', run: 41, attempt: 1 },
    result: 'pass',
  };
  fs.writeFileSync(path.join(dir, '.harness-console', 'console.json'), JSON.stringify({ runs: [hosted, done] }));
  const log = path.join(dir, '.harness', 'runs.jsonl');
  fs.writeFileSync(
    log,
    [base, base, old, { ...done, result: 'pass' }, hosted].map((x) => JSON.stringify(x)).join('\n') + '\n',
  );
  const home = read('home-view');
  assert.equal(home.runs, 4);
  assert.equal(home.active, 1);
  assert.equal(read('gate-stats').runs, home.runs);
  assert.equal(read('data-view', '{}').runs, home.runs);
  const runs = read('console-view', 'runs');
  assert.equal(runs.total, home.runs);
  assert.equal(runs.active, 1);
  assert.equal(runs.runs.filter((r) => r.here).length, 3);
  fs.appendFileSync(log, JSON.stringify({ ...base, result: 'pass' }) + '\n{');
  assert.equal(read('home-view').active, 0);
  assert.equal(read('console-view', 'runs').total, 4);
  console.log('Run totals, active state, duplicates, stale and partial writes agree.');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
