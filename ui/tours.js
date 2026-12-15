// SAMANTHA'S WALKTHROUGHS: every tour as plain data, so the tour player (ui/demo.js) shows them on the real screens
// with pretend data, and the voice tool (tools/samantha-voice.mjs) records each of Samantha's lines once, offline, in
// her standard voice. Each tour: a title, a one-line what, and its stops. A stop: the screen it opens (null keeps the
// one showing), what Samantha says, what the robot adds, and spot: the id of one thing on screen to ring, if any. Only
// screens that draw from the demo data are opened; the others are described in words.
// Flow: loaded before demo.js; Tour.start(done, id) plays one; tools/demo-pack.mjs checks every stop's screen and clip.
// Works with: ui/demo.js (the player), tools/samantha-voice.mjs (reads window.DS_TOURS), ui/help.html (m-wizard).
window.DS_TOURS = {
  first: {
    title: 'The grand tour',
    what: 'Every part of DreamSuite, once, on a pretend project.',
    stops: [
      {
        view: null,
        sam: "Hi, I'm Samantha. Before we set things up, let me show you around with a pretend project, so you can see what DreamSuite looks like when it is busy. Nothing here is real, and nothing you press changes anything.",
        bot: "And I'm the helper robot. I do the jobs; she explains them.",
      },
      {
        view: 'missions',
        sam: 'This is the hangar. Each ship is a Mission: one project with its own folder, rules and GitHub home. The one On board is what every screen shows.',
        bot: 'Start Claude on a bay gives your AI helper its instructions, ready to copy.',
      },
      {
        view: 'runs',
        sam: 'Every check run lands here: when, where it ran, and whether it passed. Open a run to see which check failed and its last lines.',
        bot: 'Red rows are the ones I would look at first.',
      },
      {
        view: 'line',
        sam: 'The line is your conveyor belt. Every change travels from your computer, through its pull request, into main. Green is fine, yellow is waiting, red needs you.',
        bot: 'What needs you sits at the top, so you never have to hunt for it.',
      },
      {
        view: 'suites',
        sam: 'Suites are the groups of checks. A flaky one, that passes and fails at random, gets flagged so it is fixed instead of ignored.',
        bot: 'A check is never switched off to get green. That is a rule.',
      },
      {
        view: 'speed',
        sam: 'Speed watches how long checks take and flags any run that took far longer than usual, so a slow line gets fixed early.',
        bot: 'Double green means it passed on your computer and on GitHub.',
      },
      {
        view: 'team',
        sam: 'The Team board is where your AI helpers hand work to each other and ask you to decide things.',
        bot: 'Press an item to answer it. Ask an agent, top right, sends them a message from any screen.',
      },
      {
        view: 'chan',
        sam: 'Channels turn a wish of yours into a written contract the AI agrees to, before anything gets built.',
        bot: 'You approve the contract; then the work starts.',
      },
      {
        view: 'reactor',
        sam: 'The Reactor holds the mechanical rules checked before every push, like no leftover conflict markers.',
        bot: 'Same rule, same answer, every time.',
      },
      {
        view: 'keys',
        sam: 'And this is your key vault. Your keys live here, locked with a code from your phone. Your AI helpers ask for a job to be done; you approve it with a 2FA Auth Code. They never see a key.',
        bot: 'I keep the vault shut when you walk away.',
      },
      {
        view: null,
        sam: "That's the tour. Now let's set you up for real. It takes a few minutes, the app does the work, and I'll be right here.",
        bot: "Let's go!",
        last: true,
      },
    ],
  },
  start: {
    title: 'Getting started',
    what: 'From a fresh install to your first Mission running with Claude.',
    stops: [
      {
        view: null,
        sam: 'This walkthrough is how you start: from a fresh install to your first Mission with Claude working on it. The data is pretend again, so nothing you press changes anything.',
        bot: 'I will point at things as we go.',
      },
      {
        view: null,
        sam: 'The first time you open the app, the setup wizard opens by itself. It has a few short pages: your key vault, the harness, your Admin, your agents and GitHub. You finish it before the rest of the app opens, and the app does almost all of it for you.',
        bot: 'You mostly type a code and press Next.',
      },
      {
        view: 'keys',
        sam: 'Your key vault comes first. Pick a passphrase, scan the code into an authenticator app on your phone, and from then on the app asks for a 2FA Auth Code before anything sensitive.',
        bot: 'Windows Hello can open it too, once you turn it on.',
      },
      {
        view: 'missions',
        sam: 'Next comes a Mission: one project with its own folder, rules and GitHub home. The wizard opens the new repository page for you; you press Create on GitHub and paste the address back.',
        bot: 'The first push and the runner key are done for you, behind your code.',
      },
      {
        view: 'missions',
        sam: "To get Claude working, press Start Claude on the Mission. The app copies the Mission's instructions and shows you where to paste them, step by step.",
        bot: 'One paste, and Claude knows the rules.',
      },
      {
        view: 'runs',
        sam: 'Once Claude starts sending changes, every check run shows up here, and The line shows where each change has got to.',
        bot: 'Green is good. Red rows are the ones to open.',
      },
      {
        view: 'team',
        spot: 'tb-ask',
        sam: 'When Claude needs you, it writes on the Team board, and you answer it right here. To ask it something yourself, press Ask an agent at the top of any screen.',
        bot: 'That button is always up there.',
      },
      {
        view: null,
        sam: 'That is the start. Whenever you are unsure, press Help, or just ask me.',
        bot: 'See you on the line!',
        last: true,
      },
    ],
  },
  agents: {
    title: 'Agent management',
    what: 'Connecting your AI agents, what they may do, and how you talk with them.',
    stops: [
      {
        view: null,
        sam: 'This one is about your AI agents: Claude Code, Codex, Antigravity CLI, LM Studio and the Claude desktop app, and how they work with you safely.',
        bot: 'I keep an eye on them for you.',
      },
      {
        view: 'keys',
        sam: 'Agent connections live on Keys and vault. Each agent has a light: grey is not set up, green is connected, and red is broken and says why. Connect takes your 2FA Auth Code.',
        bot: 'After connecting, restart that agent once.',
      },
      {
        view: 'keys',
        sam: 'Your agents never see a key. They ask the app to do one of five fixed jobs, like pushing a branch or opening a pull request, and you allow it with a code.',
        bot: 'Pushing to the main branch is never one of the five.',
      },
      {
        view: 'team',
        sam: 'The Team board is how you and your agents talk. Press an item to answer it with your words and a status. A decision, a go-ahead or moving work in the queue needs your code.',
        bot: 'Words need no code. Choices do.',
      },
      {
        view: 'team',
        spot: 'tb-ask',
        sam: 'Ask an agent is at the top of every screen. Pick who it is for, write what you need, and the app adds what you are looking at, names only, never a key.',
        bot: 'Then tell the agent to check its DreamSuite messages.',
      },
      {
        view: 'team',
        sam: 'When one agent hands work to another, it waits for your go-ahead first. Nothing moves between agents without you.',
        bot: 'Go ahead, or not now. Your call.',
      },
      {
        view: 'chan',
        sam: 'For bigger wishes, a channel turns your words into a contract that the AI drafts and you approve, before the work starts.',
        bot: 'No contract, no building.',
      },
      {
        view: null,
        sam: 'Every request an agent makes is written down, in Security, under Agent keys. That is agent management.',
        bot: 'Nothing happens off the books.',
        last: true,
      },
    ],
  },
  line: {
    title: 'The line',
    what: 'How a change travels from your computer to live, checked at every station.',
    stops: [
      {
        view: null,
        sam: 'The line is how a change gets from your computer to live, checked at every station on the way. Let me walk it with you.',
        bot: 'All aboard.',
      },
      {
        view: 'line',
        sam: 'Each row is a change. It moves through four stations: our checks on your computer, the pull request gate, the default branch, and then live.',
        bot: 'A red light shows which station stopped it.',
      },
      {
        view: 'runs',
        sam: "Every run of the checks lands on Runs. Press a red one to read the failed check's last lines.",
        bot: 'The last lines usually say what broke.',
      },
      {
        view: 'suites',
        sam: 'Suites are the groups of checks, with their speed and their record over thirty days. Flaky ones, that pass and fail at random, are flagged.',
        bot: 'Fix the slowest flaky one first.',
      },
      {
        view: 'speed',
        sam: 'Speed shows double green: a change that passed on your computer and then passed at the gate. Each run gets an allowance, and one that runs over is marked so it gets fixed.',
        bot: 'A slow line is a line that needs fixing.',
      },
      {
        view: 'missions',
        sam: 'When several pull requests are ready, they can ride together in a carrier: one gate run for all of them, with conflicts sorted out first. That is the Carriers tab on the Missions screen.',
        bot: 'Fewer runs, less waiting.',
      },
      {
        view: 'reactor',
        sam: "Before every push, the Reactor's rules are checked the same way every time, like no conflict markers left behind.",
        bot: 'Same rule, same answer.',
      },
      {
        view: null,
        sam: 'Nothing leaves your computer untested. Before an agent can push a branch or open a pull request, the full check must be green on that exact commit. If not, the push is held and the agent is told why. A backup is made before every push.',
        bot: 'No green receipt, no push.',
      },
      {
        view: null,
        sam: 'If a release goes wrong, Roll back a release on the Data screen undoes it on a branch of its own and runs the full check. Main is never rewritten, and the gate checks the undo before it merges.',
        bot: 'And I tidy up merged branches and old temp folders every six hours.',
      },
      {
        view: null,
        sam: 'Your work lives in a private repository, the space station. When a release is proven there, Publish to public on Home sends it out to Deep Space: one commit, a new major version, after a licence check, a secrets scan and your 2FA Auth Code.',
        bot: 'Your private history never leaves the station.',
      },
      {
        view: null,
        sam: 'That is the line: checked on your computer, checked at the gate, live, and when you choose, public.',
        bot: 'Green all the way!',
        last: true,
      },
    ],
  },
  loop: {
    title: 'Self-correction and you',
    what: 'What the harness fixes by itself, and what always waits for you.',
    stops: [
      {
        view: null,
        sam: 'DreamSuite watches its own line and fixes what it safely can. Some things, though, always wait for you. Here is where each one happens.',
        bot: 'I fix. She explains. You decide.',
      },
      {
        view: 'speed',
        sam: "It measures itself: every run's time against its usual time. A run over its allowance is flagged, and the slowest check gets fixed first.",
        bot: 'Runs over their allowance are listed, so you can see where the time went.',
      },
      {
        view: 'suites',
        sam: 'Flaky checks are found from their record and flagged for fixing. A check is never skipped or loosened just to get green.',
        bot: 'That rule never bends.',
      },
      {
        view: 'reactor',
        sam: 'Mechanical rules are applied by the Reactor the same way every time, so nobody has to remember them.',
        bot: 'Boring is good.',
      },
      {
        view: null,
        sam: 'Gate health keeps a flow log of what the harness corrected and whether the fix held. It only ever makes a check stricter. Loosening one is your call.',
        bot: 'And the app restarts its own services when they stop.',
      },
      {
        view: 'chan',
        sam: 'You stay in the loop where it matters. A wish becomes a contract, and nothing is built until you approve it.',
        bot: 'You say what. The AI says how.',
      },
      {
        view: 'team',
        sam: 'Work handed between agents, a decision, or a change to the order of work waits for you and your 2FA Auth Code.',
        bot: 'Nothing moves until you say so.',
      },
      {
        view: null,
        sam: 'Each Mission can have rules of its own beside the core rules from RHE. Adding one is easy, but a Mission rule that changes a core rule needs your 2FA Auth Code, and it is marked so everyone can see it. A rule can also hold any push that breaks it; dropping that check needs your code too.',
        bot: 'Core rules stay the same everywhere.',
      },
      {
        view: null,
        sam: 'And a rule can only be loosened with your OK. In the Rules studio, a change that loosens a rule waits for you to approve it.',
        bot: 'That is the human in the loop: you.',
        last: true,
      },
    ],
  },
};
