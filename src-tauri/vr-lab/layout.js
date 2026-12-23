// Orbit Lab reach checks. Distances in metres, angles in degrees.
// Flow: validate initial positions for seated and standing use before starting the room.
// Works with: lab.js, index.html and the Mission crew checklist.
(function () {
  'use strict';
  // Each entry contains centre x, y, z and target width and height in metres.
  const controls = { beacon: [0, 1.3, -1.1, 0.25, 0.25], panel: [0.45, 1.15, -0.6, 0.28, 0.18] };
  // Check the initial target centre and conservative apparent size at a nominal eye height.
  function checkReach(name, values, eye) {
    const [x, y, z, width, height] = values;
    const distance = Math.hypot(x, y - eye, z);
    const degrees = 180 / Math.PI;
    const yaw = Math.abs(Math.atan2(x, -z) * degrees);
    const pitch = Math.atan2(y - eye, Math.hypot(x, z)) * degrees;
    const size = 2 * Math.atan(Math.min(width, height) / (2 * distance)) * degrees;
    if (
      values.length !== 5 ||
      !values.every(Number.isFinite) ||
      distance < 0.6 ||
      distance > 3.5 ||
      yaw > 40 ||
      pitch < -45 ||
      pitch > 15 ||
      size < 2
    ) {
      throw new Error(name + ' is outside the reach or size limits at eye height ' + eye + ' m');
    }
  }
  for (const [name, values] of Object.entries(controls)) {
    for (const eye of [1.2, 1.65]) checkReach(name, values, eye);
  }
  if (globalThis.window) globalThis.window.orbitLayout = controls;
  else globalThis.console.log('Orbit Lab initial reach and target sizes passed seated and standing checks.');
})();
