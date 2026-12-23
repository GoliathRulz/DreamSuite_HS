// Two single-room challenges with the same actions on a screen and in WebXR.
// Flow: buttons and headset rays choose a lane, update state and repaint the instruments.
// Works with: relay.html, dock.html and lab.js.
(function () {
  'use strict';
  const { document, window } = globalThis;
  const relay = document.body.dataset.game === 'relay';
  const lanes = Array.from(document.querySelectorAll('[data-lane]'));
  const readout = document.querySelector('#readout');
  const progress = document.querySelector('#progress');
  let step = 0;
  let position = 0;
  let signal = 1;
  let hint = '';
  // Indicate the active tower or the ship with text and shape as well as colour.
  function render() {
    const won = step === 5;
    const target = relay ? signal : position;
    const names = ['left', 'centre', 'right'];
    lanes.forEach((button, i) => {
      button.classList.toggle('lit', i === target);
      button.querySelector('span').textContent = i === target ? (won ? 'OK' : relay ? 'XP' : '▲') : '·';
    });
    progress.value = step;
    readout.textContent = won
      ? 'Mission complete. Select any control to fly again.'
      : hint +
        (relay
          ? 'Signal on the ' + names[signal] + '. Match it.'
          : 'Ship at ' + names[position] + '. Move to centre, then lock.') +
        ' ' +
        step +
        ' of 5.';
  }
  // One action per press. Wrong inputs teach the rule without resetting earned points.
  function choose(i) {
    hint = '';
    if (step === 5) {
      step = 0;
      position = 0;
      signal = 1;
    } else if (relay) {
      if (i === signal) {
        step++;
        signal = (signal + 1 + Math.floor(Math.random() * 2)) % 3;
      } else hint = 'Look for XP. ';
    } else if (i === 1) {
      if (position === 1) {
        step++;
        position = step === 5 ? 1 : step % 2 ? 2 : 0;
      } else hint = 'Align first. ';
    } else position = Math.max(0, Math.min(2, position + i - 1));
    render();
  }
  lanes.forEach((button, i) => button.addEventListener('click', () => choose(i)));
  // Intersect the current selection ray with the front face of a control, including transient pinches.
  function aim(event, ref, offset) {
    const ray = event.inputSource.targetRaySpace;
    if (!ray) return;
    const matrix = event.frame.getPose(ray, ref)?.transform.matrix;
    if (!matrix || matrix[10] <= 0) return;
    const distance = (matrix[14] - offset[2] + 1.15) / matrix[10];
    const x = matrix[12] - distance * matrix[8] - offset[0];
    const y = matrix[13] - distance * matrix[9] - offset[1];
    const lane = Math.round(x / 0.36);
    if (distance >= 0 && Math.abs(lane) <= 1 && Math.abs(x - lane * 0.36) <= 0.15 && Math.abs(y - 1.35) <= 0.17)
      choose(lane + 1);
  }
  // Raised bars show the signal and a five-light progress rail marks completion.
  function draw(cube, transform, offset) {
    const [x, y, z] = offset;
    const active = relay ? signal : position;
    for (let i = 0; i < 3; i++) {
      const dx = x + (i - 1) * 0.36;
      cube(transform(dx, y + 1.35, z - 1.18, 0.3, 0.34, 0.06), i === active ? [0.15, 0.85, 1] : [0.27, 0.16, 0.51]);
      if (i === active) cube(transform(dx, y + 1.57, z - 1.18, 0.13, 0.06, 0.06), [1, 0.87, 0.36]);
      if (!relay) {
        cube(transform(dx, y + 1.35, z - 1.14, i === 1 ? 0.1 : 0.15, 0.04, 0.01), [1, 1, 1]);
        cube(transform(dx + (i - 1) * 0.06, y + 1.35, z - 1.14, 0.04, 0.13, 0.01), [1, 1, 1]);
      }
    }
    for (let i = 0; i < 5; i++)
      cube(
        transform(x + (i - 2) * 0.11, y + 1.75, z - 1.2, 0.07, 0.035, 0.04),
        i < step ? [0.3, 1, 0.7] : [0.27, 0.21, 0.49],
      );
  }
  window.orbitGame = { aim, draw };
  render();
})();
