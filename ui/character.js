// character.js - Builds an animated presenter from a bundled model and local voice.
//   A pack needs a mesh named body that holds the face shapes, and a move named idle. One that names a personality
//   also shifts its weight, turns its head and uses its hands by itself while it stands and talks.
// Flow: create a character, attach its group, update it each frame and dispose it on exit.
// Works with: ui/sam3d.js (Samantha), tools/sam3d-pack.mjs (writes the pack), ui/vendor/three/,
//   ui/vendor/talk/ (the personalities and how a body moves).
import * as THREE from './vendor/three/three.module.js';
import { talkOn } from './vendor/talk/talk-moves.js';
import { PERSONALITIES } from './vendor/talk/talk-people.js';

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
// The same shape under the face standard's names (Apple ARKit), for a model that has those instead.
const TWINS = {
  smile: ['mouthSmileLeft', 'mouthSmileRight'],
  blink: ['eyeBlinkLeft', 'eyeBlinkRight'],
  kiss: ['mouthPucker'],
};
const MOUTH_SHAPE = /^(smile$|kiss$|mouth|jaw|cheekPuff|tongue)/; // expressions that would fight the words
const SPOKEN = { I: 'ih', O: 'oh', U: 'ou' }; // Meta's last three speech sounds, as some tools spell them
const READ_LEAST = 1.5; // the shortest time a caption stays up (seconds)
const READ_WORD = 0.35; // reading time for each word of a caption (seconds)
// Closest available speech shapes on a reduced rig, in preference order.
const NEAREST = {
  PP: ['kiss'],
  FF: ['E'],
  TH: ['FF', 'E'],
  DD: ['E'],
  kk: ['aa'],
  CH: ['U', 'kiss'],
  SS: ['E'],
  nn: ['E'],
  RR: ['U'],
  aa: ['E'],
  E: ['aa'],
  ih: ['I', 'E'],
  oh: ['O', 'U', 'kiss'],
  ou: ['U', 'kiss'],
};

// Finds the model's own shapes for a label: the label itself, or its twins under the face standard's names.
function shapesFor(names, label) {
  if (names.includes(label)) return [label];
  return Object.hasOwn(TWINS, label) ? TWINS[label].filter((n) => names.includes(n)) : [];
}

// Says how much of each mouth shape to show for a timed speech sound, or for one of the five loudness mouths.
export function mouthWeights(names, heard) {
  const give = (label, amount) => shapesFor(names, label).map((n) => [n, amount]);
  if (Object.hasOwn(MOUTHS, heard))
    return Object.fromEntries(Object.entries(MOUTHS[heard]).flatMap(([label, amount]) => give(label, amount)));
  const named = String(heard).replace(/^viseme_/, '');
  const sound = Object.hasOwn(SPOKEN, named) ? SPOKEN[named] : named;
  if (!Object.hasOwn(NEAREST, sound)) return {};
  for (const key of [sound, ...NEAREST[sound]]) {
    const found = give(key === 'kiss' ? key : 'viseme_' + key, 1);
    if (found.length) return Object.fromEntries(found);
  }
  return {};
}

// Turns the pack's base64 numbers back into bytes.
function bytes(BIN) {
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

// Stops on a pack this file cannot draw. Packs are the app's own files; no address or path comes from the user.
function checkPack({ folder, height, sourceHeight, personality }, meta) {
  const picture = (m) => !m.map || /^[a-zA-Z0-9_-]+\.png$/.test(m.map);
  if (typeof folder !== 'string' || !/^[a-z][a-z0-9-]*$/.test(folder) || !meta.mats.every(picture))
    throw new Error('Invalid bundled texture');
  if (![height, sourceHeight].every((v) => Number.isFinite(v) && v > 0)) throw new Error('Invalid model height');
  if (!meta.meshes.some((m) => m.name === 'body' && m.shapes.length)) throw new Error('The model has no face shapes');
  if (!meta.clips.some((c) => c.name === 'idle')) throw new Error('The model has no idle move');
  if (personality && !Object.hasOwn(PERSONALITIES, personality)) throw new Error('No such personality');
}

// Builds a character from a bundled pack: bones, skin, face, moves, voice and captions, with its pictures loaded.
export async function character({ renderer, pack, voice, caption = () => {}, reduced = false }) {
  const {
    META,
    BIN,
    name: characterName,
    folder,
    height,
    sourceHeight,
    talking = [],
    outfits = {},
    personality,
  } = pack;
  const meta = JSON.parse(META);
  checkPack(pack, meta);
  const raw = bytes(BIN);
  const get = (Type, [at, n]) => new Type(raw, at, n);
  const env = studio(renderer);

  // her materials, with every picture loaded before she is shown; one that fails frees the rest
  const loader = new THREE.TextureLoader();
  const finest = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const loads = await Promise.allSettled(meta.mats.map((m) => (m.map ? loader.loadAsync(folder + '/' + m.map) : null)));
  const failed = loads.find((l) => l.status === 'rejected');
  if (failed) {
    for (const l of loads) l.value?.dispose();
    env.dispose();
    throw new Error('A picture of the model did not load', { cause: failed.reason });
  }
  const mats = meta.mats.map((m, i) => {
    const map = loads[i].value;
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
  });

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
  const names = [...new Set(shaped.flatMap((s) => s.names))]; // eyes, teeth and tongue may hold shapes the skin lacks
  const spoken = names.filter((n) => n.startsWith('viseme_')).concat(shapesFor(names, 'kiss'));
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
  let disposed = false;
  let now = actions.get('idle');
  now.play();
  mixer.update(0);

  // Eases from the move she is in to the next one.
  function play(name) {
    const next = actions.get(name);
    if (disposed || !next || next === now || (reduced && name !== 'idle')) return;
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
    new THREE.BoxGeometry(0.75, height + 0.05, 0.6),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hit.position.y = height / 2;
  body.scale.setScalar(height / sourceHeight);
  const group = new THREE.Group();
  group.name = characterName;
  group.add(body, disc, hit);

  const lips = {}; // how much of each mouth shape she shows now
  let turn = 0;

  let speaking = false;
  let generation = 0;
  let captioned = false;
  let reading = 0; // seconds the caption still needs to be read
  const expression = new Map(); // how much of each expression is asked for
  const felt = {}; // how much of each she shows now
  const clothes = new Set(Object.values(outfits).flat());
  const parts = body.children.filter((o) => clothes.has(o.name));
  const gestures = talking.filter((move) => actions.has(move) && move !== 'idle');
  // Takes the caption down, once.
  function clearCaption() {
    if (!captioned) return;
    captioned = false;
    reading = 0;
    caption('');
  }
  // Ends the line and its caption. Only speech this instance started is stopped, never the app's other narration.
  function endLine() {
    if (speaking) {
      speaking = false;
      voice?.stop?.();
    }
    clearCaption();
  }
  // Stops speech, caption and move at once.
  function stop() {
    endLine();
    play('idle');
  }
  // Speaks a line in place of the last one. Its caption stays until the voice ends and there was time to read it, so a
  // muted or unrecorded line can still be read.
  function say(text) {
    if (disposed || typeof text !== 'string' || !text.trim()) return;
    endLine();
    speaking = true;
    captioned = true;
    reading = Math.max(READ_LEAST, text.trim().split(/\s+/).length * READ_WORD);
    caption(text);
    const id = ++generation;
    const done = () => {
      if (speaking && generation === id) {
        speaking = false;
        if (reading <= 0) clearCaption();
      }
    };
    if (voice?.speak) voice.speak(text, done);
    else done();
  }
  // Select an outfit from the pack without hiding the underlying body.
  function wear(label) {
    if (disposed || !Object.hasOwn(outfits, label)) return false;
    for (const part of parts) part.visible = outfits[label].includes(part.name);
    return true;
  }
  // The rig owns its speech shapes. Expressions may use other named targets.
  function feel(label, amount) {
    const found = shapesFor(names, label);
    if (disposed || !found.length || label.startsWith('viseme_') || !Number.isFinite(amount)) return false;
    for (const n of found) expression.set(n, Math.max(0, Math.min(1, amount)));
    return true;
  }
  // her living body, over the move underneath; a model without a person's bones keeps to its moves
  group.updateMatrixWorld(true);
  const living = personality ? talkOn(THREE, body, { personality, reduced }) : null;
  const posed = bones.filter(Boolean).map((b) => ({ b, p: b.position.clone(), q: b.quaternion.clone() }));
  let share = 1; // how much of the body is hers to move, the rest being the named move's
  // Advances the named move, then lays the living movement over it. The mixer writes a bone only when its move changes
  // it, so each bone first goes back to where the mixer left it.
  function moveBody(dt, heard) {
    for (const { b, p, q } of living ? posed : []) {
      b.position.copy(p);
      b.quaternion.copy(q);
    }
    if (!reduced) mixer.update(dt);
    if (!living) return;
    for (const { b, p, q } of posed) {
      p.copy(b.position);
      q.copy(b.quaternion);
    }
    const free = now === actions.get('idle') ? 1 : 0;
    share += Math.max(-dt / FADE, Math.min(dt / FADE, free - share));
    living.weight(share);
    living.update(dt, { speaking: !!heard, level: voice?.level?.() ?? (heard ? 0.5 : 0) });
  }
  // Turn the presenter on the floor towards a point in world coordinates.
  function lookAt(point) {
    if (disposed || reduced || !point) return;
    const here = group.getWorldPosition(new THREE.Vector3());
    if (Number.isFinite(point.x) && Number.isFinite(point.z) && (here.x !== point.x || here.z !== point.z))
      group.lookAt(point.x, here.y, point.z);
  }
  // One frame: her move, then the mouth her voice asks for, eased on top of it.
  function update(sec) {
    if (disposed) return;
    const dt = Math.min(0.1, Math.max(0, sec));
    const heard = voice?.cue?.() ?? voice?.mouth?.() ?? null;
    moveBody(dt, heard);
    const want = mouthWeights(names, heard);
    const step = 1 - Math.exp(-QUICK * dt);
    for (const s of spoken) lips[s] = (lips[s] || 0) + ((want[s] || 0) - (lips[s] || 0)) * step;
    for (const [s, amount] of expression) felt[s] = (felt[s] || 0) + (amount - (felt[s] || 0)) * step;
    if (reading > 0) reading -= Math.max(0, sec);
    if (reading <= 0 && !speaking) clearCaption();
    if (heard && !living && gestures.length && now === actions.get('idle')) play(gestures[turn++ % gestures.length]);
    for (const { mesh, names: held } of shaped)
      held.forEach((n, i) => {
        const k = face.names.indexOf(n);
        const own = k < 0 ? 0 : acted.morphTargetInfluences[k];
        // talking takes the smile and pucker out of the way of the words
        const calm = heard && MOUTH_SHAPE.test(n) ? 0.4 : 1;
        mesh.morphTargetInfluences[i] = Math.max(Math.max(own, felt[n] || 0) * calm, lips[n] || 0);
      });
  }

  // Several outfits never show on top of each other: the first one named is worn until another is picked.
  wear(Object.keys(outfits)[0]);

  return {
    group,
    hit,
    moves: [...actions.keys()],
    play,
    say,
    stop,
    wear,
    feel,
    lookAt,
    update,
    dispose() {
      if (disposed) return;
      endLine();
      disposed = true;
      mixer.stopAllAction();
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      living?.stop();
      for (const m of mats) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
      skeleton.dispose();
      env.dispose();
    },
  };
}
