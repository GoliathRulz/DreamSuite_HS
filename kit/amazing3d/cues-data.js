// harness/amazing3d/cues-data.js - GENERATED: the cue book: sound and effect presets, each kind's defaults, a cue file's faults.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/SOUND-AND-FX.md).
/**
 * THE AMAZING3D CUE BOOK: what a model sounds like and what it throws off as it moves, kept with the model, played the
 * same in the studio and in every game. Pure data and checks: no DOM, no audio, no three.js.
 *
 * Each model may have a cue file beside its GLB, <id>.cues.json (format amazing3d-cues/1):
 *   { "format": "amazing3d-cues/1", "id": "fire-ogre", "attack": "smash", "power": "roar", "tone": "fire",
 *     "clips": { "<clip>": [ { "at": 0.5, "sound": "stomp", "fx": "crack", "where": "front", "scale": 1 } ] },
 *     "sounds": { "<own id>": { "recipe": [[...ZzFX numbers]], "gain": 1 } | { "wav": "<base64 WAV>" } } }
 * `attack` and `power` name the model's signature and power kinds (docs/amazing3d/SIGNATURE-ATTACKS.md) and `tone` its
 * element; any clip with no list of its own gets the DEFAULTS for its kind, so a file with no `clips` at all already
 * sounds and looks right. `at` is a fraction of the clip (0 to 1), so a cue stays on its beat when a clip is rebaked
 * longer or shorter. A cue's `sound` is a preset here (SOUNDS) or one of the file's own `sounds`; its `fx` an effect
 * preset (FX); `where` one of WHERE.
 *
 * Flow: the player reads a model's cue file, checks it with faults(), and asks cuesForClip() what a clip plays; the
 * studio edits the same file with the same checks.
 * Works with: the cue player, the studio's Sound and FX panel, docs/amazing3d/SOUND-AND-FX.md.
 */

export const FORMAT = 'amazing3d-cues/1';

// where a cue happens: on the mover's body, at its feet, at its mouth, a little in front of it, or on the foe it hits
// (in the studio, with no foe, `foe` is one body length in front)
export const WHERE = ['self', 'feet', 'mouth', 'front', 'foe'];

// ---- THE SOUNDS: each a recipe of ZzFX layers (ZZFX.buildSamples' 21 numbers: volume, randomness, frequency, attack,
// sustain, release, shape, shapeCurve, slide, deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise, modulation,
// bitCrush, delay, sustainVolume, decay, tremolo, filter), mixed and brought to one loudness (peak 0.9 times `gain`).
// Shapes: 0 sine, 1 triangle, 2 saw, 3 tan, 4 noise. A negative filter is a high-pass.
export const SOUNDS = {
  whoosh: { label: 'Whoosh', gain: 0.55, layers: [[1, 0.08, 260, 0.06, 0.05, 0.2, 4, 1, -1.5, 0, 0, 0, 0, 1.6, 0, 0, 0, 0.7, 0.04, 0, 1600]] },
  slash: { label: 'Slash', gain: 0.7, layers: [[1, 0.06, 520, 0.02, 0.03, 0.14, 4, 1, -3, 0, 0, 0, 0, 2.2, 0, 0, 0, 0.7, 0.02, 0, -900], [0.35, 0.03, 1900, 0, 0.01, 0.08, 1, 1, -12, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]] },
  thud: { label: 'Thud', gain: 0.95, layers: [[1, 0.05, 68, 0, 0.04, 0.32, 0, 2, -3, 0, 0, 0, 0, 0.25, 0, 0, 0, 0.8, 0.05, 0, 500], [0.5, 0.05, 160, 0, 0.01, 0.12, 4, 1, -6, 0, 0, 0, 0, 1.2, 0, 0, 0, 0.6, 0.02, 0, 900]] },
  stomp: { label: 'Stomp and crack', gain: 1, layers: [[1, 0.05, 55, 0, 0.06, 0.45, 0, 2, -2, 0, 0, 0, 0, 0.3, 0, 0, 0, 0.8, 0.08, 0, 420], [0.6, 0.05, 900, 0, 0.01, 0.16, 4, 1, -18, 0, 0, 0, 0, 3, 0, 0.1, 0, 0.5, 0.02, 0, -700]] },
  bite: { label: 'Bite snap', gain: 0.85, layers: [[1, 0.05, 480, 0, 0.012, 0.06, 2, 1, -40, 0, 0, 0, 0, 0.3, 0, 0, 0, 0.9, 0.01, 0, 0], [0.6, 0.1, 240, 0, 0.03, 0.12, 4, 1, -4, 0, 0, 0, 0, 2.5, 0, 0.05, 0, 0.6, 0.02, 0, 2200]] },
  sting: { label: 'Sting', gain: 0.6, layers: [[1, 0.05, 1500, 0, 0.02, 0.09, 1, 1, -30, 0, 0, 0, 0, 0.1, 0, 0, 0, 0.9, 0.01, 0, 0]] },
  splash: { label: 'Splash', gain: 0.75, layers: [[1, 0.1, 300, 0, 0.05, 0.32, 4, 1, -6, 0, 0, 0, 0, 2, 0, 0, 0.05, 0.6, 0.05, 0, 1300], [0.4, 0.25, 520, 0, 0.02, 0.16, 0, 1, 9, 0, 0, 0, 0.045, 0, 0, 0, 0, 1, 0, 0, 0]] },
  wing: { label: 'Wing beats', gain: 0.6, layers: [[1, 0.05, 190, 0.01, 0.22, 0.1, 4, 1, 0, 0, 0, 0, 0.09, 2, 0, 0, 0, 0.7, 0.02, 0.8, 700]] },
  roar: { label: 'Roar', gain: 1, layers: [[1, 0.1, 92, 0.12, 0.5, 0.55, 2, 1.4, -0.5, 0, 0, 0, 0.06, 0.9, 8, 0.2, 0, 0.8, 0.1, 0.25, 900], [0.5, 0.1, 180, 0.1, 0.45, 0.5, 4, 1, -0.3, 0, 0, 0, 0, 2, 0, 0, 0, 0.7, 0.1, 0, 1200]] },
  horn: { label: 'War horn', gain: 0.85, layers: [[1, 0.02, 147, 0.06, 0.6, 0.3, 2, 1.2, 0, 0, 0, 0, 0, 0.05, 0, 0, 0, 0.9, 0.1, 0.1, 1100], [0.5, 0.02, 294, 0.06, 0.55, 0.3, 2, 1.2, 0, 0, 0, 0, 0, 0.05, 0, 0, 0, 0.9, 0.1, 0.1, 1400]] },
  fire: { label: 'Fire breath', gain: 0.9, layers: [[1, 0.1, 170, 0.08, 0.5, 0.5, 4, 1, 0, 0, 0, 0, 0, 4, 0, 0.3, 0, 0.8, 0.1, 0.3, 1400], [0.4, 0.1, 80, 0.1, 0.45, 0.5, 2, 1, 0, 0, 0, 0, 0, 0.6, 0, 0, 0, 0.8, 0.1, 0, 300]] },
  frost: { label: 'Frost crackle', gain: 0.6, layers: [[1, 0.05, 1800, 0, 0.05, 0.4, 0, 1, 0, 0, 600, 0.05, 0.05, 0, 0, 0, 0.12, 0.6, 0.02, 0, -1200], [0.5, 0.05, 900, 0, 0.02, 0.2, 4, 1, -10, 0, 0, 0, 0, 3, 0, 0, 0, 0.6, 0.02, 0, -1500]] },
  song: { label: 'Song blast', gain: 0.7, layers: [[1, 0.03, 440, 0.1, 0.5, 0.4, 1, 1, 0, 0, 0, 0, 0, 0, 5, 0, 0.1, 0.8, 0.05, 0.3, 0], [0.8, 0.03, 554, 0.12, 0.48, 0.4, 1, 1, 0, 0, 0, 0, 0, 0, 5, 0, 0.1, 0.8, 0.05, 0.3, 0], [0.7, 0.03, 659, 0.14, 0.46, 0.4, 1, 1, 0, 0, 0, 0, 0, 0, 5, 0, 0.1, 0.8, 0.05, 0.3, 0]] },
  toll: { label: 'Bell toll', gain: 0.9, layers: [[1, 0, 196, 0, 0.05, 1.6, 0, 1, 0, 0, 0, 0, 0, 0, 9.5, 0, 0, 0.7, 0.2, 0, 0], [0.45, 0, 392, 0, 0.04, 1.2, 0, 1, 0, 0, 0, 0, 0, 0, 7, 0, 0, 0.6, 0.15, 0, 0]] },
  coin: { label: 'Coins', gain: 0.55, layers: [[1, 0.05, 1500, 0, 0.02, 0.2, 1, 1, 0, 0, 500, 0.04, 0.06, 0, 0, 0, 0, 0.8, 0.01, 0, 0]] },
  void: { label: 'Void hum', gain: 0.8, layers: [[1, 0.05, 118, 0.1, 0.4, 0.5, 3, 2, -1, 0, 0, 0, 0, 0.5, 3, 0.4, 0.1, 0.7, 0.1, 0.4, 600]] },
  magic: { label: 'Magic', gain: 0.6, layers: [[1, 0.05, 660, 0.05, 0.25, 0.4, 0, 1, 4, 0, 330, 0.12, 0, 0, 6, 0, 0.08, 0.7, 0.05, 0.2, 0]] },
  swell: { label: 'Power swell', gain: 0.75, layers: [[1, 0.05, 90, 0.5, 0.2, 0.4, 2, 1, 6, 0, 0, 0, 0, 0.3, 0, 0, 0, 0.8, 0, 0.2, 1000], [0.4, 0.05, 180, 0.5, 0.2, 0.4, 1, 1, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0.8, 0, 0, 0]] },
};

/** One glow of a firefly in seconds: it swells, holds and dies slowly away. */
export const GLOW = Object.freeze({ swell: 0.35, hold: 0.8, fade: 1.6 });
/** How bright a firefly is `age` seconds into its glow: 0 to 1, and 0 again once it is over (pure). */
export function glowAt(age) {
  if (age < 0 || age >= GLOW.swell + GLOW.hold + GLOW.fade) return 0;
  if (age < GLOW.swell) return Math.sin(age / GLOW.swell * Math.PI / 2);
  const f = (age - GLOW.swell - GLOW.hold) / GLOW.fade;
  return f <= 0 ? 1 : (1 - f) * (1 - f);
}

// ---- THE EFFECTS: particle presets for three.quarks (js/amazing3d-cues.js builds each one). `kind` is the recipe,
// `count` the particles, `life` and `speed` their ranges, `size` in body heights, `gravity` (body heights a second
// squared) pulls them down, `ring` adds a flat shockwave ring on the ground, `lamp` lights what is near with the lamp a
// page lends the player (candela at full glow, and its reach in body heights), falling off with the square of distance.
export const FX = {
  impact: { label: 'Impact burst', kind: 'burst', count: 40, life: [0.25, 0.5], speed: [1.4, 3.2], size: [0.09, 0.2], color: 'hit' },
  crack: { label: 'Ground crack', kind: 'burst', count: 34, life: [0.4, 0.8], speed: [0.9, 2.2], size: [0.1, 0.22], color: 'dust', gravity: 3, ring: true, up: true },
  dust: { label: 'Dust kick', kind: 'puff', count: 26, life: [0.6, 1.1], speed: [0.4, 1.1], size: [0.22, 0.45], color: 'dust', up: true },
  swipe: { label: 'Swipe arc', kind: 'arc', count: 80, life: [0.35, 0.55], speed: [0.1, 0.3], size: [0.09, 0.17], color: 'hit' },
  splash: { label: 'Splash', kind: 'burst', count: 44, life: [0.45, 0.85], speed: [1.2, 2.6], size: [0.09, 0.2], color: 'slime', gravity: 5, up: true },
  downdraft: { label: 'Downdraft', kind: 'ringout', count: 40, life: [0.5, 0.9], speed: [1.2, 2.2], size: [0.16, 0.32], color: 'dust', ring: true },
  wave: { label: 'Shockwave blast', kind: 'cone', count: 60, life: [0.45, 0.8], speed: [2, 3.6], size: [0.12, 0.26], color: 'tone', ring: true },
  sparkle: { label: 'Sparkle', kind: 'puff', count: 36, life: [0.45, 0.9], speed: [0.5, 1.4], size: [0.07, 0.15], color: 'tone' },
  aura: { label: 'Power aura', kind: 'aura', count: 90, life: [0.5, 0.9], speed: [0.3, 0.8], size: [0.1, 0.22], color: 'tone' },
  firefly: { label: 'Firefly glow', kind: 'glow', count: 1, life: [GLOW.swell + GLOW.hold + GLOW.fade, GLOW.swell + GLOW.hold + GLOW.fade], speed: [0.04, 0.09], size: [0.16, 0.2], color: 'firefly', lamp: { power: 3, reach: 4 } },
};

// the colours an effect takes: `hit` and `dust` are fixed, `tone` follows the model's element, `slime` falls back to it
export const COLORS = {
  hit: [[1, 0.96, 0.82], [1, 0.62, 0.28]], dust: [[0.82, 0.76, 0.66], [0.55, 0.5, 0.44]], slime: [[0.62, 1, 0.45], [0.25, 0.7, 0.2]],
  fire: [[1, 0.78, 0.3], [1, 0.22, 0.04]], frost: [[0.85, 0.96, 1], [0.45, 0.75, 1]], poison: [[0.72, 1, 0.3], [0.35, 0.6, 0.1]],
  song: [[1, 0.9, 1], [0.8, 0.6, 1]], toll: [[1, 0.93, 0.66], [0.85, 0.65, 0.25]], void: [[0.75, 0.5, 1], [0.3, 0.1, 0.6]],
  coin: [[1, 0.9, 0.45], [0.9, 0.65, 0.15]], rust: [[0.95, 0.6, 0.3], [0.6, 0.3, 0.12]], magic: [[0.6, 0.95, 1], [0.3, 0.6, 1]],
  plain: [[1, 0.95, 0.85], [0.85, 0.85, 1]], firefly: [[0.84, 0.95, 0.36], [0.84, 0.95, 0.36]],
};
// a card power's name to the tone it shows in
export const POWER_TONE = { fire: 'fire', poison: 'poison', disease: 'poison', chill: 'frost', mend: 'song', guard: 'magic', rally: 'song', rust: 'rust', split: 'magic', seed: 'slime', sweep: 'plain', arrows: 'plain', pierce: 'plain', draw: 'magic', call: 'song', double: 'plain', finish: 'plain', lunge: 'plain', strike: 'plain' };
export const TONES = Object.keys(COLORS).filter((k) => !['hit', 'dust', 'firefly'].includes(k));

// ---- THE DEFAULTS: each move kind's cues, `at` as a fraction of its clip, read from the Rig Kit's own beats (rig
// kit-moves.js SIGNATURE and creaturePose 'attack': the strike lands near 0.47 for the older kinds). A `toneSound`
// replaces the sound when the model has a tone (a fire roar breathes fire).
export const DEFAULTS = {
  pounce: [{ at: 0.28, sound: 'whoosh', where: 'self' }, { at: 0.57, sound: 'bite', fx: 'impact', where: 'foe' }, { at: 0.62, fx: 'dust', where: 'foe' }],
  charge: [{ at: 0.32, fx: 'dust', where: 'feet' }, { at: 0.58, sound: 'thud', fx: 'impact', where: 'foe' }],
  rear: [{ at: 0.3, sound: 'whoosh', where: 'self' }, { at: 0.56, sound: 'stomp', fx: 'crack', where: 'front' }],
  spin: [{ at: 0.3, sound: 'whoosh', where: 'self' }, { at: 0.5, sound: 'slash', fx: 'swipe', where: 'front' }],
  tailwhip: [{ at: 0.3, sound: 'whoosh', where: 'self' }, { at: 0.4, sound: 'slash', fx: 'swipe', where: 'front' }],
  roar: [{ at: 0.4, sound: 'roar', fx: 'wave', where: 'mouth', toneSound: true }],
  splat: [{ at: 0.32, sound: 'whoosh', where: 'self' }, { at: 0.62, sound: 'splash', fx: 'splash', where: 'foe' }],
  dive: [{ at: 0.08, sound: 'wing', where: 'self' }, { at: 0.42, sound: 'whoosh', where: 'self' }, { at: 0.55, sound: 'thud', fx: 'impact', where: 'foe' }, { at: 0.58, fx: 'downdraft', where: 'foe' }],
  smash: [{ at: 0.38, sound: 'whoosh', where: 'self' }, { at: 0.5, sound: 'stomp', fx: 'crack', where: 'front' }],
  flurry: [{ at: 0.2, sound: 'slash', fx: 'swipe', where: 'front' }, { at: 0.4, sound: 'slash', fx: 'swipe', where: 'front' }, { at: 0.66, sound: 'thud', fx: 'impact', where: 'foe' }],
  bite: [{ at: 0.47, sound: 'bite', fx: 'impact', where: 'foe' }],
  maul: [{ at: 0.4, sound: 'slash', fx: 'swipe', where: 'front' }, { at: 0.47, sound: 'bite', fx: 'impact', where: 'foe' }],
  slam: [{ at: 0.47, sound: 'thud', fx: 'crack', where: 'front' }],
  swing: [{ at: 0.38, sound: 'whoosh', where: 'self' }, { at: 0.47, sound: 'thud', fx: 'impact', where: 'foe' }],
  club: [{ at: 0.38, sound: 'whoosh', where: 'self' }, { at: 0.47, sound: 'thud', fx: 'impact', where: 'foe' }],
  sting: [{ at: 0.47, sound: 'sting', fx: 'impact', where: 'foe' }],
  spit: [{ at: 0.42, sound: 'splash', fx: 'splash', where: 'foe', toneSound: true }],
  keg: [{ at: 0.47, sound: 'whoosh', where: 'self' }, { at: 0.62, sound: 'thud', fx: 'impact', where: 'foe' }],
  shieldram: [{ at: 0.5, sound: 'thud', fx: 'impact', where: 'foe' }],
  blow: [{ at: 0.3, sound: 'horn', fx: 'wave', where: 'mouth' }],
  cast: [{ at: 0.4, sound: 'magic', fx: 'sparkle', where: 'front', toneSound: true }],
  claw: [{ at: 0.35, sound: 'slash', fx: 'swipe', where: 'front' }],
  lunge: [{ at: 0.4, sound: 'whoosh', where: 'self' }, { at: 0.5, sound: 'thud', fx: 'impact', where: 'foe' }],
};
// a tone's own sound, for a cue marked toneSound (a fire roar is fire, a singer's roar a song, a bell's a toll)
export const TONE_SOUND = { fire: 'fire', frost: 'frost', song: 'song', toll: 'toll', void: 'void', coin: 'coin', magic: 'magic' };
// a POWER attack plays its kind's cues bigger, over a swell and an aura from the start
export const POWER_SCALE = 1.6;
export const POWER_LEAD = [{ at: 0, sound: 'swell', fx: 'aura', where: 'self' }];

/** The cue list for one clip of a model's cue file (pure): its own list when it has one, else its kind's defaults. */
export function cuesForClip(file, clip) {
  const f = file || {};
  const own = f.clips && Array.isArray(f.clips[clip]) ? f.clips[clip] : null;
  if (own) return own.map((c) => ({ ...c }));
  const kind = clip === 'power' ? (f.power || f.attack || 'roar') : clip === 'attack' ? (f.attack || 'lunge') : null;
  if (!kind || !DEFAULTS[kind]) return [];
  const power = clip === 'power';
  const toneSound = f.tone && TONE_SOUND[f.tone];
  const list = DEFAULTS[kind].map((c) => {
    const out = { at: c.at, where: c.where };
    if (c.sound) out.sound = c.toneSound && toneSound ? toneSound : c.sound;
    if (c.fx) out.fx = c.fx;
    if (power) out.scale = POWER_SCALE;
    return out;
  });
  return power ? POWER_LEAD.map((c) => ({ ...c })).concat(list) : list;
}

/** The moment a clip first lands on its foe (fraction of the clip), for a game timing its foe's flinch (pure). */
export function contactAt(file, clip) {
  const hit = cuesForClip(file, clip).filter((c) => c.where === 'foe' || c.where === 'front' || c.fx === 'wave');
  return hit.length ? Math.min(...hit.map((c) => c.at)) : 0.47;
}

/** The colours [start, end] for an effect preset on a model of this tone (pure). */
export function colorsFor(fxName, tone) {
  const fx = FX[fxName];
  const want = !fx ? 'hit' : fx.color === 'tone' ? (tone && COLORS[tone] ? tone : 'magic') : fx.color === 'slime' && tone && COLORS[tone] ? tone : fx.color;
  return COLORS[want] || COLORS.hit;
}

/** Every fault in a cue file, as words (an empty list when it is sound). Pure; the studio checks before it saves. */
export function faults(file) {
  const out = [];
  if (!file || typeof file !== 'object') return ['not a cue file'];
  if (file.format !== FORMAT) out.push(`format is ${file.format}, not ${FORMAT}`);
  if (typeof file.id !== 'string' || !/^[a-z0-9-]+$/.test(file.id)) out.push('id is missing or not lower-case words with dashes');
  for (const k of ['attack', 'power']) if (file[k] != null && !DEFAULTS[file[k]]) out.push(`${k} kind "${file[k]}" is not a kind the kit has`);
  if (file.tone != null && !COLORS[file.tone]) out.push(`tone "${file.tone}" is not one of ${TONES.join(', ')}`);
  const own = file.sounds || {};
  for (const [id, s] of Object.entries(own)) {
    if (SOUNDS[id]) out.push(`own sound "${id}" has a preset's name`);
    if (!s || (!Array.isArray(s.recipe) && typeof s.wav !== 'string')) out.push(`own sound "${id}" has no recipe and no wav`);
    if (s && typeof s.wav === 'string' && s.wav.length > 700000) out.push(`own sound "${id}" is over 500 KB`);
    if (s && Array.isArray(s.recipe) && !s.recipe.every((l) => Array.isArray(l) && l.length <= 21 && l.every((n) => n == null || Number.isFinite(n)))) out.push(`own sound "${id}" has a recipe that is not lists of numbers`);
  }
  for (const [clip, list] of Object.entries(file.clips || {})) {
    if (!Array.isArray(list)) { out.push(`clip "${clip}" is not a list`); continue; }
    list.forEach((c, i) => {
      const at = `clip "${clip}" cue ${i + 1}`;
      if (!c || typeof c !== 'object') { out.push(`${at} is not a cue`); return; }
      if (!(c.at >= 0 && c.at <= 1)) out.push(`${at}: at ${c.at} is not between 0 and 1`);
      if (c.sound != null && !SOUNDS[c.sound] && !own[c.sound]) out.push(`${at}: sound "${c.sound}" is no preset and none of the file's own`);
      if (c.fx != null && !FX[c.fx]) out.push(`${at}: effect "${c.fx}" is no preset`);
      if (c.where != null && !WHERE.includes(c.where)) out.push(`${at}: where "${c.where}" is not one of ${WHERE.join(', ')}`);
      if (c.scale != null && !(c.scale > 0 && c.scale <= 4)) out.push(`${at}: scale ${c.scale} is not above 0 and at most 4`);
      if (c.sound == null && c.fx == null) out.push(`${at} has neither a sound nor an effect`);
    });
  }
  return out;
}

/** The path of a model's cue file from any of its GLB paths (Original, PC or Phone) (pure). */
export function cuePathFor(glbUrl) {
  return String(glbUrl || '').replace(/[?#].*$/, '').replace(/(?:\.pc|\.phone)?\.glb$/i, '.cues.json');
}
