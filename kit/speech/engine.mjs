// Flow: Encode text in bounded batches and synthesize audio with the selected voice.
// Works with: ./fetch.mjs.
// harness/speech/engine.mjs - offline text to speech for any project: Kokoro 82M v1.0 (Apache 2.0) in full precision
// on ONNX Runtime for Node (MIT), words to sounds by eSpeak NG (GPL-3.0-or-later, inside the phonemizer package,
// Apache 2.0), voice af_heart at speed 0.94. Nothing here opens a connection: the files come from
// `npm run harness:speech -- install`, which downloads only what pins.json names and checks every hash.
//
// The steps follow kokoro-onnx 0.6.1, so the voice matches what its Python package makes from the same text (the
// phonemes matched on 452 test sentences, the model's output to 3e-5): punctuation kept and quotes and brackets read in
// context (phonemizer 3.6 rules), batches of at most 510 phonemes cut at a sentence, a clause, then a word, silence
// trimmed 60 dB under the loudest frame, 0.25 s after a sentence and 0.1 s after a clause between batches.
//
//   import { openSpeaker } from './harness/speech/engine.mjs';
//   const s = await openSpeaker();            // the installed engine (see README.md for where it lives)
//   const pcm = await s.say('Hello there.');  // Int16 mono samples at 24 kHz, as a Buffer
//   fs.writeFileSync('hello.wav', wav(pcm));
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { installedDir, verify } from './fetch.mjs';

// Token vocabulary used to encode utterances.
const VOCAB = {";":1,":":2,",":3,".":4,"!":5,"?":6,"\u2014":9,"…":10,"\"":11,"(":12,")":13,"“":14,"”":15," ":16,"̃":17,"ʣ":18,"ʥ":19,"ʦ":20,"ʨ":21,"ᵝ":22,"ꭧ":23,"A":24,"I":25,"O":31,"Q":33,"S":35,"T":36,"W":39,"Y":41,"ᵊ":42,"a":43,"b":44,"c":45,"d":46,"e":47,"f":48,"h":50,"i":51,"j":52,"k":53,"l":54,"m":55,"n":56,"o":57,"p":58,"q":59,"r":60,"s":61,"t":62,"u":63,"v":64,"w":65,"x":66,"y":67,"z":68,"ɑ":69,"ɐ":70,"ɒ":71,"æ":72,"β":75,"ɔ":76,"ɕ":77,"ç":78,"ɖ":80,"ð":81,"ʤ":82,"ə":83,"ɚ":85,"ɛ":86,"ɜ":87,"ɟ":90,"ɡ":92,"ɥ":99,"ɨ":101,"ɪ":102,"ʝ":103,"ɯ":110,"ɰ":111,"ŋ":112,"ɳ":113,"ɲ":114,"ɴ":115,"ø":116,"ɸ":118,"θ":119,"œ":120,"ɹ":123,"ɾ":125,"ɻ":126,"ʁ":128,"ɽ":129,"ʂ":130,"ʃ":131,"ʈ":132,"ʧ":133,"ʊ":135,"ʋ":136,"ʌ":138,"ɣ":139,"ɤ":140,"χ":142,"ʎ":143,"ʒ":147,"ʔ":148,"ˈ":156,"ˌ":157,"ː":158,"ʰ":162,"ʲ":164,"↓":169,"→":171,"↗":172,"↘":173,"ᵻ":177};
// Playback rate for synthesized speech.
const SPEED = 0.94;
// Audio sample rate for encoded output.
const RATE = 24000;
// Phoneme limit for one synthesis batch.
const MAX_PHONEMES = 510;

// af_heart.npy: one row of 256 style numbers per phoneme count (510 rows).
export function npy(buf) {
  if (buf.toString('latin1', 1, 6) !== 'NUMPY') throw new Error('the voice file is not a NumPy array');
  const hl = buf.readUInt16LE(8);
  const head = buf.toString('latin1', 10, 10 + hl);
  if (!head.includes("'<f4'") || head.includes("'fortran_order': True")) throw new Error('the voice file has an unexpected layout');
  const body = buf.subarray(10 + hl);
  return new Float32Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.length));
}

// --- words to phonemes: phonemizer 3.x with preserve_punctuation (marks kept, quotes and brackets read in context)
const MARKS = /(\s*(?:[;:!?¡¿\u2014…"«»“”(){}\[\]]|(?<![0-9])[,.]|[,.](?![0-9]))+\s*)+/g;
const INLINE = '"«»“”‘’„‹›()[]{}';
const isInline = (m) => { m = m.replace(/\s+/g, ''); return !!m && [...m].every((c) => INLINE.includes(c)); };
const words = (s) => s.split(' ').filter(Boolean);
// `phonemize` is eSpeak NG's (phonemizer package); passed in so the steps can be tested without it.
export async function phonemes(text, phonemize) {
  const ph = async (s) => (await phonemize(s, 'en-us')).join(' ').trim();
  text = text.trim();
  const chunks = []; const parts = []; let cur = 0;
  for (const m of text.matchAll(MARKS)) {
    if (m.index > cur) { parts.push(chunks.length); chunks.push(text.slice(cur, m.index)); }
    parts.push(m[0]); cur = m.index + m[0].length;
  }
  if (cur < text.length) { parts.push(chunks.length); chunks.push(text.slice(cur)); }
  const out = []; for (const c of chunks) out.push(await ph(c));
  const groups = []; let g = [];
  parts.forEach((p, n) => {
    if (typeof p !== 'number') return;
    if (g.length && n >= 2 && parts[n - 2] === g[g.length - 1] && isInline(parts[n - 1])) g.push(p);
    else { if (g.length > 1) groups.push(g); g = [p]; }
  });
  if (g.length > 1) groups.push(g);
  const ctx = new Map();
  for (const grp of groups) {
    const whole = words(await ph(grp.map((i) => chunks[i]).join(' ')));
    const counts = grp.map((i) => words(out[i]).length);
    if (!counts.every(Boolean) || whole.length !== counts.reduce((a, b) => a + b)) continue;
    let k = 0;
    grp.forEach((i, j) => { ctx.set(i, whole.slice(k, k + counts[j]).join(' ')); k += counts[j]; });
  }
  let s = '';
  for (const p of parts) {
    if (typeof p === 'string') s = s.replace(/ $/, '') + p;
    else { const c = ctx.get(p) ?? out[p]; if (c) s += c + ' '; }
  }
  // This eSpeak NG build writes "or" sounds as oːɹ where the one kokoro-onnx uses writes ɔːɹ (the only difference
  // on the 452 help lines).
  s = s.replace(/oːɹ/g, 'ɔːɹ');
  return [...s].filter((c) => c in VOCAB).join('').trim().split(/\s+/).join(' ');
}

// --- batches of at most 510 phonemes, cut at a sentence, then a clause, then a word (kokoro-onnx chunker.py)
const SENT = '.!?…'; const CLAUSE = ',;:';
const BOUNDS = [/(?<=[.!?…])\s+/, /(?<=[,;:])\s+/, /\s+/];
// Break text into units for speech synthesis.
export function* atoms(s, max, level = 0) {
  if (s.length <= max) { if (s) yield s; return; }
  for (let i = level; i < BOUNDS.length; i++) {
    const pieces = s.split(BOUNDS[i]);
    if (pieces.length > 1) { for (const p of pieces) yield* atoms(p.trim(), max, i + 1); return; }
  }
  for (let i = 0; i < s.length; i += max) yield s.slice(i, i + max);
}
// Group speech units within the phoneme budget.
export function pack(lengths, limit) {
  const out = []; let start = 0; let size = 0;
  lengths.forEach((len, i) => {
    const cand = i === start ? len : size + 1 + len;
    if (cand > limit && i > start) { out.push([start, i]); start = i; size = len; } else size = cand;
  });
  if (lengths.length) out.push([start, lengths.length]);
  return out;
}
// Prepare ordered batches for the speech engine.
export function batches(s) {
  const a = [...atoms(s.trim(), MAX_PHONEMES)];
  if (!a.length) return [];
  const lengths = a.map((x) => x.length);
  const fewest = pack(lengths, MAX_PHONEMES).length;
  let low = Math.max(...lengths); let high = MAX_PHONEMES;
  while (low < high) { const mid = (low + high) >> 1; if (pack(lengths, mid).length <= fewest) high = mid; else low = mid + 1; }
  return pack(lengths, low).map(([s0, e]) => a.slice(s0, e).join(' '));
}
const pauseAfter = (b) => { const m = b.trimEnd().slice(-1); return SENT.includes(m) ? 0.25 : CLAUSE.includes(m) ? 0.1 : 0; };

// --- silence trim (librosa.effects.trim: 60 dB below the loudest frame, frames of 2048, hop 512, centred)
export function trim(a) {
  const F = 2048; const H = 512; const pad = F / 2;
  const n = 1 + Math.floor(a.length / H);
  const ms = new Float64Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0; const c = f * H - pad;
    for (let j = 0; j < F; j++) { const i = c + j; if (i >= 0 && i < a.length) sum += a[i] * a[i]; }
    ms[f] = sum / F;
  }
  let max = 0; for (const v of ms) if (v > max) max = v;
  if (max <= 0) return a.subarray(0, 0);
  const floor = max * 1e-6; // 60 dB of power
  let first = -1; let last = -1;
  for (let f = 0; f < n; f++) if (ms[f] > floor) { if (first < 0) first = f; last = f; }
  if (first < 0) return a.subarray(0, 0);
  return a.subarray(first * H, Math.min(a.length, (last + 1) * H));
}

// Synthesize the supplied text with the selected voice.
async function speakWith(m, text) {
  const { ort, session, voice, rows, tokensName, phonemize } = m;
  const all = await phonemes(text, phonemize);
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
  const pcm = Buffer.alloc(len * 2); let o = 0;
  for (const p of parts) for (const x of p) { pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), o); o += 2; }
  return pcm;
}

/** A WAV file (16-bit mono, 24 kHz) around the samples `say` returns. */
export function wav(pcm) {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([b, pcm]);
}

/** Opens the installed engine. Every kept file is checked against pins.json first, unless `check` is false. */
export async function openSpeaker({ dir = installedDir(), check = true } = {}) {
  if (check) verify(dir);
  const require = createRequire(join(dir, 'node_modules', 'x.js'));
  const ort = require('onnxruntime-node');
  const { phonemize } = await import(pathToFileURL(join(dir, 'node_modules', 'phonemizer', 'dist', 'phonemizer.js')).href);
  const voice = npy(readFileSync(join(dir, 'af_heart.npy')));
  const session = await ort.InferenceSession.create(join(dir, 'kokoro-v1.0.onnx'), { executionProviders: ['cpu'] });
  const m = { ort, session, voice, rows: voice.length / 256, tokensName: session.inputNames.includes('input_ids') ? 'input_ids' : 'tokens', phonemize };
  let queue = Promise.resolve();
  return {
    rate: RATE,
    /** Says `text`; one at a time, in order. Returns 16-bit mono samples at 24 kHz. */
    say(text) {
      if (typeof text !== 'string' || !text.trim()) return Promise.reject(new Error('nothing to say'));
      const job = queue.then(() => speakWith(m, text));
      queue = job.catch(() => {});
      return job;
    },
    async close() { await queue; if (session.release) await session.release(); },
  };
}
