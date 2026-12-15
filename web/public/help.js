// help.js - runs the Admin suite's Help (help.html): draws the web Admin's own sections of the app's manual from the
// help pack (window.HELP_PACK, made from ui/help.html, so every sentence is one Samantha's voice was recorded from),
// each with its steps and a Play lesson button that has Samantha read it aloud one step at a time (WebSam.lesson).
// Flow: DOMContentLoaded -> draw the contents and the sections -> open the section named in the address (#m-...).
// Works with: web/public/help.html, websam.js (the section list and the lesson player), ui/help-pack.js.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = window.Suite.el;
  // Draws every Admin suite section with its lesson button.
  function draw() {
    const W = window.WebSam; const H = window.HELP_PACK;
    if (!W || !H) return;
    const list = W.IDS.map((id) => H.entries.find((e) => e.id === id)).filter(Boolean);
    $('hp-toc').replaceChildren(...list.map((e) => { const li = el('li'); const a = el('a', 'ghost', e.title); a.href = '#' + e.id; li.append(a); return li; }));
    $('hp-doc').replaceChildren(...list.map((e) => {
      const s = el('section', 'panel gap'); s.id = e.id;
      const h = el('h2'); h.append(document.createTextNode(e.title));
      const play = el('button', 'ghost', 'Play lesson'); play.type = 'button'; play.addEventListener('click', () => W.lesson(e));
      s.append(h, play);
      if (e.steps && e.steps.length) {
        const lead = e.text.slice(0, Math.max(0, e.text.indexOf(e.steps[0].title))).trim();
        if (lead) s.append(el('p', null, lead));
        for (const st of e.steps) { const d = el('div', 'lesson'); d.append(el('h4', null, st.title), el('p', null, st.text)); s.append(d); }
      } else s.append(el('p', null, e.text));
      return s;
    }));
    const want = location.hash.slice(1);
    if (want && document.getElementById(want)) document.getElementById(want).scrollIntoView();
  }
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('help'));
  document.addEventListener('DOMContentLoaded', draw);
})();
