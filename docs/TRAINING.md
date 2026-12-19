# DreamSuite Harness Studio: Training Course

Seventeen lessons, about five and a half hours in all, from a first look at the studio to watching the harness catch a broken change
and pick only the checks a change can reach. Two sample projects come with the repository, in `samples/`. Every
command and every output quoted here was run on the samples with the kit this app carries (December 2026); where your
output differs in a small way (times, dates, run ids), that is expected.

The User's Manual is [USER-MANUAL.md](USER-MANUAL.md). Both are in the app's Help, word for word: press Play lesson on
a lesson there and Samantha teaches it one step at a time.

## What you need

- DreamSuite Harness Studio installed (User's Manual, section 2).
- **Node 20 or newer** and **Git** on your computer, for running the checks in the sample projects. Check them in a
  terminal with `node --version` and `git --version`.
- A copy of this repository. On its GitHub page press **Code**, then **Download ZIP**, and unzip it, for example to
  `D:\DreamSuite-training`. It holds the samples (`samples/`) and the same Harness Kit the app carries (`kit/`).
- An authenticator app on your phone.

In the commands below, `D:\DreamSuite-training` is where you unzipped the repository. Use your own path.

## Lesson 1: Find your way (15 minutes)

**Goal:** know where everything is, and find any rule or release in seconds.

1. Open the app. Read the status bar at the bottom: engine, workspace, vault, lock, versions.
2. Click each group name in the side menu to fold and unfold it. Press the arrow at the top of the menu to make it
    slim, then widen it again.
3. Press **Ctrl K** and type `gate`. Use the arrow keys and Enter to open **Gate health**.
4. Open **Rules**. Type `secret` in its search box. How many rules match, and in which areas? Open one and read it.
5. Click an area button to narrow the list, then **Clear search and filters**.
6. Change the page size under the list to 50, then back to 20.
7. Open **Releases**. Press **Steps by hand**, then **Says how to roll back**. Open the newest release that matches and
    read its by-hand steps.

**Check yourself:** you can find a rule by its id in under ten seconds with Ctrl K.

## Lesson 2: Keep it safe (20 minutes)

**Goal:** make the key vault and turn on the screen lock.

1. Press the padlock in the toolbar. **Make your vault** with a passphrase of at least 12 characters. Store the
    passphrase in your password manager: there is no way to recover it.
2. Scan the QR code with your authenticator app and type the 6-digit code.
3. Add a practice key: name `PRACTICE_KEY`, any value, and a fresh code. Notice that the value never comes back to the
    screen; only the name is listed. Remove it again.
4. Open **Settings**. Pick a PIN of 6 to 12 digits (try `123456` first and see it refused). Type it twice, add a code
    from your authenticator app, and press **Turn the lock on**.
5. Press **Lock now**. Open the lock with your PIN.
6. Lock it again and open it with **Vault passphrase** and a code: this is how you get in if you forget the PIN.

**Check yourself:** the status bar says "Vault: open" and "Lock: on". You know the three ways past the lock.

## Lesson 3: Your first harness (sample 1, hello-harness, 30 minutes)

**Goal:** install the harness on a project, run its checks, and watch it catch a broken change.

`samples/hello-harness` is a tiny greeting library with six tests. Work on a copy, so the sample stays clean.

1. Copy the sample and make it a git repository:

    ```
    cd D:\DreamSuite-training
    xcopy /E /I samples\hello-harness D:\training\hello-harness
    cd D:\training\hello-harness
    git init -b main
    git add -A
    git commit -m "Start"
    ```

2. See what the kit would write, without changing anything, then install it:

    ```
    node D:\DreamSuite-training\kit\install.mjs --target . --dry
    node D:\DreamSuite-training\kit\install.mjs --target .
    ```

    It adds `harness/` (the kit's own folder), `harness.config.json`, the gate workflow, `CLAUDE.md`,
    `PROJECT-LESSONS.md` and nine `harness:` scripts in `package.json`.

3. Prove the kit works on this computer:

    ```
    npm run harness:selftest
    ```

    It ends with a line like `408 passed, 0 failed`.

4. Tell the harness which checks this project has. Suites are npm scripts whose names start with `check:`. The sample
    already has `check:unit`. Open `harness.config.json` and set:

    ```json
    "suites": ["check:unit"],
    ```

    Commit it: `git add -A` then `git commit -m "Install the harness"`.

5. Make a change the way an agent would, on a branch of its own:

    ```
    git switch -c say-hi
    ```

    In `src/greet.js`, change `Hello, ${who}!` to `Hi, ${who}!`. Commit it: `git commit -am "Say Hi"`.

6. Run the precheck, the free local run of the checks the gate would run:

    ```
    npm run harness:check -- --why
    ```

    It picks `check:unit` because it read `src/greet.js`, which changed, runs it, and ends with
    `FAIL: 0 passed, 1 failed`: two tests (`greets a name`, `trims the name`) expected "Hello". The harness stopped a
    broken change before it reached the gate.

7. Fix it the right way: either change the tests too (if "Hi" is what you want) or change the code back. Commit and
    run `npm run harness:check` again until it says `PASS`.

8. Write the lesson. Open `PROJECT-LESSONS.md` and add under Rules, for example:

    ```
    - **HH-1:** a greeting change updates its tests in the same commit. Happened 2026-12-11, precheck run on say-hi:
     two tests expected "Hello". Held by check:unit.
    ```

**Check yourself:** you can say what the precheck ran, why it chose it, and where its record is
(`.harness/runs.jsonl`).

## Lesson 4: Only the checks a change can reach (sample 2, notes-api, 30 minutes)

**Goal:** see the harness pick suites by what they read, and keep a pass when nothing it read changed.

`samples/notes-api` is a small notes API with two suites: `check:notes` tests the store (`src/notes.js`) and
`check:api` tests the HTTP server (`src/server.js`, which uses the store).

1. Copy it, make it a repository and install the kit, as in Lesson 3 steps 1 to 3, in `D:\training\notes-api`.
2. In `harness.config.json` set `"suites": ["check:notes", "check:api"],` and commit.
3. Run every suite once, so the harness learns what each one reads:

    ```
    npm run harness:check -- --all
    ```

    `PASS: 2 passed, 0 failed`.

4. On a branch, change only the server: in `src/server.js` change the words `Not found` to `Nothing here`. Commit, then:

    ```
    npm run harness:check -- --why
    ```

    It runs **1 of 2 suites**: `check:api`, because it read `src/server.js`. `check:notes` never read that file, so it is
    not run. On a large project that is where the time and money go.

5. Now change the store: in `src/notes.js` change `1 to 80 characters.` to `1 to 80 characters long.` Commit and run
    the same command. Both suites run, because both read `src/notes.js`.

6. Run it once more with `--dry`, which shows what it would do without running anything:

    ```
    npm run harness:check -- --dry --why
    ```

    Both suites say **kept**: they passed on this computer and every file they read is unchanged, so they are not run
    again.

**Check yourself:** for any file, you can say which suites a change to it would run, and why.

## Lesson 5: Updates and the line (15 minutes)

1. On **Home**, read **What needs you** and **Updates**. If an update is listed, open **What's new**, then choose
    **Later** and see the toolbar's count go down. Later hides only that version.
2. Read the stations of **The line** on Home: Ask, Contract, Build, Precheck, Gate, Merge, Deploy, Smoke. Lessons 3 and
    4 were the Precheck station. Open Help, **Every step, explained**, and follow the harness flow chart from "a person
    asks" to "lesson, rule and check".
3. Ask Samantha (Help, her picture): "what does the precheck do" and "how do I open the lock if I forget my PIN".

## Lesson 6: Contracts, the board and carriers (20 minutes)

> **In short:** answer a contract, read the communication board summary, then plan and verify a carrier.

![A sample phone review shows the contract scope and the separate choice to run one precheck](../ui/help/img/contract-phone.webp)

**Practice a locked check.** Prepare remote work for a trusted, agreed training contract. Confirm Set up in Devices. Lock DreamSuite. Turn off remote authorization before pickup. Verify Off and no new run. Prepare again and authorize one check. Compare the result with the PC and ask a Security Officer to verify the decision.

**Practice UAT.** In Test Lab, open an invited sample game. Record one failed check with a note. Find the bug, retest the next build and verify the outcome.

**Phone practice with a sample contract.** Use a training PC paired to your own Admin. Send an open contract for review with your PC code. On your phone, open Admin Home, then Waiting for you and Work contracts. Check the PC, Mission and scope. Switch to your authenticator and enter a fresh code in Admin. Decline and check that the work stays open. Submit again and approve the scope alone. Refresh until the PC confirms it. No tests should start. Offering one precheck requires trusted committed code and a separate choice on the approval screen. A pass never authorizes release. Never send a code through chat.

1. Open **Missions**, board a mission, and open **Contracts**. Press **Train with Samantha** for the guided lesson, or
    go on by hand.
2. Press **Write a contract**: title "Give the deploy hook", what you must give "RENDER_DEPLOY_HOOK in the key vault",
    done means "a test deploy works". Save it with your 2FA Auth Code. The Contracts tab, Missions in the side menu and
    the window title now show a count, and Home lists it under **What needs you**.
3. Type an answer under **Your words**, a fresh code, and press **Agree**; then **Mark done**. Open its history: every
    save is a line, never rewritten.
4. Open **Communication board**. Read the summary bullets first, then **Who talks to whom**. With no Admin Team board
    for the mission yet, it says so: it starts when the Admin runs for the mission and the first item is posted.
5. Open **Carriers**. In a mission with open pull requests, type them in the line's order and press **Plan carriers**:
    each carrier shows as one pack, with any conflicts in red. Settle a conflict on its own branch, then plan again.
6. Merge the carried pull requests onto a carrier branch, run its full precheck, then type the branch under **Verify**.
    **TIGHT** means ready for its label.
7. Open **Gate health** and read **The five measures**: each against its target, with Watch and Act also on Home.

## Lesson 7: Runs, suites, speed and the line (15 minutes)

> **In short:** after Lesson 3's broken change, find it in Runs, see its check in Suites, read Speed and The line.

1. Open **Runs** (side menu, Runs group). Set **Result** to **Fail**. The broken change from Lesson 3 is on top. Press
    it: the drawer shows check:unit failed first, with its last lines. Press **Train with Samantha** for the guided
    lesson, or go on by hand.
2. Open **Suites**. check:unit shows one pass and one fail. Set **Show** to **Flaky**: none yet, which is right, since
    it failed only on changed code.
3. Open **Speed**. Each bar is a run; the short line over it is its allowance. With only two runs there is no usual time
    yet, so no allowance is drawn: it appears after three timed runs of a check on this computer.
4. Open **The line**. With no pull request yet, each local run is filed under its commit. Once a pull request runs its
    gate, its row shows each station it reached.
5. Open **Amazing3D**, pick **character**, and search **face**. Press a rule to see what holds it.

## Lesson 8: The Rules studio (10 minutes)

> **In short:** give your AI feedback on a rule, propose a tighter wording, and see why a loosen waits for you.

1. Board **hello-harness** in the Hangar, then open **Rules**. Search **phone** and open a rule about checking on a
    phone. Press **Feedback for my AI**, write "run the phone check before you call work done", enter your 2FA Auth
    Code and save. The note shows as **Open**. Press **Train with Samantha** for the guided lesson.
2. Open the mission folder: `.dreamsuite/RULE-NOTES.md` now lists your feedback in plain words for your AI.
3. Open the same rule, press **Propose a change**, pick **Loosens it**, write a reason and a new wording, and save. It
    shows as **Needs you**, and the file tells your AI it is not theirs to start.
4. Try **Mark applied** on it: the app refuses, because a loosen must be approved first. Press **Drop** with your
    code: this was practice.

## Lesson 9: Dream Street, one game on every device (30 minutes)

> **In short:** launch the Dream Street starter, play it, change it, and let the device review prove it still works on
> a phone, a tablet and a computer.

![Lesson 9: launch Dream Street, play it, change one thing, and the device review checks phone, tablet and computer](../ui/help/img/device-review-flow.webp)

1. Press **Initiate Setup Project** (setup screen or **Menu**). Answer the questions: name, 5 levels, Pilot, a theme
    (Space Base, Night Street or Deep Sea), the music, jokes and how busy. Type your 2FA Auth Code. Read each step's
    window before you press **Continue**: it says what the app just did and what comes next. The setup adds the device
    review (`check:devices`) because the game has a screen, and the first test runs every check. (The old way still
    works: Missions, open bay, Dream Street, **Launch it**, then **Set it up**.)
2. In the mission folder run `npm run serve` and open http://127.0.0.1:49212/. Type a name, pick a scene and press
    **Play**. Find Samantha and the robot: they hide in every level. Zoom in on a room and listen: its sounds get louder.
    Clear every level: the last one says **Mission complete!**. Your answers live in `src/mission.js`; change one, such
    as `levels: 3`, and reload.
3. The setup already installed the tools and the test browser. Run `npm run check:devices`. It looks at the title,
    Space Base, Night Street and Deep Sea screens on 14 devices and should report 0 problems. `npm run playtest:game`
    lets the kit's play tester play it and count finds, misses and levels.
4. Make a branch and break it on purpose: in `style.css` change the page's `font: 16px/1.4` to `13px/1.4`. Run
    `npm run check:devices` again: the iPhones now report that typing in the name box would zoom the whole page
    (iPhone does that below 16 px). Put it back.
5. Make a real change of your own (a new thing to find, a new crew job, a third scene) with a test, run
    `npm run harness:check`, and open a pull request. The public example is https://github.com/GoliathRulz/Dream_Street,
    where the first gate run caught a missing browser and the desktop app with signed updates came next.

## Lesson 10: Dream Street on your desktop, updates only you can sign (45 minutes)

> **In short:** turn your Dream Street into a Windows app that updates itself, with your own signing key, and learn
> why each safety step is there. Needs a GitHub repository linked to the mission and Windows Hello on your PC.

1. Open `docs/DESKTOP.md` in your mission folder and read "Why an app that updates itself needs a key".
2. Make your own key on your own computer (step 1 there). Never paste it into a chat or an AI agent, and never commit
    it: whoever holds it can update every copy of your app.
3. Add the two Actions secrets to your repository (step 2), and the public key to `src-tauri/tauri.conf.json` on a
    branch, landed by pull request (step 3). The harness checks the desktop page with `check:desktop`.
4. Run the desktop workflow (Actions > desktop > Run workflow) and install the build from your Releases page. Press
    **Turn on saving with Windows Hello**, clear a level, close the app and open it again: **Continue my saved game**
    asks Windows Hello first.
5. Change one small thing, land it, run the workflow again, and open your installed app: press **Install with
    Windows Hello** on the update line and watch it restart on the new version.
6. Turn on the GitHub settings in step 6 of `docs/DESKTOP.md`, and say in your own words why a stranger's pull
    request cannot read your key.

## Lesson 11: Add VR and play Dream Street in a headset (20 minutes, optional)

> **In short:** turn VR on with the Add VR wizard, let the app wire Dream Street's VR view into the checks, and play it.
> Skip this lesson if you have no headset: nothing else depends on it.

1. If you said no to VR on first start, open the **Menu** and press **Add VR**. Read its three pages and press
    **Turn VR on**. The VR test yard appears in the side menu.
2. With Dream Street on board, the wizard puts back its VR view (`vr.html`, `src/vr.js`, `harness.vr.json`) and adds
    `check:vr` to its checks. You type nothing.
3. Open the VR test yard: it lists the page `dream-street-vr` and every check the kit plays on its stand-in Quest 3
    and Vision Pro. Run `npm run check:vr` in the mission (or let the next run do it); all must-pass checks should pass.
4. Connect Quest 3 via Meta Horizon Link or Air Link for WebXR. Mixed Reality Link only mirrors screens.
    Run `npm run serve`. Open http://127.0.0.1:49212/vr.html in Chrome or Edge on PC. Press **Enter VR**.
    Point and trigger or pinch to find objects. Squeeze to move the table or menu. Left stick slides, right turns.
    Simulations passed. A real headset remains untested.
5. Turn VR off again in Settings if you like: the screens hide, nothing is deleted, and the VR parts keep updating.

## Lesson 12: Spread the studio over your screens (10 minutes)

> **In short:** pop sections out onto other monitors, and open the Amazing3D Studio in windows of its own.

1. On Home press **Pop out** at the top right of the banner. Drag the new window to another monitor, or pick a
    **Screen** in its bar and press **Fill that screen**. Do the same for the Logic map and Runs.
2. In a popped window, try a button that changes something (on Missions, **Approve start-up**): it says the window only
    shows. Press **Open in main window**: the main window comes forward on the same section. Keys and vault, Setup,
    Settings and the Admin never pop out.
3. Turn on Amazing3D in **Menu, Optional installs**, then press **Menu, Amazing3D Studio**. Open a second studio window
    from the Amazing3D section and send it to another screen.
4. Lock the app from the toolbar: every popped window and studio window hides. Open the lock: they come back.
5. In Setup, try **Move to screen** with two displays. It moves the protected window. In web Admin, choose **Open this module in another tab** and drag the tab to the other screen.
6. On an unpaired PC, try **Solo / Localhost only** for a practice Mission. Start the app you built and press **Open localhost** in Missions. Compare the preview beside the checks. Add Admin later if you want remote runners.

## Lesson 13: Your Mission's own rules (10 minutes)

> **In short:** add a rule for one Mission, see it beside the core rules, and see why changing a core rule needs a code.

1. Board **hello-harness**, open **Rules** and press **Add a Mission rule**. Id **HH-1**, title "Every page says what
    it is for", and a sentence of words. Before and After show the line. Save it: no code needed.
2. Search **page**: HH-1 shows tagged **This Mission** beside the **Core (RHE)** rules. Press the **This Mission**
    area button to see only yours. Open `PROJECT-LESSONS.md` in the Mission folder: the rule is under `## Rules`.
3. Press **Edit or remove** on HH-1 and pick a core rule in **Changes a core rule**. Save without a code: the app
    refuses. Enter your 2FA Auth Code and save: the rule now shows **Changes core rule** with its id. Remove it with
    your code: this was practice.
4. Add **HH-2** "No console logs" with **Hold a push when** set to an added line matching `console\.log` in `src/**`.
    Add a `console.log` to a file in `src`, commit, and ask your agent to push: the app holds it with HH-2's words.
    Take the line out and push again. Drop the check: the app asks for your 2FA Auth Code, because that loosens a rule.

## Lesson 14: Nothing leaves untested, and how to undo a release (15 minutes)

> **In short:** see a push held without a green receipt, then roll back a change on its own branch.

1. In **hello-harness**, change a file and commit it. Ask your connected agent to push the branch. The app holds it:
    no green receipt for this commit. Run `npm run harness:check`, then ask again: it pushes, and Data shows a new
    backup made just before.
2. On **Data**, **Roll back a release**: pick your last change on main, enter your 2FA Auth Code and press **Roll it
    back**. The app makes `rollback/<id>`, undoes the change there and runs the full check. Main is untouched.
3. Press **Clean up now**: once the rollback branch is merged (or you delete it), merged branches go by themselves.

## Lesson 15: Keyboard, mouse and passthrough in VR (10 minutes, optional)

> **In short:** steer the Logic map in a headset with the keyboard and mouse on your desk.

1. Open the **Logic map**, press **Enter VR** (or **Passthrough**, to keep your room and desk in sight).
2. Arrow keys turn the system, W and S grow and shrink it, Tab picks the next planet and Enter flies to it. Hold the
    mouse button and move to turn; click to pick the planet straight ahead. Escape lets go.
3. Look to your right: Samantha waves and tells you how your project is doing. Press H, or point at her and pull the
    trigger, and she answers.

## Lesson 16: From private to Deep Space (15 minutes)

> **In short:** prove a release in a private repository, then publish it to its public twin as a major version.

1. Name your practice repository `hello-harness_private` (private) and make an empty public `hello-harness` with the
    link on the **Publish to public** card. Home now shows **Deep Space** past the station.
2. Press **Run the checks**. Add a `LICENSE` file (Apache 2.0) if the licence check is held, commit, push and run
    `npm run harness:check`; run the checks again until every line says Passed.
3. Type your 2FA Auth Code and press **Publish v1.0.0**. Open the public repository: one commit, the release, and none
    of your private history. Deep Space now shows v1.0.0.
4. Open **Signing key for public releases** on the same card. Follow its token step (the link opens GitHub's token
    settings), then type a practice password twice and a code. Open the secrets page: both secrets are there, and the
    card shows the public key to copy.


## Lesson 17: Your words, your line, from anywhere (10 minutes)

> **In short:** give your Mission a shared word, then check the line from your agent.

1. On **Rules**, under **This Mission's words**, press **Add a word**: `Greeting`, "the line the app prints when it
    starts". Open `GLOSSARY.md` in the Mission: the word is there, sorted A to Z.
2. Open Samantha and ask "what is a greeting?". She answers from your Mission's words.
3. In your connected agent, ask "how is the line?". It calls `line_status` and shows runs, changes in flight and
    the last change to go live. In Settings, turn on **Start with Windows** so all of this is back after a restart.

You can now find any rule or release, keep keys and the screen safe, put the harness on a project, read why it picked
each check, turn a failure into a lesson, answer what waits on you, land pull requests as carriers, read every run, check and change on its own screen, send your AI feedback or reviewed changes on a rule, prove one game works on every device, ship a desktop app that only your own key can update, publish a proven release from private to public, share one dictionary with your agents, read the line from anywhere, add VR when you have a headset, and spread the studio over all your screens. Next: the Harness Kit's own guides in a project's `harness/` folder,
`HARNESS.md` (how the line runs) and `LESSONS.md` (every rule).

## Finished

> **In short:** You have now done every task the lessons cover. Next, read the Harness Kit's own guides in a project's harness/ folder.

You can now find any rule or release, keep keys and the screen safe, put the harness on a project, read why it picked
each check, turn a failure into a lesson, answer what waits on you, land pull requests as carriers, read every run, check
and change on its own screen, send your AI feedback or reviewed changes on a rule, prove one game works on every device,
ship a desktop app that only your own key can update, add VR when you have a headset, spread the studio over all your
screens, give a Mission its own rules, undo a release safely, publish a proven release to its public twin, and follow
your line from anywhere. Next: the Harness Kit's own guides in a project's `harness/` folder, `HARNESS.md` (how the line
runs) and `LESSONS.md` (every rule).

## A note for cloud machines

If you run the samples on a cloud machine instead of your own, the precheck stops and asks you to run it on your own
computer (rule R-1: "local" means the owner's machine). Only if that is not possible, add `--cloud-why "<why>"`; the
reason goes into the run's record.
