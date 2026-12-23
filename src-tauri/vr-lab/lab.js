// lab.js - A silent, editable WebXR room adapted from the DreamSuite kit sample.
// Flow: check support, enter on request, draw both eyes, release session state on exit.
// Works with: index.html and harness/vr/run.mjs.
(function () {
  'use strict';
  // Browser APIs come from the headset window.
  const { window, document, navigator, XRWebGLLayer, XRRigidTransform } = globalThis;
  const sample = (window.sample = { selects: 0, squeezes: 0, sessions: 0, ready: false });
  const $ = (id) => document.getElementById(id);
  const say = (t) => {
    $('status').textContent = t;
  };
  const show = (el, on) => {
    el.hidden = !on;
  };

  // ---- WebGL: one program, one cube, drawn many times -------------------------------------------------------------
  const canvas = $('view');
  // The same action works with a keyboard even without WebGL or an XR device.
  function selectBeacon() {
    sample.selects++;
    $('count').textContent = String(sample.selects);
    $('flat').textContent = sample.selects % 2 ? 'Beacon on. Switch off' : 'Beacon off. Switch on';
  }
  if ($('flat')) $('flat').onclick = selectBeacon;
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true });
  if (!gl) {
    say('This browser has no WebGL2.');
    return;
  }
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = gl.createProgram();
  gl.attachShader(
    program,
    shader(
      gl.VERTEX_SHADER,
      `#version 300 es
    in vec3 pos; in vec3 nrm; uniform mat4 model, view, proj; out vec3 vN; out vec3 vW;
    void main() { vec4 w = model * vec4(pos, 1.0); vW = w.xyz; vN = mat3(model) * nrm; gl_Position = proj * view * w; }`,
    ),
  );
  gl.attachShader(
    program,
    shader(
      gl.FRAGMENT_SHADER,
      `#version 300 es
    precision mediump float; in vec3 vN; in vec3 vW; uniform vec3 color; uniform float checker; out vec4 o;
    void main() { float l = 0.35 + 0.65 * max(dot(normalize(vN), normalize(vec3(0.4, 1.0, 0.6))), 0.0);
      vec3 c = color; if (checker > 0.5) { float k = mod(floor(vW.x * 2.0) + floor(vW.z * 2.0), 2.0); c = mix(c, c * 0.45, k); }
      o = vec4(c * l, 1.0); }`,
    ),
  );
  gl.linkProgram(program);
  const U = {};
  for (const n of ['model', 'view', 'proj', 'color', 'checker']) U[n] = gl.getUniformLocation(program, n);
  const cube = [];
  const faces = [
    [0, 0, 1],
    [0, 0, -1],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
  ];
  for (const n of faces) {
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
      cube.push(...p(s, t), ...n);
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cube), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'pos'),
    aNrm = gl.getAttribLocation(program, 'nrm');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(aNrm);
  gl.vertexAttribPointer(aNrm, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null);

  // column-major 4x4 matrices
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
  const scaled = (m, s) => mul(m, trs(0, 0, 0, s[0], s[1], s[2]));
  const yawQ = (deg) => ({ x: 0, y: Math.sin((deg * Math.PI) / 360), z: 0, w: Math.cos((deg * Math.PI) / 360) });

  // the room: a floor, a ring of posts, and the target in front that a press recolours
  const POSTS = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return {
      m: trs(Math.sin(a) * 1.6, 0.7, -Math.cos(a) * 1.6, 0.3, 1.4, 0.3),
      c: [0.3 + 0.08 * i, 0.5, 0.9 - 0.08 * i],
    };
  });
  // Render the same initial controls that the reach check measures.
  const { beacon, panel } = window.orbitLayout;
  const TARGET = trs(...beacon, beacon[3]);
  const amber = [0.95, 0.75, 0.2],
    mint = [0.3, 0.9, 0.5];
  // where the person has put things: the scene's offset, the menu panel, and the board on the table (or at 0.74 m)
  const MENU_HOME = panel.slice(0, 3),
    BOARD_HOME = [0, 0.74, -0.7];
  const place = { scene: [0, 0, 0], menu: MENU_HOME.slice(), board: BOARD_HOME.slice() };
  const grabs = new Map();
  let seenPlanes = new WeakMap();
  const at = (m, o) =>
    trs(
      m[12] + o[0],
      m[13] + o[1],
      m[14] + o[2],
      Math.hypot(m[0], m[1], m[2]),
      Math.hypot(m[4], m[5], m[6]),
      Math.hypot(m[8], m[9], m[10]),
    );
  // Reuse the cube mesh with the supplied transform and colour.
  function drawCube(m, c, check) {
    gl.uniformMatrix4fv(U.model, false, m);
    gl.uniform3fv(U.color, c);
    gl.uniform1f(U.checker, check ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
  }

  // ---- getting in --------------------------------------------------------------------------------------------
  const vrBtn = $('enter-vr'),
    arBtn = $('enter-ar');
  let session = null,
    baseRef = null,
    ref = null,
    turned = 0,
    latch = false;
  // Signal readiness only after support checks settle.
  async function setup() {
    await offer();
    sample.ready = true;
  }
  // Offer only modes available on this device.
  async function offer() {
    if (!navigator.xr) {
      say('No WebXR here: the page works as a flat page.');
      return;
    }
    const vr = await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
    const ar = await navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
    if (vr) show(vrBtn, true);
    if (ar) show(arBtn, true);
    if (!vr && !ar) say('No headset found.');
  }
  // Open a session from a user gesture and prepare both eyes.
  async function start(mode) {
    if (session || vrBtn.disabled) return;
    vrBtn.disabled = arBtn.disabled = true;
    try {
      const init = {
        requiredFeatures: ['local-floor'],
        optionalFeatures: ['hand-tracking', 'bounded-floor', 'plane-detection'],
      };
      let s;
      {
        try {
          s = await navigator.xr.requestSession(mode, init);
        } catch (err) {
          say('The headset did not start: ' + err.message);
          return;
        }
      }
      session = s;
      sample.sessions++;
      turned = 0;
      place.scene = [0, 0, 0];
      place.menu = MENU_HOME.slice();
      place.board = BOARD_HOME.slice();
      grabs.clear();
      seenPlanes = new WeakMap();
      show(vrBtn, false);
      show(arBtn, false);
      await gl.makeXRCompatible();
      s.updateRenderState({ baseLayer: new XRWebGLLayer(s, gl), depthNear: 0.05, depthFar: 100 });
      baseRef = await s.requestReferenceSpace('local-floor');
      ref = baseRef;
      s.addEventListener('end', onEnd);
      s.addEventListener('select', onSelect);
      s.addEventListener('squeeze', () => {
        sample.squeezes++;
      });
      // Grip or pinch the handle to move the menu. Grab elsewhere to move the room.
      const grab = (e) => {
        const src = e.inputSource;
        const gp = src.gripSpace && e.frame.getPose(src.gripSpace, ref);
        if (!gp) return;
        const h = gp.transform.position,
          near = Math.hypot(h.x - place.menu[0], h.y - place.menu[1], h.z - place.menu[2]) < 0.15;
        const what = near ? 'menu' : 'scene';
        grabs.set(src, { what, from: [h.x, h.y, h.z], was: place[what].slice() });
      };
      const letGo = (e) => {
        grabs.delete(e.inputSource);
      };
      {
        s.addEventListener('squeezestart', (e) => {
          if (!e.inputSource.hand) grab(e);
        });
        s.addEventListener('squeezeend', letGo);
      }
      s.addEventListener('selectstart', (e) => {
        if (e.inputSource.hand) grab(e);
      });
      s.addEventListener('selectend', (e) => {
        if (e.inputSource.hand) letGo(e);
      });
      s.addEventListener('visibilitychange', () => {
        if (s.visibilityState !== 'visible') grabs.clear();
      });
      s.addEventListener('inputsourceschange', (event) => {
        for (const input of event.removed) grabs.delete(input);
      });
      if (s.supportedFrameRates && [...s.supportedFrameRates].includes(72)) s.updateTargetFrameRate(72).catch(() => {});
      s.requestAnimationFrame(onFrame);
      say('In ' + (mode === 'immersive-ar' ? 'passthrough' : 'VR') + '.');
    } catch {
      if (session) await session.end().catch(() => {});
      if (session) onEnd();
      say('Could not prepare this headset. Try again or use the flat controls.');
    } finally {
      vrBtn.disabled = arBtn.disabled = false;
    }
  }
  // Clear held objects before offering another session.
  function onEnd() {
    session = null;
    grabs.clear();
    ref = baseRef = null;
    latch = false;
    setup();
    say('Back on the page.');
  }
  // Share the beacon action with keyboard users and pulse compatible controllers.
  function onSelect(e) {
    const src = e.inputSource;
    if (window.orbitGame) {
      sample.selects++;
      window.orbitGame.aim(e, ref, place.scene);
    } else selectBeacon();

    const h = src.gamepad && src.gamepad.hapticActuators && src.gamepad.hapticActuators[0];
    if (h?.pulse) Promise.resolve(h.pulse(0.5, 60)).catch(() => {});
  }
  vrBtn.addEventListener('click', () => {
    start('immersive-vr');
  });
  arBtn.addEventListener('click', () => {
    start('immersive-ar');
  });

  // ---- each frame -----------------------------------------------------------------------------------------------
  // Update the room once and render every current eye.
  function onFrame(time, frame) {
    const s = frame.session;
    if (s !== session) return;
    s.requestAnimationFrame(onFrame);
    // snap turn: the right stick turns the view 30 degrees a flick
    for (const src of s.inputSources) {
      if (src.hand || src.handedness !== 'right' || !src.gamepad) continue;
      const x = src.gamepad.axes[2] || 0;
      if (!latch && Math.abs(x) > 0.7) {
        latch = true;
        turned += x > 0 ? -30 : 30;
        ref = baseRef.getOffsetReferenceSpace(new XRRigidTransform(undefined, yawQ(-turned)));
      }
      if (Math.abs(x) < 0.3) latch = false;
    }
    // the grabs carry what they hold with the hand; the board stands on the table plane the headset found
    for (const [src, g] of grabs) {
      const gp = src.gripSpace && frame.getPose(src.gripSpace, ref);
      if (!gp) continue;
      const h = gp.transform.position,
        d = [h.x - g.from[0], h.y - g.from[1], h.z - g.from[2]];
      if (g.what === 'menu') place.menu = g.was.map((v, i) => v + d[i]);
      if (g.what === 'scene') place.scene = g.was.map((v, i) => v + d[i]);
    }
    // (read when a plane is new or has changed, so the board then turns with the world like everything else)
    if (frame.detectedPlanes)
      for (const pl of frame.detectedPlanes) {
        if (pl.orientation !== 'horizontal' || seenPlanes.get(pl) === pl.lastChangedTime) continue;
        seenPlanes.set(pl, pl.lastChangedTime);
        const pp = frame.getPose(pl.planeSpace, ref);
        if (!pp) continue;
        const t = pp.transform.position;
        if (t.y > 0.4 && t.y < 1.4) place.board = [t.x, t.y, t.z];
      }
    const pose = frame.getViewerPose(ref);
    if (!pose) return;
    const layer = s.renderState.baseLayer;
    const ar = s.environmentBlendMode !== 'opaque';
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    if (ar) gl.clearColor(0, 0, 0, 0);
    else gl.clearColor(0.05, 0.06, 0.1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    const views = pose.views;
    for (const view of views) {
      const vp = layer.getViewport(view);
      gl.viewport(vp.x, vp.y, vp.width, vp.height);
      gl.uniformMatrix4fv(U.proj, false, view.projectionMatrix);
      gl.uniformMatrix4fv(U.view, false, view.transform.inverse.matrix);
      if (!ar) drawCube(trs(0, -0.01, 0, 6, 0.02, 6), [0.5, 0.52, 0.55], true);
      const o = place.scene;
      for (const p of POSTS) drawCube(at(p.m, o), p.c);
      if (window.orbitGame) window.orbitGame.draw(drawCube, trs, o);
      else drawCube(at(TARGET, o), sample.selects % 2 ? mint : amber);
      // the board on the table (a game that stands in one place), and the menu panel with its three buttons
      const b = place.board;
      drawCube(trs(b[0], b[1] + 0.02, b[2], 0.5, 0.04, 0.36), [0.55, 0.35, 0.2]);
      for (let i = 0; i < 3; i++)
        drawCube(trs(b[0] - 0.15 + i * 0.15, b[1] + 0.07, b[2], 0.06, 0.06, 0.06), [0.85, 0.85, 0.8]);
      const mp = place.menu;
      drawCube(trs(mp[0], mp[1], mp[2], panel[3], panel[4], 0.01), [0.15, 0.3, 0.45]);
      for (let i = 0; i < 3; i++)
        drawCube(trs(mp[0], mp[1] + 0.05 - i * 0.05, mp[2] + 0.008, 0.2, 0.03, 0.005), [0.95, 0.95, 0.95]);
      // Only show inputs while focused. A Vision Pro pinch (a transient
      // pointer) is drawn as a pointer at the pinching fingers while it lasts
      for (const src of s.inputSources) {
        if (s.visibilityState !== 'visible') continue;
        if (src.hand) {
          for (const joint of src.hand.values()) {
            const jp = frame.getJointPose(joint, ref);
            const m = jp ? jp.transform.matrix : null;
            if (!m) continue;
            drawCube(scaled(m, [0.015, 0.015, 0.015]), [0.95, 0.8, 0.7]);
          }
        } else {
          const gp = src.gripSpace && frame.getPose(src.gripSpace, ref);
          const m = gp ? gp.transform.matrix : null;
          if (!m) continue;
          drawCube(scaled(m, [0.05, 0.05, 0.12]), [0.2, 0.2, 0.25]);
          drawCube(mul(m, trs(0, 0, -0.5, 0.004, 0.004, 1)), [0.24, 0.86, 0.52]);
        }
      }
    }
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
  }

  setup();
})();
