// harness/amazing3d/studio/physics.js - GENERATED: a piece's physics: its collider, mass, a small world to step it in, and motion.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
// The version written in a piece's physics, and the collider shapes it may name.
export const PHYSICS_VERSION = 1;
export const COLLIDERS = ['box', 'sphere', 'capsule'];

/** kg per cubic metre for a piece's bounding box, by category (solid fraction folded in). */
export const DENSITY = { plants: 900 * 0.04, characters: 985 * 0.25, buildings: 2300 * 0.12, devices: 7800 * 0.15, landscaping: 2600 * 0.5, props: 700 * 0.4, scenery: 2300 * 0.1 };
// How much of its speed a piece keeps when it lands, and how hard the ground holds it, by category.
const BOUNCE = { plants: 0.05, characters: 0.05, buildings: 0.02, devices: 0.15, landscaping: 0.1, props: 0.25, scenery: 0.02 };
const FRICTION = { plants: 0.8, characters: 0.8, buildings: 0.9, devices: 0.5, landscaping: 0.7, props: 0.55, scenery: 0.9 };

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const round = (v, k) => Math.round(v * 10 ** k) / 10 ** k;

/** The collider for a box of this size: the shape asked for, or the one that fits best (round pieces a sphere, tall
 *  thin ones a capsule, the rest a box). Sizes are full widths in metres. */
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

/** A collider's volume in cubic metres. */
function volume(c) {
  if (c.shape === 'sphere') return 4 / 3 * Math.PI * c.radius ** 3;
  if (c.shape === 'capsule') return Math.PI * c.radius ** 2 * (c.height - 2 * c.radius) + 4 / 3 * Math.PI * c.radius ** 3;
  return 8 * c.half[0] * c.half[1] * c.half[2];
}

/** A piece's starting physics from its category and size: mass from its collider and the category's density. */
export function physicsFor(category, size, shape) {
  const cat = Object.prototype.hasOwnProperty.call(DENSITY, category) ? category : 'props';
  let collider = fitCollider(size, shape), density = DENSITY[cat];
  // A standing character is a person-sized capsule, never its bounding box: arms held out (the rig's A pose) make
  // that box a metre wide and the body 200 kg. The trunk is about 0.068 of the height across (a 1.75 m person is
  // about 70 kg of water-dense body), so the capsule takes that radius and the body's own density.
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

/** The problems in physics data, [] when it is sound (a file's, before a game trusts it). */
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

/** Half extents of a body's collider along x, y, z (what it needs to stand on the ground or meet a box). */
function extents(c) {
  if (c.shape === 'box') return c.half;
  if (c.shape === 'capsule') return [c.radius, c.height / 2, c.radius];
  return [c.radius, c.radius, c.radius];
}

/** A small world of falling bodies: add them, step it by real time, and stop once everything is at rest. */
export function createWorld(opts) {
  const o = opts || {};
  const g = num(o.gravity, -9.81), ground = num(o.ground, 0);
  const sub = Math.max(1 / 1000, num(o.substep, 1 / 120)), maxSteps = Math.max(1, num(o.maxSteps, 8) | 0);
  const bodies = [];
  let carry = 0;

  // Stands a body on the ground: its bounce, and the friction that slows its slide.
  function grounded(b) {
    const e = extents(b.physics.collider), p = b.physics;
    const floor = ground + e[1];
    if (b.pos[1] >= floor) return false;
    b.pos[1] = floor;
    if (b.vel[1] < 0) {
      const vy = -b.vel[1] * p.bounce;
      b.vel[1] = vy < 0.15 ? 0 : vy;   // a small bounce settles
    }
    // friction on the ground: slows sliding by mu * g a second, never past stopping
    const sp = Math.hypot(b.vel[0], b.vel[2]);
    if (sp > 0) {
      const slow = Math.min(sp, p.friction * Math.abs(g) * sub);
      b.vel[0] -= b.vel[0] / sp * slow; b.vel[2] -= b.vel[2] / sp * slow;
    }
    return true;
  }
  /** Two bodies that overlap are pushed apart along the shallowest way out, by their masses, and lose the closing speed
   *  (with the lower bounce of the two). */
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
    // a body standing on the ground (or on one that is) holds up what rests on it, as the ground does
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
  // One fixed substep: everybody falls and moves, meets the others, and settles.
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
      // calm: still for a few hundredths of a second (one still moment at the top of a bounce is not rest)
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

/**
 * Runners on a track, eased apart sideways so nobody is drawn inside anybody; never moved along it. The nearer two are
 * to level, the more room each gets. rows: [{ s (metres run), lat (metres out from the rail), n (its order: who gives
 * way when two are dead level) }]; lat is changed in place, and rows given back.
 * opts: width (a body's room, metres), long (how far apart along the track two stop minding each other), edge (the
 * nearest to the rail a body may be: the other gives way), passes (how many times the pack is eased).
 */
export function keepApart(rows, opts) {
  const o = opts || {}, width = num(o.width, 0.5), long = Math.max(1e-3, num(o.long, 1.5)), edge = num(o.edge, 0), passes = num(o.passes, 30);
  for (let k = 0; k < passes; k += 1) for (let i = 0; i < rows.length; i += 1) for (let j = i + 1; j < rows.length; j += 1) {
    const a = rows[i], b = rows[j], ds = Math.abs(a.s - b.s) / long;
    if (ds >= 1) continue;
    const want = width * Math.min(1, 1.6 * (1 - ds * ds)), d = b.lat - a.lat, gap = Math.abs(d);
    if (gap >= want) continue;
    const side = gap > 0.02 ? Math.sign(d) : (b.n > a.n ? 1 : -1), push = (want - gap) * 0.5;
    a.lat -= side * push; b.lat += side * push;
    for (const [x, y] of [[a, b], [b, a]]) if (x.lat < edge) { y.lat += edge - x.lat; x.lat = edge; }
  }
  return rows;
}

/**
 * One foot of a moving creature at phase p of its stride (0 to 1, round and round): { z (metres ahead of its hip), y
 * (off the ground), down, u (how far through the plant or the swing) }. While it is down it goes back exactly as fast
 * as the body goes forward, so it stands on one spot of the ground and never slides: phase must be metres travelled
 * divided by stride. The swing carries on back a little, folds up under the body, and lays the foot down again.
 * opts: stride (metres a cycle), duty (the share of the cycle it is down), on (the phase it lands), mid (the middle of
 * its reach, metres ahead of the hip), lift (how high it swings, metres), trail (how far it carries on back, metres).
 */
export function plantedFoot(p, opts) {
  const o = opts || {}, duty = num(o.duty, 0.3), reach = num(o.stride, 1) * duty, mid = num(o.mid, 0);
  const at = p - num(o.on, 0), q = at - Math.floor(at);
  if (q < duty) return { z: mid + reach / 2 - reach * (q / duty), y: 0, down: true, u: q / duty };
  const u = (q - duty) / (1 - duty), e = u * u * (3 - 2 * u);
  const z = mid - reach / 2 + reach * e - Math.sin(u * Math.PI * 2) * num(o.trail, 0.1) * (1 - u * 0.4);
  return { z, y: num(o.lift, 0.1) * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.04)), 0.8), down: false, u };
}

/**
 * n puffs of dust, sand or snow. Each is tossed with a speed, falls by gravity, is slowed by the air (drag, a share of
 * its speed a second), stops falling at the floor, spreads as it hangs and fades away. The oldest is used again.
 * opts: gravity (metres a second squared, 2.2: dust falls slowly), drag 1.8, floor 0.04, dense 0.4 (how solid a new
 * puff is). pos is x, y, z a puff; look is size (metres), alpha, the size it was tossed at, 0.
 */
export function createPuffs(n, opts) {
  const o = opts || {}, g = num(o.gravity, 2.2), drag = num(o.drag, 1.8), floor = num(o.floor, 0.04), dense = num(o.dense, 0.4);
  const pos = new Float32Array(n * 3), look = new Float32Array(n * 4), vel = new Float32Array(n * 3), life = new Float32Array(n), full = new Float32Array(n).fill(1);
  let last = 0;
  return {
    pos, look,
    toss(x, y, z, vx, vy, vz, size, seconds) {
      const i = last = (last + 1) % n;
      pos.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3); life[i] = full[i] = seconds;
      look[i * 4] = look[i * 4 + 2] = size;
      return i;
    },
    step(dt) {
      for (let i = 0; i < n; i += 1) {
        const p = i * 3, q = i * 4;
        if (life[i] <= 0) { look[q + 1] = 0; continue; }
        life[i] -= dt;
        const u = 1 - Math.max(0, life[i]) / full[i];
        for (let k = 0; k < 3; k += 1) pos[p + k] += vel[p + k] * dt;
        vel[p + 1] -= g * dt;
        if (pos[p + 1] < floor) { pos[p + 1] = floor; vel[p + 1] = 0; }
        vel[p] *= Math.max(0, 1 - drag * dt); vel[p + 2] *= Math.max(0, 1 - drag * dt);
        look[q] = look[q + 2] * (0.5 + 1.7 * u); look[q + 1] = dense * (1 - u) * (1 - u);
      }
    },
    live() { return life.reduce((k, v) => k + (v > 0 ? 1 : 0), 0); },
  };
}

// ---- standing on a model (a passenger in a boat, PZ-213; for every game and the 3D studio) --------------------------
/** Where a figure may stand on a model: `cell` the height map's grid (m); the feet (half width, half depth) on one flat
 *  surface (within `flat`); at the `legs` points round them the model stays below `knee` over the feet, so no wall,
 *  bench edge or rail rises through the legs; `reach` the area searched round the spot asked for (across, along). */
export const STAND_ON = Object.freeze({
  cell: 0.02, feet: [0.08, 0.05], flat: 0.03, knee: 0.12, reach: [0.4, 0.6],
  legs: [[-0.15, 0], [0.15, 0], [-0.12, -0.08], [0.12, -0.08], [-0.12, 0.08], [0.12, 0.08], [0, -0.1], [0, 0.1]],
});

/** The highest surface over each cell of an area (x0..x1, z0..z1) from a flat list of triangles (x, y, z of each
 *  corner, nine numbers a triangle), as a ray down from above would first meet it; NaN where there is none. */
export function heightMap(tri, x0, x1, z0, z1, cell = STAND_ON.cell) {
  const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1;
  const h = new Float32Array(nx * nz).fill(NaN);
  for (let t = 0; t + 8 < tri.length; t += 9) {
    const ax = tri[t], ay = tri[t + 1], az = tri[t + 2], bx = tri[t + 3], by = tri[t + 4], bz = tri[t + 5];
    const cx = tri[t + 6], cy = tri[t + 7], cz = tri[t + 8];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / cell));
    const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / cell));
    const k0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / cell));
    const k1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / cell));
    for (let k = k0; k <= k1; k += 1) {
      const z = z0 + k * cell;
      for (let i = i0; i <= i1; i += 1) {
        const x = x0 + i * cell;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const y = u * ay + v * by + (1 - u - v) * cy, j = k * nx + i;
        if (!(h[j] >= y)) h[j] = y;
      }
    }
  }
  return {
    h, nx, nz, x0, z0, cell,
    at(x, z) { const i = Math.round((x - x0) / cell), k = Math.round((z - z0) / cell); return i < 0 || k < 0 || i >= nx || k >= nz ? NaN : h[k * nx + i]; },
  };
}

/** The nearest spot to `want` {x, z} on a model's own surfaces (its triangles in its own metres) where a figure
 *  stands as STAND_ON says, trying each of `o.tries` in turn (a spot must pass it); {x, y, z} with y under the feet,
 *  or null. */
export function standSpot(tri, want, o = {}) {
  const S = Object.assign({}, STAND_ON, o), [rx, rz] = S.reach, pad = 0.2;
  const map = heightMap(tri, want.x - rx - pad, want.x + rx + pad, want.z - rz - pad, want.z + rz + pad, S.cell);
  const fits = (x, z) => {
    let lo = Infinity, hi = -Infinity;
    for (const fx of [-S.feet[0], 0, S.feet[0]]) {
      for (const fz of [-S.feet[1], 0, S.feet[1]]) { const y = map.at(x + fx, z + fz); if (!(y === y)) return null; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    }
    if (hi - lo > S.flat) return null;
    const y = map.at(x, z);
    for (const [lx, lz] of S.legs) { const l = map.at(x + lx, z + lz); if (!(l === l) || l > y + S.knee) return null; }
    return y;
  };
  for (const ok of S.tries || [() => true]) {
    let best = null;
    for (let dz = -rz; dz <= rz + 1e-9; dz += S.cell) {
      const z = want.z + dz;
      for (let dx = -rx; dx <= rx + 1e-9; dx += S.cell) {
        const d = Math.hypot(dx, dz);
        if (best && d >= best.d) continue;
        if (!ok(want.x + dx, z)) continue;
        const y = fits(want.x + dx, z);
        if (y != null) best = { d, x: want.x + dx, y, z };
      }
    }
    if (best) return { x: best.x, y: best.y, z: best.z };
  }
  return null;
}
