# DreamSuite Harness Studio: Training Course

Eight lessons, about three hours in all, from a first look at the studio to watching the harness catch a broken change
and pick only the checks a change can reach. Two sample projects come with the repository, in `samples/`. Every
command and every output quoted here was run on the samples with the kit this app carries (December 2026); where your
output differs in a small way (times, dates, run ids), that is expected.

The User's Manual is [USER-MANUAL.md](USER-MANUAL.md). Both are in the PDF
`docs/DreamSuite-User-and-Training-Manual.pdf`.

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

1. In **Missions**, in the open bay, pick **Dream Street**, name it and press **Launch it**. Then **Set it up**: the
    setup adds the device review (`check:devices`) because the game has a screen.
2. In the mission folder run `npm run serve` and open http://127.0.0.1:49212/. Type a name, pick a scene and press
    **Play**. Find Samantha and the robot: they hide in every level. Zoom in on a room and listen: its sounds get louder.
3. Run `npm i -D playwright && npx playwright install chromium` once, then `npm run check:devices`. It looks at the
    title, Space Base and Night Street screens on 14 devices and should report 0 problems.
4. Make a branch and break it on purpose: in `style.css` change the page's `font: 16px/1.4` to `13px/1.4`. Run
    `npm run check:devices` again: the iPhones now report that typing in the name box would zoom the whole page
    (iPhone does that below 16 px). Put it back.
5. Make a real change of your own (a new thing to find, a new crew job, a third scene) with a test, run
    `npm run harness:check`, and open a pull request. The public example is https://github.com/GoliathRulz/Dream_Street,
    where the first gate run caught a missing browser and the desktop app with signed updates came next.

## Finished

You can now find any rule or release, keep keys and the screen safe, put the harness on a project, read why it picked
each check, turn a failure into a lesson, answer what waits on you, land pull requests as carriers, read every run, check and change on its own screen, send your AI feedback or reviewed changes on a rule, and prove one game works on every device. Next: the Harness Kit's own guides in a project's `harness/` folder,
`HARNESS.md` (how the line runs) and `LESSONS.md` (every rule).

## A note for cloud machines

If you run the samples on a cloud machine instead of your own, the precheck stops and asks you to run it on your own
computer (rule R-1: "local" means the owner's machine). Only if that is not possible, add `--cloud-why "<why>"`; the
reason goes into the run's record.
