// harness/amazing3d/studio/author.js - GENERATED: the Author workspace: a native working copy, edited and saved as a GLB.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
import * as THREE from '../engine/amazing3d.min.js';
import { NativeProject, writeNativeGlb } from '../project.mjs';
import { startBrushes } from './brushes.js';

const $ = id => document.getElementById('au-' + id);
const shown = () => { const main = document.getElementById('a3d'); return !!main && !main.hidden && main.dataset.a3dWs === 'author'; };
const scene = new THREE.Scene();
scene.background = new THREE.Color('#202b4a');
const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 10000);
const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const controls = new THREE.OrbitControls(camera, $('scene'));
scene.add(new THREE.HemisphereLight(0xffffff, 0x51402f, 2));
const light = new THREE.DirectionalLight(0xfff1d8, 3);
light.position.set(4, 7, 6); scene.add(light);
const fill = new THREE.DirectionalLight(0xa6c9ff, 1.5);
fill.position.set(-4, 3, -4); scene.add(fill);
let project = null;
let model = null;
let mixer = null;
let clips = [];
let playing = false;
let frame = 0;
let previousTime = 0;
let ticket = 0;
let filename = 'working-copy';
let savedJournal = '';
let poseA = null;
let poseB = null;
let importing = false;
let activeAction = null;
let skeletonView = null;
let nodeObjects = new Map();
let surfaces = []; // each drawn mesh with the node and primitive it came from, for the brushes
let brushes = null;
const loader = new THREE.GLTFLoader();
if (globalThis.AMAZING3D_GLB_BITMAPS) loader.register(globalThis.AMAZING3D_GLB_BITMAPS.plugin(THREE));
let owed = 0; // the frame that will draw what has changed since the last picture
const paint = () => { cancelAnimationFrame(owed); owed = 0; renderer.render(scene, camera); };
const draw = () => { owed ||= requestAnimationFrame(paint); };
controls.addEventListener('change', draw);

function status(message, error = false) { $('status').textContent = message; $('status').dataset.error = String(error); }
function dispose(group) {
  if (!group) return;
  const resources = new Set();
  group.traverse(object => {
    if (object.geometry) resources.add(object.geometry);
    if (object.skeleton) resources.add(object.skeleton);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) if (material) {
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
    }
  });
  for (const resource of resources) { resource.dispose(); if (resource.isTexture) resource.image?.close?.(); }
}
function pausePlayback() {
  playing = false;
  cancelAnimationFrame(frame);
  $('play').textContent = 'Play';
}
function updateTransport() {
  const duration = activeAction?.getClip().duration || 0;
  const time = activeAction?.time || 0;
  $('timeline').max = String(duration);
  $('timeline').value = String(time);
  $('timeline').disabled = !duration;
  $('rewind').disabled = !duration;
  $('time').textContent = time.toFixed(2) + ' / ' + duration.toFixed(2) + ' s';
}
function stop() {
  pausePlayback();
  mixer?.stopAllAction();
  activeAction = null;
  updateTransport();
  draw();
}
function setLoop() {
  if (!activeAction) return;
  activeAction.setLoop($('loop').checked ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
  activeAction.clampWhenFinished = true;
}
function selectClip() {
  stop();
  const clip = $('clip').value === '' ? null : clips[Number($('clip').value)];
  $('play').disabled = !clip;
  if (!clip) return;
  activeAction = mixer.clipAction(clip).reset().play();
  setLoop();
  mixer.update(0);
  updateTransport();
  draw();
}
function fit() {
  if (!model) return;
  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.1);
  camera.near = Math.max(radius / 1000, 0.001); camera.far = radius * 1000;
  camera.position.copy(center).add(new THREE.Vector3(radius * 1.4, radius * 0.7, radius * 2.2));
  controls.target.copy(center); camera.updateProjectionMatrix(); controls.update(); draw();
}
new ResizeObserver(() => {
  const canvas = $('scene'); renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  camera.aspect = canvas.clientWidth / Math.max(canvas.clientHeight, 1); camera.updateProjectionMatrix(); paint();
}).observe($('scene'));
function option(select, value, label) { const element = document.createElement('option'); element.value = String(value); element.textContent = label; select.append(element); }
function readVector(prefix) { return ['x', 'y', 'z'].map(axis => Number($(prefix + axis).value)); }
function setVector(prefix, values) { values.forEach((n, i) => { $(prefix + ['x', 'y', 'z'][i]).value = Number(n.toFixed(6)); }); }
function readVertex() {
  if (!project || !$('primitive').value) return;
  const { json, bin } = project.current();
  const accessor = json.accessors[Number($('primitive').value)];
  const view = json.bufferViews[accessor.bufferView];
  const index = Number($('vertex-index').value);
  if (!Number.isInteger(index) || index < 0 || index >= accessor.count || accessor.componentType !== 5126 || accessor.sparse) return status('Select an uncompressed mesh vertex within its range.', true);
  $('vertex-index').max = accessor.count - 1;
  const start = (view.byteOffset || 0) + (accessor.byteOffset || 0) + index * (view.byteStride || 12);
  const data = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  setVector('v', [0, 1, 2].map(axis => data.getFloat32(start + axis * 4, true)));
}
function readMaterial() {
  const { json } = project.current();
  const node = json.nodes[Number($('node').value)];
  const primitive = json.meshes?.[node.mesh]?.primitives[Number($('material-part').value)];
  $('apply-material').disabled = !primitive;
  if (!primitive) return;
  const material = json.materials?.[primitive.material]?.pbrMetallicRoughness || {};
  const color = material.baseColorFactor || [1,1,1,1];
  $('material-color').value = '#' + new THREE.Color().fromArray(color).getHexString();
  $('material-metallic').value = material.metallicFactor ?? 1;
  $('material-roughness').value = material.roughnessFactor ?? 1;
}
function selectNode(retainSurface = false) {
  const { json } = project.current();
  const node = json.nodes[Number($('node').value)];
  const selected = nodeObjects.get(Number($('node').value));
  const joint = (json.skins || []).some(skin => skin.joints.includes(Number($('node').value)));
  $('joint-status').textContent = (joint ? 'Skin joint' : 'Scene part') + ': ' + (node.name || 'unnamed') + '. Parent: ' + (selected?.parent?.name || 'scene root') + '. Transform fields edit the saved pose, not the playing action.';
  const position = new THREE.Vector3().fromArray(node.translation || [0, 0, 0]);
  const rotation = new THREE.Quaternion().fromArray(node.rotation || [0, 0, 0, 1]);
  const scale = new THREE.Vector3().fromArray(node.scale || [1, 1, 1]);
  if (node.matrix) new THREE.Matrix4().fromArray(node.matrix).decompose(position, rotation, scale);
  const angles = new THREE.Euler().setFromQuaternion(rotation);
  setVector('p', position.toArray()); setVector('r', [angles.x, angles.y, angles.z].map(THREE.MathUtils.radToDeg)); setVector('s', scale.toArray());
  const selectedSurface = retainSurface ? Number($('material-part').value) : 0;
  $('primitive').replaceChildren();
  $('material-part').replaceChildren();
  (json.meshes?.[node.mesh]?.primitives || []).forEach((primitive, index) => {
    if (Number.isInteger(primitive.attributes?.POSITION)) option($('primitive'), primitive.attributes.POSITION, 'Primitive ' + (index + 1));
    option($('material-part'), index, json.materials?.[primitive.material]?.name || 'Surface ' + (index + 1));
  });
  if (selectedSurface < $('material-part').options.length) $('material-part').value = String(selectedSurface);
  readMaterial();
  $('apply-vertex').disabled = !$('primitive').options.length;
  if ($('primitive').options.length) { $('vertex-index').value = 0; readVertex(); }
}
async function renderProject(candidate, resetView = false) {
  const ownTicket = ++ticket;
  $('editing').disabled = true;
  const bytes = candidate.exportGlb();
  const loaded = await loader.parseAsync(bytes.buffer, '');
  if (ownTicket !== ticket) { dispose(loaded.scene); return; }
  stop();
  const before = [skeletonView, model].filter(Boolean);
  scene.remove(...before);
  if (model) mixer?.uncacheRoot(model);
  skeletonView = null;
  try {
    project = candidate; model = loaded.scene; clips = loaded.animations;
    let triangles = 0;
    let vertices = 0;
    model.traverse(object => {
      if (!object.isMesh) return;
      vertices += object.geometry.attributes.position?.count || 0;
      triangles += (object.geometry.index?.count || object.geometry.attributes.position?.count || 0) / 3;
    });
    $('mesh-status').textContent = Math.round(triangles).toLocaleString() + ' triangles / ' + vertices.toLocaleString() + ' vertices in this scene. Draft, not a device-tier approval.';
    scene.add(model); mixer = new THREE.AnimationMixer(model);
    mixer.addEventListener('finished', () => { pausePlayback(); updateTransport(); });
    nodeObjects = new Map();
    surfaces = [];
    model.traverse(object => {
      const from = loaded.parser.associations.get(object);
      if (Number.isInteger(from?.nodes)) nodeObjects.set(from.nodes, object);
      if (object.isMesh) surfaces.push({ object, node: from?.nodes ?? loaded.parser.associations.get(object.parent)?.nodes, primitive: from?.primitives || 0 });
    });
    const joints = new Set((candidate.current().json.skins || []).flatMap(skin => skin.joints));
    skeletonView = new THREE.SkeletonHelper(model);
    skeletonView.material.depthTest = false; // Inspection overlay remains visible through the skin.
    skeletonView.renderOrder = 10;
    skeletonView.visible = $('bones').checked && joints.size > 0;
    scene.add(skeletonView);
    $('bones').disabled = !joints.size;
    $('rig-status').textContent = joints.size ? joints.size + ' skin joints. Show rig overlays the skeleton during playback.' : 'No skin joints in this GLB. Scene-part actions can still play.';
    const previous = Number($('node').value || 0);
    $('node').replaceChildren();
    candidate.current().json.nodes.forEach((node, index) => option($('node'), index, (node.name || 'Part ' + (index + 1)) + (joints.has(index) ? ' (joint)' : node.mesh === undefined ? ' (group)' : '')));
    $('node').value = String(Math.min(previous, $('node').options.length - 1));
    $('clip').replaceChildren(); option($('clip'), '', 'Rest pose'); clips.forEach((clip, index) => option($('clip'), index, clip.name || 'Action ' + (index + 1)));
    $('clip').disabled = false; $('play').disabled = !clips.length; $('fit').disabled = false;
    if (clips.length) $('clip').value = '0';
    selectClip();
    $('editing').disabled = false;
    brushes.reset();
    selectNode(!resetView);
    if (resetView) fit();
    paint();
  } finally { before.forEach(dispose); }
  synced();
}
const synced = message => {
  $('undo').disabled = !project.cursor && !brushes.pending(); $('redo').disabled = project.cursor === project.operations.length && !brushes.canRedo();
  $('scene').dataset.edits = String(project.cursor);
  status(message || project.cursor + ' edits in working copy. ' + clips.length + ' actions available. Original unchanged.');
};
async function action(operation, fromBrush = false) {
  try { if (!fromBrush && brushes.pending()) await brushes.keep(); await operation(); } catch (error) { status(error.message, true); $('editing').disabled = !project; }
}
function download(name, bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // Let the browser accept the download before releasing its URL.
}
async function importOriginal(file) {
  if (!file) return;
  if (importing) throw new Error('Wait for the current GLB import to finish.');
  if (!/\.glb$/i.test(file.name)) throw new Error('Choose a .glb file. Export a self-contained GLB from the source editor first.');
  if (project && project.stamp !== savedJournal && project.cursor && !window.confirm('Open another Original? Save the editable project first if you want to keep these edits.')) return;
  if (file.size > 128 * 1024 * 1024) throw new Error('Choose an Original smaller than 128 MB.');
  importing = true;
  $('original').disabled = true;
  $('editing').disabled = true;
  try {
    const bytes = await file.arrayBuffer();
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
    await renderProject(new NativeProject(bytes, digest), true);
    filename = file.name.replace(/\.glb$/i, '').replace(/[^a-z0-9_-]/gi, '-');
    savedJournal = project.stamp; $('empty').hidden = true;
    poseA = null; poseB = null; $('pose-status').textContent = 'Capture two poses on the same part.';
  } finally {
    importing = false;
    $('original').disabled = false;
    $('editing').disabled = !project;
    $('original').value = ''; // The same source can be selected again after an error or intentional reset.
  }
}
$('original').addEventListener('change', () => action(() => importOriginal($('original').files[0])));
$('new-scene').addEventListener('click', () => action(async () => {
  const bytes = writeNativeGlb({ asset: { version: '2.0', generator: 'Amazing3D native author' }, nodes: [{ name: 'Scene root' }], scenes: [{ nodes: [0] }], scene: 0 }, new Uint8Array());
  await importOriginal(new File([bytes], 'new-scene.glb', { type: 'model/gltf-binary' }));
}));
window.addEventListener('dragover', event => { if (shown() && event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
window.addEventListener('drop', event => {
  if (!shown() || !event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  action(async () => {
    const files = event.dataTransfer.files;
    if (files.length !== 1) throw new Error('Import one GLB at a time.');
    await importOriginal(files[0]);
  });
});
$('node').addEventListener('change', () => action(selectNode));
$('primitive').addEventListener('change', () => action(readVertex));
$('material-part').addEventListener('change', () => action(readMaterial));
$('material').addEventListener('submit', event => { event.preventDefault(); action(async () => {
  const { json } = project.current();
  const node = Number($('node').value);
  const primitive = Number($('material-part').value);
  const source = json.meshes?.[json.nodes[node].mesh]?.primitives[primitive];
  const alpha = json.materials?.[source?.material]?.pbrMetallicRoughness?.baseColorFactor?.[3] ?? 1;
  const color = new THREE.Color($('material-color').value).toArray().concat(alpha);
  project.edit({ type: 'material', node, primitive, color, metallic: Number($('material-metallic').value), roughness: Number($('material-roughness').value) });
  await renderProject(project);
}); });
$('vertex-index').addEventListener('change', () => action(readVertex));
$('transform').addEventListener('submit', event => { event.preventDefault(); action(async () => {
  const angles = readVector('r').map(THREE.MathUtils.degToRad);
  project.edit({ type: 'transform', node: Number($('node').value), position: readVector('p'), rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles)).toArray(), scale: readVector('s') });
  await renderProject(project);
}); });
$('vertex').addEventListener('submit', event => { event.preventDefault(); action(async () => {
  project.edit({ type: 'vertex', accessor: Number($('primitive').value), index: Number($('vertex-index').value), position: readVector('v') }); await renderProject(project);
}); });
for (const key of ['a', 'b']) $('pose-' + key).addEventListener('click', () => action(() => {
  if (!$('transform').reportValidity()) return;
  const angles = readVector('r').map(THREE.MathUtils.degToRad);
  const pose = { node: Number($('node').value), translation: readVector('p'), rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles)).toArray(), scale: readVector('s') };
  if (key === 'a') poseA = pose; else poseB = pose;
  $('pose-status').textContent = 'Pose ' + key.toUpperCase() + ' captured for ' + $('node').selectedOptions[0].textContent + '.';
}));
$('motion').addEventListener('submit', event => { event.preventDefault(); action(async () => {
  try {
    if (!poseA || !poseB || poseA.node !== poseB.node || poseA.node !== Number($('node').value)) throw new Error('Capture both poses on the same selected part before creating its action.');
    if (['translation', 'rotation', 'scale'].every(path => poseA[path].every((value, index) => Math.abs(value - poseB[path][index]) < 1e-7))) throw new Error('Change the Transform fields before capturing pose B; the two poses are identical.');
    const duration = Number($('motion-duration').value);
    project.edit({ type: 'animation', name: $('motion-name').value.trim(), times: [0, duration / 2, duration], tracks: ['translation', 'rotation', 'scale'].map(path => ({ node: poseA.node, path, values: [...poseA[path], ...poseB[path], ...poseA[path]] })) });
    await renderProject(project); $('clip').value = String(clips.length - 1);
    selectClip();
    $('pose-status').textContent = 'Created "' + $('motion-name').value.trim() + '". Press Play beneath the preview to see it. Save your project or export the GLB to keep it.';
  } catch (error) {
    $('pose-status').textContent = error.message;
    throw error;
  }
}); });
for (const name of ['undo', 'redo']) $(name).addEventListener('click', () => { if (!brushes.step(name === 'undo')) action(async () => { project[name](); await renderProject(project); }); });
$('save').addEventListener('click', () => action(() => {
  download(filename + '.amazing3d.json', JSON.stringify(project.save()), 'application/json');
  savedJournal = project.stamp;
}));
$('export').addEventListener('click', () => action(() => download(filename + '-working.glb', project.exportGlb(), 'model/gltf-binary')));
$('save-original').addEventListener('click', () => action(() => download(filename + '-original.glb', project.exportOriginal(), 'model/gltf-binary')));
$('project').addEventListener('change', () => action(async () => {
  const file = $('project').files[0]; if (!file) return;
  if (file.size > 256 * 1024 * 1024) throw new Error('The project file exceeds 256 MB.');
  project.load(JSON.parse(await file.text())); await renderProject(project);
}));
$('fit').addEventListener('click', fit);
$('add-box').addEventListener('click', () => action(async () => {
  const shape = $('part-shape').value;
  let hasMesh = false;
  model.traverse(object => { if (object.isMesh) hasMesh = true; });
  project.edit({ type: 'primitive', shape, name: shape + ' part ' + (project.cursor + 1) });
  await renderProject(project, !hasMesh);
  $('node').selectedIndex = $('node').options.length - 1; selectNode();
}));
$('clip').addEventListener('change', selectClip);
$('loop').addEventListener('change', setLoop);
$('bones').addEventListener('change', () => { if (skeletonView) skeletonView.visible = $('bones').checked; draw(); });
$('timeline').addEventListener('input', () => {
  if (!activeAction) return;
  pausePlayback();
  activeAction.paused = false;
  activeAction.time = Number($('timeline').value);
  mixer.update(0);
  updateTransport();
  draw();
});
$('rewind').addEventListener('click', () => {
  if (!activeAction) return;
  pausePlayback(); activeAction.reset().play(); setLoop(); mixer.update(0); updateTransport(); draw();
});
$('play').addEventListener('click', () => {
  if (playing) { pausePlayback(); return; }
  if (!activeAction || activeAction.getClip() !== clips[Number($('clip').value)]) selectClip();
  if (!activeAction) return status('Choose an existing action to preview.');
  if (activeAction.time >= activeAction.getClip().duration) { activeAction.reset().play(); setLoop(); }
  activeAction.paused = false;
  playing = true; previousTime = performance.now(); $('play').textContent = 'Pause';
  const tick = time => {
    if (!playing) return;
    mixer.update(Math.min((time - previousTime) / 1000, 0.1) * Number($('speed').value));
    previousTime = time; updateTransport(); paint();
    if (playing) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
});
window.addEventListener('beforeunload', event => {
  if (project && (project.stamp !== savedJournal || brushes.pending())) { event.preventDefault(); event.returnValue = ''; }
});
window.addEventListener('pagehide', event => { stop(); ticket++; if (!event.persisted) { dispose(skeletonView); if (model) dispose(model); controls.dispose(); renderer.dispose(); } });
window.addEventListener('pageshow', event => { if (event.persisted) draw(); });
$('scene').addEventListener('webglcontextlost', event => { event.preventDefault(); stop(); $('editing').disabled = true; status('The graphics context was paused. Your project is retained; restoring the preview...', true); });
$('scene').addEventListener('webglcontextrestored', () => action(async () => { if (project) await renderProject(project); }));
brushes = startBrushes({
  THREE, scene, camera, controls, canvas: $('scene'), stop, draw, status, synced, action,
  project: () => project, objects: () => surfaces, closed: () => $('editing').disabled, name: () => filename,
  refresh: () => renderProject(project),
  selectLast: () => { $('node').selectedIndex = $('node').options.length - 1; selectNode(); },
  download: (name, bytes) => download(name, bytes, 'model/gltf-binary'),
});
window.A3DAuthor = {
  open: (name, bytes) => action(() => importOriginal(new File([bytes], String(name || 'working-copy').replace(/\.glb$/i, '') + '.glb', { type: 'model/gltf-binary' }))),
  has: () => !!project,
  fit: () => fit(),
  undo: () => $('undo').click(), redo: () => $('redo').click(), save: () => $('save').click(), exportGlb: () => $('export').click(),
  newScene: () => $('new-scene').click(), importFile: () => $('original').click(),
};
