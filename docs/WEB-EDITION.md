# DreamSuite web edition

The PC Crew uses the Mission Team board for its work and reports. Robot portraits, default AI choices,
role pins and the optional Ollama models stay on the PC. A Crew shortcut suggests a role only. A person
still approves each job in the PC app. The course progress migration adds course 20 to the existing range without changing previous progress.

## Work contracts from a phone

Pair the PC with the web account that will review the work. The account must be an Owner or Admin
with Mission management rights. In the PC Contracts page, select an open contract and send it for
review with a local authenticator code. Check the device, Mission and contract on Admin Home under
**Waiting for you · Work contracts**. Use the authenticator on the same phone, switch back to your
browser and enter the current Admin code there. Keep the PC connected and DreamSuite unlocked.
A decision expires after 24 hours. Acknowledgement from the PC confirms application.

Only offer one precheck for trusted projects with a clean commit. Check its identifier before selecting
**Approve and run one precheck**. The project harness can execute code. The reporting credential stays
local. A missing result after interruption needs investigation in Runs. No automatic retry of key use,
push, deployment, helper assignment or completion is authorized. A decline leaves the work open.
Contract text is private. Do not screenshot, print or forward it.

## Check a linked PC

The local Harness Console opens the selected project. A running console can still require a local owner session.
For remote access use Web Admin. Pair with a one-use code and PC authentication. Verify connection checks the
address, HTTPS and server health separately from the device's last successful sync. Recheck after changing the
address. A confirmed sync alone does not establish that every report was accepted.

Open Section 508 in Admin and match Mission, build, run ID and device to the PC report. Admin returns a receipt
only for a retained report with matching evidence. A missing acknowledgement leaves the report pending for retry
after five minutes. Check both versions, membership and Mission name. An archived Mission cannot accept reports.
Keep the Mission open for sync. Disconnect removes this PC's link. Reconnection requires fresh pairing.

A Runner Pack is local by default. In Devices a manager can share it for eligible members of the assigned
repository. Use Runs and Runner Directory on the PC to select a running station. Verify its identity on a
subsequent run. A workflow selection does not prove which computer processed a previous job.

AI activity reports can be paused on each PC in Keys and vault. Resuming sends waiting reports. Connection hours include sleep. An agent refused by the Team board because the app is locked, the vault is closed or the kit differs has a failed attempt. These refusals do not add a dropped connection.

DreamSuite Harness Studio as a site you install on your own server, beside the desktop app. It runs the same Rust
core, the same screens and the same Harness Kit. You and the people you invite sign in from any browser.

> **Status, 2026-12-15 (1.2.0): the Admin suite.** By default the site is the Admin suite only: sign-in, Home,
> Devices, Jobs and deploys, People and Help, with Samantha and the robot. It is the meeting point between your
> devices and your deploys; it runs no code and holds no keys. The work runs on your PCs. The desktop app's own
> screens on the web are an early test behind `DREAMSUITE_MODE=full`. How it fits together is in
> [ADMIN-SUITE.md](ADMIN-SUITE.md).

The approved plan: [DreamSuite web edition plan](https://claude.ai/artifact/47f8XhaXoVLtxmGd7erNy8).
His four picks were:
- one shared Rust core loaded by Node.js,
- the owner plus invited people,
- a container per Mission run,
- the same repository.

## Client Lobby

Enable Clients in Admin and issue individual client accounts. Sign in and choose **Client Lobby**.
Start a Mission Intake Form. Guided asks one question at a time. Switch to Full form without losing work.
Use Ask Samantha for an example. Hints work without AI. An available on-device browser model can suggest a
question when asked. It cannot submit or approve anything. Never supply personal records, passwords or keys.

- Describe the change, the people involved, the first useful feature and a way to prove success. Choose
  Yes or Maybe for an existing tool to suggest an enhancement. Timing and support can be agreed later.
- Choose **Save draft and exit** before leaving. Continue draft returns to your question. Review and edit
  answers before **Submit to EA**. Only that final action starts Enterprise Architecture review.
- Check **Waiting for you** for clarification or acceptance. Hangar means paused. Scrap Yard means closed.
  EA approval creates a Mission. Track progress, user acceptance testing and reported costs. The team enters
  cumulative figures manually. Try the agreed checks. Ask for corrections or confirm acceptance. Recording a
  launch does not deploy software.
- Before a meeting, open the Mission and prepare What's New with synthetic screenshots and a description.
  Run `node tools/lobby-test.mjs --edge --shots` for an example. Import the local
  `review-candidates/whats-new.json` draft to preview sample text and a screenshot. It does not submit.
  Review every pixel. Admin and the assigned Team Lead approve separately with their own authenticator codes.
  An Admin can defer sharing, delegate it to the lead, or turn off preapproval for an approved Mission.
  Changing policy never automatically shares pending items. Replacements start review again.
- Select the client account and open **Client View** before screen sharing. This read-only view excludes
  drafts, internal votes and unshared releases. Stop sharing before exiting Client View.

## Personal course records

Home includes My learning. An existing authenticated user may save a numeric progress code, resume the activity or forget it. The database binds the course, lesson, step and completion flag to the signed-in account. The campus does not receive the account or progress database. Certificates describe self-reported practice only.

## Prototype awareness

Missions shows a separate board for managers. The signed PC sync supplies an opaque identifier, a short description and a conversion request reference. Review the checked revision with its owner. The architecture reviewer and the approving manager must be different people on a team. Each action requires fresh two-factor authentication. No production Mission, hosting or technology approval is created by that decision.

## Contents

- [Requirements](#requirements)
- [Install with Docker Compose (recommended)](#install-with-docker-compose-recommended)
- [Install on Render](#install-on-render)
- [Install by hand](#install-by-hand)
- [First start: the owner account](#first-start-the-owner-account)
- [Inviting people](#inviting-people)
- [Roles, switches and Missions](#roles-switches-and-missions)
- [Who's on what and Mission briefs](#whos-on-what-and-mission-briefs)
- [Your account](#your-account)
- [Several devices, one Admin](#several-devices-one-admin)
- [Settings](#settings)
- [Security](#security)
- [Memory Guard: Server health](#memory-guard-server-health)
- [Team chat and Rules of Behavior](#team-chat-and-rules-of-behavior)
- [Requirements (Agile)](#requirements-agile)
- [Help desk, the bell and Flight Deck](#help-desk-the-bell-and-flight-deck)
- [Data and backups](#data-and-backups)
- [Updating](#updating)
- [What works today](#what-works-today)
- [How it is built](#how-it-is-built)
- [Troubleshooting](#troubleshooting)

## Requirements

| What | Needs | Why |
|---|---|---|
| A server | Linux, 64-bit (x86-64 or ARM64). Today (sign-in, People, the Admin): half a CPU core, 512 MB of memory, 1 GB of disk. To run project checks on the server too (phase 4): 2 CPU cores, 2 GB, 20 GB | The server peaked at 148 MB in its tests and opens one vault at a time; Mission runs take much more |
| A domain name | A name such as `dreamsuite.example.com` whose DNS points at the server | HTTPS needs a name; the server refuses plain HTTP except on localhost |
| Node.js | 26 LTS, 26.15.0 or later (the Docker image brings it) | The server; it is the Node line the desktop app ships |
| PostgreSQL | 18 or later (Docker Compose and Render bring it) | Accounts, sessions, invites, wrong-try counts and the audit log |
| Git | Any current version (the Docker image brings it) | Missions are Git folders |
| An authenticator app | Any RFC 6238 app (Google Authenticator, Microsoft Authenticator, 1Password, Aegis...) | Every account signs in with a passphrase **and** a 2FA Auth Code |
| To build from source | Rust 1.95 or later (the Docker build brings 1.97) | Builds the shared core add-on |

Ports: only 443 (HTTPS) and 80 (for the certificate and the redirect to HTTPS) are open to the internet. The app's
own port (8080) and PostgreSQL (5432) stay private.

Sources: [Node.js releases](https://nodejs.org/about/releases/) (26 is LTS, 26.15.0 checked 2026-12-15),
[PostgreSQL versioning](https://www.postgresql.org/support/versioning) (18 supported to November 2030).

## Install with Docker Compose (recommended)

One file starts three containers:
- Caddy for HTTPS (free certificates from Let's Encrypt, renewed by itself),
- DreamSuite,
- PostgreSQL 18.

1. On the server, install Docker Engine with the Compose plugin ([Docker's install guide](https://docs.docker.com/engine/install/)).
2. Point your domain's DNS (an A or AAAA record) at the server. Wait until `ping dreamsuite.example.com` answers from it.
3. Get the code: `git clone https://github.com/GoliathRulz/DreamSuite_HS.git && cd DreamSuite_HS/web/deploy`
4. Make the settings file: `cp env.example .env`. Set `DREAMSUITE_DOMAIN` to your domain and `POSTGRES_PASSWORD`
   to a long random value (`openssl rand -base64 32`). Keep `.env` private: `chmod 600 .env`.
5. Start it: `docker compose up -d --build`. The first build takes 10 to 20 minutes (it builds the Rust core).
6. Read the setup code: `docker compose logs app | grep "setup code"`.
7. Open `https://<your domain>` and follow [First start](#first-start-the-owner-account).

To stop it: `docker compose down`. Your data stays in the Docker volumes. Add `-v` only if you really mean to delete
everything.

If Docker Hub limits your pulls, the build takes mirrors:
`docker compose build --build-arg RUNTIME_IMAGE=<mirror>/debian:bookworm-slim --build-arg RUST_IMAGE=<mirror>/rust:1.97-bookworm`.

## Install on Render

The repository has a Render Blueprint (`render.yaml`). It sets up the following in **your own** Render account:
- a Docker web service with a 1 GB persistent disk for vaults and Missions,
- a Render PostgreSQL 18 database.

1. Open Render's Deploy page for DreamSuite: `https://render.com/deploy?repo=https://github.com/GoliathRulz/DreamSuite_HS`
   (DreamSuite's Admin screen has a button for it, in the card **Your Admin on the web**). Render reads `render.yaml`.
   Or in Render: New, Blueprint, then pick your fork of DreamSuite_HS.
2. When Render asks for `DREAMSUITE_ORIGIN`, give the address people will open: `https://<service>.onrender.com`,
   or your own domain once you add it in Render.
3. Apply. When the deploy is live, open the service's Logs and find the line with `setup code`.
4. Open the address and follow [First start](#first-start-the-owner-account).

Render does HTTPS at its edge and passes requests to the service, so the Blueprint sets `DREAMSUITE_TRUST_PROXY=1`. A
persistent disk needs a paid instance type ([Render's disk page](https://render.com/docs/disks): "a paid Render web
service"). The Blueprint uses the smallest paid plans: `0.5c-512mb` for the service and `0.1c-256mb` for the
database (plan names from [Render's compute plans](https://render.com/docs/compute-plans); prices are on Render's
site). That is enough for an Admin with a few people: the server peaked at 148 MB in its own tests and opens one
vault at a time (Argon2id with 64 MiB). For Full mode, or a bigger team, raise the plan in Render's dashboard. The
disk can grow later but never shrink, and a service with a disk restarts briefly on every deploy (no zero-downtime
deploys), both per Render's disk page. A service with a disk runs as one instance, which is what DreamSuite needs: open vaults live in
that one server's memory.

### Your own address on Render

Use a name on your own domain with a word in front (for example `admin.yourdomain.com`), and keep the bare domain
for a website. Decide it before step 1, since `DREAMSUITE_ORIGIN` is asked when the Blueprint is first made.

1. In Render, open the DreamSuite service, Settings, Custom Domains, **Add Custom Domain**, type the address, Save.
2. At your domain company add a **CNAME** record: Name = the word in front (`admin`), Value = the service's own
   address that Render shows (it ends in `.onrender.com`). On GoDaddy: Domain Portfolio, your domain, DNS,
   Add New Record. A new record can take minutes, sometimes up to 48 hours.
3. Back in Render, press **Verify**. Render issues and renews the HTTPS certificate by itself.
4. In DreamSuite, the Admin screen's card **Your Admin on the web** checks it: the name is found (and points at
   public addresses only), HTTPS works with a valid certificate, and `/healthz` answers `{"ok":true}`.

Sources: Render's custom domains and Deploy to Render docs, GoDaddy's "Add a CNAME record" help (checked 2026-12-15).

## Install by hand

For a server you run yourself, with Node.js and PostgreSQL installed your own way.

1. Install Node.js 26 LTS, Git, PostgreSQL 18 and Rust (`https://rustup.rs`).
2. Make a database and a user for it:
   `sudo -u postgres psql -c "CREATE USER dreamsuite PASSWORD '<long random>';" -c "CREATE DATABASE dreamsuite OWNER dreamsuite;"`
3. Get the code and build the core: `git clone https://github.com/GoliathRulz/DreamSuite_HS.git && cd DreamSuite_HS/web && npm ci --omit=dev && npm run build-core`
4. Make a user to run it and a private data folder:
   `sudo useradd --system --home /var/lib/dreamsuite dreamsuite && sudo install -d -o dreamsuite -m 700 /var/lib/dreamsuite`
5. Set the [settings](#settings) (for example in a systemd unit's `Environment=` lines), then check everything:
   `npm run check`. Each line says PASS, or FIX with the step to take.
6. HTTPS: give the server your certificate (`TLS_CERT_FILE`, `TLS_KEY_FILE`), or put it behind a proxy that does
   HTTPS (nginx, Caddy) and set `DREAMSUITE_TRUST_PROXY=1`. Without either, it refuses to start on an `https://` address.
7. Start it as that user: `npm start`. Copy the setup code from its output.

## First start: the owner account

There is no open sign-up. The first account, the owner, needs the one-time **setup code** that the server prints on
its own console when it starts with no owner yet. Only someone who can read the server's console or logs can make the
owner. The code lasts an hour and 10 tries, then a new one is printed.

1. Open the site. It shows **Make the owner account**.
2. Type the setup code, a name (lower case, 2 to 32 characters) and a passphrase (12 or more keyboard characters,
   the desktop app's rule), twice.
3. Scan the QR code with your authenticator app (or type the key shown), and write down the recovery codes. They are
   shown once, and each one lets you set up a new authenticator if you lose this one.
4. Type the 6-digit code from the app, tick that you wrote the recovery codes down, and press **Finish**.

Nothing is saved until that code is right. Your account **is** your vault: your passphrase seals it on the server's
disk with Argon2id and AES-256-GCM, as on desktop.

## Inviting people

The Owner and Admins make invite links on the **People** page (`/web/team.html`): pick a **role**, type a fresh 2FA
Auth Code and press **Make an invite link**, then send the link to the person yourself. Each link works **once**, for
**72 hours**, gives the role picked, and the person picks their own name, passphrase and authenticator. Only the Owner
invites Admins.

The same page lists **everyone** with an account: role, whether they are signed in now and when they last signed in.
With a fresh 2FA Auth Code the Owner and Admins **change a role** or **remove** someone (signed out at once, cannot
sign in again) or let them back in, and **cancel every open invite link**. An Admin handles only the roles below
Admin; nobody changes or removes the Owner. The audit log shows who did each thing and the address it came from.

## Roles, switches and Missions

Six roles (`web/server/lib/roles.mjs`):

| Role | Meant for | Default switches |
|---|---|---|
| Owner | The one who set the Admin up; exactly one | Every switch, always |
| Admin | Runs the system with the Owner | Every switch (the Owner can turn any off) |
| Mission lead | Runs a team | Link own devices, run jobs on them, add or remove people and devices on own Missions, add and move work, edit Mission briefs and answer suggestions |
| Power user | Builds | Link own devices, run jobs on them, add and move work (and suggest brief changes) |
| Viewer | Reads the Missions they are on | None |
| Client | A client's people; a Viewer for now | None |

**Account management is locked.** See people and the inventory, invite and remove people, change roles and switches,
read the audit log and manage everyone's devices can never be on for a Mission lead, Power user, Viewer or Client,
whatever a switch says. The Owner changes switches for every role but Owner; an Admin for the
four below Admin. A switch change needs a fresh 2FA Auth Code and signs that role's people out so it holds at once.
Members from before 1.3.0 became Power users.

**Missions** (`/web/missions.html`, `web/server/lib/missions.mjs`) are the team's record of each project: name,
repository address (https only), its people and its devices. Files and keys stay on the PCs. The Owner and Admins make,
rename and archive Missions; a Mission lead adds and takes off people and devices on the Missions they are on; anyone
on a Mission adds or takes off their own devices; taking someone off takes their devices off too. Everyone else sees
only the Missions they are on, with teammates' names and device names, never account data.

**The inventory** (People, Owner and Admins) lists every account: role, status, last sign-in, each device (light,
version, last seen, the Missions it reports and the Missions it is on) and their Missions. **Unlink this device**
there unlinks anyone's device with a fresh code.

## Who's on what and Mission briefs

**Missions in the menu, Archive and Delete.** The menu's **Missions** opens a list of every Mission the person sees, then Archived. The Owner and Admins
archive a Mission on its card; an archived Mission can be deleted (`web_mission_delete`, `missions.mjs remove`) by an
Owner or Admin only, with its name typed exactly and a fresh 2FA Auth Code. One transaction removes its work items and
their timelines, its briefs, and who and which devices are on it; the audit log says `mission deleted` with its name.
It never touches a PC's folder or GitHub. Render's own database backups may still hold the rows for as long as the
plan keeps backups. On a PC, Archive is a status on the Mission's card, and Delete draft moves an archived Mission's
folder into the workspace's `.dreamsuite-bin` for 30 days (refused while on board, with changes not committed, or with
commits GitHub does not have); Restore brings it back archived, and after 30 days the app removes it for good.

From 1.4.0: Code: `web/server/lib/work.mjs`; pages `/web/board.html`,
`/web/report.html`, `/web/brief.html?m=<id>`; Home's Your work panel.

**Work items** belong to a Mission: a title, an owner, a stage, the device and branch it lives on, and a timeline of
every change. The stages:

| Stage | Means |
|---|---|
| Development | On a PC, in a branch |
| Pre-production | Merged to the private GitHub main |
| Production | Live |

Staff on the Mission read its board; people with the `work_edit` switch (Mission leads and Power users by default)
add work, move it, change owner, device or branch, hand it off and mark it done. The Owner can edit all Missions.
Admins can inspect all boards but must join a Mission before editing its work. Clients receive progress totals
without internal work history, branches, repositories, device details or rosters. They retain their UAT tools.
A brief save or suggestion acceptance checks the version you saw. If another editor saved first, copy your draft,
reload the brief and compare the two versions before submitting again.

**Handoffs.** Offer an item to someone on the Mission with why it moves and the phase still owed. Nothing changes until
they press Accept (they own it then) or Turn down. The person who offered can take it back. Handoffs waiting on you show
on Home.

**What a PC reports.** Each signed sync from a linked PC carries `info.work`: the branch open in its current Mission,
the number of commits on no remote (`git rev-list --count HEAD --not --remotes`), and whether `origin/<branch>` exists.
Nothing else: no code, file names or commit text (`lib/link.mjs` `cleanWork` keeps those three fields only). A card
that names that device and branch shows it in words.

**Reports** (`/web/report.html`) list open work by Mission for everyone you can see, ready to print or save as PDF.

**Mission briefs.** Every version is kept (`mission_briefs`); exactly one is current per Mission. Mission leads
(`brief_edit`) save new versions and answer suggestions; people with `work_edit` suggest; Viewers and Clients read.
Briefs are up to 20,000 characters. Text that looks like a key, token, private key or password line is refused
(`lib/guard.mjs`), and no brief or work text goes to the audit log.

**Briefs and agents.** A linked PC's sync gets the current brief of the Mission it has open (the text only when its
version changed; the PC keeps it in its data folder, `briefs/<mission id>.json`). Connected agents read it with the MCP
tool `mission_brief` and may suggest a whole new version with `suggest_brief`; the PC sends one suggestion a sync, it
waits on the brief page as "Suggested by an agent", and nothing changes until a person with `brief_edit` says yes.
Missions are matched by name between the PC and the web Admin, so give them the same name.

## Your account

Everyone signed in has an **Account** page (`/web/account.html`): recovery codes left, **Make new recovery codes**
(the old ones stop working), **Change passphrase** (the current one plus a fresh code; your other sign-ins close) and
**Sign out everywhere**.

**Lost your authenticator app?** On the sign-in page, press **Lost your authenticator app?**, type your name, your
passphrase and one of your recovery codes, and scan the new code with your new app. Each recovery code works once; the
old authenticator entry stops working, every open sign-in of yours closes, and you get ten new recovery codes. Five
wrong codes end a set-up, so it cannot be guessed.

## Several devices, one Admin

Every DreamSuite you use (PC, laptop, Tower) links to the same web Admin. Signed in as the owner, the web Admin opens
on its **Devices** page (`/web/devices.html`): each linked device with its light, the Mission it has open, its version
and whether its vault is open, and the jobs you asked it for.

**Add a device** (once per device):
1. On the Devices page, type your web 2FA Auth Code and press **Make a pairing code**. It is 8 characters, lasts 10
   minutes and works once.
2. On the device, open DreamSuite: **Admin** screen, card **Several devices, one Admin**.
3. Type the web Admin's address, a name for the device (1 to 40 letters, digits, spaces, dots, dashes or
   underscores), the pairing code and **that DreamSuite's own** 2FA Auth Code. Press **Link this device**.
4. The device shows on the Devices page with a green light within a few seconds.

**Jobs.** Pick a job and press **Ask**. The list is fixed, and the device checks it again: push this branch to
GitHub, open a pull request, deploy to Render, send a test email. The job waits up to 24 hours. Approve it by typing
**that device's** 2FA Auth Code while its light is green. The device checks the code against its own vault, runs the
job with its own key (its usual checks, backup and secrets scan included) and sends the result back to the card.

**Rename, unlink, replace.** Under each device, **Rename or unlink**. Unlink takes your web 2FA Auth Code, and the
device is refused from its next call. On the device, **Unlink this device** takes its own code and removes its link
key from its vault. To replace a device, unlink the old one and add the new one with a new code.

**How it works, and why it is safe.**
- **Only the device dials.** Each device opens every connection itself over HTTPS and holds a sync open for up to 20
  seconds, so a job reaches it at once. Nothing listens on the PC, so no port is opened and no tunnel is needed.
- **Its own key.** Pairing makes the device's own Ed25519 signing key, kept in its vault as `DREAMSUITE_LINK_KEY`. The
  public half goes to the web, signed together with the pairing code, its name and the web Admin's own address.
- **Signed calls.** Every call is signed over the method, path, device id, a number that only goes up, the time and
  the body's SHA-256. The web refuses a reused number, a time more than two minutes off, and any change.
- **Post-quantum half (1.9).** From 1.9 the same key also makes an ML-DSA-65 key (FIPS 204), and every call carries
  both signatures. Once a device's ML-DSA key is on file, the web refuses a call without it, with a bad one or with a
  different key. A device on 1.8 or older keeps Ed25519 only until it updates; the Devices page says which is which.
  ML-DSA in the web add-on needs no change on the server; the tests check it against Node's own ML-DSA (Node 24 and
  later). See docs/POST-QUANTUM.md.
- **No keys or codes on the web.** The web holds no keys. A job's 2FA Auth Code is kept only in the server's memory
  for 90 seconds until the device collects it. It is never written to the database or the audit log.
- **When the device is off.** The job waits, and approval waits for a green light, because a 2FA Auth Code lasts only
  seconds. The link runs while DreamSuite is open on the device and its vault is open.

| Data | Where |
|---|---|
| `devices` | Name, public key, last number, last seen, what the device said about itself (version, Missions, vault open) |
| `pairings` | The pairing code's SHA-256, who made it, when it runs out, when it was used |
| `jobs` | Which job for which device, its state and its result text |
| On the device | `web-link.json` in the app's data folder (address, device id, name, last number: no secret); the signing key in the vault |

## Settings

| Setting | Required | What it is |
|---|---|---|
| `DREAMSUITE_ORIGIN` | Yes | The address people open, scheme and host only: `https://dreamsuite.example.com`. `http://` is accepted only for `localhost` |
| `DATABASE_URL` | Yes | `postgresql://user:password@host:5432/database` |
| `DATABASE_SSL` | No | `require` for TLS to the database with certificate checks, `off` to never use it; default follows the URL. With `require`, leave `sslmode` out of `DATABASE_URL` (the server refuses to start on both) |
| `DATABASE_CA` | For a database signed by its own authority | A PEM file of the certificates that sign the database's (Amazon RDS: its Region's bundle). Turns on `require` |
| `PGPASSWORD` | No | The database password, when it is kept out of `DATABASE_URL` (a cloud secret store fills it in) |
| `DREAMSUITE_DATA` | No | The data folder for vaults and Missions; default `/var/lib/dreamsuite`. Must not be a link |
| `DREAMSUITE_TRUST_PROXY` | When behind a proxy | `1` when a proxy in front does HTTPS (Caddy, nginx, Render). Then the server listens on all addresses and reads the caller's address from the proxy |
| `TLS_CERT_FILE`, `TLS_KEY_FILE` | When serving HTTPS itself | The certificate chain and key files |
| `PORT` | No | Default 8080 (Render sets its own) |
| `DREAMSUITE_LISTEN` | No | The address to listen on; default 127.0.0.1, or 0.0.0.0 behind a proxy |
| `DREAMSUITE_CORE` | No | Where the core add-on is; default `web/server/native/dreamsuite.node` |
| `DREAMSUITE_MODE` | No | `admin` (the default): the Admin suite only. `full`: also the desktop app's own screens, an early test where most screens say they run on your PC |

The server checks these at start and refuses to run on one that would weaken it, with a sentence naming the setting.

## Security

The web edition keeps every desktop guard and adds the ones a server reachable from the internet needs. Nothing is
loosened to make it fit. Every row is in [THREAT-MODEL.md](THREAT-MODEL.md).

- **HTTPS only.** Plain HTTP is refused except on localhost. HSTS is sent on HTTPS.
- **No open sign-up.** The owner is made with the console's setup code; everyone else needs an invite.
- **Passphrase and 2FA for everyone.** Sign-in opens the person's vault with the desktop core's own code.
- **Sign-in limits.** A fixed 30-second window admits five attempts per name and source pair and up to 20
  per source. A refused attempt does not extend the window. A successful sign-in clears the pair.
  Attempts across sources slow down for a busy name without locking that name globally. PostgreSQL reserves
  capacity before password verification. Missing and disabled names incur the same Argon2id work.
- **Sessions.** The cookie is HttpOnly and SameSite=Strict, and on HTTPS it is Secure with the `__Host-` prefix. Only its
  SHA-256 is stored. A session closes after 30 quiet minutes or 12 hours, and its vault locks. A page's own background
  refresh does not count as you being there, so an open tab never keeps a session open. Two minutes before, the page
  warns you with **Stay signed in**. Open vaults live only in the server's memory, so a restart signs everyone out.
- **Caller addresses on Render.** With a trusted proxy configured, the server reads the last forwarded hop.
  Confirm the proxy overwrites or appends the correct address. An edge or office gateway can share a source
  budget across users. Compare authorized audit entries from two independent networks before tuning limits.
- **Changes need proof.** Every change needs the session's CSRF token and the site's own Origin header.
- **A fixed command list.** The pages reach the core only through a fixed list of commands. A page never sends a
  path, a program or a flag, and a JSON body is capped at 64 KB.
- **Strict content security policy.** It is the desktop app's own policy, with the server as the only place to call.
  No inline script runs, and the page puts values in as text, never as markup.
- **Keys never leave a vault.** Key values never reach the browser, the database or a log. The audit log records who,
  what and whether it passed, never a passphrase, a code or a key.
- **Accessible.** Every Admin page is checked against Section 508 (WCAG 2.0 Level A and AA) with axe-core and by
  keyboard: Skip to main content, labelled forms, errors read aloud, a warning before the time-out, and **Motion
  on/off** in the top bar.
- **Least privilege.** The Docker image runs as an unprivileged user. Only Caddy's ports are open, and the data
  folder is private to that user.

Not yet, and planned:
- passkeys (WebAuthn),
- MCP over HTTPS with OAuth 2.1 for agents,
- a sandboxed container for each Mission run,
- the signed self-update with roll back.

Until the sandbox exists, the web edition does **not** run project code on the server (phase 4).

## Memory Guard: Server health

The web Admin watches its own memory so it acts before its host stops it (`web/server/lib/health.mjs`). Every 30
seconds it reads memory against the real limit: in a container (Render, Docker) the container's cgroup limit
(cgroup v2 `memory.max`, or v1 `memory.limit_in_bytes`), else the machine's memory. File cache the kernel can drop at
once (`inactive_file`) does not count as used.

| Line | What happens |
|---|---|
| 85% | Home shows a warning to the Owner and Admins |
| 90% | Sign-in, setup, invites, recovery and device pairing answer "try again in a minute or two": each opens an Argon2id vault that needs 64 MiB. Signed-in people keep working |
| 95% | Devices waiting on a sync are let go early; they ask again by themselves |
| under 80% | Everything works again |

The Owner and Admins see the chart, the steps and a table of readings on Home as **Server health** (`web_health`,
needs `audit_view`). The lines are the same as the desktop app's Memory Guard and the Harness Kit's host guard. If the
warning stays, move the service to a plan with more memory.

## Team chat and Rules of Behavior

**Rules of Behavior** (`web/server/lib/rules.mjs`). Before anyone uses the Admin suite they read and accept the
current Rules of Behavior on `/web/rules.html`, and again whenever the Owner changes them. Until they accept, every
command but `web_whoami`, `web_rules`, `web_rules_accept` and `web_signout_all` answers 403, and the page moves them
to the Rules. Every version is kept (`rules_texts`), with who accepted which and when (`rules_accepts`). The Owner sees
who has accepted (`web_rules_accepts`) and saves a new version with a fresh 2FA Auth Code (`web_rules_set`).

**Team chat** (`web/server/lib/chat.mjs`, `/web/chat.html`). Direct chats (two people), groups (up to 30 people) and
one chat per Mission (everyone on it). People who share a Mission may chat, and the Owner and Admins may start a chat
with anyone. Everyone needs the role switch `chat_use`; reviewing reports needs the account switch `chat_review`.

| Rule | How |
|---|---|
| Text only, no code, keys or personal data | Every message passes `lib/chatguard.mjs` on the server before it is saved: code blocks and code lines, the desktop's own key scanner (`secretKinds` from the core add-on) plus more key and password shapes, Social Security, card (Luhn), bank (IBAN) and long account numbers, email addresses and phone numbers. A refused message gets a plain reason, never an echo of what was found. At most 2,000 characters and 20 messages a minute |
| Sealed at rest | Each message is sealed with AES-256-GCM, its chat id bound in, under `DREAMSUITE_DATA/chat.key` (32 random bytes made on first start, owner-only). The key is never in the database, so a database copy or backup holds no readable message |
| 7 days, fixed | A job deletes messages 7 days after they are sent, every hour; nothing older than 7 days is ever shown, even before the job runs. Nobody can change the 7 days |
| Never in a log | Message text never goes into a server log or the audit log; the audit log records only that a message was sent, reported, kept or removed |
| Report | Anyone in a chat can report a message: it is hidden at once until the Owner or an Admin keeps it or removes it for good |

Backups: the host's own database backups can hold the sealed copies a little past 7 days. On Render, point-in-time
recovery keeps 3 days on Hobby workspaces and 7 days on Pro and up, and logical backups are kept 7 days
([Render docs: PostgreSQL backups](https://render.com/docs/postgresql-backups)). Back up `chat.key` with the data
folder; without it the sealed messages cannot be read.

The desktop app shows no chat in this release. The PC's unread count arrives with the PC notifications.

## Requirements (Agile)

Agile project management (`web/server/lib/agile.mjs`, `web/server/lib/stories.mjs`, `/web/reqs.html`) is a package
the Owner switches on for the whole Admin (`web_agile_set`; off on a fresh install). Each Mission then has its own
switch, its Definition of Ready and Definition of Done (`web_mission_agile`). Switched off, every Requirements command
answers 404 and every story is kept.

| Part | How |
|---|---|
| Kinds and places | Initiative > Epic > Feature > Story > Task, plus Bug and Spike. Inbox, Backlog (ranked), Parking lot, Out of scope (reason kept), Sprint (To do, Doing, Review, Done), UAT, Released |
| Powers on a Mission | edit (role switch `story_edit`, or team role Product Owner, Scrum Master, Developer, Tester), decide (`story_decide`, or Product Owner, Scrum Master), uat (`uat_test`, or Product Owner, Tester, Stakeholder). Switches count only on Missions the person is on (Owner and Admins see all). A team role never opens account data |
| Ready for a sprint | A Story needs "As a ... I want ...", one acceptance criterion and points; a Task, Bug or Spike needs points |
| Sprints | Planned, one active at a time, closed. Closing sends Done work to UAT, the rest to the top of the backlog, records points finished (velocity = average of the last 3) and makes each retrospective action an Inbox task |
| UAT and release | Testers mark each criterion pass or fail; a fail with a note becomes an Inbox bug under the story. Release moves every UAT story whose criteria all have a pass and no fail, and drafts release notes |
| Duplicates | An offline word match on the server (no AI, no network) flags look-alikes; only a decider merges |
| Export | CSV (cells starting with = + - @ are made plain text) or JSON |

Text that looks like a key is refused in every field, and links must be plain `https://github.com/` addresses. No
story text goes to the audit log, only what happened and on which Mission.

## Help desk, the bell and Flight Deck

The Help desk (`web/server/lib/helpdesk.mjs`, `/web/desk.html`) takes tickets for each Mission from the people on
its team only: DreamSuite accounts with 2FA, never an open form. It is on for every Mission and each Mission's
manager can switch it off (`web_desk_switch`); off, every Help desk command answers 404 for that Mission and every
ticket is kept.

| Part | How |
|---|---|
| Filing | Role switch `desk_file` (every role by default) on a Mission the person is on. Kind (bug, idea, question), title, description, an area. Auto thank-you; an area with an owner assigns the ticket to that owner, else the team's box |
| Statuses | New, Under review, Waiting on you (the filer's answer puts it back under review), Included in sprint, Resolved, Duplicate, Cancelled, Archived (only after Resolved or Cancelled) |
| Who sees | The filer and the assignee their own; people who write stories (`story_edit`, Developer, Tester) and people who triage every ticket on the Mission; the Owner and Admins every ticket |
| Triage | `desk_triage` (Mission leads by default) on the Mission, a Product Owner or Scrum Master there, or the area's owner: status, area, assignee (someone on the Mission), duplicates, areas and owners. Audited; the filer's bell rings |
| Duplicates | An offline word match on the server (no AI, no network) lists look-alikes; a person confirms. The original notes the second report |
| To a story | Only someone who decides on the Mission, with Requirements on (`web_ticket_story`), makes an Inbox story (source `desk`). The ticket then follows the story: sprint, released (Resolved with the release name), out of scope (Cancelled) |
| Screenshots | PNG, JPEG or WebP only, 3 MB each, 5 a ticket. The core (`image_clean` in src-tauri/napi) decodes it under size limits (4096 pixels a side, 64 MiB) and draws it again as a lossless WebP of at most 2,000 pixels a side; only that is kept, never the original. Served at `GET /api/ticket-image/<id>` only to someone signed in, past the Rules of Behavior, who may see the ticket; `Cache-Control: private, no-store`. Only this upload may send a body over 64 KB (4.5 MB, signed in only), and it waits while Memory Guard holds heavy work |
| The bell | `web/server/lib/bell.mjs`: one line and a link inside the Admin per notice, for the person it concerns (ticket answered or assigned, work given, handoff offered or answered). No email, no push service. Read notices go after 30 days, any after 90, by an hourly job |
| Flight Deck | `/web/flight.html`: Needs you now (handoffs, tickets waiting on your answer, tickets assigned to you, stories to test in UAT, unread chat), your tickets, your work and the bell; asked again every 30 seconds as a background call |

No ticket text goes to the audit log, only what happened, on which Mission and the ticket number.

### Crew Honors, the AI review and the PC pop-up (1.6.2)

| Part | How |
|---|---|
| Crew Honors | `web/server/lib/honors.mjs`, on for each Mission (`missions.honors`), switched by its manager (`web_honors_switch`). Points only for outcomes a person on the team caused: accepted as a story 10, confirmed bug 5, planned into a sprint 5, shipped 25, seconded a real ticket 2; once per ticket, person and kind (a unique key). Badges First Contact, Star Spotter, Co-pilot, Navigator, and Mission Legend per release (none on a tie). Audited; a badge rings the bell. Board on the Help desk (`web_honors`), your own on Flight Deck (`web_honors_mine`); badges are `web/public/badges/*.svg` |
| AI review | `web/server/lib/review.mjs`, off for each Mission until its manager switches it on (`missions.ai_review`, needs the Help desk). A person who triages sees a roll-up (open tickets grouped by an offline word match) and asks for a brief; a Mission lead or Product Owner asks for an idea. Asks wait up to 7 days, then are parked |
| To the agent | Only on the sync of a PC whose person is on that Mission, can sign in and may triage there, with that Mission open (`asksFor`): up to 5 asks, each ticket's number, kind, title and description with emails, phone, card and Social Security numbers and key shapes removed (`chatguard.redact`); if the key scanner is missing nothing leaves. The PC keeps them in memory only (`link.rs reviews_clean`) for the `review_asks` tool |
| From the agent | `answer_review` (1 to 8,000 characters, plain text, no key shapes; a brief cites a ticket in every sentence, an idea names one) and `suggest_story` (an Inbox story, source `agent`, never points, links or owner) go with the next sync, 3 of each at most, checked on the PC (`keyhand.rs review_scope`, `story_scope`) and again on the web (`review.answer`, `stories.fromAgent`). The answer records the agent, the device and when; the team decides Plan it (an Inbox story, source `review`), Explore deeper (a new ask) or Park it |
| PC pop-up | Each sync answers with what waits on the device's person (`waiting.mjs forAccount`): handoffs, tickets waiting on them or assigned, work given by someone else, unread chat, as counts and titles only (12 lines of 160 characters at most), never descriptions, comments or messages. The PC shows a toolbar bell and a pop-up with Open in Admin (`link_admin_open`, which opens Flight Deck at the PC's own linked address, never one the web sent) |

## Portfolio and Clients (1.7)

| Part | How |
|---|---|
| Portfolio Dashboard | `web/server/lib/portfolio.mjs`, page `/web/portfolio.html`, command `web_portfolio`. Needs `portfolio_view` (Owner and Admins by default); people who see every Mission (`missions_make` or `people_view`) get every open Mission, anyone else only the Missions they are on. Per Mission, counted from its own records with no AI: the active sprint's burndown against an ideal line, velocity and say/do over the last 6 closed sprints, steady pace (3 sprints or more), cycle time (median start to finish over 90 days), Epic progress, UAT pass rate over 90 days (5 results or more), bugs found and fixed for 8 weeks, open and escaped bugs, open Help desk feedback and the gate counts its linked PC reports. Health: Off track (sprint late, more than half behind plan, or 3 or more top-priority bugs open), At risk (more than a quarter behind, UAT under 80%, say/do under 70%, a top-priority bug open, or the gate under 80% over 5 runs or more), On track, or Not measured (no Requirements and no gate), always with the reason |
| Sprint and story times | Migration 9 adds `stories.started` and `finished` (trigger `story_times` on a story's place or column) and `sprints.started` and `planned_points` (trigger `sprint_start` when a sprint goes active), so the numbers come from the database itself, not from the pages |
| Gate counts from a PC | A linked PC with a Mission open sends `info.gate` (runs this week, pass rate, fixes under way; counts only) with its sync, read again about every 10 minutes (`devices.rs gate_report`, `link.rs gate_from_home`); `portfolio.gateFromDevice` cleans the numbers and keeps them only when the device's person is on that Mission |
| Clients | `web/server/lib/clients.mjs`, page `/web/clients.html`. Off until the Owner switches it on (`admin_settings` key `clients`); off hides it and keeps everything. Up to 20 flex fields (text, dropdown of 2 to 30 choices, checkbox, toggle; text and dropdown may be required). Needs `clients_manage`, an account switch locked off below Admin. Field values are sealed with AES-256-GCM (`lib/sealbox.mjs`, the client id as associated data) under `clients.key` in the data folder, never in the database; the audit log holds the client's title, never a value. Everyone else sees only a client's title, on the Missions they are on (Missions page, Portfolio filter). Archive hides a client and deletes nothing |

## Section 508 reports (1.11)

| Part | How |
|---|---|
| Reports from a PC | A linked PC with a Mission open sends that Mission's latest Section 508 run (`s508-report/results.json`, as written, up to 160 KiB) and its manual ticks with its sync, once per run id and tick count (`devices.rs`, `commands/s508.rs s508_out`). `s508.fromDevice` keeps it only when the device's person is on that Mission, recomputes the kit's SHA-256 and refuses a mismatch or anything shaped like a key (audited) |
| Kept as sent | Migration 11: `s508_reports` keeps the text as sent, unique per Mission and run id; a trigger refuses every UPDATE. `s508_ticks` keeps each manual item as first recorded. Each Mission keeps its newest 100 runs (`REPORTS_KEPT`) |
| The page | `/web/s508.html`, commands `web_s508_list`, `web_s508_report`, `web_s508_badge`. Everyone sees it for the Missions they are on; people who see every Mission (`missions_make` or `people_view`) see all. A report shows whether its hash still matches, counts by tier, findings, the manual list with who and when, and prints on its own |
| Badges | For a run that passed with a build and all seven items ticked, and only while no later run of that Mission failed, the server makes any of the kit's ten designs from the stored run (`kit/section508/s508-badge.mjs`) as an SVG the page shows and downloads |

## AI connections (1.12.2)

| Part | How |
|---|---|
| From a PC | Each sync of a linked PC carries `ai` (`commands/agent_links.rs ai_report`): each Mission's lights by name (grey, yellow, green per AI), up to 100 connection events (connected, closed, lost, back, failed with a reason from a fixed list) and up to 100 AI requests newer than the last sent (time, AI, action id, outcome, Mission name). Never the request's detail line, a key, a code, message text or a folder path. The PC drops what the web took only after a good answer, and keeps events while offline (up to 500 waiting; its own file keeps 4,000 to 5,000) |
| Kept | Migration 12: `devices.ai` (the latest lights), `ai_events` and `ai_uses`, fixed words only (CHECK constraints), unique per PC, time, AI and event, so a resend adds nothing. Rows older than 400 days are removed at most once an hour (`lib/ai.mjs`) |
| The page | `/web/ai.html`, command `web_ai ({ days })`, switch `ai_view` (Owner, Admins and Leads by default). The Owner and Admins see every PC and Mission; anyone else their own PCs and the Missions they are on. People's names only for `people_view`. Tiles: AIs connected now of those set up, requests that succeeded (done of done plus failed; refused apart), connection stability (connections that did not drop), things to fix; each with the change on the period before, how few it rests on under 10, and a "?" with how it is counted. Sections: What to improve, Connected now (offline PC: No data), Connection stability per PC and AI (time connected, drops and how long, came back by itself, failed attempts by reason, drops by DreamSuite version), What is being used (by AI, Mission, kind; set up but not used), Success and failure, Activity (CSV download). Every list is a table; the page prints |
| Honest counting | A normal close, a PC shutting down or a locked DreamSuite is never a drop: the PC records a close, or nothing. A drop is a lost check-in (2.5 minutes without one while DreamSuite runs) |

## Data and backups

| Where | What |
|---|---|
| PostgreSQL | Accounts (name, role), sessions (hashed), invites (hashed), wrong-try counts, the audit log |
| PostgreSQL (team) | Roles and switches, Missions and their people and devices, work items and their timelines, Mission briefs (every version) |
| `DREAMSUITE_DATA/vaults/<id>.json` | Each person's sealed vault: keys, authenticator secret, recovery codes (all sealed by their passphrase) |
| PostgreSQL (chat) | Rules of Behavior versions and who accepted them; chats, their people, read marks and sealed messages (deleted after 7 days) |
| PostgreSQL (requirements) | The Agile switch, each Mission's switch and definitions, team roles, stories with criteria, UAT marks, comments and timelines, sprints and stand-up notes |
| PostgreSQL (help desk) | Each Mission's Help desk switch and areas, tickets, their conversations, screenshots (the cleaned WebP only) and the bell's notices |
| `DREAMSUITE_DATA/chat.key` | The key that seals chat messages (owner-only file) |
| `DREAMSUITE_DATA/workspace/` | Missions, as Git folders |

Back up both together: a `pg_dump` of the database and a copy of the data folder. A copied vault file is useless
without its owner's passphrase. With Docker Compose:
`docker compose exec db pg_dump -U dreamsuite dreamsuite > dreamsuite.sql`, plus the `dreamsuite-data` volume.

This differs from the plan in one place. The plan put the sealed vault in PostgreSQL; it stays a sealed file because
the desktop core's vault code then runs unchanged, wrong-try wait included. The sealing is the same either way.

## Updating

The step by step update path, by release tag, with backups and roll back, is in
[SELF-HOSTING.md](SELF-HOSTING.md#4-update).

Every release has one version for the desktop app and the web Admin (`tools/check-versions.mjs` holds it). Update the
web Admin first, then each PC with its Update button: Home and Devices show any device that is behind.

Phase 5 adds an owner-only Update button that installs only a release signed with the DreamSuite key, after a fresh
2FA Auth Code, and keeps the old version for roll back. Until then, update by hand:
- **Docker Compose:** `git pull && docker compose up -d --build`
- **Render:** the Blueprint turns automatic deploys off, so nothing new reaches your server by itself. Open the service and press Manual Deploy, then Deploy latest commit
- **By hand:** `git pull && npm ci --omit=dev && npm run build-core`, then restart

Migrations run by themselves at start. Each runs once, under a lock.

## What works today

| Part | Web edition today |
|---|---|
| Owner setup, invites, sign-in, sign-out, sessions, wrong-try waits, audit log | Built and tested end to end (`web/test/web.test.mjs`); the People page (`/web/team.html`) makes invites for a role, lists everyone, changes roles, removes someone or lets them back in, cancels open invites and shows the audit log |
| Roles, switches, Missions, inventory | Six roles with switches (account switches locked below Admin), Missions with people and devices, the inventory with Unlink for any device; tested end to end (`web/test/web.test.mjs`, "roles, switches, Missions and the inventory") |
| Who's on what, handoffs, reports, Mission briefs | Built and tested end to end (`web/test/web.test.mjs`, "who's on what, handoffs and Mission briefs"), including a linked PC's branch report, brief sync and an agent's suggestion |
| Your account, lost authenticator | The Account page (`/web/account.html`): new recovery codes, new passphrase, Sign out everywhere; Lost your authenticator app? on the sign-in page; tested end to end |
| Several devices, one Admin | Built and tested end to end (pairing, signed sync, copied and changed calls refused, jobs, unlink; `web/test/web.test.mjs`, `web/test/link-vector.test.mjs` with the desktop's `link.rs` test); Your devices (`/web/devices.html`) for each person whose role links devices |
| Help desk, the bell, Flight Deck | Built and tested end to end (`web/test/helpdesk.test.mjs`): filing from the team only, the area owner's bell, who sees what, triage, Waiting on you, screenshots drawn again as WebP and refused to people off the ticket, duplicates, a ticket turned into a story that it then follows, the per-Mission switch and Flight Deck's counts |
| Portfolio and Clients | Built and tested end to end (`web/test/portfolio.test.mjs`): health and its reason, burndown, velocity and say/do from closed sprints, Epic progress, an urgent bug turning a Mission At risk, gate counts from a linked PC, a viewer refused, the Clients switch, fields (required, dropdown choices), sealed values, titles only for people who do not manage clients, the client filter and archive |
| The Admin suite (Admin only, the default) | Home, Your devices, Jobs and deploys, Missions, Who's on what, Reports, Portfolio, Clients, People, Help desk, Flight Deck, Help and Account, plus each Mission's brief (each shown only when the role allows it), with Samantha (chat, recorded voice, page walks, lessons) and the robot; built and tested (`web/test/web.test.mjs`) |
| Versions | Each device's DreamSuite version against the web Admin's (same, behind, ahead); a device older than 1.1.0 gets no jobs |
| Commands, Admin only | `web_whoami`, `web_invite`, `web_people`, `web_person_set`, `web_role_set`, `web_invites_cancel`, `web_switches`, `web_switch_set`, `web_inventory`, `web_missions`, `web_mission_make`, `web_mission_set`, `web_mission_delete`, `web_mission_person`, `web_mission_device`, `web_directory`, `web_board`, `web_work_make`, `web_work_set`, `web_handoff`, `web_handoff_answer`, `web_my_work`, `web_report`, `web_brief`, `web_brief_version`, `web_brief_save`, `web_brief_suggest`, `web_brief_answer`, `web_device_unlink_any`, `web_account`, `web_recovery_new`, `web_pass_change`, `web_signout_all`, `web_audit`, `web_pair_make`, `web_devices`, `web_device_rename`, `web_device_unlink`, `web_job_ask`, `web_job_approve`, `web_job_cancel`, `web_jobs`, `web_health`, `web_rules`, `web_rules_accept`, `web_rules_set`, `web_rules_accepts`, `web_chats`, `web_chat_unread`, `web_chat_open`, `web_chat_send`, `web_chat_people`, `web_chat_direct`, `web_chat_group`, `web_chat_leave`, `web_chat_report`, `web_chat_reports`, `web_chat_review`, `web_agile`, `web_agile_set`, `web_mission_agile`, `web_team_role`, `web_sprint_make`, `web_sprint_set`, `web_standup`, `web_reqs`, `web_story_make`, `web_story_set`, `web_story_move`, `web_story_rank`, `web_story_get`, `web_story_note`, `web_story_merge`, `web_uat_mark`, `web_reqs_release`, `web_reqs_export`, `web_desk`, `web_desk_switch`, `web_desk_area`, `web_tickets`, `web_ticket_file`, `web_ticket_get`, `web_ticket_comment`, `web_ticket_set`, `web_ticket_duplicate`, `web_ticket_story`, `web_ticket_image`, `web_bells`, `web_bell_unread`, `web_bells_read`, `web_flight`, `web_honors`, `web_honors_mine`, `web_honors_switch`, `web_review`, `web_review_ask`, `web_review_decide`, `web_review_switch`, `web_portfolio`, `web_clients`, `web_clients_switch`, `web_client_field`, `web_client_save`, `web_client_archive`, `web_mission_client`. Any other answers 404 "runs on your PC, not in the web Admin" |
| Full mode (`DREAMSUITE_MODE=full`) | Also serves the app's pages with the web bridge, and `app_info`, `vault_status`, `vault_set`, `vault_remove`, `vault_close`, `missions_list`, `lock_status`; every other screen says "not in the web edition yet" |
| Agents, runner, Mission checks on the server | Phase 4 (needs the sandbox) |
| Update button | Phase 5 |

The phases, from the plan:
1. Shared core: **done**.
2. Server and sign-in: **done**, except passkeys.
3. Screens on the web.
4. Vault, agents and runner.
5. Install and updates: install routes **done**, the updater still to come.
6. Proof: a deep bug and intrusion check, clean-server installs on each route, Help, Samantha and the first release.

## How it is built

- `src-tauri/core`: the **dreamsuite-core** crate, the app's 44 window-free modules (vault, missions, kit engine, keys,
  checks). The desktop app and the web edition both use it, so a fix lands in both.
- `src-tauri/napi`: the core as a Node.js add-on (NAPI-RS 3), built to `web/server/native/dreamsuite.node`.
- `web/server`: the Node.js server (`server.mjs`), with these parts in `lib/`:
  - `config.mjs`: the settings,
  - `db.mjs`: PostgreSQL and its migrations,
  - `auth.mjs`: accounts and sessions,
  - `http.mjs`: headers, cookies and limits,
  - `routes.mjs`: the API and the files,
  - `audit.mjs`: the audit log,
  - `link.mjs`: linked devices (pairing, signed sync, jobs).
- `web/public`: the Admin suite's pages (`start.html` sign-in, `home.html`, `devices.html`, `jobs.html`, `team.html`
  People, `help.html`), `shell.js` (the top bar, the footer and the helpers every page uses), `websam.js` (Samantha
  and the robot), `admin.css`, and `bridge.js`, which stands in for the desktop window's command bridge.
- From `ui/`, Admin only serves just what those pages share with the app (`routes.mjs` SHARED): Samantha's pictures
  (`sam/`), voice (`voice/`), `avatar.js`, `persona.js`, `samantha.css`, the robot (`bot/`, `robot.js`), the help pack,
  the offline search (`avalon/`), her page walks (`webtours.js`), Help's pictures (`help/img/`, made from sample data
  by `tools/help-shots.mjs`), the fonts, the mark and some art.
- `web/Dockerfile`, `web/deploy/` (Docker Compose, Caddy) and `render.yaml` (Render).
- Tests: `cd web && npm run build-core -- --debug && DREAMSUITE_TEST_DB=postgresql://... npm test`. Use an empty
  database, because the test resets its schema.

## Troubleshooting

| You see | Do this |
|---|---|
| `DREAMSUITE_ORIGIN must start with https://` | Use your `https://` address; `http://` works only for `localhost` |
| `... no TLS_CERT_FILE and no proxy` | Behind Caddy, nginx or Render: set `DREAMSUITE_TRUST_PROXY=1`. Serving HTTPS itself: set both TLS files |
| `The DreamSuite core add-on is missing` | Run `npm run build-core` in `web/` (Docker builds it by itself) |
| No setup code in the logs | An owner already exists. If this is a fresh install, the database is not empty |
| `That setup code did not match` | Copy the newest code from the logs; after 10 wrong tries or an hour a new one is printed |
| `Too many tries. Wait N seconds.` | Wait it out; the wait doubles with each wrong try, up to 15 minutes |
| `This request did not come from the site itself.` | Open the site at exactly the `DREAMSUITE_ORIGIN` address, not an IP or another name |
| `... is not in the web edition yet` | That screen arrives in phase 3; use the desktop app for it meanwhile |
| Docker build stops with `429 Too Many Requests` | Docker Hub's pull limit: sign in with `docker login`, wait, or use the mirror build arguments above |
| Pairing: `That pairing code was already used or has run out` | Make a new code on the Devices page; each one works once, for 10 minutes |
| Pairing: `That pairing was not signed by the device` | The address typed on the PC is not exactly the web Admin's address (`DREAMSUITE_ORIGIN`); type it again |
| `The device clock is more than two minutes off` | Set the device's clock to automatic (Windows: Settings, Time and language, Set time automatically) |
| `This device is not linked to this Admin` | It was unlinked; make a new pairing code and link it again |
| PC card: `Paused: open the app and the key vault` | Open the app and its key vault on that device; the link carries on by itself |
| Approve: `... is off or not linked right now` | Wait for the green light, then approve; the job waits up to 24 hours |
| Job result: `This device's vault did not take that 2FA Auth Code` | Use the code from that device's DreamSuite entry in your authenticator, not the web Admin's |

## Review access by PC

Security > Agent keys shows current reusable grants on the PC. Granting or revoking requires an unlocked app,
an open vault and a fresh authenticator code. A session covers only one client name and one action for up to
30 minutes across eligible Missions. Client names are self-reported, not authenticated identities. A grant
cannot be transferred from reporting a run to opening a pull request. Select one grant, all for a client,
or all listed grants. Check the selection before confirming. Replacement grants are unaffected. Expiry,
locking and closing the vault end grants automatically. Work already authorized can finish.

Scan now reads fixed Codex and Claude Code settings under the client settings and registered Mission roots.
Startup, bridge connection and weekly checks compare local fingerprints of selected settings. Raw rules,
grant handles and fingerprints stay local. Only the sharing switch permits sending evidence to AI connections.
Device owners with AI visibility, Admins and the Owner can inspect this device evidence. Others see only
their scoped activity. Review report time and coverage before relying on a snapshot. No remote grant operation.
Change external permissions in the client. A settings flag cannot establish past actions, effective policy,
session overrides, command-line flags, operating system rights or approvals inside another service.

## Device rollout

In People, Manage updates and required checks is available to device managers. Each change needs a fresh
authenticator code. Approve the exact Admin version for a linked PC with away updates enabled or cancel its
approval. See the reported version after the next unlocked sync. The first upgrade from an older client
requires its existing updater. Subsequent approvals require a signed matching release, a running locked
app with a recent sync and no active bridge, Crew job, runner or installer.

To hold pushes choose a recently synced reference PC on this Admin version. Enforce matching app, kit,
rules and graphics versions, a clean commit and an all-suite pass with no reuse. Require compatibility,
regression, functional, security and accessibility in the Mission suite list. Resync after a change.
Remove the requirement explicitly using a new code. Protect external pushes in your Git host.

## Governance and private investigations in 2.0

Admin Home starts with counts only. Sign in with a personal account. Managers with the appropriate
permissions can select a subject, enter a fresh authenticator code, and use a protected five-minute
view. Filter by Mission, member reference and keyword. Leads require portfolio access and see only
assigned Missions. Open the relevant Mission, AI or device page to act. The summary download contains
counts. Never screenshot protected details or share them outside the authorized team.

### Device memory decisions

Defaults apply across the device. Resume below 80 percent, warn at 85, pause new work at 90 and
take emergency action at 95. In Security on the PC enter four increasing percentages from 30 to 97.
The owner of an unpaired PC applies them with a fresh authenticator code. A paired device sends its
request on its signed sync. The solo owner chooses directly. Teams require a separate decision by
another authorized manager. In Admin Home select Devices, unlock the details and choose Memory limits.
Compare the current policy and requested lines. Approve or reject with a fresh code. Wait for confirmation
from the actual device. Keep the existing limits while a request is waiting. A missing report means unknown.

### Security Officers

A solo owner has investigative access across their linked PCs. With more than one account the Owner
designates individual active staff under Home, Security Officer, Manage Security Officers. The directory
and each grant or revocation require fresh 2FA. An Admin role by itself does not confer this access.
Account role changes and disabling a user clear their designation. Never assign a shared login.

Use a narrow time window and the exact username or package. Admin records first observations and
changes from participating PCs, plus queued and collected plans and version receipts. The requester
and the device account can differ. A missing event does not prove absence. Provider logs require separate
authorization. Restricted JSON requires an explicit warning acknowledgment and fresh code, with one
user or package selected and a maximum of 500 events. Exports are audited. Store the file only in
approved encrypted incident storage. Follow your retention and disposal requirements.

Private training is served from officer-course.json in the Admin data directory. Keep it off public
servers, static routes and client bundles. Restrict the file to the server identity. Select Private training
in the Security Officer panel with a new code. A missing course stays unavailable. Training confers no access.
An already disclosed record cannot be recalled. The software cannot block external cameras.

## Project initiation from a phone

In Admin Home, select Project initiation to prepare phone prompts. Owners, Admins, Mission leads and Power users can choose an agent, enter a Mission name and goal, then generate four editable prompts. Copy one at a time into your verified PC session. Check the two proof words, review the plan, request creation once and verify the result. If the agent cannot confirm support for the audience and hosting fields, update the PC client and reconnect before trying again.

With remote requests enabled on a linked PC, an Owner or Admin with Mission creation rights gets a bell alert and a count on Home. Within five minutes, open Waiting for you and compare the PC, agent and plan. Approve creation once with fresh 2FA inside Admin only. Never send a code through chat. An unlinked PC requires local approval.

## Authorize work while DreamSuite is locked

Use a paired full PC with DreamSuite screen lock configured. On an agreed contract choose **Prepare remote work** with a fresh PC code. Only use a clean, trusted commit. Project tests run as your operating system user. Review the tests and dependencies first. Leave DreamSuite running on the same Mission.

In **Admin > Devices**, find the PC and wait for **Set up** and a recent contact. Lock DreamSuite. Within 24 hours, check the device, Mission, contract and commit on your phone. Choose **Authorize work** with a new Admin code. A single local precheck can start within 15 minutes while the app is locked and idle. The vault stays closed. No reporting key, push or deployment is included.

Use **Turn off remote authorization** with fresh 2FA before pickup to cancel. A claimed job may already be running. If contact stops, check the PC before relying on a result. Restarting clears the PC permission. To repeat, prepare a new order locally. Security Officers can check device states in their protected view. A Runner Pack cannot accept this order.

## Private Test Lab

A Mission Tester invited to a specific browser build can open it from **Requirements > UAT**. Expand the story, check the build and choose **Open test build**. Use sample data. Send feedback on the original tab. Mark each criterion separately. A failed check with a note creates an Inbox bug. Acceptance and production release are separate. Ask your administrator to configure the private preview host first.

## Phone notifications

Open your organization's HTTPS Admin on a private phone. On iPhone or iPad, use Share, Add to Home Screen, then launch the saved app. In Home, open **Phone notifications**. Enter a fresh code in Admin, choose **Enable and send test alert**, and allow notifications. Check that the test arrives. The browser's push service handles delivery and timing. Admin stores the subscription encrypted on your organization's server. No project text or codes belong on the lock screen.

Tap a notice, sign in if asked and review the current queue. Check the Mission and device before entering a new code for a decision. A notification never grants permission. If the item is gone, check its status instead of submitting it again. For missed alerts check browser permission and Focus settings, then check Admin directly. Use **Turn off on this phone** before changing hands.

## If a team rule blocks your work

On Admin Home, choose **Team policies and exceptions**, then **Request an exception**. Select the action and, for a crew role, the agent. Give a short reason without confidential details. Type a fresh code into Admin and choose **Request one hour**. Two independent reviewers must sign. An exception never replaces normal safety checks, account privileges or authentication. Check with your team if access is still unavailable.

## Lost phone or new authenticator

On a trusted computer, open your own Admin sign-in page. Choose **Lost or replacing your phone? Set up a new authenticator**. Enter your account name, passphrase and one unused Admin recovery code. Scan the new QR code with the replacement authenticator, save the replacement recovery codes offline and confirm the new code. The old authenticator, old recovery codes and previous sessions stop working. Never paste codes into chat. A PC vault has its own recovery process.

If your phone is missing, also open **Admin Home > Phone notifications and lost phone > Lost phone? Secure my account**. Confirm with a fresh Admin code. This keeps this browser session and paired computers, removes your phone alerts and unused pairing codes, signs out your other Admin sessions and withdraws outstanding device work. Check Devices and your contract history for work already dispatched. This cannot erase a phone, recall a delivered alert or stop work already running. Review activity, change a possibly exposed passphrase and enable alerts again only on trusted phones.

## Renew an inactive computer

When your team enables inactivity rules, Admin Devices shows the next pause or archive date. Paired PCs and runners stay active through successful sync. The suggested schedule pauses after 30 idle days and archives at 90 total days. Look for a reminder during the final week. Before a pause, sync the PC. After a pause, choose **Renew device** with fresh Admin 2FA. Review any cancelled work before requesting it again. After archive, use **Add a device** and a new pairing code. Your account and project files remain intact.

On a device card, **What changed? Check crew lessons** compares its latest report with the current rules. A confirmed match shows the rules reached that computer. It cannot tell you whether an AI followed them.

## Chroma and the private art library

Search **Admin > Missions > Enterprise art library** before making a new piece. Shared means approved for your organization. Review its source and usage rights before downloading. A download records retrieval for the selected Mission. It does not prove usage or savings. Keep your common assets separate.

On your PC, enable Amazing3D. Choose an editing AI for Art director and use **Run with the crew** on your Team board item. Select **Work in Amazing3D on this branch** and confirm with a fresh code. This gives the worker the same Mission editing capabilities as Build. Only use a trusted Mission and tools. Local chat-only models can advise. Your client's sandbox, installed scripts and Blender determine which actions can run. Inspect the result in Amazing3D. Check the original, PC and phone models separately, including motion and performance. Keep each set and its usage rights in the local model library.

Only an administrator can enable storage for an established production Mission. Solo work, experiments and prototypes stay local. Upload is deliberate. Select only final files you have rights to store. Remove embedded private details. Submit an image or three distinct self-contained GLBs with a fresh code. Exact matches stop before transfer. Similar images, uncertain matches, missing AI reviews and model sets require review. Optional automatic acceptance applies only to distinct screened images in this Mission. A different administrator verifies quality and rights before approving enterprise reuse. Withdrawal stops new retrievals. Prior downloads remain with their recipients.

Set DREAMSUITE_ART_MODEL to qwen3.5:2b or qwen3.5:4b only with an installed local Ollama on the Admin host. Only names from the visible catalog are compared. No image bytes go to the model. The visual check compares coarse 8 by 8 samples. It can miss edits or flag unrelated work. Check actual results and rights yourself. Keep art.key securely with the other Admin data keys, separate from the database backup. Losing it prevents recovery.

Chroma checks provenance and prepares the variants. Sentinel reviews the security evidence. Admin needs a clean scan of each file before the library can list it. A second scan precedes approval. Incomplete uploads expire after 24 hours. If you see a scanner warning, keep the original local and contact Security. A clean result cannot guarantee safety. Practice with fictional files in University course 22, Private art and crew handoffs.

For production artwork, run an updated ClamAV daemon isolated on the Admin host, reachable only over loopback on port 3310. Set DREAMSUITE_ART_CLAMD to local and restart Admin. Configure streaming and scanning limits for the largest accepted file (128 MB), alert on exceeded limits and maintain signature updates. Keep this port private. Verify the scanner in staging before enabling a Mission. Unsupported hosts must leave submissions disabled. The scanner covers art library files. This is not a general endpoint protection service.
