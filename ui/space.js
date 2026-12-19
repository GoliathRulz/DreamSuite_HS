// space.js - THE LOGIC MAP AS OUTER SPACE. three.js 0.187 from ui/vendor/three/.
//
//   const map = await cosmos(canvas, { nodes, links, colors, reduced, onPick, onHer })
//   map.update(nodes, links) new states (a live run): planets keep their places
//   map.select(id) flies to a planet (or back out with none)
//   map.home back out to the whole system
//   map.enterVR an immersive session when the headset offers one (see xrSupported)
//   map.dispose
//
// The run is the star in the middle; every suite is a planet whose glow and ring wear its state's colour (the legend,
//   the table and the details beside it still name each state, so colour is never the only cue). A feed is a lit space
//   lane with ships flying along it towards the suite that feeds on the other; shared files are faint lanes with slow
//   freighters. Comets, an asteroid belt, a nebula and three layers of stars fill the sky. Drag turns, the wheel zooms,
//   a click flies to a planet, a double click or Escape flies back out. In VR the system floats in front of you: point
//   and pull the trigger to pick a planet, squeeze and twist to turn the whole system; the keyboard and mouse on your
//   desk work too, and Passthrough hides the sky so the room (and the desk) shows around it. Samantha stands
//   beside it in the headset (sam3d.js): onHer says when she is there, when someone points at her and when she leaves.
//   Reduced motion stops every ship, comet and spin. The map is made here from code; only her shape and pictures are
//   files, the app's own.
// Flow: app.js lmDraw calls cosmos with the run's nodes and links; it lays them out, draws the sky, and calls onPick
//   when a planet is touched (by mouse or by a VR controller).
// Works with: ui/app-studio.js (lmDraw, lm-vr, lm-full), ui/sam3d.js (Samantha in the headset), ui/vendor/three/.
import * as THREE from './vendor/three/three.module.js';

const R = 14; // the system's rough radius
const TAIL_SIZE = 0.5; // a comet tail point's size at the map's full scale
const HER = Symbol('samantha'); // what a pointer found when it found her, never a suite's id

// A small seeded random source, so the sky and every planet look the same each time.
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}
// A whole number from a word, so a suite always gets the same planet.
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Places planets in 3D by their links, keeping earlier places steady (a fixed spiral start, then a short force pass).
function layout(prev, nodes, links) {
  const ids = nodes.map((n) => n.id).sort();
  const p = new Map();
  ids.forEach((id, i) => {
    if (prev.has(id)) {
      p.set(id, prev.get(id).clone());
      return;
    }
    const y = 1 - (2 * (i + 0.5)) / Math.max(1, ids.length),
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    p.set(id, new THREE.Vector3(Math.cos(a) * r * R, y * R * 0.35, Math.sin(a) * r * R));
  });
  const steps = prev.size ? 40 : 240,
    d = new THREE.Vector3();
  const f = new Map(ids.map((id) => [id, new THREE.Vector3()]));
  for (let k = 0; k < steps; k++) {
    for (const v of f.values()) v.set(0, 0, 0);
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        d.subVectors(p.get(ids[i]), p.get(ids[j]));
        const l2 = d.lengthSq() + 0.01;
        if (l2 > 140) continue;
        d.normalize().multiplyScalar(6 / l2);
        f.get(ids[i]).add(d);
        f.get(ids[j]).sub(d);
      }
    for (const l of links) {
      const a = p.get(l.from),
        b = p.get(l.to);
      if (!a || !b) continue;
      d.subVectors(b, a);
      const len = d.length() + 0.01,
        want = l.kind === 'feeds' ? 3.2 : 4.6;
      d.multiplyScalar(((len - want) * (l.kind === 'feeds' ? 0.05 : 0.025 * (l.weight || 0.3))) / len);
      f.get(l.from).add(d);
      f.get(l.to).sub(d);
    }
    for (const id of ids) {
      const q = p.get(id),
        v = f.get(id);
      // keep clear of the star in the middle, and flatter than tall, like a solar system
      const r0 = q.length();
      if (r0 < 3.2) v.addScaledVector(q, ((3.2 - r0) * 0.08) / Math.max(r0, 0.1));
      v.addScaledVector(q, -0.003);
      v.y -= q.y * 0.02;
      v.clampLength(0, 0.3);
      q.add(v);
    }
  }
  return p;
}

// A soft round dot, for stars, glows and engine flames.
function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'),
    gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.15)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The nebula painted inside a huge sphere: purple, teal and rose clouds over deep blue.
function nebulaTexture() {
  const W = 2048,
    H = 1024,
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d'),
    r = rng(7);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#020107');
  bg.addColorStop(0.5, '#07041a');
  bg.addColorStop(1, '#020107');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const hues = [
    [150, 60, 255],
    [30, 200, 230],
    [255, 70, 170],
    [110, 50, 230],
    [255, 140, 90],
    [60, 120, 255],
  ];
  // Paints one soft cloud, twice across the seam so the sphere shows no join.
  const blob = (x, y, rad, rgb, a) => {
    for (const dx of [0, -W, W]) {
      const gr = g.createRadialGradient(x + dx, y, 0, x + dx, y, rad);
      gr.addColorStop(0, `rgba(${rgb},${a})`);
      gr.addColorStop(0.5, `rgba(${rgb},${a * 0.35})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x + dx - rad, y - rad, rad * 2, rad * 2);
    }
  };
  g.globalCompositeOperation = 'lighter';
  // two bright nebula clouds made of many puffs, plus a faint band like a galaxy's plane
  [
    [W * 0.22, H * 0.42, 0],
    [W * 0.68, H * 0.58, 2],
    [W * 0.9, H * 0.36, 4],
  ].forEach(([cx, cy, h0]) => {
    for (let i = 0; i < 90; i++) {
      const a = r() * Math.PI * 2,
        d = Math.pow(r(), 1.6) * 330;
      blob(
        cx + Math.cos(a) * d * 1.6,
        cy + Math.sin(a) * d * 0.7,
        30 + r() * 150,
        hues[(h0 + Math.floor(r() * 2)) % hues.length].join(','),
        0.05 + r() * 0.09,
      );
    }
  });
  for (let i = 0; i < 140; i++)
    blob(
      r() * W,
      H * 0.5 + (r() - 0.5) * H * 0.22,
      40 + r() * 120,
      hues[Math.floor(r() * hues.length)].join(','),
      0.025 + r() * 0.03,
    );
  // dark dust lanes across the clouds
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 50; i++) {
    const x = r() * W,
      y = H * (0.35 + r() * 0.3),
      rad = 20 + r() * 90;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(2,1,8,0.5)');
    gr.addColorStop(1, 'rgba(2,1,8,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 2600; i++) {
    const a = r();
    g.fillStyle = `rgba(255,255,255,${a * a * 0.85})`;
    const z = a > 0.985 ? 2 : 1;
    g.fillRect(r() * W, r() * H, z, z);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The star's churning surface: hot granules over gold.
function sunTexture() {
  const W = 512,
    H = 256,
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d'),
    r = rng(11);
  g.fillStyle = '#ffb347';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 1400; i++) {
    const x = r() * W,
      y = r() * H,
      rad = 3 + r() * 14,
      gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const hot = r() > 0.5;
    gr.addColorStop(0, hot ? 'rgba(255,248,210,0.55)' : 'rgba(200,80,20,0.45)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// One planet's surface: gas bands, rock or ice, picked by its name so it never changes.
function planetTexture(id) {
  const r = rng(hash(id)),
    W = 256,
    H = 128,
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d'),
    kind = Math.floor(r() * 3),
    hue = Math.floor(r() * 360);
  const col = (l, s = 45, a = 1) => `hsla(${(hue + (r() - 0.5) * 40 + 360) % 360},${s}%,${l}%,${a})`;
  if (kind === 0) {
    // gas giant: soft bands and a storm
    for (let y = 0; y < H; y += 2 + Math.floor(r() * 6)) {
      g.fillStyle = col(35 + r() * 35, 50);
      g.fillRect(0, y, W, 2 + r() * 8);
    }
    g.fillStyle = col(70, 60, 0.7);
    g.beginPath();
    g.ellipse(W * r(), H * (0.3 + r() * 0.4), 14, 7, 0, 0, Math.PI * 2);
    g.fill();
  } else if (kind === 1) {
    // rocky: patches and craters
    g.fillStyle = col(30, 25);
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = col(20 + r() * 40, 20, 0.6);
      g.beginPath();
      g.arc(r() * W, r() * H, 2 + r() * 14, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    // ice: pale with blue cracks and white caps
    g.fillStyle = `hsl(${190 + r() * 30},40%,75%)`;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(40,90,160,0.5)';
    for (let i = 0; i < 24; i++) {
      g.beginPath();
      g.moveTo(r() * W, r() * H);
      g.lineTo(r() * W, r() * H);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(0, 0, W, 10);
    g.fillRect(0, H - 10, W, 10);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// A text label that always faces you.
function label(text) {
  const c = document.createElement('canvas'),
    ctx = c.getContext('2d'),
    font = '600 30px system-ui, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 20;
  c.width = w;
  c.height = 44;
  ctx.font = font;
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(4,3,16,0.9)';
  ctx.fillStyle = '#f1ecff';
  ctx.strokeText(text, 10, 32);
  ctx.fillText(text, 10, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(w / 80, 0.55, 1);
  s.center.set(0.5, -0.9);
  return s;
}

// A little starship: a hull, two wings and a glowing engine.
function shipModel(dot, color) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xd8dcf0, metalness: 0.85, roughness: 0.3 });
  const hull = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 8), metal);
  hull.rotation.x = Math.PI / 2;
  g.add(hull);
  const wing = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.012, 0.08),
    new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.4 }),
  );
  wing.position.z = -0.05;
  g.add(wing);
  const flame = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: dot,
      color: 0x9fd8ff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  flame.scale.set(0.22, 0.22, 1);
  flame.position.z = -0.16;
  g.add(flame);
  g.userData.flame = flame;
  return g;
}

// Orbital relay with docking lights, pressurized hub, solar panels and a service shuttle.
function relay(dot) {
  const hub = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xc6d9ff, metalness: 0.48, roughness: 0.35 });
  const light = new THREE.MeshBasicMaterial({ color: 0x71faff });
  const panel = new THREE.MeshStandardMaterial({ color: 0x384799, emissive: 0x17154a });
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.058, 8, 48), metal);
  wheel.rotation.x = 1.18;
  hub.add(wheel);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.012, 6, 48), light);
  halo.rotation.x = 1.18;
  halo.position.y = 0.045;
  hub.add(halo);
  hub.add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.135, 0.44, 12), metal));
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.032, 0.25), panel);
    wing.position.x = 0.57 * side;
    hub.add(wing);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.038, 0.036), metal);
    beam.position.x = 0.37 * side;
    hub.add(beam);
    for (const offset of [-0.13, 0, 0.13]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.04, 0.258), light);
      strip.position.x = wing.position.x + offset;
      hub.add(strip);
    }
  }
  const dock = shipModel(dot, 0xffd795);
  dock.scale.setScalar(1.45);
  dock.position.set(0.23, 0.19, 0.27);
  hub.add(dock);
  hub.userData.dock = dock;
  return hub;
}

// Frees a three.js object's geometry, materials and textures.
function disposeTree(o) {
  o.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
    const ms = c.material ? (Array.isArray(c.material) ? c.material : [c.material]) : [];
    for (const m of ms) {
      if (m.map) m.map.dispose();
      m.dispose();
    }
  });
}

// True when this window can open an immersive VR session (a headset the browser can reach).
export async function xrSupported() {
  try {
    return !!(navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr')));
  } catch {
    return false;
  }
}

// Whether this window can open passthrough (WebXR immersive-ar: the headset's cameras show the room, so the desk,
// keyboard and mouse stay in sight; Meta documents it for the Quest browser as WebXR mixed reality).
export async function passthroughSupported() {
  try {
    return !!(navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar')));
  } catch {
    return false;
  }
}

// Draws the logic map as a living solar system, with planets the user can fly to and pick.
export async function cosmos(
  canvas,
  { nodes = [], links = [], colors = {}, reduced = false, onPick = () => {}, onHer = () => {} } = {},
) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); // throws with no WebGL: the caller shows the flat map
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 2, 0.05, 3000);
  const dot = dotTexture();
  const rand = rng(42);

  // THE SKY: nebula, three layers of stars, a far galaxy.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1400, 48, 24),
    new THREE.MeshBasicMaterial({ map: nebulaTexture(), side: THREE.BackSide, depthWrite: false }),
  );
  scene.add(sky);
  const stars = [];
  [
    [5000, 600, 1.6],
    [1600, 420, 2.6],
    [260, 300, 4.2],
  ].forEach(([n, rad, size]) => {
    const pos = new Float32Array(n * 3),
      col = new Float32Array(n * 3),
      tint = [
        [1, 1, 1],
        [0.7, 0.8, 1],
        [1, 0.85, 0.65],
        [0.85, 0.75, 1],
      ];
    for (let i = 0; i < n; i++) {
      const u = rand() * 2 - 1,
        a = rand() * Math.PI * 2,
        s = Math.sqrt(1 - u * u),
        rr = rad * (0.8 + rand() * 0.4);
      pos.set([Math.cos(a) * s * rr, u * rr, Math.sin(a) * s * rr], i * 3);
      const t = tint[Math.floor(rand() * tint.length)],
        b = 0.55 + rand() * 0.45;
      col.set([t[0] * b, t[1] * b, t[2] * b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const p = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        size,
        map: dot,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      }),
    );
    scene.add(p);
    stars.push(p);
  });
  const galaxy = (() => {
    const n = 4000,
      pos = new Float32Array(n * 3),
      col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const arm = i % 3,
        t = rand(),
        a = t * 7 + arm * 2.094,
        rr = t * 60 + rand() * 6;
      pos.set(
        [Math.cos(a) * rr + (rand() - 0.5) * 5, (rand() - 0.5) * 3, Math.sin(a) * rr + (rand() - 0.5) * 5],
        i * 3,
      );
      const w = 1 - t;
      col.set([0.6 + w * 0.4, 0.5 + w * 0.3, 0.9], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const p = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        size: 1.8,
        map: dot,
        vertexColors: true,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    p.position.set(-260, 120, -380);
    p.rotation.set(0.9, 0.2, 0.4);
    scene.add(p);
    return p;
  })();

  // THE SYSTEM: everything that moves with the map (scaled and placed in front of you in VR).
  const world = new THREE.Group();
  scene.add(world);
  scene.add(new THREE.AmbientLight(0x7b72c8, 0.9));
  scene.add(new THREE.HemisphereLight(0x8fb4ff, 0x2a1450, 0.6));
  const sunLight = new THREE.PointLight(0xfff1d6, 90, 0, 1.1);
  world.add(sunLight);
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 48, 32),
    new THREE.MeshBasicMaterial({ map: sunTexture(), color: 0xffffff }),
  );
  world.add(sun);
  const corona = [2.4, 5, 12].map((s, i) => {
    const c = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: dot,
        color: [0xffd38a, 0xff9f5a, 0x8a6cff][i],
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: [1, 0.55, 0.3][i],
        depthWrite: false,
      }),
    );
    c.scale.set(s * 2, s * 2, 1);
    world.add(c);
    return c;
  });
  // the asteroid belt between the star and the planets
  const rock = new THREE.IcosahedronGeometry(0.035, 0);
  const belt = new THREE.InstancedMesh(
    rock,
    new THREE.MeshStandardMaterial({ color: 0x5d544c, roughness: 1, flatShading: true }),
    520,
  );
  {
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      v = new THREE.Vector3(),
      s = new THREE.Vector3();
    for (let i = 0; i < 520; i++) {
      const a = rand() * Math.PI * 2,
        rr = 2.2 + rand() * 0.9;
      v.set(Math.cos(a) * rr, (rand() - 0.5) * 0.25, Math.sin(a) * rr);
      e.set(rand() * 3, rand() * 3, rand() * 3);
      q.setFromEuler(e);
      const k = 0.4 + rand() * 1.4;
      s.set(k, k * (0.6 + rand() * 0.6), k);
      belt.setMatrixAt(i, m.compose(v, q, s));
    }
  }
  world.add(belt);

  // COMETS on long loops round the system, each with a fading tail that points away from the star.
  const TAIL = 150;
  const comets = [0, 1, 2, 3].map((i) => {
    const head = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: dot,
        color: [0xbfe9ff, 0xffd9f2, 0xd8ffe6, 0xfff0c2][i],
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    );
    head.scale.set(1.1, 1.1, 1);
    const tp = new Float32Array(TAIL * 3),
      g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(tp, 3));
    const al = new Float32Array(TAIL);
    for (let k = 0; k < TAIL; k++) al[k] = 1 - k / TAIL;
    const tail = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        size: TAIL_SIZE,
        map: dot,
        color: head.material.color,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    world.add(head, tail);
    return {
      head,
      tail,
      a: 18 + i * 5,
      b: 11 + i * 3,
      tilt: (i - 1.5) * 0.35,
      speed: 0.0009 + i * 0.00025,
      phase: i * 1.7,
    };
  });

  // PLANETS, lanes and ships for the run's suites.
  let pos = new Map(),
    planets = new Map(),
    lanes = [],
    ships = [],
    pickId = null,
    ring = null;
  const sys = new THREE.Group();
  world.add(sys);
  const station = relay(dot);
  world.add(station);
  const ringGeo = new THREE.TorusGeometry(1, 0.02, 8, 80);

  // Rebuilds the planets, lanes and ships for new nodes and links.
  function build(ns, ls) {
    for (const c of [...sys.children]) {
      sys.remove(c);
      disposeTree(c);
    }
    planets = new Map();
    lanes = [];
    ships = [];
    pos = layout(pos, ns, ls);
    const degree = new Map();
    for (const l of ls) {
      degree.set(l.from, (degree.get(l.from) || 0) + 1);
      degree.set(l.to, (degree.get(l.to) || 0) + 1);
    }
    for (const n of ns) {
      const r = rng(hash(n.id)),
        size = 0.55 + Math.min(0.6, (degree.get(n.id) || 0) * 0.08),
        state = colors[n.state] || colors.idle || '#888';
      const g = new THREE.Group();
      g.position.copy(pos.get(n.id));
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(size, 40, 24),
        new THREE.MeshStandardMaterial({ map: planetTexture(n.id), roughness: 0.85, metalness: 0.05 }),
      );
      body.rotation.z = (r() - 0.5) * 0.6;
      g.add(body);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: dot,
          color: new THREE.Color(state),
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: n.state === 'idle' ? 0.3 : 0.95,
          depthWrite: false,
        }),
      );
      glow.scale.set(size * 5, size * 5, 1);
      g.add(glow);
      // a state ring tilted like a planet's rings, for every suite in the run
      if (n.state !== 'idle') {
        const sr = new THREE.Mesh(
          ringGeo,
          new THREE.MeshBasicMaterial({ color: new THREE.Color(state), transparent: true, opacity: 0.85 }),
        );
        sr.scale.setScalar(size * 1.7);
        sr.rotation.x = Math.PI / 2 + (r() - 0.5) * 0.8;
        g.add(sr);
        g.userData.stateRing = sr;
      }
      // a moon or two for the busiest suites
      const moons = [];
      for (let k = 0; k < Math.min(2, Math.floor((degree.get(n.id) || 0) / 3)); k++) {
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(size * 0.22, 16, 10),
          new THREE.MeshStandardMaterial({ color: 0xb9b2c9, roughness: 1 }),
        );
        g.add(m);
        moons.push({ m, d: size * (2.2 + k * 0.7), s: 0.01 + r() * 0.01, a: r() * 6 });
      }
      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(size * 1.6, 0.6), 12, 8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.userData.id = n.id;
      g.add(hit);
      const lb = label(n.id);
      lb.position.y = size * 1.05;
      g.add(lb);
      g.userData = Object.assign(g.userData, {
        id: n.id,
        state: n.state,
        body,
        glow,
        hit,
        moons,
        size,
        spin: 0.002 + r() * 0.006,
      });
      sys.add(g);
      planets.set(n.id, g);
    }
    const up = new THREE.Vector3(0, 1, 0);
    for (const l of ls) {
      const a = pos.get(l.from),
        b = pos.get(l.to);
      if (!a || !b || !planets.has(l.from) || !planets.has(l.to)) continue;
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.addScaledVector(up, 0.6 + a.distanceTo(b) * 0.12);
      const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
      const feed = l.kind === 'feeds';
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(curve.getPoints(40)),
        new THREE.LineBasicMaterial({
          color: feed ? 0x9fc7ff : 0x8f86c8,
          transparent: true,
          opacity: feed ? 0.55 : 0.18,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      sys.add(line);
      lanes.push({ line, from: l.from, to: l.to, feed });
      const n = feed && planets.get(l.to).userData.state === 'running' ? 1 : 0;
      for (let k = 0; k < n && ships.length < 80; k++) {
        const s = shipModel(dot, feed ? 0x6fb6ff : 0xb59cff);
        s.scale.setScalar(feed ? 1 : 0.8);
        sys.add(s);
        ships.push({ s, curve, t: rand(), v: (feed ? 0.0022 : 0.0011) * (0.7 + rand() * 0.6) });
      }
    }
    for (const planet of planets.values()) {
      if (planet.userData.state !== 'running' || ships.length >= 80) continue;
      const radius = planet.userData.size;
      const point = (x, y, z) => planet.position.clone().add(new THREE.Vector3(x, y, z).multiplyScalar(radius));
      const curve = new THREE.CatmullRomCurve3([
        point(-1.3, 0.2, 0),
        point(-0.4, 0.7, 1.5),
        point(1.25, 1, 1.1),
        point(1.65, 0.94, -0.55),
      ]);
      const s = shipModel(dot, 0x89fff7);
      s.scale.setScalar(1.6 * radius);
      s.position.copy(curve.getPointAt(0.55));
      sys.add(s);
      ships.push({ s, curve, t: 0.55, v: 0.003 });
    }
    select(pickId, true);
  }

  // CAMERA: an orbit round a target that glides to a picked planet and back.
  const target = new THREE.Vector3(),
    aim = new THREE.Vector3();
  let yaw = 0.6,
    pitch = 0.42,
    dist = 30,
    want = 30,
    homeDist = 30,
    touched = reduced,
    drag = null,
    t = 0,
    alive = true;
  // Highlights a planet with a white ring and flies the camera to it, or back out with none.
  function select(id, quiet) {
    pickId = id && planets.has(id) ? id : null;
    if (ring) {
      ring.parent && ring.parent.remove(ring);
      ring.material.dispose();
      ring = null;
    }
    station.visible = !!pickId;
    if (!pickId) {
      if (!quiet) {
        aim.set(0, 0, 0);
        want = homeDist;
      }
      return;
    }
    const p = planets.get(pickId);
    station.position.copy(p.position).add(new THREE.Vector3(1.65, 0.94, -0.55).multiplyScalar(p.userData.size));
    station.scale.setScalar(p.userData.size * 0.88);
    station.userData.dock.visible = p.userData.state !== 'running';
    ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
    ring.scale.setScalar(p.userData.size * 2.3);
    p.add(ring);
    if (!quiet) {
      aim.copy(p.position);
      want = Math.max(2.2, p.userData.size * 7);
      touched = true;
    }
    for (const ln of lanes)
      ln.line.material.opacity = ln.from === pickId || ln.to === pickId ? 0.95 : ln.feed ? 0.25 : 0.08;
  }
  // Fits the renderer to the canvas size (not in VR: the headset sets its own).
  function size() {
    if (renderer.xr.isPresenting) return;
    const w = canvas.clientWidth || 600,
      h = canvas.clientHeight || 420;
    if (
      canvas.width !== Math.round(w * renderer.getPixelRatio()) ||
      canvas.height !== Math.round(h * renderer.getPixelRatio())
    ) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }

  // VR: controllers with a pointing beam; trigger picks, squeeze and twist turns the system.
  const ray = new THREE.Raycaster(),
    ptr = new THREE.Vector2(),
    tmpM = new THREE.Matrix4();
  const hands = [0, 1].map((i) => {
    const c = renderer.xr.getController(i);
    const beam = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
      new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.8 }),
    );
    beam.scale.z = 6;
    c.add(beam);
    c.addEventListener('select', () => choose(pickFrom(c)));
    c.addEventListener('squeezestart', () => {
      c.userData.grab = { yaw0: world.rotation.y, x0: c.position.x, z0: c.position.z };
    });
    c.addEventListener('squeezeend', () => {
      c.userData.grab = null;
    });
    scene.add(c);
    return c;
  });
  // What a controller or the headset points at: a planet's id, HER for Samantha, or null.
  function pickFrom(c) {
    tmpM.identity().extractRotation(c.matrixWorld);
    ray.ray.origin.setFromMatrixPosition(c.matrixWorld);
    ray.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
    const there = [...planets.values()].map((p) => p.userData.hit);
    if (her) there.push(her.hit);
    const hit = ray.intersectObjects(there, false)[0];
    if (!hit) return null;
    return her && hit.object === her.hit ? HER : hit.object.userData.id;
  }
  // Acts on what was pointed at: Samantha answers, a planet opens, empty space lets go.
  function choose(id) {
    if (id === HER) {
      her.play(kissed ? 'wave' : 'kiss');
      kissed = !kissed;
      onHer('pointed');
      return;
    }
    onPick(id);
    if (!id) select(null);
  }

  // SAMANTHA, in the headset only: loaded when a session starts, beside the map and turned to face the person.
  let her = null;
  let visit = 0;
  let kissed = false;
  // Brings her in: waits for her shape and pictures, then she waves and gives her greeting.
  async function bringHer() {
    const mine = ++visit;
    const m = await import('./sam3d.js');
    const s = await m.samantha({ renderer, reduced });
    s.group.position.set(1.3, 0, -1.3);
    s.group.rotation.y = Math.atan2(-1.3, 1.3);
    await renderer.compileAsync(s.group, camera, scene);
    if (mine !== visit || !alive) {
      s.dispose();
      return;
    }
    her = s;
    scene.add(s.group);
    s.play('wave');
    onHer('here');
  }
  // Takes her out when the session ends, and frees what she used.
  function sendHer() {
    visit++;
    if (!her) return;
    scene.remove(her.group);
    her.dispose();
    her = null;
    onHer('gone');
  }
  renderer.xr.addEventListener('sessionstart', () => {
    world.scale.setScalar(0.045);
    world.position.set(0, 1.35, -1.6);
  });
  renderer.xr.addEventListener('sessionend', () => {
    world.scale.setScalar(1);
    world.position.set(0, 0, 0);
    world.rotation.set(0, 0, 0);
    sendHer();
    sky.visible = true;
    galaxy.visible = true;
    for (const p of stars) p.visible = true;
    window.removeEventListener('keydown', deskKey);
    window.removeEventListener('wheel', deskWheel);
    window.removeEventListener('mousemove', deskMove);
    window.removeEventListener('mousedown', deskDown);
    window.removeEventListener('mouseup', deskUp);
  });

  // THE DESK: in the headset, the keyboard and mouse still work. Arrow keys or A and D turn the system, W and S or +
  // and - grow and shrink it, Tab picks the next planet, Enter flies to it, Escape lets go. Hold the mouse button and
  // move to turn, the wheel grows and shrinks, a click picks what is straight ahead of you. H says hello to Samantha.
  const order = () => [...planets.keys()].sort();
  const grow = (k) => world.scale.setScalar(Math.max(0.01, Math.min(0.2, world.scale.x * k)));
  let deskDrag = null;
  // Desk keyboard in VR: turn, grow, select, open, clear.
  function deskKey(e) {
    if (!renderer.xr.isPresenting) return;
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') world.rotation.y -= 0.12;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') world.rotation.y += 0.12;
    else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === '+' || k === '=') grow(1.12);
    else if (k === 'ArrowDown' || k === 's' || k === 'S' || k === '-') grow(1 / 1.12);
    else if (k === 'Tab') {
      const o = order();
      if (!o.length) return;
      const i = (o.indexOf(pickId) + (e.shiftKey ? o.length - 1 : 1)) % o.length;
      select(o[i < 0 ? 0 : i], true);
    } else if (k === 'Enter' && pickId) onPick(pickId);
    else if ((k === 'h' || k === 'H') && her) choose(HER);
    else if (k === 'Escape') {
      onPick(null);
      select(null);
    } else return;
    e.preventDefault();
  }
  // Desk mouse wheel in VR grows or shrinks the map.
  function deskWheel(e) {
    if (renderer.xr.isPresenting) grow(e.deltaY > 0 ? 1 / 1.08 : 1.08);
  }
  // Desk mouse press in VR starts a drag.
  function deskDown(e) {
    if (renderer.xr.isPresenting) deskDrag = { x: e.clientX, yaw: world.rotation.y, moved: 0 };
  }
  // Desk mouse drag in VR turns the map.
  function deskMove(e) {
    if (!deskDrag) return;
    deskDrag.moved = Math.max(deskDrag.moved, Math.abs(e.clientX - deskDrag.x));
    world.rotation.y = deskDrag.yaw + (e.clientX - deskDrag.x) * 0.006;
  }
  // Desk mouse release: a short click picks what you look at.
  function deskUp() {
    const d = deskDrag;
    deskDrag = null;
    if (d && d.moved < 5 && renderer.xr.isPresenting) {
      choose(pickFrom(renderer.xr.getCamera()));
    }
  }

  let last = 0;
  // Draws one frame: everything that orbits, flies and glows, and Samantha when she is there.
  function frame(ms) {
    if (!alive) return;
    if (her) her.update((ms - last) / 1000);
    last = ms;
    // points do not shrink with the map as everything else does, so each tail is sized to the map's scale itself
    // the two widest comets would fly through Samantha, so they stay away while she is there
    comets.forEach((c, i) => {
      c.tail.material.size = TAIL_SIZE * world.scale.x;
      c.head.visible = c.tail.visible = !her || i < 2;
    });
    const vr = renderer.xr.isPresenting;
    if (!vr && (!canvas.isConnected || canvas.offsetParent === null)) return;
    t += 1;
    const go = !reduced;
    if (go) {
      for (const s of stars) s.rotation.y += 0.00003;
      galaxy.rotation.y += 0.0004;
      belt.rotation.y += 0.0009;
      sun.rotation.y += 0.002;
      corona[0].material.opacity = 0.85 + 0.1 * Math.sin(t / 30);
      for (const p of planets.values()) {
        const u = p.userData;
        u.body.rotation.y += u.spin;
        for (const m of u.moons) {
          m.a += m.s;
          m.m.position.set(Math.cos(m.a) * m.d, Math.sin(m.a * 0.7) * m.d * 0.2, Math.sin(m.a) * m.d);
        }
        if (u.state === 'running' || u.state === 'fail') {
          const k = 1 + 0.18 * Math.sin(t / (u.state === 'running' ? 9 : 16));
          u.glow.scale.set(u.size * 5 * k, u.size * 5 * k, 1);
        }
        if (u.stateRing) u.stateRing.rotation.z += u.state === 'running' ? 0.03 : 0.004;
      }
      if (station.visible) station.rotation.y += 0.004;
      for (const sh of ships) {
        sh.t += sh.v;
        if (sh.t > 1) sh.t -= 1;
        const p = sh.curve.getPointAt(sh.t),
          q = sh.curve.getPointAt(Math.min(1, sh.t + 0.01));
        sh.s.position.copy(p);
        sh.s.lookAt(q.x === p.x && q.y === p.y && q.z === p.z ? q.clone().addScalar(0.001) : q);
        // ships fade in as they leave one planet and out as they reach the next
        const f = Math.min(1, sh.t * 8, (1 - sh.t) * 8);
        sh.s.scale.setScalar(Math.max(0.001, f) * (sh.s.userData.base || (sh.s.userData.base = sh.s.scale.x || 1)));
        sh.s.userData.flame.material.opacity = 0.6 + 0.4 * Math.sin(t / 3 + sh.t * 20);
      }
      for (const c of comets) {
        const a = t * c.speed * 6 + c.phase,
          x = Math.cos(a) * c.a,
          z = Math.sin(a) * c.b,
          y = Math.sin(a) * c.tilt * c.b;
        c.head.position.set(x, y, z);
        const tp = c.tail.geometry.attributes.position,
          away = c.head.position.clone().normalize();
        for (let k = TAIL - 1; k > 0; k--) tp.array.copyWithin(k * 3, (k - 1) * 3, k * 3);
        tp.array.set([x + away.x * 0.15, y + away.y * 0.15, z + away.z * 0.15], 0);
        for (let k = 1; k < TAIL; k++) {
          tp.array[k * 3] += away.x * 0.03;
          tp.array[k * 3 + 1] += away.y * 0.03;
          tp.array[k * 3 + 2] += away.z * 0.03;
        }
        tp.needsUpdate = true;
      }
    }
    if (ring) ring.quaternion.copy(camera.quaternion);
    for (const c of hands)
      if (c.userData.grab) world.rotation.y = c.userData.grab.yaw0 + (c.position.x - c.userData.grab.x0) * 3;
    if (!vr) {
      size();
      if (!touched) yaw += 0.0012;
      target.lerp(aim, 0.06);
      dist += (want - dist) * 0.05;
      if (!drag && pitch > 0.42 && dist > want * 1.05) pitch += (0.42 - pitch) * 0.03;
      camera.position.set(
        target.x + dist * Math.sin(yaw) * Math.cos(pitch),
        target.y + dist * Math.sin(pitch),
        target.z + dist * Math.cos(yaw) * Math.cos(pitch),
      );
      camera.lookAt(target);
    }
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(frame);

  // Mouse and touch: drag turns, wheel zooms, a click flies to a planet, a double click flies home.
  const down = (e) => {
    touched = true;
    drag = { x: e.clientX, y: e.clientY, yaw, pitch, moved: 0 };
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!drag) return;
    drag.moved = Math.max(drag.moved, Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y));
    yaw = drag.yaw - (e.clientX - drag.x) * 0.007;
    pitch = Math.max(-1.35, Math.min(1.35, drag.pitch + (e.clientY - drag.y) * 0.005));
  };
  const upE = (e) => {
    const was = drag;
    drag = null;
    if (!was || was.moved > 5) return;
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(
      [...planets.values()].map((p) => p.userData.hit),
      false,
    )[0];
    if (hit) onPick(hit.object.userData.id);
  };
  const cancel = () => {
    drag = null;
  };
  const wheel = (e) => {
    e.preventDefault();
    touched = true;
    want = Math.max(1.4, Math.min(90, want * (e.deltaY > 0 ? 1.1 : 0.9)));
  };
  const dbl = () => {
    onPick(null);
    select(null);
  };
  const key = (e) => {
    if (e.key === 'Escape' && pickId) {
      onPick(null);
      select(null);
    }
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', upE);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('dblclick', dbl);
  canvas.addEventListener('keydown', key);

  let signature = JSON.stringify([nodes, links]);
  build(nodes, links);
  // fit the whole system in view once (the wheel changes it after)
  let far = 4;
  for (const v of pos.values()) far = Math.max(far, v.length());
  homeDist = want = dist = Math.max(12, Math.min(80, ((far + 2) / Math.tan((camera.fov * Math.PI) / 360)) * 0.62));
  // the arrival: the camera drops in from deep space unless motion is reduced
  if (!reduced) {
    dist = homeDist * 6;
    pitch = 0.9;
  }

  return {
    update(ns, ls) {
      const next = JSON.stringify([ns, ls]);
      if (next === signature) return;
      signature = next;
      build(ns, ls);
    },
    select(id) {
      if (id !== pickId) select(id);
    },
    home() {
      select(null);
    },
    // Opens the system in the headset, in front of the person, when the browser offers immersive VR.
    // With passthrough the space sky is hidden, so the room shows behind the planets.
    async enterVR(passthrough = false) {
      if (!navigator.xr) throw new Error('this window has no WebXR');
      const session = await navigator.xr.requestSession(passthrough ? 'immersive-ar' : 'immersive-vr', {
        optionalFeatures: ['local-floor'],
      });
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType('local-floor');
      sky.visible = !passthrough;
      galaxy.visible = !passthrough;
      for (const p of stars) p.visible = !passthrough;
      renderer.setClearColor(0x000000, passthrough ? 0 : 1);
      await renderer.xr.setSession(session);
      window.addEventListener('keydown', deskKey);
      window.addEventListener('wheel', deskWheel, { passive: true });
      window.addEventListener('mousemove', deskMove);
      window.addEventListener('mousedown', deskDown);
      window.addEventListener('mouseup', deskUp);
      // the map works without her: a model that cannot load leaves a note in the console, not a broken session
      bringHer().catch((e) => console.warn('Samantha could not come: ' + String((e && e.message) || e)));
      return session;
    },
    dispose() {
      alive = false;
      sendHer();
      renderer.setAnimationLoop(null);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', upE);
      canvas.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('dblclick', dbl);
      canvas.removeEventListener('keydown', key);
      disposeTree(scene);
      ringGeo.dispose();
      rock.dispose();
      dot.dispose();
      renderer.dispose();
    },
  };
}
