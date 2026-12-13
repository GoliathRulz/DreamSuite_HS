---
version: next
date: 2026-12-13
codename: Hangar Doors
base: f8d4ceeac42e746970abce072f808b16a28f2fac
---
## Summary
DreamSuite now holds many projects, called Missions, each a ship in its own bay of a hangar, with its GitHub repository a click away. Every new mission starts from a proper start-up pack and a launch checklist, three starter missions let you learn the system on something fun, and Samantha can train you through your first mission. Every release now comes with a briefing like this one, shown on the new Mission Briefing screen, and every release must have one before it can be published.

## What's new
- Missions: a hangar of numbered bays, one ship per project, the helper robot as deck chief, and an open bay to launch a new mission.
- A mission picker in the toolbar shows which mission every screen is on; Board another ship to switch.
- Dock your project: a project made before Missions moves, as it is, into its first mission folder, only when you press the button.
- Each mission shows its GitHub repository as a link that opens it; the app finds it in the project's git settings or you type it in.
- Mission Briefing: every release's summary, what changed, how it was validated and how it was quality checked.
- Start-up pack: every new mission gets its AI rules, a start-up checklist, documents to fill in, security basics, the code comment standard and a briefings folder, so the AI never starts from a blank box.
- Launch checklist: eight steps per mission, ticked from what is really in its folder, ending with your approval by 2FA Auth Code.
- Three starter missions: Hello Harness (learn the steps), Captain's Log (a private journal app on your PC) and Asteroid Run (a space dodge game), each with working code, tests, filled documents and a first briefing.
- Mission training: Samantha walks you through your first mission in eight steps, with examples.
- Code comment standard: every file of the app now says what it is for, its flow and what it works with, and every function says what it does; a checker holds it on every test run.

## Changes to earlier features
- Screens that worked on the whole `projects` folder now work on the mission you picked. Until you dock your project, they keep working as before.
- Mission Control's station is named after the mission rather than its folder.
- Connect an agent: the steps to fully quit the Claude desktop app are corrected (its menu, File, Exit, or End task in Task Manager); there is no Quit on its tray icon.

## How it was validated
- All Rust tests passed, including new ones for each starter mission arriving complete (code, filled documents, first briefing, no placeholder left), unknown starters refused, approval waiting for the start-up steps, mission names, docking (with everything moving back when a move fails), linked folders refused as missions, and GitHub addresses (look-alike sites refused).
- The Missions screen was rendered with no missions, one loose project and three missions, at 900 and 1440 pixels wide, and checked for empty space.
- The code comment checker passed over every file of the app (about 460 comments and headers were added to bring older code up to the standard).
- Each starter's own tests pass in its folder (Hello Harness 6, Captain's Log 7, Asteroid Run 6).
- Samantha's training was rendered and stepped through, and every sentence she says is recorded in her voice.
- The release check refused to publish without this briefing.

## Quality check
- Your project files are moved only when you press Dock, inside your workspace, and never copied or deleted; a failed move puts everything back.
- The app opens only github.com addresses it builds itself, so a mistyped or fake address cannot send you to another site.
- Not yet tried on your Windows desktop; the GitHub repository is not yet checked to exist or be reachable by your account.

## Known issues
- A mission's stack, ports, releases and backups come in the next Missions steps.
- Only the content markers of the start-up documents are checked, not how good the writing is; that is your approval.
