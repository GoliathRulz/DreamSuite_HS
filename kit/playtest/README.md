# The play tester

Plays your game (or any page people play through) in a real Chromium, dressed as the size walk's devices, the way a
person play-testing by hand would: it opens every screen it can reach, presses every control, and keeps what went
wrong. Every move is picked on this machine with plain arithmetic over what earlier runs learned, so a run costs no
tokens and sends nothing anywhere. While it plays it charts the run's own counts and your game's numbers (score,
coins, health, a win: whatever your harness reads), live.

| File | What it is |
| --- | --- |
| `play.mjs` | The command line: `play` (default), `memory`, `forget`, `selftest` |
| `contract.mjs` | What a game's play script (a harness) gives: moves with their facts and effect, a plan of steps read from the game's own state, a status, and optional `metrics(obs)` |
| `runtime.mjs` | The tick loop: observe, move the plan along, ask the picker at each decision point, step the running move, learn what it did, sample the numbers once a second |
| `picker.mjs` | Chooses the next move: what worked before on this screen, a curiosity bonus that shrinks, the harness's hint, a penalty for a move that keeps failing. Seeded, so a run can be repeated exactly |
| `memory.mjs` | Per game, on the machine that plays: the picker's counts, every screen seen. `forget` moves it aside; nothing is deleted |
| `engine.mjs` | Chromium through Playwright, at a device of `harness/adaptive/devices.json`, on a copy of your site on this machine; any other host is refused before it leaves |
| `explorer.mjs` | The harness every project gets for free: every screen, every control, skipping anything that signs out, deletes, pays, mints or leaves |
| `report.mjs` | The verdict and exit code, the findings, the coverage and the numbers, as `report.json` and `report.md` |
| `selftest/` | A small game with planted faults: the play tester proves itself on it |

## Start

The setup page's Device review step adds it for a project with pages (`npm run harness:setup`): the script `playtest`
and `playtest-report/` in `.gitignore`. It reads the same `adaptive.config.mjs` as the size walk (where your site
runs, the hosts it may reach, the variants with a TEST account's sign-in).

```sh
npm i -D playwright && npx playwright install chromium        # once, as for the size walk
node harness/playtest/play.mjs selftest                       # every planted fault found
npm run playtest                                              # explore '/' on two devices, 60 s each
npm run playtest -- --kind test --device iphone-14-up --seconds 120
npm run playtest -- --harness playtest/shop.mjs --kind goal --prompt "buy a hat"
```

Kinds: **explore** (every screen, every control), **test** (explore, and measure each new screen with the size walk's
rules), **verify** (settle a claim: confirmed, denied or inconclusive) and **goal** (reach something: achieved or
not). Exit codes: 0 finished, confirmed or achieved; 2 denied; 3 inconclusive; 1 not achieved or could not run.

Each run writes `playtest-report/<game>/runs/<run id>/`: `report.md`, `report.json`, `trace.jsonl`, `live.json` (the
numbers so far, once a second) and `shots/`. `playtest-report/latest.json` names the run playing now. The Admin's
**Play tests** tile shows the runs, each run's numbers over time, findings, moves and pictures, and follows a run live.

## Your own harness: goals, claims and balancing numbers

A module that exports `harness(o)` and returns a `Harness` (`contract.mjs`). The simplest one extends the explorer and
reads your game's numbers for the charts:

```js
import { Explorer } from '../harness/playtest/explorer.mjs';
class MyGame extends Explorer {
  async observe(game) {
    const obs = await super.observe(game);
    obs.coins = Number(await game.eval('window.myGame && window.myGame.coins')) || 0;   // read, never write
    return obs;
  }
  metrics(obs) { return { coins: obs.coins }; }   // up to 12 names, finite numbers only
}
export function harness(o) { return new MyGame({ startPath: o.startPath, kind: o.kind === 'explore' ? 'explore' : 'test', notes: o.notes, log: o.log }); }
```

A harness acts only through the game object's hands (`click`, `tap`, `press`, `type`, `goto`) and reads with `look`,
`signature` and `eval`. It never writes the game's state. `selftest/harness.mjs` is a working example.

## Safety

- It plays only a copy on this machine: `baseUrl` must be localhost, 127.0.0.1 or ::1 (or `serve` a folder), unless
  the config says `playtest: { remote: true }` for a test server you own. Never point it at the live site.
- Every request to another host is refused in the browser and listed as a problem (the config's `allowHosts` aside).
- It signs in only with the config's variants, which sign in TEST accounts, with passwords from the environment.
- It skips anything that signs out, removes an account, deletes, resets, pays, connects a wallet or mints.
- The memory and the reports stay on this machine, out of git.

The ideas of the contract, the tick loop and the memory came from reading Aura Autopilot by Ramen VR (Apache 2.0); no
code of theirs is here (`NOTICE.md`).
