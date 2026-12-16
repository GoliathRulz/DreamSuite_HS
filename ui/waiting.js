// WAITING ON YOU, ON THIS PC. When this PC is linked to a web Admin, each sync brings what waits on its person there
// (handoffs, tickets waiting on their answer or assigned to them, work given to them, unread chat): counts and titles
// only, never a description or a message. A bell in the toolbar shows how many, and a pop-up lists them with Open in
// Admin, which opens Flight Deck in the browser, where everything is answered. The pop-up comes at each start while a
// handoff or ticket still waits (people put things off), and again whenever something new arrives; Later closes it.
// Flow: link_status every 30 s (the link loop keeps it fresh) -> badge and, when due, the pop-up; Open in Admin ->
// link_admin_open (the address is this PC's own link, never one the web sent).
// Works with: ui/index.html (#tb-waiting, #wait-dlg), lib.rs link_status / link_admin_open, link.rs (Waiting),
// web/server/lib/waiting.mjs, ui/help.html (m-flight).
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  if (!invoke || !$('wait-dlg')) return;
  // How often the app asks, and the key that remembers which lines were already shown on this PC.
  const EVERY_MS = 30 * 1000;
  const SEEN = 'ds.wait.seen';
  // The lines that need an answer, so they come back at each start until answered.
  const ANSWER = ['handoff', 'ticket'];
  const shown = new Set(); // lines shown since this start
  let first = true;
  let last = null;

  // The lines shown on this PC before (kept for the next start), newest last, at most 100.
  function seen() {
    try {
      return JSON.parse(localStorage.getItem(SEEN) || '[]');
    } catch {
      return [];
    }
  }
  // Remembers lines as shown, now and for the next start.
  function remember(lines) {
    for (const l of lines) shown.add(l.words);
    const s = seen().filter((w) => !lines.some((l) => l.words === w));
    try {
      localStorage.setItem(SEEN, JSON.stringify(s.concat(lines.map((l) => l.words)).slice(-100)));
    } catch {
      /* kept for this start only */
    }
  }
  // Draws the toolbar bell and its spoken name.
  function badge(w) {
    const n = (w && w.total) || 0;
    $('tb-waiting').hidden = !n;
    $('wait-badge').textContent = String(n);
    $('tb-waiting').setAttribute('aria-label', n + ' waiting on you in the web Admin');
  }
  // Fills the pop-up with the lines and opens it.
  function pop(w) {
    $('wait-sum').textContent =
      w.total +
      (w.total === 1 ? ' thing waits' : ' things wait') +
      ' on you in your team’s web Admin. Answer them there: Open in Admin opens your Flight Deck.';
    $('wait-list').replaceChildren(
      ...w.lines.map((l) => {
        const li = document.createElement('li');
        li.textContent = l.words;
        return li;
      }),
    );
    remember(w.lines);
    if (!$('wait-dlg').open) {
      if (window.Narrate) window.Narrate.alert(window.Narrate.LINES.waiting, { shown: true });
      $('wait-dlg').showModal();
    }
    $('wait-open').focus();
  }
  // Decides whether this answer is due a pop-up: at the first look after a start when something needs an answer or
  // was never shown on this PC, and afterwards whenever a line arrives that was not shown since this start.
  function due(w) {
    if (!w.lines.length) return false;
    if (first) {
      const before = seen();
      return w.lines.some((l) => ANSWER.includes(l.kind) || !before.includes(l.words));
    }
    return w.lines.some((l) => !shown.has(l.words));
  }
  // Asks how the link stands and acts on what waits.
  async function look() {
    let st;
    try {
      st = await invoke('link_status');
    } catch {
      return;
    }
    const w = st && st.linked ? st.waiting || { total: 0, lines: [] } : { total: 0, lines: [] };
    last = w;
    badge(w);
    // Never on top of another open window, a tour or setup: it waits for the next look.
    const busy = !!document.querySelector('dialog[open]') || document.body.classList.contains('demo');
    if (busy || !st || !st.linked || !st.last_ok) return;
    if (due(w)) pop(w);
    first = false;
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('tb-waiting').addEventListener('click', () => last && last.total && pop(last));
    $('wait-later').addEventListener('click', () => $('wait-dlg').close());
    $('wait-open').addEventListener('click', async () => {
      try {
        await invoke('link_admin_open');
        $('wait-dlg').close();
      } catch (x) {
        $('wait-sum').textContent = String(x);
      }
    });
    setTimeout(look, 5000);
    setInterval(look, EVERY_MS);
  });
})();
