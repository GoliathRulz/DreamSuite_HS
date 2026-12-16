// vr.js - Dream Street in a headset (optional: only a mission set up with VR has this page). The level lies on the
// table in front of you as a game board; point at a thing and pull the trigger (or pinch) to pick it, the same rules
// as the flat game. The board shows a window into the place; the left stick, or the arrows on the menu panel, move the
// window around. Built on the pattern of the harness kit's VR sample (harness/vr/sample/app.js), so it keeps every rule
// the kit's VR checks hold: Enter VR only where a headset can take it, both eyes every frame, hands and controllers,
// a scene and a menu you can move, the board on the table the headset finds, a snap turn, the system menu, a recentre
// and leaving cleanly. Plain WebGL2, no library, no network.
// Flow: vr.html loads it; offer() shows Enter VR once WebXR says a headset is there; start() opens the session; every
// frame draws the room, the board (a texture of the level, painted by paintBoard()), the menu panel and the hands;
// onSelect() turns a pointed spot on the board into a click from src/logic.js.
// Works with: src/logic.js (the level and its rules), src/shapes.js (the drawings), src/mission.js (the choices),
// vr.html, harness.vr.json (the kit's VR checks, written by DreamSuite).
import { WORLD, newGame, click, findList, settingsFor, STORY } from './logic.js';
import { draw } from './shapes.js';
import { MISSION } from './mission.js';

const $ = (id) => document.getElementById(id);
const say = (t) => {
  $('status').textContent = t;
};
const show = (el, on) => {
  el.hidden = !on;
};
const dreamVr = (window.dreamVr = { presses: 0, finds: 0, sessions: 0, ready: false });

// The game itself: the mission's own choices, level 1.
const settings = settingsFor({
  name: document.title,
  scene: MISSION.theme,
  mood: MISSION.mood,
  difficulty: MISSION.difficulty,
  levels: MISSION.levels,
  jokes: MISSION.jokes,
  clutter: MISSION.clutter,
});
let game = newGame(1, 0, settings);
// The window into the place the board shows: its middle and its size in scene units (the board's shape, 1.6 to 1).
const win = { x: WORLD.w / 2, y: WORLD.h / 2, w: 1000, h: 625 };

// ---- WebGL: a lit cube program for the room and hands, and a textured program for the board and the menu --------
const canvas = $('view');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: true });
if (!gl) {
  say('This browser has no WebGL2.');
  throw new Error('no WebGL2');
}
// Compiles one shader of a program.
function shader(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
// Links a program from its two shaders and finds its uniforms.
function program(vs, fs, names) {
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  const u = {};
  for (const n of names) u[n] = gl.getUniformLocation(p, n);
  return { p, u };
}
const lit = program(
  `#version 300 es
  in vec3 pos; in vec3 nrm; in vec2 uv; uniform mat4 model, view, proj; out vec3 vN;
  void main() { vN = mat3(model) * nrm; gl_Position = proj * view * model * vec4(pos, 1.0); }`,
  `#version 300 es
  precision mediump float; in vec3 vN; uniform vec3 color; out vec4 o;
  void main() { float l = 0.35 + 0.65 * max(dot(normalize(vN), normalize(vec3(0.4, 1.0, 0.6))), 0.0); o = vec4(color * l, 1.0); }`,
  ['model', 'view', 'proj', 'color'],
);
const tex = program(
  `#version 300 es
  in vec3 pos; in vec3 nrm; in vec2 uv; uniform mat4 model, view, proj; out vec2 vUv;
  void main() { vUv = uv; gl_Position = proj * view * model * vec4(pos, 1.0); }`,
  `#version 300 es
  precision mediump float; in vec2 vUv; uniform sampler2D img; out vec4 o;
  void main() { o = texture(img, vUv); }`,
  ['model', 'view', 'proj', 'img'],
);
// A unit cube (for the room, the hands and the controllers) and a unit square facing +z (for the textured faces).
const verts = [];
for (const n of [
  [0, 0, 1],
  [0, 0, -1],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
]) {
  const [a, b] = n[0]
    ? [
        [0, 1, 0],
        [0, 0, 1],
      ]
    : n[1]
      ? [
          [1, 0, 0],
          [0, 0, 1],
        ]
      : [
          [1, 0, 0],
          [0, 1, 0],
        ];
  const p = (s, t) => [0, 1, 2].map((i) => n[i] * 0.5 + a[i] * s * 0.5 + b[i] * t * 0.5);
  for (const [s, t] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ])
    verts.push(...p(s, t), ...n, (s + 1) / 2, 1 - (t + 1) / 2);
}
for (const [s, t] of [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, -1],
  [1, 1],
  [-1, 1],
])
  verts.push(s * 0.5, t * 0.5, 0, 0, 0, 1, (s + 1) / 2, 1 - (t + 1) / 2);
const vao = gl.createVertexArray();
gl.bindVertexArray(vao);
const vbo = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
for (const prog of [lit, tex]) {
  for (const [name, size, off] of [
    ['pos', 3, 0],
    ['nrm', 3, 12],
    ['uv', 2, 24],
  ]) {
    const at = gl.getAttribLocation(prog.p, name);
    if (at >= 0) {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, 32, off);
    }
  }
}
gl.bindVertexArray(null);

// Column-major 4x4 matrices: multiply, place and scale, turn about x.
const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
};
const trs = (x, y, z, sx, sy, sz) => new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, x, y, z, 1]);
const flatX = new Float32Array([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]); // the square laid down, facing up
const yawQ = (deg) => ({ x: 0, y: Math.sin((deg * Math.PI) / 360), z: 0, w: Math.cos((deg * Math.PI) / 360) });
const scaled = (m, s) => mul(m, trs(0, 0, 0, s[0], s[1], s[2]));
const at = (m, o) =>
  trs(
    m[12] + o[0],
    m[13] + o[1],
    m[14] + o[2],
    Math.hypot(m[0], m[1], m[2]),
    Math.hypot(m[4], m[5], m[6]),
    Math.hypot(m[8], m[9], m[10]),
  );

// ---- the board and menu pictures: 2D canvases uploaded as textures when they change -------------------------------
const BOARD = { w: 1.0, d: 0.625 };
const MENU = { w: 0.34, h: 0.26 };
const boardPic = document.createElement('canvas');
boardPic.width = 1600;
boardPic.height = 1000;
const menuPic = document.createElement('canvas');
menuPic.width = 680;
menuPic.height = 520;
// Makes a texture for one of the pictures.
function texture() {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
const boardTex = texture();
const menuTex = texture();
let boardDirty = true;
let menuDirty = true;
const SKIES = { space: ['#0b0726', '#1a1048'], street: ['#0b0726', '#2b1a66'], sea: ['#0e4a6e', '#050d24'] };
// Paints the window of the place the board shows: its rooms and shelves as soft bands, and every thing in view.
function paintBoard() {
  const g = boardPic.getContext('2d');
  const k = boardPic.width / win.w;
  const x0 = win.x - win.w / 2;
  const y0 = win.y - win.h / 2;
  const sky = SKIES[game.scene.scene] || SKIES.space;
  const grad = g.createLinearGradient(0, 0, 0, boardPic.height);
  grad.addColorStop(0, sky[0]);
  grad.addColorStop(1, sky[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, boardPic.width, boardPic.height);
  g.save();
  g.scale(k, k);
  g.translate(-x0, -y0);
  for (const p of game.scene.place.props) {
    if (!['room', 'building', 'hull', 'shop'].includes(p.type)) continue;
    g.fillStyle = p.type === 'hull' ? '#2a2f55' : `hsl(${p.hue || 240} 28% 22%)`;
    g.fillRect(p.x, p.y, p.w, p.h);
  }
  for (const s of game.scene.place.surfaces) {
    g.fillStyle = '#5d6699';
    g.fillRect(s.x0, s.y - 3, s.x1 - s.x0, 6);
  }
  for (const o of game.scene.items) {
    if (o.x < x0 - 60 || o.x > x0 + win.w + 60 || o.y < y0 - 60 || o.y > y0 + win.h + 60) continue;
    if (o.kind === 'samantha' || o.kind === 'robot') {
      g.fillStyle = o.kind === 'samantha' ? '#e8689f' : '#9a86f5';
      g.beginPath();
      g.arc(o.x, o.y, o.r * 0.9, 0, 7);
      g.fill();
      continue;
    }
    g.save();
    g.translate(o.x, o.y);
    g.rotate(o.rot);
    if (game.found.includes(o.id)) g.globalAlpha = 0.3;
    g.scale(o.r, o.r);
    g.lineWidth = 0.09;
    draw(g, o.kind, o.hue);
    g.restore();
  }
  g.restore();
  boardDirty = false;
  upload(boardTex, boardPic);
}
// The menu panel's buttons, in its own picture's pixels: the four arrows that move the board's window.
const ARROWS = [
  ['up', 250, 300, 0, -1],
  ['left', 130, 400, -1, 0],
  ['right', 370, 400, 1, 0],
  ['down', 250, 400, 0, 1],
];
// Paints the menu panel: the story, what is left to find, the score, and the arrows.
function paintMenu() {
  const g = menuPic.getContext('2d');
  g.fillStyle = '#16123a';
  g.fillRect(0, 0, menuPic.width, menuPic.height);
  g.fillStyle = '#c9c2ea';
  g.fillRect(0, 0, menuPic.width, 26); // the handle you grab to move the panel
  g.fillStyle = '#f3efff';
  g.font = 'bold 34px system-ui, sans-serif';
  g.fillText(document.title, 24, 70);
  g.font = '24px system-ui, sans-serif';
  g.fillStyle = '#8ff0e4';
  const left = findList(game).filter((r) => r.found < r.total);
  g.fillText(game.done ? 'Level cleared! Score ' + game.score : left.length + ' to find, score ' + game.score, 24, 110);
  g.fillStyle = '#e8e6e1';
  g.font = '22px system-ui, sans-serif';
  left
    .slice(0, 6)
    .forEach((r, i) =>
      g.fillText(
        (r.kind === 'samantha' ? 'Samantha' : r.kind === 'robot' ? 'The robot' : r.kind) +
          (r.total > 1 ? ' ' + r.found + '/' + r.total : ''),
        24 + (i % 2) * 300,
        150 + Math.floor(i / 2) * 32,
      ),
    );
  for (const [name, x, y] of ARROWS) {
    g.fillStyle = '#2fa8c8';
    g.beginPath();
    g.arc(x, y, 40, 0, 7);
    g.fill();
    g.fillStyle = '#05121a';
    g.font = 'bold 26px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(name === 'up' ? '^' : name === 'down' ? 'v' : name === 'left' ? '<' : '>', x, y + 9);
    g.textAlign = 'left';
  }
  menuDirty = false;
  upload(menuTex, menuPic);
}
// Sends a picture to its texture.
function upload(t, pic) {
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic);
}
// Moves the board's window by a share of its size, kept inside the place.
function pan(dx, dy) {
  win.x = Math.min(Math.max(win.x + dx * win.w * 0.25, win.w / 2), WORLD.w - win.w / 2);
  win.y = Math.min(Math.max(win.y + dy * win.h * 0.25, win.h / 2), WORLD.h - win.h / 2);
  boardDirty = true;
}

// ---- sound: a soft chime placed on the board, made inside the Enter VR press ---------------------------------------
let audio = null;
// Makes the sound graph (a quiet tone that only rings on a find) inside a press, so the browser lets it play.
function makeSound() {
  const ctx = new AudioContext();
  return ctx;
}
// Rings a short chime at the board: higher for a find, lower for a miss.
function chime(good) {
  if (!audio || audio.state !== 'running') return;
  const o = audio.createOscillator();
  const gn = audio.createGain();
  const pn = audio.createPanner();
  pn.panningModel = 'HRTF';
  const bb = boardAt();
  pn.positionX.value = bb[0];
  pn.positionY.value = bb[1];
  pn.positionZ.value = bb[2];
  o.frequency.value = good ? 880 : 220;
  gn.gain.setValueAtTime(0.08, audio.currentTime);
  gn.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.3);
  o.connect(gn);
  gn.connect(pn);
  pn.connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.32);
}
// Starts or resumes the sound (only from a press or once the headset is back on).
function soundOn() {
  if (!audio) audio = makeSound();
  audio.resume();
}
// Pauses the sound (headset off, leaving VR).
function soundOff() {
  if (audio && audio.state === 'running') audio.suspend();
}
// Keeps the sound's listener on the person's head, so a chime comes from the board.
function listenerFrom(m) {
  if (!audio) return;
  const L = audio.listener;
  if (!L.positionX) return;
  L.positionX.value = m[12];
  L.positionY.value = m[13];
  L.positionZ.value = m[14];
  L.forwardX.value = -m[8];
  L.forwardY.value = -m[9];
  L.forwardZ.value = -m[10];
  L.upX.value = m[4];
  L.upY.value = m[5];
  L.upZ.value = m[6];
}

// ---- where things stand: the scene offset, the menu panel, and the board on the table (or at 0.74 m) ---------------
const MENU_HOME = [0.45, 1.15, -0.6];
const BOARD_HOME = [0, 0.74, -0.7];
const place = { scene: [0, 0, 0], menu: MENU_HOME.slice(), board: BOARD_HOME.slice() };
const grabs = new Map();
let seenPlanes = new WeakMap();
// Where the board stands now: on its table, carried along when the person moves the whole scene.
const boardAt = () => place.board.map((v, i) => v + place.scene[i]);

// ---- getting in ------------------------------------------------------------------------------------------------
const vrBtn = $('enter-vr');
let session = null;
let baseRef = null;
let ref = null;
let turned = 0;
let latch = false;
let stickWait = 0;
const lastPose = new Map();
// Shows Enter VR only where WebXR says a headset can take this page.
async function offer() {
  if (!navigator.xr) {
    say('No WebXR here. Dream Street plays on the flat page: go back to it.');
    dreamVr.ready = true;
    return;
  }
  const vr = await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
  if (vr) show(vrBtn, true);
  else say('No headset found. Dream Street plays on the flat page.');
  dreamVr.ready = true;
}
// Opens the VR session from the Enter VR press, with only the features a headset has.
async function start() {
  if (session) return;
  soundOn();
  const init = {
    requiredFeatures: ['local-floor'],
    optionalFeatures: ['hand-tracking', 'bounded-floor', 'plane-detection'],
  };
  let s;
  try {
    s = await navigator.xr.requestSession('immersive-vr', init);
  } catch (err) {
    say('The headset did not start: ' + err.message);
    soundOff();
    return;
  }
  session = s;
  dreamVr.sessions++;
  turned = 0;
  place.scene = [0, 0, 0];
  place.menu = MENU_HOME.slice();
  place.board = BOARD_HOME.slice();
  grabs.clear();
  seenPlanes = new WeakMap();
  show(vrBtn, false);
  await gl.makeXRCompatible();
  s.updateRenderState({ baseLayer: new XRWebGLLayer(s, gl), depthNear: 0.05, depthFar: 100 });
  baseRef = await s.requestReferenceSpace('local-floor');
  ref = baseRef;
  s.addEventListener('end', onEnd);
  s.addEventListener('select', onSelect);
  // A grab: grip on a controller, a pinch with a hand, started away from the board; it takes the menu panel when it
  // starts at the panel, else the whole scene, and carries it with the hand until let go.
  const grab = (e) => {
    const src = e.inputSource;
    const gp = e.frame.getPose(src.gripSpace, ref);
    if (!gp) return;
    const h = gp.transform.position;
    const near = Math.hypot(h.x - place.menu[0], h.y - place.menu[1], h.z - place.menu[2]) < 0.15;
    const what = near ? 'menu' : 'scene';
    grabs.set(src, { what, from: [h.x, h.y, h.z], was: place[what].slice() });
  };
  const letGo = (e) => {
    grabs.delete(e.inputSource);
  };
  s.addEventListener('squeezestart', (e) => {
    if (!e.inputSource.hand) grab(e);
  });
  s.addEventListener('squeezeend', letGo);
  s.addEventListener('selectstart', (e) => {
    if (e.inputSource.hand) grab(e);
  });
  s.addEventListener('selectend', (e) => {
    if (e.inputSource.hand) letGo(e);
  });
  s.addEventListener('visibilitychange', () => {
    if (s.visibilityState === 'hidden') soundOff();
    else soundOn();
  });
  if (s.supportedFrameRates && [...s.supportedFrameRates].includes(72)) s.updateTargetFrameRate(72).catch(() => {});
  boardDirty = true;
  menuDirty = true;
  s.requestAnimationFrame(onFrame);
  say('In VR. Point at a thing on the board and pull the trigger, or pinch.');
}
// Back on the page: the sound stops and Enter VR comes back.
function onEnd() {
  session = null;
  lastPose.clear();
  grabs.clear();
  soundOff();
  offer();
  say('Back on the page.');
}

// Where a pointer's ray meets a flat face (the board lying on the table, or the upright menu panel), as 0..1 across it.
function hitBoard(m) {
  const o = [m[12], m[13], m[14]];
  const d = [-m[8], -m[9], -m[10]];
  const b = boardAt();
  const y = b[1] + 0.045;
  if (Math.abs(d[1]) < 1e-4) return null;
  const t = (y - o[1]) / d[1];
  if (t <= 0) return null;
  const u = (o[0] + d[0] * t - (b[0] - BOARD.w / 2)) / BOARD.w;
  const v = (o[2] + d[2] * t - (b[2] - BOARD.d / 2)) / BOARD.d;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { u, v } : null;
}
// The same for the menu panel, which stands upright facing the person.
function hitMenu(m) {
  const o = [m[12], m[13], m[14]];
  const d = [-m[8], -m[9], -m[10]];
  const p = place.menu;
  if (Math.abs(d[2]) < 1e-4) return null;
  const t = (p[2] + 0.006 - o[2]) / d[2];
  if (t <= 0) return null;
  const u = (o[0] + d[0] * t - (p[0] - MENU.w / 2)) / MENU.w;
  const v = 1 - (o[1] + d[1] * t - (p[1] - MENU.h / 2)) / MENU.h;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { u, v } : null;
}
// A press (trigger or pinch): an arrow on the menu moves the board's window; a spot on the board is a click in the
// game.
function onSelect(e) {
  dreamVr.presses++;
  const pose = e.frame.getPose(e.inputSource.targetRaySpace, ref);
  if (!pose) return;
  const m = pose.transform.matrix;
  const mh = hitMenu(m);
  if (mh) {
    const px = mh.u * menuPic.width;
    const py = mh.v * menuPic.height;
    const a = ARROWS.find(([, x, y]) => Math.hypot(px - x, py - y) < 48);
    if (a) pan(a[3], a[4]);
    menuDirty = true;
    return;
  }
  const bh = hitBoard(m);
  if (!bh) return;
  if (game.done) {
    game = newGame(game.scene.level + 1 > settings.levels ? 1 : game.scene.level + 1, game.score, settings);
    boardDirty = true;
    menuDirty = true;
    return;
  }
  const r = click(game, win.x - win.w / 2 + bh.u * win.w, win.y - win.h / 2 + bh.v * win.h, 14);
  if (r.kind !== 'miss' && r.kind !== 'over') dreamVr.finds++;
  chime(r.kind !== 'miss');
  boardDirty = true;
  menuDirty = true;
  const h = e.inputSource.gamepad && e.inputSource.gamepad.hapticActuators && e.inputSource.gamepad.hapticActuators[0];
  if (h) h.pulse(0.5, 60);
}
vrBtn.addEventListener('click', () => {
  start();
});

// ---- each frame ------------------------------------------------------------------------------------------------
// Draws one frame for both eyes: the floor, the board, the menu panel, and the hands or controllers.
function onFrame(time, frame) {
  const s = frame.session;
  s.requestAnimationFrame(onFrame);
  for (const src of s.inputSources) {
    if (src.hand || !src.gamepad) continue;
    const x = src.gamepad.axes[2] || 0;
    const y = src.gamepad.axes[3] || 0;
    // The right stick turns the view 30 degrees a flick; the left stick moves the board's window.
    if (src.handedness === 'right') {
      if (!latch && Math.abs(x) > 0.7) {
        latch = true;
        turned += x > 0 ? -30 : 30;
        ref = baseRef.getOffsetReferenceSpace(new XRRigidTransform(undefined, yawQ(-turned)));
      }
      if (Math.abs(x) < 0.3) latch = false;
    } else if (src.handedness === 'left' && time > stickWait && (Math.abs(x) > 0.6 || Math.abs(y) > 0.6)) {
      pan(Math.sign(Math.round(x)), Math.sign(Math.round(y)));
      stickWait = time + 250;
    }
  }
  for (const [src, g] of grabs) {
    const gp = frame.getPose(src.gripSpace, ref);
    if (!gp) continue;
    const h = gp.transform.position;
    const d = [h.x - g.from[0], h.y - g.from[1], h.z - g.from[2]];
    place[g.what] = g.was.map((v, i) => v + d[i]);
  }
  // The board stands on the table the headset finds (read when a plane is new or has changed).
  if (frame.detectedPlanes)
    for (const pl of frame.detectedPlanes) {
      if (pl.orientation !== 'horizontal' || seenPlanes.get(pl) === pl.lastChangedTime) continue;
      seenPlanes.set(pl, pl.lastChangedTime);
      const pp = frame.getPose(pl.planeSpace, ref);
      if (!pp) continue;
      const t = pp.transform.position;
      if (t.y > 0.4 && t.y < 1.4) place.board = [t.x, t.y, t.z];
    }
  if (boardDirty) paintBoard();
  if (menuDirty) paintMenu();
  const pose = frame.getViewerPose(ref);
  if (!pose) return;
  listenerFrom(pose.transform.matrix);
  const layer = s.renderState.baseLayer;
  gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
  gl.clearColor(0.05, 0.04, 0.12, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.bindVertexArray(vao);
  for (const view of pose.views) {
    const vp = layer.getViewport(view);
    gl.viewport(vp.x, vp.y, vp.width, vp.height);
    const o = place.scene;
    const b = boardAt();
    const mp = place.menu;
    // The room: a floor, a ring of dream-coloured posts, and the table under the board.
    gl.useProgram(lit.p);
    gl.uniformMatrix4fv(lit.u.proj, false, view.projectionMatrix);
    gl.uniformMatrix4fv(lit.u.view, false, view.transform.inverse.matrix);
    const cube = (m, c) => {
      gl.uniformMatrix4fv(lit.u.model, false, m);
      gl.uniform3fv(lit.u.color, c);
      gl.drawArrays(gl.TRIANGLES, 0, 36);
    };
    cube(trs(0, -0.01, 0, 6, 0.02, 6), [0.18, 0.16, 0.32]);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      cube(at(trs(Math.sin(a) * 1.6, 0.7, -Math.cos(a) * 1.6, 0.3, 1.4, 0.3), o), [
        0.4 + 0.06 * i,
        0.35,
        0.9 - 0.06 * i,
      ]);
    }
    cube(trs(b[0], b[1] + 0.02, b[2], BOARD.w + 0.06, 0.04, BOARD.d + 0.06), [0.45, 0.3, 0.2]);
    cube(trs(mp[0], mp[1], mp[2], MENU.w, MENU.h, 0.01), [0.1, 0.08, 0.25]);
    for (const src of s.inputSources) {
      // The hands and controllers, only while the session has focus (the system menu hides them).
      if (s.visibilityState !== 'visible') continue;
      if (src.hand) {
        for (const joint of src.hand.values()) {
          const jp = frame.getJointPose(joint, ref);
          if (jp) cube(scaled(jp.transform.matrix, [0.015, 0.015, 0.015]), [0.95, 0.8, 0.7]);
        }
        continue;
      }
      const gp = frame.getPose(src.gripSpace, ref);
      if (!gp) continue;
      const m = gp.transform.matrix;
      cube(scaled(m, [0.05, 0.05, 0.12]), [0.2, 0.2, 0.25]);
      cube(mul(m, trs(0, 0, -0.5, 0.004, 0.004, 1)), [0.56, 0.94, 0.89]);
    }
    // The board (lying on the table) and the menu panel (standing up), with their pictures.
    gl.useProgram(tex.p);
    gl.uniformMatrix4fv(tex.u.proj, false, view.projectionMatrix);
    gl.uniformMatrix4fv(tex.u.view, false, view.transform.inverse.matrix);
    gl.uniform1i(tex.u.img, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, boardTex);
    gl.uniformMatrix4fv(tex.u.model, false, mul(trs(b[0], b[1] + 0.045, b[2], BOARD.w, 1, BOARD.d), flatX));
    gl.drawArrays(gl.TRIANGLES, 36, 6);
    gl.bindTexture(gl.TEXTURE_2D, menuTex);
    gl.uniformMatrix4fv(tex.u.model, false, trs(mp[0], mp[1], mp[2] + 0.006, MENU.w, MENU.h, 1));
    gl.drawArrays(gl.TRIANGLES, 36, 6);
  }
  gl.bindVertexArray(null);
  gl.disable(gl.DEPTH_TEST);
}

// The flat page: a quiet picture of the board while nobody is in VR.
function flat() {
  requestAnimationFrame(flat);
  if (session) return;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0.06, 0.05, 0.14, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
}
$('story').textContent = STORY[settings.scene] || '';
requestAnimationFrame(flat);
offer();
