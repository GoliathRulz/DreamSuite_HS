# Architecture of {{NAME}}

{{PURPOSE}}

## Parts

- **The rules** (`src/logic.js`): the ship, the asteroids, collisions, scoring and levels, as plain JavaScript with no
  browser, so every rule is tested.
- **The screen** (`src/game.js`, `index.html`, `style.css`): draws the game on a canvas and reads the keyboard and touch.
- **A local server** (`serve.mjs`): serves the files on 127.0.0.1 only, for playing in a browser.
- **Stack:** Node.js 22 or newer (tests and the local server); any current browser. No other dependencies.

## Flow

Each animation frame, `src/game.js` reads the keys, calls `step()` in `src/logic.js` to move the ship and the
asteroids by the time since the last frame, then draws the result. A crash ends the run; Space or a tap starts a new
one. The best score is kept in the browser's local storage.

## Code map

| File | What it holds | Works with |
|---|---|---|
| `src/logic.js` | Game state and rules: `newGame`, `step`, `hits`, `levelFor`, a seeded random source | `src/game.js`, `test/logic.test.js` |
| `src/game.js` | Drawing and input, one frame at a time | `src/logic.js`, `index.html` |
| `index.html`, `style.css` | The page and its look | `src/game.js` |
| `serve.mjs` | The local static file server | `npm run serve` |
| `test/logic.test.js` | The rule tests | `src/logic.js` |
