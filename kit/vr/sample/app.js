// Flow: Start a sample immersive scene and respond to controller and frame events.
// Works with: the headset simulator and configured scene checks.
// harness/vr/sample/app.js - THE SAMPLE: a small WebXR page in plain WebGL2 that keeps every rule harness/vr/checks.mjs
// holds, so a new project can see each one done, and the kit's selftest can prove each check catches its fault.
// ?break=<fault>[,<fault>] makes it break the rules on purpose (the list is FAULTS below). ?play=1 puts Enter VR
// behind a
// Play press, as a game whose menu comes first does (a page's `before` steps press it). ?quiet=1 keeps its hum silent,
// as a page whose only sounds are effects on events is on entering VR. ?signs=1 adds dark signs fixed in the room (the
// selftest's kept run has them). No library, no network.
// Placement (the kit's: the person decides where things stand): the person can move the scene (grip on a controller,
// or a pinch with a
// hand, held and carried), move the menu panel out of the way (the same grab, started at the panel's handle), and the
// game board sits on the table the headset finds, following it when it moves.
(function () {
  'use strict';
  const FAULTS = new Set((new URLSearchParams(location.search).get('break') || '').split(',').filter(Boolean));
  const B = (f) => FAULTS.has(f);
  const sample = window.sample = { selects: 0, squeezes: 0, sessions: 0, ready: false };
  const $ = (id) => document.getElementById(id);
  const say = (t) => { $('status').textContent = t; };
  const show = (el, on) => { el.hidden = !on; };

  // ---- WebGL: one program, one cube, drawn many times -------------------------------------------------------------
  const canvas = $('view');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true });
  if (!gl) { say('This browser has no WebGL2.'); return; }
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, `#version 300 es
    in vec3 pos; in vec3 nrm; uniform mat4 model, view, proj; out vec3 vN; out vec3 vW;
    void main() { vec4 w = model * vec4(pos, 1.0); vW = w.xyz; vN = mat3(model) * nrm; gl_Position = proj * view * w; }`));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `#version 300 es
    precision mediump float; in vec3 vN; in vec3 vW; uniform vec3 color; uniform float checker; out vec4 o;
    void main() { float l = 0.35 + 0.65 * max(dot(normalize(vN), normalize(vec3(0.4, 1.0, 0.6))), 0.0);
      vec3 c = color; if (checker > 0.5) { float k = mod(floor(vW.x * 2.0) + floor(vW.z * 2.0), 2.0); c = mix(c, c * 0.45, k); }
      o = vec4(c * l, 1.0); }`));
  gl.linkProgram(program);
  const U = {}; for (const n of ['model', 'view', 'proj', 'color', 'checker']) U[n] = gl.getUniformLocation(program, n);
  const cube = [];
  const faces = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
  for (const n of faces) {
    const [a, b] = n[0] ? [[0, 1, 0], [0, 0, 1]] : n[1] ? [[1, 0, 0], [0, 0, 1]] : [[1, 0, 0], [0, 1, 0]];
    const p = (s, t) => [0, 1, 2].map((i) => n[i] * 0.5 + a[i] * s * 0.5 + b[i] * t * 0.5);
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) cube.push(...p(s, t), ...n);
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cube), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'pos'), aNrm = gl.getAttribLocation(program, 'nrm');
  gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(aNrm); gl.vertexAttribPointer(aNrm, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null);

  // column-major 4x4 matrices
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const trs = (x, y, z, sx, sy, sz) => new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, x, y, z, 1]);
  const scaled = (m, s) => mul(m, trs(0, 0, 0, s[0], s[1], s[2]));
  const I = trs(0, 0, 0, 1, 1, 1);
  const yawQ = (deg) => ({ x: 0, y: Math.sin(deg * Math.PI / 360), z: 0, w: Math.cos(deg * Math.PI / 360) });

  // the room: a floor, a ring of posts, and the target in front that a press recolours
  const POSTS = Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return { m: trs(Math.sin(a) * 1.6, 0.7, -Math.cos(a) * 1.6, 0.3, 1.4, 0.3), c: [0.3 + 0.08 * i, 0.5, 0.9 - 0.08 * i] }; });
  const TARGET = trs(0, 1.3, -1.1, 0.25, 0.25, 0.25);
  // ?signs=1: small dark signs fixed in the room, each with one bright mark, as a wrist panel or a label is. A dark
  // sign
  // against the dark sky differs from it by less than 0.002 in linear light, yet a person sees them apart: it must not
  // read as fixed to the face (the head-locked check compares light as the screen codes it)
  const SIGNS = new URLSearchParams(location.search).get('signs') === '1'
    ? [[-0.55, 1.95, -1.3], [0.55, 1.95, -1.3], [-0.6, 1.1, -1.3], [0.6, 1.1, -1.3], [-0.2, 2.2, -1.3], [0.25, 0.95, -1.3]]
      .map(([x, y, z]) => ({ sign: trs(x, y, z, 0.3, 0.3, 0.01), mark: trs(x, y, z + 0.01, 0.12, 0.12, 0.01) })) : [];
  let targetColour = [0.95, 0.75, 0.2];
  // where the person has put things: the scene's offset, the menu panel, and the board on the table (or at 0.74 m)
  const MENU_HOME = [0.45, 1.15, -0.6], BOARD_HOME = [0, 0.74, -0.7];
  const place = { scene: [0, 0, 0], menu: MENU_HOME.slice(), board: BOARD_HOME.slice() };
  const grabs = new Map();
  let seenPlanes = new WeakMap();
  const at = (m, o) => trs(m[12] + o[0], m[13] + o[1], m[14] + o[2], Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]));
  // Draw a cube using the current view transform.
  function drawCube(m, c, check) { gl.uniformMatrix4fv(U.model, false, m); gl.uniform3fv(U.color, c); gl.uniform1f(U.checker, check ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 36); }

  // ---- sound: a soft hum placed on the target, started by the press -------------------------------------------
  let audio = null;
  const QUIET = new URLSearchParams(location.search).get('quiet') === '1';
  // Prepare the audio source for the sample scene.
  function makeSound() {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator(), gain = ctx.createGain(), pan = ctx.createPanner();
    osc.frequency.value = 220; gain.gain.value = QUIET ? 0 : 0.05;
    pan.panningModel = 'HRTF'; pan.positionX.value = 0; pan.positionY.value = 1.3; pan.positionZ.value = -1.1;
    osc.connect(gain); gain.connect(pan); pan.connect(ctx.destination); osc.start();
    return ctx;
  }
  if (B('no-resume')) audio = makeSound(); // made at load, before any press: the browser holds it, and nothing resumes it
  let heldByHide = false;
  // Start the sound for the active session.
  function soundOn() { if (B('no-resume')) return; if (!audio) audio = makeSound(); audio.resume(); }
  // Stop playback when the session becomes inactive.
  function soundOff() { if (audio && audio.state === 'running') audio.suspend(); }
  // Update the audio listener from the headset pose.
  function listenerFrom(m) {
    if (!audio || B('deaf-listener')) return;
    const L = audio.listener;
    if (!L.positionX) return;
    L.positionX.value = m[12]; L.positionY.value = m[13]; L.positionZ.value = m[14];
    L.forwardX.value = -m[8]; L.forwardY.value = -m[9]; L.forwardZ.value = -m[10];
    L.upX.value = m[4]; L.upY.value = m[5]; L.upZ.value = m[6];
  }

  // ---- getting in --------------------------------------------------------------------------------------------
  const vrBtn = $('enter-vr'), arBtn = $('enter-ar');
  let session = null, baseRef = null, ref = null, turned = 0, latch = false, frameNo = 0, lastView = null, undoNext = null;
  const lastPose = new Map();
  const leaked = [];
  const PLAY = new URLSearchParams(location.search).get('play') === '1';
  let played = !PLAY;
  // Initialize the scene and its rendering resources.
  async function setup() {
    if (!played) {
      // ?play=1: Enter VR is offered only once Play is pressed, and the sound is made inside that press (held quiet)
      const p = $('play');
      show(p, true);
      p.onclick = async () => { show(p, false); played = true; if (!audio) { audio = makeSound(); audio.suspend(); } await offer(); };
      sample.ready = true;
      return;
    }
    await offer();
    sample.ready = true;
  }
  // Offer an entry point for the immersive session.
  async function offer() {
    if (!navigator.xr) { if (B('show-without-xr')) show(vrBtn, true); say('No WebXR here: the page works as a flat page.'); return; }
    if (B('show-without-headset')) show(vrBtn, true);
    const vr = await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
    const ar = await navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
    if (B('never-show')) return;
    if (vr) show(vrBtn, true);
    if (ar || B('ar-anyway')) show(arBtn, true);
    if (!vr && !ar) say('No headset found.');
    if (B('auto-start')) navigator.xr.requestSession('immersive-vr').catch(() => say('Asked without a press, and was refused.'));
  }
  // Start the selected session and its frame loop.
  async function start(mode) {
    if (session) return;
    soundOn();
    const init = { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'bounded-floor', 'plane-detection'] };
    if (B('require-depth') && mode === 'immersive-vr') init.requiredFeatures.push('depth-sensing');
    let s;
    if (B('uncaught-decline')) { show(vrBtn, false); show(arBtn, false); s = await navigator.xr.requestSession(mode, init); }
    else { try { s = await navigator.xr.requestSession(mode, init); } catch (err) { say('The headset did not start: ' + err.message); soundOff(); return; } }
    session = s; sample.sessions++; frameNo = 0; turned = 0;
    place.scene = [0, 0, 0]; place.menu = MENU_HOME.slice(); place.board = BOARD_HOME.slice(); grabs.clear(); seenPlanes = new WeakMap();
    show(vrBtn, false); show(arBtn, false);
    if (B('leak')) leaked.push(gl.createTexture(), gl.createBuffer());
    // (as a fault: something made for each hand that comes, and kept, as a page that builds a hand's mesh each time)
    if (B('leak-per-hand')) s.addEventListener('inputsourceschange', (e) => { for (const src of e.added) if (src.hand) leaked.push(gl.createBuffer()); });
    await gl.makeXRCompatible();
    s.updateRenderState({ baseLayer: new XRWebGLLayer(s, gl), depthNear: 0.05, depthFar: 100 });
    baseRef = await s.requestReferenceSpace('local-floor');
    ref = baseRef;
    baseRef.addEventListener('reset', () => { if (B('reset-throws')) throw new Error('the sample does not handle a recentre'); });
    // (as a fault: a recentre undone, as a page that pins its world where it first put it: the next frame puts the view
    // back where it was before the reset, so the world stays beside the person instead of coming back in front)
    baseRef.addEventListener('reset', () => { if (B('recenter-ignored')) undoNext = lastView; });
    s.addEventListener('end', onEnd);
    // (as a fault: presses read from each input's gamepad in the frame loop instead of heard as select events, as a
    // page
    // made only for controllers does; on a Vision Pro no input has a gamepad, so a pinch does nothing)
    if (!B('gamepad-only')) s.addEventListener('select', onSelect);
    if (!B('no-grip')) s.addEventListener('squeeze', () => { sample.squeezes++; });
    // a grab: grip on a controller, a pinch with a hand; it takes the menu panel when it starts at the panel's handle,
    // else the whole scene, and carries it with the hand until let go
    const grab = (e) => {
      const src = e.inputSource;
      if (B('grab-controllers-only') && src.hand) return;
      const gp = e.frame.getPose(src.gripSpace, ref);
      if (!gp) return;
      const h = gp.transform.position, near = Math.hypot(h.x - place.menu[0], h.y - place.menu[1], h.z - place.menu[2]) < 0.15;
      const what = near ? 'menu' : 'scene';
      grabs.set(src, { what, from: [h.x, h.y, h.z], was: place[what].slice() });
    };
    const letGo = (e) => {
      const g = grabs.get(e.inputSource);
      grabs.delete(e.inputSource);
      // (as a fault: the scene goes back where it was once let go)
      if (g && g.what === 'scene' && B('scene-snaps-back')) place.scene = g.was;
    };
    if (!B('no-grip')) { s.addEventListener('squeezestart', (e) => { if (!e.inputSource.hand) grab(e); }); s.addEventListener('squeezeend', letGo); }
    s.addEventListener('selectstart', (e) => { if (e.inputSource.hand) grab(e); });
    s.addEventListener('selectend', (e) => { if (e.inputSource.hand) letGo(e); });
    s.addEventListener('visibilitychange', () => {
      // (a page may instead stay paused once the headset is back on, its sound waiting for the person to carry on
      // with a
      // press, as a game with a pause screen does: the 'pause-on-hide' fault, which keeps the rule; 'quiet-after-hide'
      // never brings the sound back at all)
      if (s.visibilityState === 'hidden') { if (!B('loud-hidden')) soundOff(); }
      else if (B('pause-on-hide')) heldByHide = true;
      else if (!B('no-resume') && !B('quiet-after-hide')) soundOn();
      if (s.visibilityState === 'hidden' && B('hidden-throws')) throw new Error('the sample breaks when the headset comes off');
    });
    if (s.supportedFrameRates && [...s.supportedFrameRates].includes(72)) s.updateTargetFrameRate(B('wrong-rate') ? 60 : 72).catch(() => {});
    if (B('slow-start')) await new Promise((r) => setTimeout(r, 5000));
    s.requestAnimationFrame(onFrame);
    say('In ' + (mode === 'immersive-ar' ? 'passthrough' : 'VR') + '.');
  }
  // Release sample resources when the session ends.
  function onEnd() {
    session = null; lastPose.clear();
    if (!B('loud-after')) soundOff();
    if (!B('leave-stuck')) setup();
    say('Back on the page.');
  }
  // Handle selection by the current input source.
  function onSelect(e) {
    const src = e.inputSource;
    if (B('right-only') && !src.hand && src.handedness !== 'right') return;
    if (B('no-pinch') && src.hand) return;
    sample.selects++;
    if (heldByHide) { heldByHide = false; soundOn(); }
    targetColour = sample.selects % 2 ? [0.3, 0.9, 0.5] : [0.95, 0.75, 0.2];
    // (as a fault: the gamepad taken for granted, which a Vision Pro's pinch does not have, so the press throws)
    const h = B('gamepad-assumed') ? src.gamepad.hapticActuators[0] : src.gamepad && src.gamepad.hapticActuators && src.gamepad.hapticActuators[0];
    if (h) h.pulse(B('bad-haptics') ? 2 : 0.5, 60);
  }
  vrBtn.addEventListener('click', () => { start('immersive-vr'); });
  arBtn.addEventListener('click', () => { start('immersive-ar'); });

  // ---- each frame -----------------------------------------------------------------------------------------------
  const FROZEN = trs(0, -1.6, 0, 1, 1, 1);
  const wasDown = new WeakMap();
  // Render the scene for each headset view.
  function onFrame(time, frame) {
    const s = frame.session;
    s.requestAnimationFrame(onFrame);
    frameNo++;
    if (B('heavy')) { const t = performance.now(); while (performance.now() - t < 20) { /* too much work for one frame: 20 ms, half as much again as a frame at 72 Hz (13.9 ms) */ } }
    if (B('gamepad-only') && s.visibilityState === 'visible') for (const src of s.inputSources) {
      const down = !!(src.gamepad && src.gamepad.buttons[0] && src.gamepad.buttons[0].pressed);
      if (down && !wasDown.get(src)) onSelect({ inputSource: src });
      wasDown.set(src, down);
    }
    // snap turn: the right stick turns the view 30 degrees a flick
    if (!B('no-snap')) for (const src of s.inputSources) {
      if (src.hand || src.handedness !== 'right' || !src.gamepad) continue;
      const x = src.gamepad.axes[2] || 0;
      if (!latch && Math.abs(x) > 0.7) { latch = true; turned += x > 0 ? -30 : 30; ref = baseRef.getOffsetReferenceSpace(new XRRigidTransform(undefined, yawQ(-turned))); }
      if (Math.abs(x) < 0.3) latch = false;
    }
    if (undoNext) {
      const L = undoNext, now = frame.getViewerPose(ref);
      undoNext = null;
      if (now) {
        const P = now.transform.matrix, yl = Math.atan2(L[8], L[10]), yp = Math.atan2(P[8], P[10]), t = yp - yl;
        const x = P[12] - (Math.cos(t) * L[12] + Math.sin(t) * L[14]), z = P[14] - (-Math.sin(t) * L[12] + Math.cos(t) * L[14]);
        ref = ref.getOffsetReferenceSpace(new XRRigidTransform({ x, y: 0, z }, { x: 0, y: Math.sin(t / 2), z: 0, w: Math.cos(t / 2) }));
      }
    }
    // the grabs carry what they hold with the hand; the board stands on the table plane the headset found
    for (const [src, g] of grabs) {
      const gp = frame.getPose(src.gripSpace, ref);
      if (!gp) continue;
      const h = gp.transform.position, d = [h.x - g.from[0], h.y - g.from[1], h.z - g.from[2]];
      if (g.what === 'menu' && !B('menu-fixed')) place.menu = g.was.map((v, i) => v + d[i]);
      if (g.what === 'scene' && !B('scene-fixed')) place.scene = g.was.map((v, i) => v + d[i]);
    }
    // (read when a plane is new or has changed, so the board then turns with the world like everything else)
    if (frame.detectedPlanes && !B('table-ignored')) for (const pl of frame.detectedPlanes) {
      if (pl.orientation !== 'horizontal' || seenPlanes.get(pl) === pl.lastChangedTime) continue;
      seenPlanes.set(pl, pl.lastChangedTime);
      const pp = frame.getPose(pl.planeSpace, ref);
      if (!pp) continue;
      const t = pp.transform.position;
      if (t.y > 0.4 && t.y < 1.4) place.board = [t.x, t.y, t.z];
    }
    const pose = frame.getViewerPose(ref);
    if (!pose) return;
    lastView = pose.transform.matrix;
    listenerFrom(pose.transform.matrix);
    const layer = s.renderState.baseLayer;
    const ar = s.environmentBlendMode !== 'opaque' && !B('opaque-ar');
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    const flash = B('strobe') && frameNo < 100 && Math.floor(frameNo / 3) % 2 === 0;
    if (ar) gl.clearColor(0, 0, 0, 0); else if (flash) gl.clearColor(1, 1, 1, 1); else gl.clearColor(0.05, 0.06, 0.1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    const views = B('one-eye') ? pose.views.slice(0, 1) : pose.views;
    // (as a fault: a slab half a metre ahead drawn into the left eye alone once the head has crouched, as a page whose
    // culling is worked out for one eye shows a near thing to that eye only)
    const low = B('one-eye-thing') && pose.transform.position.y < 1.2;
    for (const view of views) {
      const vp = layer.getViewport(view);
      gl.viewport(vp.x, vp.y, vp.width, vp.height);
      gl.uniformMatrix4fv(U.proj, false, view.projectionMatrix);
      gl.uniformMatrix4fv(U.view, false, B('frozen-view') ? FROZEN : view.transform.inverse.matrix);
      if (!ar) drawCube(trs(0, -0.01, 0, 6, 0.02, 6), [0.5, 0.52, 0.55], true);
      const o = place.scene;
      if (low && view === pose.views[0]) { const t = pose.transform.position; drawCube(trs(t.x, t.y, t.z - 0.5, 0.5, 0.5, 0.02), [1, 1, 1]); }
      for (const p of POSTS) drawCube(at(p.m, o), p.c);
      drawCube(at(TARGET, o), targetColour);
      for (const sg of SIGNS) { drawCube(at(sg.sign, o), [0.075, 0.075, 0.075]); drawCube(at(sg.mark, o), [1, 1, 1]); }
      // the board on the table (a game that stands in one place), and the menu panel with its three buttons
      const b = place.board;
      drawCube(trs(b[0], b[1] + 0.02, b[2], 0.5, 0.04, 0.36), [0.55, 0.35, 0.2]);
      for (let i = 0; i < 3; i++) drawCube(trs(b[0] - 0.15 + i * 0.15, b[1] + 0.07, b[2], 0.06, 0.06, 0.06), [0.85, 0.85, 0.8]);
      const mp = place.menu;
      drawCube(trs(mp[0], mp[1], mp[2], 0.28, 0.18, 0.01), [0.15, 0.3, 0.45]);
      for (let i = 0; i < 3; i++) drawCube(trs(mp[0], mp[1] + 0.05 - i * 0.05, mp[2] + 0.008, 0.2, 0.03, 0.005), [0.95, 0.95, 0.95]);
      // the hands and controllers, only while the session has focus (VRC.Quest.Input.4); a Vision Pro's pinch (a
      // transient
      // pointer) is drawn as a pointer at the pinching fingers while it lasts
      for (const src of s.inputSources) {
        // (as faults: everything drawn on at its last pose, or only the hands, as a page that hid its controllers and
        // forgot the hand joints it draws itself)
        const unaware = B('not-focus-aware') || (!!src.hand && B('hands-not-focus-aware'));
        if (s.visibilityState !== 'visible' && !unaware) continue;
        if (src.hand) {
          if (B('no-hands')) continue;
          for (const joint of src.hand.values()) {
            const jp = frame.getJointPose(joint, ref);
            const m = jp ? jp.transform.matrix : unaware ? lastPose.get(joint) : null;
            if (!m) continue;
            lastPose.set(joint, m);
            drawCube(scaled(m, [0.015, 0.015, 0.015]), [0.95, 0.8, 0.7]);
          }
        } else {
          if (B('no-controllers')) continue;
          const gp = frame.getPose(src.gripSpace, ref);
          const m = gp ? gp.transform.matrix : B('not-focus-aware') ? lastPose.get(src) : null;
          if (!m) continue;
          lastPose.set(src, m);
          drawCube(scaled(m, [0.05, 0.05, 0.12]), [0.2, 0.2, 0.25]);
          drawCube(mul(m, trs(0, 0, -0.5, 0.004, 0.004, 1)), [0.24, 0.86, 0.52]);
        }
      }
      // (as a fault that keeps the rule: a dock of four buttons shown only with nothing in hand, as a page made for
      // a look
      // and a pinch does; with the controllers it goes as they come, so the frame's draws stay the same)
      if (B('swap-dock') && ![...s.inputSources].some((x) => !x.hand && x.targetRayMode === 'tracked-pointer')) for (let i = 0; i < 4; i++) drawCube(trs(-0.3 + i * 0.2, 0.9, -1.2, 0.08, 0.08, 0.02), [0.9, 0.75, 0.3]);
      // a menu stuck to the face: what the head-locked check looks for
      if (B('hud')) for (let i = 0; i < 6; i++) { gl.uniformMatrix4fv(U.view, false, I); drawCube(trs(-0.15 + i * 0.06, 0, -0.5, 0.03, 0.3, 0.01), i % 2 ? [1, 1, 1] : [0.9, 0.2, 0.2]); }
    }
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
  }

  // the flat page: a still picture, and (as a fault) a draw into the headset's layer from outside its frames
  function flat() {
    requestAnimationFrame(flat);
    if (session && B('draw-outside') && session.renderState.baseLayer) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, session.renderState.baseLayer.framebuffer);
      gl.useProgram(program); gl.bindVertexArray(vao); drawCube(TARGET, [1, 0, 0]); gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return;
    }
    if (session) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.06, 0.08, 0.11, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  requestAnimationFrame(flat);
  setup();
})();
