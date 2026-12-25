// harness/amazing3d/sculpt.mjs - GENERATED: the sculpt brushes.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/SELF-RUN.md).
// the sculpt brushes: grab, smooth and inflate on a working copy's real mesh.
// Pure geometry: no page, no engine, no network. The same code draws a live stroke and replays a saved one.
// Points that share a place move together, so texture seams, hard edges and touching parts never crack open.
// Flow: a brush edit -> applySculpt -> Sculptor (points where they stand at rest) -> stroke -> write into the GLB.
// Works with: project.mjs (replays a sculpt edit), studio/paint.js (paints the same surface),
//   parts.mjs (cuts a piece from it) and studio/brushes.js (the pointer and its panel).

// The most points one working copy may hold while it is sculpted.
const MAX_POINTS = 1000000;
// The most brush touches one saved stroke may hold.
const MAX_DABS = 2000;
// The brushes a saved stroke may name.
export const BRUSHES = ['grab', 'smooth', 'inflate'];
// Bytes a number takes, by glTF component type.
const SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
// Numbers an accessor holds for each entry, by glTF type.
const WIDTHS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** Where one accessor's numbers sit in the buffer; a layout the brushes cannot edit is refused in words. */
function layoutOf(json, bin, index) {
  const accessor = json.accessors?.[index];
  const view = json.bufferViews?.[accessor?.bufferView];
  const size = SIZES[accessor?.componentType];
  const width = WIDTHS[accessor?.type];
  if (!accessor || !view || !size || !width || accessor.sparse) throw new Error('This model stores its mesh in a way the brushes cannot edit.');
  const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const stride = view.byteStride || size * width;
  if (!(accessor.count > 0) || start + (accessor.count - 1) * stride + size * width > bin.length) throw new Error('A mesh in this model points outside its data.');
  return { accessor, start, stride, size, width };
}

/** Read one accessor as plain numbers, whole-number colours and weights turned into 0 to 1. */
export function readNumbers(json, bin, index) {
  const { accessor, start, stride, size, width } = layoutOf(json, bin, index);
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const out = new Float64Array(accessor.count * width);
  const type = accessor.componentType;
  const top = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[type];
  for (let i = 0; i < accessor.count; i++) for (let k = 0; k < width; k++) {
    const at = start + i * stride + k * size;
    let n;
    if (type === 5126) n = view.getFloat32(at, true);
    else if (type === 5125) n = view.getUint32(at, true);
    else if (type === 5123) n = view.getUint16(at, true);
    else if (type === 5122) n = view.getInt16(at, true);
    else if (type === 5121) n = view.getUint8(at);
    else n = view.getInt8(at);
    out[i * width + k] = accessor.normalized && top ? Math.max(n / top, -1) : n;
  }
  return out;
}

/** Two column-major 4 by 4 matrices multiplied. */
function times(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

/** A node's own matrix from its matrix, or its position, turn and size. */
function localMatrix(node) {
  if (node.matrix) return [...node.matrix];
  const [x, y, z, w] = node.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale || [1, 1, 1];
  const [tx, ty, tz] = node.translation || [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1];
}

/** Every node's matrix in the scene, parents first. */
export function worldMatrices(json) {
  const world = new Array(json.nodes.length);
  const child = new Set(json.nodes.flatMap((node) => node.children || []));
  const queue = json.nodes.map((node, index) => index).filter((index) => !child.has(index));
  for (const root of queue) world[root] = localMatrix(json.nodes[root]);
  for (let at = 0; at < queue.length; at++) for (const next of json.nodes[queue[at]].children || []) {
    world[next] = times(world[queue[at]], localMatrix(json.nodes[next]));
    queue.push(next);
  }
  return world;
}

/** Give each node its own copy of a mesh it shares, so a stroke on one never moves the other. */
function separateInstances(state) {
  const { json } = state;
  const owner = new Map();
  json.nodes.forEach((node, index) => {
    const mesh = json.meshes?.[node.mesh];
    if (!mesh) return;
    const taken = mesh.primitives.some((p) => owner.has(p.attributes?.POSITION) && owner.get(p.attributes.POSITION) !== index);
    if (taken) {
      const own = JSON.parse(JSON.stringify(mesh));
      const copies = new Map();
      for (const primitive of own.primitives) for (const name of ['POSITION', 'NORMAL']) {
        const from = primitive.attributes?.[name];
        if (!Number.isInteger(from)) continue;
        if (!copies.has(from)) copies.set(from, copyAccessor(state, from));
        primitive.attributes[name] = copies.get(from);
      }
      node.mesh = json.meshes.length;
      json.meshes.push(own);
    }
    for (const primitive of json.meshes[node.mesh].primitives) if (Number.isInteger(primitive.attributes?.POSITION)) owner.set(primitive.attributes.POSITION, index);
  });
}

/** Append a tight copy of a three-number accessor to the buffer and return its index. */
function copyAccessor(state, index) {
  const { json } = state;
  const from = json.accessors[index];
  const values = Float32Array.from(readNumbers(json, state.bin, index));
  const offset = Math.ceil(state.bin.length / 4) * 4;
  const joined = new Uint8Array(offset + values.byteLength);
  joined.set(state.bin);
  joined.set(new Uint8Array(values.buffer), offset);
  state.bin = joined;
  json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: values.byteLength, target: 34962 });
  const own = { ...JSON.parse(JSON.stringify(from)), bufferView: json.bufferViews.length - 1, byteOffset: 0 };
  json.accessors.push(own);
  return json.accessors.length - 1;
}

/** The invert of a matrix's turning part (3 by 3, column-major), or null when it is flat. */
function invert3(m) {
  const [a, b, c, , d, e, f, , g, h, i] = m;
  const det = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e);
  if (Math.abs(det) < 1e-18) return null;
  return [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det,
    (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det,
    (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
}

/** How strongly a brush of radius r acts at distance d: full in the middle, nothing at the rim. */
export const falloff = (d, r) => { const t = d / r; return t >= 1 ? 0 : (1 - t * t) * (1 - t * t); };

/** The model's surface where it stands at rest: its points, its triangles and what touches what. */
export class Sculptor {
  /** Read every triangle mesh of a parsed GLB; the state itself is only changed by write(). */
  constructor(state) {
    const { json, bin } = state;
    const world = worldMatrices(json);
    this.parts = [];
    let points = 0;
    let triangles = 0;
    json.nodes.forEach((node, nodeIndex) => {
      const known = new Map();
      (json.meshes?.[node.mesh]?.primitives || []).forEach((primitive, primitiveIndex) => {
        const position = primitive.attributes?.POSITION;
        if (!Number.isInteger(position) || (primitive.mode ?? 4) !== 4) return;
        const { accessor } = layoutOf(json, bin, position);
        if (accessor.componentType !== 5126 || accessor.type !== 'VEC3') throw new Error('The brushes need a model whose points are stored as plain numbers.');
        const shared = known.get(position);
        const index = Number.isInteger(primitive.indices) ? readNumbers(json, bin, primitive.indices) : Float64Array.from({ length: accessor.count }, (_, i) => i);
        const skin = json.skins?.[node.skin];
        const part = {
          node: nodeIndex, mesh: node.mesh, primitive: primitiveIndex, material: primitive.material, position,
          normal: Number.isInteger(primitive.attributes.NORMAL) ? primitive.attributes.NORMAL : -1,
          first: shared ?? points, count: accessor.count, fresh: shared === undefined, firstTriangle: triangles,
          triangles: Math.floor(index.length / 3), index, world: world[nodeIndex], skin: null,
        };
        if (skin && Number.isInteger(primitive.attributes.JOINTS_0)) {
          const inverse = Number.isInteger(skin.inverseBindMatrices) ? readNumbers(json, bin, skin.inverseBindMatrices) : null;
          const sets = [];
          for (let set = 0; Number.isInteger(primitive.attributes['JOINTS_' + set]); set++) sets.push([
            readNumbers(json, bin, primitive.attributes['JOINTS_' + set]), readNumbers(json, bin, primitive.attributes['WEIGHTS_' + set])]);
          part.skin = { sets, joints: skin.joints.map((joint, i) => inverse ? times(world[joint], Array.from(inverse.subarray(i * 16, i * 16 + 16))) : world[joint]) };
        }
        if (part.fresh) { known.set(position, points); points += accessor.count; }
        triangles += part.triangles;
        this.parts.push(part);
      });
    });
    if (!this.parts.length) throw new Error('This working copy has no mesh to brush yet. Add a part first.');
    if (points > MAX_POINTS) throw new Error('This model has more than one million points. Make its PC version first, then brush that.');
    this.count = points;
    this.at = new Float64Array(points * 3);
    this.shade = new Float64Array(points * 3);
    this.partOfPoint = new Int32Array(points);
    this.tri = new Uint32Array(triangles * 3);
    this.partOfTriangle = new Int32Array(triangles);
    this.parts.forEach((part, index) => this.#place(state, part, index));
    this.#weld();
    this.#connect();
    this.face = new Float64Array(this.groups * 3);
    this.#groupNormals(null, this.face);
    this.touched = new Set();
  }

  /** The matrix that stands one point of a part where it is seen at rest. */
  #matrix(part, i) {
    if (!part.skin) return part.world;
    const out = new Array(16).fill(0);
    let total = 0;
    for (const [joints, weights] of part.skin.sets) for (let k = 0; k < 4; k++) {
      const weight = weights[i * 4 + k];
      if (!weight) continue;
      const joint = part.skin.joints[joints[i * 4 + k]];
      if (!joint) throw new Error('A skin in this model names a joint it does not have.');
      total += weight;
      for (let n = 0; n < 16; n++) out[n] += joint[n] * weight;
    }
    if (!total) return part.world;
    for (let n = 0; n < 16; n++) out[n] /= total;
    return out;
  }

  /** Stand one part's points, normals and triangles in the scene. */
  #place(state, part, partIndex) {
    const { json, bin } = state;
    for (let t = 0; t < part.triangles; t++) {
      this.partOfTriangle[part.firstTriangle + t] = partIndex;
      for (let k = 0; k < 3; k++) {
        const point = part.index[t * 3 + k];
        if (!(point < part.count)) throw new Error('A triangle in this model names a point it does not have.');
        this.tri[(part.firstTriangle + t) * 3 + k] = part.first + point;
      }
    }
    part.index = null;
    if (!part.fresh) return;
    const local = readNumbers(json, bin, part.position);
    const normals = part.normal >= 0 ? readNumbers(json, bin, part.normal) : null;
    for (let i = 0; i < part.count; i++) {
      const m = this.#matrix(part, i);
      const to = (part.first + i) * 3;
      this.partOfPoint[part.first + i] = partIndex;
      const [x, y, z] = local.subarray(i * 3, i * 3 + 3);
      for (let axis = 0; axis < 3; axis++) this.at[to + axis] = m[axis] * x + m[4 + axis] * y + m[8 + axis] * z + m[12 + axis];
      if (!Number.isFinite(this.at[to] + this.at[to + 1] + this.at[to + 2])) throw new Error('This model has a point that is not a number.');
      const inverse = normals && invert3(m);
      if (!inverse) continue;
      const [a, b, c] = normals.subarray(i * 3, i * 3 + 3);
      const n = [0, 1, 2].map((axis) => inverse[axis * 3] * a + inverse[axis * 3 + 1] * b + inverse[axis * 3 + 2] * c);
      const length = Math.hypot(...n) || 1;
      for (let axis = 0; axis < 3; axis++) this.shade[to + axis] = n[axis] / length;
    }
  }

  /** Group the points that share one place, whatever part, seam or hard edge split them. */
  #weld() {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.at.length; i++) { min[i % 3] = Math.min(min[i % 3], this.at[i]); max[i % 3] = Math.max(max[i % 3], this.at[i]); }
    this.box = { min, max };
    this.size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2], 1e-6);
    const near = this.size * 2e-6;
    const cell = near * 8;
    // a hash of cells, each a chain of the groups in it; a clash of two cells only costs a comparison
    const slots = 1 << Math.max(8, Math.ceil(Math.log2(this.count * 2)));
    const head = new Int32Array(slots).fill(-1);
    const next = new Int32Array(this.count);
    const slot = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (slots - 1);
    this.groupOf = new Uint32Array(this.count);
    const first = [];
    const find = (h, i) => {
      for (let group = head[h]; group >= 0; group = next[group]) {
        const q = first[group] * 3;
        if (Math.abs(this.at[q] - this.at[i]) <= near && Math.abs(this.at[q + 1] - this.at[i + 1]) <= near && Math.abs(this.at[q + 2] - this.at[i + 2]) <= near) return group;
      }
      return -1;
    };
    // a point close to a cell's wall also looks in the cell next door
    const beside = (n, home) => (n - home < 0.125 ? -1 : n - home > 0.875 ? 1 : 0);
    for (let point = 0; point < this.count; point++) {
      const i = point * 3;
      const px = (this.at[i] - min[0]) / cell, py = (this.at[i + 1] - min[1]) / cell, pz = (this.at[i + 2] - min[2]) / cell;
      const x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz);
      const bx = beside(px, x), by = beside(py, y), bz = beside(pz, z);
      const home = slot(x, y, z);
      let found = find(home, i);
      for (let side = 1; side < 8 && found < 0; side++) {
        if ((side & 1 && !bx) || (side & 2 && !by) || (side & 4 && !bz)) continue;
        found = find(slot(x + (side & 1 ? bx : 0), y + (side & 2 ? by : 0), z + (side & 4 ? bz : 0)), i);
      }
      if (found < 0) {
        found = first.length;
        first.push(point);
        next[found] = head[home];
        head[home] = found;
      }
      this.groupOf[point] = found;
    }
    this.groups = first.length;
    this.lead = Uint32Array.from(first);
  }

  /** List each group's points, triangles and neighbouring groups. */
  #connect() {
    const list = (total, pairs) => {
      const start = new Uint32Array(total + 1);
      pairs((from) => { start[from + 1]++; });
      for (let i = 0; i < total; i++) start[i + 1] += start[i];
      const fill = start.slice();
      const items = new Uint32Array(start[total]);
      pairs((from, to) => { items[fill[from]++] = to; });
      return { start, items };
    };
    this.members = list(this.groups, (add) => { for (let i = 0; i < this.count; i++) add(this.groupOf[i], i); });
    this.faces = list(this.groups, (add) => { for (let i = 0; i < this.tri.length; i++) add(this.groupOf[this.tri[i]], Math.floor(i / 3)); });
  }

  /** The neighbours of a group, each once. */
  #around(group) {
    const out = new Set();
    for (let i = this.faces.start[group]; i < this.faces.start[group + 1]; i++) for (let k = 0; k < 3; k++) out.add(this.groupOf[this.tri[this.faces.items[i] * 3 + k]]);
    out.delete(group);
    return out;
  }

  /** The way each group faces, from the triangles around it, bigger triangles counting more. */
  #groupNormals(only, out) {
    const one = (group) => {
      const sum = [0, 0, 0];
      for (let i = this.faces.start[group]; i < this.faces.start[group + 1]; i++) {
        const n = this.triangleNormal(this.faces.items[i]);
        sum[0] += n[0]; sum[1] += n[1]; sum[2] += n[2];
      }
      const length = Math.hypot(...sum) || 1;
      for (let axis = 0; axis < 3; axis++) out[group * 3 + axis] = sum[axis] / length;
    };
    if (only) for (const group of only) one(group); else for (let group = 0; group < this.groups; group++) one(group);
  }

  /** A triangle's normal, as long as twice its area. */
  triangleNormal(triangle) {
    const [a, b, c] = [0, 1, 2].map((k) => this.tri[triangle * 3 + k] * 3);
    const p = this.at;
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  }

  /** The index of the part a node and primitive name, or -1. */
  partAt(node, primitive) { return this.parts.findIndex((part) => part.node === node && part.primitive === primitive); }

  /** The nearest front-facing triangle a ray meets, in one part when only is 0 or more. */
  hit(origin, direction, only = -1) {
    let best = null;
    const p = this.at;
    for (let t = 0; t < this.partOfTriangle.length; t++) {
      if (only >= 0 && this.partOfTriangle[t] !== only) continue;
      const a = this.tri[t * 3] * 3, b = this.tri[t * 3 + 1] * 3, c = this.tri[t * 3 + 2] * 3;
      const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2];
      const e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2];
      const hx = direction[1] * e2z - direction[2] * e2y, hy = direction[2] * e2x - direction[0] * e2z, hz = direction[0] * e2y - direction[1] * e2x;
      const det = e1x * hx + e1y * hy + e1z * hz;
      if (det < 1e-20) continue;
      const sx = origin[0] - p[a], sy = origin[1] - p[a + 1], sz = origin[2] - p[a + 2];
      const u = (sx * hx + sy * hy + sz * hz) / det;
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
      const v = (direction[0] * qx + direction[1] * qy + direction[2] * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const far = (e2x * qx + e2y * qy + e2z * qz) / det;
      if (far > 0 && (!best || far < best.far)) best = { far, triangle: t, u, v };
    }
    if (!best) return null;
    const normal = this.triangleNormal(best.triangle);
    const length = Math.hypot(...normal) || 1;
    return { ...best, part: this.partOfTriangle[best.triangle], point: origin.map((n, axis) => n + direction[axis] * best.far), normal: normal.map((n) => n / length) };
  }

  /** The triangles joined to one triangle through shared points, inside its own part: one loose piece. */
  piece(triangle) {
    const part = this.partOfTriangle[triangle];
    const seen = new Set([triangle]);
    const queue = [triangle];
    const done = new Set();
    for (let i = 0; i < queue.length; i++) for (let k = 0; k < 3; k++) {
      const group = this.groupOf[this.tri[queue[i] * 3 + k]];
      if (done.has(group)) continue;
      done.add(group);
      for (let f = this.faces.start[group]; f < this.faces.start[group + 1]; f++) {
        const next = this.faces.items[f];
        if (!seen.has(next) && this.partOfTriangle[next] === part) { seen.add(next); queue.push(next); }
      }
    }
    return queue;
  }

  /** The groups inside a ball, with how strongly the brush acts on each; facing skips the far side of thin parts. */
  #reach(center, radius, only, facing) {
    const out = new Map();
    for (let group = 0; group < this.groups; group++) {
      const i = this.lead[group] * 3;
      const d = Math.hypot(this.at[i] - center[0], this.at[i + 1] - center[1], this.at[i + 2] - center[2]);
      if (d >= radius) continue;
      if (facing && this.face[group * 3] * facing[0] + this.face[group * 3 + 1] * facing[1] + this.face[group * 3 + 2] * facing[2] < -0.1) continue;
      if (only >= 0) {
        let mine = false;
        for (let m = this.members.start[group]; m < this.members.start[group + 1] && !mine; m++) mine = this.partOfPoint[this.members.items[m]] === only;
        if (!mine) continue;
      }
      out.set(group, falloff(d, radius));
    }
    return out;
  }

  /** Move every point of a group to one place. */
  #move(group, x, y, z) {
    for (let m = this.members.start[group]; m < this.members.start[group + 1]; m++) {
      const i = this.members.items[m] * 3;
      this.at[i] = x; this.at[i + 1] = y; this.at[i + 2] = z;
    }
    this.touched.add(group);
  }

  /** One brush touch [x, y, z, a, b, c]: a, b, c is the pull for grab, and the way the surface faces for the others. */
  dab(op, dab) {
    const only = op.only ? this.partAt(...op.only) : -1;
    if (op.only && only < 0) throw new Error('The part this stroke was made on is not in this working copy.');
    const sides = op.mirror ? [dab, [-dab[0], dab[1], dab[2], -dab[3], dab[4], dab[5]]] : [dab];
    const reach = sides.map((side) => this.#reach(side.slice(0, 3), op.radius, only, op.brush === 'grab' ? null : side.slice(3)));
    const moves = new Map();
    reach.forEach((groups, s) => {
      for (const [group, w] of groups) {
        const i = this.lead[group] * 3;
        let step;
        if (op.brush === 'grab') step = sides[s].slice(3).map((n) => n * w * op.strength);
        else if (op.brush === 'inflate') step = [0, 1, 2].map((axis) => this.face[group * 3 + axis] * w * op.strength * op.radius * 0.08 * (op.inward ? -1 : 1));
        else {
          const near = this.#around(group);
          if (!near.size) continue;
          const mean = [0, 0, 0];
          for (const other of near) for (let axis = 0; axis < 3; axis++) mean[axis] += this.at[this.lead[other] * 3 + axis] / near.size;
          step = mean.map((n, axis) => (n - this.at[i + axis]) * w * op.strength * 0.6);
        }
        const other = moves.get(group);
        // where the two mirrored brushes overlap they share the push, so the middle line stays put sideways
        if (!other) moves.set(group, { w, step });
        else moves.set(group, { w: Math.max(w, other.w), step: step.map((n, axis) => (n + other.step[axis]) * Math.max(w, other.w) / (w + other.w)) });
      }
    });
    for (const [group, { step }] of moves) { const i = this.lead[group] * 3; this.#move(group, this.at[i] + step[0], this.at[i + 1] + step[1], this.at[i + 2] + step[2]); }
  }

  /** Remember where everything stands, for restore(). */
  mark() { return this.at.slice(); }
  /** Put every point this stroke moved back where mark() saw it. */
  restore(mark) { for (const group of this.touched) { const i = this.lead[group] * 3; this.#move(group, mark[i], mark[i + 1], mark[i + 2]); } }

  /**
   * Write the points a stroke moved, and the light on them, into the GLB; returns the accessors it changed.
   * With live true the stroke is still being drawn: what it started from is kept, so the next touch adds to it.
   */
  write(state, live = false) {
    if (!this.touched.size) return new Set();
    const lit = new Set(this.touched);
    for (const group of this.touched) for (const near of this.#around(group)) lit.add(near);
    const now = new Float64Array(this.groups * 3);
    this.#groupNormals(lit, now);
    const { json, bin } = state;
    const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    const layouts = new Map();
    const layout = (index) => { if (!layouts.has(index)) layouts.set(index, layoutOf(json, bin, index)); return layouts.get(index); };
    const changed = new Set();
    for (const group of lit) {
      const before = this.face.slice(group * 3, group * 3 + 3);
      const after = now.slice(group * 3, group * 3 + 3);
      for (let m = this.members.start[group]; m < this.members.start[group + 1]; m++) {
        const point = this.members.items[m];
        const part = this.parts[this.partOfPoint[point]];
        const i = point - part.first;
        const matrix = this.#matrix(part, i);
        if (this.touched.has(group)) {
          const inverse = invert3(matrix);
          if (!inverse) continue;
          const d = [0, 1, 2].map((axis) => this.at[point * 3 + axis] - matrix[12 + axis]);
          const { start, stride } = layout(part.position);
          for (let axis = 0; axis < 3; axis++) view.setFloat32(start + i * stride + axis * 4, inverse[axis] * d[0] + inverse[3 + axis] * d[1] + inverse[6 + axis] * d[2], true);
          changed.add(part.position);
        }
        if (part.normal < 0) continue;
        const turned = turn(before, after, this.shade.slice(point * 3, point * 3 + 3));
        if (!live) this.shade.set(turned, point * 3);
        const n = [0, 1, 2].map((axis) => matrix[axis * 4] * turned[0] + matrix[axis * 4 + 1] * turned[1] + matrix[axis * 4 + 2] * turned[2]);
        const length = Math.hypot(...n);
        const place = layout(part.normal);
        if (!length || place.accessor.componentType !== 5126) continue;
        for (let axis = 0; axis < 3; axis++) view.setFloat32(place.start + i * place.stride + axis * 4, n[axis] / length, true);
        changed.add(part.normal);
      }
      if (!live) this.face.set(after, group * 3);
    }
    for (const part of this.parts) if (changed.has(part.position)) bounds(state, part.position);
    if (!live) this.touched.clear();
    return changed;
  }
}

/** Turn a normal by the same turn that takes one direction to another. */
function turn(from, to, n) {
  const dot = from[0] * to[0] + from[1] * to[1] + from[2] * to[2];
  if (dot > 1 - 1e-12) return n;
  if (dot < -0.999) return to;
  const v = [from[1] * to[2] - from[2] * to[1], from[2] * to[0] - from[0] * to[2], from[0] * to[1] - from[1] * to[0]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const one = cross(v, n);
  const two = cross(v, one);
  return [0, 1, 2].map((axis) => n[axis] + one[axis] + two[axis] / (1 + dot));
}

/** Bring a position accessor's stated smallest and largest corner up to date. */
function bounds(state, index) {
  const { accessor, start, stride } = layoutOf(state.json, state.bin, index);
  const view = new DataView(state.bin.buffer, state.bin.byteOffset, state.bin.byteLength);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < accessor.count; i++) for (let axis = 0; axis < 3; axis++) {
    const n = view.getFloat32(start + i * stride + axis * 4, true);
    min[axis] = Math.min(min[axis], n); max[axis] = Math.max(max[axis], n);
  }
  accessor.min = min; accessor.max = max;
}

/** Refuse a stroke that is not one the brushes make. */
function checkStroke(op) {
  const number = (n, low, high) => Number.isFinite(n) && n >= low && n <= high;
  if (!BRUSHES.includes(op.brush)) throw new Error('Choose grab, smooth or inflate.');
  if (!number(op.radius, 1e-6, 100000) || !number(op.strength, 0, 1)) throw new Error('A brush needs a size above zero and a strength from 0 to 1.');
  if (!Array.isArray(op.dabs) || !op.dabs.length || op.dabs.length > MAX_DABS || op.dabs.some((dab) => !Array.isArray(dab) || dab.length !== 6 || dab.some((n) => !number(n, -100000, 100000)))) throw new Error('This brush stroke is empty, too long or damaged.');
  if (op.only && (!Array.isArray(op.only) || op.only.length !== 2 || !op.only.every(Number.isInteger))) throw new Error('This brush stroke names no real part.');
}

/** Replay one saved brush stroke on a parsed GLB. The same stroke on the same model always gives the same bytes. */
export function applySculpt(state, op) {
  checkStroke(op);
  separateInstances(state);
  const sculptor = new Sculptor(state);
  for (const dab of op.dabs) sculptor.dab(op, dab);
  if (!sculptor.touched.size) throw new Error('The brush did not touch the model.');
  for (const group of sculptor.touched) { const i = sculptor.lead[group] * 3; if (!Number.isFinite(sculptor.at[i] + sculptor.at[i + 1] + sculptor.at[i + 2])) throw new Error('This stroke would tear the model.'); }
  sculptor.write(state);
}
