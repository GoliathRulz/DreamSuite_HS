// Flow: Choose the platform package and verify the encoder before use.
// Works with: the harness runner and its project configuration.
/**
 * encoder.mjs - THE HARNESS'S STANDARD VIDEO AND AUDIO ENCODER: FFmpeg, pinned and checked.
 *
 * FFmpeg (https://ffmpeg.org, LGPL/GPL) is the open-source encoder most video tools are built on. Its project ships
 * source only, so a build comes from a packager. These are the static builds the imageio-ffmpeg project publishes on
 * PyPI (https://pypi.org/project/imageio-ffmpeg/0.6.0/, 2025-01-16): a PyPI file can never be replaced once published,
 * so its SHA-256 holds for good. Two hashes are pinned for each machine: the wheel (PyPI's own digest) and the ffmpeg
 * program inside it. A file that differs in one byte is refused and nothing is written.
 *
 * What the builds hold (read from their own build settings, not by running them): H.264 (libx264), H.265 (libx265),
 * AV1 (libaom, and dav1d to decode on Linux), VP8 and VP9 (libvpx), Opus, Vorbis, MP3 (LAME), WebP, Theora, subtitles
 * (libass) and VMAF scoring; on Windows also the graphics cards' own encoders (NVENC, AMF, Quick Sync through libvpl).
 * Windows and Mac are FFmpeg 7.1, Linux x86-64 and arm64 are 7.0.2. They are GPL builds: right for making the game's
 * films and clips, never a program shipped to players. There is no ffprobe; `ffmpeg -i <file>` reads a file back.
 *
 * Nothing is installed system-wide. The program is kept in HARNESS_ENCODER_DIR, or
 * ~/.cache/harness-encoder/<version>/, and a
 * build asks for it with encoderPath() (it is fetched once, checked every time). HARNESS_FFMPEG names a program to use
 * instead (an encoder a machine already has); it is run only after its `-version` answers.
 *
 *   node encoder.mjs            fetch if needed, check, print the program's path
 *   node encoder.mjs --check    the same, then encode a two second H.264 + AAC clip and read it back
 *
 * The same file is the line's tools/encoder.mjs and the Harness Kit's bin/encoder.mjs, byte for byte.
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

// Pinned encoder distribution version for reproducible downloads.
export const VERSION = 'imageio-ffmpeg-0.6.0';
// Package index used to resolve encoder wheels.
const PYPI = 'https://files.pythonhosted.org/packages/';

/** One pinned build a machine kind: the wheel, its SHA-256 (PyPI's digest), the program inside it and that one's. */
export const BUILDS = {
  'win32-x64': {
    ffmpeg: '7.1', url: PYPI + '2c/c6/fa760e12a2483469e2bf5058c5faff664acf66cadb4df2ad6205b016a73d/imageio_ffmpeg-0.6.0-py3-none-win_amd64.whl',
    wheelSha: '02fa47c83703c37df6bfe4896aab339013f62bf02c5ebf2dce6da56af04ffc0a', wheelSize: 31246824,
    entry: 'imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v7.1.exe', sha: '2ce797a0f88d7f067180338fb227f7b1928ea727bd9a4d7a1d022f7c52af71a3', size: 87638016, name: 'ffmpeg.exe',
  },
  'linux-x64': {
    ffmpeg: '7.0.2', url: PYPI + 'a0/2d/43c8522a2038e9d0e7dbdf3a61195ecc31ca576fb1527a528c877e87d973/imageio_ffmpeg-0.6.0-py3-none-manylinux2014_x86_64.whl',
    wheelSha: 'c7e46fcec401dd990405049d2e2f475e2b397779df2519b544b8aab515195282', wheelSize: 29498237,
    entry: 'imageio_ffmpeg/binaries/ffmpeg-linux-x86_64-v7.0.2', sha: 'e7e7fb30477f717e6f55f9180a70386c62677ef8a4d4d1a5d948f4098aa3eb99', size: 79826272, name: 'ffmpeg',
  },
  'linux-arm64': {
    ffmpeg: '7.0.2', url: PYPI + '33/e7/1925bfbc563c39c1d2e82501d8372734a5c725e53ac3b31b4c2d081e895b/imageio_ffmpeg-0.6.0-py3-none-manylinux2014_aarch64.whl',
    wheelSha: '1d47bebd83d2c5fc770720d211855f208af8a596c82d17730aa51e815cdee6dc', wheelSize: 25632706,
    entry: 'imageio_ffmpeg/binaries/ffmpeg-linux-aarch64-v7.0.2', sha: '6bb182d0d75d23028db82e9e4f723ca69b853d055698486e6984ddb2c06fb8ce', size: 51134160, name: 'ffmpeg',
  },
  'darwin-arm64': {
    ffmpeg: '7.1', url: PYPI + '40/5c/f3d8a657d362cc93b81aab8feda487317da5b5d31c0e1fdfd5e986e55d17/imageio_ffmpeg-0.6.0-py3-none-macosx_11_0_arm64.whl',
    wheelSha: 'b1ae3173414b5fc5f538a726c4e48ea97edc0d2cdc11f103afee655c463fa742', wheelSize: 21113891,
    entry: 'imageio_ffmpeg/binaries/ffmpeg-macos-aarch64-v7.1', sha: '6d175a4743ca50256e89a8cdd731100f9cee33bd79aeea46894d209410dc6617', size: 49368728, name: 'ffmpeg',
  },
};

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** This machine's kind, as BUILDS names it, or null when no build is pinned for it. */
export function machineKind(platform = process.platform, arch = process.arch) {
  const kind = platform + '-' + arch;
  return BUILDS[kind] ? kind : null;
}

/** The folder the program is kept in. */
export function encoderDir() {
  return process.env.HARNESS_ENCODER_DIR || join(homedir(), '.cache', 'harness-encoder', VERSION);
}

/**
 * One file out of a zip (a wheel is one), read from its central directory: stored or deflated, nothing else. Throws
 * when the entry is missing or its size is not the one the directory gives.
 */
export function unzipEntry(zip, want) {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file (no end of central directory)');
  const count = zip.readUInt16LE(eocd + 10);
  let at = zip.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('the zip directory is damaged');
    const method = zip.readUInt16LE(at + 10), packed = zip.readUInt32LE(at + 20), size = zip.readUInt32LE(at + 24);
    const nameLen = zip.readUInt16LE(at + 28), extraLen = zip.readUInt16LE(at + 30), noteLen = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLen);
    at += 46 + nameLen + extraLen + noteLen;
    if (name !== want) continue;
    if (zip.readUInt32LE(local) !== 0x04034b50) throw new Error(want + ': its local header is damaged');
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(start, start + packed);
    const out = method === 0 ? Buffer.from(raw) : method === 8 ? inflateRawSync(raw) : null;
    if (!out) throw new Error(want + ': packed with method ' + method + ', which this reader does not open');
    if (out.length !== size) throw new Error(want + ': ' + out.length + ' bytes, the directory says ' + size);
    return out;
  }
  throw new Error(want + ' is not in the zip');
}

/** The kept program is the pinned one, byte for byte. */
const good = (file, build) => existsSync(file) && statSync(file).size === build.size && sha256(readFileSync(file)) === build.sha;

// Download the selected binary package for the encoder.
async function fetchWheel(build, fetcher) {
  const r = await fetcher(build.url, { signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new Error(`${build.url}: ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (sha256(buf) !== build.wheelSha) throw new Error(`${build.url}: not the pinned file (SHA-256 ${sha256(buf)})`);
  return buf;
}

/** The program's `-version` first line, or null when it does not answer within 20 s. */
export function versionOf(file) {
  const out = spawnSync(file, ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 20000 });
  return out.status === 0 ? (out.stdout || '').split('\n')[0].trim() : null;
}

/**
 * The path of a checked ffmpeg for this machine, fetching the pinned build once when it is not kept yet. Throws, and
 * writes nothing, when the machine has no pinned build or a file is not the pinned one.
 */
export async function encoderPath({ dir = encoderDir(), kind = machineKind(), fetcher = fetch, builds = BUILDS } = {}) {
  if (process.env.HARNESS_FFMPEG) {
    if (!versionOf(process.env.HARNESS_FFMPEG)) throw new Error(`HARNESS_FFMPEG=${process.env.HARNESS_FFMPEG} does not answer -version`);
    return process.env.HARNESS_FFMPEG;
  }
  if (!kind || !builds[kind]) throw new Error(`no pinned encoder build for ${process.platform}-${process.arch} (set HARNESS_FFMPEG to one this machine has)`);
  const build = builds[kind];
  const file = join(dir, build.name);
  if (good(file, build)) return file;
  const program = unzipEntry(await fetchWheel(build, fetcher), build.entry);
  if (sha256(program) !== build.sha) throw new Error(`${build.entry}: not the pinned program (SHA-256 ${sha256(program)})`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(file + '.part', program, { mode: 0o755 });
  renameSync(file + '.part', file);
  if (process.platform !== 'win32') chmodSync(file, 0o755);
  return file;
}

/**
 * Encodes a two second test clip (H.264 video and AAC sound, in MP4) with `ffmpeg`, reads it back, and returns what it
 * found. Throws with ffmpeg's own words when a step fails. The clip is made and removed in a folder of its own.
 */
export function encodeProof(ffmpeg) {
  const tmp = mkdtempSync(join(tmpdir(), 'harness-encoder-'));
  try {
    const clip = join(tmp, 'proof.mp4');
    const make = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-y', clip],
    { encoding: 'utf8', timeout: 120000 });
    if (make.status !== 0) throw new Error('the test clip did not encode: ' + (make.stderr || make.error?.message || '').trim().slice(0, 400));
    const read = spawnSync(ffmpeg, ['-hide_banner', '-i', clip, '-f', 'null', '-'], { encoding: 'utf8', timeout: 120000 });
    const said = read.stderr || '';
    if (read.status !== 0) throw new Error('the test clip did not read back: ' + said.trim().slice(0, 400));
    const video = /Stream #\S+.*Video: h264/.test(said), audio = /Stream #\S+.*Audio: aac/.test(said);
    if (!video || !audio) throw new Error('the test clip is missing ' + (!video ? 'its H.264 video' : 'its AAC sound'));
    return { bytes: statSync(clip).size, video: 'h264', audio: 'aac' };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const file = await encoderPath();
    const version = versionOf(file);
    if (!version) throw new Error(file + ' does not answer -version');
    console.log(file);
    console.log(version);
    if (process.argv.includes('--check')) {
      const proof = encodeProof(file);
      console.log(`encoded and read back a 2 s ${proof.video} + ${proof.audio} clip (${proof.bytes} bytes)`);
    }
  } catch (err) {
    console.error('encoder: ' + err.message);
    process.exit(1);
  }
}
