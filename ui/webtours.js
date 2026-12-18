// SAMANTHA'S WALKTHROUGHS ON THE WEB ADMIN. One short walk per Admin suite page, as plain data: each stop rings one
// thing on the page (spot: its id), Samantha says her line in her recorded voice and the robot adds a short tip. The
// voice tool (tools/samantha-voice.mjs) records every Samantha line once, offline; tools/check-web-admin.mjs checks
// every spot is on its page and every line has its clip.
// Flow: web/public/websam.js reads window.DS_WEB_TOURS[page] when the person presses "Walk me through this page".
// Works with: web/public/websam.js (the player), web/public/*.html (the spots), tools/samantha-voice.mjs.
// The last stop of every walk: the big button has just become the small play button, and she shows where it is.
window.DS_WEB_TOUR_END = {
  sam: 'If you want to see this page tour again, just press the play button, here.',
  bot: 'Small button, same tour.',
};
window.DS_WEB_TOURS = {
  lobby: {
    title: 'Client Lobby',
    stops: [
      {
        spot: null,
        sam: 'Start with an idea. Describe what happens today and one change that would make your day easier.',
        bot: 'Use an example with made up details. Keep private information out.',
      },
      {
        spot: 'lobby',
        sam: 'Guided asks one question at a time. Switch to Full form whenever you like. Save a draft to return later.',
        bot: 'Only Submit to E A sends your idea for review.',
      },
      {
        spot: 'lobby',
        sam: 'Check Waiting for you for questions. The team may recommend improving a tool you already have.',
        bot: 'Hangar means parked for later. Scrap Yard means closed.',
      },
      {
        spot: 'lobby',
        sam: 'Once approved, follow the Mission here. Try the agreed checks before accepting the work. Ask for changes if you need them.',
        bot: 'Client View shows only what the selected client can see.',
        last: true,
      },
    ],
  },
  home: {
    title: 'Home',
    stops: [
      {
        spot: null,
        sam: 'Welcome to your Admin suite. This is the meeting point for all your DreamSuite devices, from your phone or any browser.',
        bot: 'I run errands between the pages. Nothing here holds a key.',
      },
      {
        spot: 'h-work',
        sam: 'Your work: the work you own on every Mission, and any handoff waiting on you to accept or turn down.',
        bot: 'Who is on what has the whole board.',
      },
      {
        spot: 'h-devices',
        sam: 'Your devices at a glance. A green light means that PC is on and dialing in to this Admin right now.',
        bot: 'Grey just means off. Jobs for it wait.',
      },
      {
        spot: 'h-waiting',
        sam: 'Jobs waiting for you show up here. Each one needs the 2FA Auth Code of the device that will run it.',
        bot: 'Nothing runs until you approve it.',
      },
      {
        spot: 'h-versions',
        sam: 'Versions. Every device should run the same DreamSuite version as this Admin. If one falls behind, it says so here.',
        bot: 'Update the web Admin first, then each device.',
      },
      {
        spot: 'h-health',
        sam: "Server health, for the Owner and Admins: this Admin's memory against its limit. Memory Guard holds sign-ins for a minute at ninety percent, so the server never runs out.",
        bot: 'If it stays high, pick a bigger Render plan.',
      },
      {
        spot: 'h-recent',
        sam: 'And the latest results: what ran, where, and whether it worked.',
        bot: 'Open Jobs and deploys for the full list.',
        last: true,
      },
    ],
  },
  devices: {
    title: 'Your devices',
    stops: [
      {
        spot: null,
        sam: 'This is Your devices. Every PC, laptop and Tower of yours linked to this Admin has a card here.',
        bot: 'Each one dials out to here. Nothing reaches into your PCs.',
      },
      {
        spot: 'list',
        sam: 'A card shows the light, the open Mission, its DreamSuite version and whether its vault is open. Pick a job and press Ask to send it a job.',
        bot: "Then approve it with that device's 2FA Auth Code.",
      },
      {
        spot: 'add',
        sam: 'To add a device, make a pairing code here with your web 2FA Auth Code, then type it into DreamSuite on that PC.',
        bot: 'A pairing code lasts 10 minutes and works once.',
        last: true,
      },
    ],
  },
  jobs: {
    title: 'Jobs and deploys',
    stops: [
      {
        spot: null,
        sam: 'Jobs and deploys lists every job of the last 30 days, on every device, newest first.',
        bot: 'Pushes, pull requests, deploys and test emails.',
      },
      {
        spot: 'j-filter',
        sam: 'Pick a device or a state to narrow the list.',
        bot: "Failed ones carry the device's own words.",
      },
      {
        spot: 'j-list',
        sam: 'Each row says what ran, on which device, when, and how it ended.',
        bot: 'To run one again, ask that device from Devices.',
        last: true,
      },
    ],
  },
  people: {
    title: 'People',
    stops: [
      {
        spot: null,
        sam: 'People is for the Owner and Admins: invites, roles, the inventory, the role switches and the audit log.',
        bot: 'There is no open sign up. Invites only.',
      },
      {
        spot: 'f-inv',
        sam: 'Pick a role, type your 2FA Auth Code and press Make an invite link. Send the link yourself. It works once, for 72 hours.',
        bot: 'They pick their own name, passphrase and authenticator.',
      },
      {
        spot: 'people-p',
        sam: 'Everyone lists each person with an account. Pick a new role and press Change role, or press Remove. Each needs your 2FA Auth Code, and they are signed out at once.',
        bot: 'Only the Owner changes or removes Admins.',
      },
      {
        spot: 'inventory',
        sam: 'Open Manage updates and required checks. Choose one PC, confirm its target version and enter a fresh code. A locked idle PC can restart after approval. To hold pushes, choose a current reference PC and require all tests.',
        bot: 'Confirm the installed version after the next sync. Approval alone does not mean installation.',
      },
      {
        spot: 'switches',
        sam: 'Role switches say what each role may do. Type your code, then tick or untick a switch. Account switches always stay off for the roles below Admin.',
        bot: 'That role is signed out so the change holds at once.',
      },
      {
        spot: 'audit',
        sam: 'The audit log records every sign in, invite, pairing and job, who did it and whether it passed.',
        bot: 'Codes you type are never written here.',
        last: true,
      },
    ],
  },
  missions: {
    title: 'Missions',
    stops: [
      {
        spot: null,
        sam: "Missions is the team's record of each project: who is on it and which devices work on it. The files and keys stay on the PCs.",
        bot: 'You only see the Missions you are on.',
      },
      {
        spot: 'm-make',
        sam: 'The Owner and Admins make a Mission here with a name and, if you like, its repository address.',
        bot: 'Archive one when it is done. Archived ones can be deleted, with a 2FA Auth Code.',
      },
      {
        spot: 'm-list-p',
        sam: 'Each card lists its people and devices, with links to its brief and to who is on what. A Mission lead adds or takes people off. Anyone on a Mission can add their own devices.',
        bot: 'Taking someone off takes their devices off too.',
        last: true,
      },
    ],
  },
  board: {
    title: "Who's on what",
    stops: [
      {
        spot: null,
        sam: 'Who is on what shows every piece of work on a Mission, who owns it, and where it is.',
        bot: 'Only names and branches travel here. Never code.',
      },
      {
        spot: 'b-pick-p',
        sam: 'Pick the Mission. The line under it counts the work in each stage.',
        bot: 'The brief link takes you to its description.',
      },
      {
        spot: 'b-add',
        sam: 'Add work with a title, an owner, the device and the branch it lives on.',
        bot: 'Viewers and Clients read only.',
      },
      {
        spot: 'b-cols',
        sam: 'Three stages: Development is on a PC in a branch. Pre production is merged to the private GitHub main. Production is live. Each card says what its PC reports, like commits not pushed yet.',
        bot: 'Move work along with one press.',
      },
      {
        spot: 'b-done-p',
        sam: 'To hand work to someone, say why and what phase is still owed. It moves only when they accept. Finished work goes to Done, and each card keeps its timeline.',
        bot: 'Handoffs waiting on you show on Home too.',
        last: true,
      },
    ],
  },
  chat: {
    title: 'Chat',
    stops: [
      {
        spot: null,
        sam: 'Chat is for talking with your team: one person, a group you pick, or everyone on a Mission.',
        bot: 'Text only. Every message is gone for good after seven days.',
      },
      {
        spot: 'c-list-p',
        sam: 'Your chats are listed here, with how many messages you have not read. Each Mission you are on has its own chat.',
        bot: 'The Chat link at the top shows your unread count on every page.',
      },
      {
        spot: 'c-new-b',
        sam: 'Start a new chat with one person, or name a group and tick who is in it.',
        bot: 'You can leave a group at any time.',
      },
      {
        spot: 'c-room',
        sam: 'Write in the box and press Enter to send. The server refuses code, keys, passwords and personal data, and says why.',
        bot: 'Share code through GitHub, never in chat.',
      },
      {
        spot: 'c-scroll',
        sam: 'If a message should not be here, press Report under it. It is hidden for everyone until the Owner or an Admin keeps it or removes it.',
        bot: 'Reports are written in the audit log.',
        last: true,
      },
    ],
  },
  reqs: {
    title: 'Requirements',
    stops: [
      {
        spot: null,
        sam: 'Requirements is where a Mission plans and tracks its work the Agile way: gather ideas, rank them, build them in short sprints, test them, and release.',
        bot: 'The Owner switches it on. Each Mission can switch it off.',
      },
      {
        spot: 'q-pick-p',
        sam: 'Pick the Mission. Under it you see what your role lets you do here, the export buttons, and the team roles, like Product Owner and Scrum Master.',
        bot: 'A team role only counts on its own Mission.',
      },
      {
        spot: 'q-add-p',
        sam: 'Add work here: a story says who wants it, what they want and why, with the checks that prove it is done. If it reads like one you already have, I say so.',
        bot: 'Only a person who decides merges duplicates.',
      },
      {
        spot: 'q-inbox-p',
        sam: 'New ideas land in the Inbox. The people who decide sort them into the backlog, the parking lot, or out of scope with a reason.',
        bot: 'Nothing is thrown away. Out of scope keeps why.',
      },
      {
        spot: 'q-backlog-p',
        sam: 'The backlog is ranked. The top is what the team does next. Open a story to move it up, down, or plan it into a sprint once it has points and acceptance criteria.',
        bot: 'Velocity tells you how much fits in a sprint.',
      },
      {
        spot: 'q-sprint-p',
        sam: 'The sprint board has four columns: To do, Doing, Review and Done. Write a short stand-up note each day. When the sprint ends, close it with a review and a retrospective.',
        bot: 'Unfinished work goes back to the top of the backlog.',
      },
      {
        spot: 'q-uat-p',
        sam: 'In UAT, testers mark each acceptance criterion pass or fail. A fail with a note becomes a new bug in the Inbox. When everything passes, release it, and I draft the release notes from what shipped.',
        bot: 'Testers can be Viewers or Clients.',
        last: true,
      },
    ],
  },
  desk: {
    title: 'Help desk',
    stops: [
      {
        spot: null,
        sam: 'The Help desk is where your team tells you what is broken, what they wish it did, or asks a question. Only people on the Mission can file a ticket here, so it is never an open form.',
        bot: 'Every ticket gets a thank-you and an answer.',
      },
      {
        spot: 'd-pick-p',
        sam: 'Pick the Mission, or every ticket you filed or hold. Whoever runs the Mission can switch its Help desk off. Nothing is deleted.',
        bot: 'Switched off, the tickets wait for you.',
      },
      {
        spot: 'd-file-p',
        sam: 'File a ticket here. Give it a short title, say what happened, and pick an area if you know it, so it goes straight to that area owner. Paste a screenshot right into the description.',
        bot: 'Screenshots are drawn again, so nothing hidden in them survives.',
      },
      {
        spot: 'd-list-p',
        sam: 'Find tickets by status, area, or words in the title. Open one to see its conversation. When the team needs your answer, the ticket says Waiting on you, and your reply puts it back under review.',
        bot: 'You hear back on Flight Deck.',
      },
      {
        spot: 'd-areas-p',
        sam: 'If you triage, you set each area and its owner here. In a ticket you change its status and who has it, confirm a duplicate, or turn it into a story on the Requirements page. A person always decides.',
        bot: 'Every change is in the audit log.',
      },
      {
        spot: 'd-crew-p',
        sam: 'Crew Honors thanks the people who make the product better. Points come only when the team accepts, plans or ships a ticket, never just for filing one. Badges say what they were for.',
        bot: 'First Contact, Star Spotter, Co-pilot, Navigator, Mission Legend.',
      },
      {
        spot: 'd-ai-p',
        sam: 'With the AI review on, your own agent on a linked PC reads tickets that look alike and writes a brief that names every ticket, or a draft idea. Personal details stay behind. You decide: Plan it, Explore deeper, or Park it.',
        bot: 'The agent drafts. A person decides.',
        last: true,
      },
    ],
  },
  flight: {
    title: 'Flight Deck',
    stops: [
      {
        spot: null,
        sam: 'Flight Deck is your own page. Everything that waits on you is here, so you never have to go looking.',
        bot: 'Welcome aboard.',
      },
      {
        spot: 'f-now-p',
        sam: 'Needs you now lists each thing waiting on you, with one button: a handoff to accept, a ticket that needs your answer, a ticket assigned to you, a story to test, or unread chat.',
        bot: 'Clear skies means nothing waits.',
      },
      {
        spot: 'f-tix-p',
        sam: 'Your tickets are the open ones you filed or that are assigned to you. Your work is what you own on each Mission.',
        bot: 'Open one to pick up where you left off.',
      },
      {
        spot: 'f-hon-p',
        sam: 'Your Crew Honors: the points and badges your tickets earned on each Mission. When a new badge lands, the robot comes to cheer.',
        bot: 'Well flown!',
      },
      {
        spot: 'f-bell-p',
        sam: 'Notices are the bell. Each line says what happened and opens the page it is about. There is no email: the bell lives here, and the Flight Deck link in the top bar shows how many are new.',
        bot: 'Read notices tidy themselves away after 30 days.',
        last: true,
      },
    ],
  },
  s508: {
    title: 'Section 508',
    stops: [
      {
        spot: null,
        sam: 'Section 508 keeps every gate run your linked PCs sent, exactly as sent, so anyone on the Mission can see how its pages did against WCAG 2.0 A and AA.',
        bot: 'Tested against, never certified.',
      },
      {
        spot: 's5-runs-p',
        sam: 'Runs lists each run, newest first, with its build, its result and how much of the manual list was ticked. Pick a Mission to see only its runs, then Open one.',
        bot: '',
      },
      {
        spot: null,
        sam: 'A report shows whether its hash still matches, what to fix, who ticked each manual item, and badges when the run passed with every item ticked. Print saves it as a PDF.',
        bot: 'A later failed run puts badges on hold.',
        last: true,
      },
    ],
  },
  portfolio: {
    title: 'Portfolio',
    stops: [
      {
        spot: null,
        sam: 'The Portfolio rolls every Mission you can see into one page, in plain words, so you know where things stand without reading every board.',
        bot: 'The view from orbit.',
      },
      {
        spot: 'p-sum-p',
        sam: 'At a glance counts your Missions by health: on track, at risk, off track, or not measured yet. When Clients is on, pick a client to see only their Missions. Print saves the page as a PDF.',
        bot: 'Every chip has an icon and a word, never colour alone.',
      },
      {
        spot: 'p-list',
        sam: 'Each Mission says why it has its health, then the numbers with a line on what each means: velocity, steady pace, said and did, cycle time, UAT, bugs and the gate a linked PC reports. Every chart has Show as a table.',
        bot: "The numbers come from the team's own boards, never guessed.",
        last: true,
      },
    ],
  },
  ai: {
    title: 'AI connections',
    stops: [
      {
        spot: 'a-sum-p',
        sam: 'AI connections rolls up every AI your team uses. At a glance shows how many are connected now, how many requests succeeded, how steady the connections were, and how many things need fixing. Pick the period, and press the question mark on a number to see how it is counted.',
        bot: 'Each number says how many it rests on.',
      },
      {
        spot: 'a-fix-p',
        sam: 'What to improve lists what the numbers point to, worst first, each with where to fix it. An AI that keeps dropping on one PC, or drops more after an update, shows up here.',
        bot: 'Worked out from the numbers, never guessed.',
      },
      {
        spot: 'a-now-p',
        sam: 'Connected now shows each PC and Mission with a light and a word for every AI. Green is connected in that Mission. Yellow is set up but closed. Grey is not set up. A PC that is off shows no data.',
        bot: 'Never colour alone.',
      },
      {
        spot: 'a-stab-p',
        sam: 'Connection stability shows time connected, drops, how long each drop lasted, failed attempts with the reason, and drops by DreamSuite version. Closing the AI or shutting down the PC is never a drop.',
        bot: 'A lost connection is the only drop.',
      },
      {
        spot: 'a-log-p',
        sam: 'What is being used, Success and failure, and Activity show every request by AI, Mission and kind. A refusal is a person saying no, so it is counted apart from failures. Download the activity as a CSV file, or print the page.',
        bot: 'No keys, codes, messages or folder paths ever reach this page.',
        last: true,
      },
    ],
  },
  clients: {
    title: 'Clients',
    stops: [
      {
        spot: 'c-sw-p',
        sam: 'Clients is an optional package. The Owner switches it on for the whole Admin. Switching it off hides it and keeps everything.',
        bot: 'Off by default.',
      },
      {
        spot: 'c-fields-p',
        sam: 'Fields are what every client has besides its title: up to 20, each text, a dropdown, a checkbox or a toggle, and you choose which are required.',
        bot: 'Keep only what you need.',
      },
      {
        spot: 'c-list-p',
        sam: 'Each client has its title and its field values. The values stay sealed on the server, and only people who manage clients see them. Archive a client to hide it; nothing is deleted.',
        bot: 'Everyone else sees just the title.',
      },
      {
        spot: 'c-ms-p',
        sam: 'Pick which client each Mission is for. The Portfolio can then show one client at a time.',
        bot: 'One client per Mission, or none.',
        last: true,
      },
    ],
  },
  rules: {
    title: 'Rules of Behavior',
    stops: [
      {
        spot: 'r-text-p',
        sam: 'These are the Rules of Behavior for this Admin. Everyone reads and accepts them before anything else, and again when they change.',
        bot: 'Each change makes a new version. Old versions are kept.',
      },
      {
        spot: 'r-accept',
        sam: 'Tick the box to say you have read them, then press I accept. The rest of the Admin opens after that.',
        bot: 'Your acceptance is recorded with the version and the time.',
      },
      {
        spot: 'r-owner',
        sam: 'The Owner sees who has accepted which version, and can change the rules with a 2FA Auth Code.',
        bot: 'Saving a change asks everyone to accept again.',
        last: true,
      },
    ],
  },
  report: {
    title: 'Reports',
    stops: [
      { spot: null, sam: 'Reports puts who is on what for every Mission you can see on one page.', bot: 'Read only.' },
      {
        spot: 'r-head',
        sam: 'Press Print to print it, or pick Save as PDF in the print window. Only the report prints.',
        bot: 'Each Mission gets its own table.',
        last: true,
      },
    ],
  },
  brief: {
    title: 'Mission brief',
    stops: [
      {
        spot: null,
        sam: 'The brief is the full description of the Mission: what it is, who it is for and what done looks like. People and agents use it as context for building, documents and outputs.',
        bot: 'Every version is kept.',
      },
      {
        spot: 'br-cur-p',
        sam: 'This is the current brief, with who set it and when.',
        bot: 'Linked PCs get it for their agents.',
      },
      {
        spot: 'br-edit-p',
        sam: 'Mission leads edit it here. Power users send a suggestion instead. An agent on a linked PC can suggest one through DreamSuite too.',
        bot: 'Keys and passwords are refused.',
      },
      {
        spot: 'br-ver-p',
        sam: 'Suggestions wait at the top for a yes or a no. Nothing changes until a person says yes. Older versions stay here to read.',
        bot: 'You decide. Always.',
        last: true,
      },
    ],
  },
  account: {
    title: 'Account',
    stops: [
      {
        spot: null,
        sam: 'Account is your own page. Everything here needs a fresh 2FA Auth Code.',
        bot: 'Only you see your account.',
      },
      {
        spot: 'a-rec',
        sam: 'Recovery codes set up a new authenticator if you lose your phone. Make new ones here; the old ones stop working.',
        bot: 'Write them down somewhere safe.',
      },
      {
        spot: 'a-pass',
        sam: 'Change your passphrase with the current one and a code. Your other sign ins close.',
        bot: 'Twelve characters or more.',
      },
      {
        spot: 'a-out',
        sam: 'Sign out everywhere closes every sign in of yours, this one too.',
        bot: 'Handy after using a computer that is not yours.',
        last: true,
      },
    ],
  },
  help: {
    title: 'Help',
    stops: [
      {
        spot: null,
        sam: "This is the Admin suite's help. Every section is also a lesson I can read to you.",
        bot: 'Press Play lesson on any section.',
      },
      {
        spot: 'hp-fig',
        sam: 'The picture shows how it fits together: you sign in to the web Admin, and your devices dial out to it and do the work with their own keys.',
        bot: 'Your laptop and Tower meet here, never directly.',
        last: true,
      },
    ],
  },
};
