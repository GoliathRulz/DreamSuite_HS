// tools/sync-kit.mjs - copies the Harness Kit from a Shadows of the Corn checkout into kit/ and writes
// kit/KIT-SOURCE.json: the kit's version, the SOTC commit it came from, and the SHA-256 of every file. The app refuses
// to run a kit whose files do not match that record (src-tauri/src/manifest.rs).
//
//   node tools/sync-kit.mjs --from ../Shadows_of_the_Corn
//
// The kit is copied as shipped and never edited here (kit/amazing3d/ is generated in SOTC by tools/kit-amazing3d.mjs).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEST = path.join(ROOT, 'kit');
const args = process.argv.slice(2);
const at = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const from = at('--from');
if (!from) { console.error('usage: node tools/sync-kit.mjs --from <Shadows_of_the_Corn checkout>'); process.exit(2); }
const sotc = path.resolve(from);
const src = path.join(sotc, 'tools', 'harness-kit', 'kit');
if (!fs.existsSync(path.join(src, 'start.mjs'))) { console.error('no kit at ' + src); process.exit(2); }

const git = (...a) => spawnSync('git', a, { cwd: sotc, encoding: 'utf8' });
const commit = git('rev-parse', 'HEAD').stdout.trim();
if (!/^[0-9a-f]{40}$/.test(commit)) { console.error('cannot read the SOTC commit'); process.exit(2); }
if (git('status', '--porcelain', '--', 'tools/harness-kit/kit').stdout.trim()) {
  console.error('the SOTC kit folder has uncommitted changes: commit or discard them first'); process.exit(2);
}
const changelog = fs.readFileSync(path.join(src, 'CHANGELOG.md'), 'utf8');
const m = /^## (\d+\.\d+\.\d+), \d{4}-\d{2}-\d{2}\s*$/m.exec(changelog);
if (!m) { console.error('cannot read the kit version from CHANGELOG.md'); process.exit(2); }

function walk(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isSymbolicLink()) throw new Error('the kit holds a link: ' + r);
    if (e.isDirectory()) out.push(...walk(path.join(dir, e.name), r));
    else if (e.isFile()) out.push(r);
  }
  return out;
}

fs.rmSync(DEST, { recursive: true, force: true });
const files = {};
for (const rel of walk(src).sort()) {
  const bytes = fs.readFileSync(path.join(src, rel));
  fs.mkdirSync(path.dirname(path.join(DEST, rel)), { recursive: true });
  fs.writeFileSync(path.join(DEST, rel), bytes);
  files[rel] = crypto.createHash('sha256').update(bytes).digest('hex');
}
const record = { version: m[1], sotcCommit: commit, copied: new Date().toISOString().slice(0, 10), files };
fs.writeFileSync(path.join(DEST, 'KIT-SOURCE.json'), JSON.stringify(record, null, 2) + '\n');
console.log('kit ' + m[1] + ' from SOTC ' + commit.slice(0, 9) + ': ' + Object.keys(files).length + ' files');

// THE HELP PAGE'S SEARCH (2026-12-11): ui/help.html runs Avalon, the kit's own pinned copy (amazing3d/help/), so the
// window carries the same engine the kit ships, never a second edit of it. Copied as shipped, never edited here.
const UI_AVALON = path.join(ROOT, 'ui', 'avalon');
fs.rmSync(UI_AVALON, { recursive: true, force: true });
fs.mkdirSync(UI_AVALON, { recursive: true });
for (const f of ['avalon.js', 'avalon-ask.js', 'avalon.css', 'LICENSE-avalon.txt', 'VERSION.json']) {
  fs.copyFileSync(path.join(DEST, 'amazing3d', 'help', f), path.join(UI_AVALON, f));
}
console.log('help search: Avalon ' + JSON.parse(fs.readFileSync(path.join(UI_AVALON, 'VERSION.json'), 'utf8')).version + ' copied to ui/avalon/');
