// harness/amazing3d/studio/land-core.js - GENERATED: landscapes from a seed: layers, ground, painting and scatter.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
export const LAND_VERSION = '1.0.0';
export const LAND_FORMAT = 'amazing3d-land-1';
export const LOOKS = ['leaves', 'grass', 'ground'];

export const LAYERS = ['grass', 'dirt', 'rock', 'sand', 'mud', 'snow'];
export const GROUND = {
  grass: { name: 'Grass', metres: 2, tint: [0.66, 1.0, 0.46], source: 'Leafy Grass, Charlotte Baglioni' },
  dirt: { name: 'Dirt', metres: 3.15, tint: [1, 1, 1], source: 'Forest Ground 04, Rob Tuytel and Rico Cilliers' },
  rock: { name: 'Rock', metres: 3, tint: [0.92, 0.94, 0.92], source: 'Mossy Rock, Rob Tuytel' },
  sand: { name: 'Sand', metres: 15, tint: [1.02, 1, 0.94], source: 'Coast Sand 01, Rob Tuytel' },
  mud: { name: 'Mud', metres: 1.3, tint: [0.9, 0.9, 0.86], source: 'Brown Mud 03, Rob Tuytel' },
  snow: { name: 'Snow', metres: 2, tint: [1, 1, 1.03], source: 'Snow 01, Rob Tuytel' },
};


export function seeded(seed) {
  let t = seed >>> 0;
  return () => { t = (t + 0x6D2B79F5) >>> 0; let x = t; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

const GRAD = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
export function simplex2(seed) {
  const rand = seeded(seed), p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  const perm = new Uint8Array(512), pm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm[i] = perm[i] % 12; }
  return (xin, yin) => {
    const s = (xin + yin) * F2, i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2, x0 = xin - i + t, y0 = yin - j + t;
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n = 0, c, g;
    c = 0.5 - x0 * x0 - y0 * y0; if (c > 0) { g = GRAD[pm[ii + perm[jj]]]; c *= c; n += c * c * (g[0] * x0 + g[1] * y0); }
    c = 0.5 - x1 * x1 - y1 * y1; if (c > 0) { g = GRAD[pm[ii + i1 + perm[jj + j1]]]; c *= c; n += c * c * (g[0] * x1 + g[1] * y1); }
    c = 0.5 - x2 * x2 - y2 * y2; if (c > 0) { g = GRAD[pm[ii + 1 + perm[jj + 1]]]; c *= c; n += c * c * (g[0] * x2 + g[1] * y2); }
    return 70 * n;
  };
}


const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const cellOf = (land) => land.size / (land.res - 1);
const xOf = (land, i) => -land.size / 2 + i * cellOf(land);

export function newLand(o = {}) {
  const size = clamp(Math.round(o.size || 256), 16, 2048), res = clamp(Math.round(o.res || 257), 17, 513);
  const land = {
    format: LAND_FORMAT, version: LAND_VERSION, name: String(o.name || 'Untitled land').slice(0, 80), size, res,
    seed: (o.seed >>> 0) || 1, h: new Float32Array(res * res), w: new Uint8Array(res * res * 8),
    water: { on: false, level: 0, colour: '#2d5a63' }, snowline: null, style: 'meadow', scatter: [], preset: o.preset || null,
    look: {},
  };
  for (let k = 0; k < res * res; k++) land.w[k * 8] = 255;
  return land;
}

export function noiseLayers(land, o = {}) {
  const n = simplex2((land.seed + (o.salt || 0)) >>> 0), height = o.height == null ? 10 : o.height, scale = o.scale || 100;
  const octaves = o.octaves || 5, gain = o.gain || 0.5, N = land.res;
  let norm = 0; for (let k = 0, a = 1; k < octaves; k++, a *= gain) norm += a;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = xOf(land, i) / scale, z = xOf(land, j) / scale;
    let sum = 0;
    for (let k = 0, a = 1, f = 1; k < octaves; k++, a *= gain, f *= 2.03) {
      let v = n(x * f + k * 17.3, z * f - k * 9.1);
      if (o.ridged) { v = 1 - Math.abs(v); v = v * v * 2 - 1; }
      sum += a * v;
    }
    land.h[j * N + i] += (sum / norm) * height * 0.5;
  }
  return land;
}

export function diamondSquare(land, o = {}) {
  const random = seeded((land.seed ^ 0x5bd1e995) + (o.salt || 0)), N = land.res;
  let segments = 1; while (segments < N) segments *= 2;
  const size = segments + 1, map = [];
  let smoothing = o.height == null ? 10 : o.height;
  for (let i = 0; i <= segments; i++) map[i] = new Float64Array(segments + 1);
  for (let l = segments; l >= 2; l /= 2) {
    const half = Math.round(l * 0.5), whole = Math.round(l);
    smoothing /= 2;
    for (let x = 0; x < segments; x += whole) for (let y = 0; y < segments; y += whole) {
      const d = random() * smoothing * 2 - smoothing;
      map[x + half][y + half] = (map[x][y] + map[x + whole][y] + map[x][y + whole] + map[x + whole][y + whole]) * 0.25 + d;
    }
    for (let x = 0; x < segments; x += half) for (let y = (x + half) % l; y < segments; y += l) {
      const d = random() * smoothing * 2 - smoothing;
      const avg = (map[(x - half + size) % size][y] + map[(x + half) % size][y] + map[x][(y + half) % size] + map[x][(y - half + size) % size]) * 0.25 + d;
      map[x][y] = avg;
      if (x === 0) map[segments][y] = avg;
      if (y === 0) map[x][segments] = avg;
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) land.h[j * N + i] += map[i][j];
  return land;
}

export function fault(land, o = {}) {
  const random = seeded((land.seed ^ 0x27d4eb2d) + (o.salt || 0)), N = land.res;
  const d = Math.sqrt(2) * (N - 1), iterations = Math.round(o.iterations || d * 0.4);
  const displacement = (o.height == null ? 10 : o.height) * 0.5 / iterations, smoothD = o.soft || 2;
  for (let k = 0; k < iterations; k++) {
    const v = random(), a = Math.sin(v * Math.PI * 2), b = Math.cos(v * Math.PI * 2), c = random() * d - d * 0.5;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const dist = a * (i - (N - 1) / 2) + b * (j - (N - 1) / 2) - c;
      land.h[j * N + i] += dist > smoothD ? displacement : dist < -smoothD ? -displacement : Math.sin(dist / smoothD * Math.PI / 2) * displacement;
    }
  }
  return land;
}

export const SHAPES = {
  hill: (x) => 1 - x * x * (3 - 2 * x),
  mesa: (x) => 1.25 * Math.min(0.8, Math.exp(-(x * x) * 4)),
  dome: (x) => 1 - x * x,
  volcano: (x) => 0.94 - 0.32 * (Math.abs(2 * x) + Math.cos(2 * Math.PI * Math.abs(x) + 0.4)),
};

export function influence(land, x, z, r, h, shape) {
  const f = SHAPES[shape || 'hill'] || SHAPES.hill, N = land.res, c = cellOf(land);
  const i0 = Math.max(0, Math.floor((x - r + land.size / 2) / c)), i1 = Math.min(N - 1, Math.ceil((x + r + land.size / 2) / c));
  const j0 = Math.max(0, Math.floor((z - r + land.size / 2) / c)), j1 = Math.min(N - 1, Math.ceil((z + r + land.size / 2) / c));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = xOf(land, i) - x, dz = xOf(land, j) - z, d = Math.sqrt(dx * dx + dz * dz) / r;
    if (d >= 1) continue;
    land.h[j * N + i] += f(d) * h * (1 - d * d * d);
  }
  return land;
}

export function hills(land, o = {}) {
  const random = seeded((land.seed ^ 0x165667b1) + (o.salt || 0));
  const count = o.count || 40, r = o.radius || [20, 60], h = o.height || [2, 8], half = land.size / 2;
  for (let k = 0; k < count; k++) {
    let u = random(), v = random();
    if (o.centred) { u = 0.5 + (u - 0.5) * random(); v = 0.5 + (v - 0.5) * random(); }
    influence(land, (u * 2 - 1) * half, (v * 2 - 1) * half, r[0] + random() * (r[1] - r[0]), (h[0] + random() * (h[1] - h[0])) * (o.sink ? -1 : 1), o.shape || 'hill');
  }
  return land;
}

export function smooth(land, passes = 1, weight = 0) {
  const N = land.res, tmp = new Float32Array(land.h.length), w = 1 / (1 + weight);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let sum = 0, c = 0;
      for (let n = -1; n <= 1; n++) for (let m = -1; m <= 1; m++) {
        const ii = i + m, jj = j + n;
        if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
        sum += land.h[jj * N + ii]; c++;
      }
      tmp[j * N + i] = sum / c;
    }
    for (let k = 0; k < tmp.length; k++) land.h[k] = (tmp[k] + land.h[k] * weight) * w;
  }
  return land;
}

export function stretch(land, lo, hi) {
  let a = Infinity, b = -Infinity;
  for (const v of land.h) { if (v < a) a = v; if (v > b) b = v; }
  const k = b > a ? (hi - lo) / (b - a) : 0;
  for (let i = 0; i < land.h.length; i++) land.h[i] = lo + (land.h[i] - a) * k;
  return land;
}

export function raiseEdges(land, metres, height) {
  const N = land.res, half = land.size / 2;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const e = half - Math.max(Math.abs(xOf(land, i)), Math.abs(xOf(land, j)));
    if (e >= metres) continue;
    land.h[j * N + i] += height * smoothstep(1, 0, e / metres);
  }
  return land;
}

export function erode(land, o = {}) {
  const N = land.res, c = cellOf(land), talus = (o.talus || 0.8) * c, iterations = o.iterations || 20, rate = o.rate || 0.35;
  const h = land.h, nb = [-1, 1, -N, N];
  for (let it = 0; it < iterations; it++) {
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i;
      let low = -1, drop = talus;
      for (const d of nb) { const dd = h[k] - h[k + d]; if (dd > drop) { drop = dd; low = k + d; } }
      if (low < 0) continue;
      const move = (drop - talus) * rate * 0.5;
      h[k] -= move; h[low] += move;
    }
  }
  return land;
}

export function basin(land, x, z, r, depth) {
  let rim = 0, n = 0;
  for (let a = 0; a < 24; a++) { rim += heightAt(land, x + Math.cos(a / 24 * Math.PI * 2) * r, z + Math.sin(a / 24 * Math.PI * 2) * r); n++; }
  rim /= n;
  const N = land.res, c = cellOf(land);
  const i0 = Math.max(0, Math.floor((x - r * 1.4 + land.size / 2) / c)), i1 = Math.min(N - 1, Math.ceil((x + r * 1.4 + land.size / 2) / c));
  const j0 = Math.max(0, Math.floor((z - r * 1.4 + land.size / 2) / c)), j1 = Math.min(N - 1, Math.ceil((z + r * 1.4 + land.size / 2) / c));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = xOf(land, i) - x, dz = xOf(land, j) - z, d = Math.sqrt(dx * dx + dz * dz) / r;
    if (d >= 1.4) continue;
    const bed = rim - depth * (1 - smoothstep(0, 1, d) ** 0.8) + (d > 1 ? (d - 1) * 2 : 0);
    const k = j * N + i, blend = smoothstep(1.4, 0.9, d);
    land.h[k] = land.h[k] * (1 - blend) + Math.min(land.h[k], bed) * blend;
  }
  return rim;
}

export function channel(land, points, width, depth) {
  const N = land.res;
  let bed = Infinity;
  for (let s = 0; s < points.length - 1; s++) for (let t = 0; t <= 10; t++) {
    const [ax, az] = points[s], [bx, bz] = points[s + 1];
    bed = Math.min(bed, heightAt(land, ax + (bx - ax) * t / 10, az + (bz - az) * t / 10));
  }
  bed -= depth;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = xOf(land, i), z = xOf(land, j);
    let best = Infinity;
    for (let s = 0; s < points.length - 1; s++) {
      const [ax, az] = points[s], [bx, bz] = points[s + 1], vx = bx - ax, vz = bz - az;
      const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1), 0, 1);
      const dx = x - ax - vx * t, dz = z - az - vz * t;
      best = Math.min(best, Math.sqrt(dx * dx + dz * dz));
    }
    const d = best / (width / 2);
    if (d >= 3) continue;
    const k = j * N + i, cut = bed + (d <= 1 ? (d * d) * depth * 0.5 : depth * 0.5 + (d - 1) * depth);
    land.h[k] = Math.min(land.h[k], land.h[k] * smoothstep(1, 3, d) + cut * (1 - smoothstep(1, 3, d)));
  }
  return bed;
}

export function heightAt(land, x, z) {
  const N = land.res, c = cellOf(land);
  const fx = clamp((x + land.size / 2) / c, 0, N - 1), fz = clamp((z + land.size / 2) / c, 0, N - 1);
  const i = Math.min(N - 2, Math.floor(fx)), j = Math.min(N - 2, Math.floor(fz)), u = fx - i, v = fz - j, h = land.h;
  const a = h[j * N + i], b = h[j * N + i + 1], d = h[(j + 1) * N + i], e = h[(j + 1) * N + i + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v;
}

export function slopeAt(land, x, z) {
  const c = cellOf(land);
  const gx = (heightAt(land, x + c, z) - heightAt(land, x - c, z)) / (2 * c), gz = (heightAt(land, x, z + c) - heightAt(land, x, z - c)) / (2 * c);
  return Math.sqrt(gx * gx + gz * gz);
}

function slopeIJ(land, i, j) {
  const N = land.res, c = cellOf(land), h = land.h;
  const gx = (h[j * N + Math.min(N - 1, i + 1)] - h[j * N + Math.max(0, i - 1)]) / (2 * c);
  const gz = (h[Math.min(N - 1, j + 1) * N + i] - h[Math.max(0, j - 1) * N + i]) / (2 * c);
  return Math.sqrt(gx * gx + gz * gz);
}

export function autoPaint(land) {
  const N = land.res, n = simplex2((land.seed ^ 0x9e3779b9) >>> 0), wet = land.style === 'swamp' ? 4 : 3;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, s = slopeIJ(land, i, j), h = land.h[k], x = xOf(land, i), z = xOf(land, j);
    const wv = [0, 0, 0, 0, 0, 0];
    const rock = smoothstep(0.62, 1.05, s + n(x / 11, z / 11) * 0.08);
    const above = land.water.on ? h - land.water.level : 99;
    const band = land.style === 'swamp' ? [0.08, 0.5] : [0.15, 0.9];
    const shore = land.water.on ? 1 - smoothstep(band[0], band[1], above + n(x / 6, z / 6) * 0.15) : 0;
    const snow = land.snowline != null ? smoothstep(land.snowline - 3, land.snowline + 3, h + n(x / 9, z / 9) * 2) * (1 - rock * 0.5) : 0;
    const patch = smoothstep(0.25, 0.65, n(x / 38, z / 38) * 0.7 + n(x / 9, z / 9) * 0.3);
    wv[2] = rock;
    wv[wet] = shore * (1 - rock);
    if (land.style === 'swamp' && !land.water.on) wv[4] = 0.3;
    wv[5] = snow * (1 - shore);
    const left = Math.max(0, 1 - wv[2] - wv[wet] - wv[5]);
    wv[1] += left * patch * 0.75 + (land.style === 'swamp' ? left * 0.15 : 0);
    wv[0] += Math.max(0, left - wv[1]);
    let sum = 0; for (const v of wv) sum += v;
    for (let l = 0; l < 6; l++) land.w[k * 8 + l] = Math.round(255 * wv[l] / (sum || 1));
  }
  return land;
}

export function brush(land, b) {
  const N = land.res, c = cellOf(land), r = Math.max(c, b.r || 8), x = b.x || 0, z = b.z || 0, amt = b.strength == null ? 0.5 : b.strength;
  const i0 = Math.max(0, Math.floor((x - r + land.size / 2) / c)), i1 = Math.min(N - 1, Math.ceil((x + r + land.size / 2) / c));
  const j0 = Math.max(0, Math.floor((z - r + land.size / 2) / c)), j1 = Math.min(N - 1, Math.ceil((z + r + land.size / 2) / c));
  const layer = LAYERS.indexOf(b.layer);
  if (b.tool === 'paint' && layer < 0) throw new Error('no ground layer ' + b.layer);
  const old = b.tool === 'smooth' ? land.h.slice() : null;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = xOf(land, i) - x, dz = xOf(land, j) - z, d = Math.sqrt(dx * dx + dz * dz) / r;
    if (d >= 1) continue;
    const f = 0.5 + 0.5 * Math.cos(d * Math.PI), k = j * N + i;
    if (b.tool === 'raise') land.h[k] += amt * f;
    else if (b.tool === 'lower') land.h[k] -= amt * f;
    else if (b.tool === 'flatten') land.h[k] += ((b.level == null ? 0 : b.level) - land.h[k]) * clamp(amt, 0, 1) * f;
    else if (b.tool === 'smooth') {
      let sum = 0, n = 0;
      for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const ii = i + p, jj = j + q; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue; sum += old[jj * N + ii]; n++; }
      land.h[k] += (sum / n - land.h[k]) * clamp(amt, 0, 1) * f;
    } else if (b.tool === 'paint') {
      const add = clamp(amt, 0, 1) * f, o = k * 8;
      let sum = 0;
      for (let l = 0; l < 6; l++) { const v = land.w[o + l] / 255 * (1 - add) + (l === layer ? add : 0); land.w[o + l] = Math.round(v * 255); sum += land.w[o + l]; }
      if (sum === 0) land.w[o + layer] = 255;
    } else throw new Error('no brush tool ' + b.tool);
  }
  return { i0, i1, j0, j1 };
}

export function scatterPlan(land, rules, seed, cap = 20000) {
  const out = [], random = seeded((seed >>> 0) || land.seed), half = land.size / 2, N = land.res, c = cellOf(land);
  for (const rule of (rules || []).slice().sort((a, b) => (a.per100 || 1) - (b.per100 || 1))) {
    const want = Math.min(cap - out.length, Math.round((rule.per100 || 1) * land.size * land.size / 100));
    const apart = rule.apart || 0, cell = Math.max(apart, 0.5), grid = new Map(), on = (rule.on || ['grass']).map((l) => LAYERS.indexOf(l));
    for (let tries = 0, got = 0; got < want && tries < want * 4; tries++) {
      const x = (random() * 2 - 1) * half * 0.995, z = (random() * 2 - 1) * half * 0.995;
      if (slopeAt(land, x, z) > (rule.slope == null ? 0.6 : rule.slope)) continue;
      const y = heightAt(land, x, z);
      if (land.water.on && y - land.water.level < (rule.dry == null ? 0.3 : rule.dry)) continue;
      if (rule.wet != null && (!land.water.on || y - land.water.level > rule.wet || y < land.water.level - 0.4)) continue;
      const i = Math.round((x + half) / c), j = Math.round((z + half) / c), o = (clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)) * 8;
      let g = 0; for (const l of on) g += land.w[o + l];
      if (g < 128 * (0.5 + random())) continue;
      if (apart) {
        const gx = Math.floor(x / cell), gz = Math.floor(z / cell);
        let near = false;
        for (let p = -1; p <= 1 && !near; p++) for (let q = -1; q <= 1 && !near; q++) for (const [ox, oz] of grid.get((gx + p) + ',' + (gz + q)) || []) if ((ox - x) ** 2 + (oz - z) ** 2 < apart * apart) { near = true; break; }
        if (near) continue;
        const key = gx + ',' + gz; if (!grid.has(key)) grid.set(key, []); grid.get(key).push([x, z]);
      }
      const sc = rule.scale || [0.8, 1.2];
      out.push({ kind: rule.kind, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, s: Math.round((sc[0] + random() * (sc[1] - sc[0])) * 100) / 100, r: Math.round(random() * 628) / 100 });
      got++;
    }
  }
  return out;
}

export function grassSpots(land, perM2 = 1.2, cap = 60000, seed) {
  const random = seeded(((seed >>> 0) || land.seed) ^ 0x3c6ef372), N = land.res, half = land.size / 2, c = cellOf(land);
  const want = Math.min(cap, Math.round(perM2 * land.size * land.size)), out = new Float32Array(want * 4);
  let got = 0;
  for (let tries = 0; got < want && tries < want * 3; tries++) {
    const x = (random() * 2 - 1) * half, z = (random() * 2 - 1) * half;
    const i = clamp(Math.round((x + half) / c), 0, N - 1), j = clamp(Math.round((z + half) / c), 0, N - 1), g = land.w[(j * N + i) * 8] / 255;
    if (random() > g * g) continue;
    const y = heightAt(land, x, z);
    if (land.water.on && y < land.water.level + 0.05) continue;
    out.set([x, y, z, 0.6 + random() * 0.7 * (0.5 + g * 0.5)], got * 4); got++;
  }
  return out.subarray(0, got * 4);
}

export function grassNear(land, x, z, radius = 60, perM2 = 3, cap = 60000) {
  const N = land.res, half = land.size / 2, c = cellOf(land), r2 = radius * radius, out = new Float32Array(cap * 4);
  let got = 0;
  const x0 = Math.max(-half, Math.floor(x - radius)), x1 = Math.min(half - 1, Math.ceil(x + radius));
  const z0 = Math.max(-half, Math.floor(z - radius)), z1 = Math.min(half - 1, Math.ceil(z + radius));
  for (let gz = z0; gz <= z1 && got < cap; gz++) for (let gx = x0; gx <= x1 && got < cap; gx++) {
    const dx = gx + 0.5 - x, dz = gz + 0.5 - z;
    if (dx * dx + dz * dz > r2) continue;
    const i = clamp(Math.round((gx + 0.5 + half) / c), 0, N - 1), j = clamp(Math.round((gz + 0.5 + half) / c), 0, N - 1), g = land.w[(j * N + i) * 8] / 255;
    if (g < 0.05) continue;
    let hsh = Math.imul(gx * 73856093 ^ gz * 19349663 ^ land.seed, 0x9E3779B1) >>> 0;
    const rnd = () => { hsh = (hsh + 0x6D2B79F5) >>> 0; let t = hsh; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const fade = 1 - smoothstep(0.35, 1, Math.sqrt(dx * dx + dz * dz) / radius);
    const n = perM2 * g * g * fade, k = Math.floor(n) + (rnd() < n - Math.floor(n) ? 1 : 0);
    for (let q = 0; q < k && got < cap; q++) {
      const px = gx + rnd(), pz = gz + rnd(), y = heightAt(land, px, pz);
      if (land.water.on && y < land.water.level + 0.05) continue;
      if (slopeAt(land, px, pz) > 0.9) continue;
      out.set([px, y, pz, 0.7 + rnd() * 0.6], got * 4); got++;
    }
  }
  return out.subarray(0, got * 4);
}

export function grassMesh(THREE, spots, o = {}) {
  const blades = o.phone ? 4 : 7, r = seeded(99), pos = [], col = [], base = new THREE.Color(o.base || '#647f32'), tip = new THREE.Color(o.tip || '#b9c870');
  for (let b = 0; b < blades; b++) {
    const a = r() * Math.PI * 2, lean = 0.12 + r() * 0.25, hgt = 0.32 + r() * 0.3, w = 0.025 + r() * 0.02, ox = (r() - 0.5) * 0.18, oz = (r() - 0.5) * 0.18;
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz * w, pz = dx * w, seg = 3, pts = [];
    for (let k = 0; k <= seg; k++) { const t = k / seg, bend = lean * t * t * hgt * 2; pts.push([ox + dx * bend, hgt * t, oz + dz * bend, 1 - t * 0.92]); }
    for (let k = 0; k < seg; k++) {
      const [x0, y0, z0, s0] = pts[k], [x1, y1, z1, s1] = pts[k + 1];
      const L0 = [x0 - px * s0, y0, z0 - pz * s0], R0 = [x0 + px * s0, y0, z0 + pz * s0], L1 = [x1 - px * s1, y1, z1 - pz * s1], R1 = [x1 + px * s1, y1, z1 + pz * s1];
      pos.push(...L0, ...R0, ...R1, ...L0, ...R1, ...L1);
      const c0 = base.clone().lerp(tip, k / seg), c1 = base.clone().lerp(tip, (k + 1) / seg);
      col.push(...c0.toArray(), ...c0.toArray(), ...c1.toArray(), ...c0.toArray(), ...c1.toArray(), ...c1.toArray());
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal; for (let k = 0; k < nrm.count; k++) nrm.setXYZ(k, 0, 1, 0);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  const uTime = { value: 0 }, uWind = { value: new THREE.Vector2(0.6, 0.2) };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime; sh.uniforms.uWind = uWind;
    sh.vertexShader = 'uniform float uTime;\nuniform vec2 uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
      '#include <begin_vertex>',
      'vec2 gP = vec2(instanceMatrix[3].x, instanceMatrix[3].z);',
      'float gust = 0.55 + 0.45 * sin(dot(gP, vec2(0.031, 0.022)) - uTime * 0.9) * sin(dot(gP, vec2(-0.013, 0.027)) + uTime * 0.37);',
      'float gW = (sin(uTime * 2.1 + gP.x * 0.35 + gP.y * 0.21) * 0.6 + sin(uTime * 3.7 + gP.x * 0.9) * 0.25 + 0.6) * gust;',
      'float gH = position.y * position.y * 4.0;',
      'transformed.xz += uWind * gW * gH * 0.6;',
      'transformed.y -= length(uWind) * gW * gH * 0.12;',
    ].join('\n'));
    if (o.litBacks) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  mat.customProgramCacheKey = () => 'amazing3d-land-grass-1' + (o.litBacks ? 'b' : '');
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, o.capacity || spots.length / 4));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tc = new THREE.Color();
  mesh.userData.set = (list) => {
    const n = Math.min(mesh.instanceMatrix.count, list.length / 4);
    for (let k = 0; k < n; k++) {
      const x = list[k * 4], z = list[k * 4 + 2], s = list[k * 4 + 3], a = (Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      p.set(x, list[k * 4 + 1] - 0.02, z); q.setFromAxisAngle(up, a * 6.283); sc.set(s, s * (0.85 + Math.abs(a) * 0.45), s);
      mesh.setMatrixAt(k, m.compose(p, q, sc));
      if (o.tint) mesh.setColorAt(k, tc.setRGB(...o.tint(x, z, a)));
    }
    if (o.tint && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
    return n;
  };
  mesh.userData.set(spots);
  mesh.name = 'grass'; mesh.receiveShadow = true; mesh.castShadow = false;
  mesh.userData.wind = (t, wx, wz) => { uTime.value = t; if (wx != null) uWind.value.set(wx, wz); };
  mesh.userData.dispose = () => { geo.dispose(); mat.dispose(); mesh.dispose(); };
  return mesh;
}


const MEADOW = [
  { kind: 'bush', per100: 0.12, apart: 4, on: ['grass', 'dirt'], slope: 0.45, scale: [0.7, 1.3] },
  { kind: 'rock', per100: 0.05, apart: 6, on: ['dirt', 'rock', 'grass'], slope: 1.2, scale: [0.5, 1.6] },
];
const WOOD = [
  { kind: 'tree', per100: 0.2, apart: 6, on: ['grass', 'dirt'], slope: 0.45, scale: [0.8, 1.25] },
  { kind: 'pine', per100: 0.1, apart: 5, on: ['grass', 'dirt', 'rock'], slope: 0.6, scale: [0.8, 1.3] },
];

export const PRESETS = {
  field: {
    name: 'Field', about: 'Gentle open farmland with a soft rise at the edges.', size: 256,
    make(L) { noiseLayers(L, { height: 3, scale: 140, octaves: 4 }); noiseLayers(L, { height: 0.6, scale: 18, octaves: 3, salt: 3 }); raiseEdges(L, 50, 6); smooth(L, 2); },
    scatter: MEADOW.concat([{ kind: 'tree', per100: 0.012, apart: 14, on: ['grass'], slope: 0.3, scale: [0.9, 1.3] }]),
  },
  hills: {
    name: 'Rolling hills', about: 'Green hills with wooded slopes and rock where it is steep.', size: 384,
    make(L) { noiseLayers(L, { height: 34, scale: 170, octaves: 5 }); hills(L, { count: 26, radius: [30, 90], height: [3, 10] }); erode(L, { iterations: 14, talus: 0.7 }); smooth(L, 1); },
    scatter: MEADOW.concat(WOOD),
  },
  pond: {
    name: 'Pond', about: 'A still pond in a hollow, sand and reeds at its edge.', size: 256,
    make(L) { noiseLayers(L, { height: 4, scale: 120, octaves: 4 }); raiseEdges(L, 60, 7); smooth(L, 1); const rim = basin(L, 0, 0, 42, 4.5); smooth(L, 2); L.water = { on: true, level: rim - 0.9, colour: '#2d5a63' }; },
    scatter: MEADOW.concat([{ kind: 'reed', per100: 3, on: ['sand', 'mud', 'grass'], wet: 0.6, slope: 0.6, scale: [0.7, 1.2] }, { kind: 'tree', per100: 0.03, apart: 9, on: ['grass'], slope: 0.35, dry: 1.5, scale: [0.9, 1.3] }]),
  },
  river: {
    name: 'River valley', about: 'A river winding through a valley between low hills.', size: 384,
    make(L) {
      noiseLayers(L, { height: 18, scale: 150, octaves: 5 }); raiseEdges(L, 120, 14);
      const r = seeded(L.seed ^ 77), half = L.size / 2, pts = [];
      for (let k = 0; k <= 8; k++) pts.push([-half * 1.05 + k * half * 2.1 / 8, (r() - 0.5) * half * 0.5 + Math.sin(k * 1.3) * half * 0.18]);
      const bed = channel(L, pts, 16, 2.4); smooth(L, 2); L.water = { on: true, level: bed + 1.6, colour: '#2a5560' };
    },
    scatter: MEADOW.concat(WOOD.map((w) => Object.assign({}, w, { dry: 2 }))).concat([{ kind: 'reed', per100: 2, on: ['sand', 'mud', 'grass'], wet: 0.5, slope: 0.7 }]),
  },
  swamp: {
    name: 'Swamp', about: 'Low wet ground: pools, mud and ferns.', size: 256,
    make(L) { L.style = 'swamp'; noiseLayers(L, { height: 2.6, scale: 50, octaves: 5 }); noiseLayers(L, { height: 1.2, scale: 14, octaves: 3, salt: 5 }); smooth(L, 1); let m = 0; for (const v of L.h) m += v; L.water = { on: true, level: m / L.h.length + 0.1, colour: '#3b4a2c' }; },
    scatter: [
      { kind: 'fern', per100: 0.8, apart: 1.5, on: ['grass', 'dirt', 'mud'], dry: 0.1, slope: 0.6, scale: [0.6, 1.2] },
      { kind: 'reed', per100: 4, on: ['mud', 'grass'], wet: 0.5, slope: 0.7 },
      { kind: 'tree', per100: 0.03, apart: 10, on: ['grass', 'dirt'], dry: 0.4, slope: 0.4, scale: [0.8, 1.1] },
    ],
  },
  pass: {
    name: 'Mountain pass', about: 'A road through a high pass: ridges, scree and snow on the tops.', size: 512,
    make(L) {
      noiseLayers(L, { height: 110, scale: 210, octaves: 6, ridged: true }); raiseEdges(L, 160, 40);
      channel(L, [[-L.size * 0.55, -20], [-60, 10], [0, -8], [70, 14], [L.size * 0.55, -6]], 26, 6); erode(L, { iterations: 24, talus: 0.75 }); smooth(L, 1);
      let a = Infinity, b = -Infinity; for (const v of L.h) { if (v < a) a = v; if (v > b) b = v; } L.snowline = a + (b - a) * 0.62;
    },
    scatter: [{ kind: 'pine', per100: 0.06, apart: 6, on: ['grass', 'dirt'], slope: 0.6, scale: [0.8, 1.4] }, { kind: 'rock', per100: 0.12, apart: 3, on: ['rock', 'dirt'], slope: 1.5, scale: [0.6, 2.2] }],
  },
};

export function makePreset(name, seed, o = {}) {
  const P = PRESETS[name];
  if (!P) throw new Error('no ready land ' + name);
  const size = o.size || P.size, res = o.res || (size >= 512 ? 385 : 257);
  const land = newLand({ size, res, seed, name: P.name, preset: name });
  P.make(land);
  autoPaint(land);
  land.scatter = scatterPlan(land, P.scatter, seed, o.cap);
  return land;
}


export const COLOUR_WORDS = {
  purple: '#7a3fa0', violet: '#8a55c8', lilac: '#b49ad8', lavender: '#a990d0', magenta: '#b0307e', pink: '#d27aa0', rose: '#c8607a',
  red: '#a8302a', crimson: '#9a1e30', scarlet: '#c02a24', orange: '#d0782a', amber: '#c8901e', gold: '#c9a227', golden: '#c9a227',
  yellow: '#d2c040', lime: '#9cc23a', green: '#4f7a32', emerald: '#2f8a52', olive: '#6e7a32', teal: '#2a8080', turquoise: '#36a6a0',
  cyan: '#3aa8c0', blue: '#2f5fa8', azure: '#4a8ad0', navy: '#22305e', indigo: '#3a3a8a', white: '#e8ebe8', silver: '#b8bec4',
  grey: '#8a8e90', gray: '#8a8e90', black: '#22221e', brown: '#6a4a2a', copper: '#a8642e', rust: '#8e4424', autumn: '#c0652a',
  blood: '#7a1418', ash: '#9a968e', bone: '#d8d0bc', jade: '#3c9a6a', ruby: '#9a1a3a', sapphire: '#2a4aa0',
};
const SUBJECTS = {
  leaves: ['tree', 'trees', 'forest', 'forests', 'wood', 'woods', 'woodland', 'leaves', 'foliage', 'canopy', 'pine', 'pines', 'oak', 'oaks', 'birch', 'birches', 'bush', 'bushes', 'shrub', 'shrubs'],
  grass: ['grass', 'grasses', 'grassland', 'meadow', 'meadows', 'lawn', 'turf', 'moss'],
  water: ['water', 'river', 'rivers', 'stream', 'creek', 'lake', 'lakes', 'pond', 'ponds', 'pool', 'pools', 'sea', 'swamp', 'marsh', 'bog'],
  ground: ['ground', 'earth', 'soil', 'dirt', 'sand', 'sands', 'mud', 'clay', 'dust'],
};
const SHAPE_WORDS = {
  valley: ['valley', 'valleys', 'vale', 'dale', 'glen', 'hollow'], hills: ['hill', 'hills', 'hilly', 'rolling', 'downs', 'knolls'],
  mountains: ['mountain', 'mountains', 'mountainous', 'peak', 'peaks', 'alpine', 'ridge', 'ridges', 'summit', 'summits', 'highlands'],
  river: ['river', 'rivers', 'stream', 'streams', 'creek', 'brook'], lake: ['lake', 'lakes', 'loch', 'lagoon'], pond: ['pond', 'ponds', 'pool', 'pools'],
  swamp: ['swamp', 'swamps', 'marsh', 'marshes', 'bog', 'bogs', 'wetland', 'wetlands', 'fen', 'mire', 'bayou'],
  field: ['field', 'fields', 'meadow', 'meadows', 'plain', 'plains', 'farmland', 'flat', 'flats', 'prairie', 'pasture', 'grassland'],
  canyon: ['canyon', 'canyons', 'gorge', 'ravine', 'cliff', 'cliffs', 'chasm'], island: ['island', 'islands', 'isle', 'islet'],
  dunes: ['dune', 'dunes', 'desert', 'deserts'], mesa: ['mesa', 'mesas', 'plateau', 'butte', 'tableland'], crater: ['crater', 'volcano', 'volcanic', 'caldera'],
  pass: ['pass', 'saddle', 'col'],
};
const PIECE_WORDS = { tree: ['tree', 'trees', 'oak', 'oaks', 'birch', 'birches', 'wood', 'woods', 'woodland', 'forest', 'forests', 'orchard', 'grove', 'groves'], pine: ['pine', 'pines', 'fir', 'firs', 'conifer', 'conifers', 'evergreen', 'evergreens', 'spruce'], bush: ['bush', 'bushes', 'shrub', 'shrubs', 'hedge', 'hedges', 'thicket', 'scrub'], rock: ['rock', 'rocks', 'boulder', 'boulders', 'stone', 'stones', 'crag', 'crags'], reed: ['reed', 'reeds', 'rush', 'rushes', 'cattail', 'cattails', 'bulrush', 'bulrushes'], fern: ['fern', 'ferns', 'bracken'] };
const MORE = ['dense', 'thick', 'lush', 'many', 'lots', 'full', 'overgrown', 'wooded', 'forested', 'packed', 'crowded', 'deep', 'forest', 'forests', 'woods'];
const LESS = ['few', 'sparse', 'scattered', 'some', 'lone', 'single', 'occasional', 'thin', 'little'];
const NONE = ['no', 'without', 'bare', 'treeless', 'barren', 'none'];
const GROUND_WORDS = { sand: ['sandy', 'beach', 'beaches', 'shore', 'shores', 'sand', 'sands'], rock: ['rocky', 'stony', 'craggy', 'rugged'], mud: ['muddy', 'boggy', 'soggy', 'wet', 'mud'], snow: ['snowy', 'snowcapped', 'snow-capped', 'frozen', 'icy', 'frosty', 'wintry', 'winter', 'ice'], dirt: ['barren', 'dry', 'dusty', 'parched', 'dirt'], grass: ['grassy', 'green', 'lush', 'verdant'] };
const WEATHER_WORDS = { fog: ['misty', 'mist', 'foggy', 'fog', 'hazy', 'haze', 'murky'], rain: ['rain', 'rainy', 'raining', 'drizzle', 'showers'], storm: ['storm', 'stormy', 'thunder', 'thunderstorm', 'lightning'], snow: ['snowing', 'snowfall', 'blizzard', 'snowstorm'], cloudy: ['cloudy', 'overcast', 'grey-sky', 'gloomy'], clear: ['clear', 'sunny', 'bright', 'cloudless'] };
const LIGHT_WORDS = { dusk: ['dusk', 'sunset', 'evening', 'twilight', 'dawn', 'sunrise', 'golden-hour'], night: ['night', 'moonlit', 'midnight', 'nighttime', 'moonlight', 'starlit'], day: ['day', 'daytime', 'noon', 'midday', 'morning', 'afternoon'] };
const SIZE_WORDS = { small: ['small', 'tiny', 'little', 'cosy', 'cozy', 'compact'], big: ['big', 'large', 'huge', 'vast', 'wide', 'enormous', 'giant', 'great', 'sprawling', 'endless'] };
const STRENGTH_WORDS = { soft: ['gentle', 'soft', 'low', 'smooth', 'mild', 'shallow', 'lazy', 'quiet', 'calm'], hard: ['steep', 'tall', 'high', 'towering', 'jagged', 'sharp', 'dramatic', 'deep', 'rugged', 'craggy', 'wild'] };
const QUIET = new Set(['sky', 'skies', 'weather', 'a', 'an', 'the', 'with', 'and', 'of', 'in', 'on', 'at', 'by', 'to', 'from', 'for', 'through', 'between', 'along', 'across', 'around', 'over', 'under', 'near', 'beside', 'into', 'up', 'down', 'plus', 'covered', 'its', 'it', 'that', 'is', 'are', 'there', 'some', 'very', 'really', 'quite', 'bit', 'kind', 'sort', 'like', 'want', 'i', 'me', 'my', 'make', 'build', 'give', 'please', 'land', 'landscape', 'scene', 'place', 'area', 'world', 'board', 'where', 'which', 'has', 'have', 'having', 'full', 'lots', 'lot', 'all', 'everywhere', 'side', 'sides', 'middle', 'centre', 'center', 'edge', 'edges', 'top', 'tops', 'bottom', 'one', 'two', 'three', 'running', 'winding', 'flowing', 'cutting', 'down', 'off', 'out', 'colored', 'coloured', 'color', 'colour', 'tinted', 'shades', 'shade', 'leaved', 'leafed', 'with', 'also', 'but', 'just', 'or', 'own', 'version', 'look', 'looks', 'looking', 'feel', 'style', 'kinda', 'maybe', 'hey', 'okay', 'ok', 'then', 'this', 'these', 'those', 'be', 'should', 'would', 'could', 'can', 'will']);
const find = (table, w) => Object.keys(table).find((k) => table[k].includes(w));

export function readDescription(text) {
  const words = String(text || '').toLowerCase().replace(/[^a-z\s'-]/g, ' ').split(/\s+/).map((w) => w.replace(/^'+|'+$/g, '')).filter(Boolean);
  const plan = { shapes: [], size: null, strength: 1, look: {}, water: null, pieces: {}, ground: [], weather: null, light: null, understood: [], unknown: [] };
  const used = new Array(words.length).fill(false);
  const mark = (i, phrase) => { used[i] = true; if (phrase) plan.understood.push(phrase); };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const col = COLOUR_WORDS[w];
    if (col) {
      for (let j = i + 1; j < Math.min(words.length, i + 4); j++) {
        const subj = find(SUBJECTS, words[j]);
        if (subj) { if (subj === 'water') plan.water = col; else plan.look[subj] = col; mark(i, w + ' ' + (subj === 'leaves' ? 'leaves' : subj)); break; }
      }
      if (!used[i]) { plan.look.leaves = plan.look.leaves || col; mark(i, w + ' leaves'); }
      continue;
    }
    if (NONE.includes(w) || MORE.includes(w) || LESS.includes(w)) {
      const k = NONE.includes(w) ? 0 : MORE.includes(w) ? 3 : 0.35;
      for (let j = i + 1; j < Math.min(words.length, i + 4); j++) {
        const piece = find(PIECE_WORDS, words[j]);
        if (piece) { plan.pieces[piece] = k; mark(i, w + ' ' + words[j]); used[j] = true; if (piece === 'tree' && k === 0) plan.pieces.pine = 0; break; }
      }
      if (!used[i] && (w === 'forest' || w === 'forests' || w === 'woods' || w === 'wooded' || w === 'forested')) { plan.pieces.tree = Math.max(plan.pieces.tree || 0, 3); mark(i, 'a forest'); }
      if (!used[i] && (w === 'barren' || w === 'bare')) { plan.pieces.tree = 0; plan.pieces.pine = 0; plan.pieces.bush = 0; plan.ground.push('dirt'); mark(i, 'barren'); }
      if (!used[i] && (w === 'lush' || w === 'thick' || w === 'dense' || w === 'overgrown')) { plan.ground.push('grass'); plan.pieces.bush = Math.max(plan.pieces.bush || 0, 2); mark(i, w); }
      if (!used[i] && QUIET.has(w)) used[i] = true;
      continue;
    }
    const shape = find(SHAPE_WORDS, w);
    if (shape) { if (!plan.shapes.includes(shape)) plan.shapes.push(shape); mark(i, shape === 'hills' ? 'hills' : shape); if (find(PIECE_WORDS, w) && plan.pieces[find(PIECE_WORDS, w)] == null) plan.pieces[find(PIECE_WORDS, w)] = 1; continue; }
    const piece = find(PIECE_WORDS, w);
    if (piece) { if (plan.pieces[piece] == null) plan.pieces[piece] = 1.4; mark(i, plan.understood.some((u) => u.endsWith(' ' + w)) ? null : w); continue; }
    const g = find(GROUND_WORDS, w);
    if (g) { plan.ground.push(g); mark(i, w + ' ground'); continue; }
    const wx = find(WEATHER_WORDS, w);
    if (wx) { plan.weather = wx; mark(i, w); continue; }
    const li = find(LIGHT_WORDS, w);
    if (li) { plan.light = li; mark(i, w); continue; }
    const sz = find(SIZE_WORDS, w);
    if (sz) { plan.size = sz; mark(i, w); continue; }
    const st = find(STRENGTH_WORDS, w);
    if (st) { plan.strength = st === 'soft' ? 0.55 : 1.6; mark(i, w); continue; }
    if (w === 'snow' || w === 'snowcaps') { plan.ground.push('snow'); mark(i, 'snow'); continue; }
    if (find(SUBJECTS, w)) { used[i] = true; continue; }
    if (QUIET.has(w) || w.length < 2) { used[i] = true; continue; }
  }
  words.forEach((w, i) => { if (!used[i] && !plan.unknown.includes(w)) plan.unknown.push(w); });
  if (!plan.shapes.length) plan.shapes.push(plan.pieces.tree > 1 || plan.pieces.pine > 1 ? 'hills' : 'field');
  return plan;
}

export function describeLand(text, seed, o = {}) {
  const plan = readDescription(text), k = plan.strength, has = (x) => plan.shapes.includes(x);
  const size = o.size || (plan.size === 'small' ? 192 : plan.size === 'big' ? 512 : has('mountains') || has('pass') ? 512 : 320);
  const L = newLand({ size, res: o.res || (size >= 512 ? 385 : 257), seed, name: String(text || 'A described land').slice(0, 80), preset: null });
  const half = size / 2, N = L.res;
  noiseLayers(L, { height: 3 * k, scale: 140, octaves: 4 });
  noiseLayers(L, { height: 0.7, scale: 16, octaves: 3, salt: 3 });
  if (has('hills')) { noiseLayers(L, { height: 30 * k, scale: 160, octaves: 5, salt: 1 }); hills(L, { count: 20, radius: [30, 80], height: [3 * k, 9 * k] }); }
  if (has('mountains') || has('pass')) { noiseLayers(L, { height: 110 * k, scale: 200, octaves: 6, ridged: true, salt: 2 }); raiseEdges(L, half * 0.6, 40 * k); }
  if (has('mesa')) for (let m = 0; m < 3; m++) influence(L, (m - 1) * half * 0.6, (m % 2 ? 1 : -1) * half * 0.25, half * 0.28, 22 * k, 'mesa');
  if (has('crater')) influence(L, 0, 0, half * 0.6, 40 * k, 'volcano');
  if (has('dunes')) { noiseLayers(L, { height: 8 * k, scale: 40, octaves: 3, ridged: true, salt: 6 }); plan.ground.push('sand'); }
  if (has('valley') || has('canyon')) {
    const deep = (has('canyon') ? 45 : 32) * k, pow = has('canyon') ? 5 : 1.6, n = simplex2(L.seed ^ 0x51);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = xOf(L, i), z = xOf(L, j), mid = n(z / 160, 0.3) * half * 0.18, d = Math.min(1, Math.abs(x - mid) / (half * (has('canyon') ? 0.55 : 0.8)));
      L.h[j * N + i] += Math.pow(d, pow) * deep;
    }
  }
  if (has('island')) { raiseEdges(L, half * 0.55, -14); influence(L, 0, 0, half * 0.7, 10 * k, 'dome'); }
  if (has('field') && plan.shapes.length === 1) raiseEdges(L, 50, 6 * k);
  if (has('hills') || has('mountains') || has('pass') || has('canyon')) erode(L, { iterations: 16, talus: 0.75 });
  smooth(L, 1);
  let water = null;
  if (has('river')) {
    const r = seeded(L.seed ^ 77), pts = [];
    const along = has('valley') || has('canyon');
    for (let m = 0; m <= 8; m++) { const t = -half * 1.05 + m * half * 2.1 / 8, w = (r() - 0.5) * half * 0.3 + Math.sin(m * 1.3) * half * 0.12; pts.push(along ? [w * 0.5, t] : [t, w]); }
    water = channel(L, pts, 14 + 6 * k, 2.4) + 1.6; smooth(L, 1);
  }
  if (has('lake') || has('pond')) { const rim = basin(L, 0, has('river') ? half * 0.3 : 0, has('lake') ? half * 0.4 : half * 0.2, has('lake') ? 7 : 4); smooth(L, 2); water = water == null ? rim - 0.9 : Math.max(water, rim - 0.9); }
  if (has('swamp')) { L.style = 'swamp'; noiseLayers(L, { height: 1.4, scale: 14, octaves: 3, salt: 5 }); let m = 0; for (const v of L.h) m += v; water = water == null ? m / L.h.length + 0.1 : water; }
  if (has('island')) { let lo = Infinity; for (const v of L.h) lo = Math.min(lo, v); water = water == null ? lo + 6 : water; }
  if (plan.water && water == null) { let lo = Infinity, hi = -Infinity; for (const v of L.h) { lo = Math.min(lo, v); hi = Math.max(hi, v); } water = lo + (hi - lo) * 0.18; }
  if (water != null) L.water = { on: true, level: water, colour: plan.water || (has('swamp') ? '#3b4a2c' : '#2d5a63') };
  let lo = Infinity, hi = -Infinity; for (const v of L.h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (plan.ground.includes('snow')) L.snowline = hi - lo > 30 ? lo + (hi - lo) * 0.55 : lo - 10;
  else if ((has('mountains') || has('pass')) && hi - lo > 60) L.snowline = lo + (hi - lo) * 0.7;
  L.look = Object.assign({}, plan.look);
  autoPaint(L);
  for (const g of plan.ground) {
    const l = LAYERS.indexOf(g), share = g === 'grass' ? 0.5 : 0.45;
    if (l < 0 || g === 'snow') continue;
    const n = simplex2(L.seed ^ (l * 977));
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k8 = (j * N + i) * 8, add = share * smoothstep(-0.4, 0.5, n(xOf(L, i) / 30, xOf(L, j) / 30));
      let sum = 0;
      for (let q = 0; q < 6; q++) { const v = L.w[k8 + q] / 255 * (1 - add) + (q === l ? add : 0); L.w[k8 + q] = Math.round(v * 255); sum += L.w[k8 + q]; }
      if (!sum) L.w[k8 + l] = 255;
    }
  }
  const base = [{ kind: 'bush', per100: 0.12, apart: 4, on: ['grass', 'dirt'], slope: 0.45, scale: [0.7, 1.3] }, { kind: 'rock', per100: has('mountains') || has('canyon') ? 0.12 : 0.05, apart: 5, on: ['dirt', 'rock', 'grass', 'sand'], slope: 1.4, scale: [0.5, 1.8] },
    { kind: 'tree', per100: has('field') && plan.shapes.length === 1 ? 0.015 : 0.08, apart: 6, on: ['grass', 'dirt'], slope: 0.45, dry: 1, scale: [0.8, 1.25] }, { kind: 'pine', per100: has('mountains') || has('pass') ? 0.08 : 0.025, apart: 5, on: ['grass', 'dirt', 'rock'], slope: 0.65, dry: 1, scale: [0.8, 1.3] }];
  if (L.water.on) base.push({ kind: 'reed', per100: 2.5, on: ['sand', 'mud', 'grass'], wet: 0.6, slope: 0.7, scale: [0.7, 1.2] });
  if (has('swamp')) base.push({ kind: 'fern', per100: 0.8, apart: 1.5, on: ['grass', 'dirt', 'mud'], dry: 0.1, slope: 0.6, scale: [0.6, 1.2] });
  for (const kind of Object.keys(plan.pieces)) if (!base.some((b) => b.kind === kind)) base.push({ kind, per100: kind === 'fern' ? 0.5 : kind === 'reed' ? 1 : 0.05, apart: 2, on: ['grass', 'dirt', 'mud', 'sand'], slope: 0.6, wet: kind === 'reed' && L.water.on ? 0.6 : undefined });
  const rules = base.map((b) => Object.assign({}, b, { per100: b.per100 * (plan.pieces[b.kind] == null ? 1 : plan.pieces[b.kind]) })).filter((b) => b.per100 > 0);
  L.scatter = scatterPlan(L, rules, seed, o.cap);
  L.rules = rules;
  return { land: L, plan };
}


const toB64 = (u8) => {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
  let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s);
};
const fromB64 = (b64) => {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u;
};

export function packLand(land) {
  let a = Infinity, b = -Infinity;
  for (const v of land.h) { if (v < a) a = v; if (v > b) b = v; }
  const span = Math.max(b - a, 1e-6), q = new Uint16Array(land.h.length);
  for (let i = 0; i < q.length; i++) q[i] = Math.round((land.h[i] - a) / span * 65535);
  const w6 = new Uint8Array(land.res * land.res * 6);
  for (let k = 0; k < land.res * land.res; k++) for (let l = 0; l < 6; l++) w6[k * 6 + l] = land.w[k * 8 + l];
  return {
    format: LAND_FORMAT, version: LAND_VERSION, name: land.name, size: land.size, res: land.res, seed: land.seed, preset: land.preset,
    style: land.style, snowline: land.snowline, water: Object.assign({}, land.water),
    heights: { low: Math.round(a * 1000) / 1000, high: Math.round((a + span) * 1000) / 1000, u16: toB64(new Uint8Array(q.buffer)) },
    ground: { layers: LAYERS.slice(), u8: toB64(w6) },
    scatter: land.scatter.map((s) => [s.kind, s.x, s.z, s.s, s.r]),
    look: Object.assign({}, land.look || {}),
  };
}

export function checkLand(o) {
  const bad = [];
  if (!o || o.format !== LAND_FORMAT) return ['not a land file (format ' + (o && o.format) + ')'];
  if (!(o.size >= 16 && o.size <= 2048)) bad.push('size ' + o.size + ' is not 16 to 2048 metres');
  if (!(Number.isInteger(o.res) && o.res >= 17 && o.res <= 513)) bad.push('res ' + o.res + ' is not 17 to 513 points');
  if (typeof o.name !== 'string' || !o.name || o.name.length > 80) bad.push('a name of 1 to 80 letters');
  if (!o.heights || !(o.heights.high >= o.heights.low) || typeof o.heights.u16 !== 'string') bad.push('no heights');
  else if (fromB64(o.heights.u16).length !== o.res * o.res * 2) bad.push('the heights are not res by res');
  if (!o.ground || typeof o.ground.u8 !== 'string' || String(o.ground.layers) !== String(LAYERS)) bad.push('no ground layers ' + LAYERS.join(','));
  else if (fromB64(o.ground.u8).length !== o.res * o.res * 6) bad.push('the ground weights are not res by res by 6');
  if (!o.water || typeof o.water.on !== 'boolean' || !Number.isFinite(o.water.level) || !/^#[0-9a-f]{6}$/i.test(o.water.colour || '')) bad.push('the water');
  if (!Array.isArray(o.scatter) || o.scatter.length > 50000 || o.scatter.some((s) => !Array.isArray(s) || typeof s[0] !== 'string' || !/^[a-z][a-z0-9-]{0,40}$/.test(s[0]) || !s.slice(1, 5).every(Number.isFinite))) bad.push('the scatter list');
  if (o.look != null && (typeof o.look !== 'object' || Object.keys(o.look).some((k) => !LOOKS.includes(k) || !/^#[0-9a-f]{6}$/i.test(o.look[k])))) bad.push('the look (' + LOOKS.join(', ') + ' as #rrggbb)');
  return bad;
}

export function unpackLand(o) {
  const bad = checkLand(o);
  if (bad.length) throw new Error('land file: ' + bad.join('; '));
  const land = newLand({ size: o.size, res: o.res, seed: o.seed, name: o.name, preset: o.preset });
  land.size = o.size;
  const q = fromB64(o.heights.u16), u16 = new Uint16Array(q.buffer, q.byteOffset, q.byteLength / 2), span = o.heights.high - o.heights.low;
  for (let i = 0; i < u16.length; i++) land.h[i] = o.heights.low + u16[i] / 65535 * span;
  const w6 = fromB64(o.ground.u8);
  land.w.fill(0);
  for (let k = 0; k < o.res * o.res; k++) for (let l = 0; l < 6; l++) land.w[k * 8 + l] = w6[k * 6 + l];
  land.water = { on: o.water.on, level: o.water.level, colour: o.water.colour };
  land.style = o.style === 'swamp' ? 'swamp' : 'meadow';
  land.snowline = Number.isFinite(o.snowline) ? o.snowline : null;
  land.scatter = o.scatter.map((s) => ({ kind: s[0], x: s[1], z: s[2], s: s[3], r: s[4] }));
  land.look = {};
  for (const k of LOOKS) if (o.look && o.look[k]) land.look[k] = o.look[k];
  return land;
}


function waveNormals(THREE, n = 256) {
  const data = new Uint8Array(n * n * 4), hgt = new Float32Array(n * n), r = seeded(4242), waves = [];
  for (let k = 0; k < 28; k++) waves.push([Math.round(1 + r() * 14) * (r() < 0.5 ? -1 : 1), Math.round(r() * 14) * (r() < 0.5 ? -1 : 1), r() * 6.28, 1 / (1 + k * 0.35)]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let v = 0; for (const [a, b, p, amp] of waves) v += Math.sin((a * i + b * j) / n * Math.PI * 2 + p) * amp;
    hgt[j * n + i] = v;
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = hgt[j * n + ((i + 1) % n)] - hgt[j * n + ((i - 1 + n) % n)], dz = hgt[((j + 1) % n) * n + i] - hgt[((j - 1 + n) % n) * n + i];
    const nx = -dx * 0.6, nz = -dz * 0.6, ny = 1, l = Math.sqrt(nx * nx + ny * ny + nz * nz), o = (j * n + i) * 4;
    data[o] = Math.round((nx / l * 0.5 + 0.5) * 255); data[o + 1] = Math.round((ny / l * 0.5 + 0.5) * 255); data[o + 2] = Math.round((nz / l * 0.5 + 0.5) * 255); data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

function makeWater(THREE, geometry, o) {
  const mesh = new THREE.Mesh(geometry);
  const rt = o.reflect ? new THREE.WebGLRenderTarget(o.textureSize || 512, o.textureSize || 512, { type: THREE.HalfFloatType }) : null;
  const textureMatrix = new THREE.Matrix4(), mirrorCamera = new THREE.PerspectiveCamera();
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, THREE.UniformsLib.lights, {
    normalSampler: { value: null }, mirrorSampler: { value: null }, depthSampler: { value: null }, alpha: { value: 0.92 }, time: { value: 0 }, size: { value: 0.9 },
    distortionScale: { value: 3.2 }, textureMatrix: { value: new THREE.Matrix4() }, sunColor: { value: new THREE.Color(0xfff1d6) },
    sunDirection: { value: new THREE.Vector3(0.6, 0.7, 0.3).normalize() }, eye: { value: new THREE.Vector3() }, waterColor: { value: new THREE.Color(o.colour || '#2d5a63') },
    skyColor: { value: new THREE.Color(0x9fb8d6) }, useMirror: { value: o.reflect ? 1 : 0 }, landSize: { value: o.size }, landMid: { value: new THREE.Vector2() },
  }]);
  const material = new THREE.ShaderMaterial({
    name: 'SotcWater', lights: true, fog: true, transparent: true,
    uniforms,
    vertexShader: `uniform mat4 textureMatrix; varying vec4 mirrorCoord; varying vec4 worldPosition;
      #include <common>
      #include <fog_pars_vertex>
      #include <shadowmap_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      void main() { mirrorCoord = modelMatrix * vec4(position, 1.0); worldPosition = mirrorCoord.xyzw; mirrorCoord = textureMatrix * mirrorCoord;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <beginnormal_vertex>
        #include <defaultnormal_vertex>
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
        #include <shadowmap_vertex>
      }`,
    fragmentShader: `uniform sampler2D mirrorSampler; uniform sampler2D depthSampler; uniform float alpha; uniform float time; uniform float size; uniform float distortionScale;
      uniform sampler2D normalSampler; uniform vec3 sunColor; uniform vec3 sunDirection; uniform vec3 eye; uniform vec3 waterColor; uniform vec3 skyColor; uniform float useMirror;
      uniform float landSize; uniform vec2 landMid;
      varying vec4 mirrorCoord; varying vec4 worldPosition;
      vec4 getNoise(vec2 uv) {
        vec2 uv0 = (uv / 103.0) + vec2(time / 17.0, time / 29.0); vec2 uv1 = uv / 107.0 - vec2(time / -19.0, time / 31.0);
        vec2 uv2 = uv / vec2(8.907, 9.803) + vec2(time / 101.0, time / 97.0); vec2 uv3 = uv / vec2(10.91, 10.27) - vec2(time / 109.0, time / -113.0);
        vec4 noise = texture2D(normalSampler, uv0) + texture2D(normalSampler, uv1) + texture2D(normalSampler, uv2) + texture2D(normalSampler, uv3);
        return noise * 0.5 - 1.0; }
      vec2 nearRipple(vec2 p) {
        vec2 g = vec2(0.0);
        for (int i = 0; i < 5; i++) {
          float fi = float(i); float ang = fi * 3.236 + 0.3; vec2 dir = vec2(cos(ang), sin(ang)); float k = 9.0 * pow(1.45, fi);
          float ph = dot(dir, p) * k - sqrt(9.8 * k) * time * 0.5 + fi * 2.1; g += dir * cos(ph) * (0.012 / pow(1.3, fi)) * k; }
        return g; }
      void sunLight(const vec3 surfaceNormal, const vec3 eyeDirection, float shiny, float spec, float diffuse, inout vec3 diffuseColor, inout vec3 specularColor) {
        vec3 reflection = normalize(reflect(-sunDirection, surfaceNormal)); float direction = max(0.0, dot(eyeDirection, reflection));
        specularColor += pow(direction, shiny) * sunColor * spec; diffuseColor += max(dot(sunDirection, surfaceNormal), 0.0) * sunColor * diffuse; }
      #include <common>
      #include <packing>
      #include <bsdfs>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        vec4 noise = getNoise(worldPosition.xz * size);
        vec3 surfaceNormal = normalize(noise.xzy * vec3(1.5, 1.0, 1.5));
        vec3 diffuseLight = vec3(0.0); vec3 specularLight = vec3(0.0);
        vec3 worldToEye = eye - worldPosition.xyz; vec3 eyeDirection = normalize(worldToEye);
        vec2 rg = nearRipple(worldPosition.xz) * (1.0 - smoothstep(1.5, 7.0, length(worldToEye)));
        surfaceNormal = normalize(surfaceNormal + vec3(-rg.x, 0.0, -rg.y));
        sunLight(surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight);
        float distance = length(worldToEye);
        vec2 distortion = surfaceNormal.xz * (0.001 + 1.0 / distance) * distortionScale;
        vec3 reflectionSample = useMirror > 0.5 ? vec3(texture2D(mirrorSampler, mirrorCoord.xy / mirrorCoord.w + distortion)) : skyColor;
        float theta = max(dot(eyeDirection, surfaceNormal), 0.0);
        float reflectance = 0.02 + 0.98 * pow((1.0 - theta), 5.0);
        float depth = texture2D(depthSampler, (worldPosition.xz - landMid) / landSize + 0.5).r;
        vec3 deep = mix(waterColor * 1.6 + vec3(0.04, 0.05, 0.03), waterColor * 0.55, smoothstep(0.0, 0.7, depth));
        vec3 scatter = max(0.0, dot(surfaceNormal, eyeDirection)) * deep;
        vec3 albedo = mix((sunColor * diffuseLight * 0.3 + scatter) * getShadowMask(), reflectionSample + specularLight, reflectance);
        float foam = (1.0 - smoothstep(0.0, 0.05, depth)) * (0.55 + 0.45 * noise.x);
        albedo = mix(albedo, vec3(0.9, 0.92, 0.88), clamp(foam, 0.0, 1.0) * 0.5);
        gl_FragColor = vec4(albedo, alpha * smoothstep(0.0, 0.025, depth) * mix(0.75, 1.0, smoothstep(0.0, 0.3, depth)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  material.uniforms.mirrorSampler.value = rt ? rt.texture : null;
  material.uniforms.textureMatrix.value = textureMatrix;
  mesh.material = material;
  const mirrorPlane = new THREE.Plane(), normal = new THREE.Vector3(), mirrorWorld = new THREE.Vector3(), camWorld = new THREE.Vector3();
  const rot = new THREE.Matrix4(), lookAt = new THREE.Vector3(), clipPlane = new THREE.Vector4(), view = new THREE.Vector3(), target = new THREE.Vector3(), q = new THREE.Vector4();
  mesh.onBeforeRender = (renderer, scene, camera) => {
    material.uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld);
    if (!rt) return;
    mirrorWorld.setFromMatrixPosition(mesh.matrixWorld); camWorld.setFromMatrixPosition(camera.matrixWorld);
    rot.extractRotation(mesh.matrixWorld); normal.set(0, 1, 0).applyMatrix4(rot);
    view.subVectors(mirrorWorld, camWorld);
    if (view.dot(normal) > 0) return;
    view.reflect(normal).negate().add(mirrorWorld);
    rot.extractRotation(camera.matrixWorld);
    lookAt.set(0, 0, -1).applyMatrix4(rot).add(camWorld);
    target.subVectors(mirrorWorld, lookAt).reflect(normal).negate().add(mirrorWorld);
    mirrorCamera.position.copy(view); mirrorCamera.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal); mirrorCamera.lookAt(target);
    mirrorCamera.far = camera.far; mirrorCamera.updateMatrixWorld(); mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    textureMatrix.multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse);
    mirrorPlane.setFromNormalAndCoplanarPoint(normal, mirrorWorld).applyMatrix4(mirrorCamera.matrixWorldInverse);
    clipPlane.set(mirrorPlane.normal.x, mirrorPlane.normal.y, mirrorPlane.normal.z, mirrorPlane.constant);
    const pm = mirrorCamera.projectionMatrix;
    q.x = (Math.sign(clipPlane.x) + pm.elements[8]) / pm.elements[0]; q.y = (Math.sign(clipPlane.y) + pm.elements[9]) / pm.elements[5]; q.z = -1; q.w = (1 + pm.elements[10]) / pm.elements[14];
    clipPlane.multiplyScalar(2 / clipPlane.dot(q));
    pm.elements[2] = clipPlane.x; pm.elements[6] = clipPlane.y; pm.elements[10] = clipPlane.z + 1; pm.elements[14] = clipPlane.w;
    const was = renderer.getRenderTarget(), xr = renderer.xr.enabled, sh = renderer.shadowMap.autoUpdate;
    mesh.visible = false; renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(rt); renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, mirrorCamera);
    mesh.visible = true; renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = sh; renderer.setRenderTarget(was);
    if (camera.viewport !== undefined) renderer.state.viewport(camera.viewport);
  };
  mesh.userData.dispose = () => { if (rt) rt.dispose(); };
  return mesh;
}

function groundMaterial(THREE, textures, wTex, look) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0, color: 0xffffff });
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); blank.needsUpdate = true;
  const grey = new THREE.DataTexture(new Uint8Array([140, 140, 130, 255]), 1, 1); grey.needsUpdate = true;
  const u = { uW0: { value: wTex[0] }, uW1: { value: wTex[1] } };
  LAYERS.forEach((l, i) => {
    const t = textures && textures[l] || {};
    u['uMap' + i] = { value: t.map || grey }; u['uNor' + i] = { value: t.normal || blank };
    u['uRep' + i] = { value: 1 / GROUND[l].metres }; u['uTint' + i] = { value: new THREE.Vector3().fromArray(GROUND[l].tint) };
    const want = look && (l === 'grass' ? look.grass : (l === 'dirt' || l === 'sand' || l === 'mud') ? look.ground : l === 'rock' ? look.rock : null);
    const wc = want ? new THREE.Color(want) : null;
    u['uRecol' + i] = { value: new THREE.Vector4(wc ? wc.r : 0, wc ? wc.g : 0, wc ? wc.b : 0, wc ? 0.85 : 0) };
  });
  const gd = look && look.grassDry ? new THREE.Color(look.grassDry) : null, gl = look && look.grassLush ? new THREE.Color(look.grassLush) : null;
  u.uGDry = { value: new THREE.Vector4(gd ? gd.r : 0, gd ? gd.g : 0, gd ? gd.b : 0, gd ? 0.9 : 0) };
  u.uGLush = { value: new THREE.Vector4(gl ? gl.r : 0, gl ? gl.g : 0, gl ? gl.b : 0, gl ? 0.9 : 0) };
  mat.userData.uniforms = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'varying vec3 vLandP;\nvarying vec2 vLandUv;\nvarying vec3 vLandN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvLandP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvLandUv = uv;\nvLandN = normalize(mat3(modelMatrix) * objectNormal);');
    const decl = ['varying vec3 vLandP;', 'varying vec2 vLandUv;', 'varying vec3 vLandN;', 'uniform sampler2D uW0;', 'uniform sampler2D uW1;', 'uniform vec4 uGDry;', 'uniform vec4 uGLush;'];
    LAYERS.forEach((l, i) => decl.push('uniform sampler2D uMap' + i + ';', 'uniform sampler2D uNor' + i + ';', 'uniform float uRep' + i + ';', 'uniform vec3 uTint' + i + ';', 'uniform vec4 uRecol' + i + ';'));
    decl.push('float landHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float landVal(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(landHash(i), landHash(i + vec2(1, 0)), f.x), mix(landHash(i + vec2(0, 1)), landHash(i + vec2(1, 1)), f.x), f.y); }');
    let blend = 'vec4 lw0 = texture2D(uW0, vLandUv); vec4 lw1 = texture2D(uW1, vLandUv);\nfloat lw[6]; lw[0] = lw0.r; lw[1] = lw0.g; lw[2] = lw0.b; lw[3] = lw0.a; lw[4] = lw1.r; lw[5] = lw1.g;\n' +
      'float lsum = lw[0] + lw[1] + lw[2] + lw[3] + lw[4] + lw[5] + 1e-4;\nvec3 lcol = vec3(0.0); vec3 lnor = vec3(0.0);\n';
    LAYERS.forEach((l, i) => {
      blend += `if (lw[${i}] > 0.004) { vec2 luv = vLandP.xz * uRep${i}; vec2 luv2 = vLandP.zx * uRep${i} * 0.31 + 0.37;
        vec3 c = mix(texture2D(uMap${i}, luv).rgb, texture2D(uMap${i}, luv2).rgb, 0.3) * uTint${i};
        c = mix(c, vec3(dot(c, vec3(0.299, 0.587, 0.114))) * uRecol${i}.rgb * 2.4, uRecol${i}.a);${i === 0 ? `
        float lgl = dot(c, vec3(0.299, 0.587, 0.114)) * 2.4;
        c = mix(c, lgl * uGDry.rgb, uGDry.a * lw1.b); c = mix(c, lgl * uGLush.rgb, uGLush.a * lw1.a);` : ''}
        lcol += c * lw[${i}]; lnor += (texture2D(uNor${i}, luv).xyz * 2.0 - 1.0) * lw[${i}]; }\n`;
    });
    blend += 'lcol /= lsum; lnor /= lsum;\nfloat lwander = landVal(vLandP.xz / 23.0) * 0.6 + landVal(vLandP.xz / 7.0) * 0.4;\ndiffuseColor.rgb *= lcol * (0.86 + 0.28 * lwander);\n';
    sh.fragmentShader = decl.join('\n') + '\n' + sh.fragmentShader
      .replace('#include <map_fragment>', blend)
      .replace('#include <normal_fragment_maps>', 'vec3 lN = normalize(vLandN); vec3 lT = normalize(vec3(1.0, 0.0, 0.0) - lN * lN.x); vec3 lB = cross(lN, lT);\n' +
        'vec3 lPert = normalize(lT * lnor.x - lB * lnor.y + lN * max(lnor.z, 0.2));\nnormal = normalize((viewMatrix * vec4(lPert, 0.0)).xyz);');
  };
  mat.customProgramCacheKey = () => 'amazing3d-land-ground-2';
  return mat;
}

export function landPieces(THREE, o = {}) {
  const r = seeded(o.seed || 31), lo = o.phone ? 0 : 1, owned = [];
  const leaf = new THREE.Color(o.leaves || '#4f7a32'), bark = new THREE.Color('#4a3324'), barkHi = new THREE.Color('#7a5a40');
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
  owned.push(mat);
  function colour(geo, fn) {
    const p = geo.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color();
    for (let i = 0; i < p.count; i++) { fn(col, p.getX(i), p.getY(i), p.getZ(i)); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return geo;
  }
  function lumpy(radius, detail, amount, squash) {
    const g = new THREE.IcosahedronGeometry(radius, detail).toNonIndexed(), p = g.attributes.position, k = 1.7 / radius, off = r() * 10;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = Math.sin(x * k + off) * Math.sin(y * k * 1.3 + 1.1) * Math.sin(z * k * 0.9 + off) + 0.5 * Math.sin((x + y + z) * k * 2.1);
      const f = 1 + n * amount;
      p.setXYZ(i, x * f, y * f * (squash || 1), z * f);
    }
    g.deleteAttribute('normal'); g.deleteAttribute('uv'); g.computeVertexNormals();
    return g;
  }
  function trunk(h, rad) {
    const g = new THREE.CylinderGeometry(rad * 0.55, rad, h, 7, 3).toNonIndexed(); g.translate(0, h / 2, 0);
    g.deleteAttribute('uv');
    return colour(g, (c, x, y) => c.copy(bark).lerp(barkHi, Math.min(1, y / h) * 0.5 + r() * 0.15));
  }
  function crown(rad, squash) {
    const g = lumpy(rad, lo + 1, 0.22, squash);
    const dark = leaf.clone().multiplyScalar(0.45), light = leaf.clone().lerp(new THREE.Color('#f4f0b0'), 0.28);
    return colour(g, (c, x, y) => c.copy(dark).lerp(light, Math.max(0, Math.min(1, 0.5 + y / rad * 0.5 + (r() - 0.5) * 0.25))));
  }
  function one(parts) {
    const geo = mergeGeos(THREE, parts), g = new THREE.Group(), m = new THREE.Mesh(geo, mat);
    m.castShadow = true; m.receiveShadow = true; owned.push(geo); g.add(m);
    return g;
  }
  function oak(birch) {
    const h = birch ? 6 + r() * 2 : 4 + r() * 1.5, parts = [trunk(h, birch ? 0.18 : 0.32)];
    if (birch) colour(parts[0], (c, x, y) => c.set('#cfc8b8').lerp(new THREE.Color('#3a3530'), r() < 0.18 ? 0.8 : 0));
    const n = o.phone ? 4 : 7, spread = birch ? 1.6 : 2.6;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + r(), d = i ? spread * (0.5 + r() * 0.5) : 0, rad = (birch ? 1.3 : 1.9) * (0.8 + r() * 0.4);
      const c = crown(rad, 0.85); c.translate(Math.cos(a) * d, h + (r() - 0.3) * 1.2 - d * 0.35, Math.sin(a) * d * 0.9); parts.push(c);
    }
    return one(parts);
  }
  function pine() {
    const h = 9 + r() * 4, parts = [trunk(h * 0.5, 0.28)], tiers = o.phone ? 4 : 6;
    const dark = leaf.clone().multiplyScalar(0.32), mid = leaf.clone().multiplyScalar(0.62);
    for (let i = 0; i < tiers; i++) {
      const u = i / tiers, rad = (2.6 - u * 2) * (0.92 + r() * 0.16), ht = 2.4 + r() * 0.4;
      const cone = new THREE.ConeGeometry(rad, ht, o.phone ? 7 : 10, 2, true).toNonIndexed(), p = cone.attributes.position;
      for (let j = 0; j < p.count; j++) { const y = p.getY(j); if (y < ht / 2 - 0.05) { const a = Math.atan2(p.getZ(j), p.getX(j)), f = 1 + 0.18 * Math.sin(a * 7 + i) + (r() - 0.5) * 0.1; p.setX(j, p.getX(j) * f); p.setZ(j, p.getZ(j) * f); p.setY(j, y - (1 - y / ht) * 0.25 * r()); } }
      cone.deleteAttribute('uv'); cone.computeVertexNormals(); cone.translate(0, h * 0.2 + i * h * 0.13 + ht / 2, 0);
      parts.push(colour(cone, (c, x, y) => c.copy(dark).lerp(mid, Math.max(0, Math.min(1, (y - (h * 0.2 + i * h * 0.13)) / ht + (i > tiers - 3 ? 0.3 : 0))))));
    }
    return one(parts);
  }
  function bush() {
    const parts = [];
    for (let i = 0; i < (o.phone ? 3 : 5); i++) { const rad = 0.45 + r() * 0.35, a = r() * 6.28, d = i ? 0.3 + r() * 0.4 : 0; const c = crown(rad, 0.8); c.translate(Math.cos(a) * d, rad * 0.65, Math.sin(a) * d); parts.push(c); }
    return one(parts);
  }
  function rock() {
    const size = 0.6 + r() * 0.6, g = lumpy(size, lo + 1, 0.3, 0.6 + r() * 0.25);
    g.translate(0, size * 0.22, 0);
    const grey = new THREE.Color('#5a5650'), pale = new THREE.Color('#a49e92'), moss = new THREE.Color('#56703a');
    colour(g, (c, x, y) => { c.copy(grey).lerp(pale, Math.max(0, Math.min(1, 0.45 + (r() - 0.5) * 0.5 + y / size * 0.3))); if (y > size * 0.35 && r() < 0.7) c.lerp(moss, 0.55); });
    return one([g]);
  }
  const keep = (fn, n) => { const list = []; for (let i = 0; i < n; i++) list.push(fn()); return () => list; };
  return { tree: keep(() => oak(r() < 0.3), 4), pine: keep(pine, 3), bush: keep(bush, 3), rock: keep(rock, 4), dispose() { for (const x of owned) x.dispose(); } };
}

function mergeGeos(THREE, list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3); else col.fill(1, o * 3, (o + c) * 3);
    o += c; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

export function buildLand(THREE, land, o = {}) {
  const N = land.res, group = new THREE.Group(), owned = [];
  group.name = 'amazing3d-land';
  const own = (x) => { owned.push(x); return x; };
  const geo = own(new THREE.BufferGeometry());
  const pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; uv[k * 2] = i / (N - 1); uv[k * 2 + 1] = j / (N - 1); }
  const idx = new Uint32Array((N - 1) * (N - 1) * 6);
  let t = 0;
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
    if ((i + j) % 2) { idx.set([a, c, b, b, c, d], t); } else { idx.set([a, c, d, a, d, b], t); }
    t += 6;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const wd0 = new Uint8Array(N * N * 4), wd1 = new Uint8Array(N * N * 4);
  const wTex = [wd0, wd1].map((d) => { const x = own(new THREE.DataTexture(d, N, N, THREE.RGBAFormat)); x.magFilter = x.minFilter = THREE.LinearFilter; x.needsUpdate = true; return x; });
  const mat = own(groundMaterial(THREE, o.textures, wTex, land.look));
  const terrain = new THREE.Mesh(geo, mat);
  terrain.name = 'ground'; terrain.receiveShadow = true; terrain.castShadow = true;
  group.add(terrain);
  const P = Math.min(N, 65), pgeo = own(new THREE.PlaneGeometry(land.size, land.size, P - 1, P - 1));
  pgeo.rotateX(-Math.PI / 2);
  const pick = new THREE.Mesh(pgeo, own(new THREE.MeshBasicMaterial({ visible: false })));
  pick.name = 'ground-pick';
  group.add(pick);

  function refresh(rect) {
    const r = rect || { i0: 0, i1: N - 1, j0: 0, j1: N - 1 }, c = cellOf(land), h = land.h;
    const i0 = Math.max(0, r.i0 - 1), i1 = Math.min(N - 1, r.i1 + 1), j0 = Math.max(0, r.j0 - 1), j1 = Math.min(N - 1, r.j1 + 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i;
      pos[k * 3] = xOf(land, i); pos[k * 3 + 1] = h[k]; pos[k * 3 + 2] = xOf(land, j);
      const hx = h[j * N + Math.min(N - 1, i + 1)] - h[j * N + Math.max(0, i - 1)], hz = h[Math.min(N - 1, j + 1) * N + i] - h[Math.max(0, j - 1) * N + i];
      const nx = -hx, ny = 2 * c, nz = -hz, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nor[k * 3] = nx / l; nor[k * 3 + 1] = ny / l; nor[k * 3 + 2] = nz / l;
      wd0[k * 4] = land.w[k * 8]; wd0[k * 4 + 1] = land.w[k * 8 + 1]; wd0[k * 4 + 2] = land.w[k * 8 + 2]; wd0[k * 4 + 3] = land.w[k * 8 + 3];
      wd1[k * 4] = land.w[k * 8 + 4]; wd1[k * 4 + 1] = land.w[k * 8 + 5]; wd1[k * 4 + 2] = land.w[k * 8 + 6]; wd1[k * 4 + 3] = land.w[k * 8 + 7];
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    wTex[0].needsUpdate = true; wTex[1].needsUpdate = true;
    const pp = pgeo.attributes.position;
    for (let k = 0; k < pp.count; k++) pp.setY(k, heightAt(land, pp.getX(k), pp.getZ(k)));
    pp.needsUpdate = true; pgeo.computeBoundingBox(); pgeo.computeBoundingSphere();
    if (water) depthMap();
  }

  let water = null, depthTex = null, depthData = null;
  function depthMap() {
    const D = Math.min(N, 257);
    if (!depthTex) { depthData = new Uint8Array(D * D * 4); depthTex = own(new THREE.DataTexture(depthData, D, D, THREE.RGBAFormat)); depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter; }
    for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) {
      const x = -land.size / 2 + i / (D - 1) * land.size, z = -land.size / 2 + j / (D - 1) * land.size;
      const d = clamp((land.water.level - heightAt(land, x, z)) / 3, 0, 1);
      depthData[(j * D + i) * 4] = Math.round(d * 255); depthData[(j * D + i) * 4 + 3] = 255;
    }
    depthTex.needsUpdate = true;
  }
  const normals = own(waveNormals(THREE));
  function setWater() {
    if (water) { group.remove(water); water.geometry.dispose(); water.material.dispose(); water.userData.dispose(); water = null; }
    if (!land.water.on) return;
    depthMap();
    const wg = new THREE.PlaneGeometry(land.size, land.size, 1, 1); wg.rotateX(-Math.PI / 2);
    water = makeWater(THREE, wg, { reflect: o.reflect !== false && !o.phone, size: land.size, colour: land.water.colour, textureSize: o.phone ? 256 : 512 });
    water.material.uniforms.normalSampler.value = normals;
    water.material.uniforms.depthSampler.value = depthTex;
    water.position.y = land.water.level; water.name = 'water'; water.receiveShadow = true;
    group.add(water);
  }

  let scattered = null;
  function scatter(makers) {
    if (scattered) { group.remove(scattered); scattered.traverse((x) => { if (x.isInstancedMesh) x.dispose(); }); scattered = null; }
    scattered = new THREE.Group(); scattered.name = 'scatter';
    const byKind = new Map();
    for (const s of land.scatter) { if (!byKind.has(s.kind)) byKind.set(s.kind, []); byKind.get(s.kind).push(s); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let drawn = 0;
    for (const [kind, all] of byKind) {
      const make = makers && makers[kind];
      const made = make ? make() : null;
      if (!made) continue;
      const tpls = Array.isArray(made) ? made : [made];
      tpls.forEach((tpl, v) => {
      const list = all.filter((x, n) => n % tpls.length === v);
      if (!list.length) return;
      tpl.updateMatrixWorld(true);
      tpl.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length);
        inst.castShadow = mesh.castShadow !== false && kind !== 'grass'; inst.receiveShadow = true;
        list.forEach((s, n) => {
          p.set(s.x, heightAt(land, s.x, s.z) - 0.04 * s.s, s.z); q.setFromAxisAngle(up, s.r); sc.setScalar(s.s);
          m.compose(p, q, sc).multiply(mesh.matrixWorld);
          inst.setMatrixAt(n, m);
        });
        inst.instanceMatrix.needsUpdate = true; inst.computeBoundingSphere();
        inst.userData.kind = kind;
        scattered.add(inst); drawn += list.length;
      });
      });
    }
    group.add(scattered);
    return drawn;
  }

  let grass = null;
  const G = { x: 0, z: 0, radius: o.phone ? 32 : 60, per: o.phone ? 2 : 3.2, cap: o.phone ? 14000 : 70000 };
  function setGrass(on, x, z) {
    if (on === false) { if (grass) { group.remove(grass); grass.userData.dispose(); grass = null; } return 0; }
    if (x != null) { G.x = x; G.z = z; }
    const spots = grassNear(land, G.x, G.z, G.radius, G.per, G.cap);
    if (!grass) {
      const gc = land.look && land.look.grass ? new THREE.Color(land.look.grass) : null;
      grass = grassMesh(THREE, spots, { phone: o.phone, capacity: G.cap, base: gc ? '#' + gc.clone().multiplyScalar(0.55).getHexString() : undefined, tip: gc ? '#' + gc.clone().lerp(new THREE.Color('#fff8d0'), 0.25).getHexString() : undefined });
      group.add(grass); return grass.count;
    }
    return grass.userData.set(spots);
  }
  function grassFollow(x, z) {
    if (!grass || (x - G.x) ** 2 + (z - G.z) ** 2 < (G.radius * 0.2) ** 2) return false;
    setGrass(true, x, z);
    return true;
  }
  function tick(time, sunDir, sky, wind) {
    if (grass) grass.userData.wind(time, wind ? wind[0] : undefined, wind ? wind[1] : undefined);
    if (water) {
      water.material.uniforms.time.value = time;
      if (sunDir) water.material.uniforms.sunDirection.value.copy(sunDir).normalize();
      if (sky) water.material.uniforms.skyColor.value.copy(sky);
    }
  }
  function stats() {
    let instances = 0; if (scattered) scattered.traverse((x) => { if (x.isInstancedMesh) instances += x.count; });
    return { points: N * N, triangles: idx.length / 3, grass: grass ? grass.count : 0, water: !!water, mirror: !!(water && water.material.uniforms.useMirror.value), scatter: land.scatter.length, instances };
  }
  function dispose() {
    if (water) { water.geometry.dispose(); water.material.dispose(); water.userData.dispose(); }
    if (scattered) scattered.traverse((x) => { if (x.isInstancedMesh) x.dispose(); });
    if (grass) grass.userData.dispose();
    for (const x of owned) if (x && x.dispose) x.dispose();
    group.clear();
  }
  refresh(); setWater();
  return { group, terrain, pick, get water() { return water; }, refresh, setWater, setGrass, grassFollow, scatter, tick, stats, dispose, heightAt: (x, z) => heightAt(land, x, z) };
}
