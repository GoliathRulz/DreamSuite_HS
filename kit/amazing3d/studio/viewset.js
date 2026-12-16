// harness/amazing3d/studio/viewset.js - GENERATED: the image set: its sheets, the prompt to paste into your own AI, the sheet check.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.A3DViewSet = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const POSE = 'standing upright in a neutral pose facing the viewer, arms held out about 45 degrees from the body, legs clearly apart, hands open and empty, nothing held or carried';
  const KEYS = Object.freeze({ green: 'green (#00FF00)', magenta: 'magenta (#FF00FF)' });
  const BARE_FILL = '[a female character: a plain, modest sporty bikini; a male character: plain swim trunks]';
  const tail = (key) => ' Even studio lighting, no shadows on the ground, a perfectly flat, uniform, solid pure chroma-key ' + KEYS[key] +
    ' background edge to edge, orthographic-looking camera at chest height, every figure the same height and the whole body head to feet. Suitable for all ages. No words, letters or logos anywhere.';
  const bareLine = 'BASE BODY for the 3D modeller: the same character with ALL clothing, glasses, jewellery, bags and props taken off; it wears only ' + BARE_FILL + '. Keep the body, colours, markings and face exactly.';

  function prompt(sheet, key) {
    const k = KEYS[key] ? key : 'green';
    const bare = /^bare-/.test(sheet);
    const base = sheet.replace(/^bare-/, '');
    if (base === 'turn') {
      return 'Character turnaround reference sheet for a 3D modeller, in the same rendering technique, materials and proportions as the attached image: this exact character in three views side by side with clear space between them, left to right: FRONT (square to the viewer), SIDE (exact profile, facing the left edge of the picture, one eye visible) and BACK (seen from directly behind). The same character in every view, identical in every detail of the design: species, colours and markings, face, build' +
        (bare ? '. ' + bareLine : ', every piece of clothing, every accessory and prop. Do not redesign anything; fully clothed in the same outfit as the attached image.') +
        ' Pose in all three views: ' + POSE + '.' + tail(k);
    }
    if (base === 'quarter') {
      return 'Character turnaround reference sheet for a 3D modeller: the SAME character as the attached turnaround sheet, identical in every detail of the design, in the same rendering technique, colours and pose, now in four THREE-QUARTER views side by side with clear space between them, left to right: (1) FRONT THREE-QUARTER, turned 45 degrees so the character faces the lower LEFT corner of the picture; (2) FRONT THREE-QUARTER, turned 45 degrees the other way, facing the lower RIGHT corner; (3) BACK THREE-QUARTER, seen from behind and 45 degrees to one side, the head turned away toward the upper RIGHT; (4) BACK THREE-QUARTER, the other side, the head turned away toward the upper LEFT. ' +
        (bare ? 'Wearing only what the attached sheet wears.' : 'Fully clothed in the same outfit.') + tail(k);
    }
    if (base === 'topbottom') {
      return 'Character turnaround reference sheet for a 3D modeller: the SAME character as the attached turnaround sheet, identical in every detail of the design, in the same rendering technique, colours and pose, now in two views side by side with clear space between them, left to right: (1) TOP, seen from directly above, the head toward the top edge of the picture; (2) BOTTOM, seen from directly below, the head toward the top edge of the picture, the soles of the feet nearest the viewer. ' +
        (bare ? 'Wearing only what the attached sheet wears.' : 'Fully clothed in the same outfit.') + tail(k);
    }
    return '';
  }

  const SHEETS = Object.freeze([
    { id: 'turn', title: 'Sheet 1: front, side and back', required: true, views: ['front', 'side', 'back'], labels: ['Front', 'Side', 'Back'], attach: 'your picture of the character' },
    { id: 'quarter', title: 'Sheet 2: the four three-quarter views', required: true, views: ['q045', 'q315', 'q135', 'q225'], labels: ['Front 3/4 left', 'Front 3/4 right', 'Back 3/4 right', 'Back 3/4 left'], attach: 'Sheet 1' },
    { id: 'topbottom', title: 'Optional: top and bottom', required: false, views: ['top', 'bottom'], labels: ['Top', 'Bottom'], attach: 'Sheet 1' },
    { id: 'bare-turn', title: 'Optional: clothes off, front, side and back', required: false, bare: true, views: ['front', 'side', 'back'], labels: ['Front', 'Side', 'Back'], attach: 'Sheet 1' },
    { id: 'bare-quarter', title: 'Optional: clothes off, the four three-quarters', required: false, bare: true, views: ['q045', 'q315', 'q135', 'q225'], labels: ['Front 3/4 left', 'Front 3/4 right', 'Back 3/4 right', 'Back 3/4 left'], attach: 'the clothes-off Sheet 1' },
  ]);
  const IDS = Object.freeze(SHEETS.map((s) => s.id));
  const SET_KINDS = Object.freeze(['character', 'creature', 'bird']);
  const sheet = (id) => SHEETS.find((s) => s.id === id) || null;
  function complete(kind, sheets) { return SET_KINDS.includes(kind) && SHEETS.filter((s) => s.required).every((s) => !!(sheets && sheets[s.id])); }
  const STEPS = Object.freeze([
    'Have any picture of the character: a drawing, a painting, a photo of a toy, a screenshot.',
    'Open your own AI image tool (Gemini, ChatGPT or another that takes a picture). Attach your picture, press Copy prompt for Sheet 1 below, paste it in and send. Save the picture it makes.',
    'For Sheet 2, attach the Sheet 1 picture it just made, copy the Sheet 2 prompt, paste it in and send. Save that picture too.',
    'Drop each picture on its sheet below. Amazing3D checks each one: the right number of figures, side by side, on a flat green background.',
    'Optional: top and bottom, and the same views with the clothes off (the base body). Fill in the [brackets] in that prompt first.',
    'If a figure in your character is green, choose Magenta for the background before you copy, so the background never matches the character.',
  ]);

  function keyOf(rgba, w, h) {
    let gr = 0, mg = 0;
    const pts = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], [Math.floor(w / 2), 0], [Math.floor(w / 2), h - 1]];
    for (const [x, y] of pts) {
      const i = (y * w + x) * 4, r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      if (g - Math.max(r, b) > 60) gr++; else if (Math.min(r, b) - g > 60) mg++;
    }
    return gr >= 4 ? 'green' : mg >= 4 ? 'magenta' : null;
  }
  function figures(rgba, w, h, key) {
    const lean = key === 'magenta' ? (r, g, b) => Math.min(r, b) - g : (r, g, b) => g - Math.max(r, b);
    const filled = new Array(w).fill(0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (lean(rgba[i], rgba[i + 1], rgba[i + 2]) < 40) filled[x]++; }
    const min = Math.max(1, Math.round(h * 0.01)), out = [];
    let at = -1;
    for (let x = 0; x <= w; x++) {
      const on = x < w && filled[x] >= min;
      if (on && at < 0) at = x;
      if (!on && at >= 0) { if (x - at >= Math.max(2, w * 0.02)) out.push({ from: at, to: x - 1 }); at = -1; }
    }
    return out;
  }
  function checkSheet(id, rgba, w, h) {
    const s = sheet(id); if (!s) return { ok: false, say: 'Not a sheet Amazing3D knows.' };
    const key = keyOf(rgba, w, h);
    if (!key) return { ok: false, key: null, found: 0, want: s.views.length, say: 'The background is not flat green or magenta at the edges. Ask your AI again with the prompt as it is.' };
    const found = figures(rgba, w, h, key).length;
    if (found !== s.views.length) return { ok: false, key, found, want: s.views.length, say: 'It shows ' + found + (found === 1 ? ' figure' : ' figures') + ' side by side; this sheet needs ' + s.views.length + ' (' + s.labels.join(', ') + '), with clear space between them.' };
    return { ok: true, key, found, want: s.views.length, say: s.views.length + ' figures on ' + key + ': ' + s.labels.join(', ') + '.' };
  }
  return Object.freeze({ VERSION: 1, POSE, SHEETS, IDS, SET_KINDS, STEPS, BARE_FILL, sheet, complete, prompt, keyOf, figures, checkSheet });
});
