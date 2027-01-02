// talk-moves.js - Makes a person move like a person while they talk: weight shifts, breathing, head moves and hands.
//   Sits, kneels, leans, bends and handles things too. Runs live on any human built on the kit's bones, over whatever
//   move is playing, and never touches the mouth.
// Flow: talkOn measures the body once (bones, limb lengths, how thick the trunk is at each height); update then places
//   the hips with both feet held where they stand, turns the trunk and head, and reaches each hand to its place.
// Works with: rig/talk-people.js (the personalities and gestures), rig/talk-poses.js (poses and actions),
//   rig/human.py (the bones), three.js (passed in).
import { GESTURES, HANDS, PERSONALITIES, RESTS as OWN_RESTS } from './talk-people.js';
import { ACTIONS, POSES, POSE_RESTS, SCENES } from './talk-poses.js';

const RESTS = { ...OWN_RESTS, ...POSE_RESTS }; // every place hands can rest
const MOVES = { ...GESTURES, ...ACTIONS }; // everything hands can do

const D = Math.PI / 180; // degrees to radians
const BINS = 40; // heights at which the trunk is measured
const HOME = [0.95, 0.5, 0.36]; // where talking hands live: a gesture's size grows and shrinks about this place
const SQUARE = 2.5; // how square the trunk is across: 2 is an oval, more fills out the corners
const PREP = 0.42; // seconds a hand usually needs to get to a gesture's first place
const FASTEST = 1.75; // metres a second a hand averages at most on its way; its peak is about twice that
const WRIST_MOST = 62 * D; // the furthest a wrist bends off its forearm
const TWIST_MOST = 120 * D; // the furthest a forearm turns over
const TWIST_SHARE = 0.55; // how much of a turned-over hand the forearm carries, the wrist carrying the rest
const ELBOW = [0.42, -0.8, -0.42]; // where an elbow points unless a pose says: out, down and back
const REST_LEAST = 1.1; // seconds the hands are left alone after a gesture, before the personality's pace
const BEND_MOST = [0.58, 66]; // the lowest bend: a share of standing height, and degrees of the trunk
const SIT_DOWN = 1.5; // seconds it takes to sit down or stand up
const FOLD_FULL = 2; // radians a joint bends for its fold shape to be on in full, as in rig/kit-moves.js
const EYE_MOST = [22 * D, 13 * D]; // how far the eyes turn in the head, sideways and up or down

// Keeps a number between two others.
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
// Goes from one number to another.
const mix = (a, b, u) => a + (b - a) * u;
// Starts and stops gently, from 0 to 1.
const ease = (u) => u * u * u * (u * (u * 6 - 15) + 10);
// A bone's name without dots, underscores or capitals.
const plain = (n) => n.toLowerCase().replaceAll(/[._]/g, '');

// A repeatable run of random numbers from 0 to 1, so the same seed moves the same way.
function randomFrom(seed) {
  let s = (Math.floor(seed * 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A slow drift between -1 and 1 that never repeats in step with another one.
function drift(rand) {
  const a = [0, 1, 2].map(() => [rand() * 6.283, 0.75 + rand() * 0.5]);
  return (t) => (Math.sin(t * a[0][1] + a[0][0]) + Math.sin(t * 1.73 * a[1][1] + a[1][0]) * 0.6) / 1.6;
}

// A weight on a spring: pushed, it swings to where it is asked to be and settles there.
function spring(rate, damp) {
  const s = { x: 0, v: 0, to: 0 };
  s.step = (dt) => {
    for (let k = 0; k < 2; k++) {
      s.v += ((s.to - s.x) * rate * rate - 2 * damp * rate * s.v) * (dt / 2);
      s.x += s.v * (dt / 2);
    }
    return s.x;
  };
  return s;
}

// Picks a name from a table of name to weight, never the one just used when there is another.
function pick(table, rand, last) {
  const all = Object.entries(table).filter(([k]) => k !== last);
  if (!all.length) return last;
  let at = rand() * all.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of all) {
    at -= w;
    if (at <= 0) return k;
  }
  return all[0][0];
}

// Gives a person's body its talking movement. root holds the bones; personality is a name from PERSONALITIES or a table
// of the same shape; seed makes two people of one personality differ; reduced keeps only the breathing;
// hands scales how often they gesture (0 never, 1 as written); legs: false leaves walking to the move underneath.
export function talkOn(
  THREE,
  root,
  { personality = 'professional', seed = 1, reduced = false, hands = 1, legs: steps = true } = {},
) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const Q = () => new THREE.Quaternion();
  const E = new THREE.Euler();
  // A turn about the body's own axes in degrees: nod (down is +), turn (to her left is +), tilt (to her right is +).
  const bend = (nod, turn, tilt) => Q().setFromEuler(E.set(nod * D, turn * D, tilt * D, 'YXZ'));

  const J = measureBones(THREE, root);
  if (!J) return null;
  // A page drops what it thinks is out of view by where it stood, so eyes would vanish when someone sits down.
  const skins = [];
  root.traverse((o) => o.isSkinnedMesh && o.frustumCulled && skins.push(o));
  for (const o of skins) o.frustumCulled = false;
  const arms = [armOf(THREE, J, 'l', 1), armOf(THREE, J, 'r', -1)];
  const legs = ['l', 'r'].map((s) => legOf(THREE, J, s));
  const trunk = measureTrunk(THREE, root, J, legs);
  const shoulderX = Math.abs(arms[0].upper.P0.x);
  const hipY = (legs[0].thigh.P0.y + legs[1].thigh.P0.y) / 2;
  const span = arms[0].upper.P0.y - hipY; // hips to shoulders
  const reachLen = arms[0].a + arms[0].b;
  const size = hipY / 0.95; // this body against one whose hips are 95 cm up

  let who = null;
  let rand = randomFrom(seed);
  let drifts = [];
  let time = 0;
  let weight = 1;
  let talking = 0; // eased 0 to 1 while there is speech
  const head = { nod: spring(9, 0.62), turn: spring(6, 0.8), tilt: spring(5, 0.85) };
  const body = { lean: spring(4, 0.9), turn: spring(4, 0.85), side: spring(3.4, 0.9), up: spring(13, 0.45) };
  const lift = spring(10, 0.75); // shoulders
  const voice = { slow: 0, fast: 0, last: -9 };
  const plan = {};
  const bow = spring(4.4, 0.95); // how far an action bends the trunk
  const drop = spring(4.4, 0.95); // and lowers the hips
  const held = {}; // what each hand holds, by side
  const wants = {}; // the chair's and table's heights a page asked for
  J.ground = { P0: V(), P: V(), turned: Q() }; // a place that stays put while the body moves
  for (const l of legs) l.fat = thighThick(trunk, l);
  const posed = { name: 'stand', u: 1, secs: 1, next: '', now: null, from: null, to: null };

  // Chooses who they are. Their first rest pose and timings come from their own table.
  function be(name, newSeed = seed) {
    who = typeof name === 'string' ? PERSONALITIES[name] : name;
    if (!who) throw new Error('No such talking personality: ' + name);
    rand = randomFrom(newSeed);
    drifts = Array.from({ length: 8 }, () => drift(rand));
    Object.assign(plan, {
      side: rand() < 0.5 ? -1 : 1,
      shiftAt: time + 1 + rand() * 2,
      gestureAt: time + 0.3,
      gesture: null,
      lastGesture: '',
      restAt: time + 6 + rand() * 6,
      lookAt: time + 1.5 + rand() * 2,
      look: [0, 0],
      beats: [],
      tiltAt: time,
    });
    setPose(posed.name, true);
    plan.rest = pick(restsNow(), rand, '');
    hold();
    toRest(0.9);
  }

  // Where a pose puts a hand, in the body's own space before the trunk moves. Out from the middle in half shoulder
  // widths, up from the hips to the shoulders, forward from the front of the body in arm lengths.
  function placeOf(k, sx, big) {
    const g = k.fix ? 1 : 0.62 + 0.5 * big;
    const [x, y, z] = k.p.map((v, i) => (k.fix ? v : HOME[i] + (v - HOME[i]) * g));
    const up = hipY + y * span;
    return V(x * shoulderX * sx, up, trunk.front(up) + z * reachLen);
  }

  // The height of the table's top: the one there is, or one that suits the person.
  const tableTop = () => wants.table || hipY * 0.86;

  // Where a resting place that stays put is, in the body's own space.
  function spotOf(k, sx, aim) {
    if (aim) return aim.clone();
    const up = k.spot[1] === 'table' ? tableTop() + 0.025 * size : k.spot[1] * hipY;
    return V(k.spot[0] * shoulderX * sx, up, legs[0].foot.P0.z + k.spot[2] * reachLen);
  }

  // The place a key asks for: on the head, fixed in the room, or carried by the body. A thigh's is found each frame.
  function goalOf(k, sx, big, aim) {
    if (k.head) return headPlace(k, sx);
    if (k.spot) return spotOf(k, sx, aim);
    return k.thigh ? V() : placeOf(k, sx, big);
  }

  // Sets an arm off to a new pose, carrying on smoothly from where the hand is and how fast it is going.
  function send(arm, k, secs, big = 1, aim = null) {
    const sx = arm.sx;
    const dir = (v) => V(v[0] * sx, v[1], v[2]).normalize();
    arm.pose = {
      at: k.spot || k.thigh ? 'ground' : k.at || 'chest',
      thigh: k.thigh,
      lift: k.lift || 0,
      p: goalOf(k, sx, big, aim),
      q: handTurn(arm, dir(k.f), dir(k.n)),
      pole: dir(k.e || ELBOW),
      hand: HANDS[held[sx] ? 'grip' : k.h || 'relaxed'],
      touch: k.touch || 0,
    };
    arm.from = { gap: null, v: arm.v.clone(), q: arm.q.clone(), pole: arm.pole.clone(), curl: arm.curl.slice() };
    arm.t0 = time;
    arm.secs = Math.max(0.16, secs);
  }

  // A place on the head: out, up and forward from the head's joint in head heights.
  function headPlace(k, sx) {
    const u = trunk.headTall;
    return V(k.head[0] * u * sx, J.head.P0.y + k.head[1] * u, J.head.P0.z + k.head[2] * u);
  }

  // The turn that points the fingers along f with the palm facing n.
  function handTurn(arm, f, n) {
    return frame(f, n).multiply(arm.hand0).multiply(arm.hand.R0);
  }
  // A frame of three square directions as a turn.
  function frame(along, toward) {
    return basis(THREE, along, toward);
  }

  // Both hands go to the personality's resting place.
  function toRest(secs = 0.75) {
    const r = RESTS[plan.rest];
    const lead = plan.rest === 'kneel' ? 1 : leadSide();
    for (const arm of arms) {
      const k = arm.sx === lead ? r.lead : r.other || r.lead;
      send(arm, held[arm.sx] ? RESTS.carry.lead : k, secs / who.pace);
    }
  }

  // The side of their leading hand: 1 is the left.
  const leadSide = () => (who.lead === 'L' ? 1 : -1);

  // The resting places that suit the pose they are in, by weight.
  function restsNow() {
    const pose = POSES[posed.name];
    if (!pose.rest) return who.rest;
    const mine = Object.entries(who.rest).filter(([k]) => pose.keep?.includes(k));
    return { ...pose.rest, ...Object.fromEntries(mine) };
  }

  // The gestures they may pick from now: their own and the scene's. One that shows a held thing needs one in the hand.
  function gesturesNow() {
    const all = { ...who.gestures, ...SCENES[plan.scene]?.gestures };
    const holding = held[1] || held[-1];
    return Object.fromEntries(Object.entries(all).filter(([k]) => !MOVES[k].held || holding));
  }

  // Which hand does a gesture: the one that holds the thing when the gesture is about it, else a free one.
  function sideFor(g) {
    const side = leadSide();
    const holding = held[1] ? 1 : held[-1] && -1;
    if (holding) return g.held ? holding : -holding;
    return !g.fixLead && !g.aim && rand() < who.swap ? -side : side;
  }

  // Starts a gesture: which one, which hand leads, and when each of its places comes.
  function begin(name, aim = null) {
    const g = MOVES[name];
    const lead = sideFor(g);
    const big = clamp(who.size * mix(0.85, 1.15, rand()), 0, 1.2);
    plan.gesture = { g, lead, big, aim, k: -1, next: time, start: time, rate: mix(0.9, 1.12, rand()) / who.pace };
    plan.lastGesture = name;
  }

  // Ends a gesture: the body comes back up, and the hands rest until the next one is due.
  function endGesture() {
    const took = time - plan.gesture.start;
    plan.gesture = null;
    plan.look = [0, 0];
    body.lean.to = body.turn.to = lift.to = bow.to = drop.to = 0;
    const every = 60 / (mix(...who.rate, rand()) * Math.max(hands, 0.01));
    plan.gestureAt = time + Math.max(REST_LEAST / who.pace, every * mix(0.6, 1.4, rand()) - took);
    toRest();
  }

  // Sends both arms to one key of a gesture. A hand the gesture does not use leaves a clasp, or stays where it rests,
  // and a hand that holds something keeps hold of it.
  function sendKey(run, key, secs) {
    for (const arm of arms) {
      const mine = arm.sx === run.lead;
      const k = mine ? key.lead : key.other || (key.both && key.lead);
      if (held[arm.sx] && !run.g.held && !run.g.aim) continue;
      if (k) sendTo(arm, k, secs, run.big, mine && run.aim);
      else if (run.k === 0 && !mine && RESTS[plan.rest].pair) send(arm, asideRest(), secs * 1.6);
    }
  }

  // Sends an arm to a key, or to the place the page asked for when the key is the one that goes there.
  function sendTo(arm, k, secs, big, aim) {
    if (aim && k.spot) send(arm, { ...k, f: aim.f }, secs, big, aim.wrist);
    else send(arm, k, secs, big);
  }

  // Where a hand waits when the other one leaves a clasp: on the thigh when they sit, else by the side.
  const asideRest = () => (POSES[posed.name].rest ? RESTS.thighs.lead : RESTS.sides.lead);

  // How far down a height is, from 0 at the hips to 1 at the floor.
  const lowAt = (y) => clamp(1 - y / (0.9 * hipY), 0, 1);

  // Bends down as far as the place the hand goes to needs, or comes back up.
  function bendFor(run, key) {
    if (key.low === undefined) return;
    const wrist = run.aim?.wrist.y ?? 0.14 * hipY;
    const low = key.low * lowAt(wrist) * (1 - sat());
    drop.to = BEND_MOST[0] * low;
    bow.to = key.low * (sat() ? 30 : 8) + BEND_MOST[1] * low;
  }

  // Leans, turns, lifts, tilts, nods or bounces the body with one key of a gesture.
  function moveBody(run, key) {
    const big = 0.5 + run.big * 0.6;
    body.lean.to = (key.lean ?? body.lean.to / big) * big;
    body.turn.to = (key.turn ?? (body.turn.to * run.lead) / big) * run.lead * big;
    lift.to = key.lift ?? lift.to;
    head.nod.v += (key.nod || 0) * 20;
    head.tilt.to = key.tilt === undefined ? head.tilt.to : key.tilt * -run.lead;
    body.up.v -= (key.bounce || 0) * 0.3 * size;
    bendFor(run, key);
    if (key.look) plan.look = [key.look[0] * run.lead, key.look[1]];
    if (key.look) plan.lookAt = time + 3;
  }

  // Moves a running gesture on to its next place.
  function runGesture() {
    const run = plan.gesture;
    if (!run || time < run.next) return;
    swapHands(run);
    run.k++;
    const key = run.g.keys[run.k];
    if (!key) {
      endGesture();
      return;
    }
    const secs = (key.s || PREP) * run.rate;
    sendKey(run, key, secs);
    moveBody(run, key);
    run.next = time + secs + (key.hold || 0) * who.hold;
  }

  // Takes the thing, or lets it go, at the end of the key that says so.
  function swapHands(run) {
    const key = run.g.keys[run.k];
    const thing = run.aim?.thing;
    if (key?.take && thing) carry(thing, { hand: run.lead === 1 ? 'L' : 'R', from: 'there' });
    if (key?.give) letGo(run.aim?.goal);
  }

  // Puts a thing in a hand. From 'there' it is picked up where it stands and settles in the hand on the way up.
  function carry(thing, { hand = who.lead, from = 'hand' } = {}) {
    const side = hand === 'L' ? 1 : -1;
    const arm = arms.find((a) => a.sx === side);
    plan.landing = null;
    const wide = new THREE.Box3().setFromObject(thing).getSize(V());
    arm.hand.b.attach(thing);
    const half = (Math.min(wide.x, wide.z) / 2) * (thing.scale.x / Math.max(1e-6, thing.getWorldScale(V()).x));
    const toPalm = arm.palmAt.clone().addScaledVector(arm.palmWay, half);
    held[side] = {
      thing,
      at: toPalm,
      turn: Q().setFromUnitVectors(Y(THREE), arm.thumbSide),
      u: from === 'hand' ? 1 : 0,
    };
    if (from === 'hand') toRest();
  }

  // Lets go of what is held. It stays where it is, or settles upright at the place it was put.
  function letGo(goal = null) {
    for (const side of [1, -1]) {
      const h = held[side];
      if (!h) continue;
      const room = root.parent || root;
      room.attach(h.thing);
      held[side] = null;
      if (!goal) continue;
      const way = V(0, 0, 1).applyQuaternion(h.thing.quaternion);
      const turn = Q().setFromAxisAngle(Y(THREE), Math.atan2(way.x, way.z));
      plan.landing = { thing: h.thing, at: room.worldToLocal(root.localToWorld(goal.clone())), turn, left: 0.4 };
    }
  }

  // Brings a thing just let go onto its place and stands it up.
  function landThing(land, dt) {
    const share = dt >= land.left ? 1 : 1 - Math.exp(-dt * 14);
    land.thing.position.lerp(land.at, share);
    land.thing.quaternion.slerp(land.turn, share);
    land.left -= dt;
    if (land.left <= 0) plan.landing = null;
  }

  // Keeps a held thing upright on its way down to its place, however the hand turns.
  function upright(h, dt) {
    const inHand = h.thing.parent.getWorldQuaternion(Q()).invert().multiply(root.getWorldQuaternion(Q()));
    h.thing.quaternion.slerp(inHand, 1 - Math.exp(-dt * 6));
  }

  // Settles a thing just picked up into the hand, and one just put down onto its place.
  function settleHeld(dt) {
    if (plan.landing) landThing(plan.landing, dt);
    const low = plan.gesture?.g === ACTIONS.putDown && plan.gesture.k === 0;
    for (const h of [held[1], held[-1]]) {
      if (h && low) upright(h, dt);
      if (!h || low || h.u >= 2) continue;
      const share = h.u >= 1 ? 1 : 1 - Math.exp(-dt * 5);
      h.thing.position.lerp(h.at, share);
      h.thing.quaternion.slerp(h.turn, share);
      h.u += h.u >= 1 ? 1 : dt / 1.5;
    }
  }

  // A stressed word: the hands dip, the head nods and, for some people, the whole body bounces.
  function stress(strength = 1) {
    voice.last = time;
    const s = strength * mix(0.7, 1.2, rand());
    head.nod.v += who.nod * 34 * s;
    body.up.v -= who.bounce * 0.34 * s * size;
    if (plan.gesture && plan.gesture.k >= 0) for (const arm of arms) arm.beat.v -= who.beat * 0.55 * s * size;
    if (rand() < 0.3) head.tilt.to = who.tilt * (rand() < 0.5 ? -1 : 1) * mix(0.5, 1, rand());
  }

  // Finds stressed words: from the times given for the line, or from the voice getting suddenly louder.
  function listen(dt, speaking, level) {
    while (plan.beats.length && plan.beats[0] <= time) {
      plan.beats.shift();
      stress();
    }
    voice.fast += (level - voice.fast) * (1 - Math.exp(-dt * 22));
    voice.slow += (level - voice.slow) * (1 - Math.exp(-dt * 3.2));
    if (plan.timed || !speaking) return;
    if (voice.fast > 0.16 && voice.fast > voice.slow * 1.28 && time - voice.last > 0.34) stress(0.6 + voice.fast * 0.7);
  }

  // Starts the next gesture when its time has come, early enough for it to land on a stressed word.
  function chooseGesture(speaking) {
    if (plan.gesture || posed.u < 1 || !speaking || !hands || time < plan.gestureAt) return;
    const lands = plan.beats.find((b) => b >= time + PREP * 0.8);
    if (lands !== undefined && lands - time > PREP + 0.06) return;
    begin(pick(gesturesNow(), rand, plan.lastGesture));
  }

  // Moves the weight to the other leg, or now and then onto both.
  function shiftWeight() {
    const was = plan.side || rand() - 0.5;
    plan.side = rand() < 0.16 ? 0 : -Math.sign(was) * mix(0.65, 1, rand());
    plan.shiftAt = time + mix(...who.shift, rand());
  }

  // Settles the hands again, mostly the same way and sometimes another.
  function shiftHands() {
    if (rand() > 0.8) plan.rest = pick(restsNow(), rand, plan.rest);
    plan.restAt = time + mix(7, 15, rand());
    toRest(1);
  }

  // Looks away for a moment, as people do to think, or back at the listener.
  function shiftLook(speaking) {
    const away = !plan.look[0] && !plan.look[1] && rand() < who.away * (speaking ? 1.6 : 1);
    const side = rand() < 0.5 ? -1 : 1;
    plan.look = away ? [who.glance[0] * side * mix(0.6, 1, rand()), who.glance[1] * mix(0.6, 1, rand())] : [0, 0];
    plan.lookAt = time + (away ? mix(0.5, 1.5, rand()) : mix(1.2, 4, rand()));
    if (!away && !plan.gesture) head.tilt.to = who.tilt * mix(-1, 1, rand());
  }

  // The small things a standing person does without thinking, each in its own time.
  function liveABit(speaking) {
    if (time > plan.shiftAt) shiftWeight();
    if (time > plan.restAt && !plan.gesture) shiftHands();
    if (time > plan.lookAt && !plan.gesture?.g.aim) shiftLook(speaking);
  }

  // Places the hips over the leg that carries the weight and turns the trunk and head above them.
  function poseTrunk(dt) {
    const calm = reduced ? 0 : 1;
    body.side.to = plan.side * calm;
    const now = posed.now;
    const s = body.side.step(dt) * now.loose;
    const low = drop.step(dt);
    const bent = now.bow + bow.step(dt) + now.hump;
    const breath = Math.sin(time * 1.55) * (0.8 + 0.4 * talking);
    const sway = drifts[0](time * 0.9) * calm;
    const lean = who.lean * talking + body.lean.step(dt) + drifts[1](time * 0.6) * 0.8 * calm;
    const turn = body.turn.step(dt) + drifts[2](time * 0.55) * who.twist * calm;
    const up = clamp(body.up.step(dt), -0.05 * size, 0.02 * size) * now.loose;
    const roll = -s * who.sway * 110; // the hip over the standing leg rides high
    const pelvis = J.pelvis;
    pelvis.P.copy(pelvis.P0);
    pelvis.P.x += (s * who.sway + sway * 0.006 * now.loose) * size;
    pelvis.P.y += up - 0.006 * size * (1 - sat()) + now.dy - low * hipY;
    pelvis.P.z += (drifts[3](time * 0.7) * 0.005 * calm - lean * 0.0012) * size * now.loose + now.dz - low * 0.3 * hipY;
    settle(pelvis, bend(lean * 0.25 + now.tip + bent * 0.45, turn * 0.3 - s * who.sway * 70, -roll));
    settle(J.spine, bend(lean * 0.6 + now.tip * 0.4 + bent * 0.75, turn * 0.6, roll * 0.35), pelvis);
    settle(J.chest, bend(lean - who.chest + breath * 0.45 + bent, turn, roll * 0.55), J.spine);
    lift.step(dt);
    poseHead(dt, calm);
  }

  // Turns the neck and head. The head stays level over a swaying body, and the eyes stay on the listener.
  function poseHead(dt, calm) {
    const wide = who.head * (0.35 + 0.65 * talking) * calm;
    head.turn.to = plan.look[0] * 0.55 + drifts[4](time * 1.1) * 5 * wide;
    head.nod.to = who.chin + plan.look[1] * 0.5 + drifts[5](time * 1.25) * 2.6 * wide;
    const turn = head.turn.step(dt) + body.turn.x * 0.25;
    const nod = clamp(head.nod.step(dt), -16, 18);
    const tilt = head.tilt.step(dt) * calm + drifts[6](time * 0.8) * 1.6 * wide;
    const full = bend(nod + bow.x * 0.8 + posed.now.hump * 0.5, turn, tilt);
    settle(J.neck, J.chest.turned.clone().slerp(full, 0.5), J.chest);
    settle(J.head, full, J.neck);
    const yaw = clamp((plan.look[0] * 1.1 - turn) * D, -EYE_MOST[0], EYE_MOST[0]);
    const pit = clamp((plan.look[1] - nod) * D, -EYE_MOST[1], EYE_MOST[1]);
    plan.eyes = plan.eyes || Q();
    plan.eyes.slerp(full.clone().multiply(Q().setFromEuler(E.set(pit, yaw, 0, 'YXZ'))), 1 - Math.exp(-dt * 30));
    for (const eye of J.eyes) settle(eye, plan.eyes, J.head);
  }

  // Gives a joint its turn from the body's own axes, and its place on the joint it hangs from.
  function settle(j, turned, up = null) {
    j.turned.copy(turned);
    j.Q.copy(turned).multiply(j.R0);
    if (up) j.P.copy(j.P0).sub(up.P0).applyQuaternion(up.turned).add(up.P);
  }

  // Stands both legs under the hips with the feet where they were put: the hips come down if a leg cannot reach.
  function poseLegs() {
    let down = 0;
    const moved = J.pelvis.P.clone().sub(J.pelvis.P0);
    moved.y -= posed.now.dy;
    moved.z -= posed.now.dz;
    for (const [i, l] of legs.entries()) {
      const at = posed.now.legs[i];
      l.hip.copy(l.thigh.P0).sub(J.pelvis.P0).applyQuaternion(J.pelvis.turned).add(J.pelvis.P);
      l.ankle.copy(at.ankle).addScaledVector(moved, at.air); // a foot off the floor goes with the hips
      if (at.air) l.ankle.y += drifts[7](time * 2.1) * 0.006 * size * at.air * (reduced ? 0 : 1);
      const flat = Math.hypot(l.hip.x - l.ankle.x, l.hip.z - l.ankle.z);
      const most = l.reach * (l.a + l.b);
      const tall = Math.sqrt(Math.max(0.01, most * most - flat * flat));
      down = Math.max(down, l.hip.y - l.ankle.y - tall);
    }
    for (const j of [J.pelvis, J.spine, J.chest, J.neck, J.head, ...J.eyes]) j.P.y -= down;
    for (const [i, l] of legs.entries()) {
      const at = posed.now.legs[i];
      l.hip.y -= down;
      const pole = at.pole.clone().applyQuaternion(bend(0, body.turn.x * 0.15, 0));
      limb(l, l.thigh, l.shin, l.hip, l.ankle, pole);
      l.foot.P.copy(l.ankle);
      settle(l.foot, at.foot);
    }
  }

  // Two bones from s to t with the joint between them toward pole. The joint bends only the way it is made to.
  function limb(l, first, second, s, t, pole) {
    const to = t.clone().sub(s);
    const far = clamp(to.length(), Math.abs(l.a - l.b) * 1.2 + 0.02, (l.a + l.b) * 0.9995);
    to.normalize();
    const side = pole.clone().addScaledVector(to, -pole.dot(to)).normalize();
    const c = (l.a * l.a + far * far - l.b * l.b) / (2 * l.a * far);
    const u = to
      .clone()
      .multiplyScalar(c)
      .addScaledVector(side, Math.sqrt(Math.max(0, 1 - c * c)));
    const mid = s.clone().addScaledVector(u, l.a);
    const end = s.clone().addScaledVector(to, far);
    const f = end.clone().sub(mid).normalize();
    first.P.copy(s);
    second.P.copy(mid);
    settle(first, frame(u, side).multiply(l.first0));
    settle(second, frame(f, side).multiply(l.second0));
    return { mid, end, f };
  }

  // Where the trunk has carried a point that was fixed to it, by the part of the body the pose belongs to.
  function carried(p, at) {
    const j = J[at];
    return p.clone().sub(j.P0).applyQuaternion(j.turned).add(j.P);
  }

  // How deep a point is inside a thigh when the legs are folded, and the way out.
  function legInside(p, spare) {
    let worst = null;
    for (const l of legs) {
      const way = l.shin.P.clone().sub(l.hip);
      const u = clamp(p.clone().sub(l.hip).dot(way) / way.lengthSq(), 0, 1);
      const out = p.clone().sub(l.hip).addScaledVector(way, -u);
      const deep = l.fat * mix(1, 0.72, u) + spare * 0.5 - out.length();
      if (deep > 0 && (!worst || deep > worst.deep)) worst = { deep, out: out.add(V(0, 0.01, 0)).normalize() };
    }
    return worst;
  }

  // How deep a point is inside the trunk as it stands now, and the way out.
  function inside(p, spare) {
    const back = (j) => p.clone().sub(j.P).applyQuaternion(j.turned.clone().invert()).add(j.P0);
    const u = clamp((p.y - hipY) / (span * 0.7), 0, 1);
    const at = back(J.pelvis).lerp(back(J.chest), u);
    const folded = Math.max(sat(), drop.x * 2);
    if (folded > 0.15) {
      const leg = legInside(p, spare);
      const deep = at.y < hipY ? null : trunk.depth(at, spare);
      return !deep || (leg && leg.deep > deep.deep) ? leg : deep;
    }
    const low = clamp((hipY - p.y) / (span * 0.25), 0, 1);
    if (low > 0) {
      // below the hips a skirt or coat goes with the thighs, which lean from the hips to feet that stay put
      const foot = legs[0].foot.P0.y;
      const share = clamp((p.y - foot) / (hipY - foot), 0, 1);
      at.lerp(p.clone().addScaledVector(J.pelvis.P.clone().sub(J.pelvis.P0), -share), low);
    }
    return trunk.depth(at, spare);
  }

  // How far a hand swings out on its way: a little forward, and round the body when the straight way goes through.
  function bowOf(goal, gap) {
    const bow = V(0, 0, gap.length() * 0.16);
    let deepest = 0;
    for (const u of [0.25, 0.5, 0.75]) {
      const d = inside(goal.clone().addScaledVector(gap, u).addScaledVector(bow, 0.8), 0.09 * size);
      if (!d || d.deep <= deepest) continue;
      deepest = d.deep;
      bow.z += d.deep * 0.9;
      bow.x += d.out.x * d.deep * 0.5;
    }
    return bow;
  }

  // A wrist's place on top of a thigh: whose, how far along and how far to its outer side.
  function onThigh(arm, k) {
    const [whose, along, aside] = k.thigh;
    const own = legs[(arm.sx === 1) === (whose === 1) ? 0 : 1];
    const l = (whose === 'top' && legs[posed.to.top]) || own;
    const way = l.shin.P.clone().sub(l.hip);
    const up = V(0, 1, 0)
      .addScaledVector(way, -way.y / way.lengthSq())
      .normalize();
    const side = way.clone().cross(up).normalize().multiplyScalar(-arm.sx);
    return l.hip
      .clone()
      .addScaledVector(way, along)
      .addScaledVector(up, l.fat * mix(1, 0.72, along) + arm.b * 0.16 + k.lift * size)
      .addScaledVector(side, aside * l.fat);
  }

  // Works out where a hand should be this frame: its pose, carried by the body, reached smoothly from where it was.
  function handGoal(arm, dt) {
    const k = arm.pose;
    const goal = k.thigh ? onThigh(arm, k) : carried(k.p, k.at);
    const turnAt = J[k.at].turned;
    const q = turnAt.clone().multiply(k.q);
    const from = arm.from;
    if (!from.gap) {
      from.gap = arm.way.clone().sub(goal);
      from.home = arm.way.clone().sub(J.chest.P).applyQuaternion(J.chest.turned.clone().invert()).add(J.chest.P0);
      from.q = arm.q.clone().multiply(q.clone().invert());
      arm.secs = Math.max(arm.secs, from.gap.length() / (FASTEST * size));
      from.bow = bowOf(goal, from.gap);
    }
    from.gap.copy(carried(from.home, 'chest')).sub(goal); // where it set off from goes with the body
    const u = clamp((time - arm.t0) / arm.secs, 0, 1);
    const left = 1 - ease(u);
    const p = goal.clone().addScaledVector(from.gap, left);
    p.addScaledVector(from.v, arm.secs * u * (1 - u) ** 3); // the speed it had runs out
    p.addScaledVector(from.bow, Math.sin(Math.PI * ease(u)));
    arm.v
      .copy(p)
      .sub(arm.way)
      .divideScalar(dt)
      .clampLength(0, 3 * size);
    arm.way.copy(p);
    arm.beat.step(dt);
    p.y += arm.beat.x;
    const life = reduced ? 0 : 0.006 * size * (1 - k.touch);
    p.x += drifts[7](time * 1.3 + arm.sx) * life;
    p.y += drifts[6](time * 1.5 - arm.sx) * life;
    arm.q.copy(Q().slerp(from.q, left).multiply(q));
    arm.pole
      .copy(from.pole)
      .lerp(k.pole, 1 - left)
      .normalize();
    k.hand.forEach((c, i) => (arm.curl[i] = mix(from.curl[i], c, 1 - left)));
    return p;
  }

  // The places on a hand that must stay clear of the body: the wrist, the knuckles, and the fingertips as curled now.
  function feelers(arm) {
    const held = arm.q.clone().multiply(arm.hand0Inv);
    const at = (along, toward) => V(along, toward, 0).multiplyScalar(arm.long).applyQuaternion(held);
    // the ring finger: in a soft hand it curls in the furthest of the long ones
    const a = arm.curl[6] * D;
    const b = a + arm.curl[7] * D;
    const c = b + arm.curl[8] * D;
    const [x1, y1] = [0.5 + 0.26 * Math.cos(a), 0.26 * Math.sin(a)];
    const [x2, y2] = [x1 + 0.17 * Math.cos(b), y1 + 0.17 * Math.sin(b)];
    return [
      [V(), arm.b * 0.16],
      [at(0.5, 0), arm.b * 0.14],
      [at(x1, y1), arm.b * 0.1],
      [at(x2, y2), arm.b * 0.1],
      [at(x2 + 0.14 * Math.cos(c), y2 + 0.14 * Math.sin(c)), arm.b * 0.1],
    ];
  }

  // Moves a hand out of the trunk until every feeler is clear.
  function clearHand(arm, aim, dt) {
    const p = aim.clone();
    const feel = feelers(arm);
    for (let round = 0; round < 5; round++) {
      let worst = null;
      for (const [off, spare] of feel) {
        const d = inside(p.clone().add(off), spare);
        if (d && (!worst || d.deep > worst.deep)) worst = d;
      }
      if (!worst) break;
      p.addScaledVector(worst.out, worst.deep);
    }
    arm.push.lerp(p.sub(aim), 1 - Math.exp(-dt * 16)); // eased, so a hand slides round the body and never jumps
    return aim.clone().add(arm.push);
  }

  // Reaches one arm to its hand, with the elbow swung out until the forearm is clear of the body.
  function poseArm(arm, dt) {
    const p = clearHand(arm, handGoal(arm, dt), dt);
    const s = arm.upper.P0.clone();
    s.y += (lift.x * 0.03 + Math.sin(time * 1.55 - 0.3) * 0.0015 + who.shoulders * 0.012) * size;
    const shoulder = carried(s, 'chest');
    const pole = arm.pole.clone().applyQuaternion(J.chest.turned);
    let got = null;
    for (let round = 0; round < 3; round++) {
      got = limb(arm, arm.upper, arm.fore, shoulder, p, pole);
      const d = forearmInside(arm, got);
      if (!d) break;
      pole.addScaledVector(d.out, (d.deep / arm.a) * 2.2).normalize();
    }
    arm.p.copy(got.end);
    turnWrist(arm, got.f);
    curl(arm);
  }

  // How deep the elbow or forearm is in the trunk.
  function forearmInside(arm, got) {
    let worst = null;
    for (const u of [0, 0.35, 0.7]) {
      const d = inside(got.mid.clone().lerp(got.end, u), arm.thick * (1 - u * 0.3));
      if (d && (!worst || d.deep > worst.deep)) worst = d;
    }
    return worst;
  }

  // Turns the hand over, sharing the turn with the forearm as an arm does, and stops the wrist where wrists stop.
  function turnWrist(arm, f) {
    const straight = arm.fore.turned.clone().multiply(arm.hand.R0);
    const d = arm.q.clone().multiply(straight.invert());
    let twist = 2 * Math.atan2(d.x * f.x + d.y * f.y + d.z * f.z, d.w);
    while (twist - arm.twist > Math.PI) twist -= 2 * Math.PI;
    while (twist - arm.twist < -Math.PI) twist += 2 * Math.PI;
    const over = clamp(twist, -TWIST_MOST, TWIST_MOST);
    arm.twist = over;
    const roll = (a) => Q().setFromAxisAngle(f, a);
    const swing = d.multiply(roll(-twist));
    if (swing.w < 0) swing.set(-swing.x, -swing.y, -swing.z, -swing.w);
    const off = 2 * Math.acos(clamp(swing.w, -1, 1));
    if (off > WRIST_MOST) swing.slerp(Q(), 1 - WRIST_MOST / off);
    const straightNow = arm.fore.turned.clone();
    settle(arm.fore, roll(over * TWIST_SHARE).multiply(straightNow));
    arm.hand.P.copy(arm.p);
    settle(arm.hand, swing.multiply(roll(over)).multiply(straightNow));
  }

  // Bends the fingers and thumb into the hand's shape.
  function curl(arm) {
    for (const fi of arm.fingers) fi.q.setFromAxisAngle(fi.axis, arm.curl[fi.slot] * D).multiply(fi.j.q0);
  }

  // Writes the pose onto the bones, over the move underneath by the layer's weight.
  function write() {
    const put = (b, q) => (weight >= 1 ? b.quaternion.copy(q) : b.quaternion.slerp(q, weight));
    const q = Q();
    for (const j of steps ? J.all : J.above) {
      q.copy(j.up ? j.up.Q : J.base.q)
        .invert()
        .multiply(j.Q);
      put(j.b, q);
    }
    for (const arm of arms) {
      for (const fi of arm.fingers) put(fi.j.b, fi.q);
      const at = arm.upper.P.clone().sub(J.chest.P).applyQuaternion(J.chest.Q.clone().invert());
      arm.upper.b.position.lerp(at, weight);
    }
    const at = J.pelvis.P.clone().sub(J.base.p).applyQuaternion(J.base.q.clone().invert());
    if (steps) J.pelvis.b.position.lerp(at.divideScalar(J.base.s), weight);
    for (const h of J.helpers) {
      const d = h.q0.clone().invert().multiply(h.src.quaternion);
      h.b.quaternion.copy(h.q0).multiply(Q().slerp(d, 0.5));
    }
    for (const f of J.folds) {
      const turned = (2 * Math.acos(Math.min(1, Math.abs(f.q0.dot(f.b.quaternion))))) / FOLD_FULL;
      f.o.morphTargetInfluences[f.i] = Math.min(1, turned) ** 2;
    }
  }

  // How much of them is sitting or kneeling, 0 to 1.
  const sat = () => posed.now.sat;

  // Where the hips and feet go in a pose, for this body and the chair it was given.
  function solve(name) {
    const pose = POSES[name];
    const [l] = legs;
    const seat = wants.seat ? wants.seat + l.fat : l.foot.P0.y + l.b * 0.98;
    const tall = { seat, knee: l.a + l.fat * 0.75 }[pose.hips] ?? hipY * (pose.hips ?? 1);
    const back = pose.hips === undefined ? 0 : l.foot.P0.z - (pose.back || 0) * l.a - l.thigh.P0.z;
    const out = { dy: tall - hipY, dz: back, tip: pose.tip || 0, bow: pose.bow || 0, hump: 0, loose: pose.loose ?? 1 };
    if (pose.rest?.table) out.bow += clamp(0.86 - tableTop() / hipY, 0, 0.3) * 110; // a low table bends them further
    out.sat = clamp((1 - tall / hipY) * 4, 0, 1);
    out.legs = legs.map((leg, i) => solveLeg(leg, pose.legs?.[i ? 'r' : 'l'], out));
    out.top = out.legs.findIndex((x) => x.over);
    return out;
  }

  // One leg of a pose: where its ankle is, where its knee points and how its foot is turned.
  function solveLeg(l, want, hips) {
    const sx = Math.sign(l.thigh.P0.x);
    if (!want?.air) {
      const ankle = l.foot.P0.clone();
      ankle.x = want ? want.flat[0] * l.thigh.P0.x : ankle.x * who.stance;
      ankle.z += want ? want.flat[1] * l.b : 0;
      const open = (want?.turn || 0) * sx;
      const turned = bend(0, want?.turn || 0, 0);
      return { ankle, pole: l.pole.clone().applyQuaternion(bend(0, open * sx * 0.6, 0)), foot: turned, air: 0 };
    }
    const dir = (v) => V(v[0] * sx, v[1], v[2]).normalize();
    const thigh = dir(want.air.thigh);
    if (want.over) thigh.y = (want.rest * l.fat) / l.a;
    thigh.normalize();
    const hip = l.thigh.P0.clone().add(V(0, hips.dy, hips.dz));
    const ankle = hip.addScaledVector(thigh, l.a).addScaledVector(dir(want.air.shin), l.b);
    const [down, out, tipped] = want.air.foot;
    return { ankle, pole: thigh, foot: bend(down, out * sx, tipped * sx), air: 1, over: want.over };
  }

  // The next pose on the way: crossed legs are crossed and uncrossed sitting down, never on the way up.
  function stepTo(name) {
    const [here, there] = [POSES[posed.name], POSES[name]];
    if (there.via && !sat()) return there.via;
    return here.via && posed.name !== name && there.hips !== here.hips ? here.via : name;
  }

  // Goes into a pose: at once, or as a person does it, through sitting first when the legs then cross.
  function setPose(name, atOnce = false) {
    if (!POSES[name]) throw new Error('No such pose: ' + name);
    const first = atOnce ? name : stepTo(name);
    posed.next = first === name ? '' : name;
    posed.from = posed.now || solve(first);
    posed.to = solve(first);
    if (posed.to.top < 0) posed.to.top = posed.from.top;
    posed.name = first;
    const far = Math.abs(posed.to.dy - posed.from.dy) / hipY;
    posed.secs = (far > 0.15 ? SIT_DOWN : 1.1) / mix(1, who.pace, 0.4);
    posed.u = atOnce ? 1 : 0;
    posed.bend = far * 62;
    if (atOnce) posed.now = posed.to;
    else {
      plan.gesture = null;
      body.lean.to = body.turn.to = lift.to = bow.to = drop.to = 0;
      plan.rest = pick(restsNow(), rand, '');
      toRest(posed.secs * 0.9);
    }
  }

  // Carries the hips and feet from one pose to the next. Sitting and standing up lean the trunk over the feet.
  function movePose(dt) {
    if (posed.u >= 1) return;
    posed.u = Math.min(1, posed.u + dt / posed.secs);
    const [a, b, u] = [posed.from, posed.to, ease(posed.u)];
    const arc = Math.sin(Math.PI * u);
    const now = { ...b, hump: posed.bend * arc };
    for (const k of ['dy', 'dz', 'tip', 'bow', 'loose', 'sat']) now[k] = mix(a[k], b[k], u);
    now.legs = a.legs.map((from, i) => stepLeg(from, b.legs[i], u, arc));
    posed.now = now;
    if (posed.u < 1) return;
    posed.now = b;
    if (posed.next) setPose(posed.next);
    else plan.gestureAt = Math.max(plan.gestureAt, time + 0.6);
  }

  // One leg between two poses: a foot that goes somewhere is picked up, and one that crosses over goes round in front.
  function stepLeg(from, to, u, arc) {
    const ankle = from.ankle.clone().lerp(to.ankle, u);
    const far = from.ankle.distanceTo(to.ankle);
    const over = from.over || to.over ? 1 : 0;
    if (far > 0.01 * size) ankle.y += arc * (over ? 0.2 : Math.min(0.05, far * 0.5)) * size;
    ankle.z += arc * over * 0.16 * size;
    return {
      ankle,
      pole: from.pole.clone().lerp(to.pole, u).normalize(),
      foot: from.foot.clone().slerp(to.foot, u),
      air: mix(from.air, to.air, u),
      over: to.over,
    };
  }

  // Does one action or gesture now. at: a place in the body's own space for the hand to go to; thing: what it picks up
  // or puts down, found by itself when at is left out.
  function act(name, { at = null, thing = null } = {}) {
    if (!MOVES[name]) return;
    let aim = null;
    const g = MOVES[name];
    if (at || thing) {
      const side = sideFor(g);
      const wide = thing && !g.held ? new THREE.Box3().setFromObject(thing) : null;
      const goal = at ? at.clone() : root.worldToLocal(wide.getCenter(V()));
      const half = wide ? wide.getSize(V()).x / 2 : 0.04 * size;
      const arm = arms.find((a) => a.sx === side);
      const f = [-0.1, -0.75 * lowAt(goal.y), 0.85]; // the hand points down to the floor and levels out at a table
      const way = V(f[0] * side, f[1], f[2]).normalize();
      const wrist = goal
        .clone()
        .addScaledVector(way, -arm.b * 0.42)
        .add(V(side * half, 0, 0));
      aim = { thing, goal, f, wrist };
    }
    begin(name, aim);
    if (reduced) plan.gesture = null;
  }

  // One frame. speaking: is there a voice now; level: how loud it is, 0 to 1.
  function update(dt, { speaking = false, level = 0 } = {}) {
    const step = clamp(dt, 0, 0.05);
    if (!step) return;
    time += step;
    plan.speaking = speaking;
    talking += ((speaking ? 1 : 0) - talking) * (1 - Math.exp(-step * 2.5));
    if (!reduced) {
      listen(step, speaking, level);
      liveABit(speaking);
      chooseGesture(speaking);
      runGesture();
    }
    movePose(step);
    settleHeld(step);
    poseTrunk(step);
    poseLegs();
    for (const arm of arms) poseArm(arm, step);
    if (weight > 0) write();
  }

  // Tells it when the stressed words of a new line come, in seconds from now, so hands land on them.
  function line({ beats = [] } = {}) {
    plan.beats = beats.map((b) => time + b).sort((a, b) => a - b);
    plan.timed = beats.length > 0;
    plan.gestureAt = Math.min(plan.gestureAt, time + 0.2);
  }

  // Puts what they hold into the second hand, and takes it away when they become someone who holds nothing.
  function hold() {
    if (plan.prop) plan.prop.removeFromParent();
    plan.prop = null;
    if (who.prop !== 'mic') return;
    const arm = arms.find((a) => a.sx !== (who.lead === 'L' ? 1 : -1));
    plan.prop = micFor(THREE, arm, size);
    arm.hand.b.add(plan.prop);
  }

  be(personality);
  for (const arm of arms) startArm(arm);
  return {
    update,
    line,
    be,
    act,
    gesture: act,
    // Goes into a pose from POSES. seat and table: the heights of the chair and table there are, in metres.
    pose: (name, { seat, table, atOnce = false } = {}) => {
      Object.assign(wants, { seat, table });
      setPose(name, atOnce || reduced);
      if (atOnce || reduced) plan.rest = pick(restsNow(), rand, '');
      if (atOnce || reduced) toRest(0.3);
    },
    // Takes up a job from SCENES: its pose, and its gestures beside their own. No name goes back to just talking.
    scene: (name = '', options = {}) => {
      plan.scene = SCENES[name] ? name : '';
      if (plan.scene) setPose(SCENES[name].pose, options.atOnce || reduced);
    },
    carry,
    letGo,
    hands: (often) => {
      hands = Math.max(0, often);
    },
    // Where the seat's top is under them, its height and how far forward its middle is, and the same for a table.
    get seat() {
      const table = { table: tableTop(), tableZ: legs[0].foot.P0.z + 0.75 * reachLen };
      return { height: hipY + posed.to.dy - legs[0].fat, z: legs[0].thigh.P0.z + posed.to.dz, ...table };
    },
    rest: (name) => {
      if (RESTS[name]) plan.rest = name;
      toRest();
    },
    stop: () => {
      for (const o of skins) o.frustumCulled = true;
      plan.prop?.removeFromParent();
      letGo();
    },
    weight: (w) => {
      weight = clamp(w, 0, 1);
    },
    inside,
    get doing() {
      return plan.gesture ? plan.lastGesture : plan.rest;
    },
    // True while they are in the middle of a gesture or an action, or on the way to another pose.
    get busy() {
      return !!plan.gesture || posed.u < 1 || !!plan.landing;
    },
    get posture() {
      return posed.next || posed.name;
    },
  };

  // Puts an arm straight into its resting pose, so the first frame is not a swing out of the build pose.
  function startArm(arm) {
    arm.p.copy(arm.pose.p);
    arm.way.copy(arm.pose.p);
    arm.q.copy(arm.pose.q);
    arm.pole.copy(arm.pose.pole);
    arm.curl = arm.pose.hand.slice();
    arm.from = { gap: null, v: V(), q: arm.q.clone(), pole: arm.pole.clone(), curl: arm.curl.slice() };
  }
}

// Finds the kit's bones and how each stands in the body's own space when the body is at rest.
function measureBones(THREE, root) {
  const bones = {};
  root.traverse((o) => {
    if (o.isBone && !(plain(o.name) in bones)) bones[plain(o.name)] = o;
  });
  const need = ['pelvis', 'spine', 'chest', 'neck', 'head'];
  for (const s of ['l', 'r']) need.push(...['thigh', 'shin', 'foot', 'upperarm', 'forearm', 'hand'].map((n) => n + s));
  if (need.some((n) => !bones[n])) return null;
  const rest = restPlaces(THREE, root, bones);
  const made = new Map();
  // One joint: its rest place and turn, and where it is now.
  const joint = (n) => {
    const b = bones[n];
    if (!b) return null;
    if (made.has(b)) return made.get(b);
    const r = rest(b);
    const j = { n, b, P0: r.p, R0: r.q, q0: r.local, P: r.p.clone(), Q: r.q.clone(), turned: new THREE.Quaternion() };
    made.set(b, j);
    return j;
  };
  const J = { bones, joint, all: need.map(joint), eyes: ['eyeballl', 'eyeballr'].map(joint).filter(Boolean) };
  for (const n of ['pelvis', 'spine', 'chest', 'neck', 'head']) J[n] = joint(n);
  J.all.push(...J.eyes);
  J.above = J.all.filter((j) => !/^(pelvis|thigh|shin|foot)/.test(j.n));
  for (const j of J.all) j.up = made.get(j.b.parent) || null;
  const b = rest(J.pelvis.b.parent);
  J.base = { p: b.p, q: b.q, s: b.s };
  J.helpers = helpersOf(bones, rest);
  J.folds = foldsOf(root, J.all);
  return J;
}

// The shapes named bend_<bone> that tuck a deep fold's skin in under the clothes, each with the bone that brings it on.
function foldsOf(root, joints) {
  const out = [];
  root.traverse((o) => {
    for (const [k, i] of Object.entries(o.morphTargetDictionary || {})) {
      const j = k.startsWith('bend_') && joints.find((x) => x.n === plain(k.slice(5)));
      if (j) out.push({ o, i, b: j.b, q0: j.q0 });
    }
  });
  return out;
}

// The small skin bones that turn half as far as the bone they follow, so a hip, knee or elbow bends round.
function helpersOf(bones, rest) {
  const out = [];
  for (const s of ['l', 'r'])
    for (const [h, src] of [
      ['hip', 'thigh'],
      ['knee', 'shin'],
      ['elbow', 'forearm'],
    ])
      if (bones[h + s]) out.push({ b: bones[h + s], q0: rest(bones[h + s]).local, src: bones[src + s] });
  return out;
}

// Reads rest places from the skin's own bind pose, so it does not matter what move is playing when this is called.
function restPlaces(THREE, root, bones) {
  let skin = null;
  root.traverse((o) => {
    if (!skin && o.isSkinnedMesh && o.skeleton.bones.includes(bones.pelvis)) skin = o;
  });
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  // A bone's rest matrix in the body's space: from the skin, or from where it stands for a bone with no skin.
  const matrix = (b) => {
    const i = skin ? skin.skeleton.bones.indexOf(b) : -1;
    if (i < 0) return toRoot.clone().multiply(b.matrixWorld);
    return toRoot
      .clone()
      .multiply(skin.matrixWorld)
      .multiply(skin.bindMatrix.clone().invert())
      .multiply(skin.skeleton.boneInverses[i].clone().invert());
  };
  return (b) => {
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    matrix(b).decompose(p, q, s);
    const up = new THREE.Quaternion();
    if (b.parent) matrix(b.parent).decompose(new THREE.Vector3(), up, new THREE.Vector3());
    return { p, q, s: s.x, local: up.invert().multiply(q) };
  };
}

// One arm: its bones and lengths, which way its palm faces and how its fingers curl.
function armOf(THREE, J, s, sx) {
  const [upper, fore, hand] = ['upperarm', 'forearm', 'hand'].map((n) => J.joint(n + s));
  const arm = { sx, upper, fore, hand, a: upper.P0.distanceTo(fore.P0), b: fore.P0.distanceTo(hand.P0) };
  const u = fore.P0.clone().sub(upper.P0).normalize();
  const f = hand.P0.clone().sub(fore.P0).normalize();
  const bendOf = f.clone().addScaledVector(u, -f.dot(u));
  const side = bendOf.length() > 0.06 ? bendOf.negate() : new THREE.Vector3(0, 0, -1);
  arm.first0 = basis(THREE, u, side).invert();
  arm.second0 = basis(THREE, f, side).invert();
  const at = (n) => J.joint(n + s)?.P0;
  const along = (at('finger21') || at('finger11') || hand.P0.clone().add(f)).clone().sub(hand.P0).normalize();
  const across = at('finger11') && at('finger41') ? at('finger11').clone().sub(at('finger41')) : null;
  const palm = across ? along.clone().cross(across).multiplyScalar(sx) : new THREE.Vector3(-sx, 0, 0);
  palm.addScaledVector(along, -palm.dot(along)).normalize();
  arm.hand0 = basis(THREE, along, palm).invert();
  arm.hand0Inv = hand.R0.clone()
    .invert()
    .multiply(basis(THREE, along, palm));
  arm.fingers = fingersOf(THREE, J, s, palm);
  const palmAt = hand.P0.clone()
    .addScaledVector(along, arm.b * 0.36)
    .addScaledVector(palm, arm.b * 0.1);
  const toHand = hand.R0.clone().invert();
  arm.palmWay = palm.clone().applyQuaternion(toHand);
  arm.palmAt = palmAt.sub(hand.P0).applyQuaternion(toHand);
  arm.thumbSide = along.clone().cross(palm).multiplyScalar(-sx).applyQuaternion(toHand);
  const tip = at('finger23');
  arm.long = tip ? tip.distanceTo(hand.P0) * 1.15 : arm.b * 0.7;
  arm.thick = arm.b * 0.2;
  for (const k of ['p', 'v', 'pole', 'push', 'way']) arm[k] = new THREE.Vector3();
  arm.q = new THREE.Quaternion();
  arm.curl = HANDS.relaxed.slice();
  arm.twist = 0;
  arm.beat = spring(13, 0.5);
  arm.p.copy(hand.P0);
  return arm;
}
// Straight up.
const Y = (THREE) => new THREE.Vector3(0, 1, 0);

// A frame of three square directions as a turn: one along a bone, one as near `toward` as it can be.
function basis(THREE, along, toward) {
  const t = toward.clone().addScaledVector(along, -toward.dot(along)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, t, along.clone().cross(t)));
}

// A plain handheld microphone, sized and placed for one hand: the handle in the grip, the head at the thumb's side.
function micFor(THREE, arm, size) {
  const mic = new THREE.Group();
  mic.name = 'prop_mic';
  const part = (shape, colour, rough, y) => {
    const m = new THREE.Mesh(
      shape,
      new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: 0.5 }),
    );
    m.position.y = y * size;
    mic.add(m);
  };
  part(new THREE.CylinderGeometry(0.014 * size, 0.011 * size, 0.17 * size, 16), 0x17171b, 0.5, 0.0);
  part(new THREE.CylinderGeometry(0.019 * size, 0.016 * size, 0.014 * size, 16), 0xb9bcc6, 0.3, 0.088);
  part(new THREE.SphereGeometry(0.025 * size, 18, 14), 0x7d808a, 0.75, 0.112);
  mic.position.copy(arm.palmAt);
  mic.quaternion.setFromUnitVectors(Y(THREE), arm.thumbSide);
  return mic;
}

// Each finger joint with the axis it curls about. Slots 0 to 11 are the four fingers by joint, 12 to 14 the thumb.
function fingersOf(THREE, J, s, palm) {
  const out = [];
  for (let f = 0; f < 5; f++) {
    const names = [1, 2, 3].map((k) => (f < 4 ? `finger${f + 1}${k}` : `thumb${k}`) + s);
    const js = names.map(J.joint).filter(Boolean);
    js.forEach((j, k) => {
      const next = js[k + 1] || j;
      const prev = js[k + 1] ? j : js[k - 1] || j;
      const along = next.P0.clone().sub(prev.P0).normalize();
      const toward = f < 4 ? palm : thumbWay(js, palm);
      const axis = along.clone().cross(toward).normalize();
      const up = j.R0.clone().multiply(j.q0.clone().invert()); // the turn of the bone it hangs from
      out.push({ j, slot: f * 3 + k, axis: axis.applyQuaternion(up.invert()), q: j.q0.clone() });
    });
  }
  return out;
}

// A thumb folds toward the little finger's side as well as the palm: the way its own joints already bend.
function thumbWay(js, palm) {
  if (js.length < 3) return palm;
  const a = js[1].P0.clone().sub(js[0].P0).normalize();
  const b = js[2].P0.clone().sub(js[1].P0).normalize();
  const k = b.addScaledVector(a, -b.dot(a));
  return k.length() < 0.08 ? palm : k.normalize();
}

// How thick a thigh is half way down, from the trunk's own measure. A skirt is wider than the leg, so it is kept to
// what a leg can be.
function thighThick(trunk, l) {
  const mid = (l.thigh.P0.y + l.shin.P0.y) / 2;
  return clamp(trunk.wide(mid) - Math.abs(l.thigh.P0.x + l.shin.P0.x) / 2, l.a * 0.15, l.a * 0.2);
}

// One leg: its bones and lengths, where its knee points and how straight it may stand.
function legOf(THREE, J, s) {
  const [thigh, shin, foot] = ['thigh', 'shin', 'foot'].map((n) => J.joint(n + s));
  const l = { thigh, shin, foot, a: thigh.P0.distanceTo(shin.P0), b: shin.P0.distanceTo(foot.P0) };
  l.pole = new THREE.Vector3(Math.sign(thigh.P0.x) * 0.12, 0, 1);
  l.first0 = basis(THREE, shin.P0.clone().sub(thigh.P0).normalize(), l.pole).invert();
  l.second0 = basis(THREE, foot.P0.clone().sub(shin.P0).normalize(), l.pole).invert();
  l.reach = clamp(thigh.P0.distanceTo(foot.P0) / (l.a + l.b), 0.985, 0.9985);
  l.hip = new THREE.Vector3();
  l.ankle = new THREE.Vector3();
  return l;
}

// Widens the rows a skin edge crosses, so a coarse mesh with few points is measured as well as a fine one.
function widen(rows, low, top, a, b) {
  const row = (y) => ((y - low) / (top - low)) * BINS - 0.5;
  const [lo, hi] = a.y < b.y ? [a, b] : [b, a];
  for (let i = Math.max(0, Math.ceil(row(lo.y))); i <= Math.min(BINS - 1, row(hi.y)); i++) {
    const u = (i - row(lo.y)) / Math.max(1e-6, row(hi.y) - row(lo.y));
    const r = rows[i];
    r.x = Math.max(r.x, Math.abs(mix(lo.x, hi.x, u)));
    r.f = Math.max(r.f, mix(lo.z, hi.z, u));
    r.b = Math.min(r.b, mix(lo.z, hi.z, u));
  }
}

// Visits the triangle edges of one skinned part whose two ends are both held by the bones asked for.
function eachEdge({ o, at, bone }, holds, visit) {
  const held = bone.map(holds);
  const index = o.geometry.index;
  for (let t = 0; t < (index ? index.count : at.length); t++) {
    const next = t % 3 === 2 ? t - 2 : t + 1;
    const [a, b] = index ? [index.getX(t), index.getX(next)] : [t, next];
    if (held[a] && held[b]) visit(at[a], at[b]);
  }
}

// Measures how wide and deep the trunk is at each height, clothes and all, so hands can stay outside it.
function measureTrunk(THREE, root, J, legs) {
  const core = new Set([J.pelvis, J.spine, J.chest, ...legs.map((l) => l.thigh)].map((j) => j.b));
  const soft = new Set(J.helpers.filter((h) => legs.some((l) => l.thigh.b === h.src)).map((h) => h.b));
  const low = (legs[0].shin.P0.y + legs[0].thigh.P0.y) / 2;
  const top = J.neck.P0.y;
  const rows = Array.from({ length: BINS }, () => ({ x: 0, f: -9, b: 9 }));
  const face = { top: -9 };
  for (const part of skinPoints(THREE, root)) {
    if (!/hair|visor|hat/i.test(part.o.name))
      part.at.forEach((p, i) => {
        if (part.bone[i] === J.head.b) face.top = Math.max(face.top, p.y);
      });
    eachEdge(
      part,
      (b) => core.has(b) || soft.has(b),
      (a, b) => widen(rows, low, top, a, b),
    );
  }
  for (let i = 1; i < BINS; i++) if (!rows[i].x) rows[i] = rows[i - 1];
  const shoulder = Math.abs(J.joint('upperarml').P0.x);
  const waist = mix(legs[0].thigh.P0.y, J.joint('upperarml').P0.y, 0.4);
  rows.forEach((r, i) => {
    if (low + ((i + 0.5) / BINS) * (top - low) > waist) r.x = Math.min(r.x, shoulder * 1.15); // not the upper arms
  });
  // The trunk at one height, between the two rows it falls among.
  const row = (y) => {
    const v = clamp(((y - low) / (top - low)) * BINS - 0.5, 0, BINS - 1.001);
    const a = rows[Math.floor(v)];
    const b = rows[Math.floor(v) + 1];
    const u = v % 1;
    return { x: mix(a.x, b.x, u), f: mix(a.f, b.f, u), b: mix(a.b, b.b, u) };
  };
  return {
    headTall: Math.max(0.1, face.top - J.head.P0.y),
    front: (y) => row(y).f,
    wide: (y) => row(y).x,
    // How far inside an oval of the trunk's width and depth a point is, and the way out.
    depth: (p, spare) => {
      if (p.y > top || p.y < low) return null;
      const r = row(p.y);
      const mid = (r.f + r.b) / 2;
      const w = r.x + spare;
      const d = (r.f - r.b) / 2 + spare;
      const [x, z] = [Math.abs(p.x / w), Math.abs((p.z - mid) / d)];
      const n = (x ** SQUARE + z ** SQUARE) ** (1 / SQUARE);
      if (n >= 1) return null;
      const out = new THREE.Vector3(Math.sign(p.x) * x + 1e-4, 0, Math.sign(p.z - mid) * z + 1e-4);
      out.set(out.x / w, 0, out.z / d).normalize();
      return { deep: (1 - n) * (Math.abs(out.x) * w + Math.abs(out.z) * d), out };
    },
  };
}

// Every skinned part's points at rest in the body's own space, each with the bone that holds it most.
function skinPoints(THREE, root) {
  const toRoot = root.matrixWorld.clone().invert();
  const parts = [];
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const { position, skinIndex, skinWeight } = o.geometry.attributes;
    const m = toRoot.clone().multiply(o.matrixWorld);
    const part = { o, at: [], bone: [] };
    for (let i = 0; i < position.count; i++) {
      let k = 0;
      for (let c = 1; c < 4; c++) if (skinWeight.getComponent(i, c) > skinWeight.getComponent(i, k)) k = c;
      part.bone.push(o.skeleton.bones[skinIndex.getComponent(i, k)]);
      part.at.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(m));
    }
    parts.push(part);
  });
  return parts;
}
