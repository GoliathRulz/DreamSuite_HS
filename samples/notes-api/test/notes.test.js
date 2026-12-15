import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/notes.js';

test('adds and lists notes', () => {
  const s = createStore();
  s.add('Groceries', 'milk'); s.add('Ideas');
  assert.deepEqual(s.list().map((n) => n.title), ['Groceries', 'Ideas']);
});
test('refuses an empty or long title', () => {
  const s = createStore();
  assert.throws(() => s.add('  '), /1 to 80/);
  assert.throws(() => s.add('x'.repeat(81)), /1 to 80/);
});
test('removes a note', () => {
  const s = createStore();
  const n = s.add('Temp');
  assert.equal(s.remove(n.id), true);
  assert.equal(s.get(n.id), null);
});
