// Flow: Measure the imported character and normalize its size relative to the scene.
// Works with: the character specification and surface library.
// char-rig/model-scale.mjs - normalize an imported actor from its actual posed surface.
// Game acceptance requires equal game-relative size across PC and Phone exports (R-13).
// fitModelHeight changes only the detached model root, never geometry or proportions.
// R-13: transformed accessor boxes overestimate rotated/skinned models differently
// after export. Read posed vertices once at load, not on every animation frame.

/** Uniformly fit a detached model to a positive height and ground its feet; reject empty/nonfinite meshes. */
export function fitModelHeight(THREE, model, height) {
  if (!Number.isFinite(height) || height <= 0) throw new Error('Model height must be a positive finite number');
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const measured = bounds.max.y - bounds.min.y;
  if (!Number.isFinite(measured) || measured <= 0) throw new Error('Model has no finite positive surface height');
  model.scale.multiplyScalar(height / measured);
  model.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(model, true);
  model.position.y -= fitted.min.y;
  model.updateMatrixWorld(true);
}
