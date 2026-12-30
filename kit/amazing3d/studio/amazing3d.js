// harness/amazing3d/studio/amazing3d.js - GENERATED: the studio's core: the library, the 3D view and the inspector.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
import * as THREE_NS from '../engine/amazing3d.min.js';
import { readNativeGlb } from '../project.mjs';
import { createWeather, sways, WEATHERS, WEATHER_NAMES } from './weather.js';
import { physicsFor, checkPhysics, createWorld, COLLIDERS } from './physics.js';
import { createKit, VERSION as KIT_MOVES_VERSION } from './moves.js';
import { RULE, RULES, RULES_COUNT, CHECKLIST, rulesFor, KINDS, TOPICS } from './rules.js';
import { auditCheck, AUDIT_VIEWS, AUDIT_PARTS } from '../artaudit.mjs';
import { KIT_SOURCE } from './kit-source.js';
import { createLandStudio, PRESETS as LAND_PRESETS } from './land.js';
import './surfaces-core.js'; // sets window.SotcSurfaces: the walking surfaces library (the owner 2026-11-16)
import './realism.js'; // sets window.SotcRealism: real scanned materials and shade for a finished model
import { createSurfaceStudio } from './surfaces.js';

const REFRESH_LOCK = 'amazing3d-refresh';
function oneRefreshAtATime(fn) {
  const locks = typeof navigator !== 'undefined' && navigator.locks;
  if (!locks || typeof locks.request !== 'function') return fn();
  let signal;
  try { signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(15000) : undefined; } catch (err) { signal = undefined; }
  let ran = false;
  return Promise.resolve(locks.request(REFRESH_LOCK, signal ? { signal } : {}, () => { ran = true; return fn(); }))
    .catch((err) => { if (ran) throw err; return fn(); });
}


const FORMATS = ['batched-v1', 'objects-v1', 'gltf-2', 'held'];   // held: a model waiting on storage, listed by its picture (its GLB is off git until it lands)
const ID = /^[a-z0-9][a-z0-9-]{1,63}$/;
const FILE = /^[a-z0-9][a-z0-9._-]{0,80}$/i;

export const pieceId = (phId) => 'ph-' + String(phId).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function loadAnimatedGlb(THREE, bytes) {
  readNativeGlb(bytes);
  const data = new Uint8Array(bytes).slice();
  const loader = new THREE.GLTFLoader();
  const bitmaps = globalThis.AMAZING3D_GLB_BITMAPS;
  if (bitmaps) loader.register(bitmaps.plugin(THREE));
  else if (typeof document !== 'undefined') throw new Error('the picture decoder (harness/amazing3d/glb-bitmaps.js) is not loaded');
  const loaded = await loader.parseAsync(data.buffer, '');
  const group = loaded.scene;
  group.animations = loaded.animations;
  const resources = new Set();
  group.traverse(object => {
    if (object.geometry) resources.add(object.geometry);
    if (object.skeleton) resources.add(object.skeleton);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) if (material) {
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
    }
  });
  group.userData.nativeResources = [...resources];
  return group;
}

export function shelfItems(cat, lib) {
  const ours = new Map(((lib && lib.items) || []).map((it) => [it.id, it]));
  return ((cat && cat.items) || []).map((x) => ({
    id: x.id,
    name: x.name,
    category: x.category,
    kind: 'Poly Haven model',
    tags: x.tags || [],
    usedIn: [],
    source: 'Poly Haven (CC0)' + (x.authors && x.authors.length ? ', by ' + x.authors.join(', ') : ''),
    notes: '',
    free: x,
    kept: ours.get(pieceId(x.id)) || null,
  }));
}

export function checkLibrary(lib) {
  const bad = [];
  if (!lib || lib.version !== 1 || !Array.isArray(lib.categories) || !Array.isArray(lib.items)) return ['the library file is not version 1 with categories and items'];
  const cats = new Set();
  for (const c of lib.categories) {
    if (!c || !ID.test(String(c.id)) || !c.name) bad.push('a category needs an id and a name: ' + JSON.stringify(c));
    else cats.add(c.id);
  }
  const ids = new Set();
  for (const it of lib.items) {
    const who = it && it.id ? it.id : JSON.stringify(it);
    if (!it || !ID.test(String(it.id))) { bad.push('a piece needs a plain id: ' + who); continue; }
    if (ids.has(it.id)) bad.push(it.id + ' is listed twice');
    ids.add(it.id);
    if (!it.name) bad.push(it.id + ' has no name');
    if (!cats.has(it.category)) bad.push(it.id + ' is in no known category (' + it.category + ')');
    if (!FORMATS.includes(it.format)) bad.push(it.id + ' has a format the view cannot read (' + it.format + ')');
    if (!/^\/assets\/models\/[a-z0-9-]+\/([a-z0-9-]+\/)?$/.test(String(it.base))) bad.push(it.id + ' must live under /assets/models/<folder>/');
    if (!Array.isArray(it.files) || !it.files.length || !it.files.every((f) => FILE.test(String(f)))) bad.push(it.id + ' needs a list of plain file names');
    else if (!it.files.includes(it.entry)) bad.push(it.id + "'s entry file is not in its files");
    if (!Array.isArray(it.tags) || it.tags.length < 3 || !it.tags.every((t) => typeof t === 'string' && t === t.toLowerCase() && t.trim() === t && t)) bad.push(it.id + ' needs at least 3 lower-case tags');
    if (!Array.isArray(it.usedIn)) bad.push(it.id + ' needs usedIn (an empty list when it is not in a game yet)');
    if (!it.source) bad.push(it.id + ' needs its source (where it came from)');
    if (it.format === 'held') {
      const hd = it.held || {};
      if (!/\.(webp|png|jpe?g)$/i.test(String(it.entry))) bad.push(it.id + ' is held: its entry must be its picture');
      if (typeof hd.path !== 'string' || !/^[\w./-]+\.(glb|gltf)$/.test(hd.path) || hd.path.split('/').includes('..') || !Number.isInteger(hd.bytes) || hd.bytes <= 0 || !/^[0-9a-f]{64}$/.test(String(hd.sha256))) bad.push(it.id + ' is held: it needs held { path, bytes, sha256 } of its model');
    }
    if (/\.glb$/i.test(String(it.entry)) && it.format !== 'held') {
      const v = it.versions || {}, t = v.tris || {};
      if (v.original !== it.entry || !/\.pc\.glb$/.test(String(v.pc)) || !/\.phone\.glb$/.test(String(v.phone))) bad.push(it.id + ' needs its three versions: versions { original (its entry), pc (<id>.pc.glb), phone (<id>.phone.glb) } (kit S46)');
      else if (![v.pc, v.phone].every((f) => (it.files || []).includes(f))) bad.push(it.id + "'s PC and Phone versions are not in its files");
      else if (!['original', 'pc', 'phone'].every((k) => Number.isInteger(t[k]) && t[k] > 0) || t.pc > t.original || t.phone > t.pc) bad.push(it.id + ' needs versions.tris { original, pc, phone }, each version no heavier than the one before it');
      if (!['original', 'pc version', 'phone version'].every((g) => (it.tags || []).includes(g))) bad.push(it.id + ' needs the tags original, pc version and phone version');
    }
    if (it.physics !== undefined) { const pb = checkPhysics(it.physics); if (pb.length) bad.push(it.id + "'s physics: " + pb[0]); }
  }
  return bad;
}

export const DOORS = {
  lands: { name: 'Landscapes' },
  characters: { name: 'Characters', cats: ['characters'] },
  objects: { name: 'Objects', cats: ['props', 'buildings', 'landscaping', 'scenery'] },
  machines: { name: 'Complex Machines', cats: ['devices'] },
};

export function filterItems(items, q, cat) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const door = cat && DOORS[cat] && DOORS[cat].cats;
  return (items || []).filter((it) => {
    if (door ? !door.includes(it.category) : (cat && cat !== 'all' && it.category !== cat)) return false;
    if (!words.length) return true;
    const hay = [it.name, it.kind, it.category, it.source, it.notes].concat(it.tags || [], it.usedIn || []).join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export function filterRules(rules, q, area) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return (rules || []).filter((r) => {
    if (area && area !== 'all' && r.area !== area) return false;
    const hay = [r.id, r.area, r.title, r.held, r.asked].concat(r.tags || []).join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export function buildKind(it) {
  if (it && it.buildKind) return it.buildKind;
  return ({ characters: 'character', buildings: 'building', devices: 'machine', landscaping: 'landscape', props: 'prop', scenery: 'scene' })[it && it.category] || 'any';
}

export function rulesForShelf(kind, topic, q) {
  const rows = rulesFor({ kind: kind || 'any', topics: topic && topic !== 'all' ? [topic] : null });
  return filterRules(rows, q, 'all');
}

export const AUDIT_PARTS_FOR_TEST = AUDIT_PARTS;

export function artExceptionCheck(x, sha) {
  const fails = [];
  if (!x || typeof x !== 'object') return ['no art exception'];
  if (x.by !== 'the owner') fails.push('an art exception is the owner\'s own sign-off (by: "the owner")');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(x.at || ''))) fails.push('the art exception has no time it was signed (at)');
  if (!/^[0-9a-f]{64}$/.test(String(x.sha256 || ''))) fails.push('the art exception names no build (sha256)');
  else if (sha && x.sha256 !== sha) fails.push('the art exception was signed for another build: a new build needs its audit or a new sign-off');
  if (!Array.isArray(x.gaps) || !x.gaps.length || x.gaps.some((g) => !String(g).trim())) fails.push('the art exception lists no gaps (gaps: what still differs from the art)');
  if (!String(x.evidence || '').trim()) fails.push('the art exception names no side-by-side (evidence)');
  if (!String(x.decision || '').trim()) fails.push('the art exception does not say where the owner signed (decision)');
  return fails;
}

export function libraryGate(it, audit, sha) {
  if (!it || it.category !== 'characters') return { ok: true, fails: [], open: [], needs: false };
  if (it.artException) {
    const f = artExceptionCheck(it.artException, sha);
    if (/bestiary/i.test(it.kind || '') && String(it.artException.at || '') >= '2026-12-01T03:31' && !(it.checks || []).some((c) => /^sheetcheck/.test(c.tool || '') && c.result === 'pass')) f.push('PZ-102 no passed sheetcheck: a carved creature is checked for thin carved flaps (kit tools/sheetcheck.py, L888) before it enters the library');
    if (/bestiary/i.test(it.kind || '') && String(it.artException.at || '') >= '2026-12-01T03:31' && !(it.checks || []).some((c) => /^tipcheck/.test(c.tool || '') && c.result === 'pass')) f.push('PZ-102 no passed tipcheck: a carved creature is checked for sharp carved points the art does not draw (kit tools/tipcheck.py, L911) before it enters the library');
    return f.length ? { ok: false, fails: f, open: [], needs: true }
      : { ok: true, fails: [], open: [], needs: true, exception: true, why: 'signed off by the owner ' + it.artException.at.slice(0, 10) + ' with art gaps still to fix: ' + it.artException.gaps.join('; ') };
  }
  if (it.auditNone) {
    return /base body/i.test(it.kind || '') && String(it.auditNone).length > 20 ? { ok: true, fails: [], open: [], needs: false, why: it.auditNone }
      : { ok: false, fails: ['only a base body with no art may go without an art audit (S247), with why'], open: [], needs: true };
  }
  if (!it.audit) return { ok: false, fails: ['S150 no art audit: a character is audited against every view of its art, part by part, before it enters the library or is published (S247)'], open: [], needs: true };
  const r = auditCheck(audit, sha ? { sha } : {});
  return { ok: r.ok, fails: r.fails, open: r.open, needs: true };
}

export function filterChecklist(list, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const keep = (x) => { const hay = [x.title, x.text].concat(x.lessons || []).join(' ').toLowerCase(); return words.every((w) => hay.includes(w)); };
  return { rules: ((list && list.rules) || []).filter(keep), steps: ((list && list.steps) || []).filter(keep) };
}

export function kitLine() {
  return 'Rig Kit rules ' + KIT_MOVES_VERSION + ', ' + RULES_COUNT + ' rules, kit commit ' + KIT_SOURCE.commit + (KIT_SOURCE.rulesCommit ? ' (rules at ' + KIT_SOURCE.rulesCommit + ')' : '');
}

export function buildBatched(THREE, data, buf, maps) {
  if (!data || data.version !== 1 || data.stride !== 8 || data.bytes !== buf.byteLength || !Array.isArray(data.batches) || !data.batches.length) throw new Error('the model header does not match its buffer');
  const root = new THREE.Group();
  const mats = new Map();
  for (const b of data.batches) {
    const m = data.materials && data.materials[b.material];
    if (!m || !Number.isInteger(b.offset) || b.offset % 4 || !Number.isInteger(b.indexOffset) || b.indexOffset % 4 || !(b.vertices > 0) || !(b.indices > 0) || b.indices % 3 || b.indexOffset < b.offset + b.vertices * 32 || b.indexOffset + b.indices * 4 > buf.byteLength) throw new Error('a batch does not fit the buffer: ' + b.material);
    let mat = mats.get(b.material);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(m.color[0], m.color[1], m.color[2]), roughness: m.roughness, metalness: m.metalness, map: m.textured && maps && maps.texture ? maps.texture : null, side: b.group === 'cloth' ? THREE.DoubleSide : THREE.FrontSide });
      mat.name = b.material;
      mats.set(b.material, mat);
    }
    const geo = new THREE.BufferGeometry();
    const inter = new THREE.InterleavedBuffer(new Float32Array(buf, b.offset, b.vertices * 8), 8);
    geo.setAttribute('position', new THREE.InterleavedBufferAttribute(inter, 3, 0));
    geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(inter, 3, 3));
    geo.setAttribute('uv', new THREE.InterleavedBufferAttribute(inter, 2, 6));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, b.indexOffset, b.indices), 1));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = b.group + ': ' + b.material;
    root.add(mesh);
  }
  return root;
}

export function buildObjects(THREE, data, maps) {
  if (!data || data.version !== 1 || !Array.isArray(data.objects) || !data.objects.length) throw new Error('the model has no objects');
  const groups = new Map();
  for (const o of data.objects) {
    const n = (o.positions || []).length / 3;
    if (!Array.isArray(o.indices) || o.indices.length % 3 || o.indices.some((i) => !(i >= 0 && i < n))) throw new Error('an object has an index outside it: ' + o.name);
    let g = groups.get(o.material);
    if (!g) { g = { pos: [], uv: [], color: o.color, texture: o.texture }; groups.set(o.material, g); }
    for (const i of o.indices) {
      g.pos.push(o.positions[i * 3], o.positions[i * 3 + 1], o.positions[i * 3 + 2]);
      if (o.uv) g.uv.push(o.uv[i * 2], o.uv[i * 2 + 1]);
    }
  }
  const root = new THREE.Group();
  for (const [name, g] of groups) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    if (g.uv.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    geo.computeVertexNormals();
    const map = g.texture && maps ? maps[g.texture] || null : null;
    const color = map ? new THREE.Color(0xffffff) : new THREE.Color().setRGB(...(g.color || [0.7, 0.7, 0.7]));
    const mat = new THREE.MeshStandardMaterial({ color, map, roughness: 0.85, metalness: 0 });
    mat.name = name;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    root.add(mesh);
  }
  return root;
}

const GL_EXTENSIONS = ['KHR_texture_transform', 'EXT_texture_webp'];
const IMAGE_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
export function imageMime(name) { return /\.png$/i.test(name) ? 'image/png' : /\.webp$/i.test(name) ? 'image/webp' : 'image/jpeg'; }
const GL_TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const GL_SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function gltfParts(json, files) {
  if (!json || !json.asset || String(json.asset.version) !== '2.0') throw new Error('the model is not glTF 2.0');
  const need = (json.extensionsRequired || []).filter((e) => !GL_EXTENSIONS.includes(e));
  if (need.length) throw new Error('the model needs ' + need.join(', '));
  const plain = (u, what) => {
    if (typeof u !== 'string' || !FILE.test(u) || !(files || []).includes(u)) throw new Error('its ' + what + ' "' + String(u).slice(0, 60) + '" is not a file in its list');
    return u;
  };
  const embedded = [];
  const images = [];
  (json.images || []).forEach((im, i) => {
    if (Number.isInteger(im.bufferView) && IMAGE_EXT[im.mimeType] && (im.uri === undefined || EMBEDDED.test(im.uri))) {
      im.uri = 'gltf-image-' + i + IMAGE_EXT[im.mimeType];
      embedded.push(im.uri);
    } else images.push(plain(im.uri, 'image'));
  });
  return { buffers: (json.buffers || []).map((b) => plain(b.uri, 'buffer')), images, embedded };
}

const EMBEDDED = /^gltf-image-\d+\.(jpg|png|webp)$/;
export function imageBytes(json, bins, name) {
  const im = (json.images || []).find((x) => x.uri === name && Number.isInteger(x.bufferView));
  const v = im && json.bufferViews && json.bufferViews[im.bufferView];
  const bin = v && bins[v.buffer];
  if (!v || !bin || (v.byteOffset || 0) + v.byteLength > bin.length) throw new Error('the picture ' + name + ' cannot be read from its buffer');
  return bin.slice(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
}

function gltfView(json, bins, viewIndex, offset, T, n, count, what) {
  const v = json.bufferViews && json.bufferViews[viewIndex];
  const bin = v && bins[v.buffer];
  if (!v || !bin) throw new Error(what + ' cannot be read');
  const start = (v.byteOffset || 0) + (offset || 0);
  const stride = v.byteStride || T.BYTES_PER_ELEMENT * n;
  const end = count ? start + stride * (count - 1) + T.BYTES_PER_ELEMENT * n : start;
  if (end > (v.byteOffset || 0) + v.byteLength || end > bin.byteLength) throw new Error(what + ' runs past its buffer');
  const out = new T(count * n);
  if (stride === T.BYTES_PER_ELEMENT * n && (bin.byteOffset + start) % T.BYTES_PER_ELEMENT === 0) out.set(new T(bin.buffer, bin.byteOffset + start, count * n));
  else {
    const dv = new DataView(bin.buffer, bin.byteOffset);
    const get = { 1: T === Int8Array ? 'getInt8' : 'getUint8', 2: T === Int16Array ? 'getInt16' : 'getUint16', 4: T === Float32Array ? 'getFloat32' : 'getUint32' }[T.BYTES_PER_ELEMENT];
    for (let k = 0; k < count; k++) for (let c = 0; c < n; c++) out[k * n + c] = dv[get](start + k * stride + c * T.BYTES_PER_ELEMENT, true);
  }
  return out;
}

function gltfAccessor(json, bins, i) {
  const a = json.accessors && json.accessors[i];
  const T = a && GL_TYPES[a.componentType], n = a && GL_SIZES[a.type];
  if (!a || !T || !n || !(a.count >= 0)) throw new Error('accessor ' + i + ' is missing or cannot be read');
  const out = a.bufferView != null ? gltfView(json, bins, a.bufferView, a.byteOffset, T, n, a.count, 'accessor ' + i) : new T(a.count * n);
  if (a.sparse) {
    const sp = a.sparse, IT = GL_TYPES[sp.indices && sp.indices.componentType];
    if (!(sp.count > 0) || !IT || !sp.values) throw new Error('accessor ' + i + ' has a sparse part that cannot be read');
    const idx = gltfView(json, bins, sp.indices.bufferView, sp.indices.byteOffset, IT, 1, sp.count, 'accessor ' + i + "'s sparse indices");
    const val = gltfView(json, bins, sp.values.bufferView, sp.values.byteOffset, T, n, sp.count, 'accessor ' + i + "'s sparse values");
    for (let k = 0; k < sp.count; k++) {
      if (idx[k] >= a.count) throw new Error('accessor ' + i + ' has a sparse index outside it');
      for (let c = 0; c < n; c++) out[idx[k] * n + c] = val[k * n + c];
    }
  }
  return { array: out, size: n, count: a.count, normalized: !!a.normalized };
}

export function buildGltf(THREE, json, bins, maps) {
  if (!Array.isArray(json.meshes) || !json.meshes.length) throw new Error('the model has no meshes');
  const made = [];
  const tex = (ref, srgb) => {
    if (!ref || !json.textures || !json.textures[ref.index]) return null;
    const tx = json.textures[ref.index], webp = tx.extensions && tx.extensions.EXT_texture_webp;
    const im = json.images && json.images[webp && Number.isInteger(webp.source) ? webp.source : tx.source];
    let t = im && maps ? maps[im.uri] : null;
    if (!t) return null;
    const tt = ref.extensions && ref.extensions.KHR_texture_transform;
    if (tt) {
      t = t.clone();
      made.push(t);
      if (tt.offset) t.offset.fromArray(tt.offset);
      if (tt.scale) t.repeat.fromArray(tt.scale);
      if (tt.rotation) t.rotation = tt.rotation;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
    }
    t.flipY = false;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const mats = (json.materials || []).map((m, i) => {
    const pbr = m.pbrMetallicRoughness || {};
    const c = pbr.baseColorFactor || [1, 1, 1, 1];
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(c[0], c[1], c[2]),
      opacity: c[3],
      metalness: pbr.metallicFactor == null ? 1 : pbr.metallicFactor,
      roughness: pbr.roughnessFactor == null ? 1 : pbr.roughnessFactor,
      map: tex(pbr.baseColorTexture, true),
      normalMap: tex(m.normalTexture, false),
      side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    });
    const mr = tex(pbr.metallicRoughnessTexture, false);
    if (mr) { mat.roughnessMap = mr; mat.metalnessMap = mr; }
    const ao = tex(m.occlusionTexture, false);
    if (ao) mat.aoMap = ao;
    if (m.alphaMode === 'MASK') mat.alphaTest = m.alphaCutoff == null ? 0.5 : m.alphaCutoff;
    if (m.alphaMode === 'BLEND') mat.transparent = true;
    mat.name = m.name || 'material ' + (i + 1);
    return mat;
  });
  const plain = new THREE.MeshStandardMaterial({ color: 0xb0b0b0, roughness: 0.8, metalness: 0 });
  plain.name = 'plain';
  const skinned = [];
  const joints = new Set();
  for (const sk of json.skins || []) for (const j of sk.joints || []) joints.add(j);
  const meshOf = (mi, skin) => {
    const g = new THREE.Group();
    const jm = json.meshes[mi];
    const names = jm.extras && Array.isArray(jm.extras.targetNames) ? jm.extras.targetNames.map(String) : [];
    for (const p of jm.primitives || []) {
      if (p.mode != null && p.mode !== 4) throw new Error('a part is not triangles');
      if (p.extensions && Object.keys(p.extensions).length) throw new Error('a part is packed with ' + Object.keys(p.extensions).join(', '));
      const geo = new THREE.BufferGeometry();
      for (const [attr, name] of [['POSITION', 'position'], ['NORMAL', 'normal'], ['TEXCOORD_0', 'uv']]) {
        if (p.attributes[attr] == null) continue;
        const a = gltfAccessor(json, bins, p.attributes[attr]);
        geo.setAttribute(name, new THREE.BufferAttribute(a.array, a.size, a.normalized));
      }
      if (!geo.attributes.position) throw new Error('a part has no positions');
      const n = geo.attributes.position.count;
      if (Array.isArray(p.targets) && p.targets.length) {
        const mp = [], mn = [];
        for (const t of p.targets) {
          if (t.POSITION == null) throw new Error('a morph target has no positions');
          const a = gltfAccessor(json, bins, t.POSITION);
          if (a.count !== n) throw new Error('a morph target does not match its part');
          mp.push(new THREE.BufferAttribute(a.array, 3));
          if (t.NORMAL != null) mn.push(new THREE.BufferAttribute(gltfAccessor(json, bins, t.NORMAL).array, 3));
        }
        geo.morphAttributes.position = mp;
        if (mn.length === mp.length) geo.morphAttributes.normal = mn;
        geo.morphTargetsRelative = true;
      }
      const useSkin = skin != null && p.attributes.JOINTS_0 != null && p.attributes.WEIGHTS_0 != null;
      if (useSkin) {
        const jt = gltfAccessor(json, bins, p.attributes.JOINTS_0), wt = gltfAccessor(json, bins, p.attributes.WEIGHTS_0);
        const nj = (json.skins[skin].joints || []).length;
        for (let k = 0; k < jt.array.length; k++) if (jt.array[k] >= nj) throw new Error('a part names a joint outside its skin');
        geo.setAttribute('skinIndex', new THREE.BufferAttribute(jt.array instanceof Uint32Array ? Uint16Array.from(jt.array) : jt.array, 4));
        geo.setAttribute('skinWeight', new THREE.BufferAttribute(wt.array, 4, wt.normalized));
      }
      if (p.indices != null) {
        const ix = gltfAccessor(json, bins, p.indices).array;
        for (let k = 0; k < ix.length; k++) if (ix[k] >= n) throw new Error('a part has an index outside it');
        geo.setIndex(new THREE.BufferAttribute(ix instanceof Uint8Array ? Uint16Array.from(ix) : ix, 1));
      }
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const mat = p.material != null && mats[p.material] ? mats[p.material] : plain;
      const mesh = useSkin ? new THREE.SkinnedMesh(geo, mat) : new THREE.Mesh(geo, mat);
      mesh.name = jm.name || 'part';
      if (geo.morphAttributes.position) {
        mesh.updateMorphTargets();
        mesh.morphTargetDictionary = {};
        geo.morphAttributes.position.forEach((_, i) => { mesh.morphTargetDictionary[names[i] || 'target ' + (i + 1)] = i; });
        if (Array.isArray(jm.weights)) jm.weights.forEach((w, i) => { if (i < mesh.morphTargetInfluences.length) mesh.morphTargetInfluences[i] = Number(w) || 0; });
      }
      if (useSkin) skinned.push([mesh, skin]);
      g.add(mesh);
    }
    return g;
  };
  const nodes = [];
  const nodeOf = (ni, depth) => {
    const nd = json.nodes && json.nodes[ni];
    if (!nd || depth > 64) throw new Error('node ' + ni + ' is missing or loops');
    const o = nd.mesh != null ? meshOf(nd.mesh, nd.skin) : joints.has(ni) ? new THREE.Bone() : new THREE.Group();
    nodes[ni] = o;
    o.name = nd.name || '';
    if (nd.matrix) new THREE.Matrix4().fromArray(nd.matrix).decompose(o.position, o.quaternion, o.scale);
    else {
      if (nd.translation) o.position.fromArray(nd.translation);
      if (nd.rotation) o.quaternion.fromArray(nd.rotation);
      if (nd.scale) o.scale.fromArray(nd.scale);
    }
    for (const c of nd.children || []) o.add(nodeOf(c, depth + 1));
    return o;
  };
  const root = new THREE.Group();
  const sc = json.scenes && json.scenes[json.scene || 0];
  const tops = sc ? sc.nodes || [] : (json.nodes || []).map((_, i) => i);
  if (tops.length) for (const ni of tops) root.add(nodeOf(ni, 0));
  else for (let mi = 0; mi < json.meshes.length; mi++) root.add(meshOf(mi));
  root.updateMatrixWorld(true);
  for (const [mesh, si] of skinned) {
    const sk = json.skins[si];
    const bones = sk.joints.map((j) => nodes[j]);
    if (bones.some((b) => !b)) throw new Error('a skin names a joint the scene does not hold');
    const inv = [];
    if (sk.inverseBindMatrices != null) {
      const a = gltfAccessor(json, bins, sk.inverseBindMatrices);
      if (a.count !== bones.length) throw new Error('a skin has the wrong number of bind matrices');
      for (let k = 0; k < a.count; k++) inv.push(new THREE.Matrix4().fromArray(a.array, k * 16));
    } else for (let k = 0; k < bones.length; k++) inv.push(new THREE.Matrix4());
    mesh.bind(new THREE.Skeleton(bones, inv), mesh.matrixWorld);
  }
  root.userData.textures = made;
  return root;
}


function eachTriangleMesh(THREE, group, fn) {
  group.updateMatrixWorld(true);
  group.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes.position) fn(o); });
}

export function toObj(THREE, group) {
  const out = ['# Amazing3D export'];
  let base = 0;
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  eachTriangleMesh(THREE, group, (o) => {
    const g = o.geometry, pos = g.attributes.position, uv = g.attributes.uv, nor = g.attributes.normal;
    nm.getNormalMatrix(o.matrixWorld);
    out.push('g ' + String(o.name || 'part').replace(/\s+/g, '_'));
    for (let i = 0; i < pos.count; i++) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); out.push('v ' + v.x.toFixed(5) + ' ' + v.y.toFixed(5) + ' ' + v.z.toFixed(5)); }
    if (uv) for (let i = 0; i < uv.count; i++) out.push('vt ' + uv.getX(i).toFixed(5) + ' ' + uv.getY(i).toFixed(5));
    if (nor) for (let i = 0; i < nor.count; i++) { v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); out.push('vn ' + v.x.toFixed(4) + ' ' + v.y.toFixed(4) + ' ' + v.z.toFixed(4)); }
    const ix = g.index ? g.index.array : null;
    const n = ix ? ix.length : pos.count;
    const ref = (k) => { const i = base + (ix ? ix[k] : k) + 1; return uv && nor ? i + '/' + i + '/' + i : uv ? i + '/' + i : nor ? i + '//' + i : String(i); };
    for (let k = 0; k + 2 < n; k += 3) out.push('f ' + ref(k) + ' ' + ref(k + 1) + ' ' + ref(k + 2));
    base += pos.count;
  });
  return out.join('\n') + '\n';
}

export function toStl(THREE, group) {
  const tris = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  eachTriangleMesh(THREE, group, (o) => {
    const pos = o.geometry.attributes.position, ix = o.geometry.index ? o.geometry.index.array : null;
    const n = ix ? ix.length : pos.count;
    for (let k = 0; k + 2 < n; k += 3) {
      o.getVertexPosition(ix ? ix[k] : k, a).applyMatrix4(o.matrixWorld);
      o.getVertexPosition(ix ? ix[k + 1] : k + 1, b).applyMatrix4(o.matrixWorld);
      o.getVertexPosition(ix ? ix[k + 2] : k + 2, c).applyMatrix4(o.matrixWorld);
      tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  });
  const count = tris.length / 9;
  const buf = new ArrayBuffer(84 + count * 50), dv = new DataView(buf);
  const head = 'Amazing3D export';
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
  dv.setUint32(80, count, true);
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let t = 0; t < count; t++) {
    const o = 84 + t * 50, q = t * 9;
    a.set(tris[q], tris[q + 1], tris[q + 2]); b.set(tris[q + 3], tris[q + 4], tris[q + 5]); c.set(tris[q + 6], tris[q + 7], tris[q + 8]);
    e1.subVectors(b, a); e2.subVectors(c, a); e1.cross(e2).normalize();
    const f = [e1.x || 0, e1.y || 0, e1.z || 0, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z];
    for (let k = 0; k < 12; k++) dv.setFloat32(o + k * 4, f[k], true);
  }
  return new Uint8Array(buf);
}

function crc32(bytes) {
  let c, crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) { c = (crc ^ bytes[i]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
export function zipStored(files) {
  const enc = new TextEncoder(), parts = [], central = []; let at = 0;
  for (const [name, data] of Object.entries(files)) {
    const nm = enc.encode(name), crc = crc32(data), lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(8, 0, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, at, true);
    parts.push(new Uint8Array(lh.buffer), nm, data); central.push(new Uint8Array(ch.buffer), nm); at += 30 + nm.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0), end = new DataView(new ArrayBuffer(22)), count = Object.keys(files).length;
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  const all = parts.concat(central, [new Uint8Array(end.buffer)]), out = new Uint8Array(all.reduce((n, p) => n + p.length, 0)); let o = 0;
  for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}

export function to3mf(THREE, group, name = 'Amazing3D') {
  const v = new THREE.Vector3(), objs = [], cols = [];
  let lo = [Infinity, Infinity, Infinity];
  eachTriangleMesh(THREE, group, (o) => {
    const pos = o.geometry.attributes.position, ix = o.geometry.index ? o.geometry.index.array : null, n = ix ? ix.length : pos.count;
    const key = new Map(), pts = [], tri = [];
    const at = (i) => { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); const p = [v.x * 1000, -v.z * 1000, v.y * 1000]; const k = p.map((x) => x.toFixed(4)).join(','); let j = key.get(k); if (j == null) { j = pts.length; key.set(k, j); pts.push(p); for (let a = 0; a < 3; a++) lo[a] = Math.min(lo[a], p[a]); } return j; };
    for (let k = 0; k + 2 < n; k += 3) { const a = at(ix ? ix[k] : k), b = at(ix ? ix[k + 1] : k + 1), c = at(ix ? ix[k + 2] : k + 2); if (a !== b && b !== c && a !== c) tri.push(a, b, c); }
    if (!tri.length) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material, c = m && m.color ? '#' + m.color.getHexString().toUpperCase() : '#B4B4B4';
    let ci = cols.indexOf(c); if (ci < 0) { ci = cols.length; cols.push(c); }
    objs.push({ name: String(o.name || 'part'), pts, tri, ci });
  });
  if (!objs.length) throw new Error('the model has no triangles');
  const esc = (s) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[ch]);
  const f = (x) => (Math.round(x * 1000) / 1000).toString();
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',
    '<metadata name="Title">' + esc(name) + '</metadata><metadata name="Application">Amazing3D</metadata>', '<resources>',
    '<basematerials id="1">' + cols.map((c, i) => '<base name="colour ' + (i + 1) + '" displaycolor="' + c + '"/>').join('') + '</basematerials>'];
  objs.forEach((ob, i) => {
    xml.push('<object id="' + (i + 2) + '" type="model" name="' + esc(ob.name) + '" pid="1" pindex="' + ob.ci + '"><mesh><vertices>');
    for (const p of ob.pts) xml.push('<vertex x="' + f(p[0] - lo[0]) + '" y="' + f(p[1] - lo[1]) + '" z="' + f(p[2] - lo[2]) + '"/>');
    xml.push('</vertices><triangles>');
    for (let k = 0; k < ob.tri.length; k += 3) xml.push('<triangle v1="' + ob.tri[k] + '" v2="' + ob.tri[k + 1] + '" v3="' + ob.tri[k + 2] + '"/>');
    xml.push('</triangles></mesh></object>');
  });
  xml.push('</resources><build>' + objs.map((_, i) => '<item objectid="' + (i + 2) + '"/>').join('') + '</build></model>');
  const enc = new TextEncoder();
  return zipStored({
    '[Content_Types].xml': enc.encode('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    '_rels/.rels': enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': enc.encode(xml.join('\n')),
  });
}

export function unpackGlb(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length < 28) throw new Error('the GLB file is too short');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) throw new Error('not a GLB 2 file');
  if (dv.getUint32(8, true) !== u8.length) throw new Error('the GLB file\'s length is wrong');
  const jlen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a || 20 + jlen > u8.length) throw new Error('the GLB has no JSON chunk');
  const json = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jlen)));
  let bin = null;
  const b0 = 20 + jlen;
  if (b0 + 8 <= u8.length) {
    const blen = dv.getUint32(b0, true);
    if (dv.getUint32(b0 + 4, true) !== 0x004e4942 || b0 + 8 + blen > u8.length) throw new Error('the GLB\'s binary chunk is damaged');
    bin = u8.slice(b0 + 8, b0 + 8 + blen);
  }
  const names = [];
  const bins = [];
  (json.buffers || []).forEach((b, i) => {
    if (i !== 0 || b.uri !== undefined || !bin) throw new Error('a GLB buffer must be its own binary chunk');
    b.uri = 'glb-buffer.bin'; names.push(b.uri); bins.push(bin);
  });
  const images = {};
  (json.images || []).forEach((im, i) => {
    const v = json.bufferViews && json.bufferViews[im.bufferView];
    if (im.uri !== undefined || !v || v.buffer !== 0 || !IMAGE_EXT[im.mimeType]) throw new Error('a GLB picture must be an embedded JPEG, PNG or WebP');
    const start = v.byteOffset || 0;
    if (start + v.byteLength > bin.length) throw new Error('a GLB picture runs past its buffer');
    im.uri = 'glb-image-' + i + IMAGE_EXT[im.mimeType];
    images[im.uri] = bin.slice(start, start + v.byteLength);
    delete im.bufferView; delete im.mimeType;
    names.push(im.uri);
  });
  return { json, bins, images, names };
}

export function packGlb(json, bins, images) {
  const j = JSON.parse(JSON.stringify(json));
  const parts = [];
  let at = 0;
  const add = (bytes) => { const off = at; parts.push(bytes); at += bytes.length; const pad = (4 - (at % 4)) % 4; if (pad) { parts.push(new Uint8Array(pad)); at += pad; } return off; };
  const starts = bins.map((b) => add(b));
  for (const v of j.bufferViews || []) { v.byteOffset = (v.byteOffset || 0) + starts[v.buffer]; v.buffer = 0; }
  j.bufferViews = j.bufferViews || [];
  for (const im of j.images || []) {
    const bytes = images[im.uri];
    if (!bytes) throw new Error('the image ' + im.uri + ' is missing');
    const mime = imageMime(im.uri);
    j.bufferViews.push({ buffer: 0, byteOffset: add(bytes), byteLength: bytes.length });
    im.bufferView = j.bufferViews.length - 1; im.mimeType = mime; delete im.uri;
  }
  j.buffers = [{ byteLength: at }];
  let text = new TextEncoder().encode(JSON.stringify(j));
  const tpad = (4 - (text.length % 4)) % 4;
  if (tpad) { const t = new Uint8Array(text.length + tpad).fill(0x20); t.set(text); text = t; }
  const total = 12 + 8 + text.length + 8 + at;
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, text.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(text, 20);
  const b0 = 20 + text.length;
  dv.setUint32(b0, at, true); dv.setUint32(b0 + 4, 0x004e4942, true);
  let p = b0 + 8;
  for (const part of parts) { out.set(part, p); p += part.length; }
  return out;
}

const CTRL_ID = /^[a-z][a-z0-9-]{0,40}$/;

export function checkControls(c) {
  const bad = [];
  if (!c || !Array.isArray(c.sliders) || !Array.isArray(c.faces) || !Array.isArray(c.skinTones)) return ['the controls need sliders, faces and skinTones'];
  for (const x of c.sliders) if (!x || !CTRL_ID.test(String(x.id)) || !x.label || !(x.min < x.max) || !(x.start >= x.min && x.start <= x.max)) bad.push('a slider is not sound: ' + JSON.stringify(x).slice(0, 80));
  for (const x of c.faces) if (!x || !/^face-[a-z0-9-]{1,40}$/.test(String(x.id)) || !x.label) bad.push('a face is not sound: ' + JSON.stringify(x).slice(0, 80));
  for (const x of c.skinTones) if (!x || !CTRL_ID.test(String(x.id)) || !x.label || !/^#[0-9A-Fa-f]{6}$/.test(String(x.hex))) bad.push('a skin tone is not sound: ' + JSON.stringify(x).slice(0, 80));
  if (c.height && !(c.height.min > 0 && c.height.min < c.height.max && c.height.start >= c.height.min && c.height.start <= c.height.max)) bad.push('the height is not sound');
  return bad;
}

export function bodyStart(c) {
  const sliders = {};
  for (const x of c.sliders) sliders[x.id] = x.start;
  const tone = c.skinTones.some((t) => t.id === c.skinTone) ? c.skinTone : (c.skinTones[0] || {}).id || '';
  return { sliders, face: '', tone, height: c.height ? c.height.start : 1 };
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, Number(x) || 0));
function bodyWeights(c, v) {
  const w = {};
  for (const x of c.sliders) w[x.id] = clamp(v.sliders[x.id], x.min, x.max);
  for (const f of c.faces) w[f.id] = f.id === v.face ? 1 : 0;
  return w;
}

export function applyBody(THREE, group, c, v) {
  const w = bodyWeights(c, v);
  const tone = c.skinTones.find((t) => t.id === v.tone);
  const skin = c.skinMaterial || 'skin';
  group.traverse((o) => {
    if (o.morphTargetDictionary && o.morphTargetInfluences) for (const [id, val] of Object.entries(w)) { const i = o.morphTargetDictionary[id]; if (i != null) o.morphTargetInfluences[i] = val; }
    if (o.isMesh && tone && o.material && o.material.name === skin) o.material.color.set(tone.hex);
  });
  const h = c.height ? clamp(v.height, c.height.min, c.height.max) : 1;
  group.scale.setScalar(h);
  group.updateMatrixWorld(true);
}

export function bodyGltf(json, c, v) {
  const j = JSON.parse(JSON.stringify(json));
  const w = bodyWeights(c, v);
  for (const m of j.meshes || []) {
    const names = m.extras && Array.isArray(m.extras.targetNames) ? m.extras.targetNames : [];
    if (names.length) m.weights = names.map((n, i) => (n in w ? w[n] : (m.weights || [])[i] || 0));
  }
  const tone = c.skinTones.find((t) => t.id === v.tone);
  if (tone) {
    const lin = (k) => { const x = parseInt(tone.hex.slice(k, k + 2), 16) / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    for (const m of j.materials || []) if (m.name === (c.skinMaterial || 'skin')) { m.pbrMetallicRoughness = m.pbrMetallicRoughness || {}; m.pbrMetallicRoughness.baseColorFactor = [lin(1), lin(3), lin(5), 1]; }
  }
  const h = c.height ? clamp(v.height, c.height.min, c.height.max) : 1;
  const sc = j.scenes && j.scenes[j.scene || 0];
  for (const ni of (sc && sc.nodes) || []) { const nd = j.nodes[ni]; if (nd.matrix) continue; nd.scale = (nd.scale || [1, 1, 1]).map((x) => x * h); }
  return j;
}

export function castShadows(group) {
  let n = 0;
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; n += 1; } });
  return n;
}

export function physicsGltf(json, p) {
  const bad = checkPhysics(p);
  if (bad.length) throw new Error('its physics: ' + bad[0]);
  const j = JSON.parse(JSON.stringify(json));
  const sc = j.scenes && j.scenes[j.scene || 0];
  if (!sc) throw new Error('the glTF has no scene');
  sc.extras = Object.assign({}, sc.extras, { sotcPhysics: JSON.parse(JSON.stringify(p)) });
  return j;
}

export function measure(THREE, group) {
  let triangles = 0, meshes = 0;
  const mats = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry;
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
    if (!mats.has(o.material.name)) mats.set(o.material.name, o.material.color ? '#' + o.material.color.getHexString() : '#2d5a63');
  });
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  return { triangles, meshes, materials: [...mats].map(([name, color]) => ({ name, color })), size: [size.x, size.y, size.z] };
}


if (typeof document !== 'undefined' && document.getElementById('a3d') && !document.getElementById('a3d').dataset.booted) {
  document.getElementById('a3d').dataset.booted = '1';
  boot(THREE_NS);
}

function boot(THREE) {
  const $ = (id) => document.getElementById(id);
  const h = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
  let lands = null;
  const surfaces = typeof window !== 'undefined' && window.SotcSurfaces && THREE ? createSurfaceStudio({ THREE, S: window.SotcSurfaces }) : null;
  const state = { lib: null, shelf: 'ours', free: null, bin: null, cat: 'all', q: '', rkind: 'all', rtopic: 'all', open: null, owned: [], model: null, spin: false, wire: false, light: 'day' };

  function lock(title, text) {
    $('boot').hidden = true; $('a3d').hidden = true;
    $('locked').hidden = false; $('locked-title').textContent = title; $('locked-text').textContent = text;
  }
  function status(text, kind) { const s = $('view-status'); s.textContent = text || ''; s.dataset.kind = kind || ''; s.hidden = !text; }

  const canvas = $('view-canvas');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (err) { renderer = null; }
  if (renderer) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; }
  const scene = new THREE.Scene();
  const stage = {
    THREE, scene, held: false, onFrame: null,
    get model() { return state.model; },
    get url() { const it = state.open && state.open.it; return it && it.base && it.entry && /\.glb$/i.test(it.entry) ? new URL(it.base + it.entry, location.href).href : null; },
    get name() { return state.open && state.open.it ? state.open.it.name : ''; },
    get piece() { const it = state.open && state.open.it; return it ? { id: it.id, name: it.name } : null; },
    get damage() { const it = state.open && state.open.it; return it && it.damage && it.files.includes(it.damage) ? new URL(it.base + it.damage, location.href).href : null; },
    get move() { return state.move ? { id: state.move.id, speed: state.move.speed } : null; },
    clips() { return (state.model?.animations || []).map((c, i) => ({ id: 'clip:' + i, name: c.name || 'Action ' + (i + 1), duration: c.duration })); },
    play(id) { if (state.move && state.move.id === id) stopMove(true); startMove(id); },
    stop() { stopMove(); },
    hold(on) { stage.held = !!on; loop(); },
    frames: new Set(),
    redraw() { draw(); },
    get camera() { return camera; },
    get canvas() { return canvas; },
    orbit(on) { if (controls) controls.enabled = !!on; },
    get stride() { return kit.walk.stride; },
    set stride(v) { const x = Number(v); if (x > 0 && x <= 2) kit.walk.stride = x; },
    clock() {
      const m = state.move; if (!m) return null;
      if (m.mixer) { const clip = state.model?.animations?.[Number(m.id.slice(5))]; const len = clip ? clip.duration : 0; return { id: m.id, t: len ? m.mixer.time % len : 0, len }; }
      if (m.id.startsWith('gait:')) { const g = kit.GAITS[m.id.slice(5)]; const len = g && g.rate ? 1 / g.rate : 1; return { id: m.id, t: m.t % len, len }; }
      const mv = kit.MOVES[m.id.slice(5)]; const len = mv ? mv.len : 1;
      return { id: m.id, t: mv && mv.loop ? m.t % len : Math.min(m.t, len), len };
    },
  };
  document.a3dStage = stage;
  const stageSay = (what) => document.dispatchEvent(new CustomEvent('a3d:stage', { detail: { what } }));

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100000);
  camera.position.set(6, 4, 8);
  const controls = renderer ? new THREE.OrbitControls(camera, canvas) : null;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.2);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.38 }));
  catcher.rotation.x = -Math.PI / 2; catcher.receiveShadow = true; catcher.renderOrder = -1;
  const moveGroup = new THREE.Group(); moveGroup.name = 'kit-move-props';
  const kit = createKit(THREE, { floor: catcher, moveGroup });
  scene.add(hemi, sun, moveGroup);
  let grid = null;
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const weather = createWeather(THREE, scene, { reduce: reduceMotion });
  const LIGHTS = {
    day: { sky: 0xdfe8ff, ground: 0x6a5a40, hemi: 1.3, sun: 0xfff1d6, power: 2.4, bg: 0x2a3466 },
    dusk: { sky: 0xffc48a, ground: 0x2b2040, hemi: 0.9, sun: 0xff9a4a, power: 2.0, bg: 0x2b1d3d },
    night: { sky: 0x6f86d9, ground: 0x0b1233, hemi: 0.55, sun: 0xbfd0ff, power: 0.9, bg: 0x070b1e },
  };
  function draw() { if (renderer) renderer.render(scene, camera); }
  function report() {
    canvas.dataset.open = state.model && state.open ? state.open.it.id : '';
    if (renderer) { canvas.dataset.geometries = String(renderer.info.memory.geometries); canvas.dataset.textures = String(renderer.info.memory.textures); }
    const ws = weather.stats();
    canvas.dataset.physics = phys ? phys.p.collider.shape + ' ' + phys.p.mass : '';
    canvas.dataset.floor = phys && state.model ? (phys.floor + state.model.position.y - phys.home.y).toFixed(3) : '';
    canvas.dataset.drop = drop ? 'falling' : (phys && phys.landed ? 'rest' : '');
    canvas.dataset.weather = ws.kind; canvas.dataset.swayed = String(ws.swayed); canvas.dataset.moving = String(loopOn);
    if (lands) lands.report();
  }
  function setLight(name) {
    const L = LIGHTS[name] || LIGHTS.day;
    state.light = name;
    hemi.color.setHex(L.sky); hemi.groundColor.setHex(L.ground); hemi.intensity = L.hemi;
    sun.color.setHex(L.sun);
    scene.background = new THREE.Color(L.bg);
    document.querySelectorAll('[data-light]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.light === name)));
    $('light-pick').value = state.light;
    setWeather({ light: state.light });
  }
  function setWeather(w) {
    const plan = weather.set(w);
    if (lands) lands.air();
    const L = LIGHTS[state.light] || LIGHTS.day;
    sun.intensity = L.power * plan.sun;
    hemi.intensity = L.hemi;
    loop(); draw(); weather.flush(); report();
  }
  function size() {
    if (!renderer) return;
    const w = canvas.clientWidth, hgt = canvas.clientHeight;
    if (!w || !hgt) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, hgt, false);
    camera.aspect = w / hgt; camera.updateProjectionMatrix();
    draw();
  }
  if (controls) controls.addEventListener('change', () => { if (!state.spin) draw(); });
  if (window.ResizeObserver) new ResizeObserver(size).observe(canvas);
  const viewStage = canvas.closest('.a3d-stage'), fullBtn = $('btn-full');
  function setFull(on) {
    if (!viewStage || !fullBtn) return;
    viewStage.classList.toggle('is-full', on);
    document.documentElement.classList.toggle('a3d-full-on', on);
    fullBtn.setAttribute('aria-pressed', String(on));
    const label = on ? 'Leave full screen' : 'Full screen view';
    fullBtn.setAttribute('aria-label', label); fullBtn.title = label;
    size();
  }
  if (viewStage && fullBtn) {
    fullBtn.addEventListener('click', () => {
      const on = !viewStage.classList.contains('is-full');
      if (!on) { if (document.fullscreenElement === viewStage) document.exitFullscreen().catch(() => {}); setFull(false); return; }
      setFull(true);
      if (typeof viewStage.requestFullscreen === 'function') viewStage.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && viewStage.classList.contains('is-full')) setFull(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && viewStage.classList.contains('is-full') && !document.fullscreenElement) setFull(false); });
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); status('The phone paused the 3D view. It comes back by itself; if not, reload the page.', 'bad'); });
  canvas.addEventListener('webglcontextrestored', () => { status(''); if (state.open && state.open.it && !ENTRY.on) openItem(state.open.it); else draw(); });
  function spin(on) {
    state.spin = on && !!renderer;
    $('btn-spin').setAttribute('aria-pressed', String(state.spin));
    if (!controls) return;
    controls.autoRotate = state.spin;
    loop();
  }
  let loopOn = false, lastFrame = 0;
  const t0 = performance.now();
  function loop() {
    const on = !!renderer && (state.spin || weather.moving() || !!drop || !!state.move || !!stage.held || (!!state.tail && !reduceMotion) || (!!lands && lands.moving()));
    if (on === loopOn) return;
    loopOn = on;
    renderer.setAnimationLoop(on ? () => {
      const now = (performance.now() - t0) / 1000;
      if (!state.spin && !drop && !state.move && !stage.held && !(lands && lands.walking()) && now - lastFrame < 1 / 31) return;
      const dt = Math.min(0.1, now - lastFrame); lastFrame = now;
      if (state.move) moveTick(dt, now);
      if (stage.onFrame) { try { stage.onFrame(dt * (state.move ? state.move.speed : 1)); } catch (err) { /* the Sound and FX panel's own fault, never the view's */ } }
      if (state.spin && controls) controls.update();
      if (drop) fall(Math.min(0.05, now - (drop.last || now)), now);
      if (state.tail && !drop && !state.move) kit.tailLife(state.tail, { t: now });
      if (lands && lands.active()) lands.tick(now);
      const { flash } = weather.tick(now);
      const L = LIGHTS[state.light] || LIGHTS.day;
      hemi.intensity = L.hemi + flash * 1.6;
      for (const f of stage.frames) { try { f(dt); } catch (err) { /* the Rig workspace's own fault, never the view's */ } }
      draw();
    } : null);
    report();
  }

  function fit() {
    if (lands && lands.active()) { lands.frame(); draw(); return; }
    if (!state.model) return;
    const box = new THREE.Box3().setFromObject(state.model);
    state.box = { box: box.clone(), at: state.model.position.clone(), model: state.model };
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.y, s.z) || 1;
    camera.near = r / 1000; camera.far = r * 100; camera.updateProjectionMatrix();
    camera.position.set(c.x + r * 0.9, c.y + r * 0.6, c.z + r * 1.1);
    sun.position.set(c.x + r, c.y + r * 2, c.z + r * 0.5); sun.target.position.copy(c); sun.target.updateMatrixWorld();
    if (controls) { controls.target.copy(c); controls.update(); }
    if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
    const sh = sun.shadow.camera; sh.left = sh.bottom = -r * 1.2; sh.right = sh.top = r * 1.2; sh.near = r / 100; sh.far = r * 6; sh.updateProjectionMatrix();
    catcher.scale.set(r * 4, r * 4, 1); catcher.position.set(c.x, box.min.y + r * 0.0005, c.z);
    if (!catcher.parent) scene.add(catcher);
    catcher.visible = shadowsOn();
    grid = new THREE.GridHelper(r * 1.6, 16, 0xf5c242, 0x4a5490);
    grid.position.set(c.x, box.min.y, c.z);
    grid.visible = $('btn-grid').getAttribute('aria-pressed') === 'true';
    scene.add(grid);
    weather.fit(c, r, box.min.y);
    draw();
  }

  function release() {
    stopMove(true);
    state.body = null; state.box = null;
    endDrop(); phys = null; $('phys-box').hidden = true;
    if (lands && lands.active()) { lands.close(); catcher.visible = shadowsOn() && !!catcher.parent; }
    $('body-box').hidden = true;
    parts.vis = null; parts.pick = null; parts.list = []; parts.picking = false; partBox(); drawParts();   // the part picker lets go (PZ-167)
    guide.g = null; guide.occ = null; guide.report = null; dropGuide(); drawGuide();
    if (state.model) scene.remove(state.model);
    for (const o of state.owned) { o.dispose(); if (o.isTexture) { o.version = 0; o.image?.close?.(); } }
    if (state.model) stageSay('release');
    state.owned = []; state.model = null; state.tail = null; canvas.dataset.tail = ''; canvas.dataset.surface = '';
    weather.forget();
    if (renderer) renderer.renderLists.dispose();
    report();
  }
  function own(group) {
    if (group.userData.nativeResources) {
      for (const resource of group.userData.nativeResources) if (!state.owned.includes(resource)) state.owned.push(resource);
      return;
    }
    for (const t of group.userData.textures || []) state.owned.push(t);
    group.traverse((o) => { if (o.isMesh) { state.owned.push(o.geometry); if (!state.owned.includes(o.material)) state.owned.push(o.material); if (o.isSkinnedMesh && !state.owned.includes(o.skeleton)) state.owned.push(o.skeleton); } });
  }
  function texture(url) {
    return new THREE.TextureLoader().loadAsync(url).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; state.owned.push(t); return t; });
  }
  async function getOk(url, type) {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(url + ' answered ' + res.status);
    return type === 'json' ? res.json() : res.arrayBuffer();
  }

  async function blobTexture(bytes, name) {
    const url = URL.createObjectURL(new Blob([bytes], { type: imageMime(name) }));
    try { return await texture(url); } finally { URL.revokeObjectURL(url); }
  }
  async function readGltf(it) {
    if (/\.glb$/i.test(it.entry)) {
      const raw = new Uint8Array(await getOk(it.base + it.entry));
      const g = unpackGlb(raw);
      return {
        json: g.json, files: g.names, raw,
        bins: async () => g.bins,
        bytes: async (n) => g.images[n],
        texture: (n) => blobTexture(g.images[n], n),
      };
    }
    const json = await getOk(it.base + it.entry, 'json');
    return {
      json, files: it.files,
      bins: async (parts) => { const out = []; for (const b of parts.buffers) out.push(new Uint8Array(await getOk(it.base + b))); return out; },
      bytes: async (n) => new Uint8Array(await getOk(it.base + n)),
      texture: (n) => texture(it.base + n),
    };
  }

  async function openItem(it) {
    const ticket = {};
    state.open = { it, ticket };
    drawList(); drawInspector(it, null);
    release(); draw();
    if (state.landSky) { state.landSky = false; if ($('wx-kind').value === 'clear') { $('wx-kind').value = 'studio'; setWeather(wxRead()); } }
    if (!renderer) { status('This browser could not start 3D (WebGL is off), so the view is empty.', 'bad'); return; }
    status('Opening ' + it.name + '...', 'busy');
    try {
      let group;
      if (it.format === 'batched-v1') {
        const data = await getOk(it.base + it.entry, 'json');
        if (!/^[a-z0-9-]+\.bin\.gz$/.test(data.buffer) || !it.files.includes(data.buffer)) throw new Error('its buffer is not in its file list');
        const packed = await getOk(it.base + data.buffer);
        const buf = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
        const maps = {};
        if (data.texture && it.files.includes(data.texture)) maps.texture = await texture(it.base + data.texture);
        if (state.open.ticket !== ticket) return;
        group = buildBatched(THREE, data, buf, maps);
      } else if (it.format === 'held') {   // its picture on a card, standing where the model will
        const map = await texture(it.base + it.entry); if (state.open.ticket !== ticket) return;
        const im = map.image || {}, a = im.width && im.height ? im.width / im.height : 1, hgt = Number(it.height) > 0 ? Number(it.height) : 1.6;
        group = new THREE.Group(); const card = new THREE.Mesh(new THREE.PlaneGeometry(hgt * a, hgt), new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide }));
        card.position.y = hgt / 2; card.name = 'held-picture'; group.add(card);
      } else if (it.format === 'gltf-2') {
        const src = await readGltf(it);
        const json = src.json;
        let body = null;
        if (it.files.includes('controls.json')) {
          const c = await getOk(it.base + 'controls.json', 'json');
          const bad = checkControls(c);
          if (bad.length) throw new Error('its controls are damaged: ' + bad[0]);
          body = { c, v: bodyStart(c) };
        }
        const parts = gltfParts(json, src.files);
        if (src.raw && json.animations?.length) {
          group = await loadAnimatedGlb(THREE, src.raw);
          if (state.open.ticket !== ticket) { for (const resource of group.userData.nativeResources) { resource.dispose(); if (resource.isTexture) resource.image?.close?.(); } return; }
        } else {
          const bins = await src.bins(parts);
          const maps = {};
          for (const n of [...new Set(parts.images)]) maps[n] = await src.texture(n);
          for (const n of parts.embedded) maps[n] = await blobTexture(imageBytes(json, bins, n), n);
          if (state.open.ticket !== ticket) return;
          group = buildGltf(THREE, json, bins, maps);
        }
        if (body) { applyBody(THREE, group, body.c, body.v); state.body = body; }
      } else {
        const data = await getOk(it.base + it.entry, 'json');
        const names = [...new Set(data.objects.map((o) => o.texture).filter(Boolean))];
        if (names.some((n) => !it.files.includes(n))) throw new Error('a texture is not in its file list');
        const maps = {};
        for (const n of names) maps[n] = await texture(it.base + n);
        if (state.open.ticket !== ticket) return;
        group = buildObjects(THREE, data, maps);
      }
      if (state.open.ticket !== ticket) return;
      own(group);
      castShadows(group);
      state.model = group;
      const wr = kit.walkRig(group);
      if (wr && kit.clothHide) { kit.clothHide(wr); wr.hidden = true; }
      state.tail = wr && (wr.tail.length || kit.swayPrep(wr).length) ? wr : null;
      canvas.dataset.tail = state.tail ? 'alive' : 'none';
      if (state.wire) wire(true);
      scene.add(group);
      if (sways(it)) weather.sway(group, true);
      status(it.format === 'held' ? it.name + ': model waiting on storage. This is its picture; the 3D model opens here once it lands.' : '', it.format === 'held' ? 'busy' : '');
      fit();
      loop();
      report();
      drawInspector(it, measure(THREE, group));
      drawDownloads(it);
      resetParts();
      guide.g = null; guide.occ = null; guide.report = null; dropGuide(); drawGuide();
      drawBody();
      setPhysics(it);
      drawRules();
      drawMoves();
      stageSay('piece');
    } catch (err) {
      if (state.open.ticket !== ticket) return;
      release(); draw();
      status('Could not open ' + it.name + ': ' + (err && err.message ? err.message : 'unknown error') + '.', 'bad');
      drawInspector(it, null, true);
    }
  }
  const GAIT_LABEL = { walk: 'Walk', jog: 'Jog', run: 'Run' };
  function moveRig() {
    if (!state.model) return null;
    const r = kit.walkRig(state.model);
    return r && r.arms.length >= 2 && r.legs.length >= 2 ? r : null;
  }
  function drawMoves() {
    const list = $('moves-list'), rig = moveRig(); list.textContent = '';
    const embedded = (state.model?.animations || []).map((clip, index) => ['clip:' + index, 'Embedded: ' + (clip.name || 'Action ' + (index + 1))]);
    $('moves-ctl').hidden = true;
    if (!rig && !embedded.length) {
      list.hidden = true;
      $('moves-note').textContent = state.model ? 'This piece has no skeleton to move: buildings, rocks and plants have no bones.' : 'Open a character to play its moves. Buildings, rocks and plants have no bones.';
      canvas.dataset.moves = '0';
      return;
    }
    const all = embedded.concat(rig ? Object.keys(kit.GAITS).map((g) => ['gait:' + g, GAIT_LABEL[g] || g]).concat(Object.entries(kit.MOVES).filter(([, m]) => !m.species || m.species.includes(rig.wingJ ? 'bird' : 'human')).map(([k, m]) => ['move:' + k, m.label || k])) : []);
    for (const [id, label] of all) {
      const b = h('button', 'a3d-btn', label); b.type = 'button'; b.dataset.move = id; b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => (state.move && state.move.id === id ? stopMove() : startMove(id)));
      list.appendChild(b);
    }
    list.hidden = false;
    $('moves-note').textContent = embedded.length ? 'Embedded actions are retained from the GLB. Compatible kit moves are listed separately.' : "The kit's moves on this character, checked as they play.";
    canvas.dataset.moves = String(all.length);
  }
  function startMove(id) {
    const rig = moveRig();
    const clip = id.startsWith('clip:') ? state.model?.animations?.[Number(id.slice(5))] : null;
    if (!rig && !clip) return;
    if (state.move) stopMove(true);
    if (drop) endDrop();
    state.move = { id, t: 0, speed: Number($('move-speed').value) || 1, checked: -1 };
    if (clip) {
      state.move.mixer = new THREE.AnimationMixer(state.model);
      state.move.mixer.clipAction(clip).play();
      document.querySelectorAll('#moves-list [data-move]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.move === id)));
      $('moves-ctl').hidden = false; canvas.dataset.move = id; canvas.dataset.moveThrough = '';
      stageSay('move');
      $('move-check').textContent = 'Playing the embedded action. Export and production motion checks remain separate.';
      $('move-check').className = 'a3d-move-check';
      loop(); return;
    }
    kit.setCurrent(state.model); kit.moveRest(state.model); state.model.updateMatrixWorld(true);
    rig.cloth = undefined; kit.clothPrep(rig);   // which skin lies under which piece, read standing (kit L189)
    const fz = new THREE.Vector3(); rig.az0 = rig.legs.reduce((q, l) => q + (l.foot || l.shin).b.getWorldPosition(fz).z, 0) / rig.legs.length;
    if (id.startsWith('gait:')) { const g = id.slice(5); kit.walk.gait = g; Object.assign(kit.gait, kit.GAITS[g]); kit.walk.mix = 1; }
    else kit.buildProps(kit.MOVES[id.slice(5)], rig);
    document.querySelectorAll('#moves-list [data-move]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.move === id)));
    $('moves-ctl').hidden = false; canvas.dataset.move = id; canvas.dataset.moveThrough = '';
    moveTick(0, 0); loop();
  }
  function stopMove(quiet) {
    if (!state.move) return;
    const embeddedMixer = state.move.mixer;
    if (embeddedMixer) { embeddedMixer.stopAllAction(); embeddedMixer.uncacheRoot(state.model); }
    state.move = null;
    if (state.model && !embeddedMixer) kit.moveRest(state.model);
    document.querySelectorAll('#moves-list [data-move]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    $('moves-ctl').hidden = true; canvas.dataset.move = '';
    stageSay('stop');
    if (!quiet) { draw(); loop(); drawRules(); }
  }
  function moveTick(dt) {
    const m = state.move;
    if (m?.mixer) { m.mixer.update(dt * m.speed); return; }
    const rig = moveRig(); if (!m || !rig) return;
    m.t += dt * m.speed;
    if (m.id.startsWith('gait:')) kit.walkPose(rig, (m.t * kit.GAITS[m.id.slice(5)].rate) % 1);
    else { const mv = kit.MOVES[m.id.slice(5)]; kit.movePose(rig, m.id.slice(5), mv.hold && m.t > mv.len ? mv.len * 0.999 : m.t); }
    if (m.t - m.checked >= 0.5 || m.checked < 0) {
      m.checked = m.t;
      let through = { n: 0, depth: 0 }, broken = [];
      try { through = kit.clothThrough(rig); } catch (err) { through = { n: -1, depth: 0 }; }
      try { broken = kit.checkPose(state.model); } catch (err) { broken = []; }
      const el = $('move-check');
      if (through.n > 0) { el.textContent = 'Skin through the clothes: ' + through.n + ' points, ' + Math.round(through.depth * 1000) + ' mm deep.'; el.className = 'a3d-move-check bad'; }
      else if (broken.length) { el.textContent = broken.length + ' pose rule' + (broken.length === 1 ? '' : 's') + ' broken: ' + broken[0].rule + '.'; el.className = 'a3d-move-check bad'; }
      else { el.textContent = 'Clothes stay on and every pose rule holds.'; el.className = 'a3d-move-check'; }
      canvas.dataset.moveThrough = String(Math.max(0, through.n)); canvas.dataset.moveBroken = String(broken.length);
    }
  }
  $('move-stop').addEventListener('click', () => stopMove());
  $('move-speed').addEventListener('input', () => { const v = Number($('move-speed').value) || 1; $('move-speed-out').textContent = v.toFixed(2); if (state.move) state.move.speed = v; });

  function wire(on) {
    state.wire = on;
    $('btn-wire').setAttribute('aria-pressed', String(on));
    if (state.model) state.model.traverse((o) => { if (o.isMesh) o.material.wireframe = on; });
    draw();
  }

  const realOnes = () => { const S = window.SotcRealism, m = state.model; let n = 0, moves = false; if (S && m) m.traverse((o) => { if (o.isSkinnedMesh) moves = true; else if (o.isMesh && [].concat(o.material).some((x) => S.skinFor(x.name))) n++; }); return moves ? 0 : n; };
  const drawReal = () => { const b = $('btn-real'); b.hidden = !realOnes(); b.setAttribute('aria-pressed', String(!!(state.model && state.model.userData.realism))); };
  const realMaterials = async () => {
    const g = state.model, it = state.open && state.open.it; if (!g || !it) return;
    if (g.userData.realism) { await openItem(it); return; }
    status('Laying real materials on ' + it.name + '...', 'busy');
    const real = await window.SotcRealism.dress(THREE, g, { base: '/', tier: 'pc', grime: 0.7, moss: 0.5, lights: true });
    if (state.model !== g) { if (real) real.dispose(); return; }
    if (real) state.owned.push(real);
    status('', ''); wire(!!state.wire); drawReal(); loop(); report();
  };
  $('btn-real').addEventListener('click', () => { realMaterials().catch(() => status('The real materials did not load.', 'bad')); });

  function drawCats() {
    const box = $('cats'); box.textContent = '';
    if (state.shelf === 'rules') return drawAreas(box);
    if (state.shelf === 'lands' || state.shelf === 'surfaces') return;
    const door = DOORS[state.cat] && DOORS[state.cat].cats && !state.lib.categories.some((c) => c.id === state.cat) ? [{ id: state.cat, name: DOORS[state.cat].name }] : [];
    const all = [{ id: 'all', name: 'Everything' }].concat(door, state.lib.categories);
    const pieces = shown();
    for (const c of all) {
      const n = filterItems(pieces, '', c.id).length;
      const b = h('button', 'a3d-cat');
      b.type = 'button'; b.dataset.cat = c.id;
      b.setAttribute('aria-pressed', String(state.cat === c.id));
      b.appendChild(h('span', null, c.name)); b.appendChild(h('span', 'a3d-count', String(n)));
      b.addEventListener('click', () => { state.cat = c.id; drawCats(); drawList(); });
      box.appendChild(b);
    }
  }
  function binned(id) { return !!(state.bin && state.bin.has(id)); }
  function shown() {
    if (state.shelf === 'free') return shelfItems(state.free, { items: state.lib.items.filter((it) => !binned(it.id)) });
    if (state.shelf === 'bin') return state.lib.items.filter((it) => binned(it.id));
    return state.lib.items.filter((it) => !binned(it.id));
  }
  function setShelf(name) {
    const was = state.shelf;
    state.shelf = name === 'free' && state.free ? 'free' : name === 'bin' && state.bin ? 'bin' : name === 'rules' ? 'rules' : name === 'lands' ? 'lands' : name === 'surfaces' && surfaces ? 'surfaces' : 'ours';
    if ((was === 'rules') !== (state.shelf === 'rules') || state.shelf === 'lands' || state.shelf === 'surfaces') state.cat = state.shelf === 'rules' ? 'checklist' : 'all';
    document.querySelectorAll('[data-shelf]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.shelf === state.shelf)));
    $('credit').hidden = state.shelf !== 'free';
    $('rules-credit').hidden = state.shelf !== 'rules';
    $('rules-for').hidden = state.shelf !== 'rules';
    $('lands-credit').hidden = state.shelf !== 'lands';
    $('surfaces-credit').hidden = state.shelf !== 'surfaces';
    $('find').placeholder = state.shelf === 'rules' ? 'grip, cup, climb, L170...' : 'village, stone, arena...';
    $('find').previousElementSibling.textContent = state.shelf === 'rules' ? 'Search the rules, their tags and what holds them' : 'Search names, tags and notes';
    drawCats(); drawList();
  }
  function drawAreas(box) {
    const first = h('button', 'a3d-cat a3d-cat-check'); first.type = 'button'; first.dataset.cat = 'checklist';
    first.setAttribute('aria-pressed', String(state.cat === 'checklist'));
    first.appendChild(h('span', null, 'New character checklist'));
    first.appendChild(h('span', 'a3d-count', String(CHECKLIST.rules.length + CHECKLIST.steps.length)));
    first.addEventListener('click', () => { state.cat = 'checklist'; drawCats(); drawList(); });
    box.appendChild(first);
    const areas = ['all'].concat([...new Set(RULES.map((r) => r.area))]);
    for (const a of areas) {
      const n = a === 'all' ? RULES.length : RULES.filter((r) => r.area === a).length;
      const b = h('button', 'a3d-cat'); b.type = 'button'; b.dataset.cat = a;
      b.setAttribute('aria-pressed', String(state.cat === a));
      b.appendChild(h('span', null, a === 'all' ? 'Every rule' : a)); b.appendChild(h('span', 'a3d-count', String(n)));
      b.addEventListener('click', () => { state.cat = a; drawCats(); drawList(); });
      box.appendChild(b);
    }
  }
  function drawRuleList(list) {
    if (state.cat === 'checklist') return drawChecklist(list);
    const pool = state.rkind === 'all' && state.rtopic === 'all' ? RULES : rulesFor({ kind: state.rkind === 'all' ? 'any' : state.rkind, kinds: state.rkind === 'all' ? KINDS : null, topics: state.rtopic === 'all' ? null : [state.rtopic] });
    const found = filterRules(pool, state.q, state.cat);
    $('found').textContent = found.length === 1 ? '1 rule' : found.length + ' rules';
    if (!found.length) { list.appendChild(h('li', 'a3d-none', 'No rule matches "' + state.q + '".')); return; }
    for (const r of found) {
      const li = h('li'); const d = h('details', 'a3d-rule'); d.dataset.rule = r.id;
      const s = h('summary'); s.appendChild(h('strong', null, r.id)); s.appendChild(document.createTextNode(r.title)); d.appendChild(s);
      d.appendChild(h('p', null, r.area + (r.tags && r.tags.length ? ' \u00b7 ' + r.tags.join(', ') : '')));
      if (r.held) d.appendChild(h('p', null, 'Held by: ' + r.held));
      if (r.asked) d.appendChild(h('p', null, 'Asked: ' + r.asked));
      li.appendChild(d); list.appendChild(li);
    }
  }
  function drawChecklist(list) {
    const parts = filterChecklist(CHECKLIST, state.q);
    const n = parts.rules.length + parts.steps.length;
    $('found').textContent = n === 1 ? '1 line of the checklist' : n + ' lines of the checklist';
    if (!n) { list.appendChild(h('li', 'a3d-none', 'No line of the checklist matches "' + state.q + '".')); return; }
    const head = (t) => list.appendChild(h('li', 'a3d-check-head', t));
    const line = (x, tag) => {
      const li = h('li'); const d = h('details', 'a3d-rule a3d-check'); d.open = true; d.dataset.check = tag + x.n;
      const s = h('summary'); s.appendChild(h('strong', null, (tag === 'step' ? 'Step ' : 'Rule ') + x.n)); s.appendChild(document.createTextNode(x.title)); d.appendChild(s);
      for (const para of String(x.text).split(/\s+-\s+(?=[A-Z])/)) d.appendChild(h('p', null, para.replace(/^-\s+/, '')));
      if (x.lessons && x.lessons.length) d.appendChild(h('p', null, 'Lessons: ' + x.lessons.join(', ')));
      li.appendChild(d); list.appendChild(li);
    };
    if (parts.rules.length) { head('Standing rules, every character, every time'); parts.rules.forEach((x) => line(x, 'rule')); }
    if (parts.steps.length) { head('The steps, in order: fix before you send'); parts.steps.forEach((x) => line(x, 'step')); }
  }
  function drawList() {
    const list = $('items'); list.textContent = '';
    if (state.shelf === 'rules') return drawRuleList(list);
    if (state.shelf === 'lands') return drawLandList(list);
    if (state.shelf === 'surfaces') return drawSurfaceList(list);
    const found = filterItems(shown(), state.q, state.cat);
    $('found').textContent = found.length === 1 ? '1 piece' : found.length + ' pieces';
    if (!found.length) {
      const cat = state.lib.categories.find((c) => c.id === state.cat) || DOORS[state.cat];
      list.appendChild(h('li', 'a3d-none', state.q ? 'Nothing matches "' + state.q + '".' : 'Nothing in ' + (cat ? cat.name : 'the library') + ' yet. Pieces arrive here as every past model is brought in and as the makers are built.'));
      return;
    }
    for (const it of found) {
      const li = h('li');
      const b = h('button', 'a3d-item'); b.type = 'button'; b.dataset.id = it.id;
      const cur = state.open && (state.open.it.id === it.id || (it.kept && state.open.it.id === it.kept.id));
      b.setAttribute('aria-current', String(!!cur));
      if (it.free && it.free.preview) {
        b.classList.add('has-pic');
        const img = h('img'); img.alt = ''; img.loading = 'lazy'; img.width = 56; img.height = 42;
        img.src = '/amazing3d/shelf/' + it.free.id + '.webp';
        b.appendChild(img);
      }
      b.appendChild(h('span', 'a3d-item-name', it.name));
      if (it.free) {
        const line = h('span', 'a3d-item-line');
        if (it.kept) line.appendChild(h('span', 'a3d-kept', 'Kept '));
        line.appendChild(document.createTextNode(catName(it.category) + ' · ' + Math.round(it.free.polycount).toLocaleString('en-US') + ' triangles'));
        b.appendChild(line);
        b.addEventListener('click', () => (it.kept ? openItem(it.kept) : showFree(it)));
      } else if (binned(it.id)) {
        const row = state.bin.get(it.id);
        b.appendChild(h('span', 'a3d-item-line', it.kind + ' · ' + (row.emptied ? 'emptied' : row.left + (row.left === 1 ? ' day' : ' days') + ' to restore')));
        b.addEventListener('click', () => openItem(it));
      } else {
        b.appendChild(h('span', 'a3d-item-line', it.kind + ' · ' + (it.usedIn.length ? it.usedIn.join(', ') : 'not in a game yet')));
        b.addEventListener('click', () => openItem(it));
      }
      li.appendChild(b); list.appendChild(li);
    }
  }

  function drawLandList(list) {
    const li0 = h('li', 'a3d-describe'), form = h('form'), box = h('textarea'), go = h('button', null, 'Make it'), said = h('p', 'a3d-said');
    box.id = 'land-words'; box.rows = 3; box.maxLength = 300; box.placeholder = 'a misty valley with purple trees and a river';
    box.setAttribute('aria-label', 'Describe a land'); go.type = 'submit'; go.id = 'land-make'; said.id = 'land-said'; said.setAttribute('aria-live', 'polite');
    if (state.lastWords) { box.value = state.lastWords.text; showPlan(said, state.lastWords.plan); }
    form.appendChild(h('label', 'a3d-describe-h', 'Describe a land')); form.appendChild(box); form.appendChild(go); form.appendChild(said);
    form.addEventListener('submit', (e) => { e.preventDefault(); if (box.value.trim()) describeLand(box.value.trim()); });
    li0.appendChild(form); list.appendChild(li0);
    const names = Object.keys(LAND_PRESETS).filter((n) => !state.q || (LAND_PRESETS[n].name + ' ' + LAND_PRESETS[n].about).toLowerCase().includes(state.q.toLowerCase()));
    $('found').textContent = names.length === 1 ? '1 land' : names.length + ' lands';
    for (const n of names) {
      const P = LAND_PRESETS[n], li = h('li'), b = h('button', 'a3d-item'); b.type = 'button'; b.dataset.land = n;
      b.setAttribute('aria-current', String(!!(state.open && state.open.it.land === n)));
      b.appendChild(h('span', 'a3d-item-name', P.name));
      b.appendChild(h('span', 'a3d-item-line', P.about + ' ' + P.size + ' m a side.'));
      b.addEventListener('click', () => openLand(n));
      li.appendChild(b); list.appendChild(li);
    }
  }
  function showPlan(el, plan) {
    el.textContent = '';
    el.appendChild(h('span', null, 'Understood: ' + (plan.understood.length ? plan.understood.join(', ') : 'nothing yet') + '.'));
    if (plan.unknown.length) { el.appendChild(document.createElement('br')); el.appendChild(h('span', 'a3d-unknown', 'Not understood (left out): ' + plan.unknown.join(', ') + '.')); }
  }
  async function describeLand(text) {
    const r = lands.describe(text);
    state.lastWords = { text, plan: r.plan };
    if (r.plan.light) { setLight(r.plan.light); }
    if (r.plan.weather) { $('wx-kind').value = r.plan.weather; $('wx-amount').value = '60'; }
    await openLand(r.land);
    if (r.plan.weather) setWeather(wxRead());
    const said = $('land-said'); if (said) showPlan(said, r.plan);
    canvas.dataset.landWords = r.plan.understood.join('|');
    canvas.dataset.landUnknown = r.plan.unknown.join('|');
  }
  function drawSurfaceList(list) {
    const found = surfaces.entries(state.q), kinds = { surface: 'Surfaces', transition: 'Transition pieces', patch: 'Patch pieces', wear: 'Lived-in ground' };
    $('found').textContent = found.length === 1 ? '1 surface piece' : found.length + ' surface pieces';
    const tierLi = h('li'), tier = h('select'); tier.id = 'surface-tier'; tier.setAttribute('aria-label', 'Quality');
    for (const [v, t] of [['pc', 'PC'], ['phone', 'Phone'], ['quest', 'Quest']]) { const o = h('option', null, t); o.value = v; tier.appendChild(o); }
    tier.value = state.surfaceTier || 'pc';
    tier.addEventListener('change', () => { state.surfaceTier = tier.value; if (state.open && state.open.it.surface) openSurface(state.open.it.surface); });
    const lab = h('label', 'a3d-describe-h', 'Quality '); lab.appendChild(tier); tierLi.appendChild(lab); list.appendChild(tierLi);
    for (const k of Object.keys(kinds)) {
      const rows = found.filter((e) => e.kind === k); if (!rows.length) continue;
      list.appendChild(h('li', 'a3d-rule-head', kinds[k]));
      for (const e of rows) {
        const li = h('li'), b = h('button', 'a3d-item'); b.type = 'button'; b.dataset.surface = e.kind + ':' + e.id;
        b.setAttribute('aria-current', String(!!(state.open && state.open.it.surface === e)));
        b.appendChild(h('span', 'a3d-item-name', e.name)); b.appendChild(h('span', 'a3d-item-line', e.line));
        b.addEventListener('click', () => openSurface(e)); li.appendChild(b); list.appendChild(li);
      }
    }
  }
  async function openSurface(e) {
    const it = { id: 'surface-' + e.id, name: e.name, category: 'landscaping', kind: { surface: 'Walking surface', transition: 'Transition piece', patch: 'Patch piece', wear: 'Lived-in ground' }[e.kind], usedIn: [], source: 'the walking surfaces library, pictures CC0 from Poly Haven (assets/amazing3d/surfaces/)', tags: ['surface', 'ground', e.kind], files: [], notes: e.line, surface: e };
    const ticket = {};
    state.open = { it, ticket };
    drawList(); drawInspector(it, null);
    release(); draw();
    if (!renderer) { status('This browser could not start 3D (WebGL is off), so the view is empty.', 'bad'); return; }
    status('Laying ' + e.name + '...', 'busy');
    try {
      const r = await surfaces.build(e, state.surfaceTier || 'pc');
      if (state.open.ticket !== ticket) { r.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); return; }
      own(r.group); state.model = r.group; scene.add(r.group);
      catcher.visible = false; if (grid) grid.visible = false;
      if ($('wx-kind').value === 'studio') { $('wx-kind').value = 'clear'; setWeather(wxRead()); state.landSky = true; }
      canvas.dataset.surface = e.kind + ':' + e.id; canvas.dataset.surfaceTier = r.facts.tier;
      status('', ''); loop(); report();
      drawInspector(it, measure(THREE, r.group));
      const dl = $('insp-facts'); row(dl, 'Surfaces', r.facts.surfaces); row(dl, 'Quality', r.facts.tier); row(dl, 'Pieces lying on it', r.facts.pieces);
    } catch (err) {
      if (state.open.ticket !== ticket) return;
      release(); draw();
      status('Could not lay ' + e.name + ': ' + (err && err.message ? err.message : 'unknown error') + '.', 'bad');
      drawInspector(it, null, true);
    }
  }
  async function openLand(what) {
    if (!lands) return;
    const it = typeof what === 'string' ? lands.item(what) : { id: what.described ? 'land-words' : 'land-file', name: what.name, category: 'scenery', kind: 'Landscape', usedIn: [], source: what.described ? 'Made in Amazing3D from words, no AI' : 'A land file', tags: ['landscape', 'land'], files: [], notes: '', land: null };
    const ticket = {};
    state.open = { it, ticket };
    drawList(); drawInspector(it, null);
    release(); draw();
    if (!renderer) { status('This browser could not start 3D (WebGL is off), so the view is empty.', 'bad'); return; }
    status('Making ' + it.name + '...', 'busy');
    try {
      const g = await lands.open(what, { stale: () => state.open.ticket !== ticket });
      if (!g || state.open.ticket !== ticket) return;
      state.model = g;
      catcher.visible = false;
      if ($('wx-kind').value === 'studio') { $('wx-kind').value = 'clear'; setWeather(wxRead()); state.landSky = true; }
      if (grid) grid.visible = false;
      status('', '');
      loop(); report();
      drawInspector(it, measure(THREE, g));
      $('insp-dl-box').hidden = true;
      drawRules();
    } catch (err) {
      if (state.open.ticket !== ticket) return;
      release(); draw();
      status('Could not make ' + it.name + ': ' + (err && err.message ? err.message : 'unknown error') + '.', 'bad');
      drawInspector(it, null, true);
    }
  }
  const pieceCache = new Map();
  function loadPiece(id) {
    if (pieceCache.has(id)) return pieceCache.get(id);
    const job = (async () => {
      const it = state.lib && state.lib.items.find((x) => x.id === id);
      if (!it || it.format !== 'gltf-2') return null;
      const src = await readGltf(it), parts = gltfParts(src.json, src.files), bins = await src.bins(parts), maps = {};
      const pic = async (bytes, n) => { const url = URL.createObjectURL(new Blob([bytes], { type: imageMime(n) })); try { const t = await new THREE.TextureLoader().loadAsync(url); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; } finally { URL.revokeObjectURL(url); } };
      for (const n of new Set(parts.images)) maps[n] = await pic(await src.bytes(n), n);
      for (const n of parts.embedded) maps[n] = await pic(imageBytes(src.json, bins, n), n);
      const g = buildGltf(THREE, src.json, bins, maps);
      castShadows(g);
      return g;
    })();
    pieceCache.set(id, job);
    return job;
  }

  function catName(id) { const c = state.lib.categories.find((x) => x.id === id); return c ? c.name : id; }

  function showFree(it) {
    state.open = { it, ticket: {} };
    release(); draw();
    status(it.name + ' is on the free shelf, not kept yet. Keep it to open it in 3D.', 'busy');
    drawInspector(it, null);
    drawList();
  }

  function save(bytes, name, type) {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  lands = createLandStudio({
    THREE, scene, camera, controls, canvas, renderer, sun, hemi, weather, draw, loop, status, save, packGlb, loadPiece, h, $,
    reduce: reduceMotion, light: () => state.light, openLand, describeLand,
    phone: !!(window.matchMedia && window.matchMedia('(max-width: 700px), (pointer: coarse)').matches),
  });
  async function glbOf(it) {
    const src = await readGltf(it);
    let json = src.json;
    if (state.body) json = bodyGltf(json, state.body.c, state.body.v);
    if (phys) json = physicsGltf(json, phys.p);
    const parts = gltfParts(json, src.files);
    const bins = await src.bins(parts);
    const images = {};
    for (const n of new Set(parts.images)) images[n] = await src.bytes(n);
    for (const n of parts.embedded) images[n] = imageBytes(json, bins, n);
    return packGlb(json, bins, images);
  }
  window.A3DModel = {
    open() { const it = state.model && state.open && state.open.it; return it ? { id: it.id, name: it.name, glb: it.format === 'gltf-2' } : null; },
    glb() { const it = state.model && state.open && state.open.it; if (!it || it.format !== 'gltf-2') return Promise.reject(new Error('the open piece is not a glTF model')); return glbOf(it); },
    versions() { return { kit: kitLine(), three: String(THREE.REVISION || '') }; },
  };
  function whole(make) {
    const swapped = [];
    state.model.traverse((o) => { const f = o.userData && o.userData.fullIndex; if (f && o.geometry.index !== f) { swapped.push([o, o.geometry.index]); o.geometry.index = f; } });
    try { return make(); } finally { for (const [o, ix] of swapped) o.geometry.index = ix; }
  }
  function drawDownloads(it) {
    const box = $('insp-dl'); box.textContent = '';
    const kinds = it.format === 'held' ? [] : (it.format === 'gltf-2' ? [['GLB', 'glb']] : []).concat([['OBJ', 'obj'], ['STL', 'stl'], ['3MF', '3mf']]);
    for (const [label, ext] of kinds) {
      const b = h('button', null, label); b.type = 'button'; b.dataset.format = ext;
      b.addEventListener('click', async () => {
        if (!state.model || !state.open || state.open.it.id !== it.id) return;
        b.disabled = true;
        try {
          if (ext === 'glb') save(await glbOf(it), it.id + '.glb', 'model/gltf-binary');
          else if (ext === 'obj') save(whole(() => toObj(THREE, state.model)), it.id + '.obj', 'model/obj');
          else if (ext === '3mf') save(whole(() => to3mf(THREE, state.model, it.name)), it.id + '.3mf', 'model/3mf');
          else save(whole(() => toStl(THREE, state.model)), it.id + '.stl', 'model/stl');
        } catch (err) {
          status('Could not make the ' + label + ' file: ' + (err && err.message ? err.message : 'unknown error') + '.', 'bad');
        } finally { b.disabled = false; }
      });
      box.appendChild(b);
    }
    $('insp-dl-box').hidden = false;
  }

  const parts = { list: [], pick: null, alone: false, picking: false, box: null, down: null, vis: null };
  function partsOf(group) { const out = []; group.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes.position) out.push(o); }); return out; }
  function partTris(o) { const g = o.geometry; return Math.floor((g.index ? g.index.count : g.attributes.position.count) / 3); }
  function partBox() {
    if (parts.box) { scene.remove(parts.box); parts.box.geometry.dispose(); parts.box.material.dispose(); parts.box = null; }
    if (parts.pick && state.model) { parts.box = new THREE.BoxHelper(parts.pick, 0xf5c242); parts.box.name = 'a3d-part-box'; parts.box.material.depthTest = false; parts.box.renderOrder = 998; scene.add(parts.box); }
  }
  function partShow() {
    if (parts.alone && parts.pick) { if (!parts.vis) parts.vis = new Map(parts.list.map((o) => [o, o.visible])); for (const o of parts.list) o.visible = o === parts.pick; }
    else if (parts.vis) { for (const [o, v] of parts.vis) o.visible = v; parts.vis = null; }
  }
  function pickPart(o) { parts.pick = parts.pick === o ? null : o; if (!parts.pick) parts.alone = false; partShow(); partBox(); drawParts(); draw(); }
  function partSave(ext) {
    const o = parts.pick, it = state.open && state.open.it; if (!o || !it || !state.model) return;
    const one = { updateMatrixWorld: () => state.model.updateMatrixWorld(true), traverse: (fn) => fn(o) };
    const nm = it.id + '-' + String(o.name || 'part').replace(/[^A-Za-z0-9_.-]+/g, '-');
    try {
      if (ext === 'obj') save(toObj(THREE, one), nm + '.obj', 'model/obj');
      else if (ext === 'stl') save(toStl(THREE, one), nm + '.stl', 'model/stl');
      else save(to3mf(THREE, one, (it.name || it.id) + ', ' + (o.name || 'part')), nm + '.3mf', 'model/3mf');
    } catch (err) { status('Could not make the part file: ' + (err && err.message ? err.message : 'unknown error') + '.', 'bad'); }
  }
  function drawParts() {
    const boxEl = $('insp-parts-box'), ul = $('insp-parts'), acts = $('insp-parts-acts'); if (!boxEl) return;
    ul.textContent = ''; acts.textContent = '';
    if (!state.model || !parts.list.length) { boxEl.hidden = true; return; }
    boxEl.hidden = false;
    const tog = (label, on, fn, id) => { const b = h('button', null, label); b.type = 'button'; b.setAttribute('aria-pressed', String(!!on)); if (id) b.id = id; b.addEventListener('click', fn); acts.appendChild(b); return b; };
    tog(parts.picking ? 'Picking: click a part' : 'Pick in the view', parts.picking, () => { parts.picking = !parts.picking; drawParts(); }, 'parts-pick');
    if (parts.pick) {
      tog('Show this part alone', parts.alone, () => { parts.alone = !parts.alone; partShow(); draw(); drawParts(); }, 'parts-alone');
      for (const [label, ext] of [['OBJ', 'obj'], ['STL', 'stl'], ['3MF', '3mf']]) { const b = tog(label + ' of this part', false, () => partSave(ext)); b.dataset.partFormat = ext; b.removeAttribute('aria-pressed'); }
    }
    parts.list.slice(0, 200).forEach((o, i) => {
      const li = h('li'), b = h('button', null, (o.name || 'Part ' + (i + 1)) + ': ' + partTris(o).toLocaleString('en-US') + ' triangles');
      b.type = 'button'; b.dataset.part = String(i); b.setAttribute('aria-pressed', String(o === parts.pick)); b.addEventListener('click', () => pickPart(o)); li.appendChild(b); ul.appendChild(li);
    });
    if (parts.list.length > 200) ul.appendChild(h('li', null, (parts.list.length - 200) + ' more parts not listed.'));
  }
  function resetParts() { if (parts.alone) { parts.alone = false; partShow(); } parts.pick = null; parts.picking = false; partBox(); parts.list = state.model ? partsOf(state.model) : []; drawParts(); }
  const partRay = new THREE.Raycaster();
  canvas.addEventListener('pointerdown', (e) => { parts.down = parts.picking && e.button === 0 ? [e.clientX, e.clientY] : null; });
  canvas.addEventListener('pointerup', (e) => {
    const d = parts.down; parts.down = null; if (!d || !parts.picking || !state.model || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 5) return;
    const b = canvas.getBoundingClientRect(); partRay.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), camera);
    const got = partRay.intersectObjects(parts.list.filter((o) => o.visible), false)[0];
    if (got) { parts.pick = null; pickPart(got.object); }
  });
  stage.parts = { list: () => parts.list.map((o) => o.name), pick: (i) => pickPart(parts.list[i]), picked: () => (parts.pick ? parts.list.indexOf(parts.pick) : -1), alone: () => parts.alone };

  const guide = { g: null, occ: null, mesh: null, frame: null, report: null };
  function readGuide(text) {
    const g = JSON.parse(text);
    const num = (x) => typeof x === 'number' && Number.isFinite(x);
    if (!g || g.frame !== 'kit' || !Array.isArray(g.box) || g.box.length !== 3 || !g.box.every((x) => num(x) && x > 0 && x < 100)) throw new Error('not a shape guide (its frame or box)');
    if (!num(g.cell) || g.cell <= 0 || !Array.isArray(g.origin) || !g.origin.every(num) || !Array.isArray(g.dims) || !g.dims.every((x) => Number.isInteger(x) && x > 0 && x <= 256)) throw new Error('not a shape guide (its grid)');
    const n = g.dims[0] * g.dims[1] * g.dims[2];
    if (typeof g.fill !== 'string' || !/^[0-9a-f]*$/.test(g.fill) || g.fill.length !== 2 * Math.ceil(n / 8)) throw new Error('not a shape guide (its cells)');
    const occ = new Uint8Array(n);   // x fastest, as the kit packs it (numpy packbits, the high bit first)
    for (let i = 0; i < n; i++) occ[i] = (parseInt(g.fill.substr((i >> 3) * 2, 2), 16) >> (7 - (i & 7))) & 1;
    return { g, occ };
  }
  function measureGuide() {
    const { g, occ } = guide; if (!g || !state.model) return null;
    const pts = [], v = new THREE.Vector3();
    eachTriangleMesh(THREE, state.model, (o) => { const pos = o.geometry.attributes.position; const step = Math.max(1, Math.floor(pos.count / 20000)); for (let i = 0; i < pos.count; i += step) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); pts.push(v.x, -v.z, v.y); } });
    if (!pts.length) return null;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pts.length; i += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], pts[i + a]); hi[a] = Math.max(hi[a], pts[i + a]); }
    const k = g.box.map((b, a) => b / Math.max(hi[a] - lo[a], 1e-9)), u = Math.exp(k.reduce((s2, x) => s2 + Math.log(x), 0) / 3);
    const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]], [nx, ny, nz] = g.dims;
    let out = 0, n = 0;
    for (let i = 0; i < pts.length; i += 3) {
      const p = [0, 1, 2].map((a) => (pts[i + a] - c[a]) * k[a]);
      const ix = Math.floor((p[0] - g.origin[0]) / g.cell), iy = Math.floor((p[1] - g.origin[1]) / g.cell), iz = Math.floor((p[2] - g.origin[2]) / g.cell);
      const inside = ix >= 0 && iy >= 0 && iz >= 0 && ix < nx && iy < ny && iz < nz && occ[ix + nx * (iy + ny * iz)];
      n++; if (!inside) out++;
    }
    return { stretch: k.map((x) => x / u - 1), outside: out / n, points: n, scale: k, at: c, size: hi.map((x, a) => x - lo[a]) };
  }
  function dropGuide() { if (guide.mesh) { scene.remove(guide.mesh); guide.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); guide.mesh = null; } }
  function drawGuideMesh(r) {
    dropGuide(); const { g, occ } = guide; if (!g || !r || !state.model) return;
    const [nx, ny, nz] = g.dims, shell = [];
    const at = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && occ[x + nx * (y + ny * z)];
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (at(x, y, z) && (!at(x + 1, y, z) || !at(x - 1, y, z) || !at(x, y + 1, z) || !at(x, y - 1, z) || !at(x, y, z + 1) || !at(x, y, z - 1))) shell.push([x, y, z]);
    const grp = new THREE.Group(); grp.name = 'a3d-guide';
    const cells = new THREE.InstancedMesh(new THREE.BoxGeometry(g.cell * 0.96, g.cell * 0.96, g.cell * 0.96), new THREE.MeshBasicMaterial({ color: 0x7fe0d6, transparent: true, opacity: 0.16, depthWrite: false }), Math.min(shell.length, 60000));
    const m = new THREE.Matrix4();
    shell.slice(0, 60000).forEach(([x, y, z], i) => { const kx = g.origin[0] + (x + 0.5) * g.cell, ky = g.origin[1] + (y + 0.5) * g.cell, kz = g.origin[2] + (z + 0.5) * g.cell; cells.setMatrixAt(i, m.makeTranslation(kx, kz, -ky)); });
    const bx = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(g.box[0], g.box[2], g.box[1])), new THREE.LineBasicMaterial({ color: 0xf5c242 }));
    bx.position.set(0, g.box[2] / 2, 0); grp.add(cells, bx);
    grp.scale.set(1 / r.scale[0], 1 / r.scale[2], 1 / r.scale[1]); grp.position.set(r.at[0], r.at[2], -r.at[1]);
    scene.add(grp); guide.mesh = grp;
  }
  function guideCmds(id) {
    const q = String(id || '<piece>').replace(/[^A-Za-z0-9_.-]/g, '-'), K = '"$AMAZING3D_KIT"', B = '"$AMAZING3D_PYTHON"';
    return [
      '# the guide from the art (the carve of the art views)', 'python3 ' + K + '/tools/shapeguide.py make ' + q + '-rig/carve ' + q + '-guide.json',
      '# a shape (TripoSG, a download) checked and locked to it', 'python3 ' + K + '/tools/shapeguide.py fit ' + q + '.glb ' + q + '-guide.json ' + q + '-guided.obj',
      '# the PC and phone versions, the head kept, maps baked', B + ' ' + K + '/tools/gameready.py -- ' + q + '.glb ' + q + '.pc.glb --tris 60000', B + ' ' + K + '/tools/gameready.py -- ' + q + '.glb ' + q + '.phone.glb --tris 20000',
      '# a drawing made a solid', B + ' ' + K + '/tools/svg3d.py -- drawing.svg drawing.glb --width 0.5 --depth 0.03',
    ].join('\n');
  }
  function drawGuide() {
    const boxEl = $('insp-guide-box'), acts = $('insp-guide-acts'), say = $('insp-guide-say'), cmd = $('insp-guide-cmd'); if (!boxEl) return;
    const it = state.open && state.open.it;
    if (!state.model || !it || it.format === 'held') { boxEl.hidden = true; return; }
    boxEl.hidden = false; acts.textContent = '';
    const lab = h('label', null, 'Open a guide file'); lab.className = 'a3d-file-btn'; const inp = h('input'); inp.type = 'file'; inp.accept = '.json,application/json'; inp.id = 'guide-file'; inp.hidden = true; lab.appendChild(inp); acts.appendChild(lab);
    inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; if (!f) return; if (f.size > 4e6) { say.textContent = 'That file is too big to be a guide.'; return; } f.text().then((t) => openGuide(t), () => { say.textContent = 'Could not read that file.'; }); });
    if (guide.g) { const b = h('button', null, 'Hide the guide'); b.type = 'button'; b.id = 'guide-off'; b.addEventListener('click', () => { guide.g = null; guide.occ = null; guide.report = null; dropGuide(); drawGuide(); draw(); }); acts.appendChild(b); }
    const r = guide.report;
    say.textContent = r ? 'Against the guide: ' + (100 * r.outside).toFixed(1) + '% of points outside; stretch ' + r.stretch.map((x, a) => 'xyz'[a] + ' ' + (x >= 0 ? '+' : '') + Math.round(100 * x) + '%').join(', ') + (Math.max(...r.stretch.map(Math.abs)) > 0.25 ? '. Over 25%: the wrong shape for this figure.' : r.outside > 0 ? '. The kit pulls the points outside back in (fit).' : '. It fits.') : 'Open a guide the Rig Kit made to see it over this piece and measure the piece against it.';
    cmd.textContent = guideCmds(it.id);
  }
  function openGuide(text) {
    try { const r0 = readGuide(text); guide.g = r0.g; guide.occ = r0.occ; guide.report = measureGuide(); drawGuideMesh(guide.report); }
    catch (err) { guide.g = null; guide.occ = null; guide.report = null; dropGuide(); $('insp-guide-say').textContent = 'Not opened: ' + (err && err.message ? err.message : 'bad file') + '.'; drawGuide(); $('insp-guide-say').textContent = 'Not opened: ' + (err && err.message ? err.message : 'bad file') + '.'; return; }
    drawGuide(); draw();
  }
  stage.guide = { open: (text) => openGuide(text), report: () => guide.report, shown: () => !!guide.mesh };

  function setBody() { if (state.body && state.model) { applyBody(THREE, state.model, state.body.c, state.body.v); draw(); rulesSoon(); } }
  function drawBody() {
    const box = $('body-box');
    if (!state.body) { box.hidden = true; return; }
    const { c, v } = state.body;
    const list = $('body-sliders'); list.textContent = '';
    const rows = c.sliders.map((x) => [x.id, x.label, x.min, x.max]);
    if (c.height) rows.push(['height', 'Height', c.height.min, c.height.max]);
    for (const [id, label, min, max] of rows) {
      const row = h('label', 'a3d-slider');
      row.appendChild(h('span', null, label));
      const input = h('input'); input.type = 'range'; input.min = String(min); input.max = String(max); input.step = '0.01';
      input.dataset.ctrl = id;
      const val = id === 'height' ? v.height : v.sliders[id];
      input.value = String(val);
      const out = h('output', null, Number(val).toFixed(2));
      input.addEventListener('input', () => {
        const x = Number(input.value);
        if (id === 'height') v.height = x; else v.sliders[id] = x;
        out.textContent = x.toFixed(2);
        setBody();
      });
      row.appendChild(input); row.appendChild(out); list.appendChild(row);
    }
    const sel = $('body-face'); sel.textContent = '';
    for (const f of [{ id: '', label: 'Base face' }].concat(c.faces)) { const o = h('option', null, f.label); o.value = f.id; sel.appendChild(o); }
    sel.value = v.face;
    const tones = $('body-tones'); tones.textContent = '';
    for (const t of c.skinTones) {
      const b = h('button'); b.type = 'button'; b.dataset.tone = t.id; b.title = t.label; b.setAttribute('aria-label', t.label);
      b.style.background = t.hex; b.setAttribute('aria-pressed', String(t.id === v.tone));
      b.addEventListener('click', () => { v.tone = t.id; tones.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.tone === t.id))); setBody(); });
      tones.appendChild(b);
    }
    box.hidden = false;
  }
  $('body-face').addEventListener('change', (e) => { if (state.body) { state.body.v.face = e.target.value; setBody(); } });
  $('body-reset').addEventListener('click', () => { if (state.body) { state.body.v = bodyStart(state.body.c); setBody(); drawBody(); } });
  $('body-save').addEventListener('click', () => {
    if (!state.body || !state.open) return;
    const preset = { piece: state.open.it.id, saved: new Date().toISOString(), settings: state.body.v };
    save(new TextEncoder().encode(JSON.stringify(preset, null, 2) + '\n'), state.open.it.id + '-settings.json', 'application/json');
  });

  function shadowsOn() { return $('btn-shadow').getAttribute('aria-pressed') === 'true'; }
  function setShadows(on) {
    $('btn-shadow').setAttribute('aria-pressed', String(on));
    sun.castShadow = on; catcher.visible = on && !!catcher.parent;
    if (renderer) renderer.shadowMap.needsUpdate = true;
    canvas.dataset.shadows = on ? 'on' : 'off';
    draw();
  }
  $('btn-shadow').addEventListener('click', () => setShadows(!shadowsOn()));

  let rulesTimer = 0;
  function rulesSoon() { clearTimeout(rulesTimer); rulesTimer = setTimeout(drawRules, 150); }
  function drawRules() {
    const box = $('rules-box');
    let rigged = false;
    if (state.model) state.model.traverse((o) => { if (o.isSkinnedMesh) rigged = true; });
    if (!rigged) { box.hidden = true; canvas.dataset.rules = ''; return; }
    let broken = [];
    try { broken = kit.checkPose(state.model); } catch (err) { broken = [{ rule: '', bones: [], detail: 'the rules could not run: ' + (err && err.message ? err.message : err) }]; }
    const list = $('rules-list'); list.textContent = '';
    for (const f of broken) {
      const li = h('li');
      const r = RULE.get(f.rule);
      li.appendChild(h('strong', null, f.rule || 'Rules'));
      li.appendChild(h('span', null, ' ' + (r ? r.title : '') + (f.detail ? ' ' + f.detail : '')));
      list.appendChild(li);
    }
    $('rules-ok').hidden = broken.length > 0;
    $('rules-fix').hidden = !broken.some((f) => f.rule === 'L170' || f.rule === 'L171');
    $('rules-ver').textContent = kitLine();
    canvas.dataset.rules = broken.map((f) => f.rule).join(',') || 'ok';
    box.hidden = false;
  }
  $('rules-fix').addEventListener('click', () => { if (!state.model) return; kit.fixPose(state.model); draw(); drawRules(); });

  let phys = null, drop = null;
  function setPhysics(it) {
    const kept = state.box && state.box.model === state.model && state.box.at.equals(state.model.position);
    const bx = kept ? state.box.box.clone() : new THREE.Box3().setFromObject(state.model), size = bx.getSize(new THREE.Vector3());
    const p = it.physics && !checkPhysics(it.physics).length ? JSON.parse(JSON.stringify(it.physics)) : physicsFor(sways(it) ? 'plants' : it.category, size);
    phys = { it, p, size, landed: false, shape: null, home: state.model.position.clone(), box: bx, floor: bx.min.y };
    drawPhysics(); report();
  }
  function drawCollider() {
    if (!phys) return;
    if (phys.shape) { scene.remove(phys.shape); phys.shape.geometry.dispose(); phys.shape.material.dispose(); phys.shape = null; }
    if ($('phys-show').getAttribute('aria-pressed') !== 'true' || !state.model) { draw(); return; }
    const c = phys.p.collider;
    const geo = c.shape === 'sphere' ? new THREE.SphereGeometry(c.radius, 20, 12) : c.shape === 'capsule' ? new THREE.CapsuleGeometry(c.radius, Math.max(0, c.height - 2 * c.radius), 6, 16) : new THREE.BoxGeometry(c.half[0] * 2, c.half[1] * 2, c.half[2] * 2);
    phys.shape = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xf5c242, wireframe: true, transparent: true, opacity: 0.7, depthTest: false }));
    phys.shape.renderOrder = 5;
    placeCollider();
    scene.add(phys.shape);
    draw();
  }
  function placeCollider() {
    if (!phys || !phys.shape || !state.model) return;
    const d = state.model.position.clone().sub(phys.home), box = phys.box.clone().translate(d), c = box.getCenter(new THREE.Vector3());
    const e = phys.p.collider.shape === 'box' ? phys.p.collider.half[1] : phys.p.collider.shape === 'capsule' ? phys.p.collider.height / 2 : phys.p.collider.radius;
    phys.shape.position.set(c.x, box.min.y + e, c.z);
  }
  function drawPhysics() {
    const box = $('phys-box');
    if (!phys) { box.hidden = true; return; }
    const p = phys.p;
    $('phys-mass').value = String(p.mass);
    $('phys-shape').value = p.collider.shape;
    for (const k of ['bounce', 'friction']) { $('phys-' + k).value = String(p[k]); $('phys-' + k + '-out').textContent = p[k].toFixed(2); }
    $('phys-note').textContent = phys.it.physics ? 'From the library.' : 'Worked out from its size and kind; set it, then Save physics.';
    box.hidden = false;
    drawCollider();
  }
  function startDrop() {
    if (!phys || !state.model) return;
    endDrop();
    const box = phys.box.clone().translate(state.model.position.clone().sub(phys.home)), c = box.getCenter(new THREE.Vector3());
    const e = phys.p.collider.shape === 'box' ? phys.p.collider.half[1] : phys.p.collider.shape === 'capsule' ? phys.p.collider.height / 2 : phys.p.collider.radius;
    const lift = Math.max(phys.size.y * 1.5, 0.5);
    const world = createWorld({ ground: box.min.y });
    const start = [c.x, box.min.y + e + lift, c.z];
    const body = world.add({ pos: start.slice(), vel: [0, 0, 0], physics: phys.p });
    drop = { world, body, home: state.model.position.clone(), from: [c.x, box.min.y + e, c.z], last: 0, steps: 0 };
    phys.landed = false;
    fall(0, 0);
    loop(); report();
  }
  function fall(dt, now) {
    if (!drop) return;
    drop.steps += drop.world.step(dt); drop.last = now;
    const b = drop.body.pos;
    state.model.position.set(drop.home.x + b[0] - drop.from[0], drop.home.y + b[1] - drop.from[1], drop.home.z + b[2] - drop.from[2]);
    placeCollider();
    if (drop.steps > 0 && drop.world.resting()) { phys.landed = true; endDrop(); loop(); report(); }
  }
  function endDrop() { drop = null; }
  $('phys-drop').addEventListener('click', startDrop);
  $('phys-show').addEventListener('click', (e) => { e.currentTarget.setAttribute('aria-pressed', String(e.currentTarget.getAttribute('aria-pressed') !== 'true')); drawCollider(); });
  $('phys-mass').addEventListener('change', (e) => { const m = Number(e.target.value); if (phys && m > 0 && m < 1e9) phys.p.mass = m; else if (phys) e.target.value = String(phys.p.mass); report(); });
  $('phys-shape').addEventListener('change', (e) => { if (!phys) return; const mass = phys.p.mass; phys.p = Object.assign(physicsFor(sways(phys.it) ? 'plants' : phys.it.category, phys.size, e.target.value), { mass, bounce: phys.p.bounce, friction: phys.p.friction }); drawCollider(); report(); });
  for (const k of ['bounce', 'friction']) $('phys-' + k).addEventListener('input', (e) => { if (!phys) return; phys.p[k] = Number(e.target.value); $('phys-' + k + '-out').textContent = phys.p[k].toFixed(2); });
  $('phys-reset').addEventListener('click', () => { if (!phys) return; endDrop(); if (state.model) state.model.position.copy(phys.home); phys.landed = false; setPhysics(phys.it); loop(); draw(); });
  $('phys-save').addEventListener('click', () => {
    if (!phys) return;
    save(new TextEncoder().encode(JSON.stringify({ piece: phys.it.id, saved: new Date().toISOString(), physics: phys.p }, null, 2) + '\n'), phys.it.id + '-physics.json', 'application/json');
  });
  { const sel = $('phys-shape'); for (const k of COLLIDERS) { const o = h('option', null, k[0].toUpperCase() + k.slice(1)); o.value = k; sel.appendChild(o); } }

  let token = null;
  function refresh() {
    return oneRefreshAtATime(() => fetch('/api/admin/amazing3d/bin/session', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Harness-Console': '1' }, body: '{}' })
      .then((r) => r.json().catch(() => ({})))).then((d) => { token = (d && d.accessToken) || null; return token; }).catch(() => null);
  }
  async function api(route, body, again) {
    if (!token && !again) await refresh();
    const headers = { 'Content-Type': 'application/json', 'X-Harness-Console': '1' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch('/api/admin/amazing3d/bin' + route, { method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(body || {}) });
    let data = {};
    try { data = await res.json(); } catch (err) { data = {}; }
    if (res.status === 401 && !again && (await refresh())) return api(route, body, true);
    return { status: res.status, ok: res.ok, data };
  }
  async function loadBin() {
    try {
      const r = await api('', {});
      if (!r.ok || !Array.isArray(r.data.bin)) { state.bin = null; return; }
      state.bin = new Map(r.data.bin.map((x) => [x.id, x]));
    } catch (err) { state.bin = null; }
    const btn = document.querySelector('[data-shelf="bin"]');
    btn.hidden = !state.bin;
    $('n-bin').textContent = state.bin ? String(state.lib.items.filter((it) => binned(it.id)).length) : '';
    $('n-ours').textContent = String(state.lib.items.filter((it) => !binned(it.id)).length);
    if (state.open) drawBinActs(state.open.it);
  }
  function drawBinActs(it) {
    const box = $('bin-acts'), del = $('btn-delete'), back = $('btn-restore'), note = $('bin-note');
    const ours = !it.free && state.bin;
    box.hidden = !ours;
    if (!ours) return;
    const row = state.bin.get(it.id);
    del.hidden = !!row; back.hidden = !row || row.emptied;
    note.textContent = row ? (row.emptied ? 'Emptied: over ' + 30 + ' days in the bin. Its files go at the next clean-up.' : 'In the bin. ' + row.left + (row.left === 1 ? ' day' : ' days') + ' left to restore it.') : '';
  }
  async function binDo(route, it) {
    const b = route === '/delete' ? $('btn-delete') : $('btn-restore');
    b.disabled = true;
    try {
      const r = await api(route, { id: it.id });
      if (!r.ok) { status((r.data && r.data.message) || 'The bin answered ' + r.status + '.', 'bad'); return; }
      await loadBin();
      drawCats(); drawList();
      status(route === '/delete' ? it.name + ' is in the bin. Restore it from the Bin within 30 days.' : it.name + ' is back in the library.', 'busy');
    } catch (err) {
      status('The server could not be reached.', 'bad');
    } finally { b.disabled = false; }
  }
  $('btn-delete').addEventListener('click', () => {
    const it = state.open && state.open.it;
    if (!it || it.free) return;
    if (window.confirm('Put ' + it.name + ' in the bin? You can restore it for 30 days.')) binDo('/delete', it);
  });
  $('btn-restore').addEventListener('click', () => { const it = state.open && state.open.it; if (it && !it.free) binDo('/restore', it); });

  function row(dl, k, v) { const d = h('div', 'a3d-fact'); d.appendChild(h('dt', null, k)); d.appendChild(h('dd', null, v)); dl.appendChild(d); }
  function drawInspector(it, m, failed) {
    $('insp-name').textContent = it.name;
    $('inspector').dataset.piece = it.id; $('inspector').dataset.category = it.category || ''; $('inspector').dataset.name = it.name;
    $('insp-dl-box').hidden = true;
    drawBinActs(it);
    const dl = $('insp-facts'); dl.textContent = '';
    const cat = state.lib.categories.find((c) => c.id === it.category);
    row(dl, 'Category', cat ? cat.name : it.category);
    row(dl, 'Kind', it.kind);
    row(dl, 'Used in', it.usedIn.length ? it.usedIn.join(', ') : 'Not in a game yet');
    row(dl, 'Source', it.source);
    if (it.free) {
      row(dl, 'Triangles', Math.round(it.free.polycount).toLocaleString('en-US'));
      if (it.free.size && it.free.size.length === 3) row(dl, 'Real size (m)', it.free.size.map((v) => v.toFixed(2)).join(' x '));
      row(dl, 'Licence', 'CC0, free for any use');
    } else if (m) {
      row(dl, 'Triangles', Math.round(m.triangles).toLocaleString('en-US'));
      row(dl, 'Parts', String(m.meshes));
      row(dl, 'Size (model units)', m.size.map((v) => (Math.round(v * 10) / 10).toLocaleString('en-US')).join(' x '));
    } else row(dl, 'Model', failed ? 'Not read' : 'Opening');
    const old = $('insp-keep'); if (old) old.remove();
    const tags = $('insp-tags'); tags.textContent = '';
    for (const t of it.tags) {
      const b = h('button', 'a3d-tag', t); b.type = 'button';
      b.addEventListener('click', () => { $('find').value = t; state.q = t; state.cat = 'all'; drawCats(); drawList(); });
      tags.appendChild(b);
    }
    const mats = $('insp-mats'); mats.textContent = ''; drawReal();
    if (m) for (const x of m.materials) { const li = h('li'); const sw = h('span', 'a3d-swatch'); sw.style.background = x.color; li.appendChild(sw); li.appendChild(h('span', null, x.name)); mats.appendChild(li); }
    else mats.appendChild(h('li', 'a3d-none', it.free ? 'Shown once kept' : failed ? 'Not read' : 'Opening'));
    $('insp-notes').textContent = it.notes || '';
    $('insp-files-h').textContent = it.free ? 'To keep it' : 'Files';
    if (it.free) {
      const how = $('insp-files'); how.textContent = '';
      how.className = 'a3d-keep-how'; how.id = 'insp-files';
      how.appendChild(document.createTextNode('Ask Claude to keep ' + it.free.id + ', or run '));
      how.appendChild(h('code', null, 'node tools/amazing3d-keep.mjs keep ' + it.free.id));
      how.appendChild(document.createTextNode('. It is copied into our library with its tags and opens here in 3D.'));
    } else {
      $('insp-files').className = 'a3d-files';
      $('insp-files').textContent = it.files.join(', ');
    }
    drawGate(it);
    $('inspector').hidden = false; $('insp-empty').hidden = true;
  }
  async function drawGate(it) {
    const box = $('insp-gate'), line = $('gate-line'), open = $('gate-open');
    open.textContent = ''; box.dataset.ok = '';
    if (it.free) { box.hidden = true; return; }
    box.hidden = false;
    let audit = null;
    if (it.audit) { try { const r = await fetch(it.base + it.audit, { credentials: 'same-origin' }); audit = r.ok ? await r.json() : null; } catch (e) { audit = null; } }
    if (!state.open || state.open.it !== it) return;
    const g = libraryGate(it, audit, null);
    box.dataset.ok = String(g.ok);
    line.textContent = !g.needs ? (g.why ? 'Green. No art audit: ' + g.why : 'Green. The art audit covers characters; this is a ' + buildKind(it) + '.')
      : g.ok && g.exception ? 'Green by art exception, ' + g.why + '.'
      : g.ok ? 'Green. Art audit: every view of the art, part by part, matched or fixed (S247). It is in the games on its own.'
        : 'Not green: it stays out of the games and cannot be published until this is done; once green it goes in on its own.';
    for (const f of g.fails.concat(g.open.map((o) => 'Open: ' + o)).slice(0, 30)) open.appendChild(h('li', null, f));
  }

  document.querySelectorAll('[data-shelf]').forEach((b) => b.addEventListener('click', () => setShelf(b.dataset.shelf)));
  for (const [id, list, all] of [['rules-kind', KINDS.filter((k) => k !== 'any'), 'Anything'], ['rules-topic', TOPICS, 'Every part']]) {
    const sel = $(id); sel.appendChild(new Option(all, 'all'));
    for (const k of list) sel.appendChild(new Option(k, k));
    sel.addEventListener('change', () => { if (id === 'rules-kind') state.rkind = sel.value; else state.rtopic = sel.value; if (state.cat === 'checklist') state.cat = 'all'; drawCats(); drawList(); });
  }
  $('gate-rules').addEventListener('click', () => {
    const it = state.open && state.open.it; if (!it) return;
    setShelf('rules'); state.rkind = buildKind(it); if (state.rkind === 'any') state.rkind = 'all'; state.rtopic = 'all'; state.cat = 'all';
    $('rules-kind').value = state.rkind; $('rules-topic').value = 'all'; drawCats(); drawList();
  });
  $('find').addEventListener('input', (e) => { state.q = e.target.value; drawList(); });
  $('btn-fit').addEventListener('click', fit);
  $('btn-grid').addEventListener('click', (e) => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); if (grid) grid.visible = on; draw(); });
  $('btn-wire').addEventListener('click', () => wire(!state.wire));
  $('btn-spin').addEventListener('click', () => spin(!state.spin));
  document.querySelectorAll('[data-light]').forEach((b) => b.addEventListener('click', () => setLight(b.dataset.light)));
  $('light-pick').addEventListener('change', (e) => setLight(e.target.value));
  $('n-rules').textContent = String(RULES.length);
  if (surfaces) $('n-surfaces').textContent = String(surfaces.entries('').length);
  $('rules-src').textContent = kitLine() + '.';
  const navStep = (how) => {
    if (!controls) return;
    if (lands && lands.navStep(how)) return;
    if (how === 'reset') { fit(); canvas.dataset.nav = how; return; }
    const off = camera.position.clone().sub(controls.target), d = off.length();
    if (how === 'in' || how === 'out') { off.multiplyScalar(how === 'in' ? 0.8 : 1.25); camera.position.copy(controls.target).add(off); }
    else {
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const v = d * 0.1;
      const step = how === 'left' || how === 'right' ? right.multiplyScalar(how === 'left' ? -v : v) : up.multiplyScalar(how === 'down' ? -v : v);
      camera.position.add(step); controls.target.add(step);
    }
    controls.update(); draw();
    canvas.dataset.nav = how;
  };
  document.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => navStep(b.dataset.nav)));
  const wxKind = $('wx-kind');
  for (const k of WEATHERS) { const op = h('option', null, WEATHER_NAMES[k]); op.value = k; wxKind.appendChild(op); }
  const wxOut = (id, text) => { $(id + '-out').textContent = text; };
  const wxRead = () => {
    const amount = Number($('wx-amount').value) / 100, wind = Number($('wx-wind').value) / 100, dir = Number($('wx-dir').value);
    wxOut('wx-amount', Math.round(amount * 100) + '%'); wxOut('wx-wind', Math.round(wind * 100) + '%'); wxOut('wx-dir', dir + '\u00b0');
    $('wx-amount').disabled = wxKind.value === 'studio' || wxKind.value === 'clear';
    return { kind: wxKind.value, amount, wind, dir };
  };
  wxKind.addEventListener('change', () => { state.landSky = false; setWeather(wxRead()); });
  for (const id of ['wx-amount', 'wx-wind', 'wx-dir']) $(id).addEventListener('input', () => setWeather(wxRead()));
  setLight('day');
  setWeather(wxRead());

  const ENTRY = { on: false, timer: 0, list: [], home: null, n: 0 };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  function galleryList() {
    return state.lib.items.filter((it) => !binned(it.id) && it.format !== 'held').map((it) => ({ it }))
      .concat(['pond', 'hills'].filter((n) => lands && LAND_PRESETS[n]).map((n) => ({ land: n })));
  }
  async function slide(k) {
    if (!ENTRY.on || !ENTRY.list.length) return;
    const n = ++ENTRY.n, s = ENTRY.list[k % ENTRY.list.length];
    canvas.classList.add('fading');
    if (!reduceMotion) await pause(500);
    if (!ENTRY.on || n !== ENTRY.n) return;
    if (s.land) await openLand(s.land); else await openItem(s.it);
    if (!ENTRY.on || n !== ENTRY.n) return;
    const it = state.open && state.open.it, cat = it && (state.lib.categories.find((c) => c.id === it.category) || {}).name;
    const cap = $('entry-caption'); cap.textContent = it ? it.name : '';
    cap.appendChild(h('small', null, s.land ? 'Landscape' : (cat || '')));
    [...$('entry-dots').children].forEach((d, i) => d.classList.toggle('on', i === k % ENTRY.list.length));
    canvas.classList.remove('fading'); spin(!reduceMotion);
    canvas.dataset.slide = String(k);
    ENTRY.timer = setTimeout(() => slide(k + 1), reduceMotion ? 9000 : 7000);
  }
  const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  const WEBKIT = /iPhone|iPad|iPod|CriOS|FxiOS|EdgiOS/.test(ua) || (/AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/.test(ua));
  const KEEP_CANVAS = (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || WEBKIT;
  function showEntry() {
    if (state.move) stopMove(true);
    if (lands && lands.walking && lands.walking()) lands.close();
    if (!KEEP_CANVAS) {
      if (!ENTRY.home) ENTRY.home = { parent: canvas.parentNode, next: canvas.nextSibling };
      $('entry-stage').appendChild(canvas);
    }
    $('entry-stage').hidden = KEEP_CANVAS; $('entry-caption').hidden = KEEP_CANVAS; $('entry-dots').hidden = KEEP_CANVAS;
    $('a3d').hidden = true; $('entry').hidden = false; ENTRY.on = true;
    ENTRY.list = galleryList();
    const dots = $('entry-dots'); dots.textContent = ''; ENTRY.list.forEach(() => dots.appendChild(document.createElement('i')));
    const items = state.lib.items.filter((it) => !binned(it.id));
    for (const k of Object.keys(DOORS)) $('door-n-' + k).textContent = k === 'lands' ? Object.keys(LAND_PRESETS).length + ' ready lands' : filterItems(items, '', k).length + ' in the library';
    if (KEEP_CANVAS) return;
    canvas.dataset.entry = 'on';
    size(); slide(0);
  }
  function enter(door) {
    ENTRY.on = false; ENTRY.n++; clearTimeout(ENTRY.timer); spin(false); canvas.classList.remove('fading');
    if (ENTRY.home && canvas.parentNode !== ENTRY.home.parent) ENTRY.home.parent.insertBefore(canvas, ENTRY.home.next);
    $('entry').hidden = true; $('a3d').hidden = false; canvas.dataset.entry = '';
    window.scrollTo(0, 0); size();
    if (door === 'lands') { setShelf('lands'); openLand(Object.keys(LAND_PRESETS)[0]); return; }
    setShelf('ours'); state.cat = door && DOORS[door] ? door : 'all'; drawCats(); drawList();
    const first = filterItems(shown(), '', state.cat)[0];
    if (first) openItem(first); else { release(); draw(); $('inspector').hidden = true; $('insp-empty').hidden = false; }
  }
  $('entry-go').addEventListener('click', () => enter());
  function pieceFor(d) {
    if (!state.lib || !d) return null;
    const ref = String(d.ref || '').toLowerCase(), name = String(d.name || '').trim().toLowerCase(), items = state.lib.items;
    return items.find((it) => it.id === ref) || items.find((it) => ref && it.id.endsWith('-' + ref)) || items.find((it) => name && String(it.name).toLowerCase() === name) || null;
  }
  function answerPiece(e, open) {
    const d = e.detail; if (!d || typeof d !== 'object') return;
    const it = pieceFor(d);
    d.ready = !!state.lib; d.piece = it ? { id: it.id, name: it.name } : null;
    if (open && it && !ENTRY.on) { if (state.shelf !== 'ours') setShelf('ours'); openItem(it); }
  }
  document.addEventListener('a3d:find-piece', (e) => answerPiece(e, false));
  const viewCol = document.querySelector('.a3d-view'), inspCol = document.querySelector('.a3d-insp');
  if (viewCol && inspCol && typeof ResizeObserver === 'function') new ResizeObserver(() => { const hgt = Math.round(viewCol.getBoundingClientRect().height); if (hgt > 0) inspCol.style.setProperty('--a3d-view-h', hgt + 'px'); }).observe(viewCol);
  document.addEventListener('a3d:open-piece', (e) => answerPiece(e, true));
  document.querySelectorAll('[data-door]').forEach((b) => b.addEventListener('click', () => enter(b.dataset.door)));
  $('btn-home').addEventListener('click', () => showEntry());
  $('btn-guide').addEventListener('click', () => { $('guide-copied').textContent = ''; $('a3d-guide').showModal(); });
  document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => {
    const text = $(b.dataset.copy).textContent, said = $('guide-copied');
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard')))
      .then(() => { said.textContent = 'Copied.'; }, () => { said.textContent = 'Select the prompt and copy it by hand.'; });
  }));

  function loadShelf() {
    const tpl = document.getElementById('a3d-files');
    const a = tpl && tpl.content ? tpl.content.querySelector('a[data-file="shelf"]') : null;
    const btn = document.querySelector('[data-shelf="free"]');
    fetch(a ? a.getAttribute('href') : '/amazing3d/polyhaven.json', { credentials: 'same-origin' })
      .then((res) => { if (!res.ok) throw new Error('answered ' + res.status); return res.json(); })
      .then((cat) => {
        if (!cat || cat.version !== 1 || !Array.isArray(cat.items)) throw new Error('not a catalogue');
        state.free = cat;
        $('n-free').textContent = String(cat.items.length);
      })
      .catch(() => { state.free = null; btn.disabled = true; $('n-free').textContent = 'not read'; });
  }

  const filesTpl = document.getElementById('a3d-files');
  const link = filesTpl && filesTpl.content ? filesTpl.content.querySelector('a[data-file="library"]') : null;
  fetch(link ? link.getAttribute('href') : '/amazing3d/library.json', { credentials: 'same-origin' })
    .then((res) => {
      if (res.status === 401 || res.status === 403) { lock('You do not have access to this page', 'Amazing3D is for the Admin\'s staff. Sign in on the Console, then come back.'); return null; }
      if (!res.ok) throw new Error('the library answered ' + res.status);
      return res.json();
    })
    .then((lib) => {
      if (!lib) return;
      const bad = checkLibrary(lib);
      if (bad.length) throw new Error('the library file is damaged: ' + bad[0]);
      state.lib = lib;
      document.dispatchEvent(new CustomEvent('a3d:library-ready')); // the queue redraws: what waits for a model (PZ-92)
      $('boot').hidden = true;
      $('count').textContent = lib.items.length + (lib.items.length === 1 ? ' piece' : ' pieces') + ' in ' + lib.categories.length + ' categories';
      $('n-ours').textContent = String(lib.items.length);
      drawCats(); drawList(); size();
      loadShelf();
      loadBin().then(() => { drawCats(); drawList(); showEntry(); });
    })
    .catch((err) => lock('The library could not be read', (err && err.message ? err.message : 'Unknown error') + '. Nothing is shown rather than an empty library.'));
}
