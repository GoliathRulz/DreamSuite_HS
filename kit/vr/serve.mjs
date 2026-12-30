// Flow: Resolve sample page requests to local assets and set their content types.
// Works with: the headset simulator and configured scene checks.
// harness/vr/serve.mjs - a small static file server on 127.0.0.1 for the pages the VR checks open.
//
// It serves one folder and nothing outside it: no path that climbs out, no dot file or dot folder, GET and HEAD only,
// every answer marked no-store and nosniff. 127.0.0.1 counts as a secure context, so the page sees WebXR as it would
// over https. A project with its own server points harness.vr.json's "base" at it instead (loopback only).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

// Response media types indexed by resource extension.
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
};

/** The file a request path names under `root`, or null when it would leave the folder or touch a dot name. */
export function fileFor(root, urlPath) {
  let p;
  try { p = decodeURIComponent(String(urlPath).split('?')[0].split('#')[0]); } catch (err) { return null; }
  if (p.includes('\0') || p.split('/').some((part) => part.startsWith('.'))) return null;
  const base = path.resolve(root);
  let file = path.resolve(base, '.' + (p.startsWith('/') ? p : '/' + p));
  if (file !== base && !file.startsWith(base + path.sep)) return null;
  try { if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html'); } catch (err) { return file; }
  return file;
}

/** Serves `root` on a free port of 127.0.0.1; resolves { base, close, asked } (asked: every path requested, in
 * order). */
export function serve(root) {
  const asked = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    asked.push(u.pathname);
    const head = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, head); res.end(); return; }
    const file = fileFor(root, u.pathname);
    if (!file) { res.writeHead(404, head); res.end(); return; }
    fs.readFile(file, (err, body) => {
      if (err) { res.writeHead(404, head); res.end(); return; }
      res.writeHead(200, Object.assign(head, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': body.length }));
      res.end(req.method === 'HEAD' ? undefined : body);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ base: 'http://127.0.0.1:' + server.address().port, asked, close: () => new Promise((r) => server.close(r)) }));
  });
}
