// Local ClamAV stream scanner for quarantined artwork.
// Flow: stream bounded chunks, require an exact clean reply and close.
// Works with: art.mjs and the organization's loopback-only clamd service.
import { createConnection } from 'node:net';
// Distinguish a complete clean result from alerts or ambiguous replies.
export function verdict(reply) {
  return reply === 'stream: OK\0' ? 'clean' : reply.endsWith(' FOUND\0') ? 'blocked' : 'unknown';
}
// Apply backpressure while sending one record at a time.
function write(socket, bytes) {
  return new Promise((resolve, reject) => socket.write(bytes, (e) => (e ? reject(e) : resolve())));
}
// Use only a fixed local endpoint and no filenames.
export async function scan(chunks, port = 3310) {
  const socket = createConnection({ host: '127.0.0.1', port });
  const timer = setTimeout(() => socket.destroy(Error('Scan deadline')), 60000);
  let reply = '';
  const result = new Promise((resolve) => {
    socket.on('error', () => resolve('unknown'));
    socket.on('close', () => resolve('unknown'));
    socket.on('data', (b) => {
      reply += b.toString('utf8');
      if (reply.length > 4096) {
        socket.destroy();
        resolve('unknown');
      } else if (reply.includes('\0')) resolve(verdict(reply));
    });
  });
  try {
    await write(socket, 'zINSTREAM\0');
    for await (const block of chunks) {
      if (!block.length || block.length > 192 * 1024 || socket.destroyed) return 'unknown';
      const size = Buffer.alloc(4);
      size.writeUInt32BE(block.length);
      await write(socket, size);
      await write(socket, block);
    }
    await write(socket, Buffer.alloc(4));
    return await result;
  } catch {
    return 'unknown';
  } finally {
    clearTimeout(timer);
    socket.destroy();
  }
}
