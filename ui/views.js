// views.js - every screen of the studio: its title, the line under it, its banner art and Samantha's tip. Plain data
// for the page, so tools/samantha-voice.mjs can read it without running the page and record each title and tip for
// her narration (ui/narrate.js).
// Flow: app.js go(view) draws a screen's banner and tip from it; narrate.js says its title (and tip, on Guide me).
// Works with: ui/app.js, ui/narrate.js, tools/samantha-voice.mjs.
'use strict';
// Each screen: [title, the line under the title, the banner's look, Samantha's tip].
window.DS_VIEWS = {
  home: [
    'Home',
    'What needs you, the updates and the line, at a glance.',
    'dusk',
    'Start with what needs you. The oldest item has waited longest.',
  ],
  missions: [
    'Active Mission',
    'Continue work, review your preview and coordinate your crew.',
    'hangar',
    'Choose Bays in the left menu to create or switch Missions.',
  ],
  bays: [
    'Bays',
    'Your projects as ships in the hangar: board one and every screen shows it.',
    'hangar',
    'Each mission has its own folder and card. Board a ship to switch every screen to it.',
  ],
  data: [
    'Data',
    'What the mission keeps and ships: its run book, backups and their safety copy, the live site watch, its own desktop app and roll backs.',
    'hangar',
    'Test-restore a backup now and then: a backup only counts once it has come back whole.',
  ],
  tech: [
    'Catalogue',
    'The tech every mission may use, and the one path new tech takes in.',
    'hangar',
    'New tech gets a page, passes its checks and waits for your 2FA Auth Code.',
  ],
  run: [
    'Failed run',
    'The newest failed run: which checks failed, their last lines and the rules they name.',
    'sea',
    'Read the last lines first; a rule named there opens in Rules.',
  ],
  brief: [
    'Mission Briefing',
    'Every release: what it does, what changed, how it was validated and quality checked.',
    'night',
    'The newest release is on top. Known hazards lists anything that shipped with a known limit.',
  ],
  setup: [
    'Setup',
    'The steps that make your harness, most of them done for you.',
    'dawn',
    'Press Do it for me on a step, or answer the four questions and let the app do them all.',
  ],
  gate: [
    'Validation reports',
    'Review evidence, corrections and gate health for the current Mission.',
    'sea',
    'The slowest checks are listed under the charts. Speeding up the top one helps most.',
  ],
  runs: [
    'Runs',
    'Every build and run, filtered and paged.',
    'sea',
    'Press a run to see its checks and the last lines of each failed one.',
  ],
  line: [
    'The line',
    'Each change and the station it reached: our checks, the gate, the default branch, live.',
    'sea',
    'Red rows first: the station that went red is where to look.',
  ],
  suites: [
    'Suites',
    'Every check of the last 30 days with its speed and its record.',
    'sea',
    'Flaky checks waste the most time. Fix the slowest flaky one first.',
  ],
  speed: [
    'Speed',
    'The pace of the line, double green, and where the time went.',
    'aurora',
    'A lavender bar with a dashed edge went over its allowance. Press its row to see which checks were slower than usual.',
  ],
  team: [
    'Team board',
    'Items between you and your AI agents, your go-ahead in the middle.',
    'dawn',
    'Nothing moves until you say so. Press an item to answer it here; a decision or a go-ahead takes your 2FA Auth Code.',
  ],
  chan: [
    'Channels',
    'Your words in, the AI drafts a contract, you decide.',
    'dawn',
    'A contract waiting is the AI asking you to approve or drop it, in the Admin.',
  ],
  rules: [
    'Rules',
    'Every rule in your harness, searchable, and the Rules studio for feedback and reviewed changes.',
    'night',
    'Open a rule and pick Feedback for my AI or Propose a change. A loosen waits for your approval.',
  ],
  reactor: [
    'Reactor',
    'Decision tables: the facts, the rows, what they ask of you.',
    'night',
    'A Refuse row stops a change. Shape problems are listed on top.',
  ],
  rel: [
    'Kit releases',
    'Every kit release, searchable and filtered.',
    'night',
    'Search "roll back" to find each release that needs a hand step to undo.',
  ],
  admin: [
    'Admin',
    "Your project's ActionHub: the Console, Team board, Security, inboxes and more.",
    'aurora',
    'Unlock your vault for local owner sign-in. Open Web Admin separately for remote work.',
  ],
  play: [
    'Play tester',
    'Your game played on this computer: every screen, what went wrong, your numbers live.',
    'aurora',
    'A green dot means a run is playing now: its numbers move as it plays. Drag the 3D view to turn it.',
  ],
  map: [
    'Logic map',
    'Your checks as a map, live: what runs, what passed, and how they tie together.',
    'night',
    'Click a node for its details. Red is a failed check; its links show what else reads the same files.',
  ],
  devices: [
    'Device review',
    'Your pages as phones, tablets, laptops and desktops, from the last check.',
    'dawn',
    'Red means something blocks people on that device. Press a picture to see it full size.',
  ],
  s508: [
    'Section 508',
    'Your Mission checked against Section 508 (WCAG 2.0 A and AA): the latest run, what to fix, the manual list and badges.',
    'sea',
    'Turn it on for this Mission, run your checks, then tick the manual list after a person has checked each item.',
  ],
  vr: [
    'VR test yard',
    'Every VR check the kit plays on its stand-in Meta Quest 3 and Apple Vision Pro, and your VR runs.',
    'sea',
    'Filter by area or headset; press a check for the rule it holds. Set-up steps show on top until check:vr is wired.',
  ],
  a3d: [
    'Amazing3D',
    'Every 3D rule, the build checklist, and where they came from.',
    'aurora',
    'Search a word like face or hands, then pick the kind of model you build.',
  ],
  sec: [
    'Security',
    'The app checks itself, its open source and every run, and heals what stops.',
    'night',
    'Red on Itself or Runs needs you. Advisories are fixed by the next signed release.',
  ],
  pc: [
    'This machine',
    'CPU, memory, disk and network: the harness against the rest.',
    'sea',
    'The pink slice is the harness. The lavender is everything else.',
  ],
  keys: [
    'Keys and vault',
    "Your encrypted key vault, your agents' connections and the runners' keys.",
    'night',
    'Keys never come back to this window, and every change asks for a fresh code.',
  ],
  settings: [
    'Settings',
    'The screen lock, notifications, start-up, moving to a new PC, speech, the runner, Rust, the robot, 3D and VR.',
    'night',
    'Turn on the screen lock if others can reach this computer. Your runs keep going while it is locked.',
  ],
  help: [
    'Help',
    'The manual, Samantha, and how the harness works.',
    'dawn',
    'Ask me anything about the app. I work offline, with no AI key.',
  ],
};
