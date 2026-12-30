// Flow: Apply accessibility preferences and respond to pointer and keyboard focus.
// Works with: the accessibility runner and configured pages.
/**
 * a11y-addons.js - the Helpful tier's add-ons for any web page: text size, high contrast, pause all motion, a reading
 * ruler and narration levels, in one small panel. Produced by the Harness Kit (section508/addons).
 *
 * Offline and dependency-free: no outside service, no network call, nothing but this file and a11y-addons.css. It
 * runs under a strict Content Security Policy (no inline script or style attributes; sizes are set through the CSSOM).
 * Choices are kept in localStorage under `<key>.*` and come back on the next visit.
 * Narration: levels Off, Alerts, Where I am and Guide me, through one polite ARIA live region a screen reader reads.
 * Reading aloud is the project's choice: pass `speak(text)` (for example a recorded voice); with no `speak` nothing is
 * spoken aloud and the live region is the only output. The kit never turns on the computer's own voice for you.
 * Use:  <link rel="stylesheet" href="a11y-addons.css"> <script src="a11y-addons.js" defer></script>, then a button
 * with data-a11y-open (or A11yAddons.mount({ key, speak, tips })); A11yAddons.alert(text) and .where(title, tip) for
 * the page's own events.
 * Works with: a11y-addons.css, ../RULES.md (Helpful tier), ../s508-run.mjs (the selftest checks it on its own gate).
 */
(function () {
  'use strict';
  // The narration levels, quietest first.
  var LEVELS = ['off', 'alerts', 'where', 'guide'];
  // The level names a person sees.
  var LEVEL_NAMES = { off: 'Off', alerts: 'Alerts only', where: 'Alerts and where I am', guide: 'Guide me' };
  // The text sizes offered, in percent of the page's own size.
  var SIZES = [100, 125, 150, 200];
  // The options from mount(); key is the localStorage prefix.
  var opt = { key: 'a11y', speak: null, tips: {} };
  // The live region, the panel and the ruler once made.
  var live = null;
  var panel = null;
  var ruler = null;

  // Reads one saved choice, or the default when storage is blocked or empty.
  function get(name, d) {
    try { var v = localStorage.getItem(opt.key + '.' + name); return v === null ? d : v; } catch (e) { return d; }
  }
  // Saves one choice; a blocked storage only loses the memory, never the setting for this visit.
  function put(name, v) {
    try { localStorage.setItem(opt.key + '.' + name, String(v)); } catch (e) { /* this visit only */ }
  }
  // The narration level now.
  // Read the saved narration level with a safe default.
  function level() { var l = get('narrate', 'off'); return LEVELS.indexOf(l) < 0 ? 'off' : l; }

  // Makes an element with a class and optional text.
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  // The one polite live region every message goes through (a region made already filled is often not read).
  function region() {
    if (!live) { live = el('div', 'a11y-sr'); live.setAttribute('aria-live', 'polite'); live.setAttribute('role', 'status'); live.id = 'a11y-live'; document.body.appendChild(live); }
    return live;
  }
  // Puts text in the live region (cleared first, so the same words twice are read twice) and speaks it if allowed.
  function say(text) {
    var r = region();
    r.textContent = '';
    setTimeout(function () { r.textContent = text; }, 60);
    if (typeof opt.speak === 'function') { try { opt.speak(text); } catch (e) { /* the region still has it */ } }
  }
  // An alert: heard at every level but Off.
  function alert(text) { if (level() !== 'off' && text) say(String(text)); }
  // Where the person is: heard at Where I am and Guide me; Guide me adds the tip.
  function where(title, tip) {
    var l = level();
    if (l === 'where' || l === 'guide') say(String(title || document.title) + (l === 'guide' && tip ? '. ' + tip : ''));
  }

  // Applies every saved choice to the page.
  function apply() {
    var root = document.documentElement;
    var size = Number(get('size', 100));
    if (SIZES.indexOf(size) < 0) size = 100;
    root.style.fontSize = size === 100 ? '' : size + '%';
    root.classList.toggle('a11y-contrast', get('contrast', '0') === '1');
    var still = get('still', '0') === '1';
    root.classList.toggle('a11y-still', still);
    if (still) Array.prototype.forEach.call(document.querySelectorAll('video'), function (v) { if (!v.paused) v.pause(); });
    root.dataset.a11yStill = still ? '1' : '0';
    rulerOn(get('ruler', '0') === '1');
    document.dispatchEvent(new CustomEvent('a11y:change', { detail: { size: size, contrast: get('contrast', '0') === '1', still: still, narrate: level() } }));
  }
  // Moves the reading ruler to a pointer or focus position.
  function moveRuler(y) { if (ruler) ruler.style.top = Math.max(0, y - 18) + 'px'; }
  // Handle pointer input for accessibility controls.
  function onPointer(e) { moveRuler(e.clientY); }
  // Respond when keyboard focus moves between controls.
  function onFocus(e) { if (e.target && e.target.getBoundingClientRect) { var b = e.target.getBoundingClientRect(); moveRuler(b.top + b.height / 2); } }
  // Shows or hides the reading ruler (decoration only: hidden from screen readers, never takes a click).
  function rulerOn(on) {
    if (on && !ruler) {
      ruler = el('div', 'a11y-ruler');
      ruler.setAttribute('aria-hidden', 'true');
      document.body.appendChild(ruler);
      moveRuler(window.innerHeight / 3);
      document.addEventListener('pointermove', onPointer);
      document.addEventListener('focusin', onFocus);
    } else if (!on && ruler) {
      ruler.remove(); ruler = null;
      document.removeEventListener('pointermove', onPointer);
      document.removeEventListener('focusin', onFocus);
    }
  }

  // A labelled switch (a checkbox) bound to one saved choice.
  function toggle(name, label, hint) {
    var wrap = el('label', 'a11y-row');
    var box = el('input');
    box.type = 'checkbox';
    box.checked = get(name, '0') === '1';
    box.dataset.a11y = name;
    box.addEventListener('change', function () { put(name, box.checked ? '1' : '0'); apply(); alert(label + (box.checked ? ' on' : ' off')); });
    wrap.appendChild(box);
    wrap.appendChild(el('span', '', label));
    if (hint) wrap.appendChild(el('small', 'a11y-hint', hint));
    return wrap;
  }
  // A group of radio buttons bound to one saved choice.
  function radios(name, legend, values, names, current, done) {
    var fs = el('fieldset', 'a11y-set');
    fs.appendChild(el('legend', '', legend));
    values.forEach(function (v) {
      var lab = el('label', 'a11y-row');
      var r = el('input');
      r.type = 'radio'; r.name = opt.key + '-' + name; r.value = String(v); r.checked = String(v) === String(current);
      r.dataset.a11y = name;
      r.addEventListener('change', function () { if (r.checked) { put(name, v); apply(); if (done) done(v); } });
      lab.appendChild(r);
      lab.appendChild(el('span', '', names[v]));
      fs.appendChild(lab);
    });
    return fs;
  }
  // Builds the panel: a labelled region after the button that opens it (a disclosure, not a modal: nothing traps
  // focus).
  function build(button) {
    panel = el('section', 'a11y-panel');
    panel.id = 'a11y-panel';
    panel.hidden = true;
    panel.setAttribute('aria-label', 'Accessibility options');
    panel.appendChild(el('h2', 'a11y-title', 'Accessibility options'));
    var sizeNames = {};
    SIZES.forEach(function (s) { sizeNames[s] = s + '%'; });
    panel.appendChild(radios('size', 'Text size', SIZES, sizeNames, get('size', 100)));
    panel.appendChild(toggle('contrast', 'High contrast', 'Plain light text on black.'));
    panel.appendChild(toggle('still', 'Pause all motion', 'Stops animations and moving video.'));
    panel.appendChild(toggle('ruler', 'Reading ruler', 'A band that follows the pointer and focus.'));
    panel.appendChild(radios('narrate', 'Narration', LEVELS, LEVEL_NAMES, level(), function (v) {
      if (v !== 'off') say('Narration: ' + LEVEL_NAMES[v]);
    }));
    var close = el('button', 'a11y-close', 'Close');
    close.type = 'button';
    close.addEventListener('click', function () { show(false); button.focus(); });
    panel.appendChild(close);
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') { show(false); button.focus(); } });
    button.insertAdjacentElement('afterend', panel);
    button.setAttribute('aria-controls', panel.id);
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', function () { show(panel.hidden); });
  }
  // Opens or closes the panel; opening moves focus to its heading's first control.
  function show(open) {
    if (!panel) return;
    panel.hidden = !open;
    var b = document.querySelector('[aria-controls="a11y-panel"]');
    if (b) b.setAttribute('aria-expanded', String(open));
    if (open) { var first = panel.querySelector('input'); if (first) first.focus(); }
  }

  // Starts the add-ons: options, saved choices, the panel behind a data-a11y-open button, and "where" on load.
  function mount(o) {
    o = o || {};
    if (o.key) opt.key = String(o.key);
    if (typeof o.speak === 'function') opt.speak = o.speak;
    if (o.tips) opt.tips = o.tips;
    region();
    apply();
    var b = document.querySelector('[data-a11y-open]');
    if (b && !panel) build(b);
    where(document.title, opt.tips[location.pathname]);
  }

  window.A11yAddons = { mount: mount, alert: alert, where: where, open: function () { show(true); }, close: function () { show(false); }, level: level, LEVELS: LEVELS.slice() };
  if (document.currentScript && document.currentScript.dataset.manual === undefined) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mount(); });
    else mount();
  }
})();
