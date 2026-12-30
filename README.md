# DreamSuite Harness Studio (Open Source)

The Harness Kit as one secure desktop app: a guided setup, an encrypted key vault behind two-factor, one workspace
folder it never leaves, one connection point for Claude Code, Codex or LM Studio, and an animated dashboard of the
whole delivery line.

## Download

**[Get the newest DreamSuite Harness Studio](https://github.com/GoliathRulz/DreamSuite_HS/releases/latest)**: the
release page of the newest build. Under Assets, the `_x64-setup.exe` is the Windows installer, and Source code (zip)
is the whole project at that build. This link never changes: every build is published as the Latest release, and only
the newest two are kept. Test builds are not code signed yet, so Windows may warn (see
[docs/CODE-SIGNING-POLICY.md](docs/CODE-SIGNING-POLICY.md)). Once installed, the app updates itself from the signed
feed.

**Status: Phase 0 (private).** The window starts the bundled kit engine with the bundled Node, checks every kit file
against its manifest first, and shows where setup stands. The approved plan is
[docs/PLAN.md](docs/PLAN.md); what Phase 0 must prove is [docs/PHASE-0.md](docs/PHASE-0.md).

## Video overviews

- **[Reactive Harness Engineering](https://github.com/GoliathRulz/DreamSuite_HS/blob/main/overviews/reactive-harness-engineering.mp4)** (1:05). A checkout button slips out of reach on a phone. Follow the team as it turns that miss into a rule the Reactor applies to future changes.
- **[DreamSuite: From Request to Release](https://github.com/GoliathRulz/DreamSuite_HS/blob/main/overviews/dreamsuite-end-to-end.mp4)** (2:01). Follow a developer and an AI assistant as they trace a duplicate invoice, test the fix against a network retry, and carry the evidence through review and release.
- **[DreamSuite Quality: Build the Feature. Prove the Promise.](https://github.com/GoliathRulz/DreamSuite_HS/blob/main/overviews/dreamsuite-quality.mp4)** (2:04). A game writes a save file, yet the player loses a hard-earned victory. See how teams test what people count on in games, scheduling software, and accessible music tools.

## Author

Michael Frenchik, developed with Claude by Anthropic. Started on December 10, 2026. See [AUTHORS](AUTHORS).

OpenAI Codex contributed the overview videos, README documentation, and usability reviews.

## About

DreamSuite Harness Studio was built using [Shadows of the Corn](https://shadowsofthecorn.com/) as the foundation that
validated the harness and its process: every rule, check and lesson inside it was earned shipping that game, through
the same delivery line this app shows. Go see the results and try it for yourself:
**[Play Shadows of the Corn](https://shadowsofthecorn.com/)**. The app's About button, in its header, opens a popup with the same link.

The rules follow Reactive Harness Engineering (RHE), founded by Michael Frenchik.

## Build it

Needs Rust 1.92+, Node 20+ and, on Linux, the WebKitGTK 4.1 development packages
([Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)).

```
npm ci
npm run kit:sync           # copy the kit from a Shadows_of_the_Corn checkout beside this one, with its manifest
npm run node:fetch         # download the pinned Node for this machine, checked against nodejs.org's SHA-256
npm test                   # packs, code docs, screen + keyboard test, lessons test, wizard walks, Rust tests
npm run dev                # run the app
npm run build              # the installer (unsigned until signing is set up, docs/PHASE-0.md)
```

## Keeping it patched

The app restarts its own services, re-checks its files every 30 minutes and scans itself, its open source (against
OSV) and its runs every 6 hours (Security section). Signed Amazing3D and rules updates install by themselves, and the
app updates itself from the signed feed on the `updater` release (latest.json, signed by the build with the owner's
key from the repository secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`). In this
repository, Dependabot (`.github/dependabot.yml`) opens a pull request every week for each newer Rust crate, npm
package and GitHub action; nothing merges by itself.

## Layout

| Path | What |
|---|---|
| `src-tauri/` | The app: Rust core, the window's only two commands, the capability file, the config |
| `ui/` | The window's page (no framework, no remote code, strict content security policy) |
| `kit/` | The Harness Kit with reviewed source comments and `KIT-SOURCE.json` (version, SOTC commit, every file's SHA-256). Never edit it here: run `npm run kit:sync` |
| `tools/` | `sync-kit.mjs`, `fetch-node.mjs` |
| `docs/` | The plan, Phase 0 and 1, the threat model, the [User's Manual](docs/USER-MANUAL.md), the [Training Course](docs/TRAINING.md) both in the app's Help word for word with pictures of the real screens (`node tools/manual-pack.mjs`, pictures from `node tools/help-shots.mjs`) |
| `samples/` | Two training projects, `hello-harness` and `notes-api` (docs/TRAINING.md) |

## Licence

Apache License 2.0 ([LICENSE](LICENSE), [NOTICE](NOTICE)), the same as RHE and
Amazing3D. Every bundled part carries an OSI-approved licence, listed in NOTICE. Windows code signing: in progress; until it
is done, Windows may show a warning when you install, and every update is checked with DreamSuite's own signature. See the [code signing policy](docs/CODE-SIGNING-POLICY.md).

## Art

The landscape banners in `ui/art-*.webp` were made for this app with Google's Gemini image model at the owner's
request, and so were Samantha's portrait (`ui/samantha.webp`) and her four avatar looks with their mouth pictures (`ui/sam/`), the helper robot's poses (`ui/bot/`), the planets and rocket of The line (`ui/line/`), her poses (`art/samantha/poses/samantha-*`, and their standing copies with an eyes-closed blink frame each in `ui/sam/stand-*`) and her concept and seven views for the 3D model (`art/samantha/`). Her 3D model (`art/samantha/3d/`, packed into `ui/sam3d/` by `tools/sam3d-pack.mjs`) was built from that art in Blender with the project's own rig kit; she stands beside the Logic map in a headset, and nowhere else. The dream orb mark is drawn by hand in SVG. The app itself makes no pictures.

Samantha's voice is Kokoro 82M v1.0 (open weights, Apache 2.0), voice `af_heart` at speed 0.94, run offline with
`kokoro-onnx` 0.6.1. Every line she can say in the chat was recorded ahead of time by `tools/samantha-voice.mjs` into
`ui/voice/` (Opus clips, -16 LUFS); the app only plays them, and `npm test` fails when the help changes and the clips are
behind. The installer ships no speech model.

**Samantha's speech engine (optional).** Turned on in Settings, the app downloads the full Kokoro 82M v1.0 model and
runs it on the computer, offline, so she can say anything in the same voice; lines without a clip go to it. What it
downloads, and the licence of each part (see [docs/SPEECH.md](docs/SPEECH.md)):

| Part | Licence | From |
|---|---|---|
| Kokoro 82M v1.0 model (`kokoro-v1.0.onnx`, full precision) and the `af_heart` voice | Apache 2.0 | kokoro-onnx (MIT) GitHub release `model-files-v1.0` |
| ONNX Runtime 1.31.1 for Node, CPU only | MIT | npm `onnxruntime-node`, `onnxruntime-common` |
| phonemizer 1.2.1 (words to sounds) | Apache 2.0, carrying eSpeak NG (GPL-3.0-or-later) | npm `phonemizer` |

Every address, size and hash is pinned in `src-tauri/speech-pins.json` (written by `tools/speech-pins.mjs`). The Windows
check is the `build` workflow started by hand with `speech` ticked.

**Bundled font.** Mission Control's station lettering is Orbitron (`ui/fonts/Orbitron.ttf`, the variable font from
google/fonts `ofl/orbitron`, unmodified, sha256 `f42db2dd...e8fd`), SIL Open Font License 1.1 (OSI-approved), licence
beside it in `ui/fonts/OFL.txt`.

**Samantha's weather.** On her stage she gives the weather for one town the user types (kept by name only, in the
app's settings; nothing looks up where the computer is). It comes from [Open-Meteo](https://open-meteo.com/): its
geocoding (`geocoding-api.open-meteo.com`) finds the town and its forecast (`api.open-meteo.com`) gives the weather now,
10 days and the nine points of her forecast map. Open-Meteo is free for non-commercial use; its data is CC BY 4.0, and
the forecast shows "Weather data by Open-Meteo.com". The moon phases are worked out in the app from the date.
Samantha's stage answers from `ui/help-pack.js`, the help page's sections packed by `tools/help-pack.mjs`; `npm test`
fails when the help changes and the pack is behind.
