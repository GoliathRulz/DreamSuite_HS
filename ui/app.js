// The window's only script. It calls the app's two commands and draws what they return; it sends no arguments,
// so nothing here can steer the engine. Text is set with textContent only (never HTML).
'use strict';
(() => {
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stations = Array.from(document.querySelectorAll('#stations li'));

  function lightLine(on) {
    stations.forEach((li, i) => {
      if (!on) { li.classList.remove('lit'); return; }
      // Pacing: each station lights long enough to be seen; reduced motion lights them all at once.
      setTimeout(() => li.classList.add('lit'), reduced ? 0 : i * 140);
    });
  }

  function setState(kind, words) { const p = $('engine-state'); p.dataset.state = kind; p.textContent = words; }

  function drawSteps(steps) {
    const ul = $('steps');
    ul.replaceChildren();
    steps.forEach((s, i) => {
      const li = document.createElement('li');
      li.style.animationDelay = reduced ? '0s' : (i * 70) + 'ms';
      const state = document.createElement('span');
      state.className = 'state ' + (['done', 'todo', 'later'].includes(s.state) ? s.state : 'todo');
      state.textContent = s.state;
      const body = document.createElement('div');
      const t = document.createElement('div'); t.className = 'title'; t.textContent = s.title;
      const d = document.createElement('div'); d.className = 'detail'; d.textContent = s.detail;
      body.append(t, d);
      li.append(state, body);
      ul.append(li);
    });
  }

  async function check() {
    const btn = $('recheck');
    btn.disabled = true;
    $('error').hidden = true;
    setState('busy', 'Checking');
    lightLine(false);
    try {
      const s = await invoke('engine_status');
      $('kit').textContent = s.kit_version + ' (manifest verified)';
      $('node').textContent = s.node_version;
      $('workspace').textContent = s.workspace;
      drawSteps(s.steps);
      setState('ok', 'Running');
      lightLine(true);
    } catch (err) {
      $('error').textContent = String(err);
      $('error').hidden = false;
      setState('bad', 'Stopped');
    } finally {
      btn.disabled = false;
    }
  }

  async function start() {
    if (!invoke) { setState('bad', 'No app bridge'); return; }
    try {
      const info = await invoke('app_info');
      $('versions').textContent = 'App ' + info.app_version + ' · Kit ' + (info.kit_version || 'missing');
      $('workspace').textContent = info.workspace;
    } catch (err) { $('versions').textContent = String(err); }
    $('recheck').addEventListener('click', check);
    // About: the one outside page this window can open, a fixed address held in the app (open_game takes no argument).
    $('play-game').addEventListener('click', () => { invoke('open_game').catch((err) => { $('error').textContent = String(err); $('error').hidden = false; }); });
    check();
  }
  start();
})();
