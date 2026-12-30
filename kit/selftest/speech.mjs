// Flow: Exercise speech behavior with controlled cases and report each assertion.
// Works with: ../speech/fetch.mjs, ../speech/engine.mjs.
// harness/selftest/speech.mjs - the optional speech part (harness/speech/): its pins are whole and safe, its readers
// take only what they should, and its text steps match kokoro-onnx's. No download, no model: the words-to-sounds
// step is a stand-in here (the real engine is checked by `npm run harness:speech -- install`, `check` and `say`).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { PINS, HOSTS, npzEntry, eachTarFile, verify } from '../speech/fetch.mjs';
import { phonemes, batches, trim, wav, npy } from '../speech/engine.mjs';

// Build a temporary tar archive for extraction checks.
function tarOf(files) {
  const parts = [];
  for (const [name, body] of Object.entries(files)) {
    const h = Buffer.alloc(512);
    h.write(name, 0); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(body.length.toString(8).padStart(11, '0') + '\0', 124); h.write('00000000000\0', 136);
    h.write('        ', 148); h.write('0', 156); h.write('ustar\0' + '00', 257);
    let sum = 0; for (const b of h) sum += b; h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
    parts.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(parts));
}

// Build a temporary zip archive for extraction checks.
function zipOf(name, data) {
  const n = Buffer.from(name);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4);
  local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24);
  cd.writeUInt16LE(n.length, 28); cd.writeUInt32LE(0, 42);
  const at = 30 + n.length + data.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([local, n, data, cd, n, end]);
}

// Exercise speech behavior against controlled fixture data.
export async function speechSelftest(check) {
  const okSources = PINS.sources.every((s) => { const u = new URL(s.url); return u.protocol === 'https:' && HOSTS.includes(u.hostname) && /^[0-9a-f]{64}$/.test(s.sha256) && s.size > 0; });
  check('speech: every pinned download is HTTPS on a pinned host, with a size and a SHA-256', okSources);
  const plats = Object.keys(PINS.files);
  const everyFileHasASource = plats.every((p) => Object.keys(PINS.files[p]).every((f) => PINS.sources.some((s) => Object.values(s.keep).includes(f))));
  const noClosed = plats.every((p) => Object.keys(PINS.files[p]).every((f) => !/DirectML|dxcompiler/i.test(f)));
  const safe = plats.every((p) => Object.keys(PINS.files[p]).every((f) => !f.split('/').some((x) => x === '..' || x === '') && !path.isAbsolute(f)));
  check('speech: every kept file comes from a pinned source, by a plain relative place, and none is closed source', everyFileHasASource && noClosed && safe && plats.includes('win32-x64'));

  const npyBytes = Buffer.concat([Buffer.from('\x93NUMPY\x01\x00', 'latin1'), Buffer.alloc(2)]);
  const head = "{'descr': '<f4', 'fortran_order': False, 'shape': (2, 256), }";
  const padded = head.padEnd(118, ' ') + '\n';
  npyBytes.writeUInt16LE(padded.length, 8);
  const voiceFile = Buffer.concat([npyBytes, Buffer.from(padded, 'latin1'), Buffer.from(new Float32Array(512).fill(0.5).buffer)]);
  const zip = zipOf('af_heart.npy', voiceFile);
  const got = npy(npzEntry(zip, 'af_heart.npy'));
  check('speech: the voice row is read from the voices file through its directory', got.length === 512 && got[511] === 0.5);
  let missing = false; try { npzEntry(zip, 'other.npy'); } catch { missing = true; }
  check('speech: a voice not in the file is refused, never guessed', missing);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-speech-'));
  try {
    const tgz = path.join(dir, 'p.tgz');
    fs.writeFileSync(tgz, tarOf({ 'package/dist/a.js': Buffer.from('A'), 'package/../evil.js': Buffer.from('E'), 'package/skip.md': Buffer.from('S') }));
    const taken = [];
    await eachTarFile(tgz, (n) => n === 'package/dist/a.js', (n, b) => taken.push(n + '=' + b));
    check('speech: from a package only the files asked for by name are taken', taken.join() === 'package/dist/a.js=A');

    const inst = path.join(dir, 'inst');
    fs.mkdirSync(path.join(inst, 'm'), { recursive: true });
    fs.writeFileSync(path.join(inst, 'm', 'f.bin'), 'x');
    fs.writeFileSync(path.join(inst, 'READY'), 'v');
    const want = { 'm/f.bin': createHash('sha256').update('x').digest('hex') };
    let good = true; try { verify(inst, want); } catch { good = false; }
    fs.writeFileSync(path.join(inst, 'extra.js'), 'y');
    let extra = ''; try { verify(inst, want); } catch (e) { extra = e.message; }
    fs.rmSync(path.join(inst, 'extra.js'));
    fs.writeFileSync(path.join(inst, 'm', 'f.bin'), 'z');
    let changed = ''; try { verify(inst, want); } catch (e) { changed = e.message; }
    check('speech: the installed folder passes only whole: an extra file or a changed one stops it', good && /should not/.test(extra) && /changed/.test(changed));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }

  // A stand-in for eSpeak NG: lower case, one "word" per word.
  const fake = async (s) => [s.toLowerCase().replace(/[0-9]/g, 'n').trim().split(/\s+/).join(' ')];
  const p1 = await phonemes('Hello, world. "Quoted" end', fake);
  check('speech: punctuation is kept the way kokoro-onnx keeps it (quotes hug their words)', p1 === 'hello, world. "quoted" end', p1);
  const p2 = await phonemes('Version 1.5 or 2,000', fake);
  check('speech: a decimal point or a thousands comma stays inside the number', p2 === 'version n.n or n,nnn', p2);
  const long = Array.from({ length: 60 }, (_, i) => 'sentence number ' + 'x'.repeat(i % 5) + '.').join(' ');
  const b = batches(long);
  check('speech: a long text is cut into batches of at most 510 phonemes, at sentence ends', b.length > 1 && b.every((x) => x.length <= 510 && /\.$/.test(x)));
  const sig = new Float32Array(48000); for (let i = 12000; i < 36000; i++) sig[i] = Math.sin(i / 10) * 0.5;
  const t = trim(sig);
  check('speech: silence before and after is trimmed', t.length < 30000 && t.length >= 24000);
  const w = wav(Buffer.alloc(8));
  check('speech: the WAV header says 24 kHz, 16-bit mono', w.toString('ascii', 0, 4) === 'RIFF' && w.readUInt32LE(24) === 24000 && w.readUInt16LE(34) === 16 && w.length === 52);
}
