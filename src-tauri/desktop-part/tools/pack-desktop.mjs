// Packs {{NAME}}'s pages for its desktop app (added by DreamSuite): copies the page and the files it needs into
// desktop-dist/ (its own folder, so a build folder of the project's own is never touched), which the Tauri window
// serves (src-tauri/tauri.conf.json frontendDist), and adds the app's own line (version and Update bar,
// desktop/desktop.js and desktop/desktop.css). A Content Security Policy line in the page gains only the app's IPC
// address, so the page reaches the app's three commands and nothing else. --check packs into a temporary folder and
// fails when anything remote, any unsafe policy or a missing script would reach the window (npm run check:desktop).
// Flow: read desktop.json (optional list of files and folders), copy them, add the desktop line, check the result.
// Works with: src-tauri/tauri.conf.json, desktop/desktop.js, desktop/desktop.css, desktop.json, docs/DESKTOP.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The project folder, the --check switch, where the pack goes, the content policy the window needs, and the files and
// folders the pack takes or leaves out.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const OUT = CHECK ? fs.mkdtempSync(path.join(os.tmpdir(), 'ds-pack-')) : path.join(ROOT, 'desktop-dist');
const IPC = "connect-src 'self' ipc: http://ipc.localhost";
const DEFAULT = [
  'index.html',
  'style.css',
  'styles.css',
  'app.js',
  'main.js',
  'src',
  'js',
  'css',
  'art',
  'assets',
  'img',
  'images',
  'fonts',
  'public',
];
const SKIP = new Set(['node_modules', 'desktop-dist', 'target', 'src-tauri', '.git']);
const KINDS = [
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.webp',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.svg',
  '.ico',
  '.woff',
  '.woff2',
  '.mp3',
  '.ogg',
  '.wav',
  '.webm',
  '.mp4',
  '.txt',
];

// Reads desktop.json when there is one: "root" is the folder the pages are packed from (a build output such as
// "dist", default the project itself) and "include" the files and folders under it (default: all of a set root, or
// the usual names).
function config() {
  const f = path.join(ROOT, 'desktop.json');
  const c = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  if (c.root !== undefined && typeof c.root !== 'string') throw new Error('desktop.json: "root" must be a folder path');
  if (c.include !== undefined && (!Array.isArray(c.include) || !c.include.every((x) => typeof x === 'string')))
    throw new Error('desktop.json: "include" must be a list of paths');
  const base = path.resolve(ROOT, c.root || '.');
  if (base !== ROOT && !base.startsWith(ROOT + path.sep))
    throw new Error('desktop.json: "root" is outside the project');
  return { base, list: c.include || (c.root ? ['.'] : DEFAULT) };
}
let BASE = ROOT;

// Turns one wanted name into the project files under it, refusing anything that leaves the project or is a link.
function walk(rel, out) {
  const abs = path.resolve(BASE, rel);
  if (abs !== BASE && !abs.startsWith(BASE + path.sep)) throw new Error(rel + ' is outside the project');
  if (!fs.existsSync(abs)) return;
  const st = fs.lstatSync(abs);
  if (st.isSymbolicLink()) throw new Error(rel + ' is a link; the desktop app packs real files only');
  if (st.isDirectory()) {
    for (const n of fs.readdirSync(abs))
      if (!n.startsWith('.') && !SKIP.has(n)) walk(rel === '.' ? n : rel + '/' + n, out);
  } else if (KINDS.includes(path.extname(abs).toLowerCase()))
    out.add(path.posix.normalize(rel.split(path.sep).join('/')));
}

// Copies one file into the packed folder, making its folders first.
function copy(rel, from = ROOT) {
  const to = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(from, rel), to);
}

// Packs every wanted file plus the desktop line, and returns the packed list.
function pack() {
  if (!CHECK) fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const c = config();
  BASE = c.base;
  const set = new Set();
  for (const w of c.list) walk(w, set);
  if (!set.has('index.html')) throw new Error('the project has no index.html to open in the app');
  set.delete('index.html');
  const list = [...set].sort();
  for (const f of list) copy(f, BASE);
  for (const f of ['desktop/desktop.js', 'desktop/desktop.css']) copy(f);
  let html = fs.readFileSync(path.join(BASE, 'index.html'), 'utf8');
  const csp = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"\s*\/?>/i);
  if (csp) {
    const kept = csp[1]
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d && !/^connect-src\b/.test(d));
    html = html.replace(csp[0], csp[0].replace(csp[1], kept.concat(IPC).join('; ')));
  }
  const tags = '<link rel="stylesheet" href="desktop/desktop.css">\n<script src="desktop/desktop.js" defer></script>\n';
  html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, tags + '</head>') : tags + html;
  fs.writeFileSync(path.join(OUT, 'index.html'), html);
  return ['index.html', ...list, 'desktop/desktop.js', 'desktop/desktop.css'];
}

// Checks the packed pages: nothing unsafe in a policy, nothing loaded from the internet, every script named is packed.
function check(list) {
  const bad = [];
  for (const f of list.filter((x) => /\.(html|js|mjs|css)$/.test(x))) {
    const text = fs.readFileSync(path.join(OUT, f), 'utf8');
    const policy = (text.match(/Content-Security-Policy"\s+content="([^"]+)"/i) || [])[1];
    if (policy && /unsafe-|\*|https?:\/\/(?!ipc\.localhost)/.test(policy))
      bad.push(f + ': the policy allows more than the page and the app: ' + policy);
    if (
      /(?:src|href)=["']https?:|import\s[^;]*from\s+["']https?:|fetch\(\s*["']https?:|url\(\s*["']?https?:/.test(text)
    )
      bad.push(f + ' loads something from the internet (the app works offline: pack it instead)');
    if (f.endsWith('.html')) {
      const dir = path.posix.dirname(f);
      for (const m of text.matchAll(/<script[^>]+src="([^"]+)"/g)) {
        const want = path.posix.normalize(dir === '.' ? m[1] : dir + '/' + m[1]).replace(/^\.\//, '');
        if (!list.includes(want)) bad.push(f + ' names ' + m[1] + ', which is not packed (add it to desktop.json)');
      }
    }
  }
  return bad;
}

// Packs, checks and reports; a problem fails the run with one plain line each.
function main() {
  let list;
  try {
    list = pack();
  } catch (e) {
    console.error('check:desktop: ' + e.message);
    process.exit(1);
  }
  const bad = check(list);
  if (CHECK) fs.rmSync(OUT, { recursive: true, force: true });
  if (bad.length) {
    for (const b of bad) console.error('check:desktop: ' + b);
    process.exit(1);
  }
  console.log(
    `${CHECK ? 'check:desktop: ' : ''}packed ${list.length} files${CHECK ? ', policy and sources clean' : ' into desktop-dist/'}`,
  );
}

main();
