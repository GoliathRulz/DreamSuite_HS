// harness/amazing3d/studio/paint.js - GENERATED: paint on a model.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
// paint on a model: a touch-up brush, painted eyes cleared, and the art itself.
// Colour lands on the surface where the brush is, then in the texture, so a stroke crosses seams without a break.
// Pure pixel work on plain arrays: no page, no engine, no network and no picture made by an AI.
// Flow: the surface and its pictures -> Painter -> a stroke, a cleared eye or the art -> encodePng -> a saved edit.
// Works with: sculpt.mjs (the surface), studio/brushes.js (the pointer, the pictures and the art files)
//   and project.mjs (keeps the painted picture as one edit).
import { readNumbers, falloff } from '../sculpt.mjs';

// The side of the blank picture a surface without one is given, in pixels.
const BLANK = 1024;
// How far paint runs past an island's edge, in pixels, so a seam never shows the old colour.
const GUTTER = 3;
// The height of the grid the model's outline and depth are drawn on, to match the art and find what hides what.
const GRID = 900;
// A part named like this is one of the model's own eyes: painting from the art leaves it as it is.
const EYE = /eye(?!brow)|iris|pupil/i;
// How much of a colour's 0 to 255 range may differ from the ground and still be ground.
const GROUND_STEP = 26;

/** A colour channel from the screen's scale to light, 0 to 1. */
const toLight = (n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
/** A colour channel from light to the screen's scale, 0 to 1. */
const toScreen = (n) => (n <= 0.0031308 ? n * 12.92 : 1.055 * n ** (1 / 2.4) - 0.055);
/** The middle value of a list. */
const middle = (list) => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** The pixels of a picture inside a box, row after row. */
function cutBox(data, width, [x0, y0, x1, y1]) {
  const line = (x1 - x0 + 1) * 4;
  const out = new Uint8ClampedArray(line * (y1 - y0 + 1));
  for (let y = y0; y <= y1; y++) out.set(data.subarray((y * width + x0) * 4, (y * width + x0) * 4 + line), (y - y0) * line);
  return out;
}

/** The picture each part is painted into: its own colour picture, or the blank one its material will be given. */
export function pictureOf(json, part) {
  const primitive = json.meshes[part.mesh].primitives[part.primitive];
  const material = json.materials?.[primitive.material];
  if (!material) return { fault: 'has no material' };
  const slot = material.pbrMetallicRoughness?.baseColorTexture;
  const uv = primitive.attributes['TEXCOORD_' + (slot?.texCoord || 0)];
  if (!Number.isInteger(uv)) return { fault: 'has no texture map (UVs). Make its PC version first: that unwraps it' };
  if (slot?.extensions?.KHR_texture_transform) return { fault: 'shifts its texture, which the paint brush cannot follow' };
  if (Number.isInteger(primitive.attributes.COLOR_0)) return { fault: 'is coloured point by point. Make its PC version first: that gives it a picture' };
  if (!slot) return { key: 'm' + primitive.material, material: primitive.material, uv };
  const texture = json.textures[slot.index];
  const image = texture.extensions?.EXT_texture_webp?.source ?? texture.source;
  return { key: 'i' + image, image, uv, material: primitive.material };
}

/** The surface's paint: which pixel of which picture each place on the model is. */
export class Painter {
  /** Take the open state, its surface and its decoded pictures by key; a surface without a picture gets a blank one. */
  constructor(state, sculptor, pictures) {
    this.surface = sculptor;
    this.canvases = new Map();
    this.faults = [];
    this.parts = sculptor.parts.map((part) => {
      const found = pictureOf(state.json, part);
      if (found.fault) { this.faults.push([part, found.fault]); return null; }
      const tint = state.json.materials[found.material].pbrMetallicRoughness?.baseColorFactor || [1, 1, 1, 1];
      if (!this.canvases.has(found.key)) {
        let picture = pictures.get(found.key);
        if (!picture && found.image !== undefined) throw new Error('A picture of this model could not be read.');
        if (!picture) {
          const fill = [...tint.slice(0, 3).map((n) => Math.round(toScreen(n) * 255)), 255];
          picture = { width: BLANK, height: BLANK, data: new Uint8ClampedArray(BLANK * BLANK * 4) };
          for (let i = 0; i < picture.data.length; i++) picture.data[i] = fill[i % 4];
        }
        this.canvases.set(found.key, { ...picture, key: found.key, image: found.image, material: found.material, triangles: [], owner: null, changed: false });
      }
      const canvas = this.canvases.get(found.key);
      for (let t = 0; t < part.triangles; t++) canvas.triangles.push(part.firstTriangle + t);
      return { canvas, uv: readNumbers(state.json, state.bin, found.uv), tint: found.image === undefined ? [1, 1, 1] : tint, eye: EYE.test(state.json.nodes[part.node].name || '') };
    });
    if (!this.canvases.size) throw new Error('Nothing here can be painted: this model ' + (this.faults[0]?.[1] || 'has no surface') + '.');
    this.strokes = [];
    this.undone = [];
    this.stroke = null;
  }

  /** A triangle's three corners in its picture, in pixels. */
  #corners(triangle) {
    const partIndex = this.surface.partOfTriangle[triangle];
    const part = this.parts[partIndex];
    const { width, height } = part.canvas;
    const first = this.surface.parts[partIndex].first;
    return [0, 1, 2].map((k) => { const at = (this.surface.tri[triangle * 3 + k] - first) * 2; return [part.uv[at] * width - 0.5, part.uv[at + 1] * height - 0.5]; });
  }

  /** Visit each pixel a triangle covers, and with pad the ones just past its edge, with its place on the triangle. */
  #cover(triangle, canvas, pad, visit) {
    const [a, b, c] = this.#corners(triangle);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!area) return;
    const x0 = Math.ceil(Math.min(a[0], b[0], c[0]) - pad), x1 = Math.floor(Math.max(a[0], b[0], c[0]) + pad);
    const y0 = Math.ceil(Math.min(a[1], b[1], c[1]) - pad), y1 = Math.floor(Math.max(a[1], b[1], c[1]) + pad);
    if (x1 - x0 > canvas.width * 2 || y1 - y0 > canvas.height * 2) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      let v = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area;
      let w = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
      let u = 1 - v - w;
      const inside = u >= -1e-6 && v >= -1e-6 && w >= -1e-6;
      if (!inside && !pad) continue;
      if (!inside) { u = Math.max(u, 0); v = Math.max(v, 0); w = Math.max(w, 0); const sum = u + v + w; u /= sum; v /= sum; w /= sum; }
      const px = ((x % canvas.width) + canvas.width) % canvas.width;
      const py = ((y % canvas.height) + canvas.height) % canvas.height;
      visit(py * canvas.width + px, u, v, w, inside);
    }
  }

  /** Which triangle each pixel belongs to; a pixel just past an island's edge goes to the nearest triangle there. */
  #own(canvas) {
    if (canvas.owner) return canvas.owner;
    const owner = new Int32Array(canvas.width * canvas.height).fill(-1);
    for (const triangle of canvas.triangles) this.#cover(triangle, canvas, 0, (pixel) => { owner[pixel] = triangle; });
    let edge = [];
    for (let i = 0; i < owner.length; i++) if (owner[i] >= 0) edge.push(i);
    for (let step = 0; step < GUTTER; step++) {
      const next = [];
      for (const i of edge) {
        const x = i % canvas.width;
        for (const j of [x ? i - 1 : -1, x < canvas.width - 1 ? i + 1 : -1, i - canvas.width, i + canvas.width]) if (j >= 0 && j < owner.length && owner[j] < 0) { owner[j] = owner[i]; next.push(j); }
      }
      edge = next;
    }
    canvas.owner = owner;
    return owner;
  }

  /** Visit every pixel of a triangle, its gutter included, with where it is on the model. */
  #each(triangle, visit) {
    const canvas = this.parts[this.surface.partOfTriangle[triangle]].canvas;
    const owner = this.#own(canvas);
    const [a, b, c] = [0, 1, 2].map((k) => this.surface.tri[triangle * 3 + k] * 3);
    const p = this.surface.at;
    this.#cover(triangle, canvas, GUTTER, (pixel, u, v, w, inside) => {
      if (!inside && owner[pixel] !== triangle) return;
      visit(canvas, pixel, p[a] * u + p[b] * v + p[c] * w, p[a + 1] * u + p[b + 1] * v + p[c + 1] * w, p[a + 2] * u + p[b + 2] * v + p[c + 2] * w, [u, v, w]);
    });
  }

  /** The paintable triangles a ball reaches, on the side of the surface that faces the brush. */
  #near(center, radius, only, facing) {
    const out = [];
    const { at, tri, partOfTriangle } = this.surface;
    for (let t = 0; t < partOfTriangle.length; t++) {
      if (!this.parts[partOfTriangle[t]] || (only >= 0 && partOfTriangle[t] !== only)) continue;
      const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, c = tri[t * 3 + 2] * 3;
      let reached = true;
      for (let axis = 0; axis < 3 && reached; axis++) reached = Math.min(at[a + axis], at[b + axis], at[c + axis]) <= center[axis] + radius && Math.max(at[a + axis], at[b + axis], at[c + axis]) >= center[axis] - radius;
      if (!reached) continue;
      const n = this.surface.triangleNormal(t);
      if (n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] <= 0) continue;
      out.push(t);
    }
    return out;
  }

  /** Start a stroke; everything until end() is one step to undo. */
  begin() { this.stroke = new Map(); }

  /** Lay a colour over one pixel; within a stroke the strongest touch counts, so slow strokes do not build up. */
  #lay(canvas, pixel, color, amount) {
    let own = this.stroke.get(canvas);
    if (!own) this.stroke.set(canvas, own = { before: canvas.data.slice(), amount: new Float32Array(canvas.width * canvas.height), box: [Infinity, Infinity, -1, -1] });
    if (amount <= own.amount[pixel]) return;
    own.amount[pixel] = amount;
    const i = pixel * 4, x = pixel % canvas.width, y = (pixel - x) / canvas.width;
    for (let k = 0; k < 3; k++) canvas.data[i + k] = Math.round(own.before[i + k] + (color[k] - own.before[i + k]) * amount);
    if (x < own.box[0]) own.box[0] = x;
    if (y < own.box[1]) own.box[1] = y;
    if (x > own.box[2]) own.box[2] = x;
    if (y > own.box[3]) own.box[3] = y;
    canvas.changed = true;
  }

  /** Finish a stroke, keeping only the box it painted; false when it painted nothing. */
  end() {
    const stroke = [...this.stroke].map(([canvas, { before, box }]) => ({ canvas, box, from: cutBox(before, canvas.width, box), to: cutBox(canvas.data, canvas.width, box) }));
    this.stroke = null;
    if (!stroke.length) return false;
    this.strokes.push(stroke);
    this.undone = [];
    return true;
  }

  /** Step back or forward one stroke; false when there is none. */
  step(back) {
    const stroke = (back ? this.strokes : this.undone).pop();
    if (!stroke) return false;
    for (const { canvas, box, from, to } of stroke) {
      const line = (box[2] - box[0] + 1) * 4;
      for (let y = box[1]; y <= box[3]; y++) canvas.data.set((back ? from : to).subarray((y - box[1]) * line, (y - box[1] + 1) * line), (y * canvas.width + box[0]) * 4);
      canvas.changed = true;
    }
    (back ? this.undone : this.strokes).push(stroke);
    return true;
  }

  /** The pictures painted since the last saved edit. */
  painted() { return [...new Set(this.strokes.flatMap((stroke) => stroke.map((one) => one.canvas)))]; }

  /** The colour to store so that it shows as asked on a tinted surface. */
  #stored(part, color) { return color.map((n, k) => Math.min(255, Math.round(toScreen(toLight(n / 255) / Math.max(part.tint[k], 1e-3)) * 255))); }

  /** One touch of the paint brush, on both sides when mirror is on. */
  dab({ center, normal, radius, strength, color, mirror, only = -1 }) {
    const sides = mirror ? [[center, normal], [[-center[0], center[1], center[2]], [-normal[0], normal[1], normal[2]]]] : [[center, normal]];
    for (const [at, facing] of sides) for (const triangle of this.#near(at, radius, only, facing)) {
      const stored = this.#stored(this.parts[this.surface.partOfTriangle[triangle]], color);
      this.#each(triangle, (canvas, pixel, x, y, z) => {
        const d = Math.hypot(x - at[0], y - at[1], z - at[2]);
        // firm in the middle, soft at the rim
        if (d < radius) this.#lay(canvas, pixel, stored, strength * Math.min(1, falloff(d, radius) * 2.2));
      });
    }
  }

  /** The colour a place on the model shows, as the screen has it. */
  pick(hit) {
    const part = this.parts[hit.part];
    if (!part) return null;
    const weights = [1 - hit.u - hit.v, hit.u, hit.v];
    const corners = this.#corners(hit.triangle);
    const { width, height, data } = part.canvas;
    const [x, y] = [0, 1].map((axis) => Math.round(corners.reduce((sum, corner, k) => sum + corner[axis] * weights[k], 0)));
    const i = ((((y % height) + height) % height) * width + (((x % width) + width) % width)) * 4;
    return [0, 1, 2].map((k) => Math.round(toScreen(Math.min(1, toLight(data[i + k] / 255) * part.tint[k])) * 255));
  }

  /** Clear a painted eye: the ring of skin around the circle is drawn smoothly across it. */
  clearEye({ center, normal, radius, mirror, only = -1 }) {
    const sides = mirror ? [[center, normal], [[-center[0], center[1], center[2]], [-normal[0], normal[1], normal[2]]]] : [[center, normal]];
    for (const [at, facing] of sides) {
      const inside = [];
      const ring = [];
      for (const triangle of this.#near(at, radius * 1.4, only, facing)) this.#each(triangle, (canvas, pixel, x, y, z) => {
        const d = Math.hypot(x - at[0], y - at[1], z - at[2]);
        if (d < radius * 1.08) inside.push([canvas, pixel, x, y, z, d]);
        else if (d < radius * 1.4) ring.push([x, y, z, ...canvas.data.slice(pixel * 4, pixel * 4 + 3)]);
      });
      if (!inside.length) continue;
      if (ring.length < 12) throw new Error('There is no skin around that circle to fill it from. Use a smaller brush.');
      const step = Math.max(1, Math.floor(ring.length / 360));
      const skin = [3, 4, 5].map((k) => middle(ring.map((sample) => sample[k])));
      // a lash, a brow or an outline in the ring is not skin: it counts as the ring's middle colour
      const samples = ring.filter((_, i) => i % step === 0).map((sample) => (Math.hypot(sample[3] - skin[0], sample[4] - skin[1], sample[5] - skin[2]) > 48 ? [...sample.slice(0, 3), ...skin] : sample));
      for (const [canvas, pixel, x, y, z, d] of inside) {
        const sum = [0, 0, 0];
        let total = 0;
        for (const s of samples) {
          const w = 1 / ((x - s[0]) ** 2 + (y - s[1]) ** 2 + (z - s[2]) ** 2 + 1e-12);
          total += w;
          for (let k = 0; k < 3; k++) sum[k] += s[3 + k] * w;
        }
        this.#lay(canvas, pixel, sum.map((n) => n / total), Math.min(1, (radius * 1.08 - d) / (radius * 0.08)));
      }
    }
  }

  /**
   * Paint the model from its art: front, back and side pictures, each laid on what it can see. Returns how well each
   * picture's outline matches the model's, 0 to 1. fill spreads the nearest paint over what no picture shows.
   * The model's own eyes keep their paint unless one is the chosen part.
   */
  fromArt(art, { fill = true, only = -1 } = {}) {
    const views = [];
    const match = {};
    for (const [name, picture] of Object.entries(art)) {
      if (!picture) continue;
      const cut = cutOut(picture);
      if (name === 'side') {
        // the side picture may face either way: the better outline says which, and the far side gets it mirrored
        const flipped = mirrorPicture(cut);
        const tries = [[cut, flipped], [flipped, cut]].map(([left, right]) => [this.#view('left', left), this.#view('right', right)]);
        const best = tries[0][0].match >= tries[1][0].match ? tries[0] : tries[1];
        views.push(...best);
        match.side = best[0].match;
      } else { const view = this.#view(name, cut); views.push(view); match[name] = view.match; }
    }
    if (!views.length) throw new Error('Choose at least one art picture: front, side or back.');
    const { shade, tri, partOfTriangle } = this.surface;
    const bias = this.surface.size * 0.012;
    const seen = new Float64Array(this.surface.groups * 4);
    const unseen = [];
    const { groupOf } = this.surface;
    for (let t = 0; t < partOfTriangle.length; t++) {
      const part = this.parts[partOfTriangle[t]];
      if (!part || (only >= 0 ? partOfTriangle[t] !== only : part.eye)) continue;
      const corner = [0, 1, 2].map((k) => tri[t * 3 + k]);
      this.#each(t, (canvas, pixel, x, y, z, w) => {
        const n = [0, 1, 2].map((axis) => shade[corner[0] * 3 + axis] * w[0] + shade[corner[1] * 3 + axis] * w[1] + shade[corner[2] * 3 + axis] * w[2]);
        const sum = [0, 0, 0];
        let total = 0;
        let best = 0;
        for (const view of views) {
          const facing = n[0] * view.toward[0] + n[2] * view.toward[2];
          if (facing < 0.12 || view.hidden(x, y, z, bias)) continue;
          const color = view.color(x, y, z);
          // the picture that faces a place squarely wins it, so two pictures never blur into each other
          const weight = (facing - 0.12) ** 4 * view.trust;
          total += weight;
          best = Math.max(best, facing);
          for (let k = 0; k < 3; k++) sum[k] += color[k] * weight;
        }
        const amount = Math.min(1, Math.max(0, (best - 0.12) / 0.2));
        const color = total ? this.#stored(part, sum.map((c) => c / total)) : null;
        if (color && amount > 0.6) { const g = groupOf[corner[w.indexOf(Math.max(...w))]] * 4; seen[g + 3]++; for (let k = 0; k < 3; k++) seen[g + k] += color[k]; }
        if (amount >= 1 || !fill) { if (color) this.#lay(canvas, pixel, color, amount); } else unseen.push([canvas, pixel, t, w, color, amount]);
      });
    }
    if (unseen.length) this.#spread(seen, unseen);
    return match;
  }

  /** Give what no picture shows the colour of the nearest paint, spread over the surface. */
  #spread(seen, unseen) {
    const { groups, tri, groupOf, partOfTriangle } = this.surface;
    const color = new Float64Array(groups * 3);
    const known = new Uint8Array(groups);
    for (let g = 0; g < groups; g++) if (seen[g * 4 + 3]) { known[g] = 1; for (let k = 0; k < 3; k++) color[g * 3 + k] = seen[g * 4 + k] / seen[g * 4 + 3]; }
    const fixed = known.slice();
    const pass = (grow) => {
      const sum = new Float64Array(groups * 4);
      for (let t = 0; t < partOfTriangle.length; t++) for (let k = 0; k < 3; k++) {
        const from = groupOf[tri[t * 3 + k]], to = groupOf[tri[t * 3 + (k + 1) % 3]];
        for (const [a, b] of [[from, to], [to, from]]) if (known[a] && !fixed[b]) { sum[b * 4 + 3]++; for (let c = 0; c < 3; c++) sum[b * 4 + c] += color[a * 3 + c]; }
      }
      let more = false;
      for (let g = 0; g < groups; g++) {
        if (!sum[g * 4 + 3] || (grow && known[g])) continue;
        if (!known[g]) more = true;
        known[g] = 1;
        for (let c = 0; c < 3; c++) color[g * 3 + c] = sum[g * 4 + c] / sum[g * 4 + 3];
      }
      return more;
    };
    for (let i = 0; i < 400 && pass(true); i++);
    for (let i = 0; i < 20; i++) pass(false);
    for (const [canvas, pixel, t, w, own, amount] of unseen) {
      const corner = [0, 1, 2].map((k) => groupOf[tri[t * 3 + k]]);
      if (corner.every((g) => known[g])) {
        const spread = [0, 1, 2].map((c) => corner.reduce((sum, g, k) => sum + color[g * 3 + c] * w[k], 0));
        this.#lay(canvas, pixel, own ? spread.map((n, c) => n + (own[c] - n) * amount) : spread, 1);
      } else if (own) this.#lay(canvas, pixel, own, amount);
    }
  }

  /** One picture stood in front of the model: where each place falls on it, and what hides what. */
  #view(name, cut) {
    const [right, toward] = { front: [[1, 0, 0], [0, 0, 1]], back: [[-1, 0, 0], [0, 0, -1]], left: [[0, 0, -1], [1, 0, 0]], right: [[0, 0, 1], [-1, 0, 0]] }[name];
    const { at, tri, box } = this.surface;
    const across = (i) => at[i] * right[0] + at[i + 2] * right[2];
    const depth = (i) => at[i] * toward[0] + at[i + 2] * toward[2];
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < at.length; i += 3) { const n = across(i); low = Math.min(low, n); high = Math.max(high, n); }
    const [bottom, top] = [box.min[1], box.max[1]];
    const cell = Math.max(top - bottom, high - low, 1e-9) / GRID;
    const wide = Math.ceil((high - low) / cell) + 2, tall = Math.ceil((top - bottom) / cell) + 2;
    const near = new Float32Array(wide * tall).fill(-Infinity);
    for (let t = 0; t < tri.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => { const i = tri[t + k] * 3; return [(across(i) - low) / cell, (top - at[i + 1]) / cell, depth(i)]; });
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (!area) continue;
      for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++) for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
        const v = ((x + 0.5 - a[0]) * (c[1] - a[1]) - (y + 0.5 - a[1]) * (c[0] - a[0])) / area;
        const w = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (b[1] - a[1]) * (x + 0.5 - a[0])) / area;
        if (v < 0 || w < 0 || v + w > 1) continue;
        near[y * wide + x] = Math.max(near[y * wide + x], a[2] + (b[2] - a[2]) * v + (c[2] - a[2]) * w);
      }
    }
    // the outlines compared at one scale, standing on one middle line: a picture of another pose scores low
    const [x0, y0, x1, y1] = cut.box;
    const scale = (y1 - y0) / (tall - 2);
    let both = 0, either = 0;
    const half = Math.max(wide, (x1 - x0) / scale) / 2;
    for (let y = 0; y < tall; y++) for (let s = -half; s < half; s++) {
      const mx = Math.floor(s + wide / 2);
      const model = mx >= 0 && mx < wide && near[y * wide + mx] > -Infinity;
      const px = Math.round((x0 + x1) / 2 + s * scale), py = Math.min(cut.height - 1, Math.round(y0 + y * scale));
      const drawn = px >= 0 && px < cut.width && cut.mask[py * cut.width + px] > 0;
      if (model && drawn) both++;
      if (model || drawn) either++;
    }
    const spot = (x, z) => x * right[0] + z * right[2];
    return {
      toward, match: either ? both / either : 0, trust: name === 'front' ? 1.5 : 1,
      hidden: (x, y, z, bias) => { const gx = Math.floor((spot(x, z) - low) / cell), gy = Math.floor((top - y) / cell); return near[Math.min(tall - 1, Math.max(0, gy)) * wide + Math.min(wide - 1, Math.max(0, gx))] > x * toward[0] + z * toward[2] + bias; },
      color: (x, y, z) => sample(cut, x0 + (spot(x, z) - low) / (high - low || 1) * (x1 - x0), y0 + (top - y) / (top - bottom || 1) * (y1 - y0)),
    };
  }
}

/** The colour of a picture between its pixels. */
function sample({ width, height, data }, x, y) {
  const px = Math.min(width - 1, Math.max(0, x)), py = Math.min(height - 1, Math.max(0, y));
  const ix = Math.min(width - 2, Math.floor(px)), iy = Math.min(height - 2, Math.floor(py));
  const fx = px - ix, fy = py - iy;
  const i = (iy * width + ix) * 4;
  return [0, 1, 2].map((k) => (data[i + k] * (1 - fx) + data[i + 4 + k] * fx) * (1 - fy) + (data[i + width * 4 + k] * (1 - fx) + data[i + width * 4 + 4 + k] * fx) * fy);
}

/** Cut a figure from its plain ground: its mask, its box, and its colours run outward so no edge picks up ground. */
export function cutOut({ width, height, data }) {
  if (width < 16 || height < 16) throw new Error('That art picture is too small to paint from.');
  const total = width * height;
  const mask = new Uint8Array(total).fill(1);
  const clear = data[3] < 128 || data[(width - 1) * 4 + 3] < 128;
  if (clear) for (let i = 0; i < total; i++) mask[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
  else {
    const corners = [0, width - 1, total - width, total - 1];
    const ground = [0, 1, 2].map((k) => middle(corners.map((i) => data[i * 4 + k])));
    const plain = (i) => Math.abs(data[i * 4] - ground[0]) <= GROUND_STEP && Math.abs(data[i * 4 + 1] - ground[1]) <= GROUND_STEP && Math.abs(data[i * 4 + 2] - ground[2]) <= GROUND_STEP;
    const queue = [];
    const reach = (i) => { if (mask[i] && plain(i)) { mask[i] = 0; queue.push(i); } };
    for (let x = 0; x < width; x++) { reach(x); reach(total - width + x); }
    for (let y = 0; y < height; y++) { reach(y * width); reach(y * width + width - 1); }
    while (queue.length) { const i = queue.pop(); const x = i % width; if (x) reach(i - 1); if (x < width - 1) reach(i + 1); if (i >= width) reach(i - width); if (i < total - width) reach(i + width); }
  }
  // a speck of dust off the figure must not stretch its box: a row or column counts once a few pixels are in it
  const rows = new Uint32Array(height), columns = new Uint32Array(width);
  for (let i = 0; i < total; i++) if (mask[i]) { rows[Math.floor(i / width)]++; columns[i % width]++; }
  const least = Math.max(2, Math.round(width / 400));
  const box = [columns.findIndex((n) => n >= least), rows.findIndex((n) => n >= least), columns.findLastIndex((n) => n >= least), rows.findLastIndex((n) => n >= least)];
  if (box[0] < 0 || box[1] < 0 || box[2] - box[0] < 8 || box[3] - box[1] < 8 || (box[2] - box[0] > width - 3 && box[3] - box[1] > height - 3)) throw new Error('No figure stands out from the ground in that art picture. Use one on a plain or clear ground.');
  // pixels within a few of the edge are half ground: give them the colour just inside
  const out = new Uint8ClampedArray(data);
  const depth = new Uint8Array(total);
  const thin = Math.max(1, Math.round(height / 500));
  let inner = mask.slice();
  for (let step = 0; step < thin; step++) {
    const less = inner.slice();
    for (let i = 0; i < total; i++) if (inner[i]) { const x = i % width; if (!x || x === width - 1 || i < width || i >= total - width || !inner[i - 1] || !inner[i + 1] || !inner[i - width] || !inner[i + width]) less[i] = 0; }
    inner = less;
  }
  let edge = [];
  for (let i = 0; i < total; i++) if (inner[i]) { depth[i] = 1; edge.push(i); }
  while (edge.length) {
    const next = [];
    for (const i of edge) {
      const x = i % width;
      for (const j of [x ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) if (j >= 0 && j < total && !depth[j]) { depth[j] = 1; out.set(out.subarray(i * 4, i * 4 + 3), j * 4); next.push(j); }
    }
    edge = next;
  }
  return { width, height, data: out, mask, box };
}

/** A cut-out figure turned the other way round. */
function mirrorPicture({ width, height, data, mask, box }) {
  const out = new Uint8ClampedArray(data.length), flipped = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const from = y * width + x, to = y * width + width - 1 - x; out.set(data.subarray(from * 4, from * 4 + 4), to * 4); flipped[to] = mask[from]; }
  return { width, height, data: out, mask: flipped, box: [width - 1 - box[2], box[1], width - 1 - box[0], box[3]] };
}

/** The checksum a PNG chunk ends with. */
function crc(bytes) {
  let sum = ~0;
  for (const byte of bytes) { sum ^= byte; for (let k = 0; k < 8; k++) sum = sum & 1 ? (sum >>> 1) ^ 0xedb88320 : sum >>> 1; }
  return ~sum >>> 0;
}

/** Turn pixels into a PNG without losing the colour under see-through pixels, as a canvas would. */
export async function encodePng({ width, height, data }) {
  const line = width * 4;
  const raw = new Uint8Array((line + 1) * height);
  // each row is stored as its difference from the row above, which packs well for painted surfaces
  for (let y = 0; y < height; y++) { const to = y * (line + 1); raw[to] = 2; for (let x = 0; x < line; x++) raw[to + 1 + x] = data[y * line + x] - (y ? data[(y - 1) * line + x] : 0); }
  const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const head = new Uint8Array(13);
  const view = new DataView(head.buffer);
  view.setUint32(0, width); view.setUint32(4, height); head.set([8, 6, 0, 0, 0], 8);
  const chunks = [['IHDR', head], ['IDAT', packed], ['IEND', new Uint8Array()]].map(([name, body]) => {
    const chunk = new Uint8Array(body.length + 12);
    chunk.set([...name].map((letter) => letter.charCodeAt(0)), 4);
    chunk.set(body, 8);
    const own = new DataView(chunk.buffer);
    own.setUint32(0, body.length);
    own.setUint32(body.length + 8, crc(chunk.subarray(4, body.length + 8)));
    return chunk;
  });
  const out = new Uint8Array(8 + chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  out.set([137, 80, 78, 71, 13, 10, 26, 10]);
  let at = 8;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}
