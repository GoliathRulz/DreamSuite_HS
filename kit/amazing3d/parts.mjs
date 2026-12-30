// harness/amazing3d/parts.mjs - GENERATED: the parts library.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/SELF-RUN.md).
// the parts library's cutting and joining: a piece out of one model, into another.
// It also puts painted pictures in a file, which is the same kind of joining.
// A piece keeps its shape, normals, texture and material, standing where it stood, as a small GLB of its own.
// Pure data work: no page, no engine, no network. Actions never travel with a part; a part's own skeleton does.
// Flow: a picked piece -> cutPiece -> a GLB for the shelf -> applyPart (a saved edit) -> the working copy.
// Works with: sculpt.mjs (the surface a piece is picked on), project.mjs (replays the joining
//   edit) and studio/brushes.js (the shelf and its buttons).
import { readNumbers } from './sculpt.mjs';

// The texture slots of a material, by the object that holds each one.
const SLOTS = [['pbrMetallicRoughness', 'baseColorTexture'], ['pbrMetallicRoughness', 'metallicRoughnessTexture'], [null, 'normalTexture'], [null, 'occlusionTexture'], [null, 'emissiveTexture']];
/** A deep copy of plain data. */
const copy = (value) => JSON.parse(JSON.stringify(value));

/** Visit every texture reference in a material, its extensions' ones included. */
function eachTexture(material, visit) {
  for (const [holder, name] of SLOTS) { const slot = (holder ? material[holder] : material)?.[name]; if (slot) visit(slot); }
  for (const extension of Object.values(material.extensions || {})) for (const [name, slot] of Object.entries(extension)) if (/Texture$/.test(name) && Number.isInteger(slot?.index)) visit(slot);
}

/** The pictures a texture draws from: its own, and the one its WebP extension names. */
function eachSource(texture, visit) {
  if (Number.isInteger(texture.source)) visit(texture);
  for (const extension of Object.values(texture.extensions || {})) if (Number.isInteger(extension?.source)) visit(extension);
}

// the larger buffer each state's bytes were last put in, so a run of pictures does not copy the whole model each time;
// only the state that made it writes in its spare room, so a copy that shares the bytes is never touched
const roomy = new WeakMap();
/** Append bytes to a state's buffer as a view of their own and return the view's index. */
export function addBytes(state, bytes, target) {
  const offset = Math.ceil(state.bin.length / 4) * 4, length = offset + bytes.length;
  let room = roomy.get(state);
  if (room?.buffer !== state.bin.buffer || room.length < length) {
    room = new Uint8Array(length + (length >> 2));
    room.set(state.bin);
    roomy.set(state, room);
  }
  room.set(bytes, offset);
  state.bin = room.subarray(0, length);
  state.json.bufferViews ||= [];
  state.json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
  return state.json.bufferViews.length - 1;
}

/** The bytes one buffer view covers. */
const viewBytes = (state, index) => { const view = state.json.bufferViews[index]; return state.bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength); };

/** Append numbers as an accessor. */
function addNumbers(state, values, type, componentType, target, extra = {}) {
  const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type];
  const bufferView = addBytes(state, new Uint8Array(values.buffer, values.byteOffset, values.byteLength), target);
  state.json.accessors.push({ bufferView, componentType, count: values.length / width, type, ...extra });
  return state.json.accessors.length - 1;
}

/** Cut the named triangles of one part out into a GLB's parts, standing where they stand at rest. */
export function cutPiece(state, sculptor, partIndex, triangles, name) {
  const part = sculptor.parts[partIndex];
  if (!part || !triangles.length) throw new Error('Pick a piece of the model first.');
  const source = state.json;
  const primitive = source.meshes[part.mesh].primitives[part.primitive];
  const out = { json: { asset: { version: '2.0', generator: 'Amazing3D parts library' }, nodes: [{ name, mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0, meshes: [], accessors: [], bufferViews: [], materials: [] }, bin: new Uint8Array() };
  const place = new Map();
  const index = new Uint32Array(triangles.length * 3);
  triangles.forEach((triangle, t) => { for (let k = 0; k < 3; k++) { const point = sculptor.tri[triangle * 3 + k]; if (!place.has(point)) place.set(point, place.size); index[t * 3 + k] = place.get(point); } });
  const points = [...place.keys()];
  const position = new Float32Array(points.length * 3);
  const normal = new Float32Array(points.length * 3);
  points.forEach((point, i) => { position.set(sculptor.at.subarray(point * 3, point * 3 + 3), i * 3); normal.set(sculptor.shade.subarray(point * 3, point * 3 + 3), i * 3); });
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  position.forEach((n, i) => { min[i % 3] = Math.min(min[i % 3], n); max[i % 3] = Math.max(max[i % 3], n); });
  const attributes = { POSITION: addNumbers(out, position, 'VEC3', 5126, 34962, { min, max }) };
  if (part.normal >= 0) attributes.NORMAL = addNumbers(out, normal, 'VEC3', 5126, 34962);
  for (const [key, accessor] of Object.entries(primitive.attributes)) {
    if (!/^(TEXCOORD|COLOR)_\d+$/.test(key)) continue;
    const values = readNumbers(source, state.bin, accessor);
    const { type, count } = source.accessors[accessor];
    const width = values.length / count;
    const own = new Float32Array(points.length * width);
    points.forEach((point, i) => own.set(values.subarray((point - part.first) * width, (point - part.first + 1) * width), i * width));
    attributes[key] = addNumbers(out, own, type, 5126, 34962);
  }
  const cut = { attributes, indices: addNumbers(out, index, 'SCALAR', 5125, 34963) };
  if (Number.isInteger(primitive.material)) {
    const material = copy(source.materials[primitive.material]);
    const samplers = new Map(), images = new Map(), textures = new Map();
    eachTexture(material, (slot) => {
      if (!textures.has(slot.index)) {
        const texture = copy(source.textures[slot.index]);
        if (Number.isInteger(texture.sampler)) { if (!samplers.has(texture.sampler)) samplers.set(texture.sampler, (out.json.samplers ||= []).push(copy(source.samplers[texture.sampler])) - 1); texture.sampler = samplers.get(texture.sampler); }
        eachSource(texture, (holder) => {
          if (!images.has(holder.source)) {
            const image = copy(source.images[holder.source]);
            image.bufferView = addBytes(out, viewBytes(state, image.bufferView));
            images.set(holder.source, (out.json.images ||= []).push(image) - 1);
          }
          holder.source = images.get(holder.source);
        });
        textures.set(slot.index, (out.json.textures ||= []).push(texture) - 1);
      }
      slot.index = textures.get(slot.index);
    });
    out.json.materials.push(material);
    cut.material = 0;
  } else delete out.json.materials;
  out.json.meshes.push({ name, primitives: [cut] });
  nameExtensions(out.json);
  return out;
}

/** List the extensions a file really uses, so a reader knows what it needs. */
export function nameExtensions(json) {
  const used = new Set();
  const walk = (value) => { if (!value || typeof value !== 'object') return; for (const [key, inner] of Object.entries(value)) { if (key === 'extensions') Object.keys(inner).forEach((name) => used.add(name)); walk(inner); } };
  walk({ ...json, extensionsUsed: null, extensionsRequired: null });
  if (used.size) json.extensionsUsed = [...used].sort(); else delete json.extensionsUsed;
  const required = (json.extensionsRequired || []).filter((name) => used.has(name));
  if (required.length) json.extensionsRequired = required; else delete json.extensionsRequired;
}

/** Join a part's parsed GLB to a working copy under one new node, which is what Transform then moves. */
export function applyPart(state, part, name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 80) throw new Error('Give the part a name of 1 to 80 characters.');
  const { json } = state;
  const from = copy(part.json);
  if (!(from.meshes || []).length) throw new Error('That file has no mesh to add as a part.');
  if (json.nodes.length + from.nodes.length + 1 > 10000) throw new Error('This working copy cannot hold that many more parts.');
  const base = {};
  for (const list of ['nodes', 'meshes', 'accessors', 'bufferViews', 'materials', 'textures', 'images', 'samplers', 'skins']) base[list] = (json[list] ||= []).length;
  const move = (holder, key, list) => { if (Number.isInteger(holder?.[key])) holder[key] += base[list]; };
  const offset = Math.ceil(state.bin.length / 4) * 4;
  const joined = new Uint8Array(offset + part.bin.length);
  joined.set(state.bin);
  joined.set(part.bin, offset);
  state.bin = joined;
  for (const view of from.bufferViews || []) view.byteOffset = (view.byteOffset || 0) + offset;
  for (const accessor of from.accessors || []) { move(accessor, 'bufferView', 'bufferViews'); move(accessor.sparse?.indices, 'bufferView', 'bufferViews'); move(accessor.sparse?.values, 'bufferView', 'bufferViews'); }
  for (const image of from.images || []) move(image, 'bufferView', 'bufferViews');
  for (const texture of from.textures || []) { move(texture, 'sampler', 'samplers'); eachSource(texture, (holder) => { holder.source += base.images; }); }
  for (const material of from.materials || []) eachTexture(material, (slot) => { slot.index += base.textures; });
  for (const mesh of from.meshes) for (const primitive of mesh.primitives) {
    for (const key of Object.keys(primitive.attributes || {})) primitive.attributes[key] += base.accessors;
    for (const target of primitive.targets || []) for (const key of Object.keys(target)) target[key] += base.accessors;
    move(primitive, 'indices', 'accessors'); move(primitive, 'material', 'materials');
  }
  for (const skin of from.skins || []) { move(skin, 'inverseBindMatrices', 'accessors'); move(skin, 'skeleton', 'nodes'); skin.joints = skin.joints.map((joint) => joint + base.nodes); }
  const children = new Set(from.nodes.flatMap((node) => node.children || []));
  const roots = (from.scenes?.[from.scene ?? 0]?.nodes || from.nodes.map((_, index) => index).filter((index) => !children.has(index))).map((index) => index + base.nodes);
  for (const node of from.nodes) { if (node.children) node.children = node.children.map((child) => child + base.nodes); move(node, 'mesh', 'meshes'); move(node, 'skin', 'skins'); delete node.camera; }
  for (const list of Object.keys(base)) { json[list].push(...(from[list] || [])); if (!json[list].length) delete json[list]; }
  json.nodes.push({ name: name.trim(), children: roots });
  json.scenes ||= [{ nodes: [] }];
  json.scene ??= 0;
  (json.scenes[json.scene].nodes ||= []).push(json.nodes.length - 1);
  const required = new Set([...(json.extensionsRequired || []), ...(from.extensionsRequired || [])]);
  if (required.size) json.extensionsRequired = [...required];
  nameExtensions(json);
}

/** Drop the buffer views nothing reads any more, such as a texture that was painted over. */
export function dropUnused(state) {
  const { json } = state;
  const holders = [...(json.accessors || []).flatMap((a) => [a, a.sparse?.indices, a.sparse?.values]), ...(json.images || [])].filter((holder) => Number.isInteger(holder?.bufferView));
  const keep = new Map();
  for (const holder of holders) if (!keep.has(holder.bufferView)) keep.set(holder.bufferView, 0);
  const views = [];
  const chunks = [];
  let length = 0;
  for (const index of [...keep.keys()].sort((a, b) => a - b)) {
    const bytes = viewBytes(state, index);
    keep.set(index, views.push({ ...json.bufferViews[index], byteOffset: length }) - 1);
    chunks.push([length, bytes]);
    length = Math.ceil((length + bytes.length) / 4) * 4;
  }
  const bin = new Uint8Array(length);
  for (const [at, bytes] of chunks) bin.set(bytes, at);
  for (const holder of holders) holder.bufferView = keep.get(holder.bufferView);
  json.bufferViews = views;
  state.bin = bin;
}

/** The width and height a PNG states, or null when the bytes are not a PNG. */
function pngSize(bytes) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!bytes || bytes.length < 33 || signature.some((n, i) => bytes[i] !== n)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return [view.getUint32(16), view.getUint32(20)];
}

/** Record that a painted picture replaces a surface's base colour picture; finish() puts it in the file. */
export function applyPicture(state, operation, picture) {
  const { json } = state;
  const size = pngSize(picture);
  if (!size || size.some(n => n < 1 || n > 8192)) throw new Error('A painted picture must be a PNG up to 8192 pixels a side.');
  let image = operation.image;
  if (image === undefined) {
    const material = json.materials?.[operation.material];
    if (!material || material.pbrMetallicRoughness?.baseColorTexture) throw new Error('That surface already has a picture, or is not in this model.');
    // The picture now holds the surface's own colour, so the tint must not colour it twice.
    const surface = (material.pbrMetallicRoughness ||= {});
    surface.baseColorFactor = [1, 1, 1, surface.baseColorFactor?.[3] ?? 1];
    image = (json.images ||= []).push({ name: 'Painted' }) - 1;
    surface.baseColorTexture = { index: (json.textures ||= []).push({ source: image }) - 1 };
  }
  if (!json.images?.[image]) throw new Error('That picture is not in this model.');
  (state.pictures ||= new Map()).set(image, picture);
}

/** Put the painted pictures in the file and drop the ones they replaced. */
export function finish(state) {
  if (!state.pictures?.size) return state;
  const { json } = state;
  for (const [index, bytes] of state.pictures) {
    json.images[index] = { ...json.images[index], bufferView: addBytes(state, bytes), mimeType: 'image/png' };
    for (const texture of json.textures || []) if (texture.extensions?.EXT_texture_webp?.source === index) {
      texture.source = index;
      delete texture.extensions.EXT_texture_webp;
      if (!Object.keys(texture.extensions).length) delete texture.extensions;
    }
  }
  dropUnused(state);
  nameExtensions(json);
  return state;
}
