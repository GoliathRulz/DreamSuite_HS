# The Admin

The Admin is the project's control room: a home with a tile for each part, the Console (every change's four lights,
the runs, the meters and the runner keys) as its first tile, the Team board between you and your AI agents, the
Security, Server health, Page errors, Kit, Accounts, Invite codes and four inboxes, an audit log of every change made through it, and your own tiles
beside the kit's. It is one Node process with no packages,
and it never runs a check (LESSONS.md P-8), so it can sit on the host your app runs on.

The setup page walks you through starting it (`npm run harness:setup`, step 5). This file is the reference.

## Start it

```
npm run harness:admin            # http://127.0.0.1:8787/ (HARNESS_ADMIN_PORT to move it)
```

The first start prints a one-time setup code in its own log. Open `/console/`, type the code, an owner name and a
password of 12 characters or more, then add the key it shows to an authenticator app and type a code back. That one
owner signs in to the whole Admin. On a server, put it behind your https proxy, keep `HARNESS_ADMIN_HOST` at
127.0.0.1, set `HARNESS_TRUST_PROXY=1`, and keep its data folder on a disk that is backed up.

`npm run harness:console` still starts the Console alone, with the same owner, book and keys; the Admin is the Console
plus everything below, so most projects run only the Admin.

| Setting | Default | What |
|---|---|---|
| `HARNESS_ADMIN_PORT` | 8787 (or `HARNESS_CONSOLE_PORT`) | Its port |
| `HARNESS_ADMIN_HOST` | 127.0.0.1 (or `HARNESS_CONSOLE_HOST`) | The address it listens on: keep it on the loopback behind a proxy |
| `HARNESS_CONSOLE_DATA` | `.harness-console/` beside `harness/` | Its book: the owner, sessions, runs, keys, the board, the audit log |
| `HARNESS_TRUST_PROXY` | off | `1` reads the client's address and https from your proxy |

**Lost authenticator:** stop it and run `node harness/console/server.mjs --reset-owner` on its own machine. Runs, keys
and the board stay; the next start prints a new setup code.

## The tiles

| Tile | Capability | Here now | What |
|---|---|---|---|
| Console | `console:read` | yes | The four lights per change, every run, the meters, what needs you, the runner keys |
| Team board | `team:read` | yes | Items between you and your AI agents, with your go-ahead in the middle |
| Requirements channels | `channels:read` | yes | One place per goal: your seed, the contract an AI drafts, your approval, its pull requests, merges and deploys (`harness/CHANNELS.md`) |
| Releases | `releases:read` | yes | The major releases, read from your release notes: what changed for users, what a returning user sees, why each is major |
| Device review | `devices:read` | yes | Your pages as phones, tablets, laptops and desktops (and headsets when VR is on): the last check's pictures and what it found |
| Logic map | `logicmap:read` | yes | A run's suites as a map, live: each suite's state, and which feed on or share files with which |
| Play tests | `playtest:read` | yes | The play tester's runs: screens, what went wrong and your game's numbers over time, live while it plays |
| Security | `security:read` | yes | The monthly security audit of the Admin, the repository and the live site, what to fix, the running log |
| Server health | `server:read` | yes | Uptime and outages over 30 days, the smoke test after each deploy, this machine's memory, CPU and disk (backups: a later version) |
| Page errors | `errors:read` | yes | What broke in your users' browsers, grouped |
| Kit | `kit:read` | yes | The installed version, release notes, the next upgrade's steps |
| Accounts | `accounts:read` | yes | Staff accounts and roles, passwords, authenticators, lockouts (passkeys: a later version) |
| Access requests | `access:read` | yes | People asking to join: approve with an invite code, deny, the waitlist |
| Invite codes | `codes:read` | yes | Who may sign up while the doors are mostly shut, and the site key your app checks them with |
| Contact | `contact:read` | yes | Your contact form's messages and their state |
| Help desk | `helpdesk:read` | yes | Your users' tickets and your answers |
| Feedback | `feedback:read` | yes | Feedback by page and build, with screenshots |
| AI roles | `ai:read` | yes | Which AI does art, code and QC, whether each key variable is set on this machine, this month's tokens by role (`harness/ai/README.md`) |
| Reactor | `reactor:read` | yes | Reactive Harness Engineering: the driving statements and every row of `harness/reactor.json`, checked for shape, each ASK marked as a person's decision; it reads the file and runs nothing (`harness/REACTOR.md`) |
| Amazing3D | `amazing3d:read` | yes | Every 3D rule searchable by kind and area, the build checklist, and the art audit's verdict on a pasted audit (128 KB at most, never kept); `GET /api/admin/amazing3d`, `POST /api/admin/amazing3d/audit` (`harness/amazing3d/README.md`) |

`admin.tiles.json` at the top of the repository says which are on (the setup page writes it; an upgrade never
overwrites it):

```json
{
  "off": ["feedback"],
  "capabilities": { "orders:read": ["admin", "staff"], "orders:write": ["admin"] },
  "tiles": ["orders"]
}
```

## Roles and capabilities

`harness/admin/roles.mjs` is the one table of what each role may do. Every route names one capability and is refused
without it; an unknown capability answers no. The roles are `owner` (the account made at setup, every capability),
then `admin`, `staff` and `viewer`, which the owner hands out on the Accounts tile. Your own capabilities go in `admin.tiles.json` "capabilities", shaped `name:read` or `name:write`; the
owner always holds them, and a name the kit already uses is refused.

| Role | Opens |
|---|---|
| owner | Everything. The Console, the Team board, agent keys, site keys, accounts and forgetting a person are the owner's alone. |
| admin | Security, Server health, Page errors, Kit, AI roles, the four inboxes (approving access too), invite codes; reads Accounts |
| staff | Page errors; works Contact and Help desk; reads Access requests and Feedback |
| viewer | The home only, until you give the role more in `roles.mjs` |

## Your own tile

A tile is a folder `admin/tiles/<id>/` (an id of lower case letters, digits and dashes, not a kit tile's), named in
`admin.tiles.json` "tiles", with a `tile.json`:

```json
{
  "id": "orders",
  "name": "Orders",
  "line": "Every order and its state.",
  "capability": "orders:read",
  "page": "index.html",
  "files": ["index.html", "orders.js", "orders.css"],
  "routes": [
    { "method": "GET", "path": "/api/tiles/orders/list", "capability": "orders:read" },
    { "method": "POST", "path": "/api/tiles/orders/refund", "capability": "orders:write" }
  ],
  "server": "server.mjs"
}
```

and a `server.mjs` that answers its routes:

```js
export async function handle(ctx) {
  if (ctx.route === '/api/tiles/orders/list') return ctx.json(200, { ok: true, orders: [] });
  if (ctx.route === '/api/tiles/orders/refund') {
    const body = await ctx.readBody();
    if (!body.value || !(await ctx.freshCode(body.value.code))) return ctx.json(403, { ok: false, reason: 'code' });
    await ctx.audit({ action: 'orders.refund', target: String(body.value.id || '') });
    return ctx.json(200, { ok: true });
  }
}
```

What the Admin does for it, before any of the tile's code runs:

- It serves only the files the tile lists, only from its folder, at `/tiles/<id>/<file>`, only to a signed-in role
  that holds the tile's capability, with the strict page policy (no inline script, nothing from another site). Its
  `tile.json` and `server.mjs` are never served.
- It answers only the routes the tile declares, each under `/api/tiles/<id>/` and behind its own capability; any other
  path is a 404. A POST must come from the Admin's own page (its `X-Harness-Console` header and JSON), so another
  site's form cannot send one.
- A tile whose `tile.json` fails a check is left off the home, and the home says why.

`ctx` gives the tile: `route`, `viewer` ({ role, name }), `json(status, payload)`, `readBody(max)` (JSON, 64 KB at
most), `freshCode(code)` (a fresh authenticator code, good once: ask for one before any change that matters),
`audit(entry)` (one line in the audit log; never put a secret in it) and `dataDir` (a folder of the tile's own in the
Admin's book). Write every value into the page with `textContent`, never as markup (LESSONS.md S-9).

## The Team board

One board between you (`owner`), each AI agent with a key, and the line itself. An item has a recipient, a type
(work, handoff, question, decision, review, dependency), a tier (1 emergency, 2 break to fix, 3 enhancement), a status
(new, acknowledged, working, ready for review, resolved), evidence and a history; nothing on it is ever deleted.

- **You are the middle man.** An item between two agents waits for your go-ahead: its recipient cannot act on it or
  reply until you say go ahead, or it is resolved when you say not now. Items to or from you need none.
- **Who moves what.** The recipient acknowledges, works and says ready for review; the poster sends it back or
  resolves it; a question or decision is resolved by its answer; you may do any of it, and you alone order the work
  queues. Every change you make takes a fresh authenticator code.
- **A red gate run** (a run the gate sends with a failed suite) lands as a tier 1 review to you, naming the red suites,
  with the commit and a link to the run.

**Agent keys.** On the Admin home, give each agent a name (for example `claude`, `codex` or `gemini`) and a fresh
code; the key (`ha_...`) is shown once. Put it in that agent's environment, for example `HARNESS_AGENT_KEY`, never in
a chat or a tracked file. A key reads the board and writes as its agent, nothing else: no runs, no keys, no tiles. An
agent uses it like this:

```
curl -s -H "Authorization: Bearer $HARNESS_AGENT_KEY" https://admin.example.com/api/team
curl -s -X POST -H "Authorization: Bearer $HARNESS_AGENT_KEY" -H "Content-Type: application/json" \
  -d '{"item":{"to":"owner","type":"question","tier":3,"title":"Which payment provider?","ref":"pay-q1"}}' \
  https://admin.example.com/api/team/items
curl -s -X POST -H "Authorization: Bearer $HARNESS_AGENT_KEY" -H "Content-Type: application/json" \
  -d '{"id":"t0123456789ab","reply":{"status":"ready","words":"Done, see the pull request","evidence":[{"kind":"pr","ref":"12"}]}}' \
  https://admin.example.com/api/team/reply
```

`GET /api/team` answers `you` (who the key is), `needs` (the ids waiting on you), `open`, `resolved`, `waits` and
`queue`. Posting the same `ref` twice while it is open gives back the first item. Check the board at the start of a
session, before changing a shared part and before a release or a handoff.

## Requirements channels and releases

One channel per goal (`harness/CHANNELS.md`), at `/channels.html`. You write the seed; an AI with its agent key may open
one for work that started elsewhere, but its seed must quote you, with where and when you said it. The AI drafts the
contract (scope, files, what done means, the checks, what it waits on) and adds notes (decisions, questions, pull
requests, runs). Only you approve a contract, drop, close or reopen a channel, each with a fresh authenticator code;
a pull request noted before approval is kept and marked. A default-branch gate run whose squash merge names a pull
request ("Title (#12)") notes the merge on that pull request's open channels, and a deploy of that commit notes itself
and turns them live. Agents use `GET /api/channels` and `POST /api/channels/open`, `/contract`, `/note` with their key;
the owner's page also posts `/act`. Each channel is its own file (below), and details older than 5 days fold into counts.

`/releases.html` lists the major releases from the notes you already write: `RELEASE_NOTES.md`, plus the release notes
part (under `<!-- release notes -->`) of each file in `docs/changes/` when that folder exists. Set others in
`harness.config.json`: `"releases": { "file": "RELEASE_NOTES.md", "changes": "docs/changes" }`. A dated section
(`## 2026-12-11: Title` or `## Title (2026-12-11)`) is major when it says `- **Major:** yes`, when its
`- **While You Were Out:**` (or `- **Returning users:**`) line is not "none", when it names `Harness Kit x.y.z`, or when it
migrates data; `- **For users:**` is the line for users, `- **Channel:** ch-...` its channels.

## Device review

`/devices.html` shows the last device size walk (`harness/adaptive/`, the `check:devices` suite the setup page's Device
review step adds for a project with pages): each device and screen with its picture, its findings worst first, and
filters by kind of device and screen. It reads only `adaptive-report/results.json` and the pictures beside it, and the
headset stand-ins' pictures in `vr-report/` when the VR checks keep them (`node harness/vr/run.mjs --shots vr-report`).
A picture is served by its number in that list, never by a name from the page, and only from inside those two folders.

## Logic map

`/logicmap.html` draws a run's suites as a map. Each suite is a dot coloured and named by its state (running, waiting,
passed, failed, kept, skipped), from the precheck's live file `.harness/live.json`, which it rewrites as each suite
starts and ends; between runs, the last result this machine recorded. Lines show how the suites tie together, from
this machine's read map (`.harness/local-map.json`): a solid line with an arrow where one suite reads what another
writes (they always run together), a faint line where two read many of the same files (a change there reaches both).
Press a dot for its details. While a run plays the page reads again every 2 seconds. It gives the page suite names,
states and counts only, never a file name from the read map.

## Play tests

`/playtest.html` shows the play tester's runs (`harness/playtest/`, `npm run playtest`), newest first, with filters by
game and result and 15 to a page. Pick one for its numbers over time (screens found, moves made, moves that changed
something, and each number the project's harness reads, one small chart each), what it found, its moves and its
pictures. A run that is playing is read again every 2 seconds. It reads only `playtest-report/` (`latest.json`, and
each run's `report.json` or `live.json`), only when that folder is inside the project; a picture is served by its
number in the run's list, JPEG only, never by a name from the page.

## Your live site

Security, Server health, Page errors and the four inboxes need to know where your live site is. The setup page's tiles step writes it;
by hand it is `"site"` in `admin.tiles.json`, and the Admin reads it when it starts:

```json
{ "site": { "url": "https://example.org", "health": "/health", "errorsFrom": ["https://example.org"], "formsFrom": ["https://example.org"],
            "mail": false, "private": ["/backup.zip"] } }
```

| Key | What |
|---|---|
| `url` | The site's address. Without it those three tiles say "not set up" and their checks are not read (never a pass). |
| `health` | The path Server health asks every minute and the smoke test asks after a deploy. `/` when unset. Best: a route that answers 200 only when the app and its store both work. |
| `errorsFrom` | The sites that may send page errors. `url` when unset. |
| `formsFrom` | The sites whose forms may send to the four inboxes. `url` when unset. |
| `mail` | `false` when the domain takes no mail: Security then skips its MX check (DMARC and SPF still count, since they stop forged mail). |
| `private` | More paths Security makes sure your site never serves, beside its own list (`.env`, `.git/`, the harness settings). |

## Security

`/security.html`. The audit runs on the 1st of every month (a host that was down then catches up within the hour) and
whenever you press Run now (once every ten minutes). It reads 20 checks in five groups: who gets in (the owner, where
the Admin listens, the Admin's own routes asked with no sign-in, keys unused for 90 days), keys and stored data (the
books' file modes, the books kept out of git, secrets committed to the repository by name or by a key's shape), what
the world can see (https, the page policy, HSTS, the other headers, private files, the certificate), the domain (MX,
DMARC, SPF, CAA) and the code (Node's support, a lockfile, outside scripts with no integrity hash).

Each check says what to do when it fails. Its status is the worst failure: red (critical), stop (serious), yellow
(warning), green only when every check was read and holds, else incomplete. A check that could not be read keeps what
it last said, so an outage never erases a known finding, and an audit older than 35 days is no pass. A red audit goes
on the Team board to you as tier 1, a stop as tier 2. Mark an audit reviewed with a note of what you will do. Every
audit stays in the log (`security.json`, 240 of them). The audit follows NIST FIPS 199 and ISO/IEC 27001:2022 Annex A
and draws its checks from the OWASP Top 10 (2021); it is not a certificate. A secret it finds is named by its file,
never shown.

## Server health

`/health.html`. Every minute the Admin asks your site's health address the way a visitor would: 200 to 399 within ten
seconds is up; two downs in a row open an outage and the next up closes it. Each day's share of ups, its average and
slowest answer, and every outage are kept for 30 days. The Admin measures from where it runs, so a fault between it
and your site reads as down too, and a minute it was not running is not counted, never as up.

**The smoke test:** when a runner reports a deploy (`POST /api/harness/deploys`, harness/HARNESS.md), the Admin waits a
minute, then asks the health address and the front page up to three times, 20 seconds apart. A deploy that never
answers goes on the Team board to you as tier 1, with its commit.

**This machine:** the Admin's memory, the machine's memory and load, and the free space on the disk with the books,
read when you open the page.

**Backups are not in this version.** Until they arrive, back up the Admin's folder with your host's own snapshots.

## Page errors

`/errors.html`. Copy `report-errors.js` (the tile has a download button, or `harness/admin/public/report-errors.js`)
into your site and load it first in each page's head:

```html
<script src="/report-errors.js" data-to="https://admin.example.org"></script>
```

List your site in `errorsFrom` (or `url`), and allow the Admin's address in your page policy's `connect-src`. The
Admin must be reachable from your users' browsers for reports to arrive (see "Putting it online"); `POST /api/errors`
is its only route open to anyone, and it answers only the sites you listed.

When a script throws or a promise is rejected with nothing to catch it, the page sends the path (no query), the kind,
the message (300 characters, anything like an address, a token or a link's query taken out), the file and line in your
own files, and up to five frames. No cookie, nothing about who; the browser is kept as "Chrome 141 on Windows", never
its header; the visitor's address is used only for the rate limit. Limits: 4 KB a report, 30 reports an address in ten
minutes, 5,000 kept a day, 500 groups. The same bug at another row or id is one group. Mark a group fixed; it opens
again if it happens after. A group not seen for 30 days is deleted: say so on your privacy page.

## Kit

`/kit.html`: the installed version, what each version changed, and what an upgrade needs by hand (`harness/UPGRADE.md`
is the step-by-step).

## Accounts

`/accounts.html`. The owner adds a member (a name and a role, with a fresh code) and the Admin shows a **join code**
once, good for 24 hours. Hand it over in person or on a channel you trust. The member opens `/join.html`, types the
code and a password of 12 or more, adds the key it shows to an authenticator app and types a code back; then signs in
at `/signin.html`. The owner keeps signing in on the Console.

- A lost password or authenticator: **Reset** ends their sessions and gives a new join code.
- **Disable** ends every session at once and refuses every sign-in until **Enable**. **Sign out** ends their sessions.
- Five wrong sign-ins lock an account for 15 minutes; ten wrong tries from one address wait 15 minutes.
- Sessions last 12 hours, five at most an account, as HttpOnly, SameSite=Strict cookies (Secure on https).
- Changes that hand out or take away access (accounts, invite codes, approving access) take a fresh code from the
  person's own authenticator. Every one is in the audit log.

This version has staff accounts only: your app's own users are not here. Passkeys arrive in a later version.

## Invite codes

`/codes.html`. A code (for example `ABCD-EFGH-JKLM`) has a label, a number of uses and a number of days. It is shown
once and kept as its SHA-256. Your app's own sign-up checks it from **your server**, with a site key the owner makes on
the same page (`hs_...`, shown once, kept in that server's environment, never in a page):

```
POST /api/codes/redeem
Authorization: Bearer hs_...
{ "code": "ABCD-EFGH-JKLM" }
-> 200 { "ok": true, "label": "the spring testers" }   one use spent
-> 404 { "ok": false, "reason": "no-such-code" }        wrong, used up, past its date or cancelled
```

## The inboxes: Access requests, Contact, Help desk, Feedback

Each takes what people send from a form on your site and is worked here. Copy `send-form.js` (each tile has a
download button) into your site and mark the form:

```html
<form data-harness-form="contact" data-to="https://admin.example.org">
  <input name="name" required> <input name="contact" required> <input name="subject">
  <textarea name="message" required></textarea>
  <input name="website" tabindex="-1" autocomplete="off" hidden>
  <button>Send</button> <p data-harness-result></p>
</form>
<script src="/send-form.js"></script>
```

List your site in `"site.formsFrom"` (or `"site.url"`) and allow the Admin's address in your page policy's
`connect-src`. The hidden `website` field catches robots: a send that fills it is answered as kept and dropped.

| Kind | Fields (required in bold) | States | Kept after closing |
|---|---|---|---|
| `access` | **name**, **contact**, about | waiting, waitlist, approved, denied | 365 days |
| `contact` | **name**, **contact**, subject, **message** | new, review, responded, closed | 365 days |
| `helpdesk` | **name**, contact, **subject**, **message** | open, answered, waiting, closed | 365 days |
| `feedback` | page, build, rating (1 to 5), **message**, screenshot (a PNG, JPEG or WebP data URL, 400 KB) | new, seen, done | 180 days |

**The Admin sends nothing.** Answer a contact message from your own mailbox. Approving an access request makes a
one-use invite code, good for 30 days, shown once for you to hand over. A help desk ticket answers its sender with a
number and a private token; your site shows your replies with `window.harnessTicket(admin, id, token)` and takes their
answer with `window.harnessTicketReply(admin, id, token, message)` (both in `send-form.js`).

**Limits:** only the sites you list; 3 to 20 sends an address an hour by kind; 300 to 1,000 a day by kind; 5,000 open
items a kind, past which it refuses rather than trims. **Keeping:** an item closed past its time above is deleted with
its screenshot (checked daily); open items stay. **Forget them** (owner, a fresh code) wipes what names the person at
any time and keeps only the item's state and dates. Put both on your privacy page.

## Where things are kept

Everything is in the Admin's folder (`HARNESS_CONSOLE_DATA`, `.harness-console/` by default), the folder 0700 and each
file 0600, each written whole and atomically. Keep the folder out of git (the installer adds it to `.gitignore`; the
Security audit checks) and on a disk your host snapshots.

| File | What |
|---|---|
| `console.json` | The owner, sessions, runs, deploys and runner keys |
| `admin.json` | Agent keys and the Team board |
| `channels/<id>.json`, `channels/totals.json` | One file per requirements channel, written alone; the totals of channels folded away |
| `security.json` | Every security audit |
| `health.json` | Uptime by hour, outages and smoke tests, 30 days |
| `errors.json` | Page error groups, 30 days |
| `accounts.json` | Staff accounts: names, roles, password hashes, authenticator keys, session hashes |
| `codes.json` | Invite codes and site keys, as hashes |
| `inbox-<kind>.json`, `feedback-shots/` | What people sent, and the screenshots |
| `ai-usage-YYYY-MM.jsonl` | Each AI ask's role, provider, model and token counts (never the prompt or the answer) |
| `audit/audit-YYYY-MM.jsonl` | The audit log, never trimmed |

A book that cannot be read is left alone, and nothing is written to it until you fix or move it; the tile says so.

## Putting it online

Keep `HARNESS_ADMIN_HOST` at 127.0.0.1 and put an https proxy in front (Caddy, nginx, or your host's own), with
`HARNESS_TRUST_PROXY=1` so the Admin reads the client's address from it. If only Page errors needs to be public, the
proxy can pass `/api/errors`, `/api/public/` and `/api/codes/redeem` alone to the world and keep the rest behind your own network or a VPN.

## The audit log

Every change made through the Admin is one line in `audit/audit-YYYY-MM.jsonl` in its book (who, when, what, from
which address); `GET /api/admin/audit` reads the newest 200. The kit never trims or rewrites it, and no key, code or
password is ever written to it.

## The locks, in one list

- One owner, made with a one-time code only the Admin's own log shows, a password of 12 or more (scrypt) and an
  authenticator; sessions are random cookies (HttpOnly, SameSite=Strict, Secure on https) kept as their SHA-256.
- Every route asks the capability table; a wrong key or code from one address, 10 in 15 minutes, waits 15 minutes.
- Every write from the page carries the Admin's header and JSON from its own origin; every owner write takes a fresh
  code; every change lands in the audit log.
- Agent keys and runner keys are separate: each opens only its own routes, is shown once and kept as a hash.
- Every page has a strict Content-Security-Policy, frames are refused, and every value is written as text.
- The book is written whole and atomically, one change at a time, readable by its owner only (0600).
- The routes open to anyone (`POST /api/errors`, `POST /api/public/<kind>`) answer only the sites you list, are limited
  by size, rate and day, refuse rather than trim when full, and keep nothing they were not given (LESSONS.md S-8, S-14).
- Staff sign in with a password and an authenticator; a disabled account is out at once; invite codes and site keys
  are kept as hashes and shown once.
- The Security audit asks your site and the Admin itself the way a stranger would, monthly, and puts a red result on
  the board.
