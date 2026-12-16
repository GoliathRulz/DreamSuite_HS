// health.test.mjs - Memory Guard for the web Admin (server/lib/health.mjs) without a database: the limit is read from
// cgroup v2, cgroup v1 or the machine; the levels and steps match the PC's guard; heavy work waits while held.
// Flow: node --test test/ -> made-up cgroup folders in a temporary folder -> measure, plan, tick, heavy.
// Works with: web/server/lib/health.mjs, src-tauri/src/memguard.rs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as health from '../server/lib/health.mjs';

// Writes made-up cgroup files under a fresh folder and returns it.
function fakeCgroup(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-cg-'));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }
  return root;
}

test('the limit comes from the container, and droppable cache does not count', () => {
  const MB = 1048576;
  const v2 = fakeCgroup({
    'memory.max': String(512 * MB),
    'memory.current': String(300 * MB),
    'memory.stat': 'anon 1\ninactive_file ' + 100 * MB + '\nactive_file 5\n',
  });
  assert.deepEqual(health.measure(v2), { used: 200 * MB, limit: 512 * MB, source: 'container (cgroup v2)' });
  const v1 = fakeCgroup({
    'memory/memory.limit_in_bytes': String(512 * MB),
    'memory/memory.usage_in_bytes': String(400 * MB),
    'memory/memory.stat': 'total_inactive_file ' + 50 * MB + '\n',
  });
  assert.deepEqual(health.measure(v1), { used: 350 * MB, limit: 512 * MB, source: 'container (cgroup v1)' });
  const none = fakeCgroup({ 'memory.max': 'max', 'memory.current': '1' });
  assert.equal(health.measure(none).source, 'machine');
  assert.equal(health.measure(none).limit, os.totalmem());
  for (const d of [v2, v1, none]) fs.rmSync(d, { recursive: true, force: true });
});

test('the lines and steps match the PC guard, and heavy work waits while held', () => {
  health.reset();
  assert.deepEqual(health.LINES, { alert: 0.85, pause: 0.9, stop: 0.95, resume: 0.8 });
  assert.equal(health.level(0.5), 'ok');
  assert.equal(health.level(0.86), 'alert');
  assert.equal(health.level(0.91), 'pause');
  assert.equal(health.level(0.96), 'stop');
  assert.deepEqual(health.plan(0.91, false), ['hold']);
  assert.deepEqual(health.plan(0.91, true), []);
  assert.deepEqual(health.plan(0.83, true), [], 'between the lines nothing moves');
  assert.deepEqual(health.plan(0.7, true), ['release']);
  assert.deepEqual(health.plan(0.97, false), ['hold', 'free']);
  let freed = 0;
  health.tick({ used: 50, limit: 100 });
  assert.doesNotThrow(() => health.heavy());
  health.tick({ used: 97, limit: 100 }, () => freed++);
  assert.equal(freed, 1, 'waiting syncs were let go');
  assert.throws(
    () => health.heavy(),
    (e) => e.status === 503 && /97%/.test(e.message),
  );
  health.tick({ used: 85, limit: 100 });
  assert.throws(() => health.heavy(), 'still held above 80%');
  health.tick({ used: 70, limit: 100 });
  assert.doesNotThrow(() => health.heavy());
  const v = health.view();
  assert.deepEqual(
    v.actions.map((a) => a.act),
    ['release', 'free', 'hold'],
  );
  assert.equal(v.readings.length, 4);
  assert.deepEqual(v.lines, { alert: 85, pause: 90, stop: 95, resume: 80 });
  health.reset();
});
