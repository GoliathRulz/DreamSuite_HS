// check-versions.mjs - one version everywhere (2026-12-15: the web Admin showed "App 1.0.0" on release 1.1.0 because
// the shared core and the web edition kept their own old numbers). The desktop app, the shared Rust core, the web
// edition's add-on and its package must all carry the same version, so a PC and the web Admin built from one commit
// always report the same number and the Admin's version check (web/server/lib/link.mjs) means what it says.
// Flow: read each place a version lives -> print any that differ from package.json's -> exit 1 on any.
// Works with: package.json (npm test runs this), src-tauri/Cargo.toml, src-tauri/core/Cargo.toml,
// src-tauri/napi/Cargo.toml, src-tauri/Cargo.lock, src-tauri/tauri.conf.json, web/package.json, the lock files.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
// The first `version = "x"` line of a Cargo.toml's [package].
const cargo = (p) => (/^version = "([^"]+)"/m.exec(read(p)) || [])[1];
// A crate's version in Cargo.lock.
const locked = (name) => (new RegExp('name = "' + name + '"\\nversion = "([^"]+)"').exec(read('src-tauri/Cargo.lock').replace(/\r\n/g, '\n')) || [])[1];
const want = JSON.parse(read('package.json')).version;
const lock = JSON.parse(read('package-lock.json'));
const wlock = JSON.parse(read('web/package-lock.json'));
const spots = {
  'package-lock.json': lock.version, 'package-lock.json packages[""]': lock.packages && lock.packages[''] && lock.packages[''].version,
  'src-tauri/Cargo.toml': cargo('src-tauri/Cargo.toml'), 'src-tauri/core/Cargo.toml': cargo('src-tauri/core/Cargo.toml'),
  'src-tauri/napi/Cargo.toml': cargo('src-tauri/napi/Cargo.toml'), 'src-tauri/tauri.conf.json': JSON.parse(read('src-tauri/tauri.conf.json')).version,
  'web/package.json': JSON.parse(read('web/package.json')).version, 'web/package-lock.json': wlock.version,
  'web/package-lock.json packages[""]': wlock.packages && wlock.packages[''] && wlock.packages[''].version,
  'Cargo.lock dreamsuite-hs': locked('dreamsuite-hs'), 'Cargo.lock dreamsuite-core': locked('dreamsuite-core'), 'Cargo.lock dreamsuite-napi': locked('dreamsuite-napi'),
};
const bad = Object.entries(spots).filter(([, v]) => v !== want);
for (const [k, v] of bad) console.error('version: ' + k + ' is ' + v + ', package.json is ' + want);
if (bad.length) process.exit(1);
console.log('versions: ' + Object.keys(spots).length + ' places all say ' + want);
