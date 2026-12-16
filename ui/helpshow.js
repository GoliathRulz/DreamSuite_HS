// helpshow.js - SHOW ME, PLAY LESSON, READ IT TO ME AND THE SHORT VIEW IN HELP. Adds, under the heading of each help
// section about a screen, a Show me button that opens the app on that screen and plays its walk (index.html?walk=, the
// walks in ui/walks.js), and under each section with steps a Play lesson button that opens the app with Samantha
// teaching it one step at a time (index.html?train=, SamStage.train). Every section gets Read it to me: Samantha reads
// what is open on the page in her recorded voice, sentence by sentence, marking the sentence she is on, with Pause and
// Stop. Every part with an In short summary keeps the summary in view and folds the rest under Show details; search
// and print open the folds. Built with DOM calls and textContent only.
// Flow: DOMContentLoaded -> for each .doc section: add the buttons that fit, fold each long part behind its summary.
// Works with: ui/help.html, ui/walks.js (which screens have a walk), tools/help-pack.mjs (the same rule for steps),
// ui/voice/lines.js (her clips, recorded by tools/samantha-voice.mjs from the same sentences), ui/help.js (search),
// ui/demo.js (?walk=) and ui/app.js (?train=), tools/help-shape.mjs (the checks on summaries, pictures and clips).
'use strict';
(() => {
  // Which screen each help section is about (only screens with a walk in ui/walks.js get a button).
  const SCREEN = {
    'm-dashboard': 'home',
    'm-find': 'home',
    'm-sections': 'home',
    'm-update': 'home',
    'm-agentkeys': 'keys',
    'm-team': 'team',
    'm-crew': 'team',
    'm-lock': 'settings',
    'm-speech': 'settings',
    'm-rust': 'settings',
    'm-engine': 'setup',
    'm-initiate': 'setup',
    'm-missions': 'missions',
    'm-carriers': 'missions',
    'm-contracts': 'missions',
    'm-mtrain': 'missions',
    'm-tech': 'tech',
    'm-data': 'data',
    'm-vropt': 'vr',
    'm-a3dclient': 'a3d',
    'm-ctrain': 'team',
    'm-console': 'runs',
    'm-rstudio': 'rules',
    'm-mrules': 'rules',
    'm-briefing': 'brief',
    'm-webadmin': 'admin',
    'm-webput': 'admin',
    'm-devices': 'admin',
    'm-safety': 'sec',
    'm-badges': 'sec',
    'm-logs': 'runs',
    'u-first-start': 'setup',
    'u-the-setup-wizard': 'setup',
    'u-the-studio-at-a-glance': 'home',
    'u-search-filters-and-pages': 'home',
    'u-the-sections': 'home',
    'u-the-amazing3d-studio-on-your-computer': 'a3d',
    'u-initiate-setup-project': 'setup',
    'u-vr-is-optional': 'vr',
    'u-the-key-vault': 'keys',
    'u-letting-your-agents-use-your-keys': 'keys',
    'u-the-screen-lock': 'settings',
    'u-samantha-s-speech-engine': 'settings',
    'u-rust-and-cargo': 'settings',
    'u-updates': 'home',
    'u-how-the-app-keeps-you-safe': 'sec',
  };
  // Makes one link that looks like a small button.
  function link(text, href, label) {
    const a = document.createElement('a');
    a.className = 'showme';
    a.href = href;
    a.textContent = text;
    a.setAttribute('aria-label', label);
    return a;
  }
  // Adds the buttons that fit under each section's heading.
  function add() {
    const W = window.DS_SCREEN_WALKS || {};
    document.querySelectorAll('.doc section[id]').forEach((s) => {
      const h = s.querySelector('h2');
      if (!h) return;
      const title = h.textContent;
      const row = document.createElement('p');
      row.className = 'showme-row';
      const v = SCREEN[s.id];
      if (v && W[v])
        row.append(
          link('Show me', 'index.html?walk=' + encodeURIComponent(v), 'Show me ' + W[v].title + ' in the app'),
        );
      // A section with step headings is a lesson (tools/help-pack.mjs), unless it is a manual chapter
      // (data-steps="no").
      if (s.querySelector('h3') && s.dataset.steps !== 'no')
        row.append(
          link(
            'Play lesson',
            'index.html?train=' + encodeURIComponent(s.id),
            'Play the lesson ' + title + ' with Samantha',
          ),
        );
      row.append(readButton(s, title));
      h.after(row);
      fold(s);
    });
    window.addEventListener('beforeprint', () =>
      document.querySelectorAll('details.more').forEach((d) => (d.open = true)),
    );
  }

  // THE SHORT VIEW. Words a part may have before its details fold away behind its In short summary.
  const FOLD_WORDS = 80;
  // Counts the words in a list of nodes.
  const words = (nodes) => nodes.reduce((n, x) => n + (x.textContent.match(/\S+/g) || []).length, 0);
  // Folds each part of a section (the section's top, then each h3 part) that has an In short summary and more than
  // FOLD_WORDS words after it: the summary stays, the rest goes in a Show details fold.
  function fold(s) {
    const parts = [[]];
    Array.from(s.children).forEach((n) => {
      if (n.tagName === 'H2' || n.classList.contains('showme-row')) return;
      if (n.tagName === 'H3') parts.push([]);
      parts[parts.length - 1].push(n);
    });
    parts.forEach((nodes) => {
      let i = nodes.findIndex((n) => n.classList && n.classList.contains('in-short'));
      const short = i >= 0;
      if (!short) i = gist(nodes);
      if (i < 0) return;
      // A picture right after the summary stays in view with it.
      while (nodes[i + 1] && nodes[i + 1].tagName === 'FIGURE') i++;
      const rest = nodes.slice(i + 1);
      if (!rest.length || (short && words(rest) <= FOLD_WORDS)) return;
      const d = document.createElement('details');
      d.className = 'more';
      const sum = document.createElement('summary');
      sum.textContent = 'Show details';
      d.append(sum);
      nodes[i].after(d);
      rest.forEach((n) => d.append(n));
      d.addEventListener('toggle', () => (sum.textContent = d.open ? 'Hide details' : 'Show details'));
    });
  }
  // Words a first sentence may have to stand as its part's gist.
  const GIST_WORDS = 35;
  // The first whole sentence of a text: it ends at . ! or ? followed by a space or the end, never inside quotes or
  // brackets and never at an ellipsis. Returns a match-like [text] or null.
  function firstSentence(t) {
    const re = /[.!?]+(\s+|$)/g;
    for (let m = re.exec(t); m; m = re.exec(t)) {
      const head = t.slice(0, m.index + m[0].length);
      const quotes = (head.match(/["\u201c\u201d]/g) || []).length;
      const open = (head.match(/\(/g) || []).length - (head.match(/\)/g) || []).length;
      if (quotes % 2 === 0 && open === 0 && !/\.\.\.\s*$/.test(head) && head.trim()) return [head];
    }
    return null;
  }
  // A part with no In short summary and more than FOLD_WORDS words: its first paragraph's first sentence becomes the
  // gist, kept in view, and the rest of that paragraph moves to a paragraph of its own (a page range moves it, so
  // every tag stays whole). Returns the gist's place in the part, or -1 when the part is short or its first sentence
  // is too long.
  function gist(nodes) {
    if (words(nodes) <= FOLD_WORDS) return -1;
    const i = nodes.findIndex((n) => n.tagName === 'P');
    if (i < 0) return -1;
    const p = nodes[i];
    const whole = p.textContent;
    const m = firstSentence(whole);
    if (!m || (m[0].match(/\S+/g) || []).length > GIST_WORDS) return -1;
    if (whole.slice(m[0].length).trim()) {
      const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      let pos = 0;
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        if (pos + t.data.length >= m[0].length) {
          const r = document.createRange();
          r.setStart(t, m[0].length - pos);
          r.setEnd(p, p.childNodes.length);
          const rest = document.createElement('p');
          rest.append(r.extractContents());
          p.after(rest);
          nodes.splice(i + 1, 0, rest);
          break;
        }
        pos += t.data.length;
      }
    }
    p.classList.add('gist');
    return i;
  }
  // Opens every fold in a section (search answers and links to it).
  window.HelpFolds = {
    open: (s) => s && s.querySelectorAll('details.more').forEach((d) => (d.open = true)),
  };

  // READ IT TO ME. Her clips by sentence, as tools/samantha-voice.mjs recorded them from this page.
  const V = (window.SAMANTHA_VOICE && window.SAMANTHA_VOICE.lines) || {};
  const vKeys = Object.keys(V);
  // The clip for one sentence, or null when none was recorded.
  function clipFor(t) {
    if (!t) return null;
    if (V[t]) return V[t];
    const k = vKeys.find((x) => x.startsWith(t));
    return k ? V[k] : null;
  }
  // The blocks she reads in a section, in page order: what is visible now (a closed fold is skipped), never a command
  // box and never the buttons row. A block that holds other blocks is read for its own text only.
  const BLOCKS = 'p, dd, dt, li, blockquote, h3';
  // Lists the blocks of section s that Samantha reads now, in page order.
  function blocks(s) {
    return Array.from(s.querySelectorAll(BLOCKS)).filter((n) => {
      if (n.closest('.showme-row')) return false;
      const d = n.closest('details.more');
      return !d || d.open;
    });
  }
  // The text nodes of a block that belong to it and not to a block inside it or a command box.
  function ownText(b) {
    const out = [];
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT, {
      acceptNode: (t) => {
        const p = t.parentElement;
        if (p.closest('pre')) return NodeFilter.FILTER_REJECT;
        const inner = p.closest(BLOCKS);
        return inner === b ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    for (let t = w.nextNode(); t; t = w.nextNode()) out.push(t);
    return out;
  }
  // Each sentence of a block with its clip and the range of the page it covers (for the mark).
  function sentences(b) {
    const nodes = ownText(b);
    const whole = nodes.map((t) => t.data).join('');
    const out = [];
    let from = 0;
    (whole.match(/[^.!?]+[.!?]*\s*/g) || []).forEach((raw) => {
      const start = whole.indexOf(raw, from);
      from = start + raw.length;
      const said = raw.replace(/\s+/g, ' ').trim();
      const clip = clipFor(said);
      if (!said || !clip) return;
      out.push({ clip, range: rangeOf(nodes, start, start + raw.trimEnd().length), block: b });
    });
    return out;
  }
  // A page range from character positions across a block's own text nodes.
  function rangeOf(nodes, a, z) {
    const r = document.createRange();
    let pos = 0;
    let set = false;
    for (const t of nodes) {
      const end = pos + t.data.length;
      if (!set && a <= end) {
        r.setStart(t, Math.max(0, a - pos));
        set = true;
      }
      if (set && z <= end) {
        r.setEnd(t, Math.max(0, z - pos));
        return r;
      }
      pos = end;
    }
    return r;
  }
  // What is being read now: the queue, the player, the button that started it.
  const R = { queue: [], player: null, btn: null, stop: null, paused: false };
  const canMark = typeof Highlight === 'function' && window.CSS && CSS.highlights;
  // Marks the sentence being read (the page's Highlight list where the browser has it, else the whole block).
  function mark(item) {
    document.querySelectorAll('.reading').forEach((n) => n.classList.remove('reading'));
    if (canMark) CSS.highlights.delete('ds-read');
    if (!item) return;
    if (canMark) CSS.highlights.set('ds-read', new Highlight(item.range));
    else item.block.classList.add('reading');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    item.block.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }
  // Stops reading and puts the buttons back.
  function stop() {
    if (R.player) {
      R.player.onended = null;
      R.player.pause();
    }
    R.player = null;
    R.queue = [];
    R.paused = false;
    mark(null);
    if (R.btn) {
      R.btn.textContent = 'Read it to me';
      R.btn.setAttribute('aria-pressed', 'false');
    }
    if (R.stop) R.stop.hidden = true;
    R.btn = null;
  }
  // Plays the next sentence in the queue.
  function next() {
    const item = R.queue.shift();
    if (!item) return stop();
    mark(item);
    R.player = new Audio('voice/' + item.clip);
    R.player.onended = next;
    R.player.play().catch(stop);
  }
  // The Read it to me button of one section, with its Stop button beside it.
  function readButton(s, title) {
    const wrap = document.createElement('span');
    wrap.className = 'readme';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'showme';
    b.textContent = 'Read it to me';
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', 'Read ' + title + ' to me, with Samantha');
    const st = document.createElement('button');
    st.type = 'button';
    st.className = 'showme';
    st.textContent = 'Stop';
    st.hidden = true;
    st.setAttribute('aria-label', 'Stop reading');
    st.addEventListener('click', stop);
    b.addEventListener('click', () => {
      if (R.btn === b) {
        if (R.paused) {
          R.paused = false;
          b.textContent = 'Pause';
          if (R.player) R.player.play().catch(stop);
          else next();
        } else {
          R.paused = true;
          b.textContent = 'Resume';
          if (R.player) R.player.pause();
        }
        return;
      }
      stop();
      R.queue = blocks(s).flatMap(sentences);
      if (!R.queue.length) return;
      R.btn = b;
      R.stop = st;
      b.textContent = 'Pause';
      b.setAttribute('aria-pressed', 'true');
      st.hidden = false;
      next();
    });
    wrap.append(b, st);
    return wrap;
  }
  window.addEventListener('pagehide', stop);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add);
  else add();
})();
