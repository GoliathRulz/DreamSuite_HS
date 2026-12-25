// Regression tests for the bounded Admin readiness wait.
// Flow: hold until ready, check an immediate start and fail a permanent hold.
// Works with: admin-ready.mjs and the isolated Admin suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminReady } from './admin-ready.mjs';

test('Admin setup waits for capacity and never treats a timeout as a pass', async () => {
  let waits = 0;
  const sleep = async () => {
    waits++;
  };
  await adminReady(() => true, sleep);
  assert.equal(waits, 0);
  await adminReady(() => waits === 2, sleep);
  assert.equal(waits, 2);
  await assert.rejects(
    adminReady(() => false, sleep, 3),
    /did not recover/,
  );
  assert.equal(waits, 5);
});
