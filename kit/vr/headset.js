// Flow: Simulate headset poses and input while recording frame and audio activity.
// Works with: the headset simulator and configured scene checks.
// harness/vr/headset.js - A STAND-IN META QUEST 3 OR APPLE VISION PRO, for a browser that has no headset.
//
// The runner (harness/vr/run.mjs) puts this file into every page before the page's own scripts, with its settings in
// window.__vrStandInConfig. It gives the page a WebXR Device API that answers the way a Quest 3 does (or, with headset
// 'visionpro', the way Safari on an Apple Vision Pro does), so a check in a
// plain headless browser can press Enter VR, look round, move both hands, pinch, open the system menu, take the headset
// off and leave, and see what the page drew for each eye. It is a stand-in, not the headset: it proves the page's VR
// pieces are wired right, never how the lenses look, how fast the headset's own chip is, or what the cameras see.
//
// WHERE ITS FACTS COME FROM (harness/vr/README.md lists them with their sources):
// Meta's compare page: 2064 x 2208 a side, 96 degrees tall, Touch Plus controllers, hand tracking, colour passthrough.
//   Meta's own WebXR emulator (IWER, MIT licence; read, never copied): the modes, the features, the frame rates
// 72, 80, 90 and 120 with 90 the usual one, the blend mode of each mode, the controllers' and hands' profile names and
//   button layout, the user agent, and that hands report a pinch on button 0.
//   The WebXR spec (and MDN's notes on it): an immersive session only from a person's press, one at a time, and
//   required features the device lacks refuse the session.
//   The Vision Pro: WebKit's posts "Introducing Natural Input for WebXR in Apple Vision Pro" (2024) and "News from
//   WWDC24" (Safari on visionOS 2 supports immersive-vr sessions): no controllers by default; inputSources is empty
// until a pinch, which adds a 'transient-pointer' input (its ray from between the eyes along the gaze, its grip at the
//   pinching fingers) for the length of the pinch: inputsourceschange, selectstart, then select, selectend and
//   inputsourceschange again; with hand-tracking granted, two 'tracked-pointer' hands come first, for their pose only,
//   firing no events. Apple's spec page: 23 million pixels, 90 to 120 Hz. WHAT THE STAND-IN CHOOSES where those say
//   nothing (the kit's reading, said as such): no passthrough session (immersive-ar), no gamepad on any input, the
// frame rates not exposed (frameRate 90), the features viewer, local, local-floor and hand-tracking, about 3660 x 3200
//   a side (23 million over two), 100 degrees tall, and Safari's desktop user agent.
// WHAT IT DOES NOT GIVE: WebXR Layers (XRWebGLBinding is taken away, as Meta's emulator does, so three.js and the like
// draw through XRWebGLLayer), depth sensing and mesh detection (a Quest 3 has both; a page that requires them is
// refused here), the camera, DOM overlay, and anything about real comfort, which only a person in the headset can say.
//
// Nothing here talks to a server: it holds no address, sends nothing and stores nothing.
(function () {
  'use strict';
  if (window.__vrKit) return;
  const given = window.__vrStandInConfig || {};
  const DEG = Math.PI / 180;

  // ---- the headset ------------------------------------------------------------------------------------------------
  const QUEST3 = {
    name: 'Meta Quest 3',
    modes: ['inline', 'immersive-vr', 'immersive-ar'],
    // the features this stand-in really gives (a Quest 3 also has depth-sensing and mesh-detection)
    features: ['viewer', 'local', 'local-floor', 'bounded-floor', 'unbounded', 'hand-tracking', 'hit-test', 'plane-detection', 'anchors'],
    frameRates: [72, 80, 90, 120],
    frameRate: 90,
    panel: [2064, 2208],
    scale: 0.125,
    fovY: 96,
    ipd: 0.063,
    height: 1.6,
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/33.0.0.x.x.x Chrome/126.0.6478.122 VR Safari/537.36',
    controller: { profiles: ['meta-quest-touch-plus', 'oculus-touch-v3', 'oculus-touch', 'generic-trigger-squeeze-thumbstick'] },
    hand: { profiles: ['oculus-hand', 'generic-hand', 'generic-hand-select', 'generic-trigger'] },
  };
  // the kit's reading of Safari on an Apple Vision Pro (the header says which parts are sourced and which are chosen)
  const VISIONPRO = {
    name: 'Apple Vision Pro',
    modes: ['inline', 'immersive-vr'],
    features: ['viewer', 'local', 'local-floor', 'hand-tracking'],
    frameRates: null,
    frameRate: 90,
    panel: [3660, 3200],
    scale: 0.1,
    fovY: 100,
    ipd: 0.063,
    height: 1.6,
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
    controller: { profiles: [] },
    hand: { profiles: ['generic-hand'] },
    transient: { profiles: ['generic-button'] },
  };
  const VISION = given.headset === 'visionpro';
  const CFG = Object.assign({
    headset: 'quest3',          // 'quest3', 'visionpro', 'no-headset' (WebXR with nothing plugged in) or 'none' (no WebXR)
    modes: null,                // the session modes it says yes to (default: the headset's)
    features: null,             // the features it can give (default: the headset's list above)
    // what is in the hands when a session starts: on a Quest 3 'controllers', 'hands' or 'none'; on a Vision Pro 'gaze'
    // (nothing until a pinch) or 'gaze-hands' (the two tracked hands too, when hand-tracking was granted)
    input: VISION ? 'gaze' : 'controllers',
    refuse: false,              // true: the person says no to the session
    requireGesture: true,       // an immersive session only from a press, as on the headset
    room: true,                 // a floor, a table and a wall for plane detection and hit tests
  }, given);
  const HEADSET = CFG.headset;
  const DEV = VISION ? VISIONPRO : QUEST3;
  const REAL = HEADSET === 'quest3' || HEADSET === 'visionpro';
  const MODES = (CFG.modes || DEV.modes).slice();
  const FEATURES = (CFG.features || DEV.features).slice();

  // ---- what the runner reads back ---------------------------------------------------------------------------------
  const log = {
    asked: [],          // isSessionSupported calls: { mode, answer, at }
    requests: [],       // requestSession calls: { mode, required, optional, activation, at, result }
    spaces: [],         // reference spaces asked for: { type, result }
    rates: [],          // updateTargetFrameRate calls: { rate, ok }
    haptics: [],        // pulses: { hand, intensity, duration, ok }
    listens: {},        // session event types the page listens for
    reads: {},          // gamepad parts the page read: 'trigger', 'squeeze', 'thumbstick', 'a', 'axes' and so on
    errors: [],         // errors thrown inside the page's XR frame callbacks and event handlers
    ignored: [],        // input the headset held back (the system menu was open)
    sessions: 0,
  };
  const now = () => performance.now();
  const origRAF = window.requestAnimationFrame.bind(window);
  const report = (where, err) => {
    log.errors.push(where + ': ' + (err && err.stack ? String(err.stack).split('\n').slice(0, 3).join(' | ') : String(err)));
    try { window.reportError(err); } catch (e) { setTimeout(() => { throw err; }); }
  };
  const TOKEN = {};
  const illegal = (t) => { if (t !== TOKEN) throw new TypeError('Illegal constructor'); };

  // ---- maths: column-major 4x4 matrices, quaternions [x, y, z, w] ---------------------------------------------------
  const M = {
    compose(p, q) {
      const [x, y, z, w] = q, xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
      return new Float32Array([1 - 2 * (yy + zz), 2 * (xy + wz), 2 * (xz - wy), 0, 2 * (xy - wz), 1 - 2 * (xx + zz), 2 * (yz + wx), 0,
        2 * (xz + wy), 2 * (yz - wx), 1 - 2 * (xx + yy), 0, p[0], p[1], p[2], 1]);
    },
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
      return o;
    },
    inv(m) { // a rigid transform's inverse
      const o = new Float32Array(16);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[c * 4 + r] = m[r * 4 + c];
      for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14]);
      o[15] = 1;
      return o;
    },
    quat(m) {
      const t = m[0] + m[5] + m[10];
      let x, y, z, w;
      if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; x = (m[6] - m[9]) / s; y = (m[8] - m[2]) / s; z = (m[1] - m[4]) / s; }
      else if (m[0] > m[5] && m[0] > m[10]) { const s = Math.sqrt(1 + m[0] - m[5] - m[10]) * 2; w = (m[6] - m[9]) / s; x = s / 4; y = (m[4] + m[1]) / s; z = (m[8] + m[2]) / s; }
      else if (m[5] > m[10]) { const s = Math.sqrt(1 + m[5] - m[0] - m[10]) * 2; w = (m[8] - m[2]) / s; x = (m[4] + m[1]) / s; y = s / 4; z = (m[9] + m[6]) / s; }
      else { const s = Math.sqrt(1 + m[10] - m[0] - m[5]) * 2; w = (m[1] - m[4]) / s; x = (m[8] + m[2]) / s; y = (m[9] + m[6]) / s; z = s / 4; }
      const n = Math.hypot(x, y, z, w) || 1;
      return [x / n, y / n, z / n, w / n];
    },
    qmul(a, b) {
      return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
    },
    euler(yaw, pitch, roll) { // degrees: yaw about up, pitch about right, roll about forward
      const h = (a) => a * DEG / 2;
      const qy = [0, Math.sin(h(yaw)), 0, Math.cos(h(yaw))], qx = [Math.sin(h(pitch)), 0, 0, Math.cos(h(pitch))], qz = [0, 0, Math.sin(h(roll)), Math.cos(h(roll))];
      return M.qmul(M.qmul(qy, qx), qz);
    },
    apply(m, v) { return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12] * (v[3] === undefined ? 1 : v[3]), m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] * (v[3] === undefined ? 1 : v[3]), m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14] * (v[3] === undefined ? 1 : v[3])]; },
    translate(x, y, z) { return M.compose([x, y, z], [0, 0, 0, 1]); },
    perspective(fovY, aspect, near, far) {
      const f = 1 / Math.tan(fovY / 2), nf = 1 / (near - far);
      return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
    },
  };

  // ---- WebXR's small types --------------------------------------------------------------------------------------
  class XRRigidTransform {
    constructor(position, orientation) {
      const p = position || {}, o = orientation || {};
      let q = [o.x || 0, o.y || 0, o.z || 0, o.w === undefined ? 1 : o.w];
      const n = Math.hypot(q[0], q[1], q[2], q[3]);
      if (!(n > 0)) throw new DOMException('orientation of length zero', 'InvalidStateError');
      q = q.map((v) => v / n);
      this._p = [p.x || 0, p.y || 0, p.z || 0];
      this._q = q;
      this._m = null;
    }
    static _from(m) { const t = new XRRigidTransform({ x: m[12], y: m[13], z: m[14] }, (() => { const q = M.quat(m); return { x: q[0], y: q[1], z: q[2], w: q[3] }; })()); t._m = new Float32Array(m); return t; }
    get position() { return new DOMPointReadOnly(this._p[0], this._p[1], this._p[2], 1); }
    get orientation() { return new DOMPointReadOnly(this._q[0], this._q[1], this._q[2], this._q[3]); }
    get matrix() { if (!this._m) this._m = M.compose(this._p, this._q); return this._m; }
    get inverse() { return XRRigidTransform._from(M.inv(this.matrix)); }
  }
  class XRRay {
    constructor(origin, direction) {
      const o = origin || {}, d = direction || { z: -1 };
      const l = Math.hypot(d.x || 0, d.y || 0, d.z || 0) || 1;
      this.origin = new DOMPointReadOnly(o.x || 0, o.y || 0, o.z || 0, 1);
      this.direction = new DOMPointReadOnly((d.x || 0) / l, (d.y || 0) / l, (d.z || 0) / l, 0);
    }
  }
  class XRPose { constructor(t, m) { illegal(t); this.transform = XRRigidTransform._from(m); this.emulatedPosition = false; this.linearVelocity = null; this.angularVelocity = null; } }
  class XRViewerPose extends XRPose { constructor(t, m, views) { super(t, m); this.views = Object.freeze(views); } }
  class XRJointPose extends XRPose { constructor(t, m, r) { super(t, m); this.radius = r; } }
  class XRViewport { constructor(t, x, y, w, h) { illegal(t); this.x = x; this.y = y; this.width = w; this.height = h; } }
  class XRView {
    constructor(t, eye, proj, m) { illegal(t); this.eye = eye; this.projectionMatrix = proj; this.transform = XRRigidTransform._from(m); this.recommendedViewportScale = null; }
    requestViewportScale() {}
  }

  // ---- spaces: each knows where it is in the room (world = the floor where the session started, y up, -z ahead)
  // ------
  class XRSpace extends EventTarget { constructor(t, world) { illegal(t); super(); this._world = world; } }
  class XRReferenceSpace extends XRSpace {
    constructor(t, type, world) { super(t, world); this._type = type; }
    getOffsetReferenceSpace(originOffset) {
      const base = this, off = originOffset.matrix;
      const s = new XRReferenceSpace(TOKEN, this._type, () => M.mul(base._world(), off));
      if (this instanceof XRBoundedReferenceSpace) Object.setPrototypeOf(s, XRBoundedReferenceSpace.prototype);
      return s;
    }
  }
  class XRBoundedReferenceSpace extends XRReferenceSpace {
    get boundsGeometry() { return Object.freeze([[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]].map((p) => new DOMPointReadOnly(p[0], 0, p[1], 1))); }
  }
  class XRJointSpace extends XRSpace { constructor(t, name, world) { super(t, world); this.jointName = name; } }
  defineHandlers(XRReferenceSpace.prototype, ['reset']);

  // ---- events -----------------------------------------------------------------------------------------------------
  class XRSessionEvent extends Event { constructor(type, init) { super(type, init); this.session = init && init.session; } }
  class XRInputSourceEvent extends Event { constructor(type, init) { super(type, init); this.frame = init && init.frame; this.inputSource = init && init.inputSource; } }
  class XRInputSourcesChangeEvent extends Event { constructor(type, init) { super(type, init); this.session = init.session; this.added = Object.freeze(init.added || []); this.removed = Object.freeze(init.removed || []); } }
  class XRReferenceSpaceEvent extends Event { constructor(type, init) { super(type, init); this.referenceSpace = init.referenceSpace; this.transform = init.transform || null; } }

  // on<event> properties, as the real objects have them
  function defineHandlers(proto, names) {
    for (const n of names) {
      const key = Symbol('on' + n);
      Object.defineProperty(proto, 'on' + n, {
        configurable: true, enumerable: true,
        get() { return this[key] ? this[key].fn : null; },
        set(fn) {
          if (this[key]) this.removeEventListener(n, this[key].wrap);
          this[key] = null;
          if (typeof fn === 'function') { const wrap = (e) => fn.call(this, e); this[key] = { fn, wrap }; this.addEventListener(n, wrap); }
        },
      });
    }
  }

  // ---- the room: what plane detection finds and hit tests strike --------------------------------------------------
  const ROOM = CFG.room ? [
    { label: 'floor', orientation: 'horizontal', world: M.translate(0, 0, 0), size: [4, 4] },
    { label: 'table', orientation: 'horizontal', world: M.translate(0, 0.74, -0.7), size: [1.2, 0.7] },
    { label: 'wall', orientation: 'vertical', world: M.mul(M.translate(0, 1.3, -2.2), M.compose([0, 0, 0], [Math.sin(Math.PI / 4), 0, 0, Math.cos(Math.PI / 4)])), size: [4, 2.6] },
  ] : [];
  class XRPlane {
    constructor(t, p) {
      illegal(t);
      this.planeSpace = new XRSpace(TOKEN, () => p.world);
      this.orientation = p.orientation;
      this.semanticLabel = p.label;
      this.lastChangedTime = now();
      const [w, d] = p.size;
      this.polygon = Object.freeze([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map((q) => new DOMPointReadOnly(q[0], 0, q[1], 1)));
      this._p = p;
    }
  }
  class XRAnchor { constructor(t, world, set) { illegal(t); this.anchorSpace = new XRSpace(TOKEN, () => world); this._set = set; } delete() { this._set.delete(this); } }
  class XRHitTestSource { constructor(t, space, ray) { illegal(t); this._space = space; this._ray = ray; this._on = true; } cancel() { this._on = false; } }
  class XRHitTestResult {
    constructor(t, frame, world) { illegal(t); this._frame = frame; this._world = world; }
    getPose(base) { return new XRPose(TOKEN, M.mul(M.inv(base._world()), this._world)); }
    createAnchor() { return this._frame._anchor(this._world); }
  }
  // Determine which objects intersect the current input ray.
  function hits(space, ray) {
    const m = space._world();
    const o = M.apply(m, [ray.origin.x, ray.origin.y, ray.origin.z, 1]);
    const d = M.apply(m, [ray.direction.x, ray.direction.y, ray.direction.z, 0]);
    const out = [];
    for (const p of ROOM) {
      const inv = M.inv(p.world), lo = M.apply(inv, [o[0], o[1], o[2], 1]), ld = M.apply(inv, [d[0], d[1], d[2], 0]);
      if (Math.abs(ld[1]) < 1e-6) continue;
      const t = -lo[1] / ld[1];
      if (!(t > 0)) continue;
      const x = lo[0] + ld[0] * t, z = lo[2] + ld[2] * t;
      if (Math.abs(x) > p.size[0] / 2 || Math.abs(z) > p.size[1] / 2) continue;
      out.push({ t, world: M.mul(p.world, M.translate(x, 0, z)) });
    }
    return out.sort((a, b) => a.t - b.t);
  }

  // ---- the person: head and hands -------------------------------------------------------------------------------
  const body = { head: { p: [0, DEV.height, 0], q: [0, 0, 0, 1] } };
  const headWorld = () => M.compose(body.head.p, body.head.q);
  // hands sit where hands rest when you hold controllers out in front: 20 cm either side, 35 cm ahead, 40 cm below
  // the eyes
  const handRest = (hand) => ({ p: [hand === 'left' ? -0.2 : 0.2, DEV.height - 0.4, -0.35], q: M.euler(0, -10, 0) });
  const JOINTS = ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'];
  for (const f of ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger']) for (const b of ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']) JOINTS.push(f + '-' + b);
  // a relaxed right hand, palm down, fingers ahead (metres, in the hand's own frame); the left hand is its mirror
  const OPEN = {
    'wrist': [0, 0, 0], 'thumb-metacarpal': [-0.025, -0.005, -0.02], 'thumb-phalanx-proximal': [-0.04, -0.005, -0.045], 'thumb-phalanx-distal': [-0.05, -0.005, -0.07], 'thumb-tip': [-0.055, -0.005, -0.09],
  };
  [['index-finger', -0.02, [0.03, 0.09, 0.13, 0.155, 0.175]], ['middle-finger', 0, [0.03, 0.09, 0.135, 0.163, 0.185]], ['ring-finger', 0.015, [0.03, 0.085, 0.125, 0.15, 0.17]], ['pinky-finger', 0.03, [0.028, 0.075, 0.105, 0.125, 0.142]]]
    .forEach(([f, x, zs]) => ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].forEach((b, i) => { OPEN[f + '-' + b] = [x, 0, -zs[i]]; }));
  // a pinch: the thumb and index tips meet, about 4 mm apart
  const PINCH = Object.assign({}, OPEN, { 'thumb-phalanx-distal': [-0.045, -0.008, -0.08], 'thumb-tip': [-0.044, -0.012, -0.106], 'index-finger-phalanx-distal': [-0.035, -0.008, -0.12], 'index-finger-tip': [-0.045, -0.015, -0.11] });
  const radius = (name) => (name === 'wrist' ? 0.02 : /tip$/.test(name) ? 0.008 : 0.01);

  // ---- gamepads, with every part the page reads written down -------------------------------------------------------
  const CONTROLLER_BUTTONS = { left: ['trigger', 'squeeze', 'none', 'thumbstick', 'x', 'y', 'thumbrest'], right: ['trigger', 'squeeze', 'none', 'thumbstick', 'a', 'b', 'thumbrest'] };
  const HAND_BUTTONS = ['pinch', 'none', 'none', 'none', 'menu', 'swipe-left', 'swipe-right', 'swipe-forward', 'swipe-backward', 'tap'];
  // Build simulated controller buttons and axes.
  function makeGamepad(names, axesCount, hand, haptic) {
    const state = names.map(() => ({ pressed: false, touched: false, value: 0 }));
    const axes = new Array(axesCount).fill(0);
    const buttons = Object.freeze(names.map((n, i) => {
      const b = {};
      Object.defineProperties(b, {
        pressed: { enumerable: true, get() { log.reads[n] = true; return state[i].pressed; } },
        touched: { enumerable: true, get() { log.reads[n] = true; return state[i].touched; } },
        value: { enumerable: true, get() { log.reads[n] = true; return state[i].value; } },
      });
      return b;
    }));
    const actuator = {
      type: 'vibration',
      pulse(intensity, duration) {
        const ok = Number.isFinite(intensity) && intensity >= 0 && intensity <= 1 && Number.isFinite(duration) && duration > 0 && duration <= 5000;
        log.haptics.push({ hand, intensity, duration, ok });
        return Promise.resolve(true);
      },
      playEffect(type, p) { return this.pulse(p && p.strongMagnitude !== undefined ? p.strongMagnitude : 1, p && p.duration) .then(() => 'complete'); },
      reset() { return Promise.resolve('complete'); },
    };
    const pad = {
      id: '', index: -1, connected: true, mapping: 'xr-standard', timestamp: now(),
      get buttons() { return buttons; },
      get axes() { if (axesCount) log.reads.axes = true; return Object.freeze(axes.slice()); },
      hapticActuators: Object.freeze(haptic ? [actuator] : []),
      vibrationActuator: haptic ? actuator : null,
    };
    return { pad, state, axes, names };
  }

  class XRHand {
    constructor(t, src) { illegal(t); this._j = new Map(JOINTS.map((n) => [n, new XRJointSpace(TOKEN, n, () => src._joint(n))])); }
    get size() { return this._j.size; }
    get(n) { return this._j.get(n); }
    has(n) { return this._j.has(n); }
    keys() { return this._j.keys(); }
    values() { return this._j.values(); }
    entries() { return this._j.entries(); }
    forEach(fn, self) { this._j.forEach((v, k) => fn.call(self, v, k, this)); }
    [Symbol.iterator]() { return this._j.entries(); }
  }

  class XRInputSource {
    constructor(t, kind, hand) {
      illegal(t);
      this.handedness = hand;
      this.targetRayMode = kind === 'transient' ? 'transient-pointer' : 'tracked-pointer';
      this.skipRendering = false;
      this._kind = kind;
      this._rest = handRest(hand);
      this._pinch = false;
      this._live = true;
      const where = () => M.compose(this._rest.p, this._rest.q);
      const side = hand === 'left' ? -1 : 1;
      this.gripSpace = new XRSpace(TOKEN, where);
      // a transient pointer's ray starts between the eyes along the gaze at the pinch, and keeps that line while it
      // lasts
      const gaze = kind === 'transient' ? headWorld() : null;
      this.targetRaySpace = new XRSpace(TOKEN, () => (kind === 'transient' ? gaze : kind === 'hand' ? M.mul(where(), M.translate(-0.04 * side, 0, -0.1)) : M.mul(where(), M.translate(0, 0.01, -0.05))));
      if (VISION) {
        // on the Vision Pro no input has a gamepad: a hand is its pose alone, and the pinch is the transient pointer
        this.profiles = Object.freeze((kind === 'transient' ? DEV.transient : DEV.hand).profiles.slice());
        this._g = null;
        this.hand = kind === 'hand' ? new XRHand(TOKEN, this) : null;
      } else if (kind === 'hand') {
        this.profiles = Object.freeze(DEV.hand.profiles.slice());
        this._g = makeGamepad(HAND_BUTTONS, 0, hand, false);
        this.hand = new XRHand(TOKEN, this);
      } else {
        this.profiles = Object.freeze(DEV.controller.profiles.slice());
        this._g = makeGamepad(CONTROLLER_BUTTONS[hand], 4, hand, true);
        this.hand = null;
      }
      this.gamepad = this._g ? this._g.pad : null;
    }
    _pinching() { const s = active; return !!(s && s._inputs.some((x) => x._kind === 'transient' && x.handedness === this.handedness && x._live)); }
    _joint(name) {
      const local = (this._pinch || (VISION && this._pinching()) ? PINCH : OPEN)[name];
      const p = [this.handedness === 'left' ? -local[0] : local[0], local[1], local[2]];
      return M.mul(M.compose(this._rest.p, this._rest.q), M.translate(p[0], p[1], p[2]));
    }
  }

  // ---- WebGL: the context the page draws with, and what it draws ------------------------------------------------
  // GL objects the page still holds, for each context. One the page deletes is gone; one it lets go of without
  // deleting is
  // freed by the browser once nothing refers to it (MDN, deleteBuffer: "when the buffer object is dereferenced it
  // will be
  // marked as free"), so each is watched through a WeakRef and the runner collects garbage before it counts. The
  // ones on a
  // context that drew a headset layer are the VR's own, so a 3D view the page keeps on another canvas is not counted
  // against the VR (GL.layered).
  const KINDS = () => ({ texture: 0, buffer: 0, framebuffer: 0, renderbuffer: 0, program: 0, shader: 0, vertexArray: 0, query: 0, sampler: 0 });
  const GL = { held: new Map(), made: new WeakMap(), compat: new WeakSet(), layered: new Set() };
  const heldOn = (ctx) => { let h = GL.held.get(ctx); if (!h) GL.held.set(ctx, (h = new Set())); return h; };
  const origs = new Map(); // each WebGL prototype's own functions, before the counting
  const draw = { fb: new WeakMap(), vp: new WeakMap() }; // per context: the draw framebuffer bound, the viewport
  let active = null;   // the immersive session that has the headset
  let last = null;     // the latest immersive session, kept after it ends so its frames can still be read
  let inFrame = false;
  let frameDraws = null;
  let outside = 0;
  const protos = [window.WebGLRenderingContext, window.WebGL2RenderingContext].filter(Boolean).map((c) => c.prototype);
  const tri = (mode, count) => (mode === 4 ? count / 3 : mode === 5 || mode === 6 ? Math.max(0, count - 2) : 0);
  // Track the use of an instrumented operation.
  function counted(ctx, mode, count, instances) {
    const layer = active && active._layer;
    if (!layer || layer._ctx !== ctx || draw.fb.get(ctx) !== layer.framebuffer) return;
    if (!inFrame) { outside++; return; }
    const vp = draw.vp.get(ctx) || [0, 0, 0, 0];
    const mid = vp[0] + vp[2] / 2;
    if (mid < layer._w / 2) frameDraws.left++; else frameDraws.right++;
    frameDraws.tris += tri(mode, count) * (instances || 1);
  }
  for (const proto of protos) {
    const own = {};
    origs.set(proto, own);
    const wrap = (name, fn) => { const o = proto[name]; if (typeof o !== 'function') return; own[name] = o; proto[name] = function () { return fn.call(this, o, arguments); }; };
    wrap('makeXRCompatible', function () { GL.compat.add(this); return Promise.resolve(); });
    if (typeof proto.makeXRCompatible !== 'function') proto.makeXRCompatible = function () { GL.compat.add(this); return Promise.resolve(); };
    wrap('bindFramebuffer', function (o, a) { if (a[0] === 0x8D40 || a[0] === 0x8CA9) draw.fb.set(this, a[1] || null); return o.apply(this, a); });
    wrap('viewport', function (o, a) { draw.vp.set(this, [a[0], a[1], a[2], a[3]]); return o.apply(this, a); });
    wrap('drawArrays', function (o, a) { counted(this, a[0], a[2], 1); return o.apply(this, a); });
    wrap('drawElements', function (o, a) { counted(this, a[0], a[1], 1); return o.apply(this, a); });
    wrap('drawArraysInstanced', function (o, a) { counted(this, a[0], a[2], a[3]); return o.apply(this, a); });
    wrap('drawElementsInstanced', function (o, a) { counted(this, a[0], a[1], a[4]); return o.apply(this, a); });
    wrap('drawRangeElements', function (o, a) { counted(this, a[0], a[3], 1); return o.apply(this, a); });
    for (const [kind, make, gone] of [['texture', 'createTexture', 'deleteTexture'], ['buffer', 'createBuffer', 'deleteBuffer'], ['framebuffer', 'createFramebuffer', 'deleteFramebuffer'],
      ['renderbuffer', 'createRenderbuffer', 'deleteRenderbuffer'], ['program', 'createProgram', 'deleteProgram'], ['shader', 'createShader', 'deleteShader'],
      ['vertexArray', 'createVertexArray', 'deleteVertexArray'], ['query', 'createQuery', 'deleteQuery'], ['sampler', 'createSampler', 'deleteSampler']]) {
      wrap(make, function (o, a) { const r = o.apply(this, a); if (r) { const e = { kind, ref: new WeakRef(r), ctx: this }; GL.made.set(r, e); heldOn(this).add(e); } return r; });
      wrap(gone, function (o, a) { const e = a[0] && GL.made.get(a[0]); if (e) { GL.made.delete(a[0]); heldOn(e.ctx).delete(e); } return o.apply(this, a); });
    }
    wrap('getExtension', function (o, a) {
      const ext = o.apply(this, a);
      const ctx = this;
      if (ext && a[0] === 'ANGLE_instanced_arrays' && !ext.__counted) {
        const da = ext.drawArraysInstancedANGLE, de = ext.drawElementsInstancedANGLE;
        ext.drawArraysInstancedANGLE = function (m, f, c, n) { counted(ctx, m, c, n); return da.apply(this, arguments); };
        ext.drawElementsInstancedANGLE = function (m, c, t, off, n) { counted(ctx, m, c, n); return de.apply(this, arguments); };
        ext.__counted = true;
      }
      if (ext && a[0] === 'WEBGL_multi_draw' && !ext.__counted) {
        for (const k of Object.keys(Object.getPrototypeOf(ext))) {
          const f = ext[k];
          if (typeof f !== 'function' || !/^multiDraw/.test(k)) continue;
          ext[k] = function () { const mode = arguments[0], n = arguments[arguments.length - 1]; for (let i = 0; i < n; i++) counted(ctx, mode, 3, 1); return f.apply(this, arguments); };
        }
        ext.__counted = true;
      }
      return ext;
    });
  }
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, attrs) {
    const ctx = getContext.apply(this, arguments);
    if (ctx && attrs && attrs.xrCompatible && /webgl/.test(String(kind))) GL.compat.add(ctx);
    return ctx;
  };
  // the stand-in's own GL calls go round the counting, so they never look like the page's
  const raw = (ctx, name, ...a) => { const own = origs.get(Object.getPrototypeOf(ctx)); return ((own && own[name]) || ctx[name]).apply(ctx, a); };

  // ---- the layer the page draws each frame into ----------------------------------------------------------------
  class XRWebGLLayer {
    constructor(session, ctx, init) {
      if (!(session instanceof XRSession)) throw new TypeError('XRWebGLLayer needs an XRSession');
      if (session._ended) throw new DOMException('the session has ended', 'InvalidStateError');
      if (!ctx || typeof ctx.getParameter !== 'function') throw new TypeError('XRWebGLLayer needs a WebGL context');
      if (ctx.isContextLost()) throw new DOMException('the WebGL context is lost', 'InvalidStateError');
      const o = Object.assign({ antialias: true, depth: true, stencil: false, alpha: true, ignoreDepthValues: false, framebufferScaleFactor: 1 }, init || {});
      this._ctx = ctx;
      this._session = session;
      this.antialias = false;
      this.ignoreDepthValues = !o.depth;
      this.fixedFoveation = 0;
      if (session.mode === 'inline') { this.framebuffer = null; this._w = ctx.drawingBufferWidth; this._h = ctx.drawingBufferHeight; return; }
      if (!GL.compat.has(ctx)) throw new DOMException('the WebGL context is not XR compatible: call makeXRCompatible() or make it with xrCompatible: true', 'InvalidStateError');
      GL.layered.add(ctx);
      // the layer is drawn smaller than the panel (DEV.scale): the checks read it as a 32 by 32 grid an eye, and a
      // software
      // GPU time depends on the pixel count. Lower resolution keeps software rendering responsive
      // while retaining the same measurement grid and reducing snapshot size.
      const s = Math.min(2, Math.max(0.2, Number(o.framebufferScaleFactor) || 1)) * DEV.scale;
      this._w = Math.round(DEV.panel[0] * s) * 2;
      this._h = Math.round(DEV.panel[1] * s);
      this._alpha = o.alpha !== false;
      const gl = ctx;
      const prevFb = gl.getParameter(gl.FRAMEBUFFER_BINDING), prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D), prevRb = gl.getParameter(gl.RENDERBUFFER_BINDING), prevActive = gl.getParameter(gl.ACTIVE_TEXTURE);
      this._tex = raw(gl, 'createTexture');
      raw(gl, 'activeTexture', gl.TEXTURE0);
      raw(gl, 'bindTexture', gl.TEXTURE_2D, this._tex);
      raw(gl, 'texImage2D', gl.TEXTURE_2D, 0, gl.RGBA, this._w, this._h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      raw(gl, 'texParameteri', gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      raw(gl, 'texParameteri', gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      this.framebuffer = raw(gl, 'createFramebuffer');
      raw(gl, 'bindFramebuffer', gl.FRAMEBUFFER, this.framebuffer);
      raw(gl, 'framebufferTexture2D', gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this._tex, 0);
      if (o.depth || o.stencil) {
        this._rb = raw(gl, 'createRenderbuffer');
        raw(gl, 'bindRenderbuffer', gl.RENDERBUFFER, this._rb);
        raw(gl, 'renderbufferStorage', gl.RENDERBUFFER, gl.DEPTH24_STENCIL8 || gl.DEPTH_STENCIL, this._w, this._h);
        raw(gl, 'framebufferRenderbuffer', gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, this._rb);
      }
      raw(gl, 'bindFramebuffer', gl.FRAMEBUFFER, prevFb);
      raw(gl, 'bindTexture', gl.TEXTURE_2D, prevTex);
      raw(gl, 'activeTexture', prevActive);
      raw(gl, 'bindRenderbuffer', gl.RENDERBUFFER, prevRb);
      this._vp = { left: new XRViewport(TOKEN, 0, 0, this._w / 2, this._h), right: new XRViewport(TOKEN, this._w / 2, 0, this._w / 2, this._h), none: new XRViewport(TOKEN, 0, 0, this._w, this._h) };
    }
    get framebufferWidth() { return this._w; }
    get framebufferHeight() { return this._h; }
    getViewport(view) {
      if (!(view instanceof XRView)) throw new TypeError('getViewport needs an XRView');
      if (this.framebuffer === null) return new XRViewport(TOKEN, 0, 0, this._w, this._h);
      return this._vp[view.eye] || this._vp.none;
    }
    static getNativeFramebufferScaleFactor() { return 1; }
    _free() { const gl = this._ctx; if (this.framebuffer) raw(gl, 'deleteFramebuffer', this.framebuffer); if (this._tex) raw(gl, 'deleteTexture', this._tex); if (this._rb) raw(gl, 'deleteRenderbuffer', this._rb); this.framebuffer = null; }
  }

  // the sampler: the layer shrunk to a grid, read back cheaply after each frame
  const GRID = 32;
  // on: every frame is read back (the runner's two-second window); waiting: the keep() calls the next frame answers, so
  // outside the window no frame pays for a read-back nobody asked for (CI-250: on a software GPU a read-back stalls the
  // page for the whole frame)
  const sampler = { on: false, fb: null, rb: null, ctx: null, kept: {}, last: null, series: [], waiting: [] };
  // Run the operation while preserving the drawing state.
  function withState(gl, fn) {
    const s = {
      read: gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), drawFb: gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), scissor: gl.isEnabled(gl.SCISSOR_TEST), discard: gl.isEnabled(gl.RASTERIZER_DISCARD),
      mask: gl.getParameter(gl.COLOR_WRITEMASK), pack: gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING), align: gl.getParameter(gl.PACK_ALIGNMENT), rb: gl.getParameter(gl.RENDERBUFFER_BINDING),
    };
    try {
      if (s.scissor) raw(gl, 'disable', gl.SCISSOR_TEST);
      if (s.discard) raw(gl, 'disable', gl.RASTERIZER_DISCARD);
      raw(gl, 'colorMask', true, true, true, true);
      if (s.pack) raw(gl, 'bindBuffer', gl.PIXEL_PACK_BUFFER, null);
      raw(gl, 'pixelStorei', gl.PACK_ALIGNMENT, 4);
      return fn();
    } finally {
      raw(gl, 'bindFramebuffer', gl.READ_FRAMEBUFFER, s.read);
      raw(gl, 'bindFramebuffer', gl.DRAW_FRAMEBUFFER, s.drawFb);
      if (s.scissor) raw(gl, 'enable', gl.SCISSOR_TEST);
      if (s.discard) raw(gl, 'enable', gl.RASTERIZER_DISCARD);
      raw(gl, 'colorMask', s.mask[0], s.mask[1], s.mask[2], s.mask[3]);
      if (s.pack) raw(gl, 'bindBuffer', gl.PIXEL_PACK_BUFFER, s.pack);
      raw(gl, 'pixelStorei', gl.PACK_ALIGNMENT, s.align);
      raw(gl, 'bindRenderbuffer', gl.RENDERBUFFER, s.rb);
    }
  }
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  // back to the screen's own coding (sRGB): steps the eye tells apart are about even there, where in linear light the
  // dark ones are crowded together (two dark greys a person sees apart can differ by less than 0.002 linear)
  const enc = (L) => (L <= 0.0031308 ? 12.92 * L : 1.055 * Math.pow(L, 1 / 2.4) - 0.055);
  // Collect measurements for the current headset frame.
  function sample(layer) {
    const gl = layer._ctx;
    if (typeof gl.blitFramebuffer !== 'function') return null;
    if (sampler.ctx !== gl) {
      sampler.ctx = gl;
      sampler.rb = raw(gl, 'createRenderbuffer');
      raw(gl, 'bindRenderbuffer', gl.RENDERBUFFER, sampler.rb);
      raw(gl, 'renderbufferStorage', gl.RENDERBUFFER, gl.RGBA8, GRID * 2, GRID);
      sampler.fb = raw(gl, 'createFramebuffer');
      const prev = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      raw(gl, 'bindFramebuffer', gl.FRAMEBUFFER, sampler.fb);
      raw(gl, 'framebufferRenderbuffer', gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, sampler.rb);
      raw(gl, 'bindFramebuffer', gl.FRAMEBUFFER, prev);
    }
    const px = new Uint8Array(GRID * 2 * GRID * 4);
    withState(gl, () => {
      raw(gl, 'bindFramebuffer', gl.READ_FRAMEBUFFER, layer.framebuffer);
      raw(gl, 'bindFramebuffer', gl.DRAW_FRAMEBUFFER, sampler.fb);
      raw(gl, 'blitFramebuffer', 0, 0, layer._w, layer._h, 0, 0, GRID * 2, GRID, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      raw(gl, 'bindFramebuffer', gl.READ_FRAMEBUFFER, sampler.fb);
      raw(gl, 'readPixels', 0, 0, GRID * 2, GRID, gl.RGBA, gl.UNSIGNED_BYTE, px);
    });
    const eyes = {};
    ['left', 'right'].forEach((eye, e) => {
      const lum = new Float32Array(GRID * GRID), seen = new Float32Array(GRID * GRID), alpha = new Float32Array(GRID * GRID);
      let sumL = 0, clear = 0, drawn = 0;
      for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
        const i = (y * GRID * 2 + e * GRID + x) * 4, j = y * GRID + x;
        const L = 0.2126 * lin(px[i]) + 0.7152 * lin(px[i + 1]) + 0.0722 * lin(px[i + 2]);
        lum[j] = L; seen[j] = enc(L); alpha[j] = px[i + 3] / 255;
        sumL += L; clear += 1 - alpha[j];
        if (px[i + 3] > 8 || px[i] + px[i + 1] + px[i + 2] > 8) drawn++;
      }
      eyes[eye] = { lum, seen, alpha, mean: sumL / (GRID * GRID), clear: clear / (GRID * GRID), drawn: drawn / (GRID * GRID) };
    });
    return eyes;
  }
  // Encode the captured frame as a PNG image.
  function snapshotPng(layer) {
    const gl = layer._ctx, w = layer._w, h = layer._h;
    const px = new Uint8Array(w * h * 4);
    withState(gl, () => { raw(gl, 'bindFramebuffer', gl.READ_FRAMEBUFFER, layer.framebuffer); raw(gl, 'readPixels', 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); });
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), img = g.createImageData(w, h);
    // passthrough shows as a checkerboard, so a clear background is plain to see
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = ((h - 1 - y) * w + x) * 4, d = (y * w + x) * 4, a = px[s + 3] / 255, bg = ((x >> 4) + (y >> 4)) & 1 ? 200 : 150;
      img.data[d] = px[s] + bg * (1 - a); img.data[d + 1] = px[s + 1] + bg * (1 - a); img.data[d + 2] = px[s + 2] + bg * (1 - a); img.data[d + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }
  // Reset the presentation layer before drawing.
  function clearLayer(layer) {
    const gl = layer._ctx;
    const s = { fb: gl.getParameter(gl.FRAMEBUFFER_BINDING), color: gl.getParameter(gl.COLOR_CLEAR_VALUE), depth: gl.getParameter(gl.DEPTH_CLEAR_VALUE), stencil: gl.getParameter(gl.STENCIL_CLEAR_VALUE),
      mask: gl.getParameter(gl.COLOR_WRITEMASK), dmask: gl.getParameter(gl.DEPTH_WRITEMASK), smask: gl.getParameter(gl.STENCIL_WRITEMASK), scissor: gl.isEnabled(gl.SCISSOR_TEST) };
    if (gl.READ_FRAMEBUFFER_BINDING) { s.read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); s.drawFb = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING); }
    raw(gl, 'bindFramebuffer', gl.FRAMEBUFFER, layer.framebuffer);
    if (s.scissor) raw(gl, 'disable', gl.SCISSOR_TEST);
    raw(gl, 'colorMask', true, true, true, true); raw(gl, 'depthMask', true); raw(gl, 'stencilMask', 0xFF);
    raw(gl, 'clearColor', 0, 0, 0, 0); raw(gl, 'clearDepth', 1); raw(gl, 'clearStencil', 0);
    raw(gl, 'clear', gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    raw(gl, 'clearColor', s.color[0], s.color[1], s.color[2], s.color[3]); raw(gl, 'clearDepth', s.depth); raw(gl, 'clearStencil', s.stencil);
    raw(gl, 'colorMask', s.mask[0], s.mask[1], s.mask[2], s.mask[3]); raw(gl, 'depthMask', s.dmask); raw(gl, 'stencilMask', s.smask);
    if (s.scissor) raw(gl, 'enable', gl.SCISSOR_TEST);
    if (s.read !== undefined) { raw(gl, 'bindFramebuffer', gl.READ_FRAMEBUFFER, s.read); raw(gl, 'bindFramebuffer', gl.DRAW_FRAMEBUFFER, s.drawFb); } else raw(gl, 'bindFramebuffer', gl.FRAMEBUFFER, s.fb);
  }

  // ---- the frame --------------------------------------------------------------------------------------------------
  class XRFrame {
    constructor(t, session, time) { illegal(t); this.session = session; this.predictedDisplayTime = time; this._active = true; }
    _check() { if (!this._active) throw new DOMException('this XRFrame is not active: use it only inside its callback', 'InvalidStateError'); }
    getViewerPose(refSpace) {
      this._check();
      const s = this.session;
      if (s.visibilityState === 'hidden') return null;
      const base = M.inv(refSpace._world()), head = headWorld();
      const rs = s.renderState;
      const views = [];
      const eyes = s.mode === 'inline' ? [['none', 0]] : [['left', -DEV.ipd / 2], ['right', DEV.ipd / 2]];
      for (const [eye, dx] of eyes) {
        const aspect = s.mode === 'inline' ? (s._inlineAspect || 1) : DEV.panel[0] / DEV.panel[1];
        const fov = s.mode === 'inline' ? (rs.inlineVerticalFieldOfView || Math.PI / 2) : DEV.fovY * DEG;
        views.push(new XRView(TOKEN, eye, M.perspective(fov, aspect, rs.depthNear, rs.depthFar), M.mul(base, M.mul(head, M.translate(dx, 0, 0)))));
      }
      const pose = M.mul(base, head);
      if (s.mode !== 'inline') s._view = pose;   // where the page last drew from, in its own space (the recentre check)
      return new XRViewerPose(TOKEN, pose, views);
    }
    getPose(space, base) {
      this._check();
      const src = space._source;
      if (src && (!src._live || this.session.visibilityState !== 'visible')) return null;
      return new XRPose(TOKEN, M.mul(M.inv(base._world()), space._world()));
    }
    getJointPose(joint, base) {
      this._check();
      if (this.session.visibilityState !== 'visible' || !joint._source || !joint._source._live) return null;
      return new XRJointPose(TOKEN, M.mul(M.inv(base._world()), joint._world()), radius(joint.jointName));
    }
    fillJointRadii(joints, radii) {
      this._check();
      if (radii.length < joints.length) throw new TypeError('radii is too short');
      let all = this.session.visibilityState === 'visible';
      for (let i = 0; i < joints.length; i++) radii[i] = all ? radius(joints[i].jointName) : NaN;
      return all;
    }
    fillPoses(spaces, base, out) {
      this._check();
      if (out.length < spaces.length * 16) throw new TypeError('transforms is too short');
      let all = true;
      for (let i = 0; i < spaces.length; i++) {
        const p = spaces[i] instanceof XRJointSpace ? this.getJointPose(spaces[i], base) : this.getPose(spaces[i], base);
        if (p) out.set(p.transform.matrix, i * 16); else { all = false; out.fill(NaN, i * 16, i * 16 + 16); }
      }
      return all;
    }
    get detectedPlanes() { this._check(); return this.session._enabled.has('plane-detection') ? this.session._planes : undefined; }
    get trackedAnchors() { this._check(); return this.session._enabled.has('anchors') ? this.session._anchors : undefined; }
    getHitTestResults(source) { this._check(); if (!source._on) return []; return hits(source._space, source._ray).map((h) => new XRHitTestResult(TOKEN, this, h.world)); }
    getHitTestResultsForTransientInput() { this._check(); return []; }
    createAnchor(pose, space) { this._check(); return this._anchor(M.mul(space._world(), pose.matrix)); }
    _anchor(world) {
      const s = this.session;
      if (!s._enabled.has('anchors')) return Promise.reject(new DOMException('anchors were not asked for', 'NotSupportedError'));
      const a = new XRAnchor(TOKEN, new Float32Array(world), s._anchors);
      s._anchors.add(a);
      return Promise.resolve(a);
    }
  }

  // ---- the session ------------------------------------------------------------------------------------------------
  class XRRenderState {
    constructor(t, o) { illegal(t); this.depthNear = o.depthNear; this.depthFar = o.depthFar; this.inlineVerticalFieldOfView = o.inlineVerticalFieldOfView; this.baseLayer = o.baseLayer; this.layers = Object.freeze([]); }
  }
  const SESSION_EVENTS = ['end', 'select', 'selectstart', 'selectend', 'squeeze', 'squeezestart', 'squeezeend', 'inputsourceschange', 'visibilitychange', 'frameratechange'];
  class XRSession extends EventTarget {
    constructor(t, mode, enabled) {
      illegal(t);
      super();
      this._mode = mode;
      this._enabled = new Set(enabled);
      this._state = { depthNear: 0.1, depthFar: 1000, inlineVerticalFieldOfView: mode === 'inline' ? Math.PI / 2 : null, baseLayer: null };
      this._pending = null;
      this._rs = new XRRenderState(TOKEN, this._state);
      this._cbs = [];
      this._next = 1;
      this._visibility = 'visible';
      this._rate = DEV.frameRate;
      this._ended = false;
      this._inputs = [];
      this._layer = null;
      this._spaces = [];
      this._planes = new Set(this._enabled.has('plane-detection') ? ROOM.map((p) => new XRPlane(TOKEN, p)) : []);
      this._anchors = new Set();
      const yaw = Math.atan2(2 * (body.head.q[3] * body.head.q[1] + body.head.q[0] * body.head.q[2]), 1 - 2 * (body.head.q[1] * body.head.q[1] + body.head.q[0] * body.head.q[0]));
      this._origin = { p: body.head.p.slice(), q: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] };
      this._viewerSpace = new XRReferenceSpace(TOKEN, 'viewer', headWorld);
      this._stats = [];
      this._count = 0;
      this._start = now();
    }
    get mode() { return this._mode; }
    get visibilityState() { return this._visibility; }
    get frameRate() { return this._mode === 'inline' ? null : this._rate; }
    get supportedFrameRates() { return this._mode === 'inline' || !DEV.frameRates ? null : new Float32Array(DEV.frameRates); }
    get renderState() { return this._rs; }
    get inputSources() { return this._inputs; }
    get enabledFeatures() { return Object.freeze([...this._enabled]); }
    get environmentBlendMode() { return this._mode === 'immersive-ar' ? 'alpha-blend' : 'opaque'; }
    get interactionMode() { return 'world-space'; }
    get isSystemKeyboardSupported() { return true; }
    get domOverlayState() { return null; }
    addEventListener(type, fn, o) { log.listens[type] = (log.listens[type] || 0) + 1; return super.addEventListener(type, fn, o); }
    updateRenderState(init) {
      if (this._ended) throw new DOMException('the session has ended', 'InvalidStateError');
      const o = init || {};
      if (o.layers && o.layers.length) throw new DOMException('WebXR Layers are not in this stand-in: draw with XRWebGLLayer', 'NotSupportedError');
      if (o.baseLayer && o.baseLayer._session !== this) throw new DOMException('that layer belongs to another session', 'InvalidStateError');
      if (this._mode !== 'inline' && o.inlineVerticalFieldOfView !== undefined && o.inlineVerticalFieldOfView !== null) throw new DOMException('inlineVerticalFieldOfView is for inline sessions', 'InvalidStateError');
      this._pending = Object.assign({}, this._pending || this._state, Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)));
    }
    requestReferenceSpace(type) {
      const ok = type === 'viewer' || this._enabled.has(type);
      log.spaces.push({ type, result: ok ? 'ok' : 'refused' });
      if (this._ended) return Promise.reject(new DOMException('the session has ended', 'InvalidStateError'));
      if (!ok) return Promise.reject(new DOMException('reference space "' + type + '" was not asked for, or this headset has none', 'NotSupportedError'));
      if (type === 'viewer') return Promise.resolve(this._viewerSpace);
      const o = this._origin;
      const world = type === 'local' ? () => M.compose(o.p, o.q) : () => M.compose([o.p[0], 0, o.p[2]], o.q);
      const space = new (type === 'bounded-floor' ? XRBoundedReferenceSpace : XRReferenceSpace)(TOKEN, type, world);
      this._spaces.push(space);
      return Promise.resolve(space);
    }
    requestAnimationFrame(cb) { if (this._ended) return 0; const id = this._next++; this._cbs.push({ id, cb }); return id; }
    cancelAnimationFrame(id) { this._cbs = this._cbs.filter((c) => c.id !== id); }
    updateTargetFrameRate(rate) {
      const ok = !!DEV.frameRates && DEV.frameRates.includes(Number(rate)) && this._mode !== 'inline';
      log.rates.push({ rate, ok });
      if (this._ended) return Promise.reject(new DOMException('the session has ended', 'InvalidStateError'));
      if (!ok) return Promise.reject(DEV.frameRates ? new TypeError('the headset has no frame rate ' + rate + ' (it has ' + DEV.frameRates.join(', ') + ')') : new DOMException('this headset sets its own frame rate', 'NotSupportedError'));
      return new Promise((res) => setTimeout(() => { this._rate = Number(rate); this.dispatchEvent(new XRSessionEvent('frameratechange', { session: this })); res(); }, 30));
    }
    requestHitTestSource(opts) {
      if (!this._enabled.has('hit-test')) return Promise.reject(new DOMException('hit-test was not asked for', 'NotSupportedError'));
      if (!opts || !(opts.space instanceof XRSpace)) return Promise.reject(new TypeError('requestHitTestSource needs a space'));
      return Promise.resolve(new XRHitTestSource(TOKEN, opts.space, opts.offsetRay || new XRRay()));
    }
    requestHitTestSourceForTransientInput() { return Promise.reject(new DOMException('transient input hit tests are not in this stand-in', 'NotSupportedError')); }
    end() { if (this._ended) return Promise.reject(new DOMException('the session has already ended', 'InvalidStateError')); return shutdown(this); }
  }
  defineHandlers(XRSession.prototype, SESSION_EVENTS);

  // End the simulated session and release its resources.
  function shutdown(session) {
    session._ended = true;
    session._cbs = [];
    if (active === session) active = null;
    for (const s of session._inputs) s._live = false;
    return new Promise((res) => setTimeout(() => {
      if (session._layer) session._layer._free();
      try { session.dispatchEvent(new XRSessionEvent('end', { session })); } catch (err) { report('end', err); }
      res();
    }, 10));
  }

  // queued work for the next frame: input changes, presses, the system menu
  const queue = [];
  const KINDS_ON = VISION ? ['gaze', 'gaze-hands', 'none'] : ['controllers', 'hands', 'none'];
  // Update the simulated input sources for this frame.
  function setInputs(session, kind, frame) {
    if (!KINDS_ON.includes(kind)) throw new Error('a ' + DEV.name + ' has no input "' + kind + '" (it has ' + KINDS_ON.join(', ') + ')');
    session._kind = kind;
    const removed = session._inputs.splice(0, session._inputs.length);
    for (const s of removed) s._live = false;
    // on the Vision Pro the hands come only with hand-tracking granted, and only for 'gaze-hands'
    const two = VISION ? kind === 'gaze-hands' && session._enabled.has('hand-tracking') : kind !== 'none';
    const added = !two ? [] : ['left', 'right'].map((h) => {
      const s = new XRInputSource(TOKEN, VISION || kind === 'hands' ? 'hand' : 'controller', h);
      for (const sp of [s.gripSpace, s.targetRaySpace]) sp._source = s;
      if (s.hand) for (const j of s.hand.values()) j._source = s;
      return s;
    });
    session._inputs.push(...added);
    if (!added.length && !removed.length) return;
    try { session.dispatchEvent(new XRInputSourcesChangeEvent('inputsourceschange', { session, added, removed })); } catch (err) { report('inputsourceschange', err); }
  }
  // Dispatch an input event to the simulated session.
  function fire(session, frame, type, src) {
    try { session.dispatchEvent(new XRInputSourceEvent(type, { frame, inputSource: src })); } catch (err) { report(type, err); }
  }
  // every session gets its own loop off the browser's own animation frames (taken before the page could change them)
  // A FRAME WAITS FOR THE LAST ONE TO BE DRAWN (CI-379). A real headset hands each frame to its compositor and the next
  // frame waits for it; this stand-in's layer is never shown, so nothing held the page back: on a software GPU the page
  // queued frames faster than they were drawn, and the next read-back (keep(), a snapshot) waited for the whole queue,
  // 14 s after four quiet seconds, 37 s and past the call's deadline under load. So each frame leaves a fence, and the
  // next frame of the active session starts only once the GPU has passed it (WebGL 2; a WebGL 1 layer is not paced).
  function drawnYet(s) {
    const f = s._fence, gl = f && f.gl;
    if (!f) return true;
    let done = true;
    try { done = raw(gl, 'getSyncParameter', f.sync, gl.SYNC_STATUS) === gl.SIGNALED; } catch (err) { done = true; }
    if (done) { try { raw(gl, 'deleteSync', f.sync); } catch (err) { /* lost context */ } s._fence = null; }
    return done;
  }
  // Wait for submitted drawing work to finish.
  function fenceAfter(s) {
    const gl = s._layer && s._layer._ctx;
    if (!gl || typeof gl.fenceSync !== 'function' || s._fence) return;
    try { const sync = raw(gl, 'fenceSync', gl.SYNC_GPU_COMMANDS_COMPLETE, 0); raw(gl, 'flush'); if (sync) { s._fence = { gl, sync }; s._fenced = (s._fenced || 0) + 1; } } catch (err) { /* lost context: unpaced */ }
  }
  // Schedule the next simulated headset frame.
  function loop(s) {
    const step = (time) => {
      if (s._ended) return;
      origRAF(step);
      if (s === active && !drawnYet(s)) { s._waited = (s._waited || 0) + 1; return; }
      frameFor(s, time);
      if (s === active) fenceAfter(s);
    };
    origRAF(step);
  }
  // Build the frame supplied to the application.
  function frameFor(s, time) {
    if (s._pending) {
      const p = s._pending; s._pending = null;
      Object.assign(s._state, p);
      s._rs = new XRRenderState(TOKEN, s._state);
      if (p.baseLayer) s._layer = p.baseLayer;
    }
    if (s._visibility === 'hidden') return;
    if (!s._cbs.length && s !== active) return;
    const frame = new XRFrame(TOKEN, s, time);
    const mine = s === active;
    if (mine && s._layer && s._layer.framebuffer) clearLayer(s._layer);
    // what happened since the last frame: hands arriving, presses, pinches, sticks
    if (mine && !s._started) { s._started = true; setInputs(s, CFG.input, frame); }
    for (let i = 0; mine && i < queue.length;) {
      const q = queue[i];
      if (q.at > s._count) { i++; continue; }
      queue.splice(i, 1);
      try { q.run(s, frame); } catch (err) { report('stand-in', err); }
    }
    const cbs = s._cbs; s._cbs = [];
    frameDraws = { left: 0, right: 0, tris: 0 };
    inFrame = mine;
    const t0 = now();
    for (const c of cbs) { try { c.cb.call(s, time, frame); } catch (err) { report('frame callback', err); } }
    const work = now() - t0;
    inFrame = false;
    frame._active = false;
    s._count++;
    if (!mine) return;
    const st = { n: s._count, t: time, work, left: frameDraws.left, right: frameDraws.right, tris: frameDraws.tris, called: cbs.length > 0 };
    if ((sampler.on || sampler.waiting.length) && s._layer && s._layer.framebuffer) {
      const e = sample(s._layer);
      if (e) {
        st.lum = [e.left.mean, e.right.mean]; st.clear = [e.left.clear, e.right.clear]; st.drawn = [e.left.drawn, e.right.drawn]; sampler.last = e;
        for (const w of sampler.waiting.splice(0)) { sampler.kept[w.name] = e; w.done(true); }
      }
    }
    s._stats.push(st);
    if (s._stats.length > 4000) s._stats.splice(0, 1000);
  }

  // ---- navigator.xr ---------------------------------------------------------------------------------------------
  class XRSystem extends EventTarget {
    constructor(t) { illegal(t); super(); }
    isSessionSupported(mode) {
      const answer = REAL ? MODES.includes(mode) : mode === 'inline';
      log.asked.push({ mode, answer, at: now() });
      if (!['inline', 'immersive-vr', 'immersive-ar'].includes(mode)) return Promise.reject(new TypeError('no session mode "' + mode + '"'));
      return Promise.resolve(answer);
    }
    requestSession(mode, init) {
      const o = init || {};
      const activation = navigator.userActivation ? navigator.userActivation.isActive : null;
      const rec = { mode, required: (o.requiredFeatures || []).map(String), optional: (o.optionalFeatures || []).map(String), activation, at: now(), result: '' };
      log.requests.push(rec);
      const refuse = (name, why) => { rec.result = name + ': ' + why; return Promise.reject(new DOMException(why, name)); };
      if (!['inline', 'immersive-vr', 'immersive-ar'].includes(mode)) { rec.result = 'TypeError'; return Promise.reject(new TypeError('no session mode "' + mode + '"')); }
      const immersive = mode !== 'inline';
      if (immersive && (!REAL || !MODES.includes(mode))) return refuse('NotSupportedError', 'this headset has no ' + mode);
      if (immersive && CFG.requireGesture && activation === false) return refuse('SecurityError', 'an immersive session starts only from a press');
      if (immersive && active) return refuse('InvalidStateError', 'an immersive session is already running');
      if (immersive && CFG.refuse) return refuse('SecurityError', 'the person said no');
      const missing = rec.required.filter((f) => !FEATURES.includes(f));
      if (missing.length) return refuse('NotSupportedError', 'this headset cannot give the required feature' + (missing.length > 1 ? 's ' : ' ') + missing.join(', '));
      const enabled = new Set(immersive ? ['viewer', 'local'] : ['viewer']);
      for (const f of rec.required.concat(rec.optional)) if (FEATURES.includes(f)) enabled.add(f);
      const session = new XRSession(TOKEN, mode, [...enabled]);
      if (immersive) { active = session; last = session; log.sessions++; }
      rec.result = 'ok';
      rec.enabled = [...enabled];
      return new Promise((res) => setTimeout(() => { res(session); loop(session); }, 40));
    }
  }
  defineHandlers(XRSystem.prototype, ['devicechange']);

  // ---- sound: every AudioContext and media element, and how loud they are -----------------------------------------
  const sound = { contexts: [], media: new Set(), taps: new WeakMap() };
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) {
    const connect = AudioNode.prototype.connect, disconnect = AudioNode.prototype.disconnect;
    const tapFor = (ctx) => {
      let t = sound.taps.get(ctx);
      if (!t) {
        const gain = ctx.createGain(), meter = ctx.createAnalyser();
        meter.fftSize = 2048;
        connect.call(gain, ctx.destination); connect.call(gain, meter);
        t = { gain, meter, buf: new Float32Array(2048) };
        sound.taps.set(ctx, t);
      }
      return t;
    };
    AudioNode.prototype.connect = function (dest) {
      if (dest instanceof AudioDestinationNode && sound.taps.has(dest.context)) { connect.apply(this, [tapFor(dest.context).gain].concat([].slice.call(arguments, 1))); return dest; }
      return connect.apply(this, arguments);
    };
    AudioNode.prototype.disconnect = function (dest) {
      if (dest instanceof AudioDestinationNode && sound.taps.has(dest.context)) return disconnect.apply(this, [tapFor(dest.context).gain].concat([].slice.call(arguments, 1)));
      return disconnect.apply(this, arguments);
    };
    const Traced = class AudioContext extends AC {
      constructor(...a) {
        super(...a);
        sound.contexts.push({ ctx: this, at: now(), activation: navigator.userActivation ? navigator.userActivation.isActive : null, panners: 0 });
        tapFor(this);
      }
      createPanner() { const r = super.createPanner(); const rec = sound.contexts.find((c) => c.ctx === this); if (rec) rec.panners++; return r; }
    };
    window.AudioContext = Traced;
    if (window.webkitAudioContext) window.webkitAudioContext = Traced;
    const PN = window.PannerNode;
    if (PN) {
      window.PannerNode = class PannerNode extends PN { constructor(ctx, o) { super(ctx, o); const rec = sound.contexts.find((c) => c.ctx === ctx); if (rec) rec.panners++; } };
    }
  }
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { sound.media.add(this); return play.apply(this, arguments); };
  // Read the current level for the monitored signal.
  function level() {
    const contexts = sound.contexts.map((c) => {
      const t = sound.taps.get(c.ctx);
      let rms = 0;
      if (t && c.ctx.state === 'running') { t.meter.getFloatTimeDomainData(t.buf); let s = 0; for (let i = 0; i < t.buf.length; i++) s += t.buf[i] * t.buf[i]; rms = Math.sqrt(s / t.buf.length); }
      return { state: c.ctx.state, rms, panners: c.panners, madeOnPress: c.activation };
    });
    const media = [...sound.media, ...document.querySelectorAll('audio, video')].filter((m, i, a) => a.indexOf(m) === i)
      .map((m) => ({ playing: !m.paused && !m.ended && m.readyState >= 2, audible: !m.paused && !m.ended && !m.muted && m.volume > 0 && m.readyState >= 2 }));
    const loud = Math.max(0, ...contexts.map((c) => c.rms));
    return { contexts, media, loudest: loud, audible: loud > 1e-4 || media.some((m) => m.audible) };
  }
  // Locate the newest active spatial audio listener.
  function listener() {
    // the newest open context that places sound: a page that leaves and comes back (the kit's own leave check) makes a
    // new one each visit, and the first, closed, never turns again
    const open = sound.contexts.filter((x) => x.ctx.state !== 'closed');
    const c = [...open].reverse().find((x) => x.panners > 0) || [...sound.contexts].reverse().find((x) => x.panners > 0) || open[open.length - 1] || sound.contexts[0];
    if (!c) return null;
    const L = c.ctx.listener;
    const v = (p, k) => (L[p] ? L[p].value : null);
    return { panners: c.panners, position: [v('positionX'), v('positionY'), v('positionZ')], forward: [v('forwardX'), v('forwardY'), v('forwardZ')] };
  }

  // ---- put it in place ------------------------------------------------------------------------------------------
  const GLOBALS = { XRSystem, XRSession, XRFrame, XRSpace, XRReferenceSpace, XRBoundedReferenceSpace, XRView, XRViewport, XRRigidTransform, XRPose, XRViewerPose, XRJointPose,
    XRInputSource, XRHand, XRJointSpace, XRWebGLLayer, XRRenderState, XRSessionEvent, XRInputSourceEvent, XRInputSourcesChangeEvent, XRReferenceSpaceEvent, XRPlane, XRAnchor,
    XRHitTestSource, XRHitTestResult, XRRay };
  const gone = ['XRWebGLBinding', 'XRLayer', 'XRCompositionLayer', 'XRProjectionLayer', 'XRWebGLSubImage', 'XRSubImage'];
  try { delete Navigator.prototype.xr; } catch (err) { /* not there */ }
  for (const k of gone.concat(Object.keys(GLOBALS))) { try { delete window[k]; } catch (err) { /* not there */ } }
  let xr;
  if (HEADSET !== 'none') {
    for (const [k, v] of Object.entries(GLOBALS)) Object.defineProperty(window, k, { value: v, configurable: true, writable: true });
    xr = new XRSystem(TOKEN);
    Object.defineProperty(Navigator.prototype, 'xr', { configurable: true, enumerable: true, get() { return xr; } });
  }

  // ---- what the runner calls ------------------------------------------------------------------------------------
  const later = (s, n, run) => queue.push({ at: (s._count || 0) + n, run });
  const need = () => { if (!active) throw new Error('no immersive session is running'); return active; };
  const hands = (s, hand) => s._inputs.filter((x) => hand === 'both' || x.handedness === hand);
  // Simulate a controller press for the selected input.
  function press(s, src, index, startType, endType, hold) {
    const st = src._g.state[index];
    later(s, 0, (sess, frame) => {
      if (sess._visibility !== 'visible') { log.ignored.push(src._g.names[index]); return; }
      st.pressed = true; st.touched = true; st.value = 1;
      if (src.hand) src._pinch = true;
      if (startType) fire(sess, frame, startType, src);
    });
    later(s, hold, (sess, frame) => {
      const was = st.pressed;
      st.pressed = false; st.value = 0;
      if (src.hand) src._pinch = false;
      if (was && startType) { fire(sess, frame, endType.replace(/end$/, ''), src); fire(sess, frame, endType, src); }
    });
  }
  // a look and a pinch on the Vision Pro: a transient pointer arrives along the gaze for the length of the pinch
  function pinchFor(s, hand, hold) {
    let src = null;
    later(s, 0, (sess, frame) => {
      if (sess._visibility !== 'visible') { log.ignored.push('pinch'); return; }
      src = new XRInputSource(TOKEN, 'transient', hand);
      for (const sp of [src.gripSpace, src.targetRaySpace]) sp._source = src;
      sess._inputs.push(src);
      try { sess.dispatchEvent(new XRInputSourcesChangeEvent('inputsourceschange', { session: sess, added: [src], removed: [] })); } catch (err) { report('inputsourceschange', err); }
      fire(sess, frame, 'selectstart', src);
    });
    later(s, hold, (sess, frame) => {
      if (!src || !src._live) return;
      fire(sess, frame, 'select', src); fire(sess, frame, 'selectend', src);
      const i = sess._inputs.indexOf(src);
      if (i >= 0) sess._inputs.splice(i, 1);
      src._live = false;
      try { sess.dispatchEvent(new XRInputSourcesChangeEvent('inputsourceschange', { session: sess, added: [], removed: [src] })); } catch (err) { report('inputsourceschange', err); }
    });
  }
  window.__vrKit = Object.freeze({
    version: 1,
    headset: DEV.name,
    id: VISION ? 'visionpro' : 'quest3',
    facts: { modes: MODES, features: FEATURES, frameRates: DEV.frameRates, frameRate: DEV.frameRate, panel: DEV.panel, fovY: DEV.fovY, ipd: DEV.ipd, inputs: KINDS_ON, profiles: { controller: DEV.controller.profiles, hand: DEV.hand.profiles } },
    log() { return JSON.parse(JSON.stringify(log)); },
    session() {
      const s = active;
      if (!s) return null;
      return { waited: s._waited || 0, fenced: s._fenced || 0, mode: s.mode, enabled: [...s._enabled], blend: s.environmentBlendMode, visibility: s._visibility, frameRate: s._rate, frames: s._count || 0, inputs: s._inputs.map((x) => x.handedness + ' ' + (x._kind === 'transient' ? 'pinch' : x.hand ? 'hand' : 'controller')),
        layer: s._layer ? { width: s._layer._w, height: s._layer._h, framebuffer: !!s._layer.framebuffer } : null, waiting: s._cbs.length, spaces: s._spaces.map((x) => x._type) };
    },
    ended() { return log.sessions > 0 && !active; },
    // where the page last drew the head from, in the space it drew with: { p: [x, y, z], yaw } (degrees, 0 ahead),
    // or null
    view() { const v = active && active._view; return v ? { p: [v[12], v[13], v[14]], yaw: Math.atan2(v[8], v[10]) * 180 / Math.PI } : null; },
    frames() { return active ? active._count : 0; },
    stats(from) { const s = active || last; if (!s) return []; return s._stats.filter((x) => x.n > (from || 0)).map((x) => Object.assign({}, x)); },
    outside() { return outside; },
    sampling(on) { sampler.on = !!on; return sampler.on; },
    // keeps the picture of the next frame drawn (read back for it alone); false when no frame comes within 3 seconds
    keep(name) {
      if (!active) return Promise.resolve(false);
      return new Promise((res) => {
        const w = { name, done: res };
        sampler.waiting.push(w);
        setTimeout(() => { const i = sampler.waiting.indexOf(w); if (i >= 0) { sampler.waiting.splice(i, 1); res(false); } }, 3000);
      });
    },
    // how far two kept pictures differ (0 to 1), and how much of the first's detail sat still in the second
    diff(a, b) {
      const A = sampler.kept[a], B = sampler.kept[b];
      if (!A || !B) return null;
      const out = {};
      for (const eye of ['left', 'right']) {
        let d = 0, detail = 0, still = 0, map = '';
        const n = GRID * GRID;
        for (let i = 0; i < n; i++) {
          d += (Math.abs(A[eye].lum[i] - B[eye].lum[i]) + Math.abs(A[eye].alpha[i] - B[eye].alpha[i])) / 2;
          const x = i % GRID, y = (i / GRID) | 0;
          if (x === 0 || y === 0 || x === GRID - 1 || y === GRID - 1) { map += '.'; continue; }
          const c = A[eye].lum[i], nb = (A[eye].lum[i - 1] + A[eye].lum[i + 1] + A[eye].lum[i - GRID] + A[eye].lum[i + GRID]) / 4;
          // a cell near black in both pictures (under 4%, about 10 of 255) cannot show whether it moved: left out
          if (Math.abs(c - nb) > 0.03 && A[eye].alpha[i] > 0.1 && Math.max(A[eye].seen[i], B[eye].seen[i]) >= 0.04) {
            detail++;
            // the same as a person would see it: within one step of 255, compared as the screen codes it
            const sat = Math.abs(A[eye].seen[i] - B[eye].seen[i]) < 0.004 && Math.abs(A[eye].alpha[i] - B[eye].alpha[i]) < 0.01;
            if (sat) still++;
            map += sat ? 's' : 'm';
          } else map += '.';
        }
        // map: one letter a cell, s for detail that sat still, m for detail that moved, a dot for no detail
        out[eye] = { diff: d / n, detail, still: detail ? still / detail : 0, drawn: A[eye].drawn, clear: A[eye].clear, map };
      }
      return out;
    },
    // how much of one kept picture one eye shows and the other does not: each cell of the left eye is matched against
    // the right eye's row slid up to SLIDE cells either way (near things sit apart between the eyes), and the cells
    // no slide matches within a fifth of the screen's light count; EDGE cells at each side are left out, where each eye
    // sees past the other's edge. map: x for such a cell, a dot for the rest
    eyesAgree(name) {
      const K = sampler.kept[name];
      if (!K) return null;
      const SLIDE = 6, EDGE = 2, L = K.left, R = K.right;
      // an eye that drew nothing but its clear colour is both-eyes's fault, not this one's
      const spread = (E) => { let lo = 1, hi = 0; for (const v of E.seen) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; };
      if (spread(L) < 0.01 || spread(R) < 0.01) return { blank: true };
      const off = (a, b) => Math.max(Math.abs(L.seen[a] - R.seen[b]), Math.abs(L.alpha[a] - R.alpha[b]));
      let n = 0, apart = 0, map = '';
      for (let y = 1; y < GRID - 1; y++) for (let x = 0; x < GRID; x++) {
        if (x < EDGE || x >= GRID - EDGE) { map += '.'; continue; }
        const i = y * GRID + x;
        let best = 1, back = 1;
        for (let d = -SLIDE; d <= SLIDE; d++) {
          if (x + d < 0 || x + d >= GRID) continue;
          best = Math.min(best, off(i, i + d));
          // and the right eye against the left, so a thing in the right eye alone counts as well
          back = Math.min(back, off(i + d, i));
        }
        n++;
        const out = Math.max(best, back) > 0.2;
        if (out) apart++;
        map += out ? 'x' : '.';
      }
      return { share: n ? apart / n : 0, cells: apart, map };
    },
    snapshot() { return active && active._layer && active._layer.framebuffer ? snapshotPng(active._layer) : null; },
    head(p) {
      const h = body.head;
      if (p.x !== undefined || p.y !== undefined || p.z !== undefined) h.p = [p.x !== undefined ? p.x : h.p[0], p.y !== undefined ? p.y : h.p[1], p.z !== undefined ? p.z : h.p[2]];
      if (p.yaw !== undefined || p.pitch !== undefined || p.roll !== undefined) h.q = M.euler(p.yaw || 0, p.pitch || 0, p.roll || 0);
      return { p: h.p.slice(), q: h.q.slice() };
    },
    input(kind) { const s = need(); later(s, 0, (sess, frame) => setInputs(sess, kind, frame)); return kind; },
    press(hand, button, hold) {
      const s = need(); const h = hold || 3;
      if (VISION) { if (button === 'pinch') for (const hd of hand === 'both' ? ['left', 'right'] : [hand]) pinchFor(s, hd, h); return true; }
      for (const src of hands(s, hand)) {
        const i = src._g.names.indexOf(button === 'pinch' ? 'pinch' : button);
        if (i < 0) continue;
        const ev = button === 'trigger' || button === 'pinch' ? ['selectstart', 'selectend'] : button === 'squeeze' ? ['squeezestart', 'squeezeend'] : [null, null];
        press(s, src, i, ev[0], ev[1], h);
      }
      return true;
    },
    // hold a button down (on) or let it go (off), as press() does over a set number of frames: a grab that lasts while
    // the hands move. On a Quest 'squeeze' and 'trigger' are a controller's, 'pinch' a hand's; a hand given
    // 'squeeze' or
    // 'trigger' pinches, as a hand has no other. Returns how many inputs took it
    hold(hand, button, on) {
      const s = need(); let n = 0;
      if (VISION) return 0;
      for (const src of hands(s, hand)) {
        const name = src.hand ? 'pinch' : button === 'pinch' ? 'trigger' : button;
        const i = src._g.names.indexOf(name);
        if (i < 0) continue;
        const st = src._g.state[i], ev = name === 'squeeze' ? ['squeezestart', 'squeezeend'] : ['selectstart', 'selectend'];
        n++;
        later(s, 0, (sess, frame) => {
          if (on) {
            if (sess._visibility !== 'visible' || st.pressed) return;
            st.pressed = true; st.touched = true; st.value = 1; if (src.hand) src._pinch = true;
            fire(sess, frame, ev[0], src);
          } else {
            if (!st.pressed) return;
            st.pressed = false; st.value = 0; if (src.hand) src._pinch = false;
            fire(sess, frame, ev[1].replace(/end$/, ''), src); fire(sess, frame, ev[1], src);
          }
        });
      }
      return n;
    },
    // the table's top raised or lowered to y metres (it stands at 0.74, 0.7 m ahead): plane detection reports it
    // changed,
    // and hit tests strike it there. Returns the height
    table(y) {
      const t = ROOM.find((p) => p.label === 'table');
      if (!t) return null;
      t.world = M.translate(0, y, -0.7);
      if (active) for (const pl of active._planes || []) if (pl._p === t) pl.lastChangedTime = now();
      return y;
    },
    stick(hand, x, y, frames) {
      const s = need();
      for (const src of hands(s, hand)) {
        if (src.hand || !src._g) continue;
        later(s, 0, (sess) => { if (sess._visibility !== 'visible') { log.ignored.push('thumbstick'); return; } src._g.axes[2] = x; src._g.axes[3] = y; src._g.state[3].touched = true; });
        later(s, frames || 20, () => { src._g.axes[2] = 0; src._g.axes[3] = 0; src._g.state[3].touched = false; });
      }
      return true;
    },
    visibility(state) {
      const s = need();
      if (!['visible', 'visible-blurred', 'hidden'].includes(state)) throw new Error('no visibility ' + state);
      setTimeout(() => { if (s._visibility === state) return; s._visibility = state; try { s.dispatchEvent(new XRSessionEvent('visibilitychange', { session: s })); } catch (err) { report('visibilitychange', err); } }, 0);
      return state;
    },
    // move every hand (and its controller) by dx, dy, dz metres from where it rests, the head still; reach(0, 0, 0)
    // puts them back. What the page draws at the hands moves with them, and nothing else should
    reach(dx, dy, dz) {
      const s = need();
      for (const src of s._inputs) { if (src._kind === 'transient') continue; const r = handRest(src.handedness); src._rest = { p: [r.p[0] + (dx || 0), r.p[1] + (dy || 0), r.p[2] + (dz || 0)], q: r.q }; }
      return s._inputs.length;
    },
    recenter() {
      const s = need();
      const q = body.head.q, yaw = Math.atan2(2 * (q[3] * q[1] + q[0] * q[2]), 1 - 2 * (q[1] * q[1] + q[0] * q[0]));
      s._origin.p = body.head.p.slice(); s._origin.q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
      for (const sp of s._spaces) { try { sp.dispatchEvent(new XRReferenceSpaceEvent('reset', { referenceSpace: sp })); } catch (err) { report('reset', err); } }
      return s._spaces.length;
    },
    end() { const s = need(); shutdown(s); return true; },
    // the GL objects the page still holds on the contexts that drew a headset layer (every context's, before any did);
    // the runner collects garbage first, so what the page let go of is not counted
    gl() {
      const sum = KINDS();
      for (const [ctx, held] of GL.held) {
        if (GL.layered.size && !GL.layered.has(ctx)) continue;
        for (const e of held) { if (e.ref.deref()) sum[e.kind]++; else held.delete(e); }
      }
      return sum;
    },
    sound() { return level(); },
    listener,
  });
})();
