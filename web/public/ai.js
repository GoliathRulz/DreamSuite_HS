// ai.js - runs the AI connections page (ai.html): the four tiles with their change from the period before, What to
// improve, Connected now, Connection stability, What is being used, Success and failure and the Activity list. Every
// list is a table with headed columns; each light shows a word beside it, never colour alone; a "?" on each tile says
// how it is counted. Everything is written with textContent.
// Flow: Suite.who -> web_ai ({ days }) -> draw each section; the period picker asks again; Print calls window.print();
// the CSV button makes a file of the Activity rows in the browser.
// Works with: web/public/ai.html, portfolio.css, admin.css, shell.js, websam.js, web/server/lib/ai.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  // The word beside each light.
  const WORD = { green: 'Connected', yellow: 'Not connected', grey: 'Not set up' };
  // The AI names, for the light cells.
  const NAMES = {
    ollama: 'Ollama',
    claude: 'Claude chat',
    claudecode: 'Claude Code',
    codex: 'Codex',
    gemini: 'Gemini CLI',
    antigravity: 'Antigravity',
    lmstudio: 'LM Studio',
    other: 'Another program',
  };
  let last = null;
  // A snapshot is evidence at a point in time, never a guarantee of external access.
  function drawAccess(v) {
    const select = $('access-pc');
    const selected = select.value;
    select.replaceChildren(
      new Option('All devices', ''),
      ...(v.access || []).map((d) => new Option(d.pc + ' (' + d.device.slice(-6) + ')', d.device)),
    );
    select.value = (v.access || []).some((d) => d.device === selected) ? selected : '';
    const devices = (v.access || []).filter((d) => !select.value || d.device === select.value);
    const when = (t) => (t ? new Date(t * 1000).toLocaleString() : 'Unknown');
    const label = (d) => d.pc + ' (' + d.device.slice(-6) + ')';
    table(
      $('access-summary'),
      'Device permissions',
      ['PC', 'Last report', 'Session grants', 'Last scan', 'Changes'],
      devices.map((d) => [
        label(d),
        (d.online ? 'Online' : 'Offline') + ' / ' + when(d.received),
        !d.permitted
          ? 'Restricted'
          : d.grants === null
            ? 'Unknown'
            : String(d.grants.length) + (d.limited ? ' (partial)' : ''),
        d.permitted ? when(d.at) : 'Restricted',
        d.permitted && d.at
          ? d.rows.filter((r) => r.changed).length +
            ' changed, ' +
            d.rows.filter((r) => r.state === 'unknown').length +
            ' unreadable'
          : 'Unknown',
      ]),
      'No linked devices.',
    );
    table(
      $('access-list'),
      'Last reported grants',
      ['PC', 'AI', 'Privilege', 'Expected expiry'],
      devices.flatMap((d) => (d.grants || []).map((g) => [label(d), NAMES[g.agent], g.action, when(g.until)])),
      'No visible session grants in these reports.',
    );
    table(
      $('access-policy'),
      'External client settings',
      ['PC', 'AI', 'Source', 'Evidence', 'Last verified', 'Last changed'],
      devices.flatMap((d) =>
        d.rows.map((r) => [
          label(d),
          NAMES[r.agent],
          r.source + ' ' + r.mission,
          r.state + ' / ' + (r.flags.join(', ') || 'No recognized flags'),
          when(r.verified),
          r.changed ? when(r.changed) : 'No comparison change',
        ]),
      ),
      'No visible settings evidence.',
    );
  }
  // The number of the newest request, so an older answer arriving late is ignored.
  let ask = 0;

  // Fills a table with a caption, its head row and its rows of plain text.
  function table(t, caption, heads, rows, empty) {
    t.replaceChildren();
    const c = el('caption', 'sr', caption);
    const head = el('thead');
    const hr = el('tr');
    for (const h of heads) {
      const th = el('th', '', h);
      th.scope = 'col';
      hr.append(th);
    }
    head.append(hr);
    const body = el('tbody');
    for (const r of rows) {
      const tr = el('tr');
      for (const v of r) tr.append(v instanceof Node ? cell(v) : el('td', '', String(v)));
      body.append(tr);
    }
    if (!rows.length) {
      const tr = el('tr');
      const td = el('td', 'hint', empty);
      td.colSpan = heads.length;
      tr.append(td);
      body.append(tr);
    }
    t.append(c, head, body);
  }
  // A table cell holding an element.
  function cell(node) {
    const td = el('td');
    td.append(node);
    return td;
  }
  // A light with its word.
  function light(l, name, word) {
    const s = el('span', 'ai-light ai-light--' + l);
    s.append(el('span', 'ai-dot'), el('span', '', (name ? name + ': ' : '') + (word || WORD[l])));
    s.firstChild.setAttribute('aria-hidden', 'true');
    return s;
  }
  // A change from the period before, as an arrow and words.
  function change(v) {
    if (v === null || v === undefined) return 'no earlier period to compare';
    if (v === 0) return 'same as the period before';
    return (v > 0 ? '▲ up ' : '▼ down ') + Math.abs(v) + ' points on the period before';
  }
  // One tile: a number, its title, a line under it and a "?" that says how it is counted.
  function tile(title, value, under, how) {
    const li = el('li');
    li.append(el('b', '', value), el('span', '', title));
    if (under) li.append(el('p', 'hint', under));
    const d = el('details', 'ai-how');
    d.append(el('summary', '', '?'), el('p', '', how));
    d.firstChild.setAttribute('aria-label', 'How ' + title + ' is counted');
    li.append(d);
    return li;
  }
  // A percentage as words: the number, or why there is none, with how few it rests on.
  function pctWords(p) {
    if (p.value === null) return 'No data';
    return p.value + '%';
  }
  // The line under a percentage: how few it rests on, and what it is out of.
  function pctNote(p, of) {
    if (p.value === null) return p.note;
    return (p.note ? p.note + ', ' : '') + p.of + ' ' + of;
  }

  // The four numbers at the top.
  function drawTiles(v) {
    const t = v.tiles;
    $('a-tiles').replaceChildren(
      tile(
        'Active AI bridges',
        t.connected.now + ' of ' + t.connected.set_up,
        'set up on the PCs you can see',
        'Counts each AI on each online PC with a live tool connection at last sync, out of every AI set up on those PCs. An offline PC counts in neither.',
      ),
      tile(
        'Requests that succeeded',
        pctWords(t.success),
        pctNote(t.success, 'done or failed') + '. ' + change(t.success.change),
        'Done out of done plus failed. Refused requests (a person said no) and requests still waiting are left out.',
      ),
      tile(
        'Connection stability',
        pctWords(t.stability),
        pctNote(t.stability, 'connections') + '. ' + change(t.stability.change),
        'Connections in the period that did not drop, out of all connections. Closing the AI, shutting down the PC or locking DreamSuite is never a drop.',
      ),
      tile(
        'Things to fix',
        String(t.fix.count),
        t.fix.count ? 'listed in What to improve' : 'nothing stands out',
        'Each line in What to improve: an AI that dropped 3 or more times, more drops after an update, an AI stopped by an old kit, a broken setting, the wrong Mission or a missing list entry, or more failures than successes.',
      ),
    );
    $('a-at').textContent =
      'Worked out ' +
      new Date(v.at).toLocaleString() +
      ' for the last ' +
      v.days +
      ' day' +
      (v.days === 1 ? '' : 's') +
      '.';
  }
  // What to improve, worst first, each with where to fix it.
  function drawFix(v) {
    const ul = $('a-fix');
    ul.replaceChildren();
    for (const f of v.improve) {
      const li = el('li');
      li.append(el('span', '', f.words), el('span', 'hint', ' Fix: ' + f.fix + '.'));
      ul.append(li);
    }
    if (!v.improve.length) ul.append(el('li', 'hint', 'Nothing to improve in this period.'));
  }
  // Connected now: one row per PC and Mission, each AI's light in words.
  function drawNow(v) {
    const rows = [];
    for (const pc of v.now) {
      const who = pc.pc + (pc.person ? ' (' + pc.person + ')' : '');
      if (!pc.online) {
        rows.push([who, '', 'No data: offline, last seen ' + S.ago(pc.seen), pc.app]);
        continue;
      }
      if (!pc.reported) {
        rows.push([who, 'Device status', 'No current report. Check sharing on the PC.', pc.app]);
        continue;
      }
      const device = el('span', 'ai-lights');
      const labels = {
        active: 'Connected (active)',
        idle: 'Connected (not active)',
        empty: 'Connected (not active) / model needed',
        off: 'Not connected',
        repair: 'Needs repair',
      };
      for (const [id, state] of Object.entries(pc.states || {})) {
        device.append(
          light(state === 'active' ? 'green' : state === 'off' ? 'grey' : 'yellow', NAMES[id] || id, labels[state]),
        );
      }
      if (!device.childNodes.length) device.textContent = 'Device status unavailable';
      rows.push([who, 'Device status / ' + new Date(pc.reported * 1000).toLocaleString(), device, pc.app]);
      if (!pc.missions.length) rows.push([who, '', 'No Missions on this PC', pc.app]);
      for (const m of pc.missions) {
        const box = el('span', 'ai-lights');
        for (const [a, l] of Object.entries(m.lights)) box.append(light(l, NAMES[a] || a));
        if (!m.listed) box.append(el('span', 'hint', ' (AI list not picked yet)'));
        rows.push([who, m.name, box, pc.app]);
      }
    }
    table($('a-now'), 'Connected now', ['PC', 'Mission', 'AIs', 'DreamSuite'], rows, 'No linked PCs to show.');
  }
  // Stability: one row per PC and AI.
  function drawStab(v) {
    const rows = v.stability.map((r) => [
      r.pc + (r.person ? ' (' + r.person + ')' : ''),
      r.agent_name,
      r.hours + ' h',
      String(r.connections),
      String(r.closed),
      r.drops + (r.drop_minutes.length ? ' (back after ' + r.drop_minutes.join(', ') + ' min)' : ''),
      r.failed.map((f) => f.count + ' ' + f.words).join('; ') || 'none',
      pctWords(r.stability) + (r.stability.note && r.stability.value !== null ? ' (' + r.stability.note + ')' : ''),
      r.by_version.map((x) => x.version + ': ' + x.drops + ' of ' + x.starts).join('; ') || '',
    ]);
    table(
      $('a-stab'),
      'Connection stability',
      [
        'PC',
        'AI',
        'Time connected (includes sleep)',
        'Connections',
        'Closed normally',
        'Drops',
        'Failed attempts',
        'Stability',
        'Drops by DreamSuite version',
      ],
      rows,
      'No connections recorded in this period.',
    );
  }
  // Use: by AI, by Mission, by action, and set up but never used.
  function drawUse(v) {
    const box = $('a-use');
    box.replaceChildren();
    const part = (title, heads, rows, empty) => {
      const d = el('div', 'tablewrap');
      d.tabIndex = 0;
      d.setAttribute('role', 'region');
      d.setAttribute('aria-label', title);
      const t = el('table', 'log');
      table(t, title, heads, rows, empty);
      const h = el('h3', '', title);
      box.append(h, d);
      d.append(t);
    };
    part(
      'By AI',
      ['AI', 'Requests'],
      v.use.by_agent.map((x) => [x.words, String(x.count)]),
      'No requests in this period.',
    );
    part(
      'By Mission',
      ['Mission', 'Requests'],
      v.use.by_mission.map((x) => [x.key, String(x.count)]),
      'No requests in this period.',
    );
    part(
      'By kind',
      ['Action', 'Requests'],
      v.use.by_action.map((x) => [x.key, String(x.count)]),
      'No requests in this period.',
    );
    part(
      'Set up but not used',
      ['PC', 'AI'],
      v.use.never_used.map((x) => [x.pc, x.agent_name]),
      'Every AI that is set up was used.',
    );
  }
  // Success and failure: the counts now and before, and the top reasons connections failed.
  function drawOut(v) {
    const o = v.outcomes;
    const box = $('a-out');
    box.replaceChildren();
    const d = el('div', 'tablewrap');
    const t = el('table', 'log');
    table(
      t,
      'Requests by outcome',
      ['Outcome', 'This period', 'Period before'],
      [
        ['Done', String(o.done), String(o.before.done)],
        ['Failed', String(o.failed), String(o.before.failed)],
        ['Refused by a person', String(o.refused), String(o.before.refused)],
      ],
      '',
    );
    d.append(t);
    const d2 = el('div', 'tablewrap');
    const t2 = el('table', 'log');
    table(
      t2,
      'Why connections failed',
      ['Reason', 'Times'],
      o.reasons.map((r) => [r.words, String(r.count)]),
      'No failed connection attempts.',
    );
    d2.append(t2);
    box.append(el('h3', '', 'Requests'), d, el('h3', '', 'Why connections failed'), d2);
  }
  // The newest requests in the period.
  function drawLog(v) {
    table(
      $('a-log'),
      'Activity',
      ['When', 'PC', 'Mission', 'AI', 'Action', 'Outcome'],
      v.activity
        .filter((a) => !$('access-pc').value || a.device === $('access-pc').value)
        .map((a) => [
          new Date(a.at).toLocaleString(),
          a.pc + (a.person ? ' (' + a.person + ')' : ''),
          a.mission,
          a.agent,
          a.action,
          a.outcome,
        ]),
      'No requests in this period.',
    );
    const more = v.activity_total > v.activity.length;
    $('a-csv').textContent = more
      ? 'Download the newest ' + v.activity.length + ' of ' + v.activity_total + ' requests as CSV'
      : 'Download the activity as CSV';
    $('a-log-n').hidden = !more;
    $('a-log-n').textContent = more
      ? 'Showing the newest ' + v.activity.length + ' of ' + v.activity_total + ' requests in this period.'
      : '';
  }
  // The Activity rows as a CSV file, made in the browser.
  function csv() {
    if (!last) return;
    const q = (x) => {
      const value = String(x ?? '');
      return '"' + (/^\s*[=+@-]/.test(value) ? "'" : '') + value.replace(/"/g, '""') + '"';
    };
    const lines = [['when', 'pc', 'person', 'mission', 'ai', 'action', 'outcome'].join(',')].concat(
      last.activity
        .filter((a) => !$('access-pc').value || a.device === $('access-pc').value)
        .map((a) => [a.at, a.pc, a.person, a.mission, a.agent, a.action, a.outcome].map(q).join(',')),
    );
    const url = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/csv' }));
    const link = el('a');
    link.href = url;
    link.download = 'ai-activity-' + last.days + 'd.csv';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Asks the server for the page and draws it.
  function load() {
    const my = ++ask;
    const days = Number($('a-days').value) || 7;
    $('a-csv').disabled = true;
    return S.invoke('web_ai', { days }).then(
      (v) => {
        if (my !== ask) return;
        last = v;
        S.err('');
        $('a-csv').disabled = false;
        drawTiles(v);
        drawFix(v);
        drawNow(v);
        drawAccess(v);
        drawStab(v);
        drawUse(v);
        drawOut(v);
        drawLog(v);
      },
      (x) => {
        if (my !== ask) return;
        last = null;
        S.err(
          'Could not load the last ' +
            days +
            (days === 1 ? ' day' : ' days') +
            ' (' +
            String(x) +
            '). The figures below are from the period loaded before; pick the period again to retry.',
        );
      },
    );
  }

  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('ai'));
  S.who.then((me) => {
    if (!me) return;
    $('access-refresh').addEventListener('click', load);
    $('access-pc').addEventListener('change', () => {
      if (last) {
        drawAccess(last);
        drawLog(last);
      }
    });
    $('a-days').addEventListener('change', load);
    $('a-period').addEventListener('submit', (e) => e.preventDefault());
    $('a-print').addEventListener('click', () => window.print());
    $('a-csv').addEventListener('click', csv);
    load();
  });
})();
