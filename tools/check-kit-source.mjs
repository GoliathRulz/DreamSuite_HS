// tools/check-kit-source.mjs - proves the Harness Kit in kit/ is the one Shadows of the Corn has merged: the commit
//   kit/KIT-SOURCE.json names is on SOTC's main, and every kit file (Amazing3D's part aside, which comes from its own
//   pinned repository) matches SOTC main's tools/harness-kit/kit/ byte for byte, with none missing and none extra.
//   Run before a release:
//
//   node tools/check-kit-source.mjs --sotc ../Shadows_of_the_Corn
//
// It fetches SOTC's main into that checkout (read only: no branch, file or working tree is changed) and reads the kit
//   from git, never from the checkout's files, so local edits there cannot pass for merged work. Exit 0 when it
//   matches, 1 when it does not (with each difference), 2 when it cannot check.
// Flow: KIT-SOURCE.json -> git fetch origin main -> ancestor check -> ls-tree + hashes of origin/main's kit -> compare.
// Works with: tools/sync-kit.mjs (writes KIT-SOURCE.json), kit/, docs/CODE-STANDARD.md (the release steps).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The repository folder and the kit's folder inside SOTC.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT_IN_SOTC = 'tools/harness-kit/kit/';

// Prints why the check cannot run and stops with exit 2.
function cannot(why) {
  console.error('check-kit-source: ' + why);
  process.exit(2);
}

const args = process.argv.slice(2);
const i = args.indexOf('--sotc');
if (i < 0 || !args[i + 1]) cannot('usage: node tools/check-kit-source.mjs --sotc <Shadows_of_the_Corn checkout>');
const sotc = path.resolve(args[i + 1]);
// Runs git in the SOTC checkout and returns its output as a Buffer, or stops when git fails.
const git = (...a) => {
  const r = spawnSync('git', a, { cwd: sotc, maxBuffer: 1 << 30 });
  if (r.status !== 0) cannot('git ' + a.join(' ') + ' failed: ' + String(r.stderr).trim());
  return r.stdout;
};

const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'kit', 'KIT-SOURCE.json'), 'utf8'));
if (!/^[0-9a-f]{40}$/.test(src.sotcCommit || '')) cannot('kit/KIT-SOURCE.json has no SOTC commit');
git('fetch', '--quiet', 'origin', 'main');
const main = String(git('rev-parse', 'FETCH_HEAD')).trim();
const faults = [];
const anc = spawnSync('git', ['merge-base', '--is-ancestor', src.sotcCommit, main], { cwd: sotc });
if (anc.status === 1) faults.push(`the kit came from ${src.sotcCommit.slice(0, 9)}, which is not on SOTC's main`);
else if (anc.status !== 0) cannot('the kit commit ' + src.sotcCommit.slice(0, 9) + ' is not in that checkout');

// SOTC main's kit files, by path inside the kit, with their blob ids.
const merged = new Map();
for (const line of String(git('ls-tree', '-r', main, '--', KIT_IN_SOTC)).split('\n')) {
  const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line);
  if (m && !m[2].slice(KIT_IN_SOTC.length).startsWith('amazing3d/')) merged.set(m[2].slice(KIT_IN_SOTC.length), m[1]);
}
// Amazing3D's part and the license and notice sync-kit puts beside it come from the pinned Amazing3D repository.
const fromAmazing3d = (rel) => rel.startsWith('amazing3d/') || /^AMAZING3D-(LICENSE|NOTICE)\.txt$/.test(rel);
const ours = Object.keys(src.files || {}).filter((rel) => !fromAmazing3d(rel));
for (const rel of ours) {
  if (!merged.has(rel)) {
    faults.push(`${rel}: in kit/ but not in SOTC main's kit`);
    continue;
  }
  const bytes = git('cat-file', 'blob', merged.get(rel));
  const want = crypto.createHash('sha256').update(bytes).digest('hex');
  const have = crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(ROOT, 'kit', rel)))
    .digest('hex');
  if (have !== want) faults.push(`${rel}: differs from SOTC main`);
}
for (const rel of merged.keys()) if (!ours.includes(rel)) faults.push(`${rel}: on SOTC main, missing from kit/`);

if (faults.length) {
  for (const f of faults.slice(0, 40)) console.log('  ' + f);
  if (faults.length > 40) console.log(`  ... and ${faults.length - 40} more`);
  console.log(
    `check-kit-source: kit ${src.version} does not match SOTC main ${main.slice(0, 9)}: ` +
      'sync it with node tools/sync-kit.mjs from a checkout at that commit',
  );
  process.exit(1);
}
console.log(`check-kit-source: kit ${src.version} matches SOTC main ${main.slice(0, 9)} (${ours.length} files)`);
