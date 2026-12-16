#!/usr/bin/env node
// tools/speech-pins.mjs - writes src-tauri/speech-pins.json, the one place Samantha's optional speech engine is pinned.
//   The app compiles the file in: it downloads only these addresses, checks each download's hash before it opens it,
//   keeps only the files named here and checks every kept file's SHA-256 again before each engine start. Nothing is
//   downloaded by the app until the person turns the part on.
//
// Run it again only to move a pin. It downloads each source once into a scratch folder, checks the hash written below
//   (an npm "integrity" or the model's SHA-256), and records the SHA-256 of every file the app keeps, for each platform
//   the app ships on.
//
//   node tools/speech-pins.mjs [--cache DIR]
// Flow: download each speech file once into a cache, hash it (and every file inside a package), then write the pins
//   file the app checks every download against.
// Works with: src-tauri/speech-pins.json, src-tauri/src/speech.rs.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The repository folder and the pins file it writes.
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'src-tauri', 'speech-pins.json');

// Kokoro 82M v1.0 in full precision (Apache 2.0), as published by kokoro-onnx (MIT) on GitHub; the SHA-256 values
// are the ones SOTC's tools/voice/kokoro-say.py checks (docs/VOICE-STANDARD.md there).
const SOURCES = [
  {
    id: 'model',
    url: 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx',
    sha256: '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5',
    kind: 'file',
    keep: { '': 'kokoro-v1.0.onnx' },
  },
  {
    id: 'voices',
    url: 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin',
    sha256: 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d',
    kind: 'npz',
    keep: { 'af_heart.npy': 'af_heart.npy' },
  },
  {
    id: 'onnxruntime-node',
    url: 'https://registry.npmjs.org/onnxruntime-node/-/onnxruntime-node-1.31.1.tgz',
    integrity: 'sha512-ijnSghbDHVWaQ2nDPmVccPlCHI8kH1Mx1aJ4a/qzRP16bBcVs4E3EqZQKZCkhWnbqN1tuQWxagimFtDpbPYYQw==',
    kind: 'tgz',
    keep: {
      'package/package.json': 'node_modules/onnxruntime-node/package.json',
      'package/dist/index.js': 'node_modules/onnxruntime-node/dist/index.js',
      'package/dist/backend.js': 'node_modules/onnxruntime-node/dist/backend.js',
      'package/dist/binding.js': 'node_modules/onnxruntime-node/dist/binding.js',
      'package/dist/version.js': 'node_modules/onnxruntime-node/dist/version.js',
    },
    // CPU only. DirectML.dll and dxcompiler.dll (Microsoft licences, not open source) are left out: onnxruntime.dll
    // does not import DirectML.dll at load (checked with objdump -p), and the engine asks for the CPU provider only.
    platform: {
      'win32-x64': {
        'package/bin/napi-v6/win32/x64/onnxruntime.dll':
          'node_modules/onnxruntime-node/bin/napi-v6/win32/x64/onnxruntime.dll',
        'package/bin/napi-v6/win32/x64/onnxruntime_binding.node':
          'node_modules/onnxruntime-node/bin/napi-v6/win32/x64/onnxruntime_binding.node',
      },
      'linux-x64': {
        'package/bin/napi-v6/linux/x64/libonnxruntime.so.1':
          'node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime.so.1',
        'package/bin/napi-v6/linux/x64/onnxruntime_binding.node':
          'node_modules/onnxruntime-node/bin/napi-v6/linux/x64/onnxruntime_binding.node',
      },
    },
  },
  {
    id: 'onnxruntime-common',
    url: 'https://registry.npmjs.org/onnxruntime-common/-/onnxruntime-common-1.31.1.tgz',
    integrity: 'sha512-F+nnYNiQtmNJ95V6R/isBJqiVpdANCrsMEg1OaF+Bkbl3GAtzWLR7Ng17Ld0QtYtYJyotOHPJzOQn1Y6PLZjpg==',
    kind: 'tgz',
    keepDir: { from: 'package/dist/cjs/', to: 'node_modules/onnxruntime-common/dist/cjs/', skip: /\.(map|d\.ts)$/ },
    keep: { 'package/package.json': 'node_modules/onnxruntime-common/package.json' },
  },
  {
    id: 'phonemizer',
    url: 'https://registry.npmjs.org/phonemizer/-/phonemizer-1.2.1.tgz',
    integrity: 'sha512-v0KJ4mi2T4Q7eJQ0W15Xd4G9k4kICSXE8bpDeJ8jisL4RyJhNWsweKTOi88QXFc4r4LZlz5jVL5lCHhkpdT71A==',
    kind: 'tgz',
    keep: {
      'package/package.json': 'node_modules/phonemizer/package.json',
      'package/dist/phonemizer.js': 'node_modules/phonemizer/dist/phonemizer.js',
      'package/LICENSE': 'node_modules/phonemizer/LICENSE',
    },
  },
];
const PLATFORMS = ['win32-x64', 'linux-x64'];

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const args = process.argv.slice(2);
const cache = args.includes('--cache')
  ? path.resolve(args[args.indexOf('--cache') + 1])
  : fs.mkdtempSync(path.join(os.tmpdir(), 'speech-pins-'));
fs.mkdirSync(cache, { recursive: true });

// Downloads one speech file into the cache unless it is already there.
async function fetchOnce(src) {
  const file = path.join(cache, path.basename(new URL(src.url).pathname));
  if (!fs.existsSync(file)) {
    const res = await fetch(src.url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`${src.url} answered ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const buf = fs.readFileSync(file);
  if (src.sha256 && sha256(buf) !== src.sha256) throw new Error(`${src.id}: SHA-256 does not match the pin`);
  if (src.integrity) {
    const [alg, want] = src.integrity.split('-');
    if (createHash(alg).update(buf).digest('base64') !== want)
      throw new Error(`${src.id}: integrity does not match the pin`);
  }
  return { file, buf };
}

// Lists every file inside a downloaded npm package with its hash.
function tgzFiles(file) {
  const dir = fs.mkdtempSync(path.join(cache, 'x-'));
  execFileSync('tar', ['xzf', file, '-C', dir]);
  const out = new Map();
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.set(path.relative(dir, p).split(path.sep).join('/'), fs.readFileSync(p));
    }
  };
  walk(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  return out;
}

// A NumPy .npz is a zip; kokoro-onnx's voices file stores every entry uncompressed (method 0).
// Read through the central directory (the local headers may leave the sizes to a trailing descriptor).
function npzEntry(buf, name) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(e + 10);
  let c = buf.readUInt32LE(e + 16);
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(c) !== 0x02014b50) throw new Error('bad zip directory');
    const method = buf.readUInt16LE(c + 10);
    const size = buf.readUInt32LE(c + 20);
    const nl = buf.readUInt16LE(c + 28);
    const xl = buf.readUInt16LE(c + 30);
    const cl = buf.readUInt16LE(c + 32);
    const local = buf.readUInt32LE(c + 42);
    if (buf.toString('utf8', c + 46, c + 46 + nl) === name) {
      if (method !== 0) throw new Error(`${name} is compressed`);
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      return buf.subarray(start, start + size);
    }
    c += 46 + nl + xl + cl;
  }
  throw new Error(`${name} not found`);
}

const pins = {
  comment: 'Written by tools/speech-pins.mjs. Never edit by hand.',
  version: 'kokoro-1.0-full+ort-1.31.1',
  sources: [],
  files: {},
};
for (const p of PLATFORMS) pins.files[p] = {};
for (const src of SOURCES) {
  const { file, buf } = await fetchOnce(src);
  const entry = { id: src.id, url: src.url, kind: src.kind, size: buf.length, sha256: sha256(buf), keep: {} };
  const record = (to, bytes, plats) => {
    for (const p of plats) pins.files[p][to] = sha256(bytes);
  };
  if (src.kind === 'file') {
    entry.keep[''] = src.keep[''];
    record(src.keep[''], buf, PLATFORMS);
  } else if (src.kind === 'npz') {
    for (const [from, to] of Object.entries(src.keep)) {
      entry.keep[from] = to;
      record(to, npzEntry(buf, from), PLATFORMS);
    }
  } else {
    const files = tgzFiles(file);
    const take = (from, to, plats) => {
      if (!files.has(from)) throw new Error(`${src.id}: ${from} is not in the package`);
      entry.keep[from] = to;
      record(to, files.get(from), plats);
    };
    for (const [from, to] of Object.entries(src.keep)) take(from, to, PLATFORMS);
    if (src.keepDir)
      for (const name of [...files.keys()].sort()) {
        if (name.startsWith(src.keepDir.from) && !src.keepDir.skip.test(name))
          take(name, src.keepDir.to + name.slice(src.keepDir.from.length), PLATFORMS);
      }
    for (const [plat, map] of Object.entries(src.platform || {}))
      for (const [from, to] of Object.entries(map)) take(from, to, [plat]);
  }
  pins.sources.push(entry);
}
for (const p of PLATFORMS) pins.files[p] = Object.fromEntries(Object.entries(pins.files[p]).sort());
fs.writeFileSync(OUT, JSON.stringify(pins, null, 2) + '\n');
const total = (p) => Object.keys(pins.files[p]).length;
console.log(
  `wrote ${path.relative(ROOT, OUT)}: ${pins.sources.length} sources, ${PLATFORMS.map((p) => `${p} ${total(p)} files`).join(', ')}`,
);
