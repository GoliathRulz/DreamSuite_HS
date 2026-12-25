// websam.js - Samantha and the robot on the web Admin suite. Three things: - her chat: the same panel as the app's Help
// (/samantha.css), answering from the whole guide (window.HELP_PACK, ui/help.html: the Admin suite's sections first,
// then the app's guides, the full manual and the training course) with the offline Avalon search; nothing is sent
// anywhere, nothing is kept; - her walks: "Walk me through this page" plays window.DS_WEB_TOURS[page] (ui/webtours.js),
// ringing each stop's thing on the page, while the robot adds his tip; ?walk=1 in the address starts it (Help's Show
// me), and the first visit to each page offers it once; - her lessons: WebSam.lesson(entry) reads one help section's
// steps aloud, one at a time (the Help page). Her voice is clips recorded ahead in her standard voice
// (ui/voice/lines.js); a sentence with no clip is shown, not spoken. There is no speech engine on the web. Her round
// face's mouth follows the sound (ui/avatar.js). Everything is built with DOM calls and textContent, never markup
// strings. Reduced motion: no slides, the robot simply appears.
// Flow: shell.js frames the page -> this adds her launcher, panel and walk bar -> the page calls WebSam.walk / lesson.
// Works with: ui/avalon/avalon.js, ui/help-pack.js, ui/voice/lines.js, ui/persona.js, ui/avatar.js, ui/robot.js,
// ui/webtours.js, web/public/shell.js, web/public/admin.css, /samantha.css.
(function () {
  'use strict';
  const A = window.Avalon;
  const H = window.HELP_PACK;
  const S = window.Suite;
  const P = window.SAMANTHA_PERSONA || { hello: [], lost: [] };
  const V = window.SAMANTHA_VOICE && window.SAMANTHA_VOICE.lines ? window.SAMANTHA_VOICE.lines : {};
  const vKeys = Object.keys(V);
  const SA = window.SamAvatar;
  const Bot = window.Bot;
  const TOURS = window.DS_WEB_TOURS || {};
  // The help sections about the web Admin suite: shown first on Help, and her answers lean to them when two fit as
  // well.
  const IDS = [
    'm-adminsuite',
    'm-lights',
    'm-admflows',
    'm-devices',
    'm-webadmin',
    'm-webput',
    'm-memguard',
    'm-chat',
    'm-rules',
    'm-agile',
    'm-desk',
    'm-flight',
    'm-honors',
    'm-aireview',
    'm-portfolio',
    'm-clients',
    'm-dataopts',
    'm-cloud',
    'm-pq',
    'm-narrate',
    'm-508',
  ];
  const entries = H
    ? IDS.map((id) => H.entries.find((e) => e.id === id))
        .filter(Boolean)
        .concat(H.entries.filter((e) => !IDS.includes(e.id)))
    : [];
  const synonyms = {
    device: ['devices', 'pc', 'laptop', 'tower'],
    job: ['jobs', 'deploy', 'deploys'],
    version: ['versions', 'update'],
    pair: ['pairing', 'link'],
    invite: ['people'],
  };
  const pack = A && entries.length ? A.build(entries, { synonyms }) : null;
  const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const pick = (list, fallback) => (list && list.length ? list[Math.floor(Math.random() * list.length)] : fallback);
  const intro = (title) => 'Here is what the manual says in "' + title + '":';

  // ===== her voice: recorded clips only =====
  let speak = true;
  let queue = [];
  let player = null;
  let ctx = null;
  let gen = 0;
  let mouth = false;
  let after = null;
  const cut = (t) => (String(t).match(/[^.!?]+[.!?]*\s*/g) || [String(t)]).map((s) => s.trim()).filter(Boolean);
  // Finds her recorded clip for a sentence, if there is one.
  function clipFor(t) {
    const s = String(t).trim();
    if (!s) return null;
    if (V[s]) return V[s];
    const k = vKeys.find((x) => x.startsWith(s));
    return k ? V[k] : null;
  }
  const mouthOn = () => {
    if (SA && !mouth) {
      mouth = true;
      SA.start();
    }
  };
  const mouthOff = () => {
    if (SA && mouth) {
      mouth = false;
      SA.stop();
    }
  };
  // Stops her voice now and forgets what she was going to say.
  function hush() {
    mouthOff();
    gen++;
    queue = [];
    after = null;
    if (player) {
      player.onended = null;
      player.pause();
      player = null;
    }
  }
  // Plays the next clip in her queue; when the queue ends, runs what was waiting for her to finish.
  function next() {
    const my = gen;
    const clip = queue.shift();
    if (!clip) {
      player = null;
      mouthOff();
      const f = after;
      after = null;
      if (f) f();
      return;
    }
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      ctx = null;
    }
    player = new Audio('/voice/' + clip);
    if (ctx && SA) {
      try {
        ctx.createMediaElementSource(player).connect(SA.input(ctx));
      } catch {
        /* plays without the meter */
      }
    }
    player.onended = () => {
      if (my === gen) next();
    };
    mouthOn();
    player.play().catch(() => {
      if (my === gen) {
        queue = [];
        next();
      }
    });
  }
  // Says some lines with her recorded clips; done runs once she has finished (or at once when muted or silent).
  function say(texts, done) {
    hush();
    queue = speak
      ? texts.flatMap((t) => {
          const w = clipFor(t);
          return w ? [w] : cut(t).map(clipFor).filter(Boolean);
        })
      : [];
    after = done || null;
    next();
  }

  // ===== her chat panel =====
  const launch = el('button', 'sam-launch');
  launch.type = 'button';
  launch.setAttribute('aria-expanded', 'false');
  launch.setAttribute('aria-controls', 'sam');
  launch.setAttribute('aria-label', 'Ask Samantha');
  const lface = el('img');
  lface.dataset.sam = '';
  lface.src = '/sam/smirk-rest.webp';
  lface.alt = '';
  lface.width = 44;
  lface.height = 44;
  launch.append(lface, el('span', null, 'Ask Samantha'));
  const panel = el('section', 'sam');
  panel.id = 'sam';
  panel.hidden = true;
  panel.setAttribute('aria-labelledby', 'sam-name');
  const head = el('header', 'sam__head');
  const face = el('img', 'sam__face');
  face.dataset.sam = '';
  face.src = '/sam/smirk-rest.webp';
  face.alt = '';
  face.width = 48;
  face.height = 48;
  const name = el('div');
  const h2 = el('h2', null, 'Samantha');
  h2.id = 'sam-name';
  const role = el('p', 'sam__role');
  const dot = el('span', 'sam__dot');
  dot.setAttribute('aria-hidden', 'true');
  role.append(dot, document.createTextNode('Your Admin suite guide'));
  name.append(h2, role);
  const vBtn = el('button', 'sam__x sam__voice', 'Voice');
  vBtn.type = 'button';
  vBtn.setAttribute('aria-pressed', 'true');
  vBtn.title = 'Voice on: press to mute';
  const xBtn = el('button', 'sam__x', 'Close');
  xBtn.type = 'button';
  xBtn.setAttribute('aria-label', 'Close Samantha');
  head.append(face, name, vBtn, xBtn);
  const log = el('ol', 'sam__log');
  log.setAttribute('aria-live', 'polite');
  const form = el('form', 'sam__ask');
  const qlab = el('label', 'sr', 'Ask Samantha');
  qlab.htmlFor = 'sam-q';
  const q = el('input');
  q.id = 'sam-q';
  q.maxLength = 300;
  q.autocomplete = 'off';
  q.placeholder = 'Ask me about the Admin suite';
  const send = el('button', null, 'Ask');
  send.type = 'submit';
  form.append(qlab, q, send);
  const fine = el(
    'p',
    'sam__fine',
    "Samantha answers from this Admin suite's help, in your browser. She is not a general AI and sends nothing anywhere.",
  );
  panel.append(head, log, form, fine);

  // Adds one chat bubble from her or from the person.
  function bubble(whoSays, parts) {
    const li = el('li', 'sam__msg sam__msg--' + whoSays);
    parts.forEach((p) => li.append(p));
    log.append(li);
    li.scrollIntoView({ block: 'end', behavior: reduced() ? 'auto' : 'smooth' });
    return li;
  }
  const para = (t) => el('p', null, t);
  // A suggestion button that asks a question or opens a section.
  function chip(title, action) {
    const b = el('button', 'sam__chip', title);
    b.type = 'button';
    b.addEventListener('click', action || (() => ask(title)));
    return b;
  }
  // A row of suggestion buttons.
  function chips(list) {
    const d = el('div', 'sam__chips');
    list.forEach((c) => d.append(c));
    return d;
  }
  // Opens one help section on the Help page (or goes there).
  function openSection(entry) {
    if (S && S.page === 'help') {
      const s = document.getElementById(entry.id);
      if (s) s.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' });
    } else location.href = '/web/help.html#' + entry.id;
  }
  // Answers one question from the Admin suite's help.
  function answer(question) {
    const result = window.LocalAnswers.find(pack, question);
    const { found } = result;
    if (!found.length) {
      const lost = pick(P.lost, 'I could not find that in the manual. Try other words, or pick one of these:');
      say([lost]);
      return [
        para(lost),
        chips(
          ['How do I add a device?', 'How do versions stay in step?', 'Where does the work run?'].map((t) => chip(t)),
        ),
      ];
    }
    const top = found[0];
    say([intro(top.entry.title), top.snippet].concat(found.length > 1 ? ['You might also like:'] : []));
    const out = [para(intro(top.entry.title)), para(top.snippet)];
    const read = el('button', 'sam__read', 'Read the whole section');
    read.type = 'button';
    read.addEventListener('click', () => openSection(top.entry));
    out.push(read, window.LocalAnswers.controls(pack, result, question));
    if (found.length > 1) {
      out.push(para('You might also like:'));
      out.push(chips(found.slice(1).map((f) => chip(f.entry.title, () => openSection(f.entry)))));
    }
    return out;
  }
  // Takes one typed question and adds her answer.
  function ask(text) {
    const t = String(text || '')
      .trim()
      .slice(0, 300);
    if (!t) return;
    bubble('me', [para(t)]);
    bubble('her', answer(t));
  }
  // Shows or hides her chat panel.
  function show(on) {
    panel.hidden = !on;
    launch.hidden = on;
    launch.setAttribute('aria-expanded', String(on));
    if (on) {
      if (!log.children.length) {
        const hi = pick(
          (P.hello || []).filter(
            (x) =>
              !/catch|here is|short version|what you missed|latest|how things went|where things stand|line|harness/i.test(
                x,
              ),
          ),
          'Hi, I am Samantha. Ask me anything about the Admin suite.',
        );
        say([hi]);
        const opts = [chip('How does it fit together?'), chip('How do I add a device?')];
        if (TOURS[S && S.page])
          opts.unshift(
            chip('Walk me through this page', () => {
              show(false);
              walk(S.page);
            }),
          );
        bubble('her', [para(hi), chips(opts)]);
      }
      q.focus();
    } else {
      hush();
      launch.focus();
    }
  }
  launch.addEventListener('click', () => show(true));
  xBtn.addEventListener('click', () => show(false));
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') show(false);
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    ask(q.value);
    q.value = '';
  });
  vBtn.addEventListener('click', () => {
    speak = !speak;
    vBtn.setAttribute('aria-pressed', String(speak));
    vBtn.textContent = speak ? 'Voice' : 'Muted';
    vBtn.title = speak ? 'Voice on: press to mute' : 'Voice off: press to hear her';
    if (!speak) hush();
  });

  // ===== her walks and lessons: one bar at the bottom, a ring on the thing she talks about =====
  let bar = null;
  let ringed = null;
  // Takes the ring off whatever has it.
  function unring() {
    if (ringed) {
      ringed.classList.remove('ring');
      ringed = null;
    }
  }
  // What runs once when the walk now playing ends, however it ends (its last stop, Stop or Esc).
  let onEnd = null;
  // Ends a walk or a lesson.
  function stop() {
    hush();
    unring();
    const end = onEnd;
    onEnd = null;
    if (bar) {
      bar.remove();
      bar = null;
    }
    if (end) end();
  }
  // Plays a list of stops: each has words for her, an optional robot tip and an optional thing to ring; `end` runs
  // once when it is over.
  function play(stops, title, end) {
    stop();
    onEnd = end || null;
    if (!stops.length) return;
    bar = el('div', 'walkbar');
    bar.setAttribute('role', 'dialog');
    bar.setAttribute('aria-label', title);
    const f = el('img');
    f.dataset.sam = '';
    f.src = '/sam/smirk-rest.webp';
    f.alt = 'Samantha';
    f.width = 56;
    f.height = 56;
    const words = el('p');
    const tip = el('span', 'bot-says');
    const botHost = el('span');
    const btns = el('div', 'btns');
    const nextB = el('button', null, 'Next');
    nextB.type = 'button';
    const endB = el('button', 'ghost', 'Stop');
    endB.type = 'button';
    btns.append(nextB, endB);
    bar.append(f, words, botHost, btns);
    document.body.append(bar);
    let i = -1;
    // Shows the next stop, or ends after the last.
    const go = () => {
      i += 1;
      const st = stops[i];
      if (!st) {
        stop();
        return;
      }
      unring();
      if (st.before) st.before();
      words.textContent = st.sam;
      if (st.bot) {
        tip.textContent = 'Robot: ' + st.bot;
        words.append(tip);
      }
      botHost.textContent = '';
      if (Bot && st.bot) Bot.sit(botHost, i === stops.length - 1 ? 'cheer' : 'wave', 52);
      const spot = st.spot ? document.getElementById(st.spot) : null;
      if (spot) {
        ringed = spot;
        spot.classList.add('ring');
        spot.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
      }
      nextB.textContent = i === stops.length - 1 ? 'Done' : 'Next';
      say([st.sam]);
    };
    nextB.addEventListener('click', go);
    endB.addEventListener('click', stop);
    bar.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') stop();
    });
    go();
    nextB.focus();
  }
  // The key that remembers, in this browser, that the person has taken a page's walk.
  const walkedKey = (id) => 'ds.web.walked.' + id;
  // True when the person has taken this page's walk in this browser.
  function walked(id) {
    try {
      return localStorage.getItem(walkedKey(id)) === '1';
    } catch {
      return false;
    }
  }
  // Turns the page's big walk button into the small play button at the top right of its banner. Same id, same spoken
  // name, a tooltip, and a size easy to tap.
  function miniWalk() {
    const b = document.getElementById('walk');
    if (!b || b.classList.contains('walk--mini')) return b;
    b.classList.add('walk--mini');
    b.setAttribute('aria-label', 'Walk me through this page');
    b.title = 'Walk me through this page again';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5v14l11-7z"/></svg>';
    const banner = b.closest('.banner');
    if (banner) banner.classList.add('has-walk-mini');
    return b;
  }
  // Walks the person through one page (ui/webtours.js). The last stop shows the small play button that runs it again;
  // a walk stopped early shrinks the button too and says the same in words.
  function walk(id) {
    const t = TOURS[id];
    if (!t) return;
    let finished = false;
    const last = window.DS_WEB_TOUR_END;
    const stops = t.stops.concat(
      last && document.getElementById('walk')
        ? [
            {
              sam: last.sam,
              bot: last.bot,
              spot: 'walk',
              before: () => {
                finished = true;
                miniWalk();
              },
            },
          ]
        : [],
    );
    play(stops, 'Samantha walks you through ' + t.title, () => {
      try {
        localStorage.setItem(walkedKey(id), '1');
      } catch {
        /* the big button shows again next time */
      }
      const b = miniWalk();
      if (!b) return;
      if (!finished && last && window.Narrate) window.Narrate.announce(last.sam);
      if (!finished && last) b.title = last.sam;
      b.focus();
    });
  }
  // Reads one help section's steps aloud, one at a time; a section with no steps is read whole.
  function lesson(entry) {
    // A long section with no steps is read three sentences at a time, so Next keeps up with the reader.
    const chunks = (t) => {
      const s = t.match(/[^.!?]+[.!?]*\s*/g) || [t];
      const out = [];
      for (let i = 0; i < s.length; i += 3)
        out.push(
          s
            .slice(i, i + 3)
            .join('')
            .trim(),
        );
      return out;
    };
    const steps =
      entry.steps && entry.steps.length
        ? entry.steps.map((s) => ({ sam: s.title + ' ' + s.text, spot: entry.id }))
        : chunks(entry.text).map((t) => ({ sam: t, spot: entry.id }));
    play(steps, 'Lesson: ' + entry.title);
  }

  // Opens her panel with a question already asked (Help's search box).
  function askOpen(q) {
    show(true);
    ask(q);
  }
  // The first visit to a page with a walk offers it once, in a small card by her launcher; ?walk=1 starts it at once.
  function offer() {
    const pg = S && S.page;
    if (!pg || !TOURS[pg]) return;
    if (new URLSearchParams(location.search).get('walk') === '1') {
      setTimeout(() => walk(pg), 400);
      return;
    }
    const key = 'ds.web.walkoffer.' + pg;
    try {
      if (localStorage.getItem(key) || localStorage.getItem('ds.web.walkoffer.off') === '1') return;
      localStorage.setItem(key, '1');
    } catch {
      return;
    }
    const card = el('div', 'walkoffer');
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', 'Show me');
    if (window.Narrate) window.Narrate.announce('New here? I can walk you through ' + TOURS[pg].title + '.');
    const yes = el('button', null, 'Show me');
    yes.type = 'button';
    const no = el('button', 'ghost', 'Not now');
    no.type = 'button';
    const never = el('button', 'linkish', 'Stop offering');
    never.type = 'button';
    card.append(el('p', null, 'New here? I can walk you through ' + TOURS[pg].title + '.'), yes, no, never);
    yes.addEventListener('click', () => {
      card.remove();
      walk(pg);
    });
    no.addEventListener('click', () => card.remove());
    never.addEventListener('click', () => {
      try {
        localStorage.setItem('ds.web.walkoffer.off', '1');
      } catch {
        /* this page only */
      }
      card.remove();
    });
    const banner = document.querySelector('main .banner');
    if (banner) banner.after(card);
    else (document.querySelector('main') || document.body).prepend(card);
  }
  // Samantha talks to me (ui/narrate.js): on Alerts and where I am she names the page, on Guide me she adds its first
  // walk line.
  function where() {
    const pg = S && S.page;
    const t = pg && TOURS[pg];
    if (t && window.Narrate) window.Narrate.where(t.title, t.stops[0] && t.stops[0].sam);
  }
  document.addEventListener('DOMContentLoaded', () => {
    if (S && S.page && walked(S.page)) miniWalk();
    document.body.append(launch, panel);
    offer();
    where();
  });
  // Shows every page's big walk button again (the Account page's button), by forgetting which walks were taken here.
  function walksAgain() {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('ds.web.walked.'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      /* nothing kept */
    }
  }
  window.WebSam = Object.freeze({ say, hush, walk, lesson, show, ask: askOpen, entries, IDS, walksAgain });
})();
