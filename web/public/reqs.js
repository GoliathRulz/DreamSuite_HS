// reqs.js - runs the Requirements page (reqs.html): the Owner's switch when Agile project management is off; pick a
// Mission; its Inbox, ranked Backlog, sprint board with stand-up notes, UAT with pass and fail marks, release with
// drafted notes, and the Parking lot, Out of scope and Released lists. Each story opens to its full text, acceptance
// criteria, the buttons this person's powers allow (edit, decide, uat), an edit form, comments and its timeline.
// Built with DOM calls and textContent only; the server checks every call again (lib/agile.mjs, lib/stories.mjs).
// Flow: Suite.who -> web_agile -> web_missions -> pick (address ?m=id, else the first) -> web_reqs -> draw(); each
// button or form calls one web_story_*, web_sprint_*, web_standup, web_uat_mark, web_reqs_release, web_reqs_export,
// web_mission_agile or web_team_role command, then draws again.
// Works with: web/public/reqs.html, shell.js, websam.js, admin.css, web/server/lib/agile.mjs, stories.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  const invoke = S.invoke;
  const KINDS = {
    initiative: 'Initiative',
    epic: 'Epic',
    feature: 'Feature',
    story: 'Story',
    task: 'Task',
    bug: 'Bug',
    spike: 'Spike',
  };
  const COLS = { todo: 'To do', doing: 'Doing', review: 'Review', done: 'Done' };
  const TEAM = { '': 'No team role', po: 'Product Owner', sm: 'Scrum Master', dev: 'Developer', tester: 'Tester' };
  TEAM.stakeholder = 'Stakeholder';
  const PRI = { 1: 'Highest', 2: 'High', 3: 'Normal', 4: 'Low' };
  let cur = null; // the Mission shown
  let v = null; // its Requirements as the server last sent them
  const err = (t) => S.err(t);
  // A small button with words that runs fn.
  function btn(cls, words, fn) {
    const b = el('button', cls, words);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  // Runs one change, then loads the Mission again; returns the answer, or null after showing its error.
  async function change(cmd, args) {
    err('');
    try {
      const r = await invoke(cmd, args);
      await load();
      return r;
    } catch (x) {
      err(String(x));
      return null;
    }
  }
  // Fills a select with [value, words] pairs, keeping value w picked.
  function fill(sel, list, w) {
    sel.replaceChildren(
      ...list.map(([k, t]) => {
        const o = el('option', null, t);
        o.value = k;
        if (String(k) === String(w)) o.selected = true;
        return o;
      }),
    );
  }
  // The lines of a textarea, trimmed, empty ones left out.
  const lines = (t) =>
    String(t || '')
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean);

  // The story's one-line summary: kind, title, points, priority and owner.
  function summary(t) {
    const s = el('summary');
    s.append(el('span', 'vtag same', KINDS[t.kind]), ' ', el('span', 'what', t.title));
    const facts = [t.points != null ? t.points + ' pts' : 'no points', PRI[t.priority], t.owner_name || 'nobody yet'];
    if (t.source === 'uat') facts.push('from UAT');
    if (t.source === 'retro') facts.push('from a retrospective');
    s.append(el('span', 'sub', ' ' + facts.join(', ')));
    return s;
  }
  // A labelled input or textarea with a value.
  function field(words, val, max, area) {
    const l = el('label', null, words);
    const i = el(area ? 'textarea' : 'input');
    if (area) i.rows = 3;
    if (max) i.maxLength = max;
    i.value = val == null ? '' : String(val);
    l.append(i);
    return { l, i };
  }
  // The edit form for a story (writers).
  function editForm(t) {
    const d = el('details');
    d.append(el('summary', null, 'Edit ' + t.title));
    const f = el('form', 'stack wide');
    const kind = el('select');
    fill(kind, Object.entries(KINDS), t.kind);
    const kl = el('label', null, 'Kind');
    kl.append(kind);
    const title = field('Title', t.title, 120);
    const as = field('As a', t.as_a, 200);
    const want = field('I want', t.i_want, 500);
    const so = field('So that', t.so_that, 500);
    const crit = field('Acceptance criteria, one per line', t.criteria.map((c) => c.words).join('\n'), 0, true);
    const det = field('Details', t.details, 4000, true);
    const pts = field('Points', t.points, 0);
    pts.i.type = 'number';
    pts.i.min = '0';
    pts.i.max = '100';
    const pri = el('select');
    fill(pri, Object.entries(PRI), t.priority);
    const pl = el('label', null, 'Priority');
    pl.append(pri);
    const own = el('select');
    fill(own, [['', 'Nobody yet'], ...v.team.map((p) => [p.id, p.name])], t.owner || '');
    const ol = el('label', null, 'Owner');
    ol.append(own);
    const par = el('select');
    fill(par, parents(t.id), t.parent || '');
    const parl = el('label', null, 'Part of');
    parl.append(par);
    const links = field('Links to pull requests and releases (GitHub), one per line', t.links.join('\n'), 0, true);
    const save = el('button', null, 'Save');
    save.type = 'submit';
    f.append(kl, title.l, as.l, want.l, so.l, crit.l, det.l, pts.l, pl, ol, parl, links.l, save);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      change('web_story_set', {
        id: t.id,
        kind: kind.value,
        title: title.i.value,
        as_a: as.i.value,
        i_want: want.i.value,
        so_that: so.i.value,
        criteria: lines(crit.i.value),
        details: det.i.value,
        points: pts.i.value,
        priority: pri.value,
        owner: own.value,
        parent: par.value,
        links: lines(links.i.value),
      });
    });
    d.append(f);
    return d;
  }
  // The stories that can hold others (anything open but itself), for the Part of picker.
  function parents(id) {
    return [
      ['', 'Nothing bigger'],
      ...v.stories
        .filter((t) => t.id !== id && !['out', 'released'].includes(t.place) && !['task', 'bug'].includes(t.kind))
        .map((t) => [t.id, KINDS[t.kind] + ': ' + t.title]),
    ];
  }
  // The acceptance criteria, with pass and fail for testers when the story is in UAT.
  // Open only from a user gesture and leave feedback beside the existing acceptance checks.
  function labPanel(t) {
    const box = el('section', 'card');
    const status = el('p', 'sub', '');
    status.setAttribute('role', 'status');
    const open = btn(null, 'Open test build', async () => {
      const tab = window.open('about:blank', '_blank');
      if (!tab) {
        status.textContent = 'Allow a new tab for this page and try again.';
        return;
      }
      tab.opener = null;
      try {
        const { url } = await invoke('web_test_build', { id: t.id, build: t.build });
        tab.location.replace(url);
        status.textContent = 'Return here to share feedback and mark the checks below.';
      } catch (x) {
        tab.close();
        status.textContent = String(x);
      }
    });
    const label = el('label', null, 'What happened? Leave out personal data and secrets.');
    const input = el('textarea');
    input.maxLength = 1200;
    label.append(input);
    const send = btn('ghost', 'Send build feedback', async () => {
      send.disabled = true;
      try {
        await invoke('web_test_build', { id: t.id, build: t.build, feedback: input.value });
        input.value = '';
        status.textContent = 'Feedback saved on this story.';
      } catch (x) {
        status.textContent = String(x);
      } finally {
        send.disabled = false;
      }
    });
    box.append(
      el('h4', null, 'Test Lab · ' + t.build.slice(0, 12)),
      el('p', null, 'Private 15-minute preview in a new tab. Use sample data only. Return here for the checks.'),
      open,
      label,
      send,
      status,
    );
    return box;
  }
  // Show acceptance checks and tester actions for this story.
  function criteria(t) {
    const ul = el('ul', 'crit');
    for (const c of t.criteria) {
      const li = el('li', null, c.words);
      if (t.place === 'uat') {
        li.append(
          el('span', 'sub', ' (' + c.pass + ' pass, ' + c.fail + ' fail' + (c.mine ? ', you: ' + c.mine : '') + ')'),
        );
        if (v.may.uat) {
          const note = el('input');
          note.maxLength = 300;
          note.placeholder = 'What happened (for a fail)';
          note.setAttribute('aria-label', 'Note for "' + c.words + '"');
          const row = el('p', 'row');
          row.append(
            btn(null, 'Pass', () => change('web_uat_mark', { criterion: c.id, result: 'pass' })),
            btn('danger', 'Fail', () => change('web_uat_mark', { criterion: c.id, result: 'fail', note: note.value })),
            note,
          );
          row.querySelectorAll('button')[0].setAttribute('aria-label', 'Pass: ' + c.words);
          row.querySelectorAll('button')[1].setAttribute('aria-label', 'Fail: ' + c.words);
          li.append(row);
        }
      }
      ul.append(li);
    }
    return ul;
  }
  // The move buttons this person may use for a story where it is.
  function moves(t) {
    const row = el('p', 'btns');
    const m = v.may;
    const mv = (place, extra) => change('web_story_move', { id: t.id, place, ...extra });
    const open = v.sprints.list.filter((s) => s.state !== 'closed');
    if (m.decide && ['inbox', 'parking', 'out', 'uat'].includes(t.place))
      row.append(btn(null, 'To the backlog', () => mv('backlog')));
    if (m.decide && t.place === 'backlog') {
      row.append(btn('ghost', 'Up', () => change('web_story_rank', { id: t.id, dir: 'up' })));
      row.append(btn('ghost', 'Down', () => change('web_story_rank', { id: t.id, dir: 'down' })));
      row.append(btn('ghost', 'To the top', () => change('web_story_rank', { id: t.id, dir: 'top' })));
      for (const s of open) row.append(btn(null, 'Plan into ' + s.name, () => mv('sprint', { sprint: s.id })));
    }
    if (m.decide && ['inbox', 'backlog'].includes(t.place)) row.append(btn('ghost', 'Park it', () => mv('parking')));
    if (m.edit && t.place === 'sprint') {
      for (const [k, w] of Object.entries(COLS))
        if (k !== t.col) row.append(btn('ghost', w, () => mv('sprint', { col: k })));
      if (t.col === 'done') row.append(btn(null, 'Send to UAT', () => mv('uat')));
    }
    if (m.edit && t.place === 'uat') row.append(btn('ghost', 'Back to the sprint', () => mv('sprint')));
    if (m.decide && !['out', 'released'].includes(t.place)) {
      const why = el('input');
      why.maxLength = 300;
      why.placeholder = 'Why it is out of scope';
      why.setAttribute('aria-label', 'Why "' + t.title + '" is out of scope');
      row.append(
        why,
        btn('ghost', 'Out of scope', () => mv('out', { why: why.value })),
      );
    }
    return row;
  }
  // Loads the comments, timeline, work under it and possible duplicates into an opened story.
  async function more(t, box) {
    try {
      const g = await invoke('web_story_get', { id: t.id });
      const parts = [];
      if (g.children.length) {
        parts.push(el('h4', null, 'Work under it'));
        const ul = el('ul', 'mini');
        g.children.forEach((k) => ul.append(el('li', null, k.kind + ': ' + k.title + ' (' + k.place + ')')));
        parts.push(ul);
      }
      if (g.dupes.length) {
        parts.push(el('h4', null, 'Reads like'));
        const ul = el('ul', 'mini');
        for (const d of g.dupes) {
          const li = el('li', null, d.title + ' (' + d.place + ') ');
          if (v.may.decide)
            li.append(btn('link', 'Merge this into it', () => change('web_story_merge', { id: t.id, into: d.id })));
          ul.append(li);
        }
        parts.push(ul);
      }
      parts.push(el('h4', null, 'Comments and timeline'));
      const ul = el('ul', 'mini');
      g.notes.forEach((n) =>
        ul.append(
          el(
            'li',
            n.kind === 'comment' ? null : 'sub',
            (n.kind === 'comment' ? n.who + ': ' : '') + n.words + ' (' + S.ago(n.at) + ')',
          ),
        ),
      );
      parts.push(ul);
      if (!v.mission.archived) {
        const f = el('form', 'stack wide');
        const c = field('Comment', '', 2000, true);
        const b = el('button', null, 'Add the comment');
        b.type = 'submit';
        f.append(c.l, b);
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          change('web_story_note', { id: t.id, words: c.i.value });
        });
        parts.push(f);
      }
      box.replaceChildren(...parts);
    } catch (x) {
      box.replaceChildren(el('p', 'error', String(x)));
    }
  }
  // One story as an item that opens to everything about it.
  function item(t) {
    const li = el('li');
    const d = el('details', 'story');
    d.append(summary(t));
    const body = el('div', 'story__b');
    if (t.as_a || t.i_want)
      body.append(
        el(
          'p',
          null,
          'As a ' +
            (t.as_a || '...') +
            ', I want ' +
            (t.i_want || '...') +
            (t.so_that ? ', so that ' + t.so_that : '') +
            '.',
        ),
      );
    if (t.details) body.append(el('p', 'details', t.details));
    if (t.out_why) body.append(el('p', 'sub', 'Why it is out: ' + t.out_why));
    if (t.release) body.append(el('p', 'sub', 'Released in ' + t.release));
    if (t.build) body.append(labPanel(t));
    if (t.criteria.length) body.append(el('h4', null, 'Acceptance criteria'), criteria(t));
    for (const u of t.links) {
      const a = el('a', null, u);
      a.href = u;
      a.rel = 'noopener noreferrer';
      a.target = '_blank';
      const p = el('p');
      p.append(a);
      body.append(p);
    }
    if (!v.mission.archived && t.place !== 'released') {
      body.append(moves(t));
      if (v.may.edit) body.append(editForm(t));
    }
    const extra = el('div');
    body.append(extra);
    d.append(body);
    d.addEventListener('toggle', () => {
      if (d.open) more(t, extra);
    });
    li.append(d);
    return li;
  }
  // Puts the stories of one place in a list, with its count.
  function list(id, place, countId, words) {
    const ts = v.stories.filter((t) => t.place === place);
    $(id).replaceChildren(...(ts.length ? ts.map(item) : [el('li', 'empty', 'Nothing here.')]));
    if (countId) $(countId).textContent = words ? words + ' (' + ts.length + ')' : String(ts.length);
  }
  // The sprint part: the active sprint's board and stand-ups, planning and closing.
  function drawSprint() {
    const sp = v.sprints.list.find((s) => s.state === 'active');
    const planned = v.sprints.list.filter((s) => s.state === 'planned');
    $('q-sprint-t').textContent = sp ? 'Sprint: ' + sp.name : 'Sprint';
    const vel =
      v.sprints.velocity != null
        ? ' Velocity (points finished, average of the last sprints): ' + v.sprints.velocity + '.'
        : '';
    $('q-sprint-sum').textContent = sp
      ? (sp.goal ? 'Goal: ' + sp.goal + '. ' : '') +
        (sp.starts ? sp.starts + ' to ' + sp.ends + '. ' : '') +
        sp.planned +
        ' points planned.' +
        vel
      : 'No sprint is running.' +
        (planned.length ? ' Planned: ' + planned.map((p) => p.name).join(', ') + '.' : '') +
        vel;
    const cols = Object.entries(COLS).map(([k, w]) => {
      const sec = el('section', 'panel');
      const ts = v.stories.filter((t) => t.place === 'sprint' && t.sprint === (sp && sp.id) && t.col === k);
      const h = el('h3', null, w + ' (' + ts.length + ')');
      const ul = el('ul', 'stories');
      ul.append(...(ts.length ? ts.map(item) : [el('li', 'empty', 'Nothing here.')]));
      sec.append(h, ul);
      return sec;
    });
    $('q-cols').replaceChildren(...(sp ? cols : []));
    $('q-cols').hidden = !sp;
    $('q-stand').hidden = !sp || v.mission.archived;
    $('q-stands').replaceChildren(
      ...v.sprints.standups.map((n) => el('li', null, n.day + ', ' + n.who + ': ' + n.words)),
    );
    $('q-close-d').hidden = !sp || !v.may.decide;
    $('q-plan-d').hidden = !v.may.decide;
    $('q-planned').replaceChildren(
      ...planned.map((p) => {
        const li = el('li', null, p.name + (p.goal ? ': ' + p.goal : '') + ', ' + p.planned + ' points ');
        if (!sp) li.append(btn(null, 'Start ' + p.name, () => change('web_sprint_set', { id: p.id, state: 'active' })));
        return li;
      }),
    );
    $('q-hist').replaceChildren(
      ...v.sprints.list
        .filter((s) => s.state === 'closed')
        .map((s) =>
          el(
            'li',
            null,
            s.name +
              ': ' +
              s.done_points +
              ' of ' +
              s.planned +
              ' points finished' +
              (s.retro ? '. Retro: ' + s.retro : ''),
          ),
        ),
    );
  }
  // Draws the whole page from the Mission's Requirements.
  function draw() {
    const m = v.may;
    $('q-sum').textContent =
      (v.my_team_role ? 'Your team role here: ' + v.my_team_role + '. ' : '') +
      'You can ' +
      [m.edit && 'write and move work', m.decide && 'rank, plan and release', m.uat && 'test in UAT', 'comment']
        .filter(Boolean)
        .join(', ') +
      '.' +
      (v.mission.archived ? ' This Mission is archived: read only.' : '');
    $('q-add-p').hidden = !m.edit || v.mission.archived;
    $('n-bl-l').hidden = !m.decide;
    fill($('n-parent'), parents(''), '');
    list('q-inbox', 'inbox', 'q-inbox-n');
    list('q-backlog', 'backlog', 'q-backlog-n');
    list('q-uat', 'uat', 'q-uat-n');
    list('q-park', 'parking', 'q-park-t', 'Parking lot');
    list('q-out', 'out', 'q-out-t', 'Out of scope');
    list('q-done', 'released', 'q-done-t', 'Released');
    $('q-rel').hidden = !m.decide || v.mission.archived;
    drawSprint();
    // Team roles and the Mission's definitions.
    $('q-dor').value = v.mission.ready;
    $('q-dod').value = v.mission.done_def;
    $('q-agile').checked = true;
    const can = m.manage || m.decide;
    $('f-defs').hidden = !can;
    const tb = el('ul', 'mini');
    for (const p of v.team) {
      const li = el('li', null, p.name + ': ');
      if (m.manage) {
        const s = el('select');
        s.setAttribute('aria-label', 'Team role for ' + p.name);
        fill(s, Object.entries(TEAM), p.team_role);
        s.addEventListener('change', () => change('web_team_role', { mission: cur, account: p.id, role: s.value }));
        li.append(s);
      } else li.append(document.createTextNode(p.team_words || 'no team role'));
      tb.append(li);
    }
    $('q-team').replaceChildren(el('h3', null, 'Team roles'), tb);
  }
  // Asks for the picked Mission's Requirements and draws them.
  async function load() {
    if (!cur) return;
    try {
      v = await invoke('web_reqs', { mission: cur });
      draw();
    } catch (x) {
      err(String(x));
    }
  }
  // Saves a file the server made (an export) through a download link.
  function save(f) {
    const a = el('a');
    a.href = URL.createObjectURL(
      new Blob([f.body], { type: f.name.endsWith('.json') ? 'application/json' : 'text/csv' }),
    );
    a.download = f.name;
    document.body.append(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  }

  // Wires every form and button on the page, once.
  function wire() {
    fill($('n-kind'), Object.entries(KINDS), 'story');
    fill($('n-pri'), Object.entries(PRI), 3);
    $('f-pick').addEventListener('change', () => {
      cur = $('q-pick').value;
      history.replaceState(null, '', '?m=' + encodeURIComponent(cur));
      load();
    });
    $('q-add').addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = await change('web_story_make', {
        mission: cur,
        kind: $('n-kind').value,
        title: $('n-title').value,
        as_a: $('n-as').value,
        i_want: $('n-want').value,
        so_that: $('n-so').value,
        criteria: lines($('n-crit').value),
        details: $('n-det').value,
        points: $('n-pts').value,
        priority: $('n-pri').value,
        parent: $('n-parent').value,
        place: $('n-bl').checked ? 'backlog' : 'inbox',
      });
      if (!r) return;
      $('q-add').reset();
      fill($('n-kind'), Object.entries(KINDS), 'story');
      fill($('n-pri'), Object.entries(PRI), 3);
      $('n-dupes').replaceChildren(
        ...(r.dupes.length
          ? [
              el(
                'p',
                'warnline',
                'Added. It reads like: ' +
                  r.dupes.map((d) => d.title + ' (' + d.place + ')').join('; ') +
                  '. Open it to merge if it is the same.',
              ),
            ]
          : [el('p', 'ok-note', 'Added.')]),
      );
    });
    $('q-plan').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (
        await change('web_sprint_make', {
          mission: cur,
          name: $('p-name').value,
          goal: $('p-goal').value,
          starts: $('p-start').value,
          ends: $('p-end').value,
        })
      )
        $('q-plan').reset();
    });
    $('q-close').addEventListener('submit', (e) => {
      e.preventDefault();
      const sp = v.sprints.list.find((s) => s.state === 'active');
      if (sp)
        change('web_sprint_set', {
          id: sp.id,
          state: 'closed',
          review: $('q-review').value,
          retro: $('q-retro').value,
          actions: lines($('q-acts').value),
        });
    });
    $('q-stand').addEventListener('submit', (e) => {
      e.preventDefault();
      const sp = v.sprints.list.find((s) => s.state === 'active');
      if (sp) change('web_standup', { sprint: sp.id, words: $('q-stand-t').value });
    });
    $('q-rel').addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = await change('web_reqs_release', { mission: cur, release: $('q-rel-name').value });
      if (r) {
        $('q-notes').textContent = r.notes;
        $('q-notes').hidden = false;
      }
    });
    $('f-defs').addEventListener('submit', (e) => {
      e.preventDefault();
      change('web_mission_agile', {
        mission: cur,
        ready: $('q-dor').value,
        done_def: $('q-dod').value,
        agile: $('q-agile').checked,
      });
    });
    $('q-csv').addEventListener('click', async () => {
      try {
        save(await invoke('web_reqs_export', { mission: cur, format: 'csv' }));
      } catch (x) {
        err(String(x));
      }
    });
    $('q-json').addEventListener('click', async () => {
      try {
        save(await invoke('web_reqs_export', { mission: cur, format: 'json' }));
      } catch (x) {
        err(String(x));
      }
    });
    $('q-on').addEventListener('click', async () => {
      try {
        await invoke('web_agile_set', { on: true });
        location.reload();
      } catch (x) {
        err(String(x));
      }
    });
    $('q-sysoff').addEventListener('click', async () => {
      try {
        await invoke('web_agile_set', { on: false });
        location.reload();
      } catch (x) {
        err(String(x));
      }
    });
    $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('reqs'));
  }

  // Starts the page: the switch first, then the Missions.
  async function start() {
    wire();
    try {
      await S.who;
      const sw = await invoke('web_agile');
      if (!sw.on) {
        $('q-off').hidden = false;
        $('q-on').hidden = !sw.may;
        if (!sw.may) $('q-off-say').textContent += ' Ask the Owner if your team wants them.';
        return;
      }
      $('q-body').hidden = false;
      $('q-sysp').hidden = !sw.may;
      const ms = ((await invoke('web_missions')) || {}).missions || [];
      const open = ms.filter((m) => !m.archived);
      const pick = open.length ? open : ms;
      if (!pick.length) {
        $('q-none').hidden = false;
        return;
      }
      fill(
        $('q-pick'),
        pick.map((m) => [m.id, m.name + (m.archived ? ' (archived)' : '')]),
        '',
      );
      const want = new URLSearchParams(location.search).get('m');
      cur = pick.some((m) => m.id === want) ? want : pick[0].id;
      $('q-pick').value = cur;
      await load();
    } catch (x) {
      err(String(x));
    }
  }
  document.addEventListener('DOMContentLoaded', start);
})();
