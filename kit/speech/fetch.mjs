// Flow: Select compatible pinned assets and verify downloads before installation.
// Works with: the offline speech engine and pinned package manifest.
// harness/speech/fetch.mjs - installs and checks the speech engine that pins.json names. Only those addresses (GitHub
// release files and the npm registry, HTTPS only, redirects only to the same hosts), each refused past its pinned size
// or on a SHA-256 mismatch before it is opened; only the files pinned for this platform are kept (no package install
// script ever runs); the folder is built aside, checked in full, then moved into place. `verify` checks every kept
// file again, and that nothing else is there.
//
// Where it lives: SPEECH_DIR if set, else %LOCALAPPDATA%\harness-speech (Windows) or ~/.cache/harness-speech, so 420 MB
// of model never lands in a repository.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

// Directory of this module for resolving adjacent files.
const HERE = path.dirname(fileURLToPath(import.meta.url));
// Manifest of approved speech engine packages.
export const PINS = JSON.parse(fs.readFileSync(path.join(HERE, 'pins.json'), 'utf8'));
// Download hosts permitted for pinned speech assets.
export const HOSTS = ['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', 'registry.npmjs.org'];

// Identify the host platform for binary selection.
export function platform() {
  const p = `${process.platform}-${process.arch}`;
  return PINS.files[p] ? p : null;
}
// Select the required packages for this platform.
export function wanted() {
  const p = platform();
  if (!p) throw new Error(`the speech engine is not pinned for ${process.platform}-${process.arch} yet (pinned: ${Object.keys(PINS.files).join(', ')})`);
  return PINS.files[p];
}
// Locate the installation directory for speech resources.
export function root() {
  if (process.env.SPEECH_DIR) return path.resolve(process.env.SPEECH_DIR);
  const base = process.platform === 'win32' ? (process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')) : path.join(os.homedir(), '.cache');
  return path.join(base, 'harness-speech');
}
export const installedDir = (r = root()) => path.join(r, PINS.version);
export const downloadSize = () => PINS.sources.reduce((n, s) => n + s.size, 0);

const sha256File = (f) => { const h = createHash('sha256'); const fd = fs.openSync(f, 'r'); const b = Buffer.alloc(1 << 20); let n; while ((n = fs.readSync(fd, b, 0, b.length, null)) > 0) h.update(b.subarray(0, n)); fs.closeSync(fd); return h.digest('hex'); };

// Validate relative paths before extracting package contents.
function safeRel(rel) {
  if (!rel || path.isAbsolute(rel) || rel.split(/[\\/]/).some((p) => p === '' || p === '.' || p === '..')) throw new Error(`unsafe place in the speech pins: ${rel}`);
  return rel;
}

/** Every pinned file is there with its hash and nothing else is (READY aside, no links). Throws on the first fault. */
export function verify(dir, want = wanted()) {
  let seen = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      const rel = path.relative(dir, p).split(path.sep).join('/');
      if (e.isSymbolicLink()) throw new Error(`the speech folder holds a link: ${rel}`);
      if (e.isDirectory()) { walk(p); continue; }
      if (rel === 'READY') continue;
      if (!want[rel]) throw new Error(`the speech folder holds a file it should not: ${rel}`);
      if (sha256File(p) !== want[rel]) throw new Error(`a speech file was changed: ${rel}`);
      seen++;
    }
  };
  if (!fs.existsSync(path.join(dir, 'READY'))) throw new Error(`the speech engine is not installed in ${dir}: run npm run harness:speech -- install`);
  walk(dir);
  if (seen !== Object.keys(want).length) throw new Error(`the speech folder is missing ${Object.keys(want).length - seen} file(s)`);
}

/** One entry of a NumPy .npz (a zip), stored uncompressed, found through the central directory. */
export function npzEntry(buf, name) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('the voices file is not a zip');
  const count = buf.readUInt16LE(e + 10);
  let c = buf.readUInt32LE(e + 16);
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(c) !== 0x02014b50) throw new Error('the voices file\'s directory is broken');
    const method = buf.readUInt16LE(c + 10); const size = buf.readUInt32LE(c + 20);
    const nl = buf.readUInt16LE(c + 28); const xl = buf.readUInt16LE(c + 30); const cl = buf.readUInt16LE(c + 32);
    const local = buf.readUInt32LE(c + 42);
    if (buf.toString('utf8', c + 46, c + 46 + nl) === name) {
      if (method !== 0) throw new Error(`${name} is compressed`);
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      return buf.subarray(start, start + size);
    }
    c += 46 + nl + xl + cl;
  }
  throw new Error(`${name} is not in the voices file`);
}

/** Reads a .tgz from disk and calls take(name, bytes) for each plain file whose name `want(name)` accepts. */
export async function eachTarFile(file, want, take) {
  const gz = fs.createReadStream(file).pipe(zlib.createGunzip());
  let buf = Buffer.alloc(0); let need = null; let longName = null;
  for await (const chunk of gz) {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    for (;;) {
      if (!need) {
        if (buf.length < 512) break;
        const h = buf.subarray(0, 512);
        if (h.every((x) => x === 0)) { buf = buf.subarray(512); continue; }
        const str = (a, b) => h.toString('utf8', a, b).replace(/\0.*$/s, '');
        const size = parseInt(str(124, 136).trim() || '0', 8);
        const type = String.fromCharCode(h[156] || 48);
        const prefix = str(345, 500);
        let name = longName || (prefix ? prefix + '/' : '') + str(0, 100);
        longName = null;
        need = { name, size, type, pad: Math.ceil(size / 512) * 512 };
        buf = buf.subarray(512);
      }
      if (buf.length < need.pad) break;
      const body = buf.subarray(0, need.size);
      if (need.type === 'L') longName = body.toString('utf8').replace(/\0.*$/s, '');
      else if ((need.type === '0' || need.type === '\0') && want(need.name)) take(need.name, Buffer.from(body));
      buf = buf.subarray(need.pad); need = null;
    }
  }
}

// Fetch the requested file from an approved host.
async function download(src, to, tick) {
  const u = new URL(src.url);
  if (u.protocol !== 'https:' || !HOSTS.includes(u.hostname)) throw new Error(`not a pinned speech host: ${src.url}`);
  let url = src.url;
  let res;
  for (let hops = 0; ; hops++) {
    res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': 'harness-speech' } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      const next = new URL(res.headers.get('location'), url);
      if (next.protocol !== 'https:' || !HOSTS.includes(next.hostname) || hops >= 5) throw new Error(`${src.id}: redirected off the pinned hosts (${next.hostname})`);
      url = next.href; continue;
    }
    break;
  }
  if (!res.ok) throw new Error(`${src.id}: ${new URL(url).hostname} answered ${res.status}`);
  const len = Number(res.headers.get('content-length') || 0);
  if (len && len !== src.size) throw new Error(`${src.id} is not the pinned size`);
  const h = createHash('sha256'); const out = fs.createWriteStream(to); let got = 0;
  for await (const chunk of res.body) {
    got += chunk.length;
    if (got > src.size) { out.destroy(); throw new Error(`${src.id} is larger than pinned`); }
    h.update(chunk);
    if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
    tick(chunk.length);
  }
  await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
  if (got !== src.size || h.digest('hex') !== src.sha256) throw new Error(`${src.id} does not match its pinned hash`);
}

// Create an output file without overwriting existing data.
function writeNew(file, bytes) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes, { flag: 'wx' }); }

/** Puts one checked source's pinned files into `dir`. */
export async function extract(src, file, dir, want = wanted()) {
  if (src.kind === 'file') {
    const to = path.join(dir, safeRel(src.keep['']));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(file, to);
  } else if (src.kind === 'npz') {
    const buf = fs.readFileSync(file);
    for (const [from, to] of Object.entries(src.keep)) writeNew(path.join(dir, safeRel(to)), npzEntry(buf, from));
  } else if (src.kind === 'tgz') {
    await eachTarFile(file, (n) => src.keep[n] && want[src.keep[n]], (n, bytes) => writeNew(path.join(dir, safeRel(src.keep[n])), bytes));
  } else throw new Error(`unknown kind of speech download: ${src.kind}`);
}

/** Downloads, checks and installs the pinned engine. `say(step, pct)` reports progress. Returns the folder. */
export async function install({ dir = root(), say = () => {} } = {}) {
  const want = wanted();
  const part = path.join(dir, PINS.version + '.part');
  fs.rmSync(part, { recursive: true, force: true });
  fs.mkdirSync(path.join(part, '_dl'), { recursive: true });
  const total = downloadSize(); let got = 0; let last = -1;
  try {
    for (const src of PINS.sources) {
      const dl = path.join(part, '_dl', src.id);
      await download(src, dl, (n) => { got += n; const pct = Math.min(99, Math.floor((got * 100) / total)); if (pct !== last) { last = pct; say(`Downloading ${Math.round(got / 1e6)} of ${Math.round(total / 1e6)} MB`, pct); } });
      await extract(src, dl, part, want);
      fs.rmSync(dl, { force: true });
    }
    fs.rmSync(path.join(part, '_dl'), { recursive: true, force: true });
    fs.writeFileSync(path.join(part, 'READY'), PINS.version);
    say('Checking every file', 99);
    verify(part, want);
    const final = installedDir(dir);
    fs.rmSync(final, { recursive: true, force: true });
    fs.renameSync(part, final);
    for (const e of fs.readdirSync(dir)) if (e !== PINS.version) fs.rmSync(path.join(dir, e), { recursive: true, force: true });
    say('Installed', 100);
    return final;
  } catch (e) {
    fs.rmSync(part, { recursive: true, force: true });
    throw e;
  }
}
