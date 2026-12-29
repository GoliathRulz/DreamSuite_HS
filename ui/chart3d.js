// chart3d.js - DreamSuite's 3D charts (Studio 2). three.js 0.187 from ui/vendor/three/ (npm release, checked by npm
//   test). Nothing here reads or writes anything but the canvas it is given.
//
//   const chart = await walls(canvas, { series: [{ name, color, points: [{ t, v }] }], reduced })
//   chart.update(series) new numbers (a live run): the walls are rebuilt, the camera is kept
//   chart.dispose stops drawing and frees the GPU
//
// THE WALLS: one lane per series along the depth, time along the width, the value up. Each lane is scaled to its own
//   range (it shows the shape; the flat view gives exact values), drawn as a translucent wall under a bright line, with
//   a dot on the newest value. Drag turns it, the wheel zooms; it turns slowly by itself until touched, never with
//   reduced motion. It draws only while the canvas is on screen.
// Flow: app.js calls walls or columns with a canvas and the chart's numbers; each builds a three.js scene, spins it on
//   drag and redraws until it is replaced.
// Works with: ui/app.js (c3Show), ui/vendor/three/.
import * as THREE from './vendor/three/three.module.js';

const W = 10; // the time axis' length in scene units
const LANE = 1.15; // the gap between lanes
const H = 2.6; // the tallest wall

// Builds one lane of the walls chart: its wall of bars and label.
function laneObjects(s, i, n) {
  const g = new THREE.Group();
  const pts = s.points.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
  const z = (i - (n - 1) / 2) * LANE;
  const color = new THREE.Color(s.color);
  if (!pts.length) return g;
  const t0 = pts[0].t,
    t1 = Math.max(pts[pts.length - 1].t, t0 + 1);
  let lo = Infinity,
    hi = -Infinity;
  for (const p of pts) {
    lo = Math.min(lo, p.v);
    hi = Math.max(hi, p.v);
  }
  if (hi === lo) {
    hi = lo + 1;
    lo = Math.min(lo, 0);
  }
  const x = (t) => -W / 2 + (W * (t - t0)) / (t1 - t0);
  const y = (v) => 0.04 + (H * (v - lo)) / (hi - lo);
  // the wall: two triangles per step, from the floor up to the value
  const pos = [];
  for (let k = 1; k < pts.length; k++) {
    const xa = x(pts[k - 1].t),
      xb = x(pts[k].t),
      ya = y(pts[k - 1].v),
      yb = y(pts[k].v);
    pos.push(xa, 0, z, xb, 0, z, xb, yb, z, xa, 0, z, xb, yb, z, xa, ya, z);
  }
  if (pos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    g.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
  }
  const line = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(x(p.t), y(p.v), z)));
  g.add(new THREE.Line(line, new THREE.LineBasicMaterial({ color })));
  const last = pts[pts.length - 1];
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color }));
  dot.position.set(x(last.t), y(last.v), z);
  g.add(dot);
  // a faint lane marker on the floor
  const lm = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-W / 2, 0.005, z),
    new THREE.Vector3(W / 2, 0.005, z),
  ]);
  g.add(new THREE.Line(lm, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 })));
  return g;
}

// How far the camera stands so a chart half as wide as half fits across a canvas of any shape, never nearer than
// least (a narrow card cut the first column off when the distance was fixed).
function fit(camera, half, least) {
  const across = Math.tan((camera.fov * Math.PI) / 360) * Math.max(0.3, camera.aspect);
  return Math.max(least, half / across + 1.2);
}

// Frees a three.js object's geometry and materials.
function disposeTree(o) {
  o.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) c.material.dispose();
  });
}

// Draws stacked series as 3D walls that the user can spin.
export async function walls(canvas, { series = [], reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); // throws with no WebGL: the caller shows the flat view
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 2, 0.1, 100);
  const floor = new THREE.GridHelper(W + 2, 12, 0x6c5fb8, 0x2f2768);
  floor.material.transparent = true;
  floor.material.opacity = 0.6;
  scene.add(floor);
  const lanes = new THREE.Group();
  scene.add(lanes);
  let yaw = -0.55,
    pitch = 0.42,
    zoom = 1,
    touched = reduced,
    raf = 0,
    alive = true,
    dragging = null;
  const place = () => {
    const dist = fit(camera, W / 2 + 0.8, 11.5) * zoom;
    camera.position.set(
      dist * Math.sin(yaw) * Math.cos(pitch),
      dist * Math.sin(pitch) + 0.6,
      dist * Math.cos(yaw) * Math.cos(pitch),
    );
    camera.lookAt(0, H / 3, 0);
  };
  // Fits the walls renderer to the canvas size.
  function size() {
    const w = canvas.clientWidth || 600,
      h = canvas.clientHeight || 320;
    if (
      canvas.width !== Math.round(w * renderer.getPixelRatio()) ||
      canvas.height !== Math.round(h * renderer.getPixelRatio())
    ) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  // Rebuilds the walls scene for a new list of series.
  function build(list) {
    for (const c of [...lanes.children]) {
      lanes.remove(c);
      disposeTree(c);
    }
    list.forEach((s, i) => lanes.add(laneObjects(s, i, list.length)));
    floor.scale.set(1, 1, Math.max(1, (list.length * LANE + 1) / (W + 2)));
  }
  // Draws one walls frame and asks for the next.
  function frame() {
    if (!alive) return;
    if (!canvas.isConnected) return chart.dispose();
    raf = requestAnimationFrame(frame);
    if (canvas.offsetParent === null) return; // hidden: no drawing
    if (!touched) yaw += 0.0016;
    size();
    place();
    renderer.render(scene, camera);
  }
  const down = (e) => {
    touched = true;
    dragging = { x: e.clientX, y: e.clientY, yaw, pitch };
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!dragging) return;
    yaw = dragging.yaw - (e.clientX - dragging.x) * 0.008;
    pitch = Math.max(0.05, Math.min(1.35, dragging.pitch + (e.clientY - dragging.y) * 0.006));
  };
  const up = () => {
    dragging = null;
  };
  const wheel = (e) => {
    e.preventDefault();
    touched = true;
    zoom = Math.max(0.6, Math.min(2.8, zoom * (e.deltaY > 0 ? 1.08 : 0.93)));
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false });
  build(series);
  // Keep hidden charts usable and release removed charts on their next frame.
  const chart = {
    update(list) {
      if (alive) build(list);
    },
    dispose() {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel);
      disposeTree(scene);
      renderer.dispose();
    },
  };
  frame();
  return chart;
}

// THE COLUMNS (Studio 2 step 6): one column per bar of a flat chart (a day, a week, a reading), its parts stacked
//   bottom up in the flat chart's own colours, on a glowing floor. Every column is scaled to the tallest, so heights
//   compare; the flat view keeps the exact numbers.
//
//   const chart = await columns(canvas, { bars: [{ label, parts: [{ v, color }] }], reduced })
//   chart.update(bars) chart.dispose
const CW = 10,
  CH = 2.8;
// Builds the 3D columns for a list of bars.
function columnObjects(bars) {
  const g = new THREE.Group();
  const n = Math.max(1, bars.length),
    slot = CW / n,
    w = Math.min(slot * 0.62, 0.9),
    d = Math.min(0.9, Math.max(0.35, w));
  const max = Math.max(1e-9, ...bars.map((b) => b.parts.reduce((t, p) => t + (Number(p.v) || 0), 0)));
  bars.forEach((b, i) => {
    const x = -CW / 2 + slot * (i + 0.5);
    let y = 0;
    for (const p of b.parts) {
      const v = Number(p.v) || 0;
      if (v <= 0) continue;
      const h = Math.max(0.02, (v / max) * CH);
      const color = new THREE.Color(p.color);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(w, Math.max(0.01, h - 0.03), d),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.82 }),
      );
      box.position.set(x, y + h / 2, 0);
      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(box.geometry),
        new THREE.LineBasicMaterial({ color: color.clone().lerp(new THREE.Color(0xffffff), 0.45) }),
      );
      edge.position.copy(box.position);
      g.add(box, edge);
      y += h;
    }
  });
  return g;
}

// Draws bars as 3D columns that the user can spin.
export async function columns(canvas, { bars = [], reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); // throws with no WebGL: the caller keeps the flat chart
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 2, 0.1, 100);
  const floor = new THREE.GridHelper(CW + 1.5, 14, 0x6c5fb8, 0x2f2768);
  floor.material.transparent = true;
  floor.material.opacity = 0.55;
  floor.scale.set(1, 1, 0.3);
  scene.add(floor);
  const holder = new THREE.Group();
  scene.add(holder);
  let yaw = -0.35,
    pitch = 0.3,
    zoom = 1,
    touched = reduced,
    raf = 0,
    alive = true,
    drag = null,
    t = 0;
  // Rebuilds the columns scene for a new list of bars.
  function build(list) {
    for (const c of [...holder.children]) {
      holder.remove(c);
      disposeTree(c);
    }
    holder.add(columnObjects(list));
  }
  // Fits the columns renderer to the canvas size.
  function size() {
    const w = canvas.clientWidth || 600,
      h = canvas.clientHeight || 220;
    if (
      canvas.width !== Math.round(w * renderer.getPixelRatio()) ||
      canvas.height !== Math.round(h * renderer.getPixelRatio())
    ) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  // Draws one columns frame and asks for the next.
  function frame() {
    if (!alive) return;
    if (!canvas.isConnected) return chart.dispose();
    raf = requestAnimationFrame(frame);
    if (canvas.offsetParent === null) return;
    t += 1;
    if (!touched) yaw = -0.35 + 0.28 * Math.sin(t / 420); // a slow sway, never a full turn: the order stays readable
    size();
    const dist = fit(camera, CW / 2 + 0.6, 8.2) * zoom;
    camera.position.set(
      dist * Math.sin(yaw) * Math.cos(pitch),
      dist * Math.sin(pitch) + 0.4,
      dist * Math.cos(yaw) * Math.cos(pitch),
    );
    camera.lookAt(0, CH / 3, 0);
    renderer.render(scene, camera);
  }
  const down = (e) => {
    touched = true;
    drag = { x: e.clientX, y: e.clientY, yaw, pitch };
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!drag) return;
    yaw = drag.yaw - (e.clientX - drag.x) * 0.008;
    pitch = Math.max(0.05, Math.min(1.3, drag.pitch + (e.clientY - drag.y) * 0.006));
  };
  const up = () => {
    drag = null;
  };
  const wheel = (e) => {
    e.preventDefault();
    touched = true;
    zoom = Math.max(0.6, Math.min(3, zoom * (e.deltaY > 0 ? 1.08 : 0.93)));
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false });
  build(bars);
  // Keep hidden charts usable and release removed charts on their next frame.
  const chart = {
    update(list) {
      if (alive) build(list);
    },
    dispose() {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel);
      disposeTree(scene);
      renderer.dispose();
    },
  };
  frame();
  return chart;
}
