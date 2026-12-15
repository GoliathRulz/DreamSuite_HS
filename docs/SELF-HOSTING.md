# Run your own DreamSuite Admin

**In short:** DreamSuite Admin is open source (Apache 2.0), like the DreamSuite PC app. Anyone can run their own Admin
on their own server and link their own PCs to it. This page is the start-here list: install, first owner, linking
your PCs, updating and release notes. The full details are in [WEB-EDITION.md](WEB-EDITION.md), and how the parts fit
is in [ADMIN-SUITE.md](ADMIN-SUITE.md).

## What you get

- A web Admin at your own address (for example `https://admin.example.com`): sign-in with a 2FA Auth Code, Home,
  Devices and jobs, People, the audit log, Help, Samantha and the robot.
- It is a meeting point, not a runner. It holds no keys and runs no project code. Your PCs do the work with the keys
  in their own vaults, and each job needs that PC's own 2FA Auth Code.
- It is yours alone. It has no tie to anyone else's Admin, and it sends nothing to the DreamSuite project.

## 1. Install (pick one)

| Way | Best for | Steps |
|---|---|---|
| Render | No server to look after | [Install on Render](WEB-EDITION.md#install-on-render): the Deploy button, then set `DREAMSUITE_ORIGIN` |
| Docker Compose | Your own Linux server or VPS | [Install with Docker Compose](WEB-EDITION.md#install-with-docker-compose-recommended): HTTPS by Caddy, PostgreSQL 18 included |
| By hand | You already run Node.js and PostgreSQL | [Install by hand](WEB-EDITION.md#install-by-hand) |

Install a **release**, not whatever is newest on `main`: releases are tagged `vX.Y.Z` on
[the releases page](https://github.com/GoliathRulz/DreamSuite_HS/releases). `main` can hold work between releases.
The releases page keeps only the newest release and the one before it (a rolling window); older installers are
removed, and their `vX.Y.Z` tags stay so their source can still be checked out.

## 2. Make the owner

Open your address. The first visit asks for the one-time setup code, which the server prints in its own log (on
Render: the service's Logs). Never share it. Pick a name, a passphrase and your authenticator app. Details:
[First start](WEB-EDITION.md#first-start-the-owner-account).

## 3. Link your PCs (multi-device)

Each PC runs DreamSuite PC at the same version as your Admin or newer (see "Versions" below).
1. In the web Admin, **Devices**, type your 2FA Auth Code, press **Make a pairing code** (8 characters, 10 minutes,
   works once).
2. On the PC, DreamSuite **Admin** screen, card **Several devices, one Admin**: your Admin's address, a name for the
   PC, the pairing code and that PC's own 2FA Auth Code. Press **Link this device**.
3. The PC shows with a green light. Repeat on each PC.

Only the PC dials out over HTTPS, so no port is opened at home. Details:
[Several devices, one Admin](WEB-EDITION.md#several-devices-one-admin).

## 4. Update

Every release has **one version** for DreamSuite PC and DreamSuite Admin. Update in this order:

1. **Read the release notes** on the releases page. They say what changed for the PC app and for the Admin, and any
   step you must do by hand.
2. **Back up** the Admin: a `pg_dump` of the database plus a copy of the data folder
   ([Data and backups](WEB-EDITION.md#data-and-backups)). On Render, PostgreSQL backups are part of the paid database.
3. **Update the Admin** to the release tag:
   - **Render:** the Blueprint turns automatic deploys off. Open the service, **Manual Deploy**, and deploy the
     release's commit ([Render: deploys](https://render.com/docs/deploys)).
   - **Docker Compose:** `git fetch --tags && git checkout vX.Y.Z && docker compose up -d --build`
   - **By hand:** `git fetch --tags && git checkout vX.Y.Z && npm ci --omit=dev && npm run build-core`, then restart.
   Database changes run by themselves at start, once, under a lock.
4. **Check:** the Admin's version shows in its top bar. The Devices page shows each PC's version next to the Admin's
   and flags any PC that is behind.
5. **Update each PC** with its own **Update** button (signed updates only).

**If an update goes wrong:** deploy the previous release tag the same way (Render also has a roll back to an earlier
deploy) and restore the backup if the release notes said the database changed.

## Versions

| PC compared with the Admin | What happens |
|---|---|
| Same version | Everything works |
| PC newer | Works; update the Admin when you can |
| PC older, but at least the minimum (today 1.1.0) | Works; Devices flags it as behind |
| PC older than the minimum | Linked, but gets no jobs (a job to it is refused) until it updates |

## What every release note says (best practice)

Every DreamSuite release, PC and Admin together, has one briefing (`docs/briefings/vX.Y.Z.md`). It becomes the notes
on the releases page and the briefing in the app. Its six sections (held by `tools/briefing-pack.mjs`) are used so:
- **Summary:** what changed, in two or three plain lines, and then a line **Update:** that says the order (Admin
  first, then PCs), any step by hand, and whether the database changes. "Update: nothing by hand" is fine.
- **What's new** and **Changes to earlier features:** each line starts with where it is, "PC:" or "Admin:", when it
  is not both.
- **How it was validated:** the tests and checks actually run.
- **Quality check:** security changes, and the lowest PC version the Admin still sends jobs to when it changes.
- **Known issues:** what does not work yet, and what comes next.

Never hide a breaking change in a long list: it goes in the Summary and its Update line.
