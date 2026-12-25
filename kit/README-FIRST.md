# SHAAG: read this first

SHAAG (Standardized Harness AI Agnostic Generator) is a starting point for any software project: the Harness
Kit (a proven AI delivery line) and an Admin to run the project from. The harness gives you the rules your agents
read before they build, a local precheck that runs what the gate would, one gate workflow that spends hosted CI
minutes once per change and keeps a check's pass only when nothing it read changed, and a console that shows every
change with four lights. The Admin (`harness/admin/README.md`) puts that console on a home with a tile for each part,
a Team board between you and your AI agents, a monthly security audit, uptime and a smoke test after each deploy,
your users' page errors, staff accounts, invite codes, inboxes for access requests, contact, help desk and feedback,
an audit log, and room for your own tiles. It is one package: Reactive Harness Engineering (the Reactor and
requirements channels, `harness/REACTOR.md`), Amazing3D (every 3D rule as a searchable desk, the art audit and the
amazing3d.js engine, `harness/amazing3d/README.md`) with the character rig, the AI roles, the VR checks and the optional
packs all come in it at one version, and the setup page switches each tile on or off. It needs Node 20 or later, git
and a GitHub repository, and installs no packages. Installing on a new server, every step: `INSTALL.md`.

## The easy way: one command

```
node harness-kit/start.mjs --target ../my-app
```

It opens a setup page in your browser that walks every step on screen and checks each one before the next: this
machine, the install (it shows every file first), your project, the Admin's tiles, the owner, where the checks run, the
AI roles, GitHub's settings, device review (for a project with pages), and the proof. Stop at any step and run it again: it starts where you are. Once
installed, `npm run harness:setup` opens it again, and `node harness/start.mjs --status` prints every step for an AI
agent. The three commands below are the same install by hand.

`VERSION.json` says which version of the kit this is (for example 1.1.0) and when it was released. `CHANGELOG.md`
says what each version changed and what an upgrade needs by hand, and `UPGRADE.md` is the upgrade, step by step,
written so an AI agent can follow it.

## Install in three commands

```
node harness-kit/install.mjs --target ../my-app --dry     # what it would do, nothing changed
node harness-kit/install.mjs --target ../my-app           # install (run it again to upgrade)
cd ../my-app && npm run harness:selftest                   # prove it works on this machine
```

Then follow the six steps the installer prints. The full guide, with every screen named, is
`harness/manual/install.html` (open it in a browser; it prints to PDF).

## What it writes

| Path | What | On an upgrade |
|---|---|---|
| `harness/` | The kit's own files: `adaptive/`, `section508/`, `crypto/`, `admin/`, `ai/`, `amazing3d/`, `bin/`, `char-rig/`, `console/`, `manual/`, `packs/`, `playtest/`, `runner/`, `selftest/`, `setup/`, `start.mjs`, `templates/`, `vr/`, `speech/`, `HARNESS.md`, `AGENT-ROLES.md`, `LESSONS.md`, `REACTOR.md`, `CHANNELS.md`, `INSTALL.md` | Replaced whole: keep your changes elsewhere (your `harness/reactor.json` is kept) |
| `harness.config.json` | Your settings: the checks in order, the always-run ones, the folders to empty, the production marker | Never overwritten |
| `.github/workflows/harness.yml` | The gate | Never overwritten: compare with `harness/templates/harness.yml` |
| `.github/pull_request_template.md` | The task contract, when the repository has none | Never overwritten |
| `CLAUDE.md` | Made when absent; otherwise one section is added that sends agents to the playbook | Left as it is |
| `PROJECT-LESSONS.md` | Your project's own rules | Never overwritten |
| `package.json` | Eleven scripts: `harness:check`, `harness:console`, `harness:selftest`, `harness:admin`, `harness:setup`, `harness:ai`, `harness:3d`, `harness:reactor`, `harness:selfrun`, `harness:ask`, `harness:speech` | Added only when missing |
| `harness.ask.json` | What Ask the harness reads (your lessons, the kit's lessons, the playbook's and `CLAUDE.md`'s sections) and its synonyms (W-20) | Never overwritten |
| `.gitignore` | `.harness/` and `.harness-console/` (the local log and the console's and Admin's data) | Added only when missing |
| `admin.tiles.json` | Which Admin tiles are on, your own tiles and their capabilities, your live site's address (the setup page writes it) | Never overwritten |
| `ai.roles.json` | Which AI does art, code and QC, each provider's model and the environment variable that holds its key (never a key; the setup page writes it, `harness/ai/README.md`) | Never overwritten |
| `harness/SETUP-REPORT.md` | What the setup page set, written when its proof passes (never a secret) | Rewritten by the next setup |

Nothing else in the repository is touched, and nothing is deleted outside `harness/`.

## Where to read next

| File | For |
|---|---|
| `INSTALL.md` | The whole installation on a new server: every part, the server, the Admin online, Amazing3D, RHE, upgrades |
| `harness/amazing3d/README.md` | Amazing3D: the rules desk, the art audit, the engine, and building a character with the rig |
| `harness/REACTOR.md`, `harness/CHANNELS.md` | Reactive Harness Engineering: the Reactor's decision tables and requirements channels |
| `harness/HARNESS.md` | How the line runs: the spending procedure, keeping a pass, the merge line, the console |
| `harness/AGENT-ROLES.md` | The agents in the process: the AI roles (code, QC, art), the advisory model, the duties an agent takes on, the automated workers and the people, with what each may do |
| `harness/admin/README.md` | The Admin: its tiles (Security, Server health, Page errors, Kit, Accounts, Invite codes, the four inboxes, AI roles), your live site's settings, roles and capabilities, adding your own tile, the Team board and agent keys, where its data is kept, putting it online, the audit log |
| `harness/runner/RUNNER.md` | A self-hosted runner on a spare machine running Ubuntu Server 24.04: one script, its settings, two runners for one gate |
| `harness/LESSONS.md` | The 164 rules every agent reads before it builds, in six areas, and the done list |
| `harness/manual/install.html` | The install and use guide |
| `harness/manual/design.html` | The design manual: how each part works and why |
| `harness/adaptive/README.md` | The device size walk: every page as each phone (upright and sideways), tablet, laptop and desktop, measured, photographed and ranked in a report, and how to add it as a suite |
| `harness/section508/README.md` | The Section 508 gate (optional, off until turned on): every screen tested against WCAG 2.0 A and AA with axe-core and a keyboard walk, a report for screen and print with an ACR draft and the manual list |
| `harness/crypto/README.md` | Encryption levels: Post-quantum (the default), Modern or Compatible above a fixed floor, the code and settings scan, the live server check and how to step one part down with its reason |
| `harness/vr/README.md` | The VR checks, for a WebXR page: a stand-in Meta Quest 3 and Apple Vision Pro in a headless browser, 36 checks and how to add them as a suite |
| `harness/speech/README.md` | Speech: offline text to speech for apps and walkthroughs, its licences, where it lives and how it stays safe |

## Safety in one list

- The precheck refuses to run where your production marker variable is set: checks empty folders.
- The console and the Admin never run a check. Their one owner signs in with a password and an authenticator code.
- Every Admin route asks one capability table; every owner change takes a fresh code and lands in the audit log.
- An AI agent's key reads the Team board and writes as that agent, nothing else.
- The Admin's routes open to anyone (page errors, and your site's forms) take sends only from the sites you list, are
  limited by size, rate and day, and the Admin itself never sends a message to anyone.
- Staff sign in with their own password and authenticator; invite codes and every key are shown once and kept as
  hashes.
- The setup page answers only at 127.0.0.1 on its own port, opens only with the code its terminal printed, and never
  asks for a password, key or token.
- A runner key can only add runs, deploys and the read map. It is shown once; never paste it in a chat.
- The gate pins every action to a full commit, uses a read-only token and installs with `--ignore-scripts`.
- The VR checks open only 127.0.0.1, in a headless browser with a throwaway profile and its sandbox on.
