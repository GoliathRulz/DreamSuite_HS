// sam3d-pack.mjs - packs Samantha's 3D model for the app: art/samantha/3d/samantha-dressed.pc.glb becomes
//   ui/sam3d/model.js (her shape, skeleton, moves and mouth shapes) and ui/sam3d/*.png (her textures, byte for byte).
//   The app's content policy lets the page load its own scripts and pictures but never fetch a file, so a .glb cannot
//   be opened there; this keeps the policy as it is.
//   node tools/sam3d-pack.mjs          checks that the pack matches the model (npm test)
//   node tools/sam3d-pack.mjs --write  writes it
// Flow: read the GLB, check it is the shape this packer knows, keep only what the app draws, write or compare.
// Works with: ui/sam3d.js (reads the pack), art/samantha/README.md (the terms the model came in on).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..'); // the repository
const SRC = path.join(ROOT, 'art/samantha/3d/samantha-dressed.pc.glb'); // her dressed PC model
const OUT = path.join(ROOT, 'ui/sam3d'); // where the app reads the pack
const LEAST = 0.00005; // a mouth or lid shape that moves no point this far (metres) on a piece is left off it
// How glTF names its number types and shapes: the reader for each, its size in bytes, its largest whole value.
const TYPES = {
  5121: ['getUint8', 1, 255],
  5123: ['getUint16', 2, 65535],
  5126: ['getFloat32', 4, 0],
};
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }; // numbers in one item of each glTF shape

const file = fs.readFileSync(SRC);
const jsonLength = file.readUInt32LE(12);
const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8'));
const bin = file.subarray(28 + jsonLength);

// Reads one accessor as plain numbers, unpacking sparse and normalised ones.
function read(index) {
  const a = gltf.accessors[index];
  const n = WIDTH[a.type];
  const out = new Float64Array(a.count * n);
  const [get, size, top] = TYPES[a.componentType];
  // Copies items from one stretch of the file into the places given.
  const copy = (viewIndex, offset, count, place) => {
    const v = gltf.bufferViews[viewIndex];
    const d = new DataView(bin.buffer, bin.byteOffset + (v.byteOffset || 0) + (offset || 0));
    const step = v.byteStride || size * n;
    for (let i = 0; i < count; i++)
      for (let k = 0; k < n; k++)
        out[place(i) * n + k] = d[get](i * step + k * size, true) / (a.normalized && top ? top : 1);
  };
  if (a.bufferView !== undefined) copy(a.bufferView, a.byteOffset, a.count, (i) => i);
  if (a.sparse) {
    const s = a.sparse;
    const v = gltf.bufferViews[s.indices.bufferView];
    const d = new DataView(bin.buffer, bin.byteOffset + (v.byteOffset || 0) + (s.indices.byteOffset || 0));
    const [g, w] = TYPES[s.indices.componentType] || ['getUint32', 4];
    copy(s.values.bufferView, s.values.byteOffset, s.count, (i) => d[g](i * w, true));
  }
  return out;
}

const chunks = [];
let length = 0;
// Adds numbers to the pack as one typed array, on a 4-byte boundary, and says where they are.
function put(Type, values, scale = 1) {
  const t = Type.from(values, (x) => (scale === 1 ? x : Math.round(Math.max(-1, Math.min(1, x)) * scale)));
  const b = Buffer.from(t.buffer);
  const at = length;
  const pad = Buffer.alloc((4 - (b.length % 4)) % 4);
  chunks.push(b, pad);
  length += b.length + pad.length;
  return [at, t.length];
}

// Packs one mesh: its points, skin weights, and the shapes that move it.
function mesh(node) {
  const m = gltf.meshes[node.mesh];
  if (m.primitives.length !== 1) throw new Error(node.name + ' has more than one part');
  const p = m.primitives[0];
  const uv = read(p.attributes.TEXCOORD_0);
  if (uv.some((x) => x < 0 || x > 1)) throw new Error(node.name + ' has a texture point off its picture');
  const names = (m.extras && m.extras.targetNames) || [];
  const shapes = [];
  (p.targets || []).forEach((t, i) => {
    const d = read(t.POSITION);
    const dn = t.NORMAL === undefined ? null : read(t.NORMAL);
    if (names[i].startsWith('bend_') && !bends(i)) return;
    if (!d.some((x) => Math.abs(x) > LEAST)) return;
    const at = [];
    for (let v = 0; v < d.length / 3; v++)
      if ([0, 1, 2].some((k) => d[v * 3 + k] !== 0 || (dn && dn[v * 3 + k] !== 0))) at.push(v);
    const pickAt = (from) => at.flatMap((v) => [from[v * 3], from[v * 3 + 1], from[v * 3 + 2]]);
    shapes.push({
      name: names[i],
      from: i,
      at: put(Uint16Array, at),
      d: put(Float32Array, pickAt(d)),
      n: dn ? put(Float32Array, pickAt(dn)) : null,
    });
  });
  return {
    name: node.name,
    mat: p.material,
    pos: put(Float32Array, read(p.attributes.POSITION)),
    nor: put(Int16Array, read(p.attributes.NORMAL), 32767),
    uv: put(Uint16Array, uv, 65535),
    joints: put(Uint8Array, read(p.attributes.JOINTS_0)),
    weights: put(Uint16Array, read(p.attributes.WEIGHTS_0), 65535),
    index: put(Uint16Array, read(p.indices)),
    shapes,
  };
}

// Says whether any move uses shape i (the knee and hip helpers are packed only when one does).
function bends(i) {
  return gltf.animations.some((a) =>
    a.channels.some((c) => {
      if (c.target.path !== 'weights') return false;
      const s = a.samplers[c.sampler];
      const v = read(s.output);
      const n = v.length / gltf.accessors[s.input].count;
      for (let k = i; k < v.length; k += n) if (Math.abs(v[k]) > 0.001) return true;
      return false;
    }),
  );
}

// Packs one move: the bones it turns and the shapes it plays, each with its own key times.
function clip(a) {
  const turns = [];
  let weights = null;
  let end = 0;
  for (const c of a.channels) {
    const s = a.samplers[c.sampler];
    const t = put(Float32Array, read(s.input));
    end = Math.max(end, gltf.accessors[s.input].max[0]);
    if ((s.interpolation || 'LINEAR') !== 'LINEAR') throw new Error(a.name + ' does not blend evenly between keys');
    if (c.target.path === 'rotation') turns.push({ node: c.target.node, t, q: put(Int16Array, read(s.output), 32767) });
    else if (c.target.path === 'weights') {
      if (gltf.nodes[c.target.node].name === 'body') weights = { t, w: put(Float32Array, read(s.output)) };
    } else throw new Error(a.name + ' moves ' + c.target.path + ', which this pack does not hold');
  }
  return { name: a.name, end, turns, weights };
}

// Builds the whole pack in memory: each file's name and bytes.
function pack() {
  const files = new Map();
  const mats = gltf.materials.map((m) => {
    const p = m.pbrMetallicRoughness;
    let map = null;
    if (p.baseColorTexture) {
      const image = gltf.images[gltf.textures[p.baseColorTexture.index].source];
      const v = gltf.bufferViews[image.bufferView];
      map = String(p.baseColorTexture.index).padStart(2, '0') + '.png';
      files.set(map, bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength));
    }
    return {
      name: m.name,
      map,
      color: p.baseColorFactor || null,
      rough: p.roughnessFactor ?? 1,
      metal: p.metallicFactor ?? 1,
      glow: m.emissiveFactor || null,
      glowMap: !!m.emissiveTexture,
      blend: m.alphaMode === 'BLEND',
    };
  });
  const skin = gltf.skins[0];
  const meta = {
    nodes: gltf.nodes.map((n) => ({
      name: n.name,
      up: gltf.nodes.findIndex((x) => (x.children || []).includes(gltf.nodes.indexOf(n))),
      t: n.translation || null,
      r: n.rotation || null,
      mesh: n.mesh !== undefined,
    })),
    joints: skin.joints,
    binds: put(Float32Array, read(skin.inverseBindMatrices)),
    mats,
    meshes: gltf.nodes.filter((n) => n.mesh !== undefined).map(mesh),
    clips: gltf.animations.map(clip),
  };
  const text =
    '// Written by tools/sam3d-pack.mjs from art/samantha/3d/samantha-dressed.pc.glb; never edited by hand.\n' +
    '// Flow: ui/sam3d.js reads META (what the pack holds and where) and BIN (the numbers, base64) and builds her.\n' +
    '// Works with: ui/sam3d.js, tools/sam3d-pack.mjs.\n' +
    '// What the pack holds and where each part sits in BIN, as JSON.\n' +
    `export const META = '${JSON.stringify(meta)}';\n` +
    '// Every number of her shape, skeleton and moves, base64.\n' +
    `export const BIN = '${Buffer.concat(chunks).toString('base64')}';\n`;
  files.set('model.js', Buffer.from(text, 'utf8'));
  return files;
}

const files = pack();
if (process.argv.includes('--write')) {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, bytes] of files) fs.writeFileSync(path.join(OUT, name), bytes);
  console.log(`sam3d-pack: wrote ${files.size} files to ui/sam3d`);
} else {
  const have = fs.existsSync(OUT) ? fs.readdirSync(OUT).sort() : [];
  const wrong = [...files].filter(([n, b]) => !have.includes(n) || !fs.readFileSync(path.join(OUT, n)).equals(b));
  const extra = have.filter((n) => !files.has(n));
  if (wrong.length || extra.length) {
    console.error('sam3d-pack: ui/sam3d does not match her model (node tools/sam3d-pack.mjs --write):');
    for (const n of [...wrong.map(([x]) => x), ...extra]) console.error('  ' + n);
    process.exit(1);
  }
  console.log(`sam3d-pack: ok, ${files.size} files match her model`);
}
