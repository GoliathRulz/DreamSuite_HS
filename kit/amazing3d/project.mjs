// harness/amazing3d/project.mjs - GENERATED: the native GLB reader and writer the loop edits with (no Blender, no AI).
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/SELF-RUN.md).
import { applySculpt } from './sculpt.mjs';
import { applyPart, applyPicture, finish } from './parts.mjs';

const LIMIT = 128 * 1024 * 1024; // Bound imported working copies before parsing or allocating their geometry.
const maxEdits = 1000;
const keptBytes = 192 * 1024 * 1024;
const copy = value => JSON.parse(JSON.stringify(value));
const vector = (value, size, max = 100000) => Array.isArray(value) && value.length === size && value.every(n => Number.isFinite(n) && Math.abs(n) <= max);
const integer = (n, max) => Number.isSafeInteger(n) && n >= 0 && n < max;

export function readNativeGlb(input) {
  const bytes = new Uint8Array(input);
  if (bytes.length < 28 || bytes.length > LIMIT) throw new Error('Choose a GLB between 28 bytes and 128 MB.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.length) throw new Error('Invalid GLB version or file length.');
  let json;
  let bin = new Uint8Array();
  let sawBin = false;
  for (let offset = 12; offset < bytes.length;) {
    if (offset + 8 > bytes.length) throw new Error('Truncated GLB chunk.');
    const size = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    if (size % 4 || offset + 8 + size > bytes.length) throw new Error('Invalid GLB chunk length.');
    const chunk = bytes.subarray(offset + 8, offset + 8 + size);
    if (type === 0x4e4f534a && offset === 12 && !json) json = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942 && json && !sawBin) { bin = chunk.slice(); sawBin = true; }
    else throw new Error('Unsupported or repeated GLB chunk.');
    offset += 8 + size;
  }
  if (json?.asset?.version !== '2.0' || !Array.isArray(json.nodes) || !json.nodes.length || json.nodes.length > 10000) throw new Error('GLB needs a valid scene with 1 to 10,000 nodes.');
  const parents = new Uint16Array(json.nodes.length);
  for (const node of json.nodes) {
    if (!node || (node.children && !Array.isArray(node.children))) throw new Error('Invalid scene node.');
    for (const child of node.children || []) if (!integer(child, json.nodes.length) || ++parents[child] > 1) throw new Error('Scene nodes need valid, unique parents.');
    for (const [key, size] of [['translation',3],['rotation',4],['scale',3],['matrix',16]]) if (node[key] && !vector(node[key], size)) throw new Error('Invalid node transform.');
  }
  const roots = Array.from(parents, (count, index) => count === 0 ? index : -1).filter(index => index >= 0);
  for (let index = 0; index < roots.length; index++) for (const child of json.nodes[roots[index]].children || []) if (--parents[child] === 0) roots.push(child);
  if (roots.length !== json.nodes.length) throw new Error('Cyclic scene hierarchy is not supported.');
  if ((json.buffers || []).length > 1 || (json.buffers || []).some(b => b.uri || !Number.isSafeInteger(b.byteLength) || b.byteLength < 0 || b.byteLength > bin.length) || (json.images || []).some(image => image.uri)) throw new Error('Use a self-contained GLB with embedded images and one buffer.');
  const supported = new Set(['EXT_texture_webp', 'KHR_texture_transform', 'KHR_materials_unlit',
    'KHR_materials_clearcoat', 'KHR_materials_emissive_strength', 'KHR_materials_specular', 'KHR_materials_ior',
    'KHR_materials_sheen', 'KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_iridescence',
    'KHR_materials_anisotropy', 'KHR_materials_dispersion']);
  const unsupported = (json.extensionsUsed || []).filter(name => !supported.has(name));
  if (unsupported.length) throw new Error('GLB extension not supported: ' + unsupported.join(', ') + '. Export without these extensions; compressed meshes need an uncompressed GLB.');
  return { json, bin };
}

export function writeNativeGlb(json, bin) {
  const metadata = copy(json);
  if (bin.length) metadata.buffers = [{ byteLength: bin.length }];
  else delete metadata.buffers;
  const encoded = new TextEncoder().encode(JSON.stringify(metadata));
  const jsonSize = Math.ceil(encoded.length / 4) * 4;
  const binSize = Math.ceil(bin.length / 4) * 4;
  const output = new Uint8Array((bin.length ? 28 : 20) + jsonSize + binSize);
  if (output.length > LIMIT) throw new Error('The edited GLB exceeds 128 MB.');
  const view = new DataView(output.buffer);
  [0x46546c67, 2, output.length, jsonSize, 0x4e4f534a].forEach((n, i) => view.setUint32(i * 4, n, true));
  output.fill(32, 20, 20 + jsonSize);
  output.set(encoded, 20);
  if (bin.length) {
    view.setUint32(20 + jsonSize, binSize, true);
    view.setUint32(24 + jsonSize, 0x004e4942, true);
    output.set(bin, 28 + jsonSize);
  }
  return output;
}

function positionLayout(json, bin, index) {
  const accessor = json.accessors?.[index];
  const buffer = json.bufferViews?.[accessor?.bufferView];
  if (!accessor || accessor.componentType !== 5126 || accessor.type !== 'VEC3' || accessor.sparse || accessor.normalized || !buffer || buffer.buffer !== 0) throw new Error('Vertex editing requires an uncompressed float position accessor.');
  const start = (buffer.byteOffset || 0) + (accessor.byteOffset || 0);
  const stride = buffer.byteStride || 12;
  if (!Number.isSafeInteger(accessor.count) || accessor.count < 1 || accessor.count > 1000000 || !Number.isSafeInteger(start) || start < 0 || start % 4 || !Number.isSafeInteger(stride) || stride < 12 || stride % 4 || start + (accessor.count - 1) * stride + 12 > bin.length || (accessor.byteOffset || 0) + (accessor.count - 1) * stride + 12 > buffer.byteLength) throw new Error('Invalid position buffer bounds.');
  return { accessor, start, stride };
}

function roundPrimitive(shape) {
  const positions = [], normals = [], uv = [], indices = [];
  const segments = 32;
  if (shape === 'sphere') {
    const rings = 16;
    for (let row = 0; row <= rings; row++) for (let column = 0; column <= segments; column++) {
      const latitude = Math.PI * row / rings;
      const longitude = 2 * Math.PI * column / segments;
      const normal = [Math.sin(latitude) * Math.cos(longitude), Math.cos(latitude), Math.sin(latitude) * Math.sin(longitude)];
      positions.push(...normal.map(value => value * 0.5)); normals.push(...normal); uv.push(column / segments, 1 - row / rings);
    }
    for (let row = 0; row < rings; row++) for (let column = 0; column < segments; column++) {
      const a = row * (segments + 1) + column;
      const b = a + segments + 1;
      if (row > 0) indices.push(a, a + 1, b);
      if (row < rings - 1) indices.push(a + 1, b + 1, b);
    }
  } else {
    for (let column = 0; column <= segments; column++) {
      const angle = 2 * Math.PI * column / segments;
      const x = Math.cos(angle), z = Math.sin(angle);
      for (const y of [-0.5, 0.5]) { positions.push(x * 0.5, y, z * 0.5); normals.push(x, 0, z); uv.push(column / segments, y + 0.5); }
      if (column < segments) { const a = column * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    for (const side of [-1, 1]) {
      const center = positions.length / 3;
      positions.push(0, side * 0.5, 0); normals.push(0, side, 0); uv.push(0.5, 0.5);
      for (let column = 0; column <= segments; column++) {
        const angle = 2 * Math.PI * column / segments;
        const x = Math.cos(angle) * 0.5, z = Math.sin(angle) * 0.5;
        positions.push(x, side * 0.5, z); normals.push(0, side, 0); uv.push(x + 0.5, z + 0.5);
        if (column < segments) indices.push(center, center + column + (side > 0 ? 2 : 1), center + column + (side > 0 ? 1 : 2));
      }
    }
  }
  return { positions, normals, uv, indices };
}

const filesOf = operation => [operation, ...(Array.isArray(operation.pictures) ? operation.pictures : [])].map(one => one?.asset).filter(Boolean);

const detach = state => ({ json: copy(state.json), bin: state.bin.slice(), ...(state.pictures ? { pictures: new Map(state.pictures) } : {}) });

const toText = bytes => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
};

const fromText = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));

function applyOperation(state, operation, assets) {
  const { json, bin } = state;
  if (!operation || typeof operation !== 'object') throw new Error('Invalid edit.');
  if (operation.type === 'sculpt') { applySculpt(state, operation); return; }
  if (operation.type === 'paint' || operation.type === 'part') {
    const files = filesOf(operation);
    if (!files.length || files.some(id => !assets.has(id))) throw new Error('This edit needs a picture or part that the project does not hold.');
    if (operation.type === 'part') applyPart(state, readNativeGlb(assets.get(operation.asset)), operation.name);
    else for (const one of operation.pictures) applyPicture(state, one, assets.get(one.asset));
    return;
  }
  if (operation.type === 'transform') {
    if (!integer(operation.node, json.nodes.length) || !vector(operation.position, 3) || !vector(operation.rotation, 4, 1) || Math.abs(Math.hypot(...operation.rotation) - 1) > 0.0001 || !vector(operation.scale, 3, 1000) || operation.scale.some(n => n < 0.0001)) throw new Error('Enter a valid transform with positive scale and a unit rotation.');
    const node = json.nodes[operation.node];
    delete node.matrix;
    node.translation = [...operation.position]; node.rotation = [...operation.rotation]; node.scale = [...operation.scale];
  } else if (operation.type === 'vertex') {
    if (!integer(operation.accessor, json.accessors?.length || 0) || !vector(operation.position, 3)) throw new Error('Invalid vertex edit.');
    if (!(json.meshes || []).some(mesh => mesh.primitives.some(p => p.attributes?.POSITION === operation.accessor))) throw new Error('Select a mesh position accessor, not animation or skin data.');
    const layout = positionLayout(json, bin, operation.accessor);
    if (!integer(operation.index, layout.accessor.count)) throw new Error('Vertex index is outside this mesh.');
    const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    operation.position.forEach((n, axis) => view.setFloat32(layout.start + operation.index * layout.stride + axis * 4, n, true));
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < layout.accessor.count; i++) for (let axis = 0; axis < 3; axis++) {
      const n = view.getFloat32(layout.start + i * layout.stride + axis * 4, true);
      if (!Number.isFinite(n)) throw new Error('Mesh contains a nonfinite vertex.');
      min[axis] = Math.min(min[axis], n); max[axis] = Math.max(max[axis], n);
    }
    layout.accessor.min = min; layout.accessor.max = max;
  } else if (operation.type === 'material') {
    const node = json.nodes[operation.node];
    const mesh = json.meshes?.[node?.mesh];
    const primitive = mesh?.primitives?.[operation.primitive];
    if (!integer(operation.node, json.nodes.length) || !integer(operation.primitive, mesh?.primitives?.length || 0) || !primitive || !vector(operation.color, 4, 1) || operation.color.some(n => n < 0) || !Number.isFinite(operation.metallic) || operation.metallic < 0 || operation.metallic > 1 || !Number.isFinite(operation.roughness) || operation.roughness < 0 || operation.roughness > 1) throw new Error('Choose a mesh primitive and color, metalness and roughness between zero and one.');
    const replacement = copy(json.materials?.[primitive.material] || {});
    replacement.pbrMetallicRoughness ||= {};
    Object.assign(replacement.pbrMetallicRoughness, { baseColorFactor: [...operation.color], metallicFactor: operation.metallic, roughnessFactor: operation.roughness });
    json.materials ||= [];
    const materialIndex = json.materials.length;
    json.materials.push(replacement);
    const isolatedMesh = copy(mesh);
    isolatedMesh.primitives[operation.primitive].material = materialIndex;
    node.mesh = json.meshes.length;
    json.meshes.push(isolatedMesh);
  } else if (operation.type === 'animation') {
    const { name, times, tracks } = operation;
    if (typeof name !== 'string' || !name.trim() || name.length > 80 || (json.animations || []).some(clip => clip.name === name)) throw new Error('Choose a unique action name of 1 to 80 characters.');
    if (!Array.isArray(times) || times.length < 2 || times.length > 2048 || times[0] !== 0 || times.some((time, index) => !Number.isFinite(time) || time < 0 || time > 60 || (index && Math.fround(time) <= Math.fround(times[index - 1])))) throw new Error('Action times must start at zero and increase, with 2 to 2048 samples within 60 seconds.');
    if (!Array.isArray(tracks) || !tracks.length || tracks.length > 256) throw new Error('An action needs 1 to 256 transform tracks.');
    const seen = new Set();
    for (const track of tracks) {
      const morphCounts = track.path === 'weights' ? json.meshes?.[json.nodes[track.node]?.mesh]?.primitives?.map(primitive => primitive.targets?.length || 0) : null;
      const size = track.path === 'weights' ? morphCounts?.[0] : track.path === 'rotation' ? 4 : 3;
      const key = track.node + ':' + track.path;
      if (!integer(track.node, json.nodes.length) || json.nodes[track.node].matrix || !['translation','rotation','scale','weights'].includes(track.path) || !size || (morphCounts && (size > 128 || morphCounts.some(count => count !== size))) || seen.has(key) || !Array.isArray(track.values) || track.values.length !== times.length * size || track.values.some(value => !Number.isFinite(value) || Math.abs(value) > 100000)) throw new Error('Action tracks need unique valid nodes and finite values matching every sample and morph target.');
      if (track.path === 'scale' && track.values.some(value => value < 0.0001 || value > 1000)) throw new Error('Animated scales must stay positive and within the editing range.');
      if (track.path === 'rotation') for (let index = 0; index < track.values.length; index += 4) if (Math.abs(Math.hypot(...track.values.slice(index, index + 4)) - 1) > 0.0001) throw new Error('Animated rotations must be unit quaternions.');
      seen.add(key);
    }
    json.bufferViews ||= []; json.accessors ||= []; json.animations ||= [];
    const append = (values, type, count, bounds = {}) => {
      const offset = Math.ceil(state.bin.length / 4) * 4;
      const joined = new Uint8Array(offset + values.length * 4); joined.set(state.bin);
      const view = new DataView(joined.buffer);
      values.forEach((value, index) => view.setFloat32(offset + index * 4, value, true));
      state.bin = joined;
      const bufferView = json.bufferViews.length;
      json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: values.length * 4 });
      const accessor = json.accessors.length;
      json.accessors.push({ bufferView, componentType: 5126, count, type, ...bounds });
      return accessor;
    };
    const input = append(times, 'SCALAR', times.length, { min: [0], max: [times[times.length - 1]] });
    const clip = { name, samplers: [], channels: [] };
    for (const track of tracks) {
      const output = append(track.values, track.path === 'weights' ? 'SCALAR' : track.path === 'rotation' ? 'VEC4' : 'VEC3', track.path === 'weights' ? track.values.length : times.length);
      clip.channels.push({ sampler: clip.samplers.length, target: { node: track.node, path: track.path } });
      clip.samplers.push({ input, output, interpolation: 'LINEAR' });
    }
    json.animations.push(clip);
  } else if (operation.type === 'box' || operation.type === 'primitive') {
    if (typeof operation.name !== 'string' || !operation.name.trim() || operation.name.length > 80 || json.nodes.length >= 10000) throw new Error('Give the new part a name of 1 to 80 characters.');
    const shape = operation.type === 'box' ? 'box' : operation.shape;
    if (!['box', 'sphere', 'cylinder'].includes(shape)) throw new Error('Choose box, sphere or cylinder geometry.');
    let positions = [], normals = [], uv = [], indices = [];
    const faces = [ [[0,0,1],[1,0,0],[0,1,0]], [[0,0,-1],[-1,0,0],[0,1,0]], [[1,0,0],[0,0,-1],[0,1,0]], [[-1,0,0],[0,0,1],[0,1,0]], [[0,1,0],[1,0,0],[0,0,-1]], [[0,-1,0],[1,0,0],[0,0,1]] ];
    for (const [normal, horizontal, vertical] of shape === 'box' ? faces : []) {
      const first = positions.length / 3;
      for (const [u, v] of [[0,0],[1,0],[1,1],[0,1]]) {
        for (let axis = 0; axis < 3; axis++) positions.push(normal[axis] * 0.5 + horizontal[axis] * (u - 0.5) + vertical[axis] * (v - 0.5));
        normals.push(...normal); uv.push(u, v);
      }
      indices.push(first, first+1, first+2, first, first+2, first+3);
    }
    if (shape !== 'box') ({ positions, normals, uv, indices } = roundPrimitive(shape));
    json.bufferViews ||= []; json.accessors ||= []; json.materials ||= []; json.meshes ||= [];
    const append = (array, type, componentType, count, target, extra = {}) => {
      const offset = Math.ceil(state.bin.length / 4) * 4;
      const bytes = new Uint8Array(array.buffer);
      const joined = new Uint8Array(offset + bytes.length); joined.set(state.bin); joined.set(bytes, offset); state.bin = joined;
      const bufferView = json.bufferViews.length; json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
      const accessor = json.accessors.length; json.accessors.push({ bufferView, componentType, count, type, ...extra }); return accessor;
    };
    const vertexCount = positions.length / 3;
    const attributes = { POSITION: append(new Float32Array(positions), 'VEC3', 5126, vertexCount, 34962, { min: [-0.5,-0.5,-0.5], max: [0.5,0.5,0.5] }), NORMAL: append(new Float32Array(normals), 'VEC3', 5126, vertexCount, 34962), TEXCOORD_0: append(new Float32Array(uv), 'VEC2', 5126, vertexCount, 34962) };
    const index = append(new Uint16Array(indices), 'SCALAR', 5123, indices.length, 34963);
    const material = json.materials.length; json.materials.push({ name: 'New part', pbrMetallicRoughness: { baseColorFactor: [0.8,0.6,0.2,1], metallicFactor: 0, roughnessFactor: 0.7 } });
    const mesh = json.meshes.length; json.meshes.push({ name: operation.name, primitives: [{ attributes, indices: index, material }] });
    const node = json.nodes.length; json.nodes.push({ name: operation.name, mesh, scale: [0.25,0.25,0.25], translation: [0,0.125,0] });
    json.scenes ||= [{ nodes: [] }]; json.scene ??= 0;
    if (!json.scenes[json.scene]) throw new Error('The active scene is missing.');
    json.scenes[json.scene].nodes ||= []; json.scenes[json.scene].nodes.push(node);
  } else throw new Error('Unsupported edit type.');
}

export class NativeProject {
  #original;
  #operations = [];
  #cursor = 0;
  #sourceHash;
  #assets = new Map();
  #kept = [];
  get sourceHash() { return this.#sourceHash; }
  get operations() { return copy(this.#operations); }
  get cursor() { return this.#cursor; }
  get stamp() { return this.#cursor + JSON.stringify(this.#operations); }
  constructor(bytes, sourceHash) {
    if (!/^[a-f0-9]{64}$/.test(sourceHash)) throw new Error('A source SHA-256 is required.');
    this.#sourceHash = sourceHash;
    this.#original = new Uint8Array(bytes).slice();
    readNativeGlb(this.#original);
  }
  current() { return finish(this.#replay(this.#cursor)); }
  #replay(count) {
    const near = this.#kept.filter(kept => kept.count <= count).at(-1);
    const state = near ? detach(near.state) : readNativeGlb(this.#original);
    for (let i = near?.count || 0; i < count; i++) applyOperation(state, this.#operations[i], this.#assets);
    if (count && near?.count !== count) this.#keep(count, detach(state));
    return state;
  }
  #keep(count, state) {
    this.#kept = this.#kept.filter(kept => kept.count !== count).concat({ count, state }).sort((a, b) => a.count - b.count);
    let bytes = this.#kept.reduce((sum, kept) => sum + kept.state.bin.length, 0);
    while (this.#kept.length > 1 && bytes > keptBytes) {
      const [gone] = this.#kept.splice(this.#kept[0].count === count ? 1 : 0, 1);
      bytes -= gone.state.bin.length;
    }
  }
  edit(operation, files = []) {
    if (this.#cursor >= maxEdits) throw new Error('Export this working copy before adding more than ' + maxEdits + ' edits.');
    const own = copy(operation);
    const assets = new Map(this.#assets);
    files.forEach((bytes, i) => {
      let id = 1;
      while (assets.has('a' + id)) id++;
      (own.pictures ? own.pictures[i] : own).asset = 'a' + id;
      assets.set('a' + id, new Uint8Array(bytes).slice());
    });
    const state = this.#replay(this.#cursor);
    applyOperation(state, own, assets); // On a detached copy: a rejected edit changes nothing.
    this.#operations = this.#operations.slice(0, this.#cursor).concat(own);
    this.#cursor++;
    const used = new Set(this.#operations.flatMap(filesOf));
    this.#assets = new Map([...assets].filter(([id]) => used.has(id)));
    this.#kept = this.#kept.filter(kept => kept.count < this.#cursor);
    this.#keep(this.#cursor, state);
  }
  undo() { if (this.#cursor) this.#cursor--; }
  redo() { if (this.#cursor < this.#operations.length) this.#cursor++; }
  exportGlb() { const state = this.current(); return writeNativeGlb(state.json, state.bin); }
  exportOriginal() { return this.#original.slice(); }
  save() {
    const project = { format: 'amazing3d-native-project', version: 1, sourceHash: this.#sourceHash, operations: copy(this.#operations), cursor: this.#cursor };
    if (this.#assets.size) project.assets = Object.fromEntries([...this.#assets].map(([id, bytes]) => [id, toText(bytes)]));
    return project;
  }
  load(project) {
    if (project?.format !== 'amazing3d-native-project' || project.version !== 1 || project.sourceHash !== this.#sourceHash || !Array.isArray(project.operations) || project.operations.length > maxEdits || !Number.isInteger(project.cursor) || project.cursor < 0 || project.cursor > project.operations.length) throw new Error('This project does not match this Original, or its history is invalid.');
    const before = [this.#operations, this.#assets, this.#kept, this.#cursor];
    try {
      this.#assets = new Map(Object.entries(project.assets || {}).map(([id, text]) => [id, fromText(text)]));
      this.#operations = copy(project.operations);
      this.#kept = [];
      this.#replay(this.#operations.length);
      this.#cursor = project.cursor;
    } catch (error) {
      [this.#operations, this.#assets, this.#kept, this.#cursor] = before;
      throw error;
    }
  }
}
