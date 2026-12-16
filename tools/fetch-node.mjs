// tools/fetch-node.mjs - downloads the pinned official Node.js build for one platform, checks it against the
// SHA-256 that nodejs.org publishes for that release, and places it where Tauri expects the sidecar:
// src-tauri/binaries/node-<target triple>[.exe]. Nothing unverified is ever kept.
//
//   node tools/fetch-node.mjs                      this machine's platform
//   node tools/fetch-node.mjs --target x86_64-pc-windows-msvc
//
// NODE_VERSION below is the one place the bundled Node is pinned (an LTS line; the kit needs Node 20 or later).
// Still owed (docs/PHASE-0.md): check SHASUMS256.txt's own signature against the Node release keys.
// Flow: pick the platform, download Node and its SHASUMS256, check the hash, unpack the binary to the sidecar path.
// Works with: src-tauri/tauri.conf.json (externalBin), .github/workflows/build.yml.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The pinned Node.js release and where its binaries are written.
export const NODE_VERSION = 'v26.15.0';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src-tauri', 'binaries');

// Rust target triple -> [nodejs.org archive name, path of the program inside it]
const TARGETS = {
  'x86_64-pc-windows-msvc': ['win-x64.zip', 'node.exe'],
  'aarch64-pc-windows-msvc': ['win-arm64.zip', 'node.exe'],
  'x86_64-unknown-linux-gnu': ['linux-x64.tar.xz', 'bin/node'],
  'aarch64-unknown-linux-gnu': ['linux-arm64.tar.xz', 'bin/node'],
  'x86_64-apple-darwin': ['darwin-x64.tar.gz', 'bin/node'],
  'aarch64-apple-darwin': ['darwin-arm64.tar.gz', 'bin/node'],
};

// Asks rustc which platform this build is for.
function hostTriple() {
  const r = spawnSync('rustc', ['--print', 'host-tuple'], { encoding: 'utf8' });
  if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  const m = /host: (\S+)/.exec(spawnSync('rustc', ['-vV'], { encoding: 'utf8' }).stdout || '');
  if (!m) throw new Error('cannot read the Rust host target');
  return m[1];
}

// Downloads one address and returns its bytes, failing on a bad answer.
async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' answered ' + res.status);
  return Buffer.from(await res.arrayBuffer());
}

const args = process.argv.slice(2);
const i = args.indexOf('--target');
const triple = i >= 0 ? args[i + 1] : hostTriple();
const t = TARGETS[triple];
if (!t) {
  console.error('no Node build mapped for ' + triple);
  process.exit(2);
}
const [suffix, inner] = t;
const base = 'https://nodejs.org/dist/' + NODE_VERSION + '/';
const archive = 'node-' + NODE_VERSION + '-' + suffix;

const sums = (await get(base + 'SHASUMS256.txt')).toString('utf8');
const line = sums.split('\n').find((l) => l.trim().endsWith('  ' + archive));
if (!line) {
  console.error(archive + ' is not listed in SHASUMS256.txt');
  process.exit(1);
}
const want = line.trim().split(/\s+/)[0];
const bytes = await get(base + archive);
const got = crypto.createHash('sha256').update(bytes).digest('hex');
if (got !== want) {
  console.error('checksum mismatch for ' + archive + ': refused');
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-node-'));
try {
  const file = path.join(tmp, archive);
  fs.writeFileSync(file, bytes);
  const r = suffix.endsWith('.zip')
    ? spawnSync('tar', ['-xf', file, '-C', tmp], { stdio: 'inherit' })
    : spawnSync('tar', ['-xf', file, '-C', tmp], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('could not unpack ' + archive);
  const program = path.join(tmp, 'node-' + NODE_VERSION + '-' + suffix.replace(/\.(zip|tar\.xz|tar\.gz)$/, ''), inner);
  fs.mkdirSync(OUT, { recursive: true });
  const dest = path.join(OUT, 'node-' + triple + (inner.endsWith('.exe') ? '.exe' : ''));
  fs.copyFileSync(program, dest);
  fs.chmodSync(dest, 0o755);
  console.log(
    'Node ' +
      NODE_VERSION +
      ' for ' +
      triple +
      ' verified (sha256 ' +
      want.slice(0, 12) +
      '...) -> ' +
      path.relative(ROOT, dest),
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
