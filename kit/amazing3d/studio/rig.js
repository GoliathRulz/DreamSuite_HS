// harness/amazing3d/studio/rig.js - GENERATED: the Rig workspace: the skeleton over the model, the mirror check, bones added by words, fingers, weights and moves.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.A3DRig = api; api.mount(root); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const WORDS = Object.freeze({ tail: 'tail', tails: 'tail', ear: 'ears', ears: 'ears', jaw: 'jaw', mouth: 'jaw', chin: 'jaw', wing: 'wings', wings: 'wings' });
  const FILL = new Set(['add', 'a', 'an', 'the', 'and', 'with', 'give', 'it', 'him', 'her', 'them', 'some', 'long', 'short', 'big',
    'small', 'bones', 'bone', 'please', 'also', 'two', 'pair', 'of', 'to', 'on']);
  const ITEMS = Object.freeze(['tail', 'ears', 'jaw', 'wings', 'arms2']);
  const ITEM_NAME = Object.freeze({ tail: 'Tail', ears: 'Ears', jaw: 'Jaw', wings: 'Wings', arms2: 'Second arms' });
  const SYM_TOL = 0.03;   // tools/addbones.py --sym-tol: a pair this share of the height off its mirror is out
  const MACHINE = 'your build machine';   // where the Rig Kit runs (the Harness Kit's copy says the build machine)

  function readWords(text) {
    const low = String(text || '').toLowerCase();
    let w = low.match(/[a-z]+|\d+/g) || [];
    const items = [], unknown = [];
    if (/\b(four|extra|second|more)\s+arms\b/.test(low)) { items.push('arms2'); w = w.filter((x) => !['four', 'extra', 'second', 'more', 'arms'].includes(x)); }
    w.forEach((x, i) => {
      if (Object.prototype.hasOwnProperty.call(WORDS, x)) {
        let it = WORDS[x];
        if (it === 'tail') {   // a number just before "tail", or within three words after it ("a tail with 6 bones")
          const near = (i ? [w[i - 1]] : []).concat(w.slice(i + 1, i + 4));
          const num = near.find((y) => /^\d+$/.test(y));
          if (num) it = 'tail:' + num;
        }
        if (!items.some((g) => g.split(':')[0] === it.split(':')[0])) items.push(it);
      } else if (!FILL.has(x) && !/^\d+$/.test(x)) unknown.push(x);
    });
    return { items, unknown };
  }

  const LEFT = /Left|LEFT|(^|[^A-Za-z])left/, RIGHT = /Right|RIGHT|(^|[^A-Za-z])right/;
  const SWAP = { Left: 'Right', LEFT: 'RIGHT', left: 'right', Right: 'Left', RIGHT: 'LEFT', right: 'left' };
  function sideOf(name) {
    const n = String(name || '');
    if (LEFT.test(n)) return 'L';
    if (RIGHT.test(n)) return 'R';
    const m = /([._]?)([LRlr])$/.exec(n);
    if (!m) return null;
    if (/[lr]/.test(m[2]) && !m[1]) return null;   // a lower-case l or r ends many words ("tail"): only after . or _
    return m[2].toUpperCase();
  }
  function twinOf(name, names) {
    const s = sideOf(name); if (!s) return null;
    const o = s === 'L' ? 'R' : 'L';
    const cands = [];
    if (LEFT.test(name) || RIGHT.test(name)) cands.push(name.replace(s === 'L' ? /Left|LEFT|left/ : /Right|RIGHT|right/, (x) => SWAP[x]));
    const end = name.slice(-1); cands.push(name.slice(0, -1) + (end === end.toLowerCase() ? o.toLowerCase() : o));
    return cands.find((c) => c !== name && names.has(c)) || null;
  }
  function pairs(names) {
    const set = new Set(names), out = [];
    for (const n of names) if (sideOf(n) === 'L') { const t = twinOf(n, set); if (t && sideOf(t) === 'R') out.push([n, t]); }
    return out;
  }
  function mirrorCheck(joints, height, tol = SYM_TOL, middle) {
    const at = new Map(joints.map((j) => [j.name, j.p]));
    const pr = pairs(joints.map((j) => j.name));
    let mid = middle;
    if (mid == null) { const c = joints.filter((j) => !sideOf(j.name)); mid = c.length ? c.reduce((s, j) => s + j.p[0], 0) / c.length : 0; }
    const off = [];
    for (const [l, r] of pr) {
      const a = at.get(l), b = at.get(r);
      const d = Math.max(Math.abs(2 * mid - a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) / (height || 1);
      if (d > tol) off.push({ left: l, right: r, off: Math.round(d * 1000) / 1000 });
    }
    off.sort((x, y) => y.off - x.off);
    return { pairs: pr.length, off };
  }
  function fingers(names) {
    const out = { L: { fingers: 0, thumb: false }, R: { fingers: 0, thumb: false } };
    const seen = { L: new Set(), R: new Set() };
    const NAMED = ['index', 'middle', 'ring', 'pinky', 'little'];
    for (const n of names) {
      const s = sideOf(n); if (!s) continue;
      if (/thumb/i.test(n)) { out[s].thumb = true; continue; }
      const k = /finger_?(\d+)/i.exec(n); if (k) { seen[s].add(k[1]); continue; }
      const w = NAMED.find((x) => new RegExp(x, 'i').test(n)); if (w) seen[s].add(w === 'little' ? 'pinky' : w);
    }
    out.L.fingers = seen.L.size; out.R.fingers = seen.R.size;
    return out;
  }
  const q = (s) => (/^[A-Za-z0-9_./:=-]+$/.test(s) ? s : "'" + String(s).replace(/'/g, "'\\''") + "'");
  function commands(o = {}) {
    const id = String(o.id || '<piece>').replace(/[^A-Za-z0-9_.-]/g, '-'), d = id + '-rig';
    const K = '"$AMAZING3D_KIT"', B = '"$AMAZING3D_PYTHON"';
    const h = o.height > 0 && o.height < 100 ? ' --height ' + (Math.round(o.height * 100) / 100) : '';
    const add = (o.add || []).filter((x) => ITEMS.includes(String(x).split(':')[0])).map((x) => ' --add ' + q(x)).join('');
    const mir = o.mirror === 'L' || o.mirror === 'R' ? ' --mirror ' + o.mirror : '';
    const fing = o.fingers === 3 ? ' --fingers 3' : '';
    const out = [
      { step: 'stand', line: 'python3 ' + K + '/tools/meshprep.py ' + q(id + '.glb') + ' ' + d + '/carve' + h },
      { step: 'skeleton', line: 'python3 ' + K + '/tools/joints.py ' + d + '/carve ' + d + '/joints.json' },
      { step: 'bones', line: 'python3 ' + K + '/tools/addbones.py ' + d + '/carve ' + d + '/joints.json ' + d + '/joints-added.json' + add + mir },
      { step: 'look', line: B + ' ' + K + '/tools/meshblend.py -- ' + d + '/carve ' + d + '/carved.blend' },
      { step: 'fingers', line: B + ' ' + K + '/rig/hands.py -- ' + d + '/carved.blend ' + d + '/joints-added.json ' + d + '/hands.blend ' + d + '/joints-hands.json' + fing },
    ];
    if (o.face || o.strokes) out.push({ step: 'picks', line: 'python3 ' + K + '/tools/rigpicks.py ' + d + '/carve ' + q(id + '-picks.json') + ' ' + d + '/picks' });
    out.push({ step: 'weights', line: B + ' ' + K + '/rig/skel.py -- ' + d + '/hands.blend ' + d + '/joints-hands.json ' + d + '/skel' + (o.face ? ' --face ' + d + '/picks/face.json' : '') });
    if (o.strokes) out.push({ step: 'paint', line: B + ' ' + K + '/rig/paintweights.py -- ' + d + '/skel/rigged.blend ' + d + '/picks/strokes.json' });
    return out;
  }
  const STEPS = Object.freeze([
    { id: 'stand', name: 'Stand it up', text: 'Any model, turned to face the front, scaled to its height and stood on the floor, as the Rig Kit reads it (tools/meshprep.py).' },
    { id: 'skeleton', name: 'The skeleton', text: 'Every bone of the open piece, drawn over the model; it follows every move. A model with no skeleton gets one guessed from its shape (tools/joints.py).' },
    { id: 'mirror', name: 'Mirror and check', text: 'Each left bone against its right twin. A pair more than 3% of the height off its mirror is red: copy the side that is right onto the other.' },
    { id: 'bones', name: 'Add bones', text: 'A tail, ears, a jaw, wings or a second pair of arms: pick them, or type them in plain words. Read on this machine from a fixed word list, no AI.' },
    { id: 'fingers', name: 'Fingers', text: 'Three joints a finger and a thumb on each hand, three or four fingers (rig/hands.py). The model wears its own look for it (tools/meshblend.py).' },
    { id: 'face', name: 'Face points', text: 'Every face gets its own bones (lids, brows, lips, nose, ears). A painted eye or an ear that is part of the skin is found from points picked here, on the model; a part the model has not is skipped.' },
    { id: 'weights', name: 'Skin weights', text: 'Every point coloured by the bone that moves it; pick a bone to see its own weights, and paint over any patch. A point no bone moves stays behind when the body moves: the check counts them.' },
    { id: 'moves', name: 'Moves', text: 'Every move of the kit on this rig, with the speed, the stride and the size, and a timeline of the move playing. The kit checks each pose as it plays.' },
  ]);

  const FACE_POINTS = Object.freeze([
    { id: 'eye.L', name: 'Left eye', size: true }, { id: 'eye.R', name: 'Right eye', size: true },
    { id: 'brow.L', name: 'Left brow' }, { id: 'brow.R', name: 'Right brow' }, { id: 'nose', name: 'Nose' },
    { id: 'lip_corner.L', name: 'Left mouth corner' }, { id: 'lip_corner.R', name: 'Right mouth corner' },
    { id: 'ear.L', name: 'Left ear', tip: true }, { id: 'ear.R', name: 'Right ear', tip: true },
  ]);
  function kitName(name, names) {
    const n = String(name); if (n.includes('.') || !/[a-z0-9][LR]$/.test(n)) return n;
    const twin = n.slice(0, -1) + (n.endsWith('L') ? 'R' : 'L'); return names.includes(twin) ? n.slice(0, -1) + '.' + n.slice(-1) : n;
  }
  const r5 = (v) => Math.round(v * 1e5) / 1e5;
  function picksJson(o = {}) {
    const ok = (p) => Array.isArray(p) && p.length === 3 && p.every((x) => Number.isFinite(x));
    const ids = new Set(FACE_POINTS.map((f) => f.id)), face = {};
    for (const [id, p] of Object.entries(o.face || {})) {
      if (!ids.has(id) || !p || !ok(p.at)) continue;
      const e = { at: p.at.map(r5) }; if (p.r > 0) e.r = r5(p.r); if (ok(p.tip)) e.tip = p.tip.map(r5);
      if (FACE_POINTS.find((f) => f.id === id).tip && !e.tip) continue;   // an ear needs its tip too
      face[id] = e;
    }
    const skip = (o.skip || []).filter((id) => ids.has(id) && !face[id]);
    const strokes = (o.strokes || []).filter((x) => x && ok(x.at) && x.r > 0 && x.amount > 0 && x.amount <= 1 && /^[A-Za-z][A-Za-z0-9_.]{0,40}$/.test(x.bone || '') && (x.mode === 'add' || x.mode === 'remove'))
      .map((x) => ({ at: x.at.map(r5), r: r5(x.r), bone: x.bone, amount: Math.round(x.amount * 1000) / 1000, mode: x.mode }));
    return { space: 'model', face, skip, strokes };
  }

  function mount(global) {
    const doc = global.document;
    if (!doc || !doc.getElementById('a3d')) return;
    const $ = (id) => doc.getElementById(id);
    const h = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const btn = (text, fn, title) => { const b = h('button', null, text); b.type = 'button'; if (title) b.title = title; b.addEventListener('click', fn); return b; };
    const main = $('a3d');
    const sec = main.querySelector('.a3s-panel[data-ws="rig"]');
    if (!sec) return;
    const st = { step: 'skeleton', add: [], tail: 5, mirror: '', fingers: 4, bones: true, weights: false, pick: '', said: null,
      size: 1, base: null, face: {}, skip: [], strokes: [], arm: '', tipNext: false, eye: 0.01, paint: false, mode: 'add', brush: 0.04, strength: 0.5 };

    const intro = h('p', null, 'Rig the open piece in eight steps. The view shows its skeleton; the Rig Kit runs on ' + MACHINE + ' for every change to the rig.');
    const list = h('ol', 'a3r-steps'); list.setAttribute('aria-label', 'Rigging steps');
    const stepBtns = STEPS.map((s, i) => { const li = h('li'); const b = btn('', () => go(s.id)); b.dataset.step = s.id; b.append(h('i', null, String(i + 1)), h('span', null, s.name)); li.appendChild(b); list.appendChild(li); return b; });
    const body = h('div', 'a3r-body'); body.setAttribute('aria-live', 'polite');
    const checks = h('p', 'a3r-checks'); checks.setAttribute('role', 'status');
    const cmdHead = h('h3', null, 'On ' + MACHINE); const cmd = h('code', 'a3s-cmd'); const cmdRow = h('div', 'a3s-row'); const cmdSay = h('span', 'a3r-copied'); cmdSay.setAttribute('role', 'status');
    const cmdCopy = btn('Copy the command', () => copy(cmd.textContent)); const allCopy = btn('Copy the whole rig', () => copy(commands(opts()).map((c) => c.line).join('\n')), 'Every step from stand it up to the skin weights');
    const pickCopy = btn('Copy the picks', () => copy(JSON.stringify(picksJson(st), null, 1)), 'The face points and painted weights: save them beside the model as <piece>-picks.json');
    cmdRow.append(cmdCopy, allCopy, pickCopy, cmdSay);
    sec.append(intro, list, body, checks, cmdHead, cmd, cmdRow);
    function copy(text) {
      (global.navigator.clipboard ? global.navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard')))
        .then(() => { cmdSay.textContent = 'Copied.'; }, () => { cmdSay.textContent = 'Select the text and copy it by hand.'; });
    }

    const stage = () => doc.a3dStage || null;
    let rig = null;   // { meshes, bones, rest: Map(name -> [x,y,z]), height, middle, box }
    function readRig() {
      const s = stage(), model = s && s.model; rig = null;
      if (!model) return;
      const T = s.THREE, meshes = [], bones = [], seen = new Set();
      model.updateMatrixWorld(true);
      model.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) { meshes.push(o); for (const b of o.skeleton.bones) if (!seen.has(b)) { seen.add(b); bones.push(b); } } });
      const box = new T.Box3().setFromObject(model), size = box.getSize(new T.Vector3());
      const rest = new Map(), m = new T.Matrix4(), p = new T.Vector3();
      for (const mesh of meshes) mesh.skeleton.bones.forEach((b, i) => { if (rest.has(b.name)) return; const inv = mesh.skeleton.boneInverses[i]; if (!inv) return; p.setFromMatrixPosition(m.copy(inv).invert()); rest.set(b.name, [p.x, p.y, p.z]); });
      let height = size.y;
      if (meshes.length) { const g = meshes[0].geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox.clone().applyMatrix4(meshes[0].bindMatrix); height = bb.max.y - bb.min.y || size.y; }
      let none = 0, points = 0;
      for (const mesh of meshes) { const sw = mesh.geometry.getAttribute('skinWeight'); if (!sw) continue; points += sw.count; for (let v = 0; v < sw.count; v++) if (sw.getX(v) + sw.getY(v) + sw.getZ(v) + sw.getW(v) < 1e-4) none++; }
      rig = { meshes, bones, rest, height, box, size, none: points ? none : null };
    }
    function mirror() {
      if (!rig || !rig.rest.size) return { pairs: 0, off: [] };
      return mirrorCheck([...rig.rest].map(([name, p]) => ({ name, p })), rig.height);
    }
    function opts() {
      const s = stage(), open = global.A3DModel && global.A3DModel.open();
      const pk = picksJson(st);
      return { id: open ? open.id : '', height: rig ? rig.size.y * st.size : (s && s.model ? 0 : 0), add: st.add.map((x) => (x === 'tail' ? 'tail:' + st.tail : x)), mirror: st.mirror, fingers: st.fingers,
        face: Object.keys(pk.face).length + pk.skip.length > 0, strokes: pk.strokes.length > 0 };
    }

    let over = null;
    const COL = { bone: [0.5, 0.88, 0.84], off: [1, 0.36, 0.36], add: [0.96, 0.76, 0.26], pick: [1, 1, 1] };
    function dropOverlay() {
      if (!over) return;
      over.group.parent && over.group.parent.remove(over.group);
      over.lines.geometry.dispose(); over.lines.material.dispose(); over.dots.geometry.dispose(); over.dots.material.dispose();
      over = null;
    }
    function buildOverlay() {
      dropOverlay();
      const s = stage(); if (!s || !rig || !rig.bones.length) return;
      const T = s.THREE, n = rig.bones.length, prev = previewBones();
      const segs = rig.bones.filter((b) => b.parent && b.parent.isBone).length + prev.length;
      const lp = new Float32Array(segs * 6), lc = new Float32Array(segs * 6), dp = new Float32Array((n + prev.length) * 3), dc = new Float32Array((n + prev.length) * 3);
      const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(lp, 3)); lg.setAttribute('color', new T.BufferAttribute(lc, 3));
      const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(dp, 3)); dg.setAttribute('color', new T.BufferAttribute(dc, 3));
      const lm = new T.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.95 });
      const dm = new T.PointsMaterial({ vertexColors: true, size: 5, sizeAttenuation: false, depthTest: false, transparent: true });
      const lines = new T.LineSegments(lg, lm), dots = new T.Points(dg, dm), group = new T.Group();
      for (const o of [lines, dots]) { o.frustumCulled = false; o.renderOrder = 999; }
      group.name = 'a3d-rig-overlay'; group.add(lines, dots);
      over = { group, lines, dots, prev };
      paintOverlay(); placeOverlay();
      s.scene.add(group);
    }
    function paintOverlay() {
      if (!over) return;
      const bad = new Set(); for (const o of mirror().off) { bad.add(o.left); bad.add(o.right); }
      const lc = over.lines.geometry.attributes.color, dc = over.dots.geometry.attributes.color;
      let i = 0, j = 0;
      for (const b of rig.bones) {
        const c = b.name === st.pick ? COL.pick : bad.has(b.name) ? COL.off : COL.bone;
        dc.setXYZ(j++, c[0], c[1], c[2]);
        if (b.parent && b.parent.isBone) { lc.setXYZ(i++, c[0], c[1], c[2]); lc.setXYZ(i++, c[0], c[1], c[2]); }
      }
      for (let k = 0; k < over.prev.length; k++) { dc.setXYZ(j++, ...COL.add); lc.setXYZ(i++, ...COL.add); lc.setXYZ(i++, ...COL.add); }
      lc.needsUpdate = true; dc.needsUpdate = true;
      over.group.visible = st.bones && main.dataset.a3dWs === 'rig';
    }
    const wp = [];
    function placeOverlay() {
      const s = stage(); if (!over || !s) return;
      const T = s.THREE; while (wp.length < 2) wp.push(new T.Vector3());
      const lp = over.lines.geometry.attributes.position, dp = over.dots.geometry.attributes.position;
      let i = 0, j = 0;
      for (const b of rig.bones) {
        b.getWorldPosition(wp[0]); dp.setXYZ(j++, wp[0].x, wp[0].y, wp[0].z);
        if (b.parent && b.parent.isBone) { b.parent.getWorldPosition(wp[1]); lp.setXYZ(i++, wp[1].x, wp[1].y, wp[1].z); lp.setXYZ(i++, wp[0].x, wp[0].y, wp[0].z); }
      }
      const prev = previewBones();
      for (let k = 0; k < over.prev.length; k++) {
        const [a, b] = prev[k] || over.prev[k];
        dp.setXYZ(j++, b[0], b[1], b[2]); lp.setXYZ(i++, a[0], a[1], a[2]); lp.setXYZ(i++, b[0], b[1], b[2]);
      }
      lp.needsUpdate = true; dp.needsUpdate = true;
    }
    function previewBones() {
      const s = stage();
      if (!s || !s.model || !rig || !st.add.length) return [];
      const T = s.THREE, byName = new Map(rig.bones.map((b) => [b.name, b]));
      const at = (n) => { const b = byName.get(n) || byName.get(n.replace('.', '')); if (!b) return null; const v = b.getWorldPosition(new T.Vector3()); return [v.x, v.y, v.z]; };
      const pel = at('pelvis'), head = at('head'); if (!pel || !head) return [];
      const chest = at('chest') || [(pel[0] + head[0]) / 2, (pel[1] + head[1]) / 2, (pel[2] + head[2]) / 2];
      const q = s.model.getWorldQuaternion(new T.Quaternion());
      const ax = [new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 1)].map((v) => v.applyQuaternion(q));
      const H = rig.size.y * st.size;
      const off = (p, x, y, z) => [0, 1, 2].map((k) => p[k] + (x * ax[0].getComponent(k) + y * ax[1].getComponent(k) + z * ax[2].getComponent(k)) * H);
      const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const chain = (a, b, n) => Array.from({ length: n }, (_, k) => [lerp(a, b, k / n), lerp(a, b, (k + 1) / n)]);
      const out = [];
      for (const it of st.add) {
        if (it === 'tail') { const root = off(pel, 0, 0, -0.06); out.push(...chain(root, off(root, 0, -0.12, -0.14), st.tail)); }
        else if (it === 'ears') for (const sg of [1, -1]) out.push([off(head, sg * 0.035, 0.06, 0), off(head, sg * 0.06, 0.14, 0)]);
        else if (it === 'jaw') out.push([off(head, 0, 0.02, 0.01), off(head, 0, -0.01, 0.06)]);
        else if (it === 'wings') for (const sg of [1, -1]) { const a = off(chest, sg * 0.06, 0.05, -0.06); out.push(...chain(a, off(a, sg * 0.45, 0.10, -0.08), 3)); }
        else if (it === 'arms2') for (const sd of ['L', 'R']) for (const [n0, n1] of [['upper_arm', 'forearm'], ['forearm', 'hand']]) { const a = at(n0 + '.' + sd), b = at(n1 + '.' + sd); if (a && b) out.push([off(a, 0, -0.10, 0), off(b, 0, -0.10, 0)]); }
      }
      return out;
    }

    const swapped = new Map();   // mesh -> { material, color }
    let wmat = null;
    function hue(i) { const h0 = (i * 137.508) % 360 / 360; const f = (n) => { const k = (n + h0 * 12) % 12; return 0.62 - 0.38 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; }
    function weightsOff() {
      for (const [mesh, keep] of swapped) { mesh.material = keep.material; if (keep.color) mesh.geometry.setAttribute('color', keep.color); else mesh.geometry.deleteAttribute('color'); }
      swapped.clear();
    }
    function weightsOn() {
      const s = stage(); if (!s || !rig) return { none: 0, points: 0 };
      const T = s.THREE;
      if (!wmat) wmat = new T.MeshLambertMaterial({ vertexColors: true });
      const order = new Map([...new Set(rig.bones.map((b) => b.name))].sort().map((n, i) => [n, hue(i)]));
      let none = 0, points = 0;
      for (const mesh of rig.meshes) {
        const g = mesh.geometry, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'); if (!si || !sw) continue;
        const n = g.getAttribute('position').count; points += n;
        if (!swapped.has(mesh)) { swapped.set(mesh, { material: mesh.material, color: g.getAttribute('color') }); mesh.material = Array.isArray(mesh.material) ? mesh.material.map(() => wmat) : wmat; }
        const col = new T.BufferAttribute(new Float32Array(n * 3), 3), bones = mesh.skeleton.bones;
        for (let v = 0; v < n; v++) {
          let best = -1, bw = 0, sum = 0, pw = 0;
          for (let k = 0; k < 4; k++) {
            const w = sw.getComponent ? sw.getComponent(v, k) : [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)][k];
            const ix = si.getComponent ? si.getComponent(v, k) : [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)][k];
            sum += w; if (w > bw) { bw = w; best = ix; }
            if (st.pick && bones[ix] && bones[ix].name === st.pick) pw += w;
          }
          let c;
          if (sum < 1e-4) { none++; c = [1, 0.23, 0.23]; }
          else if (st.pick) c = [0.11 + 0.85 * pw, 0.15 + 0.61 * pw, 0.4 - 0.14 * pw];
          else c = (bones[best] && order.get(bones[best].name)) || [0.7, 0.7, 0.7];
          col.setXYZ(v, c[0], c[1], c[2]);
        }
        g.setAttribute('color', col);
      }
      return { none, points };
    }

    let dots = null;
    function dropDots() { if (!dots) return; dots.parent && dots.parent.remove(dots); dots.geometry.dispose(); dots.material.dispose(); dots = null; }
    function drawDots() {
      dropDots();
      const s = stage(); if (!s || !s.model || main.dataset.a3dWs !== 'rig') return;
      const T = s.THREE, pts = [];
      for (const p of Object.values(st.face)) { pts.push(p.at); if (p.tip) pts.push(p.tip); }
      if (!pts.length) return;
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pts.flat()), 3));
      dots = new T.Points(g, new T.PointsMaterial({ color: 0xf5c242, size: 9, sizeAttenuation: false, depthTest: false, transparent: true }));
      dots.name = 'a3d-rig-picks'; dots.renderOrder = 1000; dots.frustumCulled = false; s.model.add(dots);
    }
    const H = () => (rig ? rig.size.y : 1) / (st.base != null ? st.base : (stage() && stage().model ? stage().model.scale.y || 1 : 1));   // the height in the model's own units
    let ray = null;
    function hitModel(e) {
      const s = stage(); if (!s || !s.model || !s.camera || !s.canvas) return null;
      const T = s.THREE; ray = ray || new T.Raycaster();
      const b = s.canvas.getBoundingClientRect(); if (!b.width || !b.height) return null;
      ray.setFromCamera(new T.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), s.camera);
      const got = ray.intersectObject(s.model, true).find((x) => x.object.isMesh && x.object.visible);
      return got ? s.model.worldToLocal(got.point.clone()) : null;
    }
    function placePick(p) {
      const f = FACE_POINTS.find((x) => x.id === st.arm); if (!f) return;
      const at = [p.x, p.y, p.z];
      if (f.tip && st.tipNext) { st.face[f.id] = Object.assign({}, st.face[f.id], { tip: at }); st.tipNext = false; st.arm = ''; }
      else {
        st.face[f.id] = { at }; if (f.size) st.face[f.id].r = st.eye * H();
        st.skip = st.skip.filter((x) => x !== f.id);
        if (f.tip) st.tipNext = true; else st.arm = '';
      }
      drawDots(); redraw(); draw();
    }
    const restAt = new Map();   // mesh -> its points at rest in the model's frame
    function restOf(mesh) {
      if (restAt.has(mesh)) return restAt.get(mesh);
      const s = stage(), T = s.THREE, pos = mesh.geometry.getAttribute('position'), out = new Float32Array(pos.count * 3), v = new T.Vector3();
      s.model.updateMatrixWorld(true);
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); mesh.localToWorld(v); s.model.worldToLocal(v); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
      restAt.set(mesh, out); return out;
    }
    function paintAt(p) {
      if (!rig || !st.pick) return 0;
      const r = st.brush * H(), names = rig.bones.map((b) => b.name);
      st.strokes.push({ at: [p.x, p.y, p.z], r, bone: kitName(st.pick, names), amount: st.strength, mode: st.mode });
      let n = 0;
      for (const mesh of rig.meshes) {
        const bi = mesh.skeleton.bones.findIndex((b) => b.name === st.pick); if (bi < 0) continue;
        const g = mesh.geometry, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'); if (!si || !sw) continue;
        const R = restOf(mesh);
        for (let v = 0; v < si.count; v++) {
          const d = Math.hypot(R[v * 3] - p.x, R[v * 3 + 1] - p.y, R[v * 3 + 2] - p.z); if (d >= r) continue;
          const t = Math.min(1, Math.max(0, (r - d) / (0.5 * r))), f = t * t * (3 - 2 * t) * st.strength; if (f < 1e-4) continue;
          const ix = [0, 1, 2, 3].map((k) => si.getComponent(v, k)), w = [0, 1, 2, 3].map((k) => sw.getComponent(v, k));
          let k = ix.findIndex((x, j) => x === bi && w[j] > 0);
          if (k < 0) { if (st.mode === 'remove') continue; k = w.indexOf(Math.min(...w)); ix[k] = bi; w[k] = 0; }
          w[k] = st.mode === 'add' ? w[k] + f * (1 - w[k]) : w[k] * (1 - f);
          const sum = w.reduce((a, b) => a + b, 0); if (sum < 1e-6) continue;   // never a point left on no bone
          for (let j = 0; j < 4; j++) { si.setComponent(v, j, ix[j]); sw.setComponent(v, j, w[j] / sum); }
          n++;
        }
        si.needsUpdate = true; sw.needsUpdate = true;
      }
      if (st.weights) weightsOn();
      return n;
    }
    let press = null;
    function onDown(e) {
      if (main.dataset.a3dWs !== 'rig' || e.button !== 0) return;
      const painting = st.step === 'weights' && st.paint && st.pick, picking = st.step === 'face' && st.arm;
      if (!painting && !picking) return;
      const s = stage(); press = { id: e.pointerId, x: e.clientX, y: e.clientY, paint: painting, last: 0 };
      if (painting) { const p = hitModel(e); if (!p) { press = null; return; } e.preventDefault(); if (s.orbit) s.orbit(false); s.canvas.setPointerCapture && s.canvas.setPointerCapture(e.pointerId); paintAt(p); redraw(); }
    }
    function onMove(e) {
      if (!press || !press.paint || e.pointerId !== press.id) return;
      const now = global.performance ? global.performance.now() : Date.now(); if (now - press.last < 33) return; press.last = now;
      const p = hitModel(e); if (p) { paintAt(p); redraw(); }
    }
    function onUp(e) {
      if (!press || e.pointerId !== press.id) return;
      const s = stage(), was = press; press = null;
      if (was.paint) { if (s && s.orbit) s.orbit(true); draw(); return; }
      if (Math.hypot(e.clientX - was.x, e.clientY - was.y) > 5) return;   // a drag turns the view, a click picks
      const p = hitModel(e); if (p) placePick(p);
    }
    function hookCanvas() {
      const s = stage(); if (!s || !s.canvas || s.canvas.dataset.a3dRig) return;
      s.canvas.dataset.a3dRig = '1';
      s.canvas.addEventListener('pointerdown', onDown); s.canvas.addEventListener('pointermove', onMove);
      s.canvas.addEventListener('pointerup', onUp); s.canvas.addEventListener('pointercancel', () => { press = null; const s2 = stage(); if (s2 && s2.orbit) s2.orbit(true); });
    }
    function setSize(k) {
      const s = stage(); if (!s || !s.model) return;
      if (st.base == null) st.base = s.model.scale.x;
      st.size = k; s.model.scale.setScalar(st.base * k); s.model.updateMatrixWorld(true); restAt.clear();
    }
    function sizeBack() { const s = stage(); if (s && s.model && st.base != null) { s.model.scale.setScalar(st.base); s.model.updateMatrixWorld(true); } st.base = null; restAt.clear(); }

    const SVGNS = 'http://www.w3.org/2000/svg';
    const svg = (tag, attrs) => { const e = doc.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
    const time = svg('svg', { class: 'a3r-time', viewBox: '0 0 600 48', preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Timeline of the move playing' });
    const timeSay = h('p', 'a3r-timesay');
    let head = null;
    function drawTimeline() {
      while (time.firstChild) time.removeChild(time.firstChild);
      const s = stage(), c = s && s.clock && s.clock();
      time.appendChild(svg('rect', { x: 0, y: 0, width: 600, height: 48, rx: 6, class: 'a3r-time-bg' }));
      for (let k = 1; k < 10; k++) time.appendChild(svg('line', { x1: k * 60, x2: k * 60, y1: 36, y2: 48, class: 'a3r-time-tick' }));
      head = null;
      if (!c) { timeSay.textContent = 'Play a move in the Moves panel and its timeline runs here.'; return; }
      let keys = [];
      if (c.id.startsWith('clip:')) {
        const clip = s.model && s.model.animations && s.model.animations[Number(c.id.slice(5))];
        const all = new Set(); if (clip) for (const tr of clip.tracks) for (const t of tr.times) all.add(Math.round(t * 1000) / 1000);
        keys = [...all].sort((a, b) => a - b);
      }
      for (const t of keys.slice(0, 400)) { const x = (t / (c.len || 1)) * 600; time.appendChild(svg('rect', { x: x - 3, y: 18, width: 6, height: 6, transform: 'rotate(45 ' + x + ' 21)', class: 'a3r-time-key' })); }
      head = svg('line', { x1: 0, x2: 0, y1: 0, y2: 48, class: 'a3r-time-head' }); head.dataset.id = c.id; time.appendChild(head);
      timeSay.textContent = (keys.length ? keys.length + ' keys' : 'Made by the kit as it plays, no keys') + ', ' + (c.len || 0).toFixed(2) + ' s a loop.';
    }
    function tick() {
      const s = stage(); if (!s || main.dataset.a3dWs !== 'rig') return;
      placeOverlay();
      const c = s.clock && s.clock();
      if (st.step === 'moves' && (!!c !== !!head || (c && head && head.dataset.id !== c.id))) drawTimeline();
      if (head && c && c.len) { const x = (c.t / c.len) * 600; head.setAttribute('x1', x.toFixed(1)); head.setAttribute('x2', x.toFixed(1)); }
    }

    function go(id) { st.step = id; draw(); }
    function chip(text, on, fn) { const b = btn(text, fn); b.setAttribute('aria-pressed', String(!!on)); return b; }
    function draw() {
      const s = stage(), model = s && s.model, info = STEPS.find((x) => x.id === st.step);
      for (const b of stepBtns) { const on = b.dataset.step === st.step; if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }
      body.textContent = '';
      body.append(h('h3', null, info.name), h('p', null, info.text));
      const mr = mirror(), names = rig ? rig.bones.map((b) => b.name) : [];
      if (!model) body.appendChild(h('p', 'a3r-note', 'Open a piece in the Library to rig it.'));
      else if (st.step === 'stand') {
        const dl = h('dl', 'a3r-facts');
        const row = (k, v) => dl.append(h('dt', null, k), h('dd', null, v));
        row('Height', rig ? rig.size.y.toFixed(2) + ' m' : 'Not read');
        row('Width and depth', rig ? rig.size.x.toFixed(2) + ' by ' + rig.size.z.toFixed(2) + ' m' : 'Not read');
        row('Skeleton', rig && rig.bones.length ? rig.bones.length + ' bones' : 'None yet');
        row('Up and front', 'Y up, facing +Z, as every glTF model is (meshprep turns it into the kit frame: Z up, facing -Y)');
        body.appendChild(dl);
      } else if (st.step === 'skeleton') {
        body.appendChild(h('div', 'a3s-row')).append(chip(st.bones ? 'Bones shown' : 'Bones hidden', st.bones, () => { st.bones = !st.bones; paintOverlay(); redraw(); draw(); }));
        if (!rig || !rig.bones.length) body.appendChild(h('p', 'a3r-note', 'This piece has no skeleton yet: the Rig Kit guesses one from its shape on ' + MACHINE + ' (the command below), then the steps after it.'));
        else {
          const ul = h('ul', 'a3r-bones'); ul.setAttribute('aria-label', 'Bones');
          for (const n of names) { const li = h('li'); const b = chip(n, n === st.pick, () => { st.pick = st.pick === n ? '' : n; paintOverlay(); if (st.weights) weightsOn(); redraw(); draw(); }); b.title = 'Pick ' + n + ' (white in the view; its own weights in Skin weights)'; li.appendChild(b); ul.appendChild(li); }
          body.appendChild(ul);
        }
      } else if (st.step === 'mirror') {
        if (!mr.pairs) body.appendChild(h('p', 'a3r-note', rig && rig.bones.length ? 'No left and right pairs in this skeleton.' : 'No skeleton yet.'));
        else {
          body.appendChild(h('p', mr.off.length ? 'a3r-bad' : 'a3r-ok', mr.off.length ? mr.off.length + ' of ' + mr.pairs + ' pairs out of mirror:' : 'All ' + mr.pairs + ' pairs match their mirror.'));
          if (mr.off.length) { const ul = h('ul'); for (const o of mr.off.slice(0, 12)) ul.appendChild(h('li', null, o.left + ' and ' + o.right + ': ' + Math.round(o.off * 1000) / 10 + '% of the height')); body.appendChild(ul); }
        }
        const r = h('div', 'a3s-row');
        r.append(chip('Copy right onto left', st.mirror === 'R', () => { st.mirror = st.mirror === 'R' ? '' : 'R'; draw(); }), chip('Copy left onto right', st.mirror === 'L', () => { st.mirror = st.mirror === 'L' ? '' : 'L'; draw(); }));
        body.appendChild(r);
      } else if (st.step === 'bones') {
        const f = h('form', 'a3r-say'); const inp = h('input'); inp.type = 'text'; inp.placeholder = 'add a tail with 6 bones and ears'; inp.setAttribute('aria-label', 'Describe the bones to add'); inp.maxLength = 200;
        const go2 = h('button', null, 'Add'); go2.type = 'submit'; f.append(inp, go2);
        f.addEventListener('submit', (e) => {
          e.preventDefault(); const r = readWords(inp.value); st.said = r;
          for (const it of r.items) { const [k, n] = it.split(':'); if (!st.add.includes(k)) st.add.push(k); if (k === 'tail' && n) st.tail = Math.max(1, Math.min(12, Number(n))); }
          changed();
        });
        body.appendChild(f);
        const heard = h('p', 'a3r-heard');
        if (st.said) { heard.append(h('span', null, 'Understood: ' + (st.said.items.join(', ') || 'nothing') + '.')); if (st.said.unknown.length) heard.append(' ', h('em', null, 'Not understood: ' + st.said.unknown.join(', ') + '.')); }
        body.appendChild(heard);
        const picks = h('div', 'a3s-row a3r-picks');
        for (const k of ITEMS) picks.appendChild(chip(ITEM_NAME[k] + (k === 'tail' && st.add.includes('tail') ? ' (' + st.tail + ')' : ''), st.add.includes(k), () => { st.add = st.add.includes(k) ? st.add.filter((x) => x !== k) : st.add.concat(k); changed(); }));
        body.appendChild(picks);
        if (st.add.includes('tail')) {
          const lab = h('label', 'a3r-slide'); const r = h('input'); r.type = 'range'; r.min = '1'; r.max = '12'; r.value = String(st.tail); const out = h('output', null, String(st.tail));
          r.addEventListener('input', () => { st.tail = Number(r.value); out.textContent = r.value; buildOverlay(); redraw(); cmdLine(); });
          lab.append(h('span', null, 'Tail bones'), r, out); body.appendChild(lab);
        }
        body.appendChild(h('p', 'a3r-note', over && over.prev.length ? 'Gold in the view: a preview by the body\'s proportions. The kit places each bone from the model\'s own points.' : st.add.length ? 'No preview: the skeleton has no pelvis and head by the kit\'s names, so the kit places the new bones on ' + MACHINE + '.' : ''));
      } else if (st.step === 'fingers') {
        const fg = fingers(names);
        for (const s2 of ['L', 'R']) body.appendChild(h('p', null, (s2 === 'L' ? 'Left hand: ' : 'Right hand: ') + (fg[s2].fingers ? fg[s2].fingers + ' finger' + (fg[s2].fingers === 1 ? '' : 's') : 'no fingers') + (fg[s2].thumb ? ' and a thumb' : '') + '.'));
        const r = h('div', 'a3s-row'); r.append(chip('4 fingers', st.fingers === 4, () => { st.fingers = 4; draw(); }), chip('3 fingers', st.fingers === 3, () => { st.fingers = 3; draw(); })); body.appendChild(r);
      } else if (st.step === 'face') {
        const ul = h('ul', 'a3r-face'); ul.setAttribute('aria-label', 'Face points');
        for (const f of FACE_POINTS) {
          const li = h('li'), got = st.face[f.id], skipped = st.skip.includes(f.id);
          const state = got ? (f.tip && !got.tip ? 'root picked, click its tip' : 'picked') : skipped ? 'skipped' : 'not picked';
          li.append(h('span', null, f.name + ': ' + state));
          li.appendChild(chip(st.arm === f.id ? (st.tipNext ? 'Click its tip' : 'Click it on the model') : got ? 'Pick again' : 'Pick', st.arm === f.id, () => { st.arm = st.arm === f.id ? '' : f.id; st.tipNext = false; const s2 = stage(); if (st.arm && s2 && s2.stop) s2.stop(); draw(); }));
          li.appendChild(chip(skipped ? 'Skipped' : 'Not on this model', skipped, () => { st.skip = skipped ? st.skip.filter((x) => x !== f.id) : st.skip.concat(f.id); if (!skipped) delete st.face[f.id]; drawDots(); redraw(); draw(); }));
          ul.appendChild(li);
        }
        body.appendChild(ul);
        const lab = h('label', 'a3r-slide'); const r = h('input'); r.type = 'range'; r.min = '0.004'; r.max = '0.03'; r.step = '0.001'; r.value = String(st.eye);
        const out = h('output', null, (st.eye * 100).toFixed(1) + '%');
        r.addEventListener('input', () => { st.eye = Number(r.value); out.textContent = (st.eye * 100).toFixed(1) + '%'; for (const f of FACE_POINTS) if (f.size && st.face[f.id]) st.face[f.id].r = st.eye * H(); });
        lab.append(h('span', null, 'Eye size (of the height)'), r, out); body.appendChild(lab);
        body.appendChild(h('p', 'a3r-note', 'Pick a point, then click it on the model; an ear takes two clicks, its root and its tip. Drag to turn the view. Left is the figure\'s own left. Copy the picks and save them beside the model as ' + (opts().id || '<piece>') + '-picks.json.'));
      } else if (st.step === 'weights') {
        const r = h('div', 'a3s-row'); r.appendChild(chip(st.weights ? 'Weights shown' : 'Show the weights', st.weights, () => { st.weights = !st.weights; applyWeights(); draw(); }));
        if (st.pick) r.appendChild(btn('All bones', () => { st.pick = ''; st.paint = false; paintOverlay(); applyWeights(); draw(); }));
        body.appendChild(r);
        if (st.pick && rig && rig.meshes.length) {
          const pr = h('div', 'a3s-row');
          pr.append(chip(st.paint ? 'Painting ' + st.pick : 'Paint ' + st.pick, st.paint, () => { st.paint = !st.paint; if (st.paint) { st.weights = true; applyWeights(); const s2 = stage(); if (s2 && s2.stop) s2.stop(); } draw(); }),
            chip('Add', st.mode === 'add', () => { st.mode = 'add'; draw(); }), chip('Take away', st.mode === 'remove', () => { st.mode = 'remove'; draw(); }));
          if (st.strokes.length) pr.appendChild(btn('Clear the strokes', () => { st.strokes = []; draw(); }, 'Forget the strokes (reopen the piece to see its own weights again)'));
          body.appendChild(pr);
          for (const [label, key, min, max, stp] of [['Brush (of the height)', 'brush', '0.01', '0.15', '0.005'], ['Strength', 'strength', '0.1', '1', '0.05']]) {
            const lb = h('label', 'a3r-slide'); const sl = h('input'); sl.type = 'range'; sl.min = min; sl.max = max; sl.step = stp; sl.value = String(st[key]);
            const o2 = h('output', null, Math.round(st[key] * 100) + '%'); sl.addEventListener('input', () => { st[key] = Number(sl.value); o2.textContent = Math.round(st[key] * 100) + '%'; });
            lb.append(h('span', null, label), sl, o2); body.appendChild(lb);
          }
          body.appendChild(h('p', 'a3r-note', st.strokes.length + ' stroke' + (st.strokes.length === 1 ? '' : 's') + ' painted. The view shows them now; the kit lays the same strokes onto the build (rig/paintweights.py) from the picks file.'));
        }
        body.appendChild(h('p', 'a3r-note', st.pick ? 'Showing ' + st.pick + ': gold where it moves the skin fully, dark where it does not. Pick another in The skeleton.' : 'Each colour is one bone. Pick a bone in The skeleton to see its own weights.'));
        if (!rig || !rig.meshes.length) body.appendChild(h('p', 'a3r-note', 'This piece has no skinned mesh: no weights yet.'));
      } else if (st.step === 'moves') {
        body.appendChild(h('p', 'a3r-note', 'Pick a move in the Moves panel; its speed is there too.'));
        const lab = h('label', 'a3r-slide'); const r = h('input'); r.type = 'range'; r.min = '0.5'; r.max = '1.5'; r.step = '0.05'; r.value = String(s && s.stride ? s.stride : 1);
        const out = h('output', null, Math.round(Number(r.value) * 100) + '%');
        r.addEventListener('input', () => { if (s) s.stride = Number(r.value); out.textContent = Math.round(Number(r.value) * 100) + '%'; });
        lab.append(h('span', null, 'Stride (walks and runs)'), r, out); body.appendChild(lab);
        const lz = h('label', 'a3r-slide'); const z = h('input'); z.type = 'range'; z.min = '0.5'; z.max = '1.5'; z.step = '0.05'; z.value = String(st.size); z.dataset.size = '1';
        const zo = h('output', null, Math.round(st.size * 100) + '%');
        z.addEventListener('input', () => { setSize(Number(z.value)); zo.textContent = Math.round(st.size * 100) + '%'; redraw(); cmdLine(); });
        lz.append(h('span', null, 'Size (' + (rig ? (rig.size.y * st.size).toFixed(2) + ' m' : 'its height') + ')'), z, zo); body.appendChild(lz);
        body.append(time, timeSay); drawTimeline();
      }
      drawChecks(mr); cmdLine();
    }
    function cmdLine() {
      const o = opts(), all = commands(o), want = { stand: 'stand', skeleton: 'skeleton', mirror: 'bones', bones: 'bones', fingers: 'fingers', face: o.face ? 'picks' : 'weights', weights: o.strokes ? 'paint' : 'weights', moves: st.size !== 1 ? 'stand' : 'weights' }[st.step];
      const c = all.find((x) => x.step === want);
      pickCopy.hidden = !(o.face || o.strokes);
      cmd.textContent = c ? c.line : '';
      cmdHead.textContent = 'On ' + MACHINE + (st.step === 'moves' ? ': the rig the moves play on' : '');
      cmdSay.textContent = '';
    }
    function drawChecks(mr) {
      const parts = [];
      if (!rig || !rig.bones.length) parts.push('No skeleton');
      else {
        parts.push(rig.bones.length + ' bones');
        parts.push(mr.pairs ? (mr.off.length ? mr.off.length + ' pairs out of mirror' : 'mirror ok') : 'no pairs');
        if (rig.none != null) parts.push(rig.none ? rig.none + ' points on no bone' : 'every point on a bone');
      }
      checks.textContent = parts.join(', ') + '.';
      checks.dataset.off = String(mr.off.length);
    }
    function applyWeights() {
      if (st.weights && main.dataset.a3dWs === 'rig') weightsOn();
      else weightsOff();
      redraw();
    }
    function changed() { buildOverlay(); redraw(); draw(); }
    function redraw() { const s = stage(); placeOverlay(); if (s && s.redraw) s.redraw(); }

    function reset() { weightsOff(); dropOverlay(); dropDots(); restAt.clear(); st.base = null; st.size = 1; st.face = {}; st.skip = []; st.strokes = []; st.arm = ''; st.paint = false; readRig(); drawDots(); if (main.dataset.a3dWs === 'rig') { buildOverlay(); if (st.weights) applyWeights(); } draw(); redraw(); }
    doc.addEventListener('a3d:stage', (e) => {
      const what = e.detail && e.detail.what;
      if (what === 'piece') { st.pick = ''; reset(); }
      else if (what === 'release') { weightsOff(); dropOverlay(); dropDots(); restAt.clear(); st.base = null; st.size = 1; rig = null; }
      else if (what === 'move' || what === 'stop') { if (st.step === 'moves') drawTimeline(); const s = stage(); const r = sec.querySelector('.a3r-slide input[max="1.5"]'); if (s && r && what === 'move') s.stride = Number(r.value); }
    });
    function wsChanged() {
      const on = main.dataset.a3dWs === 'rig';
      if (on) { hookCanvas(); if (!rig) readRig(); if (st.size !== 1) setSize(st.size); if (!over) buildOverlay(); else paintOverlay(); if (st.weights) applyWeights(); drawDots(); draw(); }
      else { weightsOff(); dropOverlay(); dropDots(); sizeBack(); st.paint = false; st.arm = ''; }
      redraw();
    }
    if (typeof global.MutationObserver === 'function') new global.MutationObserver(wsChanged).observe(main, { attributes: true, attributeFilter: ['data-a3d-ws'] });
    const s0 = stage(); if (s0 && s0.frames) s0.frames.add(tick);
    else doc.addEventListener('a3d:stage', function once() { const s = stage(); if (s && s.frames && !s.frames.has(tick)) s.frames.add(tick); });
    readRig(); draw(); if (main.dataset.a3dWs === 'rig') wsChanged();
    api.page = { state: () => ({ step: st.step, add: st.add.slice(), tail: st.tail, mirror: st.mirror, fingers: st.fingers, weights: st.weights, pick: st.pick, size: st.size, face: Object.keys(st.face), skip: st.skip.slice(), strokes: st.strokes.length, picks: picksJson(st), bones: rig ? rig.bones.length : 0, overlay: !!(over && over.group.visible), preview: over ? over.prev.length : 0, none: rig ? rig.none : null, checks: checks.textContent, command: cmd.textContent }),
      go, place: (id, p, tip) => { st.arm = id; st.tipNext = !!tip; placePick({ x: p[0], y: p[1], z: p[2] }); }, paintAt: (p) => { const n = paintAt({ x: p[0], y: p[1], z: p[2] }); redraw(); draw(); return n; },
      set: (k, v) => { if (['pick', 'mode', 'brush', 'strength', 'eye', 'paint'].includes(k)) st[k] = v; if (k === 'size') setSize(v); draw(); }, say: (text) => { st.step = 'bones'; draw(); const f = sec.querySelector('.a3r-say'); f.querySelector('input').value = text; f.requestSubmit(); }, mirror };
  }

  const api = { WORDS, FILL, ITEMS, STEPS, SYM_TOL, FACE_POINTS, readWords, sideOf, twinOf, pairs, mirrorCheck, fingers, commands, kitName, picksJson, mount, page: null };
  return api;
});
