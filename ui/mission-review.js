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
  let pending = false,
    generation = 0;
  // Never let an edited address silently open the previous destination.
  function edited() {
    return policy && (Number($('port').value) !== policy.port || $('host').value.trim() !== policy.host);
  }
  // Explain each prerequisite before asking for a code.
  function controls() {
    const r = policy;
    const locked = pending || !r || edited();
    const verified = /^\d{6}$/.test($('code').value);
    $('local').disabled = !!locked || !r.port;
    $('live').disabled = !!locked || !r.host;
    $('save').disabled = pending || !r || !edited();
    $('approve').disabled = !!locked || !r.rev || !r.seen || r.approved || r.bypass || !verified;
    $('policy').disabled = !!locked || (!r.bypass && !verified);
    $('stop').hidden = !r?.running;
    for (const key of ['host', 'port', 'code', 'stop']) $(key).disabled = pending;
    if (!r) return;
    $('state').textContent = r.bypass
      ? 'Required preview is off. Restore it below to review a revision.'
      : r.approved
        ? 'Approved for ' + r.rev.slice(0, 10) + '.'
        : !r.rev
          ? 'You can preview now. Commit changes and open the clean revision before approval.'
          : !r.seen
            ? 'Open the local preview for ' + r.rev.slice(0, 10) + ' before approval.'
            : 'Check the page for ' + r.rev.slice(0, 10) + ', then enter your 6-digit code to approve.';
    $('policy').textContent = r.bypass ? 'Require preview again' : 'Turn off required preview';
    $('guide').textContent = !r.port
      ? 'Save a local port below.'
      : r.staticSite
        ? 'Use your running server or start a temporary static page on this PC. It stops after 15 idle minutes.'
        : 'Start your development server on 127.0.0.1:' + r.port + ', then open the preview.';
    $('local').textContent = r.port ? 'Open localhost:' + r.port : 'Open local preview';
    $('live').textContent = r.host ? 'Open ' + r.host : 'Open production';
  }
  $('code').oninput = controls;
  $('port').oninput = $('host').oninput = () => {
    controls();
    $('status').textContent = edited() ? 'Save your links before opening the new address.' : '';
  };
  $('setup').onclick = () => {
    window.DS.go('setup');
    requestAnimationFrame(() => {
      const form = document.getElementById('local');
      form.tabIndex = -1;
      form.focus();
      form.scrollIntoView({ block: 'center' });
    });
  };
  // The native side owns the saved addresses, approval and bypass.
  async function review(action) {
    if (!current || pending) return;
    const mission = current,
      token = generation;
    const status = $('status');
    if (action === 'local' && edited()) {
      $('links').open = true;
      status.textContent = 'Save your preview links first.';
      $('save').focus();
      return;
    }
    if (action === 'save' && !$('port').reportValidity()) return;
    const code = ['approve', 'bypass'].includes(action) ? $('code').value : '';
    $('code').value = '';
    pending = true;
    controls();
    status.textContent =
      action === 'local' ? 'Checking the local port and opening your browser...' : 'Checking preview settings...';
    try {
      const r = await invoke('mission_review', {
        request: { mission: mission.id, action, port: Number($('port').value) || null, host: $('host').value, code },
      });
      if (current?.id !== mission.id || token !== generation) return;
      policy = r;
      $('port').value = r.port || '';
      $('host').value = r.host;
      if (!r.port) $('links').open = true;
      status.textContent = {
        view: '',
        local: 'Opened 127.0.0.1:' + r.port + ' in your browser. Check the page before approval.',
        stop: 'Temporary preview stopped.',
        save: 'Links saved. Open the local preview to review this version.',
        live: 'Opened production in your browser.',
        approve: 'Local preview approved.',
        bypass: 'Preview requirement turned off.',
        require: 'Preview required again.',
      }[action];
      if (['approve', 'bypass', 'require', 'save'].includes(action)) document.getElementById('mi-next-check').click();
    } catch (e) {
      if (token !== generation) return;
      status.textContent =
        action === 'local'
          ? 'Could not open port ' +
            $('port').value +
            '. ' +
            String(e) +
            ' Check Local server setup or change the port below.'
          : String(e);
      if (action === 'local') {
        if (policy) policy.seen = false;
        $('links').open = true;
      }
    } finally {
      if (token === generation) {
        pending = false;
        controls();
      }
    }
  }
  for (const action of ['save', 'local', 'live', 'approve', 'stop']) $(action).onclick = () => review(action);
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
      generation++;
      pending = false;
      policy = null;
      $('status').textContent = '';
      $('links').open = false;
      $('preview').open = false;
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
  window.MissionReview.open = (id) => {
    if (current?.id === id) review('local');
  };
  setInterval(refresh, 10000);
})();
