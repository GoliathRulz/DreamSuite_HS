// harness/amazing3d/studio/moves.js - GENERATED: the Character Rig Kit's moves: every clip a rigged model can play.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
export const VERSION = '1.53.0';
export function createKit(THREE, env = {}) {
{ const IBA = THREE.InterleavedBufferAttribute; if (IBA && !IBA.prototype.getComponent) IBA.prototype.getComponent = function (i, k) { const v = this.data.array[i * this.data.stride + this.offset + k]; return this.normalized ? THREE.MathUtils.denormalize(v, this.array) : v; }; }
const floor = env.floor || new THREE.Object3D();
let current = null, cfg = env.cfg || {};
const walk = { on: false, t: 0, speed: 1, stride: 1, line: 0.8, sway: 1, frozen: null, mix: 0, gait: 'walk' };
const GAITS = {
  walk: { rate: 0.95, hip: 24, swing: 52, load: 8, kick: 0, lean: 0, arm: 16, elbow: 10, elbowSw: 12, air: 0, tuck: 4, curl: 75 },
  jog: { rate: 1.35, hip: 28, swing: 85, load: 16, kick: 35, lean: 8, arm: 26, elbow: 66, elbowSw: 6, air: 0.04, tuck: 45, curl: 78 },
  run: { rate: 1.65, hip: 36, swing: 110, load: 20, kick: 60, lean: 14, arm: 34, elbow: 68, elbowSw: 5, air: 0.08, tuck: 50, curl: 78 } };
const ARM_FWD = 0.5, ARM_HAND_MAX = 90;
const gait = { ...GAITS.walk };

const bname = n => n.toLowerCase().replace(/[^a-z0-9]/g, '');
const WALK_NEEDS = ['pelvis', 'thighl', 'shinl', 'thighr', 'shinr'];
const WALK_ARM_OUT = 11, WALK_ARM_OUT_PROP = 19;   // degrees out from hanging straight down for a walking arm: clear of the hips, and of a prop hung there
function boneRest(root, reset) { root.traverse(o => { if (!o.isBone) return; const u = o.userData; if (!u.q00) { u.q00 = o.quaternion.clone(); u.p00 = o.position.clone(); } else if (reset) { o.quaternion.copy(u.q00); o.position.copy(u.p00); } }); }
function walkRig(root) {
  if (root.userData.walkRig !== undefined) return root.userData.walkRig;
  boneRest(root, true);
  const bones = {}; root.traverse(o => { if (o.isBone && !(bname(o.name) in bones)) bones[bname(o.name)] = o; });
  if (WALK_NEEDS.some(n => !bones[n])) return (root.userData.walkRig = null);
  root.updateMatrixWorld(true);
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), pq = new THREE.Quaternion();
  const j = (n) => { const b = bones[n]; if (!b) return null; b.parent.getWorldQuaternion(pq).invert();
    return { b, q0: b.quaternion.clone(), side: X.clone().applyQuaternion(pq), up: Y.clone().applyQuaternion(pq), fwd: Z.clone().applyQuaternion(pq) }; };
  const rig = { root, pelvis: j('pelvis'), spine: j('spine'), chest: j('chest'), neck: j('neck'), head: j('head'), legs: [], arms: [], tail: [] };
  for (const s of ['l', 'r']) {
    rig.legs.push({ thigh: j('thigh' + s), shin: j('shin' + s), foot: j('foot' + s), phase: s === 'l' ? 0 : Math.PI });
    rig.arms.push({ upper: j('upperarm' + s), fore: j('forearm' + s), hand: j('hand' + s), phase: s === 'l' ? Math.PI : 0, lower: 0,
      fingers: Object.keys(bones).filter(n => /^(finger|thumb)/.test(n) && n.endsWith(s)).map(n => ({ jt: j(n), thumb: n.startsWith('thumb'), n })) });
  }
  for (const a of rig.arms) if (a.fore && a.fore.side) { const sd = a.fore.side, y = sd.y; const p = new THREE.Vector3(sd.x, 0, sd.z); if (p.lengthSq() > 1e-6) { a.fore.side0 = sd.clone(); a.fore.side = p.normalize().multiplyScalar(sd.length()); } }
  for (const a of rig.arms) for (const fi of a.fingers) { if (!fi.jt) continue;
    const ch = [fi.jt.b]; while (ch.length < 3) { const k = ch[ch.length - 1].children.find(c => c.isBone); if (!k) break; ch.push(k); }
    const head = fi.n.replace(/\d([lr])$/, '1$1'), f1 = bones[head] || fi.jt.b;   // the finger's first joint sets the axis for all of it
    const c1 = [f1]; while (c1.length < 3) { const k = c1[c1.length - 1].children.find(c => c.isBone); if (!k) break; c1.push(k); }
    if (c1.length < 3) continue; const P = c1.map(b => b.getWorldPosition(new THREE.Vector3())), d1 = P[1].clone().sub(P[0]).normalize(), d2 = P[2].clone().sub(P[1]).normalize();
    const k = d2.clone().addScaledVector(d1, -d1.dot(d2)); if (k.length() < 0.08) continue;
    fi.jt.curl = d1.clone().cross(k).normalize().applyQuaternion(fi.jt.b.parent.getWorldQuaternion(new THREE.Quaternion()).invert()); }
  let sk = null; root.traverse(o => { if (!sk && o.isSkinnedMesh) sk = o.skeleton; });
  rig.helpers = [];
  for (const s of ['l', 'r']) for (const [hn, src] of [['hip', 'thigh'], ['knee', 'shin'], ['elbow', 'forearm']]) {
    const h = j(hn + s), sb = bones[src + s]; if (!h || !sb || !sk) continue;
    const ih = sk.bones.indexOf(h.b), ip = sk.bones.indexOf(h.b.parent); if (ih < 0 || ip < 0) continue;
    const m = sk.boneInverses[ip].clone().multiply(sk.boneInverses[ih].clone().invert()), pp = new THREE.Vector3(), ss = new THREE.Vector3();
    h.qr = new THREE.Quaternion(); m.decompose(pp, h.qr, ss); h.src = sb; rig.helpers.push(h);
  }
  rig.hung = []; const pel = bones.pelvis, box = new THREE.Box3(), c = new THREE.Vector3();
  for (const o of pel.children) {
    if (o.isBone || !/^prop/i.test(o.name)) continue;
    box.setFromObject(o); if (box.isEmpty()) continue; box.getCenter(c); pel.worldToLocal(c);
    const leg = rig.legs.find(l => Math.sign(l.thigh.b.position.x) === Math.sign(c.x) && Math.abs(c.x) > 0.02); if (!leg) continue;
    const hipY = leg.thigh.b.getWorldPosition(new THREE.Vector3()).y, thighLen = leg.shin.b.position.length() * root.scale.x;
    const k = Math.min(1, Math.max(0, (hipY - box.min.y) / (0.6 * thighLen))); if (k <= 0) continue;
    rig.hung.push({ o, p0: o.position.clone(), q0: o.quaternion.clone(), leg, k });
  }
  for (const a of rig.arms) {
    if (!a.upper || !a.fore) continue;
    const sh = a.upper.b.getWorldPosition(new THREE.Vector3()), el = a.fore.b.getWorldPosition(new THREE.Vector3());
    const out = Math.atan2(Math.abs(el.x - sh.x), sh.y - el.y) / D;
    const prop = rig.hung.some(h => Math.sign(h.leg.thigh.b.position.x) === Math.sign(el.x - sh.x));
    if (out > 15 && out < 75) a.lower = Math.max(0, out - (prop ? WALK_ARM_OUT_PROP : WALK_ARM_OUT)) * (el.x > sh.x ? -1 : 1);
    a.sx = el.x > sh.x ? 1 : -1;
    let held = false; if (a.hand) a.hand.b.traverse(o => { if (!o.isBone && /^prop/i.test(o.name)) held = true; });
    if (held) { a.held = true; a.lower = 0; }
  }
  for (let i = 1; bones['tail' + i]; i++) rig.tail.push(j('tail' + i));
  rig.wings = wingRig(root, bones); if (rig.wings) { rig.wingJ = rig.arms.map(a => [a.upper, a.fore, a.hand]); rig.wingHands = rig.arms.filter(a => a.fingers.length); rig.arms = [];
    const rqi = root.getWorldQuaternion(new THREE.Quaternion()).invert(); rig.wingW0 = rig.wingJ.map(ch => ch.map(jt => jt && rqi.clone().multiply(jt.b.getWorldQuaternion(new THREE.Quaternion())))); }   // wings fold (below), they never swing as arms
  if (rig.head) rig.headQ0 = rig.head.b.getWorldQuaternion(new THREE.Quaternion());   // the head's rest turn: lips and mouth follow it from here
  rig.neckJ = ['neck1', 'neck2', 'neck3'].map(n => [n, j(n)]).filter(x => x[1]); rig.jaw = j('jaw');
  const s0 = root.scale.x, y0 = root.position.y; root.position.y = 0; root.updateMatrixWorld(true);
  rig.ankle0 = ankleLow(rig) / s0; root.position.y = y0;
  rig.legLen = bones.thighl.getWorldPosition(new THREE.Vector3()).distanceTo(bones.shinl.getWorldPosition(new THREE.Vector3())) * 2 / s0;
  if (rig.head) { let eb = null; root.traverse(o => { if (!eb && o.isMesh && /^eyes?$/i.test(o.name)) eb = new THREE.Box3().setFromObject(o); });
    const k = rig.legLen / 0.9, rqq = root.getWorldQuaternion(new THREE.Quaternion());
    const lw = eb ? eb.getCenter(new THREE.Vector3()).add(new THREE.Vector3(0, -0.072 * k * root.scale.x, 0.012 * k * root.scale.x).applyQuaternion(rqq))
      : rig.head.b.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.02 * k, 0.1 * k).applyQuaternion(rqq));
    rig.lipsLocal = rig.head.b.worldToLocal(lw); }
  root.position.y = 0; root.updateMatrixWorld(true); rig.x0 = root.position.x;
  const wp = (jt) => root.worldToLocal(jt.b.getWorldPosition(new THREE.Vector3()));
  for (const l of rig.legs) {
    const ank = l.foot || l.shin, h0 = wp(l.thigh), a0 = wp(ank);
    turn(l.thigh, 0, 0, 5); root.updateMatrixWorld(true); const a1 = wp(ank); l.thigh.b.quaternion.copy(l.thigh.q0); root.updateMatrixWorld(true);
    l.dxd = (a1.x - a0.x) / 5; l.ax0 = Math.abs(a0.x); l.ank = ank;
    l.side = Math.sign(h0.x) || 1;
  }
  const rad = new Map(), segOf = new Map(); for (const l of rig.legs) for (const [x, y] of [[l.thigh, l.shin], [l.shin, l.foot]]) if (x && y) segOf.set(x.b, [x.b, y.b]);
  root.traverse(o => {
    if (!o.isSkinnedMesh) return; const sk = o.skeleton, pos = o.geometry.attributes.position, si = o.geometry.attributes.skinIndex, sw_ = o.geometry.attributes.skinWeight;
    if (!si || pos.count < 2000) return; const p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      let k = 0; for (let c = 1; c < 4; c++) if (sw_.getComponent(i, c) > sw_.getComponent(i, k)) k = c;
      const bn = sk.bones[si.getComponent(i, k)], sg = segOf.get(bn); if (!sg || sw_.getComponent(i, k) < 0.6) continue;
      (o.isSkinnedMesh ? o.getVertexPosition(i, p) : p.fromBufferAttribute(pos, i)).applyMatrix4(o.matrixWorld); sg[0].getWorldPosition(a); sg[1].getWorldPosition(b);
      (rad.get(bn) || rad.set(bn, []).get(bn)).push(segDist(p, a, b));
    }
  });
  for (const l of rig.legs) for (const jt of [l.thigh, l.shin]) { const d = (rad.get(jt.b) || []).sort((x, y) => x - y); jt.r = d.length ? d[d.length >> 1] / s0 : 0; }
  const trunkB = new Set([rig.pelvis, rig.spine, rig.chest, ...rig.legs.map(l => l.thigh)].filter(Boolean).map(jt => jt.b));
  rig.trunk = []; const fr = [];
  root.traverse(o => {
    if (!o.isSkinnedMesh || o.geometry.attributes.position.count < 2000 || /hand|paw/i.test(o.name)) return; const sk = o.skeleton, si = o.geometry.attributes.skinIndex, sw_ = o.geometry.attributes.skinWeight, pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 4) { let k = 0; for (let c = 1; c < 4; c++) if (sw_.getComponent(i, c) > sw_.getComponent(i, k)) k = c;
      if (trunkB.has(sk.bones[si.getComponent(i, k)])) rig.trunk.push([o, i]); }
  });
  for (const a of rig.arms) { if (!a.fore || !a.hand) continue; const d = [], A = a.fore.b.getWorldPosition(new THREE.Vector3()), B = a.hand.b.getWorldPosition(new THREE.Vector3()), p = new THREE.Vector3();
    root.traverse(o => { if (!o.isSkinnedMesh || o.geometry.attributes.position.count < 2000) return; const si = o.geometry.attributes.skinIndex, sw_ = o.geometry.attributes.skinWeight, pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 2) { let k = 0; for (let c = 1; c < 4; c++) if (sw_.getComponent(i, c) > sw_.getComponent(i, k)) k = c;
        if (o.skeleton.bones[si.getComponent(i, k)] === a.fore.b && sw_.getComponent(i, k) > 0.6) d.push(segDist((o.isSkinnedMesh ? o.getVertexPosition(i, p) : p.fromBufferAttribute(pos, i)).applyMatrix4(o.matrixWorld), A, B)); } });
    d.sort((x, y) => x - y); a.r = d.length ? d[d.length >> 1] / s0 : 0;
    let far = 0; a.tip = null;
    root.traverse(o => { if (!o.isMesh || !/hand|paw/i.test(o.name) || /paw/i.test(o.name) && !o.isSkinnedMesh) return; const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 3) { (o.isSkinnedMesh ? o.getVertexPosition(i, p) : p.fromBufferAttribute(pos, i)).applyMatrix4(o.matrixWorld); if (p.distanceTo(B) < 0.35 * s0 && p.distanceTo(B) > far && p.distanceTo(A) > A.distanceTo(B)) { far = p.distanceTo(B); a.tip = a.hand.b.worldToLocal(p.clone()); } } }); }
  root.position.y = y0;
  return (root.userData.walkRig = rig);
}
const _v = new THREE.Vector3();
function ankleLow(rig) { return Math.min(...rig.legs.map(l => (l.foot || l.shin).b.getWorldPosition(_v).y)); }
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), D = Math.PI / 180;
function turn(jt, side, up = 0, fwd = 0) {
  if (!jt) return; jt.b.quaternion.copy(jt.q0);
  if (fwd) jt.b.quaternion.premultiply(_q.setFromAxisAngle(jt.fwd, fwd * D));
  if (up) jt.b.quaternion.premultiply(_q.setFromAxisAngle(jt.up, up * D));
  if (side) jt.b.quaternion.premultiply(_q.setFromAxisAngle(jt.side, side * D));
}
const SKIRT_LOW = 0.15, SKIRT_KNEE = 45;
function longSkirt(rig) {
  if (rig.longSkirt !== undefined) return rig.longSkirt; rig.root.updateMatrixWorld(true); let low = Infinity; const v = new THREE.Vector3(), g0 = rig.root.getWorldPosition(new THREE.Vector3()).y;
  rig.root.traverse(o => { if (!o.isMesh || !/^part_/.test(o.name) || o.geometry.attributes.position.count < 800) return; const pa = o.geometry.attributes.position;
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < pa.count; i += 7) { vpos(o, i, v); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); } if (hi - lo > 0.4 * rig.legLen * rig.root.scale.x) low = Math.min(low, lo); });
  return (rig.longSkirt = low - g0 < SKIRT_LOW * rig.legLen * rig.root.scale.x); }
function walkPose(rig, t) {
  const m = walk.mix, st = walk.stride * m, P = t * Math.PI * 2;
  const sw = walk.sway * m, r = rig.root;
  turn(rig.pelvis, (2 + 0.5 * gait.lean) * m, -(5 + 3 * sw) * st * Math.sin(P), (3 + 4 * sw) * st * Math.cos(P));
  turn(rig.spine, gait.lean * m, (2 + sw) * st * Math.sin(P), -2 * sw * Math.cos(P)); turn(rig.chest, 0, (3 + 2 * sw) * st * Math.sin(P), -1.5 * sw * Math.cos(P));
  turn(rig.neck, -gait.lean * 0.6 * m, 0, -1.5 * st * Math.cos(P)); turn(rig.head, -1.5 * m * Math.cos(2 * P), 0, -1.5 * st * Math.cos(P));
  r.position.y = 0; r.position.x = rig.x0 - rig.legs[0].side * 0.045 * rig.legLen * r.scale.x * sw * Math.cos(P); r.updateMatrixWorld(true);
  const par = r.parent;
  let shinsOnly = !!rig.shinsOnly;
  for (let ln = walk.line * m, tries = 0; ; ln = Math.max(-WALK_WIDE * m, ln - 0.05 * m), tries++) {
  for (const l of rig.legs) {
    const p = P + l.phase, sw = Math.sin(p);
    const hip = gait.hip * st * sw;   // + forward
    let knee = 5 * m + gait.swing * st * Math.pow(Math.max(0, Math.cos(p - 0.35)), 1.6) + gait.load * st * Math.pow(Math.max(0, Math.sin(p - 1.2)), 2)
      + gait.kick * st * Math.pow(Math.max(0, Math.sin(-p + 0.4)), 2);   // a jog or run kicks the heel up behind
    if (longSkirt(rig)) knee = Math.min(knee, SKIRT_KNEE);   // in a gown the knee folds at most SKIRT_KNEE (L189)
    const ankle = hip - knee - 10 * st * sw + 14 * st * Math.pow(Math.max(0, -Math.sin(p + 0.5)), 3);
    const pass = Math.pow(Math.max(0, Math.cos(p)), 2), tx = l.side * l.ax0 * ((1 - ln) + WALK_PASS * ln * pass);
    let ad = l.ad || 0;
    for (let k = 0; k < 3; k++) {   // turned until the ankle is there (the hips have moved under it, so it is solved, not set)
      turn(l.thigh, -hip, 0, ad); turn(l.shin, knee); turn(l.foot, ankle, 0, -ad); r.updateMatrixWorld(true);
      const ax = (par ? par.worldToLocal(l.ank.b.getWorldPosition(_v)) : l.ank.b.getWorldPosition(_v)).x;
      const want = rig.x0 + tx * r.scale.x; if (Math.abs(l.dxd) < 1e-9) break;
      ad += Math.max(-8, Math.min(8, (want - ax) / (l.dxd * r.scale.x)));
    }
    l.ad = ad; l.hip = hip;
  }
  if (rig.legs.length !== 2 || legClearance(rig, shinsOnly) >= LEG_GAP) break;
  if (ln <= -WALK_WIDE * m || tries >= 24) { if (shinsOnly) break; shinsOnly = rig.shinsOnly = true; ln = walk.line * m + 0.05 * m; tries = 0; }
  }
  for (const h of rig.hung) { const t_ = h.leg.thigh, piv = t_.b.position; _q2.setFromAxisAngle(t_.side, -h.leg.hip * h.k * D);
    h.o.quaternion.copy(h.q0).premultiply(_q2); h.o.position.copy(h.p0).sub(piv).applyQuaternion(_q2).add(piv); }
  for (const a of rig.arms) {
    if (a.held) { for (const jt of [a.upper, a.fore, a.hand, ...(a.fingers || []).map(f => f.jt)]) if (jt) jt.b.quaternion.copy(jt.q0); continue; }   // L590: the grip too
    const p = P + a.phase, sw = Math.sin(p);
    turn(a.upper, -gait.arm * st * sw * (sw > 0 ? ARM_FWD : 1), -(a.sx || 0) * gait.tuck * m, a.lower * m); turn(a.fore, -(gait.elbow + gait.elbowSw * st * Math.max(0, sw)) * m);
    for (const f of a.fingers || []) curlFinger(a, f, gait.curl * (f.thumb ? 0.9 : 1) * m);
    if (rig.trunk && rig.trunk.length && a.fore && a.hand && m > 0) {
      let c = armClearance(rig, [a]), tk = gait.tuck, out = 0, sc = 1;
      for (let k = 0; k < ARM_TRIES && c < ARM_CLEAR + ARM_MARGIN; k++) {
        tk *= 0.7; out += ARM_STEP; sc *= 0.9;
        const tryOut = (sg) => { turn(a.upper, -gait.arm * st * sw * sc * (sw > 0 ? ARM_FWD : 1), -(a.sx || 0) * tk * m, (a.lower + sg * out) * m); return armClearance(rig, [a]); };
        const cp = tryOut(1), cn = tryOut(-1); c = Math.max(cp, cn); if (cp > cn) tryOut(1);
      }
    }
  }
  r.position.y = rig.ankle0 * r.scale.x - ankleLow(rig) + gait.air * m * rig.legLen * r.scale.x * (1 - Math.cos(2 * P)) / 2;
  tailWalk(rig, m, st, P);
  hipHelpers(rig); clothBend(rig);
}
const STORM = { huff: 0.8, turn: 1.0, stop: 0.6, len: 6, dt: 1 / 60, sway: 0.6, lock: 0.004, yaw: 180,
  gait: { rate: 1.3, hip: 22, swing: 60, load: 20, kick: 12, lean: 10, arm: 26, elbow: 34, elbowSw: 10, air: 0.015, tuck: 14, curl: 100 } };
const _sv1 = new THREE.Vector3(), _sv2 = new THREE.Vector3();
function stormBody(rig, t, ox, oz) {
  const S = STORM, r = rig.root, s = r.scale.x, t1 = S.huff, t2 = t1 + S.turn, t3 = S.len - S.stop;
  const m = t < t1 ? 0 : t < t2 ? ez((t - t1) / S.turn) : t < t3 ? 1 : 1 - ez(Math.min(1, (t - t3) / S.stop));
  const ph = Math.max(0, t - t1) * S.gait.rate, P = ph * Math.PI * 2;
  const g0 = { ...gait }, w0 = { mix: walk.mix, stride: walk.stride, sway: walk.sway };
  Object.assign(gait, S.gait); walk.mix = m; walk.stride = 1; walk.sway = S.sway;
  r.rotation.y = 0; walkPose(rig, ph % 1);
  const u = Math.min(1, t / t1), lift = t < t1 ? Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.08) / 0.42))) : 0;
  const puff = t < t2 ? Math.sin(Math.PI * Math.min(1, u / 0.7)) * (1 - m) : 0;
  const right = rig.legs.find(l => l.side < 0);
  if (lift > 0 && right) { const ad = right.ad || 0; turn(right.thigh, -40 * lift, 0, ad); turn(right.shin, 70 * lift); turn(right.foot, -30 * lift, 0, -ad); }
  const snap = t < t1 ? ez(Math.min(1, Math.max(0, (u - 0.55) / 0.2))) : t < t2 ? 1 - ez((t - t1) / S.turn) : 0;
  const heldA = rig.arms.find(a => a.held), dir = heldA ? -(heldA.sx || 1) : 1, both = heldA ? 0 : 1;
  const shake = t > t2 + 1.2 && t < t2 + 2.0 ? 12 * dir * (both ? Math.sin((t - t2 - 1.2) * Math.PI * 5) : Math.abs(Math.sin((t - t2 - 1.2) * Math.PI * 5))) * Math.sin((t - t2 - 1.2) / 0.8 * Math.PI) : 0;
  turn(rig.chest, -6 * puff, (3 + 2 * S.sway) * walk.stride * m * Math.sin(P), -1.5 * S.sway * Math.cos(P));
  turn(rig.head, -10 * puff + 8 * m - 1.5 * m * Math.cos(2 * P), 28 * dir * snap + shake, -1.5 * m * Math.cos(P));
  const down = Math.max(m, Math.min(1, t / 0.3));
  if (m < 1) for (const a of rig.arms) { if (a.held || !a.upper) continue; const sw = Math.sin(P + a.phase);
    let out = 0; const put = () => { turn(a.upper, -S.gait.arm * m * sw * (sw > 0 ? ARM_FWD : 1) - 6 * puff, -(a.sx || 0) * S.gait.tuck * m, (a.lower + out) * down);
      turn(a.fore, -(S.gait.elbow + S.gait.elbowSw * m * Math.max(0, sw)) * down); };
    put(); if (rig.trunk && rig.trunk.length && a.fore && a.hand) for (let k = 0; k < ARM_TRIES && armClearance(rig, [a]) < ARM_CLEAR + ARM_MARGIN; k++) { out += ARM_STEP; put(); } }
  const fist = Math.min(1, t / 0.3);
  for (const a of rig.arms) { if (a.held) continue; for (const f of a.fingers || []) curlFinger(a, f, Math.max(S.gait.curl * m, 95 * fist) * (f.thumb ? 0.9 : 1)); }
  hipHelpers(rig); clothBend(rig);
  r.position.y = rig.ankle0 * s - ankleLow(rig) + S.gait.air * m * rig.legLen * s * (1 - Math.cos(2 * P)) / 2;
  r.rotation.y = S.yaw * D * (t < t1 ? 0 : t < t2 ? ez((t - t1) / S.turn) : 1);
  r.position.x += ox; r.position.z = oz; r.updateMatrixWorld(true);
  Object.assign(gait, g0); Object.assign(walk, w0);
  const pw = rig.pelvis.b.getWorldPosition(_sv1); floor.position.set(pw.x, 0.001, pw.z);
}
function stormFoot(rig) { const par = rig.root.parent, ys = rig.legs.map(l => (l.foot || l.shin).b.getWorldPosition(_sv2).y); return { ys, at: k => { const p = (rig.legs[k].foot || rig.legs[k].shin).b.getWorldPosition(_sv2); return par ? par.worldToLocal(p) : p; } }; }
function stormTab(rig) {
  if (rig.stormTab) return rig.stormTab;
  const S = STORM, n = Math.ceil(S.len / S.dt) + 1, tab = new Float32Array(n * 2), lk = S.lock * rig.root.scale.x; let ox = 0, oz = 0, k = -1, fx = 0, fz = 0;
  for (let i = 0; i < n; i++) {
    stormBody(rig, Math.min(S.len, i * S.dt), ox, oz); const F = stormFoot(rig);
    let lo = F.ys.indexOf(Math.min(...F.ys)); if (k >= 0 && F.ys[k] - F.ys[lo] < lk) lo = k;   // the planted foot stays planted until the other is clearly lower
    if (lo === k) { const p = F.at(k); ox += fx - p.x; oz += fz - p.z; rig.root.position.x += fx - p.x; rig.root.position.z = oz; rig.root.updateMatrixWorld(true); }
    const p = F.at(lo); k = lo; fx = p.x; fz = p.z; tab[2 * i] = ox; tab[2 * i + 1] = oz;
  }
  return (rig.stormTab = tab);
}
function stormPose(rig, t) {
  const S = STORM, tab = stormTab(rig), x = Math.max(0, Math.min(S.len, t)) / S.dt, i = Math.min(Math.floor(x), tab.length / 2 - 2), u = x - i;
  stormBody(rig, Math.max(0, Math.min(S.len, t)), lerp(tab[2 * i], tab[2 * i + 2], u), lerp(tab[2 * i + 1], tab[2 * i + 3], u));
}
function stormStop(root) { const rig = root && root.userData.walkRig; walkRest(root); if (rig) { root.rotation.y = 0; root.position.x = rig.x0 || 0; root.position.z = 0; } floor.position.set(0, 0.001, 0); }
const TAIL_LIFT = 30, TAIL_CURL = 9, TAIL_CLEAR = 0.25, _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function segDist(p, a, b) { _c.subVectors(b, a); const t = Math.max(0, Math.min(1, _c.dot(_b.subVectors(p, a)) / Math.max(_c.lengthSq(), 1e-12))); return _b.copy(a).addScaledVector(_c, t).distanceTo(p); }
function tailClearance(rig) {
  rig.root.updateMatrixWorld(true); let d = Infinity;
  const segs = rig.legs.flatMap(l => [[l.thigh, l.shin], [l.shin, l.foot]]).filter(([x, y]) => x && y)
    .map(([x, y]) => [x.b.getWorldPosition(new THREE.Vector3()), y.b.getWorldPosition(new THREE.Vector3())]);
  for (const jt of rig.tail.slice(1)) { jt.b.getWorldPosition(_a); for (const [x, y] of segs) d = Math.min(d, segDist(_a, x, y)); }
  return d;
}
const LEG_CLEAR = 0, WALK_PASS = 0.55, LEG_GAP = 0.006, LEG_ROOT = 0.25, WALK_WIDE = 0.6;
const FOLD_DEG = 60, FOLD_MAX = Infinity;
function foldPrep(o) {
  if (o.userData.fold) return o.userData.fold;
  const g = o.geometry, ix = g.index, n = g.attributes.position.count, tri = ix ? ix.count / 3 : n / 3, at = (k) => ix ? ix.getX(k) : k;
  const em = new Map(), pairs = [], T = new Uint32Array(tri * 3);
  for (let t = 0; t < tri; t++) for (let e = 0; e < 3; e++) T[t * 3 + e] = at(t * 3 + e);
  for (let t = 0; t < tri; t++) for (let e = 0; e < 3; e++) {
    const a = T[t * 3 + e], b = T[t * 3 + (e + 1) % 3], key = a < b ? a * n + b : b * n + a, o2 = em.get(key);
    if (o2 === undefined) em.set(key, t); else pairs.push(o2, t, a);
  }
  const P = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const dom = new Int32Array(n); for (let i = 0; i < n; i++) { let k = 0; for (let c = 1; c < 4; c++) if (sw.getComponent(i, c) > sw.getComponent(i, k)) k = c; dom[i] = si.getComponent(i, k); }
  const ar = new Float32Array(tri), q = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let t = 0; t < tri; t++) { for (let e = 0; e < 3; e++) q[e].fromBufferAttribute(P, T[t * 3 + e]); ar[t] = q[1].sub(q[0]).cross(q[2].sub(q[0])).length(); }
  const med = Float32Array.from(ar).sort()[tri >> 1], keep = [];
  for (let k = 0; k < pairs.length; k += 3) if (ar[pairs[k]] > med * 0.05 && ar[pairs[k + 1]] > med * 0.05) keep.push(pairs[k], pairs[k + 1], pairs[k + 2]);
  const f = { T, pairs: Int32Array.from(keep), dom, n, tri };
  f.rest = foldAngles(f, i => _a.fromBufferAttribute(P, i)); return (o.userData.fold = f);
}
function foldAngles(f, get) {
  const N = new Float32Array(f.tri * 3), p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], u = new THREE.Vector3(), w = new THREE.Vector3();
  for (let t = 0; t < f.tri; t++) { for (let e = 0; e < 3; e++) p[e].copy(get(f.T[t * 3 + e]));
    u.subVectors(p[1], p[0]).cross(w.subVectors(p[2], p[0])).normalize(); N[t * 3] = u.x; N[t * 3 + 1] = u.y; N[t * 3 + 2] = u.z; }
  const A = new Float32Array(f.pairs.length / 3);
  for (let k = 0; k < A.length; k++) { const a = f.pairs[k * 3] * 3, b = f.pairs[k * 3 + 1] * 3;
    A[k] = Math.acos(Math.max(-1, Math.min(1, N[a] * N[b] + N[a + 1] * N[b + 1] + N[a + 2] * N[b + 2]))) / D; }
  return A;
}
function jointFolds(root, where) {
  const out = {}; root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isSkinnedMesh || o.geometry.attributes.position.count < 2000) return;
    const f = foldPrep(o), v = new THREE.Vector3(), now = foldAngles(f, i => o.getVertexPosition(i, v));
    for (let k = 0; k < now.length; k++) if (now[k] - f.rest[k] > FOLD_DEG) { const bn = o.skeleton.bones[f.dom[f.pairs[k * 3 + 2]]].name; out[bn] = (out[bn] || 0) + 1;
      if (where) (where[bn] = where[bn] || []).push(o.getVertexPosition(f.pairs[k * 3 + 2], v).applyMatrix4(o.matrixWorld).toArray().map(x => +x.toFixed(3)).concat([+(now[k] - f.rest[k]).toFixed(0), +f.rest[k].toFixed(0)])); }
  });
  return out;
}
function legClearance(rig, shins = false) {
  rig.root.updateMatrixWorld(true);
  const seg = (l) => (shins ? [[l.shin, l.foot]] : [[l.thigh, l.shin], [l.shin, l.foot]]).filter(([x, y]) => x && y).map(([x, y]) => [x.b.getWorldPosition(new THREE.Vector3()), y.b.getWorldPosition(new THREE.Vector3())]);
  const A = seg(rig.legs[0]), B = seg(rig.legs[1]); let d = Infinity;
  const RA = shins ? [rig.legs[0].shin.r] : [rig.legs[0].thigh.r, rig.legs[0].shin.r], RB = shins ? [rig.legs[1].shin.r] : [rig.legs[1].thigh.r, rig.legs[1].shin.r], s = rig.root.scale.x;
  const top = (p, q, i) => i || shins ? p : new THREE.Vector3().lerpVectors(p, q, LEG_ROOT);
  A.forEach(([a0, a1], i) => B.forEach(([b0, b1], k) => { const a0_ = top(a0, a1, i), b0_ = top(b0, b1, k); for (let n = 0; n <= 8; n++) { _a.lerpVectors(a0_, a1, n / 8); d = Math.min(d, segDist(_a, b0_, b1) - (RA[i] + RB[k]) * s); } }));
  return d / (rig.legLen * s);
}
const ARM_CLEAR = 0, ARM_MARGIN = 0.01, ARM_TRIES = 12, ARM_STEP = 5;
function armClearance(rig, only = null) {
  rig.root.updateMatrixWorld(true); const s = rig.root.scale.x, P = rig.trunk.map(([o, i]) => o.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(o.matrixWorld));
  let d = Infinity; const A = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Vector3();
  for (const a of only || rig.arms) { if (!a.fore || !a.hand) continue; a.fore.b.getWorldPosition(A); a.hand.b.getWorldPosition(B);
    const C = a.tip ? a.hand.b.localToWorld(a.tip.clone()) : B.clone().sub(A).multiplyScalar(0.5).add(B);   // forearm, then the hand to its fingertips
    for (let n = 0; n <= 14; n++) { if (n <= 7) q.lerpVectors(A, B, n / 7); else q.lerpVectors(B, C, (n - 7) / 7);
      let m = Infinity; for (const p of P) { const e = p.distanceToSquared(q); if (e < m) m = e; } d = Math.min(d, Math.sqrt(m) - a.r * s * (n <= 7 ? 1 : 0.7)); } }
  return d / (rig.legLen * s);
}
function tailWalk(rig, m, st, P) { tailLife(rig, { m, st, P }); }
const TAIL_GAP = 0.03, TAIL_STEP = 8, TAIL_TRIES = 16, TAIL_IDLE = 12, TAIL_SWAY = 7;
function tailPrep(rig) {
  if (rig.tailPts) return rig.tailPts;
  const tb = new Set(rig.tail.map(jt => jt.b)), s0 = rig.root.scale.x, P = [], R = [], root0 = rig.tail[0].b.getWorldPosition(new THREE.Vector3());
  const tip = rig.tail[rig.tail.length - 1].b.getWorldPosition(new THREE.Vector3()); let len = 0;
  for (let i = 1; i < rig.tail.length; i++) len += rig.tail[i].b.getWorldPosition(_a).distanceTo(rig.tail[i - 1].b.getWorldPosition(_b));
  len += len / Math.max(1, rig.tail.length - 1) + tip.distanceTo(root0) * 0;   // the last bone's own length
  const segs = rig.tail.map(jt => jt.b.getWorldPosition(new THREE.Vector3()));
  rig.root.traverse(o => {
    if (!o.isSkinnedMesh || /hand|paw/i.test(o.name)) return; const sk = o.skeleton, si = o.geometry.attributes.skinIndex, sw_ = o.geometry.attributes.skinWeight, n = o.geometry.attributes.position.count, v = new THREE.Vector3();
    for (let i = 0; i < n; i += n > 6000 ? 3 : 1) { let k = 0, tw = 0; for (let c = 0; c < 4; c++) { if (sw_.getComponent(i, c) > sw_.getComponent(i, k)) k = c; if (tb.has(sk.bones[si.getComponent(i, c)])) tw += sw_.getComponent(i, c); }
      o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
      if (tw > 0.5) {   // the tail's thickness: points beside a tail bone (not past its ends) and their distance from it
        for (let q = 0; q + 1 < segs.length; q++) { _c.subVectors(segs[q + 1], segs[q]); const f = _c.dot(_b.subVectors(v, segs[q])) / Math.max(_c.lengthSq(), 1e-12);
          if (f > 0.1 && f < 0.9) { R.push(segDist(v, segs[q], segs[q + 1])); break; } } continue; }
      if (v.distanceTo(root0) < len * 1.15 + 0.05 * s0) P.push([o, i]); }
  });
  for (let k = 2; P.length > 1600; k++) { const q = P.filter((_, i) => i % k === 0); if (q.length < 800) break; P.splice(0, P.length, ...q); }   // a few thousand points are enough to keep a tail clear
  R.sort((x, y) => x - y); rig.tailR = R.length ? R[R.length >> 1] / s0 : 0.02; rig.tailLen = len / s0;
  return (rig.tailPts = P);
}
function tailWorld(rig) { rig.root.updateMatrixWorld(true); const W = tailPrep(rig).map(([o, i]) => o.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(o.matrixWorld));
  W.boxes = []; moveGroup.updateMatrixWorld(true); moveGroup.traverse(o => { if (o.isMesh && o.geometry && shownUp(o)) W.boxes.push(new THREE.Box3().setFromObject(o)); });
  return W; }
function shownUp(o) { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; }
function boxGap(b, q) {   // metres from a box's surface, under 0 inside it
  const dx = Math.max(b.min.x - q.x, 0, q.x - b.max.x), dy = Math.max(b.min.y - q.y, 0, q.y - b.max.y), dz = Math.max(b.min.z - q.z, 0, q.z - b.max.z);
  if (dx || dy || dz) return Math.hypot(dx, dy, dz);
  return -Math.min(q.x - b.min.x, b.max.x - q.x, q.y - b.min.y, b.max.y - q.y, q.z - b.min.z, b.max.z - q.z); }
function tailGap(rig, W = null) {
  if (!W) W = tailWorld(rig); rig.root.updateMatrixWorld(true); const s = rig.root.scale.x;
  const J = rig.tail.map(jt => jt.b.getWorldPosition(new THREE.Vector3())), Q = [];
  for (let i = 1; i < J.length; i++) { Q.push(J[i]); if (i > 1) Q.push(J[i].clone().add(J[i - 1]).multiplyScalar(0.5)); }
  if (J.length > 1) Q.push(J[J.length - 1].clone().multiplyScalar(2).sub(J[J.length - 2]).lerp(J[J.length - 1], 0.5));   // the last bone, out past its joint
  let d = Infinity; for (const q of Q) for (const w of W) { const e = w.distanceToSquared(q); if (e < d) d = e; }
  d = Math.sqrt(d); for (const b of W.boxes || []) for (const q of Q) d = Math.min(d, boxGap(b, q));
  return d - rig.tailR * s;
}
const SWAY_RE = /^(stem|antenna|feeler|frond|tendril|whisker|plume|sprout|leaf|coil|bell)(\d+)(\.?[LR])?$/i, SWAY_DEG = 9, SWAY_WALK = 14, SWAY_RATE = 0.45, SWAY_GAIN = { coil: 0.45, bell: 0.5 };
function swayPrep(rig) {
  if (rig.sway) return rig.sway; const ch = new Map();
  rig.root.traverse(o => { if (!o.isBone) return; const m = SWAY_RE.exec(o.name); if (!m) return; const k = m[1].toLowerCase() + (m[3] ? '.' + m[3].replace('.', '').toUpperCase() : '');
    if (!ch.has(k)) ch.set(k, []); if (!ch.get(k).some(x => x.b.name === o.name)) ch.get(k).push({ b: o, n: +m[2], q0: o.quaternion.clone() }); });
  rig.sway = [...ch.entries()].map(([k, c], i) => ({ k, c: c.sort((x, y) => x.n - y.n), ph: i * 1.7 })); return rig.sway; }
function swayLife(rig, o = {}) {
  const S = swayPrep(rig); if (!S.length) return; const m = o.m || 0, t = o.t ?? ((o.P || 0) / (2 * Math.PI)), q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
  for (const { k: nm, c, ph } of S) c.forEach((j, i) => { const k = (nm.startsWith('coil') || nm.startsWith('bell')) ? 1 : (i + 1) / c.length, a = (SWAY_DEG * (1 - m) + SWAY_WALK * m) * k * (SWAY_GAIN[nm.replace(/\..*/, '')] || 1) * D;
    j.b.quaternion.copy(j.q0).multiply(q.setFromAxisAngle(X, a * Math.sin(2 * Math.PI * SWAY_RATE * t * (1 + m) - i * 0.7 + ph)))
      .multiply(q.setFromAxisAngle(Z, 0.6 * a * Math.sin(2 * Math.PI * SWAY_RATE * 0.8 * t * (1 + m) - i * 0.9 + ph + 1))); }); }
const TAIL_MAX = 80, TAIL_AHEAD = 0;
function tailFwd(rig) {   // the body's forward, as the pelvis faces now
  const p = rig.pelvis, pq = p.b.parent.getWorldQuaternion(new THREE.Quaternion()), d = p.b.quaternion.clone().multiply(p.q0.clone().invert());
  return p.fwd.clone().applyQuaternion(d).applyQuaternion(pq).normalize(); }
function tailAhead(rig) {
  if (!rig.tail.length || !rig.pelvis) return -Infinity; rig.root.updateMatrixWorld(true);
  const f = tailFwd(rig), P0 = rig.pelvis.b.getWorldPosition(new THREE.Vector3()), J = rig.tail.map(jt => jt.b.getWorldPosition(new THREE.Vector3()));
  if (J.length > 1) J.push(J[J.length - 1].clone().multiplyScalar(2).sub(J[J.length - 2]));   // the tip, past the last joint
  let a = -Infinity; for (let i = 1; i < J.length; i++) a = Math.max(a, J[i].sub(P0).dot(f)); return a; }
function tailLife(rig, o = {}) {
  swayLife(rig, o);
  if (!rig.tail.length) return; const m = o.m || 0, st = o.st || 0, P = o.P || 0, t = o.t ?? (P / (2 * Math.PI)), s = rig.root.scale.x;
  const need = TAIL_GAP * rig.legLen * s, needLeg = m ? TAIL_CLEAR * rig.legLen * s / 2 : -Infinity;
  const base = TAIL_IDLE + (TAIL_LIFT - TAIL_IDLE) * m, idle = TAIL_SWAY * (1 - m) * Math.sin(t * 2 * Math.PI * 0.35);
  const W = tailWorld(rig);
  const pose = (lift, k) => rig.tail.forEach((jt, i) => turn(jt, (i === 0 ? lift : TAIL_CURL * (0.5 + m * 0.5) + (k ? TAIL_STEP * 0.25 : 0)) + 3 * m * Math.sin(2 * P - i * 0.6),
      (6 + 4 * i) * st * Math.sin(P - 0.7 - i * 0.55) + idle * (0.4 + 0.25 * i) * Math.sin(-i * 0.5 + t * 2 * Math.PI * 0.35)));
  let best = null;
  for (let lift = base, k = 0; k < TAIL_TRIES && lift <= Math.max(base, TAIL_MAX); k++, lift += TAIL_STEP) {
    pose(lift, k); if (tailAhead(rig) > TAIL_AHEAD * s) continue;
    const g = tailGap(rig, W); if (g >= need && tailClearance(rig) >= needLeg) return;
    if (!best || g > best.g) best = { lift, k, g };
  }
  if (best) pose(best.lift, best.k); else pose(base, 0);
}
const CLOTH_NEAR = 0.12, CLOTH_TOL = 0.002, CLOTH_HOPS = 2, CLOTH_RIM = 0.025, CLOTH_RIM_TOL = 0.006;   // skin within CLOTH_RIM of a leg's length of an opening (a neckline, a cuff) may rise CLOTH_RIM_TOL metres over it as a shoulder rolls, as real cloth lifts there
const CLOTH_OFF = /glass|spectacle|goggle|monocle|lens|visor|earring|necklace|pendant|bracelet|brooch|chain|bangle|piercing/i;
function clothMeshes(root) { const C = [], B = []; root.traverse(o => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return; const n = o.geometry.attributes.position.count;
  if (/^part_/.test(o.name)) { if (n >= 300 && !/^(tube|ellipsoid)$/.test(o.userData.kind || '') && !CLOTH_OFF.test(o.name)) C.push(o); }   /* a bead string or a stud lies on the skin; it covers none; 300 points, not 800, so a base body's underwear (about 400) is checked too (L280) */ else if (n >= 200 && !/tail|^limb_|^shape_/i.test(o.name) && o.visible) B.push(o); }); return { C, B }; }   // paws and hands too: Amber's white paw came out of her hem
function vpos(o, i, v) { return (o.isSkinnedMesh ? o.getVertexPosition(i, v) : v.fromBufferAttribute(o.geometry.attributes.position, i)).applyMatrix4(o.matrixWorld); }
function clothPosed(o) {   // posed points, their normals (from the posed faces) and which lie on an open edge (a hem, a neckline, a vent)
  const g = o.geometry, n = g.attributes.position.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), v = new THREE.Vector3(), ix = g.index;
  o.updateMatrixWorld(true); for (let i = 0; i < n; i++) { vpos(o, i, v); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
  const t = ix ? ix.count / 3 : n / 3, at = (k) => ix ? ix.getX(k) : k, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < t; f++) { const i0 = at(f * 3), i1 = at(f * 3 + 1), i2 = at(f * 3 + 2);
    a.fromArray(P, i0 * 3); b.fromArray(P, i1 * 3).sub(a); c.fromArray(P, i2 * 3).sub(a); b.cross(c);
    for (const i of [i0, i1, i2]) { N[i * 3] += b.x; N[i * 3 + 1] += b.y; N[i * 3 + 2] += b.z; } }
  for (let i = 0; i < n; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l; }
  if (!o.userData.clothEdge) {   // an open edge's normal says nothing about inside; points there are not judged by it
    const key = (x, y, z) => Math.round(x * 2000) + ',' + Math.round(y * 2000) + ',' + Math.round(z * 2000), pa = g.attributes.position, id = new Int32Array(n), m = new Map();
    for (let i = 0; i < n; i++) { const k = key(pa.getX(i), pa.getY(i), pa.getZ(i)); if (!m.has(k)) m.set(k, i); id[i] = m.get(k); }
    const ec = new Map(); for (let f = 0; f < t; f++) for (let e = 0; e < 3; e++) { const p = id[at(f * 3 + e)], q = id[at(f * 3 + (e + 1) % 3)], k = p < q ? p * n + q : q * n + p; ec.set(k, (ec.get(k) || 0) + 1); }
    const ed = new Uint8Array(n); for (const [k, c_] of ec) if (c_ === 1) { ed[Math.floor(k / n)] = 1; ed[k % n] = 1; }
    for (let i = 0; i < n; i++) if (ed[id[i]]) ed[i] = 1; o.userData.clothEdge = ed; }
  if (!o.userData.clothTri) o.userData.clothTri = ix ? Uint32Array.from(ix.array) : Uint32Array.from({ length: n }, (_, k) => k);
  return { P, N, n, edge: o.userData.clothEdge, tri: o.userData.clothTri }; }
function clothNear(Q, x, y, z, M) { let d = Infinity, k = -1; const P = Q.P; for (let i = 0; i < Q.n; i++) { if (M && !M[i]) continue; const dx = P[i * 3] - x, dy = P[i * 3 + 1] - y, dz = P[i * 3 + 2] - z, e = dx * dx + dy * dy + dz * dz; if (e < d) { d = e; k = i; } } return [k, Math.sqrt(d)]; }
function clothSide(Q, v, M) { const [k, d] = clothNear(Q, v.x, v.y, v.z, M); if (k < 0) return [-1, Infinity]; if (Q.edge[k]) return [-1, d];
  return [(v.x - Q.P[k * 3]) * Q.N[k * 3] + (v.y - Q.P[k * 3 + 1]) * Q.N[k * 3 + 1] + (v.z - Q.P[k * 3 + 2]) * Q.N[k * 3 + 2], d]; }
const HIDE_RIM = 0.008, HIDE_RIM_ARM = 0.035, HIDE_REACH = 0.025;   // of a leg's length: the hem margin, and how far out a ray may meet the piece (no further, or an inner thigh meets the other leg's shorts)
function faceNormals(o) {   // each point's normal as posed now, from its faces (area weighted)
  const full = o.userData.fullIndex || o.geometry.index, n = o.geometry.attributes.position.count, SN = new Float32Array(n * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < full.count; f += 3) { const i0 = full.getX(f), i1 = full.getX(f + 1), i2 = full.getX(f + 2); vpos(o, i0, a); vpos(o, i1, b); vpos(o, i2, c); b.sub(a); c.sub(a); b.cross(c); for (const q of [i0, i1, i2]) { SN[q * 3] += b.x; SN[q * 3 + 1] += b.y; SN[q * 3 + 2] += b.z; } }
  return SN; }
function clothBox(Q) { const P = Q.P, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < b[k]) b[k] = P[i + k]; if (P[i + k] > b[k + 3]) b[k + 3] = P[i + k]; } return b; }
function rayGrid(Q) {   // the piece's faces binned in a grid of cells a 32nd of its size, so a short ray tests only the faces near it (L595)
  const P = Q.P, T = Q.tri, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < lo[k]) lo[k] = P[i + k]; if (P[i + k] > hi[k]) hi[k] = P[i + k]; }
  const c = Math.max(1e-3, Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 32), m = new Map(), key = (x, y, z) => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
  for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3, r0 = [], r1 = [];
    for (let k = 0; k < 3; k++) { r0.push(Math.floor((Math.min(P[a + k], P[b + k], P[d + k]) - lo[k]) / c)); r1.push(Math.floor((Math.max(P[a + k], P[b + k], P[d + k]) - lo[k]) / c)); }
    for (let x = r0[0]; x <= r1[0]; x++) for (let y = r0[1]; y <= r1[1]; y++) for (let z = r0[2]; z <= r1[2]; z++) { const q = key(x, y, z); let l = m.get(q); if (!l) m.set(q, l = []); l.push(t); } }
  return { lo, c, m, key, seen: new Uint32Array(T.length / 3), stamp: 0 }; }
function rayMeets(Q, v, dir, reach) {   // does a ray from v along dir meet one of the piece's faces within reach (either side)
  const P = Q.P, A0 = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), pv = new THREE.Vector3(), tv = new THREE.Vector3(), qv = new THREE.Vector3(), T = Q.tri;
  const G = Q.grid || (Q.grid = rayGrid(Q)), st = ++G.stamp, e = [v.x + dir.x * reach, v.y + dir.y * reach, v.z + dir.z * reach], s = [v.x, v.y, v.z], r0 = [], r1 = [];
  for (let k = 0; k < 3; k++) { r0.push(Math.floor((Math.min(s[k], e[k]) - G.lo[k]) / G.c)); r1.push(Math.floor((Math.max(s[k], e[k]) - G.lo[k]) / G.c)); }
  for (let x = r0[0]; x <= r1[0]; x++) for (let y = r0[1]; y <= r1[1]; y++) for (let z = r0[2]; z <= r1[2]; z++) { const l = G.m.get(G.key(x, y, z)); if (!l) continue;
    for (const t of l) { if (G.seen[t / 3] === st) continue; G.seen[t / 3] = st;
      A0.fromArray(P, T[t] * 3); e1.fromArray(P, T[t + 1] * 3).sub(A0); e2.fromArray(P, T[t + 2] * 3).sub(A0);
      pv.crossVectors(dir, e2); const det = e1.dot(pv); if (Math.abs(det) < 1e-12) continue; const inv = 1 / det; tv.subVectors(v, A0);
      const u = tv.dot(pv) * inv; if (u < 0 || u > 1) continue; qv.crossVectors(tv, e1); const w = dir.dot(qv) * inv; if (w < 0 || u + w > 1) continue;
      const h = e2.dot(qv) * inv; if (h > 1e-6 && h <= reach) return true; } }
  return false; }
function clothHide(rig) {
  const { C, B } = clothMeshes(rig.root), s = rig.root.scale.x, near = CLOTH_NEAR * rig.legLen * s, rim = HIDE_RIM * rig.legLen * s, v = new THREE.Vector3();
  rig.root.updateMatrixWorld(true); const CV = C.filter(o => o.visible), QS = CV.map(clothPosed), EI = QS.map(Q => { const r = []; for (let i = 0; i < Q.n; i++) if (Q.edge[i]) r.push(i); return r; });
  const ARMB = /^(upper_?arm|fore_?arm|elbow|hand|wrist)/i, armPt = (o, i) => { if (!o.isSkinnedMesh) return false; const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight; let w = 0; for (let c = 0; c < 4; c++) if (ARMB.test(o.skeleton.bones[si.getComponent(i, c)].name)) w += sw.getComponent(i, c); return w > 0.5; };
  const EA = EI.map((E, c) => E.filter(j => armPt(CV[c], j))), EO = EI.map((E, c) => E.filter(j => !armPt(CV[c], j))), rimA = HIDE_RIM_ARM * rig.legLen * s;   // a sleeve's cuff is an arm opening; its neckline is not
  let hid = 0;
  for (const o of B) { const g = o.geometry; if (!g.index) continue; if (!o.userData.fullIndex) o.userData.fullIndex = g.index; const full = o.userData.fullIndex, n = g.attributes.position.count, deep = new Uint8Array(n);
    const SN = new Float32Array(n * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), cc = new THREE.Vector3();
    for (let f = 0; f < full.count; f += 3) { const i0 = full.getX(f), i1 = full.getX(f + 1), i2 = full.getX(f + 2); vpos(o, i0, a); vpos(o, i1, b); vpos(o, i2, cc); b.sub(a); cc.sub(a); b.cross(cc); for (const q of [i0, i1, i2]) { SN[q * 3] += b.x; SN[q * 3 + 1] += b.y; SN[q * 3 + 2] += b.z; } }
    if (QS.length) for (let i = 0; i < n; i++) { vpos(o, i, v);
      for (let c = 0; c < QS.length; c++) { const Q = QS[c], B_ = Q.bb || (Q.bb = clothBox(Q)); if (v.x < B_[0] - near || v.x > B_[3] + near || v.y < B_[1] - near || v.y > B_[4] + near || v.z < B_[2] - near || v.z > B_[5] + near) continue;   // a piece wholly further than near is not searched point by point
        const [k, d] = clothNear(Q, v.x, v.y, v.z); if (d > near) continue;
        const behind = !Q.edge[k] && (v.x - Q.P[k * 3]) * Q.N[k * 3] + (v.y - Q.P[k * 3 + 1]) * Q.N[k * 3 + 1] + (v.z - Q.P[k * 3 + 2]) * Q.N[k * 3 + 2] < 0;
        a.set(SN[i * 3], SN[i * 3 + 1], SN[i * 3 + 2]).normalize();
        if (!rayMeets(Q, v, a, (behind ? CLOTH_NEAR : HIDE_REACH) * rig.legLen * s)) continue;
        const ed = (L) => { let e = Infinity; for (const j of L) { const f = (Q.P[j * 3] - v.x) ** 2 + (Q.P[j * 3 + 1] - v.y) ** 2 + (Q.P[j * 3 + 2] - v.z) ** 2; if (f < e) e = f; } return Math.sqrt(e); };
        if (ed(EO[c]) > rim && ed(EA[c]) > rimA) { deep[i] = 1; break; } } }
    const keep = []; for (let k = 0; k < full.count; k += 3) { const a = full.getX(k), b = full.getX(k + 1), c = full.getX(k + 2); if (deep[a] && deep[b] && deep[c]) { hid++; continue; } keep.push(a, b, c); }
    if (keep.length === full.count) { if (g.index !== full) g.setIndex(full); continue; }
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? Uint32Array.from(keep) : Uint16Array.from(keep), 1)); }
  return hid; }
function clothPrep(rig) {   // in the pose the model has now (call it standing, as built): each skin point and the pieces it is under
  if (rig.cloth) return rig.cloth; if (!rig.hidden) { rig.hidden = true; clothHide(rig); }
  const { C, B } = clothMeshes(rig.root), s = rig.root.scale.x, near = CLOTH_NEAR * rig.legLen * s, v = new THREE.Vector3(), pts = [];
  rig.root.updateMatrixWorld(true); const QS = C.map(clothPosed);
  const ARM = /^(upper_?arm|fore_?arm|elbow|hand|finger|thumb)/i, armOf = (o, i) => { if (!o.isSkinnedMesh) { for (let q = o.parent; q; q = q.parent) if (q.isBone) return ARM.test(q.name); return false; }
    const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight; let w = 0; for (let c = 0; c < 4; c++) if (ARM.test(o.skeleton.bones[si.getComponent(i, c)].name)) w += sw.getComponent(i, c); return w > 0.5; };
  const sleeved = C.map(o => { const n = o.geometry.attributes.position.count; let k = 0; for (let i = 0; i < n; i += 5) if (armOf(o, i)) k++; return k > 10; });
  const HEAD = /^(head|neck|jaw|ear|eye|brow|lip|lid|cheek|nose|tongue)/i, domOf = (o, i) => { if (!o.isSkinnedMesh) { for (let q = o.parent; q; q = q.parent) if (q.isBone) return q.name; return ''; }
    const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight; let k = 0; for (let c = 1; c < 4; c++) if (sw.getComponent(i, c) > sw.getComponent(i, k)) k = c; return o.skeleton.bones[si.getComponent(i, k)].name; };
  const carries = C.map(o => { const S = new Set(), n = o.geometry.attributes.position.count; for (let i = 0; i < n; i += 5) S.add(domOf(o, i)); return S; });
  const HAND = /^(hand|finger|thumb)/i, handOf = (o, i) => { if (/hand|paw/i.test(o.name)) return true; if (!o.isSkinnedMesh) return false; const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight; let w = 0; for (let c = 0; c < 4; c++) if (HAND.test(o.skeleton.bones[si.getComponent(i, c)].name)) w += sw.getComponent(i, c); return w > 0.5; };
  const drawn = (o) => { const ix = o.geometry.index, n = o.geometry.attributes.position.count; if (!ix) return null; const u = new Uint8Array(n); for (let k = 0; k < ix.count; k++) u[ix.getX(k)] = 1; return u; };
  const doms = C.map(o => { const n = o.geometry.attributes.position.count, D = new Array(n); for (let i = 0; i < n; i++) D[i] = domOf(o, i); return D; }), RM = new Map();
  const near3 = (b) => { let q = null; C.forEach(o => { if (o.skeleton && !q) q = o.skeleton.getBoneByName(b); }); if (!q) return new Set([b]);   // the bone and every bone two joints from it
    let F = [q]; const S = new Set([q]); for (let h = 0; h < CLOTH_HOPS; h++) { const G = []; for (const x of F) for (const y of [x.parent, ...x.children]) if (y && y.isBone && !S.has(y)) { S.add(y); G.push(y); } F = G; } return new Set([...S].map(x => x.name)); };
  const region = (c, k) => { const b = doms[c][k], key = c + '|' + b; if (!RM.has(key)) { const S = near3(b), D = doms[c], M = new Uint8Array(D.length); for (let i = 0; i < D.length; i++) M[i] = S.has(D[i]) ? 1 : 0; RM.set(key, M); } return RM.get(key); };
  const rim = CLOTH_RIM * rig.legLen * s, EI = QS.map(Q => { const r = []; for (let i = 0; i < Q.n; i++) if (Q.edge[i]) r.push(i); return r; }), edgeD = (Q, v) => { let d = Infinity; for (const i of EI[QS.indexOf(Q)]) { const e = (Q.P[i * 3] - v.x) ** 2 + (Q.P[i * 3 + 1] - v.y) ** 2 + (Q.P[i * 3 + 2] - v.z) ** 2; if (e < d) d = e; } return Math.sqrt(d); };
  for (const o of B) { const n = o.geometry.attributes.position.count, st = n > 6000 ? 3 : 1, U = drawn(o);
    const SN = o.geometry.index ? faceNormals(o) : null, nv = new THREE.Vector3();
    for (let i = 0; i < n; i += st) { if (U && !U[i]) continue; const arm = armOf(o, i), hand = handOf(o, i); vpos(o, i, v); const under = [];
      const dn = domOf(o, i), head = HEAD.test(dn);
      QS.forEach((Q, c) => { if ((arm && !sleeved[c]) || (hand && !/glove|mitt/i.test(C[c].name)) || (head && !carries[c].has(dn))) return; const [k, d] = clothNear(Q, v.x, v.y, v.z); if (d > near || Q.edge[k]) return;   // nearest an opening: beside it (a throat over a neckline), not under
        if ((v.x - Q.P[k * 3]) * Q.N[k * 3] + (v.y - Q.P[k * 3 + 1]) * Q.N[k * 3 + 1] + (v.z - Q.P[k * 3 + 2]) * Q.N[k * 3 + 2] < 0 && (!SN || rayMeets(Q, v, nv.set(SN[i * 3], SN[i * 3 + 1], SN[i * 3 + 2]).normalize(), near))) under.push([c, region(c, k), edgeD(Q, v) < rim && !rig.clothStrict ? CLOTH_RIM_TOL * s : CLOTH_TOL * s]   /* a fit (Amazing3D's clothmoves) sets clothStrict: a waistband's edge is fitted to CLOTH_TOL too */); }); if (under.length) pts.push([o, i, under]); } }
  return (rig.cloth = { C, pts, near }); }
function clothOver(Q, o, i, v, reach) { const ix = o.geometry.index; if (!Q || !ix) return true;
  const VF = o.userData.clothVF || (o.userData.clothVF = (() => { const m = new Map(); for (let k = 0; k < ix.count; k++) { const q = ix.getX(k); if (!m.has(q)) m.set(q, []); m.get(q).push(k - k % 3); } return m; })());
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();   // the skin's posed normal at i, from its faces
  for (const f of VF.get(i) || []) { vpos(o, ix.getX(f), a); vpos(o, ix.getX(f + 1), b); vpos(o, ix.getX(f + 2), c); d.add(b.sub(a).cross(c.sub(a))); }
  if (d.lengthSq() < 1e-16) return true; d.normalize().negate();
  const P = Q.P, T = Q.tri, e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), pv = new THREE.Vector3(), tv = new THREE.Vector3(), qv = new THREE.Vector3(), A0 = new THREE.Vector3();
  for (let t = 0; t < T.length; t += 3) {
    A0.fromArray(P, T[t] * 3); e1.fromArray(P, T[t + 1] * 3).sub(A0); e2.fromArray(P, T[t + 2] * 3).sub(A0);
    pv.crossVectors(d, e2); const det = e1.dot(pv); if (Math.abs(det) < 1e-12) continue; const inv = 1 / det;
    tv.subVectors(v, A0); const u = tv.dot(pv) * inv; if (u < 0 || u > 1) continue; qv.crossVectors(tv, e1); const w = d.dot(qv) * inv; if (w < 0 || u + w > 1) continue;
    const h = e2.dot(qv) * inv; if (h <= 1e-6 || h > reach) continue;
    if (pv.crossVectors(e1, e2).dot(d) < 0) return true; }   // the piece's outer face, seen from outside it
  return false; }
function clothThrough(rig, max = 12) {   // { n, depth (metres), at: [{ cloth, mesh, bone, p }] }: skin out through every piece it was under
  const L = clothPrep(rig), v = new THREE.Vector3(); let n = 0, depth = 0; const at = [];
  rig.root.updateMatrixWorld(true); const QS = L.C.map(clothPosed);
  for (const [o, i, under] of L.pts) { vpos(o, i, v); let side = Infinity, cl = null, ci = -1;
    let tol = 0; for (const [c, M, tl] of under) { const [sd] = clothSide(QS[c], v, M); if (sd - tl < side - tol) { side = sd; tol = tl; cl = L.C[c].name; ci = c; } }
    if (side > tol && !clothOver(QS[ci], o, i, v, L.near)) continue;   // beside an opening, not through it (L282)
    if (side > tol) { n++; if (side > depth) depth = side;
      let bone = o.parent ? o.parent.name : ''; if (o.isSkinnedMesh) { const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight; let kk = 0; for (let q = 1; q < 4; q++) if (sw.getComponent(i, q) > sw.getComponent(i, kk)) kk = q; bone = o.skeleton.bones[si.getComponent(i, kk)].name; }
      at.push({ cloth: cl, mesh: o.name, bone, i, d: +side.toFixed(3), p: v.toArray().map(x => +x.toFixed(2)) }); } }
  at.sort((a, b) => b.d - a.d); return { n, depth: +depth.toFixed(3), at: at.slice(0, max) }; }
const BEND_MAX = 2.0;
function bendOf(jt) { const q = jt.q0.clone().invert().multiply(jt.b.quaternion); return Math.min(1, (2 * Math.acos(Math.min(1, Math.abs(q.w)))) / BEND_MAX) ** 2; }
function clothBend(rig) {
  if (!rig) return; if (!rig.bend) { rig.bend = []; const J = [rig.spine, rig.pelvis, ...rig.legs.flatMap(l => [l.thigh, l.shin])].filter(Boolean);
    rig.root.traverse(o => { if (!o.isSkinnedMesh || !o.morphTargetDictionary) return; for (const [k, i] of Object.entries(o.morphTargetDictionary)) { const m = /^bend_(.+)$/.exec(k); if (!m) continue; const jt = J.find(j => j.b.name === m[1]); if (jt) rig.bend.push({ o, i, jt }); } }); }
  for (const x of rig.bend) x.o.morphTargetInfluences[x.i] = bendOf(x.jt); }
function hipHelpers(rig) {
  for (const h of rig.helpers || []) {
    const qp = h.qr.clone().invert().multiply(h.src.quaternion);
    h.b.quaternion.copy(h.qr).multiply(new THREE.Quaternion().slerp(qp, 0.5));
  }
}
let REST_CURL = 80;
function curlFinger(ar, fi, c) {   // c degrees toward the palm, about the finger's own axis when it has one
  if (!fi.jt) return; if (!fi.jt.curl) return turn(fi.jt, 0, 0, -(ar.sx || 0) * c);
  fi.jt.b.quaternion.copy(fi.jt.q0).premultiply(_q.setFromAxisAngle(fi.jt.curl, c * D)); }
function curlHands(rig, c) { for (const ar of rig.arms.concat(rig.wingHands || [])) for (const fi of ar.fingers || []) curlFinger(ar, fi, c * (fi.thumb ? 0.9 : 1)); }
const HANDS = { open: { f: -12, th: -8 }, flat: { f: -6, th: 0 }, relaxed: { f: 30, th: 26 }, loose: { f: 80, th: 72 },
  grip: { f: 72, th: 60 }, fist: { f: 105, th: 85 }, point: { f: 105, th: 80, index: -8 } };
function shapeCurl(sh, fi) { const H = HANDS[sh] || HANDS.loose; return fi.thumb ? H.th : (H.index !== undefined && /^finger1/.test(fi.n) ? H.index : H.f); }
function fingerCurlAt(k, sL, fi) {   // a key's curl for one finger: its shape, or an old-style number, or at rest
  const sh = keyOf(k, 'shape', sL); if (sh) return shapeCurl(sh, fi);
  const c = keyOf(k, 'curl', sL); return c === undefined || c === null ? shapeCurl('loose', fi) : c * (fi.thumb ? 0.9 : 1);
}
function openness(ar) {   // 1 for straight fingers, less as they close: each finger's knuckle to its last joint over the bones' length
  let t = 0, n = 0; for (const fi of ar.fingers || []) { if (fi.thumb || !fi.jt || !/1[lr]$/.test(fi.n)) continue;
    const c = [fi.jt.b]; while (c.length < 3) { const k = c[c.length - 1].children.find(x => x.isBone); if (!k) break; c.push(k); } if (c.length < 3) continue;
    const P = c.map(b => b.getWorldPosition(new THREE.Vector3())); t += P[0].distanceTo(P[2]) / (P[0].distanceTo(P[1]) + P[1].distanceTo(P[2])); n++; }
  return n ? t / n : null;
}
const SHAPE_OPEN = { open: [0.93, 1.01], flat: [0.93, 1.01], relaxed: [0.75, 0.97], loose: [0.4, 0.85], grip: [0.4, 0.88], fist: [0.3, 0.8], point: [0.3, 0.85] };
function walkRest(root, bind = false) {
  const rig = root && root.userData.walkRig; if (!rig) return;
  [rig.pelvis, rig.spine, rig.chest, rig.neck, rig.head, ...rig.tail, ...rig.legs.flatMap(l => [l.thigh, l.shin, l.foot]), ...rig.arms.flatMap(a => [a.upper, a.fore])]
    .forEach(jt => jt && jt.b.quaternion.copy(jt.q0));
  rig.hung.forEach(h => { h.o.position.copy(h.p0); h.o.quaternion.copy(h.q0); });
  (rig.helpers || []).forEach(h => h.b.quaternion.copy(h.q0));
  rig.arms.forEach(a => (a.fingers || []).forEach(f => f.jt && f.jt.b.quaternion.copy(f.jt.q0)));
  clothBend(rig);
  (rig.wingHands || []).forEach(a => [a.upper, a.fore, a.hand, ...a.fingers.map(f => f.jt)].forEach(jt => jt && jt.b.quaternion.copy(jt.q0)));   // a wing a move turned (L185)
  if (!bind) for (const ar of rig.arms) if (!ar.held) for (const fi of ar.fingers || []) curlFinger(ar, fi, shapeCurl('loose', fi));   // a hand holding a prop keeps its grip (L590)   // the bind pose's open hand only for a bake's reference
  root.position.y = 0; if (rig.x0 !== undefined) root.position.x = rig.x0;
}
const wing = { f: 0, held: false };
function wingRig(root, bones) {
  const F = (cfg.fold && cfg.fold.bones) || {}; let parts = false;
  const pn = (cfg.fold && cfg.fold.panel) || 'wingfold', nm = o => o.name + ' ' + (o.parent ? o.parent.name : '');
  const isPanel = o => new RegExp('(^| |_)' + pn, 'i').test(nm(o)), opens = [], panels = [];   // part_wingfoldshoe: a piece shown with the fold (L152)
  root.traverse(o => { if (!o.isMesh) return; if (isPanel(o)) panels.push(o); else if (/(^| |_)(wing|feathers)/i.test(nm(o))) { parts = true; opens.push(o); } });
  if (!cfg.fold) { root.userData.noFold = parts; return null; }
  if (opens.length) for (const o of panels) o.visible = false;
  const V = a => new THREE.Vector3(...a), rq = root.getWorldQuaternion(new THREE.Quaternion()), rqi = rq.clone().invert();
  const frame = (a, b) => { const bb = b.clone().sub(a.clone().multiplyScalar(a.dot(b))).normalize(); return new THREE.Matrix4().makeBasis(a, bb, a.clone().cross(bb)); };
  const out = [], morphs = [];
  for (const s of ['l', 'r']) {
    let D = new THREE.Matrix4(), qp = null; const ch = [];
    for (const n of ['upperarm', 'forearm', 'hand']) {
      const key = Object.keys(F).find(k => bname(k) === n + s), b = bones[n + s]; if (!key || !b) { ch.length = 0; break; }
      const f = F[key], ac = V(f.a0).applyMatrix4(D), bc = V(f.b0).applyMatrix4(D);
      D = frame(V(f.d).normalize(), V(f.b)).multiply(frame(ac.normalize(), bc).transpose()).multiply(D);
      const Dq = new THREE.Quaternion().setFromRotationMatrix(D), Dw = rq.clone().multiply(Dq).multiply(rqi);
      const wr = b.getWorldQuaternion(new THREE.Quaternion()), wf = Dw.multiply(wr);
      if (!qp) qp = b.parent.getWorldQuaternion(new THREE.Quaternion());
      ch.push({ b, q0: b.quaternion.clone(), qf: qp.clone().invert().multiply(wf) }); qp = wf;
    }
    out.push(...ch.map((c, k) => ({ ...c, k })));
  }
  root.traverse(o => { if (o.morphTargetDictionary && o.morphTargetDictionary.fold !== undefined) morphs.push([o, o.morphTargetDictionary.fold]); });
  const keep = !!cfg.fold.arms, hideRe = cfg.fold.hide ? new RegExp(cfg.fold.hide, 'i') : null, hides = hideRe ? opens.filter(o => hideRe.test(nm(o))) : [];
  const swaps = keep ? opens.filter(o => !/sleeve|cuff/i.test(nm(o))) : opens;
  return out.length || morphs.length || panels.length || hides.length ? { bones: out, morphs, hides, opens: panels.length ? swaps : [], panels: opens.length ? panels : [] } : null;
}
const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
function wingPose(w, f) {
  for (const c of w.bones) c.b.quaternion.copy(c.q0).slerp(c.qf, smooth(f * 1.5 - 0.25 * c.k));
  const P = w.panels.length ? 0.85 : 1, shut = w.panels.length && f >= P;   // the open wing sweeps in over 0..P, then the panel takes over
  for (const [o, i] of w.morphs) o.morphTargetInfluences[i] = w.bones.length ? smooth(f * 1.4 - 0.2) : smooth(f / P);
  for (const o of w.opens) o.visible = !shut; for (const o of w.panels) o.visible = !!shut;
  for (const o of w.hides || []) o.visible = f < 0.85;   // `hide`: the long flight feathers put away once the arm is in
}

const WINGS_UP = [[30, 15], [5, 30], [-15, 45]];   // each wing bone's own turn in the body's frame, [raise, sweep back] degrees, the left wing


function wingsUp(rig, u, beat = 0) {
  if (!rig.wingJ) return; const rq = rig.root.getWorldQuaternion(new THREE.Quaternion()), E = new THREE.Euler(), Q = new THREE.Quaternion(), pw = new THREE.Quaternion();
  rig.wingJ.forEach((ch, i) => { const m = i === 0 ? 1 : -1;
    ch.forEach((jt, k) => { if (!jt) return; const [ra, sw] = WINGS_UP[k], fl = k === 0 ? beat : 0;
      E.set(0, sw * u * m * D, (ra * u + fl) * m * D, 'YXZ'); Q.setFromEuler(E);
      const W = rq.clone().multiply(Q).multiply(rig.wingW0[i][k]); jt.b.parent.updateMatrixWorld(true); jt.b.parent.getWorldQuaternion(pw);
      jt.b.quaternion.copy(pw.invert().multiply(W)); jt.b.updateMatrixWorld(true); }); });
}

const MOVE = { on: false, name: null, t: 0, frozen: null, speed: 1 };
const LIMBS = ['thigh', 'shin', 'foot', 'upper', 'fore', 'hand'];
function keyOf(k, nm, s) { return k[nm + s] || k[nm]; }
const STAND = {};
const SQ = { pelvis: [10], spine: [12], chest: [4], head: [-14], thigh: [-105], shin: [125], foot: [-20], upper: [-62, 0, 4], fore: [-25], shape: 'relaxed' };
const PICK = { pelvis: [44], spine: [22], chest: [10], head: [-34], thigh: [-96], shin: [128], foot: [-34], upper: [-40, 0, 8], fore: [-10], shape: 'open' };
const PICK_POLE = [1, 0.1, -0.6];
const BEND = { pelvis: [40], spine: [18], chest: [8], head: [-30], thigh: [-64], shin: [96], foot: [-32], upper: [-50, 0, 6], fore: [-14], shape: 'open' };
const NINJA = { pelvis: [14, -18], spine: [10, 8], chest: [6, 10], head: [-14, -12], thighL: [-60, 0, 6], shinL: [90], footL: [-30],
  thighR: [18, 0, 14], shinR: [48], footR: [-50], upperL: [-82, -6, 4], foreL: [-26], handL: [-30], upperR: [18, 30, 16], foreR: [-96], shape: 'relaxed', shapeL: 'open' };
const DASH_FREE = { upperL: [16, 0, 40], foreL: [-30], handL: [-8], shapeL: 'relaxed' };
const PROWL = { pelvis: [6], spine: [4], chest: [0], head: [-8], thigh: [-38, 0, 6], shin: [62], foot: [-24], upper: [-34, 0, 26], fore: [-70] };   // a creature's low ready stance (L191)
const READY = { pelvis: [6, -22], spine: [6, 10], chest: [2, 8], head: [-6, -10], thighL: [-30, 0, 6], shinL: [36], footL: [6],
  thighR: [8, 0, 10], shinR: [22], footR: [-30], upperR: [-58, 18, 4], foreR: [-58], handR: [10], upperL: [-34, 0, 12], foreL: [-62], shape: 'grip', shapeL: 'relaxed' };
const GUARD = { pelvis: [6, 4], spine: [6, 4], chest: [2, 4], head: [-6, -8], thighR: [-26, 0, 6], shinR: [32], footR: [2],
  thighL: [12, 0, 10], shinL: [24], footL: [-28], upperR: [-50, 10, 6], foreR: [-50], handR: [10], upperL: [8, 0, 18], foreL: [-38], handL: [-8], shape: 'grip', shapeL: 'relaxed' };
const LUNGE = { ...GUARD, thighR: [-50, 0, 6], shinR: [62], footR: [8], thighL: [22, 0, 10], shinL: [18], footL: [-30],
  upperL: [16, 0, 20], foreL: [-34], handL: [-6] };
const SWORD_TURN = 40;   // degrees the shoulders may turn off square in the cut (L174)
const REL = { fore: [-10], shape: 'loose' };
const WHEEL = { fwd: 0.58, up: 0.42, r: 0.2, tilt: 0.611 };   // metres off the seat's mark; the wheel tipped `tilt` radians from upright, its top away from the driver and its face up toward him, as a vehicle's is
const SIT = { pelvis: [-4], spine: [6], chest: [2], head: [-4], thigh: [-90], shin: [92], foot: [-2], upper: [-26, 0, 2], fore: [-50], shape: 'relaxed' };
const HIPS = { upper: [-6, 0, 34], fore: [-100], hand: [-10], shape: 'relaxed' };
const WAVE = (k) => ({ ...SIT, upperR: [-14, 26 * Math.sin(k), 84], foreR: [-48], handR: [0], shapeR: 'open', head: [-6, -10] });
const SWEEP = (k) => ({ ...REL, chest: [0, 18], spine: [0, 8], head: [-4, 30], upperR: k ? [-118, 0, 30] : [-24, 0, 26], foreR: k ? [-16] : [-70], handR: k ? [-30] : [10], shapeR: 'open' });
const MOVES = {
  squat: { label: 'Squat', len: 3.2, keys: [[0, STAND], [0.38, SQ], [0.62, SQ], [1, STAND]] },
  pickup: { label: 'Pick up', len: 6, props: ['box'], keys: [[0, STAND], [0.2, PICK], [0.27, { ...PICK, shape: 'grip' }],
    [0.47, { spine: [2], shape: 'grip' }], [0.62, { spine: [2], shape: 'grip' }],
    [0.8, { ...PICK, shape: 'grip' }], [0.86, PICK], [1, STAND]] },
  ledge: { label: 'Ledge climb', len: 7, props: ['ledge'], keys: [[0, STAND]].concat(mantleKeys(1.42, 0.58, 0.12, 1, -0.035)) },
  ladder: { label: 'Ladder', len: 8, props: ['ladder'], keys: [[0, LADDER()], [1, LADDER()]] },
  rope: { label: 'Rope and wall', len: 13, props: ['wall', 'rope'], keys: ROPEKEYS() },
  sword: { label: 'Sword swing', len: 3.4, props: ['sword', 'dummy'], keys: [[0, GUARD], [0.15, GUARD],
    [0.34, { ...GUARD, pelvis: [4, -6], spine: [4, -8], chest: [0, -10], head: [-6, 22], upperL: [-40, 0, 12], foreL: [-30], handL: [-10] }],
    [0.42, { ...GUARD, pelvis: [6, -2], spine: [6, -4], chest: [2, -4], head: [-6, 10], upperL: [-30, 0, 14], foreL: [-36] }],
    [0.53, { ...LUNGE, pelvis: [12, 8], spine: [10, 8], chest: [6, 10], head: [-10, -24] }],
    [0.64, { ...LUNGE, pelvis: [14, 10], spine: [12, 10], chest: [8, 12], head: [-14, -30] }],
    [0.74, { ...LUNGE, pelvis: [12, 8], spine: [10, 8], chest: [6, 10], head: [-12, -24] }],
    [0.9, GUARD], [1, GUARD]] },
  ninja: { label: 'Ninja', len: 4, props: ['stars'], keys: [[0, STAND], [0.3, NINJA], [0.7, { ...NINJA, chest: [10, 12], head: [-12, -14] }], [1, NINJA]], hold: true },
  guard: { label: 'Guard', len: 2.4, hero: true, props: ['sword'], keys: [[0, NINJA], [0.5, { ...NINJA, pelvis: [16, -18], spine: [12, 8], chest: [8, 10] }], [1, NINJA]] },
  dash: { label: 'Shadow Step', len: 1.4, hero: true, props: ['sword'], keys: [[0, NINJA],
    [0.12, { ...NINJA, ...DASH_FREE, pelvis: [30, -6], spine: [20], thighL: [-90], shinL: [110], thighR: [20], shinR: [40], upperR: [30, 30, 10], root: { plant: 0, ground: 1, y: 0.02, z: 0.1 } }],
    [0.22, { ...NINJA, ...DASH_FREE, pelvis: [26], spine: [16], upperR: [-120, 30, 40], foreR: [-50], root: { plant: 0, ground: 1, y: 0.05, z: 3.0 } }],
    [0.34, { ...NINJA, ...DASH_FREE, pelvis: [20, 10], spine: [18, 8], chest: [14, 12], upperR: [-110, 20, 30], foreR: [-40], root: { plant: 0, ground: 1, y: 0, z: 3.0 } }],
    [0.46, { ...NINJA, ...DASH_FREE, pelvis: [22, -14], spine: [20, -14], chest: [16, -20], upperR: [-80, -20, 0], foreR: [-20], root: { plant: 0, ground: 1, y: 0, z: 3.0 } }],
    [0.56, { ...NINJA, ...DASH_FREE, pelvis: [20, -18], spine: [18, -16], chest: [14, -24], upperR: [-60, -36, -6], foreR: [-24], root: { plant: 0, ground: 1, y: 0, z: 3.0 } }],
    [0.68, { ...NINJA, ...DASH_FREE, pelvis: [-8], spine: [-6], root: { plant: 0, ground: 1, y: 0.05, z: 0.1 } }], [0.86, NINJA], [1, NINJA]] },
  stars: { label: 'Star throw', len: 2.4, hero: true, props: ['stars'], keys: [[0, NINJA]].concat(...[0, 1, 2].map(i => [
    [0.1 + i * 0.25, { ...NINJA, upperR: [-40, 50, 30], foreR: [-120], chest: [4, 26] }],
    [0.2 + i * 0.25, { ...NINJA, upperR: [-92, -10, 4], foreR: [-10], handR: [20], chest: [12, -18] }]])).concat([[1, NINJA]]) },
  claw: { label: 'Claw swipe', len: 1.3, hero: true, keys: [[0, PROWL], [0.3, { ...PROWL, chest: [0, -24], spine: [10, -10], upperR: [-130, 0, 50], foreR: [-80] }],
    [0.48, { ...PROWL, pelvis: [16, 14], spine: [12, 16], chest: [6, 24], head: [-18], upperR: [-70, -30, -10], foreR: [-25], root: { plant: 1, z: 0.22 } }],
    [0.62, { ...PROWL, pelvis: [14, 18], spine: [10, 18], chest: [4, 28], head: [-16], upperR: [-30, -40, -20], foreR: [-35], root: { plant: 1, z: 0.22 } }], [1, PROWL]] },
  hurt: { label: 'Hurt', len: 1.6, hero: true, keys: [[0, NINJA], [0.18, { pelvis: [-8, 10], spine: [-18], chest: [-10], head: [-28, 20], upper: [-70, 0, 20], fore: [-110], thighL: [-20], shinL: [30], root: { plant: 0.6, z: -0.25 } }],
    [0.45, { pelvis: [4], spine: [10], head: [6], upper: [-40, 0, 14], fore: [-80], root: { plant: 1, z: -0.2 } }], [1, NINJA]] },
  fall: { label: 'Fall', len: 2.6, hero: true, keys: [[0, NINJA], [0.18, { pelvis: [-8], spine: [-20], head: [-30], upper: [-90, 0, 30], fore: [-40], thigh: [-20], shin: [40] }],
    [0.42, { spine: [-10], head: [-20], upper: [-150, 0, 40], fore: [-20], thigh: [-60], shin: [70], root: { plant: 0, pitch: -55, y: 0.15, z: -0.3 } }],
    [0.6, { head: [-10], upper: [-170, 0, 50], fore: [-10], thigh: [-20], shin: [20], root: { plant: 0, pitch: -88, y: 0.16, z: -0.55 } }],
    [0.68, { head: [-20], upper: [-160, 0, 55], fore: [-20], thigh: [-30], shin: [40], root: { plant: 0, pitch: -84, y: 0.2, z: -0.55 } }],
    [1, { head: [-12], upper: [-165, 0, 60], fore: [-10], thigh: [-6], shin: [8], root: { plant: 0, pitch: -88, y: 0.16, z: -0.55 } }]], hold: true },
  shift: { label: 'Shifting weight', rail: 'wait', species: ['human'], len: 7, keys: [[0, { ...REL, pelvis: [0, 0, -4], thighL: [0, 0, -2], thighR: [-4], shinR: [14], footR: [-8] }],
    [0.45, { ...REL, pelvis: [0, 0, 4], thighR: [0, 0, -2], thighL: [-4], shinL: [14], footL: [-8], head: [0, 6] }], [0.55, { ...REL, pelvis: [0, 0, 4], thighR: [0, 0, -2], thighL: [-4], shinL: [14], footL: [-8], head: [0, 6] }],
    [1, { ...REL, pelvis: [0, 0, -4], thighL: [0, 0, -2], thighR: [-4], shinR: [14], footR: [-8] }]] },
  annoyed: { label: 'Annoyed', rail: 'wait', species: ['human'], len: 5, keys: [[0, REL], [0.14, { ...HIPS, pelvis: [0, 0, -5], head: [4, 8, 10] }]].concat(
    ...[0, 1, 2, 3, 4].map(i => [[0.24 + i * 0.12, { ...HIPS, pelvis: [0, 0, -5], head: [4, 8, 10], footR: [16] }], [0.3 + i * 0.12, { ...HIPS, pelvis: [0, 0, -5], head: [4, 8, 10], footR: [-2] }]])).concat([[0.9, { ...HIPS, pelvis: [0, 0, -5], head: [0, 0, 6] }], [1, REL]]) },
  hum: { label: 'Humming', rail: 'wait', species: ['human'], len: 4, keys: [0, 1, 2, 3, 4].map(i => [i / 4, { ...REL, head: [-2, 4 * (i % 2 ? 1 : -1), 9 * (i % 2 ? 1 : -1)], chest: [0, 4 * (i % 2 ? -1 : 1), 2 * (i % 2 ? 1 : -1)], pelvis: [0, 0, 3 * (i % 2 ? -1 : 1)], foreR: [-10 - 12 * (i % 2)], shape: 'relaxed' }]) },
  sigh: { label: 'Sighing', rail: 'wait', species: ['human'], len: 4.5, keys: [[0, REL], [0.3, { ...REL, chest: [-9], spine: [-3], head: [-12], upper: [0, 0, 6] }],
    [0.5, { ...REL, chest: [9], spine: [6], head: [20], upper: [4, 0, -2], fore: [-6] }], [0.72, { ...REL, chest: [4], spine: [2], head: [-10, 16, 8] }], [0.88, { ...REL, head: [-8, 12, 6] }], [1, REL]] },
  waveon: { label: 'Waving us on', rail: 'wait', species: ['human'], len: 4, keys: [[0, REL], [0.12, SWEEP(0)], [0.27, SWEEP(1)], [0.42, SWEEP(0)], [0.57, SWEEP(1)], [0.72, SWEEP(0)], [0.87, SWEEP(1)], [1, REL]] },
  drink: { label: 'Canteen drink', rail: 'wait', species: ['human'], props: ['canteen'], len: 7, keys: [[0, REL], [0.14, { ...REL, chest: [4, -6], head: [6] }], [0.3, { ...REL, head: [-6] }],
    [0.4, { ...REL, head: [-26], chest: [-6], spine: [-2] }], [0.62, { ...REL, head: [-30], chest: [-7], spine: [-2] }], [0.72, { ...REL, head: [0] }], [0.86, { ...REL, chest: [4, -6], head: [6] }], [1, REL]] },
  sit: { label: 'Sitting', rail: 'seat', species: ['human'], props: ['bench'], len: 3, keys: [[0, REL], [0.45, SIT], [1, SIT]], hold: true },
  seatidle: { label: 'Seated, idle', rail: 'seat', species: ['human'], props: ['bench'], len: 6, keys: [[0, SIT], [0.25, { ...SIT, chest: [-2], head: [-6, 14] }],
    [0.5, { ...SIT, chest: [1], head: [-2, 0, 4] }], [0.75, { ...SIT, chest: [-2], head: [-4, -12] }], [1, SIT]] },
  sitwave: { label: 'Waving', rail: 'seat', species: ['human'], props: ['bench'], len: 3.6, keys: [[0, SIT], [0.15, WAVE(0)]].concat([1, 2, 3, 4, 5].map(i => [0.15 + i * 0.12, WAVE(i * Math.PI / 2 * 2)])).concat([[0.9, WAVE(0)], [1, SIT]]) },
  sandwich: { label: 'Eating a sandwich', rail: 'seat', species: ['human'], props: ['bench', 'sandwich'], len: 8, keys: [[0, SIT], [0.18, { ...SIT, head: [4] }], [0.26, { ...SIT, head: [8] }], [0.32, { ...SIT, head: [-2] }],
    [0.4, { ...SIT, head: [2] }], [0.48, { ...SIT, head: [-2] }], [0.56, { ...SIT, head: [2] }], [0.7, { ...SIT, head: [8] }], [0.76, { ...SIT, head: [-2] }], [1, SIT]] },
  seatdrive: { label: 'Driving', rail: 'seat', species: ['human'], props: ['bench', 'wheel'], len: 4, keys: [[0, { ...SIT, shape: 'grip', pelvis: [4], spine: [8], chest: [4], head: [-14] }], [0.25, { ...SIT, shape: 'grip', pelvis: [4], spine: [8], chest: [4, 3], head: [-14, 6] }],
    [0.5, { ...SIT, shape: 'grip', pelvis: [4], spine: [8], chest: [4], head: [-14] }], [0.75, { ...SIT, shape: 'grip', pelvis: [4], spine: [8], chest: [4, -3], head: [-14, -6] }], [1, { ...SIT, shape: 'grip', pelvis: [4], spine: [8], chest: [4], head: [-14] }]] },
  riled: { label: 'Riled up', rail: 'wait', species: ['bird'], wingsUp: true, len: 4, keys: [[0, {}],
    [0.2, { chest: [8], neck1: [34], neck2: [12], neck3: [-8], neck: [-14], head: [-22], jaw: [16] }],
    [0.35, { chest: [10], neck1: [40], neck2: [14], neck3: [-8], neck: [-16], head: [-26], jaw: [22] }],
    [0.5, { chest: [8], neck1: [34], neck2: [12], neck3: [-8], neck: [-14], head: [-22], jaw: [12] }],
    [0.65, { chest: [10], neck1: [40], neck2: [14], neck3: [-8], neck: [-16], head: [-26], jaw: [22] }],
    [0.85, { chest: [8], neck1: [30], neck2: [10], neck3: [-6], neck: [-12], head: [-18], jaw: [8] }], [1, {}]] },
  wingsip: { label: 'Wing sip', rail: 'wait', species: ['bird'], len: 7, props: ['mug'], keys: [[0, {}], [0.22, { neck1: [8], neck2: [4], head: [-4] }],
    [0.42, { chest: [4], neck1: [18], neck2: [8], neck3: [4], head: [-16], jaw: [6] }], [0.54, { chest: [4], neck1: [18], neck2: [8], neck3: [4], head: [-20], jaw: [12] }],
    [0.66, { neck1: [2], neck2: [-6], neck: [-8], head: [18], jaw: [2] }], [0.78, { neck1: [2], neck2: [-6], neck: [-8], head: [14] }], [1, {}]] },
  birdlook: { label: 'Looking about', rail: 'wait', species: ['bird'], len: 6, keys: [[0, {}], [0.15, { neck1: [4, 10], neck3: [0, 14], head: [-4, 18, 8] }], [0.35, { neck1: [4, 10], neck3: [0, 14], head: [-4, 22, 10] }],
    [0.5, { neck1: [2], head: [2] }], [0.65, { neck1: [4, -10], neck3: [0, -14], head: [-4, -20, -10] }], [0.85, { neck1: [4, -10], neck3: [0, -14], head: [-4, -24, -6] }], [1, {}]] },
  honk: { label: 'Honking', rail: 'wait', species: ['bird'], len: 3.5, keys: [[0, {}], [0.2, { chest: [-4], neck1: [-10], neck2: [-6], head: [-10] }], [0.3, { chest: [-6], neck1: [-14], neck2: [-8], head: [-18], jaw: [22] }],
    [0.4, { chest: [-4], neck1: [-10], neck2: [-6], head: [-12], jaw: [2] }], [0.5, { chest: [-6], neck1: [-14], neck2: [-8], head: [-18], jaw: [22] }], [0.62, { chest: [-4], neck1: [-10], head: [-10] }], [1, {}]] },
  preen: { label: 'Preening', rail: 'wait', species: ['bird'], len: 6, keys: [[0, {}], [0.2, { neck1: [10, 38], neck2: [12, 34], neck3: [8, 26], head: [26, 20] }],
    [0.3, { neck1: [12, 40], neck2: [14, 36], neck3: [10, 28], head: [30, 22], jaw: [8] }], [0.4, { neck1: [12, 40], neck2: [14, 36], neck3: [10, 28], head: [26, 18] }],
    [0.5, { neck1: [12, 40], neck2: [14, 36], neck3: [10, 28], head: [30, 24], jaw: [8] }], [0.62, { neck1: [10, 38], neck2: [12, 34], neck3: [8, 26], head: [26, 20] }], [0.85, { neck1: [2, 6] }], [1, {}]] },
  ruffle: { label: 'Shaking out', rail: 'wait', species: ['bird'], len: 2.5, keys: [[0, {}], [0.15, { chest: [2, 0, 6], neck1: [0, 0, -6], head: [0, 0, 10] }], [0.25, { chest: [2, 0, -6], neck1: [0, 0, 6], head: [0, 0, -10] }],
    [0.35, { chest: [2, 0, 6], neck1: [0, 0, -6], head: [0, 0, 10] }], [0.45, { chest: [2, 0, -6], neck1: [0, 0, 6], head: [0, 0, -10] }], [0.55, { chest: [1, 0, 3], head: [0, 0, 4] }], [0.7, {}], [1, {}]] },
  sip: { label: 'Having a drink', rail: 'seat', species: ['human'], props: ['bench', 'cup'], len: 8, keys: [[0, SIT], [0.25, { ...SIT, head: [0] }], [0.4, { ...SIT, head: [-12], chest: [-3] }], [0.62, { ...SIT, head: [-14], chest: [-3] }], [0.82, SIT], [1, SIT]] },
  reachup: { label: 'Reach overhead', rail: 'test', species: ['human'], len: 3.2, keys: [[0, STAND], [0.4, { upper: [-160, 0, 14], fore: [-6], spine: [-4], chest: [-6], head: [-12], shape: 'open' }], [0.6, { upper: [-160, 0, 14], fore: [-6], spine: [-4], chest: [-6], head: [-12], shape: 'open' }], [1, STAND]] },
  toetouch: { label: 'Toe touch', rail: 'test', species: ['human'], len: 4, keys: [[0, STAND], [0.45, { pelvis: [58], spine: [22], chest: [10], head: [-6], shin: [6], foot: [-2], upper: [-48, 0, 8], fore: [-6], shape: 'relaxed' }], [0.6, { pelvis: [58], spine: [22], chest: [10], head: [-6], shin: [6], foot: [-2], upper: [-48, 0, 8], fore: [-6], shape: 'relaxed' }], [1, STAND]] },
  lunge: { label: 'Lunge', rail: 'test', species: ['human'], len: 4, keys: [[0, { root: { plant: 0, ground: 1, sole: 1 } }], [0.4, { thighL: [-62, 0, 4], shinL: [76], footL: [-12], thighR: [30, 0, 4], shinR: [52], footR: [8], spine: [2], upper: [-8, 0, 16], fore: [-14], root: { plant: 0, ground: 1, sole: 1 } }], [0.6, { thighL: [-62, 0, 4], shinL: [76], footL: [-12], thighR: [30, 0, 4], shinR: [52], footR: [8], spine: [2], upper: [-8, 0, 16], fore: [-14], root: { plant: 0, ground: 1, sole: 1 } }], [0.8, { thighL: [-26, 0, 2], shinL: [32], footL: [-6], thighR: [12, 0, 2], shinR: [20], footR: [-6], upper: [-4, 0, 12], fore: [-8], root: { plant: 0, ground: 1, sole: 1 } }], [1, { root: { plant: 0, ground: 1, sole: 1 } }]] },
  sidebend: { label: 'Side bend', rail: 'test', species: ['human'], len: 4, keys: [[0, STAND], [0.25, { spine: [0, 0, 12], chest: [0, 0, 12], head: [0, 0, 6], upper: [0, 0, 16], fore: [-10] }], [0.5, STAND], [0.75, { spine: [0, 0, -12], chest: [0, 0, -12], head: [0, 0, -6], upper: [0, 0, 16], fore: [-10] }], [1, STAND]] },
  twist: { label: 'Torso twist', rail: 'test', species: ['human'], len: 4, keys: [[0, STAND], [0.25, { pelvis: [0, 8], spine: [0, 16], chest: [0, 20], head: [0, 18], upper: [-34, 0, 24], fore: [-56] }], [0.5, { upper: [-34, 0, 24], fore: [-56] }], [0.75, { pelvis: [0, -8], spine: [0, -16], chest: [0, -20], head: [0, -18], upper: [-34, 0, 24], fore: [-56] }], [1, STAND]] },
  highknees: { label: 'High knees', rail: 'test', species: ['human'], len: 2.4, keys: [[0, { root: { plant: 0, ground: 1 } }], [0.25, { thighL: [-88], shinL: [96], footL: [6], upperR: [-40, 0, 8], foreR: [-80], upperL: [18, 0, 8], foreL: [-30], root: { plant: 0, ground: 1 } }], [0.5, { root: { plant: 0, ground: 1 } }], [0.75, { thighR: [-88], shinR: [96], footR: [6], upperL: [-40, 0, 8], foreL: [-80], upperR: [18, 0, 8], foreR: [-30], root: { plant: 0, ground: 1 } }], [1, { root: { plant: 0, ground: 1 } }]] },
  jacks: { label: 'Jumping jacks', rail: 'test', species: ['human'], len: 2, keys: [[0, { root: { plant: 0, ground: 1 } }], [0.25, { thigh: [0, 0, 8], foot: [16, 0, -8], upper: [0, 0, 90], fore: [-8], root: { plant: 0, ground: 1, y: 0.06 } }], [0.5, { thigh: [0, 0, 14], foot: [0, 0, -14], upper: [0, 0, 150], fore: [-6], shape: 'open', root: { plant: 0, ground: 1 } }], [0.75, { thigh: [0, 0, 8], foot: [16, 0, -8], upper: [0, 0, 90], fore: [-8], root: { plant: 0, ground: 1, y: 0.06 } }], [1, { root: { plant: 0, ground: 1 } }]] },
  kneel: { label: 'Kneel', rail: 'test', species: ['human'], len: 5, keys: [[0, { root: { plant: 0, ground: 1, sole: 1 } }], [0.4, { thighL: [-80], shinL: [84], footL: [-4], thighR: [6], shinR: [92], footR: [40], pelvis: [2], spine: [4], upper: [-6, 0, 12], fore: [-10], root: { plant: 0, ground: 1, sole: 1 } }], [0.6, { thighL: [-80], shinL: [84], footL: [-4], thighR: [6], shinR: [92], footR: [40], pelvis: [2], spine: [4], upper: [-6, 0, 12], fore: [-10], root: { plant: 0, ground: 1, sole: 1 } }], [0.76, { thighL: [-44], shinL: [50], footL: [-6], thighR: [-12], shinR: [56], footR: [-8], pelvis: [2], spine: [3], upper: [-4, 0, 10], fore: [-8], root: { plant: 0, ground: 1, sole: 1 } }], [1, { root: { plant: 0, ground: 1, sole: 1 } }]] },
  lookabout: { label: 'Look around', rail: 'test', species: ['human'], len: 5, keys: [[0, STAND], [0.2, { neck: [0, 24], head: [0, 36] }], [0.4, { neck: [0, -24], head: [0, -36] }], [0.6, { neck: [-10], head: [-24] }], [0.8, { neck: [10], head: [22] }], [1, STAND]] },
  armcircles: { label: 'Arm circles', rail: 'test', species: ['human'], len: 4, keys: [[0, STAND], [0.12, { upper: [0, 0, 84], fore: [-4], shape: 'open' }]].concat([1, 2, 3, 4, 5, 6, 7, 8].map(i => [0.12 + i * 0.09, { upper: [-24 * Math.sin(i * Math.PI / 2), 0, 84 + 24 * Math.cos(i * Math.PI / 2) - 24], fore: [-4], shape: 'open' }])).concat([[1, STAND]]) },
  kick: { label: 'Front kick', rail: 'test', species: ['human'], len: 2.6, keys: [[0, { root: { plant: 0, ground: 1 } }], [0.3, { thighR: [-50], shinR: [100], footR: [10], upper: [-30, 0, 16], fore: [-80], shape: 'grip', root: { plant: 0, ground: 1 } }], [0.48, { thighR: [-75], shinR: [8], footR: [30], spine: [-6], upper: [-30, 0, 16], fore: [-80], shape: 'grip', root: { plant: 0, ground: 1 } }], [0.66, { thighR: [-50], shinR: [100], footR: [10], upper: [-30, 0, 16], fore: [-80], shape: 'grip', root: { plant: 0, ground: 1 } }], [1, { root: { plant: 0, ground: 1 } }]] },
  jump: { label: 'Jump', rail: 'test', species: ['human'], len: 2.8, keys: [[0, { root: { plant: 0, ground: 1 } }], [0.3, { pelvis: [24], spine: [10], head: [-20], thigh: [-62], shin: [96], foot: [-34], upper: [30, 0, 10], fore: [-10], root: { plant: 0, ground: 1 } }], [0.48, { upper: [-150, 0, 12], fore: [-6], foot: [30], shape: 'open', root: { plant: 0, ground: 1, y: 0.28 } }], [0.62, { thigh: [-20], shin: [30], foot: [-8], upper: [-60, 0, 14], fore: [-20], root: { plant: 0, ground: 1, y: 0.06 } }], [0.76, { pelvis: [18], spine: [8], head: [-16], thigh: [-50], shin: [80], foot: [-28], upper: [-30, 0, 14], fore: [-20], root: { plant: 0, ground: 1 } }], [1, { root: { plant: 0, ground: 1 } }]] },
};
const MOVE_HANDS = { sitwave: { R: 'open', from: 0.2, to: 0.85 }, waveon: { R: 'open', from: 0.12, to: 0.87 },
  drink: { L: 'grip', from: 0.14, to: 0.86 }, sandwich: { R: 'grip', from: 0, to: 1 }, sip: { R: 'grip', from: 0, to: 1 },
  seatdrive: { L: 'grip', R: 'grip', from: 0, to: 1 }, ladder: { L: 'grip', R: 'grip', from: 0, to: 1 }, pickup: { L: 'grip', R: 'grip', from: 0.27, to: 0.8 },
  ledge: { L: 'flat', R: 'flat', from: 0.13, to: 0.6 }, rope: { L: 'grip', R: 'grip', from: 0.2, to: 0.78 }, sword: { R: 'grip', from: 0, to: 1 } };
for (const [k, h] of Object.entries(MOVE_HANDS)) { const m = MOVES[k]; if (!m) continue; m.hands = h;
  m.keys = m.keys.map(([t, key]) => { if (t < h.from - 1e-6 || t > h.to + 1e-6) return [t, key]; const o = { ...key };
    for (const sd of ['L', 'R']) if (h[sd]) { if (o.shape && !o['shape' + (sd === 'L' ? 'R' : 'L')]) o['shape' + (sd === 'L' ? 'R' : 'L')] = o.shape; o['shape' + sd] = h[sd]; } return [t, o]; }); }

function LADDER() { return { spine: [8], chest: [4], head: [-16], upper: [-150, 0, 6], fore: [-30], thigh: [-40], shin: [70], foot: [-22], shape: 'grip', root: { plant: 0 } }; }
function ROPEKEYS() {
  const swing = (a) => ({ upperR: [-90 + 60 * Math.sin(a), 0, 40 + 20 * Math.cos(a)], foreR: [-30], shapeR: 'grip', spine: [2, -8], head: [-10] });
  const lean = { spine: [6], head: [-24], thigh: [-70], shin: [50], foot: [-20], upper: [-110, 0, 8], fore: [-40], shape: 'grip' };
  return [[0, STAND], [0.03, { upperR: [-20, 0, 8], foreR: [-70], shapeR: 'grip' }], [0.06, swing(0)], [0.08, swing(2)], [0.1, swing(4)], [0.12, swing(6)],
    [0.16, { upperR: [-160, 0, 20], foreR: [-10], handR: [-20], spine: [-6], chest: [-6], shapeR: 'open' }],
    [0.2, { upper: [-70, 0, 6], fore: [-60], spine: [-4], shape: 'grip', thighR: [-10], shinR: [16] }],
    [0.24, { upper: [-60, 0, 6], fore: [-40], spine: [-10], shape: 'grip', thighL: [-20], shinL: [30], root: { plant: 1, z: -0.06 } }],
    [0.3, { ...lean, root: { plant: 0, y: 0, pitch: -30, z: 0.4 } }],
    [0.78, { ...lean, root: { plant: 0, y: 1.9, pitch: -30, z: 0.4 } }]].concat(mantleKeys(3.2, 0.62, 0.73, 1, 0.26));

}
function MANTLE_U() { return { lift: -0.035, reach: 0, dip: 0.12, pull: 0.26, press: 0.42, tuck: 0.49, leg: 0.56, step: 0.72, crouch: 0.86, stand: 1 }; }
function mantleKeys(y, z, t0, t1, u0) {
  const R = (dy, dz, o = {}) => ({ plant: 0, y: y + dy, z: z + dz, ...o });
  const K = {
    lift: { upper: [-70, 0, 18], fore: [-125], shape: 'flat', spine: [2], head: [-10] },
    reach: { upper: [-80, 0, 12], fore: [-30], shape: 'flat', spine: [4], head: [-10] },
    dip: { upper: [-80, 0, 12], fore: [-30], shape: 'flat', head: [-10], thigh: [-30], shin: [55], foot: [-25], spine: [10] },
    pull: { upper: [-120, 0, 14], fore: [-80], shape: 'flat', spine: [4], chest: [4], head: [-6], thigh: [8], shin: [35], foot: [10], root: R(-1.3, -0.26) },
    press: { upper: [-10, 0, 14], fore: [-5], shape: 'flat', spine: [26], chest: [10], head: [-16], thigh: [-10], shin: [30], foot: [20], root: R(-0.98, -0.22) },
    tuck: { upper: [-10, 0, 14], fore: [-5], shape: 'flat', spine: [30], chest: [10], head: [-16], thighL: [-75, 0, 18], shinL: [145], footL: [10], thighR: [10], shinR: [40], footR: [20], root: R(-0.95, -0.2) },
    leg: { upper: [-10, 0, 14], fore: [-5], shape: 'flat', spine: [32], chest: [10], head: [-16], thighL: [-115, 0, 8], shinL: [130], footL: [-20], thighR: [15], shinR: [50], footR: [20], root: R(-0.92, -0.18) },
    step: { upper: [-30, 0, 10], fore: [-30], shape: 'relaxed', spine: [35], chest: [12], head: [-14], thighL: [-95], shinL: [120], footL: [-5], thighR: [-80], shinR: [125], footR: [-10], root: R(-0.5, 0.2) },
    crouch: { ...SQ, spine: [20], upper: [-30, 0, 6], fore: [-40], root: { y, z: z + 0.4 } },
    stand: { root: { y, z: z + 0.5 } },
  };
  return Object.entries(MANTLE_U()).filter(([, u]) => u >= u0).map(([k, u]) => [t0 + (t1 - t0) * u, K[k]]);
}
const ez = (u) => u * u * (3 - 2 * u), lerp = (a, b, u) => a + (b - a) * u;
function moveKeyAt(m, f) {
  const K = m.keys; let i = 0; while (i < K.length - 2 && K[i + 1][0] <= f) i++;
  const [t0, a] = K[i], [t1, b] = K[i + 1], u = ez(Math.min(1, Math.max(0, (f - t0) / Math.max(t1 - t0, 1e-6))));
  return { a, b, u };
}
function moveVal(a, b, u, nm, s) {
  const va = (s ? keyOf(a, nm, s) : a[nm]) || [0, 0, 0], vb = (s ? keyOf(b, nm, s) : b[nm]) || [0, 0, 0];
  return [0, 1, 2].map(k => lerp(va[k] || 0, vb[k] || 0, u));
}
function moveRoot(a, b, u) {
  const ra = a.root || {}, rb = b.root || {}, g = (o, k, d) => (o[k] === undefined ? d : o[k]);
  return { plant: lerp(g(ra, 'plant', 1), g(rb, 'plant', 1), u), ground: lerp(g(ra, 'ground', g(ra, 'plant', 1)), g(rb, 'ground', g(rb, 'plant', 1)), u), y: lerp(g(ra, 'y', 0), g(rb, 'y', 0), u), z: lerp(g(ra, 'z', 0), g(rb, 'z', 0), u), pitch: lerp(g(ra, 'pitch', 0), g(rb, 'pitch', 0), u), sole: lerp(g(ra, 'sole', 0), g(rb, 'sole', 0), u) };
}
const _ik1 = new THREE.Vector3(), _ik2 = new THREE.Vector3(), _ik3 = new THREE.Vector3(), _iq1 = new THREE.Quaternion(), _iq2 = new THREE.Quaternion(), _iq3 = new THREE.Quaternion(), _iI = new THREE.Quaternion();
function reach(chain, end, target, w = 1, rounds = 10) {
  if (!end || w <= 0 || chain.some(c => !c)) return;
  if (chain.length === 2 && rounds === 10) return reach2(chain, end, target, w);
  for (let k = 0; k < rounds; k++) for (let i = chain.length - 1; i >= 0; i--) {
    const b = chain[i].b; b.updateMatrixWorld(true);
    const jp = b.getWorldPosition(_ik1), ep = end.getWorldPosition(_ik2).sub(jp), tp = _ik3.copy(target).sub(jp);
    if (ep.lengthSq() < 1e-10 || tp.lengthSq() < 1e-10) continue;
    _iq1.setFromUnitVectors(ep.normalize(), tp.normalize()); if (w < 1) _iq1.slerpQuaternions(_iI, _iq1.clone(), w);   // (not _iq1 itself: three copies the first in, and the turn was lost, L155)
    b.getWorldQuaternion(_iq2).premultiply(_iq1); b.parent.getWorldQuaternion(_iq3).invert(); b.quaternion.copy(_iq3.multiply(_iq2));
    b.updateMatrixWorld(true);
  }
}
function reach2(chain, end, target, w) {
  const [u, f] = chain.map(c => c.b); u.updateMatrixWorld(true);
  const S = u.getWorldPosition(new THREE.Vector3()), E0 = f.getWorldPosition(new THREE.Vector3()), H0 = end.getWorldPosition(new THREE.Vector3());
  const l1 = S.distanceTo(E0), l2 = E0.distanceTo(H0), T = target.clone(), dv = T.clone().sub(S); let d = dv.length(); if (d < 1e-6) return;
  const dir = dv.divideScalar(d); d = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4);
  let n = E0.clone().sub(S); n.sub(dir.clone().multiplyScalar(n.dot(dir)));
  const hint = chain[1].poleHint, hw = hint ? chain[1].poleW ?? 1 : 0, bent = H0.clone().sub(S).length() < 0.985 * (l1 + l2); let hp = hingePole(chain[0], chain[1], dir);
  if (hw > 0) { const hv = hint.clone().sub(dir.clone().multiplyScalar(hint.dot(dir))).normalize(); hp = hp ? hp.lerp(hv, hw) : hv; }   // toward the move's pole as its weight comes up, never a jump onto it
  if (hp && hp.lengthSq() > 1e-6) n = hp;   // the elbow out the way its hinge bends from the keyed upper arm (L603): smooth with the keys, never a flip
  else if (!bent || n.lengthSq() < 1e-8) { const rq = u.parent.getWorldQuaternion(new THREE.Quaternion());
    n = new THREE.Vector3(0, -0.4, -1).applyQuaternion(rq); n.sub(dir.clone().multiplyScalar(n.dot(dir))); }
  n.normalize(); const ca = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
  const E = S.clone().addScaledVector(dir, l1 * ca).addScaledVector(n, l1 * sa), Tc = S.clone().addScaledVector(dir, d);
  const turnTo = (b, from, to) => { const q = new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize()); if (w < 1) q.slerpQuaternions(_iI, q.clone(), w);
    const wq = b.getWorldQuaternion(new THREE.Quaternion()).premultiply(q), pq = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert(); b.quaternion.copy(pq.multiply(wq)); b.updateMatrixWorld(true); };
  turnTo(u, E0.clone().sub(S), E.clone().sub(S));
  if (hw > 0) { const k = Math.min(1, hw / 0.25); hingeRoll(chain[0], chain[1], S, E, n, dir, w * k * k * (3 - 2 * k)); }   // fully on its hinge a quarter of the way up
  const E1 = f.getWorldPosition(new THREE.Vector3()), H1 = end.getWorldPosition(new THREE.Vector3()); turnTo(f, H1.sub(E1), Tc.sub(E1));
}
function hingeRoll(uj, fj, S, E, n, dir, w) {
  if (w <= 0 || !fj.side) return; const a = E.clone().sub(S).normalize(), ht = n.clone().cross(dir).normalize().multiplyScalar(hingeSense(fj));
  const wq = uj.b.getWorldQuaternion(new THREE.Quaternion()), h = fj.side.clone().normalize().applyQuaternion(wq).projectOnPlane(a).normalize(); ht.projectOnPlane(a).normalize();
  const phi = Math.atan2(a.dot(h.clone().cross(ht)), h.dot(ht)) * w;
  uj.b.quaternion.copy(uj.b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq.premultiply(new THREE.Quaternion().setFromAxisAngle(a, phi)))); uj.b.updateMatrixWorld(true);
}
function hingeSense(fj) {
  if (fj.hingeSgn === undefined) { const n = fj.side.clone().normalize(), kd = _hgY.clone().applyQuaternion(fj.q0.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(fj.side, (/shin|knee|calf/i.test(fj.b.name) ? 30 : -30) * Math.PI / 180)));
    fj.hingeSgn = Math.sign(_hgY.clone().cross(kd).dot(n)) || -1; }
  return fj.hingeSgn;
}
function hingePole(uj, fj, dir) {
  if (!uj || !fj || !fj.side || !fj.q0) return null; const n = fj.side.clone().normalize(), m = n.clone().cross(_hgY).multiplyScalar(hingeSense(fj));
  const mw = m.applyQuaternion(uj.b.getWorldQuaternion(new THREE.Quaternion())).negate(); mw.sub(dir.clone().multiplyScalar(mw.dot(dir)));
  return mw.lengthSq() > 1e-6 ? mw.normalize() : null;
}
const _hgY = new THREE.Vector3(0, 1, 0);
const moveGroup = env.moveGroup || new THREE.Group();
let moveP = null;
function propMat(c, r = 0.7, m = 0) { return new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }); }
function buildProps(m, rig) {
  moveGroup.clear(); const P = {}; moveP = P; const s = rig.root.scale.x, L = rig.legLen * s, x0 = rig.x0 || 0; P.L = L;
  for (const k of m.props || []) {
    if (k === 'box') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.34 * L, 0.26 * L, 0.26 * L), propMat(0x8a6a48)); P.boxHome = new THREE.Vector3(x0, 0.13 * L, 0.5 * L); b.position.copy(P.boxHome); moveGroup.add(b); P.box = b; }
    if (k === 'ledge') { const h = 1.42 * L, b = new THREE.Mesh(new THREE.BoxGeometry(1.6 * L, h, 1.4 * L), propMat(0x7d7468, 0.95)); b.position.set(x0, h / 2, 0.58 * L + 0.7 * L); moveGroup.add(b); P.ledge = { y: h, z: 0.58 * L }; }
    if (k === 'ladder') {
      const g = 0.3 * L, z = 0.46 * L, n = 16, w = 0.55 * L, mat = propMat(0x9b7b52);
      for (const sx of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.05 * L, g * (n + 1), 0.06 * L), mat); r.position.set(x0 + sx * w / 2, g * (n + 1) / 2, z); moveGroup.add(r); }
      for (let i = 1; i <= n; i++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * L, 0.022 * L, w, 10), mat); r.rotation.z = Math.PI / 2; r.position.set(x0, i * g, z); moveGroup.add(r); }
      P.ladder = { g, z };
    }
    if (k === 'wall') { const h = 3.2 * L, b = new THREE.Mesh(new THREE.BoxGeometry(2 * L, h, 1.4 * L), propMat(0x8c8378, 0.95)); b.position.set(x0, h / 2, 0.62 * L + 0.7 * L); moveGroup.add(b); P.wall = { y: h, z: 0.62 * L }; }
    if (k === 'rope') {
      P.rope = new THREE.Mesh(new THREE.BufferGeometry(), propMat(0xcdb98a, 0.9)); moveGroup.add(P.rope);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.05 * L, 0.012 * L, 8, 16, Math.PI * 1.3), propMat(0xa0a6ae, 0.4, 0.45)); P.hook = hook; moveGroup.add(hook);
    }
    if (k === 'mug') { const g = new THREE.Group(), clay = propMat(0x8c5a3c, 0.6), h = 0.075, r = 0.032;   // metres: a mug is a mug at any size of bird
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, h, 20, 1, true), clay); g.add(body);
      const base = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 20), clay); base.rotation.x = Math.PI / 2; base.position.y = -h / 2; g.add(base);
      const ale = new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 20), propMat(0xb07a2a, 0.3)); ale.rotation.x = -Math.PI / 2; ale.position.y = h * 0.32; g.add(ale);
      const hd = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 8, 14, Math.PI), clay); hd.rotation.z = -Math.PI / 2; hd.position.set(r + 0.002, 0, 0); g.add(hd);
      g.userData.h = h; moveGroup.add(g); P.mug = g; }
    if (k === 'sword') P.sword = attachSword(rig, L);
    if (k === 'dummy') { const d = new THREE.Group(), straw = propMat(0xc8a860, 0.95), wood = propMat(0x6b4f35, 0.85);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * L, 0.03 * L, 1.7 * L, 10), wood); post.position.y = 0.85 * L; d.add(post);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * L, 0.13 * L, 0.55 * L, 14), straw); body.position.y = 1.25 * L; d.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.09 * L, 14, 10), straw); head.position.y = 1.65 * L; d.add(head);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * L, 0.025 * L, 0.6 * L, 8), wood); arm.rotation.z = Math.PI / 2; arm.position.y = 1.4 * L; d.add(arm);
      moveGroup.add(d); P.dummy = d; }
    if (k === 'bench') { const b = new THREE.Mesh(new THREE.BoxGeometry(1.3 * L, 1, 0.5 * L), propMat(0x8a6a48, 0.85)); moveGroup.add(b); P.bench = b; }
    if (k === 'wheel') { const w = new THREE.Mesh(new THREE.TorusGeometry(WHEEL.r, 0.016, 10, 40), propMat(0x2c2c2a, 0.6)); moveGroup.add(w); P.wheel = w; }
    if (k === 'canteen') { const g = new THREE.Group(), c = new THREE.Mesh(new THREE.CylinderGeometry(0.075 * L, 0.075 * L, 0.04 * L, 24), propMat(0x78806a, 0.45, 0.5)); c.rotation.z = Math.PI / 2; g.add(c);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.014 * L, 0.014 * L, 0.03 * L, 12), propMat(0x282826, 0.6)); cap.position.y = 0.085 * L; g.add(cap); moveGroup.add(g); P.canteen = g;
      g.userData.hold = { grip: [-0.032 * L, -0.01 * L, 0], mouth: [0, 0.1 * L, 0], palm: [1, 0, 0], along: [0, 1, 0] };   // the palm flat on its outer face, fingers up toward the spout (never through its body, L171), drunk from the spout
      P.canteenParts = []; current.traverse(o => { if (o.isMesh && /^part_?canteen(cap)?$/i.test(o.name)) P.canteenParts.push(o); }); }
    if (k === 'sandwich') { const g = new THREE.Group(), bread = propMat(0xd9b27a, 0.9);
      for (const y of [-0.012, 0.012]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.11 * L, 0.012 * L, 0.11 * L), bread); b.position.y = y * L; g.add(b); }
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.115 * L, 0.012 * L, 0.115 * L), propMat(0x6f9a3a, 0.8)); g.add(f); moveGroup.add(g); P.food = g;
      g.userData.hold = { grip: [0, -0.03 * L, -0.03 * L], mouth: [0, 0, 0.058 * L] }; }   // held under its back half, bitten at its front edge
    if (k === 'cup') { const g = new THREE.Group(), c = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * L, 0.04 * L, 0.12 * L, 20), propMat(0xe8e2d4, 0.5)); g.add(c);
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.025 * L, 0.007 * L, 8, 14), propMat(0xe8e2d4, 0.5)); h.position.x = 0.05 * L; g.add(h); moveGroup.add(g); P.food = g;
      g.userData.hold = { grip: [0.045 * L, 0, 0], mouth: [0, 0.06 * L, 0.047 * L] }; }   // held by the handle, drunk from the near rim: the cup square in front of the mouth, never beside it (L171)
    if (k === 'stars') { P.stars = []; for (let i = 0; i < 3; i++) { const st = star(L); st.visible = false; moveGroup.add(st); P.stars.push(st); } }
  }
  return P;
}
function star(L) {
  const sh = new THREE.Shape(), r1 = 0.06 * L, r0 = 0.018 * L;
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? r0 : r1; i ? sh.lineTo(r * Math.cos(a), r * Math.sin(a)) : sh.moveTo(r, 0); }
  return new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.006 * L, bevelEnabled: false }), propMat(0xb4bac2, 0.35, 0.45));
}
function attachSword(rig, L) {
  const a = rig.arms.find(x => x.sx < 0) || rig.arms[1]; if (!a || !a.hand) return null;
  const g = new THREE.Group(), steel = propMat(0xd4d9e0, 0.32, 0.45), leather = propMat(0x3b2a22, 0.8);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.008 * L, 0.05 * L, 0.95 * L), steel); blade.position.z = 0.56 * L; g.add(blade);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.03 * L, 0.2 * L, 0.03 * L), propMat(0x8a7040, 0.4, 0.8)); guard.position.z = 0.08 * L; g.add(guard);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * L, 0.02 * L, 0.16 * L, 10), leather); grip.rotation.x = Math.PI / 2; g.add(grip);
  walkRest(rig.root); rig.root.updateMatrixWorld(true);
  const hb = a.hand.b, hp = hb.getWorldPosition(new THREE.Vector3()), tip = (a.fingers[0] && a.fingers[0].jt) ? a.fingers[0].jt.b.getWorldPosition(new THREE.Vector3()) : hp.clone().add(new THREE.Vector3(0, -0.1 * L, 0));
  g.position.copy(hp.clone().lerp(tip, 0.9)); g.lookAt(g.position.clone().add(new THREE.Vector3(0, 0, 1))); g.updateMatrixWorld(true);
  hb.attach(g); return g;
}
const SQUISH = 0.03, SPREAD = 0.55, SQUISH_WIN = [0.06, 0.1];
const squishU = { uSq: { value: new THREE.Vector4(0, 0, 0, 0) }, uSqB: { value: new THREE.Vector4(0, 0, 0, 0) } };
function squishMats(root, U = squishU) {   // once per model: every skinned mesh's material learns the seat's press (a crew member's own uniforms, L622)
  if (!root || root.userData.squish) return; root.userData.squish = true;
  root.traverse(o => { if (!o.isSkinnedMesh) return; o.material = [].concat(o.material).map(m0 => { if (m0.userData && m0.userData.squish) return m0; const m = m0.clone(), prev = m0.onBeforeCompile, key = m0.customProgramCacheKey ? m0.customProgramCacheKey() : '';
    m.userData = { ...(m0.userData || {}), squish: true }; m.customProgramCacheKey = () => key + '|squish';
    m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m0, sh, r); Object.assign(sh.uniforms, U);
      sh.vertexShader = 'uniform vec4 uSq, uSqB;\n' + sh.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>
        if (uSq.w > 0.5) { vec4 wq_ = modelMatrix * vec4(transformed, 1.0); float dp_ = uSq.x - wq_.y; vec2 rel_ = wq_.xz - uSq.yz;
          if (dp_ > 0.0 && abs(rel_.x) < uSqB.x && rel_.y > uSqB.y && rel_.y < uSqB.z) { float fw_ = 1.0 - smoothstep(uSqB.w * ${SQUISH_WIN[0] / SQUISH_WIN[1]}, uSqB.w, dp_);
            wq_.y += dp_ * fw_; float rl_ = length(rel_); if (rl_ > 1e-5) wq_.xz += rel_ / rl_ * dp_ * ${SPREAD.toFixed(2)} * fw_;
            transformed = (inverse(modelMatrix) * wq_).xyz; } }`); };
    return m; }); if (o.material.length === 1) o.material = o.material[0]; });
}
function squishSet(P, top, pv, L) {   // the press for this frame; off when nothing sits
  if (!P || top === null) { squishU.uSq.value.w = 0; return; }
  squishU.uSq.value.set(top, pv.x, pv.z, 1); squishU.uSqB.value.set(0.65 * L, -0.31 * L, 0.19 * L, SQUISH_WIN[1] * L);
}
const SEAT_AT = 0.7;
const CREW_SQUISH = 0.08;   // 0.05 left the Rig Rats' pedaller's right seat 3 cm in his saddle on the down stroke
function seatSquashAt(S, w) { const dp = S.top - w.y, rx = w.x - S.cx, rz = w.z - S.cz; if (!S.on || dp <= 0 || Math.abs(rx) >= S.rx || rz <= -S.rz || rz >= S.rz) return w;
  const u = Math.min(1, Math.max(0, (dp - SQUISH_WIN[0] / SQUISH_WIN[1] * S.win) / ((1 - SQUISH_WIN[0] / SQUISH_WIN[1]) * S.win))), fw = 1 - u * u * (3 - 2 * u); w.y += dp * fw;
  const rl = Math.hypot(rx, rz); if (rl > 1e-5) { w.x += rx / rl * dp * SPREAD * fw; w.z += rz / rl * dp * SPREAD * fw; } return w; }
function crewSeat(c, r, seat) {   // this frame's press for a seated crew member (off when seat is null)
  const R = c.root; if (!c.sqU) { c.sqU = { uSq: { value: new THREE.Vector4(0, 0, 0, 0) }, uSqB: { value: new THREE.Vector4(0, 0, 0, 0) } }; c.sq = { on: false }; squishMats(R, c.sqU); R.userData.seatSquash = (w) => seatSquashAt(c.sq, w); }
  if (!seat || !R.parent) { c.sq.on = false; c.sqU.uSq.value.w = 0; return; }
  R.parent.updateMatrixWorld(true); const C = R.parent.localToWorld(new THREE.Vector3(...seat.c)), sc = R.parent.getWorldScale(new THREE.Vector3()).x;
  Object.assign(c.sq, { on: true, top: C.y, cx: C.x, cz: C.z, rx: seat.r[0] * sc, rz: seat.r[1] * sc, win: CREW_SQUISH * (r.H || 0.5) * sc });
  c.sqU.uSq.value.set(C.y, C.x, C.z, 1); c.sqU.uSqB.value.set(c.sq.rx, -c.sq.rz, c.sq.rz, c.sq.win); }
function seatTopOf(rig, L) {
  const pv = rig.pelvis.b.getWorldPosition(new THREE.Vector3()), vis = new Map(); let y = Infinity; rig.root.updateMatrixWorld(true);
  for (const [o, i, , , bn] of skinPts(rig)) { if (!/^(pelvis|hip|thigh|butt|glute|cheek)/.test(bn)) continue; if (!vis.has(o)) vis.set(o, shown(o)); if (!vis.get(o)) continue;
    const q = o.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(o.matrixWorld); if (q.y > pv.y || Math.abs(q.x - pv.x) > 0.65 * L || q.z < pv.z - 0.31 * L || q.z > pv.z + 0.19 * L) continue; y = Math.min(y, q.y); }
  return y < Infinity ? y : null;
}
function seatPrep(rig, name) {   // null when no seat was found: the old drop, and no second try
  const P = moveP, m = MOVES[name], L = rig.legLen * rig.root.scale.x; P.seatRec = true;
  try { movePose(rig, name, (name === 'sit' ? SEAT_AT : 0.5) * m.len); const y = seatTopOf(rig, L); P.seatTop = y === null ? null : Math.max(0.005 * L, y + SQUISH * L); } finally { P.seatRec = false; }
}
function moveRest(root) {
  walkRest(root); const rig = root && root.userData.walkRig; if (rig) { root.position.z = 0; root.rotation.x = 0; } floor.position.set(0, 0.001, 0);
  if (moveP && moveP.sword && moveP.sword.parent) moveP.sword.parent.remove(moveP.sword);
  if (moveP && moveP.canteenParts) moveP.canteenParts.forEach(o => { o.visible = true; });
  moveGroup.clear(); moveP = null; squishU.uSq.value.w = 0;
}
function soleLow(rig) {
  const v = new THREE.Vector3(); let now = Infinity; for (const [o, i] of skinPts(rig)) { if (!shown(o)) continue; now = Math.min(now, o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).y); }
  let rest = rig.sole0; if (rest === undefined) { const keep = []; rig.root.traverse(o => { if (o.isBone) keep.push([o, o.quaternion.clone()]); }); const p0 = rig.root.position.clone(), x0 = rig.root.rotation.x;
    boneRest(rig.root, true); rig.root.position.set(rig.x0 || 0, 0, 0); rig.root.rotation.x = 0; rig.root.updateMatrixWorld(true); rest = Infinity;
    for (const [o, i] of skinPts(rig)) { if (!shown(o)) continue; rest = Math.min(rest, o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).y); }
    for (const [o, q] of keep) o.quaternion.copy(q); rig.root.position.copy(p0); rig.root.rotation.x = x0; rig.root.updateMatrixWorld(true);
    now = Infinity; for (const [o, i] of skinPts(rig)) { if (!shown(o)) continue; now = Math.min(now, o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).y); } }
  return { now, rest };
}
function movePose(rig, name, t) {
  if (moveP && moveP.bench && moveP.seatTop === undefined && !moveP.seatRec) seatPrep(rig, name);
  if (moveP && (name === 'ledge' || name === 'rope') && !moveP.pushTab && !PUSH.rec) buildPushTab(rig, name);
  if (moveP && (name === 'ledge' || name === 'rope') && moveP.pushTab && !moveP.handTab && !PUSH.rec && !HOUT.rec) buildHandTab(rig, name);
  const m = MOVES[name], f = (t % m.len) / m.len, { a, b, u } = moveKeyAt(m, f), r = rig.root, s = r.scale.x, L = rig.legLen * s;
  const J = (nm, jt, s_) => { if (!jt) return; const v = moveVal(a, b, u, nm, s_); turn(jt, v[0], v[1], v[2]); };
  J('pelvis', rig.pelvis); J('spine', rig.spine); J('chest', rig.chest); J('neck', rig.neck); J('head', rig.head);
  for (const [nm, jt] of rig.neckJ || []) J(nm, jt); J('jaw', rig.jaw);
  const pv = moveVal(a, b, u, 'pelvis')[0];
  for (const l of rig.legs) { const sL = l.side > 0 ? 'L' : 'R', mir = l.side > 0 ? 1 : -1;
    for (const nm of ['thigh', 'shin', 'foot']) { const v = moveVal(a, b, u, nm, sL); turn(l[nm], v[0] - (nm === 'thigh' ? pv : 0), v[1] * mir, v[2] * mir); } }
  for (const ar of rig.arms) { const sL = (ar.sx || 1) > 0 ? 'L' : 'R', mir = (ar.sx || 1) > 0 ? 1 : -1;
    if (ar.held) { for (const jt of [ar.upper, ar.fore, ar.hand]) if (jt) jt.b.quaternion.copy(jt.q0); for (const fi of ar.fingers || []) if (fi.jt) fi.jt.b.quaternion.copy(fi.jt.q0); continue; }   // L590
    const up = moveVal(a, b, u, 'upper', sL); turn(ar.upper, up[0], up[1] * mir, up[2] * mir + ar.lower);
    const fo = moveVal(a, b, u, 'fore', sL); turn(ar.fore, fo[0], fo[1] * mir, fo[2] * mir);
    const ha = moveVal(a, b, u, 'hand', sL); turn(ar.hand, ha[0], ha[1] * mir, ha[2] * mir);
    for (const fi of ar.fingers || []) curlFinger(ar, fi, lerp(fingerCurlAt(a, sL, fi), fingerCurlAt(b, sL, fi), u)); }
  const R = moveRoot(a, b, u); r.rotation.x = R.pitch * D; r.position.set(rig.x0 || 0, 0, 0); r.updateMatrixWorld(true);
  if (rig.az0 === undefined) rig.az0 = 0;
  const yP = rig.ankle0 * s - ankleLow(rig), zP = -(rig.legs.reduce((q, l) => q + (l.foot || l.shin).b.getWorldPosition(_v).z, 0) / rig.legs.length - rig.az0);
  r.position.y = lerp(R.y * L, yP + R.y * L, R.ground); r.position.z = R.z * L + zP * R.plant; r.updateMatrixWorld(true);
  if (R.sole > 0) { const lo = soleLow(rig); if (rig.sole0 === undefined) rig.sole0 = lo.rest; const up = rig.sole0 - lo.now; if (up > 0) { r.position.y += up * R.sole; r.updateMatrixWorld(true); } }
  const pw = rig.pelvis.b.getWorldPosition(_v); floor.position.set(pw.x, Math.max(0, R.y * L * R.ground) + 0.001, pw.z);
  hipHelpers(rig); clothBend(rig);
  if (moveP) moveProps(rig, name, f, m);
  tailLife(rig, { t: f * (MOVES[name] ? MOVES[name].len : 1) });   // the tail alive and clear in every move (L188)
}
function armOf(rig, sx) { return rig.arms.find(a => (a.sx || 1) === sx); }
function legOf(rig, sd) { return rig.legs.find(l => l.side === sd); }
const _mp = new THREE.Vector3(), _mq = new THREE.Vector3();
function moveProps(rig, name, f, m) {
  const P = moveP, L = P.L, x0 = rig.x0 || 0, aL = armOf(rig, 1), aR = armOf(rig, -1), lL = legOf(rig, 1), lR = legOf(rig, -1);
  const hand = (a) => a.hand.b.getWorldPosition(new THREE.Vector3());
  const win = (lo, hi, e = 0.04) => Math.min(1, Math.max(0, Math.min((f - lo) / e, (hi - f) / e)));
  if (name === 'pickup' && P.box) {   // L166: hands from the sides down in front to the box's sides with the bend, the box up with them, and back
    const cl = (x) => Math.min(1, Math.max(0, x)), wb = Math.min(ez(cl(f / 0.2)), ez(cl((1 - f) / 0.14)));
    const lift = Math.min(ez(cl((f - 0.27) / 0.2)), ez(cl((0.8 - f) / 0.18)));
    const pv = rig.pelvis.b.getWorldPosition(new THREE.Vector3()), hold = new THREE.Vector3(x0, pv.y + 0.3 * L, pv.z + 0.36 * L);
    P.box.position.copy(P.boxHome).lerp(hold, lift); P.box.updateMatrixWorld(true);
    sideArms(rig, P, name, f, aL, aR);
    for (const [a, sx] of [[aL, 1], [aR, -1]]) { if (!a) continue;
      const out = (0.17 + 0.03 * (1 - wb)) * L + 0.025, T = new THREE.Vector3(P.box.position.x + sx * out, P.box.position.y + 0.03 * L, P.box.position.z);
      a.fore.poleHint = new THREE.Vector3(sx * PICK_POLE[0], PICK_POLE[1], PICK_POLE[2]).applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion())).normalize(); a.fore.poleW = 1;   // elbows out and back round the box, set, the reach easing in by wb (L608)
      reach([a.upper, a.fore], a.hand.b, T, wb); a.fore.poleHint = null; }
    if (lift > 0 && aL && aR) {   // carried, the box goes where her hands are (L608): between the palms, never ahead of them
      const mid = palmOf(aL, L).add(palmOf(aR, L)).multiplyScalar(0.5).add(new THREE.Vector3(0, -0.03 * L, 0)), k = ez(cl(lift / 0.15));
      P.box.position.lerp(mid, k); P.box.position.y = Math.max(0.13 * L, P.box.position.y); P.box.updateMatrixWorld(true); }
  }
  if (name === 'ledge' && P.ledge) tablePush(rig, P, f);
  if (name === 'ledge' && P.ledge) mantleLimbs(rig, P, P.ledge, (f - 0.12) / 0.88, -0.068, aL, aR, lL, lR);
  if (name === 'ladder' && P.ladder) ladderLimbs(rig, P, f, m);
  if (m && m.rail === 'wait' && !P.bench) sideArms(rig, P, name, f, aL, aR);
  if (P.bench || P.canteen || P.food || name === 'annoyed') dailyScene(rig, P, name, f, aL, aR);
  if (name === 'rope' && P.rope) ropeScene(rig, P, f, aL, aR, lL, lR);
  if (P.stars) starScene(rig, P, name, f, aR);
  if (name === 'wingsip' && P.mug) birdSipScene(rig, P, f);
  if (name === 'sword' && P.sword && P.dummy) swordScene(rig, P, f, aR);
  if (name === 'dash' && P.sword) { const c = DASH_CUT, w = f <= c[0] || f >= c[3] ? 0 : f < c[1] ? ez((f - c[0]) / (c[1] - c[0])) : f > c[2] ? ez((c[3] - f) / (c[3] - c[2])) : 1; if (w > 0) { swordScene(rig, P, Math.min(DASH_PATH[DASH_PATH.length - 1][0], Math.max(DASH_PATH[0][0], f)), aR, DASH_PATH, w, DASH_FLAT); faceAhead(rig, w); } }
  if ((name === 'ledge' && P.ledge) || (name === 'rope' && P.rope)) { tableHands(rig, P, f); return; }   // a climb's table, smooth
  const fx = ['seatdrive', 'ladder', 'pickup'].includes(name) && m.hands, wo = fx ? 1 - win(m.hands.from, m.hands.to, 0.05) : 1;   // eased in and out round the hold, never a jump
  if (wo > 0) for (const a of [aL, aR]) { if (!a || (a === aR && P.stars)) continue;
    const held = a === aL && P.canteen && P.canteen.visible ? P.canteen : a === aR && P.food ? P.food : null, h0 = a.hand.b.getWorldPosition(new THREE.Vector3());
    handsOut(rig, [a], wo); if (held) { const dv = a.hand.b.getWorldPosition(new THREE.Vector3()).sub(h0); held.position.add(dv); for (const k of ['gripW', 'mouthW']) if (held.userData[k]) held.userData[k].add(dv); held.updateMatrixWorld(true); } }
}
const _hq = new THREE.Quaternion();
function mouthOf(rig, L) {   // a point just in front of the lips (lipsOf), following the head
  const h = rig.head.b.getWorldQuaternion(new THREE.Quaternion()).multiply(rig.headQ0.clone().invert());
  return lipsOf(rig, L).add(new THREE.Vector3(0, 0, 0.045 * L).applyQuaternion(h));
}
function sideArms(rig, P, name, f, aL, aR) {
  const L = P.L, vis = new Map(), sh = (o) => { if (!vis.has(o)) vis.set(o, shown(o)); return vis.get(o); };
  const pts = []; for (const [o, i, arm] of skinPts(rig)) { if (arm || !sh(o)) continue; pts.push(o.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(o.matrixWorld)); }
  for (const [a, sx] of [[aL, 1], [aR, -1]]) { if (!a) continue;
    const k = name === 'waveon' && sx < 0 ? Math.min(1, Math.max(0, Math.min((f - 0.04) / 0.06, (0.97 - f) / 0.1))) : 0, w = 1 - k * k * (3 - 2 * k); if (w <= 0) continue;
    a.upper.b.updateMatrixWorld(true); const S = a.upper.b.getWorldPosition(new THREE.Vector3()), E = a.fore.b.getWorldPosition(new THREE.Vector3()), H = a.hand.b.getWorldPosition(new THREE.Vector3());
    const len = 0.985 * (S.distanceTo(E) + E.distanceTo(H)), hip = rig.pelvis.b.getWorldPosition(new THREE.Vector3());
    let y = S.y - len, out = -Infinity; for (let it = 0; it < 2; it++) { out = -Infinity;   // the body's outer side at the wrist's height
      for (const q of pts) if (q.y > y - 0.06 * L && q.y < y + 0.12 * L && Math.abs(q.z - hip.z) < 0.16 * L && (q.x - hip.x) * sx > 0) out = Math.max(out, (q.x - hip.x) * sx);
      const x = hip.x + sx * (Math.max(out, 0.08 * L) + 0.035), dx = x - S.x, dz = 0.012 * L + hip.z - S.z; y = S.y - Math.sqrt(Math.max(0.01, len * len - dx * dx - dz * dz)); }
    const T = new THREE.Vector3(hip.x + sx * (Math.max(out, 0.08 * L) + 0.035), y, hip.z + 0.012 * L);
    reachBlend(a, T, w); a.hand.b.quaternion.slerp(a.hand.q0, w); a.hand.b.updateMatrixWorld(true); }
}
function reachBlend(a, T, w, kq) {
  if (w <= 0) return; const ku = kq ? kq[0] : a.upper.b.quaternion.clone(), kf = kq ? kq[1] : a.fore.b.quaternion.clone();
  a.upper.b.quaternion.copy(ku); a.fore.b.quaternion.copy(kf); a.upper.b.updateMatrixWorld(true); reach([a.upper, a.fore], a.hand.b, T, 1);
  if (w < 1) { a.upper.b.quaternion.copy(ku.clone().slerp(a.upper.b.quaternion, w)); a.fore.b.quaternion.copy(kf.clone().slerp(a.fore.b.quaternion, w)); a.upper.b.updateMatrixWorld(true); }
}
function dailyScene(rig, P, name, f, aL, aR) {
  const L = P.L, win = (lo, hi, e = 0.08) => Math.min(1, Math.max(0, Math.min((f - lo) / e, (hi - f) / e)));
  if (P.bench) { const pv = rig.pelvis.b.getWorldPosition(new THREE.Vector3()), top = P.seatTop ?? Math.max(0.05 * L, pv.y - 0.13 * L);   // her own seat's height (L607)
    P.bench.scale.y = top; P.bench.position.set(pv.x, top / 2, pv.z - 0.06 * L); P.bench.visible = name !== 'sit' || f > 0.3;
    if (P.seatTop !== null && P.seatTop !== undefined) { squishMats(current); squishSet(P, P.bench.visible ? top : null, pv, L); } }
  if (P.bench) {   // seated hands rest on the thighs, halfway to the knee, unless the move is using that hand
    const sat = name === 'sit' ? Math.min(1, Math.max(0, (f - 0.25) / 0.2)) : 1;
    for (const [a, sx] of [[aL, 1], [aR, -1]]) { if ((sx < 0 && (P.food || name === 'sitwave')) || P.wheel) continue; const lg = legOf(rig, sx); if (!lg || !a) continue;
      const hip = lg.thigh.b.getWorldPosition(new THREE.Vector3()), knee = lg.shin.b.getWorldPosition(new THREE.Vector3()), k = hip.clone().lerp(knee, 0.45);
      const along = knee.clone().sub(hip).setY(0).normalize().add(new THREE.Vector3(-sx * 0.25, 0, 0)).normalize();
      const below = rig.pelvis.b.getWorldPosition(new THREE.Vector3()).y + 0.05 * L, top = thighTop(rig, lg, 0.45), y0 = top > -Infinity ? top + 0.035 * L : k.y + 0.07 * L;
      let lift = 0; const kq = [a.upper.b.quaternion.clone(), a.fore.b.quaternion.clone()], kh = a.hand.b.quaternion.clone();
      for (let it = 0; it < 3; it++) {   // set on the thigh's top, the hand lying level along it, then lifted out of it (each try from the keys, L605)
        a.hand.b.quaternion.copy(kh); reachBlend(a, _mp.set(k.x + sx * 0.02 * L, y0 + lift, k.z), sat, kq); layFlat(a.hand.b, sat, along);
        if (sat <= 0) break; const d = handInLap(rig, sx, below); if (d < 0.004) break; lift += (d + 0.003) / Math.max(sat, 0.3); } } }
  if (P.wheel && P.bench) {   // hands at ten and two, the wheel turning +-0.25 rad over the loop
    const pv = rig.pelvis.b.getWorldPosition(new THREE.Vector3()), top = Math.max(0.05 * L, pv.y - 0.13 * L), rq = rig.root.getWorldQuaternion(new THREE.Quaternion());
    const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(rq), c = new THREE.Vector3(pv.x, top + WHEEL.up, pv.z - 0.06 * L).addScaledVector(fw, WHEEL.fwd);
    const tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(WHEEL.tilt, 0, 0)).premultiply(rq), sway = 0.25 * Math.sin(2 * Math.PI * f);
    P.wheel.position.copy(c); P.wheel.quaternion.copy(tq).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), sway));
    for (const [a, sx] of [[aL, 1], [aR, -1]]) { if (!a) continue; const ang = Math.PI / 2 - sx * 1.05 + sway;
      const g = new THREE.Vector3(Math.cos(ang) * WHEEL.r, Math.sin(ang) * WHEEL.r, 0).applyQuaternion(tq).add(c), tg = new THREE.Vector3(-Math.sin(ang), Math.cos(ang), 0).applyQuaternion(tq);
      gripBar(a, g, tg, c.clone().sub(g).normalize().add(new THREE.Vector3(0, 0, 1).applyQuaternion(tq)), 0.016, L, P.wheel, rig); } }
  if (name === 'annoyed') { const w = win(0.1, 0.92, 0.06);
    for (const [a, sx] of [[aL, 1], [aR, -1]]) { const lg = legOf(rig, sx); if (!lg || !a) continue; const hp = lg.thigh.b.getWorldPosition(new THREE.Vector3()), y0 = hp.y + 0.12 * L;
      const side = waistSide(rig, y0, sx), tgt = side ? new THREE.Vector3(side.x + sx * 0.022, y0 + 0.035, side.z - 0.035) : _mp.set(hp.x + sx * 0.07 * L, y0, hp.z + 0.02 * L);
      const hq0 = a.hand.b.getWorldQuaternion(new THREE.Quaternion()); reach([a.upper, a.fore], a.hand.b, tgt, w);
      aimHand(a, new THREE.Vector3(0, -0.55, 1).normalize().applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion())), new THREE.Vector3(-sx, 0, 0).applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion())), w, hq0); } }
  if (P.canteen) {   // the left hand takes it off the hip and up: the spout at the lips, tipped up as the head goes back
    const parts = P.canteenParts, held = f > 0.12 && f < 0.92, home = parts.length ? new THREE.Box3().setFromObject(parts[0]).getCenter(new THREE.Vector3()) : null;
    parts.forEach(o => { o.visible = !held; }); P.canteen.visible = held;
    const up = win(0.2, 0.84, 0.18), tip = win(0.36, 0.7, 0.12);   // eased up and down over about a second each (L171)
    const lgL = legOf(rig, 1), side0 = lgL ? lgL.thigh.b.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0.11 * L, 0.02 * L, 0).applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion()))) : null;   // no canteen on the model: from beside the left hip, never from inside the body (L171)
    holdAt(rig, aL, P.canteen, home || side0 || rig.pelvis.b.getWorldPosition(new THREE.Vector3()), up, 0.4 + 0.28 * tip, win(0.03, 0.97, 0.15), L);
  }
  if (P.food) {   // the right hand: held over the lap, then to the mouth for each bite or sip
    const bites = name === 'sandwich' ? [[0.12, 0.34], [0.64, 0.8]] : [[0.12, 0.8]];
    const up = Math.max(...bites.map(([lo, hi]) => win(lo, hi, name === 'sip' ? 0.2 : 0.08)));
    holdAt(rig, aR, P.food, lapOf(rig, L), up, name === 'sip' ? 0.12 + 0.2 * win(0.32, 0.66, 0.12) : 0.06, 1, L);
  }
}
function palmOf(a, L) {
  const w = a.hand.b.getWorldPosition(new THREE.Vector3()), k = new THREE.Vector3(); let n = 0, th = null;
  for (const fi of a.fingers || []) { if (!fi.jt) continue; const nm = bname(fi.jt.b.name);
    if (/^finger\d_?1/.test(nm)) { k.add(fi.jt.b.getWorldPosition(_v)); n++; } else if (/^thumb_?1/.test(nm)) th = fi.jt.b.getWorldPosition(new THREE.Vector3()); }
  if (!n) return w; k.divideScalar(n); const p = w.clone().lerp(k, 0.55);
  if (th) p.add(th.sub(p).multiplyScalar(0.35));   // toward the thumb: into the palm, not on the back of the hand
  return p;
}
function lipsOf(rig, L) { return rig.head.b.localToWorld(rig.lipsLocal.clone()); }
function lapOf(rig, L) {   // above the lap: between the thighs' middles, a hand's height over them, a little forward
  const l1 = legOf(rig, 1), l2 = legOf(rig, -1), m = new THREE.Vector3();
  for (const lg of [l1, l2]) m.add(lg.thigh.b.getWorldPosition(new THREE.Vector3()).lerp(lg.shin.b.getWorldPosition(new THREE.Vector3()), 0.55));
  return m.multiplyScalar(0.5).add(new THREE.Vector3(0, 0.16 * L, 0.02 * L));
}
function fingerOf(a, re) { return (a.fingers || []).find(fi => fi.jt && re.test(bname(fi.jt.b.name))); }
function aimHand(a, dT, pT, w = 1, from = null) {   // the hand turned so it points along dT with its palm toward pT, w of the way from `from` (its world turn before)
  const F = handFrame(a); if (!F) return; const M0 = new THREE.Matrix4().makeBasis(F.d, F.p, F.d.clone().cross(F.p)), p2 = pT.clone().addScaledVector(dT, -pT.dot(dT)).normalize();
  const M1 = new THREE.Matrix4().makeBasis(dT, p2, dT.clone().cross(p2)), R = new THREE.Quaternion().setFromRotationMatrix(M1.multiply(M0.transpose()));
  const q = F.hq.clone().premultiply(R); if (from && w < 1) q.copy(from.clone().slerp(q, w)); a.hand.b.quaternion.copy(a.hand.b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q)); a.hand.b.updateMatrixWorld(true);
}
function waistSide(rig, y0, sx) {   // the side of the trunk at height y0 on side sx: its outermost point and the middle front to back
  const vis = new Map(); let best = null, zs = 0, n = 0; const v = new THREE.Vector3();
  for (const { p: v, bn, o } of bodyPts(rig)) { if (!/^(pelvis|spine)/.test(bn) || rigidPiece(o)) continue;
    if (Math.abs(v.y - y0) > 0.025) continue; zs += v.z; n++; if (!best || v.x * sx > best.x * sx) best = v.clone(); }
  return best && n ? { x: best.x, z: zs / n } : null;
}
function handFrame(a) {   // the closed hand's frame: wrist, the knuckles' middle, along the hand (d), the knuckle line as the fingers curl about it (c), the palm's side (p)
  const m = fingerOf(a, /^finger2_?1/); if (!m) return null; const hb = a.hand.b; hb.updateMatrixWorld(true);
  const w = hb.getWorldPosition(new THREE.Vector3()), hq = hb.getWorldQuaternion(new THREE.Quaternion()), ks = [1, 2, 3, 4].map(i => fingerOf(a, new RegExp('^finger' + i + '_?1'))).filter(Boolean).map(f => f.jt.b.getWorldPosition(new THREE.Vector3()));
  const k = ks.reduce((t, v) => t.add(v), new THREE.Vector3()).divideScalar(ks.length), d = k.clone().sub(w).normalize();
  let c = (m.jt.curl ? m.jt.curl.clone() : new THREE.Vector3(0, 0, 1)).applyQuaternion(hq);
  if (ks.length > 1) { const kl = ks[0].clone().sub(ks[ks.length - 1]); if (kl.dot(c) < 0) kl.negate(); c = kl; }
  c.sub(d.clone().multiplyScalar(c.dot(d))).normalize(); return { w, k, d, c, p: c.clone().cross(d).normalize(), hq };
}
function gripCentre(a, rad, pad = 0) {   // where a bar's centre sits in the closed hand: at the knuckles, out from the palm by the bar's radius and the palm's flesh
  const F = handFrame(a); if (!F) return a.hand.b.getWorldPosition(new THREE.Vector3());
  return F.k.clone().addScaledVector(F.p, rad + 0.017 + pad).addScaledVector(F.d, 0.004);   // across the palm at the fingers' roots, as a power grip holds a bar
}
function turnHandOn(a, T, face, G = null) {   // the hand turned so its knuckle line lies along T, the palm toward `face`, the hand pointing from the shoulder to the bar
  const F = handFrame(a); if (!F) return; const hb = a.hand.b, { w, d, c, hq } = F;
  let c2 = T.clone().normalize(); const fa = (G ? G.clone() : w.clone()).sub(a.upper.b.getWorldPosition(new THREE.Vector3())).normalize();   // from the shoulder to the bar: steady while the arm moves
  const d2 = fa.sub(c2.clone().multiplyScalar(fa.dot(c2))).normalize(); if (c2.clone().cross(d2).dot(face) < 0) c2.negate();
  const B = new THREE.Matrix4().makeBasis(d, c, d.clone().cross(c)), B2 = new THREE.Matrix4().makeBasis(d2, c2, d2.clone().cross(c2));
  const R = new THREE.Quaternion().setFromRotationMatrix(B2.multiply(B.transpose()));
  hq.premultiply(R); hb.quaternion.copy(hb.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(hq)); hb.updateMatrixWorld(true);
}
function ringIn(rig, ring, sx) {   // the arm's skin inside a ring's tube (a torus: the wheel's rim): deepest, and the mean way out of it
  ring.updateMatrixWorld(true); const R = ring.geometry.parameters.radius, rad = ring.geometry.parameters.tube, inv = ring.matrixWorld.clone().invert(), rq = ring.getWorldQuaternion(new THREE.Quaternion());
  const v = new THREE.Vector3(), m = new THREE.Vector3(); let d = 0, n = 0;
  for (const [o, j, arm] of skinPts(rig)) { if (!arm || !shown(o)) continue; o.getVertexPosition(j, v).applyMatrix4(o.matrixWorld); if ((v.x - ring.position.x) * sx < 0) continue; v.applyMatrix4(inv);
    const p = Math.hypot(v.x, v.y); if (p < 1e-6) continue; const r = v.clone().sub(new THREE.Vector3(v.x / p * R, v.y / p * R, 0)), q = r.length() - rad;
    if (q < -0.002) { d = Math.max(d, -q); m.add(r.normalize().applyQuaternion(rq)); n++; } }
  return { d, m: n ? m.divideScalar(n) : m, n };
}
function gripBar(a, G, T, face, rad, L, ring = null, rig = null) {
  let pad = 0;   // a thick glove: the bar set further out from the palm until the fingers' roots clear it
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 0; k < 4; k++) { turnHandOn(a, T, face, G); const off = gripCentre(a, rad, pad).sub(a.hand.b.getWorldPosition(new THREE.Vector3()));
      reach([a.upper, a.fore], a.hand.b, _mp.copy(G).sub(off)); }
    turnHandOn(a, T, face, G); if (!ring) return;
    const left = closeOn(rig, a, ring); if (left < 0.003) return; pad += left + 0.002; }
}
function closeOn(rig, a, ring, sh = 'grip') {   // each finger and the thumb closed only until it meets the rim, never through it
  ring.updateMatrixWorld(true); const side = (a.sx || 1) > 0 ? 'l' : 'r', inv = ring.matrixWorld.clone().invert(), R = ring.geometry.parameters.radius, rad = ring.geometry.parameters.tube, v = new THREE.Vector3();
  const chains = {}; for (const [o, j, arm, leg, bn] of skinPts(rig)) { const m = arm && bn && bn.endsWith(side) && bn.match(/^(finger\d|thumb)/); if (m && shown(o)) (chains[m[1]] = chains[m[1]] || []).push([o, j]); }
  let left = 0; const depth = (pts) => { let d = 0; for (const [o, j] of pts) { o.getVertexPosition(j, v).applyMatrix4(o.matrixWorld).applyMatrix4(inv); const q = Math.hypot(Math.hypot(v.x, v.y) - R, v.z) - rad; d = Math.max(d, -q); } return d; };
  for (const [key, pts] of Object.entries(chains)) { const fis = (a.fingers || []).filter(fi => fi.jt && bname(fi.jt.b.name).startsWith(key)); if (!fis.length) continue;
    const at = (t) => { for (const fi of fis) curlFinger(a, fi, shapeCurl(sh, fi) * t); a.hand.b.updateMatrixWorld(true); return depth(pts); };
    const most = HANDS.fist.f / HANDS[sh].f; let lo = 0, hi = most; if (at(most) < 0.003) { lo = most; } else for (let i = 0; i < 7; i++) { const t = (lo + hi) / 2; if (at(t) < 0.003) lo = t; else hi = t; }
    left = Math.max(left, at(lo)); }
  return left;
}
const HOLD_ARC = 0.18, HOLD_POLE = [1, -0.8, 0.3];
const CLIMB_POLE = [1, -0.4, -1];   // a climbing arm's elbow: out to its side, back and a little down, set (L603): read back from the last solve it swung off its hinge (a ledge, 68 degrees)
function withPole(rig, a, pole, fn, pw = 1) {   // fn run with the arm's elbow set by `pole` (root frame, x toward the arm's own side) by pw of the way, then the hint cleared
  if (a && a.held) return;   // a hand holding its own prop keeps its hold on a climb too (L590, L603: a gun arm on a rope)
  if (!a || !a.fore) return fn(); a.fore.poleHint = new THREE.Vector3((a.sx || 1) * pole[0], pole[1], pole[2]).applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion())).normalize(); a.fore.poleW = Math.min(1, Math.max(0, pw));
  try { return fn(); } finally { a.fore.poleHint = null; }
}   // how far out in front of the chest a held prop's way up to the mouth bows, in leg lengths, and the way (body's side, up, forward) its elbow stands off the line from shoulder to hand (L603)
function holdAt(rig, a, prop, rest, u, tilt, w, L) {
  if (a.held) return;   // a hand already holding its own prop (L590: a held gun) keeps it; it takes no other (L603)
  const hd = prop.userData.hold, G = new THREE.Vector3(...hd.grip), M = new THREE.Vector3(...hd.mouth), rq = rig.root.getWorldQuaternion(new THREE.Quaternion());
  const side = new THREE.Vector3(1, 0, 0).applyQuaternion(rq), fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(rq);
  const q0 = rq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
  const q = new THREE.Quaternion().setFromAxisAngle(side, -tilt * Math.PI * ez(u)).multiply(q0);
  const restP = rest.clone().sub(G.clone().applyQuaternion(q0)), lips = lipsOf(rig, L), atP = lips.clone().sub(M.clone().applyQuaternion(q));
  prop.quaternion.copy(q); prop.position.copy(restP).lerp(atP, ez(u)).addScaledVector(fwd, HOLD_ARC * L * Math.sin(Math.PI * ez(u)));
  prop.userData.gripW = G.clone().applyQuaternion(q).add(prop.position); prop.userData.mouthW = M.clone().applyQuaternion(q).add(prop.position); prop.userData.at = u;
  prop.updateMatrixWorld(true); faceOut(rig, prop, L); const hq0 = a.hand.b.getWorldQuaternion(new THREE.Quaternion()), kq = [a.upper.b.quaternion.clone(), a.fore.b.quaternion.clone()];   // L171: never into the face; brought out along the face's forward
  a.fore.poleHint = new THREE.Vector3((a.sx || 1) * HOLD_POLE[0], HOLD_POLE[1], HOLD_POLE[2]).applyQuaternion(rq).normalize(); a.fore.poleW = ez(u);   // the elbow out and down as the hand comes up (L603)
  for (let k = 0; k < 4; k++) {   // the palm onto the grip
    rig.root.updateMatrixWorld(true);
    if (hd.palm) aimHand(a, new THREE.Vector3(...hd.along).applyQuaternion(prop.quaternion), new THREE.Vector3(...hd.palm).applyQuaternion(prop.quaternion), w, hq0);
    const off = palmOf(a, L).sub(a.hand.b.getWorldPosition(new THREE.Vector3()));
    reachBlend(a, _mp.copy(prop.userData.gripW).sub(off), w, kq);
  }
  const again = () => { for (let k = 0; k < 2; k++) { rig.root.updateMatrixWorld(true); if (hd.palm) aimHand(a, new THREE.Vector3(...hd.along).applyQuaternion(prop.quaternion), new THREE.Vector3(...hd.palm).applyQuaternion(prop.quaternion), w, hq0); const off = palmOf(a, L).sub(a.hand.b.getWorldPosition(new THREE.Vector3()));
    reachBlend(a, _mp.copy(prop.userData.gripW).sub(off), w, kq); } };
  const pw = ez(Math.min(1, u / 0.15));
  for (let k = 0; k < 5 && pw > 0; k++) {
    const d = chestIn(rig, a, CHEST_LO); if (d < 0.004) break; const push = fwd.clone().multiplyScalar((d + 0.004) * pw);
    prop.position.add(push); prop.userData.gripW.add(push); prop.userData.mouthW.add(push); again(); }
  a.fore.poleHint = null;
}
function chestIn(rig, a, lo = 0.02) {
  const side = (a.sx || 1) > 0 ? 'l' : 'r', vis = new Map(), sh = (o) => { if (!vis.has(o)) vis.set(o, shown(o)); return vis.get(o); }, H = [], G = [];
  const top = (rig.neck || rig.chest).b.getWorldPosition(new THREE.Vector3()), seg = new THREE.Line3((rig.spine || rig.pelvis).b.getWorldPosition(new THREE.Vector3()), top), len = seg.distance();
  H.push(...handPts(rig, side, /./).filter((_, k) => k % 3 === 0)); for (const { p, bn } of bodyPts(rig)) if (/^(spine|chest)/.test(bn)) G.push(p);   // every third arm point: a centimetre apart, enough (L171, speed)
  const c = new THREE.Vector3(), near = G.map(q => { const t = seg.closestPointToPointParameter(q, true); seg.at(t, c); return { t, r: q.distanceTo(c), dir: q.clone().sub(c).normalize() }; });
  let d = 0; for (const p of H) { const t = seg.closestPointToPointParameter(p, false); if (t <= lo || t >= 0.98) continue; seg.at(t, c); const r = p.distanceTo(c), u = p.clone().sub(c).normalize();
    let R = 0; for (const q of near) if (Math.abs(q.t - t) * len < 0.03 && q.dir.dot(u) > 0.92) R = Math.max(R, q.r); if (R > 0) d = Math.max(d, R - r); }
  return d;
}
function rigidPiece(o) {   // a solid on one bone (a canteen, a buckle): a thing she wears, not her shape
  if (o.userData.rigidPiece === undefined) { const w = o.geometry.attributes.skinWeight; let r = !!w; if (w) for (let i = 0; i < w.count; i += 7) if (w.getX(i) < 0.999) { r = false; break; } o.userData.rigidPiece = r; }
  return o.userData.rigidPiece;
}
function bodyIn(rig, a) {
  const side = (a.sx || 1) > 0 ? 'l' : 'r', vis = new Map(), sh = (o) => { if (!vis.has(o)) vis.set(o, shown(o)); return vis.get(o); }, H = [];
  const wp = (j) => j.b.getWorldPosition(new THREE.Vector3()), segs = [];
  const hips = rig.legs.length ? rig.legs.reduce((q, l) => q.add(wp(l.thigh)), new THREE.Vector3()).multiplyScalar(1 / rig.legs.length) : wp(rig.pelvis);
  const wr = wp(a.hand); const top = wp(rig.neck || rig.chest), up = top.clone().sub(hips).normalize(), L = rig.legLen * rig.root.scale.x;
  segs.push({ seg: new THREE.Line3(hips.clone().addScaledVector(up, -0.12 * L), top), re: /^(pelvis|spine|chest)/, G: [] });
  for (const lg of rig.legs) segs.push({ leg: true, seg: new THREE.Line3(wp(lg.thigh), wp(lg.shin)), re: new RegExp('^(thigh|hip|knee)\\d*' + (lg.side > 0 ? 'l' : 'r') + '$'), G: [] });
  H.push(...handPts(rig, side));
  for (const { p: v0, bn, o } of bodyPts(rig)) { if (rigidPiece(o) || v0.distanceToSquared(wr) >= 0.06) continue; for (const S of segs) if (S.re.test(bn)) { const v = v0.clone(); v.o = o.name; S.G.push(v); break; } }
  const c = new THREE.Vector3(), out = { d: 0, u: new THREE.Vector3(), p: null };
  const sho = wp(a.upper);
  for (const S of segs) { const len = S.seg.distance(); if (!S.G.length || len < 1e-6) continue; const ax = S.seg.delta(new THREE.Vector3()).normalize();
    const near = S.G.map(q => { const t = S.seg.closestPointToPointParameter(q, true); S.seg.at(t, c); return { t, r: q.distanceTo(c), dir: q.clone().sub(c).normalize(), o: q.o }; });
    for (const p of H) { const t = S.seg.closestPointToPointParameter(p, false); if (t <= 0.03 || t >= 0.97) continue; S.seg.at(t, c); const r = p.distanceTo(c), u = p.clone().sub(c).normalize();
      let R = 0, ro = null, best = 0.03; for (const q of near) { const dt = (q.t - t) * len, an = Math.acos(Math.min(1, q.dir.dot(u))) * q.r, lat = Math.hypot(dt, an); if (lat < best) { best = lat; R = q.r; ro = q.o; } }   // the surface point square over it, not the widest near it (a waist above wider hips)
      if (R > 0 && R - r > out.d) { out.d = R - r; out.p = p; out.o = ro;
        if (S.leg) { out.u.copy(sho).sub(c); out.u.addScaledVector(ax, -out.u.dot(ax)).normalize(); } else out.u.copy(u); } } }   // off a thigh: toward its own shoulder (a hand deep in a thigh found the far side nearer and was pushed through)
  return out;
}
function handsOut(rig, arms, w = 1) {
  for (const a of arms) { if (!a) continue;
    for (let k = 0; k < 4; k++) { const q = bodyIn(rig, a); if (q.d < 0.003) break;
      const hq = a.hand.b.getWorldQuaternion(new THREE.Quaternion()), t = a.hand.b.getWorldPosition(new THREE.Vector3()).addScaledVector(q.u, (q.d + 0.006) * w);
reach([a.upper, a.fore], a.hand.b, t, 1); a.hand.b.quaternion.copy(a.hand.b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(hq)); a.hand.b.updateMatrixWorld(true); } }
}
function headIn(rig, prop) {
  const H = [], hc = rig.head.b.getWorldPosition(new THREE.Vector3()); let d = 0;
  for (const { p, bn, o } of bodyPts(rig)) { if (!(/^(head|jaw|neck)/.test(bn) || FACE_BONE.test(bn)) || rigidPiece(o) || /beard|mous|hair|brow|lash|hat/i.test(o.name)) continue; H.push(p); }   // the face, not soft hair over it or a hat
  if (!H.length) return 0; const c = hc.clone(); c.y = H.reduce((t, q) => t + q.y, 0) / H.length;
  const n = H.length, DX = new Float32Array(n), DY = new Float32Array(n), DZ = new Float32Array(n), RR = new Float32Array(n); let rmax = 0;   // each skin point's way and distance from the head's middle, once
  H.forEach((q, k) => { const x = q.x - c.x, y = q.y - c.y, z = q.z - c.z, r = Math.hypot(x, y, z) || 1; DX[k] = x / r; DY[k] = y / r; DZ[k] = z / r; RR[k] = r; rmax = Math.max(rmax, r); });
  const v = new THREE.Vector3();
  prop.traverse(m => { if (!m.isMesh) return; const pa = m.geometry.attributes.position; for (let i = 0; i < pa.count; i += 2) { v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld);
    const x = v.x - c.x, y = v.y - c.y, z = v.z - c.z, r = Math.hypot(x, y, z); if (r >= rmax || r < 1e-6) continue; const ux = x / r, uy = y / r, uz = z / r;
    let R = 0, bd = 0.985; for (let k = 0; k < n; k++) { const dd = DX[k] * ux + DY[k] * uy + DZ[k] * uz; if (dd > bd) { bd = dd; R = RR[k]; } }   // the skin square over it (the nose stands out over the lips)
    if (R > r) d = Math.max(d, R - r); } });
  return d;
}
function faceOut(rig, prop, L) {
  const fw = mouthOf(rig, L).sub(lipsOf(rig, L)).normalize();
  for (let k = 0; k < 4; k++) { const d = headIn(rig, prop); if (d < 0.002) break; const push = fw.clone().multiplyScalar(d + 0.003);
    prop.position.add(push); prop.userData.gripW.add(push); prop.userData.mouthW.add(push); prop.updateMatrixWorld(true); }
}
const CHEST_LO = 0.3;
function aroundBody(rig, a, again, wt = 1) {   // the smallest swing of the elbow out that clears the body, found by halving (a fixed step jumped frame to frame: choppy, L171); wt eases it in and out with the move's own weight (L603)
  if (chestIn(rig, a, CHEST_LO) < 0.004) return; const sx = a.sx || 1, q0 = [a.upper, a.fore, a.hand].map(j => j.b.quaternion.clone());
  const S = a.upper.b.getWorldPosition(new THREE.Vector3()), H = a.hand.b.getWorldPosition(new THREE.Vector3()), ax = H.clone().sub(S).normalize(), E = a.fore.b.getWorldPosition(new THREE.Vector3());
  const out = new THREE.Vector3(sx, -0.3, 0).applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion())), sg = ax.clone().cross(E.clone().sub(S)).dot(out) >= 0 ? 1 : -1;
  const at = (ang) => { [a.upper, a.fore, a.hand].forEach((j, k) => j.b.quaternion.copy(q0[k])); a.upper.b.updateMatrixWorld(true);
    const q = new THREE.Quaternion().setFromAxisAngle(ax, sg * ang), wq = a.upper.b.getWorldQuaternion(new THREE.Quaternion()).premultiply(q);
    a.upper.b.quaternion.copy(a.upper.b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq)); a.upper.b.updateMatrixWorld(true); again(); return chestIn(rig, a, CHEST_LO) < 0.004; };
  if (!at(1.12)) { [a.upper, a.fore, a.hand].forEach((j, k) => j.b.quaternion.copy(q0[k])); a.upper.b.updateMatrixWorld(true); return; }   // nothing clears: the arm as it was (the full test swing was left on for that frame: a 64 degree pop, a held drink, L603)
  let lo = 0, hi = 1.12; for (let k = 0; k < 7; k++) { const mid = (lo + hi) / 2; if (at(mid)) hi = mid; else lo = mid; } at(hi * Math.min(1, Math.max(0, wt)));
}
function ladderLimbs(rig, P, f, m) {
  const { g, z } = P.ladder, L = P.L, x0 = rig.x0 || 0, beats = 4, u = f * beats, r = rig.root;
  r.position.y = g * u; r.position.z = z - 0.38 * L; r.updateMatrixWorld(true); floor.position.set(r.position.x, 0.001, r.position.z);
  const lv = (base, lo, hi) => { const c = Math.floor(u / 2), fr = (u / 2) - c, p = Math.min(1, Math.max(0, (fr - lo) / (hi - lo))); return { lev: base + 2 * c + 2 * ez(p), lift: Math.sin(Math.PI * p) }; };
  const aR = armOf(rig, -1), aL = armOf(rig, 1), lL = legOf(rig, 1), lR = legOf(rig, -1);
  const tgt = [[aR, 8, 0, 0.25, -1, true], [lL, 1, 0.25, 0.5, 1, false], [aL, 7, 0.5, 0.75, 1, true], [lR, 2, 0.75, 1, -1, false]];
  for (const [o, base, lo, hi, sx, isArm] of tgt) {
    const q = lv(base, lo, hi), y = q.lev * g, back = q.lift * 0.14 * L;
    if (isArm) reach([o.upper, o.fore], o.hand.b, _mp.set(x0 + sx * 0.16 * L, y - 0.05 * L, z - 0.05 * L - back));
    else reach([o.thigh, o.shin], o.foot.b, _mp.set(x0 + sx * 0.12 * L, y + rig.ankle0 * r.scale.x * 0.6, z - 0.13 * L - back));
  }
}
function ropeHands(rig, P, top, yR, yL, w, aL, aR) {   // both hands on the taut rope in front of the chest
  const L = P.L, x0 = rig.x0 || 0, c = rig.chest.b.getWorldPosition(new THREE.Vector3()), rz = Math.min(top.z - 0.03 * L, c.z + 0.45 * L);
  withPole(rig, aR, CLIMB_POLE, () => reach([aR.upper, aR.fore], aR.hand.b, _mp.set(x0 - 0.03 * L, yR, rz), w), w); withPole(rig, aL, CLIMB_POLE, () => reach([aL.upper, aL.fore], aL.hand.b, _mp.set(x0 + 0.03 * L, yL, rz), w), w);
}
function ropeScene(rig, P, f, aL, aR, lL, lR) {
  const L = P.L, x0 = rig.x0 || 0, top = new THREE.Vector3(x0, P.wall.y + 0.02 * L, P.wall.z + 0.02 * L), pts = [];
  const hR = aR.hand.b.getWorldPosition(new THREE.Vector3());
  const win = (lo, hi, e) => Math.min(1, Math.max(0, Math.min((f - lo) / e, (hi - f) / e)));
  let hook = null;
  if (f >= 0.03 && f < 0.155) { const a = (f - 0.03) / 0.125 * 6 * 2; hook = hR.clone().add(new THREE.Vector3(0, -0.35 * L * Math.cos(a * 0.6), 0.35 * L * Math.sin(a * 0.6))); for (let i = 0; i <= 8; i++) pts.push(hR.clone().lerp(hook, i / 8)); }
  else if (f >= 0.155 && f < 0.2) { const u = (f - 0.155) / 0.045; hook = hR.clone().lerp(top, u); hook.y += Math.sin(Math.PI * u) * 0.8 * L; for (let i = 0; i <= 12; i++) { const w = i / 12, p = hR.clone().lerp(hook, w); p.y += Math.sin(Math.PI * w) * 0.15 * L * (1 - u); pts.push(p); } }
  else if (f >= 0.2) hook = top.clone();
  if (f >= 0.2) tablePush(rig, P, f);
  if (f >= 0.2 && f < 0.8) {
    const c = rig.chest.b.getWorldPosition(new THREE.Vector3()), rz = Math.min(top.z - 0.03 * L, c.z + 0.45 * L);
    let yR = c.y + 0.12 * L, yL = c.y - 0.06 * L;
    const climbing = f > 0.3 && f < 0.78, k = (f - 0.3) / 0.48 * 10;
    if (climbing) { const fr = k % 1, up = 0.2 * L * Math.sin(Math.PI * fr); if (Math.floor(k) % 2) yR += up; else yL += up; }
    ropeHands(rig, P, top, yR, yL, ez(Math.min(1, (f - 0.2) / 0.05)), aL, aR);
    feetOnWall(rig, P, win(0.27, 0.87, 0.03), climbing ? k : -1, lL, lR);
    const h1 = aR.hand.b.getWorldPosition(new THREE.Vector3()), h2 = aL.hand.b.getWorldPosition(new THREE.Vector3()), hi = h1.y > h2.y ? h1 : h2, lo = h1.y > h2.y ? h2 : h1;
    pts.push(top.clone(), hi, lo); const end = lo.clone(); end.y = 0.02 * L; end.z = Math.min(end.z + 0.1 * L, top.z - 0.03 * L);
    for (let i = 1; i <= 8; i++) pts.push(lo.clone().lerp(end, i / 8).add(_mq.set(0, 0, -0.04 * L * Math.sin(Math.PI * i / 8))));
  } else if (f >= 0.8) {
    { const c = rig.chest.b.getWorldPosition(new THREE.Vector3()); ropeHands(rig, P, top, c.y + 0.12 * L, c.y - 0.06 * L, 1, aL, aR); }   // from where the rope left them (L167): no jump
    mantleLimbs(rig, P, P.wall, (f - 0.73) / 0.27, 0.26, aL, aR, lL, lR);
    feetOnWall(rig, P, win(0.27, 0.87, 0.07), -1, lL, lR);   // the feet stay on the wall through the pull, let go slowly (L167)
    pts.push(top.clone()); for (let i = 1; i <= 8; i++) pts.push(new THREE.Vector3(x0, top.y - i / 8 * (top.y - 0.02 * L), top.z - 0.03 * L));
  }
  P.rope.geometry.dispose();
  if (pts.length > 1) { P.rope.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(8, pts.length * 4), 0.01 * L, 6); P.rope.visible = true; }
  else { P.rope.geometry = new THREE.BufferGeometry(); P.rope.visible = false; }
  P.hook.visible = !!hook; if (hook) { P.hook.position.copy(hook); P.hook.rotation.set(0, 0, Math.PI / 2); }
}
const _sv = new THREE.Vector3(), CONTACT = 0.025;
function skinPts(rig) {   // about 8000 skin points across every skinned piece, picked once per model
  if (rig.skinPts) return rig.skinPts; const ms = []; let n = 0; current.traverse(o => { if (o.isSkinnedMesh) { ms.push(o); n += o.geometry.attributes.position.count; } });
  const st = Math.max(1, Math.ceil(n / 8000)), pts = [];
  for (const o of ms) { const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
    for (let i = 0; i < o.geometry.attributes.position.count; i += st) { let bi = 0, bw = -1;   // its main bone: an arm's point or the body's
      if (si) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > bw) { bw = sw.getComponent(i, k); bi = si.getComponent(i, k); }
      const bn = si && o.skeleton.bones[bi] ? bname(o.skeleton.bones[bi].name) : ''; pts.push([o, i, /^(hand|finger|thumb|forearm|elbow)/.test(bn), /^(thigh|hip|knee)/.test(bn), bn]); } }
  return (rig.skinPts = pts);
}
function shown(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
function bodyPts(rig) {
  let key = 0; for (const j of [rig.pelvis, rig.spine, rig.chest, rig.neck, rig.head, ...rig.legs.flatMap(l => [l.thigh, l.shin])]) if (j) { j.b.updateMatrixWorld(true); const e = j.b.matrixWorld.elements; key += e[12] * 1.3 + e[13] * 1.7 + e[14] * 2.3 + e[0] + e[5] * 0.7 + e[10] * 0.3 + e[1] * 0.11 + e[4] * 0.13; }
  if (rig.bodyPtsKey === key && rig.bodyPtsVal) return rig.bodyPtsVal; const vis = new Map(), out = [];
  for (const [o, i, arm, leg, bn] of skinPts(rig)) { if (arm || !bn || /^(upperarm|forearm|hand|finger|thumb|elbow)/.test(bn)) continue; if (!vis.has(o)) vis.set(o, shown(o)); if (!vis.get(o)) continue;
    out.push({ p: o.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(o.matrixWorld), bn, o }); }
  rig.bodyPtsKey = key; return (rig.bodyPtsVal = out);
}
function handPts(rig, side, re = /^(hand|finger|thumb)/) {   // the skin points of one side's hand (or arm), placed now
  const vis = new Map(), out = []; for (const [o, i, arm, leg, bn] of skinPts(rig)) { if (!arm || !bn || !bn.endsWith(side) || !re.test(bn)) continue; if (!vis.has(o)) vis.set(o, shown(o)); if (!vis.get(o)) continue; out.push(o.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(o.matrixWorld)); }
  return out;
}
function intoSolid(rig, g, tol = CONTACT) {   // the skin points inside the box past its face g.z and more than CONTACT under its top g.y (a palm or a sole resting on the top is touching it, not in it): how many, how deep
  const vis = new Map(), who = {}; let n = 0, dz = 0, dy = 0, deep = 0;
  for (const [o, i] of skinPts(rig)) { if (!vis.has(o)) vis.set(o, shown(o)); if (!vis.get(o)) continue;
    o.getVertexPosition(i, _sv).applyMatrix4(o.matrixWorld);
    if (_sv.y < g.y - CONTACT && _sv.z > g.z + tol) { n++; who[o.name] = (who[o.name] || 0) + 1; const a = _sv.z - g.z, b = g.y - _sv.y; dz = Math.max(dz, a); dy = Math.max(dy, b); deep = Math.max(deep, Math.min(a, b)); } }
  return { n, dz, dy, deep, who };
}
function thighTop(rig, lg, t0) {   // the top of the thigh's skin or cloth, t0 of the way from hip to knee (its height)
  const seg = new THREE.Line3(lg.thigh.b.getWorldPosition(new THREE.Vector3()), lg.shin.b.getWorldPosition(new THREE.Vector3())), len = seg.distance(), c = new THREE.Vector3(), vis = new Map();
  let top = -Infinity; for (const [o, i, arm, leg] of skinPts(rig)) { if (!leg) continue; if (!vis.has(o)) vis.set(o, shown(o)); if (!vis.get(o)) continue;
    o.getVertexPosition(i, _sv).applyMatrix4(o.matrixWorld); const t = seg.closestPointToPointParameter(_sv, true); if (Math.abs(t - t0) * len > 0.04) continue;
    seg.at(t, c); const r = _sv.distanceTo(c); if (r < 0.2 && _sv.y > c.y + 0.6 * r) top = Math.max(top, _sv.y); }
  return top;
}
function handInLap(rig, sx, below) {   // how deep the hand's skin sits inside either thigh (metres; 0 when on or off it): each
  const vis = new Map(), H = [], G = []; const sh = (o) => { if (!vis.has(o)) vis.set(o, shown(o)); return vis.get(o); };
  for (const [o, i, arm, leg] of skinPts(rig)) { if (!(arm || leg) || !sh(o)) continue; o.getVertexPosition(i, _sv).applyMatrix4(o.matrixWorld); if (_sv.y > below) continue;
    if (arm) { if (_sv.x * sx > 0.02) H.push(_sv.clone()); } else G.push(_sv.clone()); }
  let d = 0; const seg = new THREE.Line3(), c = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  for (const lg of rig.legs) { seg.set(lg.thigh.b.getWorldPosition(new THREE.Vector3()), lg.shin.b.getWorldPosition(new THREE.Vector3())); const len = seg.distance();
    const near = G.map(q => { const t = seg.closestPointToPointParameter(q, true); seg.at(t, c); return { t, r: q.distanceTo(c), dir: q.clone().sub(c).normalize() }; }).filter(x => x.t > 0.15 && x.t < 0.95 && x.r < 0.2);
    for (const p of H) { const t = seg.closestPointToPointParameter(p, true); if (t <= 0.15 || t >= 0.95) continue; seg.at(t, c); const r = p.distanceTo(c); u.copy(p).sub(c).normalize();
      let R = 0; for (const q of near) if (Math.abs(q.t - t) * len < 0.025 && q.dir.dot(u) > 0.9) R = Math.max(R, q.r);
      if (R > 0) d = Math.max(d, R - r); } }
  return d;
}
const PUSH = { rec: false, tmp: null };
function buildPushTab(rig, name) {   // three rounds: each poses every sample with the push so far and adds what is still inside
  const P = moveP, g = name === 'ledge' ? P.ledge : P.wall, n = 300, Y = new Float32Array(n + 1), Z = new Float32Array(n + 1), len = MOVES[name].len;
  const widen = (A, k) => A.map((_, i) => { let m = 0; for (let j = Math.max(0, i - k); j <= Math.min(n, i + k); j++) m = Math.max(m, A[j]); return m; });
  const blur = (A, k) => A.map((_, i) => { let t = 0, c = 0; for (let j = Math.max(0, i - k); j <= Math.min(n, i + k); j++) { t += A[j]; c++; } return t / c; });
  const smooth = () => ({ n, Y: blur(blur(widen(Y, 6), 4), 4), Z: blur(blur(widen(Z, 6), 4), 4) });
  PUSH.rec = true; PUSH.tmp = { n, Y: new Float32Array(n + 1), Z: new Float32Array(n + 1) };
  try { for (let round = 0; round < 2; round++) { let worst = 0;
    for (let i = 0; i <= n; i++) { movePose(rig, name, Math.min(i / n, 0.9999) * len); rig.root.updateMatrixWorld(true); const q = intoSolid(rig, g);
      const hy = rig.pelvis.b.getWorldPosition(new THREE.Vector3()).y, up = hy > g.y - 0.12 * P.L;
      if (q.n) { worst = Math.max(worst, up ? q.dy : q.dz); if (up) Y[i] += q.dy + 0.006; else Z[i] += q.dz + 0.006; } }
    PUSH.tmp = smooth(); if (worst < 0.003) break; } } finally { PUSH.rec = false; }
  P.pushTab = PUSH.tmp;
}
function tablePush(rig, P, f) {
  const T = PUSH.rec ? PUSH.tmp : P.pushTab; if (!T) return; const x = Math.min(1, Math.max(0, f)) * T.n, i = Math.min(T.n - 1, Math.floor(x)), u = x - i;
  const r = rig.root; r.position.y += lerp(T.Y[i], T.Y[i + 1], u); r.position.z -= lerp(T.Z[i], T.Z[i + 1], u); r.updateMatrixWorld(true);
}
const HOUT = { rec: false, tmp: null };
function buildHandTab(rig, name) {
  const P = moveP, n = 300, len = MOVES[name].len, mk = () => rig.arms.map(() => Array.from({ length: n + 1 }, () => new THREE.Vector3()));
  const sm = (V) => { const m = V.map(v => v.length()), wide = V.map((_, i) => { let b = i; for (let j = Math.max(0, i - 6); j <= Math.min(n, i + 6); j++) if (m[j] > m[b]) b = j; return V[b].clone(); });
    let A = wide; for (let k = 0; k < 2; k++) A = A.map((_, i) => { const t = new THREE.Vector3(); let c = 0; for (let j = Math.max(0, i - 4); j <= Math.min(n, i + 4); j++) { t.add(A[j]); c++; } return t.multiplyScalar(1 / c); }); return A; };
  const acc = mk(); HOUT.rec = true; HOUT.tmp = mk();
  try { for (let round = 0; round < 5; round++) { let worst = 0;
    for (let i = 0; i <= n; i++) { movePose(rig, name, Math.min(i / n, 0.9999) * len); rig.root.updateMatrixWorld(true); const iq = rig.root.getWorldQuaternion(new THREE.Quaternion()).invert();
      rig.arms.forEach((a, k) => { const q = bodyIn(rig, a); if (q.d > 0.003) { worst = Math.max(worst, q.d); acc[k][i].add(q.u.clone().applyQuaternion(iq).multiplyScalar(q.d + 0.006)); } }); }
    HOUT.tmp = acc.map(sm); if (worst < 0.003) break; } } finally { HOUT.rec = false; }
  P.handTab = HOUT.tmp;
}
function tableHands(rig, P, f) {
  const T = HOUT.rec ? HOUT.tmp : P.handTab; if (!T || !T.length || !T[0]) return; /* a bird: no hands to set on the table */ const n = T[0].length - 1, x = Math.min(1, Math.max(0, f)) * n, i = Math.min(n - 1, Math.floor(x)), u = x - i, rq = rig.root.getWorldQuaternion(new THREE.Quaternion());
  rig.arms.forEach((a, k) => { const v = T[k][i].clone().lerp(T[k][i + 1], u); if (v.lengthSq() < 1e-8) return; v.applyQuaternion(rq);
    const hq = a.hand.b.getWorldQuaternion(new THREE.Quaternion()); reach([a.upper, a.fore], a.hand.b, a.hand.b.getWorldPosition(new THREE.Vector3()).add(v), 1);
    a.hand.b.quaternion.copy(a.hand.b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(hq)); a.hand.b.updateMatrixWorld(true); });
}
function solidPush(rig, g) {   // the whole body moved out of the box by its deepest point, the shorter way: back or up
  const r = rig.root; for (let it = 0; it < 3; it++) { r.updateMatrixWorld(true); const q = intoSolid(rig, g); if (!q.n) break;
    if (q.dz <= q.dy) r.position.z -= q.dz + 0.004; else r.position.y += q.dy + 0.004; }
  r.updateMatrixWorld(true);
}
const _fq = new THREE.Quaternion(), _fp = new THREE.Quaternion(), _fd = new THREE.Vector3(), _fw = new THREE.Vector3();
function layFlat(b, w, dir = null) {   // an end bone (a hand, a foot) turned so it lies level: its length along the ground (along `dir` when given), w of the way
  if (!b || w <= 0) return; b.getWorldQuaternion(_fq); _fd.set(0, 1, 0).applyQuaternion(_fq); if (dir) _fw.copy(dir); else _fw.copy(_fd); _fw.y = 0;
  if (_fw.lengthSq() < 1e-6) return; _fw.normalize(); _fp.setFromUnitVectors(_fd, _fw); _fp.slerp(_iI.identity(), 1 - w);
  _fq.premultiply(_fp); b.parent.getWorldQuaternion(_fp); b.quaternion.copy(_fp.invert().multiply(_fq)); b.updateMatrixWorld(true);
}
function mantleLimbs(rig, P, g, u, u0, aL, aR, lL, lR) {
  const L = P.L, x0 = rig.x0 || 0, r = rig.root, s = r.scale.x, w = (lo, hi, e) => Math.min(1, Math.max(0, Math.min((u - lo) / e, (hi - u) / e)));
  const sm = (x) => ez(Math.min(1, Math.max(0, x))), wh = w(-1, 0.76, 0.06) * sm((u - u0) / (u0 < 0 ? 0.15 : 0.08));
  const over = sm((u + 0.03) / 0.05);
  for (const [a, sx] of [[aL, 1], [aR, -1]]) { if (!a) continue;   // a bird's arms are its wings: no hands to lay on the top
    withPole(rig, a, CLIMB_POLE, () => reach([a.upper, a.fore], a.hand.b, _mp.set(x0 + sx * 0.2 * L, g.y + (0.065 + 0.14 * (1 - over)) * L, g.z + (0.1 - 0.2 * (1 - over)) * L), wh), wh); layFlat(a.hand.b, wh * over); }
  const ank = rig.ankle0 * s;   // the feet onto the top: the left swung up first, the right brought up over the edge after it
  for (const [l, sx, u1, dz] of [[lL, 1, 0.47, 0.2], [lR, -1, 0.7, 0.24]]) { const wf = w(u1, u1 === 0.47 ? 0.9 : 0.92, 0.04), on = sm((u - u1 - 0.04) / 0.06);
    reach([l.thigh, l.shin], l.foot.b, _mp.set(x0 + sx * 0.11 * L, g.y + ank + 0.16 * L * (1 - on), g.z + dz * on - 0.1 * L * (1 - on)), wf); layFlat(l.foot.b, wf * on); }
}
function feetOnWall(rig, P, w, k, lL, lR) {
  if (w <= 0) return; const L = P.L, x0 = rig.x0 || 0, pv = rig.pelvis.b.getWorldPosition(new THREE.Vector3());
  for (const [l, sx, ph] of [[lL, 1, 0], [lR, -1, 1]]) { const fr = (k + ph * 0.5 + 10) % 1, y = pv.y - 0.3 * L + (k >= 0 ? 0.14 * L * Math.max(0, Math.sin(Math.PI * 2 * fr)) : 0);
    reach([l.thigh, l.shin], l.foot.b, _mp.set(x0 + sx * 0.12 * L, y, P.wall.z - 0.2 * L), w); }
}
const SWORD_PATH = [   // [f, hand (side, up, forward; legs from the chest, right is negative), blade direction] (L174)
  [0, [-0.14, -0.32, 0.36], [0.12, 0.55, 0.83]], [0.15, [-0.14, -0.32, 0.36], [0.12, 0.55, 0.83]],
  [0.25, [-0.26, 0.04, 0.42], [-0.2, 0.95, 0.24]], [0.34, [-0.38, 0.22, 0.1], [-0.72, 0.42, -0.55]],
  [0.38, [-0.4, 0.26, 0.24], [-0.72, 0.66, -0.12]], [0.42, [-0.3, 0.32, 0.36], [-0.42, 0.85, 0.3]],
  [0.48, [-0.13, 0.16, 0.52], [0.22, 0.62, 0.75]], [0.53, [0.0, -0.06, 0.56], [0.55, -0.1, 0.83]],
  [0.64, [0.1, -0.3, 0.48], [0.5, -0.62, 0.6]], [0.74, [0.06, -0.34, 0.44], [0.38, -0.66, 0.65]],
  [0.9, [-0.14, -0.32, 0.36], [0.12, 0.55, 0.83]], [1, [-0.14, -0.32, 0.36], [0.12, 0.55, 0.83]]];
const DASH_PATH = [
  [0.16, [-0.34, -0.12, 0.44], [-0.45, 0.05, 0.9]], [0.24, [-0.44, 0.06, 0.42], [-0.65, 0.6, 0.45]],
  [0.32, [-0.44, 0.26, 0.34], [-0.6, 0.78, 0.15]], [0.37, [-0.36, 0.3, 0.52], [-0.5, 0.8, 0.3]],
  [0.42, [-0.16, 0.14, 0.6], [0.15, 0.6, 0.78]], [0.46, [0.0, -0.06, 0.56], [0.55, -0.1, 0.83]],
  [0.52, [0.1, -0.28, 0.5], [0.5, -0.6, 0.62]], [0.6, [0.06, -0.32, 0.46], [0.38, -0.66, 0.65]],
  [0.7, [-0.3, -0.25, 0.35], [-0.2, 0.3, 0.93]], [0.8, [-0.6, -0.15, 0.0], [-0.15, 0.7, 0.7]],
  [0.88, [-0.69, -0.12, -0.18], [-0.11, 0.77, 0.63]]];   // the last point is NINJA's own hold, so the hand comes home along the path
const DASH_CUT = [0.08, 0.24, 0.86, 0.94];
const DASH_FLAT = [0.8, 0.5, -0.3];   // the blade's flat through the cut: square to the cut's plane, never along any point of the path's blade (L603)
const FACE_MAX = 70;
function faceAhead(rig, w) {
  if (!rig.head || !rig.headQ0 || w <= 0) return; const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
  const hq = rig.head.b.getWorldQuaternion(new THREE.Quaternion()), face = new THREE.Vector3(0, 0, 1).applyQuaternion(hq.clone().multiply(rig.headQ0.clone().invert())).setY(0);
  if (face.lengthSq() < 1e-6) return; face.normalize(); const lim = FACE_MAX * Math.PI / 180, yaw = Math.max(-lim, Math.min(lim, Math.atan2(face.clone().cross(fw).y, face.dot(fw)))) * w;
  hq.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)); rig.head.b.quaternion.copy(rig.head.b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(hq)); rig.head.b.updateMatrixWorld(true);
}
function faceOff(rig) {   // how far the face points off the root's forward, degrees about up (L606)
  if (!rig.head || !rig.headQ0) return 0; const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
  const face = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.head.b.getWorldQuaternion(new THREE.Quaternion()).multiply(rig.headQ0.clone().invert())).setY(0).normalize();
  return Math.atan2(face.clone().cross(fw).y, face.dot(fw)) * 180 / Math.PI;
}
function swordClear(rig, P) {
  const g = P.sword; if (!g) return null; g.updateMatrixWorld(true); const L = P.L, o = g.getWorldPosition(new THREE.Vector3()), d = new THREE.Vector3(0, 0, 1).applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion()));
  const seg = new THREE.Line3(o.clone().addScaledVector(d, 0.1 * L), o.clone().addScaledVector(d, 1.03 * L)), c = new THREE.Vector3(); let m = 9, near = '';
  for (const { p, bn, o: ob } of bodyPts(rig)) { seg.closestPointToPoint(p, true, c); const e = c.distanceTo(p); if (e < m) { m = e; near = ob.name + ':' + bn; } }
  let arm = 9; for (const p of handPts(rig, 'l', /./)) { seg.closestPointToPoint(p, true, c); arm = Math.min(arm, c.distanceTo(p)); }   // the free (left) arm too (L606: bodyPts leaves arms out, and the cut ran through it)
  const sh = rig.arms.map(a => a.upper.b.getWorldPosition(new THREE.Vector3())), rq = rig.root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const v = sh[0].clone().sub(sh[1]).applyQuaternion(rq); if ((rig.arms[0].sx || 1) < 0) v.negate();
  return { clear: m, near, arm, turn: Math.atan2(v.z, v.x) * 180 / Math.PI };
}
function swordAt(f, path = SWORD_PATH) {
  let i = 0; while (i < path.length - 2 && path[i + 1][0] <= f) i++; const n = path.length - 1, [f0, h0, d0] = path[i], [f1, h1, d1] = path[i + 1], dt = Math.max(1e-6, f1 - f0), u = Math.min(1, Math.max(0, (f - f0) / dt));
  const m = (j, c, k) => (j <= 0 || j >= n ? 0 : (path[j + 1][c][k] - path[j - 1][c][k]) / (path[j + 1][0] - path[j - 1][0]));
  const u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = u3 - 2 * u2 + u, c = -2 * u3 + 3 * u2, e = u3 - u2;
  const H = (P0, P1, ci) => P0.map((v, k) => a * v + b * dt * m(i, ci, k) + c * P1[k] + e * dt * m(i + 1, ci, k));
  return { h: H(h0, h1, 1), d: new THREE.Vector3(...H(d0, d1, 2)).normalize() };
}
function swordScene(rig, P, f, aR, path = SWORD_PATH, w = 1, flat = null) {   // flat: the way the blade's flat faces through the cut (root frame), so its turn about its own length is set
  if (aR.held) return;   // the sword hand holds its own prop already (L590, L603)
  const L = P.L, rq = rig.root.getWorldQuaternion(new THREE.Quaternion()), C = (rig.chest || rig.spine).b.getWorldPosition(new THREE.Vector3());
  const toW = (v) => new THREE.Vector3(...v).applyQuaternion(rq);
  if (P.dummy && !P.dummyAt) { const s = swordAt(0.53), H = C.clone().add(toW(s.h).multiplyScalar(L)), tip = H.clone().addScaledVector(s.d.clone().applyQuaternion(rq), 0.72 * L);   // the dummy where the cut's blade crosses
    P.dummyAt = new THREE.Vector3(tip.x, 0, tip.z); P.dummy.quaternion.copy(rq); }
  if (P.dummy) P.dummy.position.copy(P.dummyAt);
  const s = swordAt(f, path), T = C.clone().add(toW(s.h).multiplyScalar(L)), D = s.d.clone().applyQuaternion(rq);
  const g = P.sword, blade = () => new THREE.Vector3(0, 0, 1).applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion())), hb = aR.hand.b;
  const F = flat && new THREE.Vector3(...flat).applyQuaternion(rq).projectOnPlane(D).normalize(), QT = F && new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(F, D.clone().cross(F), D));
  const turnTo = () => { const q = QT ? QT.clone().multiply(g.getWorldQuaternion(new THREE.Quaternion()).invert()) : new THREE.Quaternion().setFromUnitVectors(blade(), D); if (w < 1) q.slerpQuaternions(new THREE.Quaternion(), q.clone(), w); return q; };
  aR.fore.poleHint = new THREE.Vector3(-SWORD_POLE[0], SWORD_POLE[1], SWORD_POLE[2]).applyQuaternion(rq).normalize(); aR.fore.poleW = 1;   // the sword elbow out and down, set, not read back; the cut eases in by w (L603)
  for (let k = 0; k < 4; k++) {
    const q = turnTo(), wq = hb.getWorldQuaternion(new THREE.Quaternion()).premultiply(q);
    hb.quaternion.copy(hb.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq)); hb.updateMatrixWorld(true);
    const off = g.getWorldPosition(new THREE.Vector3()).sub(hb.getWorldPosition(new THREE.Vector3())); reach([aR.upper, aR.fore], hb, _mp.copy(T).sub(off), w); }
  const q = turnTo(), wq = hb.getWorldQuaternion(new THREE.Quaternion()).premultiply(q);
  hb.quaternion.copy(hb.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq)); hb.updateMatrixWorld(true);
  aroundBody(rig, aR, () => {}, w); aR.fore.poleHint = null;
}
const SWORD_POLE = [0.6, -0.5, -1];   // the sword arm's elbow: back, out to its side and down (L603); never along the arm, as out-and-down was with the hand low at the follow-through
function billTip(rig) {
  if (!rig._bill) { let o = null; rig.root.traverse(x => { if (!o && x.isMesh && /bill.?upper|^bill/i.test(x.name)) o = x; }); rig._bill = o || false; }
  if (!rig._bill) return rig.head.b.getWorldPosition(new THREE.Vector3()); const b = new THREE.Box3().setFromObject(rig._bill), fw = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion()));
  const c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()); return c.addScaledVector(fw, Math.abs(fw.z) * z.z * 0.45 + Math.abs(fw.x) * z.x * 0.45).add(new THREE.Vector3(0, -z.y * 0.25, 0));
}
function birdSipScene(rig, P, f) {
  const hs = rig.wingHands || []; if (!hs.length || !P.mug) return; const a = hs.reduce((m, x) => (x.hand.b.getWorldPosition(new THREE.Vector3()).x < m.hand.b.getWorldPosition(new THREE.Vector3()).x ? x : m), hs[0]);
  [a.upper, a.fore, a.hand, ...a.fingers.map(x => x.jt)].forEach(jt => jt && jt.b.quaternion.copy(jt.q0)); rig.root.updateMatrixWorld(true);   // each frame from the wing's rest, so it never drifts
  const W0 = [a.upper, a.fore].map(jt => jt.b.getWorldQuaternion(new THREE.Quaternion()));
  const rq = rig.root.getWorldQuaternion(new THREE.Quaternion()), V = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(rq);
  const C = (rig.chest || rig.spine).b.getWorldPosition(new THREE.Vector3()), h = P.mug.userData.h;
  const cl = (x) => Math.min(1, Math.max(0, x)), up = Math.min(ez(cl((f - 0.24) / 0.18)), ez(cl((0.7 - f) / 0.12))), held = Math.min(ez(cl(f / 0.12)), ez(cl((1 - f) / 0.12)));
  const H0 = C.clone().add(V(-0.06, 0.02, 0.3)), tip = billTip(rig), H1 = tip.clone().add(V(0, -h * 0.55 - 0.012, 0.012));
  const M = H0.clone().lerp(H1, up); P.mug.position.copy(M); P.mug.quaternion.copy(rq).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.35 * up * Math.min(1, cl((f - 0.42) / 0.1)) * cl((0.66 - f) / 0.06 + 1)));
  const W = M.clone().add(V(-0.16, 0.03, -0.02)), want = V(0, -1, -0.35).normalize(), down = new THREE.Vector3(0, -1, 0); for (let k = 0; k < 3; k++) {
    reach([a.upper, a.fore], a.hand.b, W, held);
    for (const [jt, w0, nx] of [[a.upper, W0[0], a.fore], [a.fore, W0[1], a.hand]]) {
      const b = jt.b, wq = b.getWorldQuaternion(new THREE.Quaternion()), ax = nx.b.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).normalize();
      const t = down.clone().applyQuaternion(wq.clone().multiply(w0.clone().invert())), pt = t.sub(ax.clone().multiplyScalar(t.dot(ax))).normalize(), pw = want.clone().sub(ax.clone().multiplyScalar(want.dot(ax))).normalize();
      let ang = Math.acos(Math.min(1, Math.max(-1, pt.dot(pw)))); if (pt.clone().cross(pw).dot(ax) < 0) ang = -ang;
      wq.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, ang * held)); b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq)); b.updateMatrixWorld(true); }
    const hb = a.hand.b, hp = hb.getWorldPosition(new THREE.Vector3()), f1 = (a.fingers.find(x => /^finger2/.test(x.n)) || a.fingers[0]).jt.b.getWorldPosition(new THREE.Vector3());
    const q = new THREE.Quaternion().setFromUnitVectors(f1.clone().sub(hp).normalize(), M.clone().add(V(0, 0, 0.03)).sub(hp).normalize()), wq = hb.getWorldQuaternion(new THREE.Quaternion());
    wq.premultiply(new THREE.Quaternion().slerp(q, held)); hb.quaternion.copy(hb.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq)); hb.updateMatrixWorld(true); }
  for (const fi of a.fingers) fi.jt && curlFinger(a, fi, 70 * held * (fi.thumb ? 0.8 : 1));
  P.mug.visible = true; P.mug.updateMatrixWorld(true);
}
function starScene(rig, P, name, f, aR) {
  const L = P.L, h = aR.hand.b.getWorldPosition(new THREE.Vector3());
  P.stars.forEach((st, i) => {
    let t0 = -1; if (name === 'stars') t0 = 0.2 + i * 0.25; if (name === 'ninja') t0 = -1;
    if (t0 < 0) { st.visible = i === 0; st.position.copy(h); st.rotation.set(Math.PI / 2, 0, 0); return; }
    if (f < t0 - 0.2) { st.visible = false; return; }
    st.visible = true;
    if (f < t0) { st.position.copy(h); st.rotation.set(Math.PI / 2, 0, 0); return; }
    const u = (f - t0) * (MOVES[name].len) / 0.5; st.position.copy(h).add(new THREE.Vector3(0, 0.02 * L * u, 7 * L * u)); st.rotation.set(Math.PI / 2, 0, u * 40);
    if (u > 1) st.visible = false;
  });
}
const cm = (d) => (100 * d).toFixed(1) + ' cm';
const POSE_CHECKS = {
  L170: (rig) => rig.arms.map(a => { const q = bodyIn(rig, a); return q.d > 0.003 ? { rule: 'L170', bones: [a.hand.b.name], detail: 'hand ' + cm(q.d) + ' inside ' + (q.o || 'the body'), depth: q.d } : null; }),
  L163: (rig) => rig.arms.map(a => { const d = chestIn(rig, a, CHEST_LO); return d > 0.004 ? { rule: 'L163', bones: [a.fore.b.name, a.hand.b.name], detail: 'arm ' + cm(d) + ' through the chest', depth: d } : null; }),
  L171: (rig) => { const P = moveP; if (!P || !rig.head) return []; return [P.food, P.canteen && P.canteen.visible ? P.canteen : null].filter(Boolean).map(pr => { pr.updateMatrixWorld(true); const d = headIn(rig, pr); return d > 0.002 ? { rule: 'L171', bones: [rig.head.b.name], detail: 'prop ' + cm(d) + ' into the face', depth: d } : null; }); },
  L168: (rig, root) => { const off = []; root.traverse(o => { if (o.isMesh && o.visible && !o.castShadow) off.push(o.name); }); return off.length ? [{ rule: 'L168', bones: [], detail: off.length + ' meshes cast no shadow: ' + off.slice(0, 4).join(', '), depth: 0 }] : []; },
};
function checkPose(root, opts = {}) {
  const prev = current; current = root; try { const rig = walkRig(root); if (!rig) return [{ rule: 'L172', bones: [], detail: 'no kit skeleton on this model', depth: 0 }];
    root.updateMatrixWorld(true); const out = [];
    for (const [id, fn] of Object.entries(POSE_CHECKS)) { if (opts.only && !opts.only.includes(id)) continue; for (const f of [].concat(fn(rig, root) || [])) if (f) out.push(f); }
    return out.sort((a, b) => b.depth - a.depth); } finally { current = prev; }
}
function fixPose(root, opts = {}) {   // hands out of the body (L170) and props out of the face (L171), in place; returns what is still broken
  const prev = current; current = root; try { const rig = walkRig(root); if (!rig) return []; root.updateMatrixWorld(true); handsOut(rig, rig.arms);
    const P = moveP, L = rig.legLen * rig.root.scale.x; if (P && rig.head) for (const pr of [P.food, P.canteen].filter(Boolean)) { pr.updateMatrixWorld(true); if (pr.userData.gripW) faceOut(rig, pr, L); }
    return checkPose(root, opts); } finally { current = prev; }
}
const SWING = { back: 45, out: 25, fwd: 95 };
const CREATURE_MOVES = { idle: { label: 'Idle', len: 4, loop: true }, walk: { label: 'Walk', len: 1, loop: true, rate: 1.1 },
  run: { label: 'Run', len: 1, loop: true, rate: 2.1 }, attack: { label: 'Attack', len: 1.6 }, attack2: { label: 'Attack 2', len: 1.6 }, power: { label: 'Power attack', len: 2.2 }, hurt: { label: 'Hurt', len: 1.0 },
  ko: { label: 'Knocked out', len: 1.6, hold: true } };
const _sn = Math.sin, _cs = Math.cos, _P2 = 2 * Math.PI;
const CREATURE_ACTS = {
  cast: { label: 'Cast', len: 1.6, body: (f) => { const d = cez(f / 0.3) * (1 - cez((f - 0.3) / 0.15)), up = cez((f - 0.3) / 0.15) * (1 - cez((f - 0.75) / 0.25));
    return { y: 0.015 * up - 0.01 * d, pitch: 4 * d - 8 * up, head: 16 * d - 24 * up }; } },
  blow: { label: 'Blow horn', len: 2.6, body: (f) => { const up = cez2(f / 0.25) * (1 - cez2((f - 0.8) / 0.2)), s = up * cez((f - 0.3) / 0.1) * (1 - cez((f - 0.7) / 0.1));
    return { pitch: -3 * up, y: 0.006 * s }; },
    arm: (f, t, s) => { const up = cez2(f / 0.25) * (1 - cez2((f - 0.8) / 0.2)); return (s > 0 ? [5, 2, -95, 75, -149] : [-5, -10, -90]).map(v => v * up); } },
  sneak: { label: 'Sneak', len: 1.6, loop: true, rate: 0.62, gait: 'walk', stride: 0.7, tools: ['sweet'], body: (f, t) => ({ y: -0.07, pitch: 14, head: -6 }),
    arm: (f, t, s) => [-35 + 6 * _sn(_P2 * 0.62 * t + (s > 0 ? 0 : Math.PI)), 12, -75] },
  carry: { label: 'Carry', len: 1, loop: true, rate: 1.0, gait: 'walk', stride: 0.8, tools: ['crate'], body: () => ({ pitch: -4 }), arm: () => [-58, -26, -48] },
  haul: { label: 'Haul sack', len: 1, loop: true, rate: 1.0, gait: 'walk', stride: 0.8, tools: ['sack'], body: () => ({ pitch: 8, y: -0.01 }),
    arm: (f, t, s) => s < 0 ? [-40, -8, -125] : [-12 * _sn(_P2 * f), 6, -18] },
  cheer: { label: 'Cheer', len: 1.2, loop: true, body: (f, t) => ({ y: 0.04 * Math.max(0, _sn(_P2 * f)) ** 2, pitch: -6, head: -12 }),   // squared (L734): no corner at each landing
    arm: (f, t, s) => [-20, 150 + 18 * _sn(_P2 * f * 2 + (s > 0 ? 0 : 1.2)), -25] },
  panic: { label: 'Panic', len: 0.5, loop: true, rate: 2.0, gait: 'run', stride: 1, body: (f, t) => ({ pitch: -4, head: -10, roll: 4 * _sn(_P2 * 3 * t) }),
    arm: (f, t, s) => [-40 + 35 * _sn(_P2 * 4 * t + (s > 0 ? 0 : Math.PI)), 120 + 25 * _sn(_P2 * 3 * t), -30] },
  caught: { label: 'Caught', len: 1.2, hold: true, body: (f) => { const a = cez(f / 0.2); return { y: 0.05 * a * (1 - cez((f - 0.2) / 0.2)), pitch: -10 * a, head: -12 * a }; },
    arm: (f, t, s) => { const a = cez(f / 0.2); return [-30 * a, 95 * a, -95 * a]; } },
  sleep: { label: 'Sleep', len: 4, loop: true, sit: 1, body: (f) => ({ y: -0.3, pitch: 6 + 2 * _sn(_P2 * f), head: 30 }), arm: (f) => [-30, -6, -60 - 3 * _sn(_P2 * f)] },
  shrug: { label: 'Shrug', len: 1.6, body: (f) => { const a = Math.sin(Math.PI * Math.min(1, f / 0.8)); return { y: 0.012 * a, roll: 8 * a, head: -6 * a }; },
    arm: (f, t, s) => { const a = Math.sin(Math.PI * Math.min(1, f / 0.8)); return [-35 * a, 28 * a, -85 * a]; } },
  lever: { label: 'Pull lever', len: 1.8, loop: true, body: (f) => { const p = cez(f / 0.5) * (1 - cez((f - 0.6) / 0.4)); return { y: -0.03 * p, pitch: -14 * p + 6 * (1 - p), z: -0.02 * p }; },
    arm: (f) => { const p = cez(f / 0.5) * (1 - cez((f - 0.6) / 0.4)); return [-125 + 85 * p, 8, -20 - 30 * p]; } },
  stir: { label: 'Stir', len: 1.4, loop: true, tools: ['stick'], body: (f) => ({ pitch: 12, yaw: 6 * _sn(_P2 * f) }), arm: (f, t, s) => [-58 + 12 * _cs(_P2 * f), 6 + 12 * s * _sn(_P2 * f), -55] },
  scoop: { label: 'Scoop', len: 1.8, loop: true, tools: ['scoop'], body: (f) => { const d = _sn(Math.PI * f); return { y: -0.05 * d, pitch: 34 * d }; },
    arm: (f) => { const d = _sn(Math.PI * f), up = cez((f - 0.5) / 0.4); return [-30 * d - 70 * up, 4, -20 - 70 * up]; } },
  stoke: { label: 'Stoke', len: 1.1, loop: true, tools: ['shovel'], body: (f) => { const p = Math.max(0, _sn(_P2 * f)) ** 2; return { z: 0.04 * p, pitch: 10 + 10 * p }; },
    arm: (f) => { const p = Math.max(0, _sn(_P2 * f)) ** 2; return [-50 - 25 * p, -4, -80 + 70 * p]; } },
  tea: { label: 'Tea', len: 4, loop: true, tools: ['cup', 'saucer'], body: (f) => { const sip = cez2((f - 0.3) / 0.2) * (1 - cez2((f - 0.6) / 0.2)); return { head: -14 * sip, pitch: -3 * sip }; },
    arm: (f, t, s) => { const sip = cez2((f - 0.3) / 0.2) * (1 - cez2((f - 0.6) / 0.2)); return s < 0 ? [-40 - 30 * sip, -10 * sip, -70 - 60 * sip] : [-48, -4, -82]; } },
  turn: { label: 'Turn round', len: 1.2, rate: 1.6, gait: 'walk', stride: 0.5, hold: true, body: (f) => ({ yaw: 180 * cez(f) }), arm: () => [0, 0, -12] },
  throwstar: { label: 'Throw star', len: 1.1, tools: ['star'], body: (f) => { const w = cez(f / 0.4), r = cez((f - 0.42) / 0.1), fo = cez((f - 0.52) / 0.15), back = 1 - cez((f - 0.75) / 0.25); return { yaw: (20 * w - 34 * r - 6 * fo) * back, pitch: (-6 * w + 12 * r) * back, head: -4 }; },
    arm: (f, t, s) => { const w = cez(f / 0.4), r = cez((f - 0.42) / 0.1), fo = cez((f - 0.52) / 0.15), back = 1 - cez((f - 0.75) / 0.25);
      return s < 0 ? [(30 * w - 115 * r + 20 * fo) * back, (70 * w - 65 * r + 12 * fo) * back, (-85 * w + 115 * r - 25 * fo) * back] : [-30 * w * back, 20 * w * back, -40 * w * back]; } },
  settrap: { label: 'Set trap', len: 2.4, tools: ['trap'], body: (f) => { const d = cez(f / 0.3) * (1 - cez((f - 0.8) / 0.2)); return { y: -0.06 * d, pitch: 18 * d, head: 10 * d }; }, plant: true,
    arm: (f, t, s) => { const g = cez(f / 0.12) * (1 - cez((f - 0.86) / 0.14)), d = cez(f / 0.3) * (1 - cez((f - 0.8) / 0.2)), q = (f - 0.62) / 0.2,
      pr = q > 0 && q < 1 ? _sn(_P2 * q) ** 2 : 0, jig = f < 0.62 ? 5 * _sn(_P2 * 4 * f) * d : 0;
      return [-48 * g - 18 * d + 8 * pr + jig, 6 * g - 6 * pr, -40 * g + 14 * pr - s * jig]; } },
  tongs: { label: 'Tongs', len: 1.1, tools: ['tongs'], body: (f) => { const r = cez(f / 0.19) * (1 - cez((f - 0.7) / 0.22)), c = cez((f - 0.3) / 0.3), d = Math.sin(Math.PI * Math.min(1, Math.max(0, (f - 0.17) / 0.17)));
      return { yaw: actMirror * r * (34 - 56 * c), pitch: r * (4 + 4 * d - 2 * c) }; },
    arm: (f, t, s) => { const r = cez(f / 0.19) * (1 - cez((f - 0.7) / 0.22)), c = cez((f - 0.3) / 0.3), d = Math.sin(Math.PI * Math.min(1, Math.max(0, (f - 0.17) / 0.17)));
      return s < 0 ? [r * (-22 - 73 * c), r * 4, -70 + r * (25 + 40 * c)] : [r * (-30 - 20 * c), r * 10, -70 + r * 20]; } },
  lope: { label: 'Lope', len: 0.5, loop: true, rate: 1.5, gait: 'run', stride: 0.8, plant: 0.85, bodyLift: true, body: (f) => ({ y: -0.03 - 0.02 * _sn(_P2 * f), pitch: 62 + 4 * _sn(_P2 * f), head: -50 }),
    arm: (f, t, s) => { const w = _sn(_P2 * f + Math.PI + (s > 0 ? 0 : 0.6)); return [-12 + 28 * w, 8, -16 - 14 * Math.max(0, -w)]; } },
  stalk: { label: 'Stalk', len: 1.6, loop: true, rate: 0.55, gait: 'walk', stride: 0.6, body: () => ({ y: -0.08, pitch: 16, head: -8 }), plant: true,   // a ninja's sneak: low, empty hands ready, nothing carried
    arm: (f, t, s) => [-30 + 5 * _sn(_P2 * 0.55 * t + (s > 0 ? 0 : Math.PI)), 14, -60] },
  slash: { label: 'Sword cut', len: 1.1, tools: ['katana'], body: (f) => { const w = cez(f / 0.35), c = cez((f - 0.4) / 0.14), back = 1 - cez((f - 0.78) / 0.22);
      return { yaw: (30 * w - 62 * c) * back, pitch: (-6 * w + 16 * c) * back, z: -0.03 * c * back, head: 4 * c * back }; },
    arm: (f, t, s) => { const w = cez(f / 0.35), c = cez((f - 0.4) / 0.14), back = 1 - cez((f - 0.78) / 0.22);
      return s < 0 ? [(-85 * w + 30 * c) * back, (58 * w - 103 * c) * back, (-125 * w + 105 * c) * back] : [-25 * back, 10 * back, -60 * back]; } },
  club: { label: 'Club swing', len: 1.2, body: (f) => { const w = cez(f / 0.38), c = cez((f - 0.42) / 0.12), back = 1 - cez((f - 0.74) / 0.26);
      return { yaw: (10 * w - 14 * c) * back, pitch: (-7 * w + 16 * c) * back, head: 5 * c * back }; },
    arm: (f, t, s) => { const w = cez(f / 0.38), c = cez((f - 0.42) / 0.12), back = 1 - cez((f - 0.74) / 0.26);
      return s < 0 ? [(-160 * w + 130 * c) * back, 8 + (12 * w - 4 * c) * back, (-100 * w + 95 * c) * back] : [-12 * w * back, 12, -20 * w * back]; } },
  keg: { label: 'Keg throw', len: 1.3, throws: 0.47, body: (f) => { const w = cez(f / 0.4), r = cez((f - 0.42) / 0.1), fo = cez((f - 0.52) / 0.15), back = 1 - cez((f - 0.75) / 0.25);
      return { yaw: (-18 * w + 30 * r + 4 * fo) * back, pitch: (-6 * w + 12 * r) * back, head: -4 * back }; },
    arm: (f, t, s) => { const w = cez(f / 0.4), r = cez((f - 0.42) / 0.1), fo = cez((f - 0.52) / 0.15), back = 1 - cez((f - 0.75) / 0.25);
      return s > 0 ? [(-150 * w + 95 * r + 15 * fo) * back, 8 + (20 * w - 14 * r) * back, (-110 * w + 95 * r) * back] : [-15 * w * back, 10, -25 * w * back]; } },
  netcast: { label: 'Net cast', len: 2.3, grab: 0.24, throws: 0.46, spread: 6, stay: 0.7, fly: [3.0, 0.7], flat: true,
    body: (f) => { const w = cez(f / 0.36), r = cez((f - 0.41) / 0.1), fo = cez((f - 0.51) / 0.15), back = 1 - cez((f - 0.78) / 0.22);
      return { yaw: (18 * w - 30 * r - 4 * fo) * back, pitch: (-8 * w + 14 * r) * back, z: 0.04 * r * back, head: -4 * back }; },
    arm: (f, t, s) => { const w = cez(f / 0.36), r = cez((f - 0.41) / 0.1), fo = cez((f - 0.51) / 0.15), back = 1 - cez((f - 0.78) / 0.22);
      return s < 0 ? [(-160 * w + 105 * r + 15 * fo) * back, 8 + (18 * w - 12 * r) * back, (-115 * w + 100 * r) * back] : [(-22 * w + 34 * r) * back, 12 + 6 * r * back, -30 * w * back]; } },
  netwhirl: { label: 'Net whirl', len: 3.0, grab: 0.12, throws: 0.61, spread: 8, stay: 0.65, fly: [3.4, 0.9], flat: true,
    body: (f) => { const w = cez(f / 0.18), q = Math.min(1, Math.max(0, (f - 0.18) / 0.38)), ph = 4 * Math.PI * q, r = cez((f - 0.56) / 0.1), fo = cez((f - 0.66) / 0.14), back = 1 - cez((f - 0.8) / 0.2), wh = w * (1 - r);
      return { yaw: (10 * w + 8 * _sn(ph) * wh - 34 * r - 4 * fo) * back, pitch: (-6 * w + 16 * r) * back, z: 0.05 * r * back, head: -6 * w * back }; },
    arm: (f, t, s) => { const w = cez(f / 0.18), q = Math.min(1, Math.max(0, (f - 0.18) / 0.38)), ph = 4 * Math.PI * q, r = cez((f - 0.56) / 0.1), fo = cez((f - 0.66) / 0.14), back = 1 - cez((f - 0.8) / 0.2), wh = w * (1 - r);
      return s < 0 ? [(-165 * w + 12 * _sn(ph) * wh + 120 * r + 15 * fo) * back, (12 * w + 14 * _cs(ph) * wh - 10 * r) * back, (-60 * w + 50 * r) * back] : [(-20 * w + 32 * r) * back, 18 * w * back, -25 * w * back]; } },
  kegheave: { label: 'Keg heave', len: 1.9, grab: 0.12, throws: 0.53, fly: [3.0, 1.8],
    body: (f) => { const w = cez(f / 0.4), r = cez((f - 0.44) / 0.1), fo = cez((f - 0.54) / 0.15), back = 1 - cez((f - 0.78) / 0.22);
      return { y: (-0.04 * w + 0.03 * r) * back, yaw: (16 * w - 30 * r) * back, pitch: (12 * w - 16 * r) * back, z: 0.06 * r * back, head: (6 * w - 8 * r) * back }; },
    arm: (f, t, s) => { const w = cez(f / 0.4), r = cez((f - 0.44) / 0.1), fo = cez((f - 0.54) / 0.15), back = 1 - cez((f - 0.78) / 0.22);
      return [(40 * w - 110 * r + 10 * fo) * back, (6 - 4 * w) * back, (-20 * w - 10 * r) * back]; } },
  kegslam: { label: 'Keg slam', len: 2.4, grab: 0.1, throws: 0.62, fly: [0.5, -0.6], spread: 1.5, stay: 0.35,
    body: (f) => { const w = cez(f / 0.3), h = _sn(Math.PI * Math.min(1, Math.max(0, (f - 0.4) / 0.2))), sl = cez((f - 0.55) / 0.07), back = 1 - cez((f - 0.8) / 0.2);
      return { y: (0.06 * h - 0.07 * sl) * back, pitch: (-8 * w * (1 - sl) + 32 * sl) * back, z: 0.06 * sl * back, head: (-6 * w * (1 - sl) + 8 * sl) * back }; },
    arm: (f, t, s) => { const w = cez(f / 0.3), sl = cez((f - 0.55) / 0.07), back = 1 - cez((f - 0.8) / 0.2);
      return [(-95 * w + 55 * sl) * back, (6 - 4 * w) * back, (-70 * w + 55 * sl) * back]; } },
  standfast: { label: 'Stand fast', len: 1.6, body: (f) => { const e = cez(f / 0.2) * (1 - cez((f - 0.8) / 0.2)); return { y: -0.04 * e, pitch: 6 * e, head: 8 * e }; },
    arm: (f, t, s) => { const e = cez(f / 0.2) * (1 - cez((f - 0.8) / 0.2)); return [-70 * e, -14 * e, -105 * e]; } },
  quickstep: { label: 'Quickstep', len: 1.0, body: (f) => { const h1 = _sn(Math.PI * Math.min(1, Math.max(0, f / 0.32))), h2 = _sn(Math.PI * Math.min(1, Math.max(0, (f - 0.5) / 0.3))), out = cez(f / 0.32) * (1 - cez((f - 0.5) / 0.3));
      return { y: 0.035 * h1 + 0.025 * h2, z: -0.16 * out, roll: 9 * h1 - 5 * h2, pitch: -6 * out, head: 4 * out }; },
    arm: (f, t, s) => { const e = _sn(Math.PI * Math.min(1, f / 0.9)); return [-18 * e, 26 * e, -38 * e]; } },
  shieldram: { label: 'Shield ram', len: 1.3, body: (f) => { const w = cez(f / 0.38), r = cez((f - 0.45) / 0.13), back = 1 - cez((f - 0.78) / 0.22);
      return { yaw: (16 * w - 6 * r) * back, pitch: (-3 * w + 14 * r) * back, z: 0.1 * r * back, head: 6 * r * back }; },
    arm: (f, t, s) => { const w = cez(f / 0.38), r = cez((f - 0.45) / 0.13), back = 1 - cez((f - 0.78) / 0.22);
      return s > 0 ? [(-18 * w - 8 * r) * back, 10 + (4 * w) * back, (-20 * w + 5 * r) * back, (48 * w + 6 * r) * back] : [-10 * w * back, 12, -20 * w * back]; } },
  pedal: { label: 'Pedal', len: 1, loop: true, body: (f) => ({ pitch: 16 + 2 * _sn(_P2 * 2 * f) }), arm: (f) => [-58, 6, -34] },   // a pedaller on its saddle: its legs are set on the pedals by pedalLegs (L543)
  steer: { label: 'Steer', len: 2.4, loop: true, body: (f) => ({ z: 0.035 * _sn(_P2 * f) + 0.012 * _sn(_P2 * 3 * f), pitch: 8 + 4 * _sn(_P2 * f) }), arm: (f) => [-64 - 6 * _sn(_P2 * f), 4, -28] },
  brakeon: { label: 'Brake on', len: 2, loop: true, body: (f) => ({ z: 0.03, pitch: 14 + 0.8 * _sn(_P2 * f) }), arm: () => [-74, 6, -14] },
  brakeoff: { label: 'Brake off', len: 2, loop: true, body: (f) => ({ z: -0.015, pitch: 2 + 2 * _sn(_P2 * f) }), arm: () => [-64, 6, -32] },
  pump: { label: 'Pump', len: 0.9, loop: true, body: (f) => { const d = 0.5 - 0.5 * _cs(_P2 * f); return { y: -0.06 * d, pitch: 10 + 16 * d }; },
    arm: (f) => { const d = 0.5 - 0.5 * _cs(_P2 * f); return [-62 + 10 * d, 4, -50 + 30 * d]; } } };
const TOOL_COL = { wood: 0x9a7448, dark: 0x5c4128, iron: 0x8d8f96, tin: 0xc4c6cc, china: 0xf1ece2, gold: 0xe8b234, cloth: 0x96939c, tie: 0x60422c, red: 0xc8323c, white: 0xf4efe6 };
const CREATURE_TOOLS = {
  stick: { hand: 'R', orient: 'body' }, scoop: { hand: 'R', orient: 'ahead', tilt: 35 }, shovel: { hand: 'R', orient: 'ahead', tilt: 25 },
  crate: { hand: 'both', orient: 'body' }, cup: { hand: 'R', orient: 'body' }, saucer: { hand: 'L', orient: 'body' },
  sweet: { hand: 'R', orient: 'body' }, star: { hand: 'R', orient: 'body', release: 0.47 }, katana: { hand: 'R', orient: 'arm', tilt: 40 },
  trap: { hand: 'both', orient: 'body', place: 0.62, show: 0.1 }, tongs: { hand: 'R', orient: 'ahead', tilt: 30, size: 1.4 }, sack: { hand: 'R', on: 'spine', at: [-0.165, 0.44, -0.235] } };
function toolMesh(geo, col, o = {}) { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: TOOL_COL[col] ?? col, roughness: o.rough ?? 0.75, metalness: o.metal ?? 0, side: o.side ?? THREE.FrontSide }));
  if (o.at) m.position.fromArray(o.at); if (o.rot) m.rotation.set(...o.rot.map(d => d * Math.PI / 180)); m.castShadow = true; return m; }
function rod(a, b, r, col, o) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), m = toolMesh(new THREE.CylinderGeometry(r, r, d.length(), 10), col, o);
  m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(_UP, d.normalize()); return m; }
function actOf(name) {
  const A = CREATURE_ACTS[name], o = cfg && cfg.acts && cfg.acts[name]; if (!A || !o) return A;
  const B = { ...A, own: o };
  if (o.tools) B.tools = o.tools; if (o.sit !== undefined) B.sit = o.sit; if (o.plant !== undefined) B.plant = o.plant;   // (L835) its own `plant` (the legs kept under a body that leans)
  if (o.body) B.body = (f, t) => ({ ...(A.body ? A.body(f, t) : {}), ...o.body });
  if (o.arm) B.arm = (f, t, s) => { const a = (o.arm[s < 0 ? 'R' : 'L'] || o.arm.L || [0, 0, 0]).slice(), b = A.arm ? A.arm(f, t, s) : [0, 0, 0];
    const b0 = o.armGain && A.arm ? A.arm(0, 0, s) : null, k = o.armGain || [];
    return o.armAdd ? a.map((v, i) => v + (b0 ? (b0[i] || 0) + ((b[i] || 0) - (b0[i] || 0)) * (k[i] ?? 1) : (b[i] || 0))) : a; };
  return B; }
function creatureTool(kind) {   // each piece in its own frame: the grip at the origin; `ahead` pieces reach along +y, their face (a scoop's mouth) -z
  const g = new THREE.Group(); g.name = 'tool_' + kind; const add = (...m) => m.forEach(x => g.add(x));
  if (kind === 'stick') add(rod([0, 0.07, 0], [0, -0.3, 0], 0.011, 'wood'), toolMesh(new THREE.BoxGeometry(0.05, 0.1, 0.012), 'wood', { at: [0, -0.33, 0] }));
  if (kind === 'scoop') add(rod([0, -0.03, 0], [0, 0.2, 0], 0.01, 'wood'), toolMesh(new THREE.SphereGeometry(0.055, 18, 8, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2), 'tin', { at: [0, 0.25, -0.03], rot: [-90, 0, 0], metal: 0.3, rough: 0.4, side: THREE.DoubleSide }));
  if (kind === 'shovel') add(rod([0, -0.05, 0], [0, 0.34, 0], 0.011, 'wood'), toolMesh(new THREE.BoxGeometry(0.11, 0.13, 0.008), 'iron', { at: [0, 0.41, 0], rot: [-12, 0, 0], metal: 0.3, rough: 0.5 }));
  if (kind === 'crate') { add(toolMesh(new THREE.BoxGeometry(1, 0.15, 0.17), 'wood', { at: [0, 0, 0] }));
    for (const y of [-0.07, 0.07]) for (const z of [-0.08, 0.08]) add(toolMesh(new THREE.BoxGeometry(1.01, 0.018, 0.018), 'dark', { at: [0, y, z] }));
    g.userData.unitX = true; }   // its width is the gap between the fists
  if (kind === 'cup') add(toolMesh(new THREE.LatheGeometry([[0, 0], [0.018, 0.001], [0.024, 0.012], [0.028, 0.036], [0.026, 0.037]].map(p => new THREE.Vector2(...p)), 18), 'china', { at: [0, 0.012, 0], side: THREE.DoubleSide, rough: 0.35 }),
    toolMesh(new THREE.TorusGeometry(0.01, 0.003, 6, 12), 'china', { at: [0.031, 0.034, 0], rough: 0.35 }));
  if (kind === 'saucer') add(toolMesh(new THREE.CylinderGeometry(0.05, 0.035, 0.007, 20), 'china', { at: [0, 0.012, 0], rough: 0.35 }));
  if (kind === 'sweet') { const b = toolMesh(new THREE.SphereGeometry(0.022, 14, 10), 'red', { at: [0, 0.03, 0.012], rough: 0.3 }); b.scale.set(1, 1.5, 1); add(b);
    for (const k of [-1, 1]) add(toolMesh(new THREE.ConeGeometry(0.016, 0.022, 8), 'white', { at: [0, 0.03 + k * 0.042, 0.012], rot: [k > 0 ? 180 : 0, 0, 0], rough: 0.5 })); }
  if (kind === 'star') { const sh = new THREE.Shape(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, r = k % 2 ? 0.012 : 0.045; sh[k ? 'lineTo' : 'moveTo'](r * Math.cos(a), r * Math.sin(a)); }
    add(toolMesh(new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false }), 'tin', { at: [0, 0.03, 0], metal: 0.6, rough: 0.3 })); }
  if (kind === 'katana') add(rod([0, -0.07, 0], [0, 0.04, 0], 0.012, 'dark'), toolMesh(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 16), 'iron', { at: [0, 0.045, 0], metal: 0.5, rough: 0.4 }),
    toolMesh(new THREE.BoxGeometry(0.02, 0.36, 0.006), 'tin', { at: [0, 0.23, 0], metal: 0.7, rough: 0.25 }));
  if (kind === 'trap') { add(toolMesh(new THREE.BoxGeometry(0.22, 0.016, 0.16), 'wood', { at: [0, -0.02, 0] }));
    for (const k of [-1, 1]) { add(toolMesh(new THREE.TorusGeometry(0.075, 0.006, 6, 20, Math.PI), 'iron', { at: [0, -0.01, 0.0], rot: [k > 0 ? 0 : 180, 0, 0], metal: 0.5, rough: 0.45 }));
      for (let i = -3; i <= 3; i++) add(toolMesh(new THREE.ConeGeometry(0.008, 0.02, 4), 'iron', { at: [i * 0.02, 0.0, k * 0.06], metal: 0.5, rough: 0.45 })); }
    add(toolMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.006, 12), 'tin', { at: [0, -0.008, 0], metal: 0.4 }));
    g.userData.unitX = false; }
  if (kind === 'tongs') {   // smith's tongs (L707): two iron legs pinned near the grip, their jaws bent in to hold a coal; `tip` marks the jaws' middle
    for (const k of [-1, 1]) add(rod([0.012 * k, -0.05, 0], [0.004 * k, 0.1, 0], 0.006, 'iron', { metal: 0.5, rough: 0.45 }), rod([0.004 * k, 0.1, 0], [0.014 * k, 0.28, 0], 0.005, 'iron', { metal: 0.5, rough: 0.45 }),
      rod([0.014 * k, 0.28, 0], [0.004 * k, 0.32, -0.012], 0.005, 'iron', { metal: 0.5, rough: 0.45 }));
    add(toolMesh(new THREE.CylinderGeometry(0.009, 0.009, 0.02, 10), 'dark', { at: [0, 0.1, 0], rot: [90, 0, 0], metal: 0.4 }));
    const tip = new THREE.Object3D(); tip.name = 'tip'; tip.position.set(0, 0.315, -0.01); g.add(tip); }
  if (kind === 'sack') { const prof = [[0.0, 0.0], [0.07, 0.005], [0.12, 0.025], [0.155, 0.06], [0.17, 0.11], [0.166, 0.16], [0.146, 0.2], [0.118, 0.232], [0.098, 0.252], [0.102, 0.268], [0.124, 0.286], [0.14, 0.298], [0.13, 0.306], [0.11, 0.3]];
    add(toolMesh(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(...p)), 24), 'cloth', { rough: 0.9, side: THREE.DoubleSide }));
    add(toolMesh(new THREE.SphereGeometry(1, 18, 10), 0xb08022, { rough: 0.3 })); g.children[1].position.set(-0.03, 0.302, -0.02); g.children[1].scale.set(0.1, 0.035, 0.09);
    add(toolMesh(new THREE.TorusGeometry(0.1, 0.013, 8, 24), 'tie', { at: [-0.025, 0.255, -0.018], rot: [90, 0, 0] }));
    let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 34; k++) { const a = k * 2.39996, rr = 0.1 * Math.sqrt((k + 0.5) / 34), x = rr * Math.cos(a), z = rr * Math.sin(a);
      const c = toolMesh(new THREE.CylinderGeometry(0.026, 0.026, 0.007, 16), 'gold', { at: [-0.03 + x, 0.312 + 0.045 * (1 - (rr / 0.105) ** 2) + 0.004 * (k % 3), -0.02 - z], rough: 0.25, metal: 0.15 });
      c.rotation.set((rnd() - 0.5) * 0.5 + 0.6 * z / 0.105, 0, (rnd() - 0.5) * 0.5 - 0.6 * x / 0.105); add(c); } }
  if (kind === 'paddle') add(rod([0, 0.06, 0], [0, -0.34, 0], 0.012, 'wood'), toolMesh(new THREE.BoxGeometry(0.075, 0.15, 0.014), 'wood', { at: [0, -0.41, 0] }),
    toolMesh(new THREE.SphereGeometry(0.05, 16, 10), 0xf08cb4, { at: [0, -0.455, 0.004], rough: 0.25 })), g.children[2].scale.set(0.95, 0.75, 0.42);
  if (kind === 'coalshovel') { add(rod([0, -0.05, 0], [0, 0.36, 0], 0.011, 'wood'), toolMesh(new THREE.BoxGeometry(0.13, 0.15, 0.006), 'iron', { at: [0, 0.44, 0], metal: 0.4, rough: 0.5 }));
    for (const x of [-0.065, 0.065]) add(toolMesh(new THREE.BoxGeometry(0.006, 0.15, 0.03), 'iron', { at: [x, 0.44, -0.015], metal: 0.4, rough: 0.5 }));
    let sd = 3; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 9; k++) { const c = toolMesh(new THREE.DodecahedronGeometry(0.018 + 0.008 * rnd()), k % 3 ? 0x2a2522 : 0xff6a1a, { at: [-0.045 + 0.09 * rnd(), 0.39 + 0.1 * rnd(), -0.016], rough: 0.8 });
      if (k % 3 === 0) { c.material.emissive = new THREE.Color(0xff4a10); c.material.emissiveIntensity = 1.2; } add(c); } }
  if (kind === 'ladle') add(rod([0, -0.05, 0], [0, 0.3, 0], 0.01, 'gold', { metal: 0.6, rough: 0.3 }),
    toolMesh(new THREE.SphereGeometry(0.055, 20, 10, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2), 'gold', { at: [0, 0.35, -0.03], rot: [-90, 0, 0], metal: 0.6, rough: 0.3, side: THREE.DoubleSide }),
    toolMesh(new THREE.SphereGeometry(0.058, 18, 8, 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, 0.4, 1), 'white', { at: [0, 0.35, -0.03], rot: [-90, 0, 0], rough: 0.95 }));   // a low heap heaped over the rim, never a ball
  if (kind === 'candycrate' || kind === 'seatcrate') { const W = 0.3, Hh = 0.24, D = 0.24;
    add(toolMesh(new THREE.BoxGeometry(W, Hh, D), 'wood', { at: [0, 0, 0] }));
    for (const z of [-D / 2 - 0.006, D / 2 + 0.006]) { for (const y of [-Hh / 2 + 0.02, Hh / 2 - 0.02]) add(toolMesh(new THREE.BoxGeometry(W + 0.01, 0.03, 0.012), 'dark', { at: [0, y, z] }));
      const br = toolMesh(new THREE.BoxGeometry(Math.hypot(W, Hh) - 0.04, 0.026, 0.012), 'dark', { at: [0, 0, z] }); br.rotation.z = Math.atan2(Hh, W); add(br); }
    if (kind === 'candycrate') { const cols = [0xd0303a, 0x2c6fd6, 0x2fa84a, 0xe0b020, 0x9a3fc0]; let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      for (let k = 0; k < 11; k++) {   // (L833) wrapped sweets heaped over the top, each a twist of shiny paper with its two ends (the owner 11-29 07:12Z: plain balls are not the art's candies)
        const w = new THREE.Group(), col = cols[k % 5]; w.add(toolMesh(new THREE.SphereGeometry(0.024, 12, 8), col, { rough: 0.15, metal: 0.25 })); w.children[0].scale.set(1.35, 0.9, 0.9);
        for (const e of [-1, 1]) w.add(toolMesh(new THREE.ConeGeometry(0.02, 0.026, 8), col, { at: [e * 0.042, 0, 0], rot: [0, 0, e * 90], rough: 0.2, metal: 0.25 }));
        w.position.set(-0.1 + 0.2 * rnd(), Hh / 2 + 0.02 + 0.03 * (k % 3 === 0 ? 1 : 0), -0.08 + 0.16 * rnd()); w.rotation.set((rnd() - 0.5) * 0.8, rnd() * 3, (rnd() - 0.5) * 0.8); add(w); } }
    g.userData.box = [W, Hh, D]; }
  if (kind === 'candy') { const cols = [0xd0303a, 0xf2a020, 0xf4e04a, 0x3cb050, 0x2c6fd6, 0x9a3fc0];   // lying along x, its twists at both ends
    for (let k = 0; k < 6; k++) { const r0 = 0.055 * Math.sin(Math.PI * (k + 0.2) / 6.4) + 0.01, r1 = 0.055 * Math.sin(Math.PI * (k + 1.2) / 6.4) + 0.01;
      add(toolMesh(new THREE.CylinderGeometry(r1, r0, 0.022, 18), cols[k], { at: [-0.055 + 0.022 * k, 0, 0], rot: [0, 0, -90], rough: 0.3 })); }
    for (const k of [-1, 1]) { const c = toolMesh(new THREE.ConeGeometry(0.04, 0.05, 10), cols[k > 0 ? 0 : 4], { at: [k * 0.09, 0, 0], rough: 0.5 }); c.rotation.z = k > 0 ? Math.PI / 2 : -Math.PI / 2; add(c); } }
  if (kind === 'lever') add(toolMesh(new THREE.BoxGeometry(0.12, 0.02, 0.08), 'iron', { at: [0, 0.01, 0], metal: 0.4, rough: 0.5 }), toolMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 12), 'iron', { at: [0, 0.035, 0], rot: [0, 0, 90], metal: 0.4 }),
    rod([0, 0.035, 0], [0, 0.4, -0.1], 0.011, 'gold', { metal: 0.5, rough: 0.35 }), toolMesh(new THREE.SphereGeometry(0.032, 14, 10), 'red', { at: [0, 0.42, -0.105], rough: 0.3 }));
  if (kind === 'bag') { const prof = [[0, 0], [0.08, 0.006], [0.13, 0.04], [0.15, 0.1], [0.14, 0.17], [0.1, 0.22], [0.045, 0.25], [0.03, 0.27], [0.05, 0.3], [0.03, 0.31]];
    add(toolMesh(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(...p)), 22), 0xe6dcc4, { at: [0, -0.15, 0], rough: 0.95, side: THREE.DoubleSide }),
      toolMesh(new THREE.TorusGeometry(0.035, 0.008, 6, 14), 'tie', { at: [0, 0.115, 0], rot: [90, 0, 0] })); }
  return g;
}
function toolGrip(L, rig) {   // the fist: inside the closed fingers of the built hand (L271), else most of the way down the hand
  const h = rig && rig.hands ? rig.hands.find(h => (h.side || '') === (L.side || '')) : null, fs = h ? h.fingers.filter(f => !f.thumb) : [];
  if (fs.length) { const c = new THREE.Vector3(); for (const f of fs) c.add(f.bones[Math.min(1, f.bones.length - 1)].getWorldPosition(new THREE.Vector3())); c.divideScalar(fs.length);
    return c.lerp(h.palmB.getWorldPosition(new THREE.Vector3()), 0.2); }
  const hb = L.js[L.js.length - 1].b, tip = legTip(L), w = hb.getWorldPosition(new THREE.Vector3()); return w.lerp(tip, 0.6); }
function creatureTools(rig, name, t) {
  const A = actOf(name), want = (A && A.tools) || [], holder = rig.toolHolder;
  if (!want.length && !holder) return;
  if (!rig.toolHolder) { rig.toolHolder = new THREE.Group(); rig.toolHolder.name = 'tools'; rig.root.add(rig.toolHolder); rig.tools = {}; }
  const H = rig.root.userData.toolScale || (cfg && cfg.toolScale || 1) * rig.H / 0.9, R = rig.root, arms = rig.live.filter(L => /^arm/i.test(L.base)), arm = (sd) => arms.find(L => L.side === sd) || arms[0];
  R.updateMatrixWorld(true); const Rinv = R.matrixWorld.clone().invert(), rq = R.getWorldQuaternion(new THREE.Quaternion());
  for (const k of want) if (!rig.tools[k]) { const tc = (cfg && cfg.tools && cfg.tools[k]) || {}, g = creatureTool(tc.kind || k); if (tc.kind) g.name = 'tool_' + k; rig.tools[k] = g; rig.toolHolder.add(g);   // (L838) named by its own key: two pieces of one kind with one name drove each other's moves   // (L835) `kind`: a second piece of a kind, placed its own way (the sack he sleeps on)
    if (tc.col) g.traverse(o => { if (o.isMesh && o.material.color.getHex() === TOOL_COL.cloth) { o.material = o.material.clone(); o.material.color.set(tc.col); } });
    if (tc.bare) g.children.filter(o => o.isMesh && [TOOL_COL.gold, 0xb08022].includes(o.material.color.getHex())).forEach(o => g.remove(o)); }   // `bare`: a sack with no coins heaped on it (the one he sleeps on)
  for (const [k, g] of Object.entries(rig.tools)) {
    if (!want.includes(k)) { g.scale.setScalar(0); g.position.set(0, 0.5 * rig.H, 0); continue; }
    const T = { ...(CREATURE_TOOLS[k] || { hand: 'R', orient: 'body' }), ...((cfg && cfg.tools && cfg.tools[k]) || {}) }, q = rq.clone(); let p, sx = 1;
    const fin = () => { if (T.rot) g.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...T.rot.map(d => d * Math.PI / 180)))); if (T.off) g.position.add(new THREE.Vector3(...T.off).multiplyScalar(H).applyQuaternion(g.quaternion)); };
    if (T.ground) { const Hc = rig.H / 0.9; g.position.set(...T.ground).multiplyScalar(Hc); g.quaternion.identity(); g.scale.setScalar(T.size ? T.size * Hc : H); if (T.rot) g.quaternion.setFromEuler(new THREE.Euler(...T.rot.map(d => d * Math.PI / 180)));
      if (T.aim) { const fist = toolGrip(arm(T.aim), rig).applyMatrix4(Rinv).sub(g.position), hv = new THREE.Vector3(...(T.handle || [0, 1, 0]));
        g.quaternion.setFromUnitVectors(hv.clone().normalize(), fist.clone().normalize()); g.scale.setScalar(fist.length() / hv.length()); }
      continue; }
    if (T.hand === 'line') { const a = toolGrip(arm(T.from || 'R'), rig), c = toolGrip(arm(T.from === 'L' ? 'R' : 'L'), rig), dir = c.clone().sub(a).normalize(); if (T.flip) dir.negate();
      a.addScaledVector(dir, (T.slide || 0) * H); a.applyMatrix4(Rinv); g.position.copy(a);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rq).normalize(); let face = T.face === 'up' ? up.clone() : new THREE.Vector3(0, 0, 1).applyQuaternion(rq);   // the way its mouth or face (its -z) looks: ahead, or `face: "up"` face.addScaledVector(dir, -face.dot(dir)); if (face.length() < 1e-3) face = up.clone().addScaledVector(dir, -up.dot(dir)); face.normalize();
      const z = face.clone().negate(), x = new THREE.Vector3().crossVectors(dir, z), M = new THREE.Matrix4().makeBasis(x, dir, z);
      g.quaternion.copy(rq.clone().invert().multiply(new THREE.Quaternion().setFromRotationMatrix(M))).normalize(); g.scale.setScalar(T.size ? T.size * H : H); fin(); g.quaternion.normalize(); continue; }
    if (T.on) {   // carried on a body bone, from its place on the creature at rest; its neck ends in the hauling fist
      const b = rig.body.find(b => b.n === T.on) || rig.pelvis; b.b.updateMatrixWorld(true);
      if (!g.userData.rest) { const sz = H * (T.size || 1);   // (L833) `size` and `rot` (degrees) for a piece carried on the body: a crate on the shoulder
        g.userData.rest = new THREE.Matrix4().compose(new THREE.Vector3(...T.at).multiplyScalar(H), new THREE.Quaternion().setFromEuler(T.rot ? new THREE.Euler(...T.rot.map(d => d * Math.PI / 180)) : new THREE.Euler(-0.07, 0, 0.1)), new THREE.Vector3(sz, sz, sz));
        g.userData.bone0 = null; }
      if (!g.userData.bone0) { const keep = b.b.quaternion.clone(), kp = b.b.position.clone(); b.b.quaternion.copy(b.q0); b.b.position.copy(b.p0); b.b.updateMatrixWorld(true);
        g.userData.bone0 = R.matrixWorld.clone().invert().multiply(b.b.matrixWorld).invert(); b.b.quaternion.copy(keep); b.b.position.copy(kp); b.b.updateMatrixWorld(true); }
      const M = Rinv.clone().multiply(b.b.matrixWorld).multiply(g.userData.bone0).multiply(g.userData.rest); M.decompose(g.position, g.quaternion, g.scale);
      if (T.hand && (k === 'sack' || T.neck) && !g.userData.neck) { g.updateMatrixWorld(true); const gi = g.matrixWorld.clone().invert(), fist = toolGrip(arm(T.hand), rig), sh = new THREE.Vector3(-0.135 * H, 0.665 * H, -0.02 * H).applyMatrix4(R.matrixWorld);   // (L833) only a sack has a neck to the fist; a crate on the shoulder has none
        const pts = [new THREE.Vector3(-0.02, 0.3, -0.02), sh.applyMatrix4(gi), fist.applyMatrix4(gi)];
        for (let i = 0; i < 2; i++) g.add(rod(pts[i].toArray(), pts[i + 1].toArray(), 0.028 - 0.003 * i, 'cloth', { rough: 0.9 }));
        g.add(toolMesh(new THREE.SphereGeometry(0.03, 12, 8), 'cloth', { at: pts[2].toArray(), rough: 0.9 }), toolMesh(new THREE.TorusGeometry(0.028, 0.008, 6, 14), 'tie', { at: pts[2].clone().lerp(pts[1], 0.12).toArray(), rot: [70, 0, 0] }));
        g.userData.neck = true; }
      continue; }
    if (T.hand === 'both') { const a = toolGrip(arm('L'), rig), c = toolGrip(arm('R'), rig); p = a.clone().add(c).multiplyScalar(0.5); sx = Math.max(0.05, a.distanceTo(c) / H - 0.01); }
    else { const L = arm(T.hand); p = toolGrip(L, rig);
      if (rig.toolAim && rig.toolAim[k]) q.setFromUnitVectors(_UP, rig.toolAim[k].clone().sub(p).normalize());   // aimed (L707): reaching from the fist to the point its work is at (tongs to the coal)
      else if (T.orient === 'arm') {   // (L733) a blade rides the arm: along shoulder and forearm to the fist, tipped `tilt` degrees on ahead, so a cut sweeps
        const sh = L.js[0].b.getWorldPosition(new THREE.Vector3()), el = (L.js[1] || L.js[0]).b.getWorldPosition(new THREE.Vector3()), fw = new THREE.Vector3(0, 0, 1).applyQuaternion(rq);
        const dv = p.clone().sub(sh).normalize().add(p.clone().sub(el).normalize()).normalize(); dv.add(fw.multiplyScalar(Math.tan((T.tilt || 0) * Math.PI / 180))).normalize();
        const hd = T.across && rig.hands ? rig.hands.find(h => (h.side || '') === (L.side || '')) : null, kf = hd ? hd.fingers.filter(f => !f.thumb) : [];
        if (kf.length > 1) { const kd = kf[0].bones[0].getWorldPosition(new THREE.Vector3()).sub(kf[kf.length - 1].bones[0].getWorldPosition(new THREE.Vector3())).normalize(); dv.lerp(kd.multiplyScalar(Math.sign(T.across)), Math.abs(T.across)).normalize(); }   // (L950) the grip laid that share onto the knuckle line (index root from little finger root), so a hilt runs through the palm, not down the fist into the wrist
        q.setFromUnitVectors(_UP, dv); }
      else if (T.orient === 'ahead') q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (90 + (T.tilt || 0)) * Math.PI / 180)); }   // reaching forward from the fist, tipped down `tilt` degrees, its mouth up
    p.applyMatrix4(Rinv); g.position.copy(p); g.quaternion.copy(rq.clone().invert().multiply(q)); g.scale.set(H * (T.size || 1) * (g.userData.unitX ? sx : 1), H * (T.size || 1), H * (T.size || 1)); fin();
    if (T.place && A) {   // a placed tool is set down at `place` of the act and stays on the ground where it was let go (L700)
      if (t < T.place * A.len) g.userData.placed = null;
      else { if (!g.userData.placed) g.userData.placed = { p: g.position.clone(), q: g.quaternion.clone() }; const k = cez((t - T.place * A.len) / 0.3), P = g.userData.placed;   // lowered to the ground a little ahead over 0.3 s, never popped there
        g.position.copy(P.p); g.position.y += (0.03 * H - P.p.y) * k; g.position.z += 0.06 * H * k; g.quaternion.copy(P.q).slerp(new THREE.Quaternion(), k); } }
    if (T.show && A && t < T.show * A.len) { g.scale.setScalar(0); continue; }   // (L733) shown only once the hands hold it, never from the chest
    if (T.release && A && t > T.release * A.len) {   // a thrown tool leaves the fist at `release` of the act, flies ahead spinning and is gone (L700)
      const dt = t - T.release * A.len; if (dt > 0.4) { g.scale.setScalar(0); continue; }
      if (!g.userData.rel || dt < g.userData.rel.dt) g.userData.rel = { p: g.position.clone(), q: g.quaternion.clone(), dt };
      const R0 = g.userData.rel, fl = dt - R0.dt; g.position.copy(R0.p); g.quaternion.copy(R0.q);
      g.position.z += 9 * H * fl; g.position.y += 0.6 * H * fl; g.rotateZ(dt * 40); } else if (T.release) g.userData.rel = null; }
}
const HURT_ARM_OUT = 16;
const CREATURE_MOUTH = /^(fang|mandible|pincer|jaw|tusk)/i, CREATURE_LEG = /^leg/i;
const CREATURE_HANG = /^(bell|charm|pendant|lantern)/i, HANG_SWING = { idle: 4, walk: 18, run: 28, attack: 16, hurt: 32, ko: 10 };
const MACHINE_WHEEL = /^wheel/i, MACHINE_SPIN = /^spin/i, MACHINE_MECH = /^mech/i, MACHINE_ROLL = 260, MACHINE_SPIN_RATE = { idle: 25, walk: 220, run: 440, attack: 900, hurt: 60, ko: 0 };
const FLY_HOVER = 0.45, FLY_FLAP = 38, FLY_HZ = 7, STING_CURL = 32;   // a flyer hangs FLY_HOVER of its height up, its wings beating FLY_FLAP degrees FLY_HZ times a second (L192)
const HAND_PART = /^(.*?)(palm|finger\d+|thumb)$/i;
const CREATURE_HAND = { open: { f: -6, th: -4 }, claw: { f: 26, th: 14 }, relaxed: { f: 16, th: 10 }, loose: { f: 32, th: 22 }, grip: { f: 55, th: 30 }, fist: { f: 80, th: 30 } };
const CREATURE_MOVE_HAND = { idle: 'loose', walk: 'loose', run: 'fist', hurt: 'open', ko: 'relaxed' };
const CREATURE_ACT_HAND = { club: 'grip', keg: 'grip', kegheave: 'grip', kegslam: 'grip', standfast: 'fist', netcast: 'grip', netwhirl: 'grip', shieldram: 'grip', blow: 'grip', steer: 'grip', brakeon: 'grip', brakeoff: 'grip', pump: 'grip', sneak: 'grip', carry: 'grip', haul: 'grip', cheer: 'fist', panic: 'open', caught: 'open', sleep: 'relaxed', shrug: 'open', lever: 'grip', stir: 'grip', scoop: 'grip', stoke: 'grip', tea: 'grip', turn: 'loose', throwstar: 'grip', settrap: 'grip', slash: 'grip', stalk: 'open', lope: 'claw', tongs: 'grip' };
function creatureHands(root, chains, j) {
  const hk = {}, P = b => b.getWorldPosition(new THREE.Vector3());
  for (const c of Object.values(chains)) { const m = HAND_PART.exec(c.base); if (!m) continue; const bs = c.bones.filter(Boolean); if (!bs.length) continue;
    const id = m[1] + '.' + c.side, h = (hk[id] ||= { id, side: c.side, fingers: [], held: [] });
    if (/palm/i.test(m[2])) { h.palm = j(bs[0]); h.palmB = bs[0]; continue; }
    if (bs.length < 3) continue;
    const pts = bs.map(P), fi = { n: c.base, thumb: /thumb/i.test(m[2]), js: bs.slice(0, -1).map(j), tip: bs[bs.length - 1], bones: bs };
    const d1 = pts[1].clone().sub(pts[0]).normalize(), dl = pts[pts.length - 1].clone().sub(pts[pts.length - 2]).normalize();
    fi.bend = dl.clone().addScaledVector(d1, -d1.dot(dl)); fi.bend = fi.bend.length() > 1e-4 ? fi.bend.normalize() : null; fi.d1 = d1;
    h.fingers.push(fi); }
  const hands = Object.values(hk).filter(h => h.palm && h.fingers.length);
  for (const h of hands) {
    h.fingers.sort((a, b) => a.thumb - b.thumb || a.n.localeCompare(b.n, undefined, { numeric: true }));
    const F = h.fingers.filter(f => !f.thumb), W = P(h.palmB), K = F.length ? F.reduce((s, f) => s.add(P(f.bones[0])), new THREE.Vector3()).divideScalar(F.length) : W.clone();
    h.n = F.reduce((s, f) => f.bend ? s.add(f.bend) : s, new THREE.Vector3()); if (h.n.length() < 1e-4) h.n.set(0, 0, 1); h.n.normalize();
    { const dp = K.clone().sub(W); if (dp.length() > 1e-6) { dp.normalize(); const m = h.n.clone().addScaledVector(dp, -h.n.dot(dp)); if (m.length() > 1e-4) h.n.copy(m.normalize()); } }
    h.W0 = h.palmB.worldToLocal(W.clone()); h.K0 = h.palmB.worldToLocal(K.clone()); h.n0 = h.n.clone().applyQuaternion(h.palmB.getWorldQuaternion(new THREE.Quaternion()).invert());
    h.sp = F.length > 1 ? P(F[0].bones[0]).distanceTo(P(F[1].bones[0])) : 0.3 * W.distanceTo(K);
    h.fr = 0.44 * h.sp;
    h.pt = 2 * h.fr; const hm = []; root.traverse(o => { if (o.isMesh && o.name.replace(/[^a-z0-9]/gi, '').toLowerCase() === ('chand' + h.id.replace('.', '')).toLowerCase()) hm.push(o); });
    if (hm.length) { const o = hm[0], pos = o.geometry.attributes.position, v = new THREE.Vector3(), e = K.clone().sub(W), L2 = e.lengthSq(); let mx = 0;
      for (let i = 0; i < pos.count; i += 3) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).sub(W); const t = v.dot(e) / L2; if (t > 0.3 && t < 0.7) mx = Math.max(mx, Math.abs(v.dot(h.n))); }
      if (mx > 0) h.pt = 2 * mx; }
    for (const fi of h.fingers) { const nb = fi.bend || h.n.clone().addScaledVector(fi.d1, -fi.d1.dot(h.n)).normalize(); fi.axis = fi.d1.clone().cross(nb).normalize(); }
    const hb = new Set([h.palmB, ...h.fingers.flatMap(f => f.bones)]);
    root.traverse(o => { if (!o.isMesh || !/^(prop|shape)_/.test(o.name) || /claw|gauntlet/i.test(o.name)) return; /* a gauntlet plate is worn, not held (L512) */ for (let q = o.parent; q; q = q.parent) if (q.isBone && hb.has(q)) { h.held.push(o); break; } });   /* (L1000) a prop on its own bone under the hand (a keg to throw) is held too */
    h.grip = h.held.length ? gripFit(root, h) : null; thumbFit(root, h); openFit(root, h); }
  return hands;
}
function openFit(root, h) {
  const P = b => b.getWorldPosition(new THREE.Vector3()), F = h.fingers.filter(f => !f.thumb); if (!F.length) return;
  let f = CREATURE_HAND.open.f;
  for (; f <= 0; f += 1) { h.openAt = f; handShape(h, 'open', 0); root.updateMatrixWorld(true);
    const W = h.palmB.localToWorld(h.W0.clone()), n = h.n0.clone().applyQuaternion(h.palmB.getWorldQuaternion(new THREE.Quaternion())).normalize();
    if (F.every(c => P(c.tip).sub(W).dot(n) >= -0.8 * h.fr)) break; }
  h.openAt = Math.min(f, 0); for (const fi of h.fingers) for (const jt of fi.js) jt.b.quaternion.copy(jt.q0); root.updateMatrixWorld(true);
}
function handShape(h, sh, add = 0) {
  const S = sh === 'grip' && h.grip ? h.grip : sh === 'open' && h.openAt !== undefined ? { f: h.openAt, th: CREATURE_HAND.open.th } : CREATURE_HAND[sh] || CREATURE_HAND.loose, th = h.thumbAt && h.thumbAt[sh] !== undefined ? Math.min(S.th, h.thumbAt[sh]) : S.th;
  for (const fi of h.fingers) { const c = (fi.thumb ? th : S.f) + add, pj = S.per && S.per[fi.n]; fi.js.forEach((jt, k) => { jt.b.quaternion.copy(jt.q0); cturn(jt, fi.axis, pj ? pj[k] * (fi.thumb && S.th > 0 ? th / S.th : 1) + add : c); }); }   // a grip fitted joint by joint (L612)
}
const THUMB_CLEAR = 1.9;
function thumbFit(root, h) {
  h.thumbAt = {}; const P = b => b.getWorldPosition(new THREE.Vector3()), T = h.fingers.filter(f => f.thumb), F = h.fingers.filter(f => !f.thumb);
  if (!T.length || !F.length) return;
  for (const sh of Object.keys(CREATURE_HAND).concat(h.grip ? [] : [])) { const S = sh === 'grip' && h.grip ? h.grip : CREATURE_HAND[sh];
    let th = S.th;
    for (; th >= -10; th -= 3) { h.thumbAt[sh] = th; handShape(h, sh, 0); root.updateMatrixWorld(true);
      let d = Infinity; for (const t of T) { const A = t.bones.map(P); for (const f of F) { const B = f.bones.map(P); for (let x = 1; x < A.length; x++) for (let y = 1; y < B.length; y++) d = Math.min(d, segMin(A[x - 1], A[x], B[y - 1], B[y])); } }
      if (d >= THUMB_CLEAR * h.fr) break; }
    h.thumbAt[sh] = Math.max(th, -10); }
  for (const fi of h.fingers) for (const jt of fi.js) jt.b.quaternion.copy(jt.q0); root.updateMatrixWorld(true);
}
function heldPts(h) {   // the held props' faces, in the world (a long staff's points are far apart: its faces are measured)
  const out = []; for (const o of h.held) { o.updateMatrixWorld(true); const pos = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : pos.count, v = k => new THREE.Vector3().fromBufferAttribute(pos, ix ? ix.getX(k) : k).applyMatrix4(o.matrixWorld);
    for (let k = 0; k + 2 < n; k += 3) out.push(new THREE.Triangle(v(k), v(k + 1), v(k + 2))); } return out; }
const _np = new THREE.Vector3();
const _ray = new THREE.Ray(), _hit = new THREE.Vector3(), IN_DIRS = [[1, 0.3, 0.2], [-0.2, 1, 0.3], [0.3, -0.2, 1]].map(d => new THREE.Vector3(...d).normalize());
function insideOf(p, Q) {   // a point inside a held prop's faces: a ray from it crosses them an odd number of times, two rays of three
  let odd = 0; for (const d of IN_DIRS) { _ray.set(p, d); let n = 0; for (const t of Q) if (_ray.intersectTriangle(t.a, t.b, t.c, false, _hit)) n++; odd += n % 2; } return odd >= 2; }
function nearest(p, Q) { let d = Infinity; for (const t of Q) d = Math.min(d, t.closestPointToPoint(p, _np).distanceTo(p)); return d; }
const GRIP_TOUCH = 1.05, GRIP_STEP = 2, GRIP_MAX = 1.6, GRIP_BACK = 36;   // GRIP_BACK: the most a resting finger opens off the prop (Ninefold Cantor's thumb pointed into her staff, 30 clears it)
const HELD_SWAY = 0.4;   // an arm that holds a prop sways less, so a long prop's end stays off the body (Ninefold Cantor's staff swept her robe)
const SLAM_FREE = 0.4;
const SLAM_HELD_IN = 0.2;   // and how much an arm that holds a prop keeps: winding up and striking, it brings the prop down in front, not across the body or into the head (Ninefold Cantor's staff swept her robe and her hood)   // how much of its inward swing a free arm keeps in a slam when the other hand holds a prop
const SLAM_HELD = -30;   // degrees a slamming arm that holds a prop turns about the side axis (negative is forward), so the prop clears the body (the Waylayer's spyglass went into his belly)
function gripFit(root, h) {
  const Q = heldPts(h), P = b => b.getWorldPosition(new THREE.Vector3()), per = {}; let fs = 0, nf = 0, ts = 0, nt = 0;
  for (const fi of h.fingers) { const n = fi.js.length, c = new Array(n).fill(0), lock = new Array(n).fill(false), cap = fi.thumb ? CREATURE_HAND.grip.th : CREATURE_HAND.grip.f;
    const set = () => { fi.js.forEach((jt, k) => { jt.b.quaternion.copy(jt.q0); cturn(jt, fi.axis, c[k]); }); fi.js[0].b.updateMatrixWorld(true); };
    const hit = () => { const p = fi.bones.map(P); for (let x = 1; x < p.length; x++) for (const u of [0.35, 0.7, 1]) if (nearest(p[x - 1].clone().lerp(p[x], u), Q) < GRIP_TOUCH * h.fr) return x - 1; return -1; };
    let met = false, back = 0;   // a finger that rests on or in the prop first opens off it at its knuckle (Ninefold Cantor's thumb, Voidling Herald's)
    set(); while (hit() >= 0 && back > -GRIP_BACK) { back -= GRIP_STEP; c[0] = back; set(); }
    if (back < 0 && hit() >= 0) { back = 0; c[0] = 0; set(); }   // still on it opened all the way: the model's finger is in the prop, left for the check to name
    if (back < 0) { met = true; lock[0] = true; }
    for (let it = 0; it < (fi.thumb ? 2.5 : GRIP_MAX) * cap / GRIP_STEP && lock.includes(false); it++) {   // a thumb reaches round to the far side
      const was = c.slice(); for (let k = 0; k < n; k++) if (!lock[k]) c[k] += GRIP_STEP; set();
      const x = hit(); if (x >= 0) { met = true; for (let k = 0; k <= Math.min(x, n - 1); k++) if (!lock[k]) { c[k] = was[k]; lock[k] = true; } set(); } }
    if (!met) c.fill(cap); else for (let k = 0; k < n; k++) if (!lock[k]) c[k] = Math.min(c[k], cap);
    per[fi.n] = c.slice(); const m = c.reduce((a, b) => a + b, 0) / n; if (fi.thumb) { ts += m; nt++; } else { fs += m; nf++; } }
  for (const fi of h.fingers) for (const jt of fi.js) jt.b.quaternion.copy(jt.q0); root.updateMatrixWorld(true);
  return { f: nf ? fs / nf : CREATURE_HAND.grip.f, th: nt ? ts / nt : CREATURE_HAND.grip.th, per };
}
function segMin(a0, a1, b0, b1) { let d = Infinity; const p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i <= 6; i++) { p.lerpVectors(a0, a1, i / 6); for (let k = 0; k <= 6; k++) d = Math.min(d, p.distanceTo(q.lerpVectors(b0, b1, k / 6))); } return d; }
function creatureHandCheck(rig, shapes = ['open', 'fist', 'grip']) {   // { "<hand>": { open: {ok, ...}, fist: {...}, grip: {...} } }
  const out = {}; if (!rig || !rig.hands) return out; const P = b => b.getWorldPosition(new THREE.Vector3());
  for (const sh of shapes) { creaturePose(rig, 'hand_' + sh, 0); rig.root.updateMatrixWorld(true);
    for (const h of rig.hands) { if (h.held.length && sh !== 'grip') { (out[h.id] ||= {})[sh] = { ok: true, open: null, why: [], note: 'holds a prop: it only grips' }; continue; }
      const why = []; const W = h.palmB.localToWorld(h.W0.clone()), K = h.palmB.localToWorld(h.K0.clone()), n = h.n0.clone().applyQuaternion(h.palmB.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const chains = h.fingers.map(fi => ({ fi, p: fi.bones.map(P) }));
      for (const { fi, p } of chains) for (let k = 1; k < p.length - 1; k++) { const a = p[k].clone().sub(p[k - 1]).normalize(), b = p[k + 1].clone().sub(p[k]).normalize(), x = a.clone().cross(b);
        const ang = Math.atan2(x.length(), a.dot(b)) * 180 / Math.PI, sgn = x.dot(fi.axis) >= 0 ? 1 : -1;
        if (sgn * ang > 125 || sgn * ang < -20) why.push(`${fi.n} joint ${k} bends ${(sgn * ang).toFixed(0)} degrees`);
        if (ang > 12 && Math.abs(x.normalize().dot(fi.axis)) < 0.8) why.push(`${fi.n} joint ${k} bends sideways`); }
      for (let i = 0; i < chains.length; i++) for (let k = i + 1; k < chains.length; k++) { const A = chains[i].p, B = chains[k].p; let d = Infinity;
        for (let x = 1; x < A.length; x++) for (let y = 1; y < B.length; y++) d = Math.min(d, segMin(A[x - 1], A[x], B[y - 1], B[y]));
        if (d < 1.3 * h.fr) why.push(`${chains[i].fi.n} through ${chains[k].fi.n} (${(d / h.fr).toFixed(2)} of a finger's radius apart)`); }
      const F = chains.filter(c => !c.fi.thumb), tips = F.map(c => c.p[c.p.length - 1]);
      for (const [i, t] of tips.entries()) if (t.clone().sub(W).dot(n) < -1.0 * h.fr) why.push(`${F[i].fi.n} tip through the back of the hand`);
      const open = F.reduce((s, c) => s + c.p[0].distanceTo(c.p[c.p.length - 1]) / c.p.slice(1).reduce((q, v, x) => q + v.distanceTo(c.p[x]), 0), 0) / Math.max(1, F.length);
      if (sh === 'open' && open < 0.9) why.push(`not open (${open.toFixed(2)})`);
      if (sh === 'fist') { const e = K.clone().sub(W), far = tips.map(t => { const v = t.clone().sub(W), u = v.dot(e) / e.lengthSq(); return u < -0.15 || u > 1.25 ? Infinity : v.dot(n) - h.pt / 2; }), wd = Math.max(...far); if (wd > 2.4 * h.fr) why.push(`fingertips do not come back to the palm (${(wd / h.fr).toFixed(1)} radii off it)`); if (open > 0.6) why.push(`not closed (${open.toFixed(2)})`); }
      if (sh === 'grip') { if (h.held.length) { const Q = heldPts(h), miss = tips.filter(t => nearest(t, Q) > 2.0 * h.fr).length; if (miss > Math.max(0, tips.length - (tips.length - 1))) why.push(`${miss} fingertips off the held prop`);
          const pm = W.clone().lerp(K, 0.5); if (insideOf(pm, Q)) why.push(`the held prop runs through the palm (open ${open.toFixed(2)}): it goes across the fingers`);
          for (const { fi, p } of chains) { let d = Infinity; for (let x = 1; x < p.length; x++) for (const u of [0.35, 0.7, 1]) d = Math.min(d, nearest(p[x - 1].clone().lerp(p[x], u), Q)); if (d < 0.6 * h.fr) why.push(`${fi.n} into the held prop (${(d / h.fr).toFixed(2)} of a finger's radius from its faces)`); } }
        else if (open < 0.35 || open > 0.9) why.push(`grip not a grip (${open.toFixed(2)})`); }
      (out[h.id] ||= {})[sh] = { ok: !why.length, open: +open.toFixed(2), why }; } }
  creatureRest(rig); return out;
}
const FIRE_RE = /(^|_)fire[_-]/i, ENERGY_RE = /(^|_)energy[_-]/i;
function energyMat(o) {
  const src = [].concat(o.material)[0] || {}; const col = (src.emissive && src.emissive.getHex() ? src.emissive : src.color || new THREE.Color(0xe0a0ff)).clone();
  const u = { uT: { value: 0 }, uCol: { value: col }, uSeed: { value: (o.name.length * 0.73) % 6.28 } };
  const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide, toneMapped: false });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'uniform float uT, uSeed;\nvarying vec3 vP; varying vec3 vN; varying vec3 vV;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vP = position; vN = normalize(normalMatrix * normal); vec4 mv_ = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv_.xyz);
      transformed += normal * 0.006 * sin(uT * 2.3 + uSeed + dot(position, vec3(5.0, 4.0, 6.0)));`);
    sh.fragmentShader = 'uniform float uT, uSeed; uniform vec3 uCol;\nvarying vec3 vP; varying vec3 vN; varying vec3 vV;\n' + sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
      float w = 0.5 + 0.5 * sin(dot(vP, vec3(7.0, 5.0, 9.0)) - uT * 3.2 + uSeed);
      float rim = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 0.7);
      vec3 c = mix(uCol, vec3(1.0, 0.94, 1.0), 0.35 * rim * w);
      vec4 diffuseColor = vec4(c * (0.9 + 0.3 * w), (0.8 + 0.18 * rim) * (0.85 + 0.15 * w));`);
  };
  o.material = m; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 9; o.userData.fire = u;
  const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
  o.onBeforeRender = () => { u.uT.value = ((typeof performance !== 'undefined' ? performance : Date).now() - t0) / 1000; };
}
const EYE_RE = /(^|_)(eye|pupil)(\d+)(\.[LR])?$/i;
function blinkOn(root) {
  const eyes = {}; root.updateMatrixWorld(true);
  const boned = (o) => { for (let p = o.parent; p; p = p.parent) if (p.isBone && /^(eyeball|eye[._]?[LR]?\d*$)/i.test(p.name)) return true; return false; };
  root.traverse(o => { const m = o.isMesh && !o.userData.blink && EYE_RE.exec(o.name) && !boned(o); if (m) (eyes[m[3] + (m[4] || '')] = eyes[m[3] + (m[4] || '')] || {})[m[2].toLowerCase()] = o; });
  const now = () => (typeof performance !== 'undefined' ? performance : Date).now() / 1000;
  const list = Object.entries(eyes).filter(([, e]) => e.eye).map(([k, e]) => {
    const g = e.eye.geometry; g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()), sz = g.boundingBox.getSize(new THREE.Vector3()).length();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(e.eye.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    const u = { uC: { value: c }, uU: { value: up }, uS: { value: 0 } };
    for (const o of [e.eye, e.pupil].filter(Boolean)) {
      const m = [].concat(o.material)[0].clone(); m.customProgramCacheKey = () => 'blink';
      m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u); sh.vertexShader = 'uniform vec3 uC, uU; uniform float uS;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vec3 d_ = transformed - uC; transformed -= uU * dot(d_, uU) * uS * 0.9;'); };
      o.material = m; o.userData.blink = u;
    }
    return { k, e, u, w: e.eye.localToWorld(c.clone()), sz: sz * e.eye.getWorldScale(new THREE.Vector3()).x };
  });
  const used = new Set(), groups = [];
  for (const a of list) {
    if (used.has(a)) continue; used.add(a); let best = null, bd = Infinity;
    for (const b of list) {
      if (used.has(b) || a.w.x * b.w.x >= 0) continue;
      const d = Math.abs(a.w.x + b.w.x) + Math.abs(a.w.y - b.w.y) + Math.abs(a.w.z - b.w.z);
      if (d < bd && d < 2.5 * Math.max(a.sz, b.sz)) { bd = d; best = b; }
    }
    if (best) used.add(best); groups.push(best ? [a, best] : [a]);
  }
  groups.forEach((gr, i) => {
    const seed = (i * 0.618 + 0.13) % 1; let next = now() + 0.8 + seed * 5, dbl = false;
    gr[0].e.eye.onBeforeRender = () => {
      const t = now(); let s = 0;
      if (t > next) { const p = (t - next) / 0.18; if (p >= 1) { next = t + (dbl ? 0.12 : 2.5 + 5 * ((Math.sin(t * 12.9898 + seed * 78.233) * 43758.5453) % 1 + 1) % 1); dbl = !dbl && ((t * 7.1 + seed) % 1) < 0.25; } else s = Math.sin(Math.PI * p); }
      for (const q of gr) q.u.uS.value = s;
    };
  });
  return groups.length;
}
function fireOn(root) {
  if (!root) return 0; let n = 0; blinkOn(root);
  root.traverse(o => {
    if (!o.isMesh || o.userData.fire) return;
    if (ENERGY_RE.test(o.name)) { energyMat(o); n++; return; }
    if (!FIRE_RE.test(o.name)) return;
    const g = o.geometry; g.computeBoundingBox(); const bb = g.boundingBox, src = [].concat(o.material)[0] || {};
    const col = (src.emissive && src.emissive.getHex() ? src.emissive : src.color || new THREE.Color(0xff7a20)).clone();
    const u = { uWind: { value: new THREE.Vector3() }, uFlare: { value: 0 }, uT: { value: 0 }, uLo: { value: bb.min.y }, uHi: { value: Math.max(bb.max.y, bb.min.y + 1e-3) }, uSz: { value: bb.max.clone().sub(bb.min).length() }, uSeed: { value: (n * 1.73 + o.name.length * 0.61) % 6.28 }, uCol: { value: col }, uGhost: { value: /ghost|spirit|smoke/i.test(o.name) ? 1 : 0 } };
    const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide, toneMapped: false });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'uniform float uT, uLo, uHi, uSz, uSeed, uFlare; uniform vec3 uWind;\nvarying float vH; varying vec3 vP;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vH = clamp((position.y - uLo) / (uHi - uLo), 0.0, 1.0); float hh = vH * vH;
        float w = sin(uT * 7.3 + uSeed + position.y * 9.0 / uSz) + 0.5 * sin(uT * 13.1 + uSeed * 2.0 + position.x * 17.0 / uSz);
        transformed.x += w * 0.09 * uSz * hh; transformed.z += cos(uT * 8.7 + uSeed * 1.3 + position.y * 7.0 / uSz) * 0.07 * uSz * hh;
        transformed.y += (0.12 * sin(uT * 5.9 + uSeed) + 0.06 * sin(uT * 17.0 + uSeed * 3.0)) * (uHi - uLo) * hh;
        transformed.y += uFlare * 0.6 * (uHi - uLo) * hh; transformed += uWind * (uHi - uLo) * hh; vP = position / uSz;`);
      sh.fragmentShader = 'uniform float uT, uSeed, uGhost; uniform vec3 uCol;\nvarying float vH; varying vec3 vP;\n' + sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        float fl = 0.5 + 0.5 * sin(uT * 11.0 + uSeed + vP.y * 23.0) * sin(uT * 6.3 + vP.x * 31.0 + uSeed);
        vec3 hot = mix(vec3(1.0, 0.86, 0.38), uCol, smoothstep(0.05, 0.5, vH));
        hot = mix(hot, uCol * vec3(0.95, 0.38, 0.16), smoothstep(0.5, 1.0, vH));
        hot = mix(hot, mix(uCol * 1.35 + vec3(0.08), uCol * 0.55 + vec3(0.12, 0.12, 0.14), smoothstep(0.15, 1.0, vH)), uGhost);
        float a = (1.0 - smoothstep(0.4, 1.0, vH + 0.2 * fl)) * (0.82 + 0.18 * fl) * (1.0 - 0.3 * uGhost);
        vec4 diffuseColor = vec4(hot * (1.05 + 0.25 * fl), a);`);
    };
    o.material = m; o.castShadow = false; o.receiveShadow = false; o.userData.fire = u; o.renderOrder = 10;
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    let prev = null, tp = 0; const vel = new THREE.Vector3(), wq = new THREE.Quaternion(), wp = new THREE.Vector3();
    o.onBeforeRender = () => { const tt = ((typeof performance !== 'undefined' ? performance : Date).now() - t0) / 1000, dt = Math.min(0.1, tt - tp); tp = tt; u.uT.value = tt;
      o.getWorldPosition(wp); if (prev && dt > 0) vel.lerp(wp.clone().sub(prev).divideScalar(dt), Math.min(1, dt * 6)); prev = (prev || new THREE.Vector3()).copy(wp);
      const sp = Math.min(3, vel.length()); u.uFlare.value = Math.min(1, sp / 1.5); o.getWorldQuaternion(wq);
      u.uWind.value.copy(vel).multiplyScalar(-0.35).clampLength(0, 1.2).applyQuaternion(wq.invert()); };
    n++;
  });
  return n;
}
function waterOn(root) {
  if (!root) return 0; let n = 0;
  root.traverse(o => {
    if (!o.isMesh || o.userData.water || !/(^|_)water-[a-z]+/i.test(o.name)) return;
    const g = o.geometry; g.computeBoundingBox(); const bb = g.boundingBox, sz = new THREE.Vector3(); bb.getSize(sz);
    const up = sz.x < sz.y && sz.x < sz.z ? 0 : (sz.y < sz.z ? 1 : 2), c = new THREE.Vector3(); bb.getCenter(c);
    const src = [].concat(o.material)[0] || {}, u = { uT: { value: 0 }, uC: { value: c }, uUp: { value: up }, uTop: { value: up === 0 ? bb.max.x : up === 1 ? bb.max.y : bb.max.z }, uR: { value: Math.max(sz.x, sz.y, sz.z) / 2 }, uGo: { value: 0 } };
    const col = src.color && !src.map && (src.color.r + src.color.g + src.color.b) < 2.4 ? src.color.clone() : new THREE.Color(0x2c3530);   // a painted or white sheet takes the murky default
    const m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.35, metalness: 0.0, specularIntensity: 0.12, transparent: true, opacity: 0.92, depthWrite: false });
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u);
      sh.vertexShader = 'uniform float uT, uTop, uR; uniform int uUp; uniform vec3 uC; varying vec2 vQ; varying float vTop; varying vec3 vAa, vAb;\n' + sh.vertexShader
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 pw = position - uC; vQ = uUp == 0 ? pw.yz : (uUp == 1 ? pw.xz : pw.xy); float rr = length(vQ);
          vTop = smoothstep(uTop - 0.02, uTop, uUp == 0 ? position.x : (uUp == 1 ? position.y : position.z));
          float hgt = 0.03 * sin(rr * 2.6 - uT * 1.6) * vTop;
          vAa = normalize((modelViewMatrix * vec4(uUp == 0 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), 0.0)).xyz);
          vAb = normalize((modelViewMatrix * vec4(uUp == 2 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0), 0.0)).xyz);
          if (uUp == 0) transformed.x += hgt; else if (uUp == 1) transformed.y += hgt; else transformed.z += hgt;`);
      sh.fragmentShader = 'uniform float uT, uR, uGo; uniform int uUp; varying vec2 vQ; varying float vTop; varying vec3 vAa, vAb;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          float rr = length(vQ) + 1e-4, fall = exp(-rr / uR * 1.4), ph = rr * 7.0 - uT * 2.8;
          float ring = sin(ph) * fall * (1.0 + 0.6 * uGo), chop = sin(vQ.x * 4.3 + uT * 1.5) * cos(vQ.y * 3.7 - uT * 1.2) + 0.3 * sin(vQ.x * 2.9 - vQ.y * 2.3 + uT * 0.9);
          vec2 grad = (vQ / rr) * 7.0 * cos(ph) * fall * 0.06 + 0.03 * vec2(4.3 * cos(vQ.x * 4.3 + uT * 1.5) * cos(vQ.y * 3.7 - uT * 1.2) + 4.5 * cos(vQ.x * 9.1 - vQ.y * 7.3 + uT * 2.3), -3.7 * sin(vQ.x * 4.3 + uT * 1.5) * sin(vQ.y * 3.7 - uT * 1.2) - 3.6 * cos(vQ.x * 9.1 - vQ.y * 7.3 + uT * 2.3));
          float near = vTop * (1.0 - smoothstep(uR * 0.18, uR * 0.5, rr)), crest = vTop * smoothstep(0.78, 1.0, ring * 0.85 + chop * 0.2);
          diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.3 * near) * (0.85 + 0.3 * chop * 0.25), vec3(0.6, 0.63, 0.57), clamp(crest * (0.15 + 0.4 * near), 0.0, 0.45));
          diffuseColor.a = mix(diffuseColor.a, 1.0, max(near * 0.5, crest * 0.6));`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          { float rr2 = length(vQ) + 1e-4, fa2 = exp(-rr2 / uR * 1.4), p2 = rr2 * 7.0 - uT * 2.8;
            vec2 g2 = ((vQ / rr2) * 7.0 * cos(p2) * fa2 * 0.06 + 0.03 * vec2(4.3 * cos(vQ.x * 4.3 + uT * 1.5) * cos(vQ.y * 3.7 - uT * 1.2), -3.7 * sin(vQ.x * 4.3 + uT * 1.5) * sin(vQ.y * 3.7 - uT * 1.2))) * vTop;
            normal = normalize(normal - (vAa * g2.x + vAb * g2.y) * 0.7); }`); };
    o.material = m; o.renderOrder = 2; o.castShadow = false; o.receiveShadow = true;
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    let tp = 0, tw = 0; o.onBeforeRender = () => { const tt = ((typeof performance !== 'undefined' ? performance : Date).now() - t0) / 1000, dt = Math.min(0.1, Math.max(0, tt - tp)); tp = tt;
      u.uGo.value += (WATER_GO - u.uGo.value) * Math.min(1, dt * 3); tw += dt * (1 + 1.3 * u.uGo.value); u.uT.value = tw; };   // a gliding body drives its rings out faster and higher (L511)
    o.userData.water = true; n++;
  });
  return n;
}
const FLUIDS = {
  slime: { visc: 0.9, hang: 1.4, rate: 0.6, size: 0.02, col: 0x6f9a3a, gloss: 0.12, splat: 3.2, fade: 7 },
  ooze: { visc: 0.95, hang: 1.8, rate: 0.45, size: 0.024, col: 0x4d6b2a, gloss: 0.1, splat: 3.6, fade: 9 },
  goo: { visc: 0.85, hang: 1.5, rate: 0.55, size: 0.026, col: 0x4a3e58, gloss: 0.1, splat: 3.4, fade: 8 },
  drool: { visc: 0.7, hang: 1.0, rate: 0.7, size: 0.014, col: 0xd8dcc8, gloss: 0.08, splat: 2.6, fade: 4 },
  blood: { visc: 0.35, hang: 0.35, rate: 0.4, size: 0.012, col: 0x6e0a0c, gloss: 0.18, splat: 2.4, fade: 10 },
  water: { visc: 0.05, hang: 0.1, rate: 1.0, size: 0.01, col: 0x9cc4d8, gloss: 0.05, splat: 2.0, fade: 2.5 },
  lava: { visc: 0.97, hang: 2.0, rate: 0.35, size: 0.022, col: 0xff7a1e, gloss: 0.3, splat: 3.0, fade: 5, glow: 1 },
  smoke: { visc: 0, hang: 0, rate: 3.0, size: 0.05, col: 0x5a5856, gloss: 1, rise: 0.45, fade: 2.2 }
};
const FLUID_RE = /(^|_)fluid-([a-z]+)[_-]/i, DRIP_RE = /(^|_)(drip|drool|goo)[a-z]*\d*([._]?[LR])?$/i, MAXD = 400, MAXP = 260;
function fluidKind(name) { const m = FLUID_RE.exec(name); if (m) return FLUIDS[m[2].toLowerCase()] ? m[2].toLowerCase() : 'slime'; const d = DRIP_RE.exec(name); return d ? (d[2].toLowerCase() === 'drool' ? 'drool' : 'slime') : null; }
function fluidSystem(root) {
  if (root.userData.fluid) return root.userData.fluid;
  const sys = { root, drops: [], puddles: [], last: -1, inst: {}, jaw: null, jaw0: null, kinds: new Set() };
  root.traverse(o => { if (o.isBone && /^jaw$/i.test(o.name) && !sys.jaw) { sys.jaw = o; sys.jaw0 = o.quaternion.clone(); } });
  sys.group = new THREE.Group(); sys.group.name = 'fluids'; sys.group.matrixAutoUpdate = false;
  const sphere = new THREE.SphereGeometry(1, 10, 8), disc = new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2);
  for (const [k, f] of Object.entries(FLUIDS)) {
    const dm = f.rise ? smokeMat(f) : new THREE.MeshStandardMaterial({ color: f.col, roughness: f.gloss, metalness: 0, transparent: true, opacity: 0.92, emissive: f.glow ? f.col : 0x000000, emissiveIntensity: f.glow || 0 });
    const D = new THREE.InstancedMesh(f.rise ? new THREE.SphereGeometry(1, 16, 12) : sphere, dm, MAXD); D.count = 0; D.frustumCulled = false; D.castShadow = false; D.name = 'fluid-drops-' + k;
    if (f.rise) D.geometry.setAttribute('aFade', new THREE.InstancedBufferAttribute(new Float32Array(MAXD), 1));
    const pm = new THREE.MeshStandardMaterial({ color: f.col, roughness: f.gloss, metalness: 0, transparent: true, opacity: 0.85, emissive: f.glow ? f.col : 0x000000, emissiveIntensity: (f.glow || 0) * 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const P = new THREE.InstancedMesh(disc, pm, MAXP); P.count = 0; P.frustumCulled = false; P.name = 'fluid-puddles-' + k;
    sys.inst[k] = { D, P, f }; sys.group.add(D, P); }
  return (root.userData.fluid = sys);
}
const _lm = new THREE.Matrix4(), _lq = new THREE.Quaternion(), _ls = new THREE.Vector3(), _lp = new THREE.Vector3();
function fluidStep(sys, t) {
  if (t === sys.last) return; const dt = sys.last < 0 ? 0 : Math.min(0.05, t - sys.last); sys.last = t;
  const root = sys.root; if (!sys.group.parent) (root.parent || root).add(sys.group);
  root.updateMatrixWorld(); const floor = root.getWorldPosition(_lp).y + 0.002;
  const open = sys.jaw ? Math.min(1, 2 * sys.jaw.quaternion.angleTo(sys.jaw0)) : 0;
  for (const e of sys.emit) {
    const tip = e.o.localToWorld(e.tip.clone()), v = e.prev && dt > 0 ? tip.clone().sub(e.prev).divideScalar(dt) : new THREE.Vector3(); e.prev = tip;
    if (v.length() > 6 || (e.prev0 && tip.distanceTo(e.prev0) > 0.15 * (sys.rh || 1))) { v.set(0, 0, 0); e.acc = Math.min(e.acc, 0.5); if (e.hanging) e.hanging = null; }
    e.prev0 = tip.clone();
    const f = FLUIDS[e.kind], sp = v.length();
    e.acc += dt * f.rate * (1 + 4 * open * (e.mouth ? 1 : 0.4) + (sp > 0.6 ? 3 * sp : 0)) * (0.6 + 0.8 * Math.random());
    if (!e.hanging && e.acc >= 1) { e.acc -= 1; e.hanging = { p: tip.clone(), v: new THREE.Vector3(), age: 0, kind: e.kind, s: f.size * (e.ds || 1) * (0.7 + 0.6 * Math.random()), stretch: 0, e }; }
    const h = e.hanging; if (h) { h.p.copy(tip); h.age += dt; h.stretch = Math.min(4, h.age / Math.max(0.05, f.hang) * 3 * f.visc);
      if (h.age > f.hang * (0.7 + 0.6 * Math.random()) || sp > 1.4 - f.visc * 0.6) { h.v.copy(v).multiplyScalar(sp > 0.6 ? 1.1 : 0.5); h.v.x += (Math.random() - 0.5) * 0.15; h.v.z += (Math.random() - 0.5) * 0.15; sys.drops.push(h); e.hanging = null; } }
    if (sp > 1.8 && sys.drops.length < MAXD - 4 && Math.random() < dt * 8) fluidThrow(sys, tip, v, e.kind, 2);   // an attack sprays
  }
  const g = 9.8;
  sys.drops = sys.drops.filter(d => { const f = FLUIDS[d.kind]; d.age += dt;
    if (f.rise) { d.v.y += f.rise * dt; d.v.multiplyScalar(1 - 1.5 * dt); d.s *= 1 + 0.8 * dt; d.p.addScaledVector(d.v, dt); return d.age < f.fade; }
    d.v.y -= g * dt; d.v.multiplyScalar(1 - f.visc * 0.9 * dt); d.p.addScaledVector(d.v, dt); d.stretch = Math.max(0, d.stretch - dt * 3);
    if (d.p.y <= floor) { if (sys.puddles.length >= MAXP) sys.puddles.shift(); sys.puddles.push({ p: new THREE.Vector3(d.p.x, floor, d.p.z), r: d.s * f.splat * (0.8 + 0.5 * Math.random()), age: 0, kind: d.kind }); return false; }
    return d.age < 6; });
  sys.puddles = sys.puddles.filter(q => (q.age += dt) < FLUIDS[q.kind].fade);
  for (const [k, I] of Object.entries(sys.inst)) { let n = 0, m = 0;
    const all = sys.drops.concat(sys.emit.filter(e => e.hanging).map(e => e.hanging));
    for (const d of all) { if (d.kind !== k || n >= MAXD) continue; _ls.set(d.s, d.s * (1 + d.stretch + Math.min(2, d.v.length() * 0.15)), d.s); _lm.compose(d.p.clone().add(new THREE.Vector3(0, -d.s * d.stretch * 0.5, 0)), _lq.identity(), _ls); if (I.f.rise) I.D.geometry.attributes.aFade.array[n] = Math.min(1, d.age / 0.3) * Math.pow(Math.max(0, 1 - d.age / I.f.fade), 1.5); I.D.setMatrixAt(n++, _lm); }
    for (const q of sys.puddles) { if (q.kind !== k || m >= MAXP) continue; const f = FLUIDS[k], grow = Math.min(1, q.age * 6), fade = 1 - Math.max(0, q.age - f.fade * 0.6) / (f.fade * 0.4);
      _ls.set(q.r * grow, 1, q.r * grow * 0.8); _lm.compose(q.p, _lq.identity(), _ls.multiplyScalar(Math.max(0.05, fade))); I.P.setMatrixAt(m++, _lm); }
    I.D.count = n; I.P.count = m; I.D.instanceMatrix.needsUpdate = true; if (I.f.rise) I.D.geometry.attributes.aFade.needsUpdate = true; I.P.instanceMatrix.needsUpdate = true; }
}
function smokeMat(f) { const m = new THREE.MeshBasicMaterial({ color: f.col, transparent: true, opacity: 0.55, depthWrite: false });
  m.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute float aFade;\nvarying float vA, vSoft;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vA = aFade; vec3 nV = normalize(normalMatrix * mat3(instanceMatrix) * normal); vSoft = abs(dot(nV, normalize(-mvPosition.xyz)));`);
    sh.fragmentShader = 'varying float vA, vSoft;\n' + sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity * vA * pow(vSoft, 1.8) );'); };
  return m; }
function fluidThrow(sys, p, dir, kind, n) { const f = FLUIDS[kind] || FLUIDS.blood;
  for (let i = 0; i < n && sys.drops.length < MAXD; i++) { const v = (dir || new THREE.Vector3(0, 1, 0)).clone().multiplyScalar(0.6 + 0.6 * Math.random());
    v.x += (Math.random() - 0.5) * 2.2; v.y += Math.random() * 1.8; v.z += (Math.random() - 0.5) * 2.2;
    sys.drops.push({ p: p.clone(), v, age: 0, kind, s: f.size * (sys.ds || 1) * (0.5 + Math.random()), stretch: 0 }); } }
function fluidBurst(root, point, kind = 'blood', n = 30, dir) { const sys = fluidSystem(root); fluidThrow(sys, point, dir, kind, n); return sys; }
function fluidOn(root) {
  if (!root) return 0; let n = 0; const sys = fluidSystem(root); sys.emit = sys.emit || [];
  root.traverse(o => {
    if (!o.isMesh || o.userData.fluid || /^fluid-(drops|puddles)/.test(o.name)) return; const kind = fluidKind(o.name); if (!kind) return;
    const f = FLUIDS[kind], g = o.geometry; g.computeBoundingBox(); const bb = g.boundingBox;
    const src0 = [].concat(o.material)[0] || {}, src = src0.map ? { color: new THREE.Color(f.col) } : src0; if (src.color) sys.inst[kind].D.material.color.copy(src.color), sys.inst[kind].P.material.color.copy(src.color).multiplyScalar(0.8);
    const u = { uT: { value: 0 }, uLo: { value: bb.min.y }, uHi: { value: Math.max(bb.max.y, bb.min.y + 1e-3) }, uSeed: { value: n * 1.37 } };
    const held = /(^|_)fluid-[a-z]+_(blob|coat)/i.test(o.name);
    if (held && !f.rise) { [].concat(o.material).forEach(mm => { if (mm && 'roughness' in mm) { mm.roughness = Math.min(mm.roughness, f.gloss + 0.1); mm.needsUpdate = true; } }); }
    else if (!f.rise) { const m = new THREE.MeshStandardMaterial({ color: src0.map ? new THREE.Color(0xffffff) : src.color ? src.color.clone() : new THREE.Color(f.col), map: src0.map || null, roughness: f.gloss, metalness: 0, transparent: true, opacity: 0.95 });
      m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u);
        sh.vertexShader = 'uniform float uT, uLo, uHi, uSeed;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float hh = 1.0 - clamp((position.y - uLo) / (uHi - uLo), 0.0, 1.0); hh *= hh;
          transformed.x += sin(uT * 2.1 + uSeed) * 0.18 * (uHi - uLo) * hh; transformed.z += cos(uT * 1.7 + uSeed * 1.3) * 0.12 * (uHi - uLo) * hh;
          transformed.y -= (0.5 + 0.5 * sin(uT * 1.3 + uSeed)) * 0.25 * (uHi - uLo) * hh;`); };
      o.material = m; }
    else { o.material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); o.frustumCulled = false; o.castShadow = false; }   // a rising fluid's emitter (a stack's smoke) draws nothing but stays in the draw: its draw steps the fluid, so a hidden one never puffed (L708)
    const tip = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2);
    let mouth = false; for (let q = o.parent; q; q = q.parent) if (/^(jaw|head)$/i.test(q.name)) { mouth = true; break; }
    const ws = o.getWorldScale(new THREE.Vector3()), sw = Math.min((bb.max.x - bb.min.x) * ws.x, (bb.max.z - bb.min.z) * ws.z) * (held ? 0.2 : 1);
    const rh = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).y, ds = Math.max(0.15, Math.min(1, 0.9 * sw / f.size, 0.025 * rh / f.size));
    sys.ds = Math.min(sys.ds || 1, ds); sys.rh = Math.max(sys.rh || 0, rh);
    sys.emit.push({ o, kind, tip, acc: Math.random(), hanging: null, prev: null, mouth, ds }); sys.kinds.add(kind);
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    o.onBeforeRender = () => { const t = ((typeof performance !== 'undefined' ? performance : Date).now() - t0) / 1000; u.uT.value = t; fluidStep(sys, ((typeof performance !== 'undefined' ? performance : Date).now()) / 1000); };
    o.userData.fluid = kind; n++;
  });
  return n;
}
const EYE_HS = (q) => { const v = Math.sin(q * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
const EYE_BLINK = 0.16, EYE_GAP = [2, 6], EYE_ROLL = 58, HEAD_LOOK = [7, 2.5];
function eyePairs(root, eyes) {
  if (!eyes || !eyes.length) return []; root.updateMatrixWorld(true);
  const at = eyes.map(jt => root.worldToLocal(jt.b.getWorldPosition(new THREE.Vector3())));
  let span = 0; for (const a of at) for (const b of at) span = Math.max(span, a.distanceTo(b)); const tol = Math.max(0.15 * span, 0.004);
  const mx = (Math.min(...at.map(a => a.x)) + Math.max(...at.map(a => a.x))) / 2;
  const used = new Set(), pairs = [];
  const cand = []; for (let a = 0; a < eyes.length; a++) for (let b = a + 1; b < eyes.length; b++) { const d = Math.hypot(at[a].x + at[b].x - 2 * mx, at[a].y - at[b].y, at[a].z - at[b].z); if (d < tol && Math.sign(at[a].x - mx) !== Math.sign(at[b].x - mx)) cand.push([d, a, b]); }
  cand.sort((p, q) => p[0] - q[0]); for (const [, a, b] of cand) if (!used.has(a) && !used.has(b)) { used.add(a); used.add(b); pairs.push([a, b]); }
  for (let a = 0; a < eyes.length; a++) if (!used.has(a)) pairs.push([a]);
  pairs.sort((p, q) => at[q[0]].y - at[p[0]].y);
  return pairs.map((p, n) => ({ eyes: p.map(i => eyes[i]), at: p.map(i => at[i]), seed: 3.7 + 7.31 * n, roll: pairs.length > 1 && EYE_HS(n * 5.17 + 0.3) < 0.55 }));
}
const FACE_BONE = /^(lid_(up|low)|brow|cheek|lip_(up|low|corner)|nose|ear)([._]?[LR])?$/i, FACE_LID = /^lid_(up|low)/i, LID_SHUT = [40, 12], LID_PUFF = 0.1;
function lidTurn(L, ax, deg) { if (!deg) return; cturn(L, ax, deg); if (FACE_LID.test(L.b.name) && L.b.userData.shut == null) L.b.scale.setScalar(Math.max(L.b.scale.x, 1 + LID_PUFF * Math.min(1.5, Math.abs(deg) / 30))); }
function lidOf(L) { L.b.updateMatrixWorld(true); const d = new THREE.Vector3(0, 1, 0).applyQuaternion(L.b.getWorldQuaternion(new THREE.Quaternion()));
  if (FACE_LID.test(L.b.name) && Math.abs(d.y) < 0.95) L.ax = new THREE.Vector3(0, 1, 0).cross(d).normalize(); return L; }
function faceRig(bones, j) { const F = {}; for (const [n, b] of Object.entries(bones)) if (FACE_BONE.test(n) && !FACE_LID.test(n)) F[n.replace(/[._]?([LR])$/, '.$1')] = j(b); return F; }
function blinkAt(seed, t) {   // 0 open .. 1 shut: a seeded string of blinks, each 2 to 6 s apart, one in five doubled
  let s = EYE_HS(seed) * EYE_GAP[1], k = 0, c = 0;
  while (s <= t && k < 4000) { const g = EYE_GAP[0] + (EYE_GAP[1] - EYE_GAP[0]) * EYE_HS(seed + k * 1.618); if (t < s + EYE_BLINK) { const u = (t - s) / EYE_BLINK; c = u < 0.4 ? cez(u / 0.4) : 1 - cez((u - 0.4) / 0.6); break; }
    if (EYE_HS(seed + k * 2.39) < 0.2 && t < s + 2.2 * EYE_BLINK && t >= s + 1.2 * EYE_BLINK) { const u = (t - s - 1.2 * EYE_BLINK) / EYE_BLINK; c = u < 0.4 ? cez(u / 0.4) : 1 - cez((u - 0.4) / 0.6); break; }
    s += g; k++; }
  return c;
}
function eyesLive(rig, name, f, t, side) {
  const P = rig.eyePairs || []; if (!P.length) return;
  const hurt = name === 'hurt' ? cez(f / 0.12) * (1 - cez((f - 0.7) / 0.3)) : 0, ko = name === 'ko' ? cez(f / 0.6) : 0, many = P.length > 1;
  const look = name === 'attack' ? 0.35 : 1;   // a striking creature stares at its mark
  for (const pr of P) {
    const sd = pr.seed, k = Math.floor((t + EYE_HS(sd) * 1.1) / 1.1), e = cez((((t + EYE_HS(sd) * 1.1) / 1.1) % 1) / 0.12);
    const off = many ? 0.25 * (EYE_HS(sd + 9) - 0.5) : 0, yawk = (q) => 26 * (EYE_HS(q + off) * 2 - 1) * 0.5, pitk = (q) => 12 * (EYE_HS(q + 0.5 + off) * 2 - 1) * 0.5;
    const yaw = look * (yawk(k - 1) + (yawk(k) - yawk(k - 1)) * e), pit = look * (pitk(k - 1) + (pitk(k) - pitk(k - 1)) * e);
    const rollBack = Math.max(pr.roll && many ? hurt : 0, ko * (pr.roll || !many ? 1 : 0));
    const quiver = rollBack * 3 * Math.sin(2 * Math.PI * 7 * t + sd);
    if (cfg && cfg.buttonEyes) { pr.shut = 0; const hd = rig.body && rig.body.find(b => b.n === 'head');
      if (hd && pr === P[0]) { const mv = CREATURE_MOVES[name], n = mv && mv.loop && mv.rate ? Math.max(1, Math.round(mv.len * mv.rate)) : 0, g = 2 * Math.PI * (n ? (t * mv.rate / n) % 1 : f), w = (1 - ko) * (n ? 0.5 : 1); cturn(hd, _UP, w * HEAD_LOOK[0] * (Math.sin(g) + 0.4 * Math.sin(2 * g))); cturn(hd, side, w * HEAD_LOOK[1] * Math.sin(3 * g)); }
      for (const jt of pr.eyes) { if (!jt.s0) jt.s0 = jt.b.scale.clone(); jt.b.scale.copy(jt.s0); } continue; }
    let shut = blinkAt(sd, t); if (hurt && !(pr.roll && many)) shut = Math.max(shut, 0.85 * hurt); if (ko && !(pr.roll || !many)) shut = Math.max(shut, ko); if (rollBack > 0.5) shut = Math.min(shut, 0.25);
    pr.shut = shut;
    for (const jt of pr.eyes) {
      cturn(jt, _UP, (1 - rollBack) * yaw + quiver); cturn(jt, side, (1 - rollBack) * pit - EYE_ROLL * rollBack);   // rolled up and back: the pupil goes under the brow, the white shows
      if (!jt.s0) jt.s0 = jt.b.scale.clone(); jt.b.scale.copy(jt.s0);
      if (!rig.lids.some(L => !FACE_LID.test(L.b.name)) && !rig.blinkMorph.length) jt.b.scale.y = jt.s0.y * (1 - 0.92 * shut); } }   // a face rig's lids (L621) close over a ball that still shuts
  for (const L of rig.lids) { if (!L.s0) L.s0 = 1; const near = P.reduce((b, pr) => { const d = pr.eyes.reduce((m, jt) => Math.min(m, jt.b.position.distanceTo(L.b.position)), Infinity); return d < b.d ? { d, pr } : b; }, { d: Infinity, pr: P[0] }).pr;
    const sh_ = L.b.userData.shut;
    lidTurn(L, L.ax || side, (/low|bot|under/i.test(L.b.name) ? -(sh_ ?? LID_SHUT[1]) : (sh_ ?? LID_SHUT[0])) * (near.shut || 0)); }
  for (const bm of rig.blinkMorph) { const pr = P.find(p => !bm.side || p.at.some(a => (a.x > 0 ? 'L' : 'R') === bm.side)) || P[0]; bm.o.morphTargetInfluences[bm.i] = pr.shut || 0; }
}
function eyesOn(root) {
  if (!root || root.userData.eyesOn) return root ? root.userData.eyesOn.pairs.length : 0;
  const bones = {}; root.traverse(o => { if (o.isBone && !(o.name in bones)) bones[o.name] = o; });
  root.updateMatrixWorld(true); const pq = new THREE.Quaternion(), ps = new THREE.Vector3();
  const j = (b) => { b.parent.getWorldQuaternion(pq); const inv = pq.clone().invert(); b.parent.getWorldScale(ps); return { b, q0: b.quaternion.clone(), p0: b.position.clone(), inv, ps: ps.clone() }; };
  const eyes = Object.keys(bones).filter(n => /^eyeball|^eye([._-]?([LR]|left|right|\d+))*$/i.test(n)).map(n => j(bones[n]));
  const E = { eyes, eyePairs: eyePairs(root, eyes), lids: Object.keys(bones).filter(n => /^(eye)?lid/i.test(n)).map(n => lidOf(j(bones[n]))), blinkMorph: [] };
  root.traverse(o => { if (o.isMesh && o.morphTargetDictionary) for (const [k, i] of Object.entries(o.morphTargetDictionary)) if (/blink|eye_?clos|eyes?_?shut/i.test(k)) E.blinkMorph.push({ o, i, side: /(^|[_.\s-])(l|left)([_.\s-]|$)/i.test(k) ? 'L' : /(^|[_.\s-])(r|right)([_.\s-]|$)/i.test(k) ? 'R' : '' }); });
  if (!E.eyePairs.length && E.blinkMorph.length) E.eyePairs = [{ eyes: [], at: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0)], seed: 3.7, roll: false }];   // a face that blinks by morph only
  E.pairs = E.eyePairs; root.userData.eyesOn = E; if (!E.pairs.length) return 0;
  const t0 = (typeof performance !== 'undefined' ? performance : Date).now(), side = new THREE.Vector3(1, 0, 0);
  let host = null; root.traverse(o => { if (!host && o.isMesh) host = o; });
  if (host) { const prev = host.onBeforeRender; host.onBeforeRender = function (...a) { if (prev) prev.apply(this, a); eyesTick(root, ((typeof performance !== 'undefined' ? performance : Date).now() - t0) / 1000, side); }; }
  return E.pairs.length;
}
function eyesTick(root, t, side = new THREE.Vector3(1, 0, 0)) {
  const E = root.userData.eyesOn; if (!E || root.userData.creatureRig) return;
  for (const jt of [...E.eyes, ...E.lids]) jt.b.quaternion.copy(jt.q0); for (const L of E.lids) L.b.scale.set(1, 1, 1);
  const mv = root.userData.move || {}; eyesLive(E, mv.name || 'idle', mv.f || 0, t, side);
}
function creatureRig(root) {
  if (root.userData.creatureRig !== undefined) return root.userData.creatureRig;
  boneRest(root, true);   // (L931) made from the bones' rest, never from another rig's pose
  const bones = {}; root.traverse(o => { if (o.isBone && !(o.name in bones)) bones[o.name] = o; });
  const pel = bones.pelvis; if (!pel) return (root.userData.creatureRig = null);
  root.updateMatrixWorld(true);
  const pq = new THREE.Quaternion(), ps = new THREE.Vector3(), W = new THREE.Vector3();
  const j = (b) => { b.parent.getWorldQuaternion(pq); const inv = pq.clone().invert(); b.parent.getWorldScale(ps);
    return { b, q0: b.quaternion.clone(), p0: b.position.clone(), inv, ps: ps.clone() }; };
  const chains = {};
  for (const [n, b] of Object.entries(bones)) { const m = /^(.*?)_(\d+)(?:[._]?([LR]))?$/.exec(n); if (!m) continue;   // three.js drops the "." of "leg1_1.L" (leg1_1L)
    const key = m[1] + (m[3] ? '.' + m[3] : ''); (chains[key] ||= { base: m[1], side: m[3] || '', bones: [] }).bones[+m[2] - 1] = b; }
  if (Object.keys(bones).some(n => /^palm_1\.?[LR]$/.test(n))) for (const sd of ['L', 'R']) for (const [base, ns] of [['arm', ['upperarm', 'forearm', 'hand']], ['leg', ['thigh', 'shin', 'foot']]]) {
    const bs = ns.map(n => bones[n + '.' + sd] || bones[n + sd]); if (bs.some(b => !b) || chains[base + '.' + sd]) continue; chains[base + '.' + sd] = { base, side: sd, bones: bs }; }
  const box = new THREE.Box3(); root.traverse(o => { if (o.isMesh && !/^(limb|shape)_/.test(o.name)) box.expandByObject(o); });
  const H = Math.max(0.1, box.max.y - Math.min(box.min.y, 0));
  const rig = { root, H, bottom: Math.max(0, box.min.y), pelvis: j(pel), body: ['spine', 'spine1', 'spine2', 'chest', 'neck', 'head', 'jaw'].filter(n => bones[n]).map(n => ({ n, ...j(bones[n]) })),
    tail: Object.keys(bones).filter(n => /^tail\d+$/.test(n)).sort().map(n => j(bones[n])), legs: [], mouth: [], live: [] };
  const C = pel.getWorldPosition(new THREE.Vector3());
  const hemPts = []; if (box.min.y < 0.01 * H) { const v_ = new THREE.Vector3(); root.traverse(o => { if (!o.isMesh || /^(limb|shape)_/.test(o.name) || !o.geometry.attributes.position) return; const P_ = o.geometry.attributes.position;
    for (let i = 0; i < P_.count; i++) { v_.fromBufferAttribute(P_, i).applyMatrix4(o.matrixWorld); if (root.worldToLocal(v_.clone()).y < 0.12 * H) hemPts.push(pel.worldToLocal(v_.clone())); } }); }
  const hemKeep = hemPts.length > 1500 ? hemPts.filter((_, i) => i % Math.ceil(hemPts.length / 1500) === 0) : hemPts;   // thinned evenly over the mesh's own order
  for (const [key, c] of Object.entries(chains)) { const bs = c.bones.filter(Boolean); if (!bs.length || HAND_PART.test(c.base)) continue;   // a hand's bones are the hand's (creatureHands)
    const js = bs.map(j), P = bs.map(b => b.getWorldPosition(new THREE.Vector3()));
    let tip = null, far = -1; const mn = ('limb_' + key).replace(/[^a-z0-9_]/gi, '');
    root.traverse(o => { if (!o.isMesh || o.name.replace(/[^a-z0-9_]/gi, '') !== mn) return; const pos = o.geometry.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); const d = v.distanceTo(P[0]); if (d > far) { far = d; tip = v.clone(); } } });
    if (!tip) tip = P[P.length - 1].clone();
    const last = bs[bs.length - 1].worldToLocal(tip.clone());
    const out = tip.clone().sub(C).setY(0); if (out.lengthSq() < 1e-8) out.set(c.side === 'R' ? -1 : 1, 0, 0); out.normalize();
    const L = { key, base: c.base, side: c.side, js, last, out, n: +((/\d+/.exec(c.base) || [1])[0]), axis: (P[1] || tip).clone().sub(P[0]).normalize() };
    if (CREATURE_LEG.test(c.base)) { const low = []; let y0 = Infinity;
      root.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) { let p = o.parent; while (p && !bs.includes(p)) p = p.parent; if (!p) return; const pos = o.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); v.m = o; v.i = i; low.push(v); if (v.y < y0) y0 = v.y; } return; }
        if (!o.isSkinnedMesh || !o.skeleton) return; const ix = bs.map(x => o.skeleton.bones.indexOf(x)); if (ix.every(i => i < 0)) return;
        const pos = o.geometry.attributes.position, si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight; if (!si || !sw) return;
        for (let i = 0; i < pos.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (ix.includes(si.getComponent(i, k))) w += sw.getComponent(i, k);
          if (w < 0.5) continue; const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); v.m = o; v.i = i; low.push(v); if (v.y < y0) y0 = v.y; } });
      const S = low.filter(v => v.y < y0 + 0.03);   // the sole: the leg's lowest skin, followed as the skin itself moves (a heel shared by shin and foot bends with both)
      if (S.length) { const fwd = tip.clone().sub(P[P.length - 2] || P[0]).setY(0); if (fwd.lengthSq() < 1e-8) fwd.set(0, 0, 1); fwd.normalize();
        const cell = new Map(); for (const v of S) { const k = Math.round(v.x / 0.03) + ',' + Math.round(v.z / 0.03), o = cell.get(k); if (!o || v.y < o.y) cell.set(k, v); }
        L.sole = [...cell.values()];
        const R = low.filter(v => v.y < y0 + 0.08); let h = R[0], t = R[0]; for (const v of R) { if (v.dot(fwd) < h.dot(fwd)) h = v; if (v.dot(fwd) > t.dot(fwd)) t = v; }
        const sd = new THREE.Vector3().crossVectors(fwd, _UP).normalize(); let a = R[0], b = R[0]; for (const v of R) { if (v.dot(sd) < a.dot(sd)) a = v; if (v.dot(sd) > b.dot(sd)) b = v; }
        const rim = new Map(); for (const v of R) { if (v.y < y0 + 0.03) continue; const k = Math.round(v.x / 0.06) + ',' + Math.round(v.z / 0.06), o = rim.get(k); if (!o || v.y < o.y) rim.set(k, v); }
        L.sole.push(h, t, a, b, ...rim.values()); L.sole = L.sole.map(v => ({ m: v.m, i: v.i })); }
      if (low.length) { const ft = low.filter(v => v.y < y0 + 0.15), up = low.filter(v => v.y >= y0 + 0.15), pick = (A, n) => A.filter((_, i) => i % Math.max(1, Math.ceil(A.length / n)) === 0);
        L.cloud = [...pick(ft, 600), ...pick(up, 600)].map(v => ({ m: v.m, i: v.i })); }
      if (js.length > 2) { const fb = js[js.length - 1].b, fq = fb.getWorldQuaternion(new THREE.Quaternion()); L.footUp = _UP.clone().applyQuaternion(fq.invert());
        L.ank0 = fb.getWorldPosition(new THREE.Vector3()).y; L.len = P.reduce((s, p, i) => i ? s + p.distanceTo(P[i - 1]) : s, 0) + P[P.length - 1].distanceTo(tip); } }
    if (js.length >= 4) { const Q = P.concat([tip]).map(q => root.worldToLocal(q.clone()));
      L.flex = js.map((_, i) => { if (i === 0 || i >= Q.length - 1) return 1; const m = Q[i - 1].clone().add(Q[i + 1]).multiplyScalar(0.5); const d = Q[i].z - m.z; return d < -0.01 ? -1 : 1; }); }
    const drop = P[0].y - tip.y, reach = Math.hypot(tip.x - P[0].x, tip.z - P[0].z); L.hang = drop > 1.5 * reach;
    (CREATURE_LEG.test(c.base) ? rig.legs : CREATURE_MOUTH.test(c.base) ? rig.mouth : rig.live).push(L); }
  const hips = rig.legs.filter(L => L.hang).map(L => root.worldToLocal(L.js[0].b.getWorldPosition(new THREE.Vector3())).y);
  rig.hip = hips.length ? Math.min(...hips) : rig.bottom;
  rig.upright = rig.legs.length > 0 && rig.legs.length <= 2 && rig.legs.every(L => L.hang);   // (L983) its legs never turn out
  rig.arms = rig.live.some(L => /^arm/i.test(L.base));   // a slam swings the arms, and only every chain when there are none
  rig.wings = rig.live.filter(L => /^wing/i.test(L.base)); rig.live = rig.live.filter(L => !/^wing/i.test(L.base));
  rig.hang = rig.live.filter(L => CREATURE_HANG.test(L.base)); rig.live = rig.live.filter(L => !CREATURE_HANG.test(L.base));
  rig.wheels = rig.live.filter(L => MACHINE_WHEEL.test(L.base)); rig.spin = rig.live.filter(L => MACHINE_SPIN.test(L.base));
  rig.live = rig.live.filter(L => !MACHINE_WHEEL.test(L.base) && !MACHINE_SPIN.test(L.base));
  rig.mech = rig.live.filter(L => MACHINE_MECH.test(L.base)); rig.live = rig.live.filter(L => !MACHINE_MECH.test(L.base));
  rig.controls = rig.live.filter(L => controlKind(L.base)); rig.live = rig.live.filter(L => !controlKind(L.base));
  rig.C = C.clone(); root.worldToLocal(rig.C);
  rig.hands = creatureHands(root, chains, j);
  rig.eyes = Object.keys(bones).filter(n => /^eyeball|^eye([._-]?([LR]|left|right|\d+))*$/i.test(n)).map(n => j(bones[n]));
  rig.eyePairs = eyePairs(root, rig.eyes);
  rig.lids = Object.keys(bones).filter(n => /^(eye)?lid/i.test(n)).map(n => lidOf(j(bones[n])));
  rig.face = faceRig(bones, j);
  rig.blinkMorph = []; root.traverse(o => { if (o.isMesh && o.morphTargetDictionary) for (const [k, i] of Object.entries(o.morphTargetDictionary)) if (/blink|eye_?clos|eyes?_?shut/i.test(k)) rig.blinkMorph.push({ o, i, side: /(^|[_.\s-])(l|left)([_.\s-]|$)/i.test(k) ? 'L' : /(^|[_.\s-])(r|right)([_.\s-]|$)/i.test(k) ? 'R' : '' }); });
  rig.glow = []; root.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m && m.emissiveMap && m.emissiveIntensity > 1.5 && !rig.glow.some(g => g.m === m)) rig.glow.push({ m, e0: m.emissiveIntensity }); });   // export.py --glow (L230)
  rig.rootQ0 = root.getWorldQuaternion(new THREE.Quaternion());   // the root's turn when the rig's rest frames were taken: cturn's world axes are in that frame
  if (!rig.legs.length && hemKeep.length) rig.hem = hemKeep;   // (L848) a body on legs is held by its soles
  return (root.userData.creatureRig = rig);
}
const _cq = new THREE.Quaternion(), _cv = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0);
function cturn(jt, axisWorld, deg) {   // turn a bone about a world axis, on top of what it already has
  if (!deg) return; _cv.copy(axisWorld).applyQuaternion(jt.inv).normalize(); _cq.setFromAxisAngle(_cv, deg * Math.PI / 180); jt.b.quaternion.premultiply(_cq); }
function cmove(jt, offWorld) { jt.b.position.copy(jt.p0).add(_cv.copy(offWorld).applyQuaternion(jt.inv).divide(jt.ps)); }
function legTip(L) { const b = L.js[L.js.length - 1].b; L.js[0].b.updateMatrixWorld(true); return b.localToWorld(L.last.clone()); }
const cez = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const cez2 = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10);   // smootherstep: no jolt where it starts or stops (L835)
function creatureRest(rig) { if (cfg && cfg.throwBone && cfg.throwHide) { const tb = rig.root.getObjectByName(cfg.throwBone); if (tb) { if (!tb.userData.s0) { tb.userData.p0 = tb.position.clone(); tb.userData.q0 = tb.quaternion.clone(); tb.userData.s0 = tb.scale.clone(); } tb.position.copy(tb.userData.p0); tb.quaternion.copy(tb.userData.q0); tb.scale.setScalar(1e-4); } }   /* (L1049) a hidden thrown prop is out of sight at rest too, so a file's rest pose never shows it */
  if (rig.tools) for (const g of Object.values(rig.tools)) { g.scale.setScalar(0); g.position.set(0, 0.5 * rig.H, 0); } for (const jt of [rig.pelvis, ...rig.body, ...rig.tail, ...[...rig.legs, ...rig.mouth, ...rig.live, ...(rig.wings || []), ...(rig.hang || []), ...(rig.wheels || []), ...(rig.spin || []), ...(rig.controls || []), ...(rig.mech || [])].flatMap(L => L.js), ...(rig.hands || []).flatMap(h => h.fingers.flatMap(fi => fi.js)), ...(rig.eyes || []), ...(rig.lids || []), ...Object.values(rig.face || {})]) { jt.b.quaternion.copy(jt.q0); jt.b.position.copy(jt.p0); } for (const L of rig.lids || []) L.b.scale.set(1, 1, 1); }
const ROBOT_TICK = 0.28, ROBOT_MOVE = 0.4;   // seconds a tick lasts; the share of it spent moving
const robotTime = (t) => { const k = Math.floor(t / ROBOT_TICK), fr = t / ROBOT_TICK - k; return (k + cez(Math.min(1, fr / ROBOT_MOVE))) * ROBOT_TICK; };
let WATER_GO = 0;   // 0 still, 1 sliding, 2 sliding fast: the water bed's rings follow it (waterOn)
const GLIDE = { slow: { amp: 11, hz: 0.9, lean: 7, surge: 0.012, lag: 0.75 }, fast: { amp: 17, hz: 1.6, lean: 13, surge: 0.02, lag: 0.75 } },
  GLIDE_LABEL = { slide: { walk: 'Slide', run: 'Slide fast' }, slither: { walk: 'Slither', run: 'Slither fast' } };
function glideWave(rig, gw, t, side) {
  const chain = rig.body.filter(b => /^(coil\d+|spine\d*|chest|neck\d*)$/i.test(b.n)), n = chain.length, w = 2 * Math.PI * gw.hz * t;
  chain.forEach((jt, i) => { const up = n > 1 ? i / (n - 1) : 0, k = 1 - 0.75 * up;   // the low body pushes most, the neck least
    cturn(jt, _UP, gw.amp * k * Math.sin(w + (n - i) * gw.lag));   // the wave starts at the head and runs back
    if (up > 0.4) cturn(jt, side, gw.lean * 0.5 * (up - 0.4) + 0.25 * gw.amp * k * Math.sin(w + (n - i) * gw.lag + 1.2)); });   // the raised body leans into the travel and rises and dips with each push
  const head = rig.body.find(b => b.n === 'head'); if (head) cturn(head, _UP, -0.6 * gw.amp * 0.25 * Math.sin(w + gw.lag));   // the head holds its aim against the wave
  rig.tail.forEach((jt, i) => cturn(jt, _UP, gw.amp * (1 + 0.15 * i) * Math.sin(w - (i + 1) * gw.lag))); }   // and out along the tail, growing to the tip
function creatureMoveLabel(name) {   // the label a viewer shows for a creature clip: a glider slides or slithers, never walks or runs (L511)
  const g = cfg && cfg.glide && GLIDE_LABEL[cfg.glide === true ? 'slither' : cfg.glide];
  return (g && g[name]) || (CREATURE_MOVES[name] || CREATURE_ACTS[name] || {}).label || name; }
function tailSkin(rig) { const tb = new Set(rig.tail.map(jt => jt.b)), out = []; rig.root.updateMatrixWorld(true);
  rig.root.traverse(o => { if (!o.isSkinnedMesh || !o.skeleton) return; const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight; if (!si || !sw) return;
    for (let i = 0; i < si.count; i++) { let bk = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, bk)) bk = k; if (tb.has(o.skeleton.bones[si.getComponent(i, bk)])) out.push({ m: o, i }); } });
  const st = Math.max(1, Math.ceil(out.length / 400)); return out.filter((_, i) => i % st === 0); }
function bellyCloud(root) { const all = []; let y0 = Infinity; root.updateMatrixWorld(true);
  root.traverse(o => { if (!o.isSkinnedMesh || !o.skeleton || /(^|_)(water|fluid)-/i.test(o.name)) return; const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); v.m = o; v.i = i; all.push(v); if (v.y < y0) y0 = v.y; } });
  const cell = new Map(); for (const v of all) { if (v.y > y0 + 0.6) continue; const k = Math.round(v.x / 0.12) + ',' + Math.round(v.z / 0.12), o = cell.get(k); if (!o || v.y < o.y) cell.set(k, v); }
  return [...cell.values()].map(v => ({ m: v.m, i: v.i })); }
const _win = (f, a, b, c, d) => cez((f - a) / (b - a)) * (1 - cez((f - c) / (d - c)));
const _arc = (f, a, b) => { const u = (f - a) / (b - a); return u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u); };
const SIGNATURE = {
  pounce: (f) => { const c = _win(f, 0, 0.22, 0.28, 0.36), air = _arc(f, 0.28, 0.56), go = cez((f - 0.28) / 0.28) * (1 - cez((f - 0.7) / 0.3)), land = _win(f, 0.52, 0.58, 0.64, 0.8);
    return { ground: 1 - Math.min(1, 3 * air), y: -0.06 * c + 0.2 * air - 0.01 * land, z: 0.26 * go, pitch: 8 * c - 14 * air + 9 * land, head: -12 * air + 12 * land, open: _win(f, 0.26, 0.4, 0.5, 0.57), legLift: 22 * air }; },
  charge: (f) => { const b = _win(f, 0, 0.18, 0.24, 0.34), d = _win(f, 0.3, 0.5, 0.6, 0.95), bob = d * Math.sin(Math.PI * 2 * 4 * f) ** 2;
    return { z: -0.06 * b + 0.32 * d, y: 0.015 * bob, pitch: -5 * b + 10 * d, head: -8 * b + 24 * d, roll: 2 * d * Math.sin(Math.PI * 2 * 4 * f), open: 0.3 * d }; },
  rear: (f) => { const up = _win(f, 0, 0.34, 0.44, 0.54), cr = _win(f, 0.5, 0.56, 0.62, 0.85), sh = _win(f, 0.54, 0.58, 0.66, 0.78);
    return { y: 0.02 * up, z: -0.03 * up + 0.1 * cr, pitch: -36 * up + 10 * cr, roll: 3 * sh * Math.sin(80 * f), head: -16 * up + 12 * cr, open: 0.8 * up + 0.4 * cr, arms: [-120 * up - 40 * cr, 20 * up, 30 * up, 0] }; },
  spin: (f) => { const w = _win(f, 0, 0.18, 0.2, 0.28), u = cez((f - 0.25) / 0.45), out = _win(f, 0.2, 0.3, 0.7, 0.85);
    return { ground: 1 - Math.min(1, 3 * _arc(f, 0.25, 0.7)), yaw: -25 * w + 360 * u, y: 0.03 * _arc(f, 0.25, 0.7), z: 0.06 * out, arms: [-20 * out, 78 * out, 10 * out, 0], open: 0.4 * out, tail: 1 + 2 * out }; },
  tailwhip: (f, H, rig) => { const t_ = _win(f, 0, 0.3, 0.55, 0.85), lash = _win(f, 0.3, 0.38, 0.44, 0.56), g = !(rig && rig.legs && rig.legs.length);
    return { yaw: 150 * t_ + 35 * lash, z: 0.05 * t_, pitch: (g ? 0 : 6) * lash, tail: 1 + (g ? 0 : 3) * t_, sting: g ? 0 : 0.6 * lash }; },
  roar: (f) => { const b = _win(f, 0, 0.3, 0.34, 0.44), bl = _win(f, 0.38, 0.46, 0.8, 0.95), tr = bl * Math.sin(Math.PI * 2 * 11 * f);
    return { pitch: -10 * b + 6 * bl, head: -20 * b + 14 * bl, open: Math.max(b, bl), z: 0.05 * bl, roll: 2.2 * tr, arms: [30 * bl, 45 * bl, 20 * bl, 0] }; },
  splat: (f) => { const sq = _win(f, 0, 0.24, 0.28, 0.34), hop = _arc(f, 0.3, 0.6), go = cez((f - 0.3) / 0.3) * (1 - cez((f - 0.75) / 0.25)), fl = _win(f, 0.56, 0.62, 0.68, 0.86);
    return { ground: 1 - Math.min(1, 3 * hop), y: -0.05 * sq + 0.24 * hop - 0.02 * fl, z: 0.24 * go, pitch: 6 * sq - 8 * hop + 26 * fl, open: 0.6 * hop, arms: [-40 * hop, 50 * hop, 0, 0], legLift: 14 * hop }; },
  dive: (f, H, rig) => { if (!(rig.wings && rig.wings.length)) return SIGNATURE.pounce(f);
    const c = _win(f, 0, 0.3, 0.34, 0.44), sw = _win(f, 0.38, 0.55, 0.6, 0.9);
    return { y: 0.18 * c - 0.2 * sw, z: -0.04 * c + 0.34 * sw, pitch: -12 * c + 34 * sw, head: 10 * sw, open: sw, sting: sw }; },
  smash: (f) => { const up = _win(f, 0, 0.36, 0.4, 0.5), dn = _win(f, 0.42, 0.5, 0.6, 0.9), sh = _win(f, 0.48, 0.52, 0.6, 0.72);
    return { pitch: -12 * up + 18 * dn, z: -0.02 * up + 0.07 * dn, y: 0.02 * up - 0.02 * dn, head: -10 * up + 10 * dn, roll: 2 * sh * Math.sin(70 * f), open: 0.7 * up + 0.5 * dn, arms: [-150 * up - 70 * dn, 12 + 8 * up, 35 * up + 10 * dn, 0] }; },
  flurry: (f) => { const a = _win(f, 0.08, 0.18, 0.22, 0.32), b = _win(f, 0.28, 0.38, 0.42, 0.52), c = _win(f, 0.5, 0.64, 0.7, 0.9);
    const arm = (p, q) => [-85 * p - 105 * c + 25 * q, 12 + 10 * c, 25 * (1 - p) * (p + q) + 15 * c, 0];
    return { yaw: 14 * a - 14 * b, pitch: 6 * (a + b) + 14 * c, z: 0.04 * (a + b) + 0.11 * c, head: 4 * (a + b) + 10 * c, open: 0.4 * (a + b) + c, arms: { L: arm(a, b), R: arm(b, a) } }; },
};
function creaturePose(rig, name, t) {
  if (cfg && cfg.robot) t = robotTime(t);
  if (!rig) return; creatureRest(rig); if (rig.low0 === undefined && rig.legs.length) { rig.root.updateMatrixWorld(true); rig.low0 = Math.min(...rig.legs.map(chainLow)); }   // its lowest leg joint standing (L1022)
  const A = actOf(name), m = CREATURE_MOVES[name] || A || CREATURE_MOVES.idle, H = rig.H;
  const fwd = new THREE.Vector3(0, 0, 1), side = new THREE.Vector3(1, 0, 0); let kind = (cfg && cfg.attack) || 'lunge';
  if (name === 'attack2') { name = 'attack'; kind = 'swing'; }
  if (name === 'power') { name = 'attack'; kind = (cfg && cfg.power) || 'roar'; }
  const off = new THREE.Vector3(); let pitch = 0, roll = 0, yaw = 0, headP = 0, open = 0, legLift = 0, legCurl = 0, liveAmp = 1, liveRate = 0.6, slam = 0, sting = 0, maul = null, groundTo = 0;
  const f = m.loop ? (t / m.len) % 1 : Math.min(1, t / m.len), ph = 2 * Math.PI * (m.rate ? t * m.rate : f);
  const gaitOn = name === 'walk' || name === 'run' || !!(A && A.gait), run = name === 'run' || !!(A && A.gait === 'run'), stride = ((A && A.stride) || 1) * (cfg && cfg.stride != null ? +cfg.stride : 1);   // (L860) viewer.json `stride`: a short-legged heavy creature's steps
  if (name === 'idle') { off.y = 0.006 * H * Math.sin(ph); pitch = 1.5 * Math.sin(ph); yaw = 6 * Math.sin(ph / 2); headP = 3 * Math.sin(ph + 1); liveAmp = 0.7; }
  if (gaitOn) { off.y = (run ? 0.03 : 0.012) * H * Math.sin(ph) ** 2; pitch = run ? 6 : 2; roll = (run ? 3 : 2) * Math.sin(ph); liveAmp = run ? 1.6 : 1.2; liveRate = run ? 2.1 : 1.1; }
  const planted = gaitOn && !A && stepOn(rig, name);
  if (planted && run) off.y = STEP.run.bob * H * Math.cos(ph - Math.PI * (STEP.run.duty + 0.5)) ** 2;
  const glide = !!(cfg && cfg.glide) && !(cfg && cfg.machine), gw = glide && gaitOn ? (run ? GLIDE.fast : GLIDE.slow) : null;
  WATER_GO = gw ? (run ? 2 : 1) : 0;
  if (gw) { off.y = 0; roll = 0; pitch = gw.lean * (cfg.glideLean ?? 1) * (0.85 + 0.15 * Math.sin(ph)); off.z = gw.surge * H * Math.sin(ph); }   // `glideLean` (L848): a robed floater stands nearly upright   // THE GLIDE RULE (L511): never a bounce
  if (name === 'attack') { const a = cez(f / 0.35), s = cez((f - 0.35) / 0.15), r = cez((f - 0.6) / 0.4);
    const k = a * (1 - s), strike = s * (1 - r);
    if (kind === 'slam') { slam = a * (1 - s) * -1 + strike * 1; pitch = -6 * a * (1 - s) + 12 * strike; off.z = 0.04 * H * strike; off.y = 0.03 * H * a * (1 - s); open = Math.max(0.7 * k, 0.5 * strike); }   // a slammer roars as it winds up (L215: a mouth that opens is seen to open)
    else if (kind === 'bite') { pitch = -10 * k + 14 * strike; off.z = (-0.05 * k + 0.14 * strike) * H; headP = -8 * k + 10 * strike; open = k; }
    else if (kind === 'maul') { maul = [-20 * k + 10 * strike, 60 * k - 5 * strike, 55 * strike, 85 * strike]; pitch = -10 * k + 16 * strike; off.z = (-0.05 * k + 0.14 * strike) * H; off.y = 0.02 * H * k; headP = -12 * k + 16 * strike; open = k - 0.35 * strike; }
    else if (kind === 'swing') { maul = [SWING.back * k - SWING.fwd * strike, SWING.out * k + 8 * strike, 30 * k + 15 * strike, 0]; pitch = -8 * k + 14 * strike; off.z = (-0.03 * k + 0.08 * strike) * H; headP = 6 * strike; open = 0.6 * strike; }
    else if (kind === 'sting') { sting = a * (1 - s) * 0.35 + strike; pitch = -12 * a * (1 - s) + 6 * strike; off.z = (-0.04 * k + 0.1 * strike) * H; }   // a wasp's sting: the abdomen swung under and forward (L192)
    else if (kind === 'spit') { headP = -18 * a * (1 - s) + 16 * strike; pitch = -6 * a * (1 - s) + 6 * strike; open = Math.max(a * (1 - s) * 0.4, strike); }
    else if (SIGNATURE[kind]) { const o = SIGNATURE[kind](f, H, rig); off.set((o.x || 0) * H, (o.y || 0) * H, (o.z || 0) * H); pitch = o.pitch || 0; roll = o.roll || 0; yaw = o.yaw || 0; headP = o.head || 0; open = o.open || 0; legLift = o.legLift || 0; if (o.arms) maul = o.arms; if (o.sting) sting = o.sting; if (o.tail) liveAmp = o.tail; groundTo = o.ground ?? 1; }
    else { pitch = -10 * k + 14 * strike; off.z = (-0.05 * k + 0.14 * strike) * H; headP = 10 * strike; open = Math.max(0.5 * k, strike); }
    liveAmp = 1.4; }
  if (name === 'hurt') { const a = cez(f / 0.15), r = cez((f - 0.25) / 0.75), k = a * (1 - r); pitch = -14 * k; off.z = -0.06 * H * k; roll = 6 * k * Math.sin(f * 40); headP = -10 * k; liveAmp = 1.8; liveRate = 2.5; open = 0.5 * k; }   // a cry (L231)
  if (name === 'ko') { const a = cez(f / 0.7), four = rig.legs.filter(L => L.hang).length >= 4;
    if (four && rig.hip > 0.3 * H && !(cfg && cfg.ko === 'crouch')) { const b_ = cez((f - 0.15) / 0.6); off.y = -(rig.hip - 0.15 * H) * b_ - 0.1 * rig.hip * a * (1 - b_); roll = -82 * b_; pitch = 3 * a; legLift = 8 * a; legCurl = 18 * a; liveAmp = 1 - 0.9 * a; headP = 10 * a; }
    else { off.y = -(rig.legs.length ? 0.85 : 0.45) * rig.bottom * a; roll = 22 * a; pitch = 8 * a; legLift = 35 * a; legCurl = 40 * a; liveAmp = 1 - 0.85 * a; headP = 18 * a; } }
  let crouch = 0;   // (L834) how far an act lowers the body; with viewer.json `crouch: true` standing legs fold to it
  if (A) { const b = A.body ? A.body(f, t) : {}; crouch = Math.max(0, -(b.y || 0) * H * actSway); off.y += (b.y || 0) * H * actSway; off.z += (b.z || 0) * H * actSway; pitch += b.pitch || 0; roll += b.roll || 0; yaw += b.yaw || 0; headP += b.head || 0; if (!A.gait) liveAmp = 0.4; }
  const machine = !!(cfg && cfg.machine);
  if (cfg && cfg.robot) { roll *= 0.25; yaw *= 0.4; liveAmp *= 0.55; if (name === 'idle') { off.y = 0; pitch *= 0.5; } }
  if (machine) { pitch *= 0.3; roll *= 0.3; yaw *= 0.2; off.y *= 0.3; off.z *= 0.4;
    if (name === 'attack' && kind === 'fire') { const s = cez((f - 0.3) / 0.1) * (1 - cez((f - 0.8) / 0.2)); off.z = -0.012 * H * s * Math.abs(Math.sin(2 * Math.PI * 9 * t)); }   // a gatling shudders as it fires
    if (cfg.mech && rig.wheels && rig.wheels.length && name !== 'ko') { off.set(0, 0, 0); pitch = roll = yaw = 0; }   // a working cart sits on its wheels (L326): it cannot rock, bob or slide without pushing a wheel into the ground or lifting it off; its life is its crew and its drive
    if (name === 'ko') { const KH = cfg.mech && cfg.mech.ko && cfg.mech.ko.hull, a = cez(f / (KH ? 0.5 : 0.6));   // viewer.json mech.ko.hull {drop, roll, pitch}: its wheels gone, the hull settles onto its belly, never below the ground (L326)
      off.y = KH ? -KH.drop * a : -0.12 * H * a; roll = (KH ? KH.roll || 0 : 9) * a; pitch = (KH ? KH.pitch || 0 : 4) * a; } }
  const fly = rig.wings && rig.wings.length;
  if (fly) { const down = name === 'ko' ? cez(f / 0.45) : 0;   // up FLY_HOVER of its height, bobbing; knocked out it drops
    off.y += (FLY_HOVER * H + 0.02 * H * Math.sin(2 * Math.PI * 0.9 * t)) * (1 - down); if (gaitOn) pitch += run ? 14 : 7; }
  cmove(rig.pelvis, off); cturn(rig.pelvis, side, pitch); cturn(rig.pelvis, fwd, roll); cturn(rig.pelvis, _UP, yaw);
  if (rig.hem && rig.hem.length && !fly) { rig.pelvis.b.updateMatrixWorld(true); let lo = Infinity;
    for (const q of rig.hem) { const y = rig.root.worldToLocal(rig.pelvis.b.localToWorld(_cv.copy(q))).y; if (y < lo) lo = y; }
    const need = FLOOR_SOFT * Math.log1p(Math.exp((FLOOR_AT - lo) / FLOOR_SOFT)) * rig.root.scale.y; if (need > 1e-5) { off.y += need; cmove(rig.pelvis, off); } }
  if (fly) for (const L of rig.wings) { const beat = name === 'ko' ? 1 - cez(f / 0.3) : 1, lag = L.n > 1 || /B$/i.test(L.base) ? 0.6 : 0;
    const ax = new THREE.Vector3().crossVectors(_UP, L.out).normalize();   // about the line from the root forward: up and down
    const a = beat * (FLY_FLAP * (run ? 1.15 : 1)) * Math.sin(2 * Math.PI * FLY_HZ * t - lag) - (1 - beat) * 20;
    cturn(L.js[0], ax, -a); }
  for (const L of rig.hang || []) { const amp = HANG_SWING[name] ?? HANG_SWING.idle, w = gaitOn ? ph : 2 * Math.PI * (name === 'hurt' ? 2.2 : 0.8) * t;
    cturn(L.js[0], side, -pitch + amp * Math.sin(w));   // the body's tilt undone, so it hangs plumb
    cturn(L.js[0], fwd, -roll + 0.35 * amp * Math.sin(0.5 * w + L.n));
    for (let i = 1; i < L.js.length; i++) cturn(L.js[i], side, 0.45 * amp * Math.sin(w - 0.9 * i)); }
  for (const g of rig.glow || []) { const flare = name === 'attack' ? 0.5 * Math.sin(Math.PI * Math.min(1, f / 0.6)) : 0, out = name === 'ko' ? 0.7 * cez(f / 0.8) : 0;
    g.m.emissiveIntensity = g.e0 * Math.max(0.15, 0.82 + 0.12 * Math.sin(2 * Math.PI * 0.6 * t) + 0.06 * Math.sin(2 * Math.PI * 3.1 * t + 1.3) + flare - out); }
  const mechOn = !!(cfg && cfg.mech);   // a mechanism (L321): the crew's work turns the wheels and spin parts in mechPose
  if (rig.wheels && rig.wheels.length) { const roll_ = mechOn ? 0 : gaitOn ? MACHINE_ROLL * (run ? 2 : 1) * t : name === 'attack' ? -6 * Math.sin(Math.PI * Math.min(1, f / 0.5)) : 0;
    for (const L of rig.wheels) { cturn(L.js[0], side, roll_);
      if (machine && name === 'ko') { const a = cez((f - 0.1 * (L.n % 3)) / 0.5), KW0 = cfg && cfg.mech && cfg.mech.ko && cfg.mech.ko.wheels, KW = KW0 && KW0.per && KW0.per[L.base] ? { ...KW0, ...KW0.per[L.base] } : KW0;
        if (KW && KW.stay) { }   // `stay` (or per wheel, `per: {wheel1: {...}}`): a machine that stalls keeps its wheels, so no axle goes through the ground (L543)
        else if (KW) {   // viewer.json mech.ko.wheels {drop, tip}: it lies flat on its inner face, its hub cap up, its hub `drop` lower (L325: a wheel that fell inward stood its axle stub through the ground)
          const KH = cfg.mech.ko.hull, ah = KH ? cez(f / 0.5) * KH.drop : 0;   /* the hull's settle is the wheel's too: take it back so the wheel lands where it would */
          const th_ = (KW.tip || 90) * a * Math.PI / 180, dy = KW.r ? KW.r * Math.cos(th_) + KW.h * Math.sin(th_) - KW.drop - KW.h : -KW.drop * a;   /* {r, h}: its radius and half its thickness: it rolls over its rim's edge as it tips, so no point of it goes below the ground on the way down */
          cmove(L.js[0], L.out.clone().multiplyScalar(0.12 * H * a).add(_cv.set(0, dy + ah, 0)).clone()); cturn(L.js[0], fwd, (L.side === 'R' ? -1 : 1) * (KW.tip || 90) * a); }
        else { cmove(L.js[0], L.out.clone().multiplyScalar(0.12 * H * a).add(_cv.set(0, -0.03 * H * a, 0)).clone()); cturn(L.js[0], fwd, (L.side === 'R' ? -1 : 1) * 75 * a); } } } }
  for (const L of mechOn ? [] : rig.spin || []) { const r_ = MACHINE_SPIN_RATE[name] ?? 25, ko_ = machine && name === 'ko' ? cez(f / 0.5) : 0;
    cturn(L.js[0], L.axis, r_ * t * (L.side === 'R' ? -1 : 1));
    if (ko_) cturn(L.js[0], fwd, 40 * ko_); }
  if (gw) glideWave(rig, gw, t, side);
  const head = rig.body.find(b => b.n === 'head'); if (head) cturn(head, side, headP);
  eyesLive(rig, name, f, t, side);
  if (cfg && cfg.jawRest) open = Math.max(open, cfg.jawRest * (0.82 + 0.18 * Math.sin(2 * Math.PI * 0.22 * t)));   // viewer.json `jawRest` (0 to 1): a mouth the art shows open rests open, breathing, teeth bared (Sumpmaw, L346)
  const jaw = rig.body.find(b => b.n === 'jaw'); if (jaw) cturn(jaw, side, ((cfg && cfg.jaw) || 24) * open);   // viewer.json `jaw`: how far it opens, degrees (L231)
  for (const L of rig.mouth) { const sg = L.side === 'R' ? -1 : 1; cturn(L.js[0], _UP, -sg * 22 * open); }
  if (!gw) rig.tail.forEach((jt, i) => { if (sting) cturn(jt, side, -STING_CURL * sting); cturn(jt, _UP, liveAmp * 8 * Math.sin(liveRate * 2 * Math.PI * t - i * 0.8)); cturn(jt, side, liveAmp * 3 * Math.sin(liveRate * 2 * Math.PI * t * 0.7 - i)); });
  if (cfg && cfg.armOut && !(A && A.arm)) for (const L of rig.live.filter(L => /^arm/i.test(L.base))) cturn(L.js[0], fwd, (L.side === 'R' ? -1 : 1) * +cfg.armOut);
  if (A && A.arm) for (const L of rig.live.filter(L => /^arm/i.test(L.base))) { const sg = L.side === 'R' ? -1 : 1, [fw, ou, el, tw, ro] = A.arm(f, t, sg);
    cturn(L.js[0], fwd, sg * (ou + (cfg && cfg.actArmOut ? +cfg.actArmOut : 0))); cturn(L.js[0], side, fw); if (tw) cturn(L.js[0], _UP, -sg * tw); if (L.js[1]) cturn(L.js[1], side, el);
    if (ro && L.js[1]) L.js[1].b.quaternion.multiply(_cq.setFromAxisAngle(_UP, sg * ro * Math.PI / 180)); }
  if (maul) for (const L of rig.live.filter(L => /^arm/i.test(L.base))) { const sg = L.side === 'R' ? -1 : 1, M = Array.isArray(maul) ? maul : (L.side === 'R' ? maul.R : maul.L), [fw, ou, el] = M;   // {L, R}: each arm its own (a flurry, L1022)
    cturn(L.js[0], fwd, sg * (ou + (cfg && cfg.actArmOut ? +cfg.actArmOut : 0)));   /* (L1051) */ cturn(L.js[0], side, fw); cturn(L.js[0], _UP, -sg * (M[3] || 0)); if (L.js[1]) cturn(L.js[1], side, el); }
  if (cfg && cfg.armSwing && gaitOn && !(A && A.arm) && !maul && !fly) for (const L of rig.live.filter(L => /^arm/i.test(L.base))) {
    const lg = rig.legs.find(l => l.side === L.side), pL = ph + (((lg ? lg.n : 0) + (L.side === 'R' ? 1 : 0)) % 2) * Math.PI, c = Math.cos(pL);
    const amp = cfg.armSwing[run ? 1 : 0] || 0, bend = (cfg.armBend || [12, 40])[run ? 1 : 0];
    cturn(L.js[0], side, amp * c); if (L.js[1]) cturn(L.js[1], side, -bend - 0.5 * bend * Math.max(0, -c)); }
  const heldArm = rig.heldArms ||= new Set(rig.live.filter(L => /^arm/i.test(L.base) && (rig.hands || []).some(h => h.held.length && L.js.some(jt => { for (let q = h.palmB; q; q = q.parent) if (q === jt.b) return true; return false; }))));
  for (const L of rig.live) if (!((A && A.arm || maul) && /^arm/i.test(L.base))) L.js.forEach((jt, i) => { const sg = L.side === 'R' ? -1 : 1, w = liveRate * 2 * Math.PI * t - i * 0.9 + L.n * 1.3 + (L.side === 'R' ? 0.7 : 0);
    const ax = new THREE.Vector3().crossVectors(L.out, _UP), hs = heldArm.has(L) ? HELD_SWAY : /^arm/i.test(L.base) && cfg && cfg.armSway != null ? +cfg.armSway : 1;   // `armSway` (L848): a free arm beside a wide robe sways less, or its hand swings into the robe
    cturn(jt, ax, hs * liveAmp * (6 + 2 * i) * Math.sin(w) + (name === 'hurt' && i === 0 && /^arm/i.test(L.base) ? HURT_ARM_OUT : 0) + (name === 'ko' && i === 0 && /^arm/i.test(L.base) && cfg && cfg.koArmOut ? +cfg.koArmOut * cez(f / 0.6) : 0)); cturn(jt, _UP, hs * sg * liveAmp * 4 * Math.sin(w * 0.7));
    if (slam && i === 0 && (!rig.arms || /^arm/i.test(L.base))) { cturn(jt, ax, -40 * slam * (heldArm.has(L) ? SLAM_HELD_IN : slam > 0 && heldArm.size && /^arm/i.test(L.base) ? SLAM_FREE : 1)); if (slam > 0 && heldArm.has(L)) cturn(jt, side, SLAM_HELD * slam); } });
  if (groundTo > 0 && !fly && rig.legs.length) { rig.root.updateMatrixWorld(true); const lo = Math.min(...rig.legs.map(chainLow));
    if (isFinite(lo) && lo > rig.low0 + GROUND_CLEAR) { off.y -= (lo - rig.low0 - GROUND_CLEAR) * groundTo; cmove(rig.pelvis, off); rig.root.updateMatrixWorld(true); } }
  if (planted) { const k = stepSink(rig, name, t) * rig.root.getWorldScale(_sp).y; if (k > 0) { off.y -= k; cmove(rig.pelvis, off); } rig.root.updateMatrixWorld(true); }
  for (const L of rig.legs) { const ax = new THREE.Vector3().crossVectors(L.out, _UP);   // raising the leg turns it about out x up
    if (planted) { const { P, w } = stepTarget(rig, L, name, t);
      if (w > 0) { const g = rig._step.per.get(L), Hp = rig.root.worldToLocal(L.js[0].b.getWorldPosition(new THREE.Vector3())), d = P.distanceTo(Hp), r = STEP.margin * g.tab[0][1]; if (d > r) P.sub(Hp).multiplyScalar(r / d).add(Hp); }   // a lifted foot is never sent past its reach
      stepSolve(rig, L, P); stepFoot(rig, L, w, name);
      const g = rig._step.per.get(L), k = STEP.guard * rig._step.drop, dy = g.low0 + STEP[name].lift * rig._step.drop * stepBump(w) - stepLow(rig, L), up = dy <= 0 ? 0 : dy < 2 * k ? dy * dy / (4 * k) : dy - k;
      if (up > 1e-5 * rig._step.drop) { P.y += up; stepSolve(rig, L, P); stepFoot(rig, L, w, name); }
      continue; }
    let lift = legLift, swing = 0, flatW = null;
    if (fly && name !== 'ko') { lift += 10 + 6 * Math.sin(2 * Math.PI * 0.9 * t + L.n); swing = 4 * Math.sin(2 * Math.PI * 0.7 * t + L.n); }   // flying, the legs hang and drift
    else if (gaitOn) { const p = ph + ((L.n + (L.side === 'R' ? 1 : 0)) % 2) * Math.PI; swing = stride * (run ? 22 : 15) * Math.sin(p); lift += stride * (run ? 28 : 18) * Math.max(0, Math.cos(p)) ** 2;   // squared (L735): a foot lifts and sets down with no corner
      flatW = 1;   // (L845) a stepping foot is let go by its height alone: a foot swung through tips as far as it likes
      if (L.hang) { cturn(L.js[0], side, -stride * (run ? 34 : 24) * Math.sin(p)); const bd = stride * (run ? 70 : 45) * Math.max(0, Math.cos(p)) ** 2;
        if (L.flex) for (let i = 1; i < L.js.length - 1; i++) cturn(L.js[i], side, L.flex[i] * bd); else if (L.js[1]) cturn(L.js[1], side, bd); swing = 0; lift = legLift; } }
    else if (A && A.sit && L.hang) { cturn(L.js[0], side, -85 * A.sit); if (L.flex) for (let i = 1; i < L.js.length - 1; i++) cturn(L.js[i], side, L.flex[i] * 95 * A.sit); else if (L.js[1]) cturn(L.js[1], side, 95 * A.sit); swing = 0; }
    if (cfg && cfg.crouch && crouch > 0 && L.hang && !(A && A.sit) && L.js.length > 1) {
      const P = L.js.map(jt => jt.b.getWorldPosition(new THREE.Vector3())), l1 = P[0].distanceTo(P[1]), l2 = P.length > 2 ? P[1].distanceTo(P[2]) : P[1].distanceTo(legTip(L));
      const th = Math.acos(Math.max(0.3, 1 - crouch / (l1 + l2))) * 180 / Math.PI * Math.min(1, crouch / (0.03 * H));
      cturn(L.js[0], fwd, (L.side === 'R' ? -1 : 1) * 0.3 * th); cturn(L.js[0], side, -th); if (L.flex) for (let i = 1; i < L.js.length - 1; i++) cturn(L.js[i], side, L.flex[i] * 2 * th); else cturn(L.js[1], side, 2 * th);
      if (L.js.length > 2) cturn(L.js[L.js.length - 1], side, -th); }
    if (name === 'idle' && !L.hang) lift += 6 * (Math.max(0, Math.sin(ph * 0.5 + L.n * 1.7) - 0.85) / 0.15) ** 2;
    if (A && A.plant && !L.hang) cturn(L.js[0], side, -pitch * (A.plant === true ? 1 : A.plant));   // `plant`: the body bends over its feet, the legs stay under it (L700)
    cturn(L.js[0], _UP, (L.side === 'R' ? -1 : 1) * swing); cturn(L.js[0], ax, lift);
    for (let i = 1; i < L.js.length; i++) cturn(L.js[i], ax, legCurl * (i === 1 ? 1 : 0.6));
    if (L.hang) footFlat(rig, L, flatW); if (!((cfg && cfg.bodyLift) || (A && A.bodyLift) || rig.upright)) floorHold(L); }   // (L860) with bodyLift the body rises instead
  for (const L of rig.live) floorHold(L);
  if (((cfg && cfg.bodyLift) || (A && A.bodyLift) || rig.upright) && !fly && rig.legs.length) if (!planted) { let lo = Infinity; rig.root.updateMatrixWorld(true);   // (L1063) not under planted feet: they stand at their rest height, and lifting the body off them would float them
    const ys = []; for (const L of rig.legs) { ys.push(chainLow(L)); for (const q of (L.cloud || []).concat(rig.upright ? L.sole || [] : [])) ys.push(q.m.getVertexPosition(q.i, _soleV).applyMatrix4(q.m.matrixWorld).y + 0.0045); }
    lo = Math.min(...ys);
    const s3 = FLOOR_SOFT / 2, at3 = FLOOR_AT + (+cfg.liftClear || 0), need = s3 * Math.log1p(Math.exp((at3 - lo) / s3)); if (need > 1e-5) { off.y += need; cmove(rig.pelvis, off); rig.root.updateMatrixWorld(true); } }
  if (groundTo > 0 && !fly && rig.legs.length && !((cfg && cfg.bodyLift) || (A && A.bodyLift) || rig.upright)) { let lo = Infinity; rig.root.updateMatrixWorld(true);
    for (const L of rig.legs) for (const q of (L.sole || []).concat(L.cloud || [])) { const y = q.m.getVertexPosition(q.i, _soleV).applyMatrix4(q.m.matrixWorld).y; if (y < lo) lo = y; }
    const at5 = FLOOR_AT + (+(cfg && cfg.liftClear) || 0); if (isFinite(lo) && lo < at5) { off.y += at5 - lo; cmove(rig.pelvis, off); rig.root.updateMatrixWorld(true); } }   // `liftClear` (L861): a big body's clearance for the game's blend between frames
  if (cfg && cfg.bodyLift && !fly && glide && !rig.legs.length) { if (!rig.belly) rig.belly = bellyCloud(rig.root); let lo = Infinity; rig.root.updateMatrixWorld(true);
    for (const q of rig.belly) { const y = q.m.getVertexPosition(q.i, _soleV).applyMatrix4(q.m.matrixWorld).y + 0.0045; if (y < lo) lo = y; }
    const s3 = FLOOR_SOFT / 2, at3 = FLOOR_AT + (+cfg.liftClear || 0), need = isFinite(lo) ? s3 * Math.log1p(Math.exp((at3 - lo) / s3)) : 0; if (need > 1e-5) { off.y += need; cmove(rig.pelvis, off); rig.root.updateMatrixWorld(true); } }
  if (cfg && cfg.tailFloor && !fly && rig.tail.length) { if (!rig.tailPts2) rig.tailPts2 = tailSkin(rig);
    const tl = () => { rig.root.updateMatrixWorld(true); let lo = Infinity; for (const q of rig.tailPts2) { const y = q.m.getVertexPosition(q.i, _soleV).applyMatrix4(q.m.matrixWorld).y; if (y < lo) lo = y; } return lo; };
    const at4 = FLOOR_AT + 0.003, jt = rig.tail[0], q4 = jt.b.quaternion.clone(), tryA = (a) => { jt.b.quaternion.copy(q4); cturn(jt, side, a); return tl(); };
    const lo0 = rig.tailPts2.length ? tl() : Infinity, S4 = 0.008, goal = lo0 + S4 * Math.log1p(Math.exp((at4 - lo0) / S4));
    if (rig.tailPts2.length && goal - lo0 > 1e-4) { const sg = tryA(6) >= tryA(-6) ? 1 : -1; let lo4 = 0, hi4 = TAIL_MAX;
      if (tryA(sg * hi4) < goal) lo4 = hi4; else for (let k = 0; k < 14; k++) { const md = (lo4 + hi4) / 2; if (tryA(sg * md) < goal) lo4 = md; else hi4 = md; }
      tryA(sg * hi4); } }
  heldOffLegs(rig, heldArm);   // a prop held at the side kept off the legs (L614)
  if (rig.hands && rig.hands.length) {   // the hands take the shape the move uses (THE HAND RULE, L271)
    const hs = name.startsWith('hand_') ? name.slice(5) : (A ? (A.own && A.own.hand) || CREATURE_ACT_HAND[name] : name === 'attack' ? (['slam', 'swing', 'smash', 'flurry'].includes(kind) ? 'fist' : ['lunge', 'maul', 'pounce'].includes(kind) ? 'claw' : 'loose') : CREATURE_MOVE_HAND[name]) || 'loose';
    const hs2 = cfg && cfg.hand && !name.startsWith('hand_') && !A && (name === 'idle' || name === 'walk' || name === 'hurt' || name === 'ko') ? cfg.hand : hs;
    const breath = name === 'idle' && !(cfg && cfg.robot) ? 4 * Math.sin(ph * 0.5) : 0;
    for (const h of rig.hands) handShape(h, h.held.length ? 'grip' : (A && A.own && A.own.grip && A.own.grip[h.side]) || hs2, h.held.length ? 0 : breath); }   // a hand on its prop never breathes into it (L612)
  creatureTools(rig, name, t);
  throwBonePose(rig, A, t);
}
function throwBonePose(rig, A, t) {
  const nm = cfg && cfg.throwBone; if (!nm) return; const b = rig.root.getObjectByName(nm); if (!b || !b.parent) return;
  const u = b.userData; if (!u.p0) { u.p0 = b.position.clone(); u.q0 = b.quaternion.clone(); u.s0 = b.scale.clone(); }
  b.position.copy(u.p0); b.quaternion.copy(u.q0); b.scale.copy(u.s0);
  const hide = !!cfg.throwHide, S1 = cfg.throwHold || 1, HID = 1e-4;
  const tr = A && A.throws ? A.throws * A.len : null; if (tr === null) { u.rel = null; if (hide) b.scale.setScalar(HID); return; }
  if (t <= tr) { u.rel = null; if (hide) { const g = A.grab != null ? A.grab * A.len : 0; b.scale.setScalar(t < g ? HID : S1 * Math.max(HID, cez((t - g) / 0.08))); } return; }
  const R = rig.root, H = rig.H || 1, dt = t - tr; R.updateMatrixWorld(true);
  if (!u.rel || dt < u.rel.dt) u.rel = { M: R.matrixWorld.clone().invert().multiply(b.matrixWorld), dt };
  const fl = dt - u.rel.dt, life = A.stay != null ? 0.5 + A.stay : 0.5; if (dt > life) { b.scale.setScalar(HID); return; }
  const P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(); u.rel.M.decompose(P, Q, S);
  const v = A.fly || [3.2, 1.2]; P.z += v[0] * H * (A.stay != null ? (1 - Math.exp(-2 * fl)) / 2 : fl);   /* (L1049) a net drags in the air and slows to its place */
  P.y += v[1] * H * fl - (A.stay != null ? 2.8 * H : 4.9) * fl * fl;
  if (A.stay != null) P.x *= 1 - cez(fl / 0.6);   // (L1049) thrown from one hand, the net comes down on the line straight ahead, where the foe stands   // (L1049) its fall in the model's own units (a 1.75 m body falls at 9.8 m/s/s)
  if (A.flat) {   // (L1049) it flies flat, turned as it was built (its rest place on the body), not end over end
    const sk = rig.root.getObjectByProperty('isSkinnedMesh', true), sk2 = sk && sk.skeleton, bi = sk2 ? sk2.bones.indexOf(b) : -1;
    if (bi >= 0) { const Mb = sk.matrixWorld.clone().multiply(sk2.boneInverses[bi].clone().invert()), Qf = new THREE.Quaternion(); R.matrixWorld.clone().invert().multiply(Mb).decompose(new THREE.Vector3(), Qf, new THREE.Vector3()); Q.slerp(Qf, cez(fl / 0.18)); }
  } else Q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 14 * fl));
  if (A.spread) S.setScalar(S1 * (1 + (A.spread - 1) * cez(fl / 0.3)));
  if (A.stay != null && dt > life - 0.15) S.multiplyScalar(Math.max(HID, (life - dt) / 0.15));
  const Mw = R.matrixWorld.clone().multiply(new THREE.Matrix4().compose(P, Q, S)), L = b.parent.matrixWorld.clone().invert().multiply(Mw); L.decompose(b.position, b.quaternion, b.scale);
  if (A.stay != null) {   // (L1049) a net comes down on the floor over the foe and lies there: its lowest point never under the floor
    b.updateMatrixWorld(true); const bx = new THREE.Box3(); b.traverse(o => { if (o.isMesh) bx.expandByObject(o); });
    const fy = R.parent ? R.parent.getWorldPosition(new THREE.Vector3()).y : 0, lo = bx.isEmpty() ? 0 : (fy - bx.min.y) / R.getWorldScale(new THREE.Vector3()).y;   // the floor the figure stands on, in the figure's own units
    if (lo > 0) { P.y += lo; const M2 = R.matrixWorld.clone().multiply(new THREE.Matrix4().compose(P, Q, S)); b.parent.matrixWorld.clone().invert().multiply(M2).decompose(b.position, b.quaternion, b.scale); } }
}
const _soleV = new THREE.Vector3();
const SOLE_SOFT = 0.002;
function chainLow(L) { let y = legTip(L).y; for (const jt of L.js) y = Math.min(y, jt.b.getWorldPosition(_cv).y);
  if (!L.sole) return y; const ys = [y]; for (const q of L.sole) ys.push(q.m.getVertexPosition(q.i, _soleV).applyMatrix4(q.m.matrixWorld).y + 0.0045);
  const lo = Math.min(...ys); let sw = 0, sy = 0; for (const v of ys) { const w = Math.exp(-(v - lo) / SOLE_SOFT); sw += w; sy += w * v; } return sy / sw; }   // (L847) a soft lowest point: the points near the lowest, weighted   // (L845) and the sole under it
const _ffq = new THREE.Quaternion(), _ffp = new THREE.Quaternion(), _ffv = new THREE.Vector3();
const _ss = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * u * (u * (6 * u - 15) + 10); };   // smootherstep: no kink in its turn rate either (gaitcheck reads the second difference)
function footFlat(rig, L, gw) { if (!L.footUp) return; if (rig.upright && L.js.length < 3) return;   // (L983) an upright two-bone leg has no ankle: levelling its 'foot' turned the knee back, which snapped 35 degrees in one frame (the Colossus's walk, gaitcheck 8.2x)
  const fb = L.js[L.js.length - 1].b; rig.root.updateMatrixWorld(true);
  const dy = fb.getWorldPosition(_ffv).y - rig.root.getWorldPosition(new THREE.Vector3()).y - L.ank0;
  const wq = fb.getWorldQuaternion(_ffq), c = L.footUp.clone().applyQuaternion(wq), tilt = Math.acos(Math.min(1, c.y)) * 180 / Math.PI;
  const w = (1 - _ss(0.02, 0.32, dy / L.len)) * (gw ? 1 : 1 - _ss(30, 50, tilt)); if (w <= 0) return;
  const R = new THREE.Quaternion().setFromUnitVectors(c, _UP);
  R.slerp(new THREE.Quaternion(), 1 - w); const pq = fb.parent.getWorldQuaternion(_ffp);
  fb.quaternion.premultiply(pq.clone().invert().multiply(R).multiply(pq)); fb.updateMatrixWorld(true); }
const FLOOR_AT = -0.002, FLOOR_SOFT = 0.012;
const STEP = { walk: { duty: 0.62, reach: 0.3, lift: 0.12, toe: 28, bob: 0.010, dip: 0.06, carry: 1 }, run: { duty: 0.42, reach: 0.46, lift: 0.2, toe: 50, bob: 0.024, dip: 0.1, carry: 1 },
  margin: 0.975, tol: 2e-5, guard: 0.012 };
const _sp = new THREE.Vector3(), _sq = new THREE.Quaternion(), _sr = new THREE.Quaternion();
function stepOn(rig, name) { return (name === 'walk' || name === 'run') && !(cfg && (cfg.plantedGait === false || cfg.glide || cfg.machine || cfg.robot)) && !!stepPrep(rig); }
function stepEff(rig, L) {   // the point a leg steps with: the middle of its sole skin (what stands on the floor; up to 12 of its points), else its ankle or its tip
  L.js[0].b.updateMatrixWorld(true);
  if (L.stepSole === undefined) L.stepSole = L.sole && L.sole.length ? L.sole.filter((_, i, a) => i % Math.max(1, Math.ceil(a.length / 12)) === 0) : null;
  if (L.stepSole) { const c = new THREE.Vector3(); for (const q of L.stepSole) c.add(q.m.getVertexPosition(q.i, _soleV).applyMatrix4(q.m.matrixWorld)); return rig.root.worldToLocal(c.divideScalar(L.stepSole.length)); }
  const n = L.js.length; return rig.root.worldToLocal(n >= 3 ? L.js[n - 1].b.getWorldPosition(new THREE.Vector3()) : legTip(L)); }
function stepSet(rig, L, x) {   // the leg posed by x = [hip forward, fold, hip out] (degrees) from its rest; the effector (ankle, or a two-bone leg's tip) in the root's frame
  const side = new THREE.Vector3(1, 0, 0), fwd = new THREE.Vector3(0, 0, 1), n = L.js.length;
  for (const jt of L.js) jt.b.quaternion.copy(jt.q0);
  if (n >= 4 && L.flex) { for (let i = 1; i < n - 1; i++) cturn(L.js[i], side, L.flex[i] * x[1]); } else cturn(L.js[1], side, x[1]);
  cturn(L.js[0], side, -x[0]); cturn(L.js[0], fwd, (L.side === 'R' ? -1 : 1) * x[2]);
  if (n >= 3 && rig._step) stepLevel(rig, L);   // the foot at its rest pitch, so the sole is measured as it will stand
  return stepEff(rig, L); }
function stepLow(rig, L) {   // the leg's lowest sole point (its effector's height when it has no sole), in the root's frame
  L.js[0].b.updateMatrixWorld(true); if (!L.sole || !L.sole.length) return stepEff(rig, L).y; let lo = Infinity;
  for (const q of L.sole) lo = Math.min(lo, rig.root.worldToLocal(q.m.getVertexPosition(q.i, _soleV).applyMatrix4(q.m.matrixWorld)).y); return lo; }
function stepPrep(rig) {
  if (rig._step !== undefined) return rig._step;
  const legs = rig.legs.filter(L => L.hang && L.js.length >= 3);   // a foot bone to lay flat: a two-bone leg's boot tips with its shin (heel and toe into the floor)
  if (!legs.length || legs.length !== rig.legs.length || (rig.wings && rig.wings.length)) return (rig._step = null);   // a sprawler, a flier: the old gait
  creatureRest(rig); rig.root.updateMatrixWorld(true);
  const per = new Map(), rq = rig.root.getWorldQuaternion(new THREE.Quaternion()).invert(); let drop = 0;
  for (const L of legs) per.set(L, { fq: rq.clone().multiply(L.js[L.js.length - 1].b.getWorldQuaternion(new THREE.Quaternion())) });   // each foot's rest turn in the body's frame
  rig._step = { per };   // (stepSet lays the foot flat from here on, so the reach is measured as the leg will step)
  for (const L of legs) { const g = per.get(L), Hp = rig.root.worldToLocal(L.js[0].b.getWorldPosition(new THREE.Vector3())), A = stepEff(rig, L);
    let bS = 0, R = 0; for (let b = -45; b <= 45; b += 1) { const r = stepSet(rig, L, [0, b, 0]).distanceTo(Hp); if (r > R) { R = r; bS = b; } }
    const sg = bS > 8 ? -1 : 1, tab = [];   // a leg near straight at rest folds the walk's own way (+, L690's flex)
    for (let k = 0; k <= 130; k += 2) tab.push([bS + sg * k, stepSet(rig, L, [0, bS + sg * k, 0]).distanceTo(Hp)]);
    for (const jt of L.js) jt.b.quaternion.copy(jt.q0);
    Object.assign(g, { A, H: Hp, R, d: Hp.y - A.y, lo: Math.min(bS, bS + sg * 130), hi: Math.max(bS, bS + sg * 130), tab }); drop += (Hp.y - A.y) / legs.length;
    g.low0 = stepLow(rig, L); if (L.js.length >= 3) { cturn(L.js[L.js.length - 1], new THREE.Vector3(1, 0, 0), 20); g.curl = stepLow(rig, L) >= g.low0 ? 1 : -1; } for (const jt of L.js) jt.b.quaternion.copy(jt.q0); }
  rig.root.updateMatrixWorld(true);
  const st = (cfg && cfg.stride != null ? +cfg.stride : 1), s = {}; Object.assign(rig._step, { s, drop });
  for (const k of ['walk', 'run']) { let sMax = Infinity; for (const g of per.values()) sMax = Math.min(sMax, Math.sqrt(Math.max(0, (STEP.margin * g.R) ** 2 - (g.d - STEP[k].dip * drop) ** 2)));
    s[k] = Math.max(0.02 * drop, Math.min(STEP[k].reach * drop * st, 0.9 * sMax));
    for (let tries = 0; tries < 10; tries++) { let ok = true;
      for (const [L, g] of per) for (const u of [0, STEP[k].duty, STEP[k].duty + 0.1 * (1 - STEP[k].duty), STEP[k].duty + 0.25 * (1 - STEP[k].duty), 0.999]) {   // both ends of the step on the floor, and the lifted foot leaving
        g.x = null; const { P } = stepPath(g.A, s[k], STEP[k], drop, u); P.y += STEP[k].dip * drop; if (stepSolve(rig, L, P) > 0.004 * drop) ok = false; }
      if (ok) break; s[k] *= 0.85; } }
  for (const [L, g] of per) { g.x = null; for (const jt of L.js) jt.b.quaternion.copy(jt.q0); }
  return rig._step; }
function stepPhase(L, name, t) { const rate = CREATURE_MOVES[name].rate || 1, u = rate * t + ((L.n + (L.side === 'R' ? 1 : 0)) % 2) * 0.5; return ((u % 1) + 1) % 1; }
const stepBump = (w) => w <= 0 || w >= 1 ? 0 : Math.sin(Math.PI * w) ** 2;   // the swing's lift, 0 to 1 to 0, leaving and landing level (sin squared: L735)
function stepPath(A, s, G, drop, u) {   // the step's point at cycle share u from its rest point A (down for the first G.duty), and w, how far through its swing
  const D = G.duty, P = A.clone(); if (u < D) { P.z += s * (1 - 2 * u / D); return { P, w: 0 }; }
  const w = (u - D) / (1 - D), m = -G.carry * 2 * s * (1 - D) / D, w3 = w * w * w, w4 = w3 * w, w5 = w4 * w;
  P.z += (1 - 10 * w3 + 15 * w4 - 6 * w5) * -s + (w - 6 * w3 + 8 * w4 - 3 * w5) * m + (-4 * w3 + 7 * w4 - 3 * w5) * m + (10 * w3 - 15 * w4 + 6 * w5) * s;
  P.y += G.lift * drop * stepBump(w); return { P, w }; }
function stepTarget(rig, L, name, t) {   // where this leg's effector goes at time t, in the root's frame; and w, how far through its swing (0 down)
  const S = rig._step; return stepPath(S.per.get(L).A, S.s[name], STEP[name], S.drop, stepPhase(L, name, t)); }
function stepNewton(rig, L, P, x, iters) {   // damped Newton (Levenberg) on the three turns; returns the miss left
  const g = rig._step.per.get(L), h = 0.25, tol = STEP.tol * rig._step.drop;
  const clamp = () => { x[0] = Math.max(-85, Math.min(85, x[0])); x[1] = Math.max(g.lo, Math.min(g.hi, x[1])); x[2] = Math.max(-20, Math.min(20, x[2])); }; clamp();
  let e = stepSet(rig, L, x).sub(P);
  for (let it = 0; it < iters && e.length() > tol; it++) {
    const J = [0, 1, 2].map(k => { const y = x.slice(); y[k] += (k === 1 && y[1] + h > g.hi) ? -h : h; return stepSet(rig, L, y).sub(P).sub(e).divideScalar(y[k] - x[k]); });
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
    for (let i = 0; i < 3; i++) { b[i] = -J[i].dot(e); for (let j = 0; j < 3; j++) M[i][j] = J[i].dot(J[j]); }
    const lam = 1e-4 * (M[0][0] + M[1][1] + M[2][2]) / 3 + 1e-14; for (let i = 0; i < 3; i++) M[i][i] += lam;
    const det = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
    const d0 = det(M); if (!d0) break; const x0 = x.slice();
    for (let k = 0; k < 3; k++) { const Mk = M.map((r, i) => r.map((w, j) => j === k ? b[i] : w)); x[k] += Math.max(-10, Math.min(10, det(Mk) / d0)); }
    clamp(); const e2 = stepSet(rig, L, x).sub(P); if (e2.length() > e.length()) { for (let k = 0; k < 3; k++) x[k] = 0.5 * (x[k] + x0[k]); e = stepSet(rig, L, x).sub(P); } else e = e2; }
  return e.length(); }
function stepGuess(rig, L, P) {   // a first guess with no history: the fold from the reach asked (looked up), the hip's turns from the angles
  const g = rig._step.per.get(L), x = [0, 0, 0], tb = g.tab; rig.root.updateMatrixWorld(true);
  const Hp = rig.root.worldToLocal(L.js[0].b.getWorldPosition(new THREE.Vector3())), u = P.clone().sub(Hp), d = u.length();
  if (d >= tb[0][1]) x[1] = tb[0][0]; else { let k = 1; while (k < tb.length - 1 && tb[k][1] > d) k++; const [b0, r0] = tb[k - 1], [b1, r1] = tb[k]; x[1] = b0 + (b1 - b0) * (r0 - d) / ((r0 - r1) || 1); }
  const v = stepSet(rig, L, x).sub(Hp); x[0] = (Math.atan2(u.z, -u.y) - Math.atan2(v.z, -v.y)) * 180 / Math.PI;
  const v2 = stepSet(rig, L, x).sub(Hp); x[2] = (L.side === 'R' ? -1 : 1) * (Math.atan2(u.x, -u.y) - Math.atan2(v2.x, -v2.y)) * 180 / Math.PI; return x; }
function stepSolve(rig, L, P) {   // from the last frame's answer (a few steps), else afresh, whichever lands closer
  const g = rig._step.per.get(L), tol = 3 * STEP.tol * rig._step.drop; let x = g.x ? g.x.slice() : null, e = x ? stepNewton(rig, L, P, x, 3) : Infinity;
  if (e > tol) { const y = stepGuess(rig, L, P), e2 = stepNewton(rig, L, P, y, 6); if (e2 < e) { x = y; e = e2; } }
  g.x = x; g.miss = e; stepSet(rig, L, x); return e; }
function stepFoot(rig, L, w, name) {   // curled through the swing (stepSet has laid it flat)
  if (L.js.length < 3 || !(w > 0)) return; cturn(L.js[L.js.length - 1], new THREE.Vector3(1, 0, 0), (rig._step.per.get(L).curl || 1) * STEP[name].toe * stepBump(w)); L.js[L.js.length - 1].b.updateMatrixWorld(true); }
function stepLevel(rig, L) {   // the foot bone back to its rest turn in the body's frame: flat on the floor while down, pointing ahead
  const g = rig._step.per.get(L), fb = L.js[L.js.length - 1].b; L.js[0].b.updateMatrixWorld(true);
  const want = rig.root.getWorldQuaternion(_sq).multiply(g.fq), pq = fb.parent.getWorldQuaternion(_sr);
  fb.quaternion.copy(pq.invert().multiply(want)); fb.updateMatrixWorld(true); }
function stepSink(rig, name, t) {   // how far (root frame) the body must come down so every planted foot is in reach: a soft max over the legs
  rig.root.updateMatrixWorld(true); const S = rig._step; let acc = 0; const k = 0.025 * S.drop;   // wide enough that the body eases down, never a jolt (gaitcheck)
  for (const L of rig.legs) { const g = S.per.get(L), { P } = stepTarget(rig, L, name, t), Hp = rig.root.worldToLocal(L.js[0].b.getWorldPosition(_sp)); P.y = g.A.y;   // every foot as if on the floor where its path is: the body eases down and up as a foot goes back and comes forward, and not at once as it lifts
    const hz = Math.hypot(P.x - Hp.x, P.z - Hp.z), r = STEP.margin * g.R, need = (Hp.y - P.y) - Math.sqrt(Math.max(0, r * r - hz * hz));
    acc += Math.exp(need / k); }
  return Math.max(0, k * Math.log(acc + 1)); }   // softplus of the largest: 0 when all reach with room
function creatureGait(rig, name = 'walk') {
  if (!rig || !(name === 'walk' || name === 'run') || !stepOn(rig, name)) return null;
  const S = rig._step, G = STEP[name], rate = CREATURE_MOVES[name].rate || 1, sc = rig.root.getWorldScale(new THREE.Vector3()).z, cycle = 2 * S.s[name] / G.duty * sc;
  return { name, speed: +(cycle * rate).toFixed(5), heights: +(cycle * rate / rig.H).toFixed(5), cycle: +cycle.toFixed(5), rate, duty: G.duty, height: +rig.H.toFixed(4), planted: true }; }
function soleMid(rig, L) {   // the middle of a leg's sole skin as it is posed (the points the step plants, stepEff), its tip when it has none, in the root's frame: what the check follows
  if (!L.sole || !L.sole.length) return rig.root.worldToLocal(legTip(L)); if (L.stepSole === undefined) stepEff(rig, L); const c = new THREE.Vector3();
  for (const q of L.stepSole) c.add(q.m.getVertexPosition(q.i, _soleV).applyMatrix4(q.m.matrixWorld)); return rig.root.worldToLocal(c.divideScalar(L.stepSole.length)); }
function creatureSlip(rig, name = 'walk', n = 96) {
  const G = creatureGait(rig, name), rate = CREATURE_MOVES[name].rate || 1, T = 1 / rate, P = [], LO = []; let miss = 0;
  creatureRest(rig); rig.root.updateMatrixWorld(true); const low0 = rig.legs.map(L => stepLow(rig, L));
  for (let i = 0; i <= n; i++) { creaturePose(rig, name, T * i / n); rig.root.updateMatrixWorld(true); P.push(rig.legs.map(L => soleMid(rig, L))); LO.push(rig.legs.map(L => stepLow(rig, L)));
    for (const L of rig.legs) { const g = rig._step && rig._step.per && rig._step.per.get(L); if (G && g && g.miss > miss) miss = g.miss; } }
  creatureRest(rig); const sc = rig.root.getWorldScale(new THREE.Vector3()).z, v = G ? G.speed / sc : 0, H = rig.H / sc;
  const legs = rig.legs.map((L, j) => { const down = (i) => LO[i][j] < low0[j] + 0.002 * H;   // on the floor: its lowest sole point within 0.2% of its height of where it stands at rest
    let along = 0, across = 0, worst = 0, run = 0, frames = 0;
    for (let i = 0; i < n; i++) if (down(i) && down(i + 1)) { const dz = P[i + 1][j].z - P[i][j].z + v * T / n, dx = P[i + 1][j].x - P[i][j].x; run += Math.hypot(dz, dx); along += Math.abs(dz); across += Math.abs(dx); frames++; worst = Math.max(worst, run); } else run = 0;
    const under = Math.max(0, low0[j] - Math.min(...LO.map(r => r[j])));   // how far its lowest sole point went below where it stands at rest
    return { leg: L.key, down: +(frames / n).toFixed(2), slip: +(worst / H).toFixed(4), along: +(along / H).toFixed(4), across: +(across / H).toFixed(4), under: +(under / H).toFixed(4) }; });
  return { name, speed: G ? G.speed : null, heights: G ? G.heights : null, slip: Math.max(0, ...legs.map(l => l.slip)), under: Math.max(0, ...legs.map(l => l.under)), miss: +(miss / H).toFixed(4), legs }; }
const GROUND_CLEAR = 0.008;   // (L1030) how far over its standing height a signature move sets a creature down
function floorHold(L) { const y0 = chainLow(L); if (y0 >= FLOOR_AT + 6 * FLOOR_SOFT) return; const need = FLOOR_SOFT * Math.log1p(Math.exp((FLOOR_AT - y0) / FLOOR_SOFT)), ok = () => chainLow(L) - y0 >= need;
  const ax = new THREE.Vector3().crossVectors(L.out, _UP), q0 = L.js[0].b.quaternion.clone(), at = a => { L.js[0].b.quaternion.copy(q0); cturn(L.js[0], ax, a); };
  let lo = 0, hi = 120; at(hi); if (!ok()) return; for (let k = 0; k < 16; k++) { const m = 0.5 * (lo + hi); at(m); if (ok()) hi = m; else lo = m; } at(hi); }
const HELD_OFF_LEGS = { max: 30, gap: 0.006, pts: 400, pct: 0.6 };
function legCaps(rig) {
  const by = new Map(), v = new THREE.Vector3(), ln = new THREE.Line3(), q = new THREE.Vector3(); rig.root.updateMatrixWorld(true);
  for (const L of rig.legs) L.js.forEach((jt, i) => { const a = jt.b.getWorldPosition(new THREE.Vector3()), b = i + 1 < L.js.length ? L.js[i + 1].b.getWorldPosition(new THREE.Vector3()) : legTip(L); by.set(jt.b, { L, i, ln: new THREE.Line3(a, b), d: [] }); });
  rig.root.traverse(m => { if (!m.isSkinnedMesh || !m.geometry.attributes.skinWeight) return; const sw = m.geometry.attributes.skinWeight, si = m.geometry.attributes.skinIndex, n = m.geometry.attributes.position.count, st = Math.max(1, Math.floor(n / 30000));
    for (let k = 0; k < n; k += st) { let bi = 0, bw = 0; for (let c = 0; c < 4; c++) if (sw.getComponent(k, c) > bw) { bw = sw.getComponent(k, c); bi = si.getComponent(k, c); }
      const e = by.get(m.skeleton.bones[bi]); if (!e) continue; m.getVertexPosition(k, v).applyMatrix4(m.matrixWorld); e.ln.closestPointToPoint(v, true, q); e.d.push(v.distanceTo(q)); } });
  const caps = []; for (const e of by.values()) { if (e.d.length < 8) continue; e.d.sort((x, y) => x - y); caps.push({ L: e.L, i: e.i, r: e.d[Math.floor(HELD_OFF_LEGS.pct * (e.d.length - 1))] }); } return caps; }
function propCloud(m) {   // points over a held mesh's faces, in its own frame, and the sphere round them
  const pos = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : pos.count, g = k => new THREE.Vector3().fromBufferAttribute(pos, ix ? ix.getX(k) : k), T = [];
  let area = 0; for (let k = 0; k + 2 < n; k += 3) { const a = g(k), b = g(k + 1), c = g(k + 2), s = new THREE.Triangle(a, b, c).getArea(); area += s; T.push([a, b, c, s]); }
  const A0 = Math.max(1e-12, area / HELD_OFF_LEGS.pts), P = [];
  for (const [a, b, c, s] of T) { const k = Math.min(8, Math.max(1, Math.ceil(Math.sqrt(s / A0)))); for (let i = 0; i <= k; i++) for (let j = 0; i + j <= k; j++) P.push(a.clone().multiplyScalar((k - i - j) / k).addScaledVector(b, i / k).addScaledVector(c, j / k)); }
  const st = Math.ceil(P.length / HELD_OFF_LEGS.pts), out = P.filter((_, i) => i % st === 0), sp = new THREE.Sphere().setFromPoints(out); return { P: out, sp }; }
function propOnLegs(rig, held, caps) {
  const v = new THREE.Vector3(), q = new THREE.Vector3(), c = new THREE.Vector3(), S = caps.map(e => { const a = e.L.js[e.i].b.getWorldPosition(new THREE.Vector3()), b = e.i + 1 < e.L.js.length ? e.L.js[e.i + 1].b.getWorldPosition(new THREE.Vector3()) : legTip(e.L); return { ln: new THREE.Line3(a, b), r: e.r + HELD_OFF_LEGS.gap }; });
  for (const { m, cl } of held) { m.updateWorldMatrix(true, false); const sc = m.matrixWorld.getMaxScaleOnAxis(); c.copy(cl.sp.center).applyMatrix4(m.matrixWorld);
    const near = S.filter(s => { s.ln.closestPointToPoint(c, true, q); return c.distanceTo(q) < cl.sp.radius * sc + s.r; }); if (!near.length) continue;
    for (const p of cl.P) { v.copy(p).applyMatrix4(m.matrixWorld); for (const s of near) { s.ln.closestPointToPoint(v, true, q); if (v.distanceToSquared(q) < s.r * s.r) return true; } } }
  return false; }
function heldOffLegs(rig, heldArm) {
  if (!heldArm.size || !rig.legs.length || !rig.hands) return; const caps = rig.legCaps ||= legCaps(rig); if (!caps.length) return;
  for (const L of heldArm) { const held = []; for (const h of rig.hands) if (h.held.length && L.js.some(jt => { for (let q = h.palmB; q; q = q.parent) if (q === jt.b) return true; return false; }))
      for (const o of h.held) o.traverse(m => { if (m.isMesh) held.push({ m, cl: m.userData.heldCloud ||= propCloud(m) }); });
    if (!held.length || !propOnLegs(rig, held, caps)) continue;
    const jt = L.js[0], q0 = jt.b.quaternion.clone(), ax = new THREE.Vector3().crossVectors(L.out, _UP), at = a => { jt.b.quaternion.copy(q0); cturn(jt, ax, a); return propOnLegs(rig, held, caps); };
    if (at(HELD_OFF_LEGS.max)) continue; let lo = 0, hi = HELD_OFF_LEGS.max; for (let k = 0; k < 6; k++) { const mid = (lo + hi) / 2; if (at(mid)) lo = mid; else hi = mid; } at(hi); } }
const CREW_SCATTER = { hop: 0.35, run: 1.5, dive: 0.5, speed: 1.3 };
let actMirror = 1;   // a crew station's `load.mirror`: the tongs act's turns go the other way, for a gunner on the far side of its furnace (L707)
let actSway = 1;   // how much of an act's body travel (forward, up) is played: a worker holding its control with both hands sways HOLD_AT.sway of it, its hands, not its belly, carry the control (L618)
let machineCfg = {};   // the machine's own viewer.json while its crew are posed under their own
function crewPose(c, name, t) { const prev = cfg; machineCfg = prev || {}; cfg = c.cfg || { attack: 'lunge' }; try { crewPoseIn(c, name, t); } finally { cfg = prev; } }   // the crew's own clips, never the machine's
function crewPoseIn(c, name, t) {
  const r = c.rig || (c.rig = creatureRig(c.root)); if (!r) return; const R = c.root, st = c.station || {};
  R.visible = true; R.position.fromArray(st.at || [0, 0, 0]); R.rotation.set((st.pitch || 0) * Math.PI / 180, (st.face || 0) * Math.PI / 180, 0, 'YXZ'); R.scale.setScalar(1);
  const role = st.role || 'ride', gaitOn = name === 'walk' || name === 'run', run = name === 'run', ph = (c.i || 0) * 0.37;
  const PLANT = PLANTS(role), PD = (machineCfg.mech || {}).drive; if (c.sq) crewSeat(c, r, null); if (PLANT || (PD && PD.kind === 'pedal' && role === PD.role && PD.plate !== undefined)) plantRest(r);   // a worker's feet stay where it stands, flat (L580); a pedaller's flat on its pedals (L617)
  if (role === 'wheel' && r.footV === undefined) r.footV = footSpeed(r);
  if (name === 'ko' && st.exit && t >= (st.exit.t0 || 0)) { creaturePose(r, 'run', 1.8 * (t - (st.exit.t0 || 0)) + ph);   // on its way out: mechPose places it (L323)
    if (PLANT && t - (st.exit.t0 || 0) < (st.exit.wait || 0) + 0.03) plantLegs(r);   // a worker gathers on its planted feet till it leaps: the stride's first foot went through its floor (L580)
    crewTailUp(r, R, st.tail !== undefined ? st.tail : 14);   // scrambling out over treads and walls, its tail is held up off them
    return; }
  if (name === 'ko' && st.exit && !st.inside) { creaturePose(r, 'hurt', t + ph); if (PLANT) plantLegs(r); if (st.tail) crewTailUp(r, R, st.tail); return; }   // braced, its knees bend over planted feet (L580)   // braced at its station till its turn to go; mechPose carries it with the hull
  if ((name === 'ko' || name === 'hurt') && st.inside) { creaturePose(r, 'hurt', t + ph);   // a runner inside the drum is thrown down where it ran; mechPose carries it with the drum (L322)
    const sx = new THREE.Vector3(1, 0, 0).applyQuaternion(R.quaternion); for (const jt of r.tail || []) cturn(jt, sx, 14);   // its tail curls up off the curved tread
    R.position.add(new THREE.Vector3(0, 0.035, 0).applyQuaternion(R.quaternion));   // the hurt crouch reaches below the soles: it lies on the tread, not in it
    return; }   // a runner inside the drum is thrown down where it ran; mechPose carries it with the drum (L322)
  if (name === 'ko') {   // hop off, run away, dive into the grass
    const S = CREW_SCATTER, home = R.position.clone(), d = new THREE.Vector3(home.x, 0, home.z);
    if (d.lengthSq() < 1e-4) d.set(Math.sin(1.7 * (c.i || 0)), 0, Math.cos(1.7 * (c.i || 0))); d.normalize();
    const u = Math.min(1, t / S.hop), land = home.clone().add(d.clone().multiplyScalar(0.25 + 0.05 * ((c.i || 0) % 3))); land.y = 0;
    if (t < S.hop) { R.position.lerpVectors(home, land, u); R.position.y = home.y * (1 - u) + 0.18 * Math.sin(Math.PI * u); creaturePose(r, 'hurt', t); }
    else { const tr = t - S.hop, sp = S.speed * (1 + 0.15 * ((c.i || 0) % 4)); R.position.copy(land).add(d.clone().multiplyScalar(sp * tr)); R.rotation.y = Math.atan2(d.x, d.z);
      creaturePose(r, 'run', tr + ph); const dv = cez((tr - S.run) / S.dive); if (dv > 0) { R.position.y -= 0.15 * dv; R.scale.setScalar(Math.max(0.001, 1 - dv)); if (dv >= 1) R.visible = false; } }
    return; }
  const HF = name !== 'hurt' && (((machineCfg.mech || {}).follow) || []).find(f => stationWorks(st, f) && (f.hold || f.grips)); actSway = HF ? HOLD_AT.sway : 1;
  try {
  if (PD && PD.kind === 'pedal' && role === PD.role) { creaturePose(r, name === 'hurt' ? 'hurt' : 'pedal', t + ph); if (name !== 'hurt') { R.updateMatrixWorld(true); pedalLegs(c, r, PD, driveAngle(PD, name, t)); pedalHands(c, r, PD); } if (PD.seat) crewSeat(c, r, PD.seat); }
  else if (role === 'wheel') { const go = !!CREW_TEMPO[name], tt = (CREW_TEMPO[name] || 1) * t + ph; creaturePose(r, go ? 'run' : name === 'hurt' ? 'hurt' : 'idle', tt);
    if (go) { treadLegs(r, tt); const k = 2 * Math.PI * (CREATURE_MOVES.run.rate || 2.1) * tt;   // a runner leans into it and pumps its arms
      if (r.body[0]) cturn(r.body[0], new THREE.Vector3(1, 0, 0), TREAD.lean);   // lean the chest into the climb; the hips stay put so planted feet stay on the tread
      for (const L of r.live.filter(L => /^arm/i.test(L.base))) cturn(L.js[0], new THREE.Vector3(1, 0, 0), (L.side === 'R' ? 1 : -1) * TREAD.arm * Math.sin(k) - 30); }
    if (st.inside) { const sx = new THREE.Vector3(1, 0, 0).applyQuaternion(R.quaternion); for (const jt of r.tail || []) cturn(jt, sx, 12); } }   // inside a drum the tread curves up behind: the tail is held up off it (L323)
  else if (role === 'steer') creaturePose(r, name === 'hurt' ? 'hurt' : 'steer', (gaitOn ? 1.6 : 1) * t + ph);
  else if (role === 'brake') creaturePose(r, name === 'hurt' ? 'hurt' : CREW_TEMPO[name] ? 'brakeoff' : 'brakeon', t + ph);
  else if (role === 'pump') creaturePose(r, name === 'hurt' ? 'hurt' : 'pump', (name === 'attack' ? 2.6 : gaitOn ? 1 : 0.45) * t + ph);
  else if (role === 'crank' && machineCfg.mech && machineCfg.mech.fling && name === 'attack' && st.load && /^(hold|load|aim)$/.test(flingOf(st, name, t, machineCfg).phase)) { const f = flingFrac(st, t, machineCfg), fa = (f - FLING.wind) / (FLING.trig - FLING.wind);
    const k = cez(fa / 0.19) * (1 - cez((fa - 0.68) / 0.22)); R.rotation.y += k * ((st.load.face || 0) - (st.face || 0)) * Math.PI / 180;   // turned on its feet to the furnace and the cup behind it, then back to the crank
    const MF = [].concat(machineCfg.mech.fling), F = MF[st.arm || 0] || MF[0], o = flingAt(F, 'attack', t + (F.offset || 0)), S = F.shot || {};
    const P = new THREE.Vector3(...(o.shot ? o.shot.at.toArray() : S.from || S.cup || [0, 0, 0]));   // the coal on its way, else the furnace mouth
    R.updateMatrixWorld(true); r.toolAim = { tongs: R.parent ? R.parent.localToWorld(P) : P };
    actMirror = st.load.mirror ? -1 : 1; try { creaturePose(r, 'tongs', fa * CREATURE_ACTS.tongs.len); } finally { actMirror = 1; r.toolAim = null; } }   // the coal rides in the tongs' jaws (mechPose, L707)
  else if (role === 'crank' && cfg && cfg.mech && cfg.mech.fling && (name === 'hurt' || flingOf(st, name, t).phase !== 'wind')) creaturePose(r, name === 'hurt' ? 'hurt' : flingOf(st, name, t).phase === 'load' && CREATURE_ACTS.stoke ? 'stoke' : 'idle', t + ph);   // a fling's gunner winds only while the arm is wound back; it works the furnace and the cup in the load, and stands by between throws (L703)
  else if (role === 'crank') { creaturePose(r, name === 'hurt' ? 'hurt' : 'idle', t + ph); R.updateMatrixWorld(true);
    const q = R.getWorldQuaternion(new THREE.Quaternion()), ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q), w = 2 * Math.PI * (gaitOn ? (run ? 2.2 : 1.3) : name === 'attack' ? 2.6 : 0.35) * t;
    for (const L of r.live.filter(L => /^arm/i.test(L.base))) cturn(L.js[0], ax, -35 + 35 * Math.sin(w)); }
  else creaturePose(r, name === 'attack' || name === 'attack2' || name === 'power' ? name : name === 'hurt' ? 'hurt' : 'idle', t + ph);
  } finally { actSway = 1; }
  if (PLANT) plantLegs(r);   // the act bends its knees, its feet stay on its floor (L580)
  if (HF) holdHandle(c, r, HF, t);   // both hands on the handle (L616)
  if (name !== 'hurt') crewFace(c, r, name, t);   // its face works as it works: snarl, strain, grin, pant (L619)
  if (name === 'hurt') R.position.add(new THREE.Vector3(0, 0.012, 0).applyQuaternion(R.quaternion));   // the hurt crouch reaches below the soles: on its floor, not in it
  if (st.tail) crewTailUp(r, R, st.tail);   // a station hard against a wall holds its tail up off it (L323)
  if (name === 'hurt' && MECH_ACT[role]) R.position.add(new THREE.Vector3(0, 0, -0.015).applyQuaternion(R.quaternion));   // hurt, a worker lets go and staggers back off its control, not into it (L324)
  const mechOwns = machineCfg.mech && (machineCfg.mech.follow || []).some(f => f.role === role);
  if (CONTROL_KIND[String(role).toLowerCase()] && name !== 'hurt' && !mechOwns) crewWork(c, r, name, t);
}
function driveAngle(D, name, t) {   // the crank's angle (degrees, sign included) at time t of a move
  const w = 360 * (D.rate || 1); let th;
  if (name === 'ko') { const tau = 0.45; th = w * CREW_TEMPO.walk * tau * (1 - Math.exp(-t / tau)); } else th = w * (CREW_TEMPO[name] || 0) * t;
  return th * (D.sign || 1); }
function pedalAt(D, side, th) {   // a pedal's centre in the machine's own frame at crank angle th
  const p = (D.pedals || []).find(p => p.side === side); if (!p) return null; const c = new THREE.Vector3(...D.centre);
  return new THREE.Vector3(...p.at).sub(c).applyAxisAngle(new THREE.Vector3(...(D.axis || [1, 0, 0])).normalize(), th * Math.PI / 180).add(c); }
function legReach(r, L, Pw) {   // set a two-joint leg (hip, knee, foot riding the shin) so its tip goes to the world point Pw, in its own side plane
  r.root.updateMatrixWorld(true); const loc = (b) => r.root.worldToLocal(b.getWorldPosition(new THREE.Vector3())), H = loc(L.js[0].b), K = loc(L.js[1].b), T = r.root.worldToLocal(legTip(L)), P = r.root.worldToLocal(Pw.clone());
  const side = new THREE.Vector3(1, 0, 0), a = H.distanceTo(K), b = K.distanceTo(T), phi = (p, q) => Math.atan2(q.y - p.y, q.z - p.z); P.x = H.x;
  const d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, H.distanceTo(P))), al = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
  const sg = Math.sign((K.z - H.z) * (T.y - K.y) - (K.y - H.y) * (T.z - K.z)) || 1, thHK = phi(H, P) - sg * al, Kn = new THREE.Vector3(H.x, H.y + a * Math.sin(thHK), H.z + a * Math.cos(thHK));
  cturn(L.js[0], side.clone().applyQuaternion(r.root.getWorldQuaternion(new THREE.Quaternion())), -(thHK - phi(H, K)) * 180 / Math.PI);
  cturn(L.js[1], side.clone().applyQuaternion(r.root.getWorldQuaternion(new THREE.Quaternion())), -((phi(Kn, P) - thHK) - (phi(K, T) - phi(H, K))) * 180 / Math.PI);
}
function pedalLegs(c, r, D, th) {   // the pedaller's feet on the pedals, round with the crank (L543)
  const par = c.root.parent; if (!par) return; par.updateMatrixWorld(true);
  for (const L of r.legs) { if (L.js.length < 2) continue; for (const jt of L.js) jt.b.quaternion.copy(jt.q0);
    const p = pedalAt(D, L.side || 'L', th); if (!p) continue; const P = pedalAnkle(r, L, D, par.localToWorld(p.clone()), par);
    if (P) { reachLevel(r, L, r.root.worldToLocal(P), r._plant[L.base + (L.side || '')].f); continue; }
    legReach(r, L, par.localToWorld(p.add(new THREE.Vector3(0, D.sole || 0, 0)))); }
}
function pedalAnkle(r, L, D, pw, par) {   // where a flat foot's ankle goes for a pedal centred at world pw: its rest height over the plate's top, the foot's middle over the pedal (L617); null when the drive has no plate
  const g = (r._plant || {})[L.base + (L.side || '')]; if (D.plate === undefined || !g || L.js.length !== 3 || r._sole === undefined) return null;
  const up = new THREE.Vector3(0, D.plate, 0); if (par) up.applyQuaternion(par.getWorldQuaternion(new THREE.Quaternion()));
  r.root.updateMatrixWorld(true); const P = r.root.worldToLocal(pw.clone().add(up)); P.y += g.a.y - r._sole; P.z -= PEDAL_FOOT * g.f.z; return r.root.localToWorld(P); }
const PEDAL_FOOT = 0.4;   // where along the foot (ankle 0, toe tip 1) the pedal sits: under the ball and arch
function pedalHands(c, r, D) {
  const par = c.root.parent; if (!par || !D.bar) return; par.updateMatrixWorld(true);
  for (const A of r.live.filter(L => /^arm/i.test(L.base))) { const g = D.bar.find(b => b.side === (A.side || 'L')); if (g) handTo(r, A, par.localToWorld(new THREE.Vector3(...g.at))); }
  for (const h of r.hands || []) handShape(h, 'grip', 0); }
function holdGrips(f) {   // a holding control's grips, offsets from its handle in the machine's frame at rest: mech.follow[].grips, or `hold` either way along the lever
  if (f.grips) return f.grips.map(g => new THREE.Vector3(...g)); if (!f.hold) return null;
  const d = new THREE.Vector3(...f.handle).sub(new THREE.Vector3(...f.pivot)).normalize(); return [d.clone().multiplyScalar(f.hold), d.clone().multiplyScalar(-f.hold)]; }
function holdPair(c, r, G) {   // each arm with the grip on its own side: arms and grips both ordered along the worker's side axis
  const sx = new THREE.Vector3(1, 0, 0).applyQuaternion(c.root.quaternion), arms = r.live.filter(L => /^arm/i.test(L.base)), par = c.root.parent;
  const sa = arms.map(A => ({ A, k: par.worldToLocal(A.js[0].b.getWorldPosition(new THREE.Vector3())).dot(sx) })).sort((x, y) => x.k - y.k), sg = G.map(g => ({ g, k: g.dot(sx) })).sort((x, y) => x.k - y.k);
  return sa.map((a, i) => ({ A: a.A, g: (sg[Math.round(i * (sg.length - 1) / Math.max(1, sa.length - 1))] || sg[0]).g })); }
function handTo(r, A, T) {   // an arm puts its hand's grip point on T: upper arm and forearm reach the palm there (an arm chain's tip is its elbow: reaching that to the grip threw the hand past it, L618)
  const hd = (r.hands || []).find(x => (x.side || 'L') === (A.side || 'L')), fb = hd && hd.palmB.parent, ub = fb && fb.parent; if (!ub || !ub.isBone) { reachTo(A, T, 12); return; }
  for (let k = 0; k < 4; k++) { r.root.updateMatrixWorld(true); reach([{ b: ub }, { b: fb }], hd.palmB, hd.palmB.getWorldPosition(new THREE.Vector3()).add(T.clone().sub(holdGP(hd)))); } }
function holdFront(c, r, wx) {   // the body's front at rest, arms left out, within wx of its middle: [y, z, ...] in its own frame (L618)
  const arm = new Set(), out = [], v = new THREE.Vector3(); for (const A of r.live.filter(L => /^arm/i.test(L.base))) for (const jt of A.js) arm.add(jt.b); for (const h of r.hands || []) h.palmB.traverse(b => arm.add(b));
  c.root.traverse(o => { if (!o.isSkinnedMesh || !o.geometry.attributes.skinWeight) return; o.skeleton.update(); const sw = o.geometry.attributes.skinWeight, si = o.geometry.attributes.skinIndex, n = o.geometry.attributes.position.count;
    for (let i = 0; i < n; i += 2) { let bi = 0, bw = 0; for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > bw) { bw = sw.getComponent(i, k); bi = si.getComponent(i, k); } if (arm.has(o.skeleton.bones[bi])) continue;
      const p = c.root.worldToLocal(o.localToWorld(o.getVertexPosition(i, v))); if (Math.abs(p.x) <= wx) out.push(p.y, p.z); } });
  return out; }
function holdFrontAct(c, r, wx, role) {   // the body's front over its whole act (eight frames) and at rest: the act bows and bobs the body toward the control (L618)
  const out = holdFront(c, r, wx), A = MECH_ACT[role] && CREATURE_ACTS[MECH_ACT[role][0]], prev = cfg, sh = new THREE.Vector3(); let n = 0; cfg = c.cfg || {};   // posed under its own config, as crewPose poses it
  const hm = new THREE.Vector3(); let nh = 0; const shoulders = () => { for (const L of r.live.filter(L => /^arm/i.test(L.base))) { sh.add(c.root.worldToLocal(L.js[0].b.getWorldPosition(new THREE.Vector3()))); n++; } const h = crewHands(c); if (h) { hm.add(c.root.worldToLocal(h)); nh++; } };
  actSway = HOLD_AT.sway; try { if (A) { for (let k = 0; k < 8; k++) { creaturePose(r, MECH_ACT[role][0], A.len * k / 8); c.root.updateMatrixWorld(true); for (const v of holdFront(c, r, wx)) out.push(v); shoulders(); } creatureRest(r); c.root.updateMatrixWorld(true); } else shoulders(); } finally { cfg = prev; actSway = 1; }
  out.sh = n ? sh.divideScalar(n) : null; out.hands = nh ? hm.divideScalar(nh) : null; return out; }   // and its shoulders' middle over the act: the act bows them toward the control, so the reach is measured from there
function holdGP(h) { return h.palmB.localToWorld(h.W0.clone().lerp(h.K0, 0.6)); }   // where a hand holds: between wrist and knuckles (crewHands)
function holdHandle(c, r, f, t) {
  const par = c.root.parent; if (!par) return; par.updateMatrixWorld(true); const G = holdGrips(f), h = crewHands(c); if (!G || !h) return;
  if ((c.station || {}).holdOff) h.add(new THREE.Vector3(...c.station.holdOff).applyQuaternion(c.root.getWorldQuaternion(new THREE.Quaternion())));   // the act's hand stroke about the fitted grips (L618)
  const P = new THREE.Vector3(...f.pivot), a0 = new THREE.Vector3(...f.handle).sub(P), ax = new THREE.Vector3(...f.axis).normalize(), hl = par.worldToLocal(h.clone());
  let bt = 0; if (f.drive) bt = Math.min(f.max, Math.max(f.min, f.drive.amp * Math.sin(2 * Math.PI * (f.drive.rate || 0.4) * t)));   // a driven wheel goes round as mechPose turns it, the hands with it
  else { let bd = Infinity; for (let th = f.min ?? -30; th <= (f.max ?? 30); th += 0.5) { const d = a0.clone().applyAxisAngle(ax, th * Math.PI / 180).add(P).distanceTo(hl); if (d < bd) { bd = d; bt = th; } } }
  const rot = (v) => v.clone().applyAxisAngle(ax, bt * Math.PI / 180);
  for (const { A, g } of holdPair(c, r, G)) handTo(r, A, par.localToWorld(rot(a0.clone().add(g)).add(P)));
  for (const hh of r.hands || []) handShape(hh, 'grip', 0); }
const CREW_FACES = [
  { name: 'art', jaw: 0, pitch: 0, roll: 0, eye: 1 },             // the art's own face: the rest every face comes back to (the owner 11-17 22:50Z)
  { name: 'snarl', jaw: 0.8, pitch: -5, roll: 0, eye: 1.05, brow: 0.05, browIn: 14, lid: -2, lipUp: 0.07, lipLow: 0.03, corner: [0.02, -0.02], cheek: 0.03, nose: 0.04, ear: 25 },     // teeth bared, chin up, eyes wide
  { name: 'strain', jaw: 0.05, pitch: 6, roll: 0, eye: 0.55, brow: 0.06, browIn: 8, lid: 22, lidLow: 10, lipUp: 0.03, corner: [0.04, 0], cheek: 0.05, nose: 0.02, ear: 15 },    // jaw clenched, head down into the work, eyes screwed up
  { name: 'grin', jaw: 0.3, pitch: -2, roll: 7, eye: 0.8, brow: -0.01, browL: 0.05, lid: 12, lidLow: 10, lipUp: 0.01, corner: [0.07, 0.07], cheek: 0.07, ear: -8 },       // a wicked grin, head cocked, one brow up
  { name: 'pant', jaw: 0.45, pitch: 2, roll: -3, eye: 0.95, pant: 0.2, brow: -0.03, browIn: -8, lid: 6, corner: [0.02, -0.01], sniff: 0.02, ear: 5 }];   // mouth open, panting with the effort
const CREW_FACE_HOLD = [1.3, 2.6], CREW_FACE_EASE = 0.3;
function crewFaceAt(seed, t) {   // the face blend at time t: [from, to, u], a seeded string of faces each held 1.3 to 2.6 s
  let s0 = -EYE_HS(seed) * CREW_FACE_HOLD[1], k = 0; const hold = (k) => CREW_FACE_HOLD[0] + (CREW_FACE_HOLD[1] - CREW_FACE_HOLD[0]) * EYE_HS(seed + 3.1 * k), pick = (k) => crewFacePick(seed, k);
  while (k < 4000 && s0 + hold(k) <= t) { s0 += hold(k); k++; }
  let a = pick(k - 1 < 0 ? 0 : k - 1), b = pick(k); return [CREW_FACES[a], CREW_FACES[b], k === 0 ? 1 : cez((t - s0) / CREW_FACE_EASE)]; }
const crewFacePick = (seed, k) => k % 2 === 0 ? 0 : 1 + Math.floor(EYE_HS(seed + 5.7 * k + 0.4) * (CREW_FACES.length - 1)) % (CREW_FACES.length - 1);
const CREW_SHOUT = { name: 'shout', jaw: 1.9, pitch: -16, roll: 0, eye: 1.1, pant: 0.14, brow: 0.12, browIn: 28, lid: 8, lidLow: 12, lipUp: 0.14, lipLow: 0.1, corner: [0.06, -0.05], cheek: 0.08, nose: 0.08, ear: 40 };
function crewShoutAt(c, name, t) {   // 0..1: how far into the shout this crew member is, at time t of the machine's attack
  const M = machineCfg && machineCfg.mech; if (name !== 'attack' || !M || !M.fling) return 0;
  const st = c.station || {}, f = flingFrac(st.role === 'crank' ? st : { arm: 0 }, t, machineCfg), d = f > 0.5 ? f - 1 : f;   // d: the cycle's fraction from the release (0), before it negative
  return d < 0 ? cez(Math.max(0, (d + 0.1) / 0.07)) : 1 - cez(Math.max(0, (d - 0.14) / 0.16)); }
function faceLerp(A, B, u) { const o = {}; for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) { if (k === 'name') continue; const a = A[k], b = B[k];
  o[k] = Array.isArray(a) || Array.isArray(b) ? [0, 1].map(i => ((a || [])[i] || 0) + (((b || [])[i] || 0) - ((a || [])[i] || 0)) * u) : (a || 0) + ((b || 0) - (a || 0)) * u; } return o; }
function crewFace(c, r, name, t) { const [A, B, u] = crewFaceAt(7.3 + 4.13 * (c.i || 0), t), sh = crewShoutAt(c, name, t);
  if (sh > 0) faceApply(r, faceLerp(A, B, u), CREW_SHOUT, sh, t, (c.cfg && c.cfg.jaw) || 24, false);
  else faceApply(r, A, B, u, t, (c.cfg && c.cfg.jaw) || 24, name === 'attack'); }
function facePose(root, face, u = 1, t = 0) { const r = creatureRig(root); if (!r) return false; creatureRest(r);
  const B = typeof face === 'string' ? [...CREW_FACES, CREW_SHOUT].find(f => f.name === face) : face; if (!B) return false; faceApply(r, CREW_FACES[0], B, u, t, 24, false); root.updateMatrixWorld(true); return true; }
function faceApply(r, A, B, u, t, J, attack) {
  const mix = (k, i) => { const a = i === undefined ? A[k] : (A[k] || [])[i], b = i === undefined ? B[k] : (B[k] || [])[i]; return (a || 0) + ((b || 0) - (a || 0)) * u; };
  const sx = new THREE.Vector3(1, 0, 0).applyQuaternion(r.rootQ0 || r.root.quaternion), fw = new THREE.Vector3(0, 0, 1).applyQuaternion(r.rootQ0 || r.root.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(r.rootQ0 || r.root.quaternion);
  const head = r.body.find(b => b.n === 'head'), jaw = r.body.find(b => b.n === 'jaw');
  if (head) { cturn(head, sx, mix('pitch')); cturn(head, fw, mix('roll')); }
  if (jaw && !attack) cturn(jaw, sx, J * Math.max(0, mix('jaw') + mix('pant') * Math.sin(2 * Math.PI * 2.4 * t)));   // an attack's snarl is its own
  const Fc = r.face || {}, lids = (r.lids || []).filter(L => FACE_LID.test(L.b.name)), rigged = Object.keys(Fc).length > 0 || lids.length > 0;
  const e = rigged ? 1 + 0.4 * (mix('eye') - 1) : mix('eye'); for (const pr of r.eyePairs || []) for (const jt of pr.eyes) { if (!jt.s0) continue; jt.b.scale.y *= e; if (e > 1) jt.b.scale.x *= e; }   // on a face rig the lids do most of the narrowing
  if (!rigged) return;
  const F = r.faceF || (r.faceF = faceSize(r)), mv = (jt, v) => { if (jt) cmove(jt, v.multiplyScalar(F)); };
  for (const sd of ['L', 'R']) { const sg = sd === 'L' ? 1 : -1, br = Fc['brow.' + sd];
    mv(br, up.clone().multiplyScalar(-mix('brow') + mix('brow' + sd))); if (br) cturn(br, fw, sg * mix('browIn'));
    mv(Fc['lip_corner.' + sd], fw.clone().multiplyScalar(-mix('corner', 0)).addScaledVector(up, mix('corner', 1)).addScaledVector(sx, sg * 0.3 * mix('corner', 0)));
    mv(Fc['cheek.' + sd], up.clone().multiplyScalar(mix('cheek')));
    if (Fc['ear.' + sd]) cturn(Fc['ear.' + sd], sx, -mix('ear')); }
  for (const L of lids) lidTurn(L, L.ax || sx, /low/i.test(L.b.name) ? -mix('lidLow') : mix('lid'));
  mv(Fc.lip_up, up.clone().multiplyScalar(mix('lipUp'))); mv(Fc.lip_low, up.clone().multiplyScalar(-mix('lipLow')));
  mv(Fc.nose, up.clone().multiplyScalar(mix('nose') + mix('sniff') * Math.max(0, Math.sin(2 * Math.PI * 6 * t)))); }
function faceSize(r) {   // a face's size: from its eye line down to its upper lip (rig/face.py's bones), else a tenth of its height
  const w = (jt) => jt && jt.b.getWorldPosition(new THREE.Vector3()), E = (r.lids || []).filter(L => FACE_LID.test(L.b.name)).map(L => w(L)), lu = w((r.face || {}).lip_up);
  if (E.length && lu) { const m = E.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(E.length); return Math.max(0.01, m.distanceTo(lu)); }
  return 0.1 * (r.H || 0.5); }
function faceRestOff(root) {
  const r = creatureRig(root); if (!r) return 0; creatureRest(r); for (const jt of r.eyes || []) if (jt.s0) jt.b.scale.copy(jt.s0); root.updateMatrixWorld(true); let worst = 0; const v = new THREE.Vector3(), b = new THREE.Vector3();
  root.traverse(o => { if (!o.isSkinnedMesh) return; const pos = o.geometry.attributes.position; o.skeleton.update();
    for (let i = 0; i < pos.count; i += 7) { b.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); o.getVertexPosition ? o.getVertexPosition(i, v) : o.boneTransform(i, v); v.applyMatrix4(o.matrixWorld); worst = Math.max(worst, v.distanceTo(b)); } });
  return worst; }
function crewTailUp(r, R, deg) { const sx = new THREE.Vector3(1, 0, 0).applyQuaternion(r.rootQ0 || R.quaternion);   /* its own side, in the frame its rest was taken in: right whichever way it faces now */ for (const jt of r.tail || []) cturn(jt, sx, deg); }
const CREW_TEMPO = { walk: 1.2, run: 1.8, attack: 2.2 };   // the runners' pace: walking, running, and the attack's sprint (OVERDRIVE)
const TREAD = { hip: 42, knee: 70, lift: 34, lean: 25, arm: 40 };
function treadLegs(r, t) {
  const ph = 2 * Math.PI * (CREATURE_MOVES.run.rate || 2.1) * t, side = new THREE.Vector3(1, 0, 0);
  for (const L of r.legs) { for (const jt of L.js) jt.b.quaternion.copy(jt.q0);
    const u = ((ph / (2 * Math.PI) + ((L.n + (L.side === 'R' ? 1 : 0)) % 2) * 0.5) % 1 + 1) % 1;
    const s_ = Math.max(0, 2 * (u - 0.5)), f = u < 0.5 ? 1 - 4 * u : -Math.cos(Math.PI * s_ * s_ * (3 - 2 * s_)), up = u < 0.5 ? 0 : Math.sin(Math.PI * s_);
    if (L.js.length > 2) { treadIK(r, L, side, f, up); continue; }   // a leg with a knee: its foot is steered along the belt (L323)
    cturn(L.js[0], side, -TREAD.hip * f);
    if (L.js[1]) cturn(L.js[1], side, TREAD.knee * up);   // a knee folds the lifted foot up
    else cturn(L.js[0], new THREE.Vector3(0, 0, L.side === 'R' ? -1 : 1), TREAD.lift * up); }   // a one-bone leg swings out to clear the tread
}
function treadIK(r, L, side, f, up) {
  r.root.updateMatrixWorld(true); const loc = (b) => r.root.worldToLocal(b.getWorldPosition(new THREE.Vector3())), H = loc(L.js[0].b), K = loc(L.js[1].b), T = r.root.worldToLocal(legTip(L));
  const a = H.distanceTo(K), b = K.distanceTo(T), phi = (p, q) => Math.atan2(q.y - p.y, q.z - p.z);
  if (r._treadY === undefined) r._treadY = {}; const key = L.base + (L.side || ''); if (r._treadY[key] === undefined) r._treadY[key] = { y: T.y, s: 0.75 * (a + b) * Math.sin(TREAD.hip * Math.PI / 180), z: T.z - H.z };
  const g = r._treadY[key], P = new THREE.Vector3(H.x, g.y + up * 0.45 * (a + b) * Math.sin(TREAD.knee * Math.PI / 360) + (r.treadR ? (g.s * f) ** 2 / (2 * r.treadR) : 0), H.z + g.z + g.s * f);   // inside a drum the tread curves up fore and aft: the planted foot follows it (L323)
  const d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, H.distanceTo(P))), al = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
  const sg = Math.sign((K.z - H.z) * (T.y - K.y) - (K.y - H.y) * (T.z - K.z)) || 1;   // the knee bends the way it bends at rest
  const thHK = phi(H, P) - sg * al, Kn = new THREE.Vector3(H.x, H.y + a * Math.sin(thHK), H.z + a * Math.cos(thHK));
  cturn(L.js[0], side, -(thHK - phi(H, K)) * 180 / Math.PI);
  cturn(L.js[1], side, -((phi(Kn, P) - thHK) - (phi(K, T) - phi(H, K))) * 180 / Math.PI);
}
const PLANTS = (role) => role === 'steer' || role === 'brake' || role === 'pump';   // the station acts whose feet are planted
function footToe(r, L) {   // a foot's toe, in its foot bone's frame: the limb's tip, or on a skinned body (no tip mesh: the tip was the ankle itself, so a foot had no pitch to keep) the foot's skin point furthest forward (L617)
  if (L.toe) return L.toe; const fb = L.js[L.js.length - 1].b, A = fb.getWorldPosition(new THREE.Vector3()), T = legTip(L);
  if (T.distanceTo(A) > 1e-4) return (L.toe = L.last.clone());
  const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(r.root.getWorldQuaternion(new THREE.Quaternion())), v = new THREE.Vector3(); let best = null, bd = -Infinity;
  r.root.traverse(m => { if (!m.isSkinnedMesh || !m.geometry.attributes.skinWeight) return; const sw = m.geometry.attributes.skinWeight, si = m.geometry.attributes.skinIndex, n = m.geometry.attributes.position.count;
    for (let k = 0; k < n; k++) { let bi = 0, bw = 0; for (let c = 0; c < 4; c++) if (sw.getComponent(k, c) > bw) { bw = sw.getComponent(k, c); bi = si.getComponent(k, c); }
      if (m.skeleton.bones[bi] !== fb) continue; m.getVertexPosition(k, v).applyMatrix4(m.matrixWorld); const d = v.clone().sub(A).dot(fw); if (d > bd) { bd = d; best = v.clone(); } } });
  if (best) best.y = Math.min(best.y, A.y); return (L.toe = best ? fb.worldToLocal(best) : L.last.clone()); }   // the toe at the sole's height or the ankle's, whichever is lower: the foot points forward and down as it stands
function footTip(r, L) { L.js[0].b.updateMatrixWorld(true); return L.js[L.js.length - 1].b.localToWorld(footToe(r, L).clone()); }
function plantRest(r) {   // where each foot stands at rest, taken once: its ankle, and the way its foot points
  if (r._plant) return; creatureRest(r); r.root.updateMatrixWorld(true); r._plant = {};
  for (const L of r.legs || []) if (L.js.length === 3) { const A = r.root.worldToLocal(L.js[2].b.getWorldPosition(new THREE.Vector3())), T = r.root.worldToLocal(footTip(r, L));
    r._plant[L.base + (L.side || '')] = { a: A, f: T.clone().sub(A) }; }
  let lo = Infinity; const v_ = new THREE.Vector3(); r.root.traverse(o => { if (!o.isSkinnedMesh) return; o.skeleton.update(); const n = o.geometry.attributes.position.count;   // the skin's lowest point at rest: what the feet stand on (L617)
    for (let i = 0; i < n; i += 3) lo = Math.min(lo, r.root.worldToLocal(o.localToWorld(o.getVertexPosition(i, v_))).y); }); if (isFinite(lo)) r._sole = lo; }
function reachLevel(r, L, P, F0) {   // hip and knee bend so the ankle goes to P (the rig's own frame, in its side plane), and the foot keeps its rest pitch: flat on what it stands on, never toes in and heel hanging (L580)
  const sx = new THREE.Vector3(1, 0, 0).applyQuaternion(r.rootQ0 || r.root.quaternion);   // cturn's axes are in the frame the rig's rest was taken in (crewTailUp): its side there, whichever way it faces now
  for (const jt of L.js) jt.b.quaternion.copy(jt.q0); r.root.updateMatrixWorld(true);
  const loc = (b) => r.root.worldToLocal(b.getWorldPosition(new THREE.Vector3())), H = loc(L.js[0].b), K = loc(L.js[1].b), A = loc(L.js[2].b); P = new THREE.Vector3(H.x, P.y, P.z);
  const a = H.distanceTo(K), b = K.distanceTo(A), phi = (p, q) => Math.atan2(q.y - p.y, q.z - p.z);
  const d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, H.distanceTo(P))), al = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
  const sg = Math.sign((K.z - H.z) * (A.y - K.y) - (K.y - H.y) * (A.z - K.z)) || 1, thHK = phi(H, P) - sg * al, Kn = new THREE.Vector3(H.x, H.y + a * Math.sin(thHK), H.z + a * Math.cos(thHK));
  const t0 = -(thHK - phi(H, K)) * 180 / Math.PI, t1 = -((phi(Kn, P) - thHK) - (phi(K, A) - phi(H, K))) * 180 / Math.PI;
  cturn(L.js[0], sx, t0); cturn(L.js[1], sx, t1); r.root.updateMatrixWorld(true);
  const F = r.root.worldToLocal(footTip(r, L)).sub(loc(L.js[2].b)); cturn(L.js[2], sx, (Math.atan2(F.y, F.z) - Math.atan2(F0.y, F0.z)) * 180 / Math.PI); }   // the foot turned back to point as it did at rest, whatever the hips and body did (a pitched body pitched it, L580)
function plantLegs(r) {   // each three-joint leg back to its rest ankle, its foot flat
  for (const L of r.legs || []) { const g = (r._plant || {})[L.base + (L.side || '')]; if (g) reachLevel(r, L, g.a, g.f); } }
function footSpeed(r) {   // metres a second the feet of a runner on a tread push back while planted, at pace 1
  const legs = r.legs || []; if (!legs.length) return 0; const T = 1 / (CREATURE_MOVES.run.rate || 2.1), n = 48, P = [];
  for (let i = 0; i <= n; i++) { creaturePose(r, 'run', T * i / n); treadLegs(r, T * i / n); r.root.updateMatrixWorld(true); P.push(legs.map(L => r.root.worldToLocal(legTip(L)))); }
  creatureRest(r); let s = 0, m = 0; r.footLow = Math.min(...P.flat().map(p => p.y));   // the stride's lowest foot: the tread is there (L322)
  legs.forEach((_, j) => { const ys = P.map(p => p[j].y), lo = Math.min(...ys), hi = Math.max(...ys);
    for (let i = 0; i < n; i++) if (P[i][j].y < lo + 0.12 * (hi - lo) + 1e-4) { s += -(P[i + 1][j].z - P[i][j].z) / (T / n); m++; } });
  return m ? Math.max(0, s / m) : 0;
}
function crewHands(c) {   // where the crew member's hands hold: between wrist and knuckles of each hand, or its arms' tips
  const r = c.rig || (c.rig = creatureRig(c.root)); if (!r) return null; c.root.updateMatrixWorld(true);
  const pts = r.hands && r.hands.length ? r.hands.map(h => h.palmB.localToWorld(h.W0.clone().lerp(h.K0, 0.6))) : r.live.filter(L => /^arm/i.test(L.base)).map(legTip);
  return pts.length ? pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length) : null;
}
const MECH_GRIP = 0.035, MECH_SLIP = 0.15, MECH_HOLD = 0.08;   // metres from hands to handle; share of the tread's speed a planted foot may slip (L321); the most a worker's arms reach to close on its grip (L543)
const MECH_ACT = { steer: ['steer', 0], brake: ['brakeon', 0], pump: ['pump', 0] };
const followBase = (s) => String(s || '').replace(/[^a-z0-9_]/gi, '').toLowerCase().replace(/_\d+[lr]?$/, '');
function stationWorks(st, f) { st = st || {}; return st.control ? followBase(f.bone) === followBase(st.control) : String(f.role || '').toLowerCase() === String(st.role || 'ride').toLowerCase(); }
const HOLD_AT = { reach: 0.8, most: 1, low: 0.45, clear: 0.02, sway: 0.3, grip: 0.075 };
function crewFit(c, mech, machineRoot) {   // stand a crew member on its station's floor, and move a worker so its hands meet its handle (L321)
  const st = c.station || {}; if (st.fitted) return null; const prev = cfg; cfg = c.cfg || {}; let sum = new THREE.Vector3(), n = 0, sole = 0;
  const f = (mech.follow || []).find(f => stationWorks(st, f));
  try { const r = c.rig || (c.rig = creatureRig(c.root));
    c.root.position.fromArray(st.at || [0, 0, 0]); c.root.rotation.set((st.pitch || 0) * Math.PI / 180, (st.face || 0) * Math.PI / 180, 0, 'YXZ');
    creatureRest(r); c.root.updateMatrixWorld(true); sole = Math.min(...(r.legs.length ? r.legs : [{}]).map(L => L.js ? c.root.worldToLocal(legTip(L)).y : 0));
    let skin = Infinity; const v_ = new THREE.Vector3(); c.root.traverse(o => { if (!o.isSkinnedMesh) return; o.skeleton.update(); const n = o.geometry.attributes.position.count;
      for (let i = 0; i < n; i += 3) skin = Math.min(skin, c.root.worldToLocal(o.localToWorld(o.getVertexPosition(i, v_))).y); });
    const tipToSole = isFinite(skin) && r.legs.length ? Math.max(0, sole - skin) : 0; if (isFinite(skin)) sole = Math.min(sole, skin);
    if (st.role === ((mech.drive || {}).role || 'wheel') && st.inside && mech.drive) r.treadR = mech.drive.inner || mech.drive.r;
    if (st.role === ((mech.drive || {}).role || 'wheel') && mech.drive.kind !== 'pedal' && r.legs.length) { if (r.footV === undefined) r.footV = footSpeed(r); sole = Math.min(sole, r.footLow - tipToSole) - 0.001; }   // 1 mm over the lowest of 48 stride samples: the stride between them dips a hair lower   // a runner's feet reach lowest mid-stride, not at rest
    if (f && MECH_ACT[st.role] && !PLANTS(st.role)) { const A0 = CREATURE_ACTS[MECH_ACT[st.role][0]];   // a worker's lowest skin over its whole act (a planted worker's feet stay at rest, L580): a bending knee must not take a foot through the floor (L323)
      for (let k = 0; k < 8; k++) { creaturePose(r, MECH_ACT[st.role][0], A0.len * k / 8); c.root.updateMatrixWorld(true); c.root.traverse(o => { if (!o.isSkinnedMesh) return; o.skeleton.update(); const n = o.geometry.attributes.position.count;
        for (let i = 0; i < n; i += 3) sole = Math.min(sole, c.root.worldToLocal(o.localToWorld(o.getVertexPosition(i, v_))).y); }); }
      creatureRest(r); c.root.updateMatrixWorld(true); }
    if (mech.drive && mech.drive.kind === 'pedal' && st.role === mech.drive.role) { creatureRest(r); st.fitted = true; return { role: st.role, seat: true }; }   // a pedaller sits where its station puts it: its feet ride the pedals (L543)
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.root.quaternion); st.at = (st.at || [0, 0, 0]).map((v, i) => v - sole * up.getComponent(i)); c.root.position.fromArray(st.at);
    if (!f || !MECH_ACT[st.role]) { st.fitted = true; return { role: st.role, sole: +sole.toFixed(3) }; }
    const A = CREATURE_ACTS[MECH_ACT[st.role][0]];
    for (let k = 0; k < 8; k++) { creaturePose(r, MECH_ACT[st.role][0], A.len * k / 8); const h = crewHands(c); if (h) { sum.add(machineRoot.worldToLocal(h)); n++; } }
    creatureRest(r); } finally { cfg = prev; }
  const G = f && holdGrips(f); if (G) { const r = c.rig; c.root.position.fromArray(st.at); c.root.updateMatrixWorld(true); creatureRest(r); c.root.updateMatrixWorld(true);   // a holding worker: each shoulder HOLD_AT.reach of its arm's reach from its grip (L618)
    const pairs = holdPair(c, r, G), sx = new THREE.Vector3(1, 0, 0).applyQuaternion(c.root.quaternion), S = new THREE.Vector3(), Gm = new THREE.Vector3(); let R = 0, lat = 0;
    for (const { A, g } of pairs) { const Q = A.js.map(jt => jt.b.getWorldPosition(new THREE.Vector3())), hd = (r.hands || []).find(x => (x.side || 'L') === (A.side || 'L')); Q.push(hd ? holdGP(hd) : legTip(A));
      const s0 = machineRoot.worldToLocal(Q[0].clone()); S.add(s0); Gm.add(g); for (let i = 1; i < Q.length; i++) R += Q[i].distanceTo(Q[i - 1]) / pairs.length; }
    if (pairs.length) { S.divideScalar(pairs.length); Gm.divideScalar(pairs.length);
      for (const { A, g } of pairs) lat += Math.abs((g.clone().sub(Gm)).dot(sx) - (machineRoot.worldToLocal(A.js[0].b.getWorldPosition(new THREE.Vector3())).sub(S)).dot(sx)) / pairs.length;
      const want = new THREE.Vector3(...f.handle).add(Gm), span = f.span || [0.03, 0.03], wx = Math.max(...G.map(g => Math.abs(g.dot(sx)))) + 0.03;
      const rr = Math.sqrt(Math.max(0, (HOLD_AT.reach * R) ** 2 - lat * lat)), fr = holdFrontAct(c, r, wx, st.role), Sl = fr.sh || c.root.worldToLocal(machineRoot.localToWorld(S.clone())), front = (lo, hi) => { let m = -Infinity; for (let i = 0; i < fr.length; i += 2) if (fr[i] >= lo && fr[i] <= hi && fr[i + 1] > m) m = fr[i + 1]; return m; };
      const rl = Math.sqrt(Math.max(0, (HOLD_AT.most * R) ** 2 - lat * lat));   // the furthest the arms stretch to keep the control off the body
      let best = null; for (let dy = -0.95 * rl; dy <= 0.25 * rr; dy += 0.005) { const d0 = Math.sqrt(Math.max(0, rr * rr - dy * dy)), d1 = Math.sqrt(Math.max(0, rl * rl - dy * dy)), need = front(Sl.y + dy - span[0], Sl.y + dy + span[1]) + HOLD_AT.clear - Sl.z;
        const dh = need <= d0 ? d0 : Math.min(need, d1), miss = Math.max(0, need - d1), cost = 100 * miss + Math.abs(dy + HOLD_AT.low * rr) + 2 * (dh - d0);
        if (!best || cost < best.cost) best = { dy, dh, miss, cost }; }   // the grips' height: nearest HOLD_AT.low under the shoulders where the control, from `span[0]` under its grips to `span[1]` over them, clears the body's front by HOLD_AT.clear within the arms' reach (L618)
      const Tl = new THREE.Vector3(Sl.x, Sl.y + best.dy, Sl.z + best.dh), Tm = machineRoot.worldToLocal(c.root.localToWorld(Tl.clone())), d = want.clone().sub(Tm);
      st.at = [st.at[0] + d.x, st.at[1], st.at[2] + d.z]; st.fitted = true; if (fr.hands) st.holdOff = Tl.clone().sub(fr.hands).toArray();   // the act's hands, carried this far (its own frame) onto the grips: the control goes where the act moves them, about where the fit put it
      return { role: st.role, sole: +sole.toFixed(3), moved: [+d.x.toFixed(3), +d.z.toFixed(3)], height: +d.y.toFixed(3), clear: +best.miss.toFixed(3), lat: +lat.toFixed(3), arm: +R.toFixed(3) }; } }   // height: the grips over where they belong: the build moves them by minus this; clear: how far short of clearing the body they are (0 when clear)
  if (!n) return { role: st.role, sole: +sole.toFixed(3) }; const mean = sum.divideScalar(n), want = new THREE.Vector3(...f.handle), d = want.clone().sub(mean);
  if (f.reach) { const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(c.root.quaternion); fw.y = 0; if (fw.lengthSq() > 1e-6) d.addScaledVector(fw.normalize(), -f.reach); }   // `reach`: the hands hold the near side of a bar, the chest stays off it (L324)
  st.at = [(st.at || [0, 0, 0])[0] + d.x, (st.at || [0, 0, 0])[1], (st.at || [0, 0, 0])[2] + d.z]; st.fitted = true;
  return { role: st.role, sole: +sole.toFixed(3), moved: [+d.x.toFixed(3), +d.z.toFixed(3)], height: +d.y.toFixed(3) };   // height: the hands' miss up or down, fixed by the handle's height in the build
}
function exitPlace(c, t, root, rq, hull, drum) {
  const E = c.station.exit, R = c.root, par = R.parent; if (!par) return; par.updateMatrixWorld(true);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rq), at = (p, on) => { const w = root.localToWorld(new THREE.Vector3(p[0], on === 'ground' ? 0 : p[1], p[2]));
    return on === 'drum' ? w.applyMatrix4(drum) : on === 'hull' ? w.applyMatrix4(hull) : w; };
  let A = at(c.station.at, c.station.inside ? 'drum' : 'hull'), pos = A.clone(), dir = new THREE.Vector3(Math.sin((c.station.face || 0) * Math.PI / 180), 0, Math.cos((c.station.face || 0) * Math.PI / 180)).applyQuaternion(rq), tau = t - (E.t0 || 0), S = CREW_SCATTER, gone = 0;
  let done = true; for (const h of E.hops || []) { const B = at(h.to, h.on || 'hull'), d = h.dur || 0.35;
    if (tau < d) { const u = tau / d; pos = A.clone().lerp(B, u).addScaledVector(up, (h.lift || 0.1) * 4 * u * (1 - u) + (h === E.hops[0] ? (E.rise || 0) * (1 - u) : 0));   /* `rise`: the run pose's feet reach lower than the braced ones, so its first frame starts that much up */ if (!h.back) dir = B.clone().sub(A); done = false; break; }   // `back`: a hop backwards off its station, still facing it, its tail away from the control
    tau -= d; if (!h.back && B.distanceToSquared(A) > 1e-8) dir = B.clone().sub(A); A = B; pos = A.clone();   /* waiting, it still faces the way it hopped */ if (tau < (E.wait || 0.08)) { done = false; break; } tau -= (E.wait || 0.08); }
  if (done) { const rd = new THREE.Vector3(E.run ? E.run[0] : 0, 0, E.run ? E.run[1] : 1).normalize().applyQuaternion(rq); dir = rd; pos = A.clone().addScaledVector(rd, S.speed * tau);
    gone = cez((tau - S.run) / S.dive); }
  dir.addScaledVector(up, -dir.dot(up)); const yaw = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1).applyQuaternion(rq), dir.lengthSq() > 1e-8 ? dir.normalize() : new THREE.Vector3(0, 0, 1).applyQuaternion(rq)).multiply(rq);
  if (gone > 0) pos.addScaledVector(up, -0.15 * gone); R.position.copy(par.worldToLocal(pos)); const pq = par.getWorldQuaternion(new THREE.Quaternion()); R.quaternion.copy(pq.invert().multiply(yaw));
  R.scale.setScalar(Math.max(0.001, 1 - gone)); R.visible = gone < 1; R.updateMatrixWorld(true);
}
function mechRest(rig, pel, drum) {   // the hull's and the drum's matrices in the machine's frame with the machine at rest (posed bones kept)
  const keep = []; rig.root.traverse(o => { if (o.isBone) keep.push([o, o.quaternion.clone(), o.position.clone()]); }); creatureRest(rig); rig.root.updateMatrixWorld(true);
  const ri = rig.root.matrixWorld.clone().invert(), out = { pel: ri.clone().multiply(pel.matrixWorld), drum: drum ? ri.clone().multiply(drum.matrixWorld) : null }; for (const [o, q, p] of keep) { o.quaternion.copy(q); o.position.copy(p); } rig.root.updateMatrixWorld(true); return out; }
function flingOf(st, name, t, C_ = cfg) { const F = [].concat(C_.mech.fling)[st.arm || 0] || [].concat(C_.mech.fling)[0]; return flingAt(F, name, t + (F.offset || 0)); }   // a gunner's own arm
function flingFrac(st, t, C_ = cfg) { const F = [].concat(C_.mech.fling)[st.arm || 0] || [].concat(C_.mech.fling)[0], C = F.cycle || 3, u = t + (F.offset || 0); return ((u % C) + C) % C / C; }
const FLING = { swing: 0.06, bounce: 0.12, wind: 0.55, load0: 0.62, load1: 0.8, trig: 0.92 };
function flingAt(F, name, t) {
  const rest = F.rest || 0, wound = F.wound || 150, C = F.cycle || 3, o = { arm: rest, crank: 0, pawl: 0, shot: null, phase: 'rest' };
  if (name !== 'attack') return o; const f = ((t % C) + C) % C / C, P = FLING, turns = (F.crank || {}).turns || 3, pw = F.pawl || {};
  const sr = Math.sqrt(Math.max(0, Math.min(1, (wound - (F.release || wound)) / (wound - rest)))), fr = sr * P.swing;   // where in its swing the shot leaves
  if (f < P.swing) { const s = f / P.swing; o.arm = wound + (rest - wound) * s * s; o.phase = 'swing'; o.pawl = pw.lift || 0; }
  else if (f < P.bounce) { const s = (f - P.swing) / (P.bounce - P.swing); o.arm = rest + (F.bounce || 6) * Math.sin(Math.PI * s) * (1 - s); o.phase = 'bounce'; o.pawl = (pw.lift || 0) * (1 - cez(s / 0.5)); }
  else if (f < P.wind) { const s = cez((f - P.bounce) / (P.wind - P.bounce)); o.arm = rest + (wound - rest) * s; o.crank = 360 * turns * s; o.phase = 'wind';
    const k = s * (pw.teeth || 18) * (wound - rest) / 360; o.pawl = (pw.click || 0) * (1 - (k - Math.floor(k))); }   // the pawl rides up each tooth and drops behind it
  else { o.arm = wound; o.crank = 360 * turns; o.phase = f < P.load0 ? 'hold' : f < P.load1 ? 'load' : f < P.trig ? 'aim' : 'trigger'; if (o.phase === 'trigger') o.pawl = (pw.lift || 0) * cez((f - P.trig) / 0.05); }
  const S = F.shot; if (!S) return o;
  const ang = (a) => new THREE.Vector3(...S.cup).sub(new THREE.Vector3(...F.pivot)).applyAxisAngle(new THREE.Vector3(...F.axis).normalize(), (a - rest) * Math.PI / 180).add(new THREE.Vector3(...F.pivot));
  if (o.phase === 'load') { const u = cez((f - P.load0) / (P.load1 - P.load0)), a = new THREE.Vector3(...(S.from || S.cup)), b = ang(wound); o.shot = { at: a.lerp(b, u).add(new THREE.Vector3(0, (S.lift || 0.06) * Math.sin(Math.PI * u), 0)), on: true, fire: u > 0 }; }   // carried in the tongs, furnace to cup
  else if (o.phase === 'aim' || o.phase === 'trigger' || (o.phase === 'swing' && f < fr)) o.shot = { at: ang(o.arm), on: true, fire: true };
  else if (f >= fr && f < fr + (S.fly || 0.4)) {   // free: from where the cup let it go, at the cup's own speed, under gravity
    const sr2 = Math.max(1e-3, sr), w = 2 * (rest - wound) * sr2 / (P.swing * C) * Math.PI / 180, ax = new THREE.Vector3(...F.axis).normalize(), p0 = ang(F.release), r = p0.clone().sub(new THREE.Vector3(...F.pivot));
    const v = ax.clone().cross(r).multiplyScalar(w), tt = (f - fr) * C; o.shot = { at: p0.add(v.multiplyScalar(tt)).add(new THREE.Vector3(0, -4.9 * tt * tt, 0)), on: true, fire: true, flying: true }; }
  return o; }
function mechPose(rig, crew, name, t) {
  const M = cfg && cfg.mech; if (!rig || !M) return null;
  const root = rig.root, D = M.drive || {}, out = {}; root.updateMatrixWorld(true);
  const rq = root.getWorldQuaternion(new THREE.Quaternion()), ax = (a) => new THREE.Vector3(...a).normalize().applyQuaternion(rq);
  const byBase = {}; for (const L of [...(rig.mech || []), ...(rig.wheels || []), ...(rig.spin || [])]) (byBase[L.base] ||= []).push(L);
  for (const L of rig.mech || []) for (const jt of L.js) { jt.b.quaternion.copy(jt.q0); jt.b.position.copy(jt.p0); }
  const run = (crew || []).filter(c => (c.station || {}).role === (D.role || 'wheel')), r0 = run.length && (run[0].rig || creatureRig(run[0].root));
  const v = r0 ? (r0.footV || 0) : 0; let th;
  if (D.kind === 'pedal' || D.kind === 'engine') { th = name === 'ko' && (M.ko || {}).jam ? 0 : driveAngle(D, name, t);   /* a jammed engine stops dead too (L869: its back wheel kept turning as it fell and dipped through the ground) */ out.drum = th; out.footV = 0; out.rimSpeed = 0; }   // a pedal drive: the crank goes as the pedaller's feet take it (L543)
  else if (name === 'ko') { const w = CREW_TEMPO.walk * v / D.r, tau = 0.45; th = (M.ko || {}).jam ? 0 : w * tau * (1 - Math.exp(-t / tau)); }   // a jammed drum stops dead
  else th = (CREW_TEMPO[name] || 0) * v / (D.r || 1) * t;
  if (D.kind !== 'pedal' && D.kind !== 'engine') { th *= (D.sign || 1) * 180 / Math.PI; out.drum = th; out.footV = v; out.rimSpeed = (CREW_TEMPO[name] || 0) * v; }
  const KWf = name === 'ko' && (M.ko || {}).wheels, fall = (bn) => KWf && /^wheel/i.test(bn) && !(KWf.per && KWf.per[bn] ? { ...KWf, ...KWf.per[bn] } : KWf).stay;   // a wheel falling off in a ko (L869) is the ko's, not the drive's: it no longer turns on its axle
  for (const p of M.turn || []) { if (fall(p.bone)) continue; let a = p.ratio * th; if (p.mod) a = ((a % p.mod) + p.mod) % p.mod; for (const L of byBase[p.bone] || []) cturn(L.js[0], ax(p.axis || D.axis || [1, 0, 0]), a); }
  for (const ch of M.chain || []) { const s_ = th * ch.per; for (const L of byBase[ch.bone] || []) {
    if (ch.kind === 'run') cmove(L.js[0], ax(ch.dir).multiplyScalar(((s_ % ch.step) + ch.step) % ch.step));
    else { const m_ = ch.r * ch.step * Math.PI / 180; cturn(L.js[0], ax(ch.axis || D.axis || [1, 0, 0]), (((s_ % m_) + m_) % m_) / ch.r * 180 / Math.PI); } } }
  for (const T of [].concat(M.track || [])) { const Pp = T.path.map(q => new THREE.Vector3(...q)), n_ = Pp.length;
    const sl = Pp.map((q, i) => q.distanceTo(Pp[(i + 1) % n_])), Lt = sl.reduce((a, b) => a + b, 0), s_ = th * T.per;
    const at_ = (u) => { u = ((u % Lt) + Lt) % Lt; let i = 0; while (i < n_ - 1 && u > sl[i]) { u -= sl[i]; i++; } return Pp[i].clone().lerp(Pp[(i + 1) % n_], sl[i] ? u / sl[i] : 0); };
    const A = ax(T.axis || D.axis || [1, 0, 0]), a0 = new THREE.Vector3(...(T.axis || D.axis || [1, 0, 0])).normalize();
    const ang = (u) => { const d = at_(u + 0.01).sub(at_(u - 0.01)), e1 = new THREE.Vector3(0, 1, 0).projectOnPlane(a0).normalize(), e2 = a0.clone().cross(e1); return Math.atan2(d.dot(e2), d.dot(e1)) * 180 / Math.PI; };
    for (let j = 1; byBase[T.bone + j]; j++) { const u0 = (j - 1) * T.step, d = at_(u0 + s_).sub(at_(u0)); let da = ang(u0 + s_) - ang(u0); da = ((da + 540) % 360) - 180;
      for (const L of byBase[T.bone + j]) { cturn(L.js[0], A, da); cmove(L.js[0], d.applyQuaternion(rq)); } } }
  { const mv = CREATURE_MOVES.attack || {}, f = Math.min(1, t / (mv.len || 1)), a = cez(f / 0.35), s = cez((f - 0.35) / 0.15), r = cez((f - 0.6) / 0.4), k = a * (1 - s), hit = s * (1 - r);
    for (const S of M.strike || []) { const v = name === 'attack' ? (S.amp || 0) * hit - (S.wind || 0) * k : name === 'ko' || name === 'hurt' ? 0 : (S.idle || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * 0.35 * t));
      for (const L of byBase[S.bone] || []) { if (S.kind === 'slide') cmove(L.js[0], ax(S.axis).multiplyScalar(v)); else cturn(L.js[0], ax(S.axis), v); } out[S.bone] = v; } }
  [].concat(M.fling || []).forEach((F, ai) => { const o = flingAt(F, name, t + (F.offset || 0)); (out.flings ||= [])[ai] = o.phase; if (!ai) out.fling = o.phase; out[F.bone] = o.arm;
    for (const L of byBase[F.bone] || []) cturn(L.js[0], ax(F.axis), o.arm - (F.rest || 0));
    if (F.crank) out[F.crank.bone] = o.crank;   // the crank turns as the gunner's hands take it round (mech.follow `from: "fling"`)
    if (F.pawl) for (const L of byBase[F.pawl.bone] || []) cturn(L.js[0], ax(F.pawl.axis || F.axis), o.pawl);
    if (o.phase === 'load' && o.shot) { const g = (crew || []).find(c => (c.station || {}).role === 'crank' && ((c.station || {}).arm || 0) === ai && c.station.load), tg = g && g.rig && g.rig.tools && g.rig.tools.tongs, tip = tg && tg.scale.x > 0.01 && tg.getObjectByName('tip');
      if (tip) { tip.updateWorldMatrix(true, false); const P = root.worldToLocal(tip.getWorldPosition(new THREE.Vector3())), f_ = flingFrac(g.station, t), u = (f_ - FLING.load0) / (FLING.load1 - FLING.load0);
        const w = 1 - cez(u / 0.25) + cez((u - 0.75) / 0.25); o.shot.at = P.lerp(o.shot.at, Math.min(1, Math.max(0, w))); } }   // taken from the furnace mouth into the jaws, carried, laid in the cup (L707)
    if (F.shot) for (const L of byBase[F.shot.bone] || []) { const b = L.js[0].b; if (!o.shot) { b.scale.setScalar(1e-3); continue; } b.scale.setScalar(1);
      cmove(L.js[0], o.shot.at.clone().sub(new THREE.Vector3(...F.shot.cup)).applyQuaternion(rq)); } if (!ai) out.shot = o.shot; });
  if (name === 'ko') { const a = cez((t - 0.2) / 0.6), H = rig.H;   // it breaks up: the drum drops and leans, the gears fall away
    const KO = M.ko || {};   // (L869: an engine's drive wheel that falls off is the ko's: the drum's move set it back on its axle, so it tipped in place through the ground) how far the drum drops (metres) and leans (degrees): only as far as the frame round it leaves room (L322)
    if (!fall(D.bone)) for (const L of byBase[D.bone] || []) { cmove(L.js[0], _cv.set(0, -(KO.drop !== undefined ? KO.drop : 0.18 * H) * a, 0).clone()); cturn(L.js[0], new THREE.Vector3(0, 0, 1).applyQuaternion(rq), (KO.lean !== undefined ? KO.lean : 18) * a); }
    for (const [gi, g] of (M.gears || []).entries()) if (g.bone !== D.bone && !/^wheel/i.test(g.bone)) for (const L of byBase[g.bone] || []) { const b_ = cez((t - 0.35) / 0.5);   // `stack`: each one down lies that much higher, so a fallen train piles up instead of lying tooth through tooth
      const KG = KO.gears, cm = (CREATURE_MOVES.ko || {}).len || 1, ah = KO.hull ? cez(Math.min(1, t / cm) / 0.5) * KO.hull.drop : 0;   /* the hull's settle (mech.ko.hull) carries the gear down too: take it back */   // viewer.json mech.ko.gears {out, lie, tip}: how far out each falls, its middle's height once down (half its thickness) and how far it tips (90 lies flat)
      cmove(L.js[0], new THREE.Vector3((KG ? KG.out + g.R : 0.25) * Math.sign(g.at[0] || 1) * b_, -(KG ? g.at[1] - KG.lie - (KG.stack || 0) * gi : g.at[1] - g.R) * b_ + ah, 0).applyQuaternion(rq)); cturn(L.js[0], new THREE.Vector3(0, 0, 1).applyQuaternion(rq), -(KG ? KG.tip || 90 : 70) * Math.sign(g.at[0] || 1) * b_); }
    (KO.shards || []).forEach((sh, i) => { const Ls = byBase[sh.bone] || []; if (!Ls.length) return; const tau = t - (KO.burst || 0.38) - 0.04 * i; if (tau <= 0) return;
      const b = Ls[0].js[0].b; root.updateMatrixWorld(true); const y0 = b.getWorldPosition(new THREE.Vector3()).y, vy = KO.vy || 2.4, vz = KO.vz || 1.5, g = 9.8;
      const land = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, y0 - 0.035))) / g, tt = Math.min(tau, land), fl = (sh.beta || 0) + 270;
      for (const L of Ls) { cmove(L.js[0], new THREE.Vector3(0, vy * tt - 0.5 * g * tt * tt, vz * tt).applyQuaternion(rq)); cturn(L.js[0], new THREE.Vector3(1, 0, 0).applyQuaternion(rq), fl * tt / land); } });
  }
  let hullInv = null, hullM = null; const pel = rig.pelvis && rig.pelvis.b, db = ((byBase[D.bone] || [])[0] || {}).js; if (pel) { if (!rig.mrest) rig.mrest = mechRest(rig, pel, db && db[0].b);
    root.updateMatrixWorld(true); const RM = root.matrixWorld, RI = RM.clone().invert(), W = (b, rest) => b.matrixWorld.clone().multiply(rest.clone().invert()).multiply(RI);
    const hull = W(pel, rig.mrest.pel); hullInv = hull.clone().invert(); hullM = hull; let drum = null;
    if (D.inside && db) { const ML = RI.clone().multiply(db[0].b.matrixWorld), Q1 = new THREE.Quaternion().setFromRotationMatrix(ML), Q0 = new THREE.Quaternion().setFromRotationMatrix(rig.mrest.drum);
      const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...(D.axis || [1, 0, 0])).normalize(), (out.drum || 0) * Math.PI / 180), sw = Q1.multiply(Q0.invert()).multiply(spin.invert());
      const P0 = new THREE.Vector3().setFromMatrixPosition(rig.mrest.drum), P1 = new THREE.Vector3().setFromMatrixPosition(ML);
      drum = RM.clone().multiply(new THREE.Matrix4().makeTranslation(P1.x, P1.y, P1.z)).multiply(new THREE.Matrix4().makeRotationFromQuaternion(sw)).multiply(new THREE.Matrix4().makeTranslation(-P0.x, -P0.y, -P0.z)).multiply(RI); }
    out.hull = hull; out.drumM = drum;
    for (const c of crew || []) { const st = c.station || {}, inside = st.inside && st.role === (D.role || 'wheel');
      if (name === 'ko' && st.exit && t >= (st.exit.t0 || 0)) { exitPlace(c, t, root, rq, hull, drum || hull); continue; }
      if (name === 'ko' && !inside && !st.exit) continue;
      const Md = inside && drum ? drum : hull, R = c.root, par = R.parent; if (!par) continue; par.updateMatrixWorld(true);
      const pw = par.localToWorld(R.position.clone()).applyMatrix4(Md); R.position.copy(par.worldToLocal(pw));
      const qd = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(Md)), pq = par.getWorldQuaternion(new THREE.Quaternion());
      R.quaternion.premultiply(pq.clone().invert().multiply(qd).multiply(pq)); R.updateMatrixWorld(true); } }
  if (name === 'ko') return out;
  for (const f of (name === 'hurt' || name === 'ko' ? [] : M.follow || [])) { const c = (crew || []).find(c => stationWorks(c.station, f) && ((c.station || {}).arm || 0) === (f.arm || 0)), Ls = byBase[f.bone] || []; if (!c || !Ls.length) continue;
    if (f.from === 'fling' && (out.flings || [])[f.arm || 0] === 'load') { for (const L of Ls) cturn(L.js[0], ax(f.axis), out[f.bone] || 0); continue; }   // loading, the gunner's hands are on the tongs: the crank stands where it was left; otherwise they rest on its grip (L703)   // hurt or knocked out, a worker lets go: its control stays where it was left
    const h = crewHands(c); if (!h) continue; const hr = h.clone(), r_ = c.rig;   // `reach`: the bar sits that far ahead of the palms, in the fingers' wrap, not against the chest (L324)
    if (f.reach && !holdGrips(f)) { const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(c.root.getWorldQuaternion(new THREE.Quaternion())); fw.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(rq), -fw.dot(new THREE.Vector3(0, 1, 0).applyQuaternion(rq))); if (fw.lengthSq() > 1e-6) hr.addScaledVector(fw.normalize(), f.reach); }
    const hl = root.worldToLocal(hullInv ? hr.clone().applyMatrix4(hullInv) : hr.clone()), a = new THREE.Vector3(...f.axis).normalize();   // the hands in the hull's own frame
    const b0 = Ls[0].js[0].b; b0.updateMatrixWorld(true); const hw = root.localToWorld(new THREE.Vector3(...f.handle)); if (hullM) hw.applyMatrix4(hullM); const hb = b0.worldToLocal(hw);   // the handle on its bone, at rest
    if (f.kind === 'slide') { const d = Math.min(f.max, Math.max(f.min, hl.clone().sub(new THREE.Vector3(...f.handle)).dot(a)));
      for (const L of Ls) cmove(L.js[0], ax(f.axis).multiplyScalar(d)); out[f.bone] = d; }
    else { const P0 = new THREE.Vector3(...f.pivot), u = new THREE.Vector3(...f.handle).sub(P0), w = hl.sub(P0); u.addScaledVector(a, -u.dot(a)); w.addScaledVector(a, -w.dot(a));
      const g = f.from === 'fling' ? (out[f.bone] || 0) : f.drive ? Math.min(f.max, Math.max(f.min, f.drive.amp * Math.sin(2 * Math.PI * (f.drive.rate || 0.4) * t))) : Math.min(f.max, Math.max(f.min, Math.atan2(u.clone().cross(w).dot(a), u.dot(w)) * 180 / Math.PI));
      for (const L of Ls) cturn(L.js[0], ax(f.axis), g); out[f.bone] = g; }
    b0.updateMatrixWorld(true); const hw2 = b0.localToWorld(hb.clone()), miss = hw2.clone().sub(hr);
    if (r_ && r_.hands && r_.hands.length && miss.length() > 1e-4 && miss.length() < MECH_HOLD + (f.drive || f.from ? Math.abs(out[f.bone] || 0) * Math.PI / 180 * new THREE.Vector3(...f.handle).distanceTo(new THREE.Vector3(...(f.pivot || f.handle))) : 0)) {   // a driven wheel carries its grip round its own arc as well
      const rv = hr.clone().sub(h);   // the reach: the bar ahead of the palms
      if (f.drive || f.from) { const sd_ = new THREE.Vector3(f.from ? 0 : 1, 0, f.from ? 1 : 0).applyQuaternion(rq),   // a crank's grip goes fore and aft: the winder rocks with it (L703)
        sh_ = sd_.clone().multiplyScalar(Math.max(-0.04, Math.min(0.04, miss.dot(sd_))));   // sideways only: a shift toward the wheel undid `reach` and put the chest in the hub (L557)
        const par_ = c.root.parent; par_.updateMatrixWorld(true); const pw_ = par_.localToWorld(c.root.position.clone()).add(sh_); c.root.position.copy(par_.worldToLocal(pw_)); c.root.updateMatrixWorld(true); h.add(sh_); }
      const gp = (hd) => hd.palmB.localToWorld(hd.W0.clone().lerp(hd.K0, 0.6)), aw = ax(f.axis), gr = (f.drive || f.from) && f.kind !== 'slide' ? (out[f.bone] || 0) * Math.PI / 180 : 0;
      const tg = r_.hands.map(hd => hw2.clone().sub(rv).add(gp(hd).sub(h).applyAxisAngle(aw, gr)));   // each hand where it holds, carried round with the control
      for (let k = 0; k < 3; k++) r_.hands.forEach((hd, i) => { const fb = hd.palmB.parent, ub = fb && fb.parent; if (!ub || !ub.isBone) return;
        reach([{ b: ub }, { b: fb }], hd.palmB, hd.palmB.getWorldPosition(new THREE.Vector3()).add(tg[i].clone().sub(gp(hd)))); });   // the grip point sits off the palm bone: three rounds close it
      const h2 = crewHands(c); if (h2) hr.copy(h2).add(rv); }
    (out.grip ||= {})[f.role + (f.arm ? f.arm : '')] = +hw2.distanceTo(hr).toFixed(3); }   // a second arm's gunner is checked as crank1 (L703)   // hands to handle, metres (mechCheck)
  for (const k of (name === 'ko' ? [] : M.link || [])) { const g = out[k.from]; if (g === undefined) continue; for (const L of byBase[k.bone] || []) {
    if (k.kind === 'slide') cmove(L.js[0], ax(k.axis).multiplyScalar(k.ratio * g)); else cturn(L.js[0], ax(k.axis), k.ratio * g); } out[k.bone] = k.ratio * g; }
  return out;
}
const CONTROL_BONE = /^(mech)?(steer|helm|tiller|lever|brake|pump|pedal|crank)/i;
const CONTROL_KIND = { steer: 'turn', helm: 'turn', tiller: 'turn', lever: 'pitch', brake: 'pitch', pump: 'pitch', pedal: 'pitch', crank: 'spin' };
const CONTROL_HZ = { turn: { idle: 0.2, walk: 0.45, run: 0.7, attack: 0.9, hurt: 1.6, ko: 0 }, pitch: { idle: 0.3, walk: 0.8, run: 1.3, attack: 1.8, hurt: 1.6, ko: 0 }, spin: { idle: 0.35, walk: 1.3, run: 2.2, attack: 2.6, hurt: 0.6, ko: 0 } };
const CONTROL_AMP = { turn: 35, pitch: 22 }, CONTROL_REACH = 0.08;
function controlKind(n) { const m = CONTROL_BONE.exec(n || ''); return m ? CONTROL_KIND[m[2].toLowerCase()] : null; }
function controlAngle(kind, name, t) { const hz = (CONTROL_HZ[kind] || {})[name] ?? CONTROL_HZ[kind].idle, w = 2 * Math.PI * hz * t;
  return kind === 'spin' ? 360 * hz * t : kind === 'turn' ? CONTROL_AMP.turn * Math.sin(w) : CONTROL_AMP.pitch * (0.5 + 0.5 * Math.sin(w)); }
function controlAxis(L) { if (controlKind(L.base) !== 'pitch') return L.axis.clone(); const a = new THREE.Vector3().crossVectors(L.axis, _UP); return a.lengthSq() > 1e-4 ? a.normalize() : new THREE.Vector3(1, 0, 0); }
function controlPose(L, name, t) { for (const jt of L.js) { jt.b.quaternion.copy(jt.q0); jt.b.position.copy(jt.p0); }
  const F = L.follow; if (!F) { cturn(L.js[0], controlAxis(L), controlAngle(controlKind(L.base), name, t)); L.js[0].b.updateMatrixWorld(true); return; }
  const k = F.kind === 'slide' ? 'pitch' : CONTROL_KIND[(F.role || '').toLowerCase()] || 'turn', hz = (CONTROL_HZ[k] || CONTROL_HZ.turn)[name] ?? 0.3, u = 0.5 + 0.5 * Math.sin(2 * Math.PI * hz * t);
  const lo = F.min ?? -20, hi = F.max ?? 20, v = lo + (hi - lo) * u, b = L.js[0].b, ax = new THREE.Vector3().fromArray(F.axis || [0, 1, 0]).normalize().applyQuaternion(L.M.getWorldQuaternion(new THREE.Quaternion()));
  if (F.kind === 'slide') { b.position.add(ax.applyQuaternion(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert()).multiplyScalar(v / (L.js[0].ps.x || 1))); }
  else { const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert(); b.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(ax.applyQuaternion(pq).normalize(), v * Math.PI / 180)); }
  b.updateMatrixWorld(true); }
function bonePoints(root, bone, skip) { const out = [], v = new THREE.Vector3(); root.updateMatrixWorld(true);
  root.traverse(o => { if (!o.isMesh || (skip && skip(o))) return; const pos = o.geometry.attributes.position; let under = false; for (let p = o.parent; p; p = p.parent) if (p === bone) under = true;
    if (o.isSkinnedMesh && !under) { const bi = o.skeleton.bones.indexOf(bone); if (bi < 0) return; const J = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight;
      for (let i = 0; i < pos.count; i++) { let bk = 0; for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, bk)) bk = k; if (J.getComponent(i, bk) !== bi) continue;
        o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); out.push(bone.worldToLocal(v.clone())); } }
    else if (under) for (let i = 0; i < pos.count; i += 2) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); out.push(bone.worldToLocal(v.clone())); } });
  return out; }
function isCrew(o) { for (let p = o; p; p = p.parent) if (p.userData && p.userData.crew) return true; return false; }
function reachTo(L, target, rounds = 8) { const p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), ax = new THREE.Vector3(), q = new THREE.Quaternion(), pq = new THREE.Quaternion();
  for (let r = 0; r < rounds; r++) { for (let i = L.js.length - 1; i >= 0; i--) { const jb = L.js[i].b; jb.getWorldPosition(p); a.copy(legTip(L)).sub(p); b.copy(target).sub(p);
      if (a.lengthSq() < 1e-10 || b.lengthSq() < 1e-10) continue; a.normalize(); b.normalize(); const ang = Math.min(0.5, Math.acos(Math.max(-1, Math.min(1, a.dot(b))))); if (ang < 1e-3) continue;
      ax.crossVectors(a, b).normalize(); jb.parent.getWorldQuaternion(pq); ax.applyQuaternion(pq.invert()); jb.quaternion.premultiply(q.setFromAxisAngle(ax, ang)); jb.updateMatrixWorld(true); }
    if (legTip(L).distanceTo(target) < 0.002) break; }
  return legTip(L).distanceTo(target); }
function crewControl(c) { if (c.ctl !== undefined) return c.ctl; c.ctl = null; const st = c.station || {}, role = (st.role || '').toLowerCase(), M = c.root.parent; if (!M) return null;
  const mr = creatureRig(M); if (!mr) return null; mr.controls = mr.controls || []; const nm = s => (s || '').replace(/[^a-z0-9_]/gi, '').toLowerCase(), base = s => nm(s).replace(/_\d+[lr]?$/, '');
  const follow = ((M.userData.mech || {}).follow || []).find(F => st.control ? base(F.bone) === base(st.control) : (F.role || '').toLowerCase() === role);
  if (!CONTROL_KIND[role] && !follow) return null; const at = new THREE.Vector3().fromArray(st.at || [0, 0, 0]);
  let best = null;
  if (follow) { best = mr.controls.find(L => L.follow === follow);
    if (!best) { let bone = null; M.traverse(o => { if (!bone && o.isBone && !isCrew(o) && base(o.name) === base(follow.bone)) bone = o; });
      if (bone) { const i = mr.live.findIndex(L => L.js.some(jt => jt.b === bone)); if (i >= 0) mr.live.splice(i, 1);
        const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion()), ps = bone.parent.getWorldScale(new THREE.Vector3());
        best = { base: follow.bone, follow, M, js: [{ b: bone, q0: bone.quaternion.clone(), p0: bone.position.clone(), inv: pq.clone().invert(), ps }] }; mr.controls.push(best); } } }
  else { let bd = Infinity; const kind = CONTROL_KIND[role];
    for (const L of mr.controls) { if (st.control ? nm(L.js[0].b.name) !== nm(st.control) && base(L.base) !== base(st.control) : controlKind(L.base) !== kind) continue;
      const d = M.worldToLocal(L.js[0].b.getWorldPosition(new THREE.Vector3())).distanceTo(at); if (d < bd) { bd = d; best = L; } } }
  if (!best) return null; best.pts = best.pts || bonePoints(M, best.js[0].b, isCrew);
  if (best.follow && best.follow.handle && !best.hp) { const h = M.localToWorld(new THREE.Vector3().fromArray(best.follow.handle)), b = best.js[0].b, near = best.pts.filter(p => b.localToWorld(p.clone()).distanceTo(h) < 0.05);
    best.hp = near.length ? near : [b.worldToLocal(h.clone())]; }
  c.ctl = { L: best, grip: {} }; return c.ctl; }
function crewWork(c, r, name, t) {   // the control moves and the hands follow its grip (S516)
  const C = crewControl(c); if (!C || !(C.L.hp || C.L.pts).length) return; controlPose(C.L, name === 'ko' ? 'ko' : name, t); c.root.updateMatrixWorld(true);
  c.reach = {}; for (const A of r.live.filter(L => /^arm/i.test(L.base))) { const k = A.side || A.key;
    if (!C.grip[k]) { const tip = C.L.js[0].b.worldToLocal(legTip(A).clone()); const G = C.L.hp || C.L.pts; let g = G[0], gd = Infinity; for (const p of G) { const d = p.distanceToSquared(tip); if (d < gd) { gd = d; g = p; } } C.grip[k] = g; }
    const miss = reachTo(A, C.L.js[0].b.localToWorld(C.grip[k].clone())); c.reach[k] = miss / (r.H || 1); }
  for (const h of r.hands || []) handShape(h, 'grip', 0); }
const CLASH = { step: 0.01, cells: 64, skin: 1, min: 4, soft: /cloth|banner|rope|flag|fire|flame|fluid|smoke|glow|energy/i, moves: ['idle', 'walk', 'run', 'attack', 'hurt'], frames: 8 };
function surfaceSamples(o, step, carrierOf) {   // area-weighted points over each triangle, grouped by the bone (or mesh) they ride on
  const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), out = new Map();
  for (let t = 0; t < n; t += 3) { const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    const area = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).length() / 2, k = Math.max(1, Math.ceil(Math.sqrt(area) / step)), car = carrierOf(i0);
    const arr = out.get(car) || []; out.set(car, arr);
    for (let u = 0; u < k; u++) for (let v = 0; u + v < k; v++) { const s = (u + 1 / 3) / k, r = (v + 1 / 3) / k; arr.push(i0, i1, i2, s, r); } }
  return out; }
function machineHard(M) {   // the machine's hard parts as points in the space of the bone (or mesh) each rides on, made once
  if (M.userData.hard) return M.userData.hard; const groups = new Map(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]; M.updateMatrixWorld(true);
  const mv = new Set([...(((M.userData.mech || {}).follow) || []).map(f => followBase(f.bone)), ...(((M.userData.mech || {}).link) || []).map(f => followBase(f.bone))]);
  M.traverse(o => { if (!o.isMesh || isCrew(o)) return; const soft = CLASH.soft.test(o.name) || CLASH.soft.test((o.material && o.material.name) || ''); if (soft && !o.isSkinnedMesh) return;
    const J = o.isSkinnedMesh && o.geometry.attributes.skinIndex, W = J && o.geometry.attributes.skinWeight;
    const carrierOf = i => { if (!J) return o; let bk = 0; for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, bk)) bk = k; return o.skeleton.bones[J.getComponent(i, bk)]; };
    for (const [car, arr] of surfaceSamples(o, CLASH.step, carrierOf)) { if (soft && !mv.has(followBase(car.name))) continue; const inv = car.matrixWorld.clone().invert(), g = groups.get(car) || []; groups.set(car, g);
      for (let s = 0; s < arr.length; s += 5) { for (let k = 0; k < 3; k++) { if (o.isSkinnedMesh) o.getVertexPosition(arr[s + k], v[k]); else v[k].fromBufferAttribute(o.geometry.attributes.position, arr[s + k]); v[k].applyMatrix4(o.matrixWorld); }
        const p = v[0].clone().multiplyScalar(1 - arr[s + 3] - arr[s + 4]).addScaledVector(v[1], arr[s + 3]).addScaledVector(v[2], arr[s + 4]).applyMatrix4(inv); g.push(p.x, p.y, p.z, o.name); } } });
  return (M.userData.hard = [...groups].map(([car, g]) => { const P = new Float32Array(g.length / 4 * 3), N = []; for (let i = 0; i < g.length; i += 4) { P.set([g[i], g[i + 1], g[i + 2]], i / 4 * 3); N.push(g[i + 3]); } return { car, P, N }; })); }
function bodySolid(root, H) {   // the crew member's body as solid cells, posed as it stands now
  root.updateMatrixWorld(true); const parts = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], h = H / CLASH.cells;
  root.traverse(o => { if (!o.isMesh) return; const S = o.userData.bodySamples || (o.userData.bodySamples = surfaceSamples(o, h / 3, () => 0).get(0) || []), pts = [];
    const cache = new Map(), at = (i, t) => { let w = cache.get(i); if (!w) { w = (o.isSkinnedMesh ? o.getVertexPosition(i, new THREE.Vector3()) : new THREE.Vector3().fromBufferAttribute(o.geometry.attributes.position, i)).applyMatrix4(o.matrixWorld); if (o.isSkinnedMesh && root.userData.seatSquash) root.userData.seatSquash(w); cache.set(i, w); } return t.copy(w); };
    for (let s = 0; s < S.length; s += 5) { at(S[s], v[0]); at(S[s + 1], v[1]); at(S[s + 2], v[2]); pts.push(v[0].multiplyScalar(1 - S[s + 3] - S[s + 4]).addScaledVector(v[1], S[s + 3]).addScaledVector(v[2], S[s + 4]).clone()); }
    if (pts.length) parts.push(pts); });
  if (!parts.length) return null; const box = new THREE.Box3(); for (const pts of parts) for (const p of pts) box.expandByPoint(p); box.expandByScalar(2 * h);
  const n = box.getSize(new THREE.Vector3()).divideScalar(h).ceil().addScalar(1), nx = n.x, ny = n.y, nz = n.z, id = (x, y, z) => (z * ny + y) * nx + x, solid = new Uint8Array(nx * ny * nz);
  for (const pts of parts) { const c0 = [nx, ny, nz], c1 = [0, 0, 0], cell = pts.map(p => { const c = [Math.floor((p.x - box.min.x) / h), Math.floor((p.y - box.min.y) / h), Math.floor((p.z - box.min.z) / h)]; for (let k = 0; k < 3; k++) { c0[k] = Math.min(c0[k], c[k]); c1[k] = Math.max(c1[k], c[k]); } return c; });
    for (let k = 0; k < 3; k++) { c0[k] = Math.max(0, c0[k] - 2); c1[k] = Math.min([nx, ny, nz][k] - 1, c1[k] + 2); }   // a free border round it, for the flood
    const mx = c1[0] - c0[0] + 1, my = c1[1] - c0[1] + 1, mz = c1[2] - c0[2] + 1, lid = (x, y, z) => (z * my + y) * mx + x, surf = new Uint8Array(mx * my * mz), votes = new Uint8Array(surf.length);
    for (const c of cell) surf[lid(c[0] - c0[0], c[1] - c0[1], c[2] - c0[2])] = 1;
    const lineB = (len, f) => { let last = -1; for (let i = len - 1; i >= 0; i--) if (surf[f(i)]) { last = i; break; } if (last < 0) return;
      let odd = 0, prev = 0; for (let i = 0; i < last; i++) { const c = f(i), s_ = surf[c]; if (s_ && !prev) odd ^= 1; if (!s_ && odd) votes[c]++; prev = s_; } };
    for (let z = 0; z < mz; z++) for (let y = 0; y < my; y++) lineB(mx, i => lid(i, y, z));
    for (let z = 0; z < mz; z++) for (let x = 0; x < mx; x++) lineB(my, i => lid(x, i, z));
    for (let y = 0; y < my; y++) for (let x = 0; x < mx; x++) lineB(mz, i => lid(x, y, i));
    const out = new Uint8Array(surf.length), near = new Uint8Array(surf.length), Q = [];
    for (let z = 0; z < mz; z++) for (let y = 0; y < my; y++) for (let x = 0; x < mx; x++) if (surf[lid(x, y, z)]) for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, Z = z + dz; if (X >= 0 && Y >= 0 && Z >= 0 && X < mx && Y < my && Z < mz) near[lid(X, Y, Z)] = 1; }
    const seed = (x, y, z) => { const k = lid(x, y, z); if (!near[k] && !out[k]) { out[k] = 1; Q.push(x, y, z); } };
    for (let z = 0; z < mz; z++) for (let y = 0; y < my; y++) { seed(0, y, z); seed(mx - 1, y, z); } for (let z = 0; z < mz; z++) for (let x = 0; x < mx; x++) { seed(x, 0, z); seed(x, my - 1, z); } for (let y = 0; y < my; y++) for (let x = 0; x < mx; x++) { seed(x, y, 0); seed(x, y, mz - 1); }
    for (let q = 0; q < Q.length; q += 3) { const x = Q[q], y = Q[q + 1], z = Q[q + 2]; if (x > 0) seed(x - 1, y, z); if (x < mx - 1) seed(x + 1, y, z); if (y > 0) seed(x, y - 1, z); if (y < my - 1) seed(x, y + 1, z); if (z > 0) seed(x, y, z - 1); if (z < mz - 1) seed(x, y, z + 1); }
    for (let z = 0; z < mz; z++) for (let y = 0; y < my; y++) for (let x = 0; x < mx; x++) { const k = lid(x, y, z); if (surf[k] || (votes[k] >= 2 && !out[k])) solid[id(x + c0[0], y + c0[1], z + c0[2])] = 1; } }
  let core = solid; for (let e = 0; e < CLASH.skin; e++) { const nx_ = new Uint8Array(core.length); for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const c = id(x, y, z); nx_[c] = core[c] && core[c - 1] && core[c + 1] && core[c - nx] && core[c + nx] && core[c - nx * ny] && core[c + nx * ny] ? 1 : 0; } core = nx_; }
  return { box, h, nx, ny, nz, core, has: (p) => { const x = Math.floor((p.x - box.min.x) / h), y = Math.floor((p.y - box.min.y) / h), z = Math.floor((p.z - box.min.z) / h); return x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && core[id(x, y, z)] === 1; } }; }
function crewClash(M, crew, opt = {}) {   // every crew member, every move, CLASH.frames frames each: the machine's hard parts inside a body
  const mr = creatureRig(M), moves = opt.moves || CLASH.moves, frames = opt.frames || CLASH.frames, hard = machineHard(M), fails = [], seen = { frames: 0, points: 0 }, p = new THREE.Vector3(), inv = new THREE.Matrix4(), q = new THREE.Box3();
  for (const c of crew) c.root.userData.crew = true;
  for (const name of moves) { const len = (CREATURE_MOVES[name] || CREATURE_ACTS[name] || { len: 1 }).len || 1;
    for (let f = 0; f < frames; f++) { const t = len * f / frames; if (mr) creaturePose(mr, name, t);
      for (const c of crew) crewPose(c, name, t); if (mr && cfg.mech) mechPose(mr, crew, name, t);
      for (const c of crew) { const r = c.rig; if (!r) continue; M.updateMatrixWorld(true); const B = bodySolid(c.root, r.H || 0.3); if (!B) continue; seen.frames++;
        const C = c.ctl && c.ctl.L, grips = C ? Object.values(c.ctl.grip).map(g => C.js[0].b.localToWorld(g.clone())) : [], by = {};
        const HF = name !== 'hurt' && name !== 'ko' && ((cfg.mech || {}).follow || []).find(f => stationWorks(c.station, f) && (f.grips || f.hold)), DB = (cfg.mech || {}).drive, bar = name !== 'hurt' && name !== 'ko' && DB && DB.bar && DB.role === (c.station || {}).role, hg = HF || bar ? (r.hands || []).map(holdGP) : [];   // its hands round the grips of the control it holds, or the pedaller's round its bar (L618)
        let n = 0; const box = new THREE.Box3(); for (const { car, P, N } of hard) { inv.copy(car.matrixWorld).invert(); q.copy(B.box).applyMatrix4(inv);
          for (let i = 0; i < P.length; i += 3) { if (P[i] < q.min.x || P[i] > q.max.x || P[i + 1] < q.min.y || P[i + 1] > q.max.y || P[i + 2] < q.min.z || P[i + 2] > q.max.z) continue;
            p.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(car.matrixWorld); seen.points++; if (!B.has(p)) continue;
            if (C && car === C.js[0].b && grips.some(g => g.distanceTo(p) < 0.08 * (r.H || 0.3))) continue;   // its own hand round its own control's grip
            if (((HF && car.name.startsWith(HF.bone)) || bar) && hg.some(g => g.distanceTo(p) < HOLD_AT.grip * (r.H || 0.3))) continue;   // a held bar inside the fingers closed round it
            const ly = c.root.worldToLocal(p.clone()).y / (r.H || 0.3), part = ly > 0.72 ? 'head' : ly > 0.35 ? 'body' : 'legs', k = part + ' in ' + (car.name || 'part') + ' (' + N[i / 3] + ')'; by[k] = (by[k] || 0) + 1; n++; box.expandByPoint(M.worldToLocal(p.clone())); } }
        if (n >= CLASH.min) fails.push({ crew: c.i, role: (c.station || {}).role || 'ride', move: name, t: +t.toFixed(2), points: n, where: by, box: [box.min, box.max].map(v => v.toArray().map(x => +x.toFixed(3))) });   // where, in the machine's metres
        if (c.reach) for (const [k, m] of Object.entries(c.reach)) if (m > CONTROL_REACH) fails.push({ crew: c.i, role: (c.station || {}).role, move: name, t: +t.toFixed(2), reach: k, miss: +m.toFixed(3) }); } } }
  if (mr) creatureRest(mr); return { fails, seen }; }
const HAND_MIN = { span: 0.1, finger: 0.0045, palm: 0.012, grip: 0.06 };
function handSize(rig) {
  const out = {}; if (!rig || !rig.hands || !rig.hands.length) return out; const H = rig.H, P = b => b.getWorldPosition(new THREE.Vector3());
  creatureRest(rig); rig.root.updateMatrixWorld(true);
  for (const h of rig.hands) { const why = [], W = P(h.palmB), F = h.fingers.filter(f => !f.thumb);
    const span = Math.max(...F.map(f => P(f.tip).distanceTo(W))) / H;
    if (span < HAND_MIN.span) why.push(`${span.toFixed(3)} of the height wrist to fingertip, under ${HAND_MIN.span} (too small)`);
    if (h.fr / H < HAND_MIN.finger) why.push(`fingers ${(h.fr / H).toFixed(4)} of the height thick, under ${HAND_MIN.finger} (too skinny)`);
    if (h.pt / H < HAND_MIN.palm) why.push(`palm ${(h.pt / H).toFixed(4)} of the height thick, under ${HAND_MIN.palm} (too flat)`);
    out[h.id] = { size: { ok: !why.length, span: +span.toFixed(3), why } }; }
  for (const [name, A] of Object.entries(CREATURE_ACTS)) for (const k of A.tools || []) { const T = CREATURE_TOOLS[k] || {}; if (T.on || T.hand === 'both') continue;
    const h = rig.hands.find(h => (h.side || '') === T.hand); if (!h) continue;
    for (const f of [0.1, 0.4, 0.7]) { if ((T.release || T.place) && f > (T.release || T.place)) continue; creaturePose(rig, name, f * A.len); const g = rig.tools && rig.tools[k]; if (!g) continue; rig.root.updateMatrixWorld(true);
      const gp = g.getWorldPosition(new THREE.Vector3()), d = Math.min(...h.fingers.filter(fi => !fi.thumb).map(fi => fi.bones[Math.min(1, fi.bones.length - 1)].getWorldPosition(new THREE.Vector3()).distanceTo(gp))) / H;
      if (d > HAND_MIN.grip) { const r = (out[h.id] ||= {}).tools ||= { ok: false, why: [] }; r.why.push(`${name}: ${k} ${d.toFixed(3)} of the height from the fingers at ${f}`); } } }
  creatureRest(rig); return out;
}
function creatureFloor(rig) { return Math.min(...[...rig.legs, ...rig.live].map(chainLow), 1); }
const LIMITS = { body: [-1, 1], height: [0.85, 1.15], speed: [0.25, 1.75], stride: [0.4, 1.5], line: [0, 1.2], sway: [0, 1.5] };
function limits(controls) { const out = {}; for (const [k, v] of Object.entries(controls || {})) { const r = LIMITS[k] || LIMITS.body; out[k] = Math.min(r[1], Math.max(r[0], +v)); } return out; }

return { FACE_BONE, faceRig, faceSize, faceRestOff, facePose, faceApply, CREW_FACES, CREW_SHOUT, crewShoutAt, STORM, stormPose, stormStop, stormTab, CREATURE_MOVES, CREATURE_ACTS, GLIDE, GLIDE_LABEL, glideWave, creatureMoveLabel, CREATURE_HAND, creatureHandCheck, CREATURE_TOOLS, creatureTool, creatureTools, handSize, HAND_MIN, creatureRig, creaturePose, creatureRest, creatureFloor, creatureGait, creatureSlip, STEP, crewPose, CREW_SCATTER, CREW_TEMPO, MECH_GRIP, MECH_SLIP, footSpeed, crewHands, crewFit, mechPose, flingAt, FLING, legTipOf: legTip, treadLegs, driveAngle, pedalAt, pedalLegs, pedalAnkle, TREAD, fireOn, VERSION, POSE_CHECKS, checkPose, fixPose, LIMITS, limits, setCurrent(r) { current = r; fireOn(r); fluidOn(r); waterOn(r); eyesOn(r); }, fireOn, fluidOn, waterOn, fluidBurst, fluidStep, FLUIDS, eyePairs, blinkAt, eyesLive, eyesOn, eyesTick, CONTROL_BONE, CONTROL_KIND, controlKind, controlAngle, crewClash, CLASH, CONTROL_REACH, stationWorks, setConfig(c) { cfg = c || {}; }, get current() { return current; },
  get moveP() { return moveP; }, get REST_CURL() { return REST_CURL; }, set REST_CURL(v) { REST_CURL = v; },
  walk, GAITS, ARM_FWD, ARM_HAND_MAX, gait, bname, WALK_NEEDS, WALK_ARM_OUT, WALK_ARM_OUT_PROP, walkRig, _v, ankleLow, _q, _q2, D, turn, walkPose, TAIL_LIFT, TAIL_CURL, TAIL_CLEAR, _a, _b, _c, segDist, tailClearance, LEG_CLEAR, WALK_PASS, LEG_GAP, LEG_ROOT, WALK_WIDE, FOLD_DEG, FOLD_MAX, foldPrep, foldAngles, jointFolds, legClearance, ARM_CLEAR, ARM_MARGIN, ARM_TRIES, ARM_STEP, armClearance, tailWalk, SWAY_RE, SWAY_DEG, SWAY_WALK, SWAY_RATE, swayPrep, swayLife, TAIL_GAP, TAIL_STEP, TAIL_TRIES, TAIL_IDLE, TAIL_SWAY, TAIL_MAX, TAIL_AHEAD, tailFwd, tailAhead, tailPrep, tailWorld, shownUp, boxGap, tailGap, tailLife, CLOTH_NEAR, CLOTH_TOL, CLOTH_HOPS, CLOTH_RIM, CLOTH_RIM_TOL, CLOTH_OFF, clothMeshes, vpos, clothPosed, clothNear, clothSide, HIDE_RIM, rayMeets, clothHide, clothPrep, clothThrough, BEND_MAX, bendOf, clothBend, SKIRT_LOW, SKIRT_KNEE, longSkirt, hipHelpers, curlFinger, curlHands, HANDS, shapeCurl, fingerCurlAt, openness, SHAPE_OPEN, walkRest, wing, wingRig, smooth, wingPose, WINGS_UP, wingsUp, MOVE, LIMBS, keyOf, STAND, SQ, PICK, PICK_POLE, BEND, NINJA, PROWL, READY, REL, WHEEL, SIT, HIPS, WAVE, SWEEP, MOVES, MOVE_HANDS, LADDER, ROPEKEYS, MANTLE_U, mantleKeys, ez, lerp, moveKeyAt, moveVal, moveRoot, _ik1, _ik2, _ik3, _iq1, _iq2, _iq3, _iI, reach, reach2, hingePole, hingeSense, hingeRoll, reachBlend, moveGroup, propMat, buildProps, star, attachSword, moveRest, movePose, armOf, legOf, _mp, _mq, moveProps, _hq, mouthOf, sideArms, dailyScene, palmOf, lipsOf, lapOf, fingerOf, aimHand, waistSide, handFrame, gripCentre, turnHandOn, ringIn, gripBar, closeOn, HOLD_ARC, HOLD_POLE, CLIMB_POLE, withPole, holdAt, CHEST_LO, chestIn, rigidPiece, bodyIn, handsOut, headIn, faceOut, aroundBody, ladderLimbs, ropeHands, ropeScene, _sv, CONTACT, skinPts, shown, bodyPts, handPts, intoSolid, thighTop, handInLap, PUSH, buildPushTab, tablePush, HOUT, buildHandTab, tableHands, solidPush, _fq, _fp, _fd, _fw, layFlat, mantleLimbs, feetOnWall, SQUISH, SPREAD, SQUISH_WIN, squishU, squishMats, squishSet, SEAT_AT, seatTopOf, seatPrep, CREW_SQUISH, seatSquashAt, crewSeat, SWORD_PATH, SWORD_POLE, DASH_PATH, DASH_CUT, DASH_FLAT, DASH_FREE, FACE_MAX, faceAhead, faceOff, SWORD_TURN, GUARD, LUNGE, swordClear, swordAt, swordScene, billTip, birdSipScene, starScene };
}
