// MISSION BRIEFING.
// Flow: on start, read window.DS_BRIEFINGS (ui/briefings.js, packed from docs/briefings/ by tools/briefing-pack.mjs),
// list the releases newest first and draw the picked one as a crew briefing. Text is drawn as text, never as HTML.
// Works with: ui/briefings.js (the data), ui/app.js (the view and its title), app_info (this build's version, for the
// briefing still named "next"), docs/CODE-STANDARD.md section 4 (what every briefing holds).
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  const TITLES = {
    Summary: ['Mission summary', 'M3 12h4l3-8 4 16 3-8h4'],
    "What's new": ['New systems online', 'M12 3v18M3 12h18'],
    'Changes to earlier features': ['Systems changed', 'M4 7h13l-3-3M20 17H7l3 3'],
    'How it was validated': ['Flight checks', 'M4 12l5 5L20 6'],
    'Quality check': ['Quality control sign-off', 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z'],
    'Known issues': ['Known hazards', 'M12 3l10 18H2zM12 10v5M12 18h.01'],
  };
  let thisVersion = '';
  let picked = 0;

  // Makes an element with an optional class and text.
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Appends one line of briefing text, turning `code` and **bold** into their elements and everything else into text.
  function inline(host, text) {
    const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/);
    for (const p of parts) {
      if (!p) continue;
      if (p.startsWith('`') && p.endsWith('`')) host.append(el('code', '', p.slice(1, -1)));
      else if (p.startsWith('**') && p.endsWith('**')) host.append(el('strong', '', p.slice(2, -2)));
      else host.append(document.createTextNode(p));
    }
  }

  // Draws one section's text: lines starting "- " become a list, other lines join into paragraphs.
  function body(text) {
    const box = el('div', 'brief__body');
    let list = null;
    let para = [];
    const flush = () => {
      if (para.length) {
        const p = el('p');
        inline(p, para.join(' '));
        box.append(p);
        para = [];
      }
    };
    for (const line of text.split('\n')) {
      const t = line.trim();
      if (t.startsWith('- ')) {
        flush();
        if (!list) {
          list = el('ul');
          box.append(list);
        }
        const li = el('li');
        inline(li, t.slice(2));
        list.append(li);
      } else if (!t) {
        flush();
        list = null;
      } else {
        list = null;
        para.push(t);
      }
    }
    flush();
    return box;
  }

  // The version a briefing names: its own, or this build's for the one still called "next".
  const label = (b) => (b.version === 'next' ? (thisVersion ? 'v' + thisVersion : 'This release') : 'v' + b.version);

  // Draws the list of releases on the left, with the picked one marked.
  function drawList(list) {
    const host = $('brief-list');
    host.textContent = '';
    list.forEach((b, i) => {
      const btn = el('button', 'brief__item');
      btn.type = 'button';
      if (i === picked) btn.setAttribute('aria-current', 'true');
      btn.append(
        el('span', 'brief__ver', label(b)),
        el('span', 'brief__code', b.codename),
        el('span', 'brief__date', b.date),
      );
      btn.addEventListener('click', () => {
        picked = i;
        drawList(list);
        drawDoc(list[i]);
      });
      host.append(btn);
    });
  }

  // Draws one briefing as a crew briefing: header with version, codename and stardate, then the six sections.
  function drawDoc(b) {
    const doc = $('brief-doc');
    doc.textContent = '';
    const top = el('header', 'brief__top');
    top.append(el('p', 'brief__kicker', 'Mission briefing // DreamSuite Harness Studio'));
    top.append(el('h3', 'brief__title', label(b) + ' // ' + b.codename));
    const meta = el('p', 'brief__meta');
    meta.append(el('span', '', 'Stardate ' + b.date), el('span', '', 'Follows ' + b.base.slice(0, 7)));
    top.append(meta, el('span', 'brief__stamp', 'Cleared for launch'));
    doc.append(top);
    const grid = el('div', 'brief__grid');
    // The summary spans the page; the other five flow down two balanced columns, so no panel leaves a hole.
    for (const [name, [title, icon]] of Object.entries(TITLES)) {
      const sec = el(
        'section',
        'brief__sec brief__sec--' +
          name
            .split(' ')[0]
            .toLowerCase()
            .replace(/[^a-z]/g, ''),
      );
      const h = el('h4', 'brief__h');
      h.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icon + '"/></svg>';
      h.append(document.createTextNode(title));
      sec.append(h, body(b.sections[name] || ''));
      if (name === 'Quality check') {
        const sign = el('p', 'brief__sign');
        const img = el('img');
        img.src = 'bot/thumb.webp';
        img.alt = 'Helper robot, thumbs up';
        sign.append(img, el('span', '', 'Signed off by the deck chief'));
        sec.append(sign);
      }
      if (name === 'Summary') {
        sec.classList.add('brief__sum');
        doc.append(sec);
      } else grid.append(sec);
    }
    doc.append(grid);
  }

  // Loads the briefings and this build's version, then draws the newest.
  async function start() {
    const list = Array.isArray(window.DS_BRIEFINGS) ? window.DS_BRIEFINGS : [];
    if (!list.length) {
      $('brief-doc').append(el('p', 'hint', 'No briefings in this build.'));
      return;
    }
    if (invoke) {
      try {
        const a = await invoke('app_info');
        thisVersion = a && a.app_version ? a.app_version : '';
      } catch (e) {
        thisVersion = '';
      }
    }
    drawList(list);
    drawDoc(list[picked]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
