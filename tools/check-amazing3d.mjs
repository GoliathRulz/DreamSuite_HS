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
function newest(refs, prefix) {
  const versions = [...refs.keys()]
    .filter((tag) => tag.startsWith(prefix))
    .map((tag) => tag.slice(prefix.length))
    .filter((version) => /^\d+\.\d+\.\d+$/.test(version))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  return versions[0];
}
// The embedded kit must always exactly match its release, including the source commit.
function latest(refs, prefix, pin) {
  const version = newest(refs, prefix);
  const tag = prefix + version;
  if (!version || version !== pin.version || (refs.get(tag + '^{}') ?? refs.get(tag)) !== pin.commit)
    throw Error(
      'Check Amazing3D ' +
        prefix +
        ' releases. Expected ' +
        (version ?? 'a published version') +
        ', pinned ' +
        pin.version +
        '. Refresh the pin, sync the kit and retest.',
    );
}
// Keep the approved first-install catalog fixed for 2.0.9 even if a later rules pack arrives during packaging.
function verifyRules(refs, pin, suite) {
  if (suite !== '2.0.9') return latest(refs, 'v', pin);
  const tag = 'v1.17.16';
  const expected = 'e2b1a839707fadeb360a029379a6805a8cb41f01';
  if (
    pin.version !== tag.slice(1) ||
    pin.commit !== expected ||
    !refs.has(tag) ||
    (refs.get(tag + '^{}') ?? refs.get(tag)) !== expected
  )
    throw Error('The 2.0.9 first-install rules must match the verified Amazing3D 1.17.16 tag and commit.');
  const current = newest(refs, 'v');
  if (current !== pin.version) console.log('Newer Amazing3D rules available separately: ' + current);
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
// Desktop is downloaded separately. Check the tested baseline and resolve the current published build.
async function desktopRelease(refs, baseline) {
  const prefix = 'app-v';
  const baselineTag = prefix + baseline.version;
  if ((refs.get(baselineTag + '^{}') ?? refs.get(baselineTag)) !== baseline.commit)
    throw Error('Amazing3D Desktop baseline tag changed.');
  const version = newest(refs, prefix);
  if (!version || version.split('.')[0] !== baseline.version.split('.')[0])
    throw Error('Check Amazing3D Desktop compatibility before changing major versions.');
  const tag = prefix + version;
  const commit = refs.get(tag + '^{}') ?? refs.get(tag);
  const response = await fetch('https://api.github.com/repos/GoliathRulz/Amazing3D/releases/tags/' + tag, {
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    headers: { 'User-Agent': 'DreamSuite-release-check' },
  });
  if (!response.ok) throw Error('Cannot confirm Amazing3D Desktop publication: ' + response.status);
  const release = await response.json();
  if (release.tag_name !== tag || release.draft || release.prerelease || !release.published_at)
    throw Error('Amazing3D Desktop release must be published and stable.');
  const assets = new Set(release.assets.filter((a) => a.state === 'uploaded' && a.size > 0).map((a) => a.name));
  const files = [
    'Amazing3D_' + version + '_x64-setup.exe',
    'Amazing3D_' + version + '_amd64.AppImage',
    'Amazing3D_' + version + '_amd64.deb',
    'amazing3d-web-' + version + '.tar.gz',
  ];
  if (!assets.has('SHA256SUMS-app.txt') || files.some((f) => !assets.has(f) || !assets.has(f + '.sig')))
    throw Error('Missing Amazing3D Desktop release files or signatures.');
  console.log('Companion release inventory verified: ' + tag + ' at ' + commit + ' (separate download).');
}
// Verify lock, generated inventory and release tags together on each run.
async function check() {
  const lock = record('tools/amazing3d.lock.json');
  const kit = record('kit/KIT-SOURCE.json');
  if (lock.repo !== repo || ['repo', 'version', 'commit'].some((key) => lock[key] !== kit.amazing3d[key]))
    throw Error('Amazing3D kit did not sync with the lock.');
  const tags = execFileSync('git', ['ls-remote', '--tags', repo], { encoding: 'utf8', timeout: 45000 });
  const refs = new Map([...tags.matchAll(/^([a-f0-9]{40})\s+refs\/tags\/(\S+)$/gm)].map((m) => [m[2], m[1]]));
  verifyRules(refs, lock, record('src-tauri/tauri.conf.json').version);
  await desktopRelease(refs, lock.desktop);
  const expected = new Map(Object.entries(kit.files).filter(([name]) => name.startsWith('amazing3d/')));
  bundle(path.join(root, 'kit/amazing3d'), expected);
  if (expected.size) throw Error('Missing Amazing3D files. Run kit:sync.');
  console.log(
    'Verified bundled Amazing3D ' + lock.version + ' and standalone desktop baseline ' + lock.desktop.version + '.',
  );
}
await check();
