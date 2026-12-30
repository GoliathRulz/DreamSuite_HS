// tools/sync-kit.mjs - copies the Harness Kit from a Shadows of the Corn checkout into kit/ and writes
//   kit/KIT-SOURCE.json: the kit's version, the SOTC commit it came from, and the SHA-256 of every file. The app
//   refuses to run a kit whose files do not match that record (src-tauri/src/manifest.rs).
//
//   node tools/sync-kit.mjs --from ../Shadows_of_the_Corn --amazing3d ../Amazing3D
//
// DreamSuite adds hash-checked source comments to the shared kit. Amazing3D comes from its public repository,
//   pinned in tools/amazing3d.lock.json: the checkout must sit at the pinned commit, say the pinned version in its
//   SOURCE.json, pass every line of its
// SHA256SUMS and hold no file those sums leave out. Its amazing3d/ then replaces kit/amazing3d/ whole, and its LICENSE
//   and NOTICE go beside it (Apache 2.0 asks for both). Nothing in it is edited here.
// Flow: copy the kit from a SOTC checkout (or Amazing3D from its pinned tag), hash every file and write
// KIT-SOURCE.json, which the app checks before every run.
// Works with: kit/, src-tauri/src/manifest.rs, tools/amazing3d.lock.json.
import { documentedFiles } from './kit-documentation.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The repository folder, the kit folder it writes, and the command line options.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEST = path.join(ROOT, 'kit');
const args = process.argv.slice(2);
const at = (k) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : null;
};
const from = at('--from');
const a3dFrom = at('--amazing3d');
if (!from || !a3dFrom) {
  console.error(
    'usage: node tools/sync-kit.mjs --from <Shadows_of_the_Corn checkout> --amazing3d <Amazing3D checkout>',
  );
  process.exit(2);
}
const sotc = path.resolve(from);
const src = path.join(sotc, 'tools', 'harness-kit', 'kit');
if (!fs.existsSync(path.join(src, 'start.mjs'))) {
  console.error('no kit at ' + src);
  process.exit(2);
}

const git = (...a) => spawnSync('git', a, { cwd: sotc, encoding: 'utf8' });
const commit = git('rev-parse', 'HEAD').stdout.trim();
if (!/^[0-9a-f]{40}$/.test(commit)) {
  console.error('cannot read the SOTC commit');
  process.exit(2);
}
if (git('status', '--porcelain', '--', 'tools/harness-kit/kit').stdout.trim()) {
  console.error('the SOTC kit folder has uncommitted changes: commit or discard them first');
  process.exit(2);
}
const changelog = fs.readFileSync(path.join(src, 'CHANGELOG.md'), 'utf8');
const m = /^## (\d+\.\d+\.\d+), \d{4}-\d{2}-\d{2}\s*$/m.exec(changelog);
if (!m) {
  console.error('cannot read the kit version from CHANGELOG.md');
  process.exit(2);
}

// Lists every file under a folder, refusing links.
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

// AMAZING3D: check the pinned public copy before anything is replaced.
const LOCK = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'amazing3d.lock.json'), 'utf8'));
const a3d = path.resolve(a3dFrom);
const a3dGit = (...a) => spawnSync('git', a, { cwd: a3d, encoding: 'utf8' });
const a3dHead = a3dGit('rev-parse', 'HEAD').stdout.trim();
if (a3dHead !== LOCK.commit) {
  console.error('the Amazing3D checkout is at ' + a3dHead + ', not the pinned ' + LOCK.commit);
  process.exit(2);
}
if (a3dGit('status', '--porcelain').stdout.trim()) {
  console.error('the Amazing3D checkout has uncommitted changes');
  process.exit(2);
}
const a3dSource = JSON.parse(fs.readFileSync(path.join(a3d, 'SOURCE.json'), 'utf8'));
if (a3dSource.version !== LOCK.version) {
  console.error('Amazing3D says version ' + a3dSource.version + ', the pin says ' + LOCK.version);
  process.exit(2);
}
const sums = new Map();
for (const line of fs.readFileSync(path.join(a3d, 'SHA256SUMS'), 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const mm = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
  if (!mm || mm[2].includes('..') || mm[2].startsWith('/')) {
    console.error('a SHA256SUMS line is not a sum and a path: ' + line);
    process.exit(2);
  }
  sums.set(mm[2], mm[1]);
}
for (const rel of walk(a3d).filter((r) => !r.startsWith('.git/') && r !== 'SHA256SUMS')) {
  const want = sums.get(rel);
  if (!want) {
    console.error('Amazing3D holds a file its SHA256SUMS leaves out: ' + rel);
    process.exit(2);
  }
  const got = crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(a3d, rel)))
    .digest('hex');
  if (got !== want) {
    console.error('Amazing3D ' + rel + ' does not match its SHA256SUMS');
    process.exit(2);
  }
  sums.delete(rel);
}
if (sums.size) {
  console.error('Amazing3D is missing ' + [...sums.keys()].join(', '));
  process.exit(2);
}

// Validate the documentation before changing any installed files.
const sources = new Set(walk(src).sort());
const documented = documentedFiles(src, sources);
fs.rmSync(DEST, { recursive: true, force: true });
const files = {};
for (const rel of sources) {
  const bytes = documented.get(rel) ?? fs.readFileSync(path.join(src, rel));
  fs.mkdirSync(path.dirname(path.join(DEST, rel)), { recursive: true });
  fs.writeFileSync(path.join(DEST, rel), bytes);
  files[rel] = crypto.createHash('sha256').update(bytes).digest('hex');
}
// Amazing3D replaces the kit's own copy whole.
for (const rel of Object.keys(files)) if (rel.startsWith('amazing3d/')) delete files[rel];
fs.rmSync(path.join(DEST, 'amazing3d'), { recursive: true, force: true });
const put = (rel, bytes) => {
  fs.mkdirSync(path.dirname(path.join(DEST, rel)), { recursive: true });
  fs.writeFileSync(path.join(DEST, rel), bytes);
  files[rel] = crypto.createHash('sha256').update(bytes).digest('hex');
};
for (const rel of walk(path.join(a3d, 'amazing3d')).sort())
  put('amazing3d/' + rel, fs.readFileSync(path.join(a3d, 'amazing3d', rel)));
put('AMAZING3D-LICENSE.txt', fs.readFileSync(path.join(a3d, 'LICENSE')));
put('AMAZING3D-NOTICE.txt', fs.readFileSync(path.join(a3d, 'NOTICE')));
const sorted = Object.fromEntries(
  Object.keys(files)
    .sort()
    .map((k) => [k, files[k]]),
);
const record = {
  version: m[1],
  sotcCommit: commit,
  amazing3d: { repo: LOCK.repo, version: LOCK.version, commit: LOCK.commit },
  copied: new Date().toISOString().slice(0, 10),
  documentation: { count: documented.size, catalog: 'tools/kit-notes' },
  files: sorted,
};
fs.writeFileSync(path.join(DEST, 'KIT-SOURCE.json'), JSON.stringify(record, null, 2) + '\n');
console.log(
  'kit ' +
    m[1] +
    ' from SOTC ' +
    commit.slice(0, 9) +
    ' with Amazing3D ' +
    LOCK.version +
    ' (' +
    LOCK.commit.slice(0, 9) +
    '): ' +
    Object.keys(files).length +
    ' files',
);

// THE HELP PAGE'S SEARCH: ui/help.html runs Avalon, the kit's own pinned copy (amazing3d/help/), so the window carries
// the same engine the kit ships, never a second edit of it. Copied as shipped, never edited here.
const UI_AVALON = path.join(ROOT, 'ui', 'avalon');
fs.rmSync(UI_AVALON, { recursive: true, force: true });
fs.mkdirSync(UI_AVALON, { recursive: true });
for (const f of ['avalon.js', 'avalon-ask.js', 'avalon.css', 'LICENSE-avalon.txt', 'VERSION.json']) {
  fs.copyFileSync(path.join(DEST, 'amazing3d', 'help', f), path.join(UI_AVALON, f));
}
console.log(
  'help search: Avalon ' +
    JSON.parse(fs.readFileSync(path.join(UI_AVALON, 'VERSION.json'), 'utf8')).version +
    ' copied to ui/avalon/',
);
