// Local checkpoints, verified releases and prototype conversion on the selected Mission.
// Flow: lazy inspection, explicit confirmation of files, one code per action and fresh results.
// Works with: missions.js, solo.js and commands/prototype.rs.
(() => {
  const $ = (id) => document.getElementById('gl-' + id);
  const invoke = window.__TAURI__?.core?.invoke;
  let current = '',
    serial = 0,
    data,
    busy = false;
  // Never retain another Mission's file list or approval code.
  async function select(mission) {
    if (mission === current) return;
    const token = ++serial;
    current = mission;
    data = null;
    busy = false;
    $('controls').hidden = true;
    $('detail').open = false;
    $('card').hidden = true;
    $('code').value = '';
    $('files').textContent = '';
    $('description').value = '';
    $('status').textContent = '';
    $('pick').replaceChildren();
    if (!mission || !invoke || new URLSearchParams(location.search).has('pop')) return;
    try {
      const badge = await invoke('prototype_action', { request: { mission, action: 'badge' } });
      if (token !== serial) return;
      const hidden = !badge.prototype && !(await window.Solo.available());
      if (token !== serial) return;
      $('card').hidden = hidden;
      $('kind').textContent = badge.prototype
        ? 'Prototype / non-production. Local releases only.'
        : 'Saved on this PC. Keep a separate backup.';
    } catch {
      if (token === serial) $('card').hidden = true;
    }
  }
  // Match the primary action to the current state of the local repository.
  function render(r) {
    data = r;
    $('controls').hidden = false;
    $('files').textContent = r.changes;
    $('files').hidden = !r.changes;
    $('main').textContent = !r.ready
      ? 'Start local history'
      : r.changes
        ? 'Save listed files as a checkpoint'
        : 'Check and release locally';
    $('main').disabled = r.ready && !r.changes && !r.head;
    $('step').textContent = !r.ready
      ? 'Start a Git repository in this Mission folder.'
      : r.changes
        ? 'Review every file. Keep private data and keys out of the checkpoint.'
        : r.head
          ? 'Checkpoint ' + r.head.slice(0, 9) + ' is clean.'
          : 'Add your first project file, then refresh.';
    $('pick').replaceChildren(
      ...r.history.map(([n, h]) => new Option('Release ' + n + ' / ' + h.slice(0, 9), String(n))),
    );
    $('history').hidden = !r.history.length;
    $('restore').disabled = !r.head;
    $('conversion').hidden = !r.prototype;
    if (r.prototype) {
      $('kind').textContent = 'Prototype / non-production / ' + r.state;
      $('description').value = r.description || '';
      $('promote').textContent =
        r.linked && r.state !== 'approved' ? 'Request conversion review' : 'Convert to a regular Mission';
      $('promote').disabled = !r.head || r.history[0]?.[1] !== r.head;
    }
  }
  // A delayed response cannot repopulate a different Mission after navigation.
  async function run(action) {
    if (busy || !current) return;
    const mission = current,
      token = serial;
    const request = { mission, action };
    if (action !== 'view') {
      const code = $('code').value.trim();
      $('code').value = '';
      if (!/^\d{6}$/.test(code)) {
        $('status').textContent = 'Enter a fresh six-digit code.';
        $('code').focus();
        return;
      }
      request.code = code;
      request.expected = action === 'save' ? data.changes : data.head;
      if (action === 'restore') {
        request.number = Number($('pick').value);
        request.expected = data.history.find(([n]) => n === request.number)?.[1];
      }
      if (action === 'describe') request.description = $('description').value;
    }
    busy = true;
    $('controls').hidden = true;
    $('status').textContent =
      action === 'release' ? 'Running local checks. Keep this Mission open.' : 'Checking the local repository...';
    try {
      const result = await invoke('prototype_action', { request });
      if (token !== serial) return;
      if (action === 'convert') {
        $('status').textContent = result.message;
        $('kind').textContent = 'Converted. Continue through regular setup.';
        current = '';
        await window.DS.check();
        return;
      }
      const view =
        action === 'view' ? result : await invoke('prototype_action', { request: { mission, action: 'view' } });
      if (token !== serial) return;
      render(view);
      $('status').textContent = result.message || '';
    } catch (err) {
      if (token === serial) $('status').textContent = String(err) + ' Refresh to try again.';
    } finally {
      if (token === serial) busy = false;
    }
  }
  $('detail').ontoggle = () => {
    if ($('detail').open) run('view');
  };
  $('refresh').onclick = () => run('view');
  $('main').onclick = () => run(!data.ready ? 'init' : data.changes ? 'save' : 'release');
  $('restore').onclick = () => run('restore');
  $('describe').onclick = () => run('describe');
  $('promote').onclick = () => run(data.linked && data.state !== 'approved' ? 'request' : 'convert');
  window.GitLite = { select };
})();
