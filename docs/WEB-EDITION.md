# DreamSuite web edition

DreamSuite Harness Studio as a site you install on your own server, beside the desktop app. It runs the same Rust
core, the same screens and the same Harness Kit. You and the people you invite sign in from any browser.

> **Status, 2026-12-15: early access, not ready for customers yet.** Phases 1 and 2 of the plan are built and tested.
> That covers the shared core, the server, sign-in, owner setup, invites, sessions and the install routes. Most
> screens still need their web forms (phase 3). Until then the app's pages open, and a screen whose commands are not
> on the web yet says "not in the web edition yet". "What works today" below has the exact list.

Plan, approved by Goliath on 2026-12-14: [DreamSuite web edition plan](https://claude.ai/artifact/47f8XhaXoVLtxmGd7erNy8).
His four picks were:
- one shared Rust core loaded by Node.js,
- the owner plus invited people,
- a container per Mission run,
- the same repository.

## Contents

- [Requirements](#requirements)
- [Install with Docker Compose (recommended)](#install-with-docker-compose-recommended)
- [Install on Render](#install-on-render)
- [Install by hand](#install-by-hand)
- [First start: the owner account](#first-start-the-owner-account)
- [Inviting people](#inviting-people)
- [Settings](#settings)
- [Security](#security)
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

The owner makes invite links on the **People** page (`/web/team.html`): type a fresh 2FA Auth Code and press
**Make an invite link**, then send the link to the person yourself. The same page shows the newest audit rows. Each link works **once**, for **72 hours**, and the person picks their own name, passphrase and
authenticator. Members have their own vault and cannot read the audit log.

## Settings

| Setting | Required | What it is |
|---|---|---|
| `DREAMSUITE_ORIGIN` | Yes | The address people open, scheme and host only: `https://dreamsuite.example.com`. `http://` is accepted only for `localhost` |
| `DATABASE_URL` | Yes | `postgresql://user:password@host:5432/database` |
| `DATABASE_SSL` | No | `require` for TLS to the database with certificate checks, `off` to never use it; default follows the URL |
| `DREAMSUITE_DATA` | No | The data folder for vaults and Missions; default `/var/lib/dreamsuite`. Must not be a link |
| `DREAMSUITE_TRUST_PROXY` | When behind a proxy | `1` when a proxy in front does HTTPS (Caddy, nginx, Render). Then the server listens on all addresses and reads the caller's address from the proxy |
| `TLS_CERT_FILE`, `TLS_KEY_FILE` | When serving HTTPS itself | The certificate chain and key files |
| `PORT` | No | Default 8080 (Render sets its own) |
| `DREAMSUITE_LISTEN` | No | The address to listen on; default 127.0.0.1, or 0.0.0.0 behind a proxy |
| `DREAMSUITE_CORE` | No | Where the core add-on is; default `web/server/native/dreamsuite.node` |

The server checks these at start and refuses to run on one that would weaken it, with a sentence naming the setting.

## Security

The web edition keeps every desktop guard and adds the ones a server reachable from the internet needs. Nothing is
loosened to make it fit. Every row is in [THREAT-MODEL.md](THREAT-MODEL.md).

- **HTTPS only.** Plain HTTP is refused except on localhost. HSTS is sent on HTTPS.
- **No open sign-up.** The owner is made with the console's setup code; everyone else needs an invite.
- **Passphrase and 2FA for everyone.** Sign-in opens the person's vault with the desktop core's own code.
- **Wrong tries are slowed.** After 5 wrong tries for a name or an address, there is a wait of 30 seconds, doubling up
  to 15 minutes. The count is kept in PostgreSQL, so a restart does not reset it. Every refusal reads the same,
  whether the name exists or not.
- **Sessions.** The cookie is HttpOnly and SameSite=Strict, and on HTTPS it is Secure with the `__Host-` prefix. Only its
  SHA-256 is stored. A session closes after 30 quiet minutes or 12 hours, and its vault locks. Open vaults live only in
  the server's memory, so a restart signs everyone out.
- **Changes need proof.** Every change needs the session's CSRF token and the site's own Origin header.
- **A fixed command list.** The pages reach the core only through a fixed list of commands. A page never sends a
  path, a program or a flag, and a JSON body is capped at 64 KB.
- **Strict content security policy.** It is the desktop app's own policy, with the server as the only place to call.
  No inline script runs, and the page puts values in as text, never as markup.
- **Keys never leave a vault.** Key values never reach the browser, the database or a log. The audit log records who,
  what and whether it passed, never a passphrase, a code or a key.
- **Least privilege.** The Docker image runs as an unprivileged user. Only Caddy's ports are open, and the data
  folder is private to that user.

Not yet, and planned:
- passkeys (WebAuthn),
- MCP over HTTPS with OAuth 2.1 for agents,
- a sandboxed container for each Mission run,
- the signed self-update with roll back.

Until the sandbox exists, the web edition does **not** run project code on the server (phase 4).

## Data and backups

| Where | What |
|---|---|
| PostgreSQL | Accounts (name, role), sessions (hashed), invites (hashed), wrong-try counts, the audit log |
| `DREAMSUITE_DATA/vaults/<id>.json` | Each person's sealed vault: keys, authenticator secret, recovery codes (all sealed by their passphrase) |
| `DREAMSUITE_DATA/workspace/` | Missions, as Git folders |

Back up both together: a `pg_dump` of the database and a copy of the data folder. A copied vault file is useless
without its owner's passphrase. With Docker Compose:
`docker compose exec db pg_dump -U dreamsuite dreamsuite > dreamsuite.sql`, plus the `dreamsuite-data` volume.

This differs from the plan in one place. The plan put the sealed vault in PostgreSQL; it stays a sealed file because
the desktop core's vault code then runs unchanged, wrong-try wait included. The sealing is the same either way.

## Updating

Phase 5 adds an owner-only Update button that installs only a release signed with the DreamSuite key, after a fresh
2FA Auth Code, and keeps the old version for roll back. Until then, update by hand:
- **Docker Compose:** `git pull && docker compose up -d --build`
- **Render:** the Blueprint turns automatic deploys off, so nothing new reaches your server by itself. Open the service and press Manual Deploy, then Deploy latest commit
- **By hand:** `git pull && npm ci --omit=dev && npm run build-core`, then restart

Migrations run by themselves at start. Each runs once, under a lock.

## What works today

| Part | Web edition today |
|---|---|
| Owner setup, invites, sign-in, sign-out, sessions, wrong-try waits, audit log | Built and tested end to end (`web/test/web.test.mjs`); the People page (`/web/team.html`) makes invites and shows the audit log |
| The app's pages | Served with the web bridge; they open after sign-in |
| Commands on the web | `app_info`, `vault_status`, `vault_set`, `vault_remove`, `vault_close` (signs out), `missions_list`, `lock_status`, `web_whoami`, `web_invite`, `web_audit` |
| Every other screen | Says "not in the web edition yet" until phase 3 gives it its web form |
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
  - `audit.mjs`: the audit log.
- `web/public`: the sign-in page and `bridge.js`, which stands in for the desktop window's command bridge.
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
