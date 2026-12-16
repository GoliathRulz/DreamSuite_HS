// The captain's log as a small web app on this computer only (127.0.0.1): the page in public/ and a JSON API.
// Flow: a request for / or a public file gets the file; GET /api/entries?q=&tag= lists, POST /api/entries {text, mood}
// adds, DELETE /api/entries/:id removes. Bodies over 16 KB are refused. The log lives in data/log.json.
// Works with: src/log.js (the store), public/ (the page), test/api.test.js (starts it on a free port).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { openLog } from './log.js';

// The app's folder, its public pages, the file types served, and the largest request body.
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const MAX_BODY = 16 * 1024;

// Makes the server around a log (a fresh one in data/log.json unless a test passes its own).
export function createServer(log = openLog(path.join(ROOT, 'data', 'log.json'))) {
  return http.createServer((req, res) => {
    // Sends a JSON answer with a status code.
    const send = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const url = new URL(req.url, 'http://127.0.0.1');
    const m = url.pathname.match(/^\/api\/entries(?:\/(\d+))?$/);
    if (!m) {
      const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).slice(1);
      const file = path.resolve(PUBLIC, rel);
      if (req.method !== 'GET' || !file.startsWith(PUBLIC + path.sep) || !TYPES[path.extname(file)])
        return send(404, { error: 'Not found' });
      return fs.readFile(file, (err, body) => {
        if (err) return send(404, { error: 'Not found' });
        res.writeHead(200, { 'content-type': TYPES[path.extname(file)] });
        res.end(body);
      });
    }
    const id = m[1];
    if (req.method === 'GET' && !id)
      return send(200, log.list({ q: url.searchParams.get('q') || '', tag: url.searchParams.get('tag') || '' }));
    if (req.method === 'DELETE' && id) return log.remove(id) ? send(204, {}) : send(404, { error: 'No such entry' });
    if (req.method === 'POST' && !id) {
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > MAX_BODY) {
          send(413, { error: 'Too large' });
          req.destroy();
        }
      });
      req.on('end', () => {
        if (res.writableEnded) return;
        try {
          const { text, mood } = JSON.parse(body || '{}');
          send(201, log.add(text, mood));
        } catch (err) {
          send(400, { error: err instanceof SyntaxError ? 'Send JSON' : err.message });
        }
      });
      return;
    }
    send(405, { error: 'Method not allowed' });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT) || 49220;
  createServer().listen(port, '127.0.0.1', () => console.log(`Captain's log on http://127.0.0.1:${port}/`));
}
