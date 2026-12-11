// chart3d.js - DreamSuite's 3D charts (Studio 2; Goliath, 2026-12-11: the play tester's stats "as high-tech as
// possible", 3D charts, with a flat view kept for exact reading). three.js 0.187 from ui/vendor/three/ (npm release,
// checked by npm test). Nothing here reads or writes anything but the canvas it is given.
//
//   const chart = await walls(canvas, { series: [{ name, color, points: [{ t, v }] }], reduced })
//   chart.update(series)   new numbers (a live run): the walls are rebuilt, the camera is kept
//   chart.dispose()        stops drawing and frees the GPU
//
// THE WALLS: one lane per series along the depth, time along the width, the value up. Each lane is scaled to its own
// range (it shows the shape; the flat view gives exact values), drawn as a translucent wall under a bright line, with
// a dot on the newest value. Drag turns it, the wheel zooms; it turns slowly by itself until touched, never with
// reduced motion. It draws only while the canvas is on screen.
import * as THREE from './vendor/three/three.module.js';

const W = 10;            // the time axis' length in scene units
const LANE = 1.15;       // the gap between lanes
const H = 2.6;           // the tallest wall

function laneObjects(s, i, n) {
  const g = new THREE.Group();
  const pts = s.points.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
  const z = (i - (n - 1) / 2) * LANE;
  const color = new THREE.Color(s.color);
  if (!pts.length) return g;
  const t0 = pts[0].t, t1 = Math.max(pts[pts.length - 1].t, t0 + 1);
  let lo = Infinity, hi = -Infinity;
  for (const p of pts) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }
  if (hi === lo) { hi = lo + 1; lo = Math.min(lo, 0); }
  const x = (t) => -W / 2 + W * (t - t0) / (t1 - t0);
  const y = (v) => 0.04 + H * (v - lo) / (hi - lo);
  // the wall: two triangles per step, from the floor up to the value
  const pos = [];
  for (let k = 1; k < pts.length; k++) {
    const xa = x(pts[k - 1].t), xb = x(pts[k].t), ya = y(pts[k - 1].v), yb = y(pts[k].v);
    pos.push(xa, 0, z, xb, 0, z, xb, yb, z, xa, 0, z, xb, yb, z, xa, ya, z);
  }
  if (pos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })));
  }
  const line = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(x(p.t), y(p.v), z)));
  g.add(new THREE.Line(line, new THREE.LineBasicMaterial({ color })));
  const last = pts[pts.length - 1];
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color }));
  dot.position.set(x(last.t), y(last.v), z);
  g.add(dot);
  // a faint lane marker on the floor
  const lm = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-W / 2, 0.005, z), new THREE.Vector3(W / 2, 0.005, z)]);
  g.add(new THREE.Line(lm, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 })));
  return g;
}

function disposeTree(o) {
  o.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); });
}

export async function walls(canvas, { series = [], reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });   // throws with no WebGL: the caller shows the flat view
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 2, 0.1, 100);
  const floor = new THREE.GridHelper(W + 2, 12, 0x6c5fb8, 0x2f2768);
  floor.material.transparent = true; floor.material.opacity = 0.6;
  scene.add(floor);
  const lanes = new THREE.Group();
  scene.add(lanes);
  let yaw = -0.55, pitch = 0.42, dist = 11.5, touched = reduced, raf = 0, alive = true, dragging = null;
  const place = () => {
    camera.position.set(dist * Math.sin(yaw) * Math.cos(pitch), dist * Math.sin(pitch) + 0.6, dist * Math.cos(yaw) * Math.cos(pitch));
    camera.lookAt(0, H / 3, 0);
  };
  function size() {
    const w = canvas.clientWidth || 600, h = canvas.clientHeight || 320;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  }
  function build(list) {
    for (const c of [...lanes.children]) { lanes.remove(c); disposeTree(c); }
    list.forEach((s, i) => lanes.add(laneObjects(s, i, list.length)));
    floor.scale.set(1, 1, Math.max(1, (list.length * LANE + 1) / (W + 2)));
  }
  function frame() {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (!canvas.isConnected || canvas.offsetParent === null) return;   // hidden: no drawing
    if (!touched) yaw += 0.0016;
    size(); place();
    renderer.render(scene, camera);
  }
  const down = (e) => { touched = true; dragging = { x: e.clientX, y: e.clientY, yaw, pitch }; canvas.setPointerCapture(e.pointerId); };
  const move = (e) => {
    if (!dragging) return;
    yaw = dragging.yaw - (e.clientX - dragging.x) * 0.008;
    pitch = Math.max(0.05, Math.min(1.35, dragging.pitch + (e.clientY - dragging.y) * 0.006));
  };
  const up = () => { dragging = null; };
  const wheel = (e) => { e.preventDefault(); touched = true; dist = Math.max(7, Math.min(32, dist * (e.deltaY > 0 ? 1.08 : 0.93))); };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false });
  build(series);
  frame();
  return {
    update(list) { build(list); },
    dispose() {
      alive = false; cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up); canvas.removeEventListener('wheel', wheel);
      disposeTree(scene); renderer.dispose();
    },
  };
}
