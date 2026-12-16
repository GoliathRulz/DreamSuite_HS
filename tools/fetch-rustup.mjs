// tools/fetch-rustup.mjs - downloads the official rustup installer (rustup-init) pinned by version and SHA-256 from
//   static.rust-lang.org and places it in src-tauri/rustup/, which the installer carries. Nothing unverified is kept.
//
//   node tools/fetch-rustup.mjs Windows x64 (the installer's platform)
//   node tools/fetch-rustup.mjs --target x86_64-unknown-linux-gnu
//
// RUSTUP_VERSION and the hashes below are the one place the bundled installer is pinned; src-tauri/src/rustup.rs
//   carries the same Windows hash and checks the file again before it runs it. The hashes were read from the .sha256
//   files next to each download (checked on 2026-12-14) and the downloads matched them.
// Flow: pick the target, download from the versioned archive address, check its SHA-256, write it in place.
// Works with: src-tauri/tauri.conf.json (resources "rustup/"), src-tauri/src/rustup.rs, .github/workflows/build.yml.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// The pinned rustup release, its file and SHA-256 for each target, and where it is written.
export const RUSTUP_VERSION = '1.29.3';
const PINS = {
  'x86_64-pc-windows-msvc': ['rustup-init.exe', '38027d51d69a5d05493627a0634dbea52d6cd793c8f072d2373d3f4163eec7db'],
  'x86_64-unknown-linux-gnu': ['rustup-init', 'b1c8cb14e30889e7e2999e6b69e62d9e9b9ffc0f4df8180564d306d9680e6c55'],
};
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src-tauri', 'rustup');

// Downloads one pinned rustup-init, checks its hash and writes it; exits non-zero on any mismatch.
async function main() {
  const i = process.argv.indexOf('--target');
  const target = i > 0 ? process.argv[i + 1] : 'x86_64-pc-windows-msvc';
  const pin = PINS[target];
  if (!pin) {
    console.error('no pinned rustup-init for ' + target);
    process.exit(2);
  }
  const [name, sha] = pin;
  const url = 'https://static.rust-lang.org/rustup/archive/' + RUSTUP_VERSION + '/' + target + '/' + name;
  const res = await fetch(url);
  if (!res.ok) {
    console.error('download failed: ' + res.status + ' ' + url);
    process.exit(1);
  }
  const body = Buffer.from(await res.arrayBuffer());
  const got = crypto.createHash('sha256').update(body).digest('hex');
  if (got !== sha) {
    console.error('SHA-256 mismatch for ' + url + ': got ' + got + ', pinned ' + sha);
    process.exit(1);
  }
  fs.mkdirSync(OUT, { recursive: true });
  const dest = path.join(OUT, name);
  fs.writeFileSync(dest, body, { mode: 0o755 });
  console.log(
    'rustup-init ' +
      RUSTUP_VERSION +
      ' for ' +
      target +
      ' checked (' +
      body.length +
      ' bytes) -> ' +
      path.relative(ROOT, dest),
  );
}

main();
