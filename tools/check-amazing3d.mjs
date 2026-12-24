// Check the Amazing3D release pins and actual Studio bundle before building or publishing.
// Flow: compare stable upstream tags, peeled commits and the generated kit record, then hash Studio files.
// Works with: sync-kit.mjs, amazing3d.lock.json, Windows and Mac release jobs.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Only this release repository is trusted.
const repo = 'https://github.com/GoliathRulz/Amazing3D.git';
// The release checker always reads the checkout containing this script.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Read release metadata with no fallback to a possibly stale value.
function record(name) {
  return JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
}
// Check lightweight and annotated tags. The desktop app and rules use separate version series.
function latest(refs, prefix, pin) {
  const versions = [...refs.keys()]
    .filter((tag) => tag.startsWith(prefix))
    .map((tag) => tag.slice(prefix.length))
    .filter((version) => /^\d+\.\d+\.\d+$/.test(version))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  const tag = prefix + versions[0];
  if (!versions.length || versions[0] !== pin.version || (refs.get(tag + '^{}') ?? refs.get(tag)) !== pin.commit)
    throw Error(
      'Check Amazing3D ' +
        prefix +
        ' releases. Expected ' +
        (versions[0] ?? 'a published version') +
        ', pinned ' +
        pin.version +
        '. Refresh the pin, sync the kit and retest.',
    );
}
// Detect stale, changed and extra files in the embedded Studio.
function bundle(dir, expected) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      bundle(full, expected);
      continue;
    }
    const name = path.relative(path.join(root, 'kit'), full).split(path.sep).join('/');
    if (!item.isFile() || createHash('sha256').update(fs.readFileSync(full)).digest('hex') !== expected.get(name))
      throw Error('Amazing3D bundle mismatch: ' + name);
    expected.delete(name);
  }
}
// Verify lock, generated inventory and release tags together on each run.
function check() {
  const lock = record('tools/amazing3d.lock.json');
  const kit = record('kit/KIT-SOURCE.json');
  if (lock.repo !== repo || ['repo', 'version', 'commit'].some((key) => lock[key] !== kit.amazing3d[key]))
    throw Error('Amazing3D kit did not sync with the lock.');
  const tags = execFileSync('git', ['ls-remote', '--tags', repo], { encoding: 'utf8', timeout: 45000 });
  const refs = new Map([...tags.matchAll(/^([a-f0-9]{40})\s+refs\/tags\/(\S+)$/gm)].map((m) => [m[2], m[1]]));
  latest(refs, 'v', lock);
  latest(refs, 'app-v', lock.desktop);
  const expected = new Map(Object.entries(kit.files).filter(([name]) => name.startsWith('amazing3d/')));
  bundle(path.join(root, 'kit/amazing3d'), expected);
  if (expected.size) throw Error('Missing Amazing3D files. Run kit:sync.');
  console.log(
    'Verified bundled Amazing3D ' + lock.version + ' and standalone desktop release pin ' + lock.desktop.version + '.',
  );
}
check();
