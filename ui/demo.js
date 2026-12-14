// THE FIRST-LOAD DEMO TOUR (Goliath, 2026-12-13: "on first load ... a walkthrough on all the components of the system
// in the real screens that is fake projects; fake data; and fake logs ... to show what it will look like once they
// finish the setup and start the process with Samantha being the guide and the robot as a team"). The real screens
// are filled with made-up data, a DEMO ribbon stays on top, nothing the page asks can change anything, and Samantha
// and the robot explain each screen in turn. At the end the page reloads with the real data and the setup wizard.
// Flow: loaded first (index.html), wraps the app bridge once; the wrapper answers from demo data only while the tour
// runs. wizard.js asks Tour.wanted() before its first page and calls Tour.start(); Menu, Take the tour runs it again.
// Works with: ui/demo-data.js (made-up runs, checks, team items), ui/app.js (window.DS.go), ui/wizard.js,
// ui/console.js and ui/missions.js (the screens shown), ui/app.css (.tour*, .demo-ribbon).
(function () {
  'use strict';
  const T = window.__TAURI__;
  // Commands that only read: passed through during the tour, so the frame of the app stays alive.
  const READS = ['app_info', 'vault_status', 'lock_status', 'engine_status', 'drive_space', 'machine_health', 'speech_status',
    'needs_view', 'updates_check', 'updates_installed', 'kit_releases', 'kit_rules', 'screens_list', 'vault_quick_status'];
  let on = false;
  // Made-up Missions for the hangar, shaped like missions_list's answer.
  function missions() {
    const step = (id, title, done) => ({ id, title, done, why: done ? '' : 'Still to do in this pretend Mission.' });
    const ship = (id, name, purpose, repo, n) => ({ id, name, purpose, status: 'active', created: 0, repo, repo_found: repo, stack: ['node', 'html'], shape: 'web',
      dir: 'D:\\DreamSuite\\projects\\' + id, startup: ['card', 'rules', 'repo', 'docs', 'security', 'checks', 'briefing', 'approved'].map((s, i) => step(s, s, i < n)) });
    return { current: 'notes-app', legacy: false, legacy_items: [], missions: [
      ship('notes-app', 'Notes app (demo)', 'A small notes web app, used to show the tour.', 'you/notes-app', 8),
      ship('star-runner', 'Star Runner (demo)', 'A pretend browser game with a high-score table.', 'you/star-runner', 5),
      ship('shop-site', 'Shop site (demo)', 'A pretend shop page with a basket.', null, 2)] };
  }
  if (T && T.core && typeof T.core.invoke === 'function') {
    const raw = T.core.invoke.bind(T.core);
    // Answers from demo data while the tour runs; refuses anything that would change something.
    const invoke = (cmd, args) => {
      if (!on) return raw(cmd, args);
      if (cmd === 'console_view' && window.DS_DEMO_DATA) {
        const d = window.DS_DEMO_DATA(Date.now())[args && args.section];
        return d ? Promise.resolve(d) : Promise.reject(new Error('This screen has no demo data: it fills in once your project runs.'));
      }
      if (cmd === 'missions_list') return Promise.resolve(missions());
      if (cmd === 'mission_releases') return Promise.resolve(['notes-app-v0.2.0', 'notes-app-v0.1.0']);
      if (cmd === 'mission_stack_view') return Promise.resolve({ stack: [{ name: 'Node.js', version: '24', source: 'card' }, { name: 'HTML and CSS', version: '', source: 'card' }],
        found: [{ name: 'Node.js', version: '24', found_in: 'package.json', catalogue: true }], shapes: [{ id: 'web', title: 'Web app', what: 'A page and a small server', items: ['node', 'html'] }], shape: 'web', suggest: 'web' });
      if (READS.includes(cmd)) return raw(cmd, args);
      return Promise.reject(new Error('This is the demo: nothing changes here. Finish the tour to set up for real.'));
    };
    const core = Object.assign({}, T.core, { invoke });
    try { T.core = core; } catch (e) { /* a read-only bridge: the tour then shows real (empty) screens */ }
    if (T.core !== core) { try { Object.defineProperty(T, 'core', { value: core }); } catch (e) { /* as above */ } }
  }

  // The stops: which screen, what Samantha says, what the robot adds.
  const STOPS = [
    { view: null, sam: 'Hi, I\'m Samantha. Before we set things up, let me show you around with a pretend project, so you can see what DreamSuite looks like when it is busy. Nothing here is real, and nothing you press changes anything.', bot: 'And I\'m the helper robot. I do the jobs; she explains them.' },
    { view: 'missions', sam: 'This is the hangar. Each ship is a Mission: one project with its own folder, rules and GitHub home. The one On board is what every screen shows.', bot: 'Start Claude on a bay gives your AI helper its instructions, ready to copy.' },
    { view: 'runs', sam: 'Every check run lands here: when, where it ran, and whether it passed. Open a run to see which check failed and its last lines.', bot: 'Red rows are the ones I would look at first.' },
    { view: 'line', sam: 'The line is your conveyor belt. Every change travels from your computer, through its pull request, into main. Green is fine, yellow is waiting, red needs you.', bot: 'What needs you sits at the top, so you never have to hunt for it.' },
    { view: 'suites', sam: 'Suites are the groups of checks. A flaky one, that passes and fails at random, gets flagged so it is fixed instead of ignored.', bot: 'A check is never switched off to get green. That is a rule.' },
    { view: 'speed', sam: 'Speed watches how long checks take and flags any run that took far longer than usual, so a slow line gets fixed early.', bot: 'Double green means it passed on your computer and on GitHub.' },
    { view: 'team', sam: 'The Team board is where your AI helpers hand work to each other and ask you to decide things.', bot: 'Press an item to answer it. Ask an agent, top right, sends them a message from any screen.' },
    { view: 'chan', sam: 'Channels turn a wish of yours into a written contract the AI agrees to, before anything gets built.', bot: 'You approve the contract; then the work starts.' },
    { view: 'reactor', sam: 'The Reactor holds the mechanical rules checked before every push, like no leftover conflict markers.', bot: 'Same rule, same answer, every time.' },
    { view: 'keys', sam: 'And this is your key vault. Your keys live here, locked with a code from your phone. Your AI helpers ask for a job to be done; you approve it with a 2FA Auth Code. They never see a key.', bot: 'I keep the vault shut when you walk away.' },
    { view: null, sam: 'That\'s the tour. Now let\'s set you up for real. It takes a few minutes, the app does the work, and I\'ll be right here.', bot: 'Let\'s go!', last: true },
  ];
  let at = 0; let box = null; let ribbon = null; let then = null;

  // Makes one element with an optional class and text.
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  // True when this computer has not seen the tour yet.
  function wanted() { if (new URLSearchParams(location.search).get('pop')) return false; try { return !localStorage.getItem('ds.tour.done'); } catch (e) { return false; } }
  // Draws the tour card for the current stop and shows its screen.
  function draw() {
    const s = STOPS[at];
    if (s.view && window.DS) window.DS.go(s.view);
    box.replaceChildren();
    const sam = el('div', 'tour__who');
    const sp = el('img', 'tour__face'); sp.src = 'samantha.webp'; sp.alt = '';
    const st = el('p', 'tour__say'); st.append(el('strong', '', 'Samantha: '), document.createTextNode(s.sam));
    sam.append(sp, st);
    const bot = el('div', 'tour__who tour__who--bot');
    const bp = el('img', 'tour__face'); bp.src = 'bot/' + (s.last ? 'cheer' : at === 0 ? 'wave' : 'thumb') + '.webp'; bp.alt = '';
    const bt = el('p', 'tour__say'); bt.append(el('strong', '', 'Robot: '), document.createTextNode(s.bot));
    bot.append(bp, bt);
    const foot = el('div', 'tour__foot');
    foot.append(el('span', 'tour__n', (at + 1) + ' of ' + STOPS.length));
    const back = el('button', 'ghost', 'Back'); back.type = 'button'; back.disabled = at === 0; back.addEventListener('click', () => { at--; draw(); });
    const next = el('button', 'go', s.last ? 'Set me up' : 'Next'); next.type = 'button'; next.addEventListener('click', () => { if (s.last) end(); else { at++; draw(); } });
    const skip = el('button', 'linkish', 'Skip the tour'); skip.type = 'button'; skip.hidden = !!s.last; skip.addEventListener('click', end);
    foot.append(skip, back, next);
    box.append(sam, bot, foot);
    next.focus();
  }
  // Starts the tour: the ribbon, the card and the first stop.
  function start(done) {
    if (on) return;
    on = true; at = 0; then = done || null;
    document.body.classList.add('demo');
    ribbon = el('div', 'demo-ribbon', 'DEMO: pretend data, nothing here is real'); ribbon.setAttribute('role', 'status');
    box = el('section', 'tour'); box.setAttribute('aria-label', 'Tour with Samantha');
    document.body.append(ribbon, box);
    draw();
  }
  // Ends the tour and reloads, so every screen reads the real data again; the wizard opens next if setup is left.
  function end() {
    try { localStorage.setItem('ds.tour.done', '1'); } catch (e) { /* the tour may show again next start */ }
    on = false;
    if (then) { const t = then; then = null; t(); }
    location.reload();
  }
  // Menu, Take the tour: runs it again from the start.
  document.addEventListener('DOMContentLoaded', () => {
    const b = document.getElementById('menu-tour');
    if (b) b.addEventListener('click', () => { const m = document.getElementById('menu'); if (m) m.open = false; start(); });
  });

  window.Tour = { wanted, start, active: () => on };
})();
