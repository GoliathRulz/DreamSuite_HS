// tools/check-amazing3d.mjs - fails when the public Amazing3D repository has a newer release tag than the one this app
// pins (tools/amazing3d.lock.json), so a new Amazing3D version is never missed. Reads the tags only (git ls-remote).
//
//   node tools/check-amazing3d.mjs
// Flow: read the pinned tag, list the public repository's tags, fail when a newer plain vX.Y.Z exists.
// Works with: tools/amazing3d.lock.json, tools/sync-kit.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The repository folder and the pinned Amazing3D release it checks against.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCK = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'amazing3d.lock.json'), 'utf8'));
const r = spawnSync('git', ['ls-remote', '--tags', LOCK.repo], { encoding: 'utf8' });
if (r.status !== 0) {
  console.error('cannot read the Amazing3D tags: ' + (r.stderr || '').trim());
  process.exit(2);
}
const num = (v) => v.split('.').map(Number);
const newer = (a, b) => {
  const x = num(a),
    y = num(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};
const tags = [...r.stdout.matchAll(/refs\/tags\/v(\d+\.\d+\.\d+)$/gm)].map((m) => m[1]);
const ahead = tags.filter((t) => newer(t, LOCK.version)).sort((a, b) => (newer(a, b) ? -1 : 1));
if (ahead.length) {
  console.error(
    'Amazing3D v' +
      ahead[0] +
      ' is out; this app pins ' +
      LOCK.version +
      '. Update tools/amazing3d.lock.json and run npm run kit:sync.',
  );
  process.exit(1);
}
console.log(
  'Amazing3D pin ' +
    LOCK.version +
    ' is current' +
    (tags.includes(LOCK.version) ? '' : ' (its tag is not published yet)') +
    '.',
);
