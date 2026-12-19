// Verify local streaming and fail-closed scanner responses without malware.
// Flow: listen on a temporary port and confirm exact framing and error handling.
// Works with: art-scan.mjs and art-case.mjs.
import { createServer } from 'node:net';
import { once } from 'node:events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scan, verdict } from '../server/lib/art-scan.mjs';
test('scanner accepts only explicit clean results and streams all bytes', async () => {
  assert.equal(verdict('stream: test FOUND\0'), 'blocked');
  for (const reply of ['OK', 'stream: OK', 'stream: ERROR\0', 'stream: OK\0x']) assert.equal(verdict(reply), 'unknown');
  const server = createServer((socket) => {
    let bytes = Buffer.alloc(0);
    socket.on('data', (b) => {
      bytes = Buffer.concat([bytes, b]);
      if (bytes.length === 21) {
        assert.equal(bytes.toString(), 'zINSTREAM\0\x00\x00\x00\x03abc\x00\x00\x00\x00');
        socket.end('stream: OK\0');
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    assert.equal(await scan([Buffer.from('abc')], server.address().port), 'clean');
  } finally {
    server.close();
  }
});
