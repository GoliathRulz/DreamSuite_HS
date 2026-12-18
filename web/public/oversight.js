// A management overview with projected totals and time-limited private detail.
// Flow: select a count, verify 2FA, combine scoped filters and act on an exact device.
// Works with: home.html, oversight.css and server/lib/oversight.mjs.
(function () {
  const S = window.Suite;
  const $ = (id) => document.getElementById('gb-' + id);
  const board = document.getElementById('gov-board');
  const el = (tag, text) => {
    const n = document.createElement(tag);
    n.textContent = text;
    return n;
  };
  const groups = {
    Decisions: 'decisions',
    'At risk': 'risk',
    People: 'people',
    Devices: 'devices',
    Missions: 'missions',
    Sprints: 'sprints',
  };
  const keys = ['resume', 'alert', 'pause', 'stop'];
  let data,
    totals,
    expiry,
    revision = 0,
    busy = false,
    editing,
    cap = 20;
  const person = (id) => data.people.find((p) => p.id === id)?.name || 'Unassigned';
  const mission = (id) => data.missions.find((m) => m.id === id)?.name || 'Common Core';
  const sum = (rows) => rows.reduce((n, w) => n + w.count, 0);
  const say = (text) => {
    $('pulse').textContent = text;
  };
  // Discard detail and drafts on timeout, navigation or operator request.
  function hide() {
    revision++;
    clearTimeout(expiry);
    data = null;
    editing = null;
    $('private').hidden = $('memory').hidden = $('unlock').hidden = true;
    for (const id of ['mission', 'person', 'results', 'device', 'previous', 'found']) $(id).replaceChildren();
    for (const id of ['search', 'code', 'confirm', ...keys]) $(id).value = '';
    for (const tile of $('tiles').children) tile.setAttribute('aria-pressed', 'false');
    say('Protected details hidden.');
  }
  // Keep the first screen simple and update counts without moving focus.
  function summary(counts) {
    totals = counts;
    if (!$('tiles').children.length)
      for (const title of Object.keys(groups)) {
        const b = el('button', '');
        b.type = 'button';
        b.className = 'gb-tile';
        b.append(el('strong', ''), el('span', title));
        b.setAttribute('aria-pressed', 'false');
        b.onclick = () => {
          $('subject').value = title;
          clear();
          if (!data) {
            $('unlock').hidden = false;
            $('code').focus();
          } else $('heading').focus();
        };
        $('tiles').append(b);
      }
    Object.values(groups).forEach((k, i) => ($('tiles').children[i].firstChild.textContent = String(counts[k])));
    document.documentElement.dataset.safePrint = report();
  }
  // No identifiers, labels from accounts, free text or device values enter a shared report.
  function report() {
    return [
      'DreamSuite governance',
      ...Object.entries(groups).map(([name, key]) => name + ',' + Number(totals[key])),
      'Completed work,' + Number(totals.completed),
    ].join('\n');
  }
  $('download').onclick = () => {
    const link = el('a', '');
    link.download = 'governance-counts.csv';
    link.href = URL.createObjectURL(new Blob([report()], { type: 'text/csv' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  // Populate options from the authorized scope only.
  function options(id, list) {
    const before = $(id).value;
    $(id).replaceChildren(new Option('All', ''), ...list.map((x) => new Option(x.name, x.id)));
    if (list.some((x) => x.id === before)) $(id).value = before;
  }
  // A protected response expires even when the browser stays open.
  async function load(args = {}) {
    if (busy) return;
    const token = revision;
    busy = true;
    try {
      const result = await S.invoke('web_oversight', args);
      if (token !== revision) return;
      if (!result.missions && data) hide();
      summary(result.counts);
      board.hidden = false;
      if (result.missions) {
        data = result;
        clearTimeout(expiry);
        expiry = setTimeout(hide, Math.min(300000, result.remaining));
        for (const option of $('subject').options)
          if (['AI activity', 'Approvals', 'Tools'].includes(option.value)) option.hidden = !data.fleet;
        options('mission', data.missions);
        options('person', data.people);
        $('unlock').hidden = true;
        $('private').hidden = false;
        draw();
        if (args.action === 'unlock') $('heading').focus();
      }
      say(
        (args.action && args.action !== 'unlock' ? 'Decision recorded. ' : '') +
          'Updated ' +
          new Date().toLocaleTimeString() +
          (data ? ' / Protected. No screenshots or sharing.' : ' / Select a count to explore.'),
      );
    } catch (e) {
      if (!board.hidden) say(String(e));
    } finally {
      busy = false;
    }
  }
  // Connect the device form to an exact pending revision. Never refresh a typed code.
  function edit(d) {
    editing = d;
    const p = d.guard.pending;
    $('device').textContent = 'Memory limits / ' + d.name;
    $('previous').textContent =
      'Resume, warn, pause, stop (%) / Current policy ' +
      d.guard.lines.join(', ') +
      (p ? ' / Requested by ' + person(p.by) + ' / ' + p.lines.join(', ') : '');
    $('confirm').value = '';
    $('request').hidden = $('request').disabled = !!p;
    keys.forEach((k, i) => ($(k).value = d.guard.lines[i]));
    $('submit').value = p ? 'approve' : 'request';
    $('submit').textContent = p ? 'Approve' : data.multi ? 'Request review' : 'Apply limits';
    $('submit').disabled = !!p && p.by === data.me && data.multi;
    if ($('submit').disabled) $('previous').textContent += ' / Another manager must approve.';
    $('reject').hidden = !p;
    $('memory').hidden = false;
    $(p ? 'confirm' : 'resume').focus();
  }
  $('memory').onsubmit = async (e) => {
    e.preventDefault();
    if (!editing || busy || !e.submitter) return;
    const args = {
      action: e.submitter.value,
      device: editing.id,
      id: editing.guard.pending?.id,
      lines: keys.map((k) => Number($(k).value)),
      code: $('confirm').value,
    };
    $('confirm').value = '';
    closeEditor();
    await load(args);
  };
  // Close a decision form when changing the selection.
  function closeEditor() {
    editing = null;
    $('confirm').value = '';
    $('memory').hidden = true;
  }
  $('close').onclick = closeEditor;
  // Join work by actual assignment and count sprint participation only from assigned stories.
  function draw() {
    if (!data) return;
    const subject = $('subject').value,
      m = $('mission').value,
      p = $('person').value;
    const query = $('search').value.trim().toLowerCase();
    const projects = data.missions.filter((x) => (!m || x.id === m) && (!p || x.people.includes(p)));
    const visible = new Set(projects.map((x) => x.id));
    const has = (id) => visible.has(id);
    const work = data.work.filter((w) => has(w.mission) && (!p || w.owner === p));
    const sprints = data.sprints.filter((s) => has(s.mission) && (!p || s.owners.includes(p)));
    const rows = [];
    const add = (title, body, action, fn) => {
      if ((title + ' ' + body).toLowerCase().includes(query)) rows.push({ title, body, action, fn });
    };
    const jump = (id, who, view) => {
      closeEditor();
      $('subject').value = view;
      $('mission').value = id;
      $('person').value = who;
      $('search').value = '';
      cap = 20;
      draw();
      $('heading').focus();
    };
    const stats = (items) =>
      sum(items.filter((w) => w.state === 'open')) +
      ' open / ' +
      sum(items.filter((w) => w.state === 'done')) +
      ' done';
    if (subject === 'People')
      for (const u of data.people) {
        if ((p && p !== u.id) || (m && !projects.some((x) => x.people.includes(u.id)))) continue;
        const assigned = projects.filter((x) => x.people.includes(u.id));
        add(
          u.name,
          stats(work.filter((w) => w.owner === u.id)) +
            ' / ' +
            sprints.filter((t) => t.owners.includes(u.id)).length +
            ' sprints with assigned stories / ' +
            assigned.map((x) => x.name).join(', '),
          'See Missions',
          () => jump(m, u.id, 'Missions'),
        );
      }
    if (subject === 'Missions' || subject === 'Work')
      for (const x of projects) {
        const items = work.filter((w) => w.mission === x.id);
        add(
          x.name,
          stats(items) +
            ' / ' +
            items.filter((w) => w.state === 'open').reduce((n, w) => n + w.handoffs, 0) +
            ' handoffs / ' +
            sprints.filter((s) => s.mission === x.id).length +
            ' sprints / ' +
            x.people.map(person).join(', '),
          'See devices',
          () => jump(x.id, p, 'Devices'),
        );
      }
    if (subject === 'Sprints')
      for (const s of sprints.filter((t) => t.state === 'active'))
        add(mission(s.mission), s.state + ' / ' + s.owners.length + ' assigned contributors', 'See people', () =>
          jump(s.mission, p, 'People'),
        );
    if (['Rules', 'Decisions', 'Servers'].includes(subject)) {
      for (const t of [...data.rules, ...data.tech]) {
        if (t.mission === 'core' ? m || p : !has(t.mission)) continue;
        if (subject === 'Decisions' && !['pending', 'review'].includes(t.state)) continue;
        if (subject === 'Servers' && !t.topic?.startsWith('server')) continue;
        if (subject === 'Rules' && t.topic) continue;
        add(mission(t.mission), (t.topic || 'Rule') + ' / ' + t.state, 'Open review', () =>
          location.assign('/web/missions.html#rhe-panel'),
        );
      }
    }
    for (const d of data.devices) {
      if ((p && p !== d.account) || (m && !projects.some((x) => x.devices.includes(d.id)))) continue;
      const g = d.guard,
        r = g.report,
        offline = !d.seen || Date.now() - Date.parse(d.seen) > 90000;
      const memory =
        r?.share == null
          ? 'No memory reading'
          : r.share +
            '% memory / ' +
            (r.held
              ? 'Paused'
              : r.share >= r.lines[3]
                ? 'Critical'
                : r.share >= r.lines[2]
                  ? 'High'
                  : r.share >= r.lines[1]
                    ? 'Warning'
                    : 'Normal');
      const risk = offline || r?.held || r?.share >= g.lines[1] || d.result === 'fail';
      if (subject === 'AI activity' && data.fleet) {
        add(
          d.name,
          d.uses + ' requests / ' + d.faults + ' lost connections or errors in 7 days',
          'Open AI activity',
          () => location.assign('/web/ai.html'),
        );
      }
      if (subject === 'Runners' && d.runner && d.runner !== 'unknown') {
        add(d.name, d.runner + ' / ' + memory, 'Open devices', () => location.assign('/web/devices.html'));
      }
      if ((subject === 'Approvals' || subject === 'Decisions') && data.fleet) {
        if (d.jobs) add(d.name, d.jobs + ' waiting jobs', 'Review jobs', () => location.assign('/web/jobs.html'));
        if (d.intake)
          add(d.name, d.intake + ' Mission requests', 'Review requests', () =>
            location.assign('/web/missions.html#intake-panel'),
          );
      }
      if (subject === 'Tools' && data.fleet) {
        add(
          d.name,
          d.tools?.map((t) => t.id + ' ' + t.version + ' ' + t.state).join(' / ') || 'No inventory reported',
          'Open inventory',
          () => location.assign('/web/missions.html#tool-panel'),
        );
        continue;
      }
      if (!(subject === 'Devices' || (subject === 'At risk' && risk) || (subject === 'Decisions' && g.pending)))
        continue;
      const match = r?.lines.join(',') === g.lines.join(',');
      add(
        d.name,
        [
          person(d.account),
          offline ? 'Offline' : 'Connected',
          d.current || 'No reported Mission',
          stats(work.filter((w) => w.device === d.id)),
          d.runner && d.runner !== 'unknown' ? 'Runner ' + d.runner : '',
          r ? 'Effective limits ' + r.lines.join('/') + '%' : '',
          d.app || 'Version unknown',
          d.result || 'No test result',
          memory,
          r ? 'Read ' + new Date(r.at).toLocaleString() : '',
          g.pending ? 'Review requested' : match ? 'Policy confirmed' : 'Awaiting confirmation',
        ]
          .filter(Boolean)
          .join(' / '),
        data.fleet && r ? 'Memory limits' : '',
        () => edit(d),
      );
    }
    $('heading').textContent = subject;
    for (const b of $('tiles').children) b.setAttribute('aria-pressed', String(b.lastChild.textContent === subject));
    $('found').textContent = rows.length + ' results / ' + Math.min(rows.length, cap) + ' shown';
    const list = $('results');
    list.replaceChildren();
    for (const row of rows.slice(0, cap)) {
      const card = el('article', '');
      card.className = 'gb-row';
      const copy = el('div', '');
      copy.append(el('strong', row.title), el('p', row.body));
      card.append(copy);
      if (row.action) {
        const btn = el('button', row.action);
        btn.type = 'button';
        btn.className = 'ghost';
        btn.setAttribute('aria-label', row.action + ' / ' + row.title);
        btn.onclick = row.fn;
        card.append(btn);
      }
      list.append(card);
    }
    if (rows.length > cap) {
      const more = el('button', 'Show 20 more');
      more.onclick = () => {
        cap += 20;
        draw();
      };
      list.append(more);
    }
  }
  // Reset filters together without changing access scope.
  function clear() {
    closeEditor();
    for (const id of ['mission', 'person', 'search']) $(id).value = '';
    cap = 20;
    draw();
  }
  $('clear').onclick = clear;
  $('hide').onclick = () => {
    hide();
    $('tiles').firstChild.focus();
  };
  for (const id of ['mission', 'person', 'subject', 'search'])
    $(id).oninput = () => {
      closeEditor();
      cap = 20;
      draw();
    };
  $('unlock').onsubmit = (e) => {
    e.preventDefault();
    const code = $('code').value;
    $('code').value = '';
    load({ action: 'unlock', code });
  };
  window.addEventListener('pagehide', hide);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hide();
  });
  S.who
    .then(async (w) => {
      if (!S.can(w, 'people_view') && !(w.role === 'lead' && S.can(w, 'portfolio_view'))) return;
      await load();
      if (!board.hidden)
        setInterval(() => {
          if (!document.hidden && !data && $('unlock').hidden) load();
        }, 60000);
    })
    .catch(S.err);
})();
