// The window's main script. The engine, kit and game commands take no arguments, so nothing here can steer the engine.
// The vault commands take only a passphrase, a code, a key's name and its value; key values never come back.
// Text is set with textContent only (never HTML).
// Flow: start() reads app_info and the engine status, then shows setup or the studio; go() switches views; each view's
// wire*/load* function asks its fixed command (home_view, gate_stats, security_view and the rest) and draws the answer.
// Works with: ui/index.html (the views), ui/app.css, src-tauri/src/lib.rs (the commands), ui/missions.js, ui/brief.js,
// ui/samstage.js, ui/robot.js, ui/chart3d.js.
'use strict';
(() => {
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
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
    botStatus();
    drawNeeds();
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
    } catch (e) {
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
    } catch (e) {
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
    if (POP) {
      document.addEventListener('linetab', (e) => {
        if (e.detail === 'home') loadHome();
      });
      return;
    }
    loadHome();
    setInterval(() => {
      if (current === 'home' && !document.hidden) loadHome();
    }, 60000);
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'run') drawRun();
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

  // MISSION CONTROL: Home's overview of the line. One lane per change in flight, each with its
  // own ship (picked by its pull request number, so a change keeps its ship), launched from a pad on the left; the
  // lanes run past a gate for every step of the line and meet at the space station, the main build, named with the
  // commit of its newest deploy. The full detail of every run lives on the full line (the Admin Console today).
  // Every ship and number comes from the run book (home_view); nothing is drawn that the book does not say.
  // Every step of the line as a gate. The run book records Precheck to Smoke; Ask, Contract and Build come before a change's first run, so a
  // ship is never placed there, and they are drawn a little quieter.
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
    const H = Math.max(250, 104 + n * 56);
    const top = 62;
    const lane = (i) => (n === 1 ? (top + H) / 2 : top + 18 + i * ((H - top - 66) / (n - 1)));
    // A private Mission that publishes gets Deep Space after the station: the stages squeeze left.
    const deep = pubOn;
    const fxOf = (f) => (deep ? f * 0.8 : f);
    const sx = deep ? Math.min(Math.round(W * 0.8), W - 196) : W - 92;
    const sy = (top + H) / 2 + 4;
    const key =
      W +
      '|' +
      flights.map((f) => f.pr + f.at + f.light).join(',') +
      '|' +
      (v && v.main ? v.main.build : '') +
      '|' +
      pubOn +
      (pubLast ? pubLast.version : '');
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
        lab.textContent = (f.pr ? '#' + f.pr + ' ' : '') + f.title;
        lab.title = lab.textContent + ': ' + (stage ? stage[1] : f.at) + ', ' + (MC_WORDS[f.word] || f.word);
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
    } catch (x) {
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
    } catch (x) {
      return;
    }
    if (!$('sk-kn').value) $('sk-kn').value = k.key_name;
    if (!$('sk-pn').value) $('sk-pn').value = k.pass_name;
    $('sk-done').hidden = !k.pubkey;
    $('sk-pub').textContent = k.pubkey || '';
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
      } catch (x) {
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
        ? 'Node and git are ready. Your project needs a folder of its own with git: Set it up makes one, named after your project, inside projects.'
        : 'Node and git are ready. Your project folder is not a git repository yet: Set it up makes it one for you.';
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
            go.textContent = 'Do it for me';
            go.addEventListener('click', () => {
              const f = $('auto');
              f.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
              const v = $('a-vault-note');
              (v && !v.hidden ? $('a-vault') : $('a-project')).focus({ preventScroll: true });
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
            note.textContent = 'The app takes this step on later in Phase 1. Press Check again when you have done it.';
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
      } catch (e) {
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
  let setupWaitsVault = false;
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
      } catch (e) {
        /* treated as no vault */
      }
      if (!v.open) {
        return show(
          v.exists
            ? 'Next: open your key vault. The app needs its 2FA code to set up your project; your answers below stay.'
            : 'Next: make your key vault. It holds the 2FA code that guards setup; your answers below stay.',
          v.exists ? 'Unlock the vault and continue' : 'Create the vault and continue',
          () => {
            setupWaitsVault = true;
            openVault();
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
  let inStudio = false;
  let lastSteps = [];
  // THE STUDIO SHELL: one section at a time, picked in the side menu, each with its dreamscape banner, a line under the
  // title and a tip from Samantha. Setup is a section like the others and gets a tick once every step is done; the app
  // opens on Setup until then, on Home after.
  const VIEWS = {
    home: [
      'Home',
      'What needs you, the updates and the line, at a glance.',
      'dusk',
      'Start with what needs you. The oldest item has waited longest.',
    ],
    missions: [
      'Missions',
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
      'Gate health',
      'How often a change passes the gate, and how long it takes.',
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
      'The first time you open the Admin, make its owner with the setup code shown on this page.',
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
  const store = {
    get: (k) => {
      try {
        return localStorage.getItem('ds.' + k);
      } catch (e) {
        return null;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem('ds.' + k, v);
      } catch (e) {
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
  let setupLeft = false;
  let preUpdated = false;
  // Shows "Updating before setup" while the app brings in the newest signed versions, then says what it did.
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
    bar.setAttribute('aria-hidden', 'true');
    bar.append(document.createElement('span'));
    const say = document.createElement('p');
    say.setAttribute('role', 'status');
    say.textContent = 'Looking for updates...';
    d.append(h, t, bar, say);
    document.body.append(d);
    d.showModal();
    try {
      const r = await invoke('update_before_setup');
      if (r.skipped) say.textContent = 'Skipped: ' + r.skipped + '.';
      else if (r.installed.length) say.textContent = 'Installed ' + r.installed.join(', ') + '.';
      else
        say.textContent = r.failed.length
          ? 'Could not update: ' + r.failed.join('; ') + '. Setup can still go ahead.'
          : 'Everything is up to date.';
      await new Promise((res) => setTimeout(res, r.failed.length ? 3500 : 900));
    } catch (err) {
      say.textContent = 'Could not update: ' + String(err) + '. Setup can still go ahead.';
      await new Promise((res) => setTimeout(res, 3500));
    }
    d.close();
    d.remove();
  }
  // Shows one view, hides the rest and remembers where the user was.
  function go(view, focus) {
    if (!VIEWS[view]) view = 'home';
    if (setupLeft && !document.body.classList.contains('demo') && !OPEN_IN_SETUP.includes(view)) view = 'setup';
    // Opening the failed run remembers where it was opened from and how far down, so Back returns to that place.
    const from = { view: current || 'home', top: $('stage').scrollTop };
    if (view === 'run' && current !== 'run') runBack = from;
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
    $('show-me').hidden = !!POP || !(window.DS_SCREEN_WALKS || {})[view];
    $('stage').scrollTop = 0;
    inStudio = view !== 'setup';
    if (view === 'home') lightLine(true);
    document.dispatchEvent(new CustomEvent('linetab', { detail: view }));
    if (focus) $('view-title').focus();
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
    card.setAttribute('role', 'status');
    const p = document.createElement('p');
    p.textContent = 'New to ' + W[view].title + '? Samantha can walk you through it.';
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
    document.body.append(card);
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
  // Lets the user grab Samantha and move her anywhere in the window. A press that moves under 6 px is still a click that opens her stage. The spot is kept on this
  // computer, kept inside the window when it resizes, and a double click puts her back in her corner.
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
    // Samantha's tips can be hidden; her face stays, to open her stage (samstage.js). Help's card and the menu open it too.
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
    wireFind();
  }
  // SEARCH (Ctrl K): sections, rules and releases in one list. Arrow keys move, Enter opens, Esc closes.
  let findRules = [];
  let findRels = [];
  // Hooks up the Ctrl K search over sections, rules and releases.
  function wireFind() {
    const dlg = $('find-dlg');
    const q = $('find-q');
    const list = $('find-list');
    let hits = [];
    let at = 0;
    // Draws the search results for the words typed so far.
    function draw() {
      const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      const all = Object.keys(VIEWS)
        .filter((v) => !SOON.includes(v))
        .map((v) => ({ k: 'Section', t: VIEWS[v][0], s: VIEWS[v][1], run: () => go(v, true) }))
        .concat(
          findRules.map((r) => ({
            k: 'Rule',
            t: r.id + ' ' + r.title,
            s: '',
            run: () => {
              go('rules');
              $('rule-q').value = r.id;
              $('rule-q').dispatchEvent(new Event('input'));
            },
          })),
        )
        .concat(
          findRels.map((r) => ({
            k: 'Release',
            t: r.version,
            s: r.summary,
            run: () => {
              go('rel');
              $('rel-q').value = r.version;
              $('rel-q').dispatchEvent(new Event('input'));
            },
          })),
        )
        .concat(
          (window.DS_BADGES || []).map((b) => ({
            k: 'Badge',
            t: b.title + ' (' + b.tag + ')',
            s: b.text,
            h: 'security safe protect badge ' + b.more,
            run: () => {
              go('sec');
              setTimeout(() => window.DS_BADGE_SHOW && window.DS_BADGE_SHOW(b.id), 50);
            },
          })),
        );
      hits = (
        words.length
          ? all.filter((x) => words.every((w) => (x.t + ' ' + x.s + ' ' + (x.h || '')).toLowerCase().includes(w)))
          : all.filter((x) => x.k === 'Section')
      ).slice(0, 30);
      at = Math.min(at, Math.max(0, hits.length - 1));
      list.replaceChildren(
        ...hits.map((h, i) => {
          const li = document.createElement('li');
          li.setAttribute('role', 'option');
          li.setAttribute('aria-selected', String(i === at));
          li.id = 'find-' + i;
          const k = document.createElement('span');
          k.className = 'find__k';
          k.textContent = h.k;
          const t = document.createElement('span');
          t.textContent = h.t + (h.s ? ' · ' + h.s : '');
          li.append(k, t);
          li.addEventListener('click', () => {
            dlg.close();
            h.run();
          });
          return li;
        }),
      );
      if (!hits.length) {
        const li = document.createElement('li');
        li.textContent = 'Nothing matches that.';
        list.append(li);
      }
      q.setAttribute('aria-activedescendant', hits.length ? 'find-' + at : '');
    }
    const open = () => {
      q.value = '';
      at = 0;
      draw();
      dlg.showModal();
      q.focus();
    };
    $('find-open').addEventListener('click', open);
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!dlg.open) open();
      }
    });
    q.addEventListener('input', () => {
      at = 0;
      draw();
    });
    q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        at = Math.min(at + 1, hits.length - 1);
        draw();
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        at = Math.max(at - 1, 0);
        draw();
      }
      if (e.key === 'Enter' && hits[at]) {
        e.preventDefault();
        dlg.close();
        hits[at].run();
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        dlg.close();
      }
    });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  }
  // PAGES: a long list shows one page at a time,
  // with page buttons and a page size; a new search or filter goes back to page 1.
  function pager(nav, total, state, redraw, noun) {
    const pages = Math.max(1, Math.ceil(total / state.size));
    state.page = Math.min(state.page, pages - 1);
    const from = total ? state.page * state.size + 1 : 0;
    const to = Math.min(total, (state.page + 1) * state.size);
    const n = document.createElement('span');
    n.className = 'pager__n';
    n.textContent = total && total > state.size ? 'Showing ' + from + ' to ' + to + ' of ' + total + ' ' + noun : '';
    const btn = (label, page, aria, cur) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (aria) b.setAttribute('aria-label', aria);
      if (cur) b.setAttribute('aria-current', 'page');
      b.disabled = page < 0 || page >= pages;
      b.addEventListener('click', () => {
        state.page = page;
        redraw();
        nav.querySelector('[aria-current]') && nav.querySelector('[aria-current]').focus();
      });
      return b;
    };
    const kids = [n];
    if (pages > 1) {
      kids.push(btn('‹', state.page - 1, 'Previous page'));
      const show = new Set(
        [0, pages - 1, state.page - 1, state.page, state.page + 1].filter((p) => p >= 0 && p < pages),
      );
      let last = -1;
      [...show]
        .sort((a, b) => a - b)
        .forEach((p) => {
          if (p - last > 1) {
            const gap = document.createElement('span');
            gap.textContent = '…';
            kids.push(gap);
          }
          kids.push(btn(String(p + 1), p, 'Page ' + (p + 1), p === state.page));
          last = p;
        });
      kids.push(btn('›', state.page + 1, 'Next page'));
    }
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'How many a page');
    [10, 20, 50].forEach((v) => {
      const o = document.createElement('option');
      o.value = String(v);
      o.textContent = v + ' a page';
      o.selected = v === state.size;
      sel.append(o);
    });
    sel.addEventListener('change', () => {
      state.size = Number(sel.value);
      state.page = 0;
      redraw();
    });
    if (total > 10) kids.push(sel);
    nav.replaceChildren(...kids);
    return [state.page * state.size, to];
  }
  window.DS_PAGER = pager;
  // HOME: what needs you, from the setup steps, the vault and the updates. Each button names where it goes (Codex
  // interface audit): a run-book finding opens the Admin Console, which holds the run, until runs have a screen here.
  const GO_SAYS = {
    contracts: 'Open Contracts',
    run: 'Inspect the failed run',
    admin: 'Open Admin Console',
    setup: 'Open Setup',
    keys: 'Open Key vault',
    sec: 'Open Security',
    gate: 'Open Gate health',
    pc: 'Open This machine',
  };
  let homeUpdates = [];
  // Beyond setup: security findings, paused agents, flow faults
  // that are open or came back, and a filling drive, each read from the app's own records and kept 10 minutes.
  let moreAt = 0;
  let moreList = [];
  // Lists extra things that need the user, checked at most every ten minutes.
  async function needsMore() {
    if (Date.now() - moreAt < 600000) return moreList;
    moreAt = Date.now();
    const out = [];
    try {
      const s = await invoke('security_view');
      const t = s && s.last && s.last.totals;
      if (t && t.self_bad)
        out.push({
          t: 'Security: ' + t.self_bad + (t.self_bad === 1 ? ' self check failed' : ' self checks failed'),
          tip: 'Open Security, Itself, for which one and what to do.',
          level: 'red',
          go: 'sec',
        });
      if (t && t.run_hits)
        out.push({
          t: 'Security: ' + t.run_hits + (t.run_hits === 1 ? ' key found' : ' keys found') + ' in run files',
          tip: 'Rotate the key at its service, then delete the file. Security, Runs names the place.',
          level: 'red',
          go: 'sec',
        });
      if (t && (t.critical || t.high))
        out.push({
          t: 'Security: ' + (t.critical + t.high) + ' serious advisories in the open source',
          tip: 'The next signed release fixes them; Security, Open source lists each.',
          level: 'amber',
          go: 'sec',
        });
    } catch (e) {
      /* not scanned yet */
    }
    try {
      (await invoke('key_view')).paused.forEach((a) =>
        out.push({
          t: 'Agent ' + a + ' is paused after three refusals',
          tip: 'Resume it on the Security screen, Agent keys, if you expect its requests.',
          level: 'amber',
          go: 'sec',
        }),
      );
    } catch (e) {
      /* no vault yet */
    }
    try {
      const g = await invoke('gate_stats');
      ((g && g.value && g.value.needs) || []).forEach((n) =>
        out.push({ t: n.title, tip: n.act, level: n.level, go: 'gate' }),
      );
      const c = g && g.flow && g.flow.counts;
      if (c && (c.open || c.reopened))
        out.push({
          t:
            c.open +
            c.reopened +
            ' flow ' +
            (c.open + c.reopened === 1 ? 'fault' : 'faults') +
            ' open' +
            (c.reopened ? ', ' + c.reopened + ' came back' : ''),
          tip: 'Gate health, Flow log, shows each one and what the harness did.',
          level: c.reopened ? 'red' : 'amber',
          go: 'gate',
        });
    } catch (e) {
      /* no run book */
    }
    try {
      const d = await invoke('drive_space');
      if (d.drive && d.drive.level !== 'ok')
        out.push({
          t: 'Your workspace drive is ' + (d.drive.level === 'critical' ? 'under 5% free' : 'under 10% free'),
          tip: 'Free space on ' + d.drive.mount + ' before runs start to fail.',
          level: d.drive.level === 'critical' ? 'red' : 'amber',
          go: 'pc',
        });
    } catch (e) {
      /* no drive */
    }
    moreList = out;
    return out;
  }
  // True while the optional web Admin to do should show: not dismissed and no passed web check kept.
  function webTodo() {
    try {
      return localStorage.getItem('ds.web.todo') !== 'off' && localStorage.getItem('ds.web.up') !== '1';
    } catch (e) {
      return false;
    }
  }
  // Draws the What needs you list from setup steps and checks.
  async function drawNeeds() {
    const ul = $('needs');
    const items = [];
    lastSteps
      .filter((x) => x.state === 'todo')
      .slice(0, 4)
      .forEach((x) => items.push({ t: 'Setup: ' + x.title, go: 'setup' }));
    homeUpdates.forEach((u) => items.push({ t: u.name + ' ' + u.latest + ' is ready to install', go: 'home' }));
    try {
      const v = await invoke('vault_status');
      if (!v.exists) items.push({ t: 'Make your key vault', go: 'keys' });
    } catch (e) {
      /* the vault shows its own error */
    }
    // From the run log (home_view, the kit's own insights): a failed default-branch gate, a change not live, quiet runs.
    if (home && home.items)
      home.items.forEach((x) =>
        items.push({
          t: x.title,
          tip: x.act,
          level: x.level,
          go: home.lastFail && /failed/.test(x.title) ? 'run' : 'admin',
        }),
      );
    if (home && home.lastFail && !(home.items || []).some((x) => /failed/.test(x.title))) {
      const f = home.lastFail;
      items.push({
        t: 'A ' + f.kind + ' run failed: "' + (f.subject || f.branch) + '"',
        tip: (f.suites.length === 1 ? '1 check' : f.suites.length + ' checks') + ' failed. Read their last lines.',
        level: 'amber',
        go: 'run',
      });
    }
    // Contracts and Team board items waiting on the operator, in every mission (comms.rs, the needs watcher).
    try {
      const n = await invoke('needs_view');
      Object.keys(n.by_mission).forEach((id) => {
        const [c, b] = n.by_mission[id];
        if (c + b)
          items.push({
            t:
              id +
              ': ' +
              (c ? c + (c === 1 ? ' contract needs' : ' contracts need') + ' you' : '') +
              (c && b ? ', ' : '') +
              (b ? b + ' from your agents' : ''),
            tip: 'Missions, Contracts: answer with a 2FA Auth Code.',
            level: 'amber',
            go: 'contracts',
          });
      });
    } catch (e) {
      /* locked or no workspace */
    }
    (await needsMore()).forEach((x) => items.push(x));
    // A quiet, optional to do once setup is done: never a warning, gone when dismissed or once the Admin screen's web
    // check has passed.
    if (!lastSteps.some((x) => x.state === 'todo') && webTodo())
      items.push({
        t: 'Optional: put your Admin on the web',
        tip: 'Only if you want it from your phone when you are away. The Admin screen walks you through it; Not now hides this.',
        level: 'quiet',
        go: 'admin',
        btn: 'Show me how',
        hide: 'ds.web.todo',
      });
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'ok';
      const d = document.createElement('span');
      d.className = 'dot';
      li.append(
        d,
        document.createTextNode(
          'All clear. Anything that needs you, now or later, shows up here: setup, updates, security findings, paused agents, failing checks and a filling drive.',
        ),
      );
      ul.replaceChildren(li);
      return;
    }
    ul.replaceChildren(
      ...items.map((x) => {
        const li = document.createElement('li');
        const d = document.createElement('span');
        d.className = 'dot';
        const t = document.createElement('span');
        t.textContent = x.t;
        if (x.level) li.dataset.level = x.level;
        if (x.tip) {
          t.title = x.tip;
          const s = document.createElement('small');
          s.className = 'needs__act';
          s.textContent = x.tip;
          t.append(s);
        }
        li.append(d, t);
        if (x.hide) {
          const n = document.createElement('button');
          n.type = 'button';
          n.className = 'ghost';
          n.textContent = 'Not now';
          n.addEventListener('click', () => {
            try {
              localStorage.setItem(x.hide, 'off');
            } catch (e) {
              /* shown again */
            }
            drawNeeds();
          });
          li.append(n);
        }
        if (x.go !== 'home') {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = x.btn || GO_SAYS[x.go] || 'Open ' + VIEWS[x.go][0];
          b.addEventListener('click', () => {
            if (x.go === 'contracts') {
              go('missions', true);
              document.dispatchEvent(new CustomEvent('mi-tab', { detail: 'contracts' }));
            } else go(x.go, true);
          });
          li.append(b);
        }
        return li;
      }),
    );
  }

  // THE FAILED RUN: draws home.lastFail (home-view.mjs). Text only, never HTML; key shapes were masked by the engine.
  let runBack = { view: 'home', top: 0 };
  // Draws the newest failed run: facts, failed checks with their last lines, and the rules they name.
  function drawRun() {
    const f = home && home.lastFail;
    $('runx-none').hidden = !!f;
    $('runx-facts').replaceChildren();
    $('runx-suites').replaceChildren();
    $('runx-chips').replaceChildren();
    $('runx-rules').hidden = true;
    if (!f) return;
    const fact = (k, v) => {
      if (v == null || v === '') return;
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = String(v);
      $('runx-facts').append(dt, dd);
    };
    fact('Change', f.subject);
    fact('Branch', f.branch);
    fact('Commit', f.commit);
    fact('Pull request', f.pr ? '#' + f.pr : null);
    fact(
      'Run',
      f.kind +
        ' on ' +
        (f.machine || 'a machine') +
        ', ' +
        new Date(f.started).toLocaleString() +
        (f.seconds != null ? ', ' + Math.round(f.seconds / 6) / 10 + ' min' : ''),
    );
    fact('Why', f.why);
    if (!f.suites.length) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent =
        'The run failed before any check reported (no failed check in the book). Its log is in the Admin Console.';
      $('runx-suites').append(p);
    }
    f.suites.forEach((x, i) => {
      const d = document.createElement('details');
      d.className = 'runx__suite';
      d.open = i === 0;
      const sm = document.createElement('summary');
      const c = document.createElement('code');
      c.textContent = x.s;
      sm.append(c, document.createTextNode(' failed' + (x.sec != null ? ' after ' + x.sec + ' s' : '')));
      const pre = document.createElement('pre');
      pre.className = 'runx__tail';
      pre.tabIndex = 0;
      pre.textContent = x.tail.length
        ? x.tail.join('\n')
        : "No lines kept for this check (the book keeps a failed check's last lines for 30 days).";
      d.append(sm, pre);
      $('runx-suites').append(d);
    });
    if (f.rules.length) {
      $('runx-rules').hidden = false;
      f.rules.forEach((id) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'area';
        b.textContent = id;
        b.addEventListener('click', () => {
          go('rules');
          $('rule-q').value = id;
          $('rule-q').dispatchEvent(new Event('input'));
        });
        $('runx-chips').append(b);
      });
    }
  }

  // Asks the engine for its status again and redraws setup.
  async function check() {
    const btn = $('recheck');
    btn.disabled = true;
    $('error').hidden = true;
    setState('busy', 'Checking');
    lightLine(false);
    try {
      const s = await invoke('engine_status');
      $('kit').textContent = s.kit_version + ' (manifest verified)';
      $('node').textContent = s.node_version;
      $('workspace').textContent = s.workspace;
      $('sb-ws').textContent = 'Workspace: ' + s.workspace;
      $('ws-onedrive').hidden = !/[\\/]OneDrive( - [^\\/]+)?[\\/]/i.test(s.workspace + '\\');
      drawSteps(s.steps);
      prefillAuto(s.workspace);
      loadGate();
      setState('ok', 'Engine running');
      const done = s.steps.filter((x) => x.state === 'done').length;
      // Your AI roles are optional: they never hold setup up. The owner may use the app while only a failed proof is
      // left (wizard.js proofLater); a later pass clears it.
      const later = (() => {
        try {
          return localStorage.getItem('ds.proofLater') === '1';
        } catch (e) {
          return false;
        }
      })();
      if (later && s.steps.some((x) => x.id === 'proof' && x.state === 'done')) {
        try {
          localStorage.removeItem('ds.proofLater');
        } catch (e) {
          /* nothing kept */
        }
      }
      const all =
        s.steps.length > 0 && s.steps.every((x) => x.state === 'done' || x.id === 'ai' || (x.id === 'proof' && later));
      $('setup-progress').textContent = done + ' of ' + s.steps.length + ' steps done';
      $('setup-bar').style.width = (s.steps.length ? Math.round((done / s.steps.length) * 100) : 0) + '%';
      // Update before setup: once a run, while setup is left, the newest signed versions install first; a found app
      // update restarts the app here, so setup starts on the newest build.
      if (!all && !preUpdated && !POP) {
        preUpdated = true;
        await updateBeforeSetup();
      }
      setupLeft = !all;
      document.body.classList.toggle('setup-pending', !all);
      $('tb-finish').hidden = all;
      if (!all && current && !OPEN_IN_SETUP.includes(current) && !document.body.classList.contains('demo')) go('setup');
      $('enter').disabled = !all;
      $('enter-preview').hidden = all;
      const autoIds = AUTO_IDS;
      const autoLeft = s.steps.some((x) => autoIds.includes(x.id) && x.state === 'todo');
      $('auto').hidden = !autoLeft;
      // The next action above names the vault step, so the form's own vault line stays hidden until the form is used.
      $('a-vault-note').hidden = true;
      setupNext(s.steps, all, autoLeft);
      const left = s.steps.filter((x) => x.state === 'todo' && !autoIds.includes(x.id)).map((x) => x.title);
      $('setup-note').textContent = all
        ? 'Every step is done.'
        : 'This screen goes away by itself once every step is done.' +
          (left.length
            ? ' Still with you for now: ' + left.join(', ') + ' (the app takes these on later in Phase 1).'
            : '');
      lastSteps = s.steps;
      // Once every step is done, Setup leaves the side menu; the top Menu keeps it.
      $('nav-setup').hidden = all;
      $('sb-engine').textContent = 'Engine running · kit ' + s.kit_version + ' verified';
      $('sb-engine').className = 'ok';
      $('sb-ws').textContent = 'Workspace ' + s.workspace;
      if (!current) go(all ? 'home' : 'setup');
      else if (current === 'home') lightLine(true);
      drawNeeds();
      // THE REQUIRED SETUP WIZARD (wizard.js): while a required step is left, it covers the app until it is done.
      if (window.Wizard) window.Wizard.need(s.steps);
      else window.DS_WIZ_STEPS = s.steps; // wizard.js loads after app.js
    } catch (err) {
      $('error').textContent = String(err);
      $('error').hidden = false;
      setState('bad', 'Engine stopped');
      $('sb-engine').textContent = 'Engine stopped';
      $('sb-engine').className = 'bad';
      if (!current) go('setup');
    } finally {
      btn.disabled = false;
    }
  }

  // THE RULES: every rule in the kit by area, and its "Before you call it done" list, read from the kit's own rules
  // file once it passes its check. Read only here; the rules studio (Phase 2) edits. Search and filters. The search
  // reads every word of every rule (id, title and full wording); area buttons filter (several at once; none picked =
  // all); each rule opens to show all its words. Matches are marked with <mark> elements built by DOM calls, never HTML
  // strings.
  function drawRules(core, m) {
    const mine = (m && m.rules) || [];
    const name = (m && m.mission) || '';
    // The Mission's own rules are one more area, after the core (RHE) areas, so search and filters cover both.
    const r = {
      done_checklist: core.done_checklist,
      areas: core.areas.concat(
        name ? [{ letter: 'MISSION', title: 'This Mission (' + name + ')', rules: mine, mission: true }] : [],
      ),
    };
    const total = core.areas.reduce((n, a) => n + a.rules.length, 0);
    $('rules-count').textContent =
      total + ' core rules in ' + core.areas.length + ' areas' + (name ? ' · ' + mine.length + ' Mission rules' : '');
    const all = [];
    r.areas.forEach((a) =>
      a.rules.forEach((x) =>
        all.push({
          area: a.letter,
          id: x.id,
          title: x.title,
          text: x.text,
          mission: !!a.mission,
          overrides: x.overrides || null,
          hay: (x.id + ' ' + x.title + ' ' + x.text + (a.mission ? ' mission' : ' core rhe')).toLowerCase(),
        }),
      ),
    );
    drawMissionPanel(core, m);
    const max = Math.max(1, ...r.areas.map((a) => a.rules.length));
    const picked = new Set();
    const pg = { page: 0, size: 20 };
    findRules = all;
    const box = $('areas');
    box.replaceChildren();
    const buttons = r.areas.map((a) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'area';
      b.setAttribute('aria-pressed', 'false');
      const name = document.createElement('span');
      name.className = 'area__name';
      name.textContent = a.mission ? a.title : a.letter + '. ' + a.title;
      if (a.mission) b.classList.add('area--mission');
      const n = document.createElement('span');
      n.className = 'area__n';
      const bar = document.createElement('span');
      bar.className = 'area__bar';
      const fill = document.createElement('span');
      fill.style.width = Math.round((a.rules.length / max) * 100) + '%';
      bar.append(fill);
      b.append(name, n, bar);
      b.addEventListener('click', () => {
        if (picked.has(a.letter)) picked.delete(a.letter);
        else picked.add(a.letter);
        pg.page = 0;
        render();
      });
      box.append(b);
      return { b, n, a };
    });
    // Wraps the searched words in marks inside a piece of text.
    function marked(text, words) {
      const frag = document.createDocumentFragment();
      if (!words.length) {
        frag.append(text);
        return frag;
      }
      const low = text.toLowerCase();
      let i = 0;
      while (i < text.length) {
        let best = -1,
          len = 0;
        for (const w of words) {
          const at = low.indexOf(w, i);
          if (at !== -1 && (best === -1 || at < best)) {
            best = at;
            len = w.length;
          }
        }
        if (best === -1) {
          frag.append(text.slice(i));
          break;
        }
        if (best > i) frag.append(text.slice(i, best));
        const m = document.createElement('mark');
        m.textContent = text.slice(best, best + len);
        frag.append(m);
        i = best + len;
      }
      return frag;
    }
    // Draws the rules list filtered by the search words and chips.
    function render() {
      const words = $('rule-q').value.toLowerCase().split(/\s+/).filter(Boolean);
      const byWords = all.filter((x) => words.every((w) => x.hay.includes(w)));
      buttons.forEach(({ b, n, a }) => {
        const c = byWords.filter((x) => x.area === a.letter).length;
        n.textContent = words.length ? c + ' of ' + a.rules.length : String(a.rules.length);
        b.setAttribute('aria-pressed', String(picked.has(a.letter)));
        b.classList.toggle('area--none', words.length > 0 && c === 0);
      });
      const shown = byWords.filter((x) => !picked.size || picked.has(x.area));
      $('rule-shown').textContent =
        shown.length === all.length
          ? 'Showing all ' + all.length + ' rules'
          : 'Showing ' + shown.length + ' of ' + all.length + ' rules';
      $('rule-clear').hidden = !words.length && !picked.size;
      const ol = $('rule-list');
      ol.replaceChildren();
      const [a0, a1] = pager($('rule-pager'), shown.length, pg, render, 'rules');
      if (!shown.length) {
        const li = document.createElement('li');
        li.className = 'rule-none';
        li.textContent = 'No rule matches that. Try fewer or other words, or clear the area filter.';
        ol.append(li);
        return;
      }
      shown.slice(a0, a1).forEach((x) => {
        const li = document.createElement('li');
        const d = document.createElement('details');
        if (words.length && shown.length <= 3) d.open = true;
        const sm = document.createElement('summary');
        const id = document.createElement('span');
        id.className = 'rule__id';
        id.append(marked(x.id, words));
        const t = document.createElement('span');
        t.className = 'rule__t';
        t.append(marked(x.title, words));
        const tag = document.createElement('span');
        tag.className = 'rtag' + (x.mission ? ' rtag--mission' : '');
        tag.textContent = x.mission ? 'This Mission' : 'Core (RHE)';
        t.append(tag);
        if (x.overrides) {
          const o = document.createElement('span');
          o.className = 'rtag rtag--over';
          o.textContent = 'Changes core rule ' + x.overrides;
          t.append(o);
        }
        if (x.check) {
          const o = document.createElement('span');
          o.className = 'rtag rtag--check';
          o.textContent = 'Holds pushes';
          t.append(o);
        }
        sm.append(id, t);
        const body = document.createElement('p');
        body.className = 'rule__body';
        body.append(x.text ? marked(x.text, words) : 'This rule is all in its title.');
        d.append(sm, body);
        // Rules studio: feedback to the AI or a proposed change, as a note in the mission (ui/rulestudio.js).
        if (x.mission) {
          const row = document.createElement('div');
          row.className = 'rule__acts';
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'ghost tiny';
          b.textContent = 'Edit or remove';
          b.addEventListener('click', () => missionForm(x));
          row.append(b);
          d.append(row);
        } else {
          const row = document.createElement('div');
          row.className = 'rule__acts';
          [
            ['feedback', 'Feedback for my AI'],
            ['change', 'Propose a change'],
          ].forEach(([k, label]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'ghost tiny';
            b.textContent = label;
            b.addEventListener('click', () => {
              if (window.RuleStudio) window.RuleStudio.open(x.id, k);
            });
            row.append(b);
          });
          d.append(row);
        }
        li.append(d);
        ol.append(li);
      });
    }
    // Assigned, not added, because the Rules screen is drawn again on every visit and after every Mission rule save.
    $('rule-q').oninput = () => {
      pg.page = 0;
      render();
    };
    $('rule-q').onkeydown = (e) => {
      if (e.key === 'Escape') {
        $('rule-q').value = '';
        pg.page = 0;
        render();
      }
    };
    $('rule-clear').onclick = () => {
      $('rule-q').value = '';
      picked.clear();
      pg.page = 0;
      render();
      $('rule-q').focus();
    };
    render();
    const dl = $('done-list');
    dl.replaceChildren();
    r.done_checklist.forEach((x) => {
      const li = document.createElement('li');
      li.textContent = x;
      dl.append(li);
    });
  }
  // MISSION RULES: the picked Mission's own rules in its PROJECT-LESSONS.md, written through the app (mission_rule_save
  // / mission_rule_remove). The page sends only the rule's words; the app checks them, finds the file itself and asks
  // for a 2FA Auth Code when a rule changes a core rule.
  let mrCore = null,
    mrList = [],
    mrWas = null;
  // The one-line form a Mission rule takes in PROJECT-LESSONS.md, for the before-and-after view.
  function missionLine(x) {
    if (!x) return '(none)';
    const c = x.check;
    const ck = !c
      ? ''
      : c.changed
        ? ' [Holds a push when ' + c.changed + ' changes]'
        : ' [Holds a push when an added line' + (c.inside ? ' in ' + c.inside : '') + ' matches ' + c.added + ']';
    return (
      '- **' +
      x.id +
      '** ' +
      x.title +
      (x.text ? ' ' + x.text : '') +
      (x.overrides ? ' (Changes core rule ' + x.overrides + '.)' : '') +
      ck
    );
  }
  // Reads the form into a rule, with empty words and no core rule left out.
  function missionFromForm() {
    const k = $('mr-ck').value;
    const pat = $('mr-ckp').value.trim();
    const ins = $('mr-cki').value.trim();
    const check =
      !k || !pat
        ? null
        : k === 'changed'
          ? { changed: pat, added: null, inside: null }
          : { changed: null, added: pat, inside: ins || null };
    return {
      id: $('mr-id').value.trim(),
      title: $('mr-title').value.trim(),
      text: $('mr-text').value.trim().replace(/\s+/g, ' '),
      overrides: $('mr-over').value || null,
      check,
    };
  }
  // Shows the 2FA box when the rule changes a core rule now or did before, and the before-and-after lines.
  function missionPreview() {
    const now = missionFromForm();
    const before = mrWas ? mrList.find((x) => x.id === mrWas) : null;
    const k = $('mr-ck').value;
    document.querySelector('.mr-ckp').hidden = !k;
    document.querySelector('.mr-cki').hidden = k !== 'added';
    const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
    const loosens = before && before.check && (!same(before.check, now.check) || now.id !== before.id);
    document.querySelector('.mr-code').hidden = !(
      now.overrides ||
      (before && (before.overrides || before.check)) ||
      loosens
    );
    $('mr-prev').hidden = !(now.id || now.title);
    $('mr-before').textContent = missionLine(before);
    $('mr-after').textContent = missionLine(now.id || now.title ? now : null);
  }
  // Opens the Mission rule form, empty for a new rule or filled with one to change.
  function missionForm(x) {
    mrWas = x ? x.id : null;
    $('mr-id').value = x ? x.id : '';
    $('mr-title').value = x ? x.title : '';
    $('mr-text').value = x ? x.text : '';
    $('mr-over').value = (x && x.overrides) || '';
    $('mr-code').value = '';
    $('mr-msg').textContent = '';
    const c = x && x.check;
    $('mr-ck').value = !c ? '' : c.changed ? 'changed' : 'added';
    $('mr-ckp').value = !c ? '' : c.changed || c.added || '';
    $('mr-cki').value = (c && c.inside) || '';
    $('mr-remove').hidden = !x;
    $('mr-save').textContent = x ? 'Save the change' : 'Save the rule';
    $('mr-form').hidden = false;
    missionPreview();
    $('mr').scrollIntoView({ block: 'start', behavior: 'smooth' });
    $(x ? 'mr-title' : 'mr-id').focus();
  }
  // Draws the Mission panel: its count, the core rule picker, and the form's buttons.
  function drawMissionPanel(core, m) {
    mrCore = core;
    mrList = (m && m.rules) || [];
    const name = m && m.mission;
    $('mr-n').textContent = name
      ? mrList.length + (mrList.length === 1 ? ' rule' : ' rules') + ' in ' + name
      : 'Pick a Mission first';
    $('mr-new-open').disabled = !name;
    const sel = $('mr-over');
    const keep = sel.value;
    sel.replaceChildren(sel.options[0]);
    core.areas.forEach((a) => {
      const g = document.createElement('optgroup');
      g.label = a.letter + '. ' + a.title;
      a.rules.forEach((x) => {
        const o = document.createElement('option');
        o.value = x.id;
        o.textContent = x.id + ' ' + x.title.slice(0, 70);
        g.append(o);
      });
      sel.append(g);
    });
    sel.value = keep;
    $('mr-new-open').onclick = () => missionForm(null);
    $('mr-cancel').onclick = () => {
      $('mr-form').hidden = true;
      mrWas = null;
    };
    ['mr-id', 'mr-title', 'mr-text', 'mr-over', 'mr-ck', 'mr-ckp', 'mr-cki'].forEach((id) => {
      $(id).oninput = missionPreview;
    });
    $('mr-form').onsubmit = async (e) => {
      e.preventDefault();
      const code = $('mr-code').value.trim() || null;
      try {
        await invoke('mission_rule_save', { rule: missionFromForm(), was: mrWas, code });
        $('mr-form').hidden = true;
        mrWas = null;
        await loadRules();
        $('mr-msg').textContent = 'Saved in PROJECT-LESSONS.md. Your agents read it from there.';
      } catch (err) {
        $('mr-msg').textContent = 'Not saved: ' + String(err);
      }
    };
    $('mr-remove').onclick = async () => {
      if (!mrWas) return;
      const code = $('mr-code').value.trim() || null;
      try {
        await invoke('mission_rule_remove', { id: mrWas, code });
        $('mr-form').hidden = true;
        const gone = mrWas;
        mrWas = null;
        await loadRules();
        $('mr-msg').textContent = gone + ' removed from PROJECT-LESSONS.md.';
      } catch (err) {
        $('mr-msg').textContent = 'Not removed: ' + String(err);
      }
    };
  }
  // THIS MISSION'S WORDS: the Mission's GLOSSARY.md, read with glossary_view, changed with glossary_save and
  // glossary_remove. Drawn with DOM calls, never HTML strings.
  let glWords = [];
  let glWas = null;
  // Draws the word list, filtered by the search box.
  function glDraw() {
    const q = ($('gl-q').value || '').trim().toLowerCase();
    const shown = glWords.filter((w) => !q || (w.term + ' ' + w.meaning).toLowerCase().includes(q));
    $('gl-new-open').hidden = !!POP;
    $('gl-n').textContent = glWords.length ? glWords.length + (glWords.length === 1 ? ' word' : ' words') : '';
    $('gl-list').replaceChildren(
      ...shown.flatMap((w) => {
        const dt = document.createElement('dt');
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'linkish';
        b.textContent = w.term;
        b.addEventListener('click', () => glOpen(w));
        dt.append(b);
        const dd = document.createElement('dd');
        dd.textContent = w.meaning;
        return [dt, dd];
      }),
    );
    if (!glWords.length)
      $('gl-msg').textContent =
        'No words yet. Add the first, or ask an agent to start one as you settle what things are called.';
    else if (!shown.length) $('gl-msg').textContent = 'No word matches that search.';
    else $('gl-msg').textContent = '';
  }
  // Opens the word form, empty for a new word or filled to change one.
  function glOpen(w) {
    glWas = w ? w.term : null;
    $('gl-term').value = w ? w.term : '';
    $('gl-meaning').value = w ? w.meaning : '';
    $('gl-remove').hidden = !w;
    $('gl-form').hidden = false;
    $('gl-term').focus();
  }
  // Reads the Mission's words; hides the panel when no Mission is picked.
  async function glLoad() {
    try {
      const v = await invoke('glossary_view');
      $('gl').hidden = !v.mission;
      glWords = v.words || [];
      window.MISSION_WORDS = glWords;
      glDraw();
    } catch (err) {
      $('gl-msg').textContent = 'The words could not be read: ' + String(err);
    }
  }
  // Hooks up the words panel.
  function wireGlossary() {
    if (!$('gl')) return;
    $('gl-new-open').addEventListener('click', () => glOpen(null));
    $('gl-cancel').addEventListener('click', () => {
      $('gl-form').hidden = true;
      glWas = null;
    });
    $('gl-q').addEventListener('input', glDraw);
    $('gl-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        glWords = await invoke('glossary_save', {
          word: { term: $('gl-term').value, meaning: $('gl-meaning').value },
          was: glWas,
        });
        window.MISSION_WORDS = glWords;
        $('gl-form').hidden = true;
        const t = $('gl-term').value.trim();
        glWas = null;
        glDraw();
        $('gl-msg').textContent = t + ' saved in GLOSSARY.md.';
      } catch (err) {
        $('gl-msg').textContent = 'Not saved: ' + String(err);
      }
    });
    $('gl-remove').addEventListener('click', async () => {
      if (!glWas) return;
      try {
        glWords = await invoke('glossary_remove', { term: glWas });
        window.MISSION_WORDS = glWords;
        $('gl-form').hidden = true;
        const t = glWas;
        glWas = null;
        glDraw();
        $('gl-msg').textContent = t + ' removed from GLOSSARY.md.';
      } catch (err) {
        $('gl-msg').textContent = 'Not removed: ' + String(err);
      }
    });
    // Samantha knows the Mission's words from the start, and again whenever Home comes back (a Mission may be picked).
    glLoad();
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'home') glLoad();
    });
  }
  // Reads the kit's rules and draws the Rules screen.
  async function loadRules() {
    glLoad();
    try {
      const [core, m] = await Promise.all([invoke('kit_rules'), invoke('mission_rules').catch(() => null)]);
      drawRules(core, m);
    } catch (err) {
      $('rules-count').textContent = 'The rules could not be read: ' + String(err);
    }
  }

  // KIT RELEASES: the chart and the newest five, from the kit's own change log (the app checks the kit against its
  // manifest before it reads it). The chart is drawn with DOM calls, never HTML strings.
  const SVG = 'http://www.w3.org/2000/svg';
  // Makes an element with attributes and text, never HTML.
  function el(name, attrs, text) {
    const n = document.createElementNS(SVG, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  // 3D VIEWS ON THE CHARTS (Studio 2 step 6). Every flat
  // chart gets a 3D / Flat switch of its own; the flat chart is always drawn and stays the one for exact reading. The
  // default comes from Settings (3D views, on unless turned off); a chart's own pick is remembered on this computer.
  // With no WebGL the chart stays flat and says why.
  const c3 = {};
  const c3On = () => store.get('set.3d') !== '0';
  const c3Reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // True when a chart should show in 3D, by its own switch or the global one.
  function c3Mode(id) {
    const m = store.get('c3.' + id);
    return m ? m === '3d' : c3On();
  }
  // Finds or makes the 3D slot that sits beside one flat chart.
  function c3Slot(id) {
    if (c3[id]) return c3[id];
    const svg = $(id),
      fig = svg.closest('figure');
    const cv = document.createElement('canvas');
    cv.className = 'c3';
    cv.hidden = true;
    cv.setAttribute(
      'aria-label',
      'This chart in 3D: drag to turn it, scroll to zoom. The flat view gives exact values.',
    );
    svg.after(cv);
    const box = document.createElement('span');
    box.className = 'c3-toggle';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Chart view');
    const b3 = document.createElement('button'),
      bf = document.createElement('button');
    b3.type = bf.type = 'button';
    b3.className = bf.className = 'ghost tiny';
    b3.textContent = '3D';
    bf.textContent = 'Flat';
    box.append(b3, bf);
    const head = fig.querySelector('.chart__head');
    if (head) head.append(box);
    else {
      const h = document.createElement('div');
      h.className = 'chart__head c3-head';
      h.append(box);
      fig.prepend(h);
    }
    const s = (c3[id] = { svg, cv, b3, bf, chart: null, bars: null, failed: false });
    b3.addEventListener('click', () => {
      store.set('c3.' + id, '3d');
      c3Show(id);
    });
    bf.addEventListener('click', () => {
      store.set('c3.' + id, 'flat');
      c3Show(id);
    });
    return s;
  }
  // Shows or hides one chart's 3D view and draws it.
  async function c3Show(id) {
    const s = c3[id];
    const want = c3Mode(id) && !s.failed && !!s.bars;
    s.b3.setAttribute('aria-pressed', String(want));
    s.bf.setAttribute('aria-pressed', String(!want));
    s.cv.hidden = !want;
    s.svg.style.display = want ? 'none' : '';
    if (!want) return;
    try {
      if (!s.chart) {
        const m = await import('./chart3d.js');
        s.chart = await m.columns(s.cv, { bars: s.bars, reduced: c3Reduced() });
      } else s.chart.update(s.bars);
    } catch (err) {
      s.failed = true;
      s.b3.disabled = true;
      s.b3.title = '3D needs WebGL, which this computer did not give: ' + String((err && err.message) || err);
      s.cv.hidden = true;
      s.svg.style.display = '';
      s.b3.setAttribute('aria-pressed', 'false');
      s.bf.setAttribute('aria-pressed', 'true');
    }
  }
  // Gives a chart's bars to its 3D view and redraws it.
  function feed3d(id, bars) {
    c3Slot(id).bars = bars;
    c3Show(id);
  }
  // The Monday that starts the week of a date.
  function weekStart(d) {
    const t = new Date(d + 'T00:00:00Z');
    const day = (t.getUTCDay() + 6) % 7;
    t.setUTCDate(t.getUTCDate() - day);
    return t;
  }
  // Draws the releases charts from the kit's release list.
  function drawReleases(list) {
    $('rel-count').textContent = list.length + ' releases since ' + (list.length ? list[list.length - 1].date : '');
    const WEEKS = 8;
    const last = weekStart(list.length ? list[0].date : new Date().toISOString().slice(0, 10));
    const weeks = [];
    for (let i = WEEKS - 1; i >= 0; i--) {
      const w = new Date(last);
      w.setUTCDate(w.getUTCDate() - 7 * i);
      weeks.push({ start: w, n: 0 });
    }
    for (const r of list) {
      const w = weekStart(r.date).getTime();
      const hit = weeks.find((x) => x.start.getTime() === w);
      if (hit) hit.n += 1;
    }
    const svg = $('rel-chart');
    while (svg.lastChild && svg.lastChild.nodeName !== 'title') svg.removeChild(svg.lastChild);
    const defs = el('defs', {});
    const g = el('linearGradient', { id: 'rel-grad', x1: '0', y1: '0', x2: '0', y2: '1' });
    g.append(
      el('stop', { offset: '0', 'stop-color': '#ff9ed8' }),
      el('stop', { offset: '1', 'stop-color': '#b9a3ff' }),
    );
    defs.append(g);
    svg.append(defs);
    const max = Math.max(1, ...weeks.map((w) => w.n));
    // Drawn in the chart's real pixels. The width follows the panel; the height and the 13px text stay put.
    const W = Math.max(280, Math.round(svg.getBoundingClientRect().width) || 400),
      H = 132;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    const slot = W / WEEKS,
      bw = Math.min(slot * 0.56, 56),
      top = 22,
      h = 76;
    svg.append(el('line', { class: 'base', x1: 0, x2: W, y1: top + h, y2: top + h }));
    weeks.forEach((w, i) => {
      const bh = Math.round((w.n / max) * h);
      const x = i * slot + (slot - bw) / 2;
      const bar = el('rect', {
        class: 'bar',
        x: x.toFixed(1),
        y: top + h - bh,
        width: bw.toFixed(1),
        height: Math.max(bh, w.n ? 2 : 0),
        rx: 4,
      });
      bar.append(el('title', {}, w.n + ' in the week of ' + w.start.toISOString().slice(5, 10)));
      svg.append(bar);
      if (w.n)
        svg.append(
          el(
            'text',
            { class: 'val', x: (x + bw / 2).toFixed(1), y: top + h - bh - 5, 'text-anchor': 'middle' },
            String(w.n),
          ),
        );
      const label = w.start.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
      svg.append(
        el('text', { class: 'axis', x: (x + bw / 2).toFixed(1), y: top + h + 20, 'text-anchor': 'middle' }, label),
      );
    });
    feed3d(
      'rel-chart',
      weeks.map((w) => ({ label: w.start.toISOString().slice(0, 10), parts: [{ v: w.n, color: '#b9a3ff' }] })),
    );
    $('rel-cap').textContent = 'Releases per week, last ' + WEEKS + " weeks, from the kit's own change log.";
    drawRelKpis(list);
    wireRelFilters(list);
  }
  // KIT RELEASES TAB. Every field comes from the kit's own change log, read by the core after the kit
  // passed its check: the kind (major, minor, patch, against the release before), whether it is the kit in this app,
  // every change line, what an upgrade needs by hand, whether the by-hand part says how to roll back, and the rule ids
  // it names. Text only, built with DOM calls.
  const KIND = { major: 'Major', minor: 'Minor', patch: 'Patch', first: 'First release' };
  // Makes one number tile with its label and note.
  function tile(n, label, sub) {
    const li = document.createElement('li');
    const v = document.createElement('span');
    v.className = 'kpi__v';
    v.textContent = n;
    const l = document.createElement('span');
    l.className = 'kpi__l';
    l.textContent = label;
    li.append(v, l);
    if (sub) {
      const s2 = document.createElement('span');
      s2.className = 'kpi__s';
      s2.textContent = sub;
      li.append(s2);
    }
    return li;
  }
  // Draws the number tiles above the releases list.
  function drawRelKpis(list) {
    const now = list.length ? new Date(list[0].date + 'T00:00:00Z') : new Date();
    const since = (days) => list.filter((r) => (now - new Date(r.date + 'T00:00:00Z')) / 864e5 < days).length;
    const hand = list.filter((r) => !r.nothing_by_hand).length;
    const back = list.filter((r) => !r.nothing_by_hand && r.rollback).length;
    const ul = $('rel-kpis');
    ul.replaceChildren(
      tile(list.length ? list[0].version : '-', 'Kit in this app', list.length ? 'released ' + list[0].date : ''),
      tile(String(since(30)), 'Releases, last 30 days', since(7) + ' in the last 7'),
      tile(
        String(list.filter((r) => r.kind === 'major').length) +
          ' / ' +
          list.filter((r) => r.kind === 'minor').length +
          ' / ' +
          list.filter((r) => r.kind === 'patch').length,
        'Major / minor / patch',
        '',
      ),
      tile(String(hand), 'Need steps by hand', list.length - hand + ' need nothing extra'),
      tile(
        hand ? Math.round((back / hand) * 100) + '%' : '-',
        'Hand steps with a way back',
        back + ' of ' + hand + ' say how to roll back',
      ),
      tile(String(new Set(list.flatMap((r) => r.rules)).size), 'Rules named', 'across every release'),
    );
  }
  // Makes a small coloured tag with a hover title.
  function tag(text, cls, title) {
    const t = document.createElement('span');
    t.className = 'tag ' + cls;
    t.textContent = text;
    if (title) t.title = title;
    return t;
  }
  // Like marked, for release text, keeping the line breaks.
  function withMarks(text, words) {
    const frag = document.createDocumentFragment();
    if (!words.length) {
      frag.append(text);
      return frag;
    }
    const low = text.toLowerCase();
    let i = 0;
    while (i < text.length) {
      let best = -1,
        len = 0;
      for (const w of words) {
        const at = low.indexOf(w, i);
        if (at !== -1 && (best === -1 || at < best)) {
          best = at;
          len = w.length;
        }
      }
      if (best === -1) {
        frag.append(text.slice(i));
        break;
      }
      if (best > i) frag.append(text.slice(i, best));
      const m = document.createElement('mark');
      m.textContent = text.slice(best, best + len);
      frag.append(m);
      i = best + len;
    }
    return frag;
  }
  let relWired = false;
  // Builds the releases filter chips and hooks them up.
  function wireRelFilters(list) {
    const groups = [
      {
        name: 'Kind',
        key: 'kind',
        opts: [
          ['major', 'Major'],
          ['minor', 'Minor'],
          ['patch', 'Patch'],
        ],
        test: (r, v) => r.kind === v,
      },
      {
        name: 'Upgrade',
        key: 'hand',
        opts: [
          ['hand', 'Steps by hand'],
          ['none', 'Nothing by hand'],
          ['back', 'Says how to roll back'],
        ],
        test: (r, v) =>
          v === 'hand' ? !r.nothing_by_hand : v === 'none' ? r.nothing_by_hand : !r.nothing_by_hand && r.rollback,
      },
      {
        name: 'When',
        key: 'when',
        one: true,
        opts: [
          ['7', 'Last 7 days'],
          ['30', 'Last 30 days'],
        ],
        test: (r, v) => (new Date(list[0].date + 'T00:00:00Z') - new Date(r.date + 'T00:00:00Z')) / 864e5 < Number(v),
      },
    ];
    const picked = {};
    groups.forEach((g) => {
      picked[g.key] = new Set();
    });
    const pg = { page: 0, size: 10 };
    findRels = list;
    const box = $('rel-filters');
    box.replaceChildren();
    const chips = [];
    groups.forEach((g) => {
      const fs = document.createElement('fieldset');
      const lg = document.createElement('legend');
      lg.textContent = g.name;
      fs.append(lg);
      g.opts.forEach(([v, label]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'fchip';
        b.setAttribute('aria-pressed', 'false');
        const n = document.createElement('span');
        b.append(label, n);
        b.addEventListener('click', () => {
          const set = picked[g.key];
          if (set.has(v)) set.delete(v);
          else {
            if (g.one) set.clear();
            set.add(v);
          }
          pg.page = 0;
          render();
        });
        chips.push({ b, n, g, v });
        fs.append(b);
      });
      box.append(fs);
    });
    const hay = list.map((r) =>
      [
        r.version,
        r.date,
        KIND[r.kind] || '',
        r.current ? 'in this app current bundled' : '',
        r.changes.join(' '),
        r.by_hand.join(' '),
        r.rules.join(' '),
        r.nothing_by_hand ? 'nothing by hand' : 'steps by hand',
        r.rollback ? 'roll back rollback restore' : '',
      ]
        .join(' ')
        .toLowerCase(),
    );
    // True when a release passes every filter except the one named.
    function passes(r, except) {
      return groups.every(
        (g) => g.key === except || !picked[g.key].size || [...picked[g.key]].some((v) => g.test(r, v)),
      );
    }
    // Draws the releases list filtered by the search words and chips.
    function render() {
      const words = $('rel-q').value.toLowerCase().split(/\s+/).filter(Boolean);
      const byWords = list.filter((r, i) => words.every((w) => hay[i].includes(w)));
      chips.forEach(({ b, n, g, v }) => {
        b.setAttribute('aria-pressed', String(picked[g.key].has(v)));
        n.textContent = String(byWords.filter((r) => passes(r, g.key) && g.test(r, v)).length);
      });
      const shown = byWords.filter((r) => passes(r));
      const any = words.length || groups.some((g) => picked[g.key].size);
      $('rel-shown').textContent = any
        ? shown.length + ' of ' + list.length + ' releases'
        : 'All ' + list.length + ' releases, newest first';
      $('rel-clear').hidden = !any;
      const ol = $('rel-list');
      ol.replaceChildren();
      const [a0, a1] = pager($('rel-pager'), shown.length, pg, render, 'releases');
      if (!shown.length) {
        const li = document.createElement('li');
        li.className = 'rule-none';
        li.textContent = 'No release matches that. Try fewer or other words, or clear a filter.';
        ol.append(li);
        return;
      }
      shown.slice(a0, a1).forEach((r, i) => {
        const li = document.createElement('li');
        li.className = 'rel';
        if (i < 8) li.style.animationDelay = reduced ? '0s' : i * 50 + 'ms';
        const d = document.createElement('details');
        const sm = document.createElement('summary');
        const v = document.createElement('span');
        v.className = 'rel__v';
        v.append(withMarks(r.version, words));
        const dt = document.createElement('span');
        dt.className = 'rel__d';
        dt.append(withMarks(r.date, words));
        const t = document.createElement('span');
        t.className = 'rel__s';
        t.append(withMarks(r.summary, words));
        const tags = document.createElement('span');
        tags.className = 'rel__tags';
        if (r.current)
          tags.append(tag('In this app', 'tag--now', 'The kit this app carries and checks before every run'));
        tags.append(tag(KIND[r.kind] || r.kind, 'tag--' + r.kind));
        tags.append(tag(r.changes.length + (r.changes.length === 1 ? ' change' : ' changes'), ''));
        tags.append(
          r.nothing_by_hand
            ? tag('Nothing by hand', 'tag--ok', 'An upgrade needs nothing beyond replacing the kit')
            : tag(
                'Steps by hand',
                'tag--hand',
                'An upgrade to this version needs a person to do something; open it to see what',
              ),
        );
        if (!r.nothing_by_hand)
          tags.append(
            r.rollback
              ? tag('Way back written', 'tag--back', 'The by-hand part says how to roll back')
              : tag('No way back written', '', 'The by-hand part does not name a roll back or a restore'),
          );
        sm.append(v, dt, t, tags);
        const more = document.createElement('div');
        more.className = 'rel__more';
        const h1 = document.createElement('h4');
        h1.textContent = 'What changed';
        const u1 = document.createElement('ul');
        r.changes.forEach((c) => {
          const x = document.createElement('li');
          x.append(withMarks(c, words));
          u1.append(x);
        });
        more.append(h1, u1);
        if (r.by_hand.length) {
          const h2 = document.createElement('h4');
          h2.textContent = 'By hand, to upgrade';
          const u2 = document.createElement('ul');
          r.by_hand.forEach((c) => {
            const x = document.createElement('li');
            x.append(withMarks(c, words));
            u2.append(x);
          });
          more.append(h2, u2);
        }
        if (r.rules.length) {
          const p2 = document.createElement('p');
          p2.className = 'rel__rules';
          p2.append('Rules named: ', withMarks(r.rules.join(', '), words));
          more.append(p2);
        }
        d.append(sm, more);
        li.append(d);
        ol.append(li);
      });
    }
    if (!relWired) {
      relWired = true;
      $('rel-q').addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          $('rel-q').value = '';
          $('rel-q').dispatchEvent(new Event('input'));
        }
      });
    }
    $('rel-q').oninput = () => {
      pg.page = 0;
      render();
    };
    $('rel-clear').onclick = () => {
      $('rel-q').value = '';
      groups.forEach((g) => picked[g.key].clear());
      pg.page = 0;
      render();
      $('rel-q').focus();
    };
    render();
  }
  // TABS under the Line: arrow keys move between them, as a tab list should.
  // GATE HEALTH. Two charts and the KPIs from the project's own run book, counted by the kit's
  // own book.mjs (gate_stats). One measure per chart, one axis each. Charts are drawn in real pixels, like the releases.
  let gate = null;
  const shortDay = (d) =>
    new Date(d + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const minsOf = (sec) => (sec == null ? null : Math.round(sec / 6) / 10);
  // Draws stacked day bars into an SVG with 2px gaps and labels.
  function bars(svg, days, layers, fmt) {
    while (svg.lastChild && svg.lastChild.nodeName !== 'title') svg.removeChild(svg.lastChild);
    const W = Math.max(280, Math.round(svg.getBoundingClientRect().width) || 400),
      H = 132,
      top = 18,
      h = 82;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    const n = days.length,
      slot = W / n,
      bw = Math.min(slot * 0.6, 28);
    const total = (d) => layers.reduce((t, l) => t + (l.value(d) || 0), 0);
    // A day with no measurement at all (null, not 0) is drawn as a dashed gap, never as a zero (Codex interface audit).
    const missing = (d) => layers.every((l) => l.value(d) == null);
    const max = Math.max(1, ...days.map(total));
    svg.append(el('line', { class: 'base', x1: 0, x2: W, y1: top + h, y2: top + h }));
    let maxI = -1,
      maxV = -1;
    days.forEach((d, i) => {
      const t = total(d);
      if (t > maxV) {
        maxV = t;
        maxI = i;
      }
    });
    days.forEach((d, i) => {
      const x = i * slot + (slot - bw) / 2;
      let y = top + h;
      if (missing(d)) {
        const g = el('line', {
          class: 'gap',
          x1: x.toFixed(1),
          x2: (x + bw).toFixed(1),
          y1: top + h - 4,
          y2: top + h - 4,
        });
        g.append(el('title', {}, shortDay(d.day) + ': ' + fmt(d)));
        svg.append(g);
      }
      layers.forEach((l) => {
        const v = l.value(d) || 0;
        if (!v) return;
        const bh = Math.max(2, Math.round((v / max) * h));
        y -= bh;
        // 2px gap between stacked parts, rounded ends.
        const r = el('rect', {
          class: 'bar ' + l.cls,
          x: x.toFixed(1),
          y: y + 1,
          width: bw.toFixed(1),
          height: Math.max(1, bh - 2),
          rx: 3,
        });
        r.append(el('title', {}, shortDay(d.day) + ': ' + fmt(d)));
        svg.append(r);
      });
      const t = total(d);
      // Selective labels: the latest day and the highest day only.
      if (t && (i === n - 1 || i === maxI))
        svg.append(
          el(
            'text',
            { class: 'val', x: (x + bw / 2).toFixed(1), y: y - 5, 'text-anchor': 'middle' },
            layers.length > 1 ? String(t) : String(layers[0].value(d)),
          ),
        );
      if (i % 2 === (n - 1) % 2)
        svg.append(
          el(
            'text',
            { class: 'axis', x: (x + bw / 2).toFixed(1), y: top + h + 20, 'text-anchor': 'middle' },
            shortDay(d.day),
          ),
        );
    });
  }
  // Draws Gate health's tiles and charts from the gate numbers.
  function drawGate(g) {
    gate = g;
    setTimeout(
      () =>
        botSum(
          'gate',
          'scan',
          g.runs
            ? 'Gate check: ' +
                g.week.runs +
                (g.week.runs === 1 ? ' run' : ' runs') +
                ' this week' +
                (g.week.passRate == null ? '.' : ', ' + g.week.passRate + '% passed.') +
                (g.month.flaky ? ' ' + g.month.flaky + ' flaky, worth a look.' : '')
            : 'No gate runs in the book yet. Once your checks run, I chart them here.',
        ),
      1200,
    );
    const pct = (v) => (v == null ? 'none yet' : v + '%');
    const tiles = [
      [
        pct(g.week.passRate),
        'all runs passed, 7 days (' + g.week.passes + ' of ' + (g.week.passes + g.week.fails) + ')',
      ],
      [
        pct(g.month.gatePassRate),
        'gate runs passed, 30 days' +
          (g.month.gatePasses == null ? '' : ' (' + g.month.gatePasses + ' of ' + g.month.gates + ')'),
      ],
      [
        pct(g.month.firstTryRate),
        'gate passed on the first try, 30 days' +
          (g.month.firstTries == null ? '' : ' (' + g.month.firstTryPasses + ' of ' + g.month.firstTries + ')'),
      ],
      [
        g.month.gateMedian == null ? 'none yet' : minsOf(g.month.gateMedian) + ' min',
        'median gate run, 30 days (' + g.month.gates + ' runs)',
      ],
      [String(g.month.caught), 'reds caught before the gate, 30 days'],
      [String(g.month.flaky), (g.month.flaky === 1 ? 'flaky check' : 'flaky checks') + ', 30 days'],
      [
        g.flow && g.flow.counts ? String(g.flow.counts.open) : 'none yet',
        'flow faults open, 30 days (' + (g.flow && g.flow.counts ? g.flow.counts.fixed + ' fixed' : 'Flow log') + ')',
      ],
    ];
    const ul = $('kpis');
    ul.replaceChildren();
    tiles.forEach(([v, l]) => {
      const li = document.createElement('li');
      const a = document.createElement('span');
      a.className = 'kpi__v';
      a.textContent = v;
      const b = document.createElement('span');
      b.className = 'kpi__l';
      b.textContent = l;
      li.append(a, b);
      ul.append(li);
    });
    $('gate-sub').textContent = g.runs
      ? g.runs + ' runs in the book' + (g.dropped ? ', ' + g.dropped + ' left out (wrong shape)' : '')
      : '';
    $('gate-empty').hidden = g.runs > 0;
    $('gate-charts').hidden = !g.runs;
    if (!g.runs) return;
    bars(
      $('qc-chart'),
      g.days,
      [
        { cls: 'bar--pass', value: (d) => d.pass },
        { cls: 'bar--fail', value: (d) => d.fail },
      ],
      (d) =>
        d.pass +
        ' passed, ' +
        d.fail +
        ' failed' +
        (d.pass + d.fail ? ' (' + Math.round((d.pass / (d.pass + d.fail)) * 100) + '% passed)' : ''),
    );
    bars($('speed-chart'), g.days, [{ cls: 'bar--speed', value: (d) => minsOf(d.gateMedian) }], (d) =>
      d.gateMedian == null
        ? 'no gate run'
        : minsOf(d.gateMedian) +
          ' min median gate run' +
          (d.precheckMedian != null ? ', ' + minsOf(d.precheckMedian) + ' min precheck' : ''),
    );
    feed3d(
      'qc-chart',
      g.days.map((d) => ({
        label: d.day,
        parts: [
          { v: d.pass, color: '#2fa8c8' },
          { v: d.fail, color: '#e86a7e' },
        ],
      })),
    );
    feed3d(
      'speed-chart',
      g.days.map((d) => ({ label: d.day, parts: [{ v: minsOf(d.gateMedian), color: '#b9a3ff' }] })),
    );
    // The scope beside each chart title: its period, who is counted and how many samples.
    const sum = (k) => g.days.reduce((t, d) => t + (d[k] || 0), 0);
    const timed = g.days.filter((d) => d.gateMedian != null).length;
    $('qc-scope').textContent =
      '\u00b7 ' +
      (sum('pass') + sum('fail')) +
      ' runs in these ' +
      g.days.length +
      ' days, ' +
      sum('pass') +
      ' passed, ' +
      sum('fail') +
      ' failed';
    $('speed-scope').textContent = '\u00b7 ' + timed + ' of ' + g.days.length + ' days had a timed gate run';
    drawFlow(g.flow);
    const ol = $('slow-list');
    ol.replaceChildren();
    g.slowest.forEach((s) => {
      const li = document.createElement('li');
      const c = document.createElement('code');
      c.textContent = s.s;
      const t = document.createElement('span');
      t.textContent = ' ' + minsOf(s.median) + ' min, ' + s.runs + ' runs';
      li.append(c, t);
      ol.append(li);
    });
  }
  // THE FLOW LOG (kit 2.10.0, P-42): each record, its state and its last step, from the kit's own flow.mjs.
  const FLOW_KIND = {
    flaky: 'Flaky check',
    escape: 'Let through by the precheck',
    'main-red': 'Main went red',
    quiet: 'A run went quiet',
    machine: 'Machine fault',
  };
  const FLOW_STATE = { open: 'Open', tightened: 'Tightened', fixed: 'Fixed', reopened: 'Came back' };
  // Open and reopened faults first, then the rest in the kit's order, 5 a page (Codex interface audit).
  const FLOW_RANK = { reopened: 0, open: 1, tightened: 2, fixed: 3 };
  const flowPg = { page: 0, size: 5 };
  let flowLast = null;
  // Draws the Flow log of found and fixed check faults.
  function drawFlow(f) {
    flowLast = f;
    const ul = $('flow-list');
    ul.replaceChildren();
    $('flow-pg').replaceChildren();
    const say = (t) => {
      const li = document.createElement('li');
      li.className = 'flow-none';
      li.textContent = t;
      ul.append(li);
    };
    if (!f) return say('This kit has no Flow log yet.');
    if (!f.records.length) return say('Nothing found in the flow. Good.');
    const recs = f.records
      .map((r, i) => [r, i])
      .sort((a, b) => (FLOW_RANK[a[0].state] ?? 2) - (FLOW_RANK[b[0].state] ?? 2) || a[1] - b[1])
      .map((x) => x[0]);
    const [a0, a1] = pager($('flow-pg'), recs.length, flowPg, () => drawFlow(flowLast), 'records');
    recs.slice(a0, a1).forEach((r) => {
      const li = document.createElement('li');
      li.className = 'flow-row flow-row--' + r.state;
      const st = document.createElement('span');
      st.className = 'flow-state';
      st.textContent = FLOW_STATE[r.state] || r.state;
      const what = document.createElement('span');
      what.className = 'flow-what';
      what.textContent = (FLOW_KIND[r.kind] || r.kind) + (r.suite ? ': ' : '');
      if (r.suite) {
        const c = document.createElement('code');
        c.textContent = r.suite;
        what.append(c);
      }
      const last = r.actions[r.actions.length - 1];
      const note = document.createElement('span');
      note.className = 'flow-note';
      note.textContent =
        (last ? last.did + ': ' + last.note : '') +
        (r.before && r.after && r.after.percent != null
          ? '. Failed ' +
            (r.before.percent == null ? '?' : r.before.percent) +
            '% before, ' +
            r.after.percent +
            '% since'
          : '');
      li.append(st, what, note);
      ul.append(li);
    });
  }
  let gateW = 0;
  if (window.ResizeObserver)
    new ResizeObserver(() => {
      const w = Math.round($('qc-chart').getBoundingClientRect().width);
      if (gate && gate.runs && w && w !== gateW) {
        gateW = w;
        drawGate(gate);
      }
    }).observe($('gate-charts'));
  // Draws the five measures: value, change on the week before, target, and the state as a word and a colour.
  function drawFive(v) {
    const box = $('five');
    box.hidden = !v || !v.measures;
    if (box.hidden) return;
    const SAY = { ok: 'On target', watch: 'Watch', act: 'Act', none: 'No data yet' };
    const acts = v.measures.filter((m) => m.state === 'act').length;
    const watch = v.measures.filter((m) => m.state === 'watch').length;
    $('five-n').textContent = acts ? acts + ' to act on' : watch ? watch + ' to watch' : 'All on target';
    $('five-list').replaceChildren(
      ...v.measures.map((m) => {
        const li = document.createElement('li');
        li.dataset.state = m.state;
        const val = document.createElement('span');
        val.className = 'kpi__v';
        val.textContent = m.value == null ? 'none yet' : m.value + '%';
        const name = document.createElement('span');
        name.className = 'kpi__l';
        name.textContent = m.name;
        const st = document.createElement('span');
        st.className = 'five__st';
        st.textContent = SAY[m.state] || m.state;
        const sub = document.createElement('span');
        sub.className = 'kpi__s';
        sub.textContent =
          'target ' +
          m.target +
          '%' +
          (m.change == null ? '' : ', ' + (m.change > 0 ? '+' : '') + m.change + ' on last week') +
          ', ' +
          m.counted;
        li.append(name, val, st, sub);
        return li;
      }),
    );
    $('five-needs').replaceChildren(
      ...(v.needs || []).map((n) => {
        const li = document.createElement('li');
        li.dataset.level = n.level;
        const b = document.createElement('strong');
        b.textContent = n.title;
        li.append(b, document.createTextNode('. ' + n.act));
        return li;
      }),
    );
  }
  // Reads the gate numbers, the five measures and the Flow log, and draws Gate health.
  async function loadGate() {
    try {
      const g = await invoke('gate_stats');
      drawGate(g);
      drawFive(g.value);
    } catch (err) {
      $('gate-sub').textContent = '';
      $('gate-empty').hidden = false;
      $('gate-empty').textContent = 'Gate health could not be read: ' + String(err);
    }
  }

  let releases = null;
  let relWidth = 0;
  // Redraw when the panel's width changes (window resized, full screen), so the chart always fits it.
  if (window.ResizeObserver)
    new ResizeObserver(() => {
      const w = Math.round($('rel-chart').getBoundingClientRect().width);
      if (releases && w && w !== relWidth) {
        relWidth = w;
        drawReleases(releases);
      }
    }).observe($('rel-chart'));
  // Reads the kit's releases and draws the Releases screen.
  async function loadReleases() {
    try {
      releases = await invoke('kit_releases');
      drawReleases(releases);
    } catch (err) {
      $('rel-count').textContent = '';
      $('rel-cap').textContent = 'The release log could not be read: ' + String(err);
    }
  }

  // THE KEY VAULT (Phase 1). Three panes by state: make one, open it, or use it. Fields that held a secret are cleared
  // as soon as a step ends, whether it worked or not.
  const SVGNS = 'http://www.w3.org/2000/svg';
  const vdlg = $('vault-dlg');
  const panes = ['v-create', 'v-enrol', 'v-unlock', 'v-reenrol', 'v-forget', 'v-open'];
  // Shows one vault pane and hides the others.
  function vPane(id) {
    panes.forEach((p) => {
      $(p).hidden = p !== id;
    });
  }
  // Shows or clears the vault's error line.
  function vError(err) {
    const e = $('v-error');
    e.textContent = err ? String(err) : '';
    e.hidden = !err;
  }
  // Clears the named vault input boxes.
  function vClear(...ids) {
    ids.forEach((id) => {
      $(id).value = '';
    });
  }
  // Sets the vault state pill's colour and words.
  function vState(kind, words) {
    [$('vault-state'), $('keys-vault-state')].forEach((p) => {
      p.dataset.state = kind;
      p.textContent = 'Status: ' + words;
    });
    $('sb-vault').textContent = 'Vault: ' + words.toLowerCase();
  }
  // Draws the 2FA QR code from its bits into a canvas.
  function drawQr(size, bits) {
    const svg = $('v-qr');
    const q = 2; // the quiet zone around the code, in modules
    svg.setAttribute('viewBox', '0 0 ' + (size + 2 * q) + ' ' + (size + 2 * q));
    svg.replaceChildren();
    const bg = document.createElementNS(SVGNS, 'rect');
    bg.setAttribute('width', size + 2 * q);
    bg.setAttribute('height', size + 2 * q);
    bg.setAttribute('fill', '#fff');
    svg.append(bg);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        if (bits[y * size + x] !== '1') continue;
        const r = document.createElementNS(SVGNS, 'rect');
        r.setAttribute('x', x + q);
        r.setAttribute('y', y + q);
        r.setAttribute('width', 1);
        r.setAttribute('height', 1);
        svg.append(r);
      }
  }
  // KEY STEPS. Each checked against the service's own docs on 2026-12-12; only names and steps, never a key.
  const KEY_HOW = {
    GITHUB_TOKEN: [
      'A GitHub fine-grained personal access token. Lets the app push branches and open pull requests for your agents.',
      [
        'On github.com, click your profile picture (top right), then Settings.',
        'At the bottom of the left menu: Developer settings, then Personal access tokens, then Fine-grained tokens.',
        'Click Generate new token. Name it (for example DreamSuite vault) and pick an expiry, such as 90 days.',
        'Repository access: Only select repositories, and pick just the repos the app works on.',
        'Permissions, Repository permissions: Contents set to Read and write (push), Pull requests set to Read and write (open pull requests) and Workflows set to Read and write (a project with .github/workflows files). GitHub adds Metadata, read-only, by itself.',
        'Click Generate token and copy it at once: GitHub shows it only once. Paste it in Value above.',
      ],
    ],
    RENDER_DEPLOY_HOOK: [
      "Your Render service's deploy hook: a private link that starts a deploy of that one service. Not a Render API key.",
      [
        'Sign in at dashboard.render.com and open the service the app should deploy.',
        'Open its Settings and find Deploy Hook (in the Deploy part).',
        'Copy the URL. It starts with https://api.render.com/deploy/srv- . Paste it in Value above.',
        'Treat it like a password. If it leaks, press Regenerate hook there: the old link stops working, so save the new one here.',
      ],
    ],
    RESEND_API_KEY: [
      'A Resend API key, so the app can send a test email for your agents.',
      [
        'Sign in at resend.com and open API Keys, then Create API Key.',
        'Name it (for example DreamSuite vault). Permission: Sending access (it can only send email). You can also limit it to your one domain.',
        'Create it and copy the key at once: Resend never shows it again. It starts with re_ . Paste it in Value above.',
        'Then save the From and To addresses under Security, Agent keys.',
      ],
    ],
    HARNESS_KEY: [
      "A runner key from your project's Admin, so a run can be reported to it.",
      [
        'Open the Admin (side menu, Admin, then Open the Admin) and sign in.',
        'On the Console, open Runner keys and make a new key. It asks for a fresh code from your authenticator app.',
        'Copy the key at once: it is shown only once. Paste it in Value above.',
      ],
    ],
    custom: ['Any other key: type its name in capitals, letters, numbers and _ only, for example MY_SERVICE_KEY.', []],
  };
  // Shows how to get the picked key, with its link and steps.
  function vHow() {
    const v = $('v-pick').value,
      box = $('v-how');
    $('v-name-row').hidden = v !== 'custom';
    $('v-name').required = v === 'custom';
    const h = KEY_HOW[v];
    box.hidden = !h;
    if (!h) {
      box.replaceChildren();
      return;
    }
    const p = document.createElement('p');
    p.textContent = h[0];
    const ol = document.createElement('ol');
    h[1].forEach((t) => {
      const li = document.createElement('li');
      li.textContent = t;
      ol.append(li);
    });
    box.replaceChildren(p, ...(h[1].length ? [ol] : []));
  }
  let vq = null;
  // Opens the vault with Windows Hello when it is set up.
  async function vQuick() {
    try {
      vq = await invoke('vault_quick_status');
    } catch (err) {
      vq = null;
    }
    const q = vq || {};
    $('v-hello-row').hidden = !q.hello_on;
    $('v-or-pass').hidden = !q.hello_on;
    $('v-hello-on').hidden = !q.hello_here || q.hello_on;
    $('v-hello-off').hidden = !q.hello_on;
    // A status bar, green when on.
    $('v-quick-state').dataset.state = q.hello_on ? 'ok' : q.hello_here ? 'off' : 'warn';
    $('v-quick-state').textContent = q.hello_on
      ? 'Windows Hello is on.'
      : q.hello_here
        ? 'Windows Hello is off.'
        : 'Windows Hello is not set up on this computer (Windows Settings, Accounts, Sign-in options).';
  }
  // Shows recovery codes in a box, one per line.
  function vShowCodes(box, codes) {
    box.replaceChildren(
      ...codes.map((c) => {
        const s = document.createElement('span');
        s.textContent = c;
        return s;
      }),
    );
  }
  // Shows the 2FA enrolment: QR code, secret and recovery codes.
  function vEnrolShow(en, again) {
    drawQr(en.qr_size, en.qr);
    $('v-secret').textContent = en.secret.replace(/(.{4})/g, '$1 ').trim();
    const rec = en.recovery || [];
    $('v-enrol-rec').hidden = !rec.length;
    $('v-enrol-saved').required = !!rec.length;
    $('v-enrol-saved').checked = false;
    vShowCodes($('v-enrol-codes'), rec);
    $('v-enrol-h').textContent = again
      ? 'Add DreamSuite to your new authenticator app'
      : 'Add DreamSuite to your authenticator app';
    $('v-enrol-go').textContent = again ? 'Finish and open the vault' : 'Make the vault';
    vPane('v-enrol');
    $('v-code-enrol').focus();
  }
  // Draws the vault screen for its state: none, shut or open.
  function drawVault(st) {
    $('v-shut').hidden = !st.open;
    // Back to setup's next step once the vault it waited for is open (usability review: return to the pending step).
    // Move the workspace did nothing with the vault shut. The popup now opens the vault on top and carries on here once
    // it is open.
    if (st.open && placeWaitsVault) {
      const f = placeWaitsVault;
      placeWaitsVault = null;
      vdlg.close();
      f();
    }
    if (st.open && setupWaitsVault) {
      setupWaitsVault = false;
      if (current === 'setup') {
        $('a-vault-note').hidden = true;
        setupNext(lastSteps, false, true);
      }
    }
    if (st.open) {
      vState('ok', 'Open');
      vPane('v-open');
      $('v-count').textContent = st.names.length === 1 ? '1 key' : st.names.length + ' keys';
      const ul = $('v-keys');
      ul.replaceChildren();
      if (!st.names.length) {
        const li = document.createElement('li');
        li.className = 'hint';
        li.textContent = 'No keys yet. Add your first below.';
        ul.append(li);
      }
      st.names.forEach((name) => {
        const li = document.createElement('li');
        const n = document.createElement('code');
        n.textContent = name;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'linkish';
        b.textContent = 'Remove';
        b.setAttribute('aria-label', 'Remove ' + name);
        b.addEventListener('click', () =>
          vRun(() => invoke('vault_remove', { name, code: $('v-code').value.trim() }), ['v-code']),
        );
        li.append(n, b);
        ul.append(li);
      });
      const r = st.recovery_left;
      $('v-rec-left').textContent = r
        ? 'You have ' + r + ' unused recovery code' + (r === 1 ? '' : 's') + '.'
        : 'This vault has no recovery codes yet. Make some now, so a lost authenticator app never locks you out.';
      vQuick();
    } else if (st.exists) {
      vState('bad', 'Shut');
      if (!['v-reenrol', 'v-forget', 'v-enrol'].some((p) => !$(p).hidden)) vPane('v-unlock');
      vQuick();
    } else {
      vState('busy', 'Not made yet');
      vPane('v-create');
    }
    if (st.wait_s > 0) vError('Too many wrong tries. Try again in ' + st.wait_s + ' s.');
  }
  let vBusy = false;
  // Runs one vault step, showing its error, and clears the boxes after.
  async function vRun(step, clear) {
    if (vBusy) return;
    vBusy = true;
    vError('');
    vdlg.setAttribute('aria-busy', 'true');
    try {
      drawVault(await step());
    } catch (err) {
      vError(err);
    } finally {
      vClear(...clear);
      vBusy = false;
      vdlg.removeAttribute('aria-busy');
    }
  }
  // Opens the vault popup, trying Windows Hello first.
  async function openVault() {
    $('menu').open = false;
    vError('');
    vdlg.showModal();
    try {
      drawVault(await invoke('vault_status'));
    } catch (err) {
      vError(err);
    }
  }
  // UNINSTALL (uninstall.rs): two ticks, the typed word and, with a vault, a fresh code. The app closes after.
  function wireUninstall() {
    const d = $('un-dlg');
    const warn = () => {
      const w = [];
      if (!$('un-data').checked)
        w.push(
          'Your workspace folder and your key vault will be deleted. Projects inside it go too: copy any you want first.',
        );
      if (!$('un-set').checked) w.push('Your settings will be deleted.');
      $('un-warn').textContent = w.join(' ');
      $('un-warn').hidden = !w.length;
    };
    $('un-data').addEventListener('change', warn);
    $('un-set').addEventListener('change', warn);
    $('menu-uninstall').addEventListener('click', async () => {
      $('menu').open = false;
      $('un-err').hidden = true;
      $('un-say').value = '';
      $('un-code').value = '';
      $('un-data').checked = true;
      $('un-set').checked = true;
      warn();
      try {
        const v = await invoke('uninstall_view');
        $('un-ws').textContent = v.workspace ? 'Workspace: ' + v.workspace : 'No workspace folder found.';
        $('un-code-row').hidden = !v.vault;
      } catch (err) {
        $('un-ws').textContent = String(err);
      }
      d.showModal();
    });
    $('un-close').addEventListener('click', () => d.close());
    $('un-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('un-err').hidden = true;
      try {
        await invoke('uninstall_run', {
          keepData: $('un-data').checked,
          keepSettings: $('un-set').checked,
          confirm: $('un-say').value,
          code: $('un-code').value.trim(),
        });
        $('un-warn').hidden = false;
        $('un-warn').textContent = "Windows' uninstaller is starting. The app closes now.";
      } catch (err) {
        $('un-err').textContent = String(err);
        $('un-err').hidden = false;
      }
    });
  }
  wireUninstall();
  // Hooks up every vault form and button.
  function wireVault() {
    $('vault-open').addEventListener('click', openVault);
    $('vault-open-setup').addEventListener('click', openVault);
    $('vault-close').addEventListener('click', () => vdlg.close());
    vdlg.addEventListener('click', (e) => {
      if (e.target === vdlg) vdlg.close();
    });
    $('v-shut').addEventListener('click', () => vRun(() => invoke('vault_close'), []));
    $('v-create').addEventListener('submit', async (e) => {
      e.preventDefault();
      const a = $('v-pass1').value,
        b = $('v-pass2').value;
      if (a !== b) {
        vClear('v-pass1', 'v-pass2');
        vError('The two passphrases are not the same.');
        return;
      }
      if (vBusy) return;
      vBusy = true;
      vError('');
      try {
        vEnrolShow(await invoke('vault_create', { pass: a }), false);
      } catch (err) {
        vError(err);
      } finally {
        vClear('v-pass1', 'v-pass2');
        vBusy = false;
      }
    });
    $('v-enrol').addEventListener('submit', async (e) => {
      e.preventDefault();
      await vRun(() => invoke('vault_confirm', { code: $('v-code-enrol').value.trim() }), ['v-code-enrol']);
      if ($('v-open').hidden === false) {
        $('v-qr').replaceChildren();
        $('v-secret').textContent = '';
        $('v-enrol-codes').replaceChildren();
      }
    });
    $('v-unlock').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!$('v-pass').value) {
        vError('Type your passphrase, or use Windows Hello or your PIN.');
        return;
      }
      vRun(
        () => invoke('vault_unlock', { pass: $('v-pass').value, code: $('v-code-unlock').value.trim() }),
        ['v-pass', 'v-code-unlock'],
      );
    });
    $('v-add').addEventListener('submit', (e) => {
      e.preventDefault();
      const pick = $('v-pick').value;
      if (!pick) {
        vError('Pick a key first.');
        return;
      }
      const name = pick === 'custom' ? $('v-name').value.trim() : pick;
      vRun(
        () => invoke('vault_set', { name, value: $('v-value').value, code: $('v-code').value.trim() }),
        ['v-value', 'v-code'],
      ).then(() => {
        if ($('v-error').hidden) {
          vClear('v-name');
          $('v-pick').value = '';
          vHow();
        }
      });
    });
    $('v-pick').addEventListener('change', vHow);
    vdlg.querySelectorAll('[data-pane]').forEach((b) =>
      b.addEventListener('click', () => {
        vError('');
        vPane(b.dataset.pane);
      }),
    );
    const unlockCode = () => $('v-code-unlock').value.trim();
    $('v-open-hello').addEventListener('click', () => {
      if (!/^\d{6}$/.test(unlockCode())) {
        vError('Type your 2FA Auth Code first, then press Open with Windows Hello.');
        return;
      }
      vRun(() => invoke('vault_open_hello', { code: unlockCode() }), ['v-code-unlock']);
    });
    $('v-reenrol').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (vBusy) return;
      vBusy = true;
      vError('');
      try {
        vEnrolShow(await invoke('vault_reenrol', { pass: $('v-re-pass').value, recovery: $('v-re-code').value }), true);
      } catch (err) {
        vError(err);
      } finally {
        vClear('v-re-pass', 'v-re-code');
        vBusy = false;
      }
    });
    $('v-forget').addEventListener('submit', (e) => {
      e.preventDefault();
      vRun(() => invoke('vault_forget', { confirm: $('v-forget-say').value }), ['v-forget-say']).then(() => {
        if ($('v-error').hidden) vPane('v-create');
      });
    });
    const setCode = () => $('v-code-set').value.trim();
    const quickStep = (cmd, args, clear) => async () => {
      if (vBusy) return;
      vBusy = true;
      vError('');
      try {
        await invoke(cmd, { ...args(), code: setCode() });
        await vQuick();
      } catch (err) {
        vError(err);
      } finally {
        vClear('v-code-set', ...clear);
        vBusy = false;
      }
    };
    $('v-hello-on').addEventListener(
      'click',
      quickStep('vault_hello_on', () => ({}), []),
    );
    $('v-hello-off').addEventListener(
      'click',
      quickStep('vault_quick_off', () => ({ which: 'hello' }), []),
    );
    $('v-cp-go').addEventListener('click', () => {
      if ($('v-cp-new1').value !== $('v-cp-new2').value) {
        vClear('v-cp-new1', 'v-cp-new2');
        vError('The two new passphrases are not the same.');
        return;
      }
      vRun(
        () => invoke('vault_change_pass', { old: $('v-cp-old').value, new: $('v-cp-new1').value, code: setCode() }),
        ['v-cp-old', 'v-cp-new1', 'v-cp-new2', 'v-code-set'],
      ).then(() => {
        if ($('v-error').hidden) vError('Passphrase changed. Quick unlock is off: turn it on again if you use it.');
      });
    });
    $('v-rec-go').addEventListener('click', async () => {
      if (vBusy) return;
      vBusy = true;
      vError('');
      try {
        vShowCodes($('v-rec-codes'), await invoke('vault_recovery_new', { code: setCode() }));
        $('v-rec-show').hidden = false;
        drawVault(await invoke('vault_status'));
      } catch (err) {
        vError(err);
      } finally {
        vClear('v-code-set');
        vBusy = false;
      }
    });
    // Closing the window's dialog drops anything typed but not sent, and the half-made enrolment picture.
    vdlg.addEventListener('close', () => {
      vClear(
        'v-pass1',
        'v-pass2',
        'v-pass',
        'v-code-enrol',
        'v-code-unlock',
        'v-value',
        'v-code',
        'v-re-pass',
        'v-re-code',
        'v-forget-say',
        'v-code-set',
        'v-cp-old',
        'v-cp-new1',
        'v-cp-new2',
      );
      vError('');
      $('v-rec-codes').replaceChildren();
      $('v-rec-show').hidden = true;
      $('v-enrol-codes').replaceChildren();
      vPane('v-unlock');
    });
  }

  // "SET IT UP" (Phase 1). The page sends only the four answers and the code; the app picks the folder, the program and
  // the script, checks the answers and the kit, then does the steps. Each step's outcome is listed as it comes back.
  async function vaultOpen() {
    try {
      return (await invoke('vault_status')).open;
    } catch (err) {
      return false;
    }
  }
  // HOW IT RUNS LOCALLY (local-serve.mjs through local_server_view / local_server_set): the user picks a web server
  // and a port; the app writes the setup into the project folder and says how to start it.
  const LOCAL_NAMES = { node: 'Node.js', dev: "your framework's dev server", apache: 'Apache', nginx: 'nginx' };
  // Shows what the local run setting did, in words.
  function localSay(v, did) {
    const box = $('local-now');
    box.replaceChildren();
    if (!v || !v.chosen) {
      box.textContent =
        v && v.framework
          ? 'Found ' + v.framework.name + ' in package.json, so its dev server is an option too.'
          : 'Not set yet.';
      return;
    }
    const c = v.chosen;
    const head = document.createElement('strong');
    head.textContent = 'Set: ' + (LOCAL_NAMES[c.how] || c.how) + ' on ' + c.url;
    const how = document.createElement('span');
    how.textContent =
      (c.how === 'node' || c.how === 'dev' ? ' Start it in your project folder with: ' : ' Next: ') + c.start + '.';
    box.append(head, how);
    if (did && did.length) {
      const d = document.createElement('small');
      d.textContent = 'Done: ' + did.join('; ') + '.';
      box.append(d);
    }
  }
  // Reads how the project runs locally and draws it.
  async function localLoad() {
    try {
      const v = await invoke('local_server_view');
      // The mission's own block: the port box keeps to it and starts on its first port.
      if (v && v.block) {
        const p = $('local-port');
        p.min = v.block[0];
        p.max = v.block[1];
        if (!v.chosen) p.value = v.block[0];
        $('local-block').textContent =
          "This mission's ports: " + v.block[0] + ' to ' + v.block[1] + ', on 127.0.0.1 only.';
      }
      if (v && v.chosen) {
        const r = document.querySelector('input[name="local-how"][value="' + v.chosen.how + '"]');
        if (r) r.checked = true;
        $('local-port').value = v.chosen.port;
      }
      localSay(v);
    } catch (err) {
      $('local-now').textContent = 'Set up the project first; then pick how it runs here.';
    }
  }
  // Hooks up the Run it locally form.
  function wireLocal() {
    $('local').addEventListener('submit', async (e) => {
      e.preventDefault();
      const how = (document.querySelector('input[name="local-how"]:checked') || {}).value;
      const port = Number($('local-port').value);
      const btn = $('local-run');
      btn.disabled = true;
      $('local-now').textContent = 'Setting it up...';
      try {
        const r = await invoke('local_server_set', { how, port });
        if (r && r.ok) localSay(r, r.did);
        else $('local-now').textContent = (r && r.why) || 'It could not be set up.';
      } catch (err) {
        $('local-now').textContent = String(err);
      }
      btn.disabled = false;
    });
    localLoad();
  }
  // Hooks up the Let the app do it setup buttons.
  function wireAuto() {
    $('a-vault').addEventListener('click', openVault);
    ['a-project', 'a-branch', 'a-runner', 'a-proof'].forEach((id) =>
      $(id).addEventListener('change', () => prefillAuto('')),
    );
    $('ws-onedrive-change').addEventListener('click', () => $('ws-change').click());
    $('auto').addEventListener('focusin', async () => {
      $('a-vault-note').hidden = await vaultOpen();
    });
    $('auto').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!(await vaultOpen())) {
        $('a-vault-note').hidden = false;
        $('a-code').value = '';
        return;
      }
      const btn = $('a-run');
      btn.disabled = true;
      btn.textContent = 'Setting it up...';
      if (window.Bot)
        window.Bot.come('wrench', 'On it. I am setting up your project now.', { kind: 'setup', always: true });
      $('error').hidden = true;
      const ol = $('a-did');
      ol.replaceChildren();
      const job = {
        project: $('a-project').value.trim(),
        branch: $('a-branch').value.trim(),
        marker: $('a-marker').value.trim(),
        runner: $('a-runner').value,
        proof: $('a-proof').checked,
      };
      const code = $('a-code').value.trim();
      $('a-code').value = '';
      try {
        const r = await invoke('setup_run', { job, code });
        r.did.forEach((d, i) => {
          const li = document.createElement('li');
          li.className = d.ok ? 'ok' : 'bad';
          li.style.animationDelay = reduced ? '0s' : i * 120 + 'ms';
          const t = document.createElement('strong');
          const step = lastSteps.find((x) => x.id === d.id);
          t.textContent = (step ? step.title : d.id) + (d.ok ? ': done. ' : ': not done. ');
          li.append(t, document.createTextNode(d.what));
          ol.append(li);
        });
        document.dispatchEvent(new Event('missions-changed'));
        await check();
      } catch (err) {
        $('error').textContent = String(err);
        $('error').hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Set it up';
      }
    });
  }

  // WHERE THE WORKSPACE GOES. The app
  // opens the system's folder dialog and holds the pick; the page only asks to confirm it, with a code once a vault exists.
  let placeOpen = null;
  let afterPlace = null;
  // Set by the workspace popup while it waits for the vault; drawVault calls it once the vault is open.
  let placeWaitsVault = null;
  // Hooks up the workspace folder buttons.
  function wirePlace() {
    const dlg = $('place-dlg');
    let needsCode = false;
    const err = (e) => {
      $('p-error').textContent = e ? String(e) : '';
      $('p-error').hidden = !e;
    };
    // True when a vault exists and must be open for this step.
    async function needVault() {
      if (!needsCode) return false;
      const st = await invoke('vault_status');
      $('p-vault-note').hidden = st.open;
      return !st.open;
    }
    // Shows one plain status line under the buttons, or hides it.
    const say = (t) => {
      $('p-status').textContent = t || '';
      $('p-status').hidden = !t;
    };
    $('ws-change').addEventListener('click', () => openPlace(false));
    // Opens the vault over this popup; once it is open, comes back here and asks for a fresh code.
    $('p-vault-open').addEventListener('click', () => {
      placeWaitsVault = async () => {
        await needVault();
        err('');
        $('p-code-row').hidden = !needsCode;
        say('The vault is open. Type a fresh 2FA Auth Code and press ' + $('p-move').textContent + '.');
        $('p-code').focus();
      };
      openVault();
    });
    $('vault-dlg').addEventListener('close', () => {
      placeWaitsVault = null;
    });
    let picked = false;
    // Opens the workspace popup, first run or from the menu.
    async function openPlace(firstRun) {
      err('');
      $('place-step').hidden = !firstRun;
      $('p-close').hidden = firstRun;
      $('place-h').textContent = firstRun ? 'Where should your workspace go?' : 'Where your workspace goes';
      $('p-reset').textContent = firstRun ? 'Use the default folder' : 'Back to Documents';
      $('p-pick').textContent = 'Pick a folder...';
      $('p-now-l').textContent = firstRun ? 'Default' : 'Now';
      dlg.dataset.first = firstRun ? '1' : '';
      $('p-now').textContent = $('workspace').textContent;
      $('p-new').textContent = 'Not picked yet';
      // Before a pick, the main button takes the
      // default (first run: "Use the default folder"); once a folder is picked it becomes "Use this folder".
      picked = false;
      $('p-move').disabled = !firstRun;
      $('p-move').textContent = firstRun ? 'Use the default folder' : 'Move the workspace';
      $('p-reset').hidden = firstRun;
      $('p-code-row').hidden = true;
      $('p-vault-note').hidden = true;
      say('');
      try {
        needsCode = (await invoke('vault_status')).exists;
      } catch (e) {
        needsCode = true;
      }
      $('p-onedrive').hidden = !/onedrive/i.test($('p-now').textContent);
      dlg.showModal();
    }
    placeOpen = openPlace;
    dlg.addEventListener('cancel', (e) => {
      if (dlg.dataset.first) e.preventDefault();
    });
    $('p-pick').addEventListener('click', async () => {
      err('');
      try {
        const r = await invoke('workspace_pick');
        if (!r) return; // the dialog was closed without a pick
        $('p-new').textContent = r.picked;
        $('p-onedrive').hidden = !/onedrive/i.test(r.picked);
        needsCode = r.needs_code;
        $('p-code-row').hidden = !needsCode;
        picked = true;
        $('p-move').disabled = false;
        $('p-move').textContent = dlg.dataset.first ? 'Use this folder' : 'Move the workspace';
        $('p-pick').textContent = 'Pick another folder...';
        if (dlg.dataset.first) $('p-reset').hidden = false;
        $('p-move').focus();
        await needVault();
      } catch (e) {
        err(e);
      }
    });
    // Runs a workspace command, with a vault code when one is needed.
    async function guarded(cmd) {
      err('');
      say('');
      // Every press answers: a shut vault, a missing code or a failed move each say so here.
      if (await needVault()) {
        err(
          'Nothing moved: the key vault is shut. Press Open the key vault, unlock it, then press ' +
            $('p-move').textContent +
            ' again.',
        );
        $('p-vault-open').focus();
        return;
      }
      const code = $('p-code').value.trim();
      if (needsCode && !/^[0-9]{6}$/.test(code)) {
        $('p-code-row').hidden = false;
        err('Type the 6-digit 2FA Auth Code from your authenticator app.');
        $('p-code').focus();
        return;
      }
      $('p-code').value = '';
      const label = $('p-move').textContent;
      $('p-move').disabled = true;
      $('p-reset').disabled = true;
      $('p-pick').disabled = true;
      $('p-move').textContent = 'Moving...';
      say('Checking the code and setting up the new folder...');
      dlg.setAttribute('aria-busy', 'true');
      try {
        const now = await invoke(cmd, { code });
        $('workspace').textContent = now;
        $('sb-ws').textContent = 'Workspace: ' + now;
        $('p-now').textContent = now;
        $('p-new').textContent = 'Moved. Checking the new place...';
        $('p-move').disabled = true;
        const first = !!dlg.dataset.first;
        dlg.dataset.first = '';
        dlg.close();
        if (first && afterPlace) {
          const f = afterPlace;
          afterPlace = null;
          f();
        } else check();
      } catch (e) {
        say('');
        err(e);
        $('p-move').disabled = false;
        $('p-move').textContent = label;
      } finally {
        $('p-reset').disabled = false;
        $('p-pick').disabled = false;
        dlg.removeAttribute('aria-busy');
      }
    }
    $('p-form').addEventListener('submit', (e) => {
      e.preventDefault();
      guarded(picked ? 'workspace_set' : 'workspace_reset');
    });
    $('p-reset').addEventListener('click', () => {
      $('p-code-row').hidden = !needsCode;
      guarded('workspace_reset');
    });
    $('p-close').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg && !dlg.dataset.first) dlg.close();
    });
    dlg.addEventListener('close', () => {
      $('p-code').value = '';
    });
  }

  // OPTIONAL PARTS. One list, drawn in Optional installs and in the chooser.
  const PARTS = [
    { id: 'amazing3d', name: 'Amazing3D design studio', what: 'Pictures in, checked 3D models out', phase: 'Phase 4' },
    { id: 'resend', name: 'Email (Resend)', what: 'Sign-in and alert emails for your project', phase: 'Phase 3' },
    { id: 'ai-roles', name: 'AI roles', what: 'Reviewer and helper roles for your agents', phase: 'Phase 3' },
    {
      id: 'local-lane',
      name: 'Local model lane',
      what: 'LM Studio on your own machine, no cloud key',
      phase: 'Phase 3',
    },
    { id: 'runner', name: 'Test runner', what: "The gate's suites on a machine you pick", phase: 'Phase 3' },
    {
      id: 'speech',
      name: "Samantha's speech engine",
      what: 'She can say anything, offline, in the same voice (about 470 MB)',
      phase: 'Settings',
    },
    {
      id: 'rust',
      name: 'Rust and Cargo',
      what: 'The Rust language and its build tool, for Rust Missions and their agents',
      phase: 'Settings',
    },
  ];
  let chosen = [];
  let afterOpt = null;
  // Opens the optional installs popup.
  function openOptional(firstRun) {
    const ul = $('opt-list');
    ul.replaceChildren();
    PARTS.forEach((p) => {
      const li = document.createElement('li');
      const lab = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = p.id;
      box.checked = chosen.includes(p.id);
      const t = document.createElement('span');
      t.className = 'opt__t';
      const n = document.createElement('strong');
      n.textContent = p.name;
      const w = document.createElement('span');
      w.textContent =
        p.what +
        '. ' +
        (p.id === 'speech' || p.id === 'rust'
          ? 'Install it from Settings, with a progress bar.'
          : chosen.includes(p.id)
            ? 'Chosen: installs in ' + p.phase + '.'
            : 'Arrives in ' + p.phase + '.');
      t.append(n, w);
      lab.append(box, t);
      li.append(lab);
      ul.append(li);
    });
    $('opt-step').hidden = !firstRun;
    $('menu').open = false;
    $('opt-h').textContent = firstRun ? 'Which optional parts do you want?' : 'Optional installs';
    $('opt-close').hidden = firstRun;
    $('opt-save').textContent = firstRun ? 'Save and continue' : 'Save my choices';
    $('opt-error').hidden = true;
    $('opt-dlg').dataset.first = firstRun ? '1' : '';
    $('opt-dlg').showModal();
  }
  // Hooks up the optional installs boxes and button.
  function wireOptional() {
    const dlg = $('opt-dlg');
    $('opt-change').addEventListener('click', () => openOptional(false));
    $('opt-close').addEventListener('click', () => dlg.close());
    // The first run's steps cannot be skipped with Escape: the app needs the answer before it makes anything.
    dlg.addEventListener('cancel', (e) => {
      if (dlg.dataset.first) e.preventDefault();
    });
    $('opt-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      // VR is answered by its own question and the Add VR wizard, so the list keeps it as it was.
      const ids = Array.from(document.querySelectorAll('#opt-list input:checked'))
        .map((x) => x.value)
        .concat(chosen.includes('vr') ? ['vr'] : []);
      try {
        chosen = await invoke('optional_set', { ids });
        dlg.close();
        spLoad();
        if (afterOpt) {
          const f = afterOpt;
          afterOpt = null;
          f();
        }
      } catch (err) {
        $('opt-error').textContent = String(err);
        $('opt-error').hidden = false;
      }
    });
  }

  // MACHINE. Both commands take nothing and only read the operating system's counters.
  const GB = 1024 ** 3;
  // Writes a byte count in B, KB, MB, GB or TB.
  function bytes(n) {
    if (n == null) return '-';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    let v = n;
    while (v >= 1024 && i < u.length - 1) {
      v /= 1024;
      i++;
    }
    return (v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)) + ' ' + u[i];
  }
  const pct = (a, b) => (b > 0 ? (a / b) * 100 : 0);
  const LEVEL = { ok: 'Plenty free', low: 'Under 10% free', critical: 'Under 5% free' };
  // Drive storage in the header: the bar is the share LEFT, teal when fine, yellow under 10% free, red under 5%.
  async function loadDrive() {
    const box = $('drivebar');
    try {
      const d = await invoke('drive_space');
      if (!d.drive) {
        box.hidden = true;
        return;
      }
      const free = pct(d.drive.free, d.drive.total);
      box.hidden = false;
      box.dataset.level = d.drive.level;
      $('drive-mount').textContent = d.drive.mount;
      $('drive-state').textContent = LEVEL[d.drive.level] || '';
      $('drive-fill').style.width = Math.max(1, free).toFixed(1) + '%';
      const m = $('drive-meter');
      m.setAttribute('aria-valuenow', free.toFixed(0));
      m.setAttribute(
        'aria-valuetext',
        free.toFixed(0) + '% free, ' + bytes(d.drive.free) + ' of ' + bytes(d.drive.total),
      );
      $('drive-n').textContent = free.toFixed(0) + '% free · ' + bytes(d.drive.free) + ' of ' + bytes(d.drive.total);
      box.title = 'The drive your workspace is on (' + d.workspace + '). Yellow under 10% free, red under 5%.';
    } catch (err) {
      box.hidden = true;
    }
  }

  // UPDATES BANNER. The app asks GitHub itself (fixed public repositories); the page gets versions only. At start, then
  // every 6 hours.
  const UPD_EVERY = 30 * 60 * 1000;
  const UPD_NOTE = {
    app: "Update now checks the owner's signature, installs and restarts the app. Anything running in the app pauses for about a minute. Otherwise it installs by itself when the screen is locked or at the next start.",
    amazing3d: "Install checks the owner's signature and every file first, and keeps your current copy for roll back.",
    rules: "Install checks the owner's signature and every file first, and keeps your current copy for roll back.",
    node: 'Node.js comes inside the app and updates with it.',
    rust: 'Update runs rustup update stable: rustup downloads the newest stable Rust and Cargo from rust-lang.org and checks them.',
  };
  const listen = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
  const updRows = {};
  if (listen) {
    // rustup's own lines while Rust updates from the Updates list (rust_update).
    listen('rust-progress', (e) => {
      const p = e.payload || {};
      const row = updRows.rust;
      if (!row || p.done) return;
      row.bar.hidden = false;
      row.state.textContent = p.step;
      row.state.dataset.kind = 'busy';
    });
    listen('update-progress', (e) => {
      const p = e.payload || {};
      const row = updRows[p.id];
      if (!row) return;
      row.bar.hidden = false;
      row.state.textContent = p.error
        ? 'Not installed: ' + p.error
        : p.step + (p.pct != null && !p.done ? ' ' + p.pct + '%' : '');
      row.state.dataset.kind = p.error ? 'bad' : p.done ? 'good' : 'busy';
      const m = row.meter;
      if (p.pct != null) {
        m.removeAttribute('data-unknown');
        m.firstChild.style.width = p.pct + '%';
        m.setAttribute('aria-valuenow', String(p.pct));
      } else if (!p.done) {
        m.setAttribute('data-unknown', '');
        m.removeAttribute('aria-valuenow');
      }
      if (p.done) {
        m.removeAttribute('data-unknown');
        if (!p.error) m.firstChild.style.width = '100%';
      }
    });
  }
  let lastDue = null;
  // Checks for updates and draws the updates banner.
  async function loadUpdates() {
    const list = $('upd-list');
    let items;
    try {
      items = await invoke('updates_check');
    } catch (err) {
      $('upd-ok').hidden = false;
      $('upd-none').hidden = false;
      $('upd-none').textContent = 'Updates could not be checked: ' + String(err);
      if (window.Bot) window.Bot.sit($('upd-bot'), 'idle', 72);
      return;
    }
    const due = items
      .filter((i) => i.newer && (!i.deferred || i.required) && !i.error)
      .sort((a, b) => Number(b.required) - Number(a.required));
    const appOut = items.some((i) => i.id === 'app' && i.newer && !i.error);
    const req = due.filter((i) => i.required);
    $('req-bar').hidden = !req.length;
    $('req-bar-t').textContent = req.length
      ? 'Required security update: ' + req.map((i) => i.name + ' ' + i.latest).join(', ') + '.'
      : '';
    lastDue = due;
    homeUpdates = due.filter((i) => i.id !== 'node');
    drawNeeds(); // Node.js arrives with the app update
    list.textContent = '';
    for (const i of due) {
      const li = document.createElement('li');
      li.className = 'upd';
      const t = document.createElement('p');
      t.className = 'upd__t';
      const b = document.createElement('strong');
      b.textContent = i.name + ' ' + i.latest;
      t.append(
        b,
        document.createTextNode(i.installed ? ' is out. You have ' + i.installed + '.' : ' is out. Not installed yet.'),
      );
      if (i.required) {
        li.classList.add('upd--req');
        const pill = document.createElement('span');
        pill.className = 'pill upd__req';
        pill.dataset.state = 'bad';
        pill.textContent = 'Required, security';
        t.prepend(pill);
      }
      const n = document.createElement('p');
      n.className = 'upd__n';
      n.textContent = (i.why ? i.why + '. ' : '') + (UPD_NOTE[i.id] || '') + ' Source: ' + i.source + '.';
      const acts = document.createElement('div');
      acts.className = 'upd__acts';
      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = "What's new";
      open.addEventListener('click', () => invoke('updates_open', { id: i.id }).catch(() => {}));
      const later = document.createElement('button');
      later.type = 'button';
      later.className = 'upd__later';
      later.textContent = 'Later';
      later.title = 'Hide this until a newer version comes out';
      later.addEventListener('click', async () => {
        try {
          await invoke('updates_later', { id: i.id });
          li.remove();
          updCount();
        } catch (err) {
          /* keep it showing */
        }
      });
      const bar = document.createElement('div');
      bar.className = 'upd__bar';
      bar.hidden = true;
      const meter = document.createElement('div');
      meter.className = 'upd__meter';
      meter.setAttribute('role', 'progressbar');
      meter.setAttribute('aria-valuemin', '0');
      meter.setAttribute('aria-valuemax', '100');
      meter.setAttribute('aria-label', 'Installing ' + i.name);
      meter.append(document.createElement('span'));
      const state = document.createElement('p');
      state.className = 'upd__state';
      state.setAttribute('aria-live', 'polite');
      bar.append(meter, state);
      if (i.required || (i.action !== 'install' && i.id !== 'app')) later.hidden = true;
      if (i.action === 'rust') open.hidden = true;
      if (i.action === 'rust') {
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'upd__go';
        go.textContent = 'Update';
        go.addEventListener('click', async () => {
          go.disabled = true;
          bar.hidden = false;
          meter.setAttribute('data-unknown', '');
          state.textContent = 'Starting rustup';
          state.dataset.kind = 'busy';
          try {
            const v = await invoke('rust_update');
            state.textContent = 'Up to date: ' + v;
            state.dataset.kind = 'good';
            li.classList.add('upd--done');
            updCount();
          } catch (err) {
            state.textContent = 'Not updated: ' + err;
            state.dataset.kind = 'bad';
            go.textContent = 'Try again';
            go.disabled = false;
          }
          meter.removeAttribute('data-unknown');
        });
        acts.append(go);
      } else if (i.id === 'node') {
        n.textContent += ' ' + (appOut ? 'Press Update now on the app.' : 'The next app build brings it.');
      } else if (i.id === 'app') {
        const now = document.createElement('button');
        now.type = 'button';
        now.className = 'upd__go';
        now.textContent = 'Update now';
        now.addEventListener('click', async () => {
          now.disabled = true;
          later.disabled = true;
          bar.hidden = false;
          meter.setAttribute('data-unknown', '');
          state.textContent = 'Downloading and checking the signature. The app restarts when it is done.';
          state.dataset.kind = 'busy';
          try {
            const v = await invoke('app_update_install');
            if (!v) {
              state.textContent = 'No newer app is out.';
              state.dataset.kind = 'good';
            }
          } catch (err) {
            state.textContent = 'Not installed: ' + err;
            state.dataset.kind = 'bad';
            now.textContent = 'Try again';
          }
          now.disabled = false;
          later.disabled = false;
          meter.removeAttribute('data-unknown');
        });
        acts.append(now);
      } else {
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'upd__go';
        go.textContent = 'Install now';
        go.addEventListener('click', async () => {
          go.disabled = true;
          later.disabled = true;
          bar.hidden = false;
          state.textContent = 'Starting';
          state.dataset.kind = 'busy';
          try {
            const v = await invoke('updates_install', { id: i.id });
            // Done: the card closes itself into one "Update complete" line, which stays until the screen changes.
            li.textContent = '';
            li.className = 'upd upd--done';
            delete updRows[i.id];
            const done = document.createElement('p');
            done.className = 'upd__done';
            const tick = document.createElement('span');
            tick.setAttribute('aria-hidden', 'true');
            tick.textContent = '\u2713';
            const dn = document.createElement('strong');
            dn.textContent = i.name + ' ' + v;
            done.append(tick, dn, document.createTextNode(': Update complete'));
            li.append(done);
            updCount();
            homeUpdates = homeUpdates.filter((x) => x.id !== i.id);
            drawNeeds();
            if (window.Bot)
              window.Bot.come('cheer', i.name + ' ' + v + ' is in. Signature checked, every file matched.', {
                kind: 'install',
                always: true,
              });
          } catch (err) {
            state.textContent = 'Not installed: ' + err;
            state.dataset.kind = 'bad';
            go.disabled = false;
            later.disabled = false;
            go.textContent = 'Try again';
          }
        });
        acts.append(go);
      }
      if (i.id === 'node') {
        updRows[i.id] = { bar, meter, state };
        acts.append(open);
        open.hidden = true;
        li.append(t, n, acts);
        list.append(li);
        continue;
      }
      updRows[i.id] = { bar, meter, state };
      acts.append(open, later);
      li.append(t, n, acts, bar);
      list.append(li);
    }
    updCount();
  }
  // The toolbar badge and the "up to date" line follow the list, also when a row is closed.
  function updCount() {
    const n = $('upd-list').querySelectorAll('.upd:not(.upd--done)').length;
    const badge = $('upd-badge');
    badge.hidden = !n;
    badge.textContent = String(n);
    $('tb-updates').setAttribute('aria-label', n ? n + (n === 1 ? ' update ready' : ' updates ready') : 'Updates');
    const empty = $('upd-list').children.length === 0;
    $('upd-ok').hidden = !empty;
    $('upd-none').hidden = !empty;
    $('upd-none').textContent = 'Everything is up to date.';
    botStatus();
    if (empty && window.Bot) {
      const b = $('upd-bot').querySelector('.bot__img');
      if (!b) window.Bot.sit($('upd-bot'), 'thumb', 72);
      else if (b.dataset.pose !== 'thumb') window.Bot.setPose(b, 'thumb');
    }
  }
  // "Update complete" lines go away once the person changes screens.
  document.addEventListener('linetab', (e) => {
    if (e.detail === 'home') return;
    document.querySelectorAll('#upd-list .upd--done').forEach((li) => li.remove());
    updCount();
  });

  // THE HELPER ROBOT'S VISITS for what the app did by itself (robot.js). Reads the health log once a minute and
  // comes in for a restart, a self-install or an app update waiting; anything older than this start is left alone.
  function wireBot() {
    if (!window.Bot) return;
    let seen = Math.floor(Date.now() / 1000);
    const NAMES = { admin: 'the Admin', speech: "Samantha's voice" };
    // Reads the health log and tells the user when a service restarted.
    async function look() {
      if (document.hidden) return;
      let v;
      try {
        v = await invoke('health_view');
      } catch (e) {
        return;
      }
      const fresh = (v.events || []).filter((e) => e.at > seen).sort((a, b) => a.at - b.at);
      if (fresh.length) seen = fresh[fresh.length - 1].at;
      for (const e of fresh) {
        if (NAMES[e.service] && /restarted and answering|started again/.test(e.what))
          window.Bot.come('wrench', NAMES[e.service] + ' stopped, so I restarted it. All good again.', {
            kind: 'heal-' + e.service,
          });
        else if (e.service === 'updates' && /installed by itself/.test(e.what))
          window.Bot.come('cheer', e.what.replace(/^./, (c) => c.toUpperCase()) + '.', {
            kind: 'install',
            always: true,
          });
        else if (e.service === 'updates' && /^app .* is ready/.test(e.what))
          window.Bot.come(
            'wave',
            'A new version of the app is ready. Press Update now on Home, or it installs at the next start.',
            { kind: 'app-ready' },
          );
      }
    }
    setInterval(look, 60000);
  }

  // LOCAL MACHINE TAB. Reads every 2 s while the tab is open and the window is showing; keeps the last 60 readings
  // (2 minutes) for the charts, in memory only.
  const HIST = 60;
  const hist = [];
  let pcTimer = null;
  let pcBusy = false;
  // Draws a stacked bar of harness and other use with 2px gaps.
  function stackBar(parts) {
    // parts: [{cls, share 0..100, label}], drawn left to right with 2px gaps; the rest of the track is free.
    const bar = document.createElement('div');
    bar.className = 'sbar';
    parts.forEach((p) => {
      if (p.share <= 0) return;
      const s = document.createElement('span');
      s.className = p.cls;
      s.style.width = Math.min(100, p.share).toFixed(2) + '%';
      s.title = p.label;
      bar.append(s);
    });
    return bar;
  }
  // Makes one This machine gauge with its bar and lines.
  function gauge(title, big, parts, lines) {
    const li = document.createElement('li');
    const h = document.createElement('span');
    h.className = 'kpi__l';
    h.textContent = title;
    const v = document.createElement('span');
    v.className = 'kpi__v';
    v.textContent = big;
    li.append(h, v, stackBar(parts));
    lines.forEach((t) => {
      const x = document.createElement('span');
      x.className = 'kpi__s';
      x.textContent = t;
      li.append(x);
    });
    return li;
  }
  // Draws stacked use bars over time into an SVG.
  function timeline(svg, series, maxOf, fmt) {
    // series: [{h, o}] per reading; stacked bars, harness at the bottom, rest on top, 2px apart.
    while (svg.lastChild && svg.lastChild.nodeName !== 'title') svg.removeChild(svg.lastChild);
    const W = Math.max(240, Math.round(svg.getBoundingClientRect().width) || 400),
      H = 120,
      top = 8,
      h = 88;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    const max = Math.max(maxOf, ...series.map((x) => x.h + x.o), 1e-9);
    const slot = W / HIST,
      bw = Math.max(2, slot - 2);
    svg.append(el('line', { class: 'base', x1: 0, x2: W, y1: top + h, y2: top + h }));
    series.forEach((x, i) => {
      const at = (HIST - series.length + i) * slot + 1;
      const hh = (x.h / max) * h,
        oh = (x.o / max) * h;
      const g = el('g', {});
      g.append(el('title', {}, fmt(x)));
      if (hh > 0)
        g.append(
          el('rect', {
            class: 'bar--h',
            x: at.toFixed(1),
            y: (top + h - hh).toFixed(1),
            width: bw.toFixed(1),
            height: Math.max(1, hh).toFixed(1),
          }),
        );
      if (oh > 0)
        g.append(
          el('rect', {
            class: 'bar--o',
            x: at.toFixed(1),
            y: (top + h - hh - oh - (hh > 0 ? 2 : 0)).toFixed(1),
            width: bw.toFixed(1),
            height: Math.max(1, oh).toFixed(1),
          }),
        );
      svg.append(g);
    });
    svg.append(el('text', { class: 'axis', x: 0, y: H - 4 }, '2 min ago'));
    svg.append(el('text', { class: 'axis', x: W, y: H - 4, 'text-anchor': 'end' }, 'now'));
    svg.append(el('text', { class: 'axis', x: 0, y: top + 10 }, 'top ' + fmt({ h: 0, o: max, top: true })));
  }
  // Writes an uptime in days, hours and minutes.
  function uptime(s) {
    const d = Math.floor(s / 86400),
      h = Math.floor((s % 86400) / 3600),
      m = Math.floor((s % 3600) / 60);
    return (d ? d + ' d ' : '') + h + ' h ' + m + ' min';
  }
  // Draws This machine's gauges and drives from a reading.
  function drawPc(m) {
    const memPct = pct(m.mem_used, m.mem_total),
      memH = pct(m.mem_harness, m.mem_total);
    const io = m.disk_read + m.disk_write,
      ioH = Math.min(io, m.disk_read_harness + m.disk_write_harness);
    const ws = m.drives.find((d) => d.harness);
    $('pc-sub').textContent =
      (m.cpu_brand || 'This machine') +
      ' · ' +
      m.cores_logical +
      ' threads' +
      (m.cores_physical ? ', ' + m.cores_physical + ' cores' : '') +
      ' · up ' +
      uptime(m.uptime_s);
    const g = [
      gauge(
        'CPU used',
        m.cpu.toFixed(0) + '%',
        [
          { cls: 'h', share: m.cpu_harness, label: 'The harness ' + m.cpu_harness.toFixed(1) + '%' },
          {
            cls: 'o',
            share: Math.max(0, m.cpu - m.cpu_harness),
            label: 'Rest of the machine ' + Math.max(0, m.cpu - m.cpu_harness).toFixed(1) + '%',
          },
        ],
        ['The harness ' + m.cpu_harness.toFixed(1) + '% · rest ' + Math.max(0, m.cpu - m.cpu_harness).toFixed(1) + '%'],
      ),
      gauge(
        'Memory used',
        memPct.toFixed(0) + '%',
        [
          { cls: 'h', share: memH, label: 'The harness ' + bytes(m.mem_harness) },
          {
            cls: 'o',
            share: Math.max(0, memPct - memH),
            label: 'Rest of the machine ' + bytes(Math.max(0, m.mem_used - m.mem_harness)),
          },
        ],
        [bytes(m.mem_used) + ' of ' + bytes(m.mem_total) + ' · the harness ' + bytes(m.mem_harness)],
      ),
      gauge(
        'Disk activity',
        bytes(io) + '/s',
        [
          { cls: 'h', share: pct(ioH, Math.max(io, 1)), label: 'The harness ' + bytes(ioH) + '/s' },
          { cls: 'o', share: pct(io - ioH, Math.max(io, 1)), label: 'Rest of the machine ' + bytes(io - ioH) + '/s' },
        ],
        [
          'Read ' + bytes(m.disk_read) + '/s · write ' + bytes(m.disk_write) + '/s',
          'The harness ' + bytes(ioH) + '/s (' + pct(ioH, Math.max(io, 1)).toFixed(0) + '% of it)',
        ],
      ),
    ];
    if (ws) {
      const used = ws.total - ws.free,
        wsB = Math.min(m.workspace_bytes || 0, used);
      g.push(
        gauge(
          'Workspace drive ' + ws.mount,
          pct(ws.free, ws.total).toFixed(0) + '% free',
          [
            { cls: 'h', share: pct(wsB, ws.total), label: 'Your workspace ' + bytes(wsB) },
            { cls: 'o', share: pct(used - wsB, ws.total), label: 'Everything else ' + bytes(used - wsB) },
          ],
          [
            bytes(ws.free) + ' free of ' + bytes(ws.total),
            'Your workspace ' +
              (m.workspace_bytes == null
                ? 'being counted'
                : (m.workspace_partial ? 'at least ' : '') + bytes(m.workspace_bytes)),
          ],
        ),
      );
    }
    g.push(
      gauge(
        'Network',
        bytes(m.net_rx + m.net_tx) + '/s',
        [{ cls: 'o', share: 0, label: '' }],
        ['In ' + bytes(m.net_rx) + '/s · out ' + bytes(m.net_tx) + '/s', 'Whole machine (no per-program counter)'],
      ),
    );
    g.push(
      gauge(
        'Programs running',
        String(m.processes),
        [
          { cls: 'h', share: pct(m.processes_harness, m.processes), label: 'The harness ' + m.processes_harness },
          {
            cls: 'o',
            share: pct(m.processes - m.processes_harness, m.processes),
            label: 'Rest ' + (m.processes - m.processes_harness),
          },
        ],
        [
          'The harness ' + m.processes_harness + ' · rest ' + (m.processes - m.processes_harness),
          m.swap_total ? 'Swap ' + bytes(m.swap_used) + ' of ' + bytes(m.swap_total) : 'No swap file',
        ],
      ),
    );
    $('pc-gauges').replaceChildren(...g);
    hist.push({
      cpuH: m.cpu_harness,
      cpuO: Math.max(0, m.cpu - m.cpu_harness),
      memH: memH,
      memO: Math.max(0, memPct - memH),
      ioH: ioH,
      ioO: io - ioH,
    });
    while (hist.length > HIST) hist.shift();
    drawPcCharts();
    $('cpu-now').textContent = m.cpu.toFixed(0) + '% now';
    $('mem-now').textContent = memPct.toFixed(0) + '% now';
    $('io-now').textContent = bytes(io) + '/s now';
    const cores = $('pc-cores');
    cores.replaceChildren(
      ...m.cpu_cores.map((c, i) => {
        const li = document.createElement('li');
        li.title = 'Thread ' + (i + 1) + ': ' + c.toFixed(0) + '%';
        const b = document.createElement('span');
        b.style.height = Math.max(2, c).toFixed(0) + '%';
        li.append(b);
        return li;
      }),
    );
    $('pc-drives').replaceChildren(
      ...m.drives.map((d) => {
        const li = document.createElement('li');
        li.dataset.level = d.level;
        const n = document.createElement('span');
        n.className = 'drives__n';
        n.textContent = d.mount + (d.harness ? '  (your workspace)' : '');
        const k = document.createElement('span');
        k.className = 'drives__k';
        k.textContent = [d.kind, d.file_system, d.removable ? 'removable' : ''].filter(Boolean).join(' · ');
        const usedShare = pct(d.total - d.free, d.total);
        const bar = stackBar([{ cls: 'o', share: usedShare, label: bytes(d.total - d.free) + ' used' }]);
        const t = document.createElement('span');
        t.className = 'drives__t';
        t.textContent =
          pct(d.free, d.total).toFixed(0) +
          '% free · ' +
          bytes(d.free) +
          ' of ' +
          bytes(d.total) +
          (d.level !== 'ok' ? ' · ' + LEVEL[d.level] : '');
        li.append(n, k, bar, t);
        return li;
      }),
    );
    $('pc-procs').replaceChildren(
      ...m.top.map((p) => {
        const tr = document.createElement('tr');
        const td = (t) => {
          const x = document.createElement('td');
          x.textContent = t;
          return x;
        };
        const last = document.createElement('td');
        if (p.harness) {
          const tg = document.createElement('span');
          tg.className = 'tag tag--h';
          tg.textContent = 'The harness';
          last.append(tg);
        }
        tr.append(td(p.name), td(p.cpu.toFixed(1) + '%'), td(bytes(p.memory)), last);
        return tr;
      }),
    );
    $('pc-facts').textContent = [m.os, m.host ? 'computer name ' + m.host : '', 'readings every 2 s']
      .filter(Boolean)
      .join(' · ');
  }
  // Draws This machine's timeline charts from kept readings.
  function drawPcCharts() {
    if ($('pc').hidden || !hist.length) return;
    timeline(
      $('cpu-chart'),
      hist.map((x) => ({ h: x.cpuH, o: x.cpuO })),
      100,
      (x) => (x.top ? '100%' : 'The harness ' + x.h.toFixed(1) + '%, rest ' + x.o.toFixed(1) + '%'),
    );
    timeline(
      $('mem-chart'),
      hist.map((x) => ({ h: x.memH, o: x.memO })),
      100,
      (x) => (x.top ? '100%' : 'The harness ' + x.h.toFixed(1) + '%, rest ' + x.o.toFixed(1) + '%'),
    );
    timeline(
      $('io-chart'),
      hist.map((x) => ({ h: x.ioH, o: x.ioO })),
      0,
      (x) => (x.top ? bytes(x.o) + '/s' : 'The harness ' + bytes(x.h) + '/s, rest ' + bytes(x.o) + '/s'),
    );
    for (const [id, h, o] of [
      ['cpu-chart', 'cpuH', 'cpuO'],
      ['mem-chart', 'memH', 'memO'],
      ['io-chart', 'ioH', 'ioO'],
    ])
      feed3d(
        id,
        hist.map((x) => ({
          parts: [
            { v: x[h], color: '#e8689f' },
            { v: x[o], color: '#9a86f5' },
          ],
        })),
      );
  }
  // Reads the machine's health and redraws This machine.
  async function readPc() {
    if (pcBusy || document.hidden || $('pc').hidden) return;
    pcBusy = true;
    try {
      drawPc(await invoke('machine_health'));
      $('pc-error').hidden = true;
    } catch (err) {
      $('pc-error').textContent = 'This machine could not be read: ' + String(err);
      $('pc-error').hidden = false;
    } finally {
      pcBusy = false;
    }
  }
  document.addEventListener('linetab', (e) => {
    clearInterval(pcTimer);
    pcTimer = null;
    if (e.detail === 'pc') {
      readPc();
      pcTimer = setInterval(readPc, 2000);
    }
  });
  new ResizeObserver(() => drawPcCharts()).observe($('cpu-chart'));

  // THE SCREEN LOCK. The app keeps the lock and checks every way in (lock.rs); this page only notices the quiet time,
  // asks the app to lock, and shows the dreamy screen. Fields that held a secret are cleared as soon as a step ends.
  let lockOn = false;
  let lockMin = 30;
  let lastInput = Date.now();
  let lsWay = 'secret';
  let lsClock = null;
  // Shows or hides the lock screen.
  function lsShow(on) {
    const ls = $('lockscreen');
    if (on === !ls.hidden) return;
    ls.hidden = !on;
    document.querySelector('.shell-root') && (document.querySelector('.shell-root').inert = on);
    ['.toolbar', '.frame', '.statusbar'].forEach((q) => {
      const n = document.querySelector(q);
      if (n) n.inert = on;
    });
    clearInterval(lsClock);
    if (on) {
      document.querySelectorAll('dialog[open]').forEach((d) => d.close());
      const tick = () => {
        $('ls-time').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      };
      tick();
      lsClock = setInterval(tick, 15000);
      $('ls-err').hidden = true;
      $('ls-value').value = '';
      $('ls-code').value = '';
      $('ls-value').focus();
    }
  }
  // Picks how the lock screen opens: PIN or passcode, code or vault.
  function lsSetWay(way) {
    lsWay = way;
    document
      .querySelectorAll('.lockscreen__ways [role="tab"]')
      .forEach((t) => t.setAttribute('aria-selected', String(t.dataset.way === way)));
    $('ls-label').textContent =
      way === 'secret' ? 'PIN or passcode' : way === 'code' ? '2FA Auth Code' : 'Vault passphrase';
    $('ls-value').inputMode = way === 'code' ? 'numeric' : 'text';
    $('ls-code-row').hidden = way !== 'vault';
    $('ls-code').required = way === 'vault';
    $('ls-value').value = '';
    $('ls-err').hidden = true;
    $('ls-value').focus();
  }
  // Draws the screen lock settings card from its state.
  function lkDraw(st) {
    lockOn = st.on;
    lockMin = st.idle_min;
    $('lk-min').textContent = String(st.idle_min);
    const p = $('lk-state');
    p.dataset.state = st.on ? 'ok' : 'busy';
    p.style.animation = 'none';
    p.textContent = st.on ? 'On, with a ' + (st.kind === 'pin' ? 'PIN' : 'passcode') : 'Off';
    $('lk-cur-row').hidden = !st.on;
    $('lk-off').hidden = !st.on;
    $('lk-now').hidden = !st.on;
    $('lk-save').textContent = st.on ? 'Change it' : 'Turn the lock on';
    $('sb-lock') && ($('sb-lock').textContent = st.on ? 'Lock: on' : 'Lock: off');
    lsShow(st.locked);
  }
  // Shows the code row only when a vault exists.
  async function lkCodeRow() {
    try {
      const v = await invoke('vault_status');
      $('lk-code-row').hidden = !v.exists;
    } catch (e) {
      $('lk-code-row').hidden = false;
    }
  }
  // Hooks up the screen lock settings, idle timer and lock screen.
  function wireLock() {
    ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
      document.addEventListener(
        ev,
        () => {
          lastInput = Date.now();
        },
        { passive: true, capture: true },
      ),
    );
    setInterval(async () => {
      if (!lockOn || !$('lockscreen').hidden) return;
      if (Date.now() - lastInput >= lockMin * 60000) {
        try {
          lkDraw(await invoke('lock_now'));
        } catch (e) {
          /* the next check tries again */
        }
      }
    }, 20000);
    document
      .querySelectorAll('.lockscreen__ways [role="tab"]')
      .forEach((t) => t.addEventListener('click', () => lsSetWay(t.dataset.way)));
    $('ls-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('ls-go').disabled = true;
      $('ls-err').hidden = true;
      try {
        lkDraw(await invoke('lock_open', { way: lsWay, value: $('ls-value').value, code: $('ls-code').value.trim() }));
        lastInput = Date.now();
        check();
      } catch (err) {
        $('ls-err').textContent = String(err);
        $('ls-err').hidden = false;
      } finally {
        $('ls-value').value = '';
        $('ls-code').value = '';
        $('ls-go').disabled = false;
        if (!$('lockscreen').hidden) $('ls-value').focus();
      }
    });
    const err = (m) => {
      $('lk-err').textContent = m ? String(m) : '';
      $('lk-err').hidden = !m;
    };
    const clear = () =>
      ['lk-new', 'lk-new2', 'lk-cur', 'lk-code'].forEach((id) => {
        $(id).value = '';
      });
    $('lk-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      err('');
      if ($('lk-new').value !== $('lk-new2').value) {
        err('The two do not match.');
        return;
      }
      const kind = document.querySelector('input[name="lk-kind"]:checked').value;
      try {
        lkDraw(
          await invoke('lock_set', {
            kind,
            secret: $('lk-new').value,
            current: $('lk-cur').value,
            code: $('lk-code').value.trim(),
          }),
        );
      } catch (x) {
        err(x);
      } finally {
        clear();
      }
    });
    $('lk-off').addEventListener('click', async () => {
      err('');
      try {
        lkDraw(await invoke('lock_off', { current: $('lk-cur').value, code: $('lk-code').value.trim() }));
      } catch (x) {
        err(x);
      } finally {
        clear();
      }
    });
    $('lk-now').addEventListener('click', async () => {
      try {
        lkDraw(await invoke('lock_now'));
      } catch (x) {
        err(x);
      }
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'settings') lkCodeRow();
    });
    invoke('lock_status')
      .then(lkDraw)
      .catch(() => {
        $('lk-state').textContent = 'Could not be read';
      });
  }

  // SAMANTHA'S SPEECH ENGINE (Settings). Install turns the part on, then the app
  // downloads the pinned files itself (nothing comes from the page) and reports each step as `speech-progress`.
  let spInfo = null;
  // Draws the speech engine card from its state.
  function spDraw(s, busy) {
    spInfo = s;
    const st = $('sp-state');
    $('sp-mb').textContent = String(s.download_mb);
    const installing = busy || s.installing;
    if (!s.offered) {
      st.dataset.state = 'bad';
      st.textContent = 'Not offered on this computer yet';
    } else if (installing) {
      st.dataset.state = 'busy';
      st.textContent = 'Installing';
    } else if (s.chosen && s.installed) {
      st.dataset.state = 'ok';
      st.textContent = 'On';
    } else if (s.installed) {
      st.dataset.state = 'busy';
      st.textContent = 'Installed, turned off';
    } else {
      st.dataset.state = 'busy';
      st.textContent = 'Off';
    }
    $('sp-install').hidden = !s.offered || installing || (s.chosen && s.installed);
    $('sp-install').textContent = s.installed ? 'Turn on' : 'Turn on and install';
    $('sp-try').hidden = !(s.chosen && s.installed) || installing;
    $('sp-remove').hidden = !(s.chosen || s.installed) || installing;
    $('sp-prog').hidden = !installing;
  }
  // RUST AND CARGO (Settings, card "Installer carries rustup, one tap"). One tap: the app checks
  // the bundled rustup-init's fingerprint and runs it with fixed arguments; rustup's own lines come as `rust-progress`.
  let rsBusy = false;
  // Draws the Rust card from rust_status.
  function rsDraw(r) {
    const st = $('rs-state');
    $('rs-ver').textContent = r.rustup;
    $('rs-host').textContent = r.offered
      ? r.msvc
        ? "Microsoft's C++ build tools are here, so Rust uses them."
        : "Without Microsoft's C++ build tools, Rust uses its GNU tools, which need no Visual Studio."
      : '';
    const busy = rsBusy || r.installing;
    if (r.installed) {
      st.dataset.state = 'ok';
      st.textContent = 'Installed: ' + r.installed;
    } else if (busy) {
      st.dataset.state = 'busy';
      st.textContent = 'Installing';
    } else if (!r.offered) {
      st.dataset.state = 'bad';
      st.textContent = 'The bundled installer is for Windows';
    } else if (!r.bundled) {
      st.dataset.state = 'bad';
      st.textContent = 'The installer is missing from this build';
    } else {
      st.dataset.state = 'busy';
      st.textContent = 'Not installed';
    }
    $('rs-install').hidden = !!r.installed || !r.offered || !r.bundled || busy;
    $('rs-prog').hidden = !busy;
  }
  // Reads Rust's state and draws its card.
  async function rsLoad() {
    try {
      rsDraw(await invoke('rust_status'));
    } catch (x) {
      $('rs-state').textContent = 'Could not be read';
    }
  }
  // Hooks up the Rust card and the setup screen's Rust button.
  function wireRust() {
    if (!$('rs-card')) return;
    if (listen)
      listen('rust-progress', (e) => {
        const p = e.payload || {};
        $('rs-prog').hidden = false;
        $('rs-step').textContent = p.error ? p.step + ': ' + p.error : p.step;
        if (p.done) {
          rsBusy = false;
          rsLoad();
        }
      });
    // Installs Rust and Cargo with the bundled rustup (used by Settings and Setup).
    async function install() {
      $('rs-err').hidden = true;
      try {
        if (!chosen.includes('rust')) chosen = await invoke('optional_set', { ids: chosen.concat(['rust']) });
        rsBusy = true;
        $('rs-prog').hidden = false;
        $('rs-install').hidden = true;
        $('rs-step').textContent = 'Starting';
        $('rs-state').dataset.state = 'busy';
        $('rs-state').textContent = 'Installing';
        const v = await invoke('rust_install');
        if (window.Bot)
          window.Bot.come(
            'cheer',
            'Rust and Cargo are in: ' + v + ". Your Rust Missions' agents can build and test now.",
            { kind: 'install', always: true },
          );
      } catch (x) {
        $('rs-err').textContent = String(x);
        $('rs-err').hidden = false;
      }
      rsBusy = false;
      rsLoad();
    }
    $('rs-install').addEventListener('click', install);
    const s = $('setup-rust');
    if (s)
      s.addEventListener('click', () => {
        go('settings', true);
        $('rs-card').scrollIntoView({ block: 'center' });
        install();
      });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'settings') rsLoad();
    });
    rsLoad();
  }
  // THE PC RUNNER: its state, and Set up, Start and Stop (runner.rs).
  async function rnLoad() {
    try {
      const i = await invoke('runner_status');
      const st = !i.offered
        ? ['off', 'Windows only for now']
        : !i.kit
          ? ['off', 'Comes with the next kit update']
          : !i.wsl
            ? ['bad', 'WSL needed']
            : !i.distro
              ? ['off', 'Not set up']
              : i.running
                ? ['ok', 'Taking jobs']
                : ['off', 'Set up, stopped'];
      $('rn-state').dataset.state = st[0];
      $('rn-state').textContent = st[1];
      $('rn-repo').textContent = (i.repo ? 'For ' + i.repo + '. ' : '') + (i.note || '');
      $('rn-setup').hidden = !i.offered || !i.kit || !i.wsl;
      $('rn-setup').textContent = i.distro ? 'Set it up again' : 'Set up the runner';
      $('rn-start').hidden = !i.distro || i.running;
      $('rn-stop').hidden = !i.running;
    } catch (x) {
      $('rn-state').textContent = 'Could not be read';
    }
  }
  // START WITH WINDOWS (lib.rs autostart_get / autostart_set): the switch shows the real setting.
  async function asLoad() {
    try {
      const a = await invoke('autostart_get');
      $('as-on').checked = !!a.on;
      $('as-msg').textContent = a.on ? (a.runner ? 'On. The PC runner starts again with it.' : 'On.') : 'Off.';
    } catch (x) {
      $('as-msg').textContent = String(x);
    }
  }
  // Hooks up the Start with Windows switch.
  function wireAutostart() {
    if (!$('as-card')) return;
    $('as-on').addEventListener('change', async () => {
      const on = $('as-on').checked;
      try {
        await invoke('autostart_set', { on });
      } catch (x) {
        $('as-on').checked = !on;
        $('as-msg').textContent = String(x);
        return;
      }
      asLoad();
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'settings') asLoad();
    });
    asLoad();
  }
  // MOVE TO A NEW PC (lib.rs move_export / move_import / move_staged / move_missions_in): passphrases are cleared from
  // the fields as soon as they are sent; Bring the Missions in shows while moved Missions wait.
  async function mvLoad() {
    try {
      const ids = await invoke('move_staged');
      $('mv-missions').hidden = !ids.length;
      if (ids.length) $('mv-missions').textContent = 'Bring the Missions in (' + ids.length + ')';
    } catch (x) {
      /* nothing waiting */
    }
  }
  // Hooks up the Move to a new PC card.
  function wireMove() {
    if (!$('mv-card')) return;
    const msg = $('mv-msg');
    $('mv-out').addEventListener('click', async () => {
      const pass = $('mv-pass').value,
        again = $('mv-again').value,
        code = $('mv-code').value;
      $('mv-pass').value = '';
      $('mv-again').value = '';
      $('mv-code').value = '';
      msg.textContent = 'Backing up every Mission and sealing the move file. This can take a few minutes.';
      try {
        const r = await invoke('move_export', { pass, again, code });
        msg.textContent = r
          ? 'Saved ' +
            r[0] +
            ' (' +
            Math.round(r[1] / 1048576) +
            ' MB, ' +
            r[2] +
            ' Missions). Keep the move passphrase somewhere other than the file.'
          : 'Not saved: the save window was closed.';
        if (r && window.Bot)
          window.Bot.come('thumb', 'Move file made. Open it on the new PC right after installing.', {
            kind: 'move',
            always: true,
          });
      } catch (x) {
        msg.textContent = String(x);
      }
    });
    $('mv-in').addEventListener('click', async () => {
      const pass = $('mv-in-pass').value;
      $('mv-in-pass').value = '';
      msg.textContent = 'Opening the move file.';
      try {
        const ids = await invoke('move_import', { pass });
        msg.textContent = ids
          ? 'Moved in: your vault and settings. Next: open the key vault with your usual passphrase and 2FA Auth Code, pick the workspace, then press Bring the Missions in (' +
            ids.length +
            ' waiting).'
          : 'Nothing opened.';
        mvLoad();
      } catch (x) {
        msg.textContent = String(x);
      }
    });
    $('mv-missions').addEventListener('click', async () => {
      msg.textContent = 'Bringing each Mission in and checking every file.';
      try {
        const r = await invoke('move_missions_in');
        msg.textContent = r.map((x) => x[0] + ': ' + x[1]).join('. ') + '.';
        mvLoad();
      } catch (x) {
        msg.textContent = String(x);
      }
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'settings') mvLoad();
    });
    mvLoad();
  }
  // Hooks up the PC runner card.
  function wireRunner() {
    if (!$('rn-card')) return;
    if (listen)
      listen('runner-progress', (e) => {
        $('rn-prog').hidden = false;
        $('rn-step').textContent = String(e.payload || '');
      });
    const err = (x) => {
      $('rn-err').textContent = x ? String(x) : '';
      $('rn-err').hidden = !x;
    };
    // THE SETUP KEY, BEFORE AND AFTER: Set up first shows how to make a short-lived key with
    // Administration and Variables; once the runner is set up, a popup asks the owner to put the everyday key back and
    // delete the setup key, and needs a tick to close as done. Until then it stays a to do on the card (localStorage
    // ds.runner.clean, the repository and when) and pops up once each time the app starts.
    const CLEAN = 'ds.runner.clean';
    const cleanDue = () => {
      try {
        return JSON.parse(localStorage.getItem(CLEAN) || 'null');
      } catch (e) {
        return null;
      }
    };
    // Shows or hides the card's to-do line for removing the setup permissions.
    const cleanTodo = () => {
      const due = cleanDue();
      $('rn-todo').hidden = !due;
      if (due)
        $('rn-todo-t').textContent =
          'take the runner setup permissions (Administration, Variables) away again' +
          (due.repo ? ' for ' + due.repo : '') +
          ': put your everyday key back and delete the setup key on GitHub.';
    };
    // Opens the after-setup popup with its tick cleared.
    const cleanOpen = () => {
      $('rn-clean-ok').checked = false;
      $('rn-clean-done').disabled = true;
      $('rn-clean').showModal();
    };
    $('rn-clean-ok').addEventListener('change', () => {
      $('rn-clean-done').disabled = !$('rn-clean-ok').checked;
    });
    $('rn-clean-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!$('rn-clean-ok').checked) return;
      try {
        localStorage.removeItem(CLEAN);
      } catch (x) {
        /* nothing kept */
      }
      $('rn-clean').close();
      cleanTodo();
      if (window.Bot)
        window.Bot.come('thumb', 'Setup permissions taken away. Your everyday key is back.', { always: true });
    });
    $('rn-clean-later').addEventListener('click', () => {
      $('rn-clean').close();
      cleanTodo();
    });
    $('rn-clean-gh').addEventListener('click', () =>
      invoke('setup_fix_open', { which: 'github-tokens' }).catch((x) => err(x)),
    );
    $('rn-todo-open').addEventListener('click', cleanOpen);
    $('rn-prep-gh').addEventListener('click', () =>
      invoke('setup_fix_open', { which: 'github-tokens' }).catch((x) => err(x)),
    );
    $('rn-prep-close').addEventListener('click', () => $('rn-prep').close());
    $('rn-prep-go').addEventListener('click', () => {
      const c = $('rn-prep-code').value.trim();
      $('rn-prep-code').value = '';
      if (!/^[0-9]{6}$/.test(c)) {
        $('rn-prep-err').textContent = 'Type a fresh 6-digit 2FA Auth Code first.';
        $('rn-prep-err').hidden = false;
        $('rn-prep-code').focus();
        return;
      }
      $('rn-prep-err').hidden = true;
      $('rn-prep').close();
      runSetup(c);
    });
    cleanTodo();
    if (cleanDue())
      setTimeout(() => {
        if (!document.querySelector('dialog[open]')) cleanOpen();
      }, 4000);
    $('rn-setup').addEventListener('click', () => {
      err('');
      $('rn-prep-err').hidden = true;
      $('rn-prep').showModal();
      $('rn-prep-code').focus();
    });
    // Runs the runner setup with the typed code; on success the setup permissions become a to do and the popup opens.
    async function runSetup(code) {
      err('');
      const b = $('rn-setup');
      b.disabled = true;
      $('rn-prog').hidden = false;
      $('rn-bar').hidden = false;
      $('rn-step').textContent = 'Starting';
      try {
        const m = await invoke('runner_setup', { code });
        $('rn-step').textContent = m;
        try {
          localStorage.setItem(
            CLEAN,
            JSON.stringify({ repo: ($('rn-repo').textContent.match(/For ([^ ]+?)\./) || [])[1] || '', at: Date.now() }),
          );
        } catch (x) {
          /* shown this time only */
        }
        cleanTodo();
        cleanOpen();
        if (window.Bot)
          window.Bot.come(
            'cheer',
            "Your PC is the gate's runner now. One more step: take the setup permissions away.",
            { kind: 'install', always: true },
          );
      } catch (x) {
        err(x);
      } finally {
        b.disabled = false;
        $('rn-bar').hidden = true;
        rnLoad();
      }
    }
    $('rn-start').addEventListener('click', async () => {
      err('');
      try {
        await invoke('runner_start');
      } catch (x) {
        err(x);
      }
      rnLoad();
    });
    $('rn-stop').addEventListener('click', async () => {
      err('');
      try {
        await invoke('runner_stop');
      } catch (x) {
        err(x);
      }
      rnLoad();
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'settings') rnLoad();
    });
    rnLoad();
  }
  // Shows or clears the speech card's error line.
  function spErr(x) {
    $('sp-err').textContent = x ? String(x) : '';
    $('sp-err').hidden = !x;
  }
  // Reads the speech engine's state and draws its card.
  async function spLoad() {
    try {
      spDraw(await invoke('speech_status'));
    } catch (x) {
      $('sp-state').textContent = 'Could not be read';
    }
  }
  // Hooks up the speech engine buttons.
  function wireSpeech() {
    if (!$('sp-card')) return;
    if (listen)
      listen('speech-progress', (e) => {
        const p = e.payload;
        $('sp-prog').hidden = false;
        $('sp-step').textContent = p.error ? p.step + ': ' + p.error : p.step;
        if (p.pct == null) $('sp-bar').removeAttribute('value');
        else $('sp-bar').value = p.pct;
        if (p.done) spLoad();
      });
    $('sp-install').addEventListener('click', async () => {
      spErr('');
      try {
        if (!chosen.includes('speech')) chosen = await invoke('optional_set', { ids: chosen.concat(['speech']) });
        if (spInfo && spInfo.installed) {
          spLoad();
          return;
        }
        spDraw(Object.assign({}, spInfo || {}, { chosen: true }), true);
        $('sp-step').textContent = 'Starting the download';
        $('sp-bar').value = 0;
        await invoke('speech_install');
      } catch (x) {
        spErr(x);
      }
      spLoad();
    });
    $('sp-remove').addEventListener('click', async () => {
      spErr('');
      try {
        chosen = await invoke('optional_set', { ids: chosen.filter((c) => c !== 'speech') });
        await invoke('speech_remove');
      } catch (x) {
        spErr(x);
      }
      spLoad();
    });
    $('sp-try').addEventListener('click', async () => {
      spErr('');
      $('sp-try').disabled = true;
      try {
        const b = await invoke('speech_say', {
          text: 'Hi, I am Samantha. This is my voice, made right here on your computer, with no network at all.',
        });
        const ctx = new AudioContext();
        const buf = await ctx.decodeAudioData(b instanceof ArrayBuffer ? b : new Uint8Array(b).buffer);
        const SA = window.SamAvatar;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(SA ? SA.input(ctx) : ctx.destination);
        src.onended = () => {
          $('sp-try').disabled = false;
          if (SA) SA.stop();
          ctx.close();
        };
        if (SA) SA.start();
        src.start();
      } catch (x) {
        spErr(x);
        $('sp-try').disabled = false;
      }
    });
    spLoad();
  }

  // THE ADMIN (Studio 2, step 1): the kit's own Admin for the workspace's project, in a window of its own.
  function admDraw(st) {
    const p = $('adm-state');
    p.style.animation = 'none';
    if (st.running) {
      p.dataset.state = 'ok';
      p.textContent = 'Running';
    } else if (st.ready) {
      p.dataset.state = 'busy';
      p.textContent = 'Ready to open' + (st.kit ? ', kit ' + st.kit : '');
    } else {
      p.dataset.state = 'bad';
      p.textContent = 'Cannot open yet';
    }
    $('adm-err').textContent = st.reason || '';
    $('adm-err').hidden = !st.reason;
    $('adm-open').disabled = !st.ready;
    $('adm-open').textContent = st.running ? 'Show the Admin' : 'Open the Admin';
    $('adm-stop').hidden = !st.running;
    $('adm-code-box').hidden = !st.setup_code;
    $('adm-code').textContent = st.setup_code || '';
  }
  // Reads the Admin Console's state and draws its card.
  async function admRead() {
    try {
      admDraw(await invoke('admin_status'));
    } catch (err) {
      admDraw({ running: false, ready: false, reason: String(err) });
    }
  }
  // Hooks up the Admin Console buttons.
  function wireAdmin() {
    $('adm-open').addEventListener('click', async () => {
      $('adm-open').disabled = true;
      const p = $('adm-state');
      p.dataset.state = 'busy';
      p.textContent = 'Starting';
      try {
        await invoke('admin_open');
      } catch (err) {
        $('adm-err').textContent = String(err);
        $('adm-err').hidden = false;
      }
      admRead();
      setTimeout(admRead, 1500);
    });
    $('adm-stop').addEventListener('click', async () => {
      try {
        admDraw(await invoke('admin_stop'));
      } catch (err) {
        $('adm-err').textContent = String(err);
        $('adm-err').hidden = false;
      }
      admRead();
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'admin') admRead();
    });
  }

  // DEVICE REVIEW (Studio 2 step 3): the project's last device size walk, read through the kit. Pictures by number.
  const DV_PAGE = 12;
  let dv = null,
    dvAt = 0;
  // Device names say portrait and landscape. The kit's report says upright and sideways; only the words shown change here.
  const orient = (t) =>
    String(t || '')
      .replace(/\bheld sideways\b/g, 'landscape')
      .replace(/\bsideways\b/g, 'landscape')
      .replace(/\bupright\b/g, 'portrait');
  // The device review rows that pass the group, screen and only-problems filters.
  function dvRows() {
    const g = $('dv-group').value,
      s = $('dv-screen').value,
      only = $('dv-only').checked;
    return dv.rows.filter((r) => (!g || r.group === g) && (!s || r.screen === s) && (!only || r.p1 + r.p2 + r.p3 > 0));
  }
  // Loads one device picture into its frame on demand.
  async function dvPicture(kind, i, alt, into) {
    try {
      const b = await invoke('devices_shot', { kind, i });
      if (!b) return;
      const img = document.createElement('img');
      img.className = 'dv-shot';
      img.alt = alt;
      img.src = 'data:image/png;base64,' + b;
      img.addEventListener('click', () => img.classList.toggle('big'));
      into.prepend(img);
    } catch (err) {
      /* the card keeps its words */
    }
  }
  // Draws the device review table and pager.
  function dvDraw() {
    const rows = dvRows();
    const pages = Math.max(1, Math.ceil(rows.length / DV_PAGE));
    dvAt = Math.min(dvAt, pages - 1);
    const grid = $('dv-grid');
    grid.replaceChildren();
    if (!rows.length) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent = 'Nothing matches.';
      grid.appendChild(p);
    }
    rows.slice(dvAt * DV_PAGE, dvAt * DV_PAGE + DV_PAGE).forEach((r) => {
      const c = document.createElement('article');
      c.className = 'dv-card' + (r.p1 ? ' bad' : '');
      const body = document.createElement('div');
      const h = document.createElement('h4');
      h.textContent = orient(r.deviceName || r.device);
      body.appendChild(h);
      const m = document.createElement('p');
      m.className = 'hint';
      m.textContent = orient(r.group) + ', ' + r.w + ' x ' + r.h + ', ' + r.screen;
      body.appendChild(m);
      const pill = document.createElement('p');
      pill.className = 'pill';
      pill.dataset.state = r.p1 ? 'bad' : r.p2 ? 'warn' : 'ok';
      pill.textContent =
        r.p1 + r.p2 + r.p3 ? r.p1 + ' blocking, ' + r.p2 + ' to fix, ' + r.p3 + ' small' : 'Nothing found';
      body.appendChild(pill);
      if (r.findings.length) {
        const ul = document.createElement('ul');
        ul.className = 'hint plain';
        r.findings.forEach((f) => {
          const li = document.createElement('li');
          li.textContent = f.severity + ' ' + f.rule + ': ' + f.what;
          ul.appendChild(li);
        });
        body.appendChild(ul);
      }
      c.appendChild(body);
      grid.appendChild(c);
      if (r.shot) dvPicture('walk', r.i, orient(r.deviceName || r.device) + ', ' + r.screen, c);
    });
    $('dv-page').textContent = 'Page ' + (dvAt + 1) + ' of ' + pages;
    $('dv-prev').disabled = dvAt === 0;
    $('dv-next').disabled = dvAt >= pages - 1;
  }
  // Reads the project's device review and draws it.
  async function dvRead() {
    $('dv-err').hidden = true;
    try {
      dv = await invoke('devices_view');
    } catch (err) {
      $('dv-err').textContent = String(err);
      $('dv-err').hidden = false;
      return;
    }
    const any = dv.found || dv.vr.length;
    $('dv-empty').hidden = !!any;
    $('dv-list').hidden = !any;
    if (!any) return;
    $('dv-from').textContent = dv.found
      ? (dv.name ? dv.name + ', ' : '') +
        (dv.build ? 'build ' + dv.build + ', ' : '') +
        'checked ' +
        new Date(dv.finished || dv.started).toLocaleString()
      : 'No size walk yet: only the headset pictures.';
    const k = $('dv-kpis');
    k.replaceChildren();
    if (dv.found)
      [
        ['Pictures', dv.rows.length],
        ['Blocking', dv.counts.p1],
        ['To fix', dv.counts.p2],
        ['Small', dv.counts.p3],
      ].forEach(([a, b]) => {
        const li = document.createElement('li');
        const x = document.createElement('span');
        x.className = 'kpi__v';
        x.textContent = String(b);
        const y = document.createElement('span');
        y.className = 'kpi__l';
        y.textContent = a;
        li.append(x, y);
        k.appendChild(li);
      });
    for (const [id, key, all] of [
      ['dv-group', 'group', 'Every device'],
      ['dv-screen', 'screen', 'Every screen'],
    ]) {
      const sel = $(id);
      const was = sel.value;
      sel.replaceChildren(new Option(all, ''));
      [...new Set(dv.rows.map((r) => r[key]))].forEach((v) =>
        sel.appendChild(new Option(key === 'group' ? orient(v) : v, v)),
      );
      sel.value = was;
    }
    dvAt = 0;
    dvDraw();
    const vr = $('dv-vr');
    vr.replaceChildren();
    $('dv-vr-h').hidden = !dv.vr.length && !dv.vrOn;
    if (!dv.vr.length && dv.vrOn) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent =
        'VR is on in this project: its headset checks keep pictures here when run with --shots vr-report.';
      vr.appendChild(p);
    }
    dv.vr.forEach((v) => {
      const c = document.createElement('article');
      c.className = 'dv-card';
      const h = document.createElement('h4');
      h.textContent = v.name;
      c.appendChild(h);
      vr.appendChild(c);
      dvPicture('vr', v.i, v.name, c);
    });
  }
  // Hooks up the device review filters and pager.
  function wireDevices() {
    ['dv-group', 'dv-screen', 'dv-only'].forEach((id) =>
      $(id).addEventListener('change', () => {
        dvAt = 0;
        dvDraw();
      }),
    );
    $('dv-prev').addEventListener('click', () => {
      dvAt = Math.max(0, dvAt - 1);
      dvDraw();
    });
    $('dv-next').addEventListener('click', () => {
      dvAt += 1;
      dvDraw();
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'devices') dvRead();
    });
  }

  // THE PLAY TESTER (Studio 2 step 4): the kit's play tester's runs, read through the kit; a playing run is read every
  // 2 s. Numbers over time as 3D walls (chart3d.js) or flat small charts, one per number. Pictures by number.
  const PT_PAGE = 12;
  // the categorical palette, dark steps, in fixed order (validated against this surface: every check passes)
  const PT_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
  let pt = null,
    ptAt = 0,
    ptOpen = null,
    ptTimer = 0,
    ptChart = null,
    ptFlat = store.get('pt.flat') ? store.get('pt.flat') === '1' : store.get('set.3d') === '0';
  const ptWhen = (iso) => (iso ? new Date(iso).toLocaleString() : '');
  // The play test runs that pass the game and verdict filters.
  function ptRows() {
    const g = $('pt-game').value,
      v = $('pt-verdict').value;
    return pt.runs.filter((r) => (!g || r.game === g) && (!v || r.verdict === v));
  }
  // Draws one page of the play test runs list.
  function ptList() {
    const rows = ptRows(),
      pages = Math.max(1, Math.ceil(rows.length / PT_PAGE));
    ptAt = Math.min(ptAt, pages - 1);
    const body = $('pt-rows');
    body.replaceChildren();
    rows.slice(ptAt * PT_PAGE, ptAt * PT_PAGE + PT_PAGE).forEach((r) => {
      const tr = document.createElement('tr');
      tr.className = 'pick' + (ptOpen && ptOpen.runId === r.runId ? ' on' : '');
      tr.tabIndex = 0;
      const res = document.createElement('td');
      if (r.state === 'playing') {
        const d = document.createElement('span');
        d.className = 'live-dot';
        res.append(d, 'playing');
      } else res.textContent = r.verdict;
      [ptWhen(r.started), r.game, r.deviceName || r.device, r.kind].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = String(v);
        tr.appendChild(td);
      });
      tr.appendChild(res);
      [r.screens, r.moves, (r.counts && r.counts.problem) || 0].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = String(v);
        tr.appendChild(td);
      });
      tr.addEventListener('click', () => ptShow(r.game, r.runId));
      tr.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') ptShow(r.game, r.runId);
      });
      body.appendChild(tr);
    });
    if (!rows.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.className = 'hint';
      td.textContent = 'Nothing matches.';
      tr.appendChild(td);
      body.appendChild(tr);
    }
    $('pt-page').textContent = 'Page ' + (ptAt + 1) + ' of ' + pages;
    $('pt-prev').disabled = ptAt === 0;
    $('pt-next').disabled = ptAt >= pages - 1;
  }
  // the numbers as series: the run's own counts first, then the project's, at most 8 (one hue each, never cycled)
  function ptSeries(r) {
    const own = [
      ['Screens found', 'screens'],
      ['Moves made', 'moves'],
      ['Moves that changed something', 'worked'],
    ].map(([name, k]) => ({ name, points: r.series.map((p) => ({ t: p.t, v: p.own[k] })) }));
    const mine = r.metrics.map((m) => ({
      name: m,
      points: r.series.filter((p) => m in p.m).map((p) => ({ t: p.t, v: p.m[m] })),
    }));
    return own
      .concat(mine)
      .slice(0, PT_COLORS.length)
      .map((x, i) => Object.assign(x, { color: PT_COLORS[i] }));
  }
  // Draws a small sparkline of one stat for a run.
  function ptSmall(sr) {
    const NS = 'http://www.w3.org/2000/svg';
    const el = (tag, at) => {
      const e = document.createElementNS(NS, tag);
      Object.entries(at).forEach(([k, v]) => e.setAttribute(k, String(v)));
      return e;
    };
    const fig = document.createElement('figure');
    fig.className = 'pt-chart';
    const pts = sr.points,
      last = pts.length ? pts[pts.length - 1].v : 0;
    const cap = document.createElement('figcaption');
    cap.textContent = sr.name + ': ' + last;
    fig.appendChild(cap);
    const Wd = 300,
      Ht = 120,
      L = 36,
      B = 18,
      T = 8,
      R = 10;
    const svg = el('svg', {
      viewBox: `0 0 ${Wd} ${Ht}`,
      role: 'img',
      'aria-label': sr.name + ' over the run, last ' + last,
    });
    const t1 = pts.length ? Math.max(1, pts[pts.length - 1].t) : 1;
    let lo = Math.min(0, ...pts.map((p) => p.v)),
      hi = Math.max(1, ...pts.map((p) => p.v));
    if (hi === lo) hi = lo + 1;
    const x = (t) => L + ((Wd - L - R) * t) / t1,
      y = (v) => T + (Ht - T - B) * (1 - (v - lo) / (hi - lo));
    [lo, hi].forEach((v) => {
      svg.appendChild(el('line', { x1: L, x2: Wd - R, y1: y(v), y2: y(v), class: 'grid' }));
      const tx = el('text', { x: L - 4, y: y(v) + 4, 'text-anchor': 'end', class: 'axis' });
      tx.textContent = String(Math.round(v * 100) / 100);
      svg.appendChild(tx);
    });
    const tx = el('text', { x: Wd - R, y: Ht - 4, 'text-anchor': 'end', class: 'axis' });
    tx.textContent = Math.round(t1) + ' s';
    svg.appendChild(tx);
    if (pts.length > 1)
      svg.appendChild(
        el('polyline', {
          points: pts.map((p) => x(p.t).toFixed(1) + ',' + y(p.v).toFixed(1)).join(' '),
          class: 'line',
          stroke: sr.color,
        }),
      );
    if (pts.length)
      svg.appendChild(el('circle', { cx: x(pts[pts.length - 1].t), cy: y(last), r: 4, class: 'dot', fill: sr.color }));
    fig.appendChild(svg);
    return fig;
  }
  // Draws a run's charts, flat and in 3D.
  async function ptCharts(r) {
    const sr = ptSeries(r);
    $('pt-3d').setAttribute('aria-pressed', String(!ptFlat));
    $('pt-flat').setAttribute('aria-pressed', String(ptFlat));
    $('pt-3d-box').hidden = ptFlat;
    $('pt-flat-box').hidden = !ptFlat;
    const flat = $('pt-flat-box');
    flat.replaceChildren();
    sr.forEach((x) => flat.appendChild(ptSmall(x)));
    const lg = $('pt-legend');
    lg.replaceChildren();
    sr.forEach((x) => {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'sw';
      sw.style.background = x.color;
      const last = x.points.length ? x.points[x.points.length - 1].v : 0;
      li.append(sw, x.name + ': ' + last);
      lg.appendChild(li);
    });
    if (ptFlat) return;
    try {
      if (!ptChart) {
        const m = await import('./chart3d.js');
        ptChart = await m.walls($('pt-canvas'), {
          series: sr,
          reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        });
      } else ptChart.update(sr);
    } catch (err) {
      ptFlat = true;
      $('pt-3d').disabled = true;
      $('pt-3d').title = '3D needs WebGL, which this computer did not give: ' + String((err && err.message) || err);
      $('pt-3d-box').hidden = true;
      $('pt-flat-box').hidden = false;
    }
  }
  // Draws one play test run's numbers and verdict.
  function ptDraw(r) {
    $('pt-run').hidden = false;
    const t = $('pt-title');
    t.replaceChildren();
    if (r.state === 'playing') {
      const d = document.createElement('span');
      d.className = 'live-dot';
      t.appendChild(d);
    }
    t.append(
      r.game + ' on ' + (r.deviceName || r.device) + (r.state === 'playing' ? ', playing now' : ': ' + r.verdict),
    );
    $('pt-sub').textContent =
      (r.kind ? r.kind + ' run' : '') +
      (r.side ? ' as ' + r.side : '') +
      ', started ' +
      ptWhen(r.started) +
      (r.note ? '. ' + r.note : '');
    const k = $('pt-kpis');
    k.replaceChildren();
    const c = r.counts || {};
    [
      ['Seconds', Math.round(r.seconds)],
      ['Screens', r.screens],
      ['Moves', r.moves],
      ['Changed something', r.worked],
      ['Problems', c.problem || 0],
      ['Leads', (c.layout || 0) + (c.covered || 0) + (c.dead || 0)],
    ].forEach(([a, b]) => {
      const li = document.createElement('li');
      const v = document.createElement('span');
      v.className = 'kpi__v';
      v.textContent = String(b);
      const l = document.createElement('span');
      l.className = 'kpi__l';
      l.textContent = a;
      li.append(v, l);
      k.appendChild(li);
    });
    ptCharts(r);
    const f = $('pt-finds');
    f.replaceChildren();
    $('pt-find-h').hidden = r.state === 'playing';
    r.findings.forEach((x) => {
      const li = document.createElement('li');
      li.textContent =
        x.kind + ': ' + x.what + (x.where ? ' (on ' + x.where + ')' : '') + (x.detail ? ': ' + x.detail : '');
      f.appendChild(li);
    });
    if (!r.findings.length && r.state !== 'playing') {
      const li = document.createElement('li');
      li.textContent = 'Nothing went wrong that the play tester can see.';
      f.appendChild(li);
    }
    const mv = $('pt-moves');
    mv.replaceChildren();
    r.moveList.forEach((x) => {
      const tr = document.createElement('tr');
      [x.name.replace(/_/g, ' '), x.tried, x.worked, x.failed, x.ms].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = String(v);
        tr.appendChild(td);
      });
      mv.appendChild(tr);
    });
  }
  // Loads a run's pictures into the gallery.
  async function ptPictures(r) {
    const box = $('pt-shots');
    box.replaceChildren();
    $('pt-shots-h').hidden = !r.shots;
    for (let i = 0; i < r.shots; i++) {
      const card = document.createElement('article');
      card.className = 'dv-card';
      box.appendChild(card);
      try {
        const b = await invoke('playtest_shot', { game: r.game, run: r.runId, i });
        if (!b) continue;
        const img = document.createElement('img');
        img.className = 'dv-shot';
        img.alt = 'Screen ' + (i + 1);
        img.src = 'data:image/jpeg;base64,' + b;
        img.addEventListener('click', () => img.classList.toggle('big'));
        card.appendChild(img);
      } catch (err) {
        /* the card stays empty */
      }
    }
  }
  // Shows one game run in the detail panel.
  async function ptShow(game, runId, quiet) {
    clearTimeout(ptTimer);
    let r = null;
    try {
      r = await invoke('playtest_run', { game, run: runId });
    } catch (err) {
      $('pt-err').textContent = String(err);
      $('pt-err').hidden = false;
      return;
    }
    if (!r) return;
    const changed = !ptOpen || ptOpen.runId !== r.runId || ptOpen.state !== r.state;
    ptOpen = r;
    ptDraw(r);
    ptList();
    if (changed || !quiet) ptPictures(r);
    if (r.state === 'playing' && current === 'play') ptTimer = setTimeout(() => ptRead(true), 2000);
  }
  // Reads the play tester's runs and draws them.
  async function ptRead(quiet) {
    $('pt-err').hidden = true;
    try {
      pt = await invoke('playtest_view');
    } catch (err) {
      $('pt-err').textContent = String(err);
      $('pt-err').hidden = false;
      return;
    }
    $('pt-empty').hidden = pt.found;
    $('pt-list').hidden = !pt.found;
    if (!pt.found) {
      $('pt-run').hidden = true;
      if (current === 'play') ptTimer = setTimeout(() => ptRead(true), 5000);
      return;
    }
    for (const [id, key, all] of [
      ['pt-game', 'game', 'Every game'],
      ['pt-verdict', 'verdict', 'Every result'],
    ]) {
      const sel = $(id);
      const was = sel.value;
      sel.replaceChildren(new Option(all, ''));
      [...new Set(pt.runs.map((r) => r[key]))].forEach((v) => sel.appendChild(new Option(v, v)));
      sel.value = was;
    }
    ptList();
    setTimeout(
      () =>
        botSum(
          'play',
          'scan',
          pt.runs.length +
            (pt.runs.length === 1 ? ' play test' : ' play tests') +
            ' on record. Pick one to see how it went.',
        ),
      1200,
    );
    const pick = ptOpen && quiet ? ptOpen : pt.latest || pt.runs[0];
    if (pick) ptShow(pick.game, pick.runId, quiet);
  }
  // Hooks up the play tester's filters and buttons.
  function wirePlay() {
    ['pt-game', 'pt-verdict'].forEach((id) =>
      $(id).addEventListener('change', () => {
        ptAt = 0;
        ptList();
      }),
    );
    $('pt-prev').addEventListener('click', () => {
      ptAt = Math.max(0, ptAt - 1);
      ptList();
    });
    $('pt-next').addEventListener('click', () => {
      ptAt += 1;
      ptList();
    });
    $('pt-3d').addEventListener('click', () => {
      ptFlat = false;
      store.set('pt.flat', '0');
      if (ptOpen) ptCharts(ptOpen);
    });
    $('pt-flat').addEventListener('click', () => {
      ptFlat = true;
      store.set('pt.flat', '1');
      if (ptOpen) ptCharts(ptOpen);
    });
    document.addEventListener('linetab', (e) => {
      clearTimeout(ptTimer);
      if (e.detail === 'play') ptRead(false);
    });
  }

  // THE LOGIC MAP (Studio 2 step 5): the project's precheck run as suites, coloured and named by state, linked by how
  // they tie together (the kit's admin/logicmap.mjs through the app). Read every 2 s while a run is going. A 3D cloud
  // (space.js, a solar system) or a flat map, the same fixed layout start each time so a node stays put. Every state has its name
  // beside its colour (legend, table, details).
  const LM_STATE = {
    running: ['#338ced', 'Running'],
    waiting: ['#8a8fa3', 'Waiting'],
    pass: ['#0aac23', 'Passed'],
    fail: ['#e24d4d', 'Failed'],
    kept: ['#00a888', 'Kept (unchanged)'],
    skip: ['#d28e05', 'Skipped'],
    idle: ['#5a5480', 'Not in this run'],
  };
  const LM_PAGE = 15;
  let lm = null,
    lmAt = 0,
    lmPick = null,
    lmTimer = 0,
    lmMap = null,
    lmPos = {},
    lmFlat = store.get('lm.flat') ? store.get('lm.flat') === '1' : store.get('set.3d') === '0';
  const lmSt = (n) => LM_STATE[n.state] || LM_STATE.idle;
  // The logic map nodes and links left after the state filter.
  function lmShown() {
    const only = $('lm-only').value;
    let nodes = lm.nodes;
    const links = lm.links.filter((l) => l.kind === 'feeds' || $('lm-shares').checked);
    if (only === 'run') nodes = nodes.filter((n) => n.inRun);
    if (only === 'fail') {
      const keep = new Set(nodes.filter((n) => n.state === 'fail').map((n) => n.id)),
        near = new Set(keep);
      links.forEach((l) => {
        if (keep.has(l.from) || keep.has(l.to)) {
          near.add(l.from);
          near.add(l.to);
        }
      });
      nodes = nodes.filter((n) => near.has(n.id));
    }
    const have = new Set(nodes.map((n) => n.id));
    return { nodes, links: links.filter((l) => have.has(l.from) && have.has(l.to)) };
  }
  // Places the logic map's nodes in layers by how they link.
  function lmLayout(nodes, links, W, H) {
    const ids = nodes.map((n) => n.id).sort(),
      p = {};
    ids.forEach((id, i) => {
      if (lmPos[id]) {
        p[id] = { ...lmPos[id] };
        return;
      }
      const a = i * 2.39996,
        r = 28 * Math.sqrt(i + 1);
      p[id] = { x: W / 2 + r * Math.cos(a), y: H / 2 + r * Math.sin(a) };
    });
    const steps = Object.keys(lmPos).length ? 60 : 260;
    for (let k = 0; k < steps; k++) {
      const f = {};
      ids.forEach((id) => {
        f[id] = { x: 0, y: 0 };
      });
      for (let i = 0; i < ids.length; i++)
        for (let j = i + 1; j < ids.length; j++) {
          const A = p[ids[i]],
            B = p[ids[j]],
            dx = A.x - B.x,
            dy = A.y - B.y,
            d2 = dx * dx + dy * dy + 0.01,
            d = Math.sqrt(d2);
          if (d > 340) continue;
          const push = 5200 / d2;
          f[ids[i]].x += (push * dx) / d;
          f[ids[i]].y += (push * dy) / d;
          f[ids[j]].x -= (push * dx) / d;
          f[ids[j]].y -= (push * dy) / d;
        }
      links.forEach((l) => {
        const A = p[l.from],
          B = p[l.to];
        if (!A || !B) return;
        const dx = B.x - A.x,
          dy = B.y - A.y,
          d = Math.sqrt(dx * dx + dy * dy) + 0.01,
          want = l.kind === 'feeds' ? 70 : 110;
        const pull = (d - want) * (l.kind === 'feeds' ? 0.04 : 0.02 * l.weight);
        f[l.from].x += (pull * dx) / d;
        f[l.from].y += (pull * dy) / d;
        f[l.to].x -= (pull * dx) / d;
        f[l.to].y -= (pull * dy) / d;
      });
      ids.forEach((id) => {
        const q = p[id];
        q.x += Math.max(-8, Math.min(8, f[id].x + (W / 2 - q.x) * 0.002));
        q.y += Math.max(-8, Math.min(8, f[id].y + (H / 2 - q.y) * 0.004));
        q.x = Math.max(24, Math.min(W - 24, q.x));
        q.y = Math.max(24, Math.min(H - 24, q.y));
      });
    }
    lmPos = p;
  }
  // Draws the flat logic map into its SVG.
  function lmFlatDraw(g) {
    const NS = 'http://www.w3.org/2000/svg',
      W = 960,
      H = 520;
    const el = (tag, at) => {
      const e = document.createElementNS(NS, tag);
      Object.entries(at).forEach(([k, v]) => e.setAttribute(k, String(v)));
      return e;
    };
    lmLayout(g.nodes, g.links, W, H);
    const svg = $('lm-svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.replaceChildren();
    const defs = el('defs', {}),
      mk = el('marker', {
        id: 'lm-arrow',
        viewBox: '0 0 10 10',
        refX: 18,
        refY: 5,
        markerWidth: 7,
        markerHeight: 7,
        orient: 'auto-start-reverse',
      });
    mk.appendChild(el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'lm-arrow' }));
    defs.appendChild(mk);
    svg.appendChild(defs);
    g.links.forEach((l) => {
      const A = lmPos[l.from],
        B = lmPos[l.to];
      const ln = el('line', {
        x1: A.x.toFixed(1),
        y1: A.y.toFixed(1),
        x2: B.x.toFixed(1),
        y2: B.y.toFixed(1),
        class: 'lm-link ' + l.kind + (lmPick && (lmPick === l.from || lmPick === l.to) ? ' hot' : ''),
      });
      if (l.kind === 'feeds') ln.setAttribute('marker-end', 'url(#lm-arrow)');
      const tt = el('title', {});
      tt.textContent =
        l.kind === 'feeds' ? l.to + ' feeds on ' + l.from : l.from + ' and ' + l.to + ' share ' + l.files + ' files';
      ln.appendChild(tt);
      svg.appendChild(ln);
    });
    g.nodes.forEach((n) => {
      const q = lmPos[n.id],
        one = el('g', {
          class: 'lm-node' + (lmPick === n.id ? ' on' : '') + (n.state === 'running' ? ' running' : ''),
          tabindex: 0,
          role: 'button',
          'aria-label': n.id + ': ' + lmSt(n)[1],
        });
      one.appendChild(
        el('circle', { cx: q.x.toFixed(1), cy: q.y.toFixed(1), r: n.state === 'running' ? 11 : 8, fill: lmSt(n)[0] }),
      );
      const tx = el('text', { x: (q.x + 13).toFixed(1), y: (q.y + 4).toFixed(1), class: 'lm-label' });
      tx.textContent = n.id;
      one.appendChild(tx);
      one.addEventListener('click', () => lmChoose(n.id));
      one.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          lmChoose(n.id);
        }
      });
      svg.appendChild(one);
    });
  }
  // Draws the logic map, flat or in 3D.
  async function lmDraw() {
    const g = lmShown();
    $('lm-3d').setAttribute('aria-pressed', String(!lmFlat));
    $('lm-flat').setAttribute('aria-pressed', String(lmFlat));
    $('lm-3d-box').hidden = lmFlat;
    $('lm-flat-box').hidden = !lmFlat;
    $('lm-full').hidden = lmFlat;
    if (lmFlat) {
      lmFlatDraw(g);
      return;
    }
    const colors = Object.fromEntries(Object.entries(LM_STATE).map(([k, v]) => [k, v[0]]));
    try {
      if (!lmMap) {
        const m = await import('./space.js');
        lmMap = await m.cosmos($('lm-canvas'), {
          nodes: g.nodes,
          links: g.links,
          colors,
          reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
          onPick: (id) => {
            if (id !== lmPick) lmChoose(id);
          },
        });
        // Enter VR shows only when this window can reach a headset (WebXR immersive-vr); full screen always works,
        // including on a headset's virtual monitor.
        if (await m.xrSupported()) $('lm-vr').hidden = false;
        if (await m.passthroughSupported()) $('lm-pt').hidden = false;
      } else lmMap.update(g.nodes, g.links);
      lmMap.select(lmPick);
    } catch (err) {
      lmFlat = true;
      $('lm-3d').disabled = true;
      $('lm-3d').title = '3D needs WebGL, which this computer did not give: ' + String((err && err.message) || err);
      lmDraw();
    }
  }
  // Picks or unpicks one node and redraws its details.
  function lmChoose(id) {
    lmPick = lmPick === id ? null : id;
    lmDraw();
    lmDetail();
    lmRows();
  }
  // Shows the picked node's details.
  function lmDetail() {
    const n = lmPick && lm.nodes.find((x) => x.id === lmPick);
    $('lm-detail').hidden = !n;
    if (!n) return;
    $('lm-d-title').textContent = n.id;
    const f = $('lm-d-facts');
    f.replaceChildren();
    [
      ['State', lmSt(n)[1]],
      ['Seconds', n.sec != null ? n.sec : 'not yet'],
      ['Why it runs', n.why || (n.inRun ? '' : 'not picked this run')],
      [
        'Last result here',
        n.last ? n.last.result + ', ' + (n.last.at ? new Date(n.last.at).toLocaleString() : '') : 'none recorded',
      ],
      ['Files it read last time', n.reads],
    ].forEach(([a, b]) => {
      const li = document.createElement('li');
      li.textContent = a + ': ' + b;
      f.appendChild(li);
    });
    const l = $('lm-d-links');
    l.replaceChildren();
    lm.links.forEach((x) => {
      if (x.from !== n.id && x.to !== n.id) return;
      const other = x.from === n.id ? x.to : x.from;
      const li = document.createElement('li'),
        b = document.createElement('button');
      b.type = 'button';
      b.className = 'linkish';
      b.textContent = other;
      b.addEventListener('click', () => lmChoose(other));
      li.append(
        x.kind === 'feeds' ? (x.to === n.id ? 'Feeds on ' : 'Feeds ') : 'Shares ' + x.files + ' files with ',
        b,
      );
      l.appendChild(li);
    });
    if (!l.children.length) {
      const li = document.createElement('li');
      li.textContent = 'No links: it stands alone.';
      l.appendChild(li);
    }
  }
  // Draws the logic map's table of nodes.
  function lmRows() {
    const rank = (n) => (n.state === 'fail' ? 0 : n.state === 'running' ? 1 : 2);
    const list = lmShown()
      .nodes.slice()
      .sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : 1));
    const pages = Math.max(1, Math.ceil(list.length / LM_PAGE));
    lmAt = Math.min(lmAt, pages - 1);
    const deg = {};
    lm.links.forEach((l) => {
      deg[l.from] = (deg[l.from] || 0) + 1;
      deg[l.to] = (deg[l.to] || 0) + 1;
    });
    const body = $('lm-rows');
    body.replaceChildren();
    list.slice(lmAt * LM_PAGE, lmAt * LM_PAGE + LM_PAGE).forEach((n) => {
      const tr = document.createElement('tr');
      tr.className = 'pick' + (lmPick === n.id ? ' on' : '');
      tr.tabIndex = 0;
      const id = document.createElement('td');
      id.textContent = n.id;
      const st = document.createElement('td');
      const sw = document.createElement('span');
      sw.className = 'lm-sw';
      sw.style.background = lmSt(n)[0];
      st.append(sw, lmSt(n)[1]);
      tr.append(id, st);
      [n.sec != null ? n.sec : '', n.why, n.last ? n.last.result : '', deg[n.id] || 0].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = String(v);
        tr.appendChild(td);
      });
      tr.addEventListener('click', () => lmChoose(n.id));
      tr.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') lmChoose(n.id);
      });
      body.appendChild(tr);
    });
    if (!list.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.className = 'hint';
      td.textContent = 'Nothing matches.';
      tr.appendChild(td);
      body.appendChild(tr);
    }
    $('lm-page').textContent = 'Page ' + (lmAt + 1) + ' of ' + pages;
    $('lm-prev').disabled = lmAt === 0;
    $('lm-next').disabled = lmAt >= pages - 1;
  }
  // Draws the logic map's title line and counts.
  function lmTop() {
    const r = lm.run,
      c = lm.counts;
    const t = $('lm-title');
    t.replaceChildren();
    if (r && r.state === 'running') {
      const d = document.createElement('span');
      d.className = 'live-dot';
      t.appendChild(d);
    }
    t.append(
      !r
        ? 'Last results on this computer'
        : r.state === 'running'
          ? 'Run going now' + (r.running ? ': ' + r.running : '')
          : 'Last run: ' + (r.result || 'ended'),
    );
    $('lm-sub').textContent = r
      ? [
          r.kind && r.kind + ' run',
          r.branch && 'on ' + r.branch,
          r.commit,
          r.started && 'started ' + new Date(r.started).toLocaleString(),
          r.estimate ? 'about ' + r.estimate.minutes + ' min expected' : '',
        ]
          .filter(Boolean)
          .join(', ')
      : 'No run has written its live file yet; each check shows its last result.';
    const k = $('lm-kpis');
    k.replaceChildren();
    [
      ['Suites', c.suites],
      ['Running', c.running],
      ['Waiting', c.waiting],
      ['Passed', c.pass],
      ['Failed', c.fail],
      ['Kept', c.kept],
      ['Links', lm.links.length],
    ].forEach(([a, b]) => {
      const li = document.createElement('li');
      const v = document.createElement('span');
      v.className = 'kpi__v';
      v.textContent = String(b);
      const l = document.createElement('span');
      l.className = 'kpi__l';
      l.textContent = a;
      li.append(v, l);
      k.appendChild(li);
    });
    const lg = $('lm-legend');
    lg.replaceChildren();
    Object.values(LM_STATE).forEach(([col, name]) => {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'lm-sw';
      sw.style.background = col;
      li.append(sw, name);
      lg.appendChild(li);
    });
    [
      ['feeds', 'Feeds on (arrow)'],
      ['shares', 'Reads the same files'],
    ].forEach(([k2, name]) => {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'lm-key ' + k2;
      li.append(sw, name);
      lg.appendChild(li);
    });
  }
  // Reads the run's logic map and draws it.
  async function lmRead() {
    clearTimeout(lmTimer);
    $('lm-err').hidden = true;
    try {
      lm = await invoke('logicmap_view');
    } catch (err) {
      $('lm-err').textContent = String(err);
      $('lm-err').hidden = false;
      return;
    }
    $('lm-empty').hidden = lm.found;
    $('lm-on').hidden = !lm.found;
    if (!lm.found) {
      if (current === 'map') lmTimer = setTimeout(lmRead, 5000);
      return;
    }
    lmTop();
    lmDraw();
    lmDetail();
    lmRows();
    setTimeout(
      () =>
        botSum(
          'map',
          'scan',
          lm.run && lm.run.state === 'running'
            ? 'A run is going right now' +
                (lm.run.running ? ': ' + lm.run.running : '') +
                '. I will keep the map moving.'
            : 'Here is how your checks tie together. Tap any one for its details.',
        ),
      1200,
    );
    if (lm.run && lm.run.state === 'running' && current === 'map') lmTimer = setTimeout(lmRead, 2000);
  }
  // Hooks up the logic map's filter and refresh.
  function wireMap() {
    $('lm-only').addEventListener('change', () => {
      lmAt = 0;
      lmDraw();
      lmRows();
    });
    $('lm-shares').addEventListener('change', () => lmDraw());
    $('lm-prev').addEventListener('click', () => {
      lmAt = Math.max(0, lmAt - 1);
      lmRows();
    });
    $('lm-next').addEventListener('click', () => {
      lmAt += 1;
      lmRows();
    });
    // Full screen: the space view fills the screen (or the headset's virtual monitor); Esc leaves.
    $('lm-full').addEventListener('click', () => {
      const b = $('lm-3d-box');
      if (document.fullscreenElement) document.exitFullscreen();
      else if (b.requestFullscreen)
        b.requestFullscreen().catch((e) => {
          $('lm-err').hidden = false;
          $('lm-err').textContent = 'Full screen was refused: ' + String(e);
        });
    });
    // Enter VR: opens the system in the headset; the robot says how to steer it there.
    // Passthrough: the same, with the room showing around the planets, so the desk stays in sight.
    [
      ['lm-vr', false],
      ['lm-pt', true],
    ].forEach(([id, pt]) =>
      $(id).addEventListener('click', async () => {
        try {
          await lmMap.enterVR(pt);
          if (window.Bot)
            window.Bot.come(
              'wave',
              'Look around: you are among the planets. Point and pull the trigger, or use your keyboard: arrows turn, Tab picks, Enter flies there.',
              { kind: 'lm-vr', always: true, from: 'map' },
            );
        } catch (e) {
          $('lm-err').hidden = false;
          $('lm-err').textContent = (pt ? 'Passthrough' : 'VR') + ' could not start: ' + String((e && e.message) || e);
        }
      }),
    );
    $('lm-3d').addEventListener('click', () => {
      lmFlat = false;
      store.set('lm.flat', '0');
      if (lm) lmDraw();
    });
    $('lm-flat').addEventListener('click', () => {
      lmFlat = true;
      store.set('lm.flat', '1');
      if (lm) lmDraw();
    });
    document.addEventListener('linetab', (e) => {
      clearTimeout(lmTimer);
      if (e.detail === 'map') lmRead();
    });
  }

  // VR mode: a look (bigger text and targets) kept in this computer's settings, shared by popped windows
  const vrOn = () => store.get('set.vr') === '1';
  // Turns VR mode's larger controls on or off.
  function vrApply() {
    document.body.classList.toggle('vr', vrOn());
  }

  // SECURITY. health_view: services and the health log; security_view / security_scan: the three scans (security.rs).
  // Text only; every number comes from the app.
  function wireSec() {
    const SEV = [
      ['ch', 'Critical or high', (a) => a.severity === 'critical' || a.severity === 'high'],
      ['m', 'Medium', (a) => a.severity === 'medium'],
      ['l', 'Low', (a) => a.severity === 'low'],
      ['o', 'Not rated', (a) => !['critical', 'high', 'medium', 'low'].includes(a.severity)],
    ];
    const SVC = { admin: 'The Admin', speech: "Samantha's speech engine" };
    const STATE = {
      ok: ['Running', 'ok'],
      restarting: ['Restarting', 'busy'],
      stopped: ['Not running', ''],
      gaveup: ['Stopped: needs you', 'bad'],
    };
    let tab = 'over',
      view = null,
      health = null,
      timer = null;
    const osPg = { page: 0, size: 10 },
      runPg = { page: 0, size: 10 },
      logPg = { page: 0, size: 20 };
    let osShow = 'adv',
      logShow = 'all';
    const td = (t) => {
      const c = document.createElement('td');
      c.textContent = t == null ? '' : String(t);
      return c;
    };
    const row = (...cells) => {
      const r = document.createElement('tr');
      r.append(...cells.map((c) => (c instanceof Node ? c : td(c))));
      return r;
    };
    const when = (at) =>
      at
        ? new Date(at * 1000).toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })
        : '';
    // Switches the Security tab and draws it.
    function setTab(t, focus) {
      tab = t;
      document.querySelectorAll('.sec__tabs [role="tab"]').forEach((b) => {
        const on = b.dataset.tab === t;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        if (on && focus) b.focus();
      });
      document.querySelectorAll('.sec__tabs [role="tabpanel"]').forEach((p) => {
        p.hidden = p.id !== 'sec-p-' + t;
      });
      store.set('sec.tab', t);
      draw();
    }
    document.querySelectorAll('.sec__tabs [role="tab"]').forEach((b, i, all) => {
      b.addEventListener('click', () => setTab(b.dataset.tab));
      b.addEventListener('keydown', (e) => {
        const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (k) {
          e.preventDefault();
          setTab(all[(i + k + all.length) % all.length].dataset.tab, true);
        }
      });
    });
    // Draws a row of filter chips and marks the current one.
    function chips(box, items, cur, pick) {
      box.replaceChildren(
        ...items.map(([v, label]) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'area';
          b.textContent = label;
          b.setAttribute('aria-pressed', String(v === cur));
          b.addEventListener('click', () => pick(v));
          return b;
        }),
      );
    }
    // WHERE IS THE ISSUE: every red
    // number takes you to the tab that shows it, and a failed check there says what to do, with a button where the app
    // can do it.
    function issueTab(t) {
      return !t ? null : t.self_bad ? 'self' : t.run_hits ? 'runs' : t.critical + t.high ? 'os' : null;
    }
    // Draws the Security tab's number tiles.
    function kpis() {
      const t = view && view.last && view.last.totals;
      const ch = t ? t.critical + t.high : 0;
      const items = t
        ? [
            [t.self_ok + ' of ' + (t.self_ok + t.self_bad), 'self checks pass', t.self_bad ? 'bad' : 'ok', 'self'],
            [
              t.osv_error ? 'not checked' : String(t.advisories),
              'open source advisories',
              t.osv_error ? '' : ch ? 'bad' : 'ok',
              'os',
            ],
            [String(ch), 'critical or high', ch ? 'bad' : 'ok', 'os'],
            [String(t.packages), 'open source packages checked', ''],
            [String(t.run_files), 'run files scanned', ''],
            [String(t.run_hits), 'keys found in runs', t.run_hits ? 'bad' : 'ok', 'runs'],
          ]
        : [['none yet', 'scans', '']];
      $('sec-kpis').replaceChildren(
        ...items.map(([v, l, st, go]) => {
          const li = document.createElement('li');
          if (st) li.dataset.state = st;
          const a = document.createElement('span');
          a.className = 'kpi__v';
          a.textContent = v;
          const b = document.createElement('span');
          b.className = 'kpi__l';
          b.textContent = l;
          if (st === 'bad' && go) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'kpi__go';
            const m = document.createElement('span');
            m.className = 'kpi__more';
            m.textContent = 'Show me and how to fix it';
            btn.append(a, b, m);
            btn.addEventListener('click', () => setTab(go, true));
            li.append(btn);
          } else li.append(a, b);
          return li;
        }),
      );
    }
    // Draws Security's charts over time.
    function charts() {
      const hist = ((view && view.history) || []).slice(-12);
      const days = hist.map((h) => ({ day: new Date(h.at * 1000).toISOString().slice(0, 10), h }));
      const layers = [
        { cls: 'sev-ch', value: (d) => d.h.critical + d.h.high },
        { cls: 'sev-m', value: (d) => d.h.medium },
        { cls: 'sev-l', value: (d) => d.h.low },
        { cls: 'sev-o', value: (d) => d.h.other },
      ];
      if (days.length) {
        bars(
          $('sec-trend'),
          days,
          layers,
          (d) => d.h.advisories + ' advisories (' + (d.h.critical + d.h.high) + ' critical or high), ' + when(d.h.at),
        );
        feed3d(
          'sec-trend',
          days.map((d) => ({
            label: when(d.h.at),
            parts: [
              { v: d.h.critical + d.h.high, color: '#e86a7e' },
              { v: d.h.medium, color: '#c08a30' },
              { v: d.h.low, color: '#9a86f5' },
              { v: d.h.other, color: '#2fa8c8' },
            ],
          })),
        );
      }
      const ev = (health && health.events) || [];
      const today = new Date();
      const out = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        out.push({ day: d.toISOString().slice(0, 10), n: 0 });
      }
      for (const e of ev) {
        if (!/restarted|came back|repaired|started again|built-in kit/.test(e.what)) continue;
        const k = new Date(e.at * 1000).toISOString().slice(0, 10);
        const hit = out.find((x) => x.day === k);
        if (hit) hit.n += 1;
      }
      const total = out.reduce((t, d) => t + d.n, 0);
      $('sec-heal-now').textContent = total ? total + ' in 14 days' : 'none in 14 days';
      bars($('sec-heal'), out, [{ cls: 'sev-l', value: (d) => d.n }], (d) => d.n + ' restarts or repairs');
      feed3d(
        'sec-heal',
        out.map((d) => ({ label: shortDay(d.day), parts: [{ v: d.n, color: '#9a86f5' }] })),
      );
    }
    // Draws Security's watched services table.
    function services() {
      const list = (health && health.services) || [];
      $('sec-svc').replaceChildren(
        ...list.map((s) => {
          const li = document.createElement('li');
          const n = document.createElement('strong');
          n.textContent = SVC[s.name] || s.name;
          const [label, st] = STATE[s.state] || [s.state, ''];
          const p = document.createElement('span');
          p.className = 'pill';
          if (st) p.dataset.state = st;
          p.textContent = label;
          const r = document.createElement('span');
          r.className = 'sub';
          r.textContent =
            s.restarts === 1 ? 'Restarted once by the app' : 'Restarted ' + s.restarts + ' times by the app';
          li.append(n, p, r);
          return li;
        }),
      );
    }
    // What to do when a self check fails, by its name (lib.rs security_scan). Only the app's own fixed commands.
    const FIXES = {
      'Built-in kit': {
        say: 'The kit shipped inside the app does not match its manifest, so the app will not run it. Install DreamSuite again from its newest release page, which puts back a whole, signed copy. Your settings and vault are kept.',
      },
      'Installed update': {
        say: 'An Amazing3D or rules update on this computer no longer matches its signed file list, so the built-in copy is used and nothing unsafe runs. Roll back below, or install the update again from the updates banner.',
      },
      'Speech engine': {
        say: "One of the files of Samantha's speech engine does not match its pinned fingerprint, so it is not used. Reinstalling downloads a clean copy and checks every file again.",
        label: 'Reinstall the speech engine',
        act: async () => {
          await invoke('speech_remove');
          await invoke('speech_install');
        },
      },
      Settings: {
        say: 'The settings file could not be read. The app puts back its last good copy by itself at the next check: press Scan now.',
        label: 'Scan now',
        act: async () => {},
      },
    };
    // Draws Security's self check list and roll back buttons.
    function self() {
      rollbacks();
      const c = (view && view.last && view.last.checks) || [];
      $('sec-self').replaceChildren(
        ...(c.length
          ? c.map((x) => {
              const p = document.createElement('span');
              p.className = 'pill';
              p.dataset.state = x.ok ? 'ok' : 'bad';
              p.textContent = x.ok ? 'Pass' : 'Fail';
              const cell = document.createElement('td');
              cell.append(p);
              if (x.ok) return row(x.name, cell, x.files || '', x.detail);
              const d = document.createElement('td');
              const why = document.createElement('p');
              why.className = 'fail__why';
              why.textContent = x.detail;
              const fix = FIXES[x.name] || {
                say: 'Press Scan now to check again. If it still fails, reinstall DreamSuite from its newest release.',
              };
              const how = document.createElement('p');
              how.className = 'fail__fix';
              how.textContent = 'What to do: ' + fix.say;
              d.append(why, how);
              if (fix.act) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'go';
                b.textContent = fix.label;
                const note = document.createElement('span');
                note.className = 'sub';
                note.setAttribute('role', 'status');
                b.addEventListener('click', async () => {
                  b.disabled = true;
                  note.textContent = ' Working...';
                  try {
                    await fix.act();
                    note.textContent = ' Done. Checking again...';
                    $('sec-scan').click();
                  } catch (err) {
                    note.textContent = ' ' + String(err);
                    b.disabled = false;
                  }
                });
                d.append(b, note);
              }
              return row(x.name, cell, x.files || '', d);
            })
          : [row('No scan yet', '', '', 'Press Scan now.')]),
      );
    }
    // ROLL BACK: the installed Amazing3D and rules copies, with the kept one and a button to go back to it.
    async function rollbacks() {
      let list = [];
      try {
        list = await invoke('updates_installed');
      } catch (err) {
        list = [];
      }
      const ul = $('sec-rb');
      ul.replaceChildren(
        ...list.map((c) => {
          const li = document.createElement('li');
          const n = document.createElement('strong');
          n.textContent = c.name;
          const v = document.createElement('span');
          v.className = 'sub';
          v.textContent = c.current
            ? 'In use: v' + c.current + (c.previous ? '. Kept: v' + c.previous : '. No earlier copy kept')
            : 'The built-in copy (no update installed)';
          li.append(n, v);
          if (c.current && c.previous) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'ghost';
            b.textContent = 'Roll back to v' + c.previous;
            const say = document.createElement('span');
            say.className = 'sub';
            say.setAttribute('aria-live', 'polite');
            b.addEventListener('click', async () => {
              b.disabled = true;
              say.textContent = 'Checking the kept copy...';
              try {
                const to = await invoke('updates_roll_back', { id: c.id });
                say.textContent = 'Back on v' + to + '.';
                setTimeout(rollbacks, 1500);
              } catch (err) {
                say.textContent = String(err);
                b.disabled = false;
              }
            });
            li.append(b, say);
          }
          return li;
        }),
      );
    }
    // Draws Security's package advisories and package list.
    function os() {
      const L = view && view.last;
      const adv = (L && L.advisories) || [],
        pk = (L && L.packages) || [];
      $('sec-os-sum').textContent = !L
        ? 'No scan yet.'
        : L.osv_error
          ? 'The open source check could not reach OSV: ' + L.osv_error + '. The other scans ran.'
          : adv.length +
            (adv.length === 1 ? ' advisory affects ' : ' advisories affect ') +
            'the ' +
            pk.length +
            ' open source packages the app is built from.';
      chips(
        $('sec-os-f'),
        [
          ['adv', 'Advisories (' + adv.length + ')'],
          ['all', 'All packages (' + pk.length + ')'],
        ],
        osShow,
        (v) => {
          osShow = v;
          osPg.page = 0;
          os();
        },
      );
      const q = $('sec-os-q').value.trim().toLowerCase();
      const hit = (x) =>
        !q || [x.name, x.version, x.from, x.id || '', x.summary || ''].join(' ').toLowerCase().includes(q);
      const rows =
        osShow === 'adv'
          ? adv.filter(hit)
          : pk.filter(hit).map((p) => ({ ...p, ids: adv.filter((a) => a.name === p.name && a.version === p.version) }));
      const [a, b] = pager($('sec-os-pg'), rows.length, osPg, os, 'packages');
      $('sec-os').replaceChildren(
        ...rows.slice(a, b).map((x) => {
          const list = osShow === 'adv' ? [x] : x.ids;
          const sev = document.createElement('td');
          list.slice(0, 1).forEach((v) => {
            const t = document.createElement('span');
            const k = SEV.find(([, , f]) => f(v));
            t.className = 'sevtag sev-' + k[0];
            t.textContent = k[1];
            sev.append(t);
          });
          return row(
            x.name,
            x.version,
            x.from,
            list.map((v) => v.id + (v.summary ? ': ' + v.summary : '')).join('; ') || 'none',
            sev,
            list
              .map((v) => v.fixed)
              .filter(Boolean)
              .join(', '),
          );
        }),
      );
      if (!rows.length)
        $('sec-os').replaceChildren(
          row(
            osShow === 'adv' && L && !L.osv_error ? 'None: no advisory affects these versions.' : 'Nothing to show.',
            '',
            '',
            '',
            '',
            '',
          ),
        );
    }
    // Draws Security's run log key findings.
    function runs() {
      const L = view && view.last;
      const r = (L && L.runs) || [];
      $('sec-runs-sum').textContent = !L
        ? 'No scan yet.'
        : L.totals.run_files +
          ' run files read' +
          (L.vault_checked
            ? ', vault keys included'
            : ' (open the vault before a scan to look for your own keys too)') +
          ': ' +
          (r.length ? r.length + ' findings.' : 'no keys found.');
      const [a, b] = pager($('sec-runs-pg'), r.length, runPg, runs, 'findings');
      $('sec-runs').replaceChildren(
        ...(r.length
          ? r.slice(a, b).map((x) => row(x.project, x.file, x.line, x.kind))
          : [row('Nothing found.', '', '', '')]),
      );
    }
    // Draws Security's event log with its filter.
    function log() {
      const ev = ((health && health.events) || []).filter((e) => logShow === 'all' || e.service === logShow);
      const parts = [...new Set(((health && health.events) || []).map((e) => e.service))].sort();
      chips(
        $('sec-log-f'),
        [['all', 'All'], ...parts.map((p) => [p, SVC[p] || p[0].toUpperCase() + p.slice(1)])],
        logShow,
        (v) => {
          logShow = v;
          logPg.page = 0;
          log();
        },
      );
      const [a, b] = pager($('sec-log-pg'), ev.length, logPg, log, 'events');
      $('sec-log').replaceChildren(
        ...(ev.length
          ? ev.slice(a, b).map((e) => row(when(e.at), SVC[e.service] || e.service, e.what))
          : [row('Nothing yet.', '', '')]),
      );
    }
    // HOW TO CONNECT: one popup, a tab per agent, each command built from the app's own path.
    // Claude Code and Codex: their documented `mcp add <name> -- <command>`; Codex config.toml table; LM Studio follows
    // Cursor's mcp.json notation (lmstudio.ai/docs/app/mcp); Gemini CLI `gemini mcp add -s user <name> <command> [args]`
    // and its settings.json mcpServers (google-gemini/gemini-cli docs/tools/mcp-server.md), no `trust`, so it still asks.
    function connectFill(cmd) {
      const exe = String(cmd || '')
        .replace(/\s+--mcp$/, '')
        .replace(/^"|"$/g, '');
      if (!exe) return;
      $('cn-claude').textContent =
        'claude mcp add --transport stdio --scope user dreamsuite-keys -- "' + exe + '" --mcp';
      $('cn-codex').textContent = 'codex mcp add dreamsuite-keys -- "' + exe + '" --mcp';
      $('cn-codex-toml').textContent = "[mcp_servers.dreamsuite-keys]\ncommand = '" + exe + '\'\nargs = ["--mcp"]';
      $('cn-desk').textContent = JSON.stringify(
        { mcpServers: { 'dreamsuite-keys': { command: exe, args: ['--mcp'] } } },
        null,
        2,
      );
      $('cn-gemini').textContent = 'gemini mcp add -s user dreamsuite-keys "' + exe + '" --mcp';
      $('cn-gemini-json').textContent = JSON.stringify(
        { mcpServers: { 'dreamsuite-keys': { command: exe, args: ['--mcp'] } } },
        null,
        2,
      );
      // Antigravity CLI's shared config (antigravity.google/docs/cli/gcli-migration): the same mcpServers notation.
      $('cn-agy').textContent = JSON.stringify(
        { mcpServers: { 'dreamsuite-keys': { command: exe, args: ['--mcp'] } } },
        null,
        2,
      );
      $('cn-lms').textContent = JSON.stringify(
        { mcpServers: { 'dreamsuite-keys': { command: exe, args: ['--mcp'] } } },
        null,
        2,
      );
    }
    // CONNECT BUTTONS: a light per agent (grey not set up, green connected, red broken with the
    // reason), one button that reads Connect, Disconnect or Reconnect, and Test connection with its result underneath.
    const agentSaid = {};
    // The vault must be open (the 2FA secret lives in it). Closed: the vault box opens on this screen; once it is open the
    // user types the NEXT code (a code is never accepted twice) and presses the button again. No screen change.
    let afterVault = null;
    vdlg.addEventListener('close', async () => {
      const a = afterVault;
      afterVault = null;
      if (!a) return;
      let open = false;
      try {
        open = (await invoke('vault_status')).open;
      } catch (e) {
        /* the vault said why */
      }
      agentSaid[a.id] = open
        ? [
            '1',
            'The vault is open. Type your NEXT 2FA Auth Code (the one you used to open it will not work twice), then press the button again.',
          ]
        : ['0', 'The vault is still closed, so nothing was changed.'];
      agents();
      $('ag-code').focus();
    });
    // Runs an action that needs the vault open and a code.
    async function withCode(a, run) {
      let open = false;
      try {
        open = (await invoke('vault_status')).open;
      } catch (e) {
        /* shown below */
      }
      if (!open) {
        afterVault = a;
        openVault();
        return;
      }
      const code = $('ag-code').value.trim();
      if (!/^\d{6}$/.test(code)) {
        agentSaid[a.id] = ['0', 'Type your 2FA Auth Code in the box above first.'];
        agents();
        $('ag-code').focus();
        return;
      }
      run(code);
    }
    // Draws the agent connection cards with their lights.
    async function agents() {
      let list;
      try {
        list = await invoke('agent_connect_view');
      } catch (err) {
        $('sec-agents').textContent = String(err);
        return;
      }
      $('sec-agents').replaceChildren(
        ...list.map((a) => {
          const row = document.createElement('div');
          row.className = 'agent';
          // Green only once the agent itself has called in with a check code; set up but not proven is amber.
          const proof = proofs()[a.id];
          const proven = a.status === 'on' && !!proof;
          const dot = document.createElement('span');
          dot.className = 'agent__dot';
          dot.dataset.s = a.status === 'on' && !proven ? 'wait' : a.status;
          dot.setAttribute(
            'aria-label',
            proven
              ? 'Connected and proven'
              : a.status === 'on'
                ? 'Set up, not proven yet'
                : a.status === 'bad'
                  ? 'Needs attention'
                  : 'Not set up',
          );
          const name = document.createElement('strong');
          name.textContent = a.title;
          const why = document.createElement('span');
          why.className = 'sub';
          why.textContent = proven
            ? 'Connected and proven: ' +
              proof.client +
              ' called DreamSuite on ' +
              new Date(proof.at * 1000).toLocaleString() +
              '.'
            : a.status === 'on'
              ? 'Set up, not proven yet: restart ' + a.title + ', then press Prove it. ' + a.reason
              : a.reason;
          const said = document.createElement('p');
          said.className = 'agent__said';
          said.hidden = !agentSaid[a.id];
          if (agentSaid[a.id]) {
            said.textContent = agentSaid[a.id][1];
            said.dataset.ok = agentSaid[a.id][0];
          }
          const main = document.createElement('button');
          main.type = 'button';
          main.className = a.status === 'on' ? 'ghost' : 'go';
          main.textContent = a.status === 'on' ? 'Disconnect' : a.status === 'bad' ? 'Reconnect' : 'Connect';
          main.disabled = !a.installed;
          const test = document.createElement('button');
          test.type = 'button';
          test.className = 'ghost';
          test.textContent = 'Test connection';
          test.disabled = a.status === 'off';
          const prove = document.createElement('button');
          prove.type = 'button';
          prove.className = proven ? 'ghost' : 'go';
          prove.textContent = 'Prove it';
          prove.hidden = a.status !== 'on';
          prove.addEventListener('click', () => proveFlow(a));
          // CHOOSE FOLDER: the OS folder window picks it (agent_folder_pick); the page sends no path.
          const where = document.createElement('button');
          where.type = 'button';
          where.className = 'ghost';
          where.textContent = a.chosen ? 'Use usual folder' : 'Choose folder';
          where.title = a.file;
          where.hidden = a.id === 'claudecode';
          where.addEventListener('click', () =>
            withCode(a, async (code) => {
              try {
                const r = await invoke(a.chosen ? 'agent_folder_reset' : 'agent_folder_pick', { agent: a.id, code });
                if (r) agentSaid[a.id] = ['1', r];
              } catch (err) {
                agentSaid[a.id] = ['0', String(err)];
              }
              $('ag-code').value = '';
              agents();
            }),
          );
          const go = async (cmd, args) => {
            main.disabled = test.disabled = true;
            if (cmd !== 'agent_test') {
              $('ag-code').value = '';
              flow(a, cmd, args);
              return;
            }
            try {
              agentSaid[a.id] = ['1', await invoke(cmd, args)];
            } catch (err) {
              agentSaid[a.id] = ['0', String(err)];
            }
            agents();
          };
          main.addEventListener('click', () =>
            withCode(a, (code) => go(a.status === 'on' ? 'agent_disconnect' : 'agent_connect', { agent: a.id, code })),
          );
          test.addEventListener('click', () => {
            said.hidden = false;
            said.dataset.ok = '';
            said.textContent = 'Testing...';
            go('agent_test', { agent: a.id });
          });
          const text = document.createElement('div');
          text.className = 'agent__text';
          text.append(name, why, said);
          const btns = document.createElement('div');
          btns.className = 'agent__btns';
          btns.append(main, prove, test, where);
          row.append(dot, text, btns);
          return row;
        }),
      );
    }
    // The restart popup: how to restart that agent fully, then Confirm runs Test connection (after Connect).
    const RESTART = {
      claude: [
        'Quit Claude fully: in its window open the menu at the top left, then File, then Exit. If there is no Exit, open Task Manager (Ctrl+Shift+Esc), right-click Claude under Apps and press End task. Closing the window is not enough.',
        'Open Claude again from the Start menu.',
      ],
      claudecode: [
        'Close every Claude Code session that is running (type /exit, or close its terminal).',
        'Start claude again in your mission folder. Type /mcp: dreamsuite-keys should be listed.',
      ],
      codex: ['Close every Codex window or terminal session that is running.', 'Start Codex again.'],
      gemini: [
        'Close every Gemini CLI session that is running (type /quit, or close its terminal).',
        'Start gemini again. Type /mcp: dreamsuite-keys should be listed.',
      ],
      antigravity: [
        'Close every Antigravity CLI session that is running (type /quit, or close its terminal), and the Antigravity app if it is open.',
        'Start agy again.',
      ],
      lmstudio: [
        'Quit LM Studio fully (its icon by the clock, then Quit).',
        "Open LM Studio again. If the tool is off, turn on dreamsuite-keys in the chat's tools.",
      ],
    };
    // The status box: each step working, done or failed, the robot posing along, then "restart it" and Confirm.
    function flowStep(text) {
      const li = document.createElement('li');
      li.dataset.s = 'work';
      li.textContent = text;
      $('ag-flow').append(li);
      return (state, more, whole) => {
        li.dataset.s = state;
        if (whole) li.textContent = whole;
        else if (more) li.textContent = text + ': ' + more;
      };
    }
    // Runs Connect, Disconnect or Test for one agent with its robot flow.
    async function flow(a, cmd, args) {
      const d = $('ag-restart');
      const connect = cmd === 'agent_connect';
      const verb = connect ? (a.status === 'bad' ? 'Reconnecting' : 'Connecting') : 'Disconnecting';
      $('ag-restart-h').textContent = verb + ' ' + a.title;
      $('ag-flow').replaceChildren();
      $('ag-restart-box').hidden = true;
      $('ag-flow-end').hidden = true;
      $('ag-restart-ok').hidden = true;
      $('ag-restart-later').textContent = 'Close';
      const bot = window.Bot ? window.Bot.sit($('ag-bot'), 'wrench', 84) : null;
      const pose = (p) => {
        if (bot && window.Bot) window.Bot.setPose(bot.img, p);
      };
      d.showModal();
      const s1 = flowStep('Checking your 2FA Auth Code and the key vault');
      const s2 = flowStep(
        (connect ? 'Adding dreamsuite-keys to ' : 'Removing dreamsuite-keys from ') +
          a.title +
          "'s settings, keeping a backup",
      );
      let said;
      try {
        said = await invoke(cmd, args);
      } catch (err) {
        const e = String(err);
        const codeBad = /match|code|vault|wrong tries/i.test(e) && !/settings file|JSON|TOML|installed/i.test(e);
        if (codeBad) {
          s1('bad', e);
          s2('skip');
        } else {
          s1('ok');
          s2('bad', e);
        }
        agentSaid[a.id] = ['0', e];
        pose('idle');
        $('ag-flow-end').textContent = 'Nothing was changed. Fix what it says, then try again.';
        $('ag-flow-end').dataset.ok = '0';
        $('ag-flow-end').hidden = false;
        agents();
        return;
      }
      s1('ok');
      s2('ok');
      agentSaid[a.id] = ['1', said];
      proofSet(a.id, null);
      agents();
      pose('thumb');
      const s3 = flowStep('Ready: restart ' + a.title);
      $('ag-restart-say').textContent = a.title + ' reads its settings only when it starts, so restart it now:';
      $('ag-restart-steps').replaceChildren(
        ...(RESTART[a.id] || []).concat('Come back here and press the button below.').map((t) => {
          const li = document.createElement('li');
          li.textContent = t;
          return li;
        }),
      );
      $('ag-restart-box').hidden = false;
      $('ag-restart-ok').hidden = false;
      $('ag-restart-later').textContent = 'Later';
      $('ag-restart-ok').textContent = connect ? 'I restarted it: confirm and test' : 'I restarted it: confirm';
      $('ag-restart-ok').onclick = async () => {
        $('ag-restart-ok').hidden = true;
        $('ag-restart-box').hidden = true;
        s3('ok', '', a.title + ' restarted');
        if (!connect) {
          pose('cheer');
          $('ag-flow-end').textContent = a.title + ' is disconnected.';
          $('ag-flow-end').dataset.ok = '1';
          $('ag-flow-end').hidden = false;
          $('ag-restart-later').textContent = 'Done';
          return;
        }
        pose('scan');
        const s4 = flowStep('Testing the connection');
        try {
          const t = await invoke('agent_test', { agent: a.id });
          s4('ok', t);
          agentSaid[a.id] = ['1', t];
        } catch (err) {
          s4('bad', String(err));
          agentSaid[a.id] = ['0', String(err)];
          pose('idle');
          $('ag-flow-end').textContent = 'The test did not pass. Check what it says, then press Test connection again.';
          $('ag-flow-end').dataset.ok = '0';
          $('ag-flow-end').hidden = false;
          $('ag-restart-later').textContent = 'Close';
          agents();
          return;
        }
        agents();
        proveSteps(a, pose);
      };
      $('ag-restart-later').onclick = () => d.close();
    }
    $('ag-restart-later').onclick = () => $('ag-restart').close();
    // Proven connections, kept on this computer: { agent id: { client, at } } from the agent's own connection_check.
    function proofs() {
      try {
        return JSON.parse(localStorage.getItem('ds.agent.proof') || '{}') || {};
      } catch {
        return {};
      }
    }
    // Saves or clears one agent's proof (Disconnect clears it; a new Connect must be proven again).
    function proofSet(id, v) {
      const p = proofs();
      if (v) p[id] = v;
      else delete p[id];
      try {
        localStorage.setItem('ds.agent.proof', JSON.stringify(p));
      } catch {
        /* storage off */
      }
    }
    // Prove it on a connected agent's row: the same check as after Connect, in the connecting box.
    function proveFlow(a) {
      const d = $('ag-restart');
      $('ag-restart-h').textContent = 'Proving ' + a.title;
      $('ag-flow').replaceChildren();
      $('ag-restart-box').hidden = true;
      $('ag-flow-end').hidden = true;
      $('ag-restart-ok').hidden = true;
      $('ag-restart-later').textContent = 'Close';
      const bot = window.Bot ? window.Bot.sit($('ag-bot'), 'wrench', 84) : null;
      d.showModal();
      proveSteps(a, (p) => {
        if (bot && window.Bot) window.Bot.setPose(bot.img, p);
      });
    }
    // CONNECTION PROOF: a one-time code, the line to type into the agent, and green only when the agent's own
    // session sends it back (lib.rs agent_proof_start, agent_proof_status; keyhand.rs connection_check).
    async function proveSteps(a, pose) {
      pose('scan');
      const s5 = flowStep('Waiting for ' + a.title + ' to call DreamSuite');
      let code;
      try {
        code = await invoke('agent_proof_start');
      } catch (err) {
        s5('bad', String(err));
        return;
      }
      const line = 'Run the DreamSuite connection check with code ' + code;
      $('ag-restart-say').textContent =
        'Last step, the real proof: type this into ' +
        a.title +
        ' (in a new chat or session started after the restart):';
      const li1 = document.createElement('li');
      const pre = document.createElement('code');
      pre.className = 'ag-proof__line';
      pre.textContent = line;
      const cp = document.createElement('button');
      cp.type = 'button';
      cp.className = 'ghost';
      cp.textContent = 'Copy';
      cp.addEventListener('click', () => {
        try {
          navigator.clipboard.writeText(line);
          cp.textContent = 'Copied';
        } catch {
          /* select by hand */
        }
      });
      li1.append(pre, ' ', cp);
      const li2 = document.createElement('li');
      li2.textContent =
        'If ' +
        a.title +
        ' asks to allow the dreamsuite-keys tool, allow it. Nothing runs and no key is used: it only sends the code back.';
      const li3 = document.createElement('li');
      li3.textContent = 'This box turns green by itself when the call arrives. The code works for 10 minutes.';
      $('ag-restart-steps').replaceChildren(li1, li2, li3);
      $('ag-restart-box').hidden = false;
      const d = $('ag-restart');
      const t0 = Date.now();
      const tick = async () => {
        if (!d.open) return;
        let st;
        try {
          st = await invoke('agent_proof_status');
        } catch {
          st = null;
        }
        const seen = st && st[1];
        if (seen) {
          proofSet(a.id, seen);
          s5('ok', '', seen.client + ' called DreamSuite with the code');
          pose('cheer');
          $('ag-restart-box').hidden = true;
          $('ag-flow-end').textContent =
            a.title +
            ' is connected and proven: ' +
            seen.client +
            ' reached DreamSuite from its own session. Its keys tool works.';
          $('ag-flow-end').dataset.ok = '1';
          $('ag-flow-end').hidden = false;
          $('ag-restart-later').textContent = 'Done';
          agents();
          return;
        }
        if ((st && !st[0]) || Date.now() - t0 > 600000) {
          s5('bad', 'no call arrived in 10 minutes');
          pose('idle');
          $('ag-restart-box').hidden = true;
          $('ag-flow-end').textContent =
            'Not proven: ' +
            a.title +
            ' did not call DreamSuite. Check it was fully restarted (or start a new session), then press Prove it again. In Claude Code or Gemini CLI, /mcp shows whether dreamsuite-keys is listed.';
          $('ag-flow-end').dataset.ok = '0';
          $('ag-flow-end').hidden = false;
          $('ag-restart-later').textContent = 'Close';
          return;
        }
        setTimeout(tick, 1500);
      };
      setTimeout(tick, 1500);
    }
    // A key's last failed use, read from the audit log, in plain words. Only the newest outcome per key counts: a later
    // success clears it.
    function keyHealth(audit, actions) {
      const keyOf = Object.fromEntries((actions || []).map((a) => [a.id, a.key]));
      const last = {};
      (audit || [])
        .slice()
        .sort((x, y) => y.at - x.at)
        .forEach((r) => {
          const k = keyOf[r.action];
          if (k && !last[k] && r.outcome !== 'refused') last[k] = r;
        });
      const words = (d) =>
        /answered 401|Bad credentials|Authentication failed|403/i.test(d)
          ? 'The service refused the key: it may have expired, been deleted or lack a permission. Make a new one and Add or replace it in the key vault.'
          : /Render answered 404/i.test(d)
            ? 'Render did not find the deploy hook: it may have been regenerated. Copy the new one into the key vault.'
            : /not in the vault|no key/i.test(d)
              ? 'The key is not in the vault yet. Add it in the key vault.'
              : 'Read the detail, fix it, then ask again.';
      const bad = Object.entries(last).filter(([, r]) => r.outcome === 'failed');
      $('sec-key-health').replaceChildren(
        ...bad.map(([k, r]) => {
          const p = document.createElement('p');
          p.className = 'agent__said';
          p.dataset.ok = '0';
          p.textContent = k + ': last use failed (' + when(r.at) + '). ' + words(r.detail) + ' Detail: ' + r.detail;
          return p;
        }),
      );
    }
    // Hooks up the agent connection buttons.
    function wireConnect() {
      const d = $('connect-dlg');
      $('sec-keys-how').addEventListener('click', () => {
        $('connect-say').textContent = '';
        d.showModal();
      });
      $('connect-close').addEventListener('click', () => d.close());
      d.addEventListener('click', (e) => {
        if (e.target === d) d.close();
      });
      const tabs = [...$('connect-tabs').querySelectorAll('[role=tab]')];
      tabs.forEach((t) =>
        t.addEventListener('click', () => {
          tabs.forEach((x) => x.setAttribute('aria-selected', String(x === t)));
          d.querySelectorAll('.connect__pane').forEach((p) => {
            p.hidden = p.dataset.agent !== t.dataset.agent;
          });
        }),
      );
      d.querySelectorAll('[data-copy]').forEach((b) =>
        b.addEventListener('click', async () => {
          const pre = $(b.dataset.copy);
          try {
            await navigator.clipboard.writeText(pre.textContent);
            $('connect-say').textContent = 'Copied. Paste it with Ctrl V.';
          } catch (err) {
            const r = document.createRange();
            r.selectNodeContents(pre);
            const sel = getSelection();
            sel.removeAllRanges();
            sel.addRange(r);
            $('connect-say').textContent = 'Selected. Press Ctrl C to copy it.';
          }
        }),
      );
    }
    wireConnect();
    // AGENT KEYS (keyhand.rs): the fixed list, the command for an agent's config, paused agents, the test email's
    // addresses and the audit log.
    const keyPg = { page: 0, size: 20 };
    let kv = null;
    const OUT = {
      done: ['Done', 'ok'],
      failed: ['Failed', 'bad'],
      refused: ['Refused', ''],
      waiting: ['Waiting for code', ''],
      approved: ['Approved by code', 'ok'],
      'turned on': ['Phone approvals on', ''],
      'turned off': ['Phone approvals off', ''],
    };
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'keys') keys();
    });
    // Draws Keys and vault's actions, paused agents and audit log.
    async function keys() {
      try {
        kv = await invoke('key_view');
      } catch (err) {
        kv = null;
        $('sec-keys-acts').replaceChildren(row(String(err), '', '', ''));
        return;
      }
      $('sec-keys-acts').replaceChildren(
        ...kv.actions.map((a) =>
          row(a.title, a.key, a.confirm === 'code' ? 'Code each time' : 'Code, or 30 minutes for that agent', a.what),
        ),
      );
      $('sec-keys-cmd').textContent = kv.mcp_command;
      connectFill(kv.mcp_command);
      agents();
      keyHealth(kv.audit, kv.actions);
      const pz = $('sec-keys-paused');
      pz.replaceChildren(
        ...kv.paused.map((name) => {
          const p = document.createElement('p');
          p.className = 'hint';
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'ghost';
          b.textContent = 'Resume ' + name;
          b.addEventListener('click', async () => {
            try {
              await invoke('key_resume', { agent: name });
              keys();
            } catch (err) {
              p.append(' ' + String(err));
            }
          });
          p.append(name + ' is paused after three refusals in a row. ', b);
          return p;
        }),
      );
      if (!$('relay-on').disabled) $('relay-on').checked = !!kv.relay;
      if (!$('line-on').disabled) $('line-on').checked = !!kv.line_locked;
      if (kv.mail && !$('km-from').value) {
        $('km-from').value = kv.mail[0];
        $('km-to').value = kv.mail[1];
      }
      const rows = kv.audit;
      const [a, b] = pager($('sec-keys-pg'), rows.length, keyPg, keys, 'requests');
      $('sec-keys-log').replaceChildren(
        ...(rows.length
          ? rows.slice(a, b).map((r) => {
              const [label, st] = OUT[r.outcome] || [r.outcome, ''];
              const p = document.createElement('span');
              p.className = 'pill';
              if (st) p.dataset.state = st;
              p.textContent = label;
              const c = document.createElement('td');
              c.append(p);
              const act = (kv.actions.find((x) => x.id === r.action) || {}).title || r.action;
              return row(when(r.at), r.agent, act, c, r.detail);
            })
          : [row('No agent has asked yet.', '', '', '', '')]),
      );
    }
    // A switch that takes a fresh code: the code box comes first; pressing the switch saves at once with that
    // code, and the switch shows what the app holds, never a flip that was not saved.
    const codeSwitch = (box, codeId, sayId, cmd, onText, offText) => {
      $(box).addEventListener('submit', (e) => e.preventDefault());
      const sw = box === 'sec-relay' ? $('relay-on') : $('line-on');
      sw.addEventListener('change', async () => {
        const want = sw.checked;
        sw.checked = !want;
        const say = $(sayId);
        const code = $(codeId).value.trim();
        $(codeId).value = '';
        if (!/^[0-9]{6}$/.test(code)) {
          say.textContent = 'Type a fresh 6-digit 2FA Auth Code in the box first, then press the switch.';
          $(codeId).focus();
          return;
        }
        sw.disabled = true;
        say.textContent = 'Saving...';
        try {
          const on = await invoke(cmd, { on: want, code });
          sw.checked = !!on;
          say.textContent = on ? onText : offText;
        } catch (err) {
          say.textContent = String(err);
        } finally {
          sw.disabled = false;
        }
      });
    };
    // PHONE APPROVALS (lib.rs relay_set) and LINE STATUS WHILE LOCKED (lib.rs line_lock_set), each with a fresh code.
    codeSwitch(
      'sec-relay',
      'relay-code',
      'relay-say',
      'relay_set',
      'On: agents can carry your code for one request.',
      'Off: every approval waits for you here.',
    );
    codeSwitch(
      'sec-line',
      'line-code',
      'line-say',
      'line_lock_set',
      'On: agents can read the line while the screen is locked.',
      'Off: agents read the line only while the app is unlocked.',
    );
    // 2FA ACTION RECORD: saved as a CSV where the owner picks, with a fresh code (lib.rs code_record_export).
    $('sec-rec').addEventListener('submit', async (e) => {
      e.preventDefault();
      const say = $('rec-say');
      const code = $('rec-code').value;
      $('rec-code').value = '';
      try {
        const r = await invoke('code_record_export', { code });
        say.textContent = r
          ? 'Saved ' + r[2] + ' rows to ' + r[0] + '. SHA-256 ' + r[1] + '.'
          : 'Not saved: the save window was closed.';
      } catch (err) {
        say.textContent = String(err);
      }
    });
    $('sec-keys-mail').addEventListener('submit', async (e) => {
      e.preventDefault();
      const say = $('km-say');
      try {
        await invoke('key_mail_set', { from: $('km-from').value, to: $('km-to').value, code: $('km-code').value });
        say.textContent = 'Saved.';
        $('km-code').value = '';
      } catch (err) {
        say.textContent = String(err);
      }
    });
    // Draws the auto patch switch and update list.
    function patch() {
      if (!view) return;
      $('sec-patch').checked = !!view.auto_patch;
      $('sec-app-up').textContent = view.app_update_waiting
        ? 'App ' + view.app_update_waiting + ' is ready to install.'
        : '';
      $('sec-app-now').hidden = !view.app_update_waiting;
    }
    $('sec-patch').addEventListener('change', async () => {
      try {
        await invoke('auto_patch_set', { on: $('sec-patch').checked });
        $('sec-err').hidden = true;
      } catch (err) {
        $('sec-err').textContent = String(err);
        $('sec-err').hidden = false;
      }
      read();
    });
    $('sec-app-now').addEventListener('click', async () => {
      $('sec-app-now').disabled = true;
      $('sec-app-up').textContent = 'Downloading and checking the signature... the app restarts when it is done.';
      try {
        const v = await invoke('app_update_install');
        if (!v) $('sec-app-up').textContent = 'No newer app is out.';
      } catch (err) {
        $('sec-err').textContent = String(err);
        $('sec-err').hidden = false;
      }
      $('sec-app-now').disabled = false;
    });
    // Draws Security's header shields and last scan line.
    function head() {
      patch();
      const t = view && view.last && view.last.totals;
      const busy = view && view.running;
      // Platform status: a required security update counts against it until it is installed.
      const reqN = (lastDue || []).filter((i) => i.required).length;
      const bad = t && (t.self_bad || t.run_hits || t.critical + t.high || reqN);
      $('sec-state').dataset.state = busy ? 'busy' : !t ? 'busy' : bad ? 'bad' : 'ok';
      $('sec-state').textContent =
        'Platform status: ' +
        (busy
          ? 'scanning...'
          : !t
            ? 'not scanned yet'
            : reqN
              ? 'required security update'
              : bad
                ? 'needs you'
                : 'all clear');
      const go = !busy && issueTab(t);
      $('sec-show').hidden = !go;
      $('sec-show').dataset.tab = go || '';
      $('sec-when').textContent = t ? 'Last scan ' + when(t.at) + ' · scans every 6 hours' : 'Scans every 6 hours';
      $('sec-scan').disabled = !!busy;
    }
    // Draws the Security screen's current tab.
    function draw() {
      head();
      if (tab === 'over') {
        kpis();
        charts();
      } else if (tab === 'svc') services();
      else if (tab === 'self') self();
      else if (tab === 'os') os();
      else if (tab === 'runs') runs();
      else if (tab === 'keys') keys();
      else log();
    }
    // Reads the security and health views and redraws Security.
    async function read() {
      try {
        [view, health] = await Promise.all([invoke('security_view'), invoke('health_view')]);
        $('sec-err').hidden = true;
      } catch (err) {
        $('sec-err').textContent = String(err);
        $('sec-err').hidden = false;
      }
      draw();
      const t = view && view.last && view.last.totals;
      if (t)
        botSum(
          'sec',
          t.self_bad || t.critical || t.high || t.run_hits ? 'wrench' : 'thumb',
          t.self_ok +
            ' of ' +
            (t.self_ok + t.self_bad) +
            ' self checks pass, ' +
            (t.osv_error
              ? 'the open source check could not reach its database'
              : t.advisories + (t.advisories === 1 ? ' advisory' : ' advisories') + ' in ' + t.packages + ' packages') +
            ', ' +
            t.run_hits +
            (t.run_hits === 1 ? ' key found' : ' keys found') +
            ' in your runs.',
        );
    }
    $('sec-os-q').addEventListener('input', () => {
      osPg.page = 0;
      os();
    });
    $('sec-show').addEventListener('click', () => {
      const t = $('sec-show').dataset.tab;
      if (t) setTab(t, true);
    });
    $('sec-scan').addEventListener('click', async () => {
      $('sec-scan').disabled = true;
      $('sec-state').dataset.state = 'busy';
      $('sec-state').textContent = 'Scanning...';
      if (window.Bot)
        window.Bot.come('scan', 'Scanning the app, its open source and your runs. One moment.', { kind: 'scan' });
      try {
        await invoke('security_scan');
        $('sec-err').hidden = true;
      } catch (err) {
        $('sec-err').textContent = String(err);
        $('sec-err').hidden = false;
      }
      read();
    });
    document.addEventListener('linetab', (e) => {
      clearInterval(timer);
      if (e.detail === 'sec') {
        read();
        timer = setInterval(read, 10000);
      }
    });
    const saved = store.get('sec.tab');
    setTab(['over', 'svc', 'self', 'os', 'runs', 'log'].includes(saved) ? saved : 'over');
  }

  // THE AMAZING3D STUDIO CLIENT (a3d.rs): the studio from the checked kit in up to four windows,
  // each opened, brought forward or sent to a screen from here.
  function wireA3d() {
    if (POP) return;
    // Draws one row per studio window: open or bring forward, a screen to send it to, and Fill that screen.
    async function draw() {
      let st;
      let screens = [];
      try {
        st = await invoke('a3d_status');
      } catch (err) {
        $('a3dc-msg').textContent = String(err);
        return;
      }
      try {
        screens = await invoke('screens_list');
      } catch (e) {
        screens = [];
      }
      $('a3dc-sum').textContent =
        'In short: Amazing3D ' +
        (st.version || '(version unknown)') +
        (st.signed_release ? ', the signed release you installed,' : ', the copy built into this app,') +
        ' runs here in up to ' +
        st.max +
        ' windows. ' +
        st.windows.filter(Boolean).length +
        ' open now.';
      const rows = st.windows.map((open, i) => {
        const n = i + 1;
        const row = document.createElement('div');
        row.className = 'a3dc__win';
        const t = document.createElement('strong');
        t.textContent = 'Studio window ' + n + (open ? ' (open)' : '');
        const b = document.createElement('button');
        b.type = 'button';
        b.className = n === 1 && !open ? 'go' : 'ghost';
        b.textContent = open ? 'Bring it forward' : 'Open it';
        b.addEventListener('click', async () => {
          $('a3dc-msg').textContent = '';
          try {
            await invoke('a3d_open', { n });
            draw();
          } catch (err) {
            $('a3dc-msg').textContent = String(err);
          }
        });
        const sel = document.createElement('select');
        sel.setAttribute('aria-label', 'Screen for studio window ' + n);
        sel.replaceChildren(
          ...screens.map((s) => new Option('Screen ' + (s.index + 1) + (s.primary ? ' (main)' : ''), String(s.index))),
        );
        if (screens.length > n - 1) sel.value = String(screens[n - 1].index);
        const f = document.createElement('button');
        f.type = 'button';
        f.className = 'ghost';
        f.textContent = 'Fill that screen';
        f.disabled = !open || !screens.length;
        f.addEventListener('click', async () => {
          $('a3dc-msg').textContent = '';
          try {
            await invoke('a3d_place', { n, screen: Number(sel.value) });
          } catch (err) {
            $('a3dc-msg').textContent = String(err);
          }
        });
        row.append(t, b, sel, f);
        return row;
      });
      $('a3dc-wins').replaceChildren(...rows);
    }
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'a3d') draw();
    });
    const m = $('menu-a3d');
    if (m)
      m.addEventListener('click', () => {
        invoke('a3d_open', { n: 1 }).catch((err) => {
          go('a3d');
          $('a3dc-msg').textContent = String(err);
        });
      });
  }

  // Starts a popped out window showing just one view.
  async function startPop(view) {
    document.body.classList.add('pop');
    vrApply();
    window.addEventListener('storage', (e) => {
      if (e.key === 'ds.set.vr') vrApply();
    });
    document.title = 'DreamSuite: ' + VIEWS[view][0];
    wireDevices();
    wirePlay();
    wireMap();
    wireSec();
    wireHome();
    $('pop-main').addEventListener('click', () => {
      invoke('popout_back', { view }).catch((err) => {
        $('pop-msg').textContent = String(err);
      });
    });
    if (view === 'rel') loadReleases();
    if (view === 'rules') loadRules();
    if (view === 'gate') loadGate();
    go(view);
    $('popbar').hidden = false;
    const sel = $('pop-screen');
    // Lists the screens for the pop out window picker.
    async function screens() {
      try {
        const list = await invoke('screens_list');
        const was = sel.value;
        sel.replaceChildren(
          ...list.map(
            (s) =>
              new Option(
                'Screen ' + (s.index + 1) + (s.primary ? ' (main)' : '') + ', ' + s.width + ' x ' + s.height,
                String(s.index),
              ),
          ),
        );
        if ([...sel.options].some((o) => o.value === was)) sel.value = was;
      } catch (err) {
        $('pop-msg').textContent = String(err);
      }
    }
    screens();
    setInterval(screens, 10000); // a headset's screens come and go
    $('pop-fill').addEventListener('click', () => {
      $('pop-msg').textContent = '';
      invoke('popout_place', { view, screen: Number(sel.value) }).catch((err) => {
        $('pop-msg').textContent = String(err);
      });
    });
    const emit = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.emit;
    let sent = 0;
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
      document.addEventListener(
        ev,
        () => {
          if (emit && Date.now() - sent > 30000) {
            sent = Date.now();
            Promise.resolve(emit('ds-input', null)).catch(() => {});
          }
        },
        { passive: true, capture: true },
      ),
    );
    // the app hides popped windows when it locks; this curtain covers one that is still in view
    const curtain = async () => {
      try {
        $('pop-curtain').hidden = !(await invoke('lock_status')).locked;
      } catch (e) {
        /* tried again soon */
      }
    };
    curtain();
    setInterval(curtain, 5000);
  }

  // Starts the window: reads app info, wires every view, shows setup or the studio.
  async function start() {
    if (!invoke) {
      setState('bad', 'No app bridge');
      return;
    }
    if (POP) {
      startPop(POP);
      return;
    }
    let info = null;
    try {
      info = await invoke('app_info');
      $('versions').textContent =
        'App ' +
        info.app_version +
        (info.app_commit ? ' (build ' + info.app_commit + ')' : '') +
        ' · Kit ' +
        (info.kit_version || 'missing');
      $('workspace').textContent = info.workspace;
      chosen = info.optional || [];
    } catch (err) {
      $('versions').textContent = String(err);
    }
    // VR is optional: without the "vr" part every headset screen and button is hidden.
    const vrHide = () => {
      document.body.classList.toggle('novr', !chosen.includes('vr'));
      document.body.classList.toggle('noa3d', !chosen.includes('amazing3d'));
    };
    vrHide();
    document.addEventListener('ds-vr', async () => {
      try {
        const i = await invoke('app_info');
        chosen = i.optional || [];
      } catch (e) {
        /* keeps the last answer */
      }
      vrHide();
    });
    document.addEventListener('ds-recheck', () => {
      check();
    });
    // A popped window's Open in main window: this window comes forward on that section (popout_back).
    if (listen)
      listen('ds-goto', (e) => {
        if (POPS.includes(e.payload)) go(e.payload, true);
      });
    window.DSOpenVault = openVault;
    window.DS = { openVault, check, go, vaultOpen };
    $('recheck').addEventListener('click', check);
    $('runx-back').addEventListener('click', () => {
      const b = runBack;
      go(b.view, true);
      requestAnimationFrame(() => {
        $('stage').scrollTop = b.top;
      });
    });
    wireShell();
    wireLock();
    wireSpeech();
    wireRust();
    wireRunner();
    wireAutostart();
    wireMove();
    wireGlossary();
    wireAdmin();
    wireDevices();
    wirePlay();
    wireMap();
    wireSec();
    wireA3d();
    if (!POP) {
      wireBot();
      wireMission();
      wireHome();
      wirePublish();
    }
    $('show-me').addEventListener('click', () => {
      const o = document.getElementById('walkoffer');
      if (o) o.remove();
      if (window.Tour) window.Tour.walk(current);
    });
    $('pop-out').addEventListener('click', () => {
      $('pop-err').hidden = true;
      invoke('popout_open', { view: current }).catch((err) => {
        $('pop-err').textContent = String(err);
        $('pop-err').hidden = false;
      });
    });
    // input in a popped window counts as being here, for the screen lock's quiet time
    if (listen)
      listen('ds-input', () => {
        lastInput = Date.now();
      });
    // a Mission an agent asked for and you approved: the app says so, and the hangar and the picker draw again (the
    // final bug check, 2026-12-14: the app's missions-changed never reached the page's own missions-changed)
    if (listen) listen('missions-changed', () => document.dispatchEvent(new Event('missions-changed')));
    // AN AGENT ASKS TO USE A KEY (keyhand.rs): the card shows the oldest waiting request; a yes needs a fresh code.
    const ka = $('keyask');
    let kaNow = null;
    // Shows the next waiting agent key ask, if any.
    async function kaShow() {
      let asks = [];
      try {
        asks = await invoke('key_asks');
      } catch (err) {
        asks = [];
      }
      kaNow = asks[0] || null;
      if (!kaNow) {
        ka.hidden = true;
        return;
      }
      $('ka-agent').textContent = kaNow.agent;
      $('ka-title').textContent = kaNow.title.charAt(0).toLowerCase() + kaNow.title.slice(1);
      $('ka-key').textContent = kaNow.key;
      $('ka-key-row').hidden = !kaNow.key;
      $('ka-what').textContent = kaNow.what;
      $('ka-session-row').hidden = kaNow.confirm !== 'session';
      $('ka-session').checked = false;
      $('ka-more').textContent = asks.length > 1 ? asks.length - 1 + ' more waiting.' : '';
      $('ka-err').hidden = true;
      $('ka-code').value = '';
      // A phone approval: the code comes through the agent, so this card can only refuse it.
      const relay = !!kaNow.relay;
      $('ka-relay').hidden = !relay;
      $('ka-code-row').hidden = relay;
      $('ka-code').required = !relay;
      ka.querySelector('.keyask__go .go').hidden = relay;
      if (relay) $('ka-session-row').hidden = true;
      ka.hidden = false;
      if (!relay) $('ka-code').focus();
    }
    // Answers the shown key ask yes or no, with a code where needed.
    async function kaAnswer(yes) {
      if (!kaNow) return;
      try {
        await invoke('key_answer', {
          id: kaNow.id,
          yes,
          session: yes && $('ka-session').checked,
          code: yes ? $('ka-code').value : '',
        });
        kaShow();
      } catch (err) {
        $('ka-err').textContent = String(err);
        $('ka-err').hidden = false;
      }
    }
    $('ka-form').addEventListener('submit', (e) => {
      e.preventDefault();
      kaAnswer(true);
    });
    $('ka-no').addEventListener('click', () => kaAnswer(false));
    if (listen) listen('key-ask', kaShow);
    $('set-3d').checked = c3On();
    $('set-3d').addEventListener('change', () => {
      const on = $('set-3d').checked;
      store.set('set.3d', on ? '1' : '0');
      // the switch sets every chart at once; a chart's own 3D / Flat pick can change it again after
      for (const id of Object.keys(c3)) {
        store.set('c3.' + id, on ? '3d' : 'flat');
        c3Show(id);
      }
      for (const k of ['pt.flat', 'lm.flat']) store.set(k, on ? '0' : '1');
      ptFlat = !on;
      lmFlat = !on;
      if (ptOpen) ptCharts(ptOpen);
      if (lm) lmDraw();
    });
    vrApply();
    $('set-vr').checked = vrOn();
    $('vr-spread').hidden = !vrOn();
    $('set-vr').addEventListener('change', () => {
      const on = $('set-vr').checked;
      store.set('set.vr', on ? '1' : '0');
      vrApply();
      $('vr-spread').hidden = !on;
      $('vr-msg').textContent = '';
      // VR turns the 3D views on (the 3D switch can turn them off again)
      if (on && !$('set-3d').checked) {
        $('set-3d').checked = true;
        $('set-3d').dispatchEvent(new Event('change'));
      }
    });
    $('vr-spread').addEventListener('click', async () => {
      $('vr-msg').textContent = 'Opening...';
      try {
        const n = await invoke('vr_spread');
        $('vr-msg').textContent = n + ' windows placed. Drag any of them to another screen, or use its Screen list.';
      } catch (err) {
        $('vr-msg').textContent = String(err);
      }
    });
    if (info) {
      $('sb-versions').textContent = $('versions').textContent;
      $('sb-ws').textContent = 'Workspace: ' + info.workspace;
    }
    wireVault();
    invoke('vault_status')
      .then(drawVault)
      .catch(() => {
        $('sb-vault').textContent = 'Vault: could not be read';
      });
    wireAuto();
    wireLocal();
    wirePlace();
    wireOptional();
    loadReleases();
    loadRules();
    loadDrive();
    loadUpdates();
    setInterval(loadUpdates, UPD_EVERY);
    // Coming back to the window after 10 minutes or more looks again, so a release made meanwhile shows at once.
    let updAt = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && Date.now() - updAt > 10 * 60 * 1000) {
        updAt = Date.now();
        loadUpdates();
      }
    });
    setInterval(loadDrive, 30000);
    $('enter').addEventListener('click', () => showStudio(true));
    $('enter-preview').addEventListener('click', () => showStudio(true));
    // About: the one outside page this window can open, a fixed address held in the app (open_game takes no argument).
    $('play-game').addEventListener('click', () => {
      invoke('open_game').catch((err) => {
        $('error').textContent = String(err);
        $('error').hidden = false;
      });
    });
    // About is a popup from the header button. A native
    // <dialog>: Escape closes it, focus returns to the button, and a click on the dimmed backdrop closes it too.
    const dlg = $('about-dlg');
    const menu = $('menu');
    $('about-open').addEventListener('click', () => {
      menu.open = false;
      dlg.showModal();
    });
    $('menu-setup').addEventListener('click', () => {
      menu.open = false;
      showSetup();
    });
    // The required security update bar opens Home's Updates card.
    $('req-bar-go').addEventListener('click', () => {
      go('home', true);
      const c = $('upd-list');
      if (c) c.scrollIntoView({ block: 'center' });
    });
    // Finish setup (top bar, while setup is left) brings the setup guide back after it was closed for now.
    $('tb-finish').addEventListener('click', () => {
      if (window.Wizard) window.Wizard.open();
      else showSetup();
    });
    // Play the demo (setup screen): Samantha's grand tour on pretend data, any time.
    $('setup-demo').addEventListener('click', () => {
      if (window.Tour) window.Tour.start(null, 'first');
    });
    $('menu-initiate').addEventListener('click', () => {
      menu.open = false;
      if (window.Initiate) window.Initiate.open();
    });
    // Check for updates now: the same signed check the app runs every 30 minutes, shown in Home's Updates card, with
    // the robot saying what it found.
    $('menu-updates').addEventListener('click', async () => {
      menu.open = false;
      go('home');
      if (window.Bot) window.Bot.come('scan', 'Checking for updates now.', { kind: 'updates', always: true });
      lastDue = null;
      await loadUpdates();
      if (!window.Bot) return;
      if (lastDue === null)
        window.Bot.come('idle', 'Updates could not be checked just now. The Updates card says why.', {
          kind: 'updates',
          always: true,
        });
      else if (!lastDue.length) window.Bot.come('thumb', 'You are up to date.', { kind: 'updates', always: true });
      else
        window.Bot.come(
          'cheer',
          lastDue.map((i) => i.name + ' ' + i.latest).join(', ') + ' ready. Install it from the Updates card.',
          { kind: 'updates', always: true },
        );
      const card = $('upd-list');
      if (card) card.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    });
    $('menu-play').addEventListener('click', () => {
      menu.open = false;
      $('play-game').click();
    });
    // The menu closes on Escape and on a click outside it, as a menu should.
    document.addEventListener('click', (e) => {
      if (menu.open && !menu.contains(e.target)) menu.open = false;
    });
    menu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menu.open) {
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    });
    $('about-close').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
    // FIRST RUN: ask where the workspace goes, then which optional parts, before the app makes
    // anything on disk. Each answer is kept; a later start skips what was already answered.
    const askOpt = () => {
      if (info && !info.optional_asked) {
        afterOpt = check;
        openOptional(true);
      } else check();
    };
    // The VR question comes first ("on startup they need to be asked if they have VR").
    const askOptional = () => {
      if (info && !info.vr_asked && window.Initiate) window.Initiate.vrAsk(askOpt);
      else askOpt();
    };
    if (info && !info.workspace_chosen) {
      setState('busy', 'Welcome');
      $('setup-progress').textContent = 'First, two questions.';
      afterPlace = askOptional;
      placeOpen(true);
    } else askOptional();
  }
  start();
  // PLAY LESSON FROM HELP: help.html's Play lesson opens index.html?train=<section>, and Samantha
  // teaches that lesson one step at a time (samstage.js); only a help section with steps plays.
  const trainId = new URLSearchParams(location.search).get('train');
  if (trainId && /^[a-z0-9-]{1,80}$/.test(trainId) && !POP)
    setTimeout(() => {
      if (window.SamStage && window.SamStage.train) window.SamStage.train(trainId);
    }, 900);
})();
