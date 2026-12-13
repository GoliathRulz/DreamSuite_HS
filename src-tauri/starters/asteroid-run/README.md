# {{NAME}}

{{PURPOSE}}

A small arcade game: fly your ship through an asteroid field, dodge the rocks and chase your best score. It is a
DreamSuite starter mission, built to learn the harness with something fun to play.

Repository: {{REPO_URL}}

## Getting started

You need Node.js 22 or newer.

- `npm test` runs the game's rule tests.
- `npm run serve` serves the game on http://127.0.0.1:49210/ (this computer only). Open it in a browser and play:
  arrow keys or WASD to fly, tap a side on a phone, Space or a tap to fly again after a crash.

## Ideas for your first changes

- Add a new kind of asteroid (a fast small one, or one that drifts sideways) in `src/logic.js`, with a test.
- Add a shield pick-up that saves you from one hit.
- Show a "new best" message when you beat your best score.

## How it is built

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the parts and the code map, [docs/CI-CD.md](docs/CI-CD.md) for
the checks and releases, and [AGENTS.md](AGENTS.md) for the rules every AI agent follows here.
