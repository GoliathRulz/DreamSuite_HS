import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';

async function withServer(fn) {
  const srv = createServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try { await fn(base); } finally { await new Promise((r) => srv.close(r)); }
}

test('POST then GET a note', () => withServer(async (base) => {
  const made = await fetch(base + '/notes', { method: 'POST', body: JSON.stringify({ title: 'Hello', text: 'world' }) });
  assert.equal(made.status, 201);
  const { id } = await made.json();
  const got = await fetch(base + '/notes/' + id);
  assert.equal((await got.json()).title, 'Hello');
}));
test('a bad title is a 400', () => withServer(async (base) => {
  const r = await fetch(base + '/notes', { method: 'POST', body: JSON.stringify({ title: '' }) });
  assert.equal(r.status, 400);
}));
test('an unknown path is a 404', () => withServer(async (base) => {
  assert.equal((await fetch(base + '/nope')).status, 404);
}));
