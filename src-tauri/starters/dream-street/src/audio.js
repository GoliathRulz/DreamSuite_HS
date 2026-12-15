// All of Dream Street's sound, made live with the Web Audio API (no sound files): the scene's music, played from the
// notes song() in src/logic.js composed for this name and mood; the sound effects (a find, a miss, a hint, a cleared
// level, a crew member or a distraction poked); and the scene's own sounds, each crew member at their job and each
// distraction, placed where they are, so the part of the scene you zoom in on gets louder and pans left or right.
// Browsers only allow sound after the player presses something, so start() is called from the title screen's button.
// Flow: start(song) builds the mixer (music, effects and scene buses into a gentle compressor, with a made-up room
// echo) and starts the music scheduler; sfx(name, opts) plays one effect; scene(sources, listener) is called a few
// times a second by game.js with what is near the camera and plays their little sounds.
// Works with: src/game.js (calls everything here), src/logic.js (song, noteIn).
import { noteIn } from './logic.js';

let ac = null;
let master;
let musicBus;
let sfxBus;
let sceneBus;
let echo;
let noise;
let timer = null;
let tune = null;
let step = 0;
let nextAt = 0;
const on = { music: true, sounds: true };
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// True once the player has turned the sound on (after a press, as browsers require).
export function ready() {
  return !!ac;
}

// Turns the music or the effects on or off, keeping the choice for next time.
export function set(which, value) {
  on[which] = !!value;
  if (!ac) return;
  const g = which === 'music' ? musicBus : sfxBus;
  g.gain.setTargetAtTime(value ? (which === 'music' ? 0.5 : 0.9) : 0, ac.currentTime, 0.05);
  if (which === 'sounds') sceneBus.gain.setTargetAtTime(value ? 0.8 : 0, ac.currentTime, 0.05);
}

// Makes a second of white noise once, for drums, swishes, sizzles and snores.
function makeNoise() {
  const b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

// Makes a soft room echo (a short decaying noise burst used as a reverb), so sounds sit in a space, not a box.
function makeEcho() {
  const len = Math.floor(ac.sampleRate * 2.2);
  const b = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  const v = ac.createConvolver();
  v.buffer = b;
  const g = ac.createGain();
  g.gain.value = 0.25;
  v.connect(g);
  g.connect(master);
  return v;
}

// Starts the sound: the mixer, then the music for this tune. Safe to call again with a new tune.
export function start(newTune) {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    comp.connect(ac.destination);
    master = ac.createGain();
    master.gain.value = 0.8;
    master.connect(comp);
    echo = makeEcho();
    noise = makeNoise();
    musicBus = ac.createGain();
    sfxBus = ac.createGain();
    sceneBus = ac.createGain();
    for (const [b, v] of [
      [musicBus, 0.5],
      [sfxBus, 0.9],
      [sceneBus, 0.8],
    ]) {
      b.gain.value = v;
      b.connect(master);
      b.connect(echo);
    }
    set('music', on.music);
    set('sounds', on.sounds);
  }
  if (ac.state === 'suspended') ac.resume();
  tune = newTune;
  step = 0;
  nextAt = ac.currentTime + 0.1;
  if (!timer) timer = setInterval(schedule, 40);
}

// One voice: an oscillator (or two, detuned) through a filter and a gain envelope, to a bus, panned.
function voice(o) {
  const t = o.at ?? ac.currentTime;
  const g = ac.createGain();
  const f = ac.createBiquadFilter();
  f.type = o.filter || 'lowpass';
  f.frequency.value = o.cut || 8000;
  f.Q.value = o.q || 0.7;
  const pan = ac.createStereoPanner();
  pan.pan.value = o.pan || 0;
  f.connect(g);
  g.connect(pan);
  pan.connect(o.bus || sfxBus);
  const peak = o.gain ?? 0.2;
  const a = o.attack ?? 0.005;
  const d = o.decay ?? 0.3;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  if (o.cutTo) f.frequency.exponentialRampToValueAtTime(o.cutTo, t + a + d);
  const oscs = [];
  if (o.noise) {
    const n = ac.createBufferSource();
    n.buffer = noise;
    n.loop = true;
    n.connect(f);
    n.start(t, Math.random() * 0.5);
    n.stop(t + a + d + 0.05);
    return;
  }
  for (const det of o.detune || [0]) {
    const s = ac.createOscillator();
    s.type = o.type || 'sine';
    s.frequency.setValueAtTime(o.freq, t);
    s.detune.value = det;
    if (o.freqTo) s.frequency.exponentialRampToValueAtTime(o.freqTo, t + (o.glide ?? a + d));
    if (o.vibrato) {
      const l = ac.createOscillator();
      const lg = ac.createGain();
      l.frequency.value = o.vibrato;
      lg.gain.value = o.freq * 0.03;
      l.connect(lg);
      lg.connect(s.frequency);
      l.start(t);
      l.stop(t + a + d + 0.05);
    }
    if (o.fm) {
      const m = ac.createOscillator();
      const mg = ac.createGain();
      m.frequency.value = o.freq * o.fm;
      mg.gain.setValueAtTime(o.freq * (o.fmDepth || 2), t);
      mg.gain.exponentialRampToValueAtTime(1, t + a + d);
      m.connect(mg);
      mg.connect(s.frequency);
      m.start(t);
      m.stop(t + a + d + 0.05);
    }
    s.connect(f);
    s.start(t);
    s.stop(t + a + d + 0.05);
    oscs.push(s);
  }
}

// The music scheduler: books the next few sixteenth notes ahead of time so the beat never stumbles.
function schedule() {
  if (!tune || !ac) return;
  const sixteenth = 60 / tune.bpm / 4;
  while (nextAt < ac.currentTime + 0.15) {
    if (on.music) playStep(step, nextAt + (step % 2 ? tune.swing * sixteenth : 0), sixteenth);
    step++;
    nextAt += sixteenth;
  }
}

// Plays one sixteenth of the tune: drums, bass, the chord pad on each bar, the arpeggio and the lead.
function playStep(i, t, len) {
  const T = tune;
  const s = i % 16;
  const bar = Math.floor(i / 16) % 4;
  const chord = T.chords[bar];
  const b = musicBus;
  if (T.kick[s]) {
    voice({ bus: b, at: t, freq: 150, freqTo: 42, glide: 0.12, gain: 0.7, decay: 0.28 });
    voice({ bus: b, at: t, noise: true, filter: 'highpass', cut: 2000, gain: 0.08, decay: 0.01 });
  }
  if (T.snare[s]) {
    voice({ bus: b, at: t, noise: true, filter: 'bandpass', cut: 1800, q: 0.8, gain: 0.3, decay: 0.16 });
    voice({ bus: b, at: t, freq: 190, freqTo: 140, gain: 0.15, decay: 0.08 });
  }
  if (T.hat[s])
    voice({
      bus: b,
      at: t,
      noise: true,
      filter: 'highpass',
      cut: 7500,
      gain: 0.08,
      decay: s % 8 === 6 ? 0.12 : 0.035,
      pan: 0.25,
    });
  if (T.bass[s]) {
    const n = chord[0] - 12;
    voice({ bus: b, at: t, freq: hz(n), gain: 0.35, decay: len * 3 });
    voice({ bus: b, at: t, type: 'sawtooth', freq: hz(n), cut: 900, cutTo: 200, gain: 0.12, decay: len * 2.5 });
  }
  if (s === 0)
    for (const n of chord)
      voice({
        bus: b,
        at: t,
        type: 'sawtooth',
        detune: [-9, 8],
        freq: hz(n),
        cut: T.mood === 'spooky' ? 700 : 1100,
        cutTo: 500,
        gain: 0.045,
        attack: 0.4,
        decay: len * 15,
        pan: ((n % 3) - 1) * 0.3,
      });
  const arpEvery = T.mood === 'upbeat' ? 1 : 2;
  if (s % arpEvery === 0) {
    const n = chord[T.shape[s]] + 12;
    voice({
      bus: b,
      at: t,
      type: 'triangle',
      freq: hz(n),
      cut: 3500,
      cutTo: 600,
      gain: 0.08,
      decay: 0.22,
      pan: Math.sin(i) * 0.4,
    });
  }
  if (s % 2 === 0) {
    const n = T.lead[Math.floor(i / 2) % 32];
    if (n != null)
      voice({
        bus: b,
        at: t,
        freq: hz(n),
        fm: T.mood === 'spooky' ? 1.41 : 2,
        fmDepth: 1.5,
        gain: 0.09,
        attack: 0.01,
        decay: len * 3,
        vibrato: T.mood === 'spooky' ? 5.5 : 0,
        pan: -0.2,
      });
  }
}

// Plays one effect by name: find, miss, hint, cleared, poke (a crew member's voice) or squeak (a distraction).
export function sfx(name, o) {
  if (!ac || !on.sounds) return;
  const t = ac.currentTime;
  const x = o || {};
  if (name === 'find') {
    [0, 4, 7, 12].forEach((k, i) =>
      voice({ at: t + i * 0.06, freq: hz(76 + k), fm: 3, fmDepth: 1, gain: 0.18, decay: 0.35 }),
    );
    voice({ at: t, noise: true, filter: 'highpass', cut: 6000, gain: 0.05, decay: 0.3 });
  } else if (name === 'guest') {
    [0, 4, 7, 12, 16, 19].forEach((k, i) =>
      voice({ at: t + i * 0.07, freq: hz(72 + k), fm: 2, fmDepth: 1.2, gain: 0.16, decay: 0.5 }),
    );
  } else if (name === 'miss')
    voice({ freq: 330, freqTo: 110, glide: 0.25, type: 'triangle', vibrato: 18, gain: 0.25, decay: 0.3 });
  else if (name === 'hint')
    [0, 7, 12, 19, 24].forEach((k, i) =>
      voice({ at: t + i * 0.05, freq: hz(84 + k), gain: 0.07, attack: 0.02, decay: 0.6 }),
    );
  else if (name === 'cleared')
    [
      [60, 0],
      [64, 0.12],
      [67, 0.24],
      [72, 0.36],
      [76, 0.36],
      [79, 0.36],
    ].forEach(([n, d]) =>
      voice({
        at: t + d,
        type: 'sawtooth',
        detune: [-6, 6],
        freq: hz(n),
        cut: 2400,
        gain: 0.08,
        decay: d > 0.3 ? 1.2 : 0.2,
      }),
    );
  else if (name === 'poke') pokeVoice(x.kind, x.voice || 1, x.pan || 0, sfxBus, 0.25);
  else if (name === 'squeak')
    voice({ freq: 900 * (x.voice || 1), freqTo: 1800, glide: 0.1, gain: 0.12, decay: 0.12, pan: x.pan || 0 });
}

// A crew member's voice: robots bleep, aliens warble, astronauts say a muffled "hm?" through their helmet.
function pokeVoice(kind, v, pan, bus, gain) {
  const t = ac.currentTime;
  if (kind === 'robot')
    [0, 0.09, 0.18].forEach((d, i) =>
      voice({
        bus,
        at: t + d,
        type: 'square',
        freq: 520 * v * (1 + (i % 2) * 0.5),
        cut: 2500,
        gain: gain * 0.4,
        decay: 0.07,
        pan,
      }),
    );
  else if (kind === 'alien')
    voice({ bus, freq: 300 * v, freqTo: 700 * v, glide: 0.25, type: 'sine', vibrato: 22, gain, decay: 0.3, pan });
  else {
    voice({
      bus,
      type: 'sawtooth',
      freq: 180 * v,
      freqTo: 240 * v,
      glide: 0.2,
      filter: 'bandpass',
      cut: 700,
      q: 4,
      gain: gain * 0.8,
      attack: 0.03,
      decay: 0.25,
      pan,
    });
  }
}

// The little sound of one job or distraction, at a loudness and pan worked out from where it is in view.
function jobSound(kind, src, gain, pan) {
  const bus = sceneBus;
  const v = src.voice || 1;
  switch (kind) {
    case 'type':
      for (let i = 0; i < 3; i++)
        voice({
          bus,
          at: ac.currentTime + i * 0.07 + Math.random() * 0.03,
          noise: true,
          filter: 'bandpass',
          cut: 3500,
          q: 2,
          gain: gain * 0.5,
          decay: 0.02,
          pan,
        });
      break;
    case 'cook':
      voice({ bus, noise: true, filter: 'highpass', cut: 3000, gain: gain * 0.3, attack: 0.05, decay: 0.5, pan });
      break;
    case 'fix':
      voice({ bus, freq: 620, fm: 2.76, fmDepth: 3, gain: gain * 0.6, decay: 0.4, pan });
      break;
    case 'mix':
      for (let i = 0; i < 3; i++)
        voice({
          bus,
          at: ac.currentTime + i * 0.09,
          freq: 300 + Math.random() * 300,
          freqTo: 900,
          glide: 0.06,
          gain: gain * 0.4,
          decay: 0.07,
          pan,
        });
      break;
    case 'carry':
    case 'stroll':
    case 'patrol':
      voice({ bus, freq: 90, freqTo: 50, glide: 0.08, gain: gain * 0.6, decay: 0.1, pan });
      if (kind === 'patrol' && Math.random() < 0.5)
        voice({ bus, type: 'square', freq: 880, cut: 2000, gain: gain * 0.2, decay: 0.08, pan });
      break;
    case 'water':
      voice({
        bus,
        noise: true,
        filter: 'bandpass',
        cut: 1200 + Math.random() * 800,
        q: 6,
        gain: gain * 0.7,
        attack: 0.05,
        decay: 0.4,
        pan,
      });
      break;
    case 'nap':
      voice({ bus, noise: true, filter: 'lowpass', cut: 400, gain: gain * 0.9, attack: 0.6, decay: 0.9, pan });
      voice({ bus, type: 'sawtooth', freq: 70, cut: 300, gain: gain * 0.3, attack: 0.6, decay: 0.8, pan });
      break;
    case 'sit':
      voice({ bus, noise: true, filter: 'bandpass', cut: 2500, q: 1.5, gain: gain * 0.4, decay: 0.05, pan });
      voice({
        bus,
        at: ac.currentTime + 0.12,
        noise: true,
        filter: 'bandpass',
        cut: 2200,
        q: 1.5,
        gain: gain * 0.4,
        decay: 0.05,
        pan,
      });
      break;
    case 'gaze':
      voice({
        bus,
        type: 'sawtooth',
        freq: 200 * v,
        freqTo: 160 * v,
        glide: 0.5,
        filter: 'bandpass',
        cut: 600,
        q: 5,
        gain: gain * 0.6,
        attack: 0.1,
        decay: 0.5,
        pan,
      });
      break;
    case 'sweep':
      voice({
        bus,
        noise: true,
        filter: 'bandpass',
        cut: 1500,
        cutTo: 4000,
        q: 1,
        gain: gain * 0.5,
        attack: 0.08,
        decay: 0.25,
        pan,
      });
      break;
    case 'shop':
      voice({ bus, freq: 1760, fm: 3.5, fmDepth: 1, gain: gain * 0.3, decay: 0.6, pan });
      break;
    case 'window':
    case 'read':
      voice({ bus, noise: true, filter: 'highpass', cut: 5000, gain: gain * 0.25, attack: 0.02, decay: 0.15, pan });
      break;
    case 'stock':
      voice({ bus, freq: 240, fm: 1.5, fmDepth: 2, gain: gain * 0.4, decay: 0.12, pan });
      break;
    case 'drone':
      voice({
        bus,
        type: 'sawtooth',
        freq: 170,
        freqTo: 190,
        glide: 0.6,
        cut: 1400,
        vibrato: 30,
        gain: gain * 0.25,
        attack: 0.1,
        decay: 0.6,
        pan,
      });
      break;
    case 'blob':
      voice({ bus, freq: 200, freqTo: 600, glide: 0.12, vibrato: 12, gain: gain * 0.5, decay: 0.2, pan });
      break;
    case 'bird':
      voice({ bus, freq: 2600, freqTo: 3800, glide: 0.08, gain: gain * 0.3, decay: 0.1, pan });
      voice({
        bus,
        at: ac.currentTime + 0.14,
        freq: 3000,
        freqTo: 2400,
        glide: 0.08,
        gain: gain * 0.3,
        decay: 0.1,
        pan,
      });
      break;
    case 'moth':
    case 'firefly':
      voice({ bus, noise: true, filter: 'bandpass', cut: 300, q: 2, gain: gain * 0.25, decay: 0.08, pan });
      break;
    default:
      break;
  }
}

// How often each sound comes, in tries a second (each try plays it).
const RATE = {
  type: 2.2,
  cook: 1.2,
  fix: 0.9,
  mix: 0.8,
  carry: 1.6,
  stroll: 1.4,
  patrol: 0.7,
  water: 0.8,
  nap: 0.35,
  sit: 0.6,
  gaze: 0.2,
  sweep: 1.1,
  shop: 0.15,
  window: 0.2,
  read: 0.2,
  stock: 0.6,
  drone: 0.7,
  blob: 0.4,
  bird: 0.5,
  moth: 0.4,
  firefly: 0.2,
};

// Plays the scene's sounds near the camera: anything in or near the view may sound, louder the more you zoom in and
// the nearer the middle it is, panned to its side. listener: { x, y, zoom, minZoom, halfW } in scene coordinates.
export function scene(sources, listener, dt) {
  if (!ac || !on.sounds) return;
  const zoomed = Math.min(1, Math.max(0.12, (listener.zoom - listener.minZoom) / Math.max(0.01, 1 - listener.minZoom)));
  let played = 0;
  for (const s of sources) {
    const dx = s.x - listener.x;
    const dy = s.y - listener.y;
    const d = Math.hypot(dx, dy * 1.3);
    const reach = listener.halfW * 1.1;
    if (d > reach) continue;
    const rate = RATE[s.sound] || 0;
    if (Math.random() > rate * dt) continue;
    const near = Math.pow(1 - d / reach, 1.5);
    const g = 0.22 * near * zoomed;
    if (g < 0.01) continue;
    jobSound(s.sound, s, g, Math.max(-1, Math.min(1, dx / listener.halfW)));
    if (++played > 6) break;
  }
}
