// A small JSON API over the notes store. GET /notes, POST /notes {title, text}, GET /notes/:id, DELETE /notes/:id.
import http from 'node:http';
import { createStore } from './notes.js';

const MAX_BODY = 16 * 1024;

export function createServer(store = createStore()) {
  return http.createServer((req, res) => {
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const m = req.url.match(/^\/notes(?:\/(\d+))?$/);
    if (!m) return send(404, { error: 'Not found' });
    const id = m[1];
    if (req.method === 'GET' && !id) return send(200, store.list());
    if (req.method === 'GET') { const n = store.get(id); return n ? send(200, n) : send(404, { error: 'No such note' }); }
    if (req.method === 'DELETE' && id) return store.remove(id) ? send(204, {}) : send(404, { error: 'No such note' });
    if (req.method === 'POST' && !id) {
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > MAX_BODY) { send(413, { error: 'Too large' }); req.destroy(); } });
      req.on('end', () => {
        if (res.writableEnded) return;
        try { const { title, text } = JSON.parse(body || '{}'); send(201, store.add(title, text)); }
        catch (err) { send(400, { error: err instanceof SyntaxError ? 'Send JSON' : err.message }); }
      });
      return;
    }
    send(405, { error: 'Method not allowed' });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, '127.0.0.1', () => console.log(`notes-api on http://127.0.0.1:${port}/notes`));
}
