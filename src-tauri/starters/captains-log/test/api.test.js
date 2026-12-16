// Tests for the web API in src/server.js, on a free port of 127.0.0.1.
// Flow: start the server around a temporary log, call the API like the page does, check the answers, stop it.
// Works with: src/server.js, src/log.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../src/server.js';
import { openLog } from '../src/log.js';

test('add, list, search and delete through the API', async () => {
  const srv = createServer(openLog(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'clog-')), 'log.json')));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const post = (body) =>
    fetch(base + '/api/entries', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  assert.equal((await post({ text: 'Hello stars #first', mood: 'curious' })).status, 201);
  assert.equal((await post({ text: '' })).status, 400);
  const list = await (await fetch(base + '/api/entries?tag=first')).json();
  assert.equal(list.length, 1);
  assert.equal((await fetch(base + '/api/entries/' + list[0].id, { method: 'DELETE' })).status, 204);
  assert.equal((await fetch(base + '/../package.json')).status, 404);
  const page = await fetch(base + '/');
  assert.equal(page.status, 200);
  srv.close();
});
