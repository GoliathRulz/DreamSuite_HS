// The window's main script, first of eight parts loaded in order by ui/index.html: the shared helpers, Home's
// summary, Mission Control, publishing, signing keys, setup, the studio shell and Show me. The engine, kit and game
// commands take no arguments, so nothing here can steer the engine. The vault commands take only a passphrase, a
// code, a key's name and its value; key values never come back. Text is set with textContent only (never HTML).
// Flow: each part puts what the others read on window.DSApp and takes what it reads from the parts before it; a read
// of a later part's name goes through window.DSApp when it runs. State more than one part sets lives in shared.
// app-start.js's start() reads app_info and the engine status, then shows setup or the studio; go() switches views;
// each view's wire*/load* function asks its fixed command (home_view, gate_stats, security_view and the rest) and
// draws the answer.
// Works with: ui/app-rules.js, ui/app-line.js, ui/app-vault.js, ui/app-machine.js, ui/app-studio.js,
// ui/app-security.js, ui/app-start.js (the other parts), ui/index.html (the views), ui/app.css and its parts,
// src-tauri/src/lib.rs (the commands), ui/missions.js, ui/brief.js, ui/samstage.js, ui/robot.js, ui/chart3d.js.
'use strict';
(() => {
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const listen = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
  const $ = (id) => document.getElementById(id);
  // State that more than one part of the window's script sets: each part reads and changes it here.
  const shared = {};
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stations = Array.from(document.querySelectorAll('#stations li:not(.rocket)'));

  // Lights The Line's stations up to where the followed change is.
  function lightLine(on) {
    stations.forEach((li, i) => {
      if (!on) {
        li.classList.remove('lit');
        return;
      }
      // Pacing: each station lights long enough to be seen; reduced motion lights them all at once.
      setTimeout(() => li.classList.add('lit'), reduced ? 0 : i * 140);
    });
  }

  // HOME'S SUMMARY (home_view): the "Right now" tiles, Mission Control's ships and the robot's lines. Read every minute
  // while Home shows; nothing here is guessed: a count the run book cannot give is left out.
  let home = null;
  const ago = (iso) => {
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    return m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago';
  };
  // Draws Home's number tiles from the home summary.
  function homeTiles(v) {
    const ul = $('home-kpis');
    ul.replaceChildren();
    const need = v.needs.red + v.needs.amber;
    const tiles = [
      [String(v.active), 'active runs', 'running now', v.active ? 'ok' : ''],
      [
        String(v.fixing),
        v.fixing === 1 ? 'change being fixed' : 'changes being fixed',
        'a check failed on it',
        v.fixing ? 'bad' : 'ok',
      ],
      [
        String(need),
        need === 1 ? 'item needs action' : 'items need action',
        'from the run log',
        v.needs.red ? 'bad' : need ? 'warn' : 'ok',
      ],
      [String(v.inFlight), 'in flight', 'not live yet', ''],
      [
        v.lastLive ? ago(v.lastLive.at) : 'none yet',
        'last live',
        v.lastLive ? v.lastLive.title : 'no deploy reported',
        '',
      ],
      [
        v.week.passRate == null ? 'no runs' : v.week.passRate + '%',
        'passed this week',
        v.week.runs + (v.week.runs === 1 ? ' run' : ' runs'),
        v.week.passRate == null ? '' : v.week.passRate >= 90 ? 'ok' : v.week.passRate >= 70 ? 'warn' : 'bad',
      ],
    ];
    tiles.forEach(([val, l, sub, state]) => {
      const li = document.createElement('li');
      if (state) li.dataset.state = state;
      const a = document.createElement('span');
      a.className = 'kpi__v';
      a.textContent = val;
      const b = document.createElement('span');
      b.className = 'kpi__l';
      b.textContent = l;
      const c = document.createElement('span');
      c.className = 'kpi__s';
      c.textContent = sub;
      li.append(a, b, c);
      ul.append(li);
    });
  }
  // Reads the home summary and redraws Home, The Line and Mission Control.
  async function loadHome() {
    let v;
    try {
      v = await invoke('home_view');
    } catch (err) {
      $('line-focus').textContent = 'Mission Control could not read the run book: ' + String(err);
      return;
    }
    home = v;
    homeTiles(v);
    missionDraw(v);
    if (v.active > 0) document.dispatchEvent(new CustomEvent('validation-active', { detail: v.active }));
    botStatus();
    window.DSApp.drawNeeds();
    pubLoad();
  }
  // THE ROBOT'S LINES in the Updates card: a status line from the summary, and a factoid every 40 seconds, the run
  // book's own numbers first, then tips about the app and the harness. Every tip is true of this app as built.
  const TIPS = [
    "Every update is checked against the owner's signature before it installs. Unsigned is refused.",
    'Press Ctrl K to search every section, rule and release.',
    'The Security tab scans the open source inside me every 6 hours against the public vulnerability database.',
    'If the Admin stops, I restart it, waiting a little longer each time. Five stops in ten minutes and I leave it for you.',
    'A pull request runs the gate only once it has the ready-for-ci label.',
    'Gate health shows how fast your checks run and how often they pass, day by day.',
    'Charts open in 3D if you like; the flat view always has the exact numbers.',
    'Your keys live in the vault, locked with your passphrase and a two-factor code. They never go in a chat.',
    'Pop a chart out to its own window with the pop-out button, then move it to any screen.',
    'Samantha has a cat joke for every occasion. Ask her about the harness and see.',
    'Each ship in Mission Control is a change in flight. A red lane means a check failed on it.',
    'The Logic map shows which checks ran, which waited and how they tie together.',
    'Locked screen? Work keeps running underneath. Unlock with your PIN, passcode or two-factor code.',
    'Kit files are generated, never edited by hand. Every one is checked against its manifest when I start.',
  ];
  let factI = Math.floor(Math.random() * TIPS.length);
  let factTimer = 0;
  let factN = 0;
  // Builds the helper robot's status line from the home summary.
  function botStatus() {
    if (!home || $('upd-none').hidden) return;
    const v = home;
    const bits = [];
    if (v.active) bits.push(v.active + (v.active === 1 ? ' run going' : ' runs going'));
    if (v.fixing) bits.push(v.fixing + (v.fixing === 1 ? ' change being fixed' : ' changes being fixed'));
    if (v.inFlight) bits.push(v.inFlight + ' in flight');
    void bits;
    $('upd-none').textContent = 'Everything is up to date.';
    drawHave(v);
  }
  // UPDATES holds real updates only: what is ready, what is installed here, and what went live on your line lately.
  // Tips live with Samantha.
  async function drawHave(v) {
    const li = (a, b) => {
      const x = document.createElement('li');
      const s = document.createElement('strong');
      s.textContent = a;
      const t = document.createElement('span');
      t.className = 'sub';
      t.textContent = b;
      x.append(s, t);
      return x;
    };
    const have = [];
    try {
      const i = await invoke('app_info');
      have.push(li('DreamSuite ' + i.app_version, 'build ' + i.app_commit));
      have.push(li('Harness Kit ' + i.kit_version, 'checked file for file at start'));
    } catch {
      /* the header says it */
    }
    try {
      (await invoke('updates_installed')).forEach((c) =>
        have.push(
          li(
            c.name + ' ' + (c.current || 'built in'),
            c.previous ? 'roll back keeps ' + c.previous : 'signed releases only',
          ),
        ),
      );
    } catch {
      /* none yet */
    }
    $('upd-have').replaceChildren(...have);
    const sh = (v && v.shipped) || [];
    $('upd-live').replaceChildren(
      ...(sh.length
        ? sh.map((s) => li((s.pr ? '#' + s.pr + ' ' : '') + s.title, ago(s.at)))
        : [
            li(
              'Nothing yet',
              v && v.found ? 'no deploy reported in the run book' : 'once your project deploys, it shows here',
            ),
          ]),
    );
  }
  // Shows the robot's next rotating fact on Home.
  function botFact() {
    const el = $('bot-fact');
    if (!el || current !== 'home' || document.hidden || $('upd-ok').hidden) return;
    const facts = [];
    if (home && home.found) {
      if (home.week.runs)
        facts.push(
          'This week ' +
            home.week.runs +
            (home.week.runs === 1 ? ' run' : ' runs') +
            ' went through, and ' +
            home.week.passRate +
            '% passed.',
        );
      if (home.lastLive)
        facts.push('Last thing that went live: "' + home.lastLive.title + '", ' + ago(home.lastLive.at) + '.');
      if (home.focus && home.focus.at !== 'smoke')
        facts.push(
          'I am keeping an eye on ' +
            (home.focus.pr ? '#' + home.focus.pr : 'the next change') +
            '. It is at ' +
            home.focus.at +
            '.',
        );
    }
    const useData = facts.length && factN % 3 === 0;
    const text = useData ? facts[Math.floor(Math.random() * facts.length)] : TIPS[factI++ % TIPS.length];
    factN++;
    el.textContent = text;
    el.classList.remove('bot-fact--in');
    void el.offsetWidth;
    el.classList.add('bot-fact--in');
    const img = $('upd-bot').querySelector('.bot__img');
    if (img && window.Bot) {
      window.Bot.setPose(img, useData ? 'scan' : factN % 4 === 0 ? 'wave' : 'thumb');
      if (factN % 3 === 1) window.Bot.chatter('short');
    }
  }
  // He pops in on other screens with a one-line summary of what that screen shows, at most once in 10 minutes each.
  const sumAt = {};
  // Has the robot sum up a view once every ten minutes at most.
  function botSum(view, pose, text) {
    if (!window.Bot || current !== view || !text) return;
    if (sumAt[view] && Date.now() - sumAt[view] < 600000) return;
    sumAt[view] = Date.now();
    window.Bot.come(pose, text, { kind: 'sum-' + view, always: true, from: 'wave' });
  }
  // Hooks up Home's buttons, tips and refresh timer.
  function wireHome() {
    setInterval(() => {
      if (current === 'home' && !document.hidden) loadHome();
    }, 60000);
    if (POP) {
      document.addEventListener('linetab', (e) => {
        if (e.detail === 'home') loadHome();
      });
      return;
    }
    loadHome();

    document.addEventListener('linetab', (e) => {
      if (e.detail === 'run') window.DSApp.drawRun();
      if (e.detail === 'home') {
        loadHome();
        clearTimeout(factTimer);
        factTimer = setTimeout(botFact, 4000);
      }
    });
    setInterval(botFact, 40000);
    setTimeout(botFact, 5000);
    // His voice settings
    const snd = $('set-bot-sound');
    const vol = $('set-bot-vol');
    snd.checked = store.get('set.botsound') !== '0';
    if (store.get('set.botvol') !== null) vol.value = store.get('set.botvol');
    snd.addEventListener('change', () => store.set('set.botsound', snd.checked ? '1' : '0'));
    vol.addEventListener('input', () => store.set('set.botvol', vol.value));
    $('bot-try').addEventListener('click', () => window.Bot && window.Bot.chatter('', true));
  }

  // MISSION CONTROL: Home's overview of the line. One lane per change in flight, each with its own ship (picked by its
  // pull request number, so a change keeps its ship), launched from a pad on the left; the lanes run past a gate for
  // every step of the line and meet at the space station, the main build, named with the commit of its newest deploy.
  // The full detail of every run lives on the full line (the Admin Console today). Every ship and number comes from the
  // run book (home_view); nothing is drawn that the book does not say. Every step of the line as a gate. The run book
  // records Precheck to Smoke; Ask, Contract and Build come before a change's first run, so a ship is never placed
  // there, and they are drawn a little quieter.
  const MC_STAGES = [
    ['ask', 'Ask', 0.13, 1],
    ['contract', 'Contract', 0.22, 1],
    ['build', 'Build', 0.31, 1],
    ['precheck', 'Precheck', 0.4],
    ['gate', 'Gate', 0.49],
    ['merge', 'Merge', 0.58],
    ['deploy', 'Deploy', 0.67],
    ['smoke', 'Smoke', 0.76],
  ];
  const MC_WORDS = {
    pass: 'passed',
    fail: 'failed',
    running: 'running',
    live: 'is live',
    deploying: 'deploying',
    'not-live': 'passed, not live yet',
    'not-told': 'passed; no deploy reported',
    waits: 'waiting',
    quiet: 'went quiet',
  };
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, at) => {
    const e = document.createElementNS(NS, tag);
    Object.entries(at || {}).forEach(([k, v]) => e.setAttribute(k, v));
    return e;
  };
  let mcLast = null;
  let mcKey = '';
  // The Mission's public twin, read by pubLoad: whether it publishes, and its last public release (Deep Space).
  let pubLast = null;
  let pubOn = false;
  // Draws Mission Control's gates and ships from the home summary.
  function missionDraw(v) {
    mcLast = v;
    const box = $('mc-scene');
    if (!box) return;
    const flights = (v && v.flights) || [];
    const W = Math.max(520, Math.round(box.getBoundingClientRect().width) || 900);
    const n = Math.max(1, flights.length);
    const H = Math.max(250, 104 + n * 74);
    const top = 62;
    const lane = (i) => (n === 1 ? (top + H) / 2 : top + 18 + i * ((H - top - 66) / (n - 1)));
    // A private Mission that publishes gets Deep Space after the station: the stages squeeze left.
    const deep = pubOn;
    const fxOf = (f) => (deep ? f * 0.8 : f);
    const sx = deep ? Math.min(Math.round(W * 0.8), W - 196) : W - 92;
    const sy = (top + H) / 2 + 4;
    const key = JSON.stringify([W, flights, v?.main, v?.traffic, pubOn, pubLast?.version]);
    const fresh = key !== mcKey;
    mcKey = key;
    if (!fresh) return;
    const svg = sv('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      width: W,
      height: H,
      'aria-hidden': 'true',
      class: 'mc__svg',
    });
    // Stage gates across the top, a very light blue line down between each section.
    MC_STAGES.forEach(([id, word, fx, before], i) => {
      const x = Math.round(W * fxOf(fx));
      if (i < MC_STAGES.length - 1) {
        const xs = Math.round(W * fxOf((fx + MC_STAGES[i + 1][2]) / 2));
        svg.append(sv('line', { x1: xs, x2: xs, y1: 8, y2: H - 8, class: 'mc__sep' }));
      }
      const g = sv('g', { class: 'mc__gate' + (before ? ' mc__gate--before' : '') });
      g.append(sv('image', { href: 'line/' + id + '.webp', x: x - 13, y: 6, width: 26, height: 26 }));
      const t = sv('text', { x, y: 46, class: 'mc__stage', 'text-anchor': 'middle' });
      t.textContent = word;
      g.append(t);
      svg.append(g);
    });
    // The lanes: straight from the pad, then a curve into the station's dock.
    const rows = flights.length ? flights : [null];
    rows.forEach((f, i) => {
      const y = Math.round(lane(i));
      const xe = Math.round(W * fxOf(0.78));
      const path =
        'M 70 ' +
        y +
        ' L ' +
        xe +
        ' ' +
        y +
        ' C ' +
        (xe + 60) +
        ' ' +
        y +
        ', ' +
        (sx - 110) +
        ' ' +
        sy +
        ', ' +
        (sx - 58) +
        ' ' +
        sy;
      svg.append(sv('path', { d: path, class: 'mc__lane' + (f && f.light === 'red' ? ' mc__lane--red' : '') }));
      svg.append(sv('image', { href: 'mc/pad.webp', x: 14, y: y - 4, width: 56, height: 30 }));
    });
    const st = sv('image', {
      href: 'mc/station.webp',
      x: sx - 58,
      y: sy - 62,
      width: 124,
      height: 124,
      class: 'mc__station',
    });
    svg.append(st);
    const main = v && v.main;
    const nm = sv('text', { x: sx + 4, y: Math.min(H - 24, sy + 80), class: 'mc__name', 'text-anchor': 'middle' });
    nm.textContent = main ? main.name : 'Main build';
    svg.append(nm);
    const bn = sv('text', { x: sx + 4, y: Math.min(H - 8, sy + 96), class: 'mc__build', 'text-anchor': 'middle' });
    bn.textContent = main && main.build ? 'build ' + main.build : 'no deploy reported yet';
    svg.append(bn);
    if (deep) {
      // Deep Space: the public repository, past the station. A dashed lane, a ringed planet, the last public version.
      const dx = Math.round(W - 52);
      const xs = Math.round((sx + 66 + dx - 30) / 2);
      svg.append(sv('line', { x1: xs, x2: xs, y1: 8, y2: H - 8, class: 'mc__sep' }));
      const dt = sv('text', { x: dx, y: 46, class: 'mc__stage', 'text-anchor': 'middle' });
      dt.textContent = 'Deep Space';
      svg.append(dt);
      svg.append(
        sv('path', { d: 'M ' + (sx + 60) + ' ' + sy + ' L ' + (dx - 26) + ' ' + sy, class: 'mc__lane mc__lane--deep' }),
      );
      const g = sv('g', { class: 'mc__deep' + (pubLast ? ' mc__deep--live' : '') });
      g.append(sv('circle', { cx: dx, cy: sy, r: 22, class: 'mc__planet' }));
      g.append(sv('ellipse', { cx: dx, cy: sy, rx: 34, ry: 8, class: 'mc__ring' }));
      svg.append(g);
      const dn = sv('text', { x: dx, y: Math.min(H - 24, sy + 80), class: 'mc__name', 'text-anchor': 'middle' });
      dn.textContent = 'Public';
      svg.append(dn);
      const dv = sv('text', { x: dx, y: Math.min(H - 8, sy + 96), class: 'mc__build', 'text-anchor': 'middle' });
      dv.textContent = pubLast ? pubLast.version : 'not yet';
      svg.append(dv);
    }
    const traffic = $('mc-traffic');
    const live = flights.filter((f) => f.word === 'running').length;
    const count = v?.traffic ?? flights.length;
    traffic.textContent = count
      ? live +
        ' validating · ' +
        flights.filter((f) => f.light === 'red').length +
        ' need attention · ' +
        flights.length +
        ' of ' +
        count +
        ' lanes shown'
      : 'No recorded activity in flight';
    box.replaceChildren(svg);
    // The ships, as images over the scene so they can float and fly.
    const ol = $('mc-text');
    ol.replaceChildren();
    rows.forEach((f, i) => {
      const y = Math.round(lane(i));
      const ship = document.createElement('div');
      ship.className = 'mc__ship' + (f && f.light === 'red' ? ' mc__ship--red' : '');
      const img = document.createElement('img');
      img.alt = '';
      img.width = 54;
      img.height = 30;
      img.src = 'mc/ship' + (((f && f.pr ? f.pr : i) % 6) + 1) + '.webp';
      ship.append(img);
      const stage = f ? MC_STAGES.find((x) => x[0] === f.at) : null;
      const x = f ? Math.round(W * fxOf(stage ? stage[2] : 0.3)) - 27 : 20;
      if (f) {
        const lab = document.createElement('span');
        lab.className = 'mc__label';
        const status =
          f.light === 'red' || f.word === 'fail'
            ? 'Failed'
            : f.word === 'live'
              ? 'Done'
              : f.word === 'quiet' || f.word === 'waits'
                ? 'Waiting'
                : ['pass', 'not-live', 'not-told'].includes(f.word)
                  ? 'Completed'
                  : f.word === 'running' && ['precheck', 'gate', 'smoke'].includes(f.at)
                    ? 'Validating'
                    : 'Working';
        lab.dataset.status = status;
        lab.textContent = (f.pr ? '#' + f.pr + ' · ' : '') + status;
        lab.title =
          (f.pr ? '#' + f.pr + ' ' : '') +
          f.title +
          ': ' +
          (stage ? stage[1] : f.at) +
          ', ' +
          (MC_WORDS[f.word] || f.word);
        ship.append(lab);
        const li = document.createElement('li');
        li.textContent = lab.title;
        ol.append(li);
      }
      ship.style.top = y - 26 + 'px';
      ship.style.setProperty('--x', x + 'px');
      ship.style.animationDelay = reduced ? '0s' : i * 0.35 + 's';
      if (!reduced && f) {
        ship.style.transform = 'translateX(24px)';
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            ship.style.transform = 'translateX(' + x + 'px)';
          }),
        );
      } else ship.style.transform = 'translateX(' + x + 'px)';
      box.append(ship);
    });
    const cap = $('line-focus');
    if (!v || !v.found)
      cap.textContent =
        'No run on the line yet. Once your project runs its checks, each change in flight launches from a pad here and flies toward the main build.';
    else if (!flights.length)
      cap.textContent =
        'Nothing in flight. ' +
        (v.lastLive
          ? 'Last to dock: "' + v.lastLive.title + '", ' + ago(v.lastLive.at) + '.'
          : 'Your next change launches from the pad.');
    else {
      const red = flights.filter((f) => f.light === 'red').length;
      cap.textContent =
        flights.length +
        (flights.length === 1 ? ' change in flight' : ' changes in flight') +
        (red ? ', ' + red + ' held by a failed check (red lane)' : '') +
        '. Point at a ship for where it is.';
    }
  }
  // PUBLISH TO PUBLIC: the walkthrough card under Mission Control. Shown only for a private
  // Mission (repository name ends in _private). Run the checks lists each one; the Publish button shows only when all
  // pass, and needs a 2FA Auth Code. The last public release is drawn as Deep Space on the line.
  // Reads whether the boarded Mission publishes and its last public release.
  async function pubLoad() {
    const card = $('pub-card');
    if (!card) return;
    let s;
    try {
      s = await invoke('publish_status');
    } catch {
      $('pub-card').hidden = true;
      return;
    }
    pubLast = s.last || null;
    pubOn = !!s.offered;
    $('pub-card').hidden = !s.offered;
    $('pub-where').textContent = s.offered ? s.repo + ' to ' + s.public : '';
    skLoad();
    $('pub-last').textContent = s.last
      ? 'Last public release: ' + s.last.version + ', ' + ago(new Date(s.last.at * 1000).toISOString()) + '.'
      : 'Nothing published yet.';
    if (mcLast !== null) missionDraw(mcLast);
  }
  // Draws the list of checks, a tick or a cross with the reason.
  function pubSteps(c) {
    const ul = $('pub-steps');
    ul.replaceChildren();
    c.steps.forEach(([what, ok, words]) => {
      const li = document.createElement('li');
      li.dataset.state = ok ? 'ok' : 'bad';
      const b = document.createElement('b');
      b.textContent = (ok ? 'Passed: ' : 'Held: ') + what;
      const s = document.createElement('span');
      s.textContent = ' ' + words;
      li.append(b, s);
      ul.append(li);
    });
    $('pub-ver').textContent = c.version;
    $('pub-go-form').hidden = !c.ready;
  }
  // SIGNING KEYS (lib.rs signing_key_status / signing_key_make): the key's names and, once made, its public half.
  async function skLoad() {
    let k;
    try {
      k = await invoke('signing_key_status');
    } catch {
      return;
    }
    if (!$('sk-kn').value) $('sk-kn').value = k.key_name;
    if (!$('sk-pn').value) $('sk-pn').value = k.pass_name;
    $('sk-done').hidden = !k.pubkey;
    $('sk-pub').textContent = k.pubkey || '';
    $('sk-pq').hidden = !k.pq_pubkey;
    // A Mission with a working key only adds the post-quantum one: no new password is needed.
    const addPq = !!k.pubkey && !k.pq_pubkey;
    for (const id of ['sk-pw', 'sk-pw2']) {
      $(id).required = !addPq;
      $(id).closest('label').hidden = addPq;
    }
    $('sk-go').textContent = addPq ? 'Add the post-quantum key to GitHub' : 'Make the key and add it to GitHub';
  }
  // Hooks up the signing key section of the Publish card.
  function wireSigning() {
    const say = (t) => {
      $('sk-msg').textContent = t || '';
    };
    const open = (which) => (e) => {
      e.preventDefault();
      invoke('publish_open', { which }).catch((x) => say(String(x)));
    };
    $('sk-new').onclick = open('new');
    $('sk-token').onclick = open('token');
    $('sk-secrets').onclick = open('secrets');
    $('sk-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('sk-pub').textContent);
        say('The public key is copied.');
      } catch {
        say('Select the key above and copy it.');
      }
    };
    $('sk-form').onsubmit = async (e) => {
      e.preventDefault();
      const b = $('sk-go');
      b.disabled = true;
      say('Making the key and sealing it to GitHub. This takes a few seconds.');
      try {
        const r = await invoke('signing_key_make', {
          keyName: $('sk-kn').value.trim(),
          passName: $('sk-pn').value.trim(),
          password: $('sk-pw').value,
          again: $('sk-pw2').value,
          code: $('sk-code').value.trim(),
        });
        say(r);
        if (window.Bot)
          window.Bot.come('cheer', 'Key made and locked away on GitHub.', { kind: 'install', always: true });
        await skLoad();
        $('sk-done').scrollIntoView({ block: 'nearest' });
      } catch (x) {
        say(String(x));
      } finally {
        $('sk-pw').value = '';
        $('sk-pw2').value = '';
        $('sk-code').value = '';
        b.disabled = false;
      }
    };
  }
  // Hooks up the Publish to public card.
  function wirePublish() {
    if (!$('pub-card')) return;
    const msg = (t) => {
      $('pub-msg').textContent = t || '';
    };
    $('pub-new').onclick = (e) => {
      e.preventDefault();
      invoke('publish_open', { which: 'new' }).catch((x) => msg(String(x)));
    };
    wireSigning();
    $('pub-check').onclick = async () => {
      msg('Checking. The full local check can take a few minutes.');
      $('pub-check').disabled = true;
      $('pub-go-form').hidden = true;
      try {
        const c = await invoke('publish_check');
        pubSteps(c);
        msg(
          c.ready
            ? 'Every check passed. Type a 2FA Auth Code to publish ' + c.version + '.'
            : 'Fix the held checks, then run them again.',
        );
      } catch (x) {
        msg(String(x));
      } finally {
        $('pub-check').disabled = false;
      }
    };
    $('pub-go-form').onsubmit = async (e) => {
      e.preventDefault();
      const b = $('pub-go');
      b.disabled = true;
      msg('Publishing: checks again, backup, push, release.');
      try {
        const r = await invoke('publish_public', { code: $('pub-code').value.trim() });
        $('pub-code').value = '';
        $('pub-go-form').hidden = true;
        msg(r.public + ' ' + r.version + ' is public.');
        if (window.Bot)
          window.Bot.come('cheer', r.version + ' is out in Deep Space.', { kind: 'install', always: true });
        pubLoad();
      } catch (x) {
        msg(String(x));
      } finally {
        b.disabled = false;
      }
    };
    pubLoad();
  }
  // Hooks up Mission Control's controls once.
  function wireMission() {
    if (!$('mc-scene')) return;
    let t = 0;
    window.addEventListener('resize', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        mcKey = '';
        if (mcLast !== null) missionDraw(mcLast);
      }, 200);
    });
  }

  // One home for the engine's state: the status bar at the bottom.
  function setState(kind, words) {
    const p = $('sb-engine');
    if (!p) return;
    p.className = kind === 'ok' ? 'ok' : kind === 'bad' ? 'bad' : '';
    p.textContent = 'Engine: ' + words.toLowerCase();
  }

  // The setup steps the app does by itself, in the kit's order.
  const AUTO_IDS = ['machine', 'install', 'project', 'tiles', 'runner', 'devices', 'proof'];
  // The kit's own instructions for the steps the app cannot do yet (kit setup/setup.js, version 2.0.0), shortened.
  const HOWTO = {
    owner: [
      'The owner is the one account that runs the Admin. You make it on the Admin itself, so your password never passes through the app.',
      "Open a terminal in your project folder (inside the workspace's projects folder) and run: npm run harness:admin. Leave it running.",
      'It prints a one-time setup code, good for 60 minutes. Open http://127.0.0.1:8787/console/ in your browser.',
      'Type the code, an owner name and a password of 12 characters or more.',
      'Add the key it shows to your authenticator app and type the 6-digit code back.',
    ],
    ai: [
      'Pick which AI does each job (one for everything, or one per job). The choice lives in ai.roles.json in your project.',
      "Run the kit's setup page from your project folder (npm run harness:setup) and fill in the AI roles step: the model name from your provider's docs and the name of the environment variable that holds its key.",
      'Your API keys never go in a page or a file: each one goes in an environment variable on the machines that use it.',
      'Then, in a terminal where those variables are set, run: npm run harness:ai -- check --live',
    ],
    github: [
      'Push the project to a GitHub repository first (git remote add origin ..., then git push).',
      'Labels: make a label named ready-for-ci. A pull request runs the gate only once it has it.',
      'Branches: protect your main branch and make the check named harness-gate required.',
      'Secrets: on the Console, make a runner key (it needs a fresh authenticator code), then add it as the Actions secret HARNESS_KEY. Never paste it in a chat.',
      'Variables: only if your Admin has a web address, add HARNESS_URL with it. An Admin on this computer needs none (DreamSuite reports runs for you).',
      "Then mark it done on the kit's setup page (npm run harness:setup, GitHub's settings, I set all four).",
    ],
  };
  // Says a kit step's detail in plain words where the kit's own words are technical.
  function plainDetail(s) {
    const t = String(s.detail || '');
    if (s.id === 'machine' && /is not the top of a git repository/.test(t)) {
      return /[\\/]projects$/.test(
        t
          .split(', ')
          .pop()
          .replace(/ is not the top of a git repository$/, ''),
      )
        ? 'Node and git are ready. Your project needs a folder of its own with git: Set up my project makes one, named after your project, inside projects.'
        : 'Node and git are ready. Your project folder is not a git repository yet: Set up my project makes it one for you.';
    }
    return t;
  }
  // Draws the setup steps with their states and buttons.
  function drawSteps(steps) {
    const ul = $('steps');
    ul.replaceChildren();
    // Steps still to do first; the done ones fold into one line that opens to show them (usability review).
    const todo = steps.filter((s) => s.state !== 'done');
    const done = steps.filter((s) => s.state === 'done');
    let doneBox = null;
    if (done.length && todo.length) {
      const li = document.createElement('li');
      li.className = 'steps__done';
      doneBox = document.createElement('details');
      const sm = document.createElement('summary');
      sm.textContent = (done.length === 1 ? '1 step' : done.length + ' steps') + ' done: show them';
      const inner = document.createElement('ul');
      inner.className = 'steps';
      doneBox.append(sm, inner);
      li.append(doneBox);
    }
    todo
      .concat(doneBox ? [] : done)
      .concat(doneBox ? done : [])
      .forEach((s, i) => {
        const into = doneBox && s.state === 'done' ? doneBox.lastChild : ul;
        const li = document.createElement('li');
        li.style.animationDelay = reduced ? '0s' : i * 70 + 'ms';
        const state = document.createElement('span');
        state.className = 'state ' + (['done', 'todo', 'later'].includes(s.state) ? s.state : 'todo');
        state.textContent = s.state;
        const body = document.createElement('div');
        const t = document.createElement('div');
        t.className = 'title';
        t.textContent = s.title;
        const d = document.createElement('div');
        d.className = 'detail';
        d.textContent = plainDetail(s);
        body.append(t, d);
        // A step the app can do points at Let the app do it; one it cannot do yet opens the kit's own how-to for it.
        if (s.state === 'todo') {
          if (AUTO_IDS.includes(s.id)) {
            const go = document.createElement('button');
            go.type = 'button';
            go.className = 'step-go';
            // An installed kit older than this app's is an update: the same form installs it.
            const update = s.id === 'install' && /^harness\/ holds /.test(s.detail || '');
            go.textContent = update ? 'Update the kit' : 'Do it for me';
            go.addEventListener('click', () => {
              const f = $('auto');
              f.hidden = false;
              f.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
              // The code box is the one thing left to type: it gets the cursor (the answers are filled in already).
              const v = $('a-vault-note');
              (v && !v.hidden ? $('a-vault') : $('a-code')).focus({ preventScroll: true });
              f.classList.remove('auto--ping');
              void f.offsetWidth;
              f.classList.add('auto--ping');
            });
            body.append(go);
          } else if (HOWTO[s.id]) {
            const how = document.createElement('details');
            how.className = 'step-how';
            const sm = document.createElement('summary');
            sm.textContent = 'Show me how';
            const ol = document.createElement('ol');
            HOWTO[s.id].forEach((x) => {
              const li2 = document.createElement('li');
              li2.textContent = x;
              ol.append(li2);
            });
            const note = document.createElement('p');
            note.className = 'hint';
            note.textContent = 'Press Check again when you have done it.';
            how.append(sm, ol, note);
            body.append(how);
          }
        }
        li.append(state, body);
        into.append(li);
      });
    if (doneBox) ul.append(doneBox.parentNode);
  }

  // FILLED IN FOR YOU: the project name comes from the mission (or the workspace folder), the branch is main, checks
  // run on GitHub's machines, and the proof runs. Only the 2FA Auth Code is asked, because setup writes into the
  // project. Typed answers are kept. Fills the setup answers the user has not typed, from the mission or workspace, and
  // shows them in one line.
  async function prefillAuto(ws) {
    const p = $('a-project');
    if (!p.value) {
      let name = '';
      try {
        const l = await invoke('missions_list');
        const m = l && l.missions.find((x) => x.id === l.current);
        if (m) name = m.name;
      } catch {
        /* no missions yet */
      }
      if (!name)
        name =
          String(ws || '')
            .split(/[\\/]/)
            .filter(Boolean)
            .pop() || 'My project';
      p.value = name.slice(0, 80);
    }
    const runner = $('a-runner');
    const where = runner.options[runner.selectedIndex] ? runner.options[runner.selectedIndex].text : '';
    $('a-sum').textContent =
      p.value +
      ', branch ' +
      ($('a-branch').value || 'main') +
      ', checks on ' +
      where.replace(/ \(.*\)$/, '') +
      ($('a-proof').checked ? ', proof on' : '');
  }

  // THE NEXT ACTION: one button that moves setup on from where it stands, so the user never has to guess between Check
  // again, the vault and the form. Answers typed in the form stay when the vault opens.
  shared.setupWaitsVault = false;
  // Picks and shows the one next action for setup from its steps and the vault's state.
  async function setupNext(steps, all, autoLeft) {
    const box = $('setup-next');
    const t = $('setup-next-t');
    const b = $('setup-next-b');
    const show = (text, label, act) => {
      t.textContent = text;
      b.textContent = label;
      b.onclick = act;
      box.hidden = false;
    };
    if (all) {
      box.hidden = true;
      return;
    } // Open the studio is the one action left.
    if (autoLeft) {
      let v = { exists: false, open: false };
      try {
        v = await invoke('vault_status');
      } catch {
        /* treated as no vault */
      }
      if (!v.open) {
        return show(
          v.exists
            ? 'Next: open your key vault. The app needs its 2FA code to set up your project; your answers below stay.'
            : 'Next: make your key vault. It holds the 2FA code that guards setup; your answers below stay.',
          v.exists ? 'Unlock the vault and continue' : 'Create the vault and continue',
          () => {
            shared.setupWaitsVault = true;
            window.DSApp.openVault();
          },
        );
      }
      return show(
        'Ready: the answers are filled in for you. Type your 2FA Auth Code and the app does every step it can by itself.',
        'Type the code and set it up',
        () => {
          $('auto').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
          if (!$('a-project').value) $('a-answers').open = true;
          (!$('a-project').value ? $('a-project') : $('a-code')).focus({ preventScroll: true });
        },
      );
    }
    const manual = steps.find((x) => x.state === 'todo');
    if (manual)
      return show('Next: ' + manual.title + '. The app cannot do this one for you yet.', 'Show me how', () => {
        const li = [...$('steps').children].find(
          (x) => x.querySelector('.title') && x.querySelector('.title').textContent === manual.title,
        );
        const how = li && li.querySelector('details');
        if (how) how.open = true;
        if (li) li.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      });
    box.hidden = true;
  }

  // SETUP FIRST. The setup screen shows until every kit step says done; then the studio opens by itself. While
  // the app cannot yet finish the steps itself (Phase 0), the studio can still be opened as a preview.
  shared.lastSteps = [];
  // THE STUDIO SHELL: one section at a time, picked in the side menu, each with its dreamscape banner, a line under the
  // title and a tip from Samantha. Setup is a section like the others and gets a tick once every step is done; the app
  // opens on Setup until then, on Home after.
  const VIEWS = window.DS_VIEWS;
  const store = {
    get: (k) => {
      try {
        return localStorage.getItem('ds.' + k);
      } catch {
        return null;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem('ds.' + k, v);
      } catch {
        /* private mode */
      }
    },
  };
  // Coming back from Help (index.html#back) returns to the section the user left, kept for this window only.
  let current = (() => {
    try {
      return location.hash === '#back' ? sessionStorage.getItem('ds.lastView') || '' : '';
    } catch {
      return '';
    }
  })();
  // POP-OUT WINDOWS (Studio 2 step 7): a showing-only section in a window of its own (popout.rs). This page is the same
  // in both: ?pop=<section> makes it that section alone, with a screen picker in place of the menus.
  // NOT BUILT YET: these screens leave the side menu and search; Help, What is coming next lists them. Their sections
  // stay so an old saved place still opens honestly.
  const SOON = [];
  // Every section pops out but Keys and vault, Setup, Settings and the Admin (popout.rs VIEWS).
  const POPS = [
    'home',
    'missions',
    'runs',
    'line',
    'suites',
    'speed',
    'team',
    'chan',
    'reactor',
    'vr',
    'a3d',
    'gate',
    'rel',
    'pc',
    'play',
    'map',
    'devices',
    'rules',
    'data',
    'tech',
    'sec',
    'brief',
    'help',
  ];
  const POP = (() => {
    const v = new URLSearchParams(location.search).get('pop');
    return POPS.includes(v) ? v : null;
  })();
  // While setup is left, only these screens open (the Updates card on Home stays, so an update can install).
  const OPEN_IN_SETUP = ['setup', 'settings', 'help', 'home'];
  shared.setupLeft = false;
  shared.preUpdated = false;
  // The names the update window puts before a content update's steps, and how long it waits before offering help.
  const PREUP_NAMES = { amazing3d: 'Amazing3D', rules: 'Rules package' };
  const PREUP_STALL_MS = 30000;
  // Shows "Updating before setup" while the app brings in the newest signed versions: each step as it happens, a real
  // download bar, Skip for now while checking or downloading (never while installing), and help when nothing moves.
  async function updateBeforeSetup() {
    const d = document.createElement('dialog');
    d.className = 'about preup';
    d.setAttribute('aria-labelledby', 'preup-h');
    d.addEventListener('cancel', (e) => e.preventDefault());
    const h = document.createElement('h2');
    h.id = 'preup-h';
    h.textContent = 'Updating before setup';
    const t = document.createElement('p');
    t.className = 'tl';
    t.textContent = 'In short: the app gets its newest signed versions first, so setup runs on the newest build.';
    const bar = document.createElement('div');
    bar.className = 'progress progress--busy';
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', 'Update progress');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    const fill = document.createElement('span');
    bar.append(fill);
    // The step goes to screen readers once per step; the megabytes and percent are shown but not read out each time.
    const say = document.createElement('p');
    say.setAttribute('role', 'status');
    say.textContent = 'Looking for updates...';
    const det = document.createElement('p');
    det.className = 'preup__det';
    const acts = document.createElement('div');
    acts.className = 'preup__acts';
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'ghost';
    skip.textContent = 'Skip for now';
    const again = document.createElement('button');
    again.type = 'button';
    again.textContent = 'Try again';
    again.hidden = true;
    acts.append(again, skip);
    d.append(h, t, bar, say, det, acts);
    document.body.append(d);
    d.showModal();
    let last = Date.now();
    let phase = '';
    let canSkip = true;
    let retry = false;
    let skipped = false;
    const stallTimer = setInterval(() => {
      if (!canSkip || skipped || Date.now() - last < PREUP_STALL_MS) return;
      det.textContent =
        'Nothing has come in for 30 seconds. Your connection may be slow or blocked (a work network can block it). ' +
        'You can wait, try again, skip for now, or install the newest version by hand from dreamsuitehe.com/downloads.html.';
      again.hidden = false;
    }, 1000);
    const off = listen
      ? await listen('update-progress', (e) => {
          const p = e.payload || {};
          last = Date.now();
          again.hidden = true;
          const who = PREUP_NAMES[p.id] ? PREUP_NAMES[p.id] + ': ' : '';
          const step = String(p.step || '');
          const cut = step.indexOf(': ');
          const head = who + (p.id === 'app' && cut > 0 ? step.slice(0, cut) : step);
          const rest = p.id === 'app' && cut > 0 ? step.slice(cut + 2) : '';
          if (head !== phase) {
            phase = head;
            say.textContent = p.error ? head + ': ' + p.error : head + (p.done ? '' : '...');
          }
          det.textContent = rest + (p.pct != null && !p.done ? (rest ? ' ' : '') + '(' + p.pct + '%)' : '');
          if (p.pct != null) {
            bar.classList.remove('progress--busy');
            fill.style.width = p.pct + '%';
            bar.setAttribute('aria-valuenow', String(p.pct));
          } else {
            bar.classList.add('progress--busy');
            fill.style.width = '';
            bar.removeAttribute('aria-valuenow');
          }
          // Skip stops a check or a download, never an install.
          canSkip = /^(Checking for|Found|Downloading)/.test(step);
          skip.hidden = !canSkip || skipped;
        })
      : null;
    const stop = (andRetry) => {
      if (skipped) return;
      skipped = true;
      retry = andRetry;
      skip.hidden = true;
      again.hidden = true;
      say.textContent = andRetry ? 'Stopping, then trying again...' : 'Skipping after this step...';
      invoke('update_before_setup_skip').catch(() => {});
    };
    skip.addEventListener('click', () => stop(false));
    again.addEventListener('click', () => stop(true));
    const run = invoke('update_before_setup');
    // A check that hangs cannot be cut short from here: after Skip, close anyway; the app stops any download by itself.
    const gaveUp = new Promise((res) => {
      const w = setInterval(() => {
        if (skipped) {
          clearInterval(w);
          setTimeout(() => res({ gaveUp: true }), 5000);
        }
      }, 250);
      const done = () => clearInterval(w);
      run.then(done, done);
    });
    try {
      const r = await Promise.race([run, gaveUp]);
      bar.classList.remove('progress--busy');
      skip.hidden = true;
      again.hidden = true;
      det.textContent = '';
      if (r.gaveUp) say.textContent = 'Skipped for now. Updates on Home can install it later.';
      else if (r.skipped) say.textContent = 'Skipped: ' + r.skipped + '.';
      else if (r.installed.length) say.textContent = 'Installed ' + r.installed.join(', ') + '.';
      else
        say.textContent = r.failed.length
          ? 'Could not update: ' + r.failed.join('; ') + '. Setup can still go ahead.'
          : 'You have the newest version.';
      if (!r.gaveUp && !r.skipped && !r.failed.length) fill.style.width = '100%';
      await new Promise((res) => setTimeout(res, r.failed && r.failed.length ? 3500 : 1200));
    } catch (err) {
      say.textContent = 'Could not update: ' + String(err) + '. Setup can still go ahead.';
      await new Promise((res) => setTimeout(res, 3500));
    }
    clearInterval(stallTimer);
    if (off) off();
    d.close();
    d.remove();
    if (retry) return updateBeforeSetup();
  }
  // Shows one view, hides the rest and remembers where the user was.
  function go(view, focus) {
    if (!VIEWS[view]) view = 'home';
    if (shared.setupLeft && !document.body.classList.contains('demo') && !OPEN_IN_SETUP.includes(view)) view = 'setup';
    // Opening the failed run remembers where it was opened from and how far down, so Back returns to that place.
    const from = { view: current || 'home', top: $('stage').scrollTop };
    if (view === 'run' && current !== 'run') shared.runBack = from;
    current = view;
    try {
      if (view !== 'run') sessionStorage.setItem('ds.lastView', view);
    } catch {
      /* storage off: Back goes Home */
    }
    document.querySelectorAll('.view').forEach((v) => {
      v.hidden = v.dataset.view !== view;
    });
    document.querySelectorAll('.nav__b').forEach((b) => {
      if (b.dataset.go === view) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    const [title, blurb, look, tip] = VIEWS[view];
    $('view-title').textContent = title;
    $('view-blurb').textContent = blurb;
    $('banner').dataset.look = look;
    $('banner-img').src = 'art-' + look + '.webp';
    $('guide-tip').textContent = tip;
    $('pop-out').hidden = !!POP || !POPS.includes(view);
    $('move-private').hidden = !!POP || POPS.includes(view);
    $('show-me').hidden = !!POP || !(window.DS_SCREEN_WALKS || {})[view];
    $('stage').scrollTop = 0;
    if (view === 'home') lightLine(true);
    document.dispatchEvent(new CustomEvent('linetab', { detail: view }));
    if (focus) {
      $('view-title').focus();
      if (window.Narrate) window.Narrate.where(title, tip);
    }
    walkOffer(view);
  }
  // SHOW ME: the first time a screen opens, a small
  // card offers its walk (ui/walks.js), once per screen; Stop offering ends the offers on this computer. Never during a
  // tour, the setup wizard or a pop-out window.
  function walkOffer(view) {
    const W = window.DS_SCREEN_WALKS || {};
    const old = document.getElementById('walkoffer');
    if (old) old.remove();
    if (
      POP ||
      !W[view] ||
      document.body.classList.contains('demo') ||
      (window.Tour && window.Tour.active()) ||
      document.querySelector('dialog[open]')
    )
      return;
    if (store.get('walkoffer.off') === '1' || store.get('walkoffer.' + view)) return;
    store.set('walkoffer.' + view, '1');
    const card = document.createElement('div');
    card.className = 'walkoffer';
    card.id = 'walkoffer';
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', 'Show me');
    const p = document.createElement('p');
    p.textContent = 'New to ' + W[view].title + '? Samantha can walk you through it.';
    if (window.Narrate) window.Narrate.announce(p.textContent);
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.textContent = 'Show me';
    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'ghost';
    no.textContent = 'Not now';
    const never = document.createElement('button');
    never.type = 'button';
    never.className = 'linkish';
    never.textContent = 'Stop offering';
    yes.addEventListener('click', () => {
      card.remove();
      if (window.Tour) window.Tour.walk(view);
    });
    no.addEventListener('click', () => card.remove());
    never.addEventListener('click', () => {
      store.set('walkoffer.off', '1');
      card.remove();
    });
    card.append(p, yes, no, never);
    $('banner').after(card);
  }
  // Shows the studio when setup is done, else the setup screen.
  function showStudio(on) {
    if (on) go(current && current !== 'setup' ? current : 'home');
    else go('setup');
  }
  // Switches to the setup screen.
  function showSetup() {
    go('setup');
  }
  // Lets the user grab Samantha and move her anywhere in the window. A press that moves under 6 px is still a click
  // that opens her stage. The spot is kept on this computer, kept inside the window when it resizes, and a double click
  // puts her back in her corner.
  function dragGuide(guide) {
    let start = null;
    let moved = false;
    const clamp = (x, y) => {
      const r = guide.getBoundingClientRect();
      return [
        Math.min(Math.max(8, x), window.innerWidth - r.width - 8),
        Math.min(Math.max(8, y), window.innerHeight - r.height - 8),
      ];
    };
    const place = (x, y) => {
      const [cx, cy] = clamp(x, y);
      guide.classList.add('guide--moved');
      guide.style.left = cx + 'px';
      guide.style.top = cy + 'px';
      return [cx, cy];
    };
    const home = () => {
      guide.classList.remove('guide--moved');
      guide.style.left = '';
      guide.style.top = '';
      store.set('samPos', '');
    };
    const kept = (store.get('samPos') || '').split(',').map(Number);
    if (kept.length === 2 && kept.every(Number.isFinite)) requestAnimationFrame(() => place(kept[0], kept[1]));
    guide.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const r = guide.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId };
      moved = false;
    });
    // Moves are read on the window, so a quick pull that leaves her picture still drags her (no pointer capture, so a
    // plain click still reaches her face).
    window.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id) return;
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
      moved = true;
      guide.classList.add('guide--drag');
      place(e.clientX - start.dx, e.clientY - start.dy);
    });
    const drop = () => {
      if (!start) return;
      start = null;
      guide.classList.remove('guide--drag');
      if (moved) {
        const r = guide.getBoundingClientRect();
        store.set('samPos', Math.round(r.left) + ',' + Math.round(r.top));
      }
    };
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', drop);
    // A drag never also opens her stage: this runs before the face's own click.
    guide.addEventListener(
      'click',
      (e) => {
        if (moved) {
          e.stopImmediatePropagation();
          e.preventDefault();
          moved = false;
        }
      },
      true,
    );
    guide.addEventListener('dblclick', (e) => {
      if (!e.target.closest('button')) home();
    });
    window.addEventListener('resize', () => {
      if (guide.classList.contains('guide--moved')) {
        const r = guide.getBoundingClientRect();
        place(r.left, r.top);
      }
    });
  }
  // Hooks up the side menu, toolbar and view buttons.
  function wireShell() {
    $('view-title').tabIndex = -1;
    document.querySelectorAll('.nav__b').forEach((b) => b.addEventListener('click', () => go(b.dataset.go, true)));
    // Groups fold and unfold; the choice is kept on this computer.
    document.querySelectorAll('.nav__grp').forEach((g) => {
      const box = $(g.getAttribute('aria-controls'));
      const set = (open) => {
        g.setAttribute('aria-expanded', String(open));
        box.hidden = !open;
      };
      set(store.get('grp.' + g.dataset.grp) !== 'closed');
      g.addEventListener('click', () => {
        const open = g.getAttribute('aria-expanded') !== 'true';
        set(open);
        store.set('grp.' + g.dataset.grp, open ? 'open' : 'closed');
      });
    });
    const fold = $('nav-fold');
    const slim = (on) => {
      document.body.classList.toggle('nav-slim', on);
      fold.setAttribute('aria-pressed', String(on));
      fold.setAttribute('aria-label', on ? 'Widen the menu' : 'Narrow the menu');
    };
    slim(store.get('slim') === '1');
    fold.addEventListener('click', () => {
      const on = !document.body.classList.contains('nav-slim');
      slim(on);
      store.set('slim', on ? '1' : '0');
    });
    // Samantha's tips can be hidden; her face stays, to open her stage (samstage.js). Help's card and the menu open it
    // too.
    const guide = $('guide');
    guide.classList.toggle('quiet', store.get('guide') === 'off');
    $('guide-x').addEventListener('click', () => {
      guide.classList.add('quiet');
      store.set('guide', 'off');
    });
    dragGuide(guide);
    const talk = () => {
      if (window.SamStage) window.SamStage.open();
    };
    $('menu-sam').addEventListener('click', () => {
      $('menu').open = false;
      talk();
    });
    $('help-sam').addEventListener('click', talk);
    $('tb-updates').addEventListener('click', () => go('home', true));
    $('tb-vault').addEventListener('click', () => $('vault-open').click());
    $('keys-vault-open').addEventListener('click', () => $('vault-open').click());
    document
      .querySelectorAll('[data-goto]')
      .forEach((b) => b.addEventListener('click', () => go(b.dataset.goto, true)));
    window.DSApp.wireFind();
  }

  // What the other parts read from this one.
  window.DSApp = {
    $,
    AUTO_IDS,
    OPEN_IN_SETUP,
    POP,
    POPS,
    SOON,
    VIEWS,
    botStatus,
    botSum,
    get current() {
      return current;
    },
    drawSteps,
    go,
    home,
    invoke,
    lightLine,
    prefillAuto,
    reduced,
    setState,
    setupNext,
    shared,
    showSetup,
    showStudio,
    store,
    updateBeforeSetup,
    wireHome,
    wireMission,
    wirePublish,
    wireShell,
  };
})();
