# {{NAME}}

{{PURPOSE}}

**In short:** a hidden object game. Pick a Space Base, a Night Street or a Deep Sea Station, then find everything on the list in a huge,
busy scene full of little characters doing their jobs. Two special guests hide in every level: Samantha and the
DreamSuite robot. It is a DreamSuite starter mission, and its lesson is that one game must work on every screen size.

Repository: {{REPO_URL}}

## Getting started

You need Node.js 22 or newer.

- `npm test` runs the game's rule tests.
- `npm run serve` serves the game on http://127.0.0.1:49212/ (this computer only). Open it in a browser and play:
  tap or click a thing to find it, drag to move around, pinch, scroll or use the + and - buttons to zoom.

## The desktop app

**In short:** the same game as a Windows app that updates itself safely. Your saved game opens only with your
Windows Hello, and an update installs only when it carries the owner's signature and you confirm with Windows Hello.

- Make it yours first: [docs/DESKTOP.md](docs/DESKTOP.md) walks you through your own signing key and your first
  release, and says why each step matters.
- Then install from your repository's Releases page.
- **Saving:** on the title card press *Turn on saving with Windows Hello* (later *Continue my saved game*). Each
  level you clear is saved, sealed with a key that only this computer's Windows Hello can unlock.
- **Updates:** when a newer version is out, a line above the find list says so. *Install with Windows Hello*
  installs it and restarts; *Later* keeps playing.
- To build it yourself: `npm run desktop:dev` (needs Rust and the Tauri prerequisites), `npm run desktop:build`.

How updates are kept safe is in [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md); how a release is made is in
[docs/CI-CD.md](docs/CI-CD.md).

## What you choose on the title screen

Your choices change the game you get, so every student's Dream Street is different:

- **Your name** seeds the scene: the same name always builds the same base or street.
- **Scene:** Space Base (decks and rooms, spacemen floating outside), Night Street (shops, windows and roofs) or Deep
  Sea Station (rooms under a glass dome, divers, octopus, crabs and kelp outside).
- **Story, mood, level of play, colour and how many rooms:** these change the story text, the music, how many things
  you hunt and how close together they sit.
- **`src/mission.js`:** the answers DreamSuite's Initiate Setup Project wrote (theme, music, difficulty, 3, 5 or 8
  levels, crew jokes, how busy, VR on or off). Clear the last level and the game says Mission complete.
- **VR:** `vr.html` puts the level on a table in your headset: point and pull the trigger (or pinch) to find a thing,
  squeeze to grab and move the table or the menu. `npm run check:vr` plays it on the kit's stand-in Quest 3 and
  Vision Pro. `npm run playtest:game` lets the kit's play tester play the flat game and count finds and misses.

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
