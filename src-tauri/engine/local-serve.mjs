// local-serve.mjs - "How will you run it locally?" (approved: Node.js default, the framework's own dev server, Apache,
//   nginx). The app compiles this file into itself and runs it with its bundled Node. It writes only inside the project
//   folder:
//  - node: serve.mjs (a small static server on 127.0.0.1 only) and an npm script to start it;
//  - dev: an npm script that starts the project's own framework dev server on 127.0.0.1 (when one is found);
//  - apache.harness-local/apache-localhost.conf, bound to 127.0.0.1, for the user to include themselves;
//  - nginx.harness-local/nginx-localhost.conf, bound to 127.0.0.1, for the user to include themselves.
// It never changes an installed Apache or nginx, never starts anything and listens on nothing.
//
//   node --input-type=module -e <this file> <project folder> <job as JSON: { act: "view"|"set", how, port }>
//
// Prints one line of JSON.
// Flow: lib.rs runs it with the bundled Node and a job (view or set); view reads the project, set writes the serve
//   script or web server config and prints what it did as JSON.
// Works with: engine.rs (local_job_ok), lib.rs (local_server_*), ui/app.js (Run it locally).
import fs from 'node:fs';
import path from 'node:path';

// The project and the job from the app, the ways a project may run locally, the mark every made file starts with, and
// where the choice is kept.
const [target, jobText] = process.argv.slice(1);
const job = JSON.parse(jobText || '{}');
const HOWS = ['node', 'dev', 'apache', 'nginx'];
const MARK = '// Made by DreamSuite Harness Studio (local server).';
const STATE = path.join(target, '.harness-local', 'local.json');

const read = (f) => {
  try {
    return fs.readFileSync(f, 'utf8');
  } catch {
    return null;
  }
};
const readJson = (f) => {
  const t = read(f);
  if (t == null) return null;
  try {
    return JSON.parse(t);
  } catch {
    return undefined;
  }
};

// The folder that holds the built site: the first of these that has an index.html, else the first that exists.
const ROOTS = ['dist', 'build', 'public', 'out', 'www', '.'];
// Finds the folder the project's website is served from.
function siteRoot() {
  const has = ROOTS.filter(
    (r) => fs.existsSync(path.join(target, r)) && fs.statSync(path.join(target, r)).isDirectory(),
  );
  return has.find((r) => fs.existsSync(path.join(target, r, 'index.html'))) || has[0] || '.';
}

// The framework's own dev server, read from package.json: each command binds 127.0.0.1 with the flags its own CLI
// documents. Others are not guessed: the user keeps their own command.
const DEV = [
  ['vite', 'Vite', (p) => `vite --host 127.0.0.1 --port ${p} --strictPort`],
  ['next', 'Next.js', (p) => `next dev -H 127.0.0.1 -p ${p}`],
  ['astro', 'Astro', (p) => `astro dev --host 127.0.0.1 --port ${p}`],
  ['@angular/cli', 'Angular', (p) => `ng serve --host 127.0.0.1 --port ${p}`],
];
// Names the project's framework from its package.json, if it uses one.
function framework(pkg) {
  const deps = Object.assign({}, pkg && pkg.dependencies, pkg && pkg.devDependencies);
  const f = DEV.find(([name]) => deps[name]);
  return f ? { id: f[0], name: f[1], cmd: f[2] } : null;
}

// What the screen shows: the saved choice, the framework and the site folder.
function view() {
  const pkg = readJson(path.join(target, 'package.json'));
  const fw = framework(pkg || {});
  const st = readJson(STATE) || null;
  return {
    project: fs.existsSync(target),
    chosen: st && st.how ? st : null,
    root: siteRoot(),
    framework: fw ? { id: fw.id, name: fw.name } : null,
    hasPackage: !!pkg,
  };
}

// The small Node.js server written into the project: serves only its folder, on 127.0.0.1, GET and HEAD only.
const SERVER = (root, port) => `${MARK}
// Serves this project's ${root === '.' ? 'folder' : '"' + root + '" folder'} at http://127.0.0.1:${port}/ on this computer only. Start it with: npm run serve
// Only GET and HEAD; no folder listings; hidden files and folders (.git, .env and the like) and node_modules are never
// served; nothing outside the folder is reachable. Change the port with PORT=<number>.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ${JSON.stringify(root)});
const PORT = Number(process.env.PORT) || ${port};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.glb': 'model/gltf-binary' };

// Answers a test request with plain text and safe headers.
function send(res, code, text) { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' }); res.end(text); }

http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, 'Only GET and HEAD.'); return; }
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { send(res, 400, 'Bad address.'); return; }
  const parts = rel.split('/').filter(Boolean);
  if (parts.some((p) => p.startsWith('.') || p === 'node_modules' || p.includes('\\\\') || p.includes(':') || p.includes('\\0'))) { send(res, 404, 'Not found.'); return; }
  let file = path.resolve(ROOT, ...parts);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { send(res, 404, 'Not found.'); return; }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) { file = path.join(file, 'index.html'); }
    fs.readFile(file, (e, body) => {
      if (e) { send(res, 404, 'Not found.'); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : body);
    });
  });
}).listen(PORT, '127.0.0.1', () => console.log('Serving ' + ROOT + ' at http://127.0.0.1:' + PORT + '/ (this computer only). Ctrl+C stops it.'));
`;

// The Apache and nginx files written for the user to include themselves; DreamSuite never edits a server's own files.
const slash = (p) => p.split(path.sep).join('/');
const APACHE = (
  root,
  port,
  name,
) => `# Made by DreamSuite Harness Studio for "${name}": a local site on this computer only.
# DreamSuite never changes Apache's own files. To use it, add this line to the end of your httpd.conf yourself:
#   Include "${slash(path.join(target, '.harness-local', 'apache-localhost.conf'))}"
# then restart Apache and open http://127.0.0.1:${port}/
Listen 127.0.0.1:${port}
<VirtualHost 127.0.0.1:${port}>
    ServerName localhost
    DocumentRoot "${slash(path.resolve(target, root))}"
    <Directory "${slash(path.resolve(target, root))}">
        Options -Indexes
        AllowOverride None
        Require local
    </Directory>
    <LocationMatch "/\\.">
        Require all denied
    </LocationMatch>
</VirtualHost>
`;
const NGINX = (
  root,
  port,
  name,
) => `# Made by DreamSuite Harness Studio for "${name}": a local site on this computer only.
# DreamSuite never changes nginx's own files. To use it, add this line inside the http { } block of your nginx.conf yourself:
#   include "${slash(path.join(target, '.harness-local', 'nginx-localhost.conf'))}";
# then reload nginx (nginx -s reload) and open http://127.0.0.1:${port}/
server {
    listen 127.0.0.1:${port};
    server_name localhost;
    root "${slash(path.resolve(target, root))}";
    index index.html;
    autoindex off;
    location ~ /\\. { deny all; }
    location / { try_files $uri $uri/ =404; }
}
`;

// Adds the serve script to package.json without changing the user's own scripts.
function writeScript(pkgFile, pkg, cmd, did) {
  const p = pkg || {
    name:
      path
        .basename(target)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'my-app',
    private: true,
  };
  p.scripts = p.scripts || {};
  // "serve" when it is free or already one of ours; otherwise "serve:local", so the user's own script is never changed
  const ours = (v) =>
    v === 'node serve.mjs' ||
    DEV.some(([, , f]) => String(v || '').split(' ')[0] === f(1).split(' ')[0] && /(--host|-H) 127\.0\.0\.1/.test(v));
  const name =
    !p.scripts.serve || ours(p.scripts.serve)
      ? 'serve'
      : !p.scripts['serve:local'] || ours(p.scripts['serve:local'])
        ? 'serve:local'
        : null;
  if (!name)
    return {
      ok: false,
      why: 'package.json already has its own "serve" and "serve:local" scripts; DreamSuite does not change them.',
    };
  p.scripts[name] = cmd;
  const text = read(pkgFile);
  const second = text ? text.split('\n')[1] || '' : '';
  const indent = (second.match(/^(\s+)"/) || [null, '  '])[1];
  fs.writeFileSync(pkgFile, JSON.stringify(p, null, indent) + '\n');
  did.push((pkg ? 'added the "' : 'made package.json with the "') + name + '" script');
  return { ok: true, script: name };
}

// Checks and saves how the project runs locally, then writes what that needs.
function set() {
  const how = String(job.how);
  const port = Number(job.port);
  if (!HOWS.includes(how)) return { ok: false, why: 'Pick how it runs locally.' };
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    return { ok: false, why: 'Pick a port from 1024 to 65535.' };
  if (!fs.existsSync(target)) return { ok: false, why: 'Set up the project first: there is no project folder yet.' };
  const pkgFile = path.join(target, 'package.json');
  const pkg = readJson(pkgFile);
  if (pkg === undefined) return { ok: false, why: 'package.json could not be read as JSON; fix it first.' };
  const root = siteRoot();
  const name = (pkg && pkg.name) || path.basename(target);
  const did = [];
  let start;
  if (how === 'node') {
    const f = path.join(target, 'serve.mjs');
    const old = read(f);
    if (old != null && !old.startsWith(MARK)) {
      // the project's own server is kept as it is; the setting just points at it
      const scripts = (pkg && pkg.scripts) || {};
      const own = Object.keys(scripts).find((k) => /\bserve\.mjs\b/.test(String(scripts[k])));
      did.push('kept your own serve.mjs as it is (it decides its own port; check it uses ' + port + ')');
      start = own ? 'npm run ' + own : 'node serve.mjs';
    } else {
      fs.writeFileSync(f, SERVER(root, port));
      did.push(
        'wrote serve.mjs (serves ' + (root === '.' ? 'the project folder' : root + '/') + ' on 127.0.0.1:' + port + ')',
      );
      const s = writeScript(pkgFile, pkg, 'node serve.mjs', did);
      if (!s.ok) return s;
      start = 'npm run ' + s.script;
    }
  } else if (how === 'dev') {
    const fw = framework(pkg || {});
    if (!fw)
      return {
        ok: false,
        why: 'No framework dev server was found in package.json (Vite, Next.js, Astro or Angular). Pick Node.js, or keep your own command.',
      };
    const s = writeScript(pkgFile, pkg, fw.cmd(port), did);
    if (!s.ok) return s;
    start = 'npm run ' + s.script;
  } else {
    fs.mkdirSync(path.join(target, '.harness-local'), { recursive: true });
    const file = path.join(target, '.harness-local', how + '-localhost.conf');
    fs.writeFileSync(file, (how === 'apache' ? APACHE : NGINX)(root, port, name));
    did.push(
      'wrote .harness-local/' +
        how +
        '-localhost.conf (127.0.0.1:' +
        port +
        '); your ' +
        (how === 'apache' ? 'Apache' : 'nginx') +
        ' is not changed',
    );
    start =
      how === 'apache'
        ? 'Include the file from httpd.conf, then restart Apache'
        : 'Include the file inside http { } in nginx.conf, then nginx -s reload';
  }
  fs.mkdirSync(path.join(target, '.harness-local'), { recursive: true });
  const st = { how, port, root, start, url: 'http://127.0.0.1:' + port + '/', at: new Date().toISOString() };
  fs.writeFileSync(STATE, JSON.stringify(st, null, 2) + '\n');
  return { ok: true, did, chosen: st };
}

const out = job.act === 'set' ? set() : view();
process.stdout.write(JSON.stringify(out) + '\n');
