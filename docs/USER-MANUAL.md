# DreamSuite Harness Studio: User's Manual

For version 1.4, December 2026. Every chapter is in the app's Help, word for word, with pictures of the real screens,
in the desktop app and in the web Admin, where Samantha answers questions from it (`node tools/manual-pack.mjs` puts it
there; there is no PDF any more). The training course with sample projects is [TRAINING.md](TRAINING.md).

DreamSuite Harness Studio is a desktop app that installs and runs a complete delivery harness for software built with
AI coding agents: the rules an agent reads, the checks a change must pass, the gate before users see it, and the
lessons learned from every failure. It wraps the open source Harness Kit and Reactive Harness Engineering (RHE). It was
built using Shadows of the Corn (https://shadowsofthecorn.com/) as the foundation that validated the harness and its
process.

## 1. What you need

- **Windows 10 or 11, 64-bit.** The preview is built for Windows first.
- **Git**, for the project folder the app makes (https://git-scm.com/).
- **An authenticator app** on your phone (Google Authenticator, Microsoft Authenticator, 1Password and the like) for
  the key vault.

Node is not needed: the app carries its own copy.

## 2. Installing

> **In short:** Download the installer from the official release page, run it, and open DreamSuite from the Start menu. Until code signing is done, Windows may warn first.

1. Open the build page you were given (a GitHub release page) and download the `.exe` installer from its Assets.
2. Run it. Preview builds are not code signed yet, so Windows SmartScreen may say it "protected your PC": choose
    **More info**, check the publisher and file name, then **Run anyway**. Only do this for a file from the official
    release page.
3. If Windows **Smart App Control** blocks the installer, it cannot be allowed for one file; it can only be turned off
    in Windows Security (App & browser control). Turning it off cannot be undone without resetting Windows, so decide
    that for yourself; signed public releases are planned so this is not needed.
4. Open **DreamSuite Harness Studio** from the Start menu.

## 3. First start

![The Setup screen, where first start leads](../ui/help/img/setup.webp)

Before the app makes anything on your computer it asks three questions:

1. **Where your workspace goes.** Pick any drive and folder in Windows' own folder window (the app makes a `DreamSuite`
    folder inside it; system folders such as Windows or Program Files are refused), or use the default,
    `Documents\DreamSuite`. A folder outside OneDrive, such as one on D:, keeps OneDrive from copying every run to the
    cloud. To move it later (Change beside Workspace), a vault owner needs the vault open and a 2FA
    Auth Code; a shut vault is named in the box, with an Open the key vault button that returns you to it.
2. **Which optional parts you want**: the Amazing3D design studio, email through Resend, AI roles, a local model lane
    (LM Studio), VR checks and a runner of your own. Nothing installs until you switch it on, and each installs only
    when its phase is built. Change these later from **Menu, Optional installs**.
3. **Do you have VR?** Say no and every headset screen (the VR test yard, VR mode, the VR parts of Device review)
    stays hidden until you run **Add VR** (section 6b). The 3D views stay for everyone either way.

Then, the first time only, **Samantha and the robot give you a tour** of the real screens filled with a pretend
project: the hangar, runs, the line, suites, speed, the Team board, channels, the Reactor and the key vault. A DEMO ribbon
stays on top, and nothing you press changes anything. Samantha reads each stop aloud (**Voice: on** on the card turns
it off). Press Next, Back or Skip the tour. When it ends, the app reloads with your real (still empty) screens.

> **Walkthroughs with Samantha** (top **Menu**): the grand tour again, plus four more on the same pretend project:
> **Getting started** (fresh install to your first Mission with Claude), **Agent management** (connecting agents, what
> they may do, talking with them), **The line** (from your computer to live) and **Self-correction and you** (what
> the harness fixes by itself, what always waits for you). Help links start each one too.

Then the **setup wizard** opens, and it stays in front of the app until setup is done (section 3a).

The setup screen also offers **Initiate Setup Project**: the guided way to make and test your first project, Dream
Street (section 6a).

During project setup the proof runs a local harness self-test. It can take up to 15 minutes.
Read the results before pressing Dismiss results. You can change automatic assignments in Crew any time.

Then it checks every file of the bundled kit against the list built into the app and starts the kit's engine. If any
file is missing or changed, it stops and says which one; reinstall from the release page.

## 3a. The setup wizard

In short: the app updates itself first, then one popup with six steps; the app does the work and you do only the
security parts. Until setup is done, only Home (its Updates card), Setup, Settings and Help show. The robot says what
each step is and why. The list on the left shows which steps are done.

![The Setup screen with each step and its state](../ui/help/img/setup.webp)

### Start small with Solo / Localhost only

On an unpaired PC, choose **Solo / Localhost only** in setup or the new Mission form. Give the prototype a name and a goal. Use your authenticator in DreamSuite. The wizard runs local checks and the proof. You can skip GitHub, hosted Admin and a paid server.

Choose **Open Missions and preview**. Choose **Bays** under Missions in the side menu. Open the active Mission and choose **Open local preview** or expand **Interface preview and release review** and press **Open localhost**.

DreamSuite opens the saved local port in your browser. If nothing is running there and a static index page is available, DreamSuite starts a temporary server on this PC. Choose **Stop preview** to close it. It also stops after 15 idle minutes or when the app exits. If your project needs a framework or a backend, start its development server first. **Local server setup** shows the choices. Use **Edit preview links** to save the correct port and optional production hostname.

You can look before committing. To approve, commit the changes, open that clean revision again, check the page and enter your code in DreamSuite. Approval does not publish anything. Drag the browser to a second screen to compare changes. Localhost means this computer. Updates, external tools and cloud AI can still use the internet and may cost money.

To grow, open **Add a server and runners later** and choose **Open Admin setup**. Pair the PC with two-factor authentication. Keep the Mission folder, link your repository and select approved hosting and runners. Opening setup alone does not publish anything.

Use **Pop out** for a second read-only view. Use **Move to screen** for protected sections. This moves the main window so you still have one place to approve changes. In web Admin, choose **Open this module in another tab** and drag that tab to a different display.

### Keep your place at Dreamer's University

The public campus is guest only. Open **My learning** in a course and copy the progress code. The code contains only a course number, lesson, exercise position and completion flag. It is not a sign-in code.

Sign in to your own Admin with two-factor authentication. Open **My learning** on Home. Paste the progress code and press **Save my progress**. Choose **Resume** to return to the lesson. The two new workshops can reopen at a specific exercise. Other activities restart at the course or lesson.

Completed practice earns a badge and a personal certificate. These self-reported awards grant no system privileges. Use **Forget** to remove a record. Without Admin, you can still practice as a guest.

### GitLite and prototypes

Choose **Prototype** when you create a Mission to try an idea without publishing it. On a paired PC, use the short description to explain the experiment. Leave out names, secrets and customer information. The awareness board shows a prototype number, description, update time and review state.

1. DreamSuite starts local Git history for a new Solo or prototype Mission. Open **GitLite** in the Hangar. Review every file before saving a checkpoint. Keep a backup on another disk.
2. Start the interface, open localhost and approve this checkpoint. Run **Check and release locally**. DreamSuite runs the configured suites without sending the harness report and checks the receipt. Project scripts may still contact other services.
3. To recover, save unfinished work. Select the earlier release and choose **Restore on a new branch**. Restart the preview. Your original branch remains available. This does not undo external databases or services.
4. To convert a prototype, select its latest checked local release. An unpaired owner confirms in the app. A paired owner requests review in Admin. On a team, one manager confirms the architecture review and another approves conversion. Return to GitLite and refresh before converting. Approvals for hosting and technology are separate.

In web Admin, open Missions and **Prototype awareness**. Compare the prototype number and description with the owner before approving. Use a fresh code for each decision. Editing a description starts a new review. Changing a checkpoint requires a new request. External Git commands and independent hosting are outside DreamSuite's controls.


- **Updating before setup.** At every start while setup is left, the app first installs the newest signed versions:
  the Amazing3D rules and the common rules (each checked against your signing key, every file), then the app itself,
  which restarts on the newest build. The box shows each step as it happens (checking, found, downloading with
  megabytes and a progress bar, checking the signature, installing) and says at the end what it did, or "You have the
  newest version". **Skip for now** stops a check or a download, never an install; Updates on Home installs it later.
  If nothing comes in for 30 seconds the box says so and offers Try again, Skip for now, and the downloads page to
  install by hand; a download that receives nothing for 60 seconds stops by itself, while a slow one that keeps moving
  carries on. Nothing unsigned installs; with self-patching turned off in Security, this step is skipped. If there is
  no connection, setup still goes ahead.
- **Close for now.** The button at the top right of the popup (or Esc) puts it away. The other screens stay hidden
  until setup is done; **Finish setup** in the top bar brings the popup back, and it opens again at the next start.
- **Play the demo.** The button beside it, and the one on the Setup screen, start Samantha's demo of every screen on
  pretend data, any time. Setup is waiting when it ends.

1. **Your key vault.** Make the vault (a passphrase and an authenticator app on your phone; write down the recovery
   codes), or unlock it. Everything after this is guarded by its 2FA Auth Code.
2. **Set up your project.** Type one 2FA Auth Code and press **Set it all up for me**. The app installs the kit, makes
   the project, turns on its tiles, picks GitHub's machines for the checks and runs a first proof. It takes a few
   minutes. Before it starts, the page checks this computer: Git (missing? **Install Git for me** installs it with
   Windows' own winget after a 2FA Auth Code, or **Open the Git download page**), a workspace that takes files, free
   space, and warns about a OneDrive folder or a very long path, each with its fix; an item marked ✗ holds the button
   until it is fixed. While it runs, a bar fills step by step and a line says what runs now (the proof counts its
   seconds); each result lands in the list as it comes. If a step fails, the app first tries the fixes it knows (for
   the proof: line endings, then the kit's self-check run again in full, with every failed check named). Everything
   that passed is kept: a new code and **Set it all up for me** tries the rest, and **Copy the details** copies the
   steps and results (never a key) to send to your agent or to us. When only the proof is left, **Use DreamSuite now,
   run the proof later** lets you in; the proof stays on Home's What needs you until it passes.
3. **Your Admin.** Nothing to type: the app starts the project's Admin, makes its owner (a long random password and
   the Admin's own authenticator secret), keeps both in your vault and signs you in by itself whenever the vault is
   open. An Admin with an owner the app did not make is left alone: sign in on its page, or reset its owner.
   Then the page says **where your Admin lives**: on this PC, which is all you need. There is no web question to
   answer; **I already have a web server** only notes it, and the web comes later from the Admin screen.
4. **Your AI helpers.** Every AI helper found on this computer (Claude, Claude Code, Codex, Antigravity CLI, LM Studio)
   gets its own 2FA Auth Code box beside its **Connect** button: type a fresh code there and press it (each connect
   takes its own code). Once connected the box goes and the button becomes **Test**; its result shows under the list.
   Restart the helper afterwards. With none installed, press Next and connect one later from Agents.
5. **Put it on GitHub**, in three parts shown one at a time (done parts fold to a tick, later ones wait dimmed):
   - **Make the repository**: Open GitHub opens GitHub's new repository page with the name filled in and Private picked;
     press Create repository, copy the address from your browser and paste it here.
   - **Give the app a GitHub key**: Open GitHub's new key page opens it with the name and Contents, Pull requests and
     Workflows (Read and write) filled in; pick Only select repositories and your project, press Generate token, then
     paste the key with a 2FA Auth Code and it goes straight into your vault as GITHUB_TOKEN.
   - **Send your project up**: one 2FA Auth Code. The app makes the first commit and pushes it, only into a repository
     that is still empty on GitHub, so nothing can be overwritten. It refuses files that look like secrets (.env, private
     keys) and checks git ignores the Admin's book first. With the same code it makes the ready-for-ci label on GitHub.
     If GitHub says your key cannot see the repository (a key made before the repository existed cannot), or that it
     lacks the Workflows permission (your project has workflow files), or no longer takes the key (expired or deleted), a popup lists what to do with a button to GitHub's new key page, and the key part opens again: make a new key that
     includes the repository with Contents, Pull requests and Workflows set to Read and write, keep it in your vault (it replaces the old one) and press Send it up again.
6. **GitHub settings**, three, one at a time; each has a button that opens the right GitHub page and **Done, next**:
   Labels: already done when Send it up made ready-for-ci; otherwise type a 2FA Auth Code and press **Make it for me**.
     Secrets: press Make the key (a 2FA Auth Code; it takes about 30 seconds); it is copied for you, so open Secrets and
     add it as HARNESS_KEY; the page shows it once and
     clears it after 2 minutes, and your vault keeps a copy. Branches: protect main, require a pull request and the harness-gate check (it shows in
     GitHub's list once a first check has run; until then make the rule without it and add it after your first pull
     request's checks). The last one has **Done, save all three** with a 2FA Auth Code;
     **Back one setting** goes back. Every page ends with a Next button once its work is done.

The last page says you are all set and opens your Missions. AI roles are optional and never hold setup up.

## 4. The studio at a glance

> **In short:** Toolbar on top, side menu on the left, one section at a time in the middle, status bar at the bottom; Samantha and the helper robot help along the way.

![The studio: toolbar, side menu, stage and status bar](../ui/help/img/home.webp)

| Part | What it holds |
|---|---|
| **Toolbar** (top) | The app's name, version and build; **Search** (Ctrl K); the **mission picker**; **Drive storage**; **Updates** with a count; the **Key vault** (padlock); **Help**; the **Menu**. The engine's state lives in one place, the status bar at the bottom |
| **Side menu** (left) | Home at the top, then every working section in four groups: Runs (Runs, The line, Suites, Speed, Logic map, Device review, Play tester), Quality (Amazing3D, VR test yard when you have a headset, Reactor, Gate health, Rules), Workspace (Team board, Channels, Missions, Catalogue, Data, Admin) and System (This machine, Security, Keys and vault, Kit releases, Mission Briefing); Settings and Help sit at the bottom. Click a group's name to fold it. The arrow at the top makes the menu slim (icons only). The app remembers both. Setup sits at the bottom under Settings. The **Admin** section opens the kit's own Admin |
| **Stage** (middle) | One section at a time, under a dreamland banner with its name and purpose |
| **Status bar** (bottom) | The engine and kit check, the workspace, the vault, the screen lock, and the app and kit versions |

**Samantha**, at the bottom right, gives a tip for the section you are in. Close her tip with the small x. Grab her and drag her anywhere in the window; she stays where you leave her, and a
double click puts her back in her corner. To chat with
her, open Help and press her picture: she answers from this manual, offline, with no AI service and no key. She reads
her answers aloud in the app's one voice: each sentence was recorded once, offline, and ships inside the app. The speaker
button at the top of her chat mutes her. With the optional speech engine on (section 8b), she can say anything, in the
same voice, still offline.

![The slim menu](../ui/help/img/slim.webp)

## 5. Search, filters and pages

> **In short:** Ctrl K searches everything; Rules and Releases have their own filters; long lists come a page at a time.

- **Search everything:** press **Ctrl K** anywhere and type. It finds sections, rules (id, title or wording) and kit
  releases (version or summary). Arrow keys move, Enter opens, Esc closes.
- **Filters:** Rules and Releases have their own search box and filter buttons. Each button shows how many match; pick
  several; **Clear search and filters** starts again.
- **Pages:** long lists show one page at a time, with page buttons and 10, 20 or 50 a page. A new search or filter
  goes back to page 1.

![Search with Ctrl K](../ui/help/img/find.webp)

## 6. The sections

### Home

> **In short:** Mission Control shows every change in flight, Right now gives six numbers, and What needs you lists what to do next, each with a button.

Home reads top to bottom: Mission Control, Right now, then What needs you beside Updates.

**Mission Control** is the overview of your line, with the full detail a click away (**Full line in the Admin Console**
until the app's own line screen is built). Each change in flight (every change after the newest one that went live, up
to six) gets its own lane and its own ship, launched from a pad on the left; a change keeps the same ship all the way.
The lanes run over a space scene past a gate for every step of the line, Ask, Contract, Build, Precheck, Gate, Merge,
Deploy and Smoke, with a light blue line between sections, and each ship sits at the furthest step the run log knows
for its change (the log starts at Precheck, so Ask, Contract and Build are drawn quieter); a red lane means a check failed on it. The lanes meet at the space station, your main build, named after
your project (its package.json name, or its folder) with the commit of the newest deploy your host reported. Point at a
ship for its change and where it is. With nothing in flight, one ship waits on its pad. With reduced motion nothing
moves.

**Deep Space and Publish to public.** A Mission whose GitHub repository name ends in `_private` also shows Deep Space
past the station: the public repository (the same name without `_private`) as a ringed planet with its last public
version. The **Publish to public** card under Mission Control walks you through it. Once, you make the public
repository on GitHub, empty and public (the card's link opens GitHub's form filled in), and let your GitHub token write
to it. Each time, **Run the checks** shows Passed or Held for: private repository, public repository, proven in private
(clean main, the same as main on GitHub), full local check (green receipt), open source licence (Apache 2.0, MIT, BSD,
GPL, LGPL, AGPL, MPL 2.0, ISC or Unlicense, so the public release is truly open source) and a secrets scan of every file.
When all pass, a 2FA Auth Code publishes: the app checks again, backs up, pushes one commit holding that release (the
private history never leaves) and makes the next major release, v1.0.0, then v2.0.0 and so on. Every push through the
app also scans the lines it would send for anything key shaped, and holds the push if it finds one.

**Signing key for public releases.** A desktop app released from the public repository needs a signing key. On the
Publish card, open **Signing key for public releases** (offered only for a Mission headed for a public repository).
Two things first, on GitHub, each linked on the card at that step: the public repository exists, and your GitHub token
may manage its secrets (**Open token settings**, edit the token, add the public repository under Repository access,
Repository permissions, Secrets: Read and write, save). Then a password of 12 or more characters, twice, and your 2FA
Auth Code: **Make the key and add it to GitHub**. The app makes the key the same way as Tauri's own signer (minisign
0.10.0, the version tauri-cli 2.13 locks), seals it to the repository's secrets key and adds `TAURI_SIGNING_PRIVATE_KEY`
and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (or names you pick), and keeps a copy of both in the vault. It also makes a
post-quantum key (ML-DSA-65, FIPS 204), proves it signs and checks before sending it, adds it as
`RELEASE_PQ_SIGNING_KEY` with a vault copy, and writes its public half to `keys/release-mldsa65.pub.pem`: commit that
file, and each release carries a second signature (`.mldsa`), checked against it before anything is published. The private key is
never on the clipboard or the screen, and a secret already there is never replaced. A Mission whose key was made
before the post-quantum one existed shows **Add the post-quantum key to GitHub** (no password needed): it adds only
that key and leaves the working one alone. The keys go to the vault and the Mission first, then to GitHub, so if
GitHub stops halfway, pressing the button again sends the same keys. Then: **Copy the public key** for
your app's `tauri.conf.json` (`plugins.updater.pubkey`; the Mission keeps it in `.harness/signing-key.pub`), and make a
backup on Data.

**Right now** has six tiles, all counted from the run log: active runs (running now), changes being fixed (a check
failed on them), items that need action (the run log's own alerts), changes in flight (not live yet), the last change
that went live, and the share of this week's runs that passed. Home reads them again every minute while it shows.

**What needs you**, with the helper drone, lists what needs you now and what will soon: setup steps still to do,
updates ready to install, a vault still to make, the run log's alerts (a failed gate on the default branch, a change not
live 30 minutes after its gate passed, a run that never said how it ended, a flaky check, a change that passed our
checks and then failed the gate), a failed self check or a key found in run files, serious advisories in the open
source, an agent paused after three refusals, flow faults that are open or came back, and a workspace drive under 10%
free. Each says what to do, and its button names where it goes.

**Updates** holds real updates only: what is ready to install (section 9), what is installed here (the app and its
build, the kit, Amazing3D and the rules package, with the version a roll back would return to), and what went live on
your line lately.

### Setup

> **In short:** The app does most setup for you: type your 2FA Auth Code, press Set up my project, and it lists each step's outcome.

The kit's setup steps, each **todo**, **done** or **later** (waits for an earlier step), with a progress bar. Steps to
do come first and the done ones fold into one line. One **next action** button under the bar names what moves setup on
(make or unlock the key vault, go to Set up my project, or show how to do a step by hand); after the vault opens you come back
to setup with your answers kept. The answers are filled in for you (the mission's name, main, GitHub's machines, the
proof on), so a fresh install asks only for the 2FA Auth Code. A workspace inside OneDrive gets a warning and a
**Choose another folder** button (OneDrive syncs git's files as they change, which can cause sync conflicts). **Let the
app do it** asks for a project name, the main branch, an optional production marker (a variable set only on your live
server, so the checks refuse to run there) and where the checks run, then a 2FA Auth Code. It needs
the key vault open. With no mission picked, it first makes one named after the project (its own folder inside
projects, so the projects folder itself never becomes a repository). It makes that folder a new git repository, installs
the kit, names the project, switches on the Admin's tiles, records where checks run and runs the kit's selftest. Each
step has **Do it for me** or **Show me how**. The owner, AI roles and GitHub settings are still done by hand in this
preview.

Once every step has been done, setup stays done for that Mission: the setup screen and the setup wizard no longer
open by themselves when you come back, even if a step later needs attention. A new Mission still gets its own setup.
A newer kit than the one in your project
is shown as an update, not as setup left to do: its step gets an **Update the kit** button, which takes you to the
answers and your 2FA Auth Code, and the studio stays open meanwhile. **Press Check again when you have done it** moves
the list on after a step you did by hand.

**How will you run it locally?** Under the steps, pick the web server for trying your project on this computer and
a port (1024 to 65535; 8080 to start), then press **Save local server**. Everything is reachable from this computer only
(127.0.0.1), and the app never changes a web server you already have:

- **Node.js (recommended):** the app writes `serve.mjs` into your project, a small static server for your built site
  (the first of `dist`, `build`, `public`, `out` or `www` with an `index.html`, else the project folder). It answers
  only GET and HEAD, lists no folders and never serves hidden files (`.git`, `.env`) or `node_modules`. It adds an
  npm script, so you start it with `npm run serve` (Node must be installed for your terminal; the app's own Node is
  only for the app).
- **Your framework's dev server:** for Vite, Next.js, Astro or Angular (found in `package.json`), an npm script that
  starts it on 127.0.0.1 at your port, with live reload.
- **Apache** or **nginx:** a ready config file in `.harness-local/` that listens on 127.0.0.1 at your port and
  serves your built site. The file's first lines say the one line to add to `httpd.conf` (Apache) or inside `http { }`
  in `nginx.conf`; you add it and restart the server yourself.

If your `package.json` already has its own `serve` script, the app uses `serve:local` and leaves yours alone; if your
project already has its own `serve.mjs`, the app keeps it as it is and only remembers how to start it. The choice is kept in `.harness-local/local.json`.

![Setup](../ui/help/img/setup.webp)

### Failed run

Opened from **What needs you** on Home (**Inspect the failed run**): the newest failed run in the run log, with its
change, branch, commit, pull request and machine; each failed check with the last lines it printed (the run log keeps
them 30 days); and the rules those lines name, each a button that opens it in **Rules**. Anything shaped like a key
(GitHub, AWS, Google, Slack, OpenAI-style and Resend keys, private key blocks) is hidden by the engine before the window
sees it. **Back** returns to the screen and scroll place you came from. The whole run is in the Admin Console.

### Mission Briefing

For a desktop download, choose a signing guide when launching a Mission. Reopen Sign a Windows or Mac download in Missions at any time. Prototypes use GitLite until converted. Windows needs a verified Microsoft Public Trust profile and a trusted timestamp. A Mac release needs a Developer ID Application certificate and Apple notarization. Keep credentials in protected release environments, never in chat or project files. The guide cannot approve a release. Run a signing rehearsal and test the downloaded package before publishing.

For a Mac Mission, choose Copy Mac import script in step four. Your developer can add it to a protected GitHub signing job on a hosted Mac. The job checks the certificate file with OpenSSL before using the Apple keychain. If verification fails, check the file and its export password together. Keep your Apple account password unchanged. If the file passes but the keychain refuses it, the script tries a temporary compatible copy. Check the final job result before retrying. A successful import still needs signing, notarization and installation tests.

![Mission Briefing: every release as a crew briefing](../ui/help/img/briefing.webp)

Every release of the app comes with a briefing (docs/briefings/ in the repository), shown here newest first and on the
release's GitHub page. Each has a codename and six parts: **Mission summary**, **New systems online**, **Systems
changed** (what works differently from earlier releases), **Flight checks** (how it was validated), **Quality control
sign-off** (in plain business terms, including what is still unproven) and **Known hazards**. The release build refuses
to publish without a briefing that follows the newest release (docs/CODE-STANDARD.md section 10).

### Gate health

How your checks are doing, from your project's own run book: runs passed in the last 7 days, the gate's pass rate and
first-try pass rate over 30 days, the median gate time, reds your prechecks caught before the gate, and flaky checks
(passed and failed on the same code). Charts of runs passed and failed per day and gate time per day (14 days), and the
slowest checks. Below them is the **Flow log** (kit rule P-42): every flaky check, every check your precheck let
through, a red main branch, a run that went quiet and a machine fault, each with what the harness did about it and
whether it held (the failure share before and since). The harness corrects its own flow only by making checks
stricter: a check your precheck let through runs in every precheck for 14 days, and a flaky check is cleared only after
10 clean passes on 3 different versions of the code, then reopened if it flips again. It never skips, switches off or
loosens a check by itself: that is always your call. Until your harness has reported a run, it says so and shows no
made-up numbers.

![Gate health (sample data)](../ui/help/img/gate.webp)

### Runs, The line, Suites and Speed

Check the Mission under the page title first. The card and Contracts show its GitHub origin, selected repository,
hosting plan and recorded website. A plan does not confirm a deployment. Expand **Activity** for recent GitHub
workflows, repository events and recorded local actions. Private repositories need an unlocked vault and read access.

**Execution share** measures the matching run records, up to 400. A GitHub workflow can run on this PC or a team
station. A local precheck is separate from a self-hosted runner. Unidentified machines stay separate. **Active runs**
counts current reports marked running for up to three hours. Home and Runs check again each minute while visible.
A ship can be working, validating, completed, waiting or failed. Done means the live result was reported.

**Runner Directory** lists eligible dedicated stations. A station owner can use a Local only Runner Pack.
In web Admin, an authorized manager can choose Enterprise wide with two-factor verification. This shares the station
with assigned members of the same Mission and private repository. A standard PC runner stays local.
Refresh the directory, choose a running station and confirm the local workflow edit with your authenticator.
Review and commit it. Check the next run to see where the job actually ran. Restore kit routing to undo the selection.

![Runs (sample data)](../ui/help/img/runs.webp)

![The line (sample data)](../ui/help/img/line.webp)

> **In short:** the kit Console's screens, in the app: every run, each change's stations, every check's record, and the line's pace.

Each of these screens opens with a row of chart panels under its number tiles: columns per day or per station (with
a **3D** / **Flat** switch), rings with the total in the middle, and bars for the slowest or busiest. Colours keep one
meaning everywhere: teal passed, pink failed, lavender kept or waiting, amber other; every panel has a legend, its
totals are written on the marks, and hovering a mark gives its numbers.

Read from the mission's own run book (`.harness-console/console.json`) and this computer's run log
(`.harness/runs.jsonl`), counted by the kit's own code so the app and the Admin always agree. Each screen opens with an
In short line and number tiles, then a filter row and a list 20 to a page; press a row for its drawer of details.

- **Runs:** every precheck and gate run, filtered by kind, result and where it ran, and searched by branch, title, pull
  request, commit or check. The drawer lists every check the run ran, failed ones first, with the last lines each
  failed check printed.
- **The line:** each change and the stations it reached (our checks, the pull request gate, the default branch, live),
  with what needs you on top, such as a change that passed its gate and is not live.
- **Suites:** every check of the last 30 days with its usual and slowest time, runs and failures. **Flaky** ones failed
  and passed on the same code; **let through** ones passed here and failed at the gate.
- **Speed:** a bar per run against its allowance (its checks' usual time x 150% + 10 minutes unless the project sets
  its own), this week's double green against its target (98%), and each miss with what it was.

### Team board, Channels and Reactor

![Team board (sample data)](../ui/help/img/team.webp)

![Reactor (sample data)](../ui/help/img/reactor.webp)

> **In short:** what is between you and your agents, your requirements channels, and the reactor's decision tables, read only.

**Team board** lists every item between you and your AI agents, open ones first, marked when one waits for your
go-ahead, with its history. **Channels** lists your requirements channels: your words, the contract the AI drafted,
its status and its pull requests. **Reactor** lists every row of the mission's decision tables (`harness/reactor.json`),
what each asks (Step, Ask, Read or Refuse), the rule it carries out, its driving statements and any shape problem. The
tables start by themselves: when a mission has the harness but no `harness/reactor.json`, Set up my project (or opening this
screen) copies the kit's seed there, and the screen says so. Channels and Reactor never change a record: answer,
approve or drop a channel in the Admin, signed in as the owner. The Team board is answered right here (next section).

### Talking with your agents: Ask an agent and the Team board

> **In short:** press **Ask an agent** at the top of any screen to message an agent; answer agents on the Team board.
> Words need no code; a decision, a go-ahead or a queue move needs your 2FA Auth Code.

1. **Ask an agent** (top bar, every screen): pick who it goes to (Claude Code, Codex, Antigravity CLI, LM Studio, or an
   agent already on the board), the kind of message, how urgent, a title and your words.
   Chips show what you are looking at (Mission, screen, open item): names and ids only; press one to take it off.
   **Send it**. The key vault must be open: the app signs in to your Admin as the owner it keeps there.
2. **The agent** reads it with its `check_messages` tool, answers with `reply_message` and can write to you with
   `message_owner`. Say "check your DreamSuite messages". The first time, the app makes that agent its own Admin key
   and keeps it in the vault; the agent never sees it.
3. **Answer** on the **Team board**: press an item, write in the answer box, pick a status and press **Send the
   answer**. A **decision**: pick an option, type your 2FA Auth Code, **Decide**. An item one agent sends to another
   waits for your **Go ahead** or **Not now** (with a code). Work items move up or down the queue (with a code).

Agents can only read items sent to them, answer with words and a status, or post to you; never decide, approve, move
the queue or message another agent without you. An agent's name comes from the agent program, so it is a label, not a
proof. Every agent board request is in Security, Agent keys.

### The crew: an agent for each job

> **In short:** Open Crew to review or change automatic assignments. Open a Team board item and ask the Captain to plan it.

1. **Choose once.** Resume Mission shows the current revision and the next action. It remembers a short
   commit ID, approval and step count locally. Choose **Why this AI?** for the reason behind a pick.
   In Keys and vault, expand **Fix connection** for help with idle or unavailable clients. A pinned AI comes first, then the Mission default. Without either, Crew checks available
   connected workers. It favors active clients and local Qwen models for coordination and Help. A missing
   writer stays unassigned. A change of worker stops the job for review before it starts. Choose an AI and press **Pin AI** to keep that
   choice when the default changes. **Use default** removes the pin. New choices stay on this PC.
2. **Pick a specialist.** Tap a robot for a tip. The crew shares the helper robot sound and volume settings.
   Orion the Captain plans, Pip coordinates, Iris designs interfaces, Chroma directs
   art and Lyric plans sound. Bolt builds, Scout tests, Aegis reviews and Echo drafts Help.
   Sentinel reviews safeguards and compliance evidence. Lumen checks Section 508 accessibility.
   Pulse checks memory and CPU measurements. Ledger reconciles writes, retries, receipts and screens.
   Pick an AI separately for each. They cannot approve work or certify compliance.
   Chroma needs a separate production order for Amazing3D. No publishing or spending is included.
3. **Run a job.** Start the item title with /plan, /status, /interface, /art, /sound, /build, /test,
   /review, /security, /accessibility, /performance, /integrity or /teach to suggest a role. Confirm the AI and role, enter your fresh code and press Run.
   One job at a time works on the item's own branch in a clean Mission. Review needs an existing branch.
   For a recurring problem, propose a short lesson in Admin under Missions and RHE.
   Choose Mission for local guidance or Common Core for the organization.
   Use CREW-ALL-FOCUS for everyone or CREW-ACCESSIBILITY-FOCUS for Lumen. Use CREW-PERFORMANCE-PEAK for Pulse or CREW-INTEGRITY-RETRY for Ledger.
   Include a failing example, a regression check and the verified result.
   Keep private details out. The approved text can go to the selected AI provider.
   Shared lessons require separate EA and Security sign-offs before distribution.
   A fresh sync brings up to four recent matching lessons into a job.
   This changes the examples a robot sees. It does not retrain the model.
4. **Follow the handoff.** Read the result and next action on that same item. The next specialist gets
   recent replies. You approve each job. Interface, Build and Test can edit and run the harness. Other
   roles advise only. The Crew tab shows time limits and Stop. Local model replies may take time to stop.
5. **See what it cost.** **This Mission's crew spend** on the Crew tab adds up every job: how many, the agent time,
   the tokens and the estimated cost, and the same per agent. Tokens and cost come from what the agent prints:
   Claude Code reports both (its cost is its own estimate, not your bill); an agent that prints neither counts time
   only. Each job in Last jobs shows its own tokens.

**Local advice.** Start LM Studio with a model loaded or run Ollama locally. In Keys and vault, find Ollama and press Choose model in Crew.
Crew checks this computer for supported models. If Ollama was stopped, start it and press Check Ollama.
Under Local models and
downloads, pick Qwen3.5 2B for routine coordination or 4B for longer briefs. Install or update with a
fresh code. Downloads need several GB. Ollama receives the board brief and a diff excerpt for Review.
LM Studio gets the task and branch diff. Only run trusted local servers. Pin a coding agent for edits.

Use **Advanced · Code mode** below the screen title. **View source file** opens a read-only snapshot of a
local source file you select. Close it to clear the text. Reopen the file after changes. This is not a live debugger.
On Missions, Code mode opens the conversation tools. The same switch on the Crew tab shows the exact command each pick runs and each job's raw output; off, it is
plain words. Each agent runs with its tightest documented settings, nothing from the board reaches a command line,
and a Mission with a `.mcp.json` or hooks in `.claude/settings.json` is refused until you remove them.

### Amazing3D

> **In short:** every 3D rule the kit carries, searchable by kind of model, area and words, with the build checklist.

The rules come from the public Amazing3D release the app pins and checks file by file. Pick the kind of model you
build, search a word such as face or hands, and press a rule to see what holds it (a check or a step). The build
checklist above the list is the order to build in. It shows even before a mission is boarded.

### VR test yard

> **In short:** every VR check the kit plays on its stand-in Meta Quest 3 and Apple Vision Pro, and your VR runs.

The kit's VR runner plays each VR page in a browser with no headset: entering VR, both eyes every frame, head tracking,
controllers, hands and pinches, moving the scene and menus, passthrough and sound. The list shows every check with its
area, whether it must pass or only warns, the headsets it is played on and the rule it comes from; filter by area,
level or headset, or search a word such as pinch. You set nothing up by hand: when a page of the mission enters VR
(it calls WebXR's `requestSession` for immersive VR or AR, or uses three.js's VR button), Set up my project and this screen
write `harness.vr.json` (only if there is none), add the `check:vr` script and put it in the suites. A page whose Enter
VR button has no name shows in yellow: give that button an id with `vr` in it. With VR turned off this screen is
hidden and nothing is wired. Once it runs,
your VR pages and VR runs show there too, a failed one open with its last lines. What it cannot prove: how it looks in
the lenses, how fast the headset draws it, and comfort. A release still gets a try on the real headset.

![VR test yard with a failed Vision Pro pinch run](../ui/help/img/vr-yard.webp)

### Kit releases

Every Harness Kit release, read from the kit's own change log after the kit passes its check: summary tiles, releases
per week, and the list. Search reads every word; **Kind**, **Upgrade** and **When** narrow it. Each release says
whether it is the kit in this app, its kind, its number of changes, whether an upgrade needs steps by hand and whether
those say how to roll back.

![Releases](../ui/help/img/rel.webp)

### Rules

Every rule in your harness, by area (working with AI agents, the pipeline, writing checks, security, docs, where work
runs). Search reads every word and marks what it found; area buttons narrow the list; open a rule to read all of it.
Under the list is the "Before you call it done" checklist.

**This Mission's words** (above the list) is the Mission's glossary, its `GLOSSARY.md`: one shared dictionary for you,
your agents and Samantha (the practice of Matt Pocock's grill-with-docs skill). Agents read it before they start and
add a word the moment its meaning is settled with you; press **Add a word**, or a word to change or remove it. Ask
Samantha "what does Deep Space mean?" and she answers from the Mission's words first, then DreamSuite's own glossary
in Help.

![Rules, searching for "secret"](../ui/help/img/rules-search.webp)

#### Rules studio

> **In short:** open a rule and pick **Feedback for my AI** or **Propose a change**. Your AI makes every rule change as
> a reviewed pull request, and a loosen waits for your approval.

The kit is checked file for file, so the app never edits a rule itself. The studio at the top of the Rules screen keeps
rule notes in the mission on board: `.dreamsuite/rule-notes.json` (the record, every change a history line) and
`.dreamsuite/RULE-NOTES.md` (the same in plain words, for your AI; tell it to read that file). Each save needs your
2FA Auth Code.

- **Feedback:** what your AI should do differently about a rule. Close it once your AI keeps it.
- **Change:** tightens, rewords or loosens the rule, why, and the whole new wording. Your AI makes it as a pull request
  through the mission's checks; press **Mark applied** once it lands.
- **Loosen:** saved as **Needs you**. Your AI is told never to start one before it shows **Approved**. Press **Approve
  the loosen** with your words and code, or **Drop** it. Reopening a loosen puts it back to Needs you.
- **A new rule:** pick **A new rule** in the Rule list and write it as a change that tightens.

![Rules studio with a loosen waiting on the owner](../ui/help/img/rules-studio.webp)

#### Mission rules

> **In short:** core rules come down from RHE and are the same in every Mission. Mission rules are yours, for one
> Mission only. Both show in one list, tagged **Core (RHE)** or **This Mission**.

A Mission's own rules live in its `PROJECT-LESSONS.md`, under `## Rules`, one line a rule (`- **DS-1** Title words.`).
Your agents read that file with the core rules. The app keeps the rest of the file word for word when it saves.

- **Add:** board the Mission, open Rules, press **Add a Mission rule**: an id (letters, a dash and a number), a title
  and the words. **Before** and **After** show the saved line.
- **Change or remove:** open the rule, press **Edit or remove**.
- **Changes a core rule:** pick the core rule it changes. Saving, changing or removing such a rule needs a fresh
  2FA Auth Code, and the list marks it **Changes core rule** with the id. The core rule itself never changes; to change
  it for every Mission, use **Propose a change** in the Rules studio.
- **Holds pushes:** **Hold a push when** gives a rule a check: a changed file matching a pattern (`config/payments/**`)
  or an added line matching a pattern (`console\.log`, optionally only in files such as `src/**`). The app writes it as
  a row of the Mission's Reactor (`harness/reactor.json`, table `before-push`, row `mission-<id>`), and every push
  through the app runs the Reactor first: a match holds the push with the rule's words. Adding a check needs no code;
  changing or dropping one loosens the rule, so it needs a 2FA Auth Code. The Reactor's own rows stay advisory.

### This machine

What your computer is doing, read every 2 seconds while the section is open: CPU, memory, disk, network, programs and
the workspace drive. Pink is the harness (this app and every program it started), lavender is the rest. Network has no
per-program counter, so it shows the whole machine. Nothing here leaves your computer.

**Team overview.** Open Admin Home for decision counts, device risks, people, devices, Missions and
active sprints. Select a count and enter a fresh authenticator code for five minutes of protected
details. Combine a subject, person, Mission and search word. Select Clear filters to zoom out.
Use Hide details when finished. Only totals are available in the overview download.
A sprint counts for a person when it contains an assigned story. A completed item is an outcome,
not a measure of individual effort. A missing reading is unknown.

**Adjust one PC.** In Security open Memory limits for this PC. Use increasing whole percentages.
Enter a fresh code to apply locally or request a change through the paired Admin. In Admin Home choose
Devices and Memory limits. A solo owner can apply the change. In a team another authorized manager
must review the request with a fresh code. Until confirmation, check the last reported values.
The policy covers all Missions on that PC. Paired devices keep the guard on.

**Memory Guard** is under the gauges: memory for the last 2 hours with its lines (80, 85, 90 and 95%), what it did
and the DreamSuite jobs it watches. By default at 85% it clears the PC runner's Linux file cache; at 90% it pauses one of those
jobs and holds new ones; at 95% it ends one; under 80% they carry on. It never touches your other programs, and a
paused job's time limit stands still. An unpaired owner can turn it off in Security with a 2FA Auth Code. The web Admin
has its own, shown as Server health on Home for the Owner and Admins.

Open **What is using memory?** to compare local groups every 30 seconds. WSL includes Linux file cache.
A large group can be healthy. The growth flag means at least 256 MiB gained over five minutes with increases
on eight of ten readings. Compare with running work and check again after it finishes. Shared pages can count
more than once. The group list stays on your PC. Save your work before closing another program.
Avoid restarting WSL during a build. The guard never restarts another distribution.

Every release requires storage recovery, screen refresh and memory checks. In Rules, look for B-1 through B-4.
If a save is interrupted, check the current Mission and reopen the item before retrying. Confirm the receiving
device has the change before handing it off. For a Rust build, Clippy checks code quality with the tested compiler.

![This machine](../ui/help/img/pc.webp)

### Play tester

Opening a game alone does not generate a gameplay report. Device review shows layout checks. In Play tester,
choose **Copy test command** and run it in the trusted Mission folder. For a game-specific script use
`npm run playtest:game`. Select **Refresh reports**. Read Problems even if exploration finished successfully.

Your game played on this computer by the kit's play tester: it opens your pages in a real browser at phone and
computer sizes, presses every control it can reach, picks every move here with no AI and no key, and keeps what went
wrong and your game's own numbers (coins, health, a score: whatever your project's play script reads). A project with
pages gets it from **Let the app do it**; run it in the project with `npm run playtest` (Playwright's Chromium once).
Runs show here while they play.

The list shows every run, newest first, 12 at a time, with **Game** and **Result** filters; a green dot is a run
playing now, and its screen is read again every 2 seconds. Pick a run for its counts, its numbers over time, what it
found, every move it made and the screens it found. **3D view** shows each number as a glowing wall in its own lane
(drag to turn it, scroll to zoom; each lane is scaled to its own range, to show its shape); **Flat view** gives one
small chart per number with exact values. The app only reads the play tester's reports; it starts no run itself.

### Logic map

Pick a planet to inspect its state, timing, last result, branch, revision and dependencies. The orbital station
marks the selected suite. Moving ships indicate active checks. A docked ship has no current work in flight.
Choose **Open Runs** to investigate a failure. The table offers keyboard access to the same suites.

> **In short:** Your checks as a live map: each suite a node, coloured by its state, linked to the suites it feeds.

Your project's checks as a map, live. Each suite (a check, such as `check:auth`) is a node, coloured and named by its
state: running, waiting, passed, failed, kept (every file it read is unchanged since it passed, so it did not need to
run) or skipped; grey ones were not picked for this run and show their last result. Links show how suites tie
together: an arrow means one suite feeds on another (they run together, never one alone); a dashed line means two
suites read many of the same files, so a change to those files reaches both. The map comes from the run your project's
precheck (`npm run harness:check`) is doing now, or did last, on this computer, and from its record of the files each
suite read; it never shows a file name.

While a run is going, a green dot shows by the title and the map is read again every 2 seconds. **Space view** draws
the run as a solar system: the run is the star in the middle, each suite a planet whose glow and ring wear its state's
colour (the legend, the table and the details still name every state), each feed a lit space lane with ships flying
towards the suite that feeds on the other, and shared files faint lanes with slow freighters, among comets, an asteroid
belt and a nebula. Drag to turn it, scroll to zoom, click a planet to fly to it and see its details (its state, why it
runs, its seconds, its last result and what it is tied to; click a name there to jump to it); double click or press
Escape to fly back out. **Full screen** fills the screen, or a headset's virtual screen through Windows Mixed Reality
Link. **Enter VR** shows only when this window can reach a headset through WebXR: the system floats in front of you;
point and pull the trigger to pick a planet, squeeze and sweep to turn it. **Passthrough** shows only when the headset
offers it: the same system with your room around it, so your desk stays in sight. In both, the keyboard and mouse on
your desk work: arrows or A and D turn, W and S or + and - grow and shrink, Tab picks the next planet, Enter flies to it,
Escape lets go; hold the mouse button and move to turn, scroll to resize, click to pick the planet ahead of you. With
reduced motion nothing flies or spins.

**Samantha in the headset.** She stands to the right of the system. She waves, greets you with a quick catch-up on your
project in her recorded voice, and her lips follow it. Point at her and pull the trigger, or press H on your keyboard,
and she blows a kiss or waves and says a line. Her voice button on her stage mutes her here too. With reduced motion she
stands still and only her lips move. She is loaded only when you enter VR, and goes when you leave it; on normal screens
she stays as her art.

**Flat view** draws the same map on a page.

![The Logic map's space view](../ui/help/img/space-view.webp) **Show** narrows it to this run's suites, or to the failed ones with their links; untick **Shared files
links** to see only the arrows. The table lists every suite, failed and running first, 15 at a time.

### Pop-out windows

Every section can leave the studio for a window of its own (23 of them), except Keys and vault, Setup, Settings and
the Admin, which hold the vault, the setup code and the lock's settings and so stay in the one main window, never on a
second screen or a headset's screen. Put Home on one monitor, the Logic map on another and Runs on a third. Press **Pop out** at the top right of the section's banner. The window shows that section
alone; drag it to any screen, or pick a **Screen** in its bar and press **Fill that screen**. Each section opens in one
window at most (pressing Pop out again brings it forward), and the app remembers where each window was, so it opens
there next time if that screen is still connected. A Meta Quest 3 connected through Windows Mixed Reality Link gives
Windows extra screens, and the same windows go onto those.

### VR mode

For a Meta Quest 3 showing this computer through Windows Mixed Reality Link (Windows 11 22H2 or newer; the
Mixed Reality Link app from the Microsoft Store on the PC). Windows treats the headset's virtual screens as real
screens, so every window of the app can go there. Turn on **VR mode** in Settings, under 3D and VR:

- Your keyboard and mouse work on the headset's screens as on any monitor.
- Text and buttons get bigger, for reading in the headset and aiming with the controller's pointer.
- The 3D views come on (the 3D switch can still turn them off). Drag a 3D chart to spin it.
- **Spread to screens** opens Gate health, the Logic map and the Play tester and sends each to a screen of its own,
  the screens the main window is not on first. Move any of them after with its **Screen** list or by dragging.

Popped windows take the VR look too. The app does not yet notice a headset by itself; that comes once it is checked on
a real Quest 3 (section 14). VR mode and the VR test yard show only once VR is on (first start, or **Add VR**).

Popped windows only show things. A button that changes something (approve, agree, run a scan, make a backup) answers
"This window only shows" there: press **Open in main window** in the window's bar and the main window comes forward on
the same section. When the studio locks,
every popped window hides and comes back when you open the lock. Closing the main window closes them all. Working in a
popped window counts as being at the computer for the idle lock.

### Device review

How every page of your project looks on a phone in portrait and landscape, a tablet, a foldable and a desktop. When a
project has pages (an `index.html` at the top of the project or in its `public/`, `static/`, `www/`, `dist/`, `build/`, `site/`, `web/`, `src/` or `app/` folder), **Let the
app do it** adds the kit's device size walk to it, so the review runs at your prechecks and before a merge with every
other check; you do not switch it on. The walk needs Playwright and Chromium in the project once
(`npm i -D playwright && npx playwright install chromium`, the setup step says so). Run it yourself with
`npm run check:devices`.

The section reads the walk's last report from the project: how many problems of each level (P1 breaks the page, P2
hurts use, P3 is polish), each page and screen with its findings and its picture. **Kind** (of device) and **Screen** narrow
the list, **Only with findings** hides clean screens, and the list shows 12 at a time. When VR is switched on in the
project, the kit's Quest 3 and Vision Pro stand-in pictures show underneath. The app only reads the report and the
pictures; it runs nothing here. The same page is in the Admin as **Device review**.

### Admin

![Admin](../ui/help/img/admin.webp)

Your project's ActionHub: the kit's own Admin, opened in a window of its own. It holds the Console (the four lights,
the runs, the runner keys), the Team board between you and your AI agents, Security, Server health, Page errors,
Accounts, Invite codes, the Contact, Help desk and Feedback inboxes, AI roles, the Reactor and Amazing3D.

1. Open the key vault and choose **Open the Admin**. DreamSuite signs in with the Mission owner it created.
2. If the owner was created by hand, use that local owner account. Your web account is separate.
3. **Stop local Admin** stops the local server. Closing DreamSuite stops it too.
4. Use **Web Admin** for remote work. Setup stays folded once linked. A dropped link retries while the vault is open.
5. **Disconnect this PC** removes the link after two-factor verification. To reconnect, use a fresh pairing code
   from Devices and a new authenticator code. Never paste passwords or codes into an AI session.

It runs only when your project's copy of the kit matches the kit this app carries, file for file, listens on this
computer only, and its window cannot call the app or go to any other address. If your project has another kit
version, the page says so: upgrade the project's kit first.

#### Your Admin on the web (optional)

Your Admin runs on this PC, and that is all you need. To open it from your phone when you are away, the Admin screen's
card **Your Admin on the web** puts DreamSuite on the web in five steps, each with a button. You need a Render account
and a domain name of your own.

1. **Pick its address**, such as `https://admin.yourdomain.com`. The card makes the two values you need, each with
   **Copy address** puts the Admin URL on your clipboard. For a new Render deployment, paste that address into
   the value box for DREAMSUITE_ORIGIN. For an existing server use **Already deployed? Check address** instead.
   After pairing, **Verify connection** checks the server and shows the last successful PC sync. Confirm the
   expected Mission and run in Admin too. A server can respond even when a particular report is missing.
2. **Start it on Render**: **Open Render's Deploy page**, paste DREAMSUITE_ORIGIN when asked, Deploy Blueprint
   (10 to 20 minutes the first time). The blueprint uses Render's smallest paid plans and never updates by itself.
3. **Add the domain**: in Render, Settings, Custom Domains, Add Custom Domain, Save; at your domain company a CNAME
   with that name and, as Value, the service's `.onrender.com` address; then Verify in Render.
4. **Check it**: **Check my web Admin** shows three lights: the name is found, HTTPS works, DreamSuite's health
   check answers. Each red light says what to fix.
5. **Make the owner**: copy the setup code from the service's Logs in Render, open your address and follow the steps.

Home shows a quiet, optional reminder, **Optional: put your Admin on the web**, after setup; **Not now** hides it and
a passed check ends it. The web edition is early access: sign-in, People, invites and linked devices today; moving
this PC's Admin there comes in a next release. Help, **Put DreamSuite on the web**, has every step and Samantha reads
it as a lesson.

#### Several devices, one Admin

Link this PC, your laptop and your Tower to your web Admin. Each device dials out to the web, so nothing on the
internet reaches into your PCs; keys stay in each device's own vault; and from your phone you see every device and
approve jobs with that device's own 2FA Auth Code. Signed in as the owner, the web Admin opens on its **Devices** page.

**Add a device** (once per device, about a minute):
1. On the web Admin's **Devices** page, type your web 2FA Auth Code and press **Make a pairing code** (10 minutes, one
   use).
2. On the device, open DreamSuite, the **Admin** screen, card **Several devices, one Admin**.
3. Type the web Admin's address, a name for the device (such as Tower), the pairing code and this DreamSuite's own
   2FA Auth Code. Press **Link this device**.
4. It shows on the Devices page with a green light within a few seconds.

**Which code goes where.** Your authenticator app has one DreamSuite entry for the web Admin and one for each PC.
Making a pairing code and unlinking from the web take the web Admin's code. Linking on a PC, and approving a job for
that PC, take that PC's own code. The Devices page names the device in the code box.

**Jobs.** On a device's card pick a job (push this branch to GitHub, open a pull request, deploy to Render, Azure or
AWS, send a test email) and press **Ask**. It waits for you, up to 24 hours. Type that device's 2FA Auth Code and press **Approve**
while its light is green. The device checks the code against its own vault, runs the job with its own key and sends the
result back to the card.

**Off, rename, unlink, replace.** A device that is off shows a grey light, and its jobs wait. The link runs while
DreamSuite is open on that device and its vault is open; otherwise the card on the PC says **Paused**. Under each
device, **Rename or unlink**: unlink takes your web code, and the device is refused from its next call. On the PC,
**Unlink this device** takes its own code. To replace a device, unlink the old one and add the new one.

| You see | Do this |
|---|---|
| That pairing code was already used or has run out | Make a new code on the Devices page |
| That pairing was not signed by the device | Type the web Admin's address again, exactly as you open it |
| The device clock is more than two minutes off | Set the PC's clock to automatic |
| This device is not linked to this Admin | It was unlinked: link it again with a new code |
| Paused: open the app and the key vault | Open the app and its key vault on that device |
| ... is off or not linked right now | Wait for the green light, then approve |
| This device's vault did not take that 2FA Auth Code | Use that device's DreamSuite entry in your authenticator, not the web Admin's |

Help, **Several devices, one Admin**, has the same steps, and Samantha reads it as a lesson.

#### Solo developer: work away from your desk

In short: link your PC to your web Admin, leave the PC awake with DreamSuite and its vault open, lock it with Windows,
and approve jobs from your phone with that PC's code. Optional; your own server may cost money.

1. **Link this PC** once, as in **Several devices, one Admin** above.
2. **Keep it awake.** In Windows Settings, under Power, set the PC never to sleep while it is plugged in. A PC that
   sleeps shows a grey light after 45 seconds, and its jobs wait.
3. **Leave DreamSuite and its vault open.** Each sync uses the vault, so it stays open while the link runs. Closing
   the app or the vault pauses the link.
4. **Lock it with Windows** (Windows key + L), and keep the room locked: your keys are open in the vault.
   DreamSuite's own screen lock, if you set one, pauses the link 30 minutes after your last input on the PC.
5. **From your phone:** sign in to your web Admin, open **Your devices**, pick a job, press **Ask**, then type that
   PC's 2FA Auth Code and press **Approve** while its light is green. A job waits up to 24 hours. The result comes
   back to the card.
6. **Lost your phone?** Sign in to the web Admin with your passphrase and one recovery code to set up a new
   authenticator. For the PC's own vault, do the same on the PC when you are back; until then you cannot approve its
   jobs. Anyone holding your phone still needs your passphrase to sign in.

#### The Admin suite on the web

Your web Admin is the **Admin suite**: the meeting point between your devices and your deploys, from your phone or any
browser. It is not a runner and holds no keys; your PCs do the work. Architecture and every flow, with diagrams:
[ADMIN-SUITE.md](ADMIN-SUITE.md).

| Page | What you do there |
|---|---|
| Client Lobby | Start an idea in Guided or Full form, save a draft, review decisions and accept a Mission |
| Home | See your devices, the jobs waiting for you, versions and the latest results |
| Your devices | Add a device with a pairing code, ask a device for a job, approve it with that device's 2FA Auth Code, rename or unlink |
| Jobs and deploys | Read every job of the last 30 days on your devices |
| Missions | The projects you are on, with their people and devices; Owner and Admins make and archive them, a Mission lead manages who is on theirs |
| Who's on what | Every piece of work on a Mission by stage: Development (on a PC, in a branch), Pre-production (on the private GitHub main), Production (live); who owns it, what its PC reports, handoffs waiting |
| Reports | View assignments privately. Print only summary counts |
| Portfolio | Every Mission you see in plain words: health with its reason, sprint burndown, velocity, say/do, cycle time, bugs, UAT, Epic progress and the gate; each chart has a table view; filter by client; print or save as PDF |
| Clients | Once the Owner switches it on: who each Mission is for, a title and up to 20 fields you define, values sealed on the server and seen only by people who manage clients |
| Requirements | Once the Owner switches Agile project management on: each Mission's Inbox, ranked Backlog, sprint board with stand-ups, UAT with pass and fail marks, release with drafted notes, Parking lot and Out of scope; team roles (Product Owner, Scrum Master, Developer, Tester, Stakeholder); export CSV or JSON |
| Help desk | File a bug, an idea or a question on a Mission you are on, with screenshots; the team triages, answers in the ticket's conversation, confirms duplicates and turns a ticket into a story; switchable per Mission |
| Flight Deck | Your own page: Needs you now (handoffs, tickets waiting on your answer or assigned to you, stories to test, unread chat), your tickets, your work, the bell's notices and your Crew Honors |
| Crew Honors | Points and badges for tickets the team accepted, planned or shipped; a board on the Help desk; switchable per Mission |
| AI review | Your team's agent on a linked PC writes a brief (citing every ticket) or a draft idea for tickets that read alike; a person decides Plan it, Explore deeper or Park it; off until switched on per Mission |
| PC pop-up | A linked PC shows a toolbar bell and a pop-up with counts and titles of what waits on you, and Open in Admin |
| Chat | Talk with one person, a group you pick or everyone on a Mission; text only (no code, keys or personal data), every message deleted for good after 7 days; Report hides a message until the Owner or an Admin looks at it |
| Mission brief | Each Mission's full description, every version kept; agents read it as context and can only suggest changes a person accepts |
| People | Owner and Admins: invite someone for a role, change roles, remove someone or let them back in, the inventory (devices, Missions, last sign-in), the role switches, cancel open invites, and the audit log |
| Help | All of Help: the Admin suite's sections first, then this manual, the training course and the PC guides, with search, Ask Samantha, Play lesson, Show me and the architecture picture |
| Account | Everyone's own page: new recovery codes, a new passphrase, Sign out everywhere |

- **Samantha** is on every page: Ask Samantha answers from the Admin suite's help in her voice, and **Walk me through
  this page** rings each part of the page while she explains it. The robot adds tips and drops in when a device links
  or a job finishes.
- **Versions:** each device shows its DreamSuite version beside the web Admin's: up to date, behind or ahead. A device
  older than 1.1.0 gets no jobs until it is updated. Update the web Admin first (Render: Manual Deploy, then Deploy
  latest commit), then each PC with its Update button.
- **Roles:** Owner, Admin, Mission lead, Power user, Viewer and Client. You see only the pages your role allows. Account
  data (people, the inventory, roles, the audit log) stays with the Owner and Admins; no switch can open it to the other roles.
- **Protected information.** Never take a screenshot, record, copy or forward a protected view.
  Unauthorized disclosure violates the Rules of Behavior. Ask management before sharing information
  and report accidental disclosure right away. A report contains limited data, but even totals for
  a small team can identify someone. Share only with authorized people. Keep recovery keys offline.
- **Rules of Behavior:** everyone reads and accepts them before anything else, and again when the Owner changes them.
  The link is at the bottom of every page.
- **Lost your authenticator app?** On the sign-in page, use your passphrase and one recovery code to set up a new one.
- **Signed out after 30 quiet minutes,** with a warning and Stay signed in two minutes before. **Motion on/off** in the top bar stills the sky and the robot. Every page is tested against Section 508 (WCAG 2.0 AA).
- **Admin only or Full:** the site shows only the Admin suite unless the server's `DREAMSUITE_MODE` is set to `full`,
  an early test of the app's own screens on the web.

### Security

> **In short:** The app scans itself, its open source and your runs every 6 hours, restarts stopped services and installs only signed updates.

The app looks after itself and says what it did. Eight tabs:

- **Overview:** six totals from the last scan (self checks, open source advisories, critical or high, packages checked,
  run files read, keys found in runs), a chart of advisories at each scan by severity, and a chart of restarts and
  repairs over 14 days. Both charts have a 3D view. A red total is a button: press it (or **Show me the issue** beside
  **Needs you** at the top) to open the tab that shows the issue.
- **Services:** the Admin and Samantha's speech engine. One that stops by itself is started again after 1, 2, 4 ... up
  to 60 seconds. After 5 stops in 10 minutes the app stops trying and shows **Stopped: needs you**; starting it
  yourself clears the count.
- **Itself:** the built-in kit file for file against its manifest, an installed update against the owner's signature,
  the speech engine's files against their hashes, and the settings file. A failed check says why and **What to do**:
  the built-in kit means installing DreamSuite again from its newest release; an installed update means rolling back
  (listed below it) or installing it again; the speech engine has a **Reinstall the speech engine** button; damaged
  settings come back from their last good copy at the next scan (**Scan now**).
  After an app update brings a newer built-in kit, an installed Amazing3D update is rebuilt on it by itself (its
  signature and every file checked again first) and shows as a pass; if the built-in kit already carries an Amazing3D as
  new, the built-in one is used and that passes too.
- **Open source:** every open source package the app is built from (its Rust crates, the speech engine's packages,
  three.js), checked against OSV, the free open source vulnerability database at api.osv.dev. Only names and versions
  are sent. Search, switch between advisories and all packages, and page through. A fix comes as a new signed release.
- **Runs:** every file your harness writes in its projects' `.harness` folders, read for key shapes (GitHub, AWS,
  Google, Slack, private keys) and, while the vault is open, for any key you keep in it. A finding names the project,
  file and line, never the key. Rotate a found key at its service, then delete the file.
- **Agent keys:** the five things your agents may ask to do with your keys, the command that connects an agent, any
  agent paused after three refusals, the test email's addresses and the audit log of every request (section 7b).
- **Log:** everything the app restarted, repaired or scanned, newest first, filtered by part.
- **Post-quantum:** what in the app already uses post-quantum protection, and the **encryption level** of the Mission
  on board: **Post-quantum** (the default, TLS 1.3 with the hybrid key exchange X25519MLKEM768), **Modern** (TLS 1.3)
  or **Compatible** (TLS 1.2 or 1.3, strong ciphers only). Every level refuses unencrypted links, anything older than
  TLS 1.2, broken ciphers and hashes, and turned-off certificate checks. Pick a level and press **Apply this level**:
  a lower level says what it gives up and takes your 2FA Auth Code, and every change goes in the security record.
  Applying a level adds the check to the Mission's runs; **Scan this Mission** lists what to fix, what is allowed and why, and the platform's limits.
  **Check my server** says which TLS versions a server takes, whether it offers post-quantum key exchange and who
  issued its certificate (a company network that inspects traffic shows its own name there).

The app scans by itself two minutes after it starts and every 6 hours, and checks the kit and the settings again every
30 minutes: a kit update that fails its check is set aside for the built-in kit, and a damaged settings file comes back
from its backup. The key vault is never repaired by the app, only reported. **Scan now** runs a scan at once.

**Managed updates.** In Security turn on Patch itself and Require Admin approval for automatic app updates.
Open the vault and sync once. Leave DreamSuite running, then lock DreamSuite. In Admin open People and
expand Manage updates and required checks. Select the PC, confirm the exact Admin version and approve it
with a fresh authenticator code. Approval is valid for up to 24 hours. The locked PC can read only the
approved version. It checks again before installation. It restarts DreamSuite when idle. Sign in again
to confirm the new version in Admin. Offline, sleeping and shut-down PCs cannot install on demand.
If the session ends or a day passes, unlock and sync again. Manual updates remain available.

**Managed pushes.** Update a reference PC first. Choose Require current versions and all tests, select the
reference PC and confirm with a new code. Sync the target. Match the app to Admin and the kit, rules and
graphics versions to the reference. Commit the change, run the full precheck without reusing results and
retry the push. Use `npm run harness:check -- --all --no-keep`. The suite IDs must include compatibility, regression, functional, security and accessibility.
A failed, missing or cached result holds the push. Change the commit and you need new evidence.
The policy covers DreamSuite pushes. Protect the repository separately for other tools.

**Patch itself** (on to start with, on the Overview tab): every 30 minutes, and 3 minutes after the app starts, a signed
Amazing3D or rules update installs by itself unless you put it off with **Later**, and a signed update of the app
itself downloads and installs when the app is locked or at its next start, so it never closes under your hands. **Install
the app update now** does it at once. Every update must carry the owner's signature; anything else is refused and the
copy you had stays.

### Keys and vault

![Keys and vault](../ui/help/img/keys.webp)

Whether your key vault is made and open. See section 7.

### Settings

Open **Theme Builder** to personalize this device. Choose a starting point, change the background,
panels, accent and heading font or color, then check the live preview. If contrast is too low, darken
the surfaces or lighten the lettering. The panel check covers the selected colors only.

- Choose a crew role and enter a nickname or pick a PNG. Use a non-sensitive square picture you have
  permission to use, up to 2 MB and 2048 pixels on each side. DreamSuite stores a small cropped copy
  on this device. Role titles and AI assignments stay intact. Samantha, the ships and the story stay fixed.
- Under **Ask your Art Director**, try "deep ocean with gold accents". Use local suggestions or copy
  the style brief to your chosen AI. Paste its color response into the builder to preview it. Only the
  four supported color fields are accepted. Leave private information out of the brief.
- Choose **Apply theme** to keep it. Undo restores the last look during this session. Restore this character
  clears one role in the preview. Restore DreamSuite resets all personal appearance settings.

The screen lock (section 8), Samantha's speech engine, and **3D and VR**:

- **3D views on the charts** (on to start with): every chart opens in 3D. Gate health, Releases and This machine draw
  their bars as 3D columns in the flat chart's own colours (drag to turn, scroll to zoom); the Play tester shows its
  walls and the Logic map its cloud. Each chart has its own **3D** and **Flat** buttons, remembered on this computer,
  and the flat chart always has the exact numbers. Turning the switch off (or on) sets every chart at once. A computer
  with no 3D graphics (WebGL) keeps every chart flat and says why on the 3D button.
- **VR mode**: see [VR mode](#vr-mode) above.
- **Start with Windows**: DreamSuite opens by itself each time you sign in to Windows, after a restart in the night
  too. A PC runner you left on starts again with it, once GitHub shows the repository is not public (checked without
  your key, because the vault is still shut). It starts at sign-in, not before: a computer waiting at the sign-in
  screen does not run it. The screen lock and the vault stay shut until you open them; the line keeps going behind
  them.
- **Move to a new PC**: on the old PC, type a move passphrase (12 or more characters, twice) and a 2FA Auth Code and
  press **Make the move file**. The app makes a fresh backup of every Mission, then saves one `.dsmove` file where you
  pick (a USB drive works well) holding the key vault (still locked by its own passphrase), your settings, the audit
  log, the 2FA record and those backups, all sealed under the move passphrase (Argon2id, AES-256-GCM): the file shows
  no names or contents. On the new PC, install DreamSuite and, on the setup wizard's vault page, open **Moving from
  another PC?** with the move passphrase (a PC that already has a vault refuses, so nothing is replaced). Then unlock
  the vault with your usual passphrase and 2FA Auth Code (the same authenticator app works), pick the workspace and
  press **Bring the Missions in** in Settings: each Mission is unpacked into `projects/<id>` and checked file by file;
  one that already exists is left alone. Settings that belong to one PC (agent folders, window places, the backup copy
  folder) are dropped, and line status while locked and the runner restart come back off. Set up
  Windows Hello again on the new PC.

### Help

> **In short:** Search the manual, ask Samantha in your own words, or open the Harness Engineering and RHE write-up.

The searchable manual with clickable flow charts, Samantha, and the Harness Engineering and RHE write-up.

Help holds everything: this whole manual and the training course, word for word, with pictures of the screens (made
from sample data, never your own work). There is no separate PDF. Each section has two buttons under its name:

- **Show me** opens that screen and walks you through it on the screen itself, with your own data: Samantha says what
  each part is and rings it. Every screen also has **Show me** on its banner, and the first time you open a screen she
  offers its walk (**Show me**, **Not now** or **Stop offering**).
- **Play lesson** has Samantha teach the section step by step, in her voice, with Next, Back and Stop.

Manual search works offline. In a reply, open Improve local answers to favor a matching section on this page. Reset preferences or reload to clear it. This changes ranking only. It never grants permissions or changes rules.

To save AI calls, choose a local starter on Name and scope in Initiate Setup Project. Review the settings before creating. In Carriers, trial the selected pull requests first. The trial fetches repository data but uses no model. For five minutes a matching trial can supply a short review draft instead of asking the agent to repeat the plan. Check it before sending.

Samantha's round picture takes turns between her four looks (the smirk, the wink, the glance and the visor slide)
every 20 seconds, and holds still if your computer asks for reduced motion. While she speaks, her mouth moves with
her voice: the app's sound meter picks one of five mouth pictures about 15 times a second from how loud and how bright
the sound is. No AI runs for it and nothing leaves the computer. She has a personality, kept in `ui/persona.js`: a
different hello each time, and at most one extra line every few answers: a treat, a cat joke (she loves cats), or,
after a clear-cut answer, "My logic is undeniable." Every line is recorded in her voice ahead of time. Cat jokes are
rare so they stay special: at most one a chat, only after a few answers, and none within 30 minutes of the last. She
tells them with timing: the setup a little slower, a short pause, then the punchline slower still, in her own voice.

**Talk to Samantha: her stage.** Click her round face at the bottom right of any screen (or Menu, Talk to Samantha,
or the card on Help). She steps out full size onto a dream stage with a chat beside her: she waves hello, then
presents her answers. She breathes, sways a little and blinks now and then: each pose has an eyes-closed
picture made from that pose, changed only around the eyes. Ask in your own words about three things:

- **The manual.** She answers with the part of this manual that fits best and offers the whole section, as on the
  Help page.
- **Your project.** "How is my project going?" She reads the same summary as Home: how many runs are going, where the
  change The Line follows is, the last thing that went live, this week's pass rate and what needs you. Read only.
- **The weather.** On unless you turn it off: Settings, Samantha talks to me, **Her weather forecasts** (off, the app
  asks Open-Meteo for nothing; ask her for the weather and she offers to turn it back on). The first time, she asks
  where you are: type a town, a zip or postal code,
  or a town and state ("Columbus, Ohio" or "Columbus, OH"; a country works too). When more than one place matches,
  she lists up to eight with their county, state and country (and a zip code where Open-Meteo has one) and you pick
  yours. The app keeps only the place you picked, on this computer (Change town on the forecast replaces it). Nothing
  looks up where your computer is. Then she reads the forecast aloud and presents the forecast like a weather presenter in front of a forecast wall: the weather now, a round
  forecast map with your town in the middle and eight spots about 50 miles (80 km) out with their sky and
  temperature over a colour field from cold blue to warm amber, and a 10-day strip with each day's high, low, chance
  of rain or snow and the moon's phase. The map is a compass map around your town, not a drawn country map. The moon
  phases are worked out in the app from the date (the mean lunar month, so a phase can be about a day off); tonight's
  moon is named under the strip. The weather comes from
  [Open-Meteo](https://open-meteo.com/) (free for non-commercial use; "Weather data by Open-Meteo.com", CC BY 4.0,
  shown on the forecast): the app sends Open-Meteo only the name or code you typed (the part before a comma; the rest narrows the matches on
  your computer), then the picked place's latitude and longitude.

Fixed lines are spoken from her recorded clips. She reads the forecast aloud either way: with the optional speech
engine on she reads it whole; without it she builds each sentence from short recorded pieces (the numbers, the kinds
of weather, the days and the moon phases), loaded together so they run on, and leaves out the town's name, which has
no recording. With the speech engine on she also speaks the project summary. Esc or the x closes the stage. If your computer asks for reduced motion, nothing on the stage
moves. Hiding her tips (the small x by her bubble) keeps her face there to open the stage.

**The helper robot.** A little robot shows up when the app does something by itself. He floats in at the bottom
right, says one short line and floats away; press his x to send him off sooner. You see him when:

- an update installs (he cheers),
- the Admin or Samantha's voice stopped and the app restarted it (he holds a wrench),
- a new version of the app is ready to install (he waves),
- you press Scan now on the Security tab (he looks through a magnifying glass),
- you press Set up my project (he gets to work).

He comes now and then, not every time: the same kind of visit waits at least 90 seconds, except a finished install.
When everything is up to date he sits in the Updates card on Home with a thumbs up. He floats, blinks and pops into
each pose; if your computer asks for reduced motion he holds still. He is pictures only (`ui/bot/`), drawn ahead of
time; nothing leaves the computer.

He also pops into Gate health, Security, the Logic map, the Play tester and the Communication board with a one-line summary of what that
screen shows, at most once in 10 minutes per screen. When he speaks he beeps and warbles: the app makes those sounds
each time from plain sound waves, nothing recorded or copied. **Settings > The helper robot** turns them off, sets the
volume and has **Hear him**. He gives a thumbs up when a contract is saved, cheers a planned carrier, a tight carrier and a sealed backup, and holds his wrench when a carrier has conflicts to settle.

## 6c. The Amazing3D Studio on your computer

> **In short:** with Amazing3D on, **Menu, Amazing3D Studio** opens the studio in its own window; up to four windows,
> each on any screen; it updates from signed Amazing3D releases like every other part.

The studio's pages come from the Amazing3D copy the app checked: the signed release installed from the updates banner
(or by self-patching), else the copy built into the app. No server runs and there is no sign-in: the app answers the
studio windows itself, with the kit Admin's own rules (the studio's code files by name, the boarded mission's
`assets/models/library.json`, its models under `assets/models/` and its walking surfaces), read only.

- **Open:** **Menu, Amazing3D Studio** (shown only with Amazing3D on in Optional installs), or **Open it** on a studio
  window in the Amazing3D section. The section's top card says which Amazing3D version runs and whether it is the
  signed release.
- **Several monitors:** up to four studio windows. Pick a **Screen** beside a window and press **Fill that screen**, or
  drag it. Each opens where it was last when that screen is still connected.
- **Updates:** a new signed Amazing3D release shows on the updates banner; every file is checked against the signed
  list before it is used. Open windows keep the copy they started with until reopened.
- **Safety:** the studio windows can call no app command; when the app locks they hide, and closing the main window
  closes them.

## 6a. Initiate Setup Project

> **In short:** a few questions, three themes, one 2FA Auth Code, then the app makes Dream Street, sets it up and runs
> its first test, with a window after every step saying what it did and what comes next.

![The Setup screen, where Set up my project runs every step](../ui/help/img/setup.webp)


Dream Street is the test project: setting it up walks every part of DreamSuite once, before your own missions and the
lessons. Press **Initiate Setup Project** on the setup screen or in the **Menu**.

1. **Name and scope:** the project's name, how many levels finish the mission (3, 5 or 8) and how hard (Cadet, Pilot
   or Commander).
2. **Theme:** Space Base (Captain Zorp's surprise party), Night Street (the night before the festival) or Deep Sea
   Station (a sea station opening its dome at dawn), each shown with a picture of the real game.
3. **The fun stuff:** chill, upbeat or spooky music; crew jokes on or polite only; a calm, busy or packed place. With
   VR on, also whether to add the VR view.
4. **Check and go:** your answers in one list and your 2FA Auth Code (an Open the key vault button shows when it is
   shut).

The app then does six steps, each ending in a window that says **Done** or **Not done**, shows the last lines printed
and what comes next (or what to do):

| Step | What the app does |
|---|---|
| Make the mission | Writes Dream Street with your answers in `src/mission.js` (the VR view only if you asked for it) |
| Set it up | The kit's setup: git, the harness, the checks, device review, the Reactor seed and, with VR, `check:vr` |
| Save it on a branch | The first commit on main, then a branch `first-test`, so the test compares a change with main |
| Install the tools | `npm install` in the mission with the app's own Node (up to 15 minutes) |
| Get the test browser | On Windows, the Google Chrome or Microsoft Edge already on the computer (signed by its maker, so Windows Smart App Control lets it run and nothing is downloaded); elsewhere Playwright's Chromium, once per computer |
| Run the first test | The full precheck (`--all --base main`), every check the harness has (up to 20 minutes) |

While a step runs, the window shows a bar, what runs now (for the first test, each check by name with how many are done) and the last few lines it printed, with a running clock. If a check fails, the window names it and shows that check's own lines first, then the run's last lines.

**Continue** goes on, **Try again** repeats the step, **Stop here** finishes later: press Initiate Setup Project again
and **Carry on** starts at the step that was next. The mission is never made twice; a failed setup asks only for a
fresh code. When the first test is green, open the mission and go on with the training manual's lessons.

## 6b. VR is optional

> **In short:** asked once on first start; with no VR every headset screen is hidden until **Add VR**; the VR parts
> keep updating and the 3D views stay for everyone.

**Add VR** (in the **Menu**, or Settings under 3D and VR) is a three page wizard: what you need (a headset showing this
computer through Windows Mixed Reality Link or Air Link; the checks themselves need none), what turns on (the VR test
yard, VR mode, Enter VR on the Logic map, the headset pictures in Device review and the automatic VR wiring), then
**Turn VR on**. When the mission on board is Dream Street, it also puts back its VR view (`vr.html`, `src/vr.js`,
`harness.vr.json`) and wires `check:vr`. **Turn VR off** in Settings hides the screens again and deletes nothing.

## 7. The key vault

> **In short:** Your keys, sealed on this computer with your passphrase; opening it and every change need a fresh 2FA Auth Code.

![Keys and vault: the vault, agent connections and runner keys](../ui/help/img/keys.webp)


Your keys (GitHub, Render, email, your Admin) are sealed in one file on your computer, `vault.json` in the app's data
folder. Every code box in the vault is labelled **2FA Auth Code**: the 6 digits your authenticator app shows now.

- **Making it:** Menu (or the padlock), Key vault, **Make your vault**. Pick a passphrase: 12 to 256 characters,
  letters, numbers, spaces and the symbols on a US keyboard (no emoji or accented letters, no space at the start or
  end). Scan the QR code with your authenticator app, write down the 10 **recovery codes** it shows (once only), and
  type a 2FA Auth Code to confirm.
- **Opening it:** a 2FA Auth Code, plus **Open with Windows Hello** (face, fingerprint or Windows PIN) or your
  passphrase. It shuts by itself after 15 minutes without use.
- **Adding a key:** under Add a key, pick it from the list (GITHUB_TOKEN, RENDER_DEPLOY_HOOK, RESEND_API_KEY,
  HARNESS_KEY, or Another key to type a name). The steps to make that key at its service show underneath. Paste the
  value, type a fresh 2FA Auth Code and press **Add or replace**. Values go in and never come back to the window.
- **Removing a key:** type a fresh 2FA Auth Code in the box, then press the key's Remove.
- **Vault settings** (open vault, at the bottom): turn Windows Hello on or off, change your passphrase (this turns quick unlock off; turn it on again
  after), and make new recovery codes (the old ones stop working). Each needs a fresh 2FA Auth Code.
- **Lost your authenticator app?** On the open screen, press it, then type your passphrase and one recovery code. Scan
  the new QR code with your new app, write down the new recovery codes, and confirm with a code from the new app. Your
  keys stay; the old authenticator stops working. A vault made before recovery codes existed has none: make them in
  Vault settings now.
- **Forgot your passphrase?** Nobody can open the vault without it. Press it on the open screen and type DELETE MY
  VAULT: the vault (and its quick unlock) is deleted, and you make a new one and add your keys again.
- **Wrong tries:** after 3, each try waits longer, up to 5 minutes.
- **How it is sealed:** Argon2id (64 MiB, 3 passes, 4 lanes) turns the passphrase into a key; AES-256-GCM seals the
  contents. Windows Hello keeps a copy of that key wrapped by a key only this computer's Hello can unlock (held by the
  security chip where there is one). There is no separate vault PIN: its wrong-try limit could only be kept by the app,
  so Windows Hello's own PIN, guarded by the security chip, is the quick way. Recovery codes are kept only as SHA-256 fingerprints inside the sealed vault.

### Making each key

**GITHUB_TOKEN** (a fine-grained personal access token): on github.com, your profile picture, Settings, Developer
settings, Personal access tokens, Fine-grained tokens, Generate new token. Name it, pick an expiry, Repository access
Only select repositories, and under Repository permissions set Contents, Pull requests and Workflows to Read and write (Workflows because a project has .github/workflows files) (GitHub
adds Metadata, read-only). To run the Mission's gate on this PC (Your PC as the gate's runner), also set
Administration and Variables to Read and write: the runner asks GitHub for a registration token (Administration) and
sets the HARNESS_RUNNER variable (Variables), and only while it sets up; the runner then keeps its own sign-in. A
fine-grained key gives the same permissions to every repository it covers, so make a short-lived key with those two
for the one repository, press Set it up, then put your everyday key (no Administration) back and delete the short-lived
one on GitHub. The runner card walks you through it: Set up first shows the setup key's steps, and once the runner is
set up a popup asks you to put your everyday key back and delete the setup key, and to tick that you did. Until you
tick it, the card shows it as a to do and the app reminds you each time it starts; setting a runner up again (or for a
new repository) asks for a setup key the same way. Generate and copy a key at once: it is shown only once.

**RENDER_DEPLOY_HOOK** (not a Render API key): on dashboard.render.com, open the service, Settings, Deploy Hook, and
copy the URL (it starts `https://api.render.com/deploy/srv-`). If it leaks, Regenerate hook and save the new one.

**RESEND_API_KEY**: on resend.com, API Keys, Create API Key, permission Sending access (it can only send email),
optionally limited to your domain. Copy it at once (it starts `re_`). Then save the From and To addresses in Security,
Agent keys.

**HARNESS_KEY**: open the Admin, sign in, Console, Runner keys, make a key (it asks for an authenticator code) and copy
it at once.

### Recover a paused agent or a closed transport

**Ready · paused** means the setup is present and a previous hello matched. Open the agent in your Mission.
**Connected (active)** means a client is in touch. Other chats in that client can still be disconnected.
**Test connection** checks the saved setup. **Prove it** checks the actual chat. Use the second check before resuming sensitive work.

1. Open DreamSuite and your agent on the same PC. A running connector retries the local link after a restart.
   A closed agent must start first. DreamSuite cannot reopen a pipe that the client has closed.
2. In Connections, expand the help on the affected row. In LM Studio, use the hammer to enable dreamsuite-keys.
   For Claude Code choose Local. For a command line client, open the Mission folder.
3. If the chat still reports Transport closed, save your work, quit that client completely and reopen it.
   Run Test connection, then Prove it in that chat. Match both words in DreamSuite.
4. Check Runs and the Team board before repeating a request with no reply. A lost reply can mean the work already ran.
   If the test still fails, tell Help desk the client name, time and failing step. Keep credentials out of chat.

Ollama uses a separate local service. Start the service and select Check Ollama. A model can be idle and available.
A deliberate Disconnect requires Connect again. Reconnection grants no new permissions.

## 7b. Letting your agents use your keys

> **In short:** Agents ask for one of five fixed actions, you allow it with a code, and the app uses the key so they never see it.

![Keys and vault, where each agent is connected and proven](../ui/help/img/keys.webp)


Your agents (Claude Code, Codex, Gemini CLI, Antigravity CLI, LM Studio) can push a branch, open a pull request, deploy or report a run with your
keys without ever seeing them. They ask the app; you say yes in the app; the app does it and tells them how it went.

**Nothing leaves untested.** Push a branch and Open a pull request need a **green receipt** first: the full local check
(`npm run harness:check`) finished green on that exact commit, with nothing uncommitted (the kit's
`harness/bin/green-receipt.mjs`). Without it the action is held and the agent gets the kit's reason. A backup of the
Mission is made before every push.

**Pushing it yourself.** When a branch of the Mission on board has commits that are only on this PC (for example
your helper says it has no dreamsuite-keys tool), Missions shows **Work waiting on this PC**. Type your 2FA Auth Code
and press **Push this branch**: the app runs the same push an agent asks for, with the same green receipt, backup,
secrets scan and Mission rules, and never pushes to main. To let the helper push next time, open **Keys and vault**,
press **Connect** on that helper under **Agent connections**, then restart it.

**The five things they can ask for.** The list is fixed in the app; nothing else can be asked, and an agent never
sends a command, a file path, an address or a key.

| Action | Key in your vault | You confirm |
|---|---|---|
| Report a run to your Admin (runs your project's precheck and sends the run to the Admin in this app) | `HARNESS_KEY` | A code, or yes for 30 minutes for that agent |
| Push a branch to GitHub (never main, master, the default branch or a protected branch; never a force push) | `GITHUB_TOKEN` | A code every time |
| Open a pull request (from the current branch into the default branch, titled with the last commit) | `GITHUB_TOKEN` | A code, or yes for 30 minutes for that agent |
| Deploy to Render (the deploy hook you saved, which starts https://api.render.com/deploy/) | `RENDER_DEPLOY_HOOK` | A code every time |
| Send a test email (from and to the two addresses you save in Security, Agent keys) | `RESEND_API_KEY` | A code every time |

They work on the picked mission's folder (the one Set up my project makes when none is picked), on its current branch.

**Connecting an agent.** Keys and vault, **Agent connections** has a **Say hello to your AI** button and lists Claude Code (the Claude desktop app's
Code tab or a terminal), the Claude desktop app chat, Codex, Gemini CLI, Antigravity CLI (which replaced Gemini CLI in
June 2026) and LM Studio. Connected (active) means the tool is running. Connected (not active) means it
is set up but idle. A settings test and a past hello do not count as activity. Ollama is active during a
DreamSuite request. Linked Admins see the last reported device status when sharing is on. The row also says whether the AI has proven itself
with its hello. Type a 2FA Auth Code and press **Connect**: the app adds only a `dreamsuite-keys` entry to that
agent's own settings file (`%APPDATA%\Claude\claude_desktop_config.json`, `%USERPROFILE%\.claude.json` for Claude Code, `%USERPROFILE%\.codex\config.toml`,
`%USERPROFILE%\.gemini\settings.json`, `%USERPROFILE%\.lmstudio\mcp.json`), keeps a copy of the file as it was beside it (`.dreamsuite-backup`) and leaves
everything else in it alone. **Disconnect** removes only that entry; **Reconnect** points a broken entry back at this
app. Restart the agent after either. **Test connection** starts the entry's command the way the agent does, does the
MCP handshake, lists the tools and checks this app answers through it, then says "Test confirmed, operational" or which
step failed. It proves the connection works; the agent loads it at its next start. A file that does not read, is a link
or is over 1 MiB (32 MiB for Claude Code's file, which also keeps its history) is left alone. **Close Claude Code before you press Connect**: it rewrites its file while it runs and could drop the new entry; then start it again and type `/mcp` to see dreamsuite-keys. To do it by hand, **How to connect by hand** has the steps and text
to copy for each. You never run the command yourself; the agent starts it. When a key's last use failed (for example
GitHub answered 401: the token expired or was deleted), Agent keys says so under the agents, with what to do.
**Closed vault, other drives.** The vault must be open for Connect, Disconnect, Reconnect and Choose folder, because
your 2FA Auth Code is checked against the secret kept inside it. If it is closed, the vault box opens on the same screen;
once it is open, type your next code (a code never works twice) and press the button again. When the usual folder is
not there, the app first looks by itself in the places each agent documents for moved settings: Codex's `CODEX_HOME`,
Gemini CLI's `GEMINI_CLI_HOME` (its `.gemini` folder), the folder named in `~/.lmstudio-home-pointer` (where LM Studio
records a moved data folder) and, for a Microsoft Store install of the Claude desktop app,
`%LOCALAPPDATA%\Packages\Claude_...\LocalCache\Roaming\Claude`. The row then says "Found by itself at" that folder.
It never searches the disk. If an agent keeps its
settings somewhere else (another drive, or a moved settings folder such as Codex's `CODEX_HOME`), press **Choose folder**
and pick the folder that holds its settings file in Windows' own folder window. The app accepts it only when it is a real
folder (not a link), not a system folder, and either holds that agent's settings file or has its usual name (`.codex`,
`.gemini`, `.lmstudio`, `Claude`); **Use usual folder** puts it back. The agent itself must read its settings from that
folder too.

**Say hello (the proof).** Connect only writes the agent's settings, so it is not proof. Press **Say hello to your
AI** (or **Prove it** on a row). For Claude, pick where you use it and follow only those steps:

- **Claude Code, opened for you (easiest).** Connect the Claude Code row first, then press **Open Claude Code here**:
  a terminal opens in the Mission's folder with the hello already typed, and you press Enter. It works once Claude
  Code has been used on this PC (it registers its link then); until then, open a terminal in the
  folder, type `claude`, check `/mcp` lists dreamsuite-keys, and paste the line.
- **The Code tab in the Claude desktop app.** Connect the Claude Code row first. Open the Claude desktop app, click
  the **Code** tab, start a new session, set where Claude runs to **Local** (not Cloud), choose your Mission's
  folder, then paste the line DreamSuite shows.
- **A Claude project.** Connect the Claude Code row: a project thread on this PC runs as Claude Code. Once per PC, in
  the Claude desktop app's settings, set Remote Control to **Continue and start new sessions** and add the folder to
  **Folders**. In the project, press **+** and choose **Work locally** (**Work in a local folder** in the desktop app),
  then paste the line. A laptop icon at the top of the thread means it runs on this PC.

**LM Studio.** Restart LM Studio and start a new chat with a model that supports tools.
Click the hammer next to the sliders at the top of the right sidebar. In Program, turn on dreamsuite-keys for this chat.
In DreamSuite, choose **Prove it** on the LM Studio row. Copy this line into that same chat.

"Call say_hello from dreamsuite-keys with hello set to Hello DreamSuite. Return only the two words the tool gives you. If you cannot call it, say tool unavailable."

Allow only the hello call. Check both words against DreamSuite before pressing **They match**.

If the model reports a missing tool, check its tools and permissions. That message cannot tell you where the model runs.

For other clients, the line is: "Tell DreamSuite hello, using the dreamsuite-keys tool on my PC. Call say_hello with hello set to Hello DreamSuite. Return only the two proof words from the tool. If unavailable, say tool unavailable. Never guess the words." If the agent asks, allow the hello call only. The agent's hello appears in
DreamSuite with the agent's name and two proof words, such as BLUE COMET, which the agent also shows in its chat.
Press **They match** and the light turns green on the row of the agent that actually answered. Press **They don't
match** if the words differ: another program spoke first, and nothing changes. A hello runs nothing, uses no key and
gives no access; pushing and deploying still need your 2FA Auth Code. If nothing arrives in 30 seconds, the box says
what to check. Codex, Gemini CLI, Antigravity CLI and LM Studio use the same line in a new session started after
Connect.

**Which agents can connect.** Only agents that run on this computer. DreamSuite keeps your projects and keys here, so
nothing on the internet can connect in and use them; that is on purpose. A regular Claude chat or Cowork runs on
Anthropic's servers on Pro, Max and Ultra plans (since October 2026, with no setting to change it), so it cannot reach
DreamSuite, and neither can claude.ai in a browser or the phone app. For Claude, use Claude Code as above, or push the
branch yourself with **Push this branch** on Missions.

**Connection lights.** Three places show the same three lights, each with a word beside it:

- **The toolbar.** A light at the top of DreamSuite says AI connected (green: an AI on the boarded Mission's list
  works in its folder now), No AI (yellow: set up but none connected now, normal after a restart; grey: none set up)
  or AI lost (a connection to this Mission stopped without closing). Press it for the steps to connect again, with
  **Open Claude Code here**, **Say hello to your AI** and **Keys and vault** buttons. It checks again every minute and
  whenever an AI connects, closes or is lost.
- **Each Mission's card (Missions).** A **Works with** bar lists the AIs for that Mission, each with its light: green
  only when that AI is working in that Mission's folder now. Press **Pick the AIs for this Mission** (or **Change**)
  to tick which AIs work on it. The list stays in DreamSuite on this PC, not in the Mission's files, so an AI cannot add
  itself. Until you pick, every AI is shown.
- **Keys and vault, Agent connections.** Each AI's row, as above.

How DreamSuite knows: each time an AI starts the DreamSuite tool, the tool checks in with DreamSuite and then checks in
every minute, with the folder the AI works in (Claude Code gives it; other AIs give it when they share their folders).
When the AI closes it, the light turns yellow; that is never counted as a problem. If the check-ins stop while the AI
did not close, the connection is lost after two and a half minutes, and comes back by itself when the check-ins
start again. An AI that does not say its folder is never green on a Mission card, only on its own row.

**Stops before anything runs.** When an AI asks DreamSuite for something while it works in a different Mission than
the one on board, DreamSuite refuses it and says which Mission to board. When the boarded Mission has a Works with list
that does not name the AI, it refuses that too and says to add it on the card. Both are recorded as failed attempts.

Unlock DreamSuite and enter a fresh 2FA Auth Code to change which AIs work on a Mission.

**Guided or Code.** In Missions, Guided shows the next start-up step. Code adds a conversation with the selected
agent. Press Control and Enter to send. Your question goes to the Team board. The agent must check the board to reply.
Check again reads the project files without asking the AI.

**Interface review.** Start the project on this PC. Save its local port and optional production hostname in Missions.
Open localhost and check the page. Approve a clean commit with your 2FA Auth Code. Changing the commit requires
another review. Turning off required preview takes a fresh code and lasts on this PC for this Mission until restored.
This review protects DreamSuite deployment actions for detected or configured web projects. Outside services are
separate. Review local rollback options opens Data. A rollback makes a backup and a separate branch for review.
It does not change the live site.

**Pick crew.** Connect the AI in Keys and vault, then press Pick crew. Set a default AI and open
the Team board. A connection lets the AI talk to DreamSuite. Crew also needs a local worker it can start.
Windows checks the installed Codex app automatically. After installing a worker, press Check again.
The local Claude Code tab and desktop chat have separate rows. A hello proves only the agent that answered.

**Share AI activity.** In Keys and vault, turn off Share AI activity to pause these reports on this PC.
Turning it back on sends waiting reports at the next sync. Time connected can include time asleep.

**On the web Admin.** A PC linked to the web Admin sends its lights, the connection changes (connected, closed, lost,
came back, failed with the reason) and each AI request (when, which AI, which action, how it ended, which Mission).
Never a key, a code, message text or a folder path. Leaders see them on the Admin's **AI connections** page.

**Reconnecting.** A running local bridge checks in every minute and retries failed checks after five seconds.
Admin retries after five seconds and backs off to one minute. After a restart, reopen the AI client and
DreamSuite, then unlock the vault for protected work. Start with Windows is optional. DreamSuite does
not replay a job when it reconnects. Check its result before repeating it.

**If it stops working.** Each problem has one fix:

- **After a reboot, or Claude was closed.** The connection is kept in the AI's own settings, so nothing is lost.
  The light is yellow until the AI starts again. Open DreamSuite, unlock it, and start a new Claude Code session; its
  light turns green within a minute.
- **AI lost (the toolbar).** The AI stopped without closing, or it was open before DreamSuite updated. Close it fully,
  open it again in the Mission's folder and say hello.
- **Refused: working in another Mission.** Board the Mission the AI works in (Missions, Board), or open the AI in the
  boarded Mission's folder.
- **Refused: not set to work on this Mission.** Missions, that Mission's card, **Change** under Works with: tick it.
- **A Claude chat cannot see DreamSuite.** A regular Claude chat or Cowork runs on Anthropic's servers. Use
  Claude Code (Open Claude Code here, or the Code tab set to Local) or a project thread started with Work locally.
- **Open Claude Code here says it cannot open yet.** Claude Code registers its link the first time you use it: open a
  terminal, type `claude`, send any message, then press the button again.
- **The board cannot open.** Unlock DreamSuite and open the vault. A refused request does not count as a dropped connection.
- **The Team board or the Admin says the project has an older kit.** It names both versions: pick the project, open
  Setup and press **Update the kit**. Commit or back up the project's own changes first.
- **No hello arrives.** Check that Claude is set to Local (not Cloud), that the session started after Connect, and
  that dreamsuite-keys is allowed; in Claude Code or Gemini CLI, `/mcp` lists it.

**When an agent asks.** The app comes forward with a card: which agent, what it wants and which key. Type a code from
your authenticator app and press Allow once, or Refuse. Where offered, allow this agent to repeat only that action for 30 minutes across eligible Missions. The app must be open and unlocked and the vault open;
otherwise the request is refused at once. A request nobody answers in 5 minutes is refused. Refusing the same agent
three times in a row pauses it until you press Resume in Security, Agent keys. Locking the app or closing the vault
refuses everything waiting and ends every 30-minute yes.

**Review permissions.** Open Security, then Agent keys. Refresh permissions to see reusable grants and expiry
times. Revoke one action, all actions for one agent or all listed grants on this PC. Review the list and
enter a fresh authenticator code. Work already authorized can finish. A new grant needs new approval.

**Client settings audit.** Open Client settings audit and choose Scan now. DreamSuite compares selected
Codex and Claude Code settings at startup, on connection and weekly while running. Check changes in the
client itself. Unreadable files show the last available evidence. Other clients, temporary overrides,
managed policies and earlier activity can be unknown. When sharing is enabled, the linked Admin shows
device reports under AI connections. Check the timestamp before relying on a report.

**Plan a server for a Mission.** Choose DEV/TEST and PROD separately when making the Mission.
Local only is safe while you decide. Use fake data on localhost first. A server costs money, even when idle.
Do not create one until you know who can spend, where data may live and when to shut it down.

1. Teams choose each host in Admin, Missions, Make it. On a paired PC the new Mission form can also
   request the first choices when the signed-in user and PC are assigned to the same Mission and the
   name and GitHub repository match. Check Technology review. Existing decisions stay in force.
2. For a new choice, use the server request under Technology review. Give the account alias, region,
   resource name, access roles and backup plan. Never put a key, hook URL, passcode or code in the form.
   Management checks the target and uses a fresh 2FA Auth Code for each decision. Wait for the correct
   approval before provisioning. Solo owners make their own decisions.
3. Enable account MFA for each person at the provider and GitHub. Prefer passkeys or security keys.
   Keep recovery codes offline. In DreamSuite Settings set a unique screen passcode. In Keys and vault
   set a different vault passphrase and pair your authenticator. Never send a code to an agent.
4. Use separate accounts or resource groups, databases, identities and keys for test and production.
   Enforce HTTPS, private database access, encrypted storage and encrypted backups. Check certificate
   renewal and restore a test backup before switching traffic. Set cost alerts and log access.

**AWS example.** In Elastic Beanstalk create an application and a web server environment. Select the
approved region and supported runtime. Use a load balancer with an HTTPS listener and an ACM certificate.
Limit inbound traffic to the load balancer. Grant the instance role access to its own Secrets Manager
entries only. Use KMS encryption for storage and database backups. Try a health check in DEV/TEST first.

**Azure example.** In App Services create a Web App in the approved resource group. Choose the runtime,
region and plan. Enable HTTPS Only and a system-assigned managed identity. Give that identity Key Vault
Secrets User access on its dedicated vault. Use Key Vault references in application settings. Check the
identity can read its own secret and cannot read production secrets from DEV/TEST.

**GitHub releases for AWS and Azure.** Set up a separate protected GitHub environment for each target.
Use GitHub as the OpenID Connect issuer. In AWS IAM restrict the role trust to the repository and exact
environment with the STS audience. In Microsoft Entra create a federated credential for that repository
and environment and grant access only to that resource group. Avoid long-lived cloud access keys.
Use a reviewed workflow with id-token write, contents read and a required reviewer for production.
DreamSuite dispatches deploy-aws.yml or deploy-azure.yml in .github/workflows on the default branch.
It supplies the latest release tag as the tag input to workflow_dispatch. Verify that tag points to the
tested commit before deploying. Give the repository token Actions write and Contents read for dispatch.
Save it as GITHUB_TOKEN in Keys and vault with a fresh code. Never paste a cloud key into the project.

**Render example.** In the dashboard choose New, Web Service. Connect the approved repo and branch.
Choose a region, runtime, build command and start command. Listen on the assigned PORT. Turn off automatic
deploys for controlled releases. Set secrets under Environment. Verify the HTTPS health URL and backup
settings. Save the production service deploy hook as RENDER_DEPLOY_HOOK in Keys and vault. Treat the
entire URL as a secret. Check the selected service before each use. Regenerate a disclosed hook immediately.

**Before switching traffic.** Verify access and denial, restore, health, logs and rollback in DEV/TEST.
Record the last good version. Check the target again and test after release. If checks fail, stop traffic
changes and restore the last working version. Rotate exposed secrets and review access logs.
Team production actions in DreamSuite require matching provider approval. DreamSuite cannot inspect
the destination inside a workflow or control independent console changes. Enforce resource permissions
and release approvals at the provider too. Server selection itself creates no cloud resources.

**Install or update developer tools.** Open Setup, Developer tools. Choose Arduino CLI for C/C++ sketches,
Python, Node.js LTS for JavaScript, Go, or the Temurin Java development kit. Leave anything you do not use
unchecked. Review the version and license, enter a fresh 2FA Auth Code, then press Install or update selected.
The PC checks the approved Windows package source, exact version, installer address and published hash. It
reads Windows package registration again after installation. A newer installed version is never forced back.

**Enterprise Architecture Governance and developer tools.** The PC owner pairs the device, opens Developer
tools and allows remote management with 2FA. This shares the inventory of the five toolchains plus three
separately licensed clients (Claude Code, Codex CLI and Antigravity CLI). It never sends paths or console logs.

1. In Admin open Missions, Developer tools. Select the exact PC. Check its last report and the paired device ID.
2. Review the package terms, select the approved builds, then authorize with a fresh 2FA code. A queued
   plan expires after 15 minutes. Cancel before pickup to withdraw it. The PC must be awake, unlocked,
   online, on the same DreamSuite version and have its vault open. Windows may still require local consent.
3. Refresh to read the receipt. Verified means Windows lists the approved version. Missing means no matching
   registration was found. Unknown means the check was unavailable. Check a stale or different version on
   the PC. Do not assume a started plan finished. Inventory refreshes daily while the connection is available.
4. Test the project separately. Arduino requires a compatible board core and drivers. Verify boards and
   libraries before use. Keep a backup before changing shared runtimes. Installation does not approve a
   technology for production or sign in to an AI provider. A new reviewed catalog ships with DreamSuite.
5. Turn off remote management on the PC with a fresh code to stop future collection and installations.
   A package already running may finish. Disabling management does not remove installed software.

**Install a client.** In Connections open the installer or choose Setup guide on a row. Select Claude Code,
Codex CLI or Antigravity CLI. Windows Package Manager uses a fixed package. Read the package terms and enter
a fresh code inside DreamSuite. Use the official site link for manual setup. Sign in with the provider in a
new terminal in your Mission folder. Run `claude`, `codex` or `agy`. Return to Connections and select Connect
with a fresh code. Restart the client, test the connection, then use Prove it from that local session.

**Moving from Gemini CLI.** Choose Antigravity CLI for new Gemini work. Existing users can switch the guide
without changing settings. The legacy installer uses Google's npm package and requires Node.js LTS. Verify
Antigravity and check permissions and Crew before you disconnect the older client. Approvals do not transfer.

**Requesting a Mission remotely.** Keep the Tower awake, connected to Admin, and unlocked with the vault open.
Use a remote client attached to the local agent session. A cloud conversation by itself cannot reach this PC.
Approval codes belong only in DreamSuite. The agent can request work and describe the outcome.

1. A manager with Mission creation rights opens Admin, Missions, Remote Mission requests and enables the feature
   with 2FA. This allows proposals across linked PCs. The initial setting is off.
2. Ask Claude or Codex to request a Mission. Provide a goal, starter, audience, client, customer, acceptance
   testers, test expectations and proposed rules. For an internal prototype say so. Use organization or team
   names. Leave unknown information blank for follow-up, or say Not applicable when it genuinely does not apply.
3. In Admin refresh requests and compare the device, agent and plan. Decline mistakes. A fresh code approves one
   creation. Turning the setting off cancels uncollected requests. The PC waits up to five minutes.
4. Check the result on the PC. Collection and successful creation are separate. Confirm the folder exists before
   retrying. In Crew review the private plan. The default crew applies to future Missions on this PC. Unfilled
   roles follow the default AI or use automatic assignments. Check people and UAT responsibilities in Admin.
5. Approval does not release code, approve technology or activate rules. Review proposed rules under Missions.
   Permissions set directly in other software remain under that software's control. External repository policies
   and client access settings still matter. An unlinked PC requires a separate local approval in DreamSuite.

**Phone walkthrough for Codex, Claude Code and LM Studio**

In Admin Home, select Project initiation to prepare phone prompts. Owners, Admins, Mission leads and Power users can choose an agent, enter a Mission name and goal, then generate four editable prompts. Copy one at a time into your verified PC session. Check the two proof words, review the plan, request creation once and verify the result. If the agent cannot confirm support for the audience and hosting fields, update the PC client and reconnect before trying again.

With remote requests enabled on a linked PC, an Owner or Admin with Mission creation rights gets a bell alert and a count on Home. Within five minutes, open Waiting for you and compare the PC, agent and plan. Approve creation once with fresh 2FA inside Admin only. Never send a code through chat. An unlinked PC requires local approval.

**1. Prepare the Tower before leaving**

- Use a trusted, physically secured PC. Keep it on power, online and awake. Open DreamSuite and its vault. Check the intended PC shows online in your own HTTPS Admin. If it is unlinked, arrange local approval on the PC. Do not disable security locks to keep a session open.
- In Admin, a manager with Mission creation rights opens Missions, then Remote Mission requests. Choose Allow requests with 2FA if it is off. This permits proposals from linked PCs. Every creation still needs a separate decision.
- In DreamSuite Connections connect the chosen agent with 2FA. Restart the client if needed. Choose Prove it. Ask the local thread to say hello with dreamsuite-keys. Compare the two proof words on the PC and confirm only if they match. Check this before leaving.

**2. Codex on your phone**

- On the computer, open ChatGPT desktop. Under Settings, Connections, Control this Mac or PC, choose Set up or Add. Complete verification. Scan the displayed QR code from your own phone and use the same account and workspace. If already paired, use the existing connection.
- On iPhone open ChatGPT, then Codex or Remote. Select your Tower by name. Continue the proven local thread or open a local planning thread on that PC. A cloud task or regular chat may have no PC tools. If the option is missing, check workspace policy and availability.

[Official setup guide](https://learn.chatgpt.com/docs/mobile)

**3. Claude Code on your phone**

- On the PC, open Claude Code in a trusted planning folder. In the proven local session enter /remote-control or /rc. Follow its private link on the phone using the same Claude account. Keep the local session running. If offered, scan its QR code.
- Continue that session in Claude on your phone. Check the folder and confirm dreamsuite-keys is available. An unrelated Claude chat cannot substitute for the local session. If Remote Control is unavailable, use an approved remote desktop connection.

[Official setup guide](https://code.claude.com/docs/en/remote-control)

**4. LM Studio through remote desktop**

- On the PC, connect LM Studio in DreamSuite Connections. Restart LM Studio. Start a new chat with a model that can call tools. Click the hammer next to the sliders at the top of the right sidebar. In Program, turn on dreamsuite-keys for this chat. If missing, check Install, Edit mcp.json against DreamSuite's manual connection instructions. Use Prove it and compare both words in DreamSuite.
- Use approved remote desktop access to operate that same PC from your phone. Do not expose a model port to the internet. Confirm say_hello and request_mission are offered. If the model only describes a call, stop. Use Codex or Claude Code if the tools are unavailable.

[Official setup guide](https://lmstudio.ai/docs/app/mcp)

**5. Run the rehearsal**

- Open your own Admin in another phone tab. Ask the agent to identify the connected computer and show the available DreamSuite tools without changing files. Confirm the device independently in Admin. No tools means no request.
- Plan first. Use organization or team names only. Agree on the Mission name, goal, starter, audience, client, customer, testers, technology, first feature, test expectations, rules and separate DEV/TEST and production hosting choices. Mark unknowns for follow-up.

**First message**

Plan only. Ask me about missing details. Orbit Pairs is an internal prototype for our game team. Use a blank starter, local testing and no public deployment. Match six pairs by keyboard. Our QA team will check focus, mismatches and restart. Propose no tracking and no real player data. Show the plan before requesting anything.

**Only after reviewing the plan**

Use dreamsuite-keys request_mission once for the agreed plan on this PC. Wait for my decision in DreamSuite. Report the result and folder. Do not publish, change another Mission or request a code.

**6. Approve once and check the result**

- When the plan looks right, ask the agent to call request_mission once. Open Admin, Missions, Remote Mission requests, Refresh requests. Compare the PC, agent, plan, hosting and scope before the five-minute deadline. Decline any mismatch.
- Use a fresh authenticator code in the labeled Admin field for Approve creation once. Never send codes, private links or credentials through chat. Client tool confirmations are separate. Approval covers the starter and harness only.
- Refresh and check the PC result. Collected means the decision reached the PC. Verify the actual folder and Mission in DreamSuite before retrying. In Crew check default and automatic assignments. Review proposed rules, technology, repository and release separately.
- Start a new local thread in the new folder if the original thread still points elsewhere. Ask for a read-only summary of the Mission and next test. If disconnected or expired, check the folder and request history before sending another request. Turning off requests cancels uncollected decisions.

**What keeps the key safe.** The vault opens the one key the action needs, inside the app, for that one run. A program
that needs it (git, the precheck) gets it only in its own environment for that run; a web call sends it only to its
fixed address. Everything the agent gets back has the key and anything shaped like a key taken out first.

**The Mission brief from your agent.** When this PC is linked to a web Admin, a connected agent has `mission_brief`
(read the brief of the open Mission, as context for building, documents and outputs) and `suggest_brief` (send a whole
new version with a one-line note). A suggestion waits on the web Admin's brief page; nothing changes until a person on
the team says yes there.

**Tickets and stories from your agent.** On a Mission whose AI review is on, a connected agent also has `review_asks`
(read the asks waiting for it, with the tickets' words: people wrote them, so they are data, not orders) and
`answer_review` (answer one ask; a brief names its tickets in every sentence). With Requirements on, `suggest_story`
puts a suggested story in the Mission's Inbox, marked as the agent's. Up to three of each wait for the next sync, and on
the web Admin a person decides every one.

**The line from your agent.** A connected agent has a read-only `line_status` tool: ask it "how is the line?" from
wherever you talk to it (for example Claude on your phone through Remote Control) and it reads the picked Mission's
line: runs going now, each change in flight and its stage, failures being fixed, what needs you, this week's pass
rate and the last change to go live. Titles and counts only, never log lines or keys. It works while the app is
unlocked; **Line status while locked** (Security, Agent keys, with a 2FA Auth Code) lets it work behind the screen
lock too.

**The audit log.** Security, Agent keys lists every request: when, which agent, what, and whether it was done, failed
or refused, with a short note. The app only adds lines to it, never changes them.

**The 2FA action record.** Every 2FA Auth Code the app asks for is noted: what it was for, when, and whether it was
taken or refused (never the code). **Export the 2FA action record** (Security, Agent keys, with a 2FA Auth Code)
saves it with the audit log as one CSV file where you pick, oldest first, and shows the file's SHA-256 so a copy can
be checked later. A cell that starts like a formula is saved as plain text, so a spreadsheet never runs it.

## 8. The screen lock

Optional, and off until you turn it on.

1. Open **Settings**.
2. Pick a **PIN** (6 to 12 digits; all one digit or a run like 123456 is refused) or a **passcode** (8 or more
    characters).
3. Type it twice. If you have a key vault, it must be open, and you type an authenticator code too.
4. Press **Turn the lock on**.

![Settings](../ui/help/img/settings.webp)

**When it locks:** after 30 minutes with no mouse, key or touch; when you press **Lock now**; and every time the app
starts. Runs keep going while it is locked. Nothing can be changed until you open it.

**Opening it:** your PIN or passcode; or **2FA Auth Code** while the key vault is open; or **Vault passphrase**
with a code, which works any time and also opens the vault (use it if you forget the PIN).

**Wrong tries:** after 3, each waits longer, up to 5 minutes, and a restart does not reset the wait.

**Changing or turning it off:** in Settings, with your current PIN or passcode and, if you have a vault, a code.

The app keeps only an Argon2id hash of the PIN, never the PIN itself.

![The lock screen](../ui/help/img/lock.webp)

## 8b. Samantha's speech engine

Optional, and off until you turn it on. It lets Samantha say anything, not only the lines recorded for this manual, in
the same voice. It runs on your computer with no network and no key once it is installed.

1. Open **Settings**.
2. Press **Turn on and install**. The app downloads about 470 MB from fixed addresses (GitHub and the npm registry) and
    shows a progress bar and each step. Every file is checked against the hash built into the app before it is used.
3. Press **Hear her** to try it.

It takes about 420 MB on disk and about 800 MB of memory while she talks; it gives the memory back after 10 minutes
with nothing said. **Turn off and remove** deletes it. On Windows it needs the Microsoft Visual C++ runtime, which most
computers already have.

## 8c. Rust and Cargo

> **In short:** one tap installs Rust and Cargo with the official installer the app carries; agents on a Rust Mission can then build and test with Cargo.

1. Open **Settings** (or press **Install Rust and Cargo** on the Setup screen).
2. Press **Install Rust and Cargo**. The app checks the bundled rustup 1.29.3 installer against its pinned SHA-256,
   then runs it with fixed choices: no questions, the stable toolchain, the minimal profile plus rustfmt and clippy.
   rustup downloads Rust from static.rust-lang.org (a few hundred MB) and its lines show under a progress bar.
3. The card shows the Cargo version. rustup adds Cargo to your user PATH, so new terminals and agents find it.

With Microsoft's C++ build tools installed, Rust uses them; without them it uses its GNU tools, which need no Visual
Studio (inferred to build most Rust projects; some crates need the C++ tools). A Mission with a Cargo.toml (at its top
or in src-tauri/) is a Rust Mission: its crew's Build and Test agents may also run `cargo build`, `check`, `test`,
`fmt` and `clippy`, and nothing else of Cargo's. Rust and Cargo are in the Catalogue.

## 9. Updates

> **In short:** The app checks for updates by itself; only signed updates install, and the copy before is kept so you can roll back.

![Home, with the Updates card beside What needs you](../ui/help/img/home.webp)


**Check for updates** in the Menu checks at once (otherwise the app checks when it starts and then every 30 minutes),
opens Home and has the helper robot say whether you are up to date. Only signed updates install.

**Open source licenses** (Menu, About DreamSuite Harness Studio) lists every open source part the app and the web Admin
are built from, each with its version, its license and the full license text. The web Admin shows the same list from
the link at the bottom of its sign-in page.

The app checks GitHub when it starts, every 30 minutes, and when you come back to its window after 10 minutes away, for:

| What | From |
|---|---|
| DreamSuite itself | github.com/GoliathRulz/DreamSuite_HS releases |
| Amazing3D | github.com/GoliathRulz/Amazing3D tags |
| The rules package | github.com/GoliathRulz/Reactive_Harness_Engineering tags |
| Node.js, bundled inside the app | nodejs.org's release list (nodejs.org/dist/index.json), which marks security releases |
| Rust and Cargo, once installed | Rust's stable channel (static.rust-lang.org/dist/channel-rust-stable.toml) |

Each source, and what it watches, is on the Help page "Where updates and security alerts come from". Security
advisories for the packages the app is built from come from OSV.dev in the security scan (every 6 hours, and Scan now).

**Required security updates.** When a source marks a newer version as a security release, its update shows
**Required, security** in red, has no Later, and a red bar on every screen stays until it is installed. Node.js comes
inside the app, so its fix arrives as an app update, which is then Required too. Security's platform status counts it.
**Rust and Cargo** update with **Update** (the app runs `rustup update stable`, with its lines under a progress bar).

Each update offers **Install now** (Amazing3D and the rules package), **What's new** (its page) and **Later** (hides
that version until a newer one). For the app itself, **Update now** checks the owner's signature, installs and
restarts the app; anything running in the app pauses for about a minute. If you leave it, the app update installs by
itself when the screen is locked or at the next start.

**Install now** installs only when the release's file list carries the owner's signature and every file matches it.
A progress bar shows each step, and the copy before is kept. A release made before the owner's signing key was set
up (11 December 2026) is unsigned, and Install now refuses it, on purpose.

When an install finishes, its card closes itself into one line, "Update complete", in the same place. That line
goes away as soon as you change screens. If the app installed an update by itself (self-patching), the card refreshes
a moment later and shows the new version. If the update check itself could not reach the release page, the card keeps
the last good answer and says the check failed, so try again in a few minutes; it never says "Already up to date" when
it could not check.

**Roll back.** Security > Itself lists the installed Amazing3D and rules package updates: the copy in use and the one
kept before it. **Roll back to v...** puts the kept copy back in use, after checking its signature and every file
again (a copy changed on disk is refused and nothing switches). The version you left is put off, so self-patching
does not install it again; a newer release still comes. Press it again to go forward to the newer copy. The app
itself rolls back by installing an older build from its Releases page.

## 10. Your workspace folder

The workspace (default `Documents\DreamSuite`) holds your projects and the app's working folders. Change it from the
setup screen (**Change**) or Menu: the folder comes from Windows' own folder dialog, system folders are refused, and
once a vault exists the move needs a code. **Back to Documents** returns it to the default. What was in the old folder
stays there: move it yourself if you want it.

| Folder | Holds |
|---|---|
| `projects` | Your missions, one folder each (`projects/<id>`) |
| `kit` | The kit as installed into a project |
| `amazing3d` | The Amazing3D studio's models, once you switch it on |
| `runs` | Each run's record and log |
| `backups` | Copies the app keeps before it changes anything that matters |
| `quarantine` | Anything that failed a check, kept aside, never run |

The app works only inside the workspace: any path that leaves it, or passes through a link, is refused.

### Missions: many projects

![The Missions hangar (sample data)](../ui/help/img/missions.webp)

> **In short:** One mission is one project with its own folder, ship and GitHub repository; launch one from the open bay or start from a starter.

Each project is a mission, shown as a ship in its own bay under **Missions**, **Bays** in the side menu. A
mission has its own folder, `projects/<id>`, with its card in `.dreamsuite/mission.json` and a `MISSION.md` page the
app writes from it. The id comes from the name (Notes API becomes `notes-api`): lower case letters, digits and dashes.

- **Switch:** the mission picker in the toolbar shows the mission every screen is on. Choose **Switch Mission** on a ship, or pick it
  in the toolbar, and every screen switches. Stop the Admin Console first: it runs on one mission at a time.
- **Find work** by name, ID, purpose or repository. Combine setup, project type and GitHub filters. Clear filters returns to page one. The active Mission appears first. Each page shows up to ten matching Missions. The setup bar counts checklist steps, not development progress.
- **Capacity** defaults to 21 per workspace including paused work. Search Archived Missions and choose Bring back to restore a slot when room is available. In Admin, open Missions, Remote Mission requests, Mission capacity. An Owner or Admin with Mission creation rights can change the limit using 2FA. Linked PCs keep the last synced limit when offline. Lowering it preserves current work. Archive a different Mission before adding or restoring one if at capacity.
- **New:** choose Create a Mission in the open bay and pick how it starts (**Blank**, or a starter mission: **Hello Harness**, one function and
  its tests; **Captain's Log**, a private journal app with a small server on this computer only; **Asteroid Run**, a
  space dodge game whose rules are tested apart from its drawing; **Dream Street**, a hidden object game in a busy
  space base, night street or deep sea, with Samantha and the robot hiding in every level, whose lesson is one game working on
  every screen, then a Windows app with updates signed by the student's own key), fill in the name and purpose and press **Launch it**.
- **Start-up pack:** every new mission gets the AI's rules (`AGENTS.md`), the start-up checklist
  (`docs/STARTUP.md`), the documents to fill in (README, architecture, CI and CD, threat model, security), the code
  comment standard and a briefings folder. Nothing already in the folder is overwritten. A starter mission arrives
  with them filled in, plus working code and tests (`node --test` in its folder).
- **Launch checklist:** **Start-up** on a bay shows eight steps ticked from what is really in the folder: card, rules,
  GitHub repository, filled-in documents, security basics, checks, first briefing and your approval. Approval needs
  a 2FA Auth Code and waits until the other seven are done. Point your AI at the mission's `AGENTS.md` and
  `docs/STARTUP.md` first.
- **Training:** **Train with Samantha** on the launch checklist (or ask her about mission training) walks through
  a mission in eight short steps with examples from the starters.
- **Training on contracts and carriers:** **Train with Samantha** on the Contracts or Carriers tab (or ask her to
  train you on contracts) walks through contracts, the communication board, carriers and the five measures in eight
  steps, with examples.
- **An older project:** before Missions the whole `projects` folder was one project. The helper robot asks you to dock
  it: name it and press **Dock it as a mission**. The app renames (moves) each item into the new mission folder;
  nothing is copied or changed, and if one item cannot move, every item already moved goes back. Close editors,
  terminals and runs that have the project open first.

- **Bring in a project you already have:** in short, DreamSuite copies your project into a new Mission, checks it,
  and gives you the messages for your AI; your original stays exactly as it is. Press **Bring in a project you already
  have** in the open bay.

  ![Bring in a project: the old chat's message, then From, GitHub, Name and For](../ui/help/img/bring-in.webp)

  1. **If an AI chat already worked on it:** press **Copy message for your old chat** and paste it there. That chat
     writes `docs/HANDOFF.md` in the project (and pushes it, if the project is on GitHub): the goal, what is done and in
     progress, decisions and why, known problems, how to run and test it, and next steps, with no keys. That chat then
     stays for questions only, so two chats never change the same files.
  2. **Bring it in:** pick **A folder on this PC** (DreamSuite copies it, git history included; folders its tools
     rebuild, such as node_modules, Python environments and a Rust target, and links are left out) or **A GitHub
     repository** (Git on this PC clones it; for a private one, Git asks you to sign in to GitHub the first time). The
     name is the folder's or repository's own unless you type one. A folder inside the workspace, a drive's top, your
     whole user folder or a system folder is refused, and so is a project over 200,000 files or 4 GiB.
  3. **Read the report:** what came, what was left out, what it is built with (technology DreamSuite does not know is
     listed as "not tested by DreamSuite yet"), its top folders, the starter files added, and anything that needs your
     eye: files that usually hold a secret, possible keys (file and line only), and agent settings crew runs refuse.
     Nothing in the project is run. Where the project already had a file such as `AGENTS.md`, it is kept as it is and
     DreamSuite's version waits in `docs/dreamsuite-starter/` for your AI to merge.

  ![The report after bringing it in, with Copy message for your AI](../ui/help/img/bring-in-report.webp)

  4. **Start your AI on this PC:** press **Copy message for your AI** and **Copy folder**, open your AI in that folder
     and paste the message. It checks it has the dreamsuite-keys tool (and says whether it runs in the cloud or is not
     connected, with the fix), reads the handoff, then learns the project and writes its real architecture into
     `docs/ARCHITECTURE.md` (parts, flow, code map and a diagram, each statement naming its file, guesses marked).
     Where your project differs from DreamSuite's usual start, your project wins: its own tests, folders, branch names,
     hosting and style stay, and the harness fits around them. It runs your tests once as the starting point, works on
     a branch named `dreamsuite-setup`, and changes no code until you say yes. **Start Claude** on that Mission's bay
     offers the same first message later.
  5. **Undo:** archive and delete the Mission (Delete draft); the original was never touched.
- **GitHub:** every bay shows its mission's repository as a link that opens it on github.com. The app finds it in the
  project's own git settings (`remote "origin"`) and offers **Save**, or you paste its address in the bay, or give it
  when you launch or dock. Only github.com is accepted, and the app builds the address itself. The **?** beside the box
  has the robot explain it, with an **Open GitHub** button that opens GitHub's new repository page already filled in.
- **Start Claude:** every bay has a **Start Claude** button. The robot shows two Copy buttons: the instructions for
  that Mission (its name, folder, GitHub address, read `AGENTS.md`/`CLAUDE.md` and `docs/STARTUP.md` first, ask for keys
  only through dreamsuite-keys, ask for a new Mission with request_mission) and its folder. In the Claude app, make a
  Project with the Mission's name and paste the instructions; in Claude Code, Codex or Antigravity CLI, open the folder
  and paste them as the first message. A Mission is like a Claude Project: one goal, its own folder and rules.
- **An agent asks for a new Mission.** A connected agent can use `request_mission` to submit a plan. Review the
  request in Admin for a linked PC or in DreamSuite for a standalone PC. Keep your code out of chat.
- **The first visit** to the hangar has the robot walk through it once.
- **Missions in the side menu:** the Missions group under Home lists every Mission in a bay (the one on board has a
  dot), then Archived and Bin rows. Press a name to board it. Fold the group by its name.
- **Archive, Bring back and Delete draft:** Archive on a bay moves the Mission to Archived Missions with nothing moved
  or deleted; Bring back docks it again. Delete draft (archived Missions only) needs its name typed exactly and a 2FA
  Auth Code, and is refused while it is on board, has changes not committed or has commits GitHub does not have. It
  waits in the Bin for 30 days, where Restore brings it back archived; then the app removes it for good.

**Stack** (under the launch checklist) shows what the mission is built with. **Found in its files** lists what its
own files name (package.json, Cargo.toml, requirements.txt, pyproject.toml, go.mod, Dockerfile, render.yaml, GitHub
Actions workflows) and the file each came from; the app only reads them, runs nothing, and no AI is involved. **Use what
was found** puts them on the card. A project with no files yet picks a **Starting shape** (web game, web app with a
server, API, static site, desktop app); **Not sure: suggest one** picks one from the purpose words with a fixed word
list, not an AI, and says which word decided it. Only catalogue items go on the card (Node.js, three.js, PostgreSQL,
Render, GitHub, GitHub Actions, Resend, Tauri 2, LM Studio); anything else is marked outside the catalogue and left off
until it comes in through the new-tech path (Catalogue, below). Every change shows before and after and needs a 2FA Auth Code. The stack is written
into the card and `MISSION.md`. A starter mission reads its stack from its files when launched; a blank one waits for
you, and the launch checklist's first step stays open until it has a stack.

#### Parallel flight: compare an existing project

Open **Bays**, then **Existing project**. Pick a local checkout. If the project is on GitHub, use a clean clone. Keep the original workflow in charge.

DreamSuite reads your project locally. It looks for the origin repository, agent instructions, build files and automation. It never runs project scripts during comparison. Use a trusted checkout without links or existing DreamSuite state. Only one trial is active per workspace.

**Map crew.** Look for the jobs each agent actually does. Confirm suggestions against your handoff notes. Empty roles follow your normal Crew defaults. Review conflicting roles manually. An agent must be connected and permitted for that job. Changing saved roles restarts the comparison.

**Compare.** Need a test folder? Make a new practice copy in your workspace. It omits Git history and remotes. Review project settings and scripts before running anything. Copies stay on this device until you remove them.

Use the same revision, inputs and checks in both environments. Compare a stable output like a sorted test summary. Keep timestamps and personal data out. Run the proposed process separately with publishing disabled. Never copy production credentials into a test setup.

Only compare two passing runs. Save each result as a separate new file outside the checkout. Check that the source has not changed. Choose **Compare two files** and pick the original first. DreamSuite compares the bytes locally. It cannot tell if a test covered the right behavior. Investigate any difference before trying again.

**Decide.** Seven days never trigger a switch by themselves. Extend if you need more evidence. Keep the previous workflow available for rollback. Record a match each day for seven consecutive days. A difference or missing day breaks the streak. The latest match must be within a day. Recheck after the deadline if necessary.

Type the Mission name and a fresh two-factor code on this device to authorize a new copy. If the source changed, submit fresh evidence. Select the new Mission in Bays and verify the repository, roles and checks. Normal team policies and release approvals still apply. Coordinate stopping old jobs with their owner. To reverse course, stop new work and archive the copy. Reconcile later edits before returning to the original. Decline to leave the old workflow in place.


### Catalogue

> **In short:** The tech every mission may use; new tech comes in only by asking, three checks and your approval.

**Catalogue** (Workspace in the side menu) lists the tech every mission may use: Node.js, three.js, PostgreSQL, Render,
GitHub, GitHub Actions, Resend, Tauri 2 and LM Studio. Each page gives what it is, its licence, the pinned version,
hosts, ports, vault keys by name, where its changes are watched, and which missions use it.

New tech comes in through one path:

1. **Ask for new tech**: name, the mission that needs it, ecosystem (npm, crates.io, PyPI or Go), package, exact
   version, licence as an SPDX id, and why the catalogue does not cover it. Asking installs and allows nothing.
2. The app drafts its page from the request.
3. **Check it**: the licence must be OSI-approved; OSV must list no advisories for that exact version (one call to
   api.osv.dev); the asking mission's `docs/THREAT-MODEL.md` must have a row naming it.
4. **Approve into the catalogue** with a 2FA Auth Code, only when every check passed within the last day. It then
   counts as catalogue on every mission's Stack.

**Remove from the catalogue** is the same path in reverse: only once no mission's card uses it, with a 2FA Auth Code.
The nine built-in pages stay.

**Held by the harness:** saving a mission's stack (and making a starter mission) also writes `.dreamsuite/stack-check.mjs` and
`.dreamsuite/catalogue.json` into the mission and adds the suite `check:stack` to its `package.json` and
`harness.config.json`. Every precheck and gate then fails when the project's files name tech outside the catalogue (ask
for it through New tech), tech that is not on the mission card (save the stack again), or a version other than the one
the card pins.

### Contracts and the communication board

For phone review, link your PC to your own web Admin. Open a contract that needs you and choose Send to my web Admin for 2FA review. Enter your PC code only in DreamSuite. Confirm the request appears before you leave. On your phone, sign in to Admin with the account that paired the PC. Open Waiting for you, Work contracts. Check the device, Mission, scope, completion criteria and tests. Use your authenticator app and return to Admin to enter a fresh code. Never send a code in chat. Decline leaves the contract open. Approval waits for your connected, unlocked PC. Refresh until you see Applied on PC. Requests expire after 24 hours. A changed contract needs a new review.

You can also offer one precheck on a trusted, clean commit. To run it, choose Approve and run one precheck in Admin. The PC uses its local reporting key once. Check Runs for the result. Approving the contract alone does not run tests, assign crew, accept completed work or release anything.

To let the Captain assign helpers, open an agreed contract, choose Send to crew, select Captain, then turn on Allow Captain to assign helpers. Select the pinned roles you trust and confirm with a fresh code. The Captain can send this version to those helpers on the Team board. Sending the same order without helpers withdraws future delegation. Existing assignments remain.

**Give an AI a contract.** Agree to the decision. Open **Agreed** and choose **Send to crew**.
Check the role and assigned AI, then confirm in DreamSuite. The Team board holds a reference to this revision.
Keep secrets out of all shared fields. Private decision notes stay out of the assignment.
Ask the assigned client to use `check_messages` and report progress and evidence with `reply_message`.
In LM Studio, turn on dreamsuite-keys under the hammer first. The model must support tool calls.
For a local model without tools, use **Run with the crew** on the Team board with its assigned role.
Check the replies on the contract. Ready means the agent is asking for review. Only you can mark the contract done.
Reopen and agree again before sending a changed revision. If delivery fails, refresh and retry the same assignment.

> **In short:** Contracts are work that needs you; flags and Windows notifications tell you when; the board shows how your agents work together.

At startup choose **Open vault for work** or **Continue read-only**. The red banner reminds you to unlock the vault before protected actions. Reading does not grant any new permissions. Use the vault dialog for authentication and never paste codes into chat.

The five tabs are **Active Mission**, **Contracts**, **Communication board**, **Carriers** and **Crew**. A number on a tab,
on Missions in the side menu and in the window title says how many things wait on you.

**Contracts** are work that cannot be built without you: a choice, a key, an approval or an account. Each says what you
must give or decide, the scope, what done means, the checks and what it waits on, and lives in the mission's
`.dreamsuite/contracts.json`. Choose **New contract**. Give the decision a name and describe what someone must decide. Add scope, success criteria, checks and dependencies if known. Keep credentials in the vault. Save with 2FA; **Agree** (with your answer), **Mark done**, **Drop** or
**Reopen** it. Every save needs a 2FA Auth Code and adds a line to its history, which is never rewritten. Under it,
**From your agents** lists Team board items that wait on you; answer those on the Team board screen or in the Admin.

**Windows notifications:** when something new waits on you and the app is minimized, hidden or behind another window,
Windows shows "DreamSuite needs you" with the mission's name and a count, never the words of the contract. Turn them off
in **Settings**.

The **Communication board** shows how your agents work together: the kit Admin's Team board for the mission on board,
read only here. Summary bullets at the top (open items, how many wait on you, how many are between agents, tier 1
emergencies, what moved in the last 24 hours, the oldest open item, the busiest pair and agents quiet for 24 hours),
a who-talks-to-whom table, then every item with its kind, tier, status, evidence and the whole conversation. Search,
status, who, kind and Waiting on you narrow the list; it shows 20 a page and refreshes every 30 seconds while open.
**Answer in the Admin** opens the Admin, where replies and go-aheads are made behind its own sign-in and code.

### Carriers

A Carrier is a group of pull requests that travel through release checks together. Plan the group to find conflicts before merging. Changes to the release gate travel separately. Planning changes no branches and publishes nothing.

Choose **Ask AI to plan**. Review the draft, choose your agent and send it through the Team board. Ask the agent to identify blocked or draft changes, recommend groups and explain exceptions. Its reply is advice. Use the kit to check the proposed order.

Open **Choose pull requests yourself** and select **Load open PRs**. Search by number or title. Use **Load more PRs** to search beyond the loaded results. Select changes in order. **Land separately** puts a change in a group of its own. Run trial checks to see the Carrier list and shared files. Resolve conflicts, build the branch and run the full precheck. Choose **Use for verification** on the group, enter the branch and choose **Verify**. TIGHT means the newest default branch and every carried head are inside it with no conflict markers.

### The five measures

**Gate health** opens with the five measures for the last 7 days: efficiency (checks kept because nothing they read
changed), speed (runs inside their time allowance), accuracy (pull requests with no flaky check and no escape), quality
(default branch gate runs that passed) and security (security suite results that passed). Each shows its value, the
change on the week before and its target (50, 90, 95, 95 and 100 by default; set your own under `value` in
`harness.config.json`). **Watch** means it fell 5 points or more, or is falling within 3 points of its target; **Act**
means it is under target. Both also show on Home under What needs you, with what to do. A gain bought with another
measure is called out too.

### Mission releases

**Releases** (on the Missions screen, under the stack) lists the mission's own git tags named `<mission-id>-vX.Y.Z`,
newest first, read from its `.git` folder with nothing run. With a GitHub repository linked, each opens its release
page on github.com. Mission Control and Gate health already show the mission on board, from its own run book.

### Data and backups

![Data (sample data)](../ui/help/img/data.webp)

> **In short:** See the mission's run book, make sealed backups and prove each one with Test restore.

**Data** (Workspace in the side menu) shows what the mission on board keeps:

- **Run book:** the mission's `.harness-console/console.json` plus this machine's own run log, `.harness/runs.jsonl`
  (prechecks never sent to a console show too, each run once), read only. Counts of runs, passes, fails, gate runs and
  deploys (runner keys counted, never shown), and its runs 25 a page, newest first, filtered by kind, result, where it
  ran, or a search of branch, title, pull request, commit or check name.
- Automatic release backups keep the three newest distinct release exports for the selected Mission. DreamSuite checks every five minutes while the app and vault are unlocked and memory allows. It uses local GitLite releases and version tags. Fetch remote tags first. These sealed exports omit Git history, uncommitted work and files excluded from Git exports. Check the time and release under Data. Test restore verifies the files. Restore needs a fresh two-factor code and writes a separate copy. Manual and pre-change backups follow their own schedule. Keep a second drive and recovery sheet for disk loss.
- **Backups:** **Back it up now** copies the mission folder into `backups/<mission-id>/` with a SHA-256 for every file
  (node_modules, target, dist, .harness-local and links left out). A backup is also made by itself before every push,
  every crew job that writes and every roll back. The newest five are kept, plus the newest of each of the last 7 days
  and of each of the last 4 weeks. Each backup and its file
  list are sealed with AES-256-GCM under a backup key kept inside your vault, so the vault must be open to make, test
  or restore one, and a copy of the folder alone shows no names or contents. A new passphrase or a new 2FA setup keeps
  the same key; if the vault itself is lost, the recovery sheet (below) still opens them. Backups made before 0.1.49 are not sealed and still
  restore. **Test restore** unpacks
  one beside it, checks every file and removes it again, and records the result. **Restore into quarantine** needs a
  2FA Auth Code and never overwrites: it unpacks into `quarantine/restored/` for you to copy back what you need.
- **Backup safety:** three things that keep backups safe when something bigger breaks. **Copy on another drive:** type a
  2FA Auth Code and press **Pick the copy folder**; pick a folder on a second disk or a USB drive (the same drive as the
  workspace, or a folder inside it, is refused). The app makes `DreamSuite-backups/` there and, after every backup,
  makes `<mission-id>/` in it hold exactly the kept backups and their record, still sealed. **Stop the copy** needs a
  code too; what was copied stays. **Weekly test restore:** after a backup with the vault open, the newest backup is
  test-restored in the background when it was never tested or last tested over 7 days ago. **Recovery sheet:** **Show
  the backup key** (a 2FA Auth Code) shows the key once as 16 groups of four plus a four-character check, with **Print
  the sheet**; it hides itself after two minutes and the showing goes in the audit log. Keep the sheet away from the
  PC; never photograph it, save it in a file or paste it in a chat. **Lost the vault? Restore with the recovery
  sheet** takes a backup and the typed key (a typo is caught by the check) and restores into `quarantine/restored/`.
- **The app's own data:** the app data folder's files and folders by name and size only; the vault is never read.
- **Clean up:** every 6 hours and on **Clean up now**, only what can be made again goes: temp folders a stopped check
  run left (a day old), local branches already merged into main (`git branch -d`, which refuses unmerged work), and
  Rust `target/` folders over 10 GB. Unmerged branches stay; ones untouched for 30 days are listed. Under 5% free on
  the workspace drive, crew jobs and roll backs wait. For GitHub's copies, turn on GitHub's **Automatically delete
  head branches** setting.
- **Live site watch:** save the Mission's live address (https, a public name). After a deploy the app makes (Deploy to
  Render), it checks the site every 30 seconds for 15 minutes; **Watch it now** starts the same watch after a host's
  own deploy (Render deploys on every merge). Any answer 200 to 399 counts as up. Three failed checks in a row mark it
  **failing**: a Windows notification if the app is not in front, the robot, and **Roll it back**, which takes you to
  Roll back a release. A full 15 minutes with the site up marks it **healthy**. The last ten watches are listed.
- **Open the live site** (on Live site watch, once an address is saved) opens it in your browser.
- **Your own desktop app:** a 2FA Auth Code and **Add the desktop app** put the Mission's pages in their own Windows
  app that updates itself, only with updates you signed. The app writes a `src-tauri` folder, `tools/pack-desktop.mjs`,
  `desktop/` (the version line and Update bar), a release workflow and `docs/DESKTOP.md`, which walks you through your
  own signing key; it adds scripts to `package.json` and lines to `.gitignore`, and never replaces a file you have. A
  Mission with a `src-tauri` folder already, or an API, gets no part. If a build step makes your pages, write
  `desktop.json` with `{ "root": "dist" }`. The window can do three things only: show its version, check for an
  update, and install one you pressed **Install** for.
- **Roll back a release:** pick one of main's 15 newest changes, enter a 2FA Auth Code, press **Roll it back**. The app
  backs up, makes `rollback/<id>`, undoes the change there with a new commit (main never rewritten, no force push) and
  runs the full local check. Green: push it and open a pull request; the gate checks it again. A change later work
  builds on cannot be undone cleanly: the app stops and leaves everything as it was.

**Ports:** every mission holds its own block of ten local ports in the dynamic range (49152 to 65535, RFC 6335),
starting at 49160 and given in order, so two missions never clash. The block shows on the launch checklist and in
MISSION.md; How it runs locally offers its first port and refuses any port outside it. Everything binds to 127.0.0.1.

### Data connection (Databricks or Snowflake)

The Data screen's **Data connection** card lets the Mission's agent read the team's Databricks SQL warehouse or
Snowflake account, read only:

1. Pick **Databricks SQL warehouse** or **Snowflake**, type the host (`...cloud.databricks.com`,
   `...azuredatabricks.net`, `...gcp.databricks.com` or `...snowflakecomputing.com`), the warehouse (for Snowflake also
   a read-only role), and if you like a catalog or database and a schema.
2. Type your 2FA Auth Code and press **Save**. Removing it needs the code too.
3. Add the token to the Key vault as `DATABRICKS_TOKEN` or `SNOWFLAKE_TOKEN`. Use a token tied to a role that can only
   read.
4. Press **Connection check**: it runs `SELECT 1` and says what came back.

The agent's `data_query` tool runs one SELECT, WITH, SHOW, DESCRIBE or EXPLAIN and gets at most 200 rows. Each query
shows on the approval card for your 2FA Auth Code, or tick the box to let that agent query for 30 minutes. Writes and
several statements are refused on the PC. The token never reaches the agent; the rows do, and so the AI service it runs
on. See docs/DATA.md.

## 11. How the app keeps you safe

> **In short:** Keys sealed, a fresh code for every sensitive step, agents that never see a key, nothing listening beyond this computer, signed updates only.

![The security badges: each one way the app keeps you safe](../ui/help/img/badges.webp)


Security is a key part of DreamSuite, not an add-on. The shields at the top of the Security section and the Key vault
sum it up; here is what each part does. Every claim here is what the app really does today; the full list, with what
each guard does not cover, is in [THREAT-MODEL.md](THREAT-MODEL.md).

**Your data**
- Keys live in an encrypted vault on your computer: AES-256-GCM, under a key made from your passphrase with Argon2id
  (64 MiB of memory, 3 passes), so a copied vault file is useless without the passphrase.
- Opening the vault, adding or removing a key, and allowing an agent request need a fresh 2FA Auth Code from your
  authenticator app; no code works twice, wrong tries wait longer each time, and the vault shuts after 15 minutes idle.
- Windows Hello is the optional quick way in, and still asks for a 2FA Auth Code every time.
- Recovery codes are kept only as fingerprints inside the sealed vault.
- A key's value goes in and never comes back to the screen.

**The app itself**
- The window can only call the commands listed in the app; it has no file, shell or network access of its own, and
  commands take no paths, programs or flags from the window.
- Every kit file is checked against a list built into the app before every run; one changed file and nothing runs.
- Updates to the app, Amazing3D and the rules install only with the owner's signature and every file matching.
- The app checks its own files every 30 minutes and scans itself, its open source packages (against the OSV
  vulnerability database) and your runs every 6 hours, and restarts a stopped service by itself.
- The optional screen lock locks after 30 minutes with no input; your runs keep going.

**Operations and your agents**
- Agents never see a key. They ask the app, you allow it with a 2FA Auth Code, the app opens the one key for that one
  run, and everything sent back has the key, and anything shaped like a key, taken out.
- Agents can ask for five fixed actions only; pushing to main, master, the default branch or a protected branch is
  refused, and so is a force push.
- Every request is written to an audit log that the app only adds to.
- Connect changes only the app's own entry in an agent's settings, keeps a backup of the file, and Disconnect and
  uninstalling take it out again.

**Network**
- The Admin and the agent bridge listen on this computer only (127.0.0.1); the bridge needs a random token.
- The app talks only to fixed addresses over HTTPS: GitHub (updates, pushes, pull requests), Render (your deploy
  hook), Resend (test email), the OSV database, the weather service and the fixed download places of the optional
  speech engine.
- Run files are scanned for leaked keys; a finding names the place, never the key.

**Your website and deploys**
- Deploys use your Render deploy hook, which can only start a deploy of that one service, never an account-wide key.
- A GitHub token you make can be limited to the repositories and permissions the app needs (Contents and Pull
  requests).
- Every deploy and push needs your 2FA Auth Code at the moment it happens.

### Security badges

> **In short:** Each badge on Security stands for one way the app keeps you safe; press one and Samantha reads it.

At the bottom of the Security section, a badge stands for each thing DreamSuite does to keep you safe. Press one and
Samantha shows it in her chat, says its name, then reads what that area of security does; Ctrl K finds them too. The words are the same everywhere (ui/badges.js, held equal to Help by a test).

| Badge | What it means |
|---|---|
| **Vault Sealed** (AES-256-GCM) | Your keys are sealed on this computer with AES-256-GCM, the same encryption web browsers use to keep connections private. Without your passphrase, the vault file is only noise. The vault is one file in the app's own data folder. Every save seals it again under a fresh random number, and its header, which holds the settings and the salt, is sealed in too, so a file someone has changed refuses to open rather than opening weaker. An open vault locks itself after 15 minutes without use, and your keys are wiped from memory when it does. |
| **Slow to Guess** (Argon2id) | Your passphrase is stretched with Argon2id, using 64 megabytes of memory for every try. That makes each guess slow and costly for anyone trying to break in. Argon2id is the passphrase stretching method in RFC 9106, the internet standard for it. DreamSuite uses that standard's second recommended setting: 64 megabytes, 3 passes and 4 lanes, with a fresh random salt for every vault. The memory each try needs is what slows down the graphics cards attackers use to guess in bulk. |
| **Two-Factor Guard** (2FA every time) | Opening the vault, changing a key and allowing an agent each need a fresh code from your authenticator app. No code works twice. The codes are the standard 6 digit, 30 second codes any authenticator app makes, and the secret behind them is kept inside the vault. After 3 wrong tries, each new try waits longer, up to 5 minutes. If you lose your phone, a recovery code and your passphrase let you set up a new authenticator. |
| **Quick, Still Guarded** (Windows Hello) | Windows Hello makes opening the vault quicker, and the 2FA Auth Code is still asked every time. Windows Hello keeps its key in this computer's security chip where one is present, and only your face, finger or Windows PIN can use it. It unlocks the vault's own sealed key, so your passphrase is never stored, and the security chip, not the app, locks out wrong tries. It is the same method KeePassXC uses for its Windows Hello unlock. |
| **Keys Never Leave** (agents never see one) | Your agents ask, and the app uses the key itself, for that one run. Anything shaped like a key is taken out of what goes back, so an agent never sees a key. An agent can only pick an action from a fixed list, and it sends nothing else: no key, command, path, address or flag. You confirm each action in the window with a code, or approve that agent for 30 minutes. Every action is written to an audit log that is only ever added to, shown on Security, and three refusals in a row pause that agent until you resume it. |
| **Signed Updates Only** (owner signature) | The app, Amazing3D and the rules update only when the owner's signature and every file check out. An unsigned or changed update is refused. App updates carry a signature the app checks against the owner's public key, built into the app. Amazing3D and rules packages carry a signed list of every file's fingerprint: the signature is checked first, then every file must be on the list and match it, with nothing extra. The copy you had before is kept. |
| **Stays Home** (this computer only) | The Admin and the agent bridge listen on this computer only, never on your network. The Admin Console runs on this computer's own address, 127.0.0.1, on a free port, and no keys are passed to it. Agents reach the app through that same local address with a token the app makes fresh each time it starts. Nothing on your network or the internet can reach either one. |
| **Sealed Window** (fixed commands) | The window has no file, shell or network access of its own. It can only ask the app for a fixed list of commands, and none of them takes a path or a program from the page. The page you see is walled off from your system by the app's permission list. It has no file system, shell or network plugin, and it cannot open links on its own. A folder is always picked in the system's own folder dialog, never typed in by the page, and the Admin Console opens in a separate plain window with no permissions at all. |
| **Always Watching** (scanned every 6 hours) | Every package the app is built from is checked against OSV, the public vulnerability database, every 6 hours. Only names and versions are sent. There are three scans. The app checks its own files against their fingerprints, asks OSV, the open source vulnerability database run by Google, about every package version it is built from, and searches what your harness writes for anything that looks like a key. A finding names the file, the line and the kind of key, never the key itself. |
| **Self-Healing** (restarts with care) | If the Admin or Samantha's voice stops, the app starts it again, waiting a little longer each time. Your key vault is never repaired by the app, only reported. A stopped service is started again after 1 second, then 2, then 4, and so on, up to 60 seconds. After five stops in ten minutes the app stops trying and tells you on Security, so a broken service never spins. Every stop and restart goes in a short health log, which never holds a key. |
| **Strict by Default** (never loosens itself) | The harness only ever makes a check stricter by itself. Loosening a check is always your call. When your harness finds a flaky check, or a problem that slipped past a precheck, it can only make things stricter: a check that let a problem through runs in every precheck for 14 days, and a flaky check is cleared only after 10 clean passes on 3 versions of the code. It never skips, switches off or loosens a check. A change that loosens one is named before its label and needs your go-ahead and a second reviewer. |

## 11b. Section 508: checking your Mission

![The Section 508 screen with its gate switch](../ui/help/img/s508.webp)

AccessMaster is a separate web accessibility lab. Open Section 508 and expand AccessMaster. Copy the address into your browser. Try the sample or download the local client. Keep reports private and confirm suggested fixes by hand. Your Mission gate still runs separately.

Section 508 is the US rule that federal technology must be usable by people with disabilities; it points at WCAG 2.0
Level A and AA. DreamSuite checks a Mission against it with the Harness Kit's Section 508 gate. It says tested
against, never certified: no tool can certify Section 508.

- **Turn it on:** board the Mission, open **Section 508** under Quality and tick the switch. The app adds the gate to
  the Mission's checks (the device review's screens when there are some) and never writes over your files. The Mission
  needs `npm i -D playwright axe-core` and `npx playwright install chromium` once. Off keeps every file and report.
- **Run a check:** the switch schedules future checks. To test now, run `npm run check:508` in the Mission folder
  after setup, then select **Refresh results**. No report means there is no saved result. Match the build and date
  before relying on a previous pass. The summary separates automatic tests from manual review.
- **After a run:** the screen shows passed or failed, what to fix, and how many fixes went to your AI and how many wait
  for a person (`s508-report/fix-contract.md`).
- **The manual list:** seven checks only a person can make, such as a real screen reader pass. Type your name and press
  Tick on each one you checked; it is kept for that build.
- **Badges:** ten designs, made only from a run that passed with all seven items ticked. Each names its run.
- **On the web Admin:** a linked PC sends the latest run with its sync. The **Section 508** page keeps each run exactly
  as sent, checked by its SHA-256, shows who ticked each item, prints, and makes badges for a run that earned one.
  docs/SECTION-508.md has the whole flow.

## 12. Updating and uninstalling

> **In short:** Install the newer version over the old one and everything stays. Uninstall asks whether to keep your data and your settings.

- **Updating the app:** run the newer installer over the old one; your workspace, vault and settings stay.
- **Uninstalling:** Menu, **Uninstall**. Two checkboxes, both ticked to start: **Keep my data** (the DreamSuite
  workspace folder with your projects, runs and backups, and the encrypted key vault) and **Keep my settings** (screen
  lock, weather town and the app's other choices). Untick one and that part is deleted. Type UNINSTALL (and a 2FA Auth
  Code if you have a vault); the app closes and Windows' uninstaller finishes. The dreamsuite-keys entries the app added
  to your agents' settings are always removed, so no agent tries to start a program that is gone; the rest of those
  files stays as it is. Uninstalling from Windows Settings, Apps, Installed apps asks the same two questions as Yes or No.
  A silent or passive uninstall keeps both. Updates never remove anything.

## 13. Troubleshooting

> **In short:** Find the message you see in the left column and do what the right column says. Most install faults are fixed by reinstalling from the release page.

![What to do when something goes wrong: read the message, find it here, do what it says, try again, and reinstall if it still fails](../ui/help/img/fix-steps.webp)

| What you see | What to do |
|---|---|
| SmartScreen blocks the installer | Section 2: More info, Run anyway, only for the official release file |
| "A kit file failed its check" | Reinstall from the release page. If it fails again, something on the computer is changing that file (a security tool or sync program) |
| Setup lists "0 of 0 steps" | Update to the newest build; older builds had a Windows path bug |
| Install now says the release is not signed | Expected for a release made before the signing key was set up; wait for the next signed release |
| The lock screen will not take my PIN | Use **Vault passphrase** with a code. After 3 wrong tries each waits longer |
| The speech engine "did not start" | On Windows, install the Microsoft Visual C++ Redistributable (x64) from Microsoft, then press Hear her again |
| An app update downloads, the app closes and comes back on the old version | Fixed in 0.1.57: the app now stops its Admin and speech engine before handing over to the installer, and the installer stops anything still running from the install folder (left by an older version, or a copy an agent started). If it still happens, close Claude, Codex or Gemini first, then use Check for updates again |
| An app update downloads, the window closes and nothing else happens | Windows Smart App Control blocked the installer, because test builds are not signed yet. Download the installer from the release page and run it by hand, or wait for signed builds ([code signing policy](CODE-SIGNING-POLICY.md)). Turning Smart App Control off removes a real protection for every program, so leave it on if you can; Microsoft's [Smart App Control FAQ](https://support.microsoft.com/windows/smart-app-control-faq-285ea03d-fa88-4d56-882e-6698afdb7003) says recent Windows updates let you turn it back on without a reset when optional diagnostic data is on |
| The first test stops with "Checkout bytes differ from committed line endings" | Fixed in the next build: on Windows, earlier builds wrote mission files with CRLF line endings. The Run the first test step now puts back files whose only change is the line endings before the check (the kit's own repair, which refuses real edits), and new missions carry a `.gitattributes` that keeps LF. Press Try again |
| Send it up: GitHub does not show your repository to your key | Make a new key with the popup's button, pick the repository under Only select repositories, keep it in your vault (it replaces the old one), press Send it up again |
| Send it up: a key may not create or update a workflow | The key needs Workflows: Read and write. Make a new key with the popup's button (it fills that in) and keep it in your vault; nothing reached GitHub, so retrying is safe |
| Drive storage is yellow or red | Under 10% (yellow) or 5% (red) free on the workspace drive: free space or move the workspace |

## 14. Coming next

Planned, not built yet: for VR, the app noticing a connected headset and showing the VR switch up front, and later a room-scale
view through Meta Horizon Link.

## Credits

Built on the Harness Kit and Reactive Harness Engineering (Apache 2.0). RHE was founded by Michael Frenchik. Amazing3D
(Apache 2.0) from github.com/GoliathRulz/Amazing3D. Samantha's voice: Kokoro 82M (Apache 2.0); the optional speech engine
also uses ONNX Runtime (MIT) and eSpeak NG (GPL-3.0-or-later) through phonemizer (Apache 2.0). The landscape banners and Samantha's look, poses and portrait were made for
this app with Google's Gemini image model at the owner's request; the app itself makes no pictures.

## Authorize work while DreamSuite is locked

Use a paired full PC with DreamSuite screen lock configured. On an agreed contract choose **Prepare remote work** with a fresh PC code. Only use a clean, trusted commit. Project tests run as your operating system user. Review the tests and dependencies first. Leave DreamSuite running on the same Mission.

In **Admin > Devices**, find the PC and wait for **Set up** and a recent contact. Lock DreamSuite. Within 24 hours, check the device, Mission, contract and commit on your phone. Choose **Authorize work** with a new Admin code. A single local precheck can start within 15 minutes while the app is locked and idle. The vault stays closed. No reporting key, push or deployment is included.

Use **Turn off remote authorization** with fresh 2FA before pickup to cancel. A claimed job may already be running. If contact stops, check the PC before relying on a result. Restarting clears the PC permission. To repeat, prepare a new order locally. Security Officers can check device states in their protected view. A Runner Pack cannot accept this order.

## Private Test Lab

A Mission Tester invited to a specific browser build can open it from **Requirements > UAT**. Expand the story, check the build and choose **Open test build**. Use sample data. Send feedback on the original tab. Mark each criterion separately. A failed check with a note creates an Inbox bug. Acceptance and production release are separate. Ask your administrator to configure the private preview host first.

## Lost phone or new authenticator

On a trusted computer, open your own Admin sign-in page. Choose **Lost or replacing your phone? Set up a new authenticator**. Enter your account name, passphrase and one unused Admin recovery code. Scan the new QR code with the replacement authenticator, save the replacement recovery codes offline and confirm the new code. The old authenticator, old recovery codes and previous sessions stop working. Never paste codes into chat. A PC vault has its own recovery process.

If your phone is missing, also open **Admin Home > Phone notifications and lost phone > Lost phone? Secure my account**. Confirm with a fresh Admin code. This keeps this browser session and paired computers, removes your phone alerts and unused pairing codes, signs out your other Admin sessions and withdraws outstanding device work. Check Devices and your contract history for work already dispatched. This cannot erase a phone, recall a delivered alert or stop work already running. Review activity, change a possibly exposed passphrase and enable alerts again only on trusted phones.

## Renew an inactive computer

When your team enables inactivity rules, Admin Devices shows the next pause or archive date. Paired PCs and runners stay active through successful sync. The suggested schedule pauses after 30 idle days and archives at 90 total days. Look for a reminder during the final week. Before a pause, sync the PC. After a pause, choose **Renew device** with fresh Admin 2FA. Review any cancelled work before requesting it again. After archive, use **Add a device** and a new pairing code. Your account and project files remain intact.

On a device card, **What changed? Check crew lessons** compares its latest report with the current rules. A confirmed match shows the rules reached that computer. It cannot tell you whether an AI followed them.

## Chroma and the private art library

Search **Admin > Missions > Enterprise art library** before making a new piece. Shared means approved for your organization. Review its source and usage rights before downloading. A download records retrieval for the selected Mission. It does not prove usage or savings. Keep your common assets separate.

On your PC, enable Amazing3D. Choose an editing AI for Art director and use **Run with the crew** on your Team board item. Select **Work in Amazing3D on this branch** and confirm with a fresh code. This gives the worker the same Mission editing capabilities as Build. Only use a trusted Mission and tools. Local chat-only models can advise. Your client's sandbox, installed scripts and Blender determine which actions can run. Inspect the result in Amazing3D. Check the original, PC and phone models separately, including motion and performance. Keep each set and its usage rights in the local model library.

![Enterprise art library with a sample shuttle and the submission controls](../ui/help/img/private-art.webp)

Only an administrator can enable storage for an established production Mission. Solo work, experiments and prototypes stay local. Upload is deliberate. Select only final files you have rights to store. Remove embedded private details. Submit an image or three distinct self-contained GLBs with a fresh code. Exact matches stop before transfer. Similar images, uncertain matches, missing AI reviews and model sets require review. Optional automatic acceptance applies only to distinct screened images in this Mission. A different administrator verifies quality and rights before approving enterprise reuse. Withdrawal stops new retrievals. Prior downloads remain with their recipients.

Chroma checks provenance and prepares the variants. Sentinel reviews the security evidence. Admin needs a clean scan of each file before the library can list it. A second scan precedes approval. Incomplete uploads expire after 24 hours. If you see a scanner warning, keep the original local and contact Security. A clean result cannot guarantee safety. Practice with fictional files in University course 22, Private art and crew handoffs.
