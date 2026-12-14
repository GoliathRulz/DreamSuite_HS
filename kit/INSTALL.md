# Installing the whole kit on a new server

This is the full installation, from an empty server to a project running the whole kit: the harness line, the Admin,
Reactive Harness Engineering (RHE: the Reactor and requirements channels), Amazing3D with the character rig, the AI
roles, the VR checks and the optional packs. Every part ships in this one package at one version; the setup page
switches each one on or off for your project. `README-FIRST.md` is the short version; this file is every step.

## 1. What you get

| Part | Where it installs | What it does | Guide |
|---|---|---|---|
| The harness line | `harness/bin/`, `harness/templates/` | Rules your agents read first, a local precheck, one gate workflow that keeps a check's pass while nothing it read changed | `harness/HARNESS.md`, `harness/LESSONS.md` |
| The Admin and Console | `harness/admin/`, `harness/console/` | One owner's home with a tile per part: the four lights, the Team board, Security, Server health, Page errors, Accounts, Invite codes, the inboxes, AI roles | `harness/admin/README.md` |
| RHE: the Reactor | `harness/bin/reactor.mjs`, the Reactor tile | Decision tables that say what the rules require next, with people's decisions marked; rows only add requirements | `harness/REACTOR.md` |
| RHE: requirements channels | `harness/CHANNELS.md` | One channel per goal: a seed, an AI drafted contract a person approves, and every report back | `harness/CHANNELS.md` |
| Amazing3D | `harness/amazing3d/`, the Amazing3D tile | Every 3D rule as a searchable desk, the art audit, the self-run loop that fits a model to its art by itself, sound and effects, and the amazing3d.js engine | `harness/amazing3d/README.md` |
| The character rig | `harness/char-rig/` | Characters from a spec, built in Blender by script, checked and exported for the browser | `harness/char-rig/README.md` |
| AI roles | `harness/ai/` | Which AI does art, code and QC; keys only in environment variables | `harness/ai/README.md` |
| The play tester | `harness/playtest/` | Plays your pages on this machine with no model: every screen and control, what went wrong, your game's numbers live | `harness/playtest/README.md` |
| VR checks | `harness/vr/` | A stand-in Meta Quest 3 and Apple Vision Pro in a headless browser, 36 checks | `harness/vr/README.md` |
| Speech | `harness/speech/` | Offline text to speech for your apps and walkthroughs: one open source voice (Kokoro), every download pinned and checked, nothing downloaded until you install it | `harness/speech/README.md` |
| A runner of your own | `harness/runner/` | A self-hosted CI runner on a spare Ubuntu machine | `harness/runner/RUNNER.md` |
| Optional packs | `harness/packs/` | `dashboard-qc/`: the Dashboard Migration QC Kit | each pack's `README.md` |

`VERSION.json` names this package's version, the commit it was built from and when. `CHANGELOG.md` says what each
version changed and what an upgrade needs by hand.

## 2. Before you start

You need:

- **A machine for the project.** Any machine that runs Node works for building; for a server, Ubuntu Server 24.04 LTS
  is the one this guide and the runner script are written for.
- **Node 20 or later and git.** Check with `node --version` and `git --version`. On Ubuntu 24.04 the distribution's own
  Node package is older than 20, so install Node from nodejs.org or the NodeSource packages.
- **A GitHub repository** for the project, and an account that can change its settings (the gate workflow, branch
  rules and secrets live there).
- **An authenticator app** on your phone (Google Authenticator, Microsoft Authenticator, 1Password and the like). Every
  owner and staff sign in takes a password and a code from it.

For some parts you also need:

- **Amazing3D's character rig:** Python 3 with `bpy` 5.2.3 (`pip install bpy==5.2.3` in a virtual environment) or
  Blender 5.2, and Pillow. Searching the rules and checking audits needs only Node.
- **The VR checks:** Chrome or Chromium on the machine that runs them.
- **The AI roles:** an API key for each provider you pick (Claude, Gemini or OpenAI), set as an environment variable.
- **The Admin on the internet:** a domain name pointed at the server and an https proxy (Caddy is the shortest; nginx
  works too).

The kit installs no packages from the internet and runs nothing at install time but its own files.

## 3. Get the package

Download the newest Harness Kit from the kit page you were given (the zip is built from the live code each time the
server starts, so a download is always the newest version), or take the zip you were sent. Unzip it beside the project:

```
unzip harness-kit-<version>-<commit>.zip       # makes harness-kit/
cat harness-kit/VERSION.json                    # the version, the commit, the file and rule counts
```

If the project does not exist yet, make it first: `git init my-app` (or clone the empty GitHub repository).

## 4. Install

### The easy way

```
node harness-kit/start.mjs --target ../my-app
```

It opens a setup page in your browser that walks every step on screen and checks each one before the next: this
machine, the install (it shows every file first), your project, the Admin's tiles, the owner, where the checks run, the
AI roles, GitHub's settings, device review (for a project with pages) and the proof. Stop at any step and run it again: it starts where you are. On a server with
no browser, run it on your own computer against a checkout of the project, commit, and pull on the server.

### By hand

```
node harness-kit/install.mjs --target ../my-app --dry     # what it would write; changes nothing
node harness-kit/install.mjs --target ../my-app           # install
cd ../my-app && npm run harness:selftest                   # prove it on this machine
```

The installer writes `harness/` (the kit owns it; an upgrade replaces it), and makes, only when missing,
`harness.config.json`, `.github/workflows/harness.yml`, the pull request template, `CLAUDE.md`, `PROJECT-LESSONS.md`,
`admin.tiles.json`, `ai.roles.json`, `harness.ask.json`, two lines in `.gitignore`, and ten scripts in `package.json`:

| Script | Runs |
|---|---|
| `npm run harness:check` | The local precheck: the checks the gate would run |
| `npm run harness:console` | The Console alone |
| `npm run harness:admin` | The Admin (the Console and every tile) |
| `npm run harness:selftest` | The kit's own proof |
| `npm run harness:setup` | The setup page again |
| `npm run harness:ai` | Ask an AI role, or check its key |
| `npm run harness:3d` | Amazing3D's rules desk |
| `npm run harness:reactor` | RHE's Reactor |
| `npm run harness:selfrun` | Amazing3D's self-run loop: fit a model to its art by itself, five attempts at most |
| `npm run harness:ask -- "<question>"` | Ask the harness: the lessons and guide sections that answer it, searched offline with no AI call and no key (W-20) |
| `npm run harness:speech -- install` | Speech: download the pinned voice engine once (about 470 MB, every file checked); then `say "text" --out file.wav`, offline |

Nothing else in the repository is touched, and nothing outside `harness/` is ever deleted.

## 5. Switch the parts on

Every tile is on after install. The setup page's Admin tiles step switches them; by hand it is `admin.tiles.json`:

```json
{ "off": ["amazing3d", "feedback"] }
```

A project that makes no 3D switches off `amazing3d`; one not using the Reactor yet switches off `reactor`. A part
switched off stays installed and costs nothing; switch it on again at any time. The VR checks and the packs have no
tile: use them when you need them.

## 6. Amazing3D

1. Try the desk: `npm run harness:3d -- find eyes --kind character` and `npm run harness:3d -- version`.
2. Open the Admin's Amazing3D tile (section 9 starts the Admin): it opens the studio at `/amazing3d/`, with your models
   from `assets/models/library.json` (an empty library until you add one). `/amazing3d.html` is the rules desk: search,
   paste an audit, read the checklist. `harness/amazing3d/REQUIREMENTS.md` says what the studio needs and
   `harness/amazing3d/HOW-TO-ADD.md` walks a new install; `harness/amazing3d/STUDIO-GUIDE.md` is its help.
3. For characters, set up the rig: make a Python virtual environment, `pip install bpy==5.2.3 pillow` (or install
   Blender 5.2), then follow `harness/char-rig/README.md` from "Research comes first" to the export, starting from
   `specs/example-goose.json`.
4. Bring the art as an image set: every side of the character as its own labelled view, made from a picture you
   already have (`harness/amazing3d/README.md`, "Build a character"). The studio's From a picture gives the prompt for
   your own picture tool, checks each sheet and cuts it into views you download for the self-run loop. The kit makes
   no pictures from words.
5. In your site, copy `harness/amazing3d/engine/amazing3d.min.js` into your own static files and import it as a module
   (`harness/amazing3d/README.md`, "Load the engine in a page"). Load models with `harness/char-rig/char-model.js`.
6. Ship three versions of every model (Original, PC, Phone) under the triangle budgets the desk gives for its kind.
7. Let Amazing3D fit a model to its art by itself before anyone spends time or tokens on it:
   `npm run harness:selfrun -- --piece my-model --model my-model.glb --front front.png --side side.png`. It makes at
   most five measured attempts, stops at the first that passes, learns which settings work for each kind of model, and
   only then hands the model on to Blender or AI with its best attempt. It needs Chrome (or Playwright's Chromium) on the
   machine. `harness/amazing3d/SELF-RUN.md` is the guide; `node harness/amazing3d/selfrun-report.mjs` writes its
   performance dashboard (pass rate, tries to pass, hand-offs) as one page.
8. Give models sound and effects: a cue file beside each GLB and the cue player in your game
   (`harness/amazing3d/SOUND-AND-FX.md`). On a strict page, register `harness/amazing3d/glb-bitmaps.js` on the loader.

**Amazing3D alone.** The Amazing3D Kit download holds just `amazing3d/`, `char-rig/`, `vr/chrome.mjs` (the headless
Chrome the self-run loop measures in), this guide and the changelog, at the same version. Unzip it into a project and
rename its folder to `harness/`; run the desk with `node harness/amazing3d/desk.mjs` and the self-run loop with
`node harness/amazing3d/selfrun.mjs`. Without the rest of the kit there is no Admin tile.

**An older Amazing3D already on a server.** Use the Amazing3D upgrade download instead: it holds the newest rules and
art audit, the newer Amazing3D parts (the self-run loop and dashboard, sound and effects, the picture decoder) under
`kit/`, and an `UPGRADE.md` that the server's AI agent follows step by step.
8. A newer Amazing3D than this kit carries: the public Amazing3D repository on GitHub publishes the same
   `amazing3d/` folder by signed tag (`vX.Y.Z`, with `SHA256SUMS` and its minisign signature `SHA256SUMS.sig` on each
   release) and the art checks in `checks/`. Take a tag, check every file against `SHA256SUMS`, and copy `amazing3d/`
   over `harness/amazing3d/` whole (its README, "Updates and releases").

## 7. RHE: the Reactor and requirements channels

1. Start the tables from the seed: `npm run harness:reactor -- init --tables harness/reactor.json`. It writes a few rows
   any line needs and one driving statement, and never overwrites tables you already have.
2. Write your own driving statement in `drive`: what you want the line to push toward, in your words, who set it and
   what measures it.
3. Check the shape: `npm run harness:reactor -- lint --tables harness/reactor.json`.
4. Ask it about a change: `npm run harness:reactor -- next --tables harness/reactor.json --why` on a branch. It prints
   each step, ask, read or refusal the rows add, with the rule and the reason. It changes nothing; an ASK is a
   decision only a person makes.
5. Open the Admin's Reactor tile to read the driving statements and every row, with the people's decisions marked.
6. Grow it one lesson at a time: when the project pays for a lesson a script can check, add a row (`harness/REACTOR.md`
   has the format and the hit policies). For each new goal, open a requirements channel (`harness/CHANNELS.md`): the
   seed in your words, a contract an AI drafts and you approve, and every report back.

## 8. AI roles

Pick who does art, code and QC in `ai.roles.json` (the setup page writes it): a provider and a model per role, or one
for all, and the name of the environment variable that holds each key. Set the key on each machine that asks:

```
export ANTHROPIC_API_KEY=...     # or the name you chose in ai.roles.json; never put a key in a file
npm run harness:ai -- check --live
```

The AI roles tile shows which keys are set on the Admin's machine and this month's tokens by role.

## 9. The Admin on a server

1. Start it once by hand: `npm run harness:admin`. It listens on 127.0.0.1:8787 and prints a one-time setup code.
2. Open `/console/` through an SSH tunnel (`ssh -L 8787:127.0.0.1:8787 you@server`, then http://127.0.0.1:8787/console/
   on your computer), type the code, an owner name and a password of 12 characters or more, and add the key to your
   authenticator.
3. Keep it running with systemd. A unit like this, in `/etc/systemd/system/harness-admin.service` (change the folder and
   the user):

```
[Unit]
Description=Harness Admin
After=network.target

[Service]
WorkingDirectory=/srv/my-app
ExecStart=/usr/bin/env node harness/admin/server.mjs
Environment=HARNESS_TRUST_PROXY=1
User=harness
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

   Then `sudo systemctl enable --now harness-admin` and `journalctl -u harness-admin` for its log.
4. Put https in front. With Caddy, a `Caddyfile` of two lines gets a certificate by itself:

```
admin.example.org {
  reverse_proxy 127.0.0.1:8787
}
```

   Keep `HARNESS_ADMIN_HOST` at 127.0.0.1 so only the proxy reaches it. If only Page errors and your site's forms need
   the internet, let the proxy pass `/api/errors`, `/api/public/` and `/api/codes/redeem` alone and keep the rest behind
   your own network or a VPN.
5. Back up its data folder (`.harness-console/` beside `harness/`, or `HARNESS_CONSOLE_DATA`) with the rest of the
   server. It holds the owner, the staff, the Team board and the audit log.

**Lost authenticator:** stop the service and run `node harness/console/server.mjs --reset-owner` on the server. Runs,
keys and the board stay; the next start prints a new setup code.

## 10. Where the checks run

The gate workflow (`.github/workflows/harness.yml`) runs on GitHub's hosted runners by default. To run it on your own
machine instead (faster, and no hosted minutes), follow `harness/runner/RUNNER.md`: one script sets up a self-hosted
runner on Ubuntu Server 24.04. The local precheck (`npm run harness:check`) runs on any developer machine first.

## 11. Prove it

- `npm run harness:selftest` passes on the server.
- The setup page's last step passes and writes `harness/SETUP-REPORT.md` (no secret is ever in it).
- The Admin home shows every tile you switched on, and each opens.
- `npm run harness:3d -- version` and `npm run harness:reactor -- lint --tables harness/reactor.json` both answer.
- Open a small pull request: the gate runs and the Console shows its four lights.

## 12. Upgrade

Download the newest package (it is always built from the newest code), unzip it, and follow `UPGRADE.md`: it is written
so an AI agent can follow it step by step. The installer says which version is installed and which it brings, prints
every version's changes and the steps they need by hand, and refuses to put an older kit over a newer one. Your
settings files are never overwritten. RHE and Amazing3D upgrade with the kit: a change to either is a new kit version.

## 13. Safety in one list

- Keys live in environment variables only; the kit refuses a key-shaped value in its files.
- The Admin listens on the loopback; the internet reaches it only through your https proxy.
- Every owner and staff sign in takes a password and an authenticator code; every owner change takes a fresh code and
  lands in the audit log, which is never trimmed.
- The precheck refuses to run where your production marker variable is set.
- Nothing pasted into the Amazing3D tile is kept; the Reactor tile reads your tables and runs nothing.
