// THE HELPER ROBOT. He shows up when the app does something by itself (installs an update, restarts a service, scans,
// sets a project up), says one short line, and floats away. He also sits in the Updates card with a thumbs up when
// everything is current. Pictures only (ui/bot/*.webp); no network, no data. Reduced motion: no float, no slide, no
// blinking; he simply appears and goes.
// Flow: app.js, missions.js, comms.js, carriers.js, data.js and tech.js call come, sit and setPose; he flies in, says
// one line with an optional chirp and flies away.
// Works with: ui/app.js, ui/missions.js, ui/comms.js, ui/carriers.js, ui/data.js, ui/tech.js, ui/bot/ (his pictures).
(function () {
  'use strict';
  const POSES = ['idle', 'thumb', 'wave', 'wrench', 'cheer', 'scan'];
  const BLINKS = { idle: 'idle-blink', thumb: 'thumb-blink' };
  const ALT = {
    'Thumbs up': 'thumb',
    Waving: 'wave',
    'Holding a wrench': 'wrench',
    Cheering: 'cheer',
    'Looking through a magnifying glass': 'scan',
    Floating: 'idle',
  };
  const altOf = (pose) => Object.keys(ALT).find((k) => ALT[k] === pose) || 'Floating';
  // Reuse one live query so redraws follow the system preference without allocating another query.
  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const reduced = () => motionQuery?.matches;
  // His pictures sit beside the page in the app; the web Admin's pages name their folder in <html data-assets="/">.
  const base = (document.documentElement && document.documentElement.dataset.assets) || '';
  const src = (f) => base + 'bot/' + f + '.webp';
  // Load every frame once so a pose change never flashes.
  POSES.concat(Object.values(BLINKS)).forEach((f) => {
    const i = new Image();
    i.src = src(f);
  });

  // Makes a robot picture in a pose at a size.
  function figure(pose, size) {
    const wrap = document.createElement('span');
    wrap.className = 'bot';
    wrap.style.setProperty('--bot', size + 'px');
    const glow = document.createElement('span');
    glow.className = 'bot__glow';
    glow.setAttribute('aria-hidden', 'true');
    const img = document.createElement('img');
    img.className = 'bot__img';
    img.width = size;
    img.height = size;
    img.alt = 'Helper robot: ' + altOf(pose).toLowerCase();
    img.src = src(pose);
    img.dataset.pose = pose;
    wrap.append(glow, img);
    return { wrap, img };
  }
  // Changes a robot picture's pose.
  function setPose(img, pose) {
    if (!POSES.includes(pose)) pose = 'idle';
    img.dataset.pose = pose;
    img.src = src(pose);
    img.alt = 'Helper robot: ' + altOf(pose).toLowerCase();
    if (reduced()) return;
    img.classList.remove('bot__img--pop');
    void img.offsetWidth;
    img.classList.add('bot__img--pop');
  }
  // A blink every 3 to 6 s on the poses that have one.
  function blinker(img) {
    let t = null;
    const next = () => {
      t = setTimeout(
        () => {
          const p = img.dataset.pose;
          if (BLINKS[p] && !reduced() && !document.hidden && img.isConnected) {
            img.src = src(BLINKS[p]);
            setTimeout(() => {
              if (img.dataset.pose === p) img.src = src(p);
            }, 140);
          }
          if (img.isConnected) next();
        },
        3000 + Math.random() * 3000,
      );
    };
    next();
    return () => clearTimeout(t);
  }

  // The visit: one robot at a time, in the bottom right corner. "From time to time": a visit for the same kind of
  // thing waits 90 s after the last one; a finished install always gets one.
  const last = {};
  let visit = null;
  let queue = [];
  // Flies the robot in with a pose and one line, then away.
  function come(pose, text, opts) {
    const o = opts || {};
    const kind = o.kind || pose;
    const now = Date.now();
    if (!o.always && last[kind] && now - last[kind] < 90000) return;
    last[kind] = now;
    if (visit) {
      queue.push([pose, text, o]);
      queue = queue.slice(-3);
      return;
    }
    const box = document.createElement('div');
    box.className = 'botvisit';
    box.setAttribute('role', 'group');
    const specialist = o.specialist;
    box.setAttribute('aria-label', specialist ? 'Crew message' : 'The helper robot');
    if (window.Narrate) window.Narrate.alert(text);
    const f = figure(o.from || 'wave', 96);
    const say = document.createElement('p');
    say.className = 'botvisit__say';
    say.textContent = text;
    const shut = document.createElement('button');
    shut.type = 'button';
    shut.className = 'botvisit__x';
    shut.setAttribute('aria-label', 'Close');
    shut.textContent = '×';
    if (specialist) {
      const face = document.createElement('span');
      face.className = 'crew-sprite ' + specialist;
      window.DSTheme?.portrait(face, specialist);
      face.setAttribute('aria-hidden', 'true');
      box.append(face, say, shut);
    } else box.append(f.wrap, say, shut);
    document.body.append(box);
    const stopBlink = specialist ? () => {} : blinker(f.img);
    const leave = () => {
      if (!box.isConnected) return;
      stopBlink();
      clearTimeout(tPose);
      clearTimeout(tGo);
      if (reduced()) box.remove();
      else {
        box.classList.add('botvisit--out');
        setTimeout(() => box.remove(), 450);
      }
      visit = null;
      const n = queue.shift();
      if (n) setTimeout(() => come(n[0], n[1], Object.assign({}, n[2], { always: true })), 600);
    };
    shut.addEventListener('click', leave);
    // He waves in, then strikes the pose for the job.
    const tPose = setTimeout(
      () => {
        if (specialist) {
          chatter('short', false, specialist);
          return;
        }
        setPose(f.img, pose);
        chatter(pose === 'cheer' ? 'cheer' : '');
      },
      reduced() ? 0 : 700,
    );
    const tGo = setTimeout(leave, o.hold || 6500);
    visit = { leave };
  }

  // He lives in a spot of a card (the Updates card's "up to date" line): floats, blinks, and gives a fresh thumbs up
  // now and then.
  function sit(host, pose, size) {
    if (!host) return null;
    const old = host.querySelector(':scope > .bot');
    if (old) old.remove();
    const f = figure(pose || 'thumb', size || 72);
    host.prepend(f.wrap);
    blinker(f.img);
    return f;
  }

  // HIS VOICE: our own beeps and warbles, made each time from plain sine and triangle waves with quick pitch slides;
  // nothing recorded, nothing copied. Settings: on or off and a volume (ds.set.botsound, ds.set.botvol). Quiet when the
  // window is hidden.
  let ctx = null;
  const soundOn = () => {
    try {
      return localStorage.getItem('ds.set.botsound') !== '0';
    } catch {
      return true;
    }
  };
  const volume = () => {
    try {
      const v = Number(localStorage.getItem('ds.set.botvol'));
      return Number.isFinite(v) && localStorage.getItem('ds.set.botvol') !== null ? v / 100 : 0.35;
    } catch {
      return 0.35;
    }
  };
  // Plays his short chirp when sound is on.
  function chatter(mood, force, specialist) {
    if ((!soundOn() && !force) || document.hidden) return;
    const v = volume();
    if (v <= 0) return;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      const out = ctx.createGain();
      out.gain.value = 0.18 * v;
      out.connect(ctx.destination);
      const n = mood === 'cheer' ? 7 : mood === 'short' ? 3 : 4 + Math.floor(Math.random() * 3);
      let t = ctx.currentTime + 0.02;
      for (let i = 0; i < n; i++) {
        const len = 0.05 + Math.random() * 0.08;
        const o = ctx.createOscillator();
        o.type = Math.random() < 0.7 ? 'sine' : 'triangle';
        const pitch = [
          'captain',
          'coordinate',
          'interface',
          'art',
          'sound',
          'build',
          'test',
          'review',
          'help',
          'security',
          'accessibility',
          'performance',
          'integrity',
        ].indexOf(specialist);
        const base =
          pitch >= 0
            ? (350 + 42 * pitch) * (1 + i * 0.25)
            : mood === 'cheer'
              ? 900 + i * 160
              : 700 + Math.random() * 1400;
        o.frequency.setValueAtTime(base, t);
        const glide = pitch >= 0 ? 0.5 : Math.random();
        if (glide < 0.4) o.frequency.exponentialRampToValueAtTime(base * (1.4 + Math.random()), t + len);
        else if (glide < 0.7) o.frequency.exponentialRampToValueAtTime(base * (0.5 + Math.random() * 0.3), t + len);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(1, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        // a little warble on some notes
        if (Math.random() < 0.35) {
          const lfo = ctx.createOscillator();
          const lg = ctx.createGain();
          lfo.frequency.value = 18 + Math.random() * 20;
          lg.gain.value = base * 0.08;
          lfo.connect(lg);
          lg.connect(o.frequency);
          lfo.start(t);
          lfo.stop(t + len);
        }
        o.connect(g);
        g.connect(out);
        o.start(t);
        o.stop(t + len + 0.01);
        t += len + 0.015 + Math.random() * 0.05;
      }
    } catch {
      /* no sound here: he stays quiet */
    }
  }

  // THE ROBOT'S GUIDES. One plain explanation of one thing: what it is, why it matters, and numbered steps; a step may
  // carry a button or a box so the work is done right in the guide. It opens by itself the first time its topic comes
  // up (seen / mark, kept in ds.guide.<topic>) and again from the "?" beside the thing. Nothing here calls the app: the
  // caller puts its own buttons in the steps.
  let open = null;
  // Whether the owner has already seen the guide for a topic.
  function seen(topic) {
    try {
      return localStorage.getItem('ds.guide.' + topic) === '1';
    } catch {
      return false;
    }
  }
  // Opens the guide: g = { title, what, why, steps: [text or { text, el }], done (button label), pose }.
  function guide(topic, g) {
    if (open) open();
    const box = document.createElement('div');
    box.className = 'botguide';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', g.title);
    const f = figure(g.pose || 'wave', 110);
    const body = document.createElement('div');
    body.className = 'botguide__body';
    const h = document.createElement('h2');
    h.className = 'botguide__h';
    h.textContent = g.title;
    body.append(h);
    if (g.what) {
      const p = document.createElement('p');
      p.className = 'botguide__what';
      p.textContent = g.what;
      body.append(p);
    }
    if (g.why) {
      const p = document.createElement('p');
      p.className = 'botguide__why';
      p.textContent = g.why;
      body.append(p);
    }
    if (g.steps && g.steps.length) {
      const ol = document.createElement('ol');
      ol.className = 'botguide__steps';
      g.steps.forEach((st) => {
        const li = document.createElement('li');
        const t = document.createElement('span');
        t.textContent = typeof st === 'string' ? st : st.text;
        li.append(t);
        if (st && st.el) li.append(st.el);
        ol.append(li);
      });
      body.append(ol);
    }
    if (g.after) {
      const p = document.createElement('p');
      p.className = 'botguide__after';
      p.textContent = g.after;
      body.append(p);
    }
    const foot = document.createElement('div');
    foot.className = 'botguide__foot';
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'ghost';
    ok.textContent = g.done || 'Got it';
    foot.append(ok);
    body.append(foot);
    box.append(f.wrap, body);
    document.body.append(box);
    const stopBlink = blinker(f.img);
    const close = () => {
      if (!box.isConnected) return;
      stopBlink();
      box.remove();
      document.removeEventListener('keydown', esc);
      open = null;
      try {
        localStorage.setItem('ds.guide.' + topic, '1');
      } catch {
        /* not kept */
      }
    };
    const esc = (e) => {
      if (e.key === 'Escape') close();
    };
    ok.addEventListener('click', close);
    document.addEventListener('keydown', esc);
    open = close;
    setTimeout(
      () => {
        setPose(f.img, g.pose || 'idle');
        chatter('');
      },
      reduced() ? 0 : 500,
    );
    const first = box.querySelector('.botguide__steps button, .botguide__steps input');
    (first || ok).focus();
    return close;
  }
  // A small "?" button that opens a topic's guide again.
  function ask(topic, g, label) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'botask';
    b.textContent = '?';
    b.setAttribute('aria-label', label || 'What is this? ' + g().title);
    b.title = 'The robot explains';
    b.addEventListener('click', () => guide(topic, g()));
    return b;
  }

  window.Bot = { POSES, come, sit, setPose, chatter, guide, seen, ask };
})();
