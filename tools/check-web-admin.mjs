// check-web-admin.mjs - the web Admin suite's walks and help stay true: every stop of Samantha's page walks
// (ui/webtours.js) rings a thing that is on its page (an id in web/public/<page>.html), every line she says there has
// its recorded clip (ui/voice/lines.js), every page has its walk and its Walk button, and every help section the web
// Samantha answers from (websam.js IDS) is in the help pack.
// Flow: read the walks, the pages, the clips and the help pack -> print each fault -> exit 1 on any.
// Works with: ui/webtours.js, web/public/*.html, web/public/websam.js, ui/voice/lines.js, ui/help-pack.js, npm test.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The repository folder.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Runs one of the app's plain data scripts and returns its window.
function load(rel) {
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), box);
  return box.window;
}
const tours = load('ui/webtours.js').DS_WEB_TOURS;
const lines = load('ui/voice/lines.js').SAMANTHA_VOICE.lines;
const pack = load('ui/help-pack.js').HELP_PACK;
const PAGES = {
  lobby: 'lobby.html',
  home: 'home.html',
  devices: 'devices.html',
  jobs: 'jobs.html',
  people: 'team.html',
  missions: 'missions.html',
  board: 'board.html',
  chat: 'chat.html',
  rules: 'rules.html',
  reqs: 'reqs.html',
  desk: 'desk.html',
  flight: 'flight.html',
  report: 'report.html',
  s508: 's508.html',
  portfolio: 'portfolio.html',
  ai: 'ai.html',
  clients: 'clients.html',
  brief: 'brief.html',
  help: 'help.html',
  account: 'account.html',
};
const faults = [];
for (const [id, file] of Object.entries(PAGES)) {
  const html = fs.readFileSync(path.join(ROOT, 'web', 'public', file), 'utf8');
  if (!html.includes(`data-page="${id}"`)) faults.push(file + ': body needs data-page="' + id + '"');
  if (!html.includes('id="walk"')) faults.push(file + ': no Walk me through this page button (id="walk")');
  // The page's own scripts must start its walk when the button is pressed, or the button does nothing.
  const own = [...html.matchAll(/<script src="\/web\/([a-z0-9-]+\.js)"/g)].map((m) => m[1]);
  const wired = own.some((js) =>
    fs.readFileSync(path.join(ROOT, 'web', 'public', js), 'utf8').includes(`WebSam.walk('${id}')`),
  );
  if (!wired) faults.push(file + ": no script of its own calls WebSam.walk('" + id + "') from the Walk button");
  const t = tours[id];
  if (!t) {
    faults.push('ui/webtours.js: no walk for ' + id);
    continue;
  }
  t.stops.forEach((s, i) => {
    if (s.spot && !html.includes(`id="${s.spot}"`))
      faults.push('ui/webtours.js ' + id + ' stop ' + (i + 1) + ': "' + s.spot + '" is not on ' + file);
    if (!lines[s.sam])
      faults.push('ui/webtours.js ' + id + ' stop ' + (i + 1) + ': no recorded clip (run tools/samantha-voice.mjs)');
  });
  if (!t.stops[t.stops.length - 1].last) faults.push('ui/webtours.js ' + id + ': the last stop needs last: true');
}
const ids =
  (/const IDS = \[([^\]]*)\]/.exec(fs.readFileSync(path.join(ROOT, 'web', 'public', 'websam.js'), 'utf8')) || [
    '',
    '',
  ])[1].match(/'[^']+'/g) || [];
for (const q of ids) {
  const id = q.slice(1, -1);
  if (!pack.entries.some((e) => e.id === id))
    faults.push('websam.js answers from help section ' + id + ', which is not in ui/help.html');
}
// The phone's home screen app: every page links the manifest and runs edge to edge, and the manifest opens full screen
// from the whole site with both icons there, so a phone (a Galaxy S23 Ultra among them) shows no browser bar.
const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'public', 'admin.webmanifest'), 'utf8'));
if (man.display !== 'fullscreen' || man.scope !== '/' || man.start_url !== '/')
  faults.push('web/public/admin.webmanifest: needs display fullscreen, scope / and start_url /');
for (const size of ['192x192', '512x512']) {
  const icon = (man.icons || []).find((x) => x.sizes === size);
  if (!icon || !fs.existsSync(path.join(ROOT, 'web', 'public', icon.src.replace(/^\/web\//, ''))))
    faults.push('web/public/admin.webmanifest: no ' + size + ' icon under /web/');
}
for (const file of fs.readdirSync(path.join(ROOT, 'web', 'public')).filter((f) => f.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(ROOT, 'web', 'public', file), 'utf8');
  if (!html.includes('<link rel="manifest" href="/web/admin.webmanifest">'))
    faults.push('web/public/' + file + ': does not link /web/admin.webmanifest');
  if (!/name="viewport" content="[^"]*viewport-fit=cover/.test(html))
    faults.push('web/public/' + file + ': the viewport needs viewport-fit=cover');
}
for (const f of faults) console.error('web admin: ' + f);
if (faults.length) process.exit(1);
console.log(
  'web admin: ' +
    Object.keys(PAGES).length +
    ' pages, ' +
    Object.values(tours).reduce((n, t) => n + t.stops.length, 0) +
    ' walk stops, all recorded; ' +
    ids.length +
    ' help sections',
);
