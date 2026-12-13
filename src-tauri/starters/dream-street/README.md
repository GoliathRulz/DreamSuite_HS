# {{NAME}}

{{PURPOSE}}

**In short:** a hidden object game. Pick a Space Base or a Night Street, then find everything on the list in a huge,
busy scene full of little characters doing their jobs. Two special guests hide in every level: Samantha and the
DreamSuite robot. It is a DreamSuite starter mission, and its lesson is that one game must work on every screen size.

Repository: {{REPO_URL}}

## Getting started

You need Node.js 22 or newer.

- `npm test` runs the game's rule tests.
- `npm run serve` serves the game on http://127.0.0.1:49212/ (this computer only). Open it in a browser and play:
  tap or click a thing to find it, drag to move around, pinch, scroll or use the + and - buttons to zoom.

## What you choose on the title screen

Your choices change the game you get, so every student's Dream Street is different:

- **Your name** seeds the scene: the same name always builds the same base or street.
- **Scene:** Space Base (decks and rooms, spacemen floating outside) or Night Street (shops, windows and roofs).
- **Story, mood, level of play, colour and how many rooms:** these change the story text, the music, how many things
  you hunt and how close together they sit.

## The lesson: one game, every device

DreamSuite reviews a project with a screen on every device size (phone, tablet, desktop), automatically. This game is
built to pass that review: the page fits the screen with no sideways scrolling, buttons are big enough for a finger on
a phone, and the find list scrolls on small screens. Try it at phone size and see what changes.

## Ideas for your first changes

- Add a new kind of thing to find for one room in `src/logic.js` (and draw it in `src/shapes.js`), with a test.
- Give a crew member a new job (a new pose in `src/people.js`) and a new sound for it in `src/audio.js`.
- Add a third scene of your own: a castle, a reef, a forest.
- Make the find list show a small picture of each thing beside its name.

## How it is built

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the parts and the code map, [docs/CI-CD.md](docs/CI-CD.md) for
the checks and releases, and [AGENTS.md](AGENTS.md) for the rules every AI agent follows here.
