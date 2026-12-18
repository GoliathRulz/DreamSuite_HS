// Mission workspace for guided setup, board conversations and interface reviews.
// Flow: Missions supplies the boarded card, controls call native commands, the board refreshes while visible.
// Works with: missions.js, team.js, mission_review.rs and the Data rollback picker.
(function () {
  'use strict';
  const $ = (id) => document.getElementById('mrev-' + id);
  const invoke = window.__TAURI__?.core.invoke;
  let current = null,
    items = [],
    busy = false,
    loading = false,
    policy = null;
  const mode = $('mode');
  mode.value = localStorage.getItem('ds.codemode') === 'on' ? 'code' : 'guided';
  // Keep Guided simple and show board tools in Code.
  function displayMode() {
    $('dev').hidden = mode.value !== 'code';
    if (!$('dev').hidden) refresh();
  }
  mode.onchange = () => window.Crew.setCode(mode.value === 'code');
  document.addEventListener('codemode', (event) => {
    mode.value = event.detail ? 'code' : 'guided';
    displayMode();
  });
  // Render selected messages without touching the active editor.
  function history() {
    const t = items.find((i) => String(i.id) === $('thread').value);
    const lines = t
      ? [
          t.from + ' · ' + t.title,
          t.body,
          ...(t.history || []).filter((h) => h.words).map((h) => (h.name || h.by || 'Reply') + ' · ' + h.words),
        ]
      : [];
    const text = lines.join('\n\n');
    if ($('history').textContent !== text) $('history').textContent = text;
  }
  // Load only the boarded Mission while the conversation is visible.
  async function refresh() {
    if (document.hidden || !current || loading || !$('dev').open || !$('dev').getClientRects().length) return;
    const id = current.id;
    loading = true;
    try {
      const d = await invoke('console_view', { section: 'team' });
      if (current?.id !== id) return;
      items = (d.items || []).filter(
        (i) => (i.to === $('agent').value || i.from === $('agent').value) && i.status !== 'resolved',
      );
      const select = $('thread'),
        key = select.value;
      if (select !== document.activeElement) {
        const options = items
          .slice()
          .reverse()
          .map((i) => new Option(i.title, String(i.id)));
        if (key && !items.some((i) => String(i.id) === key))
          options.push(new Option('Thread closed. Choose another.', key));
        select.replaceChildren(new Option('New question', ''), ...options);
        select.value = key;
      }
      history();
    } catch (e) {
      $('chat').textContent = 'Board unavailable. ' + String(e);
    } finally {
      loading = false;
    }
  }
  $('thread').onchange = history;
  $('agent').onchange = () => {
    items = [];
    $('thread').replaceChildren(new Option('New question', ''));
    history();
    refresh();
  };
  $('dev').ontoggle = refresh;
  $('body').onkeydown = (e) => {
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault();
      $('form').requestSubmit();
    }
  };
  $('form').onsubmit = async (e) => {
    e.preventDefault();
    const words = $('body').value.trim(),
      id = $('thread').value,
      agent = $('agent').value;
    const mission = current?.id;
    if (!words || busy || !mission || document.getElementById('mission-pick').value !== mission) return;
    if (id && !items.some((i) => String(i.id) === id)) {
      $('chat').textContent = 'Select an open conversation.';
      return;
    }
    busy = true;
    for (const control of [$('body'), $('thread'), $('agent')]) control.disabled = true;
    try {
      if (id)
        await invoke('team_reply', {
          id: items.find((i) => String(i.id) === id).id,
          reply: { words, status: null },
          code: null,
        });
      else {
        const r = await invoke('team_post', {
          post: {
            to: agent,
            kind: 'question',
            tier: 3,
            title: words.split('\n')[0].slice(0, 100),
            body: words,
            context: ['Mission: ' + current.name],
          },
        });
        const key = r?.item?.id || r?.id;
        if (key && current?.id === mission) $('thread').add(new Option(words.slice(0, 60), String(key), true, true));
      }
      if (current?.id === mission) {
        $('body').value = '';
        $('chat').textContent = 'Posted to ' + agent + '. Waiting for a reply.';
        await refresh();
      }
    } catch (err) {
      $('chat').textContent = String(err);
    } finally {
      busy = false;
      for (const control of [$('body'), $('thread'), $('agent')]) control.disabled = false;
      $('body').focus();
    }
  };
  // The native side owns the saved addresses, approval and bypass.
  async function review(action) {
    if (!current) return;
    const id = current.id;
    const code = $('code').value;
    $('code').value = '';
    const status = $('status');
    try {
      const r = await invoke('mission_review', {
        request: { mission: id, action, port: Number($('port').value) || null, host: $('host').value, code },
      });
      if (current?.id !== id) return;
      policy = r;
      $('port').value = r.port || '';
      $('host').value = r.host;
      $('state').textContent =
        (r.bypass ? 'Preview bypassed' : r.approved ? 'Preview approved' : 'Preview required for interface projects') +
        ' · ' +
        (r.rev ? r.rev.slice(0, 10) : 'Commit changes before approval');
      $('policy').textContent = r.bypass ? 'Require preview again' : 'Turn off required preview';
      $('local').disabled = !r.port;
      $('live').disabled = !r.host;
      $('local').textContent = r.port ? 'Open localhost:' + r.port : 'Open localhost';
      $('live').textContent = r.host ? 'Open ' + r.host : 'Open production';
      status.textContent =
        action === 'view' ? '' : action === 'local' ? 'Check the page in the browser before approving.' : 'Done.';
    } catch (e) {
      if (current?.id === id) status.textContent = String(e);
    }
  }
  for (const action of ['save', 'local', 'live', 'approve']) $(action).onclick = () => review(action);
  $('policy').onclick = () => review(policy?.bypass ? 'require' : 'bypass');
  $('rollback').onclick = () => {
    window.DS.go('data');
    requestAnimationFrame(() => {
      const picker = document.getElementById('dt-rb-pick');
      picker.focus();
      picker.scrollIntoView({ block: 'center' });
    });
  };
  window.MissionReview = (m) => {
    const changed = current?.id !== m?.id;
    current = m;
    $('project').hidden = !m;
    if (changed) {
      $('history').textContent = '';
      items = [];
    }
    if (!m) return;
    $('meta').textContent =
      m.name +
      ' · ' +
      (m.repo || 'Local project') +
      ' · ' +
      (m.ports ? 'ports ' + m.ports + ' to ' + (m.ports + 9) : 'no ports assigned');
    if (changed) {
      $('local').disabled = true;
      $('live').disabled = true;
      $('body').value = '';
      $('chat').textContent = '';
      $('code').value = '';
      $('host').value = '';
      $('port').value = '';
      $('state').textContent = '';
      policy = null;
      $('agent').onchange();
      review('view');
    }
    displayMode();
  };
  setInterval(refresh, 10000);
})();
