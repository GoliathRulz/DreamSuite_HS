// harness/amazing3d/studio/physics.js - GENERATED: a piece's physics: its collider, mass and a small world to step it in.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
export const PHYSICS_VERSION = 1;
export const COLLIDERS = ['box', 'sphere', 'capsule'];

export const DENSITY = { plants: 900 * 0.04, characters: 985 * 0.25, buildings: 2300 * 0.12, devices: 7800 * 0.15, landscaping: 2600 * 0.5, props: 700 * 0.4, scenery: 2300 * 0.1 };
const BOUNCE = { plants: 0.05, characters: 0.05, buildings: 0.02, devices: 0.15, landscaping: 0.1, props: 0.25, scenery: 0.02 };
const FRICTION = { plants: 0.8, characters: 0.8, buildings: 0.9, devices: 0.5, landscaping: 0.7, props: 0.55, scenery: 0.9 };

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const round = (v, k) => Math.round(v * 10 ** k) / 10 ** k;

export function fitCollider(size, shape) {
  const x = Math.max(num(size && size.x, 1), 1e-4), y = Math.max(num(size && size.y, 1), 1e-4), z = Math.max(num(size && size.z, 1), 1e-4);
  let s = COLLIDERS.includes(shape) ? shape : null;
  if (!s) {
    const lo = Math.min(x, y, z), hi = Math.max(x, y, z);
    if (hi / lo < 1.25) s = 'sphere';
    else if (y > 1.8 * Math.max(x, z) && Math.abs(x - z) / Math.max(x, z) < 0.5) s = 'capsule';
    else s = 'box';
  }
  if (s === 'sphere') return { shape: s, radius: round(Math.max(x, y, z) / 2, 4) };
  if (s === 'capsule') { const r = Math.max(x, z) / 2; return { shape: s, radius: round(r, 4), height: round(Math.max(y, 2 * r), 4) }; }
  return { shape: 'box', half: [round(x / 2, 4), round(y / 2, 4), round(z / 2, 4)] };
}

function volume(c) {
  if (c.shape === 'sphere') return 4 / 3 * Math.PI * c.radius ** 3;
  if (c.shape === 'capsule') return Math.PI * c.radius ** 2 * (c.height - 2 * c.radius) + 4 / 3 * Math.PI * c.radius ** 3;
  return 8 * c.half[0] * c.half[1] * c.half[2];
}

export function physicsFor(category, size, shape) {
  const cat = Object.prototype.hasOwnProperty.call(DENSITY, category) ? category : 'props';
  let collider = fitCollider(size, shape), density = DENSITY[cat];
  const w = Math.max(num(size && size.x, 1), num(size && size.z, 1)), h = num(size && size.y, 1);
  if (cat === 'characters' && !COLLIDERS.includes(shape) && h > 1.2 * w) {
    const r = Math.min(Math.min(num(size.x, 1), num(size.z, 1)) / 2, 0.068 * h);
    collider = { shape: 'capsule', radius: round(r, 4), height: round(Math.max(h, 2 * r), 4) };
    density = 985;
  }
  return {
    version: PHYSICS_VERSION,
    mass: round(Math.max(0.01, volume(collider) * density), 2),
    collider,
    bounce: BOUNCE[cat],
    friction: FRICTION[cat],
    centre: [0, 0, 0],
  };
}

export function checkPhysics(p) {
  const bad = [];
  if (!p || typeof p !== 'object') return ['not an object'];
  if (p.version !== PHYSICS_VERSION) bad.push('version ' + p.version + ' is not ' + PHYSICS_VERSION);
  if (!(p.mass > 0 && p.mass < 1e9)) bad.push('mass ' + p.mass);
  for (const k of ['bounce', 'friction']) if (!(p[k] >= 0 && p[k] <= 1)) bad.push(k + ' ' + p[k]);
  if (!Array.isArray(p.centre) || p.centre.length !== 3 || !p.centre.every(Number.isFinite)) bad.push('centre');
  const c = p.collider;
  if (!c || !COLLIDERS.includes(c.shape)) bad.push('collider shape');
  else if (c.shape === 'box' ? !(Array.isArray(c.half) && c.half.length === 3 && c.half.every((v) => v > 0 && v < 1e5)) : !(c.radius > 0 && c.radius < 1e5)) bad.push('collider size');
  else if (c.shape === 'capsule' && !(c.height >= 2 * c.radius && c.height < 1e5)) bad.push('capsule height');
  return bad;
}

function extents(c) {
  if (c.shape === 'box') return c.half;
  if (c.shape === 'capsule') return [c.radius, c.height / 2, c.radius];
  return [c.radius, c.radius, c.radius];
}

export function createWorld(opts) {
  const o = opts || {};
  const g = num(o.gravity, -9.81), ground = num(o.ground, 0);
  const sub = Math.max(1 / 1000, num(o.substep, 1 / 120)), maxSteps = Math.max(1, num(o.maxSteps, 8) | 0);
  const bodies = [];
  let carry = 0;

  function grounded(b) {
    const e = extents(b.physics.collider), p = b.physics;
    const floor = ground + e[1];
    if (b.pos[1] >= floor) return false;
    b.pos[1] = floor;
    if (b.vel[1] < 0) {
      const vy = -b.vel[1] * p.bounce;
      b.vel[1] = vy < 0.15 ? 0 : vy;   // a small bounce settles
    }
    const sp = Math.hypot(b.vel[0], b.vel[2]);
    if (sp > 0) {
      const slow = Math.min(sp, p.friction * Math.abs(g) * sub);
      b.vel[0] -= b.vel[0] / sp * slow; b.vel[2] -= b.vel[2] / sp * slow;
    }
    return true;
  }
  function meet(a, b) {
    const ea = extents(a.physics.collider), eb = extents(b.physics.collider);
    const d = [b.pos[0] - a.pos[0], b.pos[1] - a.pos[1], b.pos[2] - a.pos[2]];
    let n = null, depth = 0;
    if (a.physics.collider.shape === 'sphere' && b.physics.collider.shape === 'sphere') {
      const len = Math.hypot(d[0], d[1], d[2]), r = ea[0] + eb[0];
      if (len >= r) return;
      n = len > 1e-9 ? d.map((v) => v / len) : [0, 1, 0]; depth = r - len;
    } else {
      const over = [0, 1, 2].map((i) => ea[i] + eb[i] - Math.abs(d[i]));
      if (over.some((v) => v <= 0)) return;
      const i = over.indexOf(Math.min(...over));
      n = [0, 0, 0]; n[i] = d[i] >= 0 ? 1 : -1; depth = over[i];
    }
    const ia = a.still || (a.onGround && n[1] > 0.5) ? 0 : 1 / a.physics.mass, ib = b.still || (b.onGround && n[1] < -0.5) ? 0 : 1 / b.physics.mass;
    if (a.onGround && n[1] > 0.5) b.onGround = true;
    if (b.onGround && n[1] < -0.5) a.onGround = true;
    if (!(ia + ib)) return;
    for (let i = 0; i < 3; i += 1) { a.pos[i] -= n[i] * depth * ia / (ia + ib); b.pos[i] += n[i] * depth * ib / (ia + ib); }
    const closing = (b.vel[0] - a.vel[0]) * n[0] + (b.vel[1] - a.vel[1]) * n[1] + (b.vel[2] - a.vel[2]) * n[2];
    if (closing >= 0) return;
    const j = -(1 + Math.min(a.physics.bounce, b.physics.bounce)) * closing / (ia + ib);
    for (let i = 0; i < 3; i += 1) { a.vel[i] -= j * ia * n[i]; b.vel[i] += j * ib * n[i]; }
  }
  function once() {
    for (const b of bodies) {
      if (b.still) continue;
      b.vel[1] += g * sub;
      for (let i = 0; i < 3; i += 1) b.pos[i] += b.vel[i] * sub;
      b.onGround = grounded(b);
    }
    for (let i = 0; i < bodies.length; i += 1) for (let k = i + 1; k < bodies.length; k += 1) meet(bodies[i], bodies[k]);
    for (const b of bodies) {
      if (b.still) continue;
      if (grounded(b)) b.onGround = true;
      b.calm = Math.hypot(b.vel[0], b.vel[1], b.vel[2]) < 0.02 ? b.calm + 1 : 0;
    }
  }

  return {
    bodies,
    add(b) {
      const bad = checkPhysics(b && b.physics);
      if (bad.length) throw new Error('a body with bad physics: ' + bad[0]);
      b.pos = (b.pos || [0, 0, 0]).map(Number); b.vel = (b.vel || [0, 0, 0]).map(Number); b.onGround = false; b.calm = 0;
      bodies.push(b);
      return b;
    },
    remove(b) { const i = bodies.indexOf(b); if (i >= 0) bodies.splice(i, 1); },
    step(dt) {
      carry = Math.min(carry + Math.max(0, num(dt, 0)), sub * maxSteps);
      let n = 0;
      while (carry >= sub - 1e-9 && n < maxSteps) { once(); carry = Math.max(0, carry - sub); n += 1; }
      return n;
    },
    resting() {
      return bodies.every((b) => b.still || b.calm >= Math.ceil(0.05 / sub));
    },
  };
}
