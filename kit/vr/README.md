# The VR checks: a Meta Quest 3 and an Apple Vision Pro in a browser with no headset

`harness/vr/` checks a WebXR page the way a Quest 3 owner and an Apple Vision Pro owner would use it, in a headless
Chrome on any machine, with no headset and no graphics card. Each page is played on both stand-ins unless it names one
(`headsets`). A stand-in headset (`headset.js`) is put into the page before its own scripts; the
runner (`run.mjs`) presses Enter VR as a person would, looks round, moves both hands, pinches, squeezes, pushes the
stick, opens the system menu, takes the headset off and puts it back, recentres, leaves and comes back, and reads what
the page drew for each eye and what it played. On the Vision Pro there is nothing in hand until a person looks and
pinches, and no input has a gamepad, so a page made only for controllers fails there (`look-pinch`). Every check says
which rule it holds and where the rule comes from.

**What it proves:** the page's VR pieces are wired right: Enter VR shows only where a headset can take it, the
session starts from a press with features the headset has, both eyes are drawn every frame inside the session's own
frames, the picture follows the head, the hands and controllers work and switch, the page copes with the system menu,
the headset off, a recentre and a refusal, it leaves cleanly with nothing left behind, passthrough shows the room, and
the sound starts, stops and turns as it should.

**What it does not prove:** how it looks in the lenses (and on a Vision Pro, where the eyes look before a pinch), how fast the headset's own chip draws it (this machine is
faster, so the frame time here is the least the page must meet, never proof it will hold on the headset), what the
cameras see, or whether it is comfortable. Only a person in the headset can say those. A release still gets a try on
the real headset, and that try is written down apart from these checks.

## Start

Node 20 or later and a Chrome or Chromium (`chrome.mjs` looks in the usual places and at Playwright's Chromium;
`CHROME_PATH` names another). Then, in this order:

1. `node harness/vr/selftest.mjs` proves the checks on this machine: the sample page (`harness/vr/sample/`) passes
   every check as it is on both headsets, then is broken on purpose in 52 ways, and each check must fail (or, for a should check, warn)
   exactly when its own fault is in, and only then. One run is behind a Play button its `before` step presses, and a
   short one leaves the press out. Browser concurrency budgets four available CPUs per browser, with at most four
   browsers, so the healthy sample can resume without competing with every fault case at once. All cases still run.
   Keep it green before you trust a red elsewhere.
2. `node harness/vr/run.mjs --init` writes a starting `harness.vr.json` at the repository's root (never over one
   that is there).
3. Fill it in (the settings are below), then `node harness/vr/run.mjs`.
4. Make it a suite: add `"check:vr": "node harness/vr/run.mjs"` to package.json and `check:vr` to
   `harness.config.json`'s suites (P-15). The gate keeps its pass while nothing it read has changed.

`--only trigger,pinch` runs just those checks (and only the visits they need); `--shots out/vr` keeps a picture of
each eye pair at each step, passthrough shown as a checkerboard; `--config other.json` reads another file. A page
from a module can call `runVr({ root | base, pages })` itself. Exit 1 when a must check fails; a should check only
warns, and a skipped check says why.

## harness.vr.json

```json
{
  "root": "public",
  "pages": [{
    "name": "game", "path": "/index.html", "enter": "#enter-vr", "enterAr": null, "before": [],
    "ready": "window.game && window.game.ready", "probe": "window.game.score", "settleMs": 800,
    "expect": { "drawsControllers": true, "drawsHands": true, "snapTurn": null, "sound": false,
                "hiddenSound": "silent", "exitSound": "any", "minClear": 0.2 },
    "moves": { "scene": [{ "hold": "squeeze" }, { "reach": [0, 0.15, 0] }, { "release": "squeeze" }],
               "menus": [{ "reach": [0.25, -0.05, -0.25] }, { "hold": "squeeze" }, { "reach": [0.45, -0.05, -0.25] }, { "release": "squeeze" }],
               "table": [] },
    "budget": { "frameMs": null, "drawCalls": null, "triangles": null, "leaks": 0 },
    "ignoreErrors": [], "skip": {}, "headsets": ["quest3", "visionpro"]
  }]
}
```

| Setting | What it says |
|---|---|
| `root` | the folder the runner serves on 127.0.0.1 itself, relative to this file |
| `base` | instead of `root`: your own server's address. Loopback only (127.0.0.1, localhost, [::1]); any other address is refused |
| `name`, `path` | a short name for the report; the page's path on the server, starting with / |
| `enter` | the CSS selector of the Enter VR control. The runner presses its middle, so a control something covers fails `offers-vr` |
| `enterAr` | the selector of a separate passthrough control, when the page has one (its own visit checks `see-through`) |
| `before` | the steps a person takes before Enter VR shows, in order, in every visit: `{ "press": "#play" }` presses a control's middle once a person could (shown, nothing over it, up to 6 seconds), `{ "until": "expression" }` waits up to 15 seconds for it to be true. Real presses, so the page has the person's activation, as its sound needs. A step that never comes stops the page's checks with its reason |
| `ready` | an expression that is true once the page has set itself up (else it waits `settleMs`) |
| `probe` | an expression whose value changes when a press does something (a score, a count). Without it, `trigger` and `pinch` only know the page listened |
| `expect.drawsControllers`, `drawsHands` | false when the page draws nothing for them on purpose (in passthrough the person sees their own) |
| `expect.snapTurn` | left out: `snap-turn` is checked in VR and skipped in passthrough; true checks it in both; false never |
| `expect.sound` | true when the page makes sound as soon as VR starts, so `sound-starts` waits for it. Leave it false for sound that only plays on an event (a catch, a tap): then `sound-starts` checks only that nothing is still held for a press |
| `expect.hiddenSound`, `exitSound` | "silent" or "any": may sound go on with the headset off, or after leaving VR |
| `expect.minClear` | the share of the view passthrough must show through (0.2: a fifth) |
| `moves.scene`, `moves.menus` | what a person does in the headset to move the scene, and to move a menu or panel out of the way: a list of steps, each `{ "reach": [dx, dy, dz] }` (both hands that many metres from where they rest: 20 cm aside, 35 cm ahead, 40 cm below the eyes), `{ "hold": "squeeze" }` or `{ "release": "squeeze" }` (also "trigger" or "pinch", with `"hand"` "right", "left" or "both"; right if left out) or `{ "frames": n }`. The kit plays them with the controllers and again with the hands (a hand given "squeeze" or "trigger" pinches), then backwards to put things back. Left out, `move-scene` and `move-menus` fail; a page with no menu in the headset skips `move-menus` with why |
| `moves.table` | `[]` when the page finds the table itself (plane-detection or hit-test, which the kit proves by raising the table), or the steps that carry the game onto it by hand. Left out, `on-table` fails; a scene to walk around in, not a game on one spot, skips it with why |
| `budget.frameMs` | the page's own work a frame may take; null: one frame at the headset's rate (11.1 ms at 90 Hz) |
| `budget.drawCalls`, `triangles` | your own limits a frame, or null for none (the kit sets no number it could not check) |
| `budget.leaks` | how many more GL objects a second visit may leave held than the first (0): counted on the headset's own context, after a garbage collection, so only what the page still refers to counts |
| `ignoreErrors` | patterns of page errors that are not the page's (a third party's warning) |
| `skip` | `{ "check-id": "why" }`: a check left out, with the reason printed every run |
| `headsets` | which stand-ins play the page, in order: `quest3`, `visionpro`, or both (left out: both). The checks that need no headset run once, with the first |

## The checks

**Getting in and out**

| Check | Level | What it holds | The rule |
|---|---|---|---|
| `no-webxr` | must | a browser with no WebXR at all shows no Enter VR and loads with no error | the kit's: VR shows only where a headset can take it |
| `no-headset` | must | a browser with WebXR and no headset shows no Enter VR and loads with no error | WebXR: isSessionSupported says no |
| `offers-vr` | must | with a headset the Enter VR control shows, and nothing covers it | WebXR: isSessionSupported says yes |
| `press-only` | must | an immersive session is asked for only from a person's press, never on load or on its own | WebXR: requestSession from a user event, else SecurityError |
| `features` | must | the session starts: every required feature is one the headset gives (the rest optional) | WebXR: a required feature the device lacks refuses the session |
| `first-frame` | must | a head-tracked picture within 4 seconds of the press | VRC.Quest.Performance.3 |
| `declined` | must | when the person says no, nothing breaks and Enter VR still works | WebXR: requestSession can reject; the kit's: the page catches it |
| `leave` | must | leaving from the headset brings the page back with Enter VR, its frames stop, and a second visit works | WebXR: the end event |

**The picture: comfort and speed**

| Check | Level | What it holds | The rule |
|---|---|---|---|
| `both-eyes` | must | every frame draws both eyes | WebXR: one view an eye, each in its own viewport |
| `in-frame` | must | it draws into the headset's layer only inside the session's own frames | WebXR: session.requestAnimationFrame |
| `head-tracking` | must | the picture follows the head, turned and moved | VRC.Quest.Functional.5 |
| `frame-time` | must | each frame's work fits the frame at the headset's rate (on this machine; the headset is slower) | VRC.Quest.Performance.1 |
| `flashes` | must | no more than three flashes in any second | WCAG 2.3.1, on each eye's whole picture |
| `frame-rate` | must | any frame rate it asks for is one the headset has | WebXR: updateTargetFrameRate and supportedFrameRates |
| `recenter` | must | a recentre (on a Quest, holding the Meta button) puts the world back in front of the person and breaks nothing | VRC.Quest.Functional.9 |
| `focus` | must | with the system menu open it keeps drawing and hides the hands and controllers it drew | VRC.Quest.Input.4 |
| `hidden` | must | the headset taken off and put back on breaks nothing, and the frames come back | VRC.Quest.Functional.2; WebXR: visibilityState hidden |
| `gl-leaks` | must | a second visit leaves no more GL objects alive than the first | the kit's: nothing left behind |
| `head-locked` | should | little of the picture stays fixed to the face as the head turns | VRC.Quest.Functional.10 |
| `eyes-agree` | should | both eyes see the same things as the head turns, leans and crouches (nothing cut away or drawn in one eye alone) | WebXR: each view draws the one scene from its own eye |
| `snap-turn` | should | the thumbstick turns the view, so nobody has to turn their body | VRC.Quest.Accessibility.7 |

**Hands**

| Check | Level | What it holds | The rule |
|---|---|---|---|
| `controllers` | must | the Touch Plus controllers arrive and the page draws them | the kit's: in VR nobody can see their real hands (VRC.Quest.Input.3, a should there, asks that drawn ones line up) |
| `trigger` | must | the trigger works from either hand | WebXR: select events |
| `grip` | should | the grip is heard too (grip picks things up, not the trigger) | VRC.Quest.Input.2 |
| `hands` | must | putting the controllers down brings hands the page draws, and back again | VRC.Quest.Input.5 and Input.7 |
| `pinch` | must | a pinch works like the trigger, from either hand | WebXR: a hand's pinch is its select |
| `look-pinch` | must | a look and a pinch works from either hand, with hand tracking and without, and nothing needs a gamepad | WebXR transient-pointer (WebKit: natural input on Apple Vision Pro) |
| `haptics` | must | every buzz it sends is well formed (strength 0 to 1, up to 5 seconds) | Gamepad haptics: pulse(value, duration) |

**Placement**

| Check | Level | What it holds | The rule |
|---|---|---|---|
| `move-scene` | must | the person can move the scene where they want it, with the controllers and with their hands, and it stays where it is put | the kit's: the person chooses where the world stands (a recentre alone only turns it to face them) |
| `move-menus` | must | a menu or panel can be moved out of the way of the play space, with the controllers and with the hands, and stays there | the kit's: nothing the page puts up may stand where the person plays |
| `on-table` | must | a game that stands in one place sits on the table or desk the headset finds, and follows it when the table is higher | WebXR plane detection; the kit's: a board game is played on a real table |

**Passthrough**

| Check | Level | What it holds | The rule |
|---|---|---|---|
| `ar-gating` | must | a headset with no passthrough is never asked for it | WebXR: isSessionSupported("immersive-ar") |
| `see-through` | must | in passthrough the room shows through: the page leaves its background clear | WebXR: alpha-blend |

**Sound**

| Check | Level | What it holds | The rule |
|---|---|---|---|
| `sound-starts` | must | its sound plays in VR: no sound left waiting for a press that already happened | Chrome's own autoplay rule: sound waits for a press, and a context made before one stays held until resumed |
| `hidden-quiet` | must | the sound stops while the headset is off | the kit's (VRC.Quest.Functional.2 pauses the app) |
| `exit-quiet` | must | the VR sound stops once you leave VR (when the project says it should) | the kit's |
| `spatial` | should | sound placed in the room turns with the head | VRC.Quest.Audio.1 |
A must check fails the run; a should check warns. The rules: the WebXR Device API and MDN's notes on it; Meta's
requirements for Quest apps (VRC.Quest, published for its store: a web page is not bound by them, but they say what a
Quest owner expects); WCAG 2.3.1 for flashes. A rule marked "the kit's" is ours, said as ours. `checks.mjs` holds
this list; the selftest fails when this table and that list differ.

**On which headset.** Every check is played on each headset, but these: `focus`, `snap-turn`, `controllers`,
`trigger`, `grip`, `hands`, `pinch`, `haptics`, `move-scene`, `move-menus`, `on-table` and `see-through` are the Quest 3's alone (a Vision Pro has no
controllers, no stick, no system menu state its WebKit documents, and its Safari gives no passthrough session), and
`look-pinch` is the Vision Pro's alone. `no-webxr` and `no-headset` need no headset and run once a page.

## When a check fails

| Check | What it usually is |
|---|---|
| `no-webxr`, `no-headset` | Enter VR shown before `navigator.xr.isSessionSupported()` answered yes |
| `press-only` | `requestSession` called on load, on a timer, or after an await that lost the press. Ask for the session first thing in the press's handler |
| `features` | a feature in `requiredFeatures` the headset lacks (depth sensing, layers): make it optional and cope without it |
| `first-frame` | slow loading after the press: load before Enter VR shows, and ask for the session first |
| `declined` | a `requestSession` rejection nobody catches, or Enter VR left disabled after it |
| `in-frame` | a second loop on `window.requestAnimationFrame` drawing into the headset's layer: on some devices it keeps running during a session, and outside the session's own frames the layer cannot be drawn into. With three.js, call `renderer.setAnimationLoop()` before `renderer.xr.setSession()`: called after, it starts the window's loop again |
| `both-eyes` | drawing one view, or every view into the same viewport |
| `head-tracking` | the camera never takes the viewer pose (or only its turn, not its place) |
| `focus` | with `visibilityState` "visible-blurred" the input poses stop, but things the page draws at the hands (pointers, beams, wrist menus, its own hand joints) stay where they were: hide them until it is "visible" again. The menu is opened with the controllers in hand and again with hands, and they are put down while it is open: whatever the page draws less once they are gone was left at the hands (a pause panel stays in both, and is fine). A lively scene is counted only while it holds still, so things coming and going are not taken for hands. three.js hides its own controller and hand groups; what the page added beside them is the page's to hide |
| `controllers`, `hands` | nothing more is drawn with them in hand and the picture does not follow them: draw something at each grip (a controller) and each joint (a hand). A page that swaps its own things as they come passes once its picture follows the hands as the kit moves them |
| `hidden`, `hidden-quiet` | nothing listens for the session's `visibilitychange`: pause the sound (and the game) on "hidden", carry on at "visible", or stay paused until the person carries on with one press (the kit gives one trigger, or one pinch on the Vision Pro, and waits 6 s, so a short count is fine) |
| `sound-starts` | an AudioContext made before the press stays suspended: make it, or `resume()` it, inside the press. A page whose sound only plays on an event sets `expect.sound` to false |
| `offers-vr` | Enter VR hidden, or something over its middle (the failure names it: a tip, a dialog, a curtain). A page that asks for a press first lists it in `before` |
| `controllers`, `hands` | nothing more drawn with them in hand than without. Each count is taken until two pairs agree, so a lively scene does not decide it |
| `leave`, `gl-leaks`, `exit-quiet` | the session's `end` event not handled: stop the loop, free what the visit made, stop its sound, show Enter VR again. For `gl-leaks`, the second visit switches to hands and back as the first did, so something made each time a hand comes and kept counts too. With three.js, a mesh taken out of the scene keeps its buffers until its geometry's `dispose()` is called |
| `move-scene`, `move-menus` | no grab (a grip held on a controller, a pinch held with a hand) that carries the world or the panel with the hand; or one for the controllers only (the kit tries both, and names the one that did nothing); or a thing that goes back where it was once let go. Before each move the kit holds and lets go with the hands still: a pinch is also a select, so what that alone changes does not count as a move. A recentre is not a move: it only turns the world to face the person |
| `on-table` | a board drawn at a fixed height: ask for `plane-detection` (optional) and stand the game on the horizontal plane at table height (the kit raises its table from 0.74 to 0.95 m and back, and the picture must follow), or ask for `hit-test` and place it where the ray strikes; a page with neither names the steps that carry it there by hand |
| `see-through` | a clear colour with alpha 1, or a sky drawn over everything, in an immersive-ar session |
| `flashes` | a bright full view flash more than three times in a second (a hit, a lightning effect) |
| `head-locked` | a menu or text drawn in the view's own space, not the room's. Cells are compared as the screen codes light (in linear light two dark greys a person sees apart can differ by less than 0.002), and a cell near black in both pictures is left out, as it cannot show whether it moved. A cell counts as fixed only if it stayed put when the head turned, moved and tipped: a repeating floor can land on itself for one or two of them |
| `eyes-agree` | something one eye shows and the other does not: a near clip plane cutting a wall or a rail the head came close to, culling done once for one eye's view, a sky or fill drawn into one viewport alone. Each eye's 32 by 32 picture is compared with the other's slid up to 6 cells sideways (as near things sit apart between the eyes); a cell no slide can match, by more than a fifth of the screen's light, counts. Two cells at each side are left out, where each eye sees past the other's edge |
| `look-pinch` | the page acts on presses read from `inputSource.gamepad` (a Vision Pro's inputs have none: listen for the session's `select` event), or reads `gamepad.` without checking it is there, so the pinch throws. Nothing exists until the pinch: a page that keeps the input sources from the start sees the pinch arrive as a new one (`inputsourceschange`) and go when it ends |

## The stand-in Quest 3

It answers as a Quest 3 does, with these facts and their sources:

| Fact | Source |
|---|---|
| 2064 x 2208 a side, 96 degrees tall, Touch Plus controllers, hand tracking, colour passthrough | Meta's device comparison: https://developers.meta.com/horizon/essentials/compare-devices |
| the modes (inline, immersive-vr, immersive-ar), the features, the frame rates 72, 80, 90 and 120 with 90 the usual one, alpha-blend in immersive-ar, the profile names, the xr-standard button layout, a hand's pinch on button 0, the user agent | Meta's own WebXR emulator, IWER 2.8.0 (MIT licence; read, never copied): https://github.com/meta-quest/immersive-web-emulation-runtime |
| an immersive session only from a person's press, one at a time; a required feature the device lacks refuses it; the layer only inside the session's frames | the WebXR Device API, and MDN: https://developer.mozilla.org/en-US/docs/Web/API/WebXR_Device_API/Permissions_and_security, https://developer.mozilla.org/en-US/docs/Web/API/XRWebGLLayer/framebuffer, https://developer.mozilla.org/en-US/docs/Web/API/XRSession/requestAnimationFrame |
| what a Quest owner expects (VRC.Quest.Performance, Functional, Input, Audio, Accessibility) | https://developers.meta.com/horizon/resources/publish-quest-req |
| flashes | WCAG 2.3.1, Three Flashes or Below Threshold |

It gives: `navigator.xr`, sessions, frames, reference spaces (viewer, local, local-floor, bounded-floor, unbounded)
with offsets and reset events, XRWebGLLayer with a real framebuffer, two Touch Plus controllers with gamepads and
haptics, two tracked hands with all 25 joints, a room (a floor, a table at 74 cm the runner can raise, a wall) for plane
detection, hit tests and anchors, buttons held down for as long as a grab lasts, the system menu ("visible-blurred"), the headset off ("hidden"), `updateTargetFrameRate` and the
end event. It does not give WebXR Layers (XRWebGLBinding is taken away, as Meta's emulator does, so three.js and the
like draw through XRWebGLLayer), depth sensing or mesh detection (a Quest 3 has both, so a page that requires them is
refused here, and should make them optional anyway), the cameras, or DOM overlay.

## The stand-in Apple Vision Pro

It answers as Safari on an Apple Vision Pro does, as far as Apple and WebKit say, and the rest is the kit's reading,
said as such:

| Fact | Source |
|---|---|
| Safari on visionOS 2 and later supports immersive-vr sessions | WebKit, "News from WWDC24": https://webkit.org/blog/15443/news-from-wwdc24-webkit-in-safari-18-beta/ |
| no controllers by default; `inputSources` empty until a pinch, which adds a `transient-pointer` input for the length of the pinch (`inputsourceschange`, `selectstart`, then `select`, `selectend`, `inputsourceschange`); its ray from between the eyes along the gaze, its grip at the pinching fingers; with hand-tracking granted, two `tracked-pointer` hands first, for their pose only, firing no events | WebKit, "Introducing Natural Input for WebXR in Apple Vision Pro": https://webkit.org/blog/15162/introducing-natural-input-for-webxr-in-apple-vision-pro/ |
| 23 million pixels; 90, 96, 100 and 120 Hz | Apple's specifications: https://www.apple.com/apple-vision-pro/specs/ |
| the kit's reading, where those say nothing: no immersive-ar session; no gamepad on any input; frame rates not offered to the page (`supportedFrameRates` null, the frame budget at 90 Hz); the features viewer, local, local-floor and hand-tracking; about 3660 x 3200 a side, 100 degrees tall; Safari's desktop user agent | the kit's |

Its inputs are `gaze` (nothing until a pinch, as it starts) and `gaze-hands` (the two tracked hands too, when the page
asked for hand-tracking). Apple also lists the PlayStation VR2 Sense controller as an accessory; whether Safari gives
it to WebXR is not documented, so the stand-in has none and a page must not need it. Apple's own tools for the real
thing: the visionOS Simulator and, in Safari on a Mac, Develop > Open Page With > Apple Vision Pro (WebKit's post above).

## Safety

It opens only 127.0.0.1: the folder it serves (no path that climbs out, no dot file or folder, GET and HEAD only) or
your server on the loopback. Chrome runs headless with a throwaway profile and its sandbox on (off only as root on
Linux, where Chrome cannot start with it, or when `VR_NO_SANDBOX=1` says so), WebGL in software, and sound muted.
The stand-in holds no address, sends nothing and stores nothing. Nothing here needs a package.
