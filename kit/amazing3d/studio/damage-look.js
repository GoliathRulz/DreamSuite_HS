// harness/amazing3d/studio/damage-look.js - GENERATED: machine damage, the look.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
// MACHINE DAMAGE, THE LOOK: draws a machine's part health on its model. A hurt part buckles,
// dents, cracks, scorches and shows bare metal or pale split wood; a broken part comes off, falls and lies there.
//
// Why: a war machine at a tenth of its hit points looked as new as at full. The damage file and the rules
// (studio/damage.js) say what is broken; this file makes it show, on the approved model and its own textures, with no
// second set of models to build, approve or download.
//
// What is in it:
//   createDamageLook(THREE, model, spec, options)   the damage on one machine: { set(state, how), hit(point, size),
//                    before(), after(dt), partAt(mesh, vertex), clean(), roll(angle),
//                    replay(), ride(riders), aboard(share), reseed(n), busy(), missing, dispose() }
//   islandsOf(position, index)                      a mesh's connected pieces, each vertex's piece number (pure)
//
// Edges: looks only. It gives the model its own copy of each material and skeleton and puts the originals back on
// dispose(); the model's shared geometry and textures are read, never changed. A part it cannot find on the model is
// listed in `missing` and left out. It draws nothing and starts no loop: the owner calls before(), poses the machine,
// then calls after(dt).
// Flow: createDamageLook() sorts every vertex into its part, gives each part without a bone one, and patches the
// materials; set() takes a state; after() eases the damage in, leans the body and moves the parts that are off.
// Works with: studio/damage.js, a game's own loader, studio/damage-bench.js, STUDIO-GUIDE.md
import { MOST_PARTS, STUFFS, offParts, restPose, fallAt, fallLength, tossAt, seeded } from './damage.js';

// The dents kept on one machine; the oldest gives way to a new one.
const MOST_HITS = 8;
// Seconds of shrinking away once a fallen part's time on the ground is over.
const SHRINK = 0.6;
// Splinters one blow or one break throws, the most in the air at once, and how long each lasts in seconds.
const CHIPS = 12, MOST_CHIPS = 48, CHIP_LIFE = 1.3;
// Seconds a small loose piece (a spoke, a plank) is in the air at most.
const TOSS = 1.6;
// The body's spring as it drops onto a lost corner: how fast, and how soon it stops rocking.
const LEAN_SPEED = 13, LEAN_CALM = 0.42;
// How fast new damage shows, as a share of what is left each second.
const EASE = 9;
// What each stuff does when it is hurt, by the word in its material's name: wood splits, metal dents, cloth tears.
const STUFF_WORDS = [[/iron|copper|steel|brass|bronze|metal|gold|tin/i, 1], [/canvas|cloth|leather|rope|hide|sail|flag|banner|pennant/i, 2], [/glow|fluid|glass|rune|ooze|slime|hole/i, 3]];
// How each kind of part is bent, as the shader knows it: 1 a disc that buckles, 2 a barrel that bursts, 3 a cover.
const BENDS = { wheel: 1, gear: 1, load: 2, cover: 3 };
// Kinds that carry the machine and must not spread apart much, or its axles would leave their wheels.
const STIFF = 0.35;

/** A bone or mesh name as every loader spells it: three.js drops the dots a GLB may hold. */
const plain = (name) => String(name || '').replace(/[.\s]/g, '');
/** The stuff number of a material (0 wood): what the damage file says of its mesh, else what its name says. */
const stuffOf = (material, said) => { if (said) return STUFFS.indexOf(said); const s = STUFF_WORDS.find(([re]) => re.test(material.name || '')); return s ? s[1] : 0; };

/**
 * A mesh's connected pieces: { of: each vertex's piece number, list: [{ lo, hi, first }] }. Vertices in one
 * place join.
 */
export function islandsOf(position, index) {
  const n = position.count, parent = new Uint32Array(n).map((_, i) => i), at = new Map();
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  for (let i = 0; i < n; i += 1) {
    const key = Math.round(position.getX(i) * 2e4) + ',' + Math.round(position.getY(i) * 2e4) + ',' + Math.round(position.getZ(i) * 2e4);
    if (at.has(key)) parent[find(i)] = find(at.get(key)); else at.set(key, i);
  }
  const corners = index ? index.count : n, corner = (i) => (index ? index.getX(i) : i);
  for (let i = 0; i + 2 < corners; i += 3) { const a = find(corner(i)); parent[find(corner(i + 1))] = a; parent[find(corner(i + 2))] = a; }
  const of = new Uint32Array(n), list = [], number = new Map();
  for (let i = 0; i < n; i += 1) {
    const root = find(i);
    if (!number.has(root)) { number.set(root, list.length); list.push({ lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], first: i }); }
    const k = of[i] = number.get(root), v = [position.getX(i), position.getY(i), position.getZ(i)];
    for (let c = 0; c < 3; c += 1) { list[k].lo[c] = Math.min(list[k].lo[c], v[c]); list[k].hi[c] = Math.max(list[k].hi[c], v[c]); }
  }
  return { of, list };
}

/** True when the middle of a piece lies in a pick box { mesh, lo, hi } of this mesh. */
function picked(pick, meshName, piece) {
  return plain(pick.mesh) === meshName && pick.lo.every((v, c) => { const mid = (piece.lo[c] + piece.hi[c]) / 2; return mid >= v && mid <= pick.hi[c]; });
}

/** Which part and which loose piece a connected piece belongs to: { part: number, loose: number or -1 }. */
function ownerOf(plan, meshName, piece, boneName) {
  const loose = plan.loose.findIndex((l) => picked(l.pick, meshName, piece));
  if (loose >= 0) return { part: plan.loose[loose].part, loose };
  // the last part listed that fits has it: what stands on another is listed below it, so the hopper may lie inside the
  // drum's box and the horn may hang on the skull's bone
  const part = plan.parts.findLastIndex((p) => p.take.some((k) => picked(k, meshName, piece)) || (p.bone && p.bone === boneName));
  return { part: part < 0 ? plan.body : part, loose: -1 };
}

// Sorted geometry, kept by the shared geometry it came from: every troop of a kind uses one copy.
const sorted = new WeakMap();
/**
 * A mesh's geometry with its damage attributes: the same buffers, plus each vertex's part, chance and direction, and
 * the bone of the part it belongs to. `found` notes which parts and loose pieces it holds.
 */
function sortGeometry(THREE, mesh, meshName, plan) {
  const from = mesh.geometry, known = sorted.get(from);
  if (known && known.key === plan.key) { known.users += 1; return known; }
  const pieces = islandsOf(from.attributes.position, from.index), n = from.attributes.position.count;
  const skin = from.attributes.skinIndex, weight = from.attributes.skinWeight, names = mesh.skeleton.bones.map((b) => plain(b.name));
  const found = { parts: new Set(), loose: new Map() };
  const info = pieces.list.map((piece, i) => {
    let bone = 0, most = -1;
    for (let c = 0; c < 4; c += 1) { const w = weight.getComponent(piece.first, c); if (w > most) { most = w; bone = skin.getComponent(piece.first, c); } }
    const own = ownerOf(plan, meshName, piece, names[bone]), size = piece.hi.map((v, c) => v - piece.lo[c]);
    const long = size.indexOf(Math.max(...size)), rnd = seeded(i * 31 + own.part * 977 + meshName.length * 131);
    found.parts.add(own.part);
    if (own.loose >= 0) found.loose.set(own.loose, { at: piece.lo.map((v, c) => (v + piece.hi[c]) / 2), size });
    const extra = own.loose >= 0 ? plan.loose[own.loose].bone : plan.parts[own.part].extra;
    return { ...own, extra: extra == null ? -1 : extra, long, seed: Math.floor(rnd() * 255), mid: piece.lo.map((v, c) => (v + piece.hi[c]) / 2), size };
  });
  const tag = new Uint8Array(n * 4), mid = new Float32Array(n * 3);
  const bones = new Uint16Array(n * 4), weights = new Float32Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    const p = info[pieces.of[i]];
    tag.set([p.part, p.seed, p.long, p.loose >= 0 ? 255 : 0], i * 4);
    mid.set(p.mid, i * 3);
    for (let c = 0; c < 4; c += 1) { bones[i * 4 + c] = p.extra < 0 ? skin.getComponent(i, c) : c ? 0 : p.extra + names.length; weights[i * 4 + c] = p.extra < 0 ? weight.getComponent(i, c) : c ? 0 : 1; }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(from.attributes)) if (name !== 'skinIndex' && name !== 'skinWeight') geometry.setAttribute(name, a);
  geometry.setIndex(from.index);
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  geometry.setAttribute('dmgTag', new THREE.BufferAttribute(tag, 4));
  geometry.setAttribute('dmgMid', new THREE.BufferAttribute(mid, 3));
  geometry.groups = from.groups; geometry.boundingBox = from.boundingBox; geometry.boundingSphere = from.boundingSphere;
  const out = { key: plan.key, geometry, found, info, of: pieces.of, users: 1 };
  sorted.set(from, out);
  return out;
}

// Shared by both shaders: a small noise, 0 to 1, that is the same on every device for the same place.
const NOISE = `
float dmgHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float dmgNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dmgHash(i), dmgHash(i + vec3(1,0,0)), f.x), mix(dmgHash(i + vec3(0,1,0)), dmgHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(dmgHash(i + vec3(0,0,1)), dmgHash(i + vec3(1,0,1)), f.x), mix(dmgHash(i + vec3(0,1,1)), dmgHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;
// The vertex shader's part: where a hurt vertex goes, worked out in the model's own metres before the bones move it.
const VERTEX = NOISE + `
attribute vec4 dmgTag;
attribute vec3 dmgMid;
uniform vec4 dmgPart[${MOST_PARTS}];
uniform vec4 dmgForm[${MOST_PARTS}];
uniform vec4 dmgHits[${MOST_HITS}];
uniform float dmgStuff;
varying vec3 vDmgAt;
varying vec4 vDmg;
vec3 dmgMove(vec3 p, vec4 part, vec4 form, float seed, vec3 grain) {
  float d = part.w, bend = floor(form.w), stiff = fract(form.w) * 2.0;
  vec3 q = p, arm = p - part.xyz;
  if (bend == 1.0) {
    vec3 ax = form.xyz / max(length(form.xyz), 0.0001); float r = length(form.xyz);
    vec3 u = normalize(abs(ax.y) < 0.9 ? cross(ax, vec3(0, 1, 0)) : cross(ax, vec3(1, 0, 0))), w = cross(ax, u);
    float x = dot(arm, u), y = dot(arm, w), rho = length(vec2(x, y)) / r, a = atan(y, x) + part.x * 7.0 + part.z * 5.0;
    q += ax * r * d * (0.13 * sin(2.0 * a) * rho * rho + 0.11 * x / r + 0.03 * sin(5.0 * a + 1.3) * rho * rho);
    float flat1 = smoothstep(0.55, 1.0, cos(a - 0.7)), flat2 = smoothstep(0.75, 1.0, cos(a + 2.1));
    q -= (u * x + w * y) * d * rho * (0.13 * flat1 + 0.07 * flat2);
  } else if (bend == 2.0) {
    vec3 ax = normalize(form.xyz); vec3 out2 = dmgMid - part.xyz; out2 -= ax * dot(out2, ax);
    // a drum bigger than a barrel opens no wider than one, or its boards would hang in the air
    q += out2 * min(1.0, 0.25 / length(form.xyz)) * d * d * (seed - 0.25) * 0.55;
    q -= (arm - ax * dot(arm, ax)) * d * 0.3 * smoothstep(0.45, 0.75, dmgNoise(p * 4.0 + part.xyz * 9.0));
  } else if (bend == 3.0) {
    float edge = dmgStuff == 2.0 ? 1.0 : 0.6;
    q.y -= edge * d * 0.24 * smoothstep(0.35, 0.8, dmgNoise(vec3(p.x * 2.2, 3.0, p.z * 2.2) + 4.0));
    q.y -= d * 0.14 * smoothstep(0.1, 1.1, arm.z) ;
  }
  if (dmgTag.w < 0.5 && bend != 3.0) {
    // each board works loose about its own middle: a small turn and a small shift, more for some than others
    float k = d * seed * seed * stiff; vec3 l = q - dmgMid;
    q += cross((vec3(seed, fract(seed * 7.3), fract(seed * 13.7)) - 0.5) * k * 0.34, l) + (vec3(fract(seed * 3.1), fract(seed * 5.7), fract(seed * 11.9)) - 0.5) * k * 0.05;
  }
  float soft = dmgStuff == 1.0 ? 0.026 : 0.014;
  q += (vec3(dmgNoise(p * 11.0), dmgNoise(p * 11.0 + 31.0), dmgNoise(p * 11.0 + 67.0)) - 0.5) * soft * d * 1.6;
  for (int i = 0; i < ${MOST_HITS}; i += 1) {
    vec4 h = dmgHits[i]; if (h.w <= 0.0) continue;
    float near = 1.0 - smoothstep(0.0, h.w, distance(p, h.xyz));
    q += normalize(vec3(0.0, 0.9, 0.0) - vec3(h.x, 0.0, h.z)) * near * near * h.w * 0.32;
  }
  return q;
}
`;
// Takes the place of the shader's first line for the normal: moves the vertex, and turns the normal to fit.
const VERTEX_MAIN = `
#include <beginnormal_vertex>
vec3 dmgPos = position;
vDmgAt = position;
{
  int id = int(dmgTag.x + 0.5); vec4 part = dmgPart[id], form = dmgForm[id]; float seed = dmgTag.y / 255.0;
  vec3 grain = dmgTag.z < 0.5 ? vec3(1, 0, 0) : dmgTag.z < 1.5 ? vec3(0, 1, 0) : vec3(0, 0, 1);
  vDmg = vec4(part.w, seed, dmgTag.z, 0.0);
  if (part.w > 0.004 || dmgHits[0].w > 0.0) {
    vec3 t = normalize(abs(objectNormal.y) < 0.9 ? cross(objectNormal, vec3(0, 1, 0)) : cross(objectNormal, vec3(1, 0, 0))), b = cross(objectNormal, t);
    dmgPos = dmgMove(position, part, form, seed, grain);
    vec3 n = cross(dmgMove(position + t * 0.004, part, form, seed, grain) - dmgPos, dmgMove(position + b * 0.004, part, form, seed, grain) - dmgPos);
    if (dot(n, n) > 0.0) objectNormal = normalize(n);
  }
}
`;
// The fragment shader's part: soot, cracks along the grain, pale split wood, bare metal, tears in cloth.
const FRAGMENT = NOISE + `
uniform vec4 dmgHits[${MOST_HITS}];
uniform float dmgStuff;
uniform float dmgDark;
varying vec3 vDmgAt;
varying vec4 vDmg;
`;
// After the colour: holes torn in cloth.
const FRAGMENT_TEAR = `
#include <map_fragment>
float dmgTear = dmgNoise(vDmgAt * vec3(5.0, 5.0, 3.5) + vDmg.y * 9.0) * 0.7 + dmgNoise(vDmgAt * 17.0) * 0.3;
float dmgHole = 1.02 - vDmg.x * 0.4;
if (dmgStuff == 2.0 && dmgTear > dmgHole) discard;
if (dmgStuff == 4.0 && vDmg.x > 0.35 + 0.6 * dmgTear) discard;
`;
// After the metalness: every other mark, on the colour, the roughness and the metalness.
const FRAGMENT_MARKS = `
#include <metalnessmap_fragment>
float dmgGlowLeft = 1.0;
{
  float d = vDmg.x, soot = 0.0, raw = 0.0; vec3 p = vDmgAt;
  for (int i = 0; i < ${MOST_HITS}; i += 1) {
    vec4 h = dmgHits[i]; if (h.w <= 0.0) continue;
    float near = 1.0 - smoothstep(h.w * 0.45, h.w * 1.6, distance(p, h.xyz) + (dmgNoise(p * 14.0) - 0.5) * h.w * 0.9);
    soot = max(soot, near); raw = max(raw, 1.0 - smoothstep(0.0, h.w * 0.75, distance(p, h.xyz) + (dmgNoise(p * 40.0) - 0.5) * h.w * 0.8));
  }
  if (d > 0.004 || soot > 0.0) {
    float big = dmgNoise(p * 3.1 + vDmg.y * 3.0), mid1 = dmgNoise(p * 9.0);
    soot = max(soot * (0.95 - 0.55 * raw), smoothstep(1.05 - d * 0.75, 1.3 - d * 0.6, big * 0.75 + mid1 * 0.45));
    if (dmgStuff < 0.5) {
      // wood: cracks run along the board, each with a pale split edge
      vec3 g = vDmg.z < 0.5 ? p.yzx : vDmg.z < 1.5 ? p.zxy : p.xyz;
      float line = abs(dmgNoise(vec3(g.xy * 34.0, g.z * 2.6) + vDmg.y * 40.0) - 0.5), wide = d * 0.05 * smoothstep(0.35, 0.7, mid1 + d * 0.35);
      float crack = 1.0 - smoothstep(wide * 0.55, wide + 0.006, line), lip = 1.0 - smoothstep(wide, wide * 2.4 + 0.012, line);
      float sliver = dmgNoise(vec3(g.xy * 42.0, g.z * 5.5) + vDmg.y * 17.0) * 0.6 + dmgNoise(vec3(g.xy * 120.0, g.z * 14.0)) * 0.25;
      float chip = max(raw, smoothstep(1.2 - d * 0.42, 1.34 - d * 0.42, mid1 * 0.62 + sliver));
      vec3 split = vec3(0.62, 0.43, 0.24) * (0.7 + 0.5 * dmgNoise(vec3(g.xy * 90.0, g.z * 9.0)));
      diffuseColor.rgb = mix(diffuseColor.rgb, split, clamp(max(chip, lip * 0.55 * step(0.02, wide)), 0.0, 1.0) * 0.85);
      diffuseColor.rgb *= 1.0 - crack * step(0.004, wide) * 0.88;
      roughnessFactor = mix(roughnessFactor, 0.95, d * 0.7);
    } else if (dmgStuff < 1.5) {
      // metal: paint and rust scraped to bright steel on the high places, dull everywhere else
      float scrape = max(raw, smoothstep(0.985 - d * 0.36, 1.03 - d * 0.36, dmgNoise(vec3(p.x * 70.0, p.y * 9.0, p.z * 70.0)) * 0.55 + mid1 * 0.6));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.55, 0.53), scrape * 0.85);
      roughnessFactor = mix(mix(roughnessFactor, 0.82, d * 0.6), 0.3, scrape); metalnessFactor = mix(metalnessFactor, 1.0, scrape);
    } else if (dmgStuff < 2.5) {
      // cloth: a burnt edge round each tear
      soot = max(soot, smoothstep(dmgHole - 0.14, dmgHole, dmgTear) * step(0.02, d));
    } else dmgGlowLeft = clamp(1.0 - max(d * 1.05, soot), 0.0, 1.0);
    soot = clamp(soot * dmgDark, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.1 + vec3(0.006, 0.005, 0.004), soot * 0.9);
    roughnessFactor = mix(roughnessFactor, 1.0, soot * 0.85); metalnessFactor *= 1.0 - soot * 0.7;
  }
}
`;

/** One machine's own copy of a material, with the damage drawn into it. */
function hurtMaterial(material, uniforms, said) {
  const mine = material.clone(), stuff = { value: stuffOf(material, said) }, before = material.onBeforeCompile;
  mine.name = material.name;
  mine.onBeforeCompile = (shader, renderer) => {
    if (before) before.call(mine, shader, renderer);
    Object.assign(shader.uniforms, uniforms, { dmgStuff: stuff });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + VERTEX)
      .replace('#include <beginnormal_vertex>', VERTEX_MAIN).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = dmgPos;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAGMENT)
      .replace('#include <map_fragment>', FRAGMENT_TEAR).replace('#include <metalnessmap_fragment>', FRAGMENT_MARKS)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= dmgGlowLeft;');
  };
  const key = material.customProgramCacheKey();
  mine.customProgramCacheKey = () => 'damage-1|' + key;
  return mine;
}

/** The plan both the sorting and the drawing follow: which parts need a bone of their own, and their numbers. */
function planOf(spec) {
  let extra = 0;
  const parts = spec.parts.map((p) => ({ bone: p.bone ? plain(p.bone) : '', take: p.take || [], extra: p.take ? extra++ : null }));
  const loose = spec.parts.flatMap((p, part) => (p.loose || []).map((pick) => ({ pick, part, bone: extra++ })));
  return { key: spec.piece + ':' + JSON.stringify([parts, loose]), parts, loose, extra, body: spec.parts.findIndex((p) => p.kind === 'body') };
}

/**
 * The damage on one machine. `model` holds its skinned meshes and their bones; call it before the machine's crew is
 * added, so their bodies stay out of it. Options: `seed` (which way things fall), `litter` seconds a fallen part lies
 * before it shrinks away (Infinity keeps it), `small` false on a phone (spokes and planks vanish instead of flying),
 * `riders` the crew's roots that lean with the body, `onOff(id, point)` when a part comes off.
 */
export function createDamageLook(THREE, model, spec, options = {}) {
  const { litter = Infinity, small = true, onOff = null } = options;
  let riders = options.riders || [], seed = options.seed || 1;
  const plan = planOf(spec), meshes = [];
  model.updateMatrixWorld(true);
  model.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  if (!meshes.length) throw new Error('a machine needs a skeleton to break apart, and this model has none');
  const bones = meshes[0].skeleton.bones, inverses = meshes[0].skeleton.boneInverses;
  if (meshes.some((m) => m.skeleton.bones.length !== bones.length || m.skeleton.bones.some((b, i) => b !== bones[i]))) throw new Error('this model\'s meshes do not share one skeleton');
  const uniforms = {
    dmgPart: { value: spec.parts.map((p) => new THREE.Vector4(...p.pivot, 0)) },
    dmgForm: { value: spec.parts.map((p) => {
      const axis = new THREE.Vector3(...(p.axis || [0, 0, 1])).normalize().multiplyScalar(p.r || 1);
      return new THREE.Vector4(axis.x, axis.y, axis.z, (BENDS[p.kind] || 0) + (p.kind === 'body' ? STIFF : 0.99) / 2);
    }) },
    dmgHits: { value: Array.from({ length: MOST_HITS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    dmgDark: { value: 1 },
  };
  while (uniforms.dmgPart.value.length < MOST_PARTS) { uniforms.dmgPart.value.push(new THREE.Vector4()); uniforms.dmgForm.value.push(new THREE.Vector4(0, 0, 1, 0)); }

  // ---- sort the geometry, find what is there, and give the parts without a bone their own ----
  const named = new Set(spec.parts.flatMap((p) => [...(p.take || []), ...(p.loose || [])].map((t) => plain(t.mesh))).concat(Object.keys(spec.stuff || {}).map(plain)));
  const skins = meshes.map((mesh) => {
    let name = plain(mesh.name), up = mesh;
    while (!named.has(name) && up.parent && up !== model) { up = up.parent; name = plain(up.name) || name; }
    return { mesh, name, was: { geometry: mesh.geometry, material: mesh.material, skeleton: mesh.skeleton }, sort: null };
  });
  const have = new Set(), looseAt = new Map();
  for (const s of skins) {
    s.sort = sortGeometry(THREE, s.mesh, s.name, plan);
    for (const p of s.sort.found.parts) have.add(p);
    for (const [k, found] of s.sort.found.loose) looseAt.set(k, found);
  }
  const boneNames = bones.map((b) => plain(b.name));
  const missing = spec.parts.filter((p, i) => (plan.parts[i].bone ? !boneNames.includes(plan.parts[i].bone) : !have.has(i))).map((p) => p.name)
    .concat(plan.loose.map((l, k) => (looseAt.has(k) ? '' : 'a loose piece of ' + spec.parts[l.part].name)).filter(Boolean));
  const rootBone = bones.find((b) => !b.parent || !b.parent.isBone) || bones[0];
  /** A bone's place at rest, in the model's own metres. */
  const restOf = (bone) => new THREE.Matrix4().copy(inverses[bones.indexOf(bone)]).invert();
  const extras = Array.from({ length: plan.extra }, () => null), extraInverse = [];
  /** A new bone at `at` (the model's metres at rest), carried by `parent`. */
  const addBone = (k, at, parent) => {
    const bone = new THREE.Bone(), place = new THREE.Matrix4().makeTranslation(...at);
    bone.name = 'damage' + k;
    new THREE.Matrix4().copy(bones.includes(parent) ? inverses[bones.indexOf(parent)] : extraInverse[extras.indexOf(parent)]).multiply(place).decompose(bone.position, bone.quaternion, bone.scale);
    parent.add(bone); extras[k] = bone; extraInverse[k] = place.clone().invert();
  };
  const carrier = new Map();   // part id -> the bone that carries what stands on it
  const pieces = spec.parts.map((p, i) => {
    if (plan.parts[i].extra != null) addBone(plan.parts[i].extra, p.pivot, carrier.get(p.on) || rootBone);
    const bone = plan.parts[i].extra != null ? extras[plan.parts[i].extra] : bones[boneNames.indexOf(plan.parts[i].bone)];
    if (bone) carrier.set(p.id, bone);
    // a part with no worked out fall drops by the simple rule: it comes to lie on its flat side, half its thickness up
    const simple = !(spec.falls && spec.falls[p.id]) && p.axis && p.half ? { flat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...p.axis).normalize(), new THREE.Vector3(0, 1, 0)), floor: p.half } : {};
    return { ...simple, id: p.id, p, i, bone: p.kind === 'body' ? null : bone || null, rest: bone ? (plan.parts[i].extra != null ? new THREE.Matrix4().makeTranslation(...p.pivot) : restOf(bone)) : null };
  });
  const bits = plan.loose.map((l, k) => {
    const { at, size } = looseAt.get(k) || { at: spec.parts[l.part].pivot, size: [0.1, 0.1, 0.1] };
    // it comes to lie on its broad side, turned some way round by its number
    const thin = Math.min(...size), flat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...[0, 1, 2].map((c) => (c === size.indexOf(thin) ? 1 : 0))), new THREE.Vector3(0, 1, 0));
    flat.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), seeded(seed + k)() * 6.28));
    addBone(l.bone, at, pieces[l.part].bone || rootBone);
    return { id: 'loose' + k, k, at: l.pick.at, part: l.part, pivot: at, flat, floor: thin / 2, bone: extras[l.bone], rest: new THREE.Matrix4().makeTranslation(...at) };
  });
  /** How many bones a bone hangs below. */
  const depthOf = (bone) => { let n = 0; for (let o = bone; o; o = o.parent) n += 1; return n; };
  // every piece that can fall, each after whatever its bone hangs from
  const carried = pieces.concat(bits).filter((x) => x.bone).sort((x, y) => depthOf(x.bone) - depthOf(y.bone));
  const skeleton = new THREE.Skeleton(bones.concat(extras), inverses.concat(extraInverse)), mine = new Map();
  for (const s of skins) {
    const said = (Object.entries(spec.stuff || {}).find(([mesh]) => plain(mesh) === s.name) || [])[1];
    const own = (m) => { if (!mine.has(m)) mine.set(m, hurtMaterial(m, uniforms, said)); return mine.get(m); };
    s.mesh.geometry = s.sort.geometry;
    s.mesh.material = Array.isArray(s.mesh.material) ? s.mesh.material.map(own) : own(s.mesh.material);
    s.mesh.bind(skeleton, s.mesh.bindMatrix);
  }

  // ---- the state: what is off, how the body leans, what must be put back before the next pose ----
  let health = Object.fromEntries(spec.parts.map((p) => [p.id, 1]));
  const falling = new Map(), touched = new Map(), hits = [];
  const lean = { up: new THREE.Vector3(0, 1, 0), y: 0, vUp: new THREE.Vector3(), vy: 0, to: new THREE.Vector3(0, 1, 0), toY: 0, share: 1 };
  const M = new THREE.Matrix4(), N = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
  const upright = new THREE.Vector3(0, 1, 0);
  /** Note a bone's own pose once, so before() can put it back. */
  const touch = (o) => { if (!touched.has(o)) touched.set(o, { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }); };
  /** Stand an object at a place given in the model's own metres. */
  const place = (o, inModel) => {
    touch(o);
    N.copy(o.parent.matrixWorld).invert().multiply(model.matrixWorld).multiply(inModel).decompose(o.position, o.quaternion, o.scale);
    o.updateMatrixWorld(true);
  };
  /** Where an object stands now, in the model's own metres. */
  const placeOf = (o) => new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(o.matrixWorld);

  /** How hurt a part looks, 0 to 1: one that came down with what it stood on is as broken as that. */
  const hurtOf = (piece) => (falling.has(piece.id) ? 1 : 1 - health[piece.id]);

  /** Start a part or a loose piece on its way down. `t` past 0 has it already lying there. */
  function letGo(piece, t = 0) {
    if (!piece.bone || falling.has(piece.id)) return;
    piece.bone.updateWorldMatrix(true, false);
    const now = placeOf(piece.bone).multiply(new THREE.Matrix4().copy(piece.rest).invert());   // how far it has moved since rest
    const turn = new THREE.Quaternion(), was = new THREE.Vector3(...(piece.p ? piece.p.pivot : piece.pivot)).applyMatrix4(now);
    now.decompose(V, turn, new THREE.Vector3());
    const list = piece.p && spec.falls && spec.falls[piece.id], fall = list && list.length ? list[Math.floor(seeded(seed + piece.i * 13)() * list.length)] : null;
    falling.set(piece.id, { piece, t, fall, turn, was, anchor: model.matrixWorld.clone(), long: fall ? fallLength(fall) : TOSS });
    if (t === 0) splinter(was.toArray());
    if (onOff && t === 0) onOff(piece.p ? piece.id : null, was.clone().applyMatrix4(model.matrixWorld));
  }

  /** Move one fallen piece to where it is now, in the world where it fell, however the machine has moved since. */
  function drawFall(f) {
    const at = f.fall ? fallAt(f.fall, f.t) : tossAt(seed * 100 + (f.piece.k || f.piece.i || 0), f.was.toArray(), f.t, f.piece.floor);
    const pivot = f.piece.p ? f.piece.p.pivot : f.piece.pivot, body = new THREE.Vector3(...at.p);
    if (f.fall) {
      // it starts where it really was (the body may lean already), and is on the baked path a quarter second on
      const start = fallAt(f.fall, 0).p, k = Math.max(0, 1 - f.t / 0.25);
      body.add(new THREE.Vector3(f.was.x - start[0], f.was.y - start[1], f.was.z - start[2]).multiplyScalar(k));
    }
    const over = f.t - Math.max(f.long, litter), size = over > 0 ? Math.max(1e-4, 1 - over / SHRINK) : 1;
    Q.set(...at.q).multiply(f.turn);
    if (f.piece.flat) Q.slerp(f.piece.flat, at.down * at.down);
    M.compose(body, Q, V.set(size, size, size)).multiply(N.makeTranslation(-pivot[0], -pivot[1], -pivot[2])).multiply(f.piece.rest);
    // from the world it fell in to the model's metres now
    M.premultiply(f.anchor).premultiply(N.copy(model.matrixWorld).invert());
    place(f.piece.bone, M);
  }

  // ---- splinters: one small box drawn many times, made the first time something breaks ----
  const chips = []; let chipMesh = null;
  /** Throw a handful of splinters from a place in the model's metres. */
  function splinter(at) {
    if (!small) return;
    if (!chipMesh) {
      chipMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.014, 0.1), new THREE.MeshStandardMaterial(spec.splinters === 'metal' ? { color: 0x5c5d60, roughness: 0.5, metalness: 0.8 } : { color: 0x8a6038, roughness: 0.95 }), MOST_CHIPS);
      chipMesh.name = 'damage splinters'; chipMesh.frustumCulled = false; chipMesh.castShadow = true; chipMesh.raycast = () => {};
      model.add(chipMesh);
    }
    for (let i = 0; i < CHIPS; i += 1) chips.push({ at, t: 0, n: seed * 31 + (thrown += 1), size: 0.5 + (i % 4) * 0.35 });
    chips.splice(0, Math.max(0, chips.length - MOST_CHIPS));
  }
  let thrown = 0;
  /** Move the splinters on and draw them. */
  function drawChips(dt) {
    if (!chipMesh) return;
    for (const c of chips) c.t += dt;
    while (chips.length && chips[0].t > CHIP_LIFE) chips.shift();
    chips.forEach((c, i) => {
      const at = tossAt(c.n, c.at, c.t, 0.01), size = c.size * Math.min(1, (CHIP_LIFE - c.t) / 0.3);
      chipMesh.setMatrixAt(i, M.compose(V.set(...at.p), Q.set(...at.q), new THREE.Vector3(size, size, size)));
    });
    chipMesh.count = chips.length; chipMesh.visible = chips.length > 0; chipMesh.instanceMatrix.needsUpdate = true;
  }

  // The time a piece is given to hide it at once: a phone's small pieces, and parts long gone when a machine first
  // shows.
  const GONE = 1e6;

  return {
    /** Parts the damage file names that this model does not hold. */
    missing,
    /** The crew who lean with the body, once they are aboard. */
    ride(list) { riders = list; },
    /** Fall another way: a game gives each troop its own number once it knows it. */
    reseed(n) { seed = n; },
    /** How much of the lean the riders take: 1 aboard, 0 once they have jumped off. */
    aboard(share) { lean.share = Math.max(0, Math.min(1, share)); },
    /** Show this part health. `how.instant` puts it there at once: `how.lying` leaves broken parts on the ground. */
    set(state, how = {}) {
      health = { ...health, ...state };
      const off = offParts(spec, health);
      const t = how.instant ? (how.lying ? 999 : GONE) : 0;
      for (const piece of pieces) {
        if (!piece.bone) continue;
        if (off.includes(piece.id)) letGo(piece, t); else falling.delete(piece.id);
      }
      for (const bit of bits) {
        if (health[spec.parts[bit.part].id] <= bit.at) letGo(bit, small ? t : GONE); else falling.delete(bit.id);
      }
      const rest = restPose(spec, off);
      lean.to.set(...rest.up); lean.toY = rest.y;
      if (!how.instant) return;
      lean.up.copy(lean.to); lean.y = lean.toY; lean.vUp.set(0, 0, 0); lean.vy = 0;
      for (const piece of pieces) uniforms.dmgPart.value[piece.i].w = hurtOf(piece);
    },
    /** A blow's mark at a place in the model's own metres at rest: a dent, soot and bare metal round it. */
    hit(point, size = 0.18) {
      splinter([...point]);
      hits.push([...point, size]); if (hits.length > MOST_HITS) hits.shift();
      uniforms.dmgHits.value.forEach((v, i) => v.set(...(hits[i] || [0, 0, 0, 0])));
    },
    /** Take every blow's mark away. */
    clean() { hits.length = 0; uniforms.dmgHits.value.forEach((v) => v.set(0, 0, 0, 0)); },
    /** Put back every bone this file moved: call it before the machine is posed. */
    before() {
      for (const [o, w] of touched) { o.position.copy(w.p); o.quaternion.copy(w.q); o.scale.copy(w.s); }
      touched.clear();
    },
    /**
     * Turn every wheel and gear still on by `angle` (of the first wheel), as rolling does: between before() and
     * after().
     */
    roll(angle) {
      const first = pieces.find((x) => x.p.kind === 'wheel');
      for (const x of pieces) {
        if (!x.bone || falling.has(x.id) || !first || !['wheel', 'gear'].includes(x.p.kind)) continue;
        touch(x.bone);
        // the axis is the model's; the turn is made in the parent's frame
        N.copy(x.bone.parent.matrixWorld).invert().multiply(model.matrixWorld);
        x.bone.quaternion.premultiply(Q.setFromAxisAngle(V.set(...x.p.axis).transformDirection(N), angle * first.p.r / x.p.r));
      }
    },
    /** Move time on and draw the damage: call it once the machine is posed. */
    after(dt = 0) {
      model.updateWorldMatrix(true, true);
      const ease = 1 - Math.exp(-EASE * dt);
      for (const piece of pieces) { const u = uniforms.dmgPart.value[piece.i]; u.w += (hurtOf(piece) - u.w) * ease; }
      for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120), k = LEAN_SPEED * LEAN_SPEED, c = 2 * LEAN_CALM * LEAN_SPEED;
        lean.vUp.addScaledVector(V.copy(lean.to).sub(lean.up).multiplyScalar(k).addScaledVector(lean.vUp, -c), h); lean.up.addScaledVector(lean.vUp, h);
        lean.vy += ((lean.toY - lean.y) * k - lean.vy * c) * h; lean.y += lean.vy * h;
      }
      const tilt = new THREE.Quaternion().setFromUnitVectors(V.copy(lean.up).normalize(), upright);
      if (Math.abs(lean.y) > 1e-5 || tilt.w < 0.9999999) {
        const L = new THREE.Matrix4().compose(V.set(0, lean.y, 0), tilt, ONE);
        place(rootBone, placeOf(rootBone).premultiply(L));
        if (lean.share > 0) {
          const part = new THREE.Matrix4().compose(V.set(0, lean.y * lean.share, 0), new THREE.Quaternion().slerp(tilt, lean.share), ONE);
          for (const r of riders) place(r, placeOf(r).premultiply(part));
        }
      }
      // what carries another is moved first: a spoke hangs from its wheel, which would take it along if it moved later
      for (const piece of carried) { const f = falling.get(piece.id); if (f) { f.t += dt; drawFall(f); } }
      drawChips(dt);
    },
    /** The part and the bare place a picked triangle belongs to: a mesh of this model and one of its vertices. */
    partAt(mesh, vertex) {
      const s = skins.find((x) => x.mesh === mesh); if (!s) return null;
      return { id: spec.parts[s.sort.info[s.sort.of[vertex]].part].id, point: new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, vertex).toArray() };
    },
    /** Let every fallen piece fall again from the start; the body drops again with it. */
    replay() {
      for (const f of falling.values()) f.t = 0;
      lean.up.set(0, 1, 0); lean.y = 0; lean.vUp.set(0, 0, 0); lean.vy = 0;
    },
    /** True while anything still moves. */
    busy() {
      return chips.length > 0 || [...falling.values()].some((f) => f.t < Math.max(f.long, litter === Infinity ? 0 : litter) + (litter === Infinity ? 0 : SHRINK))
        || lean.up.distanceTo(lean.to) + Math.abs(lean.y - lean.toY) + lean.vUp.length() + Math.abs(lean.vy) > 2e-3
        || pieces.some((p) => Math.abs(hurtOf(p) - uniforms.dmgPart.value[p.i].w) > 2e-3);
    },
    /** Give the model back its own geometry, materials and bones. */
    dispose() {
      this.before(); falling.clear();
      if (chipMesh) { model.remove(chipMesh); chipMesh.geometry.dispose(); chipMesh.material.dispose(); chipMesh.dispose(); }
      for (const s of skins) {
        // the last machine of a kind frees the buffers; three.js sends them again if one is drawn later
        s.sort.users -= 1; if (!s.sort.users) { s.sort.geometry.dispose(); s.was.geometry.dispose(); }
        s.mesh.geometry = s.was.geometry; s.mesh.material = s.was.material; s.mesh.bind(s.was.skeleton, s.mesh.bindMatrix);
      }
      for (const b of extras) if (b.parent) b.parent.remove(b);
      skeleton.dispose(); for (const m of mine.values()) m.dispose();
    },
  };
}
