# Architecture of {{NAME}}

{{PURPOSE}}

**In short:** the rules and the scene builder are plain JavaScript with tests; drawing, sound and input sit on top of
them in the browser; a tiny local server serves the files.

## Parts

- **The rules and the scene** (`src/logic.js`): builds a Space Base or Night Street from a seed (rooms or shops, each
  with a purpose and its own clutter), places the things to find, the crew at their jobs and the distractions, and
  scores taps, hints and time. No browser, so every rule is tested.
- **The drawings** (`src/shapes.js`, `src/people.js`): every thing, alien, spaceman, crew pose and distraction, drawn
  with canvas paths. Samantha and the robot are pictures in `art/`.
- **The sound** (`src/audio.js`): music and sound effects made live with the browser's Web Audio synthesiser. The
  sounds of each job grow louder as you zoom in near them.
- **The screen** (`src/game.js`, `index.html`, `style.css`): the title screen, the camera (drag, pinch, zoom), taps,
  the find list and the end card. The layout adapts from phone to desktop.
- **A local server** (`serve.mjs`): serves the files on 127.0.0.1 only, for playing in a browser.
- **Stack:** Node.js 22 or newer (tests and the local server); any current browser. No other dependencies.

## Flow

The title screen turns your choices into settings; your name becomes the seed. `newGame` builds the level from it.
Each animation frame, `src/game.js` moves the crew and distractions, draws the scene through the camera, and feeds the
nearby job sounds to `src/audio.js`. A tap asks `click` whether it found something; poking a crew member or a
distraction makes them talk instead of costing points. Finding everything shows the end card and the next level.

## Code map

| File | What it holds | Works with |
|---|---|---|
| `src/logic.js` | Settings, `layout`, `newLevel`, crew and jobs, distractions, `click`, `hint`, `stars`, the song maker | `src/game.js`, `test/logic.test.js` |
| `src/shapes.js` | `draw` for every thing that can be hidden | `src/game.js` |
| `src/people.js` | `drawCrew` (a pose per job) and `drawDistraction` | `src/game.js` |
| `src/audio.js` | `start`, `sfx`, `scene`, `set`: music, effects and zoom-near sound | `src/game.js` |
| `src/game.js` | Title screen, camera, input, drawing each frame | everything above, `index.html` |
| `index.html`, `style.css` | The page and its adaptive look | `src/game.js` |
| `art/` | Samantha and the robot, the two guests | `src/game.js` |
| `serve.mjs` | The local static file server | `npm run serve` |
| `test/logic.test.js` | The rule tests | `src/logic.js` |
