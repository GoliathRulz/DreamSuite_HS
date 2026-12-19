// Serve a single static Mission using the bundled runtime. No project code runs in Node.
// Flow: bind loopback, stream public asset types, exit on parent disconnect or inactivity.
// Works with: mission_review.rs and tools/preview-test.mjs.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';

const port = Number(process.argv[1]);
const root = fs.realpathSync('.');
const types = new Map(
  Object.entries({
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.avif': 'image/avif',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.mp3': 'audio/mpeg',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.wasm': 'application/wasm',
  }),
);
const idle = setTimeout(() => process.exit(0), 15 * 60 * 1000);
process.stdin.on('end', () => process.exit(0)).resume();

// Resolve only regular assets below the selected entry page.
function asset(raw) {
  const name = decodeURIComponent(raw.split('?')[0]);
  const parts = name === '/' ? ['index.html'] : name.slice(1).split('/');
  let file = root;
  if (!name.startsWith('/')) return;
  for (const part of parts) {
    if (
      !part ||
      part.startsWith('.') ||
      /[\\:]|[. ]$/.test(part) ||
      [...part].some((c) => c.charCodeAt(0) < 32) ||
      part.toLowerCase() === 'node_modules'
    )
      return;
    file = path.join(file, part);
    if (fs.lstatSync(file).isSymbolicLink()) return;
  }
  const real = fs.realpathSync(file);
  const relative = path.relative(root, real);
  const type = types.get(path.extname(real).toLowerCase());
  if (!type || relative.startsWith('..') || path.isAbsolute(relative) || !fs.statSync(real).isFile()) return;
  return { real, type };
}

// Reject foreign hosts and cross-site requests, including subresource reads.
function serve(req, res) {
  if (
    req.headers.host !== '127.0.0.1:' + port ||
    !['none', 'same-origin', undefined].includes(req.headers['sec-fetch-site'])
  )
    return res.writeHead(403).end();
  if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
  let file;
  try {
    file = asset(req.url);
  } catch {
    /* Missing assets return the same response. */
  }
  if (!file) return res.writeHead(404).end();
  idle.refresh();
  res.writeHead(200, {
    'Content-Type': file.type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
  });
  if (req.method === 'HEAD') return res.end();
  pipeline(fs.createReadStream(file.real), res, () => {});
}
const server = http.createServer(serve);
server.maxConnections = 32;
server.on('error', () => process.exit(1));
server.listen(port, '127.0.0.1', () => console.log('READY'));
