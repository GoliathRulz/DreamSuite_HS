// The help page's search: Avalon, the kit's own offline engine (ui/avalon/, copied by tools/sync-kit.mjs). Each
// <section> on the page is one entry: its id, its heading, its words and its data-words. Opening an answer scrolls to
// that section and marks it. No network, no storage (no memory is handed in, so it learns nothing), no HTML strings.
// Flow: typing in the search runs Avalon over the page's sections; open scrolls to the answer; the chat asks the same
// search and Samantha reads the answer with her recorded voice.
// Works with: ui/help.html, ui/avalon/, ui/voice/lines.js, ui/persona.js.
'use strict';
(() => {
  const A = window.Avalon;
  const root = document.getElementById('ask');
  if (!A || !root || typeof A.mount !== 'function') return;
  const sections = Array.from(document.querySelectorAll('.doc section[id]'));
  const entries = sections.map((s) => {
    const h = s.querySelector('h2');
    // Code in <pre> stays on the page and out of the search's words (Samantha never reads a command aloud).
    const body = Array.from(s.querySelectorAll('p, dd, dt, li, blockquote'))
      .filter((n) => !n.closest('.showme-row'))
      .map((n) => {
        const c = n.cloneNode(true);
        c.querySelectorAll('pre').forEach((x) => x.remove());
        return c.textContent;
      })
      .join(' ');
    return {
      id: s.id,
      title: h ? h.textContent : s.id,
      text: body,
      keywords: (
        (s.dataset.words || '') +
        (s.id === 'u-vr-is-optional' ? ' orbit lab webxr signal relay docking school headset vr test yard' : '')
      )
        .split(' ')
        .filter(Boolean),
      ref: s.id,
    };
  });
  let lit = null;
  // Scrolls to a help section and marks it as the answer.
  function open(entry) {
    const s = document.getElementById(entry.ref || entry.id);
    if (!s) return;
    if (lit) lit.classList.remove('hit');
    if (window.HelpFolds) window.HelpFolds.open(s);
    s.classList.add('hit');
    lit = s;
    s.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
  }
  const synonyms = {
    key: ['keys', 'vault'],
    log: ['logs', 'runs'],
    remove: ['uninstall'],
    agent: ['agents'],
    rhe: ['reactive'],
    error: ['trouble'],
    workspace: ['folder', 'drive'],
    chart: ['charts', 'graph'],
    gate: ['kpi', 'pass', 'fail'],
    optional: ['addon', 'extras', 'install'],
  };
  A.mount(root, {
    entries,
    synonyms,
    label: 'Search the help',
    placeholder: 'Ask, for example: where do my keys go',
    empty: 'Nothing in the help answers that yet. Try other words.',
    onOpen: (entry) => open(entry),
  });

  // DIAGRAM BOXES. Each box names its section in data-step; clicking it (or Enter or Space on it) opens a small card
  // with the section's title and first paragraph and a button to read all of it. Built with DOM calls and textContent
  // only.
  let pop = null;
  let popFrom = null;
  // Closes the flow chart step popup, optionally going back.
  function closePop(back) {
    if (!pop) return;
    pop.remove();
    pop = null;
    document.querySelectorAll('.fig [data-step].on').forEach((n) => n.classList.remove('on'));
    if (back && popFrom) popFrom.focus();
    popFrom = null;
  }
  // Opens the popup that explains one flow chart box.
  function openPop(node) {
    const sec = document.getElementById(node.dataset.step);
    if (!sec) return;
    closePop(false);
    const h = sec.querySelector('h2');
    const first = sec.querySelector('p');
    pop = document.createElement('div');
    pop.className = 'step-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', h ? h.textContent : 'Step');
    const t = document.createElement('h3');
    t.textContent = h ? h.textContent : '';
    const p = document.createElement('p');
    p.textContent = first ? first.textContent : '';
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'step-pop__go';
    go.textContent = 'Read the full explanation';
    go.addEventListener('click', () => {
      closePop(false);
      open({ id: sec.id });
    });
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'step-pop__x';
    x.setAttribute('aria-label', 'Close');
    x.textContent = '\u00d7';
    x.addEventListener('click', () => closePop(true));
    pop.append(x, t, p, go);
    document.body.append(pop);
    node.classList.add('on');
    popFrom = node;
    place();
    go.focus({ preventScroll: true });
  }
  // The card follows its box as the page scrolls, and closes once the box is out of sight.
  function place() {
    if (!pop || !popFrom) return;
    const r = popFrom.getBoundingClientRect();
    const w = pop.offsetWidth;
    const ph = pop.offsetHeight;
    if (r.bottom < 0 || r.top > window.innerHeight) {
      closePop(false);
      return;
    }
    const left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), window.innerWidth - w - 12);
    let top = r.bottom + 10;
    if (top + ph > window.innerHeight - 12) top = Math.max(12, r.top - ph - 10);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }
  document.querySelectorAll('.fig [data-step]').forEach((node) => {
    const sec = document.getElementById(node.dataset.step);
    if (!sec) return;
    const h = sec.querySelector('h2');
    node.setAttribute('tabindex', '0');
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', (h ? h.textContent : 'Step') + ': what it does');
    node.addEventListener('click', (e) => {
      e.stopPropagation();
      openPop(node);
    });
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openPop(node);
      }
    });
  });
  document.querySelectorAll('.fig').forEach((f) => {
    if (!f.querySelector('[data-step]')) return;
    const tip = document.createElement('p');
    tip.className = 'tap';
    tip.textContent = 'Click any box to see what it does.';
    f.append(tip);
  });
  document.addEventListener('click', (e) => {
    if (pop && !pop.contains(e.target)) closePop(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pop) closePop(true);
  });
  // Esc with nothing open leaves Help for the section the user came from, like the Back button. It runs first
  // (capture) so an Esc that closes a box or Samantha's chat never also leaves the page.
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || pop) return;
      const chat = document.getElementById('sam');
      if (chat && !chat.hidden) return;
      if (e.target.closest && e.target.closest('input, textarea, select')) return;
      location.href = 'index.html#back';
    },
    true,
  );
  // The Back button returns to the section the user came from (app.js reads #back).
  // It moves to the top of the side column, which stays in view at any scroll.
  document.querySelectorAll('a.back').forEach((a) => {
    a.setAttribute('href', 'index.html#back');
    a.lastChild.textContent = 'Back to the app';
    const side = document.querySelector('.side');
    if (side) side.prepend(a);
  });
  window.addEventListener('resize', place);
  document.addEventListener('scroll', place, { passive: true, capture: true });

  // SAMANTHA: a chat over the same entries and the same engine. Each answer is the best matching section's most fitting
  // sentences, with a button to read all of it and up to two more to look at. Text only, built with DOM calls; nothing
  // leaves the page and nothing is kept after it closes.
  const pack = A.build(entries, { synonyms });
  const sam = document.getElementById('sam');
  const launch = document.getElementById('sam-launch');
  const log = document.getElementById('sam-log');
  const q = document.getElementById('sam-q');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!sam || !launch || !log || !q || typeof A.build !== 'function' || typeof A.ask !== 'function') return;
  // HER VOICE. The sentences of this page and a few fixed phrases were spoken once ahead of time in the standard voice
  // (tools/samantha-voice.mjs) and ship as clips in ui/voice/. When the optional speech engine is installed and on,
  // anything without a clip is spoken by the engine inside the app (offline, same voice); the next sentence is made
  // while the one before plays. The speaker button mutes her; nothing is kept after the page closes.
  const V = window.SAMANTHA_VOICE && window.SAMANTHA_VOICE.lines ? window.SAMANTHA_VOICE.lines : {};
  const vKeys = Object.keys(V);
  const vBtn = document.getElementById('sam-voice');
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  let engine = false;
  let speak = true;
  let queue = [];
  let player = null;
  let src = null;
  let ctx = null;
  let gen = 0;
  const cut = (t) => (String(t).match(/[^.!?]+[.!?]*\s*/g) || [String(t)]).map((s) => s.trim()).filter(Boolean);
  const bare = (t) =>
    String(t)
      .trim()
      .replace(/^\.\.\./, '')
      .replace(/\.\.\.$/, '')
      .trim();
  // Finds her recorded clip for a sentence, if there is one.
  function clipFor(t) {
    const s = bare(t);
    if (!s) return null;
    if (V[s]) return V[s];
    const k = vKeys.find((x) => x.startsWith(s));
    return k ? V[k] : null;
  }
  // her mouth moves with the sound (avatar.js): every clip and made sentence plays through its meter
  const SA = window.SamAvatar;
  let mouth = false;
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
  const out = () => (SA ? SA.input(ctx) : ctx.destination);
  // Stops her voice now and empties what she was going to say.
  function hush() {
    mouthOff();
    gen++;
    queue = [];
    if (player) {
      player.onended = null;
      player.pause();
      player = null;
    }
    if (src) {
      src.onended = null;
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
      src = null;
    }
  }
  // Asks the speech engine for one sentence's audio, once.
  function made(item) {
    if (!item.p) {
      ctx = ctx || new AudioContext();
      item.p = invoke('speech_say', { text: item.text }).then((b) =>
        ctx.decodeAudioData(b instanceof ArrayBuffer ? b : new Uint8Array(b).buffer),
      );
      item.p.catch(() => {});
    }
    return item.p;
  }
  // Plays the next clip or spoken sentence in her queue.
  function next() {
    const my = gen;
    const item = queue.shift();
    if (!item) {
      player = null;
      mouthOff();
      return;
    }
    if (item.text) made(item);
    if (queue[0] && queue[0].text) made(queue[0]);
    if (item.clip) {
      ctx = ctx || new AudioContext();
      player = new Audio('voice/' + item.clip);
      try {
        ctx.createMediaElementSource(player).connect(out());
      } catch {
        /* plays without the meter */
      }
      player.onended = next;
      mouthOn();
      player.play().catch(() => {
        player = null;
        queue = [];
        mouthOff();
      });
      return;
    }
    made(item)
      .then((buf) => {
        if (my !== gen) return;
        src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(out());
        src.onended = () => {
          src = null;
          if (my === gen) next();
        };
        mouthOn();
        src.start();
      })
      .catch(() => {
        if (my === gen) next();
      });
  }
  // Says some lines, using recorded clips and the engine for the rest.
  function say(texts) {
    hush();
    if (!speak) return;
    queue = texts.flatMap((t) => {
      const whole = clipFor(t);
      if (whole) return [{ clip: whole }];
      return cut(t)
        .map((s) => {
          const c = clipFor(s);
          return c ? { clip: c } : engine && bare(s) ? { text: bare(s) } : null;
        })
        .filter(Boolean);
    });
    next();
  }
  // Shows the chat button once the page and voice are ready.
  function showButton() {
    if (!vBtn || !vBtn.hidden) return;
    vBtn.hidden = false;
    vBtn.addEventListener('click', () => {
      speak = !speak;
      vBtn.setAttribute('aria-pressed', String(speak));
      vBtn.title = speak ? 'Voice on: click to mute' : 'Voice off: click to hear her';
      if (!speak) hush();
    });
  }
  if (vKeys.length) showButton();
  if (invoke)
    invoke('speech_status')
      .then((s) => {
        engine = !!(s && s.chosen && s.installed);
        if (engine) showButton();
      })
      .catch(() => {});
  // Adds one chat bubble, hers or the user's, and scrolls to it.
  function bubble(who, parts) {
    const li = document.createElement('li');
    li.className = 'sam__msg sam__msg--' + who;
    parts.forEach((p) => li.append(p));
    log.append(li);
    log.scrollTop = log.scrollHeight;
    return li;
  }
  const para = (t) => {
    const p = document.createElement('p');
    p.textContent = t;
    return p;
  };
  // Makes a reply chip that opens a help section.
  function chip(title, entry) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sam__chip';
    b.textContent = title;
    b.addEventListener('click', () => (entry ? open(entry) : ask(title)));
    return b;
  }
  // Wraps reply chips in one row.
  function chips(list) {
    const d = document.createElement('div');
    d.className = 'sam__chips';
    list.forEach((c) => d.append(c));
    return d;
  }
  // her personality (persona.js): hellos, lost lines, the cocky line, treats and cat jokes, all recorded ahead
  const P = window.SAMANTHA_PERSONA || { hello: [], lost: [], cocky: [], treats: [], cats: [] };
  const pick = (list, fallback) => (list.length ? list[Math.floor(Math.random() * list.length)] : fallback);
  const LOST0 = 'I could not find that in the manual. Try other words, or pick one of these:';
  const HELLO0 =
    'Hi, I am Samantha. Ask me anything about DreamSuite Harness Studio: setup, your keys, the workspace, the charts or what Harness Engineering is.';
  let sinceCocky = 3;
  let lastExtra = '';
  // Cat jokes are rare so they stay special: at most one a chat, only after a few answers, and none within 30 minutes
  // of the last one.
  let answers = 0;
  let jokedHere = false;
  const JOKE_GAP_MS = 30 * 60 * 1000;
  const jokeDue = () => {
    if (jokedHere || answers < 4) return false;
    let last = 0;
    try {
      last = Number(localStorage.getItem('samantha.jokeAt')) || 0;
    } catch {
      /* storage off: one a chat */
    }
    return Date.now() - last > JOKE_GAP_MS;
  };
  const jokeTold = () => {
    jokedHere = true;
    try {
      localStorage.setItem('samantha.jokeAt', String(Date.now()));
    } catch {
      /* storage off */
    }
  };
  // Answers a question from the best matching help sections.
  // The app's own glossary, read from this page's Glossary section, for "what is" questions (glossary.js).
  window.HELP_GLOSSARY = Array.from(document.querySelectorAll('#m-glossary dl.gloss dt')).map((dt) => ({
    term: dt.textContent.trim(),
    meaning: dt.nextElementSibling ? dt.nextElementSibling.textContent.trim() : '',
  }));
  // Answers one question: a glossary word first, else the best manual section.
  function answer(question) {
    const g = window.Glossary ? window.Glossary.answer(question) : null;
    if (g) {
      say([g.lead, g.meaning]);
      const read = document.createElement('button');
      read.type = 'button';
      read.className = 'sam__read';
      read.textContent = 'Open the glossary';
      const sec = entries.find((x) => x.id === 'm-glossary');
      if (sec) read.addEventListener('click', () => open(sec));
      return [para(g.lead), para(g.meaning)].concat(sec ? [read] : []);
    }
    const result = window.LocalAnswers.find(pack, question);
    const { found } = result;
    if (!found.length) {
      const lost = pick(P.lost, LOST0);
      say([lost]);
      return [
        para(lost),
        chips(['Where do my keys go?', 'Set it up', 'Gate health', 'Move my workspace'].map((t) => chip(t))),
      ];
    }
    const top = found[0];
    // Now and then, when the answer is clear cut (the best match well ahead of the next), she gets a little cocky.
    sinceCocky += 1;
    answers += 1;
    const clear = found.length === 1 || top.matched > found[1].matched || top.score >= found[1].score * 1.5;
    // at most one extra line every few answers: the cocky line after a clear-cut answer, else a treat or a cat joke
    let extra = '';
    if (sinceCocky >= 3) {
      const r = Math.random();
      if (clear && r < 0.2) extra = pick(P.cocky, '');
      else if (r < 0.3) extra = pick(P.treats, '');
      else if (jokeDue() && r < 0.4) {
        extra = pick(P.cats, '');
        if (extra) jokeTold();
      }
      if (extra === lastExtra) extra = '';
      if (extra) {
        sinceCocky = 0;
        lastExtra = extra;
      }
    }
    say(
      ['Here is what the manual says in "' + top.entry.title + '":', top.snippet]
        .concat(found.length > 1 ? ['You might also like:'] : [])
        .concat(extra ? [extra] : []),
    );
    const out = [para('Here is what the manual says in "' + top.entry.title + '":'), para(top.snippet)];
    if (extra) {
      const c = para(extra);
      c.classList.add('sam__cocky');
      out.push(c);
    }
    const read = document.createElement('button');
    read.type = 'button';
    read.className = 'sam__read';
    read.textContent = 'Read the whole section';
    read.addEventListener('click', () => open(top.entry));
    out.push(read, window.LocalAnswers.controls(pack, result, question));
    if (found.length > 1) {
      out.push(para('You might also like:'));
      out.push(chips(found.slice(1).map((f) => chip(f.entry.title, f.entry))));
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
    const typing = bubble('her', [
      Object.assign(document.createElement('span'), { className: 'sam__typing', textContent: '' }),
    ]);
    typing.setAttribute('aria-label', 'Samantha is typing');
    setTimeout(
      () => {
        typing.remove();
        bubble('her', answer(t));
      },
      reduced ? 0 : 450,
    );
  }
  // Shows or hides the chat panel.
  function show(on) {
    sam.hidden = !on;
    launch.hidden = on;
    launch.setAttribute('aria-expanded', String(on));
    if (on) {
      // Help has no catch-up, so only the greetings that do not promise one.
      const hi = pick(
        P.hello.filter(
          (x) => !/catch|here is|short version|what you missed|latest|how things went|where things stand/i.test(x),
        ),
        HELLO0,
      );
      if (!log.children.length) say([hi]);
      if (!log.children.length)
        bubble('her', [
          para(hi),
          chips(['How do I set it up?', 'Where do my keys go?', 'What is RHE?'].map((t) => chip(t))),
        ]);
      q.focus();
    } else {
      hush();
      launch.focus();
    }
  }
  launch.addEventListener('click', () => show(true));
  document.getElementById('sam-close').addEventListener('click', () => show(false));
  sam.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') show(false);
  });
  if (location.hash === '#samantha') show(true);
  document.getElementById('sam-form').addEventListener('submit', (e) => {
    e.preventDefault();
    ask(q.value);
    q.value = '';
  });
})();
