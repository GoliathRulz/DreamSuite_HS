// Samantha's round avatar. Four looks (smirk, wink, glance, visor slide) take turns every 20 seconds. While her voice
// plays, the sound's level and brightness pick one of five mouth pictures about 15 times a second: closed, "ee", "ah",
// wide open, and a round "oo". Pictures only, no AI, offline; the sound meter is the browser's own (Web Audio
// AnalyserNode). Any <img data-sam> on the page follows.
// Flow: a timer turns her looks; samstage.js and help.js call start and stop around her voice, and tick picks a mouth
// frame from the sound's level.
// Works with: ui/samstage.js, ui/help.js, ui/sam3d.js (reads mouth), ui/sam/ (the pictures).
(function () {
  const LOOKS = ['smirk', 'wink', 'glance', 'visor'];
  const FRAMES = ['rest', 'ee', 'ah', 'wide', 'oo'];
  const TURN_MS = 20000;
  const FPS = 15;
  // Reuse one live query so redraws follow the system preference without allocating another query.
  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const reduced = () => motionQuery?.matches;
  // Her pictures sit beside the page in the app; a page elsewhere (the web Admin's /web/ pages) names the folder
  // they are served from in <html data-assets="/">.
  const base = (document.documentElement && document.documentElement.dataset.assets) || '';
  const src = (look, frame) => base + 'sam/' + look + '-' + frame + '.webp';
  // load every picture once so a mouth change never flickers
  const cache = [];
  LOOKS.forEach((l) =>
    FRAMES.forEach((f) => {
      const i = new Image();
      i.src = src(l, f);
      cache.push(i);
    }),
  );
  let look = 0;
  let frame = 'rest';
  let talking = 0;
  const imgs = () => document.querySelectorAll('img[data-sam]');
  // Puts the current look and mouth frame on every avatar picture.
  function paint() {
    imgs().forEach((i) => {
      const s = src(LOOKS[look], frame);
      if (i.getAttribute('src') !== s) i.setAttribute('src', s);
    });
  }
  // Moves to her next look when she is not talking.
  function turn() {
    if (talking) return;
    look = (look + 1) % LOOKS.length;
    frame = 'rest';
    if (reduced()) {
      paint();
      return;
    }
    imgs().forEach((i) => i.classList.add('sam-fade'));
    setTimeout(() => {
      paint();
      imgs().forEach((i) => i.classList.remove('sam-fade'));
    }, 260);
  }
  setInterval(turn, TURN_MS);
  document.addEventListener('DOMContentLoaded', paint);

  // The mouth from the sound: how loud (against her recent loudest, so quiet and loud clips both move) and where the
  // energy sits: as much above 2 kHz as in the middle reads as "ee", far more below 500 Hz than in the middle as "oo"
  // (tuned on her own recorded lines), otherwise "ah", wide when loudest.
  function mouthFor(lv, low, mid, high) {
    if (lv < 0.18) return 'rest';
    if (high >= mid - 8) return 'ee';
    if (low - mid > 70) return 'oo';
    return lv > 0.7 ? 'wide' : 'ah';
  }

  let ctx = null;
  let an = null;
  let fd = null;
  let td = null;
  let timer = null;
  let peak = 0.02;
  let level = 0;
  // Connects the sound level meter to an audio context.
  function analyser(c) {
    if (an && ctx === c) return an;
    ctx = c;
    an = c.createAnalyser();
    an.fftSize = 1024;
    an.smoothingTimeConstant = 0.4;
    an.connect(c.destination);
    fd = new Uint8Array(an.frequencyBinCount);
    td = new Float32Array(an.fftSize);
    return an;
  }
  const band = (lo, hi) => {
    const hz = ctx.sampleRate / an.fftSize;
    let t = 0,
      n = 0;
    for (let k = Math.ceil(lo / hz); k <= Math.floor(hi / hz) && k < fd.length; k++) {
      t += fd[k];
      n++;
    }
    return n ? t / n : 0;
  };
  // Picks a mouth frame from the sound's level and brightness.
  function tick() {
    an.getFloatTimeDomainData(td);
    an.getByteFrequencyData(fd);
    let e = 0;
    for (let i = 0; i < td.length; i++) e += td[i] * td[i];
    const rms = Math.sqrt(e / td.length);
    peak = Math.max(peak * 0.995, rms, 0.02);
    level = rms / peak;
    frame = mouthFor(level, band(150, 500), band(500, 1500), band(2000, 4000));
    paint();
  }
  // Starts the mouth moving while her voice plays.
  function start() {
    talking++;
    if (!timer) timer = setInterval(tick, 1000 / FPS);
  }
  // Stops the mouth moving when her voice ends.
  function stop() {
    talking = Math.max(0, talking - 1);
    if (!talking) {
      clearInterval(timer);
      timer = null;
      level = 0;
      frame = 'rest';
      paint();
    }
  }

  window.SamAvatar = {
    LOOKS,
    FRAMES,
    mouthFor,
    // The node a voice should play into (it passes the sound on to the speakers).
    input(c) {
      return analyser(c);
    },
    start,
    stop,
    // The mouth she is making now while she talks, or null: her 3D self in the headset follows it (sam3d.js).
    mouth: () => (talking ? frame : null),
    // How loud her voice is now against its recent loudest, 0 to 1: her 3D hands and head follow it.
    level: () => level,
  };
})();
