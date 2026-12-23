// CONNECTION LIGHTS: one light per AI, in three colours with a word beside each (never colour alone): grey not set
// up, yellow set up but not connected here, green connected and working in this Mission's folder. The top bar shows
// the boarded Mission's light and opens the reconnect steps; each Mission's bay shows a Works with bar with its AIs
// and a button to pick them. The app reads them again every minute and whenever an AI connects, closes or is lost.
// Flow: agent_lights (commands/agent_links.rs) gives every AI, every Mission and the top bar; mission_ais_set saves a
// Mission's list (kept in the app's data folder, not in the Mission). Everything is written with textContent.
// Works with: src-tauri/src/commands/agent_links.rs, src-tauri/src/keyhand_link.rs, ui/missions.js (Lights.bay),
// ui/app-security.js (DS.proveHello, the Say hello button), ui/index.html (#tb-link, #lk-dlg, #lk-pick), ui/app.css.
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const listen = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  // The word beside each colour, so a light never speaks by colour alone.
  const WORD = { green: 'Connected', yellow: 'Not connected', grey: 'Not set up', red: 'Lost' };
  // The short names on a Mission's bar.
  const SHORT = {
    claude: 'Claude chat',
    claudecode: 'Claude Code',
    codex: 'Codex',
    gemini: 'Gemini CLI',
    antigravity: 'Antigravity',
    lmstudio: 'LM Studio',
  };
  let last = null;
  // Reads every light again and redraws the top bar and every Mission bar on screen.
  async function refresh() {
    if (!invoke) return;
    try {
      last = await invoke('agent_lights');
    } catch {
      last = null;
    }
    document.dispatchEvent(new CustomEvent('lights-update', { detail: last }));
    drawTop();
    document.querySelectorAll('.bay__ais[data-m]').forEach((b) => drawBay(b));
  }
  // The top bar light: the boarded Mission's state in a word, and the steps behind it.
  function drawTop() {
    const b = $('tb-link');
    if (!b) return;
    if (!last) {
      b.hidden = true;
      return;
    }
    b.hidden = false;
    b.dataset.light = last.top;
    const lost = String(last.top_text || '').startsWith('!');
    $('tb-link-word').textContent = last.top === 'green' ? 'AI connected' : lost ? '! AI lost' : 'No AI';
    b.title = last.top_text;
    b.setAttribute('aria-label', 'AI connection: ' + last.top_text);
  }
  // One Mission's Works with bar: a light and word for each AI on its list, and the button to change the list.
  function drawBay(box) {
    const id = box.dataset.m;
    box.replaceChildren();
    const m = last && last.missions.find((x) => x.id === id);
    if (!m) return;
    box.append(el('span', 'bay__ais-h', 'Works with'));
    const ul = el('ul', 'lk-row');
    ul.setAttribute('aria-label', 'AI connections for ' + m.name);
    const ids = Object.keys(m.lights);
    if (m.ais && !m.ais.length) ul.append(el('li', 'lk-none', 'No AI picked'));
    ids.forEach((a) => {
      const li = el('li', 'lk');
      li.dataset.light = m.lights[a];
      li.append(
        el('span', 'lk__dot'),
        el('span', 'lk__name', SHORT[a] || a),
        el('span', 'lk__word', WORD[m.lights[a]]),
      );
      ul.append(li);
    });
    box.append(ul);
    const b = el('button', 'ghost lk-pickbtn', m.ais ? 'Change' : 'Pick the AIs for this Mission');
    b.type = 'button';
    b.setAttribute('aria-label', (m.ais ? 'Change the AIs for ' : 'Pick the AIs for ') + m.name);
    b.addEventListener('click', () => pick(m));
    box.append(b);
  }
  // The picker: one box per AI; Save keeps the list in the app's data folder. An AI not ticked is stopped when it asks
  // DreamSuite for anything on this Mission.
  function pick(m) {
    const d = $('lk-pick');
    if (!d) return;
    $('lk-pick-h').textContent = 'Which AIs work on ' + m.name + '?';
    const list = $('lk-pick-list');
    list.replaceChildren();
    const on = new Set(m.ais || Object.keys(m.lights));
    (last ? last.agents : []).forEach((a) => {
      const lab = el('label', 'lk-pick__row');
      const c = el('input');
      c.type = 'checkbox';
      c.value = a.id;
      c.checked = on.has(a.id);
      lab.append(c, el('span', '', a.title), el('span', 'lk-pick__note', WORD[a.light]));
      list.append(lab);
    });
    $('lk-pick-msg').textContent = '';
    $('lk-pick-save').onclick = async () => {
      const agents = [...list.querySelectorAll('input:checked')].map((c) => c.value);
      try {
        const code = $('lk-pick-code').value.trim();
        $('lk-pick-code').value = '';
        if (!code) {
          $('lk-pick-msg').textContent = 'Enter your 2FA Auth Code to save changes.';
          $('lk-pick-code').focus();
          return;
        }
        await invoke('mission_ais_set', { mission: m.id, agents, code });
        d.close();
        refresh();
      } catch (err) {
        $('lk-pick-msg').textContent = String(err);
      }
    };
    d.showModal();
  }
  // The reconnect steps for the top bar's state, with buttons that do the steps the app can do.
  function steps() {
    const d = $('lk-dlg');
    if (!d || !last) return;
    $('lk-dlg-state').textContent = last.top_text;
    $('lk-dlg').dataset.light = last.top;
    const ul = $('lk-dlg-agents');
    ul.replaceChildren();
    last.agents
      .filter((a) => a.setup !== 'off' || a.live)
      .forEach((a) => {
        const li = el('li', 'lk');
        li.dataset.light = a.setup === 'bad' ? 'yellow' : a.light;
        const where = a.missions.length ? ' in ' + a.missions.join(', ') : '';
        const word = a.setup === 'bad' ? '! Its setting needs a fix (Keys and vault)' : WORD[a.light] + where;
        li.append(el('span', 'lk__dot'), el('span', 'lk__name', a.title), el('span', 'lk__word', word));
        ul.append(li);
      });
    if (!ul.children.length) ul.append(el('li', 'lk-none', 'No AI is set up yet.'));
    d.showModal();
  }
  // Starts once the page is drawn: the toolbar button, the dialogs' buttons, the minute timer and the app's events.
  function start() {
    const b = $('tb-link');
    if (!b || !invoke) return;
    const share = $('ai-share');
    const status = $('ai-share-status');
    const showSharing = (on) => {
      share.checked = on;
      share.disabled = false;
      status.textContent = on ? 'Sharing enabled for linked PCs.' : 'Sharing paused on this PC.';
    };
    invoke('ai_share_view').then(
      (v) => showSharing(v.on),
      () => {
        status.textContent = 'Could not read the sharing setting.';
      },
    );
    share.addEventListener('change', async () => {
      const before = !share.checked;
      share.disabled = true;
      try {
        showSharing(await invoke('ai_share_set', { on: share.checked }));
      } catch (e) {
        showSharing(before);
        status.textContent += ' ' + String(e);
      }
    });
    b.addEventListener('click', steps);
    $('lk-dlg-close').addEventListener('click', () => $('lk-dlg').close());
    $('lk-pick-cancel').addEventListener('click', () => $('lk-pick').close());
    $('lk-dlg-claude').addEventListener('click', async () => {
      try {
        await invoke('agent_claude_open');
        $('lk-dlg-msg').textContent = 'Claude Code is opening in the Mission folder. Send the line it shows.';
      } catch (err) {
        $('lk-dlg-msg').textContent = String(err);
      }
    });
    $('lk-dlg-hello').addEventListener('click', () => {
      $('lk-dlg').close();
      const h = $('sec-hello');
      const go = document.querySelector('[data-go="keys"]');
      if (go) go.click();
      if (h) setTimeout(() => h.click(), 50);
    });
    $('lk-dlg-keys').addEventListener('click', () => {
      $('lk-dlg').close();
      const go = document.querySelector('[data-go="keys"]');
      if (go) go.click();
    });
    refresh();
    setInterval(() => {
      if (!document.hidden) refresh();
    }, 60000);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refresh();
    });
    if (listen) listen('agent-link', refresh);
  }
  window.Lights = {
    // A Mission bay asks for its Works with bar; it fills from the last reading and again on each refresh.
    bay(li, m) {
      const box = el('div', 'bay__ais');
      box.dataset.m = m.id;
      li.append(box);
      drawBay(box);
      return box;
    },
    refresh,
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
