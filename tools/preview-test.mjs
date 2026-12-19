// Check the bundled preview with a real child and a disposable static Mission.
// Flow: create a site, start the server, load assets, close the parent pipe.
// Works with: src-tauri/engine/preview.mjs and connect-test.mjs.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

// Confirm the child serves only public web assets and exits with its owner.
export async function checkPreview() {
  const script = fs.readFileSync(new URL('../src-tauri/engine/preview.mjs', import.meta.url), 'utf8');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-preview-'));
  const socket = net.createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  const child = spawn(process.execPath, ['--input-type=module', '-e', script, String(port)], { cwd: root });
  const exit = once(child, 'exit');
  const timer = setTimeout(() => child.kill(), 10000);
  try {
    fs.writeFileSync(path.join(root, 'index.html'), 'Preview page');
    fs.writeFileSync(path.join(root, 'main.js'), '// module');
    fs.writeFileSync(path.join(root, '.private.js'), 'private');
    const ready = await Promise.race([once(child.stdout, 'data'), exit]);
    assert.equal(String(ready[0]).trim(), 'READY');
    const base = 'http://127.0.0.1:' + port + '/';
    assert.equal(await (await fetch(base)).text(), 'Preview page');
    assert.match((await fetch(base + 'main.js?v=2')).headers.get('content-type'), /javascript/);
    assert.equal((await fetch(base + '.private.js')).status, 404);
    assert.equal((await fetch(base, { method: 'POST' })).status, 405);
    child.stdin.end();
    assert.equal((await exit)[0], 0);
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null) child.kill();
    await exit;
    fs.rmSync(root, { recursive: true, force: true });
  }
}
