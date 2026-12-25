// harness/amazing3d/studio/brushes.js - GENERATED: the Author's Brushes panel.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
// the Author's Brushes panel: sculpt, paint, clear an eye, keep a part.
// One drag on the model is one step to undo. A drag beside the model, or the right button, still turns the view.
// Files stay in this tab; the parts shelf is this browser's own store. No upload and no picture made by an AI.
// Flow: a pointer on the canvas -> the surface it hits -> a live stroke -> one saved edit in the project.
// Works with: studio/author.js (the project, the scene and its status line), sculpt.mjs,
//   studio/paint.js and parts.mjs (the work itself), index.html (the panel, ids starting au-br-).
import { Sculptor, BRUSHES } from '../sculpt.mjs';
import { Painter, pictureOf, encodePng } from './paint.js';
import { cutPiece } from '../parts.mjs';
import { writeNativeGlb, readNativeGlb } from '../project.mjs';

/** One element of the panel. */
const $ = (id) => document.getElementById('au-br-' + id);
/** Numbers short enough for the journal, and the same live as replayed. */
const short = (list) => list.map((n) => Math.round(n * 1e6) / 1e6);
// What each brush does, said under the buttons.
const HINTS = {
  look: 'Drag to turn the model. Pick a brush to change it.',
  grab: 'Drag a place to pull it. Good for a chin, a nose or a belly.',
  smooth: 'Rub to flatten lumps and creases.',
  inflate: 'Rub to puff the surface out. Tick Push in to press it down.',
  paint: 'Rub to paint. Pick from model takes a colour that is already there.',
  eye: 'Set the size to just cover the painted eye, then click its middle. The skin around it fills it.',
  piece: 'Click a loose piece, such as a hat or a buckle, to pick it for your parts.',
};

/** Read a picture's pixels exactly, the colour under see-through pixels included, which a 2D canvas would lose. */
async function readPixels(blob, art = false) {
  let bitmap;
  try { bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: art ? 'default' : 'none' }); } catch { throw new Error('That picture could not be read. Use a PNG, JPEG or WebP.'); }
  const { width, height } = bitmap;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) throw new Error('This browser cannot read pictures for painting.');
  try {
    if (Math.max(width, height) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new Error('That picture is too large to paint on this device.');
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
    const data = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return { width, height, data: new Uint8ClampedArray(data.buffer) };
  } finally { bitmap.close(); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

/** Run one request on this browser's parts shelf and return its answer. */
function shelf(mode, ask) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('amazing3d-parts', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('parts', { keyPath: 'name' });
    open.onerror = () => reject(new Error('This browser does not let Amazing3D keep parts. Download the part instead.'));
    open.onsuccess = () => {
      const deal = open.result.transaction('parts', mode);
      const request = ask(deal.objectStore('parts'));
      deal.oncomplete = () => { open.result.close(); resolve(request.result); };
      deal.onerror = deal.onabort = () => { open.result.close(); reject(new Error('The parts shelf is full or closed. Download the part instead.')); };
    };
  });
}

/**
 * Start the Brushes panel. The author hands over its scene and these calls: project(), objects() (each drawn mesh with
 * its node and primitive), stop(), draw(), status(text, error), synced(), refresh(), action(work) and download().
 */
export function startBrushes(host) {
  const { THREE, scene, camera, controls, canvas } = host;
  let mode = 'look';
  let sculptor = null; // the surface as it stands now
  let live = null; // the parsed copy a live stroke writes into
  let painter = null;
  let stroke = null; // the drag under way
  let picked = null; // the triangles of the picked piece
  let glow = null; // the picked piece's highlight
  let busy = false;
  let picking = false; // the next click takes a colour
  const spare = new Set(); // textures the painter's own replaced, let go with the model
  const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 48 }, (_, i) => new THREE.Vector3(Math.cos(i * Math.PI / 24), Math.sin(i * Math.PI / 24), 0))), new THREE.LineBasicMaterial({ color: 0xffd76a, depthTest: false, transparent: true }));
  ring.visible = false;
  ring.renderOrder = 20;
  scene.add(ring);

  /** The brush's size on the model. */
  const radius = () => surface().size * Number($('size').value) / 100;
  /** The brush's strength, 0 to 1. */
  const strength = () => Number($('strength').value) / 100;
  /** The chosen part as [node, primitive], or null for the whole model. */
  const only = () => ($('part').value ? $('part').value.split(',').map(Number) : null);
  /** The chosen part's place in the surface's list, or -1 for all. */
  const onlyIndex = () => { const part = only(); return part ? surface().partAt(...part) : -1; };
  /** The paint colour as three numbers from 0 to 255. */
  const color = () => [1, 3, 5].map((i) => parseInt($('color').value.slice(i, i + 2), 16));

  /** The surface under the brushes, read once for each working copy. */
  function surface() {
    if (!sculptor) { live = host.project().current(); sculptor = new Sculptor(live); }
    return sculptor;
  }

  /** The paint on the surface, its pictures decoded once and shown from the pixels the brush changes. */
  async function openPaint() {
    if (painter) return painter;
    const surfaceNow = surface();
    const pictures = new Map();
    for (const part of surfaceNow.parts) {
      const found = pictureOf(live.json, part);
      if (found.image === undefined || pictures.has(found.key)) continue;
      const image = live.json.images[found.image];
      const view = live.json.bufferViews[image.bufferView];
      const start = view.byteOffset || 0;
      pictures.set(found.key, await readPixels(new Blob([live.bin.slice(start, start + view.byteLength)], { type: image.mimeType || 'image/png' })));
    }
    if (surfaceNow !== sculptor) throw new Error('The working copy changed while its pictures were read. Try again.');
    painter = new Painter(live, surfaceNow, pictures);
    const textures = new Map();
    painter.parts.forEach((part, index) => {
      if (!part) return;
      const object = objectOf(index);
      if (!object) return;
      const { canvas: picture } = part;
      if (!textures.has(picture)) {
        const old = object.material.map;
        const texture = new THREE.DataTexture(new Uint8Array(picture.data.buffer), picture.width, picture.height);
        if (old) for (const key of ['wrapS', 'wrapT', 'magFilter', 'minFilter', 'anisotropy', 'channel']) texture[key] = old[key];
        else { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter; object.material.color.set(0xffffff); }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.generateMipmaps = true;
        texture.needsUpdate = true;
        textures.set(picture, texture);
        picture.texture = texture;
      }
      if (object.material.map && object.material.map !== textures.get(picture)) spare.add(object.material.map);
      object.material.map = textures.get(picture);
      object.material.needsUpdate = true;
    });
    return painter;
  }

  /** The drawn mesh of one part of the surface. */
  function objectOf(index) { const part = sculptor.parts[index]; return host.objects().find((one) => one.node === part.node && one.primitive === part.primitive)?.object; }

  /** Show the points a stroke moved on the drawn model. */
  function showShape(changed) {
    sculptor.parts.forEach((part, index) => {
      if (!changed.has(part.position) && !changed.has(part.normal)) return;
      const geometry = objectOf(index)?.geometry;
      if (!geometry) return;
      for (const [name, accessor] of [['position', part.position], ['normal', part.normal]]) {
        const attribute = geometry.attributes[name];
        if (!attribute || accessor < 0) continue;
        const { bufferView, byteOffset = 0 } = live.json.accessors[accessor];
        const view = live.json.bufferViews[bufferView];
        const data = new DataView(live.bin.buffer, live.bin.byteOffset + (view.byteOffset || 0) + byteOffset);
        const stride = view.byteStride || 12;
        for (let i = 0; i < attribute.count; i++) attribute.setXYZ(i, data.getFloat32(i * stride, true), data.getFloat32(i * stride + 4, true), data.getFloat32(i * stride + 8, true));
        attribute.needsUpdate = true;
      }
      geometry.boundingSphere = null;
      geometry.boundingBox = null;
      const object = objectOf(index);
      if (object.isSkinnedMesh) { object.boundingSphere = null; object.boundingBox = null; }
    });
    host.draw();
  }

  /** Send the pixels a stroke changed to the drawn model. */
  function showPaint() {
    for (const picture of painter.canvases.values()) if (picture.changed) { picture.changed = false; if (picture.texture) picture.texture.needsUpdate = true; }
    host.draw();
  }

  /** The ray under a pointer. */
  function ray(event) {
    const box = canvas.getBoundingClientRect();
    const caster = new THREE.Raycaster();
    caster.setFromCamera(new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2), camera);
    return caster.ray;
  }

  /** What the pointer touches on the model, or null. */
  function hitAt(event) { const { origin, direction } = ray(event); return surface().hit(origin.toArray(), direction.toArray(), onlyIndex()); }

  /** Lay the size ring on the surface under the pointer. */
  function showRing(hit) {
    ring.visible = !!hit && !['look', 'piece'].includes(mode);
    if (ring.visible) {
      ring.position.fromArray(hit.point);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3().fromArray(hit.normal));
      ring.scale.setScalar(radius());
    }
    host.draw();
  }

  /** One touch of the brush along a drag. */
  function touch(event) {
    if (stroke.brush === 'grab') {
      const { origin, direction } = ray(event);
      const spot = new THREE.Vector3();
      if (!new THREE.Ray(origin, direction).intersectPlane(stroke.plane, spot)) return;
      sculptor.restore(stroke.mark);
      stroke.op.dabs = [short([...stroke.start, ...spot.toArray().map((n, axis) => n - stroke.start[axis])])];
      sculptor.dab(stroke.op, stroke.op.dabs[0]);
      showShape(sculptor.write(live, true));
      return;
    }
    const hit = hitAt(event);
    showRing(hit);
    if (!hit) return;
    // touches a quarter of the brush apart make one even line however fast the hand moves
    const from = stroke.last || hit.point;
    const gap = Math.hypot(...hit.point.map((n, axis) => n - from[axis]));
    const space = stroke.radius / 4;
    if (stroke.last && gap < space) return;
    const steps = stroke.last && gap < stroke.radius * 4 ? Math.ceil(gap / space) : 1;
    for (let i = 1; i <= steps; i++) {
      const at = hit.point.map((n, axis) => from[axis] + (n - from[axis]) * i / steps);
      if (stroke.brush === 'paint') painter.dab({ center: at, normal: hit.normal, radius: stroke.radius, strength: strength(), color: color(), mirror: $('mirror').checked, only: onlyIndex() });
      else if (stroke.op.dabs.length < 2000) { const dab = short([...at, ...hit.normal]); stroke.op.dabs.push(dab); sculptor.dab(stroke.op, dab); }
    }
    stroke.last = hit.point;
    if (stroke.brush === 'paint') showPaint(); else showShape(sculptor.write(live, true));
  }

  /** Start work under the pointer; false lets the view turn instead. */
  function begin(event) {
    const hit = hitAt(event);
    if (!hit) return false;
    host.stop();
    if (picking) {
      picking = false;
      $('pick').setAttribute('aria-pressed', 'false');
      host.action(async () => {
        const found = (await openPaint()).pick(hit);
        if (!found) throw new Error('That part has no colour to pick.');
        $('color').value = '#' + found.map((n) => n.toString(16).padStart(2, '0')).join('');
      }, true);
      return true;
    }
    if (mode === 'piece') { pickPiece(hit); return true; }
    if (mode === 'eye') { host.action(() => clearEye(hit), true); return true; }
    if (mode === 'paint') {
      if (!painter) { host.action(warmPaint, true); return true; }
      if (!painter.parts[hit.part]) { host.status('That part cannot be painted: it ' + painter.faults.find(([part]) => part === sculptor.parts[hit.part])?.[1] + '.', true); return true; }
      painter.begin();
      stroke = { brush: 'paint', radius: radius(), last: null };
    } else {
      stroke = { brush: mode, radius: radius(), last: null, start: hit.point, mark: sculptor.mark(), op: { type: 'sculpt', brush: mode, radius: short([radius()])[0], strength: strength(), mirror: $('mirror').checked, dabs: [] } };
      if (only()) stroke.op.only = only();
      if ($('inward').checked && mode === 'inflate') stroke.op.inward = true;
      if (mode === 'grab') stroke.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), new THREE.Vector3().fromArray(hit.point));
    }
    stroke.pointer = event.pointerId;
    canvas.setPointerCapture(event.pointerId);
    if (mode !== 'grab') touch(event);
    return true;
  }

  /** End the drag: keep it as one step, or put everything back when it was cut short. */
  function finish(keep) {
    if (!stroke) return;
    const { brush, op, mark } = stroke;
    stroke = null;
    controls.enabled = true;
    if (brush === 'paint') {
      if (painter.end() && !keep) painter.step(true);
      showPaint();
      host.synced(painter.strokes.length + ' brush ' + (painter.strokes.length === 1 ? 'stroke' : 'strokes') + ' of paint, kept with the project when you save, export or change brush.');
      return;
    }
    if (!keep || !op.dabs.length || !sculptor.touched.size) { sculptor.restore(mark); showShape(sculptor.write(live)); return; }
    host.action(async () => {
      const meshes = live.json.meshes.length;
      try { host.project().edit(op); } catch (error) { sculptor.restore(mark); showShape(sculptor.write(live)); throw error; }
      showShape(sculptor.write(live));
      // a part drawn twice gets its own shape on its first stroke, so the model is read again
      if (host.project().current().json.meshes.length !== meshes) await host.refresh();
      else host.synced();
    }, true);
  }

  /** Clear the painted eye under a click, and its twin when mirror is on. */
  async function clearEye(hit) {
    const paint = await openPaint();
    if (!paint.parts[hit.part]) throw new Error('That part has no paint to clear.');
    paint.begin();
    try { paint.clearEye({ center: hit.point, normal: hit.normal, radius: radius(), mirror: $('mirror').checked, only: onlyIndex() < 0 ? hit.part : onlyIndex() }); } finally { if (!paint.end()) host.status('Nothing to clear there.'); showPaint(); }
    host.synced('Cleared. Undo brings the painted eye back.');
  }

  /** Paint the model from the chosen art pictures. */
  async function paintArt() {
    const files = Object.fromEntries(['front', 'side', 'back'].map((name) => [name, $('art-' + name).files[0]]).filter(([, file]) => file));
    if (!Object.keys(files).length) throw new Error('Choose at least one art picture: front, side or back.');
    host.status('Painting from the art...');
    const paint = await openPaint();
    const art = {};
    for (const [name, file] of Object.entries(files)) art[name] = await readPixels(file, true);
    await new Promise((resolve) => setTimeout(resolve, 30)); // let the status line show before the long work
    paint.begin();
    let match;
    try { match = paint.fromArt(art, { fill: $('art-fill').checked, only: onlyIndex() }); } catch (error) { if (paint.end()) paint.step(true); throw error; }
    paint.end();
    showPaint();
    const words = Object.entries(match).map(([name, n]) => name + ' ' + Math.round(n * 100) + '%').join(', ');
    const poor = Object.entries(match).filter(([, n]) => n < 0.85).map(([name]) => name);
    $('art-status').textContent = 'Outline match: ' + words + '.' + (poor.length ? ' The ' + poor.join(' and ') + ' art stands differently from the model, so look closely before you keep it.' : '');
    host.synced('Painted from the art. Undo takes it off again.');
  }

  /** Light up the loose piece under a click. */
  function pickPiece(hit) {
    clearPiece();
    const triangles = sculptor.piece(hit.triangle);
    const points = new Float32Array(triangles.length * 9);
    triangles.forEach((triangle, t) => { for (let k = 0; k < 3; k++) points.set(sculptor.at.subarray(sculptor.tri[triangle * 3 + k] * 3, sculptor.tri[triangle * 3 + k] * 3 + 3), t * 9 + k * 3); });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
    glow = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xffd76a, wireframe: true, transparent: true, opacity: 0.6, depthTest: false }));
    glow.renderOrder = 15;
    scene.add(glow);
    picked = { part: hit.part, triangles };
    if (!$('piece-name').value) $('piece-name').value = host.name() + ' part';
    $('piece-status').textContent = triangles.length.toLocaleString() + ' triangles picked. Name the piece, then keep it.';
    pieceButtons();
    host.draw();
  }

  /** Let the picked piece go. */
  function clearPiece() {
    if (glow) { scene.remove(glow); glow.geometry.dispose(); glow.material.dispose(); glow = null; }
    picked = null;
    $('piece-status').textContent = 'No piece picked.';
    pieceButtons();
  }

  /** Only offer what a picked piece or a chosen shelf part allows. */
  function pieceButtons() {
    $('piece-keep').disabled = $('piece-save').disabled = !picked;
    $('shelf-add').disabled = $('shelf-remove').disabled = !$('shelf').value;
  }

  /** The picked piece as a GLB of its own. */
  function pieceBytes() {
    const name = $('piece-name').value.trim();
    if (!name) throw new Error('Name the piece first.');
    const cut = cutPiece(live, sculptor, picked.part, picked.triangles, name.slice(0, 80));
    return [name.slice(0, 80), writeNativeGlb(cut.json, cut.bin)];
  }

  /** List this browser's own parts. */
  async function listShelf(choose = '') {
    let names = [];
    try { names = await shelf('readonly', (store) => store.getAllKeys()); } catch { /* a private window has no shelf: Download still works */ }
    $('shelf').replaceChildren(...[['', names.length ? 'Choose a part' : 'No parts kept yet'], ...names.map((name) => [name, name])].map(([value, label]) => { const option = document.createElement('option'); option.value = value; option.textContent = label; return option; }));
    $('shelf').value = choose;
    pieceButtons();
  }

  /** Add a part's GLB to the working copy, ready to move with Transform. */
  async function addPart(name, bytes) {
    readNativeGlb(bytes);
    host.project().edit({ type: 'part', name: String(name).slice(0, 80) }, [bytes]);
    await host.refresh();
    host.selectLast();
    host.status('Added ' + name + '. Move, turn or size it with Transform.');
  }

  /** Switch brush; paint not yet saved goes into the project first. */
  async function setMode(next) {
    if (!['paint', 'eye'].includes(next)) await keep();
    mode = next;
    picking = false;
    for (const button of $('modes').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.brush === mode));
    $('hint').textContent = HINTS[mode];
    for (const row of $('panel').querySelectorAll('[data-for]')) row.hidden = !row.dataset.for.split(' ').includes(mode);
    if (mode !== 'piece') clearPiece();
    if (mode !== 'look') host.stop();
    showRing(null);
    showParts();
    canvas.dataset.brush = mode;
    await warmPaint();
  }

  /** Read the pictures as soon as a paint brush is in hand, so the first touch already paints. */
  async function warmPaint() {
    if (!['paint', 'eye'].includes(mode) || painter || !host.project()) return;
    host.status('Reading this model\'s pictures...');
    const paint = await openPaint();
    host.status(paint.faults.length ? 'Ready to paint. ' + paint.faults.length + ' part' + (paint.faults.length === 1 ? '' : 's') + ' cannot be painted: the first ' + paint.faults[0][1] + '.' : 'Ready to paint.');
  }

  /** Show only the chosen part while a brush is on, unless the rest is wanted too. */
  function showParts() {
    const part = mode === 'look' || $('rest').checked ? null : only();
    for (const one of host.objects()) one.object.visible = !part || (one.node === part[0] && one.primitive === part[1]);
    host.draw();
  }

  /** Put the paint strokes made so far in the project, as one step however many textures they touched. */
  async function keep() {
    if (busy || !painter?.strokes.length) return;
    busy = true;
    host.status('Keeping your paint...');
    try {
      const painted = painter.painted();
      const files = await Promise.all(painted.map(encodePng));
      host.project().edit({ type: 'paint', pictures: painted.map(({ image, material }) => (image === undefined ? { material } : { image })) }, files);
      painter.strokes = [];
      painter.undone = [];
      live = host.project().current();
      // a surface that had no picture now has one, so its next strokes go into that
      for (const picture of painted) if (picture.image === undefined) picture.image = live.json.textures[live.json.materials[picture.material].pbrMetallicRoughness.baseColorTexture.index].source;
      host.synced();
    } finally { busy = false; }
  }

  // the canvas's parent hears a press first, so a press on the model never also turns the view
  canvas.parentElement.addEventListener('pointerdown', (event) => {
    if (event.target !== canvas || mode === 'look' || busy || !host.project() || host.closed()) return;
    if (stroke) { finish(false); event.stopPropagation(); return; }
    if (event.button !== 0) return;
    try { if (begin(event)) { event.stopPropagation(); event.preventDefault(); } } catch (error) { stroke = null; host.status(error.message, true); }
  }, true);
  let waiting = null;
  canvas.addEventListener('pointermove', (event) => {
    if (mode === 'look' || !host.project() || busy || host.closed() || (stroke && event.pointerId !== stroke.pointer)) return;
    if (!stroke && event.buttons) return;
    if (!waiting) requestAnimationFrame(() => {
      const last = waiting;
      waiting = null;
      if (!host.project() || host.closed()) return;
      try { if (stroke) touch(last); else showRing(hitAt(last)); } catch (error) { finish(false); host.status(error.message, true); }
    });
    waiting = event;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!stroke || event.pointerId !== stroke.pointer) return;
    try { touch(event); } catch { /* the stroke so far still counts */ }
    finish(true);
  });
  canvas.addEventListener('pointercancel', () => finish(false));
  canvas.addEventListener('pointerleave', () => { if (!stroke && mode !== 'look') showRing(null); });

  for (const button of $('modes').querySelectorAll('button')) button.addEventListener('click', () => host.action(() => setMode(button.dataset.brush), true));
  for (const name of ['size', 'strength']) $(name).addEventListener('input', () => { $(name + '-now').textContent = $(name).value + '%'; });
  $('pick').addEventListener('click', () => { picking = !picking; $('pick').setAttribute('aria-pressed', String(picking)); if (picking) host.status('Click the model to take its colour.'); });
  $('part').addEventListener('change', showParts);
  $('rest').addEventListener('change', showParts);
  $('art-go').addEventListener('click', () => host.action(paintArt, true));
  $('piece-keep').addEventListener('click', () => host.action(async () => {
    const [name, bytes] = pieceBytes();
    const had = await shelf('readonly', (store) => store.getKey(name));
    if (had !== undefined) throw new Error('You already keep a part called ' + name + '. Give this one another name.');
    await shelf('readwrite', (store) => store.put({ name, bytes }));
    await listShelf(name);
    $('piece-status').textContent = 'Kept ' + name + ' in your parts, in this browser.';
  }));
  $('piece-save').addEventListener('click', () => host.action(() => { const [name, bytes] = pieceBytes(); host.download(name.replace(/[^a-z0-9_-]/gi, '-') + '.glb', bytes); }));
  $('shelf').addEventListener('change', pieceButtons);
  $('shelf-add').addEventListener('click', () => host.action(async () => {
    const part = await shelf('readonly', (store) => store.get($('shelf').value));
    if (!part) throw new Error('That part is no longer on the shelf.');
    await addPart(part.name, part.bytes);
  }));
  $('shelf-remove').addEventListener('click', () => host.action(async () => { const name = $('shelf').value; await shelf('readwrite', (store) => store.delete(name)); await listShelf(); host.status('Removed ' + name + ' from your parts.'); }));
  $('file').addEventListener('change', () => host.action(async () => {
    const file = $('file').files[0];
    $('file').value = '';
    if (!file) return;
    if (file.size > 64 * 1024 * 1024) throw new Error('Choose a part smaller than 64 MB.');
    await addPart(file.name.replace(/\.glb$/i, ''), new Uint8Array(await file.arrayBuffer()));
  }));
  $('library').addEventListener('click', () => host.action(async () => {
    const open = window.A3DModel?.open();
    if (!open?.glb) throw new Error('Open a GLB piece in the Library first, then come back and add it.');
    await addPart(open.name, new Uint8Array(await window.A3DModel.glb()));
  }));
  listShelf();
  setMode('look');

  return {
    keep,
    /** Paint strokes that only undo and redo here, before the project's own steps. */
    pending: () => painter?.strokes.length || 0,
    /** Whether a paint stroke can come back. */
    canRedo: () => !!painter?.undone.length,
    /** Undo or redo a paint stroke; false when the project's own journal should move instead. */
    step(back) {
      if (busy || stroke || !painter?.step(back)) return false;
      showPaint();
      host.synced();
      return true;
    },
    /** The working copy was drawn again: read it afresh at the next touch. */
    reset() {
      stroke = null;
      controls.enabled = true;
      sculptor = null; live = null; painter = null;
      for (const texture of spare) { texture.dispose(); texture.image?.close?.(); }
      spare.clear();
      clearPiece();
      const before = $('part').value;
      const { json } = host.project().current();
      const options = host.objects().map(({ node, primitive }) => {
        const mesh = json.meshes[json.nodes[node].mesh];
        const own = json.materials?.[mesh.primitives[primitive]?.material]?.name;
        return [node + ',' + primitive, (json.nodes[node].name || mesh.name || 'Part ' + (node + 1)) + (mesh.primitives.length > 1 ? ', ' + (own || 'surface ' + (primitive + 1)) : '')];
      });
      $('part').replaceChildren(...[['', 'Whole model'], ...options].map(([value, label]) => { const option = document.createElement('option'); option.value = value; option.textContent = label; return option; }));
      $('part').value = options.some(([value]) => value === before) ? before : '';
      showRing(null);
      showParts();
      if (['paint', 'eye'].includes(mode)) host.action(warmPaint, true);
    },
    /** The brush in hand and what waits to be saved, for the checks. */
    state: () => ({ mode, pending: painter?.strokes.length || 0, brushes: BRUSHES }),
  };
}
