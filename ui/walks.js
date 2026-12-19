// SHOW ME: A WALKTHROUGH FOR EVERY SCREEN. One short walk per screen of the app, played on the screen as it is, with
// the person's own data (never the demo's pretend data): Show me on the screen's banner, Show me in Help
// (index.html?walk=<screen>), or the offer the first time a screen opens. Each stop: what Samantha says, what the robot
// adds, and spot: the id of one thing on that screen to ring, if any. Every sentence is plain data, so the voice tool
// (tools/samantha-voice.mjs) records it once, offline, in her standard voice.
// Flow: loaded before demo.js; Tour.walk(view) plays one (ui/demo.js); tools/lessons-test.mjs plays every one.
// Works with: ui/demo.js (the player), ui/app.js (the banner's Show me, the first-visit offer), ui/help.js (Show me in
// Help), tools/samantha-voice.mjs, tools/lessons-test.mjs.
window.DS_SCREEN_WALKS = {
  home: {
    title: 'Home',
    stops: [
      { spot: 'mc-scene', sam: 'Home: What needs you, the updates and the line, at a glance.', bot: '' },
      {
        spot: 'home-kpis',
        sam: "Right now has six numbers from the run log: active runs, changes being fixed, items that need action, changes in flight, the last change that went live and this week's pass rate.",
        bot: '',
      },
      {
        spot: 'needs',
        sam: 'What needs you lists what needs you now and soon, each with a button that names where it goes.',
        bot: '',
      },
      {
        spot: 'updates',
        sam: 'Updates holds real updates only: what is ready, what is installed here and what went live lately.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Start with what needs you. The oldest item has waited longest.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  missions: {
    title: 'Active Mission',
    stops: [
      { spot: 'mi-next', sam: 'Continue work, review your preview and coordinate your crew.', bot: '' },
      {
        spot: null,
        sam: 'Choose Bays in the left menu to create or switch Missions.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  bays: {
    title: 'Bays',
    stops: [
      {
        spot: 'mi-bays',
        sam: 'Missions: Your projects as ships in the hangar: board one and every screen shows it.',
        bot: '',
      },
      {
        spot: 'mi-bays',
        sam: 'Archive moves a Mission you are not using to Archived Missions, under the bays, with nothing moved or deleted. The side menu lists every Mission too.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Each mission has its own folder and card. Board a ship to switch every screen to it.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  runs: {
    title: 'Runs',
    stops: [
      { spot: 'cv-runs', sam: 'Runs: Every build and run, filtered and paged.', bot: '' },
      {
        spot: null,
        sam: 'Press a run to see its checks and the last lines of each failed one.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  line: {
    title: 'The line',
    stops: [
      {
        spot: 'cv-line',
        sam: 'The line: Each change and the station it reached: our checks, the gate, the default branch, live.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Red rows first: the station that went red is where to look.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  suites: {
    title: 'Suites',
    stops: [
      { spot: 'cv-suites', sam: 'Suites: Every check of the last 30 days with its speed and its record.', bot: '' },
      {
        spot: null,
        sam: 'Flaky checks waste the most time. Fix the slowest flaky one first.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  speed: {
    title: 'Speed',
    stops: [
      { spot: 'cv-speed', sam: 'Speed: The pace of the line, double green, and where the time went.', bot: '' },
      {
        spot: null,
        sam: 'A lavender bar with a dashed edge went over its allowance. Press its row to see which checks were slower than usual.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  map: {
    title: 'Logic map',
    stops: [
      {
        spot: 'lm-3d-box',
        sam: 'Logic map: Your checks as a map, live: what runs, what passed, and how they tie together.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Click a node for its details. Red is a failed check; its links show what else reads the same files.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  devices: {
    title: 'Device review',
    stops: [
      {
        spot: 'dv-list',
        sam: 'Device review: Your pages as phones, tablets, laptops and desktops, from the last check.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Red means something blocks people on that device. Press a picture to see it full size.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  s508: {
    title: 'Section 508',
    stops: [
      {
        spot: 's5-on',
        sam: "Section 508: this switch puts the kit's Section 508 gate in this Mission's checks. It starts off, and off keeps every file.",
        bot: '',
      },
      {
        spot: null,
        sam: 'After a run: its verdict, what to fix, and the counts for your AI and for a person. Mechanical fixes go to the AI; anything that needs judgment waits for you.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Machines cannot judge meaning. A person checks each item of the manual list, then ticks it with their name.',
        bot: '',
      },
      {
        spot: null,
        sam: 'A badge is made only from a run that passed with all seven items ticked. It says tested against, never certified.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  play: {
    title: 'Play tester',
    stops: [
      {
        spot: 'pt-list',
        sam: 'Play tester: Your game played on this computer: every screen, what went wrong, your numbers live.',
        bot: '',
      },
      {
        spot: null,
        sam: 'A green dot means a run is playing now: its numbers move as it plays. Drag the 3D view to turn it.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  gate: {
    title: 'Gate health',
    stops: [
      { spot: 'view-title', sam: 'Gate health: How often a change passes the gate, and how long it takes.', bot: '' },
      {
        spot: null,
        sam: 'The slowest checks are listed under the charts. Speeding up the top one helps most.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  rules: {
    title: 'Rules',
    stops: [
      {
        spot: 'view-title',
        sam: 'Rules: Every rule in your harness, searchable, and the Rules studio for feedback and reviewed changes.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Open a rule and pick Feedback for my AI or Propose a change. A loosen waits for your approval.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  reactor: {
    title: 'Reactor',
    stops: [
      { spot: 'cv-reactor', sam: 'Reactor: Decision tables: the facts, the rows, what they ask of you.', bot: '' },
      {
        spot: null,
        sam: 'A Refuse row stops a change. Shape problems are listed on top.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  a3d: {
    title: 'Amazing3D',
    stops: [
      { spot: 'cv-a3d', sam: 'Amazing3D: Every 3D rule, the build checklist, and where they came from.', bot: '' },
      {
        spot: null,
        sam: 'Search a word like face or hands, then pick the kind of model you build.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  vr: {
    title: 'VR test yard',
    stops: [
      {
        spot: 'cv-vr',
        sam: 'VR test yard: Every VR check the kit plays on its stand-in Meta Quest 3 and Apple Vision Pro, and your VR runs.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Filter by area or headset; press a check for the rule it holds. Set-up steps show on top until check:vr is wired.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  team: {
    title: 'Team board',
    stops: [
      {
        spot: 'cv-team',
        sam: 'Team board: Items between you and your AI agents, your go-ahead in the middle.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Nothing moves until you say so. Press an item to answer it here; a decision or a go-ahead takes your 2FA Auth Code.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  chan: {
    title: 'Channels',
    stops: [
      { spot: 'cv-chan', sam: 'Channels: Your words in, the AI drafts a contract, you decide.', bot: '' },
      {
        spot: null,
        sam: 'A contract waiting is the AI asking you to approve or drop it, in the Admin.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  tech: {
    title: 'Catalogue',
    stops: [
      {
        spot: 'tc-pages',
        sam: 'Catalogue: The tech every mission may use, and the one path new tech takes in.',
        bot: '',
      },
      {
        spot: null,
        sam: 'New tech gets a page, passes its checks and waits for your 2FA Auth Code.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  data: {
    title: 'Data',
    stops: [
      {
        spot: 'dt-book-h',
        sam: 'Data: What the mission keeps and ships: its run book, backups and their safety copy, the live site watch, its own desktop app and roll backs.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Test-restore a backup now and then: a backup only counts once it has come back whole.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  admin: {
    title: 'Admin',
    stops: [
      {
        spot: 'adm-code-box',
        sam: "Admin: Your project's ActionHub: the Console, Team board, Security, inboxes and more.",
        bot: '',
      },
      {
        spot: 'link',
        sam: "Your Admin on the web is optional. Link this PC to it with a pairing code; the PC dials out with signed calls, and your keys stay in this PC's vault.",
        bot: '',
      },
      {
        spot: null,
        sam: 'The first time you open the Admin, make its owner with the setup code shown on this page.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  brief: {
    title: 'Mission Briefing',
    stops: [
      {
        spot: 'view-title',
        sam: 'Mission Briefing: Every release: what it does, what changed, how it was validated and quality checked.',
        bot: '',
      },
      {
        spot: null,
        sam: 'The newest release is on top. Known hazards lists anything that shipped with a known limit.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  run: {
    title: 'Failed run',
    stops: [
      {
        spot: 'runx-suites',
        sam: 'Failed run: The newest failed run: which checks failed, their last lines and the rules they name.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Read the last lines first; a rule named there opens in Rules.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  setup: {
    title: 'Setup',
    stops: [
      { spot: 'view-title', sam: 'Setup: The steps that make your harness, most of them done for you.', bot: '' },
      {
        spot: null,
        sam: 'Press Do it for me on a step, or answer the four questions and let the app do them all.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  rel: {
    title: 'Kit releases',
    stops: [
      { spot: 'view-title', sam: 'Kit releases: Every kit release, searchable and filtered.', bot: '' },
      {
        spot: null,
        sam: 'Search "roll back" to find each release that needs a hand step to undo.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  sec: {
    title: 'Security',
    stops: [
      {
        spot: 'view-title',
        sam: 'Security: The app checks itself, its open source and every run, and heals what stops.',
        bot: '',
      },
      {
        spot: null,
        sam: 'Red on Itself or Runs needs you. Advisories are fixed by the next signed release.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  pc: {
    title: 'This machine',
    stops: [
      {
        spot: 'view-title',
        sam: 'This machine: CPU, memory, disk and network: the harness against the rest.',
        bot: '',
      },
      {
        spot: 'mg',
        sam: 'Memory Guard: memory for the last two hours with its lines. At ninety percent it pauses a DreamSuite job, at ninety five it ends one, and under eighty they carry on. Your other programs are never touched.',
        bot: 'It is on for everyone. Security has its switch.',
      },
      {
        spot: null,
        sam: 'The pink slice is the harness. The lavender is everything else.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  keys: {
    title: 'Keys and vault',
    stops: [
      {
        spot: 'sec-agents',
        sam: "Keys and vault: Your encrypted key vault, your agents' connections and the runners' keys.",
        bot: '',
      },
      {
        spot: 'sec-agents',
        sam: 'Agent connections: press Connect for each agent, restart that agent, then Say hello to your AI. The light turns green only when the agent itself says hello and its two words match. For Claude, use the Code tab set to Local.',
        bot: 'Keys never come back to this window.',
      },
      {
        spot: null,
        sam: 'Keys never come back to this window, and every change asks for a fresh code.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
  settings: {
    title: 'Settings',
    stops: [
      {
        spot: 'lk-form',
        sam: 'Settings: The screen lock, notifications, start-up, moving to a new PC, speech, the runner, Rust, the robot, 3D and VR.',
        bot: '',
      },
      {
        spot: 'sp-card',
        sam: "Samantha's speech engine is optional. With it, she can say anything, not just the lines recorded for the manual, in the same voice, run on this computer with no network.",
        bot: '',
      },
      {
        spot: 'rn-card',
        sam: "Your PC as the gate's runner: the Mission's gate runs on this PC for free instead of on GitHub's paid machines.",
        bot: '',
      },
      {
        spot: null,
        sam: 'Turn on the screen lock if others can reach this computer. Your runs keep going while it is locked.',
        bot: 'Press Show me on any screen to walk it again.',
        last: true,
      },
    ],
  },
};
