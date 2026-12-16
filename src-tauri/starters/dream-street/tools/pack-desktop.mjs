// Packs the game for the desktop app: copies the page, its style, its code and its pictures into dist/, which the
// Tauri window serves (src-tauri/tauri.conf.json frontendDist). The page's own Content Security Policy gains only
// the app's IPC address, so the page can reach the app's five commands and nothing else.
// --check packs into a temporary folder and fails when anything outside the project, any remote address or any
// unsafe policy would reach the window (the check:desktop suite).
// Flow: copy the fixed list of files, rewrite one meta line, check the result.
// Works with: src-tauri/tauri.conf.json, index.html, src/, art/, harness.config.json (check:desktop).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The project folder, the --check switch, where the pack goes, and the content policy the window needs.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const OUT = CHECK ? fs.mkdtempSync(path.join(os.tmpdir(), 'ds-pack-')) : path.join(ROOT, 'dist');
const IPC = 'connect-src ipc: http://ipc.localhost';

// Copies one file into the packed folder, making its folders first.
function copy(rel) {
  const to = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(ROOT, rel), to);
}

// Lists the files of one folder of the project that the game needs, by extension, as page paths with / (the page
// names them so; path.join gave a backslash path on Windows and the check said the script was not packed).
function files(dir, exts) {
  return fs
    .readdirSync(path.join(ROOT, dir))
    .filter((f) => exts.includes(path.extname(f)))
    .map((f) => dir + '/' + f);
}

// Packs every file the game needs and returns the list.
function pack() {
  if (!CHECK) fs.rmSync(OUT, { recursive: true, force: true });
  const list = ['style.css', ...files('src', ['.js']), ...files('art', ['.webp'])];
  for (const f of list) copy(f);
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  if (!csp) throw new Error('index.html has no Content Security Policy line');
  fs.writeFileSync(path.join(OUT, 'index.html'), html.replace(csp[0], csp[0].replace(csp[1], csp[1] + '; ' + IPC)));
  return ['index.html', ...list];
}

// Checks the packed page: one policy, nothing unsafe, nothing remote, every script it names is packed.
function check(list) {
  const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
  const bad = [];
  const policy = (html.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  if (/unsafe-|\*|https?:\/\/(?!ipc\.localhost)/.test(policy))
    bad.push('the policy allows more than the page and the app: ' + policy);
  for (const f of list.filter((x) => /\.(html|js|css)$/.test(x))) {
    const text = fs.readFileSync(path.join(OUT, f), 'utf8');
    if (/(?:src|href)=["']https?:|import\s[^;]*from\s+["']https?:|fetch\(\s*["']https?:/.test(text))
      bad.push(f + ' loads something from the internet');
  }
  for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g))
    if (!list.includes(m[1])) bad.push('index.html names ' + m[1] + ', which is not packed');
  return bad;
}

const list = pack();
const bad = check(list);
if (CHECK) fs.rmSync(OUT, { recursive: true, force: true });
if (bad.length) {
  for (const b of bad) console.error('check:desktop: ' + b);
  process.exit(1);
}
console.log(
  `${CHECK ? 'check:desktop: ' : ''}packed ${list.length} files${CHECK ? ', policy and sources clean' : ' into dist/'}`,
);
