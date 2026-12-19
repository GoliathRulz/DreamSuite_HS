// Mission identity, hosting, recent GitHub activity and the runner directory.
// Flow: show the active Mission, query its destinations and request activity on demand.
// Works with: mission_routes.rs, remote_runner.rs, console-ops.js and missions.js.
(function () {
  'use strict';
  const by = (id) => document.getElementById(id);
  const invoke = window.__TAURI__?.core?.invoke;
  const popped = !!new URLSearchParams(location.search).get('pop');
  const hostNames = { local: 'Localhost', render: 'Render', aws: 'AWS', azure: 'Azure' };
  let current = '',
    name = '',
    page = '',
    generation = 0,
    route = null,
    roster = [];
  const node = (tag, text) => {
    const e = document.createElement(tag);
    e.textContent = text;
    return e;
  };

  // Always keep the selected Mission visible next to the page title.
  function title() {
    const pc = ['settings', 'machine', 'keys', 'security', 'updates', 'agents', 'devices', 'bays'].includes(page);
    by('view-mission').textContent = (pc ? 'This PC · ' : '') + (name ? 'Mission · ' + name : 'No active Mission');
  }

  // A plan, origin and live hostname are distinct observations.
  function summary(m) {
    const targets = [];
    if (m.origin) targets.push('GitHub origin · ' + m.origin);
    if (m.repo && m.repo.toLowerCase() !== m.origin?.toLowerCase())
      targets.push('GitHub target · ' + m.repo + (m.origin ? ' (different origin)' : ' (origin unconfirmed)'));
    if (!targets.length) targets.push('No GitHub repository detected');
    const plan = hostNames[m.prod] || 'Not specified';
    targets.push('Dev/test · ' + (hostNames[m.dev] || 'Not specified'), 'Production plan · ' + plan);
    if (m.host) targets.push('Website · ' + m.host);
    if (!m.repo && !m.origin && !m.host && m.dev === 'local' && m.prod === 'local') targets.unshift('Localhost only');
    return targets.join('   •   ');
  }

  // Only contact GitHub on request. Ignore responses from previous Missions.
  function show(target, m, id) {
    target.replaceChildren(node('p', summary(m)));
    if (target.classList.contains('bay-route')) return;
    const details = document.createElement('details');
    const button = node('button', 'Refresh activity');
    button.type = 'button';
    button.className = 'ghost';
    const message = node('p', '');
    message.setAttribute('role', 'status');
    const list = document.createElement('ol');
    details.append(
      node('summary', 'Activity · GitHub and local runner'),
      node(
        'p',
        'Local runner · ' +
          ({ running: 'PC process running, job status separate', stopped: 'PC process stopped' }[m.runner] ||
            'No verified registration for this repository') +
          '. Recent DreamSuite actions, up to 30 GitHub workflows and 30 repository events. See Runs for individual checks.',
      ),
      button,
      message,
      list,
    );
    target.append(details);
    const refresh = async () => {
      if (button.disabled || id !== current) return;
      button.disabled = true;
      message.textContent = 'Reading recent activity…';
      try {
        const data = await invoke('mission_transactions', { id });
        if (id !== current || !details.isConnected) return;
        list.replaceChildren(...data.rows.map((r) => node('li', r)));
        message.textContent = [
          ...data.notes,
          data.rows.length ? 'Updated ' + new Date().toLocaleTimeString() : 'No recent activity reported.',
        ].join(' ');
      } catch (e) {
        message.textContent = String(e);
      } finally {
        button.disabled = false;
      }
    };
    details.ontoggle = () => {
      if (details.open) refresh();
    };
    button.onclick = refresh;
  }

  // Keep response order independent of which card loads first.
  async function display(target, id) {
    if (popped) {
      target.textContent = 'Open the main window for destinations, repository activity and runner selection.';
      return;
    }
    if (!id) {
      target.dataset.request = '';
      target.replaceChildren();
      return;
    }
    const stamp = String(++generation);
    target.dataset.request = stamp;
    try {
      const m = await invoke('mission_routes', { id });
      if (target.dataset.request !== stamp || !m) return;
      show(target, m, id);
      if (id === current) {
        route = m;
        if (page === 'runs') document.dispatchEvent(new Event('runner-labels'));
      }
    } catch {
      if (target.dataset.request === stamp) target.textContent = 'Destination unavailable. Refresh Missions.';
    }
  }

  // Never treat a generic self-hosted job as this PC without identity evidence.
  function locationOf(r) {
    const machine = r.machine || '';
    if (r.place === 'hosted' && r.github) return 'GitHub-hosted';
    if (r.place === 'own-runner') {
      if (machine && machine === route?.localRunner) return 'This PC runner';
      const peer = roster.find((x) => 'ds-' + x.id === machine);
      return peer ? 'Team runner · ' + peer.name : 'Self-hosted · ' + (machine || 'unidentified');
    }
    if (r.place === 'local') return r.here ? 'This PC · precheck' : 'Local precheck · ' + (machine || 'unidentified');
    return r.place === 'cloud' ? 'Cloud session' : 'Unverified';
  }

  // Use reported jobs in the visible filter, no double counting of GitHub orchestration.
  function breakdown(rows) {
    const block = node('section', '');
    block.className = 'run-shares';
    const counts = new Map();
    for (const row of rows) {
      const label = locationOf(row);
      const key = label.split(' · ')[0];
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    block.append(
      node(
        'strong',
        rows.length
          ? 'Execution share · ' + rows.length + ' matching run records'
          : 'No run records yet. Setup alone does not report a run.',
      ),
    );
    for (const [key, count] of counts) {
      const label = node(
        'label',
        key + ' · ' + count + ' of ' + rows.length + ' (' + Number(((count * 100) / rows.length).toFixed(1)) + '%)',
      );
      const bar = document.createElement('progress');
      bar.max = rows.length;
      bar.value = count;
      label.append(bar);
      block.append(label);
    }
    block.append(
      node(
        'small',
        'Recent records, up to 400. GitHub can send work to self-hosted runners. Missing reports are excluded.',
      ),
    );
    return block;
  }

  // Display only the signed, Mission-scoped runner list supplied by Admin.
  function directory() {
    const filter = by('rd-find').value.trim().toLowerCase();
    const rows = roster.filter((r) => (r.name + ' ' + r.state).toLowerCase().includes(filter));
    by('rd-target').replaceChildren(
      new Option('Choose a runner', ''),
      new Option('Restore kit routing', 'stock'),
      ...rows.map((r) => {
        const opt = new Option(r.name + ' · ' + r.state + ' · ' + (r.shared ? 'Enterprise' : 'Local only'), r.id);
        opt.disabled = r.state !== 'running';
        return opt;
      }),
    );
    by('rd-list').replaceChildren(
      ...rows.map((r) =>
        node(
          'li',
          r.name +
            ' · ' +
            r.state +
            ' · ' +
            (r.shared ? 'Enterprise' : 'Local only') +
            ' · ' +
            (r.usedBy?.length || 0) +
            ' PCs selecting this runner',
        ),
      ),
    );
  }

  // Expired, disconnected and empty directories have different next steps.
  async function query() {
    if (popped) return;
    const id = current;
    const ticket = ++generation;
    by('rd-list').dataset.query = String(ticket);
    roster = [];
    directory();
    by('rd-code').value = '';
    by('rd-status').textContent = 'Checking Admin…';
    try {
      const data = await invoke('runner_choices');
      if (current !== id || by('rd-list').dataset.query !== String(ticket)) return;
      roster = data || [];
      if (page === 'runs') document.dispatchEvent(new Event('runner-labels'));
      directory();
      by('rd-status').textContent = roster.length
        ? 'Choose a running station.'
        : 'No eligible Runner Packs. Ask Admin to assign a station to this Mission and repository.';
    } catch (e) {
      if (current === id) by('rd-status').textContent = String(e);
    }
  }

  // Bind the workflow edit to the exact Mission the operator reviewed.
  async function attach() {
    const id = by('rd-target').value;
    if (!id || !current) {
      by('rd-status').textContent = 'Choose a Mission and runner first.';
      return;
    }
    const code = by('rd-code').value;
    by('rd-code').value = '';
    by('rd-apply').disabled = true;
    try {
      by('rd-status').textContent = await invoke('runner_route', {
        id: id === 'stock' ? '' : id,
        code,
        expectedMission: current,
      });
    } catch (e) {
      by('rd-status').textContent = String(e);
    } finally {
      by('rd-apply').disabled = false;
    }
  }

  // Clear the last Mission before loading another, including in popped-out windows.
  function select(id, label) {
    if (current !== id) {
      route = null;
      roster = [];
      current = id || '';
      by('rd-code').value = '';
      by('rd-find').value = '';
      directory();
      by('rd-status').textContent = '';
      for (const target of ['mi-route', 'ct-route', 'runs-route']) by(target).replaceChildren();
      if (page === 'runs') query();
    }
    name = label || '';
    title();
    for (const target of ['mi-route', 'ct-route', 'runs-route']) display(by(target), current);
  }

  document.addEventListener('linetab', (e) => {
    page = e.detail;
    title();
    if (page === 'runs') {
      display(by('runs-route'), current);
      query();
    }
    if (page === 'missions') display(by('mi-route'), current);
  });
  if (popped) by('rd-open').hidden = true;
  by('rd-refresh').onclick = query;
  by('rd-find').oninput = directory;
  by('rd-apply').onclick = attach;
  by('rd-open').onclick = () => {
    const open = by('rd-panel').hidden;
    by('rd-panel').hidden = !open;
    by('cv-runs').hidden = open;
    by('rd-open').setAttribute('aria-expanded', String(open));
    by('rd-open').textContent = open ? 'Back to run history' : 'Runner Directory';
    if (open) query();
  };
  window.MissionRoute = { select, display, locationOf, breakdown };
})();
