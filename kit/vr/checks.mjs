// Flow: Describe the headset checks and index their requirements by identifier.
// Works with: the headset simulator and configured scene checks.
// harness/vr/checks.mjs - THE VR CHECKS: what each one holds, how hard (must fails the run, should only warns), and the
// rule it comes from. harness/vr/run.mjs plays them; harness/vr/selftest.mjs proves each one catches the fault it is
// for.
//
// The rules: the WebXR Device API (and MDN's notes on it); Meta's requirements for Quest apps ("VRC.Quest", published
// for the Horizon Store; a web page is not bound by them, but they say what a Quest owner expects); WCAG 2.3.1 for
// flashes; WebKit's posts on WebXR in Safari on the Apple Vision Pro. A rule marked "the kit's" is ours, said as ours.
// `headsets` names the stand-ins a check is played on (every check without one is played on each); `once` checks are
// played once a page, as they need no headset.
export const CHECKS = [
  // ---- getting in -------------------------------------------------------------------------------------------------
  { id: 'no-webxr', area: 'entry', level: 'must', name: 'a browser with no WebXR at all shows no Enter VR and loads with no error', rule: 'the kit\'s: VR shows only where a headset can take it', once: true },
  { id: 'no-headset', area: 'entry', level: 'must', name: 'a browser with WebXR and no headset shows no Enter VR and loads with no error', rule: 'WebXR: isSessionSupported says no', once: true },
  { id: 'offers-vr', area: 'entry', level: 'must', name: 'with a headset the Enter VR control shows, and nothing covers it', rule: 'WebXR: isSessionSupported says yes' },
  { id: 'press-only', area: 'entry', level: 'must', name: 'an immersive session is asked for only from a person\'s press, never on load or on its own', rule: 'WebXR: requestSession from a user event, else SecurityError' },
  { id: 'features', area: 'entry', level: 'must', name: 'the session starts: every required feature is one the headset gives (the rest optional)', rule: 'WebXR: a required feature the device lacks refuses the session' },
  { id: 'first-frame', area: 'entry', level: 'must', name: 'a head-tracked picture within 4 seconds of the press', rule: 'VRC.Quest.Performance.3' },
  { id: 'declined', area: 'entry', level: 'must', name: 'when the person says no, nothing breaks and Enter VR still works', rule: 'WebXR: requestSession can reject; the kit\'s: the page catches it' },
  { id: 'leave', area: 'entry', level: 'must', name: 'leaving from the headset brings the page back with Enter VR, its frames stop, and a second visit works', rule: 'WebXR: the end event' },
  // ---- the picture: comfort and speed --------------------------------------------------------------------------
  { id: 'both-eyes', area: 'frames', level: 'must', name: 'every frame draws both eyes', rule: 'WebXR: one view an eye, each in its own viewport' },
  { id: 'in-frame', area: 'frames', level: 'must', name: 'it draws into the headset\'s layer only inside the session\'s own frames', rule: 'WebXR: session.requestAnimationFrame' },
  { id: 'head-tracking', area: 'frames', level: 'must', name: 'the picture follows the head, turned and moved', rule: 'VRC.Quest.Functional.5' },
  { id: 'frame-time', area: 'frames', level: 'must', name: 'each frame\'s work fits the frame at the headset\'s rate (on this machine; the headset is slower)', rule: 'VRC.Quest.Performance.1' },
  { id: 'flashes', area: 'frames', level: 'must', name: 'no more than three flashes in any second', rule: 'WCAG 2.3.1, on each eye\'s whole picture' },
  { id: 'frame-rate', area: 'frames', level: 'must', name: 'any frame rate it asks for is one the headset has', rule: 'WebXR: updateTargetFrameRate and supportedFrameRates' },
  { id: 'recenter', area: 'frames', level: 'must', name: 'a recentre (on a Quest, holding the Meta button) puts the world back in front of the person and breaks nothing', rule: 'VRC.Quest.Functional.9' },
  { id: 'focus', area: 'frames', level: 'must', name: 'with the system menu open it keeps drawing and hides the hands and controllers it drew', rule: 'VRC.Quest.Input.4', headsets: ['quest3'] },
  { id: 'hidden', area: 'frames', level: 'must', name: 'the headset taken off and put back on breaks nothing, and the frames come back', rule: 'VRC.Quest.Functional.2; WebXR: visibilityState hidden' },
  { id: 'gl-leaks', area: 'frames', level: 'must', name: 'a second visit leaves no more GL objects alive than the first', rule: 'the kit\'s: nothing left behind' },
  { id: 'head-locked', area: 'frames', level: 'should', name: 'little of the picture stays fixed to the face as the head turns', rule: 'VRC.Quest.Functional.10' },
  { id: 'eyes-agree', area: 'frames', level: 'should', name: 'both eyes see the same things as the head turns, leans and crouches (nothing cut away or drawn in one eye alone)', rule: 'WebXR: each view draws the one scene from its own eye' },
  { id: 'snap-turn', area: 'frames', level: 'should', name: 'the thumbstick turns the view, so nobody has to turn their body', rule: 'VRC.Quest.Accessibility.7', headsets: ['quest3'] },
  // ---- hands -----------------------------------------------------------------------------------------------------
  { id: 'controllers', area: 'input', level: 'must', name: 'the Touch Plus controllers arrive and the page draws them', rule: 'the kit\'s: in VR nobody can see their real hands (VRC.Quest.Input.3, a should there, asks that drawn ones line up)', headsets: ['quest3'] },
  { id: 'trigger', area: 'input', level: 'must', name: 'the trigger works from either hand', rule: 'WebXR: select events', headsets: ['quest3'] },
  { id: 'grip', area: 'input', level: 'should', name: 'the grip is heard too (grip picks things up, not the trigger)', rule: 'VRC.Quest.Input.2', headsets: ['quest3'] },
  { id: 'hands', area: 'input', level: 'must', name: 'putting the controllers down brings hands the page draws, and back again', rule: 'VRC.Quest.Input.5 and Input.7', headsets: ['quest3'] },
  { id: 'pinch', area: 'input', level: 'must', name: 'a pinch works like the trigger, from either hand', rule: 'WebXR: a hand\'s pinch is its select', headsets: ['quest3'] },
  { id: 'look-pinch', area: 'input', level: 'must', name: 'a look and a pinch works from either hand, with hand tracking and without, and nothing needs a gamepad', rule: 'WebXR transient-pointer (WebKit: natural input on Apple Vision Pro)', headsets: ['visionpro'] },
  { id: 'haptics', area: 'input', level: 'must', name: 'every buzz it sends is well formed (strength 0 to 1, up to 5 seconds)', rule: 'Gamepad haptics: pulse(value, duration)', headsets: ['quest3'] },
  // ---- placement: the person decides where things stand -------------------------------------------------------
  { id: 'move-scene', area: 'placement', level: 'must', name: 'the person can move the scene where they want it, with the controllers and with their hands, and it stays where it is put', rule: 'the kit\'s: the person chooses where the world stands (a recentre alone only turns it to face them)', headsets: ['quest3'] },
  { id: 'move-menus', area: 'placement', level: 'must', name: 'a menu or panel can be moved out of the way of the play space, with the controllers and with the hands, and stays there', rule: 'the kit\'s: nothing the page puts up may stand where the person plays', headsets: ['quest3'] },
  { id: 'on-table', area: 'placement', level: 'must', name: 'a game that stands in one place sits on the table or desk the headset finds, and follows it when the table is higher', rule: 'WebXR plane detection; the kit\'s: a board game is played on a real table', headsets: ['quest3'] },
  // ---- passthrough -----------------------------------------------------------------------------------------------
  { id: 'ar-gating', area: 'passthrough', level: 'must', name: 'a headset with no passthrough is never asked for it', rule: 'WebXR: isSessionSupported("immersive-ar")' },
  { id: 'see-through', area: 'passthrough', level: 'must', name: 'in passthrough the room shows through: the page leaves its background clear', rule: 'WebXR: alpha-blend', headsets: ['quest3'] },
  // ---- sound -----------------------------------------------------------------------------------------------------
  { id: 'sound-starts', area: 'sound', level: 'must', name: 'its sound plays in VR: no sound left waiting for a press that already happened', rule: 'Chrome\'s own autoplay rule: sound waits for a press, and a context made before one stays held until resumed' },
  { id: 'hidden-quiet', area: 'sound', level: 'must', name: 'the sound stops while the headset is off', rule: 'the kit\'s (VRC.Quest.Functional.2 pauses the app)' },
  { id: 'exit-quiet', area: 'sound', level: 'must', name: 'the VR sound stops once you leave VR (when the project says it should)', rule: 'the kit\'s' },
  { id: 'spatial', area: 'sound', level: 'should', name: 'sound placed in the room turns with the head', rule: 'VRC.Quest.Audio.1' },
];

// Lookup table for headset checks by identifier.
export const BY_ID = new Map(CHECKS.map((c) => [c.id, c]));
/** The stand-in headsets, in the order a page is played on them. */
export const HEADSETS = { quest3: 'Meta Quest 3', visionpro: 'Apple Vision Pro' };
/** Whether a check is played on a headset. */
export const playedOn = (c, h) => !c.headsets || c.headsets.includes(h);

/** What a page entry in harness.vr.json may say, filled in with the defaults. Throws with every problem named. */
export function pageConfig(raw, i) {
  const where = 'pages[' + i + ']';
  const p = Object.assign({ settleMs: 800, enterAr: null, ready: null, before: [], probe: null, ignoreErrors: [], skip: {}, headsets: Object.keys(HEADSETS) }, raw || {});
  p.expect = Object.assign({ drawsControllers: true, drawsHands: true, snapTurn: null, sound: false, hiddenSound: 'silent', exitSound: 'any', minClear: 0.2 }, (raw && raw.expect) || {});
  p.moves = Object.assign({ scene: null, menus: null, table: null }, (raw && raw.moves) || {});
  p.budget = Object.assign({ frameMs: null, drawCalls: null, triangles: null, leaks: 0 }, (raw && raw.budget) || {});
  const problems = [];
  if (typeof p.name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,60}$/.test(p.name)) problems.push(where + '.name: a short name');
  if (typeof p.path !== 'string' || !p.path.startsWith('/')) problems.push(where + '.path: the page\'s path on the server, starting with /');
  if (typeof p.enter !== 'string' || !p.enter) problems.push(where + '.enter: the CSS selector of the Enter VR control');
  if (p.enterAr !== null && typeof p.enterAr !== 'string') problems.push(where + '.enterAr: the CSS selector of a separate passthrough control, or leave it out');
  const step = (st) => st && typeof st === 'object' && Object.keys(st).length === 1 && ['press', 'until'].includes(Object.keys(st)[0]) && typeof Object.values(st)[0] === 'string' && Object.values(st)[0];
  if (!Array.isArray(p.before) || !p.before.every(step)) problems.push(where + '.before: a list of steps, each { "press": "<CSS selector>" } or { "until": "<expression>" }');
  // a move: what a person does in the headset to carry a thing, played once with the controllers and once with the
  // hands
  // (a hand given 'squeeze' or 'trigger' pinches). reach puts both hands dx, dy, dz metres from where they rest
  const move = (st) => st && typeof st === 'object' && (
    (Array.isArray(st.reach) && st.reach.length === 3 && st.reach.every((v) => Number.isFinite(v) && Math.abs(v) <= 1) && Object.keys(st).length === 1)
    || (['hold', 'release'].some((k) => ['squeeze', 'trigger', 'pinch'].includes(st[k])) && Object.keys(st).every((k) => ['hold', 'release', 'hand'].includes(k)) && Object.keys(st).filter((k) => k !== 'hand').length === 1 && [undefined, 'left', 'right', 'both'].includes(st.hand))
    || (Number.isInteger(st.frames) && st.frames > 0 && st.frames <= 120 && Object.keys(st).length === 1));
  for (const k of ['scene', 'menus', 'table']) {
    const v = p.moves[k];
    if (v !== null && !(Array.isArray(v) && v.every(move) && (k === 'table' || v.length))) problems.push(where + '.moves.' + k + ': a list of steps, each { "reach": [dx, dy, dz] }, { "hold": "squeeze" | "trigger" | "pinch", "hand": "right" }, { "release": ... } or { "frames": n }' + (k === 'table' ? ' (an empty list when the page finds the table itself)' : '') + ', or leave it out');
  }
  if (Object.keys(p.moves).some((k) => !['scene', 'menus', 'table'].includes(k))) problems.push(where + '.moves: only scene, menus and table');
  for (const k of ['drawsControllers', 'drawsHands', 'sound']) if (typeof p.expect[k] !== 'boolean') problems.push(where + '.expect.' + k + ': true or false');
  if (![null, true, false].includes(p.expect.snapTurn)) problems.push(where + '.expect.snapTurn: true (check it even in passthrough), false (never), or leave it out (check it in VR, not in passthrough)');
  for (const k of ['hiddenSound', 'exitSound']) if (!['silent', 'any'].includes(p.expect[k])) problems.push(where + '.expect.' + k + ': "silent" or "any"');
  if (!(p.expect.minClear >= 0 && p.expect.minClear <= 1)) problems.push(where + '.expect.minClear: a fraction from 0 to 1');
  for (const k of ['frameMs', 'drawCalls', 'triangles']) if (p.budget[k] !== null && !(Number(p.budget[k]) > 0)) problems.push(where + '.budget.' + k + ': a number above 0, or null');
  if (!(Number.isInteger(p.budget.leaks) && p.budget.leaks >= 0)) problems.push(where + '.budget.leaks: a whole number of GL objects a second visit may add');
  if (!Array.isArray(p.ignoreErrors) || !p.ignoreErrors.every((s) => typeof s === 'string')) problems.push(where + '.ignoreErrors: a list of patterns');
  if (typeof p.skip !== 'object' || Array.isArray(p.skip)) problems.push(where + '.skip: { "check-id": "why" }');
  else for (const [id, why] of Object.entries(p.skip)) { if (!BY_ID.has(id)) problems.push(where + '.skip: there is no check ' + id); if (typeof why !== 'string' || why.trim().length < 4) problems.push(where + '.skip.' + id + ': say why'); }
  if (!Array.isArray(p.headsets) || !p.headsets.length || !p.headsets.every((h) => Object.hasOwn(HEADSETS, h)) || new Set(p.headsets).size !== p.headsets.length) problems.push(where + '.headsets: some of ' + Object.keys(HEADSETS).map((h) => '"' + h + '"').join(', ') + ', each once (leave it out for all of them)');
  if (problems.length) throw new Error(problems.join('\n'));
  p.ignore = p.ignoreErrors.map((s) => new RegExp(s));
  return p;
}
