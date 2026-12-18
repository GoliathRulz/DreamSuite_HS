// The window's main script, part 2: search (Ctrl K), the pager for long lists, Home's What needs you, the failed run,
// the kit's rules, the Mission's own rules and its words. Text is set with textContent only (never HTML).
// Flow: app-start.js wires each view once; go() in app.js calls its load function when the view opens; each asks its
// fixed command (needs_view, kit_rules, mission_rules, glossary_view) and draws the answer.
// Works with: ui/app.js (the shared helpers and go), ui/rulestudio.js, ui/glossary.js, ui/comms.js (DS_PAGER),
// src-tauri/src/lib.rs (the commands).
(function () {
  'use strict';
  // What this part reads from the parts before it.
  const {
    $,
    AUTO_IDS,
    OPEN_IN_SETUP,
    POP,
    SOON,
    VIEWS,
    drawSteps,
    go,
    home,
    invoke,
    lightLine,
    prefillAuto,
    setState,
    setupNext,
    shared,
    updateBeforeSetup,
  } = window.DSApp;
  // SEARCH (Ctrl K): sections, rules and releases in one list. Arrow keys move, Enter opens, Esc closes.
  let findRules = [];
  shared.findRels = [];
  // Hooks up the Ctrl K search over sections, rules and releases.
  function wireFind() {
    const dlg = $('find-dlg');
    const q = $('find-q');
    const list = $('find-list');
    let hits = [];
    let at = 0;
    // Draws the search results for the words typed so far.
    function draw() {
      const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      const all = Object.keys(VIEWS)
        .filter((v) => !SOON.includes(v))
        .map((v) => ({ k: 'Section', t: VIEWS[v][0], s: VIEWS[v][1], run: () => go(v, true) }))
        .concat(
          findRules.map((r) => ({
            k: 'Rule',
            t: r.id + ' ' + r.title,
            s: '',
            run: () => {
              go('rules');
              $('rule-q').value = r.id;
              $('rule-q').dispatchEvent(new Event('input'));
            },
          })),
        )
        .concat(
          shared.findRels.map((r) => ({
            k: 'Release',
            t: r.version,
            s: r.summary,
            run: () => {
              go('rel');
              $('rel-q').value = r.version;
              $('rel-q').dispatchEvent(new Event('input'));
            },
          })),
        )
        .concat(
          (window.DS_BADGES || []).map((b) => ({
            k: 'Badge',
            t: b.title + ' (' + b.tag + ')',
            s: b.text,
            h: 'security safe protect badge ' + b.more,
            run: () => {
              go('sec');
              setTimeout(() => window.DS_BADGE_SHOW && window.DS_BADGE_SHOW(b.id), 50);
            },
          })),
        );
      hits = (
        words.length
          ? all.filter((x) => words.every((w) => (x.t + ' ' + x.s + ' ' + (x.h || '')).toLowerCase().includes(w)))
          : all.filter((x) => x.k === 'Section')
      ).slice(0, 30);
      at = Math.min(at, Math.max(0, hits.length - 1));
      list.replaceChildren(
        ...hits.map((h, i) => {
          const li = document.createElement('li');
          li.setAttribute('role', 'option');
          li.setAttribute('aria-selected', String(i === at));
          li.id = 'find-' + i;
          const k = document.createElement('span');
          k.className = 'find__k';
          k.textContent = h.k;
          const t = document.createElement('span');
          t.textContent = h.t + (h.s ? ' · ' + h.s : '');
          li.append(k, t);
          li.addEventListener('click', () => {
            dlg.close();
            h.run();
          });
          return li;
        }),
      );
      if (!hits.length) {
        const li = document.createElement('li');
        li.textContent = 'Nothing matches that.';
        list.append(li);
      }
      q.setAttribute('aria-activedescendant', hits.length ? 'find-' + at : '');
    }
    const open = () => {
      q.value = '';
      at = 0;
      draw();
      dlg.showModal();
      q.focus();
    };
    $('find-open').addEventListener('click', open);
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!dlg.open) open();
      }
    });
    q.addEventListener('input', () => {
      at = 0;
      draw();
    });
    q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        at = Math.min(at + 1, hits.length - 1);
        draw();
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        at = Math.max(at - 1, 0);
        draw();
      }
      if (e.key === 'Enter' && hits[at]) {
        e.preventDefault();
        dlg.close();
        hits[at].run();
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        dlg.close();
      }
    });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  }
  // PAGES: a long list shows one page at a time,
  // with page buttons and a page size; a new search or filter goes back to page 1.
  function pager(nav, total, state, redraw, noun) {
    const pages = Math.max(1, Math.ceil(total / state.size));
    state.page = Math.min(state.page, pages - 1);
    const from = total ? state.page * state.size + 1 : 0;
    const to = Math.min(total, (state.page + 1) * state.size);
    const n = document.createElement('span');
    n.className = 'pager__n';
    n.textContent = total && total > state.size ? 'Showing ' + from + ' to ' + to + ' of ' + total + ' ' + noun : '';
    const btn = (label, page, aria, cur) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (aria) b.setAttribute('aria-label', aria);
      if (cur) b.setAttribute('aria-current', 'page');
      b.disabled = page < 0 || page >= pages;
      b.addEventListener('click', () => {
        state.page = page;
        redraw();
        nav.querySelector('[aria-current]') && nav.querySelector('[aria-current]').focus();
      });
      return b;
    };
    const kids = [n];
    if (pages > 1) {
      kids.push(btn('‹', state.page - 1, 'Previous page'));
      const show = new Set(
        [0, pages - 1, state.page - 1, state.page, state.page + 1].filter((p) => p >= 0 && p < pages),
      );
      let last = -1;
      [...show]
        .sort((a, b) => a - b)
        .forEach((p) => {
          if (p - last > 1) {
            const gap = document.createElement('span');
            gap.textContent = '…';
            kids.push(gap);
          }
          kids.push(btn(String(p + 1), p, 'Page ' + (p + 1), p === state.page));
          last = p;
        });
      kids.push(btn('›', state.page + 1, 'Next page'));
    }
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'How many a page');
    [10, 20, 50].forEach((v) => {
      const o = document.createElement('option');
      o.value = String(v);
      o.textContent = v + ' a page';
      o.selected = v === state.size;
      sel.append(o);
    });
    sel.addEventListener('change', () => {
      state.size = Number(sel.value);
      state.page = 0;
      redraw();
    });
    if (total > 10) kids.push(sel);
    nav.replaceChildren(...kids);
    return [state.page * state.size, to];
  }
  window.DS_PAGER = pager;
  // HOME: what needs you, from the setup steps, the vault and the updates. Each button names where it goes (Codex
  // interface audit): a run-book finding opens the Admin Console, which holds the run, until runs have a screen here.
  const GO_SAYS = {
    contracts: 'Open Contracts',
    run: 'Inspect the failed run',
    admin: 'Open Admin Console',
    setup: 'Open Setup',
    keys: 'Open Key vault',
    sec: 'Open Security',
    gate: 'Open Gate health',
    pc: 'Open This machine',
  };
  shared.homeUpdates = [];
  // Beyond setup: security findings, paused agents, flow faults
  // that are open or came back, and a filling drive, each read from the app's own records and kept 10 minutes.
  let moreAt = 0;
  let moreList = [];
  // Lists extra things that need the user, checked at most every ten minutes.
  async function needsMore() {
    if (Date.now() - moreAt < 600000) return moreList;
    moreAt = Date.now();
    const out = [];
    try {
      const s = await invoke('security_view');
      const t = s && s.last && s.last.totals;
      if (t && t.self_bad)
        out.push({
          t: 'Security: ' + t.self_bad + (t.self_bad === 1 ? ' self check failed' : ' self checks failed'),
          tip: 'Open Security, Itself, for which one and what to do.',
          level: 'red',
          go: 'sec',
        });
      if (t && t.run_hits)
        out.push({
          t: 'Security: ' + t.run_hits + (t.run_hits === 1 ? ' key found' : ' keys found') + ' in run files',
          tip: 'Rotate the key at its service, then delete the file. Security, Runs names the place.',
          level: 'red',
          go: 'sec',
        });
      if (t && (t.critical || t.high))
        out.push({
          t: 'Security: ' + (t.critical + t.high) + ' serious advisories in the open source',
          tip: 'The next signed release fixes them; Security, Open source lists each.',
          level: 'amber',
          go: 'sec',
        });
    } catch {
      /* not scanned yet */
    }
    try {
      (await invoke('key_view')).paused.forEach((a) =>
        out.push({
          t: 'Agent ' + a + ' is paused after three refusals',
          tip: 'Resume it on the Security screen, Agent keys, if you expect its requests.',
          level: 'amber',
          go: 'sec',
        }),
      );
    } catch {
      /* no vault yet */
    }
    try {
      const g = await invoke('gate_stats');
      ((g && g.value && g.value.needs) || []).forEach((n) =>
        out.push({ t: n.title, tip: n.act, level: n.level, go: 'gate' }),
      );
      const c = g && g.flow && g.flow.counts;
      if (c && (c.open || c.reopened))
        out.push({
          t:
            c.open +
            c.reopened +
            ' flow ' +
            (c.open + c.reopened === 1 ? 'fault' : 'faults') +
            ' open' +
            (c.reopened ? ', ' + c.reopened + ' came back' : ''),
          tip: 'Gate health, Flow log, shows each one and what the harness did.',
          level: c.reopened ? 'red' : 'amber',
          go: 'gate',
        });
    } catch {
      /* no run book */
    }
    try {
      const d = await invoke('drive_space');
      if (d.drive && d.drive.level !== 'ok')
        out.push({
          t: 'Your workspace drive is ' + (d.drive.level === 'critical' ? 'under 5% free' : 'under 10% free'),
          tip: 'Free space on ' + d.drive.mount + ' before runs start to fail.',
          level: d.drive.level === 'critical' ? 'red' : 'amber',
          go: 'pc',
        });
    } catch {
      /* no drive */
    }
    moreList = out;
    return out;
  }
  // True while the optional web Admin to do should show: not dismissed and no passed web check kept.
  function webTodo() {
    try {
      return localStorage.getItem('ds.web.todo') !== 'off' && localStorage.getItem('ds.web.up') !== '1';
    } catch {
      return false;
    }
  }
  // Draws the What needs you list from setup steps and checks.
  async function drawNeeds() {
    const ul = $('needs');
    const items = [];
    shared.lastSteps
      .filter((x) => x.state === 'todo')
      .slice(0, 4)
      .forEach((x) => items.push({ t: 'Setup: ' + x.title, go: 'setup' }));
    shared.homeUpdates.forEach((u) => items.push({ t: u.name + ' ' + u.latest + ' is ready to install', go: 'home' }));
    try {
      const v = await invoke('vault_status');
      if (!v.exists) items.push({ t: 'Make your key vault', go: 'keys' });
    } catch {
      /* the vault shows its own error */
    }
    // From the run log (home_view, the kit's own insights): a failed default-branch gate, a change not live, quiet
    // runs.
    if (home && home.items)
      home.items.forEach((x) =>
        items.push({
          t: x.title,
          tip: x.act,
          level: x.level,
          go: home.lastFail && /failed/.test(x.title) ? 'run' : 'admin',
        }),
      );
    if (home && home.lastFail && !(home.items || []).some((x) => /failed/.test(x.title))) {
      const f = home.lastFail;
      items.push({
        t: 'A ' + f.kind + ' run failed: "' + (f.subject || f.branch) + '"',
        tip: (f.suites.length === 1 ? '1 check' : f.suites.length + ' checks') + ' failed. Read their last lines.',
        level: 'amber',
        go: 'run',
      });
    }
    // Contracts and Team board items waiting on the operator, in every mission (comms.rs, the needs watcher).
    try {
      const n = await invoke('needs_view');
      Object.keys(n.by_mission).forEach((id) => {
        const [c, b] = n.by_mission[id];
        if (c + b)
          items.push({
            t:
              id +
              ': ' +
              (c ? c + (c === 1 ? ' contract needs' : ' contracts need') + ' you' : '') +
              (c && b ? ', ' : '') +
              (b ? b + ' from your agents' : ''),
            tip: 'Missions, Contracts: answer with a 2FA Auth Code.',
            level: 'amber',
            go: 'contracts',
          });
      });
    } catch {
      /* locked or no workspace */
    }
    (await needsMore()).forEach((x) => items.push(x));
    // A quiet, optional to do once setup is done: never a warning, gone when dismissed or once the Admin screen's web
    // check has passed.
    if (!shared.lastSteps.some((x) => x.state === 'todo') && webTodo())
      items.push({
        t: 'Optional: put your Admin on the web',
        tip: 'Only if you want it from your phone when you are away. The Admin screen walks you through it; Not now hides this.',
        level: 'quiet',
        go: 'admin',
        btn: 'Show me how',
        hide: 'ds.web.todo',
      });
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'ok';
      const d = document.createElement('span');
      d.className = 'dot';
      li.append(
        d,
        document.createTextNode(
          'All clear. Anything that needs you, now or later, shows up here: setup, updates, security findings, paused agents, failing checks and a filling drive.',
        ),
      );
      ul.replaceChildren(li);
      return;
    }
    ul.replaceChildren(
      ...items.map((x) => {
        const li = document.createElement('li');
        const d = document.createElement('span');
        d.className = 'dot';
        const t = document.createElement('span');
        t.textContent = x.t;
        if (x.level) li.dataset.level = x.level;
        if (x.tip) {
          t.title = x.tip;
          const s = document.createElement('small');
          s.className = 'needs__act';
          s.textContent = x.tip;
          t.append(s);
        }
        li.append(d, t);
        if (x.hide) {
          const n = document.createElement('button');
          n.type = 'button';
          n.className = 'ghost';
          n.textContent = 'Not now';
          n.addEventListener('click', () => {
            try {
              localStorage.setItem(x.hide, 'off');
            } catch {
              /* shown again */
            }
            drawNeeds();
          });
          li.append(n);
        }
        if (x.go !== 'home') {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = x.btn || GO_SAYS[x.go] || 'Open ' + VIEWS[x.go][0];
          b.addEventListener('click', () => {
            if (x.go === 'contracts') {
              go('missions', true);
              document.dispatchEvent(new CustomEvent('mi-tab', { detail: 'contracts' }));
            } else go(x.go, true);
          });
          li.append(b);
        }
        return li;
      }),
    );
  }

  // THE FAILED RUN: draws home.lastFail (home-view.mjs). Text only, never HTML; key shapes were masked by the engine.
  shared.runBack = { view: 'home', top: 0 };
  // Draws the newest failed run: facts, failed checks with their last lines, and the rules they name.
  function drawRun() {
    const f = home && home.lastFail;
    $('runx-none').hidden = !!f;
    $('runx-facts').replaceChildren();
    $('runx-suites').replaceChildren();
    $('runx-chips').replaceChildren();
    $('runx-rules').hidden = true;
    if (!f) return;
    const fact = (k, v) => {
      if (v == null || v === '') return;
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = String(v);
      $('runx-facts').append(dt, dd);
    };
    fact('Change', f.subject);
    fact('Branch', f.branch);
    fact('Commit', f.commit);
    fact('Pull request', f.pr ? '#' + f.pr : null);
    fact(
      'Run',
      f.kind +
        ' on ' +
        (f.machine || 'a machine') +
        ', ' +
        new Date(f.started).toLocaleString() +
        (f.seconds != null ? ', ' + Math.round(f.seconds / 6) / 10 + ' min' : ''),
    );
    fact('Why', f.why);
    if (!f.suites.length) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent =
        'The run failed before any check reported (no failed check in the book). Its log is in the Admin Console.';
      $('runx-suites').append(p);
    }
    f.suites.forEach((x, i) => {
      const d = document.createElement('details');
      d.className = 'runx__suite';
      d.open = i === 0;
      const sm = document.createElement('summary');
      const c = document.createElement('code');
      c.textContent = x.s;
      sm.append(c, document.createTextNode(' failed' + (x.sec != null ? ' after ' + x.sec + ' s' : '')));
      const pre = document.createElement('pre');
      pre.className = 'runx__tail';
      pre.tabIndex = 0;
      pre.textContent = x.tail.length
        ? x.tail.join('\n')
        : "No lines kept for this check (the book keeps a failed check's last lines for 30 days).";
      d.append(sm, pre);
      $('runx-suites').append(d);
    });
    if (f.rules.length) {
      $('runx-rules').hidden = false;
      f.rules.forEach((id) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'area';
        b.textContent = id;
        b.addEventListener('click', () => {
          go('rules');
          $('rule-q').value = id;
          $('rule-q').dispatchEvent(new Event('input'));
        });
        $('runx-chips').append(b);
      });
    }
  }

  // Asks the engine for its status again and redraws setup.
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
      $('sb-ws').textContent = 'Workspace: ' + s.workspace;
      $('ws-onedrive').hidden = !/[\\/]OneDrive( - [^\\/]+)?[\\/]/i.test(s.workspace + '\\');
      // The old kit AI file is independent of Crew. Keep it out of the setup checklist and totals.
      const crewTip = s.steps.some((x) => x.id === 'ai' && x.state !== 'done');
      s.steps = s.steps.filter((x) => x.id !== 'ai');
      if (window.Solo && !(await window.Solo.apply(s))) return;
      drawSteps(s.steps);
      prefillAuto(s.workspace);
      window.DSApp.loadGate();
      setState('ok', 'Engine running');
      const done = s.steps.filter((x) => x.state === 'done').length;
      // Your AI roles are optional: they never hold setup up. The owner may use the app while only a failed proof is
      // left (wizard.js proofLater); a later pass clears it.
      const later = (() => {
        try {
          return localStorage.getItem('ds.proofLater') === '1';
        } catch {
          return false;
        }
      })();
      if (later && s.steps.some((x) => x.id === 'proof' && x.state === 'done')) {
        try {
          localStorage.removeItem('ds.proofLater');
        } catch {
          /* nothing kept */
        }
      }
      // A kit that is installed but older than this app's is an update, not unfinished setup: it never brings the
      // wizard back or closes the other screens. The Setup screen and Home still offer Update the kit.
      const kitUpdate = s.steps.find(
        (x) => x.id === 'install' && x.state === 'todo' && /^harness\/ holds /.test(x.detail || ''),
      );
      const gate = kitUpdate
        ? s.steps.map((x) => (x === kitUpdate ? Object.assign({}, x, { state: 'done' }) : x))
        : s.steps;
      shared.kitUpdate = kitUpdate || null;
      const all = gate.length > 0 && gate.every((x) => x.state === 'done' || (x.id === 'proof' && later));
      // Once this Mission has finished setup, it stays finished: a step that needs attention later shows on Home and
      // the Setup screen, never as the wizard covering the app. It is kept per Mission (its own folder), never for the
      // whole workspace, so a new Mission still gets its setup.
      const doneKey = 'ds.setupDone.mission:' + (s.project || s.workspace);
      let finished = all;
      try {
        if (all) localStorage.setItem(doneKey, '1');
        else finished = localStorage.getItem(doneKey) === '1';
      } catch {
        /* no storage: go by the steps alone */
      }
      $('setup-progress').textContent = done + ' of ' + s.steps.length + ' steps done';
      $('setup-bar').style.width = (s.steps.length ? Math.round((done / s.steps.length) * 100) : 0) + '%';
      // Update before setup: once a run, while setup is left, the newest signed versions install first; a found app
      // update restarts the app here, so setup starts on the newest build.
      if (!finished && !shared.preUpdated && !POP) {
        shared.preUpdated = true;
        await updateBeforeSetup();
      }
      shared.setupLeft = !finished;
      document.body.classList.toggle('setup-pending', !finished);
      $('tb-finish').hidden = finished;
      const current = window.DSApp.current;
      if (!finished && current && !OPEN_IN_SETUP.includes(current) && !document.body.classList.contains('demo'))
        go('setup');
      $('enter').disabled = !finished;
      $('enter-preview').hidden = finished;
      const autoIds = AUTO_IDS;
      const autoLeft = s.steps.some((x) => autoIds.includes(x.id) && x.state === 'todo');
      $('auto').hidden = !autoLeft;
      // The next action above names the vault step, so the form's own vault line stays hidden until the form is used.
      $('a-vault-note').hidden = true;
      setupNext(s.steps, all, autoLeft);
      const left = s.steps
        .filter((x) => x.state === 'todo' && x.id !== 'ai' && !autoIds.includes(x.id))
        .map((x) => x.title);
      $('setup-note').textContent = all
        ? s.steps.every((x) => x.state === 'done')
          ? crewTip
            ? 'Required setup complete. Crew auto-assigns available workers. Changing roles is optional.'
            : 'Every step is done.'
          : 'You can open the studio. ' +
            s.steps
              .filter((x) => x.state !== 'done')
              .map((x) => (x.id === 'proof' ? 'The self-test is deferred.' : 'A kit update is available.'))
              .join(' ')
        : 'Finish the required steps to open the studio.' +
          (left.length ? ' Still with you for now: ' + left.join(', ') + '.' : '');
      shared.lastSteps = s.steps;
      // Once every step is done, Setup leaves the side menu; the top Menu keeps it.
      $('nav-setup').hidden = all;
      $('sb-engine').textContent = 'Engine running · kit ' + s.kit_version + ' verified';
      $('sb-engine').className = 'ok';
      $('sb-ws').textContent = 'Workspace ' + s.workspace;
      if (!current) go(finished && $('a-review').hidden ? 'home' : 'setup');
      else if (current === 'home') lightLine(true);
      drawNeeds();
      // THE REQUIRED SETUP WIZARD (wizard.js): while a required step is left, it covers the app until it is done.
      // A finished workspace never gets it again.
      if (!finished) {
        if (window.Wizard) window.Wizard.need(gate);
        else window.DS_WIZ_STEPS = gate; // wizard.js loads after app.js
      }
    } catch (err) {
      $('error').textContent = String(err);
      $('error').hidden = false;
      setState('bad', 'Engine stopped');
      $('sb-engine').textContent = 'Engine stopped';
      $('sb-engine').className = 'bad';
      if (!window.DSApp.current) go('setup');
    } finally {
      btn.disabled = false;
    }
  }

  // THE RULES: every rule in the kit by area, and its "Before you call it done" list, read from the kit's own rules
  // file once it passes its check. Read only here; the rules studio (Phase 2) edits. Search and filters. The search
  // reads every word of every rule (id, title and full wording); area buttons filter (several at once; none picked =
  // all); each rule opens to show all its words. Matches are marked with <mark> elements built by DOM calls, never HTML
  // strings.
  function drawRules(core, m) {
    const mine = (m && m.rules) || [];
    const name = (m && m.mission) || '';
    // The Mission's own rules are one more area, after the core (RHE) areas, so search and filters cover both.
    const r = {
      done_checklist: core.done_checklist,
      areas: core.areas.concat(
        name ? [{ letter: 'MISSION', title: 'This Mission (' + name + ')', rules: mine, mission: true }] : [],
      ),
    };
    const total = core.areas.reduce((n, a) => n + a.rules.length, 0);
    $('rules-count').textContent =
      total + ' core rules in ' + core.areas.length + ' areas' + (name ? ' · ' + mine.length + ' Mission rules' : '');
    const all = [];
    r.areas.forEach((a) =>
      a.rules.forEach((x) =>
        all.push({
          area: a.letter,
          id: x.id,
          title: x.title,
          text: x.text,
          mission: !!a.mission,
          overrides: x.overrides || null,
          hay: (x.id + ' ' + x.title + ' ' + x.text + (a.mission ? ' mission' : ' core rhe')).toLowerCase(),
        }),
      ),
    );
    drawMissionPanel(core, m);
    const max = Math.max(1, ...r.areas.map((a) => a.rules.length));
    const picked = new Set();
    const pg = { page: 0, size: 20 };
    findRules = all;
    const box = $('areas');
    box.replaceChildren();
    const buttons = r.areas.map((a) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'area';
      b.setAttribute('aria-pressed', 'false');
      const name = document.createElement('span');
      name.className = 'area__name';
      name.textContent = a.mission ? a.title : a.letter + '. ' + a.title;
      if (a.mission) b.classList.add('area--mission');
      const n = document.createElement('span');
      n.className = 'area__n';
      const bar = document.createElement('span');
      bar.className = 'area__bar';
      const fill = document.createElement('span');
      fill.style.width = Math.round((a.rules.length / max) * 100) + '%';
      bar.append(fill);
      b.append(name, n, bar);
      b.addEventListener('click', () => {
        if (picked.has(a.letter)) picked.delete(a.letter);
        else picked.add(a.letter);
        pg.page = 0;
        render();
      });
      box.append(b);
      return { b, n, a };
    });
    // Wraps the searched words in marks inside a piece of text.
    function marked(text, words) {
      const frag = document.createDocumentFragment();
      if (!words.length) {
        frag.append(text);
        return frag;
      }
      const low = text.toLowerCase();
      let i = 0;
      while (i < text.length) {
        let best = -1,
          len = 0;
        for (const w of words) {
          const at = low.indexOf(w, i);
          if (at !== -1 && (best === -1 || at < best)) {
            best = at;
            len = w.length;
          }
        }
        if (best === -1) {
          frag.append(text.slice(i));
          break;
        }
        if (best > i) frag.append(text.slice(i, best));
        const m = document.createElement('mark');
        m.textContent = text.slice(best, best + len);
        frag.append(m);
        i = best + len;
      }
      return frag;
    }
    // Draws the rules list filtered by the search words and chips.
    function render() {
      const words = $('rule-q').value.toLowerCase().split(/\s+/).filter(Boolean);
      const byWords = all.filter((x) => words.every((w) => x.hay.includes(w)));
      buttons.forEach(({ b, n, a }) => {
        const c = byWords.filter((x) => x.area === a.letter).length;
        n.textContent = words.length ? c + ' of ' + a.rules.length : String(a.rules.length);
        b.setAttribute('aria-pressed', String(picked.has(a.letter)));
        b.classList.toggle('area--none', words.length > 0 && c === 0);
      });
      const shown = byWords.filter((x) => !picked.size || picked.has(x.area));
      $('rule-shown').textContent =
        shown.length === all.length
          ? 'Showing all ' + all.length + ' rules'
          : 'Showing ' + shown.length + ' of ' + all.length + ' rules';
      $('rule-clear').hidden = !words.length && !picked.size;
      const ol = $('rule-list');
      ol.replaceChildren();
      const [a0, a1] = pager($('rule-pager'), shown.length, pg, render, 'rules');
      if (!shown.length) {
        const li = document.createElement('li');
        li.className = 'rule-none';
        li.textContent = 'No rule matches that. Try fewer or other words, or clear the area filter.';
        ol.append(li);
        return;
      }
      shown.slice(a0, a1).forEach((x) => {
        const li = document.createElement('li');
        const d = document.createElement('details');
        if (words.length && shown.length <= 3) d.open = true;
        const sm = document.createElement('summary');
        const id = document.createElement('span');
        id.className = 'rule__id';
        id.append(marked(x.id, words));
        const t = document.createElement('span');
        t.className = 'rule__t';
        t.append(marked(x.title, words));
        const tag = document.createElement('span');
        tag.className = 'rtag' + (x.mission ? ' rtag--mission' : '');
        tag.textContent = x.mission ? 'This Mission' : 'Core (RHE)';
        t.append(tag);
        if (x.overrides) {
          const o = document.createElement('span');
          o.className = 'rtag rtag--over';
          o.textContent = 'Changes core rule ' + x.overrides;
          t.append(o);
        }
        if (x.check) {
          const o = document.createElement('span');
          o.className = 'rtag rtag--check';
          o.textContent = 'Holds pushes';
          t.append(o);
        }
        sm.append(id, t);
        const body = document.createElement('p');
        body.className = 'rule__body';
        body.append(x.text ? marked(x.text, words) : 'This rule is all in its title.');
        d.append(sm, body);
        // Rules studio: feedback to the AI or a proposed change, as a note in the mission (ui/rulestudio.js).
        if (x.mission) {
          const row = document.createElement('div');
          row.className = 'rule__acts';
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'ghost tiny';
          b.textContent = 'Edit or remove';
          b.addEventListener('click', () => missionForm(x));
          row.append(b);
          d.append(row);
        } else {
          const row = document.createElement('div');
          row.className = 'rule__acts';
          [
            ['feedback', 'Feedback for my AI'],
            ['change', 'Propose a change'],
          ].forEach(([k, label]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'ghost tiny';
            b.textContent = label;
            b.addEventListener('click', () => {
              if (window.RuleStudio) window.RuleStudio.open(x.id, k);
            });
            row.append(b);
          });
          d.append(row);
        }
        li.append(d);
        ol.append(li);
      });
    }
    // Assigned, not added, because the Rules screen is drawn again on every visit and after every Mission rule save.
    $('rule-q').oninput = () => {
      pg.page = 0;
      render();
    };
    $('rule-q').onkeydown = (e) => {
      if (e.key === 'Escape') {
        $('rule-q').value = '';
        pg.page = 0;
        render();
      }
    };
    $('rule-clear').onclick = () => {
      $('rule-q').value = '';
      picked.clear();
      pg.page = 0;
      render();
      $('rule-q').focus();
    };
    render();
    const dl = $('done-list');
    dl.replaceChildren();
    r.done_checklist.forEach((x) => {
      const li = document.createElement('li');
      li.textContent = x;
      dl.append(li);
    });
  }
  // MISSION RULES: the picked Mission's own rules in its PROJECT-LESSONS.md, written through the app (mission_rule_save
  // / mission_rule_remove). The page sends only the rule's words; the app checks them, finds the file itself and asks
  // for a 2FA Auth Code when a rule changes a core rule.
  let mrList = [],
    mrWas = null;
  // The one-line form a Mission rule takes in PROJECT-LESSONS.md, for the before-and-after view.
  function missionLine(x) {
    if (!x) return '(none)';
    const c = x.check;
    const ck = !c
      ? ''
      : c.changed
        ? ' [Holds a push when ' + c.changed + ' changes]'
        : ' [Holds a push when an added line' + (c.inside ? ' in ' + c.inside : '') + ' matches ' + c.added + ']';
    return (
      '- **' +
      x.id +
      '** ' +
      x.title +
      (x.text ? ' ' + x.text : '') +
      (x.overrides ? ' (Changes core rule ' + x.overrides + '.)' : '') +
      ck
    );
  }
  // Reads the form into a rule, with empty words and no core rule left out.
  function missionFromForm() {
    const k = $('mr-ck').value;
    const pat = $('mr-ckp').value.trim();
    const ins = $('mr-cki').value.trim();
    const check =
      !k || !pat
        ? null
        : k === 'changed'
          ? { changed: pat, added: null, inside: null }
          : { changed: null, added: pat, inside: ins || null };
    return {
      id: $('mr-id').value.trim(),
      title: $('mr-title').value.trim(),
      text: $('mr-text').value.trim().replace(/\s+/g, ' '),
      overrides: $('mr-over').value || null,
      check,
    };
  }
  // Shows the 2FA box when the rule changes a core rule now or did before, and the before-and-after lines.
  function missionPreview() {
    const now = missionFromForm();
    const before = mrWas ? mrList.find((x) => x.id === mrWas) : null;
    const k = $('mr-ck').value;
    document.querySelector('.mr-ckp').hidden = !k;
    document.querySelector('.mr-cki').hidden = k !== 'added';
    const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
    const loosens = before && before.check && (!same(before.check, now.check) || now.id !== before.id);
    document.querySelector('.mr-code').hidden = !(
      now.overrides ||
      (before && (before.overrides || before.check)) ||
      loosens
    );
    $('mr-prev').hidden = !(now.id || now.title);
    $('mr-before').textContent = missionLine(before);
    $('mr-after').textContent = missionLine(now.id || now.title ? now : null);
  }
  // Opens the Mission rule form, empty for a new rule or filled with one to change.
  function missionForm(x) {
    mrWas = x ? x.id : null;
    $('mr-id').value = x ? x.id : '';
    $('mr-title').value = x ? x.title : '';
    $('mr-text').value = x ? x.text : '';
    $('mr-over').value = (x && x.overrides) || '';
    $('mr-code').value = '';
    $('mr-msg').textContent = '';
    const c = x && x.check;
    $('mr-ck').value = !c ? '' : c.changed ? 'changed' : 'added';
    $('mr-ckp').value = !c ? '' : c.changed || c.added || '';
    $('mr-cki').value = (c && c.inside) || '';
    $('mr-remove').hidden = !x;
    $('mr-save').textContent = x ? 'Save the change' : 'Save the rule';
    $('mr-form').hidden = false;
    missionPreview();
    $('mr').scrollIntoView({ block: 'start', behavior: 'smooth' });
    $(x ? 'mr-title' : 'mr-id').focus();
  }
  // Draws the Mission panel: its count, the core rule picker, and the form's buttons.
  function drawMissionPanel(core, m) {
    mrList = (m && m.rules) || [];
    const name = m && m.mission;
    $('mr-n').textContent = name
      ? mrList.length + (mrList.length === 1 ? ' rule' : ' rules') + ' in ' + name
      : 'Pick a Mission first';
    $('mr-new-open').disabled = !name;
    const sel = $('mr-over');
    const keep = sel.value;
    sel.replaceChildren(sel.options[0]);
    core.areas.forEach((a) => {
      const g = document.createElement('optgroup');
      g.label = a.letter + '. ' + a.title;
      a.rules.forEach((x) => {
        const o = document.createElement('option');
        o.value = x.id;
        o.textContent = x.id + ' ' + x.title.slice(0, 70);
        g.append(o);
      });
      sel.append(g);
    });
    sel.value = keep;
    $('mr-new-open').onclick = () => missionForm(null);
    $('mr-cancel').onclick = () => {
      $('mr-form').hidden = true;
      mrWas = null;
    };
    ['mr-id', 'mr-title', 'mr-text', 'mr-over', 'mr-ck', 'mr-ckp', 'mr-cki'].forEach((id) => {
      $(id).oninput = missionPreview;
    });
    $('mr-form').onsubmit = async (e) => {
      e.preventDefault();
      const code = $('mr-code').value.trim() || null;
      try {
        await invoke('mission_rule_save', { rule: missionFromForm(), was: mrWas, code });
        $('mr-form').hidden = true;
        mrWas = null;
        await loadRules();
        $('mr-msg').textContent = 'Saved in PROJECT-LESSONS.md. Your agents read it from there.';
      } catch (err) {
        $('mr-msg').textContent = 'Not saved: ' + String(err);
      }
    };
    $('mr-remove').onclick = async () => {
      if (!mrWas) return;
      const code = $('mr-code').value.trim() || null;
      try {
        await invoke('mission_rule_remove', { id: mrWas, code });
        $('mr-form').hidden = true;
        const gone = mrWas;
        mrWas = null;
        await loadRules();
        $('mr-msg').textContent = gone + ' removed from PROJECT-LESSONS.md.';
      } catch (err) {
        $('mr-msg').textContent = 'Not removed: ' + String(err);
      }
    };
  }
  // THIS MISSION'S WORDS: the Mission's GLOSSARY.md, read with glossary_view, changed with glossary_save and
  // glossary_remove. Drawn with DOM calls, never HTML strings.
  let glWords = [];
  let glWas = null;
  // Draws the word list, filtered by the search box.
  function glDraw() {
    const q = ($('gl-q').value || '').trim().toLowerCase();
    const shown = glWords.filter((w) => !q || (w.term + ' ' + w.meaning).toLowerCase().includes(q));
    $('gl-new-open').hidden = !!POP;
    $('gl-n').textContent = glWords.length ? glWords.length + (glWords.length === 1 ? ' word' : ' words') : '';
    $('gl-list').replaceChildren(
      ...shown.flatMap((w) => {
        const dt = document.createElement('dt');
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'linkish';
        b.textContent = w.term;
        b.addEventListener('click', () => glOpen(w));
        dt.append(b);
        const dd = document.createElement('dd');
        dd.textContent = w.meaning;
        return [dt, dd];
      }),
    );
    if (!glWords.length)
      $('gl-msg').textContent =
        'No words yet. Add the first, or ask an agent to start one as you settle what things are called.';
    else if (!shown.length) $('gl-msg').textContent = 'No word matches that search.';
    else $('gl-msg').textContent = '';
  }
  // Opens the word form, empty for a new word or filled to change one.
  function glOpen(w) {
    glWas = w ? w.term : null;
    $('gl-term').value = w ? w.term : '';
    $('gl-meaning').value = w ? w.meaning : '';
    $('gl-remove').hidden = !w;
    $('gl-form').hidden = false;
    $('gl-term').focus();
  }
  // Reads the Mission's words; hides the panel when no Mission is picked.
  async function glLoad() {
    try {
      const v = await invoke('glossary_view');
      $('gl').hidden = !v.mission;
      glWords = v.words || [];
      window.MISSION_WORDS = glWords;
      glDraw();
    } catch (err) {
      $('gl-msg').textContent = 'The words could not be read: ' + String(err);
    }
  }
  // Hooks up the words panel.
  function wireGlossary() {
    if (!$('gl')) return;
    $('gl-new-open').addEventListener('click', () => glOpen(null));
    $('gl-cancel').addEventListener('click', () => {
      $('gl-form').hidden = true;
      glWas = null;
    });
    $('gl-q').addEventListener('input', glDraw);
    $('gl-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        glWords = await invoke('glossary_save', {
          word: { term: $('gl-term').value, meaning: $('gl-meaning').value },
          was: glWas,
        });
        window.MISSION_WORDS = glWords;
        $('gl-form').hidden = true;
        const t = $('gl-term').value.trim();
        glWas = null;
        glDraw();
        $('gl-msg').textContent = t + ' saved in GLOSSARY.md.';
      } catch (err) {
        $('gl-msg').textContent = 'Not saved: ' + String(err);
      }
    });
    $('gl-remove').addEventListener('click', async () => {
      if (!glWas) return;
      try {
        glWords = await invoke('glossary_remove', { term: glWas });
        window.MISSION_WORDS = glWords;
        $('gl-form').hidden = true;
        const t = glWas;
        glWas = null;
        glDraw();
        $('gl-msg').textContent = t + ' removed from GLOSSARY.md.';
      } catch (err) {
        $('gl-msg').textContent = 'Not removed: ' + String(err);
      }
    });
    // Samantha knows the Mission's words from the start, and again whenever Home comes back (a Mission may be picked).
    glLoad();
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'home') glLoad();
    });
  }
  // Reads the kit's rules and draws the Rules screen.
  async function loadRules() {
    glLoad();
    try {
      const [core, m] = await Promise.all([invoke('kit_rules'), invoke('mission_rules').catch(() => null)]);
      drawRules(core, m);
    } catch (err) {
      $('rules-count').textContent = 'The rules could not be read: ' + String(err);
    }
  }

  // What the other parts read from this one.
  Object.assign(window.DSApp, { check, drawNeeds, drawRun, loadRules, pager, wireFind, wireGlossary });
})();
