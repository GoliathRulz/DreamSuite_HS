// samantha-voice.mjs: Samantha's spoken answers in the standard voice (Goliath, 2026-12-11: "use this voice for the
// Chatbot and all future work"). Samantha answers only with sentences from the help page, so every sentence she can
// say is known ahead of time: this tool speaks each one once, offline, and the app plays the clips. Nothing speaks at
// run time, no model ships with the app, and nothing leaves the machine.
//
//   node tools/samantha-voice.mjs --models <folder> [--python <venv python>] [--say <kokoro-say.py>]
//
// <folder> holds kokoro-v1.0.onnx and voices-v1.0.bin, checked against the sha256 values below (the voice standard,
// Shadows of the Corn docs/VOICE-STANDARD.md section 3). Needs Playwright (to read the help page exactly as the app
// does), Python with kokoro-onnx 0.6.1 + soundfile, and ffmpeg. Writes ui/voice/<n>.ogg (Opus, mono) and
// ui/voice/lines.js, which records the help page's sha256 so `npm test` fails when the help changes and the voice
// is behind.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const MODELS = opt('models');
const PY = opt('python', 'python3');
const SAY = opt('say', path.join(ROOT, 'tools', 'voice', 'kokoro-say.py'));
const VOICE = 'af_heart';
const SPEED = 0.94;
const SHA = { 'kokoro-v1.0.onnx': '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5', 'voices-v1.0.bin': 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d' };
if (!MODELS) { console.error('usage: node tools/samantha-voice.mjs --models <folder> [--python <python>] [--say <kokoro-say.py>]'); process.exit(2); }
for (const [f, want] of Object.entries(SHA)) {
  const got = crypto.createHash('sha256').update(fs.readFileSync(path.join(MODELS, f))).digest('hex');
  if (got !== want) { console.error(`${f}: sha256 ${got} is not the standard's ${want}. Nothing spoken.`); process.exit(1); }
}

// What Samantha says besides the help's sentences (ui/help.js uses the same words).
// Her personality lines live in ui/persona.js (a plain script for the page); read here without running the page.
const personaBox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'ui', 'persona.js'), 'utf8'), personaBox);
const PERSONA = personaBox.window.SAMANTHA_PERSONA;
export const PHRASES = [
  ...PERSONA.hello, ...PERSONA.lost, ...PERSONA.cocky, ...PERSONA.treats, ...PERSONA.cats, ...(PERSONA.stage || []),
  'You might also like:',
];
const intro = (title) => `Here is what the manual says in "${title}":`;

// EAR-START (the same block is in src-tauri/engine/speak.mjs; a test in speech.rs keeps the two equal)
// Spell for the ear (the voice standard): only the copy sent to the voice changes, never the words on screen.
// A word that starts with a lone "A" is joined with hyphens (A-I, not A I): spaced, Kokoro reads that A as the word "a".
const EAR = [[/\bCtrl\s?K\b/g, 'Control K'], [/\bAmazing3D\b/gi, 'Amazing three D'], [/\b3D\b/g, 'three D'], [/\bRHE\b/g, 'R H E'],
  [/\bAI\b/g, 'A-I'], [/\bVR\b/g, 'V R'], [/\bPC\b/g, 'P C'], [/\bCPU\b/g, 'C P U'], [/\bLM Studio\b/g, 'L M Studio'], [/\bDMN\b/g, 'D M N'],
  [/\bNIST\b/g, 'nist'], [/\bAES\b/g, 'A-E-S'], [/\bGCM\b/g, 'G C M'], [/\bSHA\b/g, 'S H A'], [/\bTOTP\b/g, 'T O T P'], [/\bQR\b/g, 'Q R'],
  [/\bOWASP\b/g, 'oh wasp'], [/\bArgon2id\b/g, 'Argon two I D'], [/\bArgon2\b/g, 'Argon two'], [/\bCI\b/g, 'C I'], [/\bOK\b/g, 'okay'],
  [/\bSP\b/g, 'S P'], [/\bRFC\b/g, 'R F C'], [/\bIETF\b/g, 'I E T F'], [/\bPIN\b/g, 'pin'], [/\bUI\b/g, 'U I'], [/\bAPI\b/g, 'A-P-I'],
  [/\b([A-Z]{3,})\b/g, (m) => m.toLowerCase()], [/\\/g, ' '], [/[_]/g, ' '], [/\s+/g, ' ']];
const ear = (t) => EAR.reduce((s, [re, to]) => s.replace(re, to), t).trim();
// EAR-END
// Lines that are web addresses or citations are shown, not read.
const unread = (t) => /https?:|doi\.|\/\/|www\./i.test(t) || !/[a-z]/i.test(t);

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const helpFile = path.join(ROOT, 'ui', 'help.html');
const b = await chromium.launch();
const p = await b.newPage();
await p.goto('file://' + helpFile);
// The same extraction as ui/help.js (entries) and Avalon's snippet (sentences).
const got = await p.evaluate(() => {
  const sentences = new Set(); const titles = [];
  document.querySelectorAll('.doc section[id]').forEach((s) => {
    const h = s.querySelector('h2'); titles.push(h ? h.textContent : s.id);
    const body = Array.from(s.querySelectorAll('p, dd, dt, li, blockquote')).map((n) => n.textContent).join(' ').trim();
    (body.match(/[^.!?]+[.!?]*\s*/g) || [body]).forEach((x) => { const t = x.trim(); if (t) sentences.add(t); });
    if (body.length <= 220 && body) sentences.add(body);
  });
  return { sentences: [...sentences], titles };
});
await b.close();

const shown = [...new Set([...PHRASES, ...got.titles.map(intro), ...got.sentences])].filter((t) => !unread(t));
const outDir = path.join(ROOT, 'ui', 'voice');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'samvoice-'));
try {
  const script = path.join(tmp, 'script.txt');
  fs.writeFileSync(script, shown.map(ear).join('\n\n') + '\n');
  const wav = path.join(tmp, 'all.wav');
  const res = JSON.parse(execFileSync(PY, ['-I', SAY, '--models', MODELS, '--in', script, '--out', wav, '--voice', VOICE, '--speed', String(SPEED)], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim().split('\n').pop());
  if (res.paragraphs.length !== shown.length) throw new Error(`spoke ${res.paragraphs.length} lines, expected ${shown.length}`);
  const loud = path.join(tmp, 'loud.wav');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', wav, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '24000', '-ac', '1', loud]);
  const lines = {};
  res.paragraphs.forEach(([from, to], i) => {
    const name = String(i + 1).padStart(4, '0') + '.ogg';
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', Math.max(0, from - 0.08).toFixed(3), '-to', (to + 0.18).toFixed(3), '-i', loud,
      '-af', 'afade=t=in:d=0.03,areverse,afade=t=in:d=0.06,areverse', '-c:a', 'libopus', '-b:a', '24k', '-ac', '1', path.join(outDir, name)]);
    lines[shown[i]] = name;
  });
  // LF line ends, so a Windows checkout (CRLF) gives the same hash (src-tauri/src/manifest.rs does the same).
const helpSha = crypto.createHash('sha256').update(fs.readFileSync(helpFile, 'utf8').replace(/\r\n/g, '\n')).digest('hex');
  fs.writeFileSync(path.join(outDir, 'lines.js'), '// Written by tools/samantha-voice.mjs: never edit by hand. Each line Samantha can say -> its clip in this folder.\n' +
    `window.SAMANTHA_VOICE = ${JSON.stringify({ help_sha256: helpSha, voice: VOICE, speed: SPEED, engine: 'Kokoro 82M v1.0 (kokoro-onnx 0.6.1), offline', lines }, null, 0)};\n`);
  const bytes = fs.readdirSync(outDir).reduce((a, f) => a + fs.statSync(path.join(outDir, f)).size, 0);
  console.log(`${shown.length} lines, ${(res.seconds / 60).toFixed(1)} min of speech, ${(bytes / 1048576).toFixed(1)} MB in ui/voice/`);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
