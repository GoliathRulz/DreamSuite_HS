# Your own desktop app, with updates only you can sign

**In short:** you turn {{NAME}} into a Windows app that updates itself. You make your own signing key, keep its secret
half to yourself, and put its public half in the app. From then on your installed app accepts an update only when
your key signed it, and only after you press Install. Each step below says what to do and why.

## Why an app that updates itself needs a key

An app that installs updates on its own is a door into your computer: whoever can hand it an "update" can run their
code there. So the app must be able to tell your updates from anybody else's. It does that with a signature: when you
release, your secret key signs the installer, and the app checks the signature with the public key it carries. A
changed file, a file from someone else, or a file signed with another key is refused before it runs.

## Step 0: install the tools once

```
npm install
```

Commit the `package-lock.json` it writes: the release machine installs exactly those versions (`npm ci`). **Why:** a
release built from versions nobody checked is a release nobody checked.

## Step 1: make your own key (on your own computer)

```
npx @tauri-apps/cli signer generate -w %USERPROFILE%\.tauri\{{ID}}.key
```

Pick a password. **Why on your computer:** the secret half must never pass through a chat, an AI agent, an email or a
file in the repository. Whoever holds it can sign updates that every copy of your app will install. **Why your own:**
a key shared with anyone else (a classmate, a template, the course) lets them update your app.

## Step 2: give the secret half to your repository's release machine only

In your repository: Settings > Secrets and variables > Actions > New repository secret. Add
`TAURI_SIGNING_PRIVATE_KEY` (the whole contents of the `.key` file) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

**Why secrets:** GitHub hands a secret only to workflows running in your repository, never shows it again, and hides
it in logs. A pull request from a fork runs without secrets (the gate uses `pull_request`, never
`pull_request_target`), so a stranger's change cannot read your key.

## Step 3: put the public half in the app

Open `{{ID}}.key.pub`, copy its one line into `src-tauri/tauri.conf.json` at `plugins.updater.pubkey` (it replaces
`OWNER_PUBLIC_KEY_GOES_HERE`), commit it on a branch and land it by pull request.

**Why it is safe to share:** the public half can only check signatures, never make them. It is built into every
installer, so the app knows whose updates to trust before it ever goes online.

## What goes into the app

`npm run desktop:pack` copies `index.html` and the usual folders (`src`, `js`, `css`, `art`, `assets`, `img`,
`images`, `fonts`, `public`, plus `style.css`, `styles.css`, `app.js`, `main.js`) into `desktop-dist/`, its own folder, so a build folder of yours is never touched. If your files live
elsewhere, write a `desktop.json` with `{ "include": ["index.html", "your-folder"] }`; if a build step makes your
pages (a `dist/` folder, say), build first and write `{ "root": "dist" }`. `npm run check:desktop` fails
when a page loads anything from the internet (the app works offline, so pack it), when a policy allows more than the
page and the app, or when a script the page names was not packed. **Why:** an installed app that pulls code from
the internet runs whatever that address serves tomorrow.

If your project talks to a server (a web site with accounts, say), the desktop app is the wrong shape for it as it
stands: ask your agent first, because opening the window to the internet needs its own threat model row.

## Step 4: release, install, then release again

Actions > desktop > Run workflow. It runs every test on Windows, builds the installer, signs it, publishes a
prerelease and writes `latest.json` on the release tagged `updater`. Install that build. Then change something small, land it,
and run the workflow again. Open your installed app: a bar at the bottom left says the new version is ready. Press
**Install**.

**Why the update address is your repository:** the workflow writes your repository's own releases into the app, so
your copy never listens to anyone else's. **Why it waits for you:** the signature proves where the update came
from; your press proves the person at the computer wants it now.

## Step 5: see what the app refuses

Read `src-tauri/capabilities/main.json` and the test `every_command_is_listed_and_allowed_and_no_core_permission_is_given`
in `src-tauri/src/lib.rs`. Your page may ask the app for three things and nothing else (its version, check for an
update, install the update you asked for): no files, no shell, no network, no updater. **Why:** the page is the part
most likely to have a bug; giving it no power means a bug there cannot reach your computer.

## Step 6: lock the door on GitHub

- Settings > Rules > Rulesets > New branch ruleset on `main`: require a pull request; block force pushes and deletions.
- Settings > Actions > General: require approval for workflows from all outside contributors.
- Settings > Collaborators: only people you trust with your releases.

**Why:** only people with write access can change your repository, and these settings make sure even their changes go
through the checks first, while strangers can only suggest changes by pull request.

## If you lose the key

Every installed copy keeps trusting the old public key, so they cannot update to a build signed with a new one. Make a
new key, put its public half in the app, and ask everyone to install that build by hand once. Keep a copy of the key
somewhere safe and offline (not in the repository).
