// Contract tests for isolated prototype reporting and ordered management decisions.
// Flow: reject oversharing, stale approvals, wrong roles and skipped steps.
// Works with: server/lib/prototypes.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { report, next } from '../server/lib/prototypes.mjs';

test('awareness accepts a short description without Mission details', () => {
  const row = { id: 'a'.repeat(64), description: 'Puzzle controls experiment', revision: '' };
  assert.deepEqual(report(row), row);
  for (const bad of [
    { purpose: 'private' },
    { repo: 'private' },
    { description: 'x'.repeat(141) },
    { description: 'https://example.com' },
    { revision: 'wrong' },
  ])
    assert.throws(() => report({ ...row, ...bad }));
});
test('architecture must precede a separate management decision on the same request', () => {
  const row = { state: 'requested', revision: 'b'.repeat(64) };
  const a = { action: 'architecture', revision: row.revision };
  assert.throws(() => next(row, { ...a, action: 'approve' }, 'other'));
  assert.throws(() => next(row, { ...a, revision: 'old' }, 'manager'));
  assert.equal(next(row, a, 'architect'), 'reviewed');
  assert.equal(next(row, a, 'owner', true), 'approved');
  const reviewed = { ...row, state: 'reviewed', architect: 'architect' };
  assert.throws(() => next(reviewed, { ...a, action: 'approve' }, 'architect'));
  assert.equal(next(reviewed, { ...a, action: 'approve' }, 'manager'), 'approved');
});
