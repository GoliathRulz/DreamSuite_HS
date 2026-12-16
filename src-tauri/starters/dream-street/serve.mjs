// Serves the game on this computer only (127.0.0.1) so you can play it in a browser.
// Flow: npm run serve starts a small static file server; each request maps to a file under this folder or gets 404.
// Works with: index.html, style.css, src/*.js (what it serves); package.json (the serve script).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

// The game's folder, the file types it serves, and its port.
const ROOT = path.dirname(new URL(import.meta.url).pathname);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const PORT = Number(process.env.PORT) || 49212;

// Answers one request with the file it names, refusing anything outside this folder.
function answer(req, res) {
  const rel =
    decodeURIComponent(req.url.split('?')[0]) === '/'
      ? 'index.html'
      : decodeURIComponent(req.url.split('?')[0]).slice(1);
  const file = path.resolve(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep) || !TYPES[path.extname(file)]) {
    res.writeHead(404);
    res.end();
    return;
  }
  fs.readFile(file, (err, body) => {
    if (err) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] });
    res.end(body);
  });
}

http.createServer(answer).listen(PORT, '127.0.0.1', () => console.log(`Dream Street on http://127.0.0.1:${PORT}/`));
