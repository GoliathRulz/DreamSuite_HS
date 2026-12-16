// narrate.js - "Samantha talks to me": how much Samantha says aloud by herself, and the one place the studio tells a
// screen reader about something that changed. Four levels, kept on this computer: Off (she speaks only when you ask:
// Help, lessons, walks), Alerts only (she reads out what needs you), Alerts and where I am (also the name of each
// screen you open) and Guide me (also that screen's tip). Off is the default.
// A screen reader hears every alert whatever the level: the text goes into one live region that is in the page from
// the start, because a status box made and filled at the same moment is often not read out.
// Her voice: recorded clips for every fixed line (tools/samantha-voice.mjs records the screens' titles and tips from
// ui/views.js and the lines below), the optional offline speech engine for the rest; without either she stays quiet
// and the text still shows and reaches the screen reader.
// Flow: app.js go() calls where() on a screen the user opened (on the web, websam.js as each page opens); robot.js,
// the approval and waiting pop-ups and the web's new notices call alert(); Settings calls set() and hear().
// Works with: ui/app.js, ui/robot.js, ui/samstage.js (speak), ui/views.js, ui/index.html (Settings card #narr),
// web/public/websam.js (say, the page's name), web/public/shell.js (new chat and bell notices), web/public/account.html
// (the same card), tools/samantha-voice.mjs.
'use strict';
(() => {
  // The levels in order: each one says everything the one before it does, and more.
  const LEVELS = ['off', 'alerts', 'where', 'guide'];
  // Where the level is kept on this computer.
  const KEY = 'ds.narrate';
  // Lines she says for fixed alerts, recorded ahead (tools/samantha-voice.mjs reads this list).
  const LINES = {
    sample: 'Hello! I will tell you what needs you, and where you are, as much as you like.',
    keyAsk: 'An agent is asking to use one of your keys. It is waiting for your answer.',
    waiting: 'Something on your Admin is waiting for you.',
    chat: 'You have a new chat message.',
  };
  // Reads the saved level; anything unknown counts as Off.
  function level() {
    let v = 'off';
    try {
      v = localStorage.getItem(KEY) || 'off';
    } catch {
      /* storage off: Off */
    }
    return LEVELS.includes(v) ? v : 'off';
  }
  // True when the saved level is at least the one named.
  const atLeast = (l) => LEVELS.indexOf(level()) >= LEVELS.indexOf(l);
  // Saves a level; refuses anything that is not one of the four.
  function set(l) {
    if (!LEVELS.includes(l)) return false;
    try {
      localStorage.setItem(KEY, l);
    } catch {
      return false;
    }
    return true;
  }
  // The live region, made once with the page and only ever refilled.
  let live = null;
  let clearT = 0;
  // Makes (once) and returns the polite live region every announcement goes through.
  function region() {
    if (live && live.isConnected) return live;
    live = document.getElementById('sr-live');
    if (!live) {
      live = document.createElement('div');
      live.id = 'sr-live';
      live.className = 'sr';
      live.setAttribute('aria-live', 'polite');
      live.setAttribute('aria-atomic', 'true');
      document.body.append(live);
    }
    return live;
  }
  // Tells a screen reader one line: empties the region first so the same line said twice is read twice.
  function announce(text) {
    const t = String(text || '').trim();
    if (!t) return;
    const r = region();
    r.textContent = '';
    clearTimeout(clearT);
    setTimeout(() => {
      r.textContent = t;
      clearT = setTimeout(() => (r.textContent = ''), 8000);
    }, 60);
  }
  // Has Samantha say some lines, if her stage is in the page.
  function voice(texts) {
    const list = texts.filter(Boolean);
    const s = window.SamStage;
    if (s && s.speak) s.speak(list);
    else if (window.WebSam) window.WebSam.say(list);
  }
  // Something needs the user: the screen reader always hears it (unless it opens a dialog that is read out anyway,
  // opts.shown); Samantha says it from Alerts only up.
  function alert(text, opts) {
    if (!(opts && opts.shown)) announce(text);
    if (atLeast('alerts')) voice([String(text || '')]);
  }
  // The user opened a screen: from Alerts and where I am she says its name, on Guide me its tip too.
  function where(title, tip) {
    if (!atLeast('where')) return;
    voice(level() === 'guide' ? [title, tip] : [title]);
  }
  // Plays the sample line, so the user can hear her before picking a level.
  const hear = () => voice([LINES.sample]);
  // Wires the Settings card: shows the saved level and saves a new pick at once.
  function wireCard() {
    const card = document.getElementById('narr');
    if (!card) return;
    const now = level();
    card.querySelectorAll('input[name="narr"]').forEach((r) => {
      r.checked = r.value === now;
      r.addEventListener('change', () => {
        if (!r.checked) return;
        const ok = set(r.value);
        document.getElementById('narr-say').textContent = ok
          ? 'Saved: ' + r.parentElement.textContent.trim().split(':')[0] + '.'
          : 'Could not save it on this computer.';
      });
    });
    const b = document.getElementById('narr-hear');
    if (b) b.addEventListener('click', hear);
  }
  document.addEventListener('DOMContentLoaded', () => {
    region();
    wireCard();
  });
  window.Narrate = { LEVELS, LINES, level, set, announce, alert, where, hear };
})();
