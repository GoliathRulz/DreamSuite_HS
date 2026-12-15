// SAMANTHA'S WALKTHROUGHS ON THE WEB ADMIN (Goliath, 2026-12-15: "I want to have the online version of the admin to
// have Samantha's ability to speak as well and include the robot where appropriate"). One short walk per Admin suite
// page, as plain data: each stop rings one thing on the page (spot: its id), Samantha says her line in her recorded
// voice and the robot adds a short tip. The voice tool (tools/samantha-voice.mjs) records every Samantha line once,
// offline; tools/check-web-admin.mjs checks every spot is on its page and every line has its clip.
// Flow: web/public/websam.js reads window.DS_WEB_TOURS[page] when the person presses "Walk me through this page".
// Works with: web/public/websam.js (the player), web/public/*.html (the spots), tools/samantha-voice.mjs.
window.DS_WEB_TOURS = {
  home: { title: 'Home', stops: [
    { spot: null, sam: 'Welcome to your Admin suite. This is the meeting point for all your DreamSuite devices, from your phone or any browser.', bot: 'I run errands between the pages. Nothing here holds a key.' },
    { spot: 'h-devices', sam: 'Your devices at a glance. A green light means that PC is on and dialing in to this Admin right now.', bot: 'Grey just means off. Jobs for it wait.' },
    { spot: 'h-waiting', sam: 'Jobs waiting for you show up here. Each one needs the 2FA Auth Code of the device that will run it.', bot: 'Nothing runs until you approve it.' },
    { spot: 'h-versions', sam: 'Versions. Every device should run the same DreamSuite version as this Admin. If one falls behind, it says so here.', bot: 'Update the web Admin first, then each device.' },
    { spot: 'h-recent', sam: 'And the latest results: what ran, where, and whether it worked.', bot: 'Open Jobs and deploys for the full list.', last: true },
  ] },
  devices: { title: 'Devices', stops: [
    { spot: null, sam: 'This is Devices. Every PC, laptop and Tower linked to this Admin has a card here.', bot: 'Each one dials out to here. Nothing reaches into your PCs.' },
    { spot: 'list', sam: 'A card shows the light, the open Mission, its DreamSuite version and whether its vault is open. Pick a job and press Ask to send it a job.', bot: 'Then approve it with that device\'s 2FA Auth Code.' },
    { spot: 'add', sam: 'To add a device, make a pairing code here with your web 2FA Auth Code, then type it into DreamSuite on that PC.', bot: 'A pairing code lasts 10 minutes and works once.', last: true },
  ] },
  jobs: { title: 'Jobs and deploys', stops: [
    { spot: null, sam: 'Jobs and deploys lists every job of the last 30 days, on every device, newest first.', bot: 'Pushes, pull requests, deploys and test emails.' },
    { spot: 'j-filter', sam: 'Pick a device or a state to narrow the list.', bot: 'Failed ones carry the device\'s own words.' },
    { spot: 'j-list', sam: 'Each row says what ran, on which device, when, and how it ended.', bot: 'To run one again, ask that device from Devices.', last: true },
  ] },
  people: { title: 'People', stops: [
    { spot: null, sam: 'People is where the owner invites someone and reads the audit log.', bot: 'There is no open sign up. Invites only.' },
    { spot: 'f-inv', sam: 'Type your 2FA Auth Code and press Make an invite link. Send the link yourself. It works once, for 72 hours.', bot: 'They pick their own name, passphrase and authenticator.' },
    { spot: 'people-p', sam: 'Everyone lists each person with an account. To remove a member, type your 2FA Auth Code and press Remove. They are signed out at once.', bot: 'Let them back in the same way.' },
    { spot: 'audit', sam: 'The audit log records every sign in, invite, pairing and job, who did it and whether it passed.', bot: 'Codes you type are never written here.', last: true },
  ] },
  account: { title: 'Account', stops: [
    { spot: null, sam: 'Account is your own page. Everything here needs a fresh 2FA Auth Code.', bot: 'Only you see your account.' },
    { spot: 'a-rec', sam: 'Recovery codes set up a new authenticator if you lose your phone. Make new ones here; the old ones stop working.', bot: 'Write them down somewhere safe.' },
    { spot: 'a-pass', sam: 'Change your passphrase with the current one and a code. Your other sign ins close.', bot: 'Twelve characters or more.' },
    { spot: 'a-out', sam: 'Sign out everywhere closes every sign in of yours, this one too.', bot: 'Handy after using a computer that is not yours.', last: true },
  ] },
  help: { title: 'Help', stops: [
    { spot: null, sam: 'This is the Admin suite\'s help. Every section is also a lesson I can read to you.', bot: 'Press Play lesson on any section.' },
    { spot: 'hp-fig', sam: 'The picture shows how it fits together: you sign in to the web Admin, and your devices dial out to it and do the work with their own keys.', bot: 'Your laptop and Tower meet here, never directly.', last: true },
  ] },
};
