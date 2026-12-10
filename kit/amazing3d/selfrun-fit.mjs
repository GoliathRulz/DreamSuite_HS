// harness/amazing3d/selfrun-fit.mjs - GENERATED: the outline fit: moves a model's outline toward the art, band by band.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/SELF-RUN.md).
export const FIT_LIMIT = { min: 0.8, max: 1.25 };
export const SHIFT_LIMIT = 0.05;
const FLOAT = 5126; // glTF componentType for 32-bit floats, the only positions this edits

function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

function compose(node) {
  if (node.matrix) return node.matrix.slice();
  const [tx, ty, tz] = node.translation || [0, 0, 0];
  const [x, y, z, w] = node.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale || [1, 1, 1];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function invert(m) {
  const inv = new Array(16);
  inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
  inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
  inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
  inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
  inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
  inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
  inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
  inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
  inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
  inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
  inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
  inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
  inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
  inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
  inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
  inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
  const det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
  if (Math.abs(det) < 1e-12) throw new Error('a scene node has a flat (non-invertible) transform: the fit cannot move its points');
  return inv.map((v) => v / det);
}

const apply = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

function positionLists(json) {
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene ? scene.nodes : json.nodes.map((_, i) => i);
  const found = new Map();
  const walk = (index, parent) => {
    const node = json.nodes[index];
    const world = multiply(parent, compose(node));
    if (node.mesh !== undefined) for (const prim of json.meshes[node.mesh].primitives) {
      const accessor = prim.attributes?.POSITION;
      if (accessor === undefined) continue;
      if (found.has(accessor) && found.get(accessor).node !== index) throw new Error('one point list is drawn in two places (accessor ' + accessor + '): the fit would move both; refused');
      found.set(accessor, { node: index, world });
    }
    for (const child of node.children || []) walk(child, world);
  };
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const r of roots) walk(r, identity);
  return found;
}

function view(json, bin, index) {
  const accessor = json.accessors[index];
  if (accessor.componentType !== FLOAT || accessor.type !== 'VEC3' || accessor.normalized || accessor.sparse) throw new Error('positions in accessor ' + index + ' are packed, quantised or sparse: the fit edits plain float points only');
  const bufferView = json.bufferViews[accessor.bufferView];
  const stride = bufferView.byteStride || 12;
  const start = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
  const data = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  return { accessor, count: accessor.count, get: (i, c) => data.getFloat32(start + i * stride + c * 4, true), set: (i, c, v) => data.setFloat32(start + i * stride + c * 4, v, true) };
}

export function worldBox(glb) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const [index, { world }] of positionLists(glb.json)) {
    const points = view(glb.json, glb.bin, index);
    for (let i = 0; i < points.count; i++) {
      const p = apply(world, points.get(i, 0), points.get(i, 1), points.get(i, 2));
      for (let c = 0; c < 3; c++) { if (p[c] < min[c]) min[c] = p[c]; if (p[c] > max[c]) max[c] = p[c]; }
    }
  }
  return { min, max };
}

function ratios(measured, gain, smooth) {
  const raw = measured.model.widths.map((m, b) => {
    const a = measured.art.widths[b];
    if (m < 0.004 || a < 0.004) return 1;
    return 1 + gain * (a / m - 1);
  });
  return raw.map((_, b) => {
    let sum = 0, n = 0;
    for (let k = Math.max(0, b - smooth); k <= Math.min(raw.length - 1, b + smooth); k++) { sum += raw[k]; n++; }
    return Math.min(FIT_LIMIT.max, Math.max(FIT_LIMIT.min, sum / n));
  });
}

function shifts(measured, gain, smooth) {
  const raw = measured.model.centres.map((m, b) => (measured.model.widths[b] < 0.004 || measured.art.widths[b] < 0.004) ? 0 : gain * (measured.art.centres[b] - m));
  return raw.map((_, b) => {
    let sum = 0, n = 0;
    for (let k = Math.max(0, b - smooth); k <= Math.min(raw.length - 1, b + smooth); k++) { sum += raw[k]; n++; }
    return Math.min(SHIFT_LIMIT, Math.max(-SHIFT_LIMIT, sum / n));
  });
}

function lookup(values, top, height) {
  const bands = values.length;
  return (y) => {
    const t = Math.min(bands - 1, Math.max(0, (top - y) / height * bands - 0.5));
    const lo = Math.floor(t), hi = Math.min(bands - 1, lo + 1), f = t - lo;
    return values[lo] * (1 - f) + values[hi] * f;
  };
}

export function fitOutline(glb, measure, settings = {}) {
  const gain = Math.min(1, Math.max(0.1, Number(settings.gain ?? 0.7)));
  const smooth = Math.min(8, Math.max(0, Math.round(Number(settings.smooth ?? 2))));
  const json = JSON.parse(JSON.stringify(glb.json));
  const bin = glb.bin.slice();
  const box = worldBox({ json, bin });
  const height = box.max[1] - box.min[1];
  const seen = measure.world;
  for (let c = 0; c < 3; c++) if (Math.abs(seen.min[c] - box.min[c]) > height * 0.01 || Math.abs(seen.max[c] - box.max[c]) > height * 0.01) throw new Error('the rendered rest pose is not the file\'s bind pose (world boxes differ by over 1% of the height): fit refused');
  const front = measure.views.front ? ratios(measure.views.front, gain, smooth) : null;
  const side = measure.views.side ? ratios(measure.views.side, gain, smooth) : null;
  const centreX = measure.views.front ? lookup(measure.views.front.model.centres.map((c) => (box.min[0] + box.max[0]) / 2 + c * height), box.max[1], height) : () => 0;
  const centreZ = measure.views.side ? lookup(measure.views.side.model.centres.map((c) => (box.min[2] + box.max[2]) / 2 - c * height), box.max[1], height) : () => 0;
  const moveX = measure.views.front ? lookup(shifts(measure.views.front, gain, smooth).map((d) => d * height), box.max[1], height) : () => 0;
  const moveZ = measure.views.side ? lookup(shifts(measure.views.side, gain, smooth).map((d) => -d * height), box.max[1], height) : () => 0;
  const scaleX = front ? lookup(front, box.max[1], height) : () => 1;
  const scaleZ = side ? lookup(side, box.max[1], height) : () => 1;
  for (const [index, { world }] of positionLists(json)) {
    const back = invert(world);
    const points = view(json, bin, index);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < points.count; i++) {
      const p = apply(world, points.get(i, 0), points.get(i, 1), points.get(i, 2));
      const y = p[1];
      const cx = centreX(y), cz = centreZ(y);
      const local = apply(back, cx + (p[0] - cx) * scaleX(y) + moveX(y), y, cz + (p[2] - cz) * scaleZ(y) + moveZ(y));
      for (let c = 0; c < 3; c++) { points.set(i, c, local[c]); if (local[c] < min[c]) min[c] = local[c]; if (local[c] > max[c]) max[c] = local[c]; }
    }
    points.accessor.min = min; points.accessor.max = max;
  }
  return { json, bin, ratios: { front, side } };
}
