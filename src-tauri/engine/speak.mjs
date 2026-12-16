// Samantha's speech engine. Compiled into the app and started by it with the bundled Node, Node's permission model on,
// reading only the installed speech folder. Kokoro 82M v1.0 (Apache 2.0), voice af_heart, speed 0.94
// (docs/VOICE-STANDARD in SOTC), on ONNX Runtime (MIT), words to sounds by eSpeak NG (GPL-3, inside the phonemizer
// package, a separate program run here, never linked into the app). Offline: nothing here opens a connection.
//
// The steps follow kokoro-onnx 0.6.1 (the copy SOTC's tools/voice/kokoro-say.py uses) so the voice is the same:
// phonemes matched on all 452 help lines; the model's output matched to 3e-5.
//
// In: one JSON line per job on stdin, {"text": "..."} (the app caps it). Out: one JSON line per job,
// {"ok":true,"rate":24000,"pcm":"<base64 16-bit mono>"} or {"ok":false,"error":"..."}.
// Flow: speech.rs starts it with Node's permission model; it loads Kokoro once, then turns each sentence it is sent
// into phonemes, cuts them into batches and returns the audio.
// Works with: speech.rs, speech-pins.json, ui/samstage.js and ui/help.js (who ask it to speak).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import readline from 'node:readline';

const dir = process.argv[process.argv.length - 1];
const require = createRequire(join(dir, 'node_modules', 'x.js'));
const ort = require('onnxruntime-node');
const { phonemize } = await import(
  pathToFileURL(join(dir, 'node_modules', 'phonemizer', 'dist', 'phonemizer.js')).href
);

// The speech model's symbol table: each punctuation mark and phoneme and the number the model reads it as.
const VOCAB = {
  ';': 1,
  ':': 2,
  ',': 3,
  '.': 4,
  '!': 5,
  '?': 6,
  '\u2014': 9,
  '…': 10,
  '"': 11,
  '(': 12,
  ')': 13,
  '“': 14,
  '”': 15,
  ' ': 16,
  '̃': 17,
  ʣ: 18,
  ʥ: 19,
  ʦ: 20,
  ʨ: 21,
  ᵝ: 22,
  'ꭧ': 23,
  A: 24,
  I: 25,
  O: 31,
  Q: 33,
  S: 35,
  T: 36,
  W: 39,
  Y: 41,
  ᵊ: 42,
  a: 43,
  b: 44,
  c: 45,
  d: 46,
  e: 47,
  f: 48,
  h: 50,
  i: 51,
  j: 52,
  k: 53,
  l: 54,
  m: 55,
  n: 56,
  o: 57,
  p: 58,
  q: 59,
  r: 60,
  s: 61,
  t: 62,
  u: 63,
  v: 64,
  w: 65,
  x: 66,
  y: 67,
  z: 68,
  ɑ: 69,
  ɐ: 70,
  ɒ: 71,
  æ: 72,
  β: 75,
  ɔ: 76,
  ɕ: 77,
  ç: 78,
  ɖ: 80,
  ð: 81,
  ʤ: 82,
  ə: 83,
  ɚ: 85,
  ɛ: 86,
  ɜ: 87,
  ɟ: 90,
  ɡ: 92,
  ɥ: 99,
  ɨ: 101,
  ɪ: 102,
  ʝ: 103,
  ɯ: 110,
  ɰ: 111,
  ŋ: 112,
  ɳ: 113,
  ɲ: 114,
  ɴ: 115,
  ø: 116,
  ɸ: 118,
  θ: 119,
  œ: 120,
  ɹ: 123,
  ɾ: 125,
  ɻ: 126,
  ʁ: 128,
  ɽ: 129,
  ʂ: 130,
  ʃ: 131,
  ʈ: 132,
  ʧ: 133,
  ʊ: 135,
  ʋ: 136,
  ʌ: 138,
  ɣ: 139,
  ɤ: 140,
  χ: 142,
  ʎ: 143,
  ʒ: 147,
  ʔ: 148,
  ˈ: 156,
  ˌ: 157,
  ː: 158,
  ʰ: 162,
  ʲ: 164,
  '↓': 169,
  '→': 171,
  '↗': 172,
  '↘': 173,
  ᵻ: 177,
};
const SPEED = 0.94;
const RATE = 24000;
const MAX_PHONEMES = 510;

// af_heart.npy: one row of 256 style numbers per phoneme count (510 rows).
function npy(buf) {
  if (buf.toString('latin1', 1, 6) !== 'NUMPY') throw new Error('the voice file is not a NumPy array');
  const hl = buf.readUInt16LE(8);
  const head = buf.toString('latin1', 10, 10 + hl);
  if (!head.includes("'<f4'") || head.includes("'fortran_order': True"))
    throw new Error('the voice file has an unexpected layout');
  const body = buf.subarray(10 + hl);
  return new Float32Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.length));
}
const voice = npy(readFileSync(join(dir, 'af_heart.npy')));
const rows = voice.length / 256;
const session = await ort.InferenceSession.create(join(dir, 'kokoro-v1.0.onnx'), { executionProviders: ['cpu'] });
const tokensName = session.inputNames.includes('input_ids') ? 'input_ids' : 'tokens';

// EAR-START (the same block is in tools/samantha-voice.mjs; a test in speech.rs keeps the two equal) Spell for the ear
// (the voice standard): only the copy sent to the voice changes, never the words on screen. A word that starts with a
// lone "A" is joined with hyphens (A-I, not A I): spaced, Kokoro reads that A as the word "a".
const EAR = [
  [/\bCtrl\s?K\b/g, 'Control K'],
  [/\bAmazing3D\b/gi, 'Amazing three D'],
  [/\b3D\b/g, 'three D'],
  [/\bRHE\b/g, 'R H E'],
  [/\bAI\b/g, 'A-I'],
  [/\bVR\b/g, 'V R'],
  [/\bPC\b/g, 'P C'],
  [/\bCPU\b/g, 'C P U'],
  [/\bLM Studio\b/g, 'L M Studio'],
  [/\bDMN\b/g, 'D M N'],
  [/\bNIST\b/g, 'nist'],
  [/\bAES\b/g, 'A-E-S'],
  [/\bGCM\b/g, 'G C M'],
  [/\bSHA\b/g, 'S H A'],
  [/\bTOTP\b/g, 'T O T P'],
  [/\bQR\b/g, 'Q R'],
  [/\bOWASP\b/g, 'oh wasp'],
  [/\bArgon2id\b/g, 'Argon two I D'],
  [/\bArgon2\b/g, 'Argon two'],
  [/\bCI\b/g, 'C I'],
  [/\bOK\b/g, 'okay'],
  [/\bSP\b/g, 'S P'],
  [/\bRFC\b/g, 'R F C'],
  [/\bIETF\b/g, 'I E T F'],
  [/\bPIN\b/g, 'pin'],
  [/\bUI\b/g, 'U I'],
  [/\bAPI\b/g, 'A-P-I'],
  [/\b([A-Z]{3,})\b/g, (m) => m.toLowerCase()],
  [/\\/g, ' '],
  [/[_]/g, ' '],
  [/\s+/g, ' '],
];
const ear = (t) => EAR.reduce((s, [re, to]) => s.replace(re, to), t).trim();
// EAR-END

// --- words to phonemes: phonemizer 3.x with preserve_punctuation (marks kept, quotes and brackets read in context)
const MARKS = /(\s*(?:[;:!?¡¿\u2014…"«»“”(){}[\]]|(?<![0-9])[,.]|[,.](?![0-9]))+\s*)+/g;
const INLINE = '"«»“”‘’„‹›()[]{}';
const isInline = (m) => {
  m = m.replace(/\s+/g, '');
  return !!m && [...m].every((c) => INLINE.includes(c));
};
const words = (s) => s.split(' ').filter(Boolean);
const ph = async (s) => (await phonemize(s, 'en-us')).join(' ').trim();
// Turns text into Kokoro's phonemes with the bundled phonemizer.
async function phonemes(text) {
  text = text.trim();
  const chunks = [];
  const parts = [];
  let cur = 0;
  for (const m of text.matchAll(MARKS)) {
    if (m.index > cur) {
      parts.push(chunks.length);
      chunks.push(text.slice(cur, m.index));
    }
    parts.push(m[0]);
    cur = m.index + m[0].length;
  }
  if (cur < text.length) {
    parts.push(chunks.length);
    chunks.push(text.slice(cur));
  }
  const out = [];
  for (const c of chunks) out.push(await ph(c));
  const groups = [];
  let g = [];
  parts.forEach((p, n) => {
    if (typeof p !== 'number') return;
    if (g.length && n >= 2 && parts[n - 2] === g[g.length - 1] && isInline(parts[n - 1])) g.push(p);
    else {
      if (g.length > 1) groups.push(g);
      g = [p];
    }
  });
  if (g.length > 1) groups.push(g);
  const ctx = new Map();
  for (const grp of groups) {
    const whole = words(await ph(grp.map((i) => chunks[i]).join(' ')));
    const counts = grp.map((i) => words(out[i]).length);
    if (!counts.every(Boolean) || whole.length !== counts.reduce((a, b) => a + b)) continue;
    let k = 0;
    grp.forEach((i, j) => {
      ctx.set(i, whole.slice(k, k + counts[j]).join(' '));
      k += counts[j];
    });
  }
  let s = '';
  for (const p of parts) {
    if (typeof p === 'string') s = s.replace(/ $/, '') + p;
    else {
      const c = ctx.get(p) ?? out[p];
      if (c) s += c + ' ';
    }
  }
  // This eSpeak NG build writes "or" sounds as oːɹ where the one kokoro-onnx uses writes ɔːɹ (the only difference
  // on the 452 help lines).
  s = s.replace(/oːɹ/g, 'ɔːɹ');
  return [...s]
    .filter((c) => c in VOCAB)
    .join('')
    .trim()
    .split(/\s+/)
    .join(' ');
}

// --- batches of at most 510 phonemes, cut at a sentence, then a clause, then a word (kokoro-onnx chunker.py)
const SENT = '.!?…';
const CLAUSE = ',;:';
const BOUNDS = [/(?<=[.!?…])\s+/, /(?<=[,;:])\s+/, /\s+/];
// Cuts text into pieces short enough for the model, at sentences, then clauses, then words.
function* atoms(s, max, level = 0) {
  if (s.length <= max) {
    if (s) yield s;
    return;
  }
  for (let i = level; i < BOUNDS.length; i++) {
    const pieces = s.split(BOUNDS[i]);
    if (pieces.length > 1) {
      for (const p of pieces) yield* atoms(p.trim(), max, i + 1);
      return;
    }
  }
  for (let i = 0; i < s.length; i += max) yield s.slice(i, i + max);
}
// Groups piece lengths into batches under the limit, in order.
function pack(lengths, limit) {
  const out = [];
  let start = 0;
  let size = 0;
  lengths.forEach((len, i) => {
    const cand = i === start ? len : size + 1 + len;
    if (cand > limit && i > start) {
      out.push([start, i]);
      start = i;
      size = len;
    } else size = cand;
  });
  if (lengths.length) out.push([start, lengths.length]);
  return out;
}
// Cuts text into the fewest, most even batches the model can speak.
function batches(s) {
  const a = [...atoms(s.trim(), MAX_PHONEMES)];
  if (!a.length) return [];
  const lengths = a.map((x) => x.length);
  const fewest = pack(lengths, MAX_PHONEMES).length;
  let low = Math.max(...lengths);
  let high = MAX_PHONEMES;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (pack(lengths, mid).length <= fewest) high = mid;
    else low = mid + 1;
  }
  return pack(lengths, low).map(([s0, e]) => a.slice(s0, e).join(' '));
}
const pauseAfter = (b) => {
  const m = b.trimEnd().slice(-1);
  return SENT.includes(m) ? 0.25 : CLAUSE.includes(m) ? 0.1 : 0;
};

// --- silence trim (librosa.effects.trim: 60 dB below the loudest frame, frames of 2048, hop 512, centred)
function trim(a) {
  const F = 2048;
  const H = 512;
  const pad = F / 2;
  const n = 1 + Math.floor(a.length / H);
  const ms = new Float64Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0;
    const c = f * H - pad;
    for (let j = 0; j < F; j++) {
      const i = c + j;
      if (i >= 0 && i < a.length) sum += a[i] * a[i];
    }
    ms[f] = sum / F;
  }
  let max = 0;
  for (const v of ms) if (v > max) max = v;
  if (max <= 0) return a.subarray(0, 0);
  const floor = max * 1e-6; // 60 dB of power
  let first = -1;
  let last = -1;
  for (let f = 0; f < n; f++)
    if (ms[f] > floor) {
      if (first < 0) first = f;
      last = f;
    }
  if (first < 0) return a.subarray(0, 0);
  return a.subarray(first * H, Math.min(a.length, (last + 1) * H));
}

// Speaks one text and returns the audio as WAV bytes.
async function speak(text) {
  const all = await phonemes(text);
  const list = batches(all);
  if (!list.length) throw new Error('nothing to say');
  const parts = [];
  for (let i = 0; i < list.length; i++) {
    const toks = [...list[i]].map((c) => VOCAB[c]).filter((t) => t !== undefined);
    if (!toks.length) continue;
    const row = Math.min(toks.length, rows) - 1;
    const r = await session.run({
      [tokensName]: new ort.Tensor('int64', BigInt64Array.from([0, ...toks, 0], BigInt), [1, toks.length + 2]),
      style: new ort.Tensor('float32', voice.slice(row * 256, row * 256 + 256), [1, 256]),
      speed: new ort.Tensor('float32', Float32Array.from([SPEED]), [1]),
    });
    parts.push(trim(r[session.outputNames[0]].data));
    if (i < list.length - 1) parts.push(new Float32Array(Math.round(pauseAfter(list[i]) * RATE)));
  }
  const len = parts.reduce((n, p) => n + p.length, 0);
  const pcm = Buffer.alloc(len * 2);
  let o = 0;
  for (const p of parts)
    for (const x of p) {
      pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), o);
      o += 2;
    }
  return pcm;
}

process.stdout.write(JSON.stringify({ ready: true }) + '\n');
const rl = readline.createInterface({ input: process.stdin });
let queue = Promise.resolve();
rl.on('line', (line) => {
  queue = queue.then(async () => {
    let answer;
    try {
      const job = JSON.parse(line);
      if (typeof job.text !== 'string' || !job.text.trim()) throw new Error('no text');
      answer = { ok: true, rate: RATE, pcm: (await speak(ear(job.text))).toString('base64') };
    } catch (e) {
      answer = { ok: false, error: String((e && e.message) || e).slice(0, 300) };
    }
    process.stdout.write(JSON.stringify(answer) + '\n');
  });
});
rl.on('close', () => {
  queue.then(() => process.exit(0));
});
