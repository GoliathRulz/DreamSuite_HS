// harness/amazing3d/studio/damage-bench.js - GENERATED: the studio's damage bench.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
// AMAZING3D, THE DAMAGE BENCH: hit a machine's parts and watch them bend, break,
// come off and stop working.
//
// Why: a machine's damage has to be seen and corrected before a game uses it. The bench opens with any piece whose
// library entry names a damage file, and shows exactly what a game draws, with the same rules and the same look.
//
// What is in it: the Damage box of the inspector (index.html, #dmg-box): click a part to hit it, slide
// the whole machine or one part, drive it, replay the last hit, mend it.
//
// Edges: it changes nothing in the library and saves nothing. The model is left as it was built until the first hit,
// and Mend gives it back, so downloads and measurements are of the whole machine. It draws only while something moves.
// A model with no damage file but with bones for wheels, cogs and the like can be made breakable here: the bench drafts
// a file, works with it at once, and saves it for a person to correct and the build machine to finish.
// Flow: the studio says a piece is open (the a3d:stage event), this reads its damage file, and each change goes
// through studio/damage.js to studio/damage-look.js, then a frame is drawn by the studio.
// Works with: studio/amazing3d.js (document.a3dStage), studio/damage.js, studio/damage-look.js
import { checkDamage, draftDamage, growBox, freshState, hitPart, hitPointsOf, spreadHealth, stageOf, effectsOf } from './damage.js';
import { createDamageLook } from './damage-look.js';

// How far a pointer may move, in pixels, and still count as a click and not a turn of the view.
const CLICK = 5;
// How fast a whole machine rolls on the bench, in turns of its front wheel a second.
const TURNS = 0.55;
// The seconds a replayed hit waits, so the eye is on the part before it breaks.
const WAIT = 0.35;

/** The element with this id. */
const $ = (id) => document.getElementById(id);

/** Start the bench on the studio's stage. */
function start(stage) {
  const { THREE } = stage, box = $('dmg-box'), ray = new THREE.Raycaster();
  const still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  // the open machine: its damage file, its state, its look once something is hurt, and the last hit
  let now = null, frame = 0;

  /** Say what still works and set every slider to the state. */
  function show() {
    const { spec, state } = now, left = hitPointsOf(spec, state);
    $('dmg-words').textContent = Math.round(left) + ' of ' + spec.hp + ' hit points. ' + effectsOf(spec, state).words;
    const all = Math.round(100 * (1 - left / spec.hp));
    $('dmg-all').value = String(all); $('dmg-all-out').textContent = all + '%';
    for (const row of now.rows) { row.range.value = String(Math.round(100 * (1 - state[row.id]))); row.out.textContent = stageOf(state[row.id]); }
    $('dmg-replay').disabled = !now.last;
    stage.canvas.dataset.damage = all + ' ' + Object.values(state).filter((h) => stageOf(h) === 'broken').length;
  }

  /** The look, put on the model the first time something is hurt. */
  function look() {
    if (!now.look) now.look = createDamageLook(THREE, stage.model, now.spec, { seed: 7 });
    return now.look;
  }

  /** Take the look off again: the model is as it was built. */
  function bare() { if (now && now.look) { now.look.dispose(); now.look = null; } }

  /** One frame: roll it, draw the damage, and go on while anything moves. */
  function tick(at) {
    frame = 0;
    if (!now || !now.look) return;
    const passed = Math.max(0, (at - now.at) / 1000 || 0), dt = Math.min(0.05, passed); now.at = at;
    if (now.next && (now.next.in -= passed) <= 0) { const run = now.next.run; now.next = null; run(); }
    now.look.before();
    const speed = now.drive ? effectsOf(now.spec, now.state).speed : 0;
    now.angle += speed * TURNS * 2 * Math.PI * dt;
    now.look.roll(now.angle);
    now.look.after(dt);
    stage.redraw();
    if (speed > 0 || now.next || now.look.busy()) go();
  }
  /** Ask the browser for the next frame. */
  function go() { if (!frame && now) frame = requestAnimationFrame(tick); }
  /** Start moving again after a rest: the time that passed at rest does not count. */
  function wake() { if (!frame && now) now.at = performance.now(); go(); }

  /** Show a new state; `fast` puts it there at once, as a reader who asked for less motion gets it. */
  function set(state, fast = false) {
    now.state = state;
    look().set(state, { instant: fast || still, lying: true });
    show(); wake();
  }

  /** Hit a part at a place on it. */
  function hit(id, point) {
    now.last = { state: now.state, id, point, power: Number($('dmg-power').value) };
    look().hit(point);
    set(hitPart(now.spec, now.state, id, now.last.power));
  }

  /** The part under the pointer, or null. */
  function under(e) {
    const b = stage.canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), stage.camera);
    const meshes = []; stage.model.traverse((o) => { if (o.isSkinnedMesh) { o.computeBoundingSphere(); o.computeBoundingBox(); meshes.push(o); } });
    const got = ray.intersectObjects(meshes, false)[0];
    return got ? look().partAt(got.object, got.face.a) : null;
  }

  /** The part sliders, one a part. */
  function rows(spec) {
    const list = $('dmg-parts'); list.textContent = '';
    return spec.parts.map((p) => {
      const label = document.createElement('label'), name = document.createElement('span'), range = document.createElement('input'), out = document.createElement('output');
      label.className = 'a3d-slider'; name.textContent = p.name; range.type = 'range'; range.min = '0'; range.max = '100'; range.dataset.part = p.id;
      range.addEventListener('input', () => set({ ...now.state, [p.id]: 1 - Number(range.value) / 100 }));
      label.append(name, range, out); list.append(label);
      return { id: p.id, range, out };
    });
  }

  /** Close the bench: the piece is going, or a move is about to pose it. */
  function close() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0; bare(); now = null; box.hidden = true; delete stage.canvas.dataset.damage;
  }

  /** A first damage file for the open model, from its bones, or null when no bone is a wheel, a cog or the like. */
  function draft() {
    const boxes = new Map(), v = new THREE.Vector3();
    stage.model.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      const { position, skinIndex, skinWeight } = o.geometry.attributes;
      for (let i = 0; i < position.count; i += 1) {
        let best = 0;
        for (let c = 1; c < 4; c += 1) if (skinWeight.getComponent(i, c) > skinWeight.getComponent(i, best)) best = c;
        const bone = o.skeleton.bones[skinIndex.getComponent(i, best)];
        if (bone) growBox(boxes, bone.name, v.fromBufferAttribute(position, i).applyMatrix4(o.bindMatrix).toArray());
      }
    });
    return draftDamage(stage.piece.id, stage.piece.name, boxes);
  }

  /** Put a damage file to work on the open model. */
  function use(spec, drafted) {
    now = { spec, state: freshState(spec), look: null, last: null, next: null, drive: false, angle: 0, at: 0, rows: rows(spec) };
    box.dataset.has = drafted ? 'draft' : 'file';
    $('dmg-drive').setAttribute('aria-pressed', 'false');
    show();
  }

  /** Open the bench when the piece that opened has a damage file. */
  async function open() {
    close();
    const url = stage.damage, model = stage.model;
    if (!model) return;
    if (!url) {
      const own = draft();
      if (!own || checkDamage(own).length) return;
      box.hidden = false; box.dataset.has = 'none'; box.querySelectorAll('button, input').forEach((el) => { el.disabled = false; });
      $('dmg-words').textContent = 'This model has ' + (own.parts.length - 1) + ' parts that could break off, but no damage file.';
      return;
    }
    let spec = null;
    try { const r = await fetch(url, { credentials: 'same-origin' }); if (!r.ok) throw new Error('it could not be read (' + r.status + ')'); spec = await r.json(); } catch (err) { spec = { why: err.message }; }
    if (stage.model !== model) return;
    const bad = spec.why ? [spec.why] : checkDamage(spec);
    box.hidden = false;
    box.querySelectorAll('button, input').forEach((el) => { el.disabled = bad.length > 0; });
    if (bad.length) { $('dmg-parts').textContent = ''; $('dmg-words').textContent = 'The damage file does not work: ' + bad[0] + '.'; return; }
    use(spec, false);
  }

  // ---- the controls ----
  $('dmg-make').addEventListener('click', () => use(draft(), true));
  $('dmg-save').addEventListener('click', () => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(now.spec, null, 1) + '\n'], { type: 'application/json' }));
    a.href = url; a.download = stage.piece.id + '-damage.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('dmg-power').addEventListener('input', () => { $('dmg-power-out').textContent = $('dmg-power').value; });
  $('dmg-all').addEventListener('input', () => set(spreadHealth(now.spec, 1 - Number($('dmg-all').value) / 100, 7)));
  $('dmg-hit').addEventListener('click', () => { const on = $('dmg-hit').getAttribute('aria-pressed') !== 'true'; $('dmg-hit').setAttribute('aria-pressed', String(on)); });
  $('dmg-drive').addEventListener('click', () => { now.drive = !now.drive; $('dmg-drive').setAttribute('aria-pressed', String(now.drive)); look(); wake(); });
  $('dmg-mend').addEventListener('click', () => {
    bare(); now.state = freshState(now.spec); now.last = null; now.next = null; now.angle = 0;
    show(); if (now.drive) { look(); wake(); } stage.redraw();
  });
  $('dmg-replay').addEventListener('click', () => {
    const { state, id, point, power } = now.last;
    look().clean(); set(state, true);
    now.next = { in: WAIT, run: () => { look().hit(point); set(hitPart(now.spec, state, id, power)); } };
    wake();
  });
  let down = null;
  stage.canvas.addEventListener('pointerdown', (e) => { down = now && e.button === 0 && $('dmg-hit').getAttribute('aria-pressed') === 'true' ? [e.clientX, e.clientY] : null; });
  stage.canvas.addEventListener('pointerup', (e) => {
    const from = down; down = null;
    if (!from || !now || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > CLICK) return;
    const got = under(e);
    if (got) hit(got.id, got.point);
  });
  document.addEventListener('a3d:stage', (e) => { if (e.detail.what === 'piece') open(); else if (e.detail.what === 'release') close(); });
  stage.bench = { hit: (id, point) => hit(id, point), get state() { return now && { ...now.state }; }, get missing() { return now ? look().missing : []; } };
  open();
}

if (document.a3dStage && document.a3dStage.canvas) start(document.a3dStage);
