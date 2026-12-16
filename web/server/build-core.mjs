// build-core.mjs - builds the DreamSuite core add-on (src-tauri/napi) with cargo and copies it to
// web/server/native/dreamsuite.node, where lib/core.mjs loads it. --debug builds the faster test build.
// Flow: npm run build-core (or the Dockerfile's build stage) -> cargo build -p dreamsuite-napi -> copy.
// Works with: src-tauri/napi (the add-on), web/server/lib/core.mjs, web/Dockerfile.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// This folder, the repository folder, and whether to build without optimising.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const debug = process.argv.includes('--debug');
execFileSync(
  'cargo',
  [
    'build',
    '-p',
    'dreamsuite-napi',
    '--manifest-path',
    path.join(ROOT, 'src-tauri', 'Cargo.toml'),
    ...(debug ? [] : ['--release']),
  ],
  { stdio: 'inherit' },
);
const name = { linux: 'libdreamsuite_napi.so', darwin: 'libdreamsuite_napi.dylib', win32: 'dreamsuite_napi.dll' }[
  process.platform
];
if (!name) throw new Error('no add-on name for ' + process.platform);
const built = path.join(ROOT, 'src-tauri', 'target', debug ? 'debug' : 'release', name);
fs.mkdirSync(path.join(HERE, 'native'), { recursive: true });
fs.copyFileSync(built, path.join(HERE, 'native', 'dreamsuite.node'));
console.log('core add-on: ' + path.join('web', 'server', 'native', 'dreamsuite.node'));
