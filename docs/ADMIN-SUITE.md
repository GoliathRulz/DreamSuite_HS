# The Admin suite: architecture and flows

The Admin suite is DreamSuite's web Admin: the site you open at your own address (for example
`https://admin.dreamsuitehe.com`) from a phone or any browser. It is the **meeting point between your devices and your
deploys**. It shows every linked DreamSuite, asks a device for a job, records the answer, and lets the owner invite
people. It is **not a runner**: it runs no project code and holds none of your GitHub, Render or email keys. The work
runs on your PCs, each with its own key vault.

Status: built in 1.1.0 (several devices) and 1.2.0 (the Admin suite). Install and settings are in
[WEB-EDITION.md](WEB-EDITION.md); the guards are rows in [THREAT-MODEL.md](THREAT-MODEL.md).

## Contents

- [The parts](#the-parts)
- [The pages](#the-pages)
- [Flows](#flows)
- [Versions and updates](#versions-and-updates)
- [Samantha and the robot](#samantha-and-the-robot)
- [Where things live](#where-things-live)
- [Security in one page](#security-in-one-page)
- [What comes next](#what-comes-next)

## The parts

```mermaid
flowchart LR
  you["You: phone or browser<br/>passphrase + 2FA Auth Code"] -->|signs in, HTTPS| web
  subgraph render["Your server (Render, Docker or by hand)"]
    web["Web Admin (Node.js 26)<br/>Admin only mode<br/>no keys, runs no code"]
    db[("PostgreSQL 18<br/>accounts, devices, jobs, audit")]
    web --- db
  end
  tower["Tower: DreamSuite + runner<br/>own key vault"] -->|dials out, signed| web
  laptop["Laptop: DreamSuite<br/>own key vault"] -->|dials out, signed| web
  tower -->|its own keys| gh["GitHub and Render"]
  laptop -->|its own keys| gh
  rel["GitHub release<br/>one version"] -. Update button .-> tower
  rel -. Update button .-> laptop
  rel -. Manual Deploy .-> web
```

- **You** sign in with a name, a passphrase and a 2FA Auth Code. There is no open sign-up.
- **The web Admin** (`web/server`) serves the Admin suite's pages and its API. In Admin only mode (the default) it
  answers only the Admin's commands and serves only the pages and the shared pictures, voice and scripts.
- **PostgreSQL** holds accounts, sessions (as hashes), invites (as hashes), devices with their public keys, pairing
  codes (as hashes), jobs and the audit log. No key, passphrase or live code.
- **Each device** (PC, laptop, Tower) runs DreamSuite with its own vault. It dials out to the web Admin; nothing on the
  internet connects into it. Devices never talk to each other: they meet at the web Admin.

## The pages

| Page | Address | Who | What it does |
|---|---|---|---|
| Sign in | `/web/start.html` | Everyone | Sign in; first start makes the owner with the console's setup code; invite links join here; Lost your authenticator app? |
| Home | `/web/home.html` | Everyone | Everyone: Your work (work you own, handoffs waiting on you). Owner: devices at a glance, jobs waiting, versions (with the robot), latest results. Member: a welcome and Help |
| Your devices | `/web/devices.html` | Roles with Link own devices (Owner, Admin, Mission lead, Power user by default) | Every linked device with its light, Mission, version and vault state; Add a device; ask, approve, cancel jobs; rename, unlink |
| Jobs and deploys | `/web/jobs.html` | Owner | Every job of the last 30 days on every device, with filters |
| Missions | `/web/missions.html` | Everyone (only the Missions they are on; Owner and Admins see all) | Each project's people and devices; make, rename, archive, delete an archived one with its name and a 2FA Auth Code (Owner, Admin); the menu's Missions lists every Mission, then Archived; add or take off people and devices (Mission lead on it); add own devices (anyone on it); links to its brief and its board |
| Who's on what | `/web/board.html` | Everyone on a Mission | Work by stage (Development, Pre-production, Production) with owner, device, branch, what the PC reports, handoffs and a timeline; add, move, hand off, finish (work switch) |
| Reports | `/web/report.html` | Everyone (their Missions) | Who's on what across Missions, one table each; print or save as PDF |
| Mission brief | `/web/brief.html?m=<id>` | Everyone on a Mission | The Mission's full description; every version kept; edit and answer suggestions (brief switch), suggest (work switch); agents suggest through a linked PC |
| People | `/web/team.html` | Owner and Admins only (account data) | Invite links for a role; everyone with an account, change role, remove or let back in, cancel open invites; the inventory (devices, Missions, last sign-in, Unlink any device); the role switches; the audit log with who and from where |
| Account | `/web/account.html` | Everyone | Recovery codes left and new ones; change passphrase; Sign out everywhere |
| Help | `/web/help.html` | Everyone | Four groups: the Admin suite (open), the full user's manual, the training course and the PC guides; search; Ask Samantha anything; Play lesson on every section and Show me on the Admin pages; pictures from sample data |

Every page has the same top bar (Skip to main content, pages, version, then Account, Motion on/off and Sign out; a Menu button on phones), "Walk me through this page", Ask Samantha, and the footer
"Built with DreamSuite HE".

## Flows

### Making the owner

```mermaid
sequenceDiagram
  participant S as Server console (Render Logs)
  participant B as Your browser
  participant W as Web Admin
  W->>S: one-time setup code (1 hour, 10 tries)
  B->>W: setup code, name, passphrase
  W-->>B: QR code, key, recovery codes (nothing saved yet)
  B->>W: 2FA Auth Code from the authenticator
  W-->>B: owner made, signed in (cookie: HttpOnly, SameSite=Strict, Secure)
```

### Signing in and inviting

1. Name, passphrase and 2FA Auth Code. Wrong tries wait 30 s doubling to 15 minutes; every refusal reads the same.
2. A session ends after 30 quiet minutes or 12 hours.
3. The Owner or an Admin makes an invite link for a role on People with a fresh 2FA Auth Code: it works once, for 72 hours. The person picks
   their own name, passphrase and authenticator. Members can sign in and read Help; only the owner manages devices.

### Linking a device

```mermaid
sequenceDiagram
  participant O as Owner (phone)
  participant W as Web Admin
  participant P as PC (DreamSuite)
  O->>W: Make a pairing code (web 2FA Auth Code)
  W-->>O: ABCD-EFGH (10 minutes, one use, stored as SHA-256)
  O->>P: Admin > Several devices, one Admin: address, name, code, this PC's 2FA Auth Code
  P->>P: makes its own Ed25519 key, keeps it in the vault (DREAMSUITE_LINK_KEY)
  P->>W: pair: code, name, public key, signature over code + name + this Admin's address
  W-->>P: device id
  loop every few seconds while DreamSuite and its vault are open
    P->>W: sync (signed, numbered, timed): what it is doing, its version, results
    W-->>P: jobs approved for it, the Admin's version
  end
```

### A job from ask to done

```mermaid
sequenceDiagram
  participant O as Owner (phone)
  participant W as Web Admin
  participant P as Tower
  participant G as GitHub / Render
  O->>W: Ask Tower: Deploy to Render
  W-->>O: waiting (up to 24 hours)
  O->>W: Approve with Tower's 2FA Auth Code
  Note over W: code held in memory only, 90 s; refused if Tower is off or too old
  P->>W: sync (waiting call)
  W-->>P: job + code
  P->>P: its own vault checks the code (step up), then runs the key action
  P->>G: deploy with Tower's own Render key
  P->>W: next sync: result (done or failed, with its words)
  W-->>O: card and Jobs and deploys show Done or Failed
```

The jobs are a fixed list, the desktop app's own key actions: push this branch, open a pull request, deploy to Render,
deploy to Azure or AWS (a GitHub workflow on the project's own repository), send a test email. The device checks the name against its own list again.

### When a device is off, and unlinking

- Off: its light turns grey after 45 s without a sync. A job waits; approve it once the light is green, because the
  code lasts only seconds.
- Unlink from the web: Your devices > Rename or unlink (or, for the Owner and Admins, People > Inventory > Unlink this device), with the web 2FA Auth Code. The device is refused from its next call
  and its waiting jobs are cancelled.
- Unlink from the PC: the card's Unlink this device, with that PC's code; its link key leaves the vault.

## Versions and updates

- One version for the desktop app and the web Admin per release, from the same commit. `tools/check-versions.mjs`
  (in `npm test`) keeps all twelve places equal: the app, the shared core, the web add-on, the web package and the
  lock files.
- Each device sends its version in every sync. Home and Devices show it beside the web Admin's: **same**, **behind**,
  **ahead**, or **too old** (older than `LINK_MIN`, 1.1.0: no jobs until it is updated).
- Update order: the web Admin first (Render: Manual Deploy, then Deploy latest commit), then each PC with its Update
  button.

## Samantha and the robot

- **Samantha** (`web/public/websam.js`): Ask Samantha answers any question from the whole of Help (every section of
  `ui/help.html`, the Admin suite's own sections first, the full manual and training course included, from 1.4.1) with
  the offline Avalon search, in her recorded voice (Kokoro af_heart, 0.94, recorded ahead by `tools/samantha-voice.mjs`;
  no speech runs on the server or in the browser). "Walk me through this page" plays `ui/webtours.js`: each stop rings a
  part of the page. Once a page's walk has been taken (or stopped), its big button becomes a small play button at the
  top right of the page's header, and her last stop points to it; Account, Show the big tour buttons again, brings them
  back (kept in that browser). The first time a page opens she offers its walk (Show me, Not now, Stop offering); Help's Show me
  opens a page with its walk (`?walk=1`). Help's Play lesson reads a section's steps, three sentences a stop. On every screen she is her 2D art;
  her 3D model stands beside the PC app's Logic map in a headset only.
- **The robot** (`ui/robot.js`): sits in Versions (thumbs up when all match, wrench when one is behind), drops in when a
  device links, comes on or goes quiet and when a job is done or fails, adds a tip on each walk stop, and explains Add
  a device the first time there is none.

## Where things live

| Part | Files |
|---|---|
| Server, settings, mode | `web/server/server.mjs`, `lib/config.mjs` (`DREAMSUITE_MODE`), `lib/routes.mjs` (`ADMIN`, `SHARED`) |
| Sign-in, sessions, invites | `lib/auth.mjs`, `lib/http.mjs` |
| Devices, jobs, versions | `lib/link.mjs`, `lib/db.mjs` (migration 2) |
| Roles, switches, Missions, inventory | `lib/roles.mjs`, `lib/missions.mjs`, `lib/db.mjs` (migration 3) |
| Pages | `web/public/*.html`, `shell.js`, `websam.js`, `admin.css`, `start.css` |
| Desktop side of the link | `src-tauri/src/link.rs`, `lib.rs` (`link_status`, `link_pair`, `link_forget`, `link_loop`), `ui/link.js` |
| Help and voice | `ui/help.html`, `ui/help-pack.js`, `ui/help/img/`, `ui/webtours.js`, `ui/voice/` |
| Tests | `web/test/web.test.mjs`, `web/test/link-vector.test.mjs`, `web/test/link-e2e.mjs` |

## Security in one page

- No keys on the web; no project code on the web; PCs dial out only.
- Every device call is Ed25519-signed, numbered (a number is used once) and timed (two minutes).
- Every change from a page needs the site's own Origin and the session's CSRF token.
- Codes typed for jobs live in memory for 90 s and are checked by the device's own vault; they are never in the
  database or the audit log.
- Admin only serves and answers only what the Admin needs; Full is opt-in.
- The content security policy allows scripts, styles, pictures, fonts and sound from the site itself only.

## What comes next

Planned for the DreamSuite HE project: owner branding (name, logo, header and navigation colours, with the footer kept),
up to five space themes, five robots with their own personalities, five ship sets, VR headset polish,
and the web runner as its own sandboxed service (never on the Admin).
