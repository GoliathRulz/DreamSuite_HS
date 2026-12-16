// Tests for the log store in src/log.js.
// Flow: each test opens a log in a fresh temporary folder and checks one behaviour.
// Works with: src/log.js; npm test runs it with node --test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLog, stardate, tagsOf } from '../src/log.js';

// A log in its own temporary folder.
const fresh = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'clog-')), 'log.json');

test('stardate is the year and the day of the year', () => {
  assert.equal(stardate(new Date(Date.UTC(2026, 11, 13))), '2026.347');
});
test('tags come from #words, once each', () => {
  assert.deepEqual(tagsOf('Saw a #Comet and another #comet near #mars'), ['comet', 'mars']);
});
test('entries are kept and come back after reopening', () => {
  const f = fresh();
  const a = openLog(f);
  a.add('First light #launch', 'bold');
  const b = openLog(f);
  assert.equal(b.list().length, 1);
  assert.deepEqual(b.list()[0].tags, ['launch']);
});
test('search and tag filter, newest first', () => {
  const l = openLog(fresh());
  l.add('Fixed the warp core #repair');
  l.add('Met the crew #crew');
  l.add('Warp test went well #repair');
  assert.deepEqual(
    l.list({ q: 'warp' }).map((e) => e.id),
    [3, 1],
  );
  assert.deepEqual(
    l.list({ tag: 'crew' }).map((e) => e.id),
    [2],
  );
});
test('empty text, long text and unknown moods are refused', () => {
  const l = openLog(fresh());
  assert.throws(() => l.add('  '), /Write something/);
  assert.throws(() => l.add('x'.repeat(4001)), /under 4000/);
  assert.throws(() => l.add('ok', 'angry'), /Mood is one of/);
});
test('remove deletes one entry', () => {
  const l = openLog(fresh());
  const e = l.add('gone soon');
  assert.ok(l.remove(e.id));
  assert.ok(!l.remove(e.id));
});
