// map3d.js - DreamSuite's 3D logic map (Studio 2 step 5; Goliath, 2026-12-11: the run's suites as nodes with their
// status, linked by how they tie together; spin it, touch a node for its details). three.js 0.187 from
// ui/vendor/three/. Nothing here reads or writes anything but the canvas it is given.
//
//   const map = await graph(canvas, { nodes, links, colors, reduced, onPick })
//   map.update(nodes, links)   new states (a live run): positions are kept, new nodes are placed
//   map.select(id)             rings a node (or none)
//   map.dispose()
//
// The layout is worked out here the same way every time (a fixed spiral start, then a short force pass in 3D), so a
// node stays put between reads. Feeds are solid lines with a cone at the suite that feeds on the other; shared reads
// are faint dashed lines. Drag turns it, the wheel zooms, a click picks; it turns slowly until touched, never with
// reduced motion, and draws only while on screen.
// Flow: app.js calls graph with a canvas and the run's nodes and links; it lays them out in 3D, spins on drag and
// calls onPick when a node is touched.
// Works with: ui/app.js (lmDraw), ui/vendor/three/.
import * as THREE from './vendor/three/three.module.js';

const R = 7;   // the cloud's rough radius

// Places nodes in 3D by their links, keeping earlier places steady.
function layout(prev, nodes, links) {
  const ids = nodes.map((n) => n.id).sort();
  const p = new Map();
  ids.forEach((id, i) => {
    if (prev.has(id)) { p.set(id, prev.get(id).clone()); return; }
    const y = 1 - (2 * (i + 0.5)) / Math.max(1, ids.length), r = Math.sqrt(1 - y * y), a = i * 2.39996;
    p.set(id, new THREE.Vector3(Math.cos(a) * r * R, y * R * 0.7, Math.sin(a) * r * R));
  });
  const steps = prev.size ? 40 : 220;
  const f = new Map(ids.map((id) => [id, new THREE.Vector3()]));
  const d = new THREE.Vector3();
  for (let k = 0; k < steps; k++) {
    for (const v of f.values()) v.set(0, 0, 0);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      d.subVectors(p.get(ids[i]), p.get(ids[j]));
      const l2 = d.lengthSq() + 0.01;
      if (l2 > 60) continue;
      d.normalize().multiplyScalar(2.2 / l2);
      f.get(ids[i]).add(d); f.get(ids[j]).sub(d);
    }
    for (const l of links) {
      const a = p.get(l.from), b = p.get(l.to);
      if (!a || !b) continue;
      d.subVectors(b, a);
      const len = d.length() + 0.01, want = l.kind === 'feeds' ? 1.8 : 2.8;
      d.multiplyScalar(((len - want) * (l.kind === 'feeds' ? 0.05 : 0.025 * (l.weight || 0.3))) / len);
      f.get(l.from).add(d); f.get(l.to).sub(d);
    }
    for (const id of ids) {
      const q = p.get(id), v = f.get(id);
      v.addScaledVector(q, -0.004); v.y -= q.y * 0.012;   // a wide screen: keep the cloud flatter than tall
      v.clampLength(0, 0.25);
      q.add(v);
    }
  }
  return p;
}

// Makes a text label sprite for a node.
function label(text) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = '500 28px system-ui, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 16;
  c.width = w; c.height = 40;
  ctx.font = font;
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(14,10,40,0.85)'; ctx.fillStyle = '#efeaff';
  ctx.strokeText(text, 8, 29); ctx.fillText(text, 8, 29);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(w / 70, 0.57, 1);
  s.center.set(-0.08, 0.5);
  return s;
}

// Frees a three.js object's geometry and materials.
function disposeTree(o) {
  o.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) { if (c.material.map) c.material.map.dispose(); c.material.dispose(); } });
}

// Draws the logic map in 3D, spinnable, with nodes the user can pick.
export async function graph(canvas, { nodes = [], links = [], colors = {}, reduced = false, onPick = () => {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });   // throws with no WebGL: the caller shows the flat map
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 2, 0.1, 200);
  const world = new THREE.Group();
  scene.add(world);
  const ball = new THREE.SphereGeometry(0.22, 20, 14);
  const ringGeo = new THREE.TorusGeometry(0.36, 0.035, 8, 40);
  const cone = new THREE.ConeGeometry(0.08, 0.24, 10);
  let pos = new Map(), meshes = new Map(), pickId = null, ring = null;
  let yaw = 0.4, pitch = 0.3, dist = 19, touched = reduced, raf = 0, alive = true, drag = null, t = 0;
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();

  // Rebuilds the scene for new nodes and links.
  function build(ns, ls) {
    for (const c of [...world.children]) { world.remove(c); if (c !== ring) disposeTree(c); }
    meshes = new Map();
    pos = layout(pos, ns, ls);
    for (const n of ns) {
      const m = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: new THREE.Color(colors[n.state] || colors.idle || '#888') }));
      m.position.copy(pos.get(n.id));
      m.userData = { id: n.id, running: n.state === 'running' };
      if (n.state === 'running') m.scale.setScalar(1.35);
      world.add(m); meshes.set(n.id, m);
      const s = label(n.id); s.position.copy(m.position).add(new THREE.Vector3(0.28, 0.02, 0)); world.add(s);
    }
    const feeds = [], shares = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (const l of ls) {
      const a = pos.get(l.from), b = pos.get(l.to);
      if (!a || !b || !meshes.has(l.from) || !meshes.has(l.to)) continue;
      (l.kind === 'feeds' ? feeds : shares).push(a.x, a.y, a.z, b.x, b.y, b.z);
      if (l.kind === 'feeds') {
        const dir = new THREE.Vector3().subVectors(b, a).normalize();
        const c = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xc9c0ff }));
        c.position.copy(b).addScaledVector(dir, -0.36);
        c.quaternion.setFromUnitVectors(up, dir);
        world.add(c);
      }
    }
    if (feeds.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(feeds, 3));
      world.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc9c0ff, transparent: true, opacity: 0.85 })));
    }
    if (shares.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(shares, 3));
      const ln = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: 0x8f86c8, dashSize: 0.18, gapSize: 0.14, transparent: true, opacity: 0.45 }));
      ln.computeLineDistances(); world.add(ln);
    }
    select(pickId);
  }
  // Highlights the picked node and dims the rest.
  function select(id) {
    pickId = id && meshes.has(id) ? id : null;
    if (ring) { world.remove(ring); ring.material.dispose(); ring = null; }
    if (!pickId) return;
    ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    ring.position.copy(meshes.get(pickId).position);
    world.add(ring);
  }
  // Fits the renderer to the canvas size.
  function size() {
    const w = canvas.clientWidth || 600, h = canvas.clientHeight || 420;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  }
  // Draws one frame and asks for the next.
  function frame() {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (!canvas.isConnected || canvas.offsetParent === null) return;
    t += 1;
    if (!touched) yaw += 0.0018;
    if (!reduced) for (const m of meshes.values()) if (m.userData.running) m.scale.setScalar(1.25 + 0.2 * Math.sin(t / 14));
    if (ring) ring.quaternion.copy(camera.quaternion);
    size();
    camera.position.set(dist * Math.sin(yaw) * Math.cos(pitch), dist * Math.sin(pitch), dist * Math.cos(yaw) * Math.cos(pitch));
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  }
  const down = (e) => { touched = true; drag = { x: e.clientX, y: e.clientY, yaw, pitch, moved: 0 }; canvas.setPointerCapture(e.pointerId); };
  const move = (e) => {
    if (!drag) return;
    drag.moved = Math.max(drag.moved, Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y));
    yaw = drag.yaw - (e.clientX - drag.x) * 0.008;
    pitch = Math.max(-1.3, Math.min(1.3, drag.pitch + (e.clientY - drag.y) * 0.006));
  };
  const upE = (e) => {
    const was = drag; drag = null;
    if (!was || was.moved > 5) return;
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects([...meshes.values()], false)[0];
    if (hit) onPick(hit.object.userData.id);
  };
  const cancel = () => { drag = null; };
  const wheel = (e) => { e.preventDefault(); touched = true; dist = Math.max(8, Math.min(40, dist * (e.deltaY > 0 ? 1.08 : 0.93))); };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', upE);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('wheel', wheel, { passive: false });
  build(nodes, links);
  // fit the whole cloud in view once (the wheel changes it after)
  let far = 1;
  for (const v of pos.values()) far = Math.max(far, v.length());
  dist = Math.max(8, Math.min(40, (far + 0.8) / Math.tan((camera.fov * Math.PI) / 360) * 0.85));
  frame();
  return {
    update(ns, ls) { build(ns, ls); },
    select(id) { select(id); },
    dispose() {
      alive = false; cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', upE); canvas.removeEventListener('pointercancel', cancel); canvas.removeEventListener('wheel', wheel);
      disposeTree(scene); ball.dispose(); ringGeo.dispose(); cone.dispose(); renderer.dispose();
    },
  };
}
