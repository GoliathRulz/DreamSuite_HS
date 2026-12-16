// sam3d.js - SAMANTHA IN VR: her 3D model, standing beside the logic map in the headset. Normal screens keep her art.
//
//   const her = await samantha({ renderer, reduced })
//   her.group          add it to the scene; her feet are at its origin and she faces +Z
//   her.hit            an unseen box round her, for a pointer to find
//   her.play(name)     one of her moves (wave, present, tip, careful, book, confident, kiss), then back to standing
//   her.update(sec)    every frame: her move, her blink and her mouth
//   her.dispose()      frees the GPU
//
// Her mouth follows her own recorded voice: avatar.js hears the sound and names one of five mouths, the same one her
//   2D portrait shows, and it is eased onto her 3D lips here. While she talks she changes pose now and then. Reduced
//   motion keeps her standing still; her lips still follow her voice. Her gold is real metal, so she brings a small
//   studio of her own to reflect; only her materials use it.
// Flow: space.js loads this file when a headset session starts, adds her group and calls update each frame; the shape
//   comes from ui/sam3d/ (written by tools/sam3d-pack.mjs), as a script and pictures of the app's own, never a fetch.
// Works with: ui/space.js, ui/avatar.js (SamAvatar.mouth), ui/sam3d/, ui/vendor/three/.
import * as THREE from './vendor/three/three.module.js';
import { META, BIN } from './sam3d/model.js';

const TALL = 1.68; // her height in metres, read from her art (art/samantha/README.md)
const MADE = 1.91; // her height in the model file, boots to hair
const FADE = 0.35; // seconds to ease from one move to the next
const NO_POINTS = THREE.ShaderChunk.lights_fragment_begin.replaceAll('NUM_POINT_LIGHTS', '0'); // the sun left out
const QUICK = 14; // how fast her lips reach a new mouth (per second)
// Each mouth avatar.js can name, as the model's own mouth shapes and how much of each.
const MOUTHS = {
  rest: {},
  ee: { viseme_E: 0.75 },
  ah: { viseme_aa: 0.55 },
  wide: { viseme_aa: 0.9 },
  oo: { viseme_U: 0.5, kiss: 0.5 },
};
// The moves she turns through while she talks. Not tip: there the hand on her hip sinks into her coat.
const TALKING = ['present', 'confident', 'book'];

// Turns the pack's base64 numbers back into bytes.
function bytes() {
  const s = atob(BIN);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

// Makes the small studio her gold reflects: a soft room with bright panels, kept as one reflection picture.
function studio(renderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x8f8c9c);
  const panels = [
    [0, 3, 0, 3, 3, 6],
    [-3, 1.5, 1, 1.5, 2, 4],
    [3, 1.5, 1, 1.5, 2, 4],
    [0, 1.5, 3.5, 2, 1, 3],
  ];
  for (const [x, y, z, w, h, k] of panels) {
    const p = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }),
    );
    p.position.set(x, y, z);
    p.lookAt(0, 1.2, 0);
    room.add(p);
  }
  const maker = new THREE.PMREMGenerator(renderer);
  const target = maker.fromScene(room, 0.04);
  maker.dispose();
  room.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  return target;
}

// Builds her from the pack: bones, skin, mouth shapes and moves, with her textures loaded.
export async function samantha({ renderer, reduced = false }) {
  const meta = JSON.parse(META);
  const raw = bytes();
  const get = (Type, [at, n]) => new Type(raw, at, n);
  const env = studio(renderer);

  // her materials, with every picture loaded before she is shown
  const loader = new THREE.TextureLoader();
  const finest = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const mats = await Promise.all(
    meta.mats.map(async (m) => {
      const map = m.map ? await loader.loadAsync('sam3d/' + m.map) : null;
      if (map) {
        map.flipY = false;
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = finest;
      }
      const out = new THREE.MeshStandardMaterial({
        map,
        roughness: m.rough,
        metalness: m.metal,
        side: THREE.DoubleSide,
        envMap: env.texture,
        envMapIntensity: 0.6,
      });
      // The map's little sun is made to light planets; this close it would burn her out, so her materials skip it.
      out.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', NO_POINTS);
      };
      if (m.color) {
        out.color.setRGB(m.color[0], m.color[1], m.color[2]);
        out.opacity = m.color[3];
      }
      if (m.glow) out.emissive.setRGB(...m.glow);
      if (m.glow && m.glowMap) out.emissiveMap = map;
      out.transparent = m.blend;
      out.depthWrite = !m.blend;
      return out;
    }),
  );

  // her bones
  const body = new THREE.Group();
  const bones = meta.nodes.map((n) => {
    const b = n.mesh ? null : new THREE.Bone();
    if (!b) return null;
    b.name = n.name;
    if (n.t) b.position.fromArray(n.t);
    if (n.r) b.quaternion.fromArray(n.r);
    return b;
  });
  meta.nodes.forEach((n, i) => {
    if (bones[i]) (bones[n.up] || body).add(bones[i]);
  });
  const binds = get(Float32Array, meta.binds);
  const skeleton = new THREE.Skeleton(
    meta.joints.map((j) => bones[j]),
    meta.joints.map((_, i) => new THREE.Matrix4().fromArray(binds, i * 16)),
  );

  // her skin, hair and clothes
  const shaped = [];
  for (const m of meta.meshes) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(get(Float32Array, m.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(get(Int16Array, m.nor), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(get(Uint16Array, m.uv), 2, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(get(Uint8Array, m.joints), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(get(Uint16Array, m.weights), 4, true));
    g.setIndex(new THREE.BufferAttribute(get(Uint16Array, m.index), 1));
    if (m.shapes.length) {
      const full = (at, from) => {
        const a = new Float32Array(m.pos[1]);
        at.forEach((v, i) => a.set(from.subarray(i * 3, i * 3 + 3), v * 3));
        return new THREE.BufferAttribute(a, 3);
      };
      g.morphTargetsRelative = true;
      g.morphAttributes.position = m.shapes.map((s) => full(get(Uint16Array, s.at), get(Float32Array, s.d)));
      if (m.shapes.every((s) => s.n))
        g.morphAttributes.normal = m.shapes.map((s) => full(get(Uint16Array, s.at), get(Float32Array, s.n)));
    }
    const mesh = new THREE.SkinnedMesh(g, mats[m.mat]);
    mesh.name = m.name;
    mesh.frustumCulled = false; // her moves carry her outside the box of her resting shape
    mesh.bind(skeleton, new THREE.Matrix4());
    body.add(mesh);
    if (m.shapes.length) shaped.push({ mesh, names: m.shapes.map((s) => s.name) });
  }
  const face = shaped.find((s) => s.mesh.name === 'body');
  // The moves write her face here, and each frame mixes it with her voice before it reaches her skin.
  const acted = new THREE.Object3D();
  acted.name = 'acted-face';
  acted.morphTargetInfluences = face.names.map(() => 0);
  body.add(acted);

  // her moves
  const mixer = new THREE.AnimationMixer(body);
  const actions = new Map();
  for (const c of meta.clips) {
    const tracks = c.turns.map((t) => {
      const q = Float32Array.from(get(Int16Array, t.q), (x) => x / 32767);
      return new THREE.QuaternionKeyframeTrack(
        bones[t.node].uuid + '.quaternion',
        Array.from(get(Float32Array, t.t)),
        Array.from(q),
      );
    });
    if (c.weights) {
      const all = get(Float32Array, c.weights.w);
      const keys = get(Float32Array, c.weights.t);
      const wide = all.length / keys.length;
      const from = meta.meshes.find((m) => m.name === 'body').shapes.map((s) => s.from);
      const w = [];
      for (let k = 0; k < keys.length; k++) for (const f of from) w.push(all[k * wide + f]);
      tracks.push(new THREE.NumberKeyframeTrack(acted.uuid + '.morphTargetInfluences', Array.from(keys), w));
    }
    const a = mixer.clipAction(new THREE.AnimationClip(c.name, c.end, tracks));
    if (c.name !== 'idle') {
      a.setLoop(THREE.LoopOnce);
      a.clampWhenFinished = true;
    }
    actions.set(c.name, a);
  }
  let now = actions.get('idle');
  now.play();
  mixer.update(0);

  // Eases from the move she is in to the next one.
  function play(name) {
    const next = actions.get(name);
    if (!next || next === now || (reduced && name !== 'idle')) return;
    next.reset().setEffectiveWeight(1).play();
    now.crossFadeTo(next, FADE, false);
    now = next;
  }
  mixer.addEventListener('finished', (e) => {
    if (e.action === now) play('idle');
  });

  // a soft disc of light under her feet, so she stands on something in space
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 48),
    new THREE.MeshBasicMaterial({ color: 0x8f7bff, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.002;
  const hit = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, TALL + 0.05, 0.6),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hit.position.y = TALL / 2;
  body.scale.setScalar(TALL / MADE);
  const group = new THREE.Group();
  group.name = 'samantha';
  group.add(body, disc, hit);

  const lips = {}; // how much of each mouth shape she shows now
  let turn = 0;
  // One frame: her move, then the mouth her voice asks for, eased on top of it.
  function update(sec) {
    const dt = Math.min(0.1, Math.max(0, sec));
    if (!reduced) mixer.update(dt);
    const heard = (window.SamAvatar && window.SamAvatar.mouth && window.SamAvatar.mouth()) || null;
    const want = MOUTHS[heard] || MOUTHS.rest;
    const step = 1 - Math.exp(-QUICK * dt);
    for (const s of face.names) {
      if (!s.startsWith('viseme_') && s !== 'kiss') continue;
      lips[s] = (lips[s] || 0) + ((want[s] || 0) - (lips[s] || 0)) * step;
    }
    if (heard && now === actions.get('idle')) play(TALKING[turn++ % TALKING.length]);
    for (const { mesh, names } of shaped)
      names.forEach((n, i) => {
        const k = face.names.indexOf(n);
        const own = k < 0 ? 0 : acted.morphTargetInfluences[k];
        // talking takes the smile and pucker out of the way of the words
        const calm = heard && (n === 'smile' || n === 'kiss') ? 0.4 : 1;
        mesh.morphTargetInfluences[i] = Math.max(own * calm, lips[n] || 0);
      });
  }

  return {
    group,
    hit,
    moves: [...actions.keys()],
    play,
    update,
    dispose() {
      mixer.stopAllAction();
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      for (const m of mats) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
      disc.material.dispose();
      hit.material.dispose();
      skeleton.dispose();
      env.dispose();
    },
  };
}
