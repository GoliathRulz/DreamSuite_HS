# The Adaptive Framework

**A fit procedure for games that must work on every screen, in every hand, for every player.**

Version 1.1, 2026-10-27 (1.1: the text floor is 13 px on phones and tablets, with a bigger-text choice for players). Built from the device and fit tests of a live web game played on phones, tablets, foldables
and computers, and from every fault those tests let through before they were sharpened.

> **For the developer.** Give this file and the `kit/` folder to Claude (or another capable coding assistant) with the
> prompt in section 12. It will set the test up for your game, run it on every device in the matrix, look at every
> screenshot, and hand you a report (HTML and PDF) that says what is not working, where to focus fixes first, and what
> to improve. Each run teaches the next one: the procedure corrects its own assumptions.
>
> **For Claude.** You are initializing and running a fit test for the game in front of you. Read sections 1 to 11
> before you write anything; section 9 is your procedure, step by step, with what "done" means at each step. Follow
> the claims rules in section 2.14: never say a screen fits without the evidence that it does.

## Contents

1. [What adaptive means](#1-what-adaptive-means)
2. [The design areas](#2-the-design-areas)
3. [The rules the scan holds](#3-the-rules-the-scan-holds)
4. [The device matrix](#4-the-device-matrix)
5. [The kit](#5-the-kit)
6. [Describing your game: the config](#6-describing-your-game-the-config)
7. [The look: what only eyes can check](#7-the-look-what-only-eyes-can-check)
8. [The report](#8-the-report)
9. [The procedure, step by step](#9-the-procedure-step-by-step)
10. [Learning: the procedure corrects itself](#10-learning-the-procedure-corrects-itself)
11. [Real devices and native apps](#11-real-devices-and-native-apps)
12. [The prompt to start](#12-the-prompt-to-start)
13. [Words used here](#13-words-used-here)

## 1. What adaptive means

A game is adaptive when every screen a player can bring, held every way they can hold it, in every state the game can
be in, gives them the whole game: nothing past the edge, nothing on top of a button, nothing under the camera, every
word readable, every control big enough for a thumb, and the same game still there after they turn the phone or open
the fold.

Seven principles carry everything below:

1. **Design for space, not position.** Parts get their own space (grid and flex areas). A part placed at a fixed spot
   over space another part may grow into will, one day, sit on it.
2. **The current window, never the device's name.** Lay out from the size you have now, again on every resize. Never
   from a list of phones, a cached screen size, the user agent, or which way the device says it is held.
3. **Never shrink to fit.** Words and controls have floors. Out of room, a screen wraps, scrolls, moves a section or
   changes its layout; it never draws its words smaller.
4. **One living session.** A turn, a fold, a resize or a keyboard opening lays the screen out again. It never reloads,
   never restarts a match, never loses a selection or an unsaved edit.
5. **Measure, then look.** A rule is a number and a check that fails when the number is broken. A scan measures; only
   eyes see cropped art, a colour carrying meaning alone, or a screen that is clean and still wrong. Do both.
6. **Evidence has a kind.** A browser emulating a phone proves browser layout only. A simulator proves that simulator.
   A real device proves that device. Record each kind separately and claim only what was checked.
7. **Every fault teaches.** Every fix becomes a lesson with a check that fails on the old fault. Every fault the test
   missed changes the test.

## 2. The design areas

Every area a game's design must consider to adapt. Each lists its rules, the numbers, how to build for it, and how it
is checked: **scan** (the kit measures it on every run), **look** (the review of every screenshot, section 7) or
**device** (a real device, section 11). The AF ids are the scan's rules (section 3).

### 2.1 Screens and shapes

- Support the narrowest phone a player can bring: **320 CSS px wide**. Test it on every change, not only before a
  release.
- Phones upright and sideways, tablets upright and sideways, foldables closed, open and partly folded, an app's own
  window (smaller than its display), small and short computer windows (1280 x 600), and big screens (2560 wide).
- A sideways phone with the browser's bars showing has about **320 px of height**; design for **280** as the least a
  layout must survive.
- Big screens: the layout grows with the screen. A phone column standing in the middle of a 1920 px screen is a
  layout that stopped adapting.
- **Touch does not make a phone and narrow does not make a phone.** A touch laptop is a computer; a narrow desktop
  window is a computer. Tell a phone by its size and touch together, never by the user agent alone (a tablet's browser
  can send a desktop agent).
- Check: **scan** on the whole matrix (section 4).

### 2.2 Layout and space

- **Nothing sits on a button** (AF-OVERLAP): no control crosses another control, words that are not its own, a
  picture or a drawn box, and nothing lies on top of a control (a press there would go to the thing on top). Two boxes
  overlap when they share more than **1.5 px** both ways.
- Lay screens out as grid or flex areas. A fixed corner of buttons reserves its measured size beside it. A sticky bar
  never sits over a list that scrolls under it: the list scrolls in its own box between the bars.
- **Nothing past the edge** (AF-OFFSCREEN): the page never scrolls sideways, no control or word runs past the screen,
  and a phone never shows the page zoomed out to fit. Give grid and flex cells `min-width: 0`; turn wide tables into
  cards on a phone.
- A bounded list on a short screen scrolls inside itself, with the **first and last item reachable** and its actions
  kept in view.
- Heights: use the dynamic viewport (`100dvh`) or measure; a full-screen overlay on a phone follows
  `visualViewport`, which shrinks when the keyboard or the browser's bars come in.
- A layout run from size events measures only when the size or the content changes, never on every scroll (a
  re-measure under a finger can eat a tap).
- A box that holds something placed from measurements re-measures with a `ResizeObserver`, and again when content
  arrives late.
- **A computer uses its full screen.** Write a screen's parts once, in a phone's order, and on a wide window move them
  into columns at widths chosen from the narrowest each part reads at; let each part lay itself out by its own box (a
  container query), not the window's; keep focus when a part moves, and put every part back in the phone's order when
  the window narrows. No narrow column down the middle of a wide screen, and no short part beside a long empty stretch.
  Measure the columns on a page opened at each size, never on one widened from a phone: a phone may draw less.
- Check: **scan** (AF-OVERLAP, AF-OFFSCREEN); **look** for the first and last item of every list.

### 2.3 Safe areas: the camera, the home bar, the rounded corners

- The viewport line carries `viewport-fit=cover`, and every edge-facing bar, sheet and panel pads by
  `max(its own padding, env(safe-area-inset-<edge>))`.
- **Upright**, the camera's band is the top: controls and words sit below it (insets of 47 to 62 px on notched and
  island phones, 20 on a phone with a plain status bar). **Backgrounds may run behind it; nothing a player reads or
  presses may.** The home bar's 34 px at the bottom is the same.
- **Sideways**, the browser reports the camera's side and the far side alike (47 to 62 px each) and 21 px for the home
  bar. A game that gives the far side back must still keep its buttons **18 px off the rounded edge** there.
- **Jumps land below the band** (AF-JUMP): `scroll-padding-top: env(safe-area-inset-top)` on the page and on every box
  that scrolls under it, so a link or focus jump does not park its target under the camera.
- Any picture of an iPhone screen (a store screenshot, a trailer) is drawn with the insets on.
- Check: **scan** (AF-SAFE, AF-JUMP) with both insets and the turn emulated, camera left and camera right; **device**
  on at least one real notched phone, both ways round.

### 2.4 Readability and text

- **No word under the floor** (AF-TEXT): **13 CSS px** is the smallest step of the type scale on phones and tablets,
  at the game's normal text size. Reading text and numbers that matter (scores, prices, timers) sit a step or two
  above it. A computer is more flexible: a word under 13 px there is polish (P3), never ahead of a real fault.
- **13 px is the least a word may be, never the size to aim for.** Size each word by design: headings and titles keep
  their larger sizes and are never brought down to the floor; small print (labels, captions, notes, hints) may sit at
  13 px where the design calls for it, never under.
- Words drawn on a canvas shrink with the canvas: a canvas scaled to 60 % turns 20 px words into 12. Reading text sits
  as page text over the canvas, or the canvas words are sized for the smallest scale it is drawn at.
- **No words cut off** (AF-CUT): a box takes the lines its words need; no trimming to "...". Measure every box with
  **the longest text it can show** (the longest name, the biggest number, every language you ship, signed in and as a
  guest), not only the text on screen today.
- Contrast holds against painted and moving backgrounds, not only flat colour.
- **Players make text bigger.** Every game offers a bigger-text choice (for example Normal, Larger and Largest, or
  100, 125 and 150 %), kept for the player, and every screen holds at its largest: nothing overlapping, nothing cut
  off, nothing past the edge. The 13 px floor is the base; the choice is how a player who needs more gets it. Never
  stop the browser's own zoom either.
- Check: **scan** (AF-TEXT, AF-CUT); **look** for contrast and for words on art; the scan again at the largest text
  size, as a variant marked `bigText: true` (section 6). A run without one says NOT RUN for it.

### 2.5 Touch, pointer and keyboard

- **Every control 44 x 44 CSS px** (AF-TARGET); **48** is the design target on a touch screen (the scan warns under
  it). Grow controls with `min-height` and `min-width`, never a fixed height, and keep the minimum in every
  small-screen block (a later `min-width: 0` on a row's children quietly undoes it).
- An item in a scrolling row takes `flex: none` so the row cannot squeeze it. A tap area on a picture gets a
  `::before` of `max(100%, 44px)`.
- Nothing needs hover: every hover reveal has a tap and a focus way in.
- A drag that the screen moves under (a turn, a fold, a resize) is cancelled safely: a cancelled gesture never
  merges, moves, sells, spends, discards or concedes, and leaves no ghost behind.
- The keyboard reaches every control in a sensible order, focus is always visible, and a modal keeps focus inside it
  and returns it on close.
- Check: **scan** (AF-TARGET); **look** and **device** for drags and the keyboard walk.

### 2.6 Typing and forms

- **Typing boxes 16 px or more** (AF-INPUT): an iPhone zooms the whole page in when a player taps a box with smaller
  text. One base rule (`input, textarea, select { font-size: 16px }`) ends it everywhere. This sits above the 13 px
  reading floor on purpose: it is the phone's own behaviour, not a reading size.
- **Never stop the zoom** (AF-VIEWPORT): the viewport line is `width=device-width, initial-scale=1,
  viewport-fit=cover`; never `maximum-scale=1` or `user-scalable=no`.
- When the keyboard opens, the box being typed in and its Send or Done stay in view (follow `visualViewport`).
- Check: **scan** (AF-INPUT, AF-VIEWPORT); **device** with the keyboard open.

### 2.7 Navigation, overlays and the way out

- Every screen has a visible way back or out, in the same place on every screen, clear of the play area.
- Modals and sheets: only the top layer is in play; they fit the smallest screen with their close button in reach;
  they never trap the player.
- Passing notes (toasts) never cover a control a player needs right then.
- Long lists page or scroll in their own box; the page itself does not grow without end.
- Check: **scan** measures only the top layer and ignores passing notes; **look** for the way out on every screen.

### 2.8 Motion, colour and comfort

- Respect `prefers-reduced-motion`: entrances, shakes and parallax calm down or stop; the game still says what
  happened.
- Colour never carries meaning alone: a mark, a shape or a word goes with it.
- Screens settle: entrances finish and the layout holds still, so a player (and the test) can read it.
- Check: **scan** with `--reduce-motion`; **look** for colour-only meaning; the run reports screens that never held
  still (AF-STILL).

### 2.9 Accessibility

- **Every control has a name** (AF-NAME) a screen reader can say: an icon button carries `aria-label` and `title`;
  a canvas control gets a named element in the page's accessibility layer.
- Large text, screen reader order, keyboard focus and reduced motion are checked, not assumed. If canvas content
  cannot reflow, keep an accessible way to inspect it and write its limits down.
- Check: **scan** (AF-NAME); **device** with the screen reader on and the largest text.

### 2.10 State continuity: turns, folds, background and resume

- **One living session through a turn or a fold** (AF-STATE): the same page, no reload, the same match, the same
  selection, the same unsaved edit. The kit turns the screen and back through several cycles and compares a
  fingerprint of your game's state; a release run on a foldable does **ten** fold and unfold cycles.
- Test mid-drag, with a card selected, a modal open, the keyboard open, an animation running and an unsaved edit.
- Background and resume, a cold start in each shape, and a relaunch keep the player's progress.
- Check: **scan** with `--transitions` and a `fingerprint` (section 6); **device** for background, resume and relaunch.

### 2.11 Loading, errors and speed

- Give each screen a **ready signal** the test can wait on (a flag or an attribute), so it is measured when a player
  would see it.
- **No console errors and no failed requests** (AF-ERROR): a broken screen measures wrong and hides real faults.
- The test blocks and lists every call to another host, so it never sends anything out (analytics, ads, payments)
  and you see every outside dependency.
- Load what the first screen needs first; load art on demand as it comes into view, not everything because the
  screen got bigger. The report records how long each view took to hold still, to compare runs.
- Check: **scan** (AF-ERROR, AF-STILL, the timing).

### 2.12 Platform packaging

- Web app manifest with `scope` covering every page the game opens, a full home-screen icon set (180, 192, 512 and a
  512 maskable), and a start page that works offline if the game claims to.
- iPhone and iPad web: the viewport line above, 16 px typing boxes, safe-area padding, `visualViewport` for overlays.
- A native wrapper (a web view in an app): the same rules in the app's own window, which may be smaller than the
  display and may be upright on a sideways display; geometry from the current window only; native sheets (share,
  print, purchase) open from a visible source and return to the same game.
- Store screenshots show the real layout with the real insets on.
- Check: **look** at the manifest and icons; **device** for the wrapper (section 11).

### 2.13 Content and player states

- Every screen in its **fullest state**: the longest names, the most items, every badge, the open menu, the result
  sheet, the error message. An empty screen passes rules a full one fails.
- Every **player state**: a guest and a signed-in player, a first visit and a returning one, a player with nothing
  and a player with everything.
- **Every text variant**: each language, each long label, each number at its largest.
- Check: **scan** over the screens and variants you list in the config; **look** at each.

### 2.14 Evidence and claims

- Statuses are PASS, FAIL, NOT RUN or NOT APPLICABLE with a reason. A blank is NOT RUN.
- A claim names its evidence: the run, the device list, the screenshots. "Fits on every phone" needs the run that
  shows it; "checked on a real iPhone" needs the date and who checked.
- Browser emulation, simulators, real devices and a person's own eyes are recorded separately and never stand in for
  each other.
- What was not run is listed as not run, with the reason, never left out.

## 3. The rules the scan holds

`adaptive-scan.js` measures what a player sees on this screen, at this size, right now. It never changes the page.
What a player cannot see does not count (a box is cut by every scroll box and clip around it and by the screen); only
the top layer is measured (with a modal open, the modal); a full-screen curtain puts what is under it out of play; a
passing note is not counted.

| Rule | What it holds | The numbers | Level |
| --- | --- | --- | --- |
| AF-OVERLAP | Nothing sits on a button: no control crosses another control, words not its own, a picture or a drawn box; nothing lies on top of a control | More than 1.5 px shared both ways | P1 |
| AF-TEXT | No word under the floor | 13 CSS px at the normal text size | P2 on a touch screen (phones, tablets), P3 on a computer |
| AF-TARGET | Every control big enough for a thumb | 44 x 44 CSS px; 48 on a touch screen is a warning | P1 under 44, P3 under 48 on touch |
| AF-INPUT | Typing boxes never make an iPhone zoom | 16 px text | P1 |
| AF-OFFSCREEN | Nothing past the edge; no sideways scroll; no zoomed-out page on a phone | The screen's width, not the window's | P1 for a control past the edge, P2 for a page that scrolls sideways or shows zoomed out |
| AF-SAFE | Controls inside the safe area on every edge; words out of the camera's band; buttons clear of the far rounded edge | `env(safe-area-inset-*)` as the device reports; 18 px from the far edge | P1 for a control, P2 for words, P3 for the far edge |
| AF-JUMP | A page that scrolls under the camera's band keeps scroll padding for jumps | `scroll-padding-top` at least the top inset | P3 |
| AF-CUT | No words cut off by their box; none trimmed to "..." | A box's content against its own size | P2 |
| AF-NAME | Every control has a name a screen reader can say | A label, `aria-label`, `title` or words | P2 |
| AF-VIEWPORT | The viewport line never stops a player's own zoom | No `maximum-scale=1`, no `user-scalable=no` | P2 |
| AF-ERROR | No console errors, no failed requests, every outside host listed | Any | P1 for an error or a screen not reached, P2 for a failed request, P3 for an outside host |
| AF-STATE | One living session through a turn or a fold | No reload; the state fingerprint unchanged | P1 |
| AF-STILL | The screen holds still to be measured | 20 s at most | P3 |

The levels are the triage order:

- **P1, blocks play**: a player cannot press, read or reach something the game needs. Fix first.
- **P2, hard to read or use**: the game works but fights the player. Fix next.
- **P3, polish**: worth fixing, never ahead of a P1 or P2.

The exact level of each finding is in the scan's source; when a rule's level and this table disagree, the source is
right and this table is fixed in the same change.

**Numbers are a decision.** Lower a floor only as a written decision: an exemption selector in the config's `scan`
block, or an accepted finding with a reason and a date (section 6). Never by editing the scan to pass.

## 4. The device matrix

`kit/devices.json` holds every device: its size in CSS px as the browser sees it, its touch screen, its user agent,
its safe-area insets as iOS reports them, and for an iPhone held sideways the turn (90 for the camera on the left, 270
for the right). The **core** tier runs on every change; the **full** tier runs before a release.

**Core (16 devices):**

| Device | Size | Insets (top, right, bottom, left) | Why it is here |
| --- | --- | --- | --- |
| iPhone SE (1st generation), upright | 320 x 568 | 20, 0, 0, 0 | The narrowest phone a game runs on |
| iPhone 14, upright | 390 x 844 | 47, 0, 34, 0 | The most common notched size |
| iPhone 16 Pro Max, upright | 440 x 956 | 62, 0, 34, 0 | The widest iPhone and the deepest camera band |
| Android, narrow, upright | 360 x 800 | none | A narrow Android |
| Galaxy S23 Ultra, upright, Samsung Internet | 384 x 824 | none | A Samsung flagship, narrower than an iPhone 14; its browser hides the model, so fit by size |
| iPhone SE, sideways | 667 x 375 | none | A small sideways phone with no camera inset |
| iPhone 14, sideways, camera left | 844 x 390 | 0, 47, 21, 47 (turn 90) | The camera on the left |
| iPhone 14, sideways, camera right | 844 x 390 | 0, 47, 21, 47 (turn 270) | The camera on the right |
| iPhone 16 Pro Max, sideways | 956 x 440 | 0, 62, 21, 62 (turn 270) | The widest sideways iPhone |
| Android, sideways | 740 x 360 | none | A short Android |
| Galaxy S23 Ultra, sideways, Samsung Internet | 824 x 384 | none | The long sideways Samsung (2.15:1): the stage fills to the edges |
| iPad, upright | 820 x 1180 | 24, 0, 20, 0 | A tablet upright |
| iPad Pro, sideways | 1366 x 1024 | 24, 0, 20, 0 | A tablet as wide as a laptop |
| PC window | 1280 x 720 | none | A small 16:9 window |
| Desktop | 1920 x 1080 | none | The common desktop |
| Short PC window | 1280 x 600 | none | A window with little height |

**Full tier adds:** more iPhones upright (375 x 667, 375 x 812, 402 x 874, 430 x 932) and sideways (568 x 320,
812 x 375, 852 x 393, 874 x 402, 896 x 414, 932 x 430), Safari's bars taking the height (844 x 320) and the least
height a layout must survive (844 x 280); Androids (360 x 740, 412 x 915, 640 x 360, 915 x 412); a tall tablet
(1032 x 1376) and an iPad sending a desktop agent; a foldable closed (466 x 678, 678 x 466), open (669 x 951,
951 x 669) and partly folded (951 x 310), and an app's own windows on it (382 x 644, 669 x 835, 867 x 635, and 456 x 635:
a sideways display can give an upright window); computers at 1280 x 800, 1366 x 768, 1440 x 900 and 2560 x 1305; a
touch laptop (1536 x 730, touch does not make a phone) and a narrow desktop window (420 x 900, narrow does not make a
phone).

To add a device, add an entry to `devices.json` with `id`, `name`, `group`, `w`, `h`, `touch`, `agent`, `insets`,
`turn` and `camera` where they apply, `tiers` and a `why`. A device added because a run missed something also goes
into the lessons file (section 10), so it stays.

## 5. The kit

| File | What it does |
| --- | --- |
| `adaptive-run.mjs` | Opens the game in Chromium dressed as each device, brings each screen to its state, waits for it to hold still, scans it at rest and scrolled, photographs it, records errors, failed requests and outside hosts, runs the turns and folds, applies the lessons, keeps the history, and writes the report |
| `adaptive-scan.js` | The in-page measure (section 3). It also runs by hand: paste it into a browser console and call `adaptiveScan()` |
| `adaptive-report.mjs` | `report.html`, `report.pdf` and `lesson-drafts.md` (section 8) |
| `devices.json` | The matrix (section 4) |
| `adaptive.config.example.mjs` | The config to copy (section 6) |
| `adaptive-lessons.example.json` | The lessons file's shape (section 10) |
| `selftest/` | A page of planted faults and a clean page |

It needs Node 18 or newer and Playwright's Chromium (`npm i -D playwright && npx playwright install chromium`).

```sh
node adaptive-run.mjs selftest                                       # proves the kit: 25 passed, 0 failed
node adaptive-run.mjs --config adaptive.config.mjs                   # the core matrix
node adaptive-run.mjs --config adaptive.config.mjs --tier full --transitions --cycles 10   # before a release
node adaptive-run.mjs report --out adaptive-report                   # rebuild the report after notes.json
```

Options: `--tier core|full`, `--devices id,id`, `--screens name,name`, `--out folder`, `--transitions`,
`--cycles n`, `--fonts wide` (measure in a wider font as well: a different font changes every line's length),
`--reduce-motion`, `--dpr 2`, `--no-lessons`. A run exits with code 1 when it finds anything at P1, so it can gate a
build.

How the kit dresses a device (Chrome DevTools protocol): `Emulation.setDeviceMetricsOverride` (size, mobile, screen
size, screen orientation and angle), `Emulation.setTouchEmulationEnabled`, `Emulation.setUserAgentOverride`,
`Emulation.setSafeAreaInsetsOverride` (the insets; where a Chromium cannot, the safe-area rules are reported NOT RUN,
never passed), `Emulation.setEmulatedMedia` (reduced motion) and `Page.setFontFamilies` (wide fonts). Screenshots go
through `Page.captureScreenshot`, which keeps the emulated turn.

## 6. Describing your game: the config

Copy `adaptive.config.example.mjs` to `adaptive.config.mjs` and fill it in. Every field:

| Field | What it is |
| --- | --- |
| `name`, `build` | Shown on the report; the history compares runs by `build` (a commit or a version) |
| `baseUrl` or `serve` | An address you run yourself (a dev server, a staging site you own), or a folder of static files the kit serves |
| `allowHosts` | Outside hosts the game cannot draw without (a font host). Everything else is blocked and listed |
| `ready` | A function run in the page, true when a screen is ready to measure |
| `screens` | Every screen and state: `name`, `path`, an optional `setup(page)` that clicks or types it into its state, an optional `ready` of its own |
| `variants` | Player states every screen is run in (guest, signed in, the largest text size), each with a `setup(page)`; the largest text size is marked `bigText: true` (section 2.4) |
| `transitions` | Turns and folds: `from` and `to` device ids, the `screen`, `cycles` |
| `fingerprint` | A function returning a small picture of the game's state that must survive a turn |
| `canvas` | For a game drawn on a canvas: a function returning its buttons and words in page px, so the scan measures them too |
| `scan` | The scan's numbers and selectors: `floor`, `target`, `touchTarget`, `inputFloor`, `slack`, `passing`, `ignore`, `textExempt`, `targetExempt`, `roots`, `modal` |
| `accept` | Findings you decided to keep: `rule`, `key`, `screen`, `device`, `reason`, `until`. They leave the count, appear on the report with the reason, and count again after the date |
| `lessons` | Where the lessons file lives (default `adaptive-lessons.json` beside the config) |

Rules for a good config:

- **List every screen a player can reach,** each in its fullest state. If a screen needs a seeded game or a demo
  query to show its longest names or its full board, add a test page or a query that does it.
- **Sign in a test account only,** never a real player's, and read its password from the environment, never from a
  file in the repository.
- **Never point the test at production** unless you own it and nothing the test does can cost or send anything; the
  outside-host block is a second guard, not the first.
- **Give it a ready signal.** It makes runs faster and steadier than waiting for stillness.

## 7. The look: what only eyes can check

A run is not finished until someone (Claude or a person) has looked at every screenshot. For each one, check:

1. The screen is the one it says, in the state it says (not a loading screen, not an error).
2. Nothing important is cut off: faces, the play area, the edge of the board, the last item of a list.
3. Every word can be read against what is behind it (painted art, moving backgrounds, glare colours).
4. Colour never carries a meaning alone.
5. The way out is visible, in the same place as on other screens.
6. The layout uses the screen: no phone column on a big screen, no empty half on a sideways phone.
7. The camera's band and the home bar hold nothing a player reads or presses (only background behind them).
8. On a sideways phone, the far side's buttons stand clear of the rounded corners.
9. Nothing looks pressable that is not, and nothing pressable looks disabled.
10. Anything the scan reported is real; anything wrong the scan did not report is a **test gap** (mark it
    `missedByScan`, section 10).

Write what you saw into `notes.json` in the report folder:

```json
{
  "summary": "One paragraph: the verdict in words, the worst problem, the pattern.",
  "look": [{ "device": "iphone-14-up", "screen": "menu", "severity": "P2",
             "what": "The title sits in the camera's band.", "fix": "Pad the bar by max(8px, env(safe-area-inset-top)).",
             "missedByScan": true }],
  "ideas": [{ "title": "One shared button class", "why": "Sizes are set per button; one class holds them all.",
              "area": "input", "effort": "S" }],
  "testFixes": [{ "title": "Measure the darker lid as a disabled look", "why": "The scan cannot tell a dimmed button from a live one." }],
  "actual": { "hours": 6.5, "with": "ai" }
}
```

A look finding may name the `rule` it belongs to, so it counts in the charts under its kind. `actual` is optional: the
hours the fixes from the last report really took, by hand (`"person"`) or with AI (`"ai"`); the report compares it with
what it estimated (section 8).

Then `node adaptive-run.mjs report --out adaptive-report` rebuilds the report with your review in it.

## 8. The report

Every run writes into its report folder:

- **`report.html`**: the report to read on screen, every screenshot linked.
- **`report.pdf`**: the same, formatted for Letter paper, to send or print.
- **`results.json`**: every finding with its rule, level, element, box and screenshot; the run's options; what was
  not run; the lessons applied.
- **`lesson-drafts.md`**: the lessons this run taught (section 10).
- **`shots/`** and **`history/`**: the screenshots and the runs before this one (the newest 20).

The report, in order:

1. **The verdict.** FAIL (anything that blocks play), FIX (only P2 and P3) or PASS, with the counts.
2. **The executive summary.** The lead-in, in plain words and SVG charts:
   - one paragraph: what was measured, how many problems and how many fixes they come down to, the kind of fault most
     of them are, the device shape that carries the most that block play, and the first three fixes;
   - **What kind of faults**: a ring chart of the findings by kind (layout and space, readability, touch and typing,
     safe areas, accessibility, state through turns, errors and loading), each with its count and share;
   - **The work, estimated**: the hours by hand and with AI as ranges, and the hours by kind, flagged ESTIMATE ONLY
     (these two lead, so the first page answers what kind, how many and how much work);
   - **How severe, by kind** and **Where they show**: bars split by level (P1, P2, P3), by kind and by device shape
     (phones upright, phones sideways, tablets, foldables, computers, turns and folds);
   - **Over the last runs**: the P1, P2 and P3 counts across up to ten runs, once there is a run to compare with.
3. **ESTIMATE ONLY: the work.** Every estimate is marked as one. It is a planning rule of thumb, never a measurement or
   a quote: each fix (one rule on one element, wherever it shows) gets a base time by its rule, grown by the screens
   and device shapes it spans, plus a retest; the range runs from 0.6 to 1.6 times the middle. "With AI" assumes Claude
   makes each edit and reruns the matrix (15 % of the hand time) while a person reviews every change (9 minutes a fix).
   The numbers are defaults in `ESTIMATE` (`adaptive-report.mjs`); the config's `estimate` block changes them for your
   team, and once `notes.json` records the real hours (`actual`), the next report says how far off the estimate was and
   what `estimate.scale` to set. The estimate learns like the test does.
4. **Where to focus fixes.** The same rule on the same element is one fix, wherever it shows. Fixes are ranked by
   level first (a P1 outweighs any number of P2s), then by how many views it spoils, then by how many devices. A table
   gives the order at a glance; a card for each fix shows where it was seen, how to fix it, and its screenshot with
   the failing part outlined.
5. **The matrix.** Devices down, screens across, each cell PASS or its worst level: the shape of the problem at a
   glance (one bad column is one screen; one bad row is one device shape).
6. **Turns and folds.** Each transition: the same session and state, or what changed.
7. **By rule.** Each rule's count and how to fix it.
8. **What the review saw.** The look's findings, the ones the scan missed marked.
9. **Improvement ideas.** From the review (`notes.json`) and from the pattern of the findings: a fix that belongs in a
   shared class, a missing base rule, a layout that should be designed for its worst shape first, shared parts that
   fail on many screens, the slowest screens.
10. **Accepted findings.** Each with its reason and its date; expired ones count again.
11. **Lessons and test improvements.** Fixed since the last run, back again after a fix, flaky (the same build gave a
   different answer), seen by eye but missed by the scan, lessons applied to this run, what was not run.
12. **Every view.** Each screenshot with its findings numbered on it.
13. **Method.** How the devices were dressed, what was blocked, the options, and the limits of browser emulation.

When Claude hands the report over, the message leads with the verdict, the executive summary's paragraph and the top
three fixes, gives the estimate as an estimate, names what was not run, and links both files.

## 9. The procedure, step by step

This is the procedure Claude follows. Each step says what "done" means.

**Step 0. Read the game.** Find how it is built and served, its screens and how a player reaches each, its player
states, whether it draws on a canvas, and whether it has a native wrapper. *Done:* a list of screens and states,
written down.

**Step 1. Install and prove the kit.** Copy `kit/` into the game's repository (`tools/adaptive/` or similar), install
Playwright's Chromium, and run `node adaptive-run.mjs selftest`. *Done:* 25 passed, 0 failed. If a safe-area case says
NOT RUN, this Chromium cannot emulate insets: say so in every report until it can.

**Step 2. Write the config.** Every screen from step 0 in its fullest state, the player states as variants (the
largest text size among them, `bigText: true`), a ready signal, a fingerprint, the turns. Add a test page or demo query wherever a state is hard to reach. *Done:* every
screen loads in a single-device run (`--devices iphone-14-up`) with no AF-ERROR.

**Step 3. Run the core matrix.** `node adaptive-run.mjs --config adaptive.config.mjs`. *Done:* the report exists.

**Step 4. Look.** Every screenshot, with section 7's list. Write `notes.json`: the summary, what you saw, ideas, test
fixes. Never skip a screenshot because the scan passed it. *Done:* every view looked at.

**Step 5. Report.** `node adaptive-run.mjs report --out adaptive-report`. *Done:* `report.html` and `report.pdf`
carry the review.

**Step 6. Hand over.** Tell the developer the verdict, the executive summary, the top fixes in order, the work
estimate (said to be an estimate), the ideas worth doing, what was not run, and link both report files. *Done:* the developer has the report.

**Step 7. Fix, if asked.** Fix in the report's order: P1 first, shared parts before single screens. Each fix lays the
screen out in space (section 2), never shrinks it. *Done:* the fix is in and its check fails on the old code.

**Step 8. Run again and compare.** The same command; the report now says what was fixed, what came back and what is
flaky. *Done:* no P1, or each remaining P1 named with the reason.

**Step 9. Learn.** Turn `lesson-drafts.md` into lessons (section 10): write each one into the game's lessons file,
and every lesson that changes the test into `adaptive-lessons.json` with an `apply` block. Record the hours the fixes
really took in `notes.json` (`actual`), so the next estimate starts from the truth. *Done:* the next run
carries what this one taught.

**Step 10. Before a release.** `--tier full --transitions --cycles 10`, then the real-device list (section 11).
*Done:* both recorded, separately.

## 10. Learning: the procedure corrects itself

The first assumptions will be wrong somewhere: a device missing from the matrix, a floor too strict for one screen, a
wait too short, a fault the scan cannot see. The procedure is built to find out and get better, run after run.

### What each run compares

Every run keeps the run before it in `history/` and compares by finding (rule, device, screen, state, element):

| The run sees | It means | What happens |
| --- | --- | --- |
| A finding from last time is gone | **Fixed** | A lesson draft: write what the fix was and what check holds it now |
| A finding that was fixed before is back | **Back again** | The rule that should have held it was not enough: sharpen it (a "seen again" line on the lesson) and add a check that fails on it |
| The same build gave a different answer | **Flaky** | Find the wait or the random input that moves it; never just run it again |
| The review saw a fault the scan did not | **Test gap** | Add a check that fails on it (a scan option, a new rule, a new screen state, a new device), then record it |
| A screen never held still | **Wait** | Give it a ready signal |
| Something could not run | **Not run** | Run it where it can, or record why it cannot |
| The review asks for a test change | **Test fix** | Make the change, then record it |
| The real hours differ from the estimate | **Estimate** | Set `estimate.scale` in the config to the number the report gives |

All of these are written to `lesson-drafts.md` after every run.

### Lessons that change the next run

`adaptive-lessons.json` (shape in `adaptive-lessons.example.json`) holds what the test has learned. Each lesson says
what happened, the cause, the fix and what holds it now; a lesson with an **`apply`** block changes every later run by
itself, and the report lists the lessons applied:

| `apply` key | What it does to the next run |
| --- | --- |
| `addDevices` | Adds devices from the matrix to every run (a shape that hid a fault) |
| `fonts: "wide"` | Measures in a wider font (lines that fit only in the test machine's font) |
| `reduceMotion: true` | Runs with reduced motion (a screen that only breaks there) |
| `transitions: true`, `cycles` | Turns and folds on every run, and how many cycles (a state lost on a turn) |
| `scan` | Scan options, merged (a stricter slack, a new passing-note selector, a new root) |
| `accept` | Findings accepted with a reason and a date (a deliberate exception) |

### Calibrating the rules

- **A false alarm** (the scan flags something that is truly fine): never edit the scan to pass. Either narrow the rule
  for everyone (and add a selftest case that proves the narrower rule still catches the real fault), or accept that
  one finding with a reason and a date.
- **A miss** (a fault the scan did not see): add a planted copy of it to `selftest/faults.html`, make the scan catch
  it, and keep the clean page passing. The selftest is the kit's own lessons file.
- **A real device disagrees with the emulation:** the matrix or the dressing is wrong. Fix the device entry (its size,
  its insets, its turn) and record why.
- **A number is wrong for players** (a floor too low, a target too small): change it in the scan's defaults and in
  section 3 together, with the reason and the date.

### The lessons file

Keep a lessons file for the game (`LESSONS.md` or similar). Each lesson: an id, the date, what happened, the cause,
the fix, and **Held by:** the check that now fails on it. When a fault comes back, the lesson gets a "Seen again" line
and a sharper rule; it is never deleted. Before building a new screen, read the lessons for its area; before calling
work done, run the core matrix.

### Getting better over time

Review the lessons file every few weeks: merge duplicates, retire what no longer applies (with the date and the
reason, never silently), and move what keeps coming back into this framework's rules or the kit's defaults. A
framework that has not changed in months is either perfect or not being listened to.

## 11. Real devices and native apps

Browser emulation proves browser layout only. Before a release, and whenever a fault was found on a real device,
check on real hardware and record it separately (device, OS, build, date, who):

| Check | Status |
| --- | --- |
| A notched or island phone upright: nothing in the camera's band or over the home bar | |
| The same phone sideways, camera left and camera right; far-side buttons clear of the rounded corners | |
| The keyboard open on every screen with a typing box: the box and its button stay in view | |
| A turn mid-match, mid-drag, with a modal open: same session, same state, nothing applied by a cancelled drag | |
| Background and resume; cold start in each shape; relaunch keeps progress | |
| The largest text setting and the screen reader: names, order, focus | |
| Reduced motion | |
| A foldable (if supported): closed, open, partly folded, both ways; ten fold and unfold cycles with no reload | |
| A native wrapper (if any): the app's own window size, native sheets return to the game, offline start | |
| Store screenshots: the real layout with the real insets | |

Allowed statuses: PASS, FAIL, NOT RUN, NOT APPLICABLE with a reason. A blank is NOT RUN.

## 12. The prompt to start

Copy this to Claude, with this file and the `kit/` folder in the repository:

```text
Read ADAPTIVE-FRAMEWORK.md fully, then set up and run the Adaptive Framework fit test for this game, following its
section 9 step by step:
1. Read the game and list every screen, state and player state (step 0).
2. Copy kit/ into tools/adaptive/, install Playwright's Chromium, and run the selftest; it must pass (step 1).
3. Write tools/adaptive/adaptive.config.mjs for this game: every screen in its fullest state, the player states, a
   ready signal, a state fingerprint and the turns (step 2). Use only test accounts; never send anything outside.
4. Run the core matrix, look at every screenshot with section 7's list, write notes.json with improvement ideas, and
   rebuild the report (steps 3 to 5).
5. Give me the verdict, the executive summary, the top fixes in order, the work estimate (clearly as an estimate),
   the improvement ideas and what was not run, with links to report.html and report.pdf (step 6).
6. Turn lesson-drafts.md into lessons and adaptive-lessons.json entries (step 9).
Do not fix anything yet; ask me first. Mark anything you did not check as NOT RUN.
```

## 13. Words used here

- **CSS px**: the browser's pixel, the unit every size here is in (a phone's screen has two or three device pixels
  per CSS px).
- **Safe area**: the part of the screen clear of the camera, the home bar and the rounded corners, reported to the
  page as `env(safe-area-inset-top|right|bottom|left)`.
- **The camera's band**: the strip a notch or island takes: the top when upright, one side when sideways.
- **The turn**: which way a sideways phone is held: 90 (camera on the left) or 270 (camera on the right).
- **Fullest state**: a screen with the most it can show: the longest text, the most items, the menu open.
- **A view**: one screen, in one state, on one device.
- **Finding**: one rule broken in one view, with the element, its box and the screenshot.
- **P1, P2, P3**: blocks play, hard to read or use, polish.
- **Fingerprint**: a small picture of the game's state (score, turn, selection) that must survive a turn or a fold.
- **Accepted finding**: a finding someone decided to keep, with a reason and a date it runs out.
- **Lesson**: what a fault taught: what happened, the cause, the fix, and the check that holds it now.

---

### The Gate preparation, December 4, 2026

The preparation panel uses viewport-bounded grid tracks, five art previews without a horizontal scroller, and compact challenge controls. Narrative details remain in Help. The normal `check:gate-skirmish` preparation flow includes 956 x 440 iPhone 16 Pro Max, iPhone 14, SE and desktop; every action must fit without scrolling at default text size. Enlarged text retains an accessible overflow fallback. Existing safe-area and bottom navigation clearance remain in force.

### The Gate Deckbuilder, December 5, 2026
At 740 CSS pixels and above on tablets and computers, live balance and legality occupy the right sidebar beside editable cards. This includes iPad portrait. Phones retain a compact live meter strip; its details expand over the editor without reducing card space. The same detail nodes update with every edit, and expansion persists. Sparring decks use a top-bar select. The normal Gate focus flow covers iPad portrait/landscape, phone and desktop placement, inspector edits and readable enlarged text. No device detection or shared breakpoints changed.


---

Produced by the Harness Kit.
