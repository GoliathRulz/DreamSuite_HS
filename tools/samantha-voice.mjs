// samantha-voice.mjs: Samantha's spoken answers in the standard voice. Samantha answers only with sentences from the
//   help page, so every sentence she can say is known ahead of time: this tool speaks each one once, offline, and the
//   app plays the clips. Nothing speaks at run time, no model ships with the app, and nothing leaves the machine.
//
//   node tools/samantha-voice.mjs --models <folder> [--python <venv python>] [--say <kokoro-say.py>] [--jokes-only]
//   [--fresh]
//
// <folder> holds kokoro-v1.0.onnx and voices-v1.0.bin, checked against the sha256 values below (the voice standard,
// Shadows of the Corn docs/VOICE-STANDARD.md section 3). Needs Playwright (to read the help page exactly as the app
//   does), Python with kokoro-onnx 0.6.1 + soundfile, and ffmpeg. Writes ui/voice/<n>.ogg (Opus, mono) and
//   ui/voice/lines.js, which records the help page's sha256 so `npm test` fails when the help changes and the voice is
//   behind.
// Flow: read every sentence the help page and her persona can say, speak each new one with Kokoro offline, encode it to
//   Opus and write ui/voice/lines.js with the help page's hash.
// Works with: ui/help.html, ui/help-pack.js, ui/persona.js, ui/tours.js, ui/webtours.js, ui/walks.js,
// tools/voice/kokoro-say.py, ui/voice/, src-tauri/src/manifest.rs (its test).
import fs from 'node:fs';
import os from 'node:os';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// The repository folder, the command line options, and the voice standard: Kokoro af_heart at 0.94.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (n, d) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
const MODELS = opt('models');
const PY = opt('python', 'python3');
const SAY = opt('say', path.join(ROOT, 'tools', 'voice', 'kokoro-say.py'));
const VOICE = 'af_heart';
const SPEED = 0.94;
const SHA = {
  'kokoro-v1.0.onnx': '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5',
  'voices-v1.0.bin': 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d',
};
if (!MODELS) {
  console.error('usage: node tools/samantha-voice.mjs --models <folder> [--python <python>] [--say <kokoro-say.py>]');
  process.exit(2);
}
for (const [f, want] of Object.entries(SHA)) {
  const got = crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(MODELS, f)))
    .digest('hex');
  if (got !== want) {
    console.error(`${f}: sha256 ${got} is not the standard's ${want}. Nothing spoken.`);
    process.exit(1);
  }
}

// What Samantha says besides the help's sentences (ui/help.js uses the same words).
// Her personality lines live in ui/persona.js (a plain script for the page); read here without running the page.
const personaBox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'ui', 'persona.js'), 'utf8'), personaBox);
const PERSONA = personaBox.window.SAMANTHA_PERSONA;
// Her walkthrough lines live in ui/tours.js (plain data for the page); each one she says is recorded whole.
const toursBox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'ui', 'tours.js'), 'utf8'), toursBox);
const TOUR_LINES = Object.values(toursBox.window.DS_TOURS || {}).flatMap((t) => t.stops.map((s) => s.sam));
// Her walks through the web Admin suite's pages (ui/webtours.js, played by web/public/websam.js): recorded the same
// way.
const webBox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'ui', 'webtours.js'), 'utf8'), webBox);
const WEB_TOUR_LINES = Object.values(webBox.window.DS_WEB_TOURS || {})
  .flatMap((t) => t.stops.map((s) => s.sam))
  .concat(webBox.window.DS_WEB_TOUR_END ? [webBox.window.DS_WEB_TOUR_END.sam] : []);
// Her Show me walk on every screen of the app (ui/walks.js, played by ui/demo.js): recorded the same way.
const walksBox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'ui', 'walks.js'), 'utf8'), walksBox);
const WALK_LINES = Object.values(walksBox.window.DS_SCREEN_WALKS || {}).flatMap((t) => t.stops.map((s) => s.sam));
// Her narration (ui/narrate.js, Samantha talks to me): each screen's title and tip (ui/views.js), her fixed alert
// lines, and the helper robot's fixed lines, which she reads out on Alerts only and up.
const viewsBox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'ui', 'views.js'), 'utf8'), viewsBox);
const VIEW_LINES = Object.values(viewsBox.window.DS_VIEWS || {}).flatMap((v) => [v[0], v[3]]);
const narrBox = { window: {}, document: { addEventListener: () => {} } };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'ui', 'narrate.js'), 'utf8'), narrBox);
const NARR_LINES = Object.values(narrBox.window.Narrate.LINES);
const BOT_LINES = fs
  .readdirSync(path.join(ROOT, 'ui'))
  .filter((f) => f.endsWith('.js'))
  .flatMap((f) => [
    ...fs.readFileSync(path.join(ROOT, 'ui', f), 'utf8').matchAll(/Bot\.come\(\s*'[a-z-]+',\s*'((?:[^'\\]|\\.)*)'/g),
  ])
  .map((m) => m[1].replace(/\\'/g, "'"))
  .filter((t) => /[.!?]$/.test(t));
// Each lesson step as Samantha reads it (ui/help-pack.js joins a step's paragraphs around its command boxes), cut into
// sentences the same way her lessons cut them, so a sentence that runs across a command box still has its clip.
const packBox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'ui', 'help-pack.js'), 'utf8'), packBox);
const STEP_LINES = (packBox.window.HELP_PACK.entries || []).flatMap((e) =>
  (e.steps || []).flatMap((st) =>
    (String(st.text).match(/[^.!?]+[.!?]*\s*/g) || []).map((x) => x.trim()).filter(Boolean),
  ),
);
export const PHRASES = [
  ...TOUR_LINES,
  ...WEB_TOUR_LINES,
  ...WALK_LINES,
  ...VIEW_LINES,
  ...Object.values(webBox.window.DS_WEB_TOURS || {}).map((t) => t.title),
  ...NARR_LINES,
  ...BOT_LINES,
  ...STEP_LINES,
  ...PERSONA.hello,
  ...(PERSONA.catchup || []),
  ...PERSONA.lost,
  ...PERSONA.cocky,
  ...PERSONA.treats,
  ...(PERSONA.stage || []),
  'You might also like:',
  // The line she opens a security badge with (samstage.js present), one per badge in ui/badges.js.
  ...[
    ...fs
      .readFileSync(path.join(ROOT, 'ui', 'badges.js'), 'utf8')
      .matchAll(/\{ id: '\w+', title: '((?:[^'\\]|\\.)*)'/g),
  ].map((m) => 'This is the ' + m[1].replace(/\\'/g, "'") + ' badge.'),
];
// Her forecast pieces (samstage.js joins them into sentences): numbers too, so they skip the "no letters" filter, and
// each is cut close so the pieces run together.
const FORECAST = new Set([...(PERSONA.forecast || []), ...(PERSONA.catchup || [])]);
// CAT JOKES, TIMED (a timed delivery reads better than lifting her pitch, which changes her voice): the setup a little
// slower (0.9), a pause of 0.75 s, then the punchline slower still (0.84) and ending with "!". Her own voice
// throughout: no pitch change. The punchline is what follows the last "?", else the first sentence is the setup, else
// what follows a ":".
const SETUP_SPEED = 0.9;
const PUNCH_SPEED = 0.84;
const PAUSE_S = 0.75;
// Splits a joke into its question and its answer for timing.
export function jokeParts(t) {
  const q = t.lastIndexOf('?');
  if (q > 0 && q < t.length - 1) return [t.slice(0, q + 1).trim(), t.slice(q + 1).trim()];
  const m = t.match(/^(.+?[.!])\s+(.+)$/);
  if (m) return [m[1].trim(), m[2].trim()];
  const c = t.indexOf(':');
  if (c > 0) return [t.slice(0, c + 1).trim(), t.slice(c + 1).trim()];
  return ['', t];
}
const punchEar = (t) => t.replace(/[.]\s*$/, '!');
const intro = (title) => `Here is what the manual says in "${title}":`;

// EAR-START (the same block is in src-tauri/engine/speak.mjs; a test in speech.rs keeps the two equal)
// Spell for the ear (the voice standard): only the copy sent to the voice changes, never the words on screen. A word
// that starts with a lone "A" is joined with hyphens (A-I, not A I): spaced, Kokoro reads that A as the word "a".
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
  const sentences = new Set();
  const titles = [];
  document.querySelectorAll('.doc section[id]').forEach((s) => {
    const h = s.querySelector('h2');
    titles.push(h ? h.textContent : s.id);
    // Commands in <pre> are never spoken (the same as ui/help.js and tools/help-pack.mjs).
    // The Show me and Play lesson buttons (ui/helpshow.js) are buttons, not words she reads.
    const parts = Array.from(s.querySelectorAll('p, dd, dt, li, blockquote'))
      .filter((n) => !n.closest('.showme-row'))
      .map((n) => {
        const c = n.cloneNode(true);
        c.querySelectorAll('pre').forEach((x) => x.remove());
        return c.textContent;
      });
    const body = parts.join(' ').trim();
    // Each paragraph's own sentences too: a lesson step is read alone, so a step that ends before a command box still
    // has its clip.
    parts.forEach((t) =>
      (t.match(/[^.!?]+[.!?]*\s*/g) || []).forEach((x) => {
        const y = x.replace(/\s+/g, ' ').trim();
        if (y) sentences.add(y);
      }),
    );
    // A lesson step's question (an <h3>) is said aloud in Samantha's lessons too (SamStage.train), so it is recorded.
    s.querySelectorAll('h3').forEach((h) => {
      const t = h.textContent.replace(/\s+/g, ' ').trim();
      if (t) sentences.add(t);
    });
    (body.match(/[^.!?]+[.!?]*\s*/g) || [body]).forEach((x) => {
      const t = x.trim();
      if (t) sentences.add(t);
    });
    if (body.length <= 220 && body) sentences.add(body);
  });
  return { sentences: [...sentences], titles };
});
await b.close();

const shown = [...new Set([...PHRASES, ...got.titles.map(intro), ...got.sentences, ...FORECAST])]
  .filter((t) => FORECAST.has(t) || !unread(t))
  .filter((t) => !PERSONA.cats.includes(t));
const installed = path.join(ROOT, 'ui', 'voice');
let outDir = installed;
// --jokes-only: speak the cat jokes again and keep every other clip (the help page must not have changed since).
const JOKES_ONLY = argv.includes('--jokes-only');
let kept = null;
if (JOKES_ONLY) {
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(outDir, 'lines.js'), 'utf8'), box);
  kept = box.window.SAMANTHA_VOICE;
  const now = crypto
    .createHash('sha256')
    .update(fs.readFileSync(helpFile, 'utf8').replace(/\r\n/g, '\n'))
    .digest('hex');
  if (kept.help_sha256 !== now) {
    console.error('ui/help.html changed since the voice was recorded: run without --jokes-only.');
    process.exit(1);
  }
}
// REUSE (without it, one changed Help line re-recorded every line, about 75 minutes): a sentence whose
// words are unchanged keeps its clip from the last recording (the folder, or Git's HEAD when the folder is gone),
// when that recording used the same voice and speed. --fresh speaks everything again.
const old = { lines: {}, read: null };
if (!JOKES_ONLY && !argv.includes('--fresh')) {
  const mine = path.join(outDir, 'lines.js');
  const fromGit = (rel) => {
    try {
      return execFileSync('git', ['show', 'HEAD:' + rel], { cwd: ROOT, maxBuffer: 1 << 26 });
    } catch {
      return null;
    }
  };
  const text = fs.existsSync(mine) ? fs.readFileSync(mine, 'utf8') : (fromGit('ui/voice/lines.js') || '').toString();
  if (text) {
    const box = { window: {} };
    try {
      vm.runInNewContext(text, box);
    } catch {
      box.window = {};
    }
    const v = box.window.SAMANTHA_VOICE;
    if (v && v.voice === VOICE && v.speed === SPEED) {
      old.lines = v.lines;
      old.hashes = v.hashes;
      old.read = (name) =>
        fs.existsSync(path.join(outDir, name)) ? fs.readFileSync(path.join(outDir, name)) : fromGit('ui/voice/' + name);
    }
  }
}
// Read existing audio before staging its replacement under new clip numbers.
const keep = new Map();
if (old.read)
  for (const t of shown) {
    const n = old.lines[t];
    if (n && /^[0-9]{4}\.ogg$/.test(n)) {
      const b = old.read(n);
      if (b && b.length) {
        if (old.hashes && old.hashes[t] !== crypto.createHash('sha256').update(b).digest('hex'))
          throw new Error('Unexpected audio for ' + n + '. Restore it or record fresh.');
        keep.set(t, b);
      }
    }
  }
// Keep verified clip numbers stable. Fill holes from removed lines before appending new ones.
function stableOrder(texts) {
  const slots = Array(texts.length).fill(null);
  const pending = [];
  for (const text of texts) {
    const slot = keep.has(text) ? Number(old.lines[text].slice(0, 4)) - 1 : -1;
    if (slot >= 0 && slot < slots.length && slots[slot] === null) slots[slot] = text;
    else pending.push(text);
  }
  let next = 0;
  return slots.map((text) => text ?? pending[next++]);
}
// A new joke, missing hash or explicit recording request requires the timed dialogue to be rebuilt.
function reuseJokes(lines) {
  if (!old.hashes || !old.read || JOKES_ONLY) return false;
  const saved = [];
  for (const [i, text] of PERSONA.cats.entries()) {
    const name = 'cat-' + String(i + 1).padStart(2, '0') + '.ogg';
    if (old.lines[text] !== name || !old.hashes[text]) return false;
    const bytes = old.read(name);
    if (!bytes || crypto.createHash('sha256').update(bytes).digest('hex') !== old.hashes[text]) return false;
    saved.push({ text, name, bytes });
  }
  for (const { text, name, bytes } of saved) {
    fs.writeFileSync(path.join(outDir, name), bytes);
    lines[text] = name;
  }
  return true;
}
// Allocate working space before replacing any existing recording.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'samvoice-'));
try {
  // Keep staging outside the Tauri asset tree, on the same filesystem.
  outDir = fs.mkdtempSync(path.join(ROOT, '.voice-stage-'));
  if (JOKES_ONLY) fs.cpSync(installed, outDir, { recursive: true });
  const TRIM =
    'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,';
  const lines = kept ? kept.lines : {};
  const res = kept ? { seconds: 0 } : speakAll();
  // Speaks every new sentence in one Kokoro run from a script file.
  function speakAll() {
    const ordered = stableOrder(shown);
    ordered.forEach((text, i) => {
      shown[i] = text;
    });
    // Only new sentences go to Kokoro.
    shown.forEach((t, i) => {
      if (keep.has(t)) {
        const name = String(i + 1).padStart(4, '0') + '.ogg';
        fs.writeFileSync(path.join(outDir, name), keep.get(t));
        lines[t] = name;
      }
    });
    const todo = shown.map((t, i) => [t, i]).filter(([t]) => !keep.has(t));
    console.log(`${keep.size} clips kept, ${todo.length} lines to speak`);
    if (!todo.length) return { seconds: 0, paragraphs: [] };
    const script = path.join(tmp, 'script.txt');
    fs.writeFileSync(script, todo.map(([t]) => ear(t)).join('\n\n') + '\n');
    const wav = path.join(tmp, 'all.wav');
    const res = JSON.parse(
      execFileSync(
        PY,
        ['-I', SAY, '--models', MODELS, '--in', script, '--out', wav, '--voice', VOICE, '--speed', String(SPEED)],
        { encoding: 'utf8', maxBuffer: 1 << 26 },
      )
        .trim()
        .split('\n')
        .pop(),
    );
    if (res.paragraphs.length !== todo.length)
      throw new Error(`spoke ${res.paragraphs.length} lines, expected ${todo.length}`);
    const loud = path.join(tmp, 'loud.wav');
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-i',
      wav,
      '-af',
      'loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ar',
      '24000',
      '-ac',
      '1',
      loud,
    ]);
    res.paragraphs.forEach(([from, to], k) => {
      const i = todo[k][1];
      const name = String(i + 1).padStart(4, '0') + '.ogg';
      const piece = FORECAST.has(shown[i]);
      execFileSync('ffmpeg', [
        '-loglevel',
        'error',
        '-y',
        '-ss',
        Math.max(0, from - 0.08).toFixed(3),
        '-to',
        (to + 0.18).toFixed(3),
        '-i',
        loud,
        '-af',
        piece
          ? TRIM + 'afade=t=in:d=0.03,areverse,afade=t=in:d=0.02,apad=pad_dur=0.04'
          : 'afade=t=in:d=0.03,areverse,afade=t=in:d=0.06,areverse',
        '-c:a',
        'libopus',
        '-b:a',
        '24k',
        '-ac',
        '1',
        path.join(outDir, name),
      ]);
      lines[shown[i]] = name;
    });
    return res;
  }
  // the cat jokes: setups in one run, punchlines in another (each its own speed), then setup + pause + punchline
  if (!reuseJokes(lines)) {
    const cats = PERSONA.cats.map(jokeParts);
    const run = (texts, speed, tag) => {
      const f = path.join(tmp, tag + '.txt');
      const w = path.join(tmp, tag + '.wav');
      const l = path.join(tmp, tag + '-loud.wav');
      fs.writeFileSync(f, texts.join('\n\n') + '\n');
      const r = JSON.parse(
        execFileSync(
          PY,
          ['-I', SAY, '--models', MODELS, '--in', f, '--out', w, '--voice', VOICE, '--speed', String(speed)],
          { encoding: 'utf8', maxBuffer: 1 << 26 },
        )
          .trim()
          .split('\n')
          .pop(),
      );
      if (r.paragraphs.length !== texts.length)
        throw new Error(`spoke ${r.paragraphs.length} ${tag} lines, expected ${texts.length}`);
      execFileSync('ffmpeg', [
        '-loglevel',
        'error',
        '-y',
        '-i',
        w,
        '-af',
        'loudnorm=I=-16:TP=-1.5:LRA=11',
        '-ar',
        '24000',
        '-ac',
        '1',
        l,
      ]);
      return { l, marks: r.paragraphs };
    };
    const withSetup = cats.map((c, i) => [c, i]).filter(([c]) => c[0]);
    const su = withSetup.length
      ? run(
          withSetup.map(([c]) => ear(c[0])),
          SETUP_SPEED,
          'setup',
        )
      : null;
    const pu = run(
      cats.map((c) => ear(punchEar(c[1]))),
      PUNCH_SPEED,
      'punch',
    );
    const cut = (src, [from, to], out) =>
      execFileSync('ffmpeg', [
        '-loglevel',
        'error',
        '-y',
        '-ss',
        Math.max(0, from - 0.05).toFixed(3),
        '-to',
        (to + 0.12).toFixed(3),
        '-i',
        src,
        '-af',
        TRIM + 'areverse',
        '-ar',
        '24000',
        '-ac',
        '1',
        out,
      ]);
    cats.forEach((c, i) => {
      const name = 'cat-' + String(i + 1).padStart(2, '0') + '.ogg';
      const p = path.join(tmp, `p${i}.wav`);
      cut(pu.l, pu.marks[i], p);
      const k = withSetup.findIndex(([, j]) => j === i);
      const args = ['-loglevel', 'error', '-y'];
      if (k >= 0) {
        const s = path.join(tmp, `s${i}.wav`);
        cut(su.l, su.marks[k], s);
        // joined first, faded and encoded after: in one filter graph, areverse after concat cut the joke to 0.2 s
        const j = path.join(tmp, `j${i}.wav`);
        execFileSync('ffmpeg', [
          '-loglevel',
          'error',
          '-y',
          '-i',
          s,
          '-i',
          p,
          '-filter_complex',
          `[0]apad=pad_dur=${PAUSE_S}[a];[a][1]concat=n=2:v=0:a=1`,
          j,
        ]);
        args.push('-i', j);
      } else args.push('-i', p);
      execFileSync('ffmpeg', [
        ...args,
        '-af',
        'afade=t=in:d=0.03,areverse,afade=t=in:d=0.06,areverse',
        '-c:a',
        'libopus',
        '-b:a',
        '24k',
        '-ac',
        '1',
        path.join(outDir, name),
      ]);
      const secs = Number(
        execFileSync(
          'ffprobe',
          ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(outDir, name)],
          { encoding: 'utf8' },
        ),
      );
      if (!(secs > 1.2)) throw new Error(`${name} is only ${secs} s long`);
      lines[PERSONA.cats[i]] = name;
    });
  }
  // LF line ends, so a Windows checkout (CRLF) gives the same hash (src-tauri/src/manifest.rs does the same).
  const hashes = Object.fromEntries(
    Object.entries(lines).map(([text, name]) => [
      text,
      crypto
        .createHash('sha256')
        .update(fs.readFileSync(path.join(outDir, name)))
        .digest('hex'),
    ]),
  );
  const helpSha = crypto
    .createHash('sha256')
    .update(fs.readFileSync(helpFile, 'utf8').replace(/\r\n/g, '\n'))
    .digest('hex');
  fs.writeFileSync(
    path.join(outDir, 'lines.js'),
    '// Written by tools/samantha-voice.mjs: never edit by hand. Each line Samantha can say -> its clip in this folder.\n' +
      `window.SAMANTHA_VOICE = ${JSON.stringify({ help_sha256: helpSha, voice: VOICE, speed: SPEED, engine: 'Kokoro 82M v1.0 (kokoro-onnx 0.6.1), offline', lines, hashes }, null, 0)};\n`,
  );
  // Publish only complete sets. Restore the previous folder on a failed rename.
  const previous = outDir + '-previous';
  if (fs.existsSync(installed)) fs.renameSync(installed, previous);
  try {
    fs.renameSync(outDir, installed);
  } catch (error) {
    if (fs.existsSync(previous)) fs.renameSync(previous, installed);
    throw error;
  }
  outDir = installed;
  fs.rmSync(previous, { recursive: true, force: true });
  const bytes = fs.readdirSync(outDir).reduce((a, f) => a + fs.statSync(path.join(outDir, f)).size, 0);
  console.log(
    `${JOKES_ONLY ? 'kept ' + Object.keys(lines).length + ' clips' : shown.length + ' lines'} and ${PERSONA.cats.length} timed jokes, ${(res.seconds / 60).toFixed(1)} min of speech, ${(bytes / 1048576).toFixed(1)} MB in ui/voice/`,
  );
} finally {
  if (outDir !== installed) fs.rmSync(outDir, { recursive: true, force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
}
