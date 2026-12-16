// THE FIRST-LOAD DEMO TOUR. The real screens
// are filled with made-up data, a DEMO ribbon stays on top, nothing the page asks can change anything, and Samantha
// and the robot explain each screen in turn. At the end the page reloads with the real data and the setup wizard.
// Flow: loaded first (index.html), wraps the app bridge once; the wrapper answers from demo data only while the tour
// runs. wizard.js asks Tour.wanted() before its first page and calls Tour.start(); Menu, Walkthroughs with Samantha
// picks any tour from ui/tours.js (the grand tour, Getting started, Agent management, The line, Self-correction and
// you), and help.html starts one with ?tour=<id>. Samantha's lines play in her recorded voice (Voice: on or off).
// Works with: ui/tours.js (the stops), ui/voice/lines.js (her clips), ui/demo-data.js (made-up runs, checks, team
// items), ui/app-start.js (window.DS.go), ui/wizard.js, ui/console.js and ui/missions.js (the screens shown),
// ui/app-tours.css (.tour*, .demo-ribbon).
(function () {
  'use strict';
  const T = window.__TAURI__;
  // Commands that only read: passed through during the tour, so the frame of the app stays alive.
  const READS = [
    'app_info',
    'vault_status',
    'lock_status',
    'engine_status',
    'drive_space',
    'machine_health',
    'memory_guard_view',
    'speech_status',
    'needs_view',
    'updates_check',
    'updates_installed',
    'kit_releases',
    'kit_rules',
    'mission_rules',
    'glossary_view',
    'screens_list',
    'vault_quick_status',
  ];
  let on = false;
  // Made-up Missions for the hangar, shaped like missions_list's answer.
  function missions() {
    const step = (id, title, done) => ({ id, title, done, why: done ? '' : 'Still to do in this pretend Mission.' });
    const ship = (id, name, purpose, repo, n) => ({
      id,
      name,
      purpose,
      status: 'active',
      created: 0,
      repo,
      repo_found: repo,
      stack: ['node', 'html'],
      shape: 'web',
      dir: 'D:\\DreamSuite\\projects\\' + id,
      startup: ['card', 'rules', 'repo', 'docs', 'security', 'checks', 'briefing', 'approved'].map((s, i) =>
        step(s, s, i < n),
      ),
    });
    return {
      current: 'notes-app',
      legacy: false,
      legacy_items: [],
      missions: [
        ship('notes-app', 'Notes app (demo)', 'A small notes web app, used to show the tour.', 'you/notes-app', 8),
        ship(
          'star-runner',
          'Star Runner (demo)',
          'A pretend browser game with a high-score table.',
          'you/star-runner',
          5,
        ),
        ship('shop-site', 'Shop site (demo)', 'A pretend shop page with a basket.', null, 2),
      ],
    };
  }
  if (T && T.core && typeof T.core.invoke === 'function') {
    const raw = T.core.invoke.bind(T.core);
    // Answers from demo data while the tour runs; refuses anything that would change something.
    const invoke = (cmd, args) => {
      if (!on) return raw(cmd, args);
      if (cmd === 'console_view' && window.DS_DEMO_DATA) {
        const d = window.DS_DEMO_DATA(Date.now())[args && args.section];
        return d
          ? Promise.resolve(d)
          : Promise.reject(new Error('This screen has no demo data: it fills in once your project runs.'));
      }
      if (cmd === 'missions_list') return Promise.resolve(missions());
      if (cmd === 'mission_push_state') return Promise.resolve({ branch: 'notes-search', ahead: 2 });
      if (cmd === 'link_status')
        return Promise.resolve({
          linked: true,
          origin: 'https://admin.example.com',
          name: 'Tower',
          online: true,
          last_ok: Math.floor(Date.now() / 1000) - 4,
          error: '',
          recent: [
            {
              title: 'Push this branch to GitHub',
              ok: true,
              text: 'Pushed claude/demo.',
              at: Math.floor(Date.now() / 1000) - 60,
            },
          ],
          jobs: ['push_branch', 'open_pull_request', 'deploy_render', 'send_test_email', 'deploy_azure', 'deploy_aws'],
        });
      if (cmd === 'web_site_check')
        return Promise.resolve([
          String((args && args.address) || 'https://admin.example.com'),
          [
            { what: 'The name is found on the internet', ok: true, say: 'Found (2 addresses).' },
            { what: 'HTTPS works, with a valid certificate', ok: true, say: 'Working.' },
            { what: 'DreamSuite answers its health check', ok: true, say: 'Running.' },
          ],
        ]);
      if (cmd === 'mission_releases') return Promise.resolve(['notes-app-v0.2.0', 'notes-app-v0.1.0']);
      if (cmd === 'mission_stack_view')
        return Promise.resolve({
          stack: [
            { name: 'Node.js', version: '24', source: 'card' },
            { name: 'HTML and CSS', version: '', source: 'card' },
          ],
          found: [{ name: 'Node.js', version: '24', found_in: 'package.json', catalogue: true }],
          shapes: [{ id: 'web', title: 'Web app', what: 'A page and a small server', items: ['node', 'html'] }],
          shape: 'web',
          suggest: 'web',
        });
      if (READS.includes(cmd)) return raw(cmd, args);
      return Promise.reject(new Error('This is the demo: nothing changes here. Finish the tour to set up for real.'));
    };
    const core = Object.assign({}, T.core, { invoke });
    try {
      T.core = core;
    } catch {
      /* a read-only bridge: the tour then shows real (empty) screens */
    }
    if (T.core !== core) {
      try {
        Object.defineProperty(T, 'core', { value: core });
      } catch {
        /* as above */
      }
    }
  }

  // The stops: which screen, what Samantha says, what the robot adds.
  // The tours, from ui/tours.js; the grand tour runs on first load.
  const TOURS = window.DS_TOURS || { first: { title: 'The grand tour', stops: [] } };
  let STOPS = TOURS.first.stops;
  let tourId = 'first';
  let at = 0;
  let box = null;
  let ribbon = null;
  let then = null;

  // Makes one element with an optional class and text.
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  // True when this computer has not seen the tour yet.
  function wanted() {
    if (new URLSearchParams(location.search).get('pop')) return false;
    try {
      return !localStorage.getItem('ds.tour.done');
    } catch {
      return false;
    }
  }
  // Her recorded voice for a line, when the voice tool has spoken it (ui/voice/lines.js), and the switch for it.
  let voice = null;
  const voiceOn = () => {
    try {
      return localStorage.getItem('ds.tour.voice') !== 'off';
    } catch {
      return true;
    }
  };
  // Stops her voice if a clip is playing.
  function hush() {
    if (voice) {
      voice.pause();
      voice = null;
    }
  }
  // Plays Samantha's line for this stop, if it was recorded and her voice is on.
  function speak(text) {
    hush();
    const V = window.SAMANTHA_VOICE && window.SAMANTHA_VOICE.lines;
    const clip = V && V[text];
    if (!clip || !voiceOn()) return;
    voice = new Audio('voice/' + clip);
    voice.play().catch(() => {
      voice = null;
    });
  }
  // Rings one thing on screen for this stop, and takes the ring off the last one.
  function ring(id) {
    document.querySelectorAll('.tour-spot').forEach((x) => x.classList.remove('tour-spot'));
    const t = id && document.getElementById(id);
    if (t) t.classList.add('tour-spot');
  }
  // Draws the tour card for the current stop and shows its screen.
  function draw() {
    const s = STOPS[at];
    if (s.view && window.DS) window.DS.go(s.view);
    ring(s.spot);
    box.replaceChildren();
    const head = el('div', 'tour__head');
    head.append(el('strong', '', TOURS[tourId].title));
    const vb = el('button', 'linkish', voiceOn() ? 'Voice: on' : 'Voice: off');
    vb.type = 'button';
    vb.setAttribute('aria-pressed', String(voiceOn()));
    vb.addEventListener('click', () => {
      try {
        localStorage.setItem('ds.tour.voice', voiceOn() ? 'off' : 'on');
      } catch {
        /* stays as it is */
      }
      if (voiceOn()) speak(s.sam);
      else hush();
      vb.textContent = voiceOn() ? 'Voice: on' : 'Voice: off';
      vb.setAttribute('aria-pressed', String(voiceOn()));
    });
    head.append(vb);
    const sam = el('div', 'tour__who');
    const sp = el('img', 'tour__face');
    sp.src = 'samantha.webp';
    sp.alt = '';
    const st = el('p', 'tour__say');
    st.append(el('strong', '', 'Samantha: '), document.createTextNode(s.sam));
    sam.append(sp, st);
    const bot = el('div', 'tour__who tour__who--bot');
    const bp = el('img', 'tour__face');
    bp.src = 'bot/' + (s.last ? 'cheer' : at === 0 ? 'wave' : 'thumb') + '.webp';
    bp.alt = '';
    const bt = el('p', 'tour__say');
    bt.append(el('strong', '', 'Robot: '), document.createTextNode(s.bot));
    bot.append(bp, bt);
    const foot = el('div', 'tour__foot');
    foot.append(el('span', 'tour__n', at + 1 + ' of ' + STOPS.length));
    const back = el('button', 'ghost', 'Back');
    back.type = 'button';
    back.disabled = at === 0;
    back.addEventListener('click', () => {
      at--;
      draw();
    });
    const next = el('button', 'go', s.last ? (then ? 'Set me up' : 'Finish') : 'Next');
    next.type = 'button';
    next.addEventListener('click', () => {
      if (s.last) end();
      else {
        at++;
        draw();
      }
    });
    const skip = el('button', 'linkish', walking ? 'Stop' : 'Skip the tour');
    skip.type = 'button';
    skip.hidden = !!s.last;
    skip.addEventListener('click', end);
    foot.append(skip, back, next);
    box.append(head, sam, bot, foot);
    next.focus();
    speak(s.sam);
  }
  // Starts a tour (the grand tour unless another is named): the ribbon, the card and the first stop.
  function start(done, id) {
    if (on || walking) return;
    tourId = TOURS[id] ? id : 'first';
    STOPS = TOURS[tourId].stops;
    if (!STOPS.length) return;
    on = true;
    at = 0;
    then = done || null;
    document.body.classList.add('demo');
    ribbon = el('div', 'demo-ribbon', 'DEMO: pretend data, nothing here is real');
    ribbon.setAttribute('role', 'status');
    box = el('section', 'tour');
    box.setAttribute('aria-label', TOURS[tourId].title + ' with Samantha');
    document.body.append(ribbon, box);
    draw();
  }
  // SHOW ME: plays one screen's walk (ui/walks.js) on that screen as it is, with the person's own data. No
  // ribbon, no pretend data (the bridge is left alone), and no reload at the end.
  let walking = false;
  // Plays one screen's Show me walk on the real screen, with no demo data.
  function walk(view) {
    const W = window.DS_SCREEN_WALKS || {};
    if (on || walking || !W[view]) return false;
    tourId = 'walk-' + view;
    TOURS[tourId] = {
      title: 'Show me: ' + W[view].title,
      what: '',
      stops: W[view].stops.map((s) => Object.assign({ view }, s)),
    };
    STOPS = TOURS[tourId].stops;
    at = 0;
    then = null;
    walking = true;
    box = el('section', 'tour tour--walk');
    box.setAttribute('aria-label', TOURS[tourId].title + ' with Samantha');
    document.body.append(box);
    draw();
    return true;
  }
  // Ends the tour and opens the page fresh, so every screen reads the real data again; the wizard opens next if
  // setup is left.
  function end() {
    hush();
    ring(null);
    if (walking) {
      walking = false;
      if (box) box.remove();
      box = null;
      delete TOURS[tourId];
      tourId = 'first';
      return;
    }
    try {
      localStorage.setItem('ds.tour.done', '1');
      localStorage.setItem('ds.tour.' + tourId, '1');
    } catch {
      /* the tour may show again next start */
    }
    on = false;
    if (then) {
      const t = then;
      then = null;
      t();
    }
    location.replace(location.pathname);
  }
  // The walkthrough picker: every tour with its one line and whether it was watched.
  function pick() {
    const dlg = document.getElementById('tours-dlg');
    const list = document.getElementById('tours-list');
    if (!dlg || !list) return;
    list.replaceChildren(
      ...Object.keys(TOURS).map((id) => {
        const li = el('li');
        const b = el('button', 'tours__b');
        b.type = 'button';
        let seen = false;
        try {
          seen = !!localStorage.getItem('ds.tour.' + id);
        } catch {
          /* not known */
        }
        b.append(
          el('strong', '', TOURS[id].title + (seen ? ' (watched)' : '')),
          el('span', '', TOURS[id].what + ' ' + TOURS[id].stops.length + ' stops.'),
        );
        b.addEventListener('click', () => {
          dlg.close();
          start(null, id);
        });
        li.append(b);
        return li;
      }),
    );
    dlg.showModal();
  }
  // Menu, Walkthroughs with Samantha opens the picker; help.html links here with ?tour=<id> to start one at once.
  document.addEventListener('DOMContentLoaded', () => {
    const b = document.getElementById('menu-tour');
    if (b)
      b.addEventListener('click', () => {
        const m = document.getElementById('menu');
        if (m) m.open = false;
        pick();
      });
    const x = document.getElementById('tours-close');
    if (x) x.addEventListener('click', () => document.getElementById('tours-dlg').close());
    const want = new URLSearchParams(location.search).get('tour');
    if (want && TOURS[want] && !new URLSearchParams(location.search).get('pop'))
      setTimeout(() => start(null, want), 600);
    // Help's Show me opens index.html?walk=<screen>: the screen opens, then its walk plays.
    const wv = new URLSearchParams(location.search).get('walk');
    if (wv && (window.DS_SCREEN_WALKS || {})[wv] && !new URLSearchParams(location.search).get('pop'))
      setTimeout(() => {
        if (window.DS) window.DS.go(wv);
        walk(wv);
      }, 900);
  });

  window.Tour = { wanted, start, pick, walk, active: () => on || walking };
})();
