// THE CREW SCREENS, buttons first so anyone can use them, with a switch to code mode: the Missions screen's
// Crew tab (an agent button per role, the job running now with Stop, the Mission's crew spend (jobs, time, tokens,
// cost), the last jobs) and the Run with the crew box in a Team board item's drawer (a button per role, the
// 2FA Auth Code, Run). Code mode, one switch kept on this computer, shows the exact command each pick runs and the
// agents' raw output; with it off, everything is plain words.
// Flow: comms.js fires crew-open when the tab opens; load asks crew_view for the Mission on board and draws; a tap
// calls crew_set; TeamAct.panel (team.js) puts runBox(item) in the drawer, whose Run calls crew_run; the app sends
// crew-changed as a job moves, and the open screens draw again. Everything is written with textContent.
// Works with: src-tauri/src/lib.rs (crew_view, crew_set, crew_run, crew_stop), src-tauri/src/crew.rs, ui/comms.js
// (setTab), ui/team.js (TeamAct.panel), ui/robot.js (Bot.come), ui/index.html (#mi-p-crew), ui/app-tours.css (.crew*).
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  let view = null;
  let wasLive = null;
  let ticker = null;

  // True when Code mode is on (kept on this computer only).
  function codeMode() {
    try {
      return localStorage.getItem('ds.codemode') === 'on';
    } catch {
      return false;
    }
  }
  // Turns Code mode on or off and draws again.
  function setCode(on) {
    try {
      localStorage.setItem('ds.codemode', on ? 'on' : 'off');
    } catch {
      /* stays as it was */
    }
    draw();
    document.dispatchEvent(new CustomEvent('codemode', { detail: on }));
  }
  // The Mission on board, from the toolbar picker.
  function mission() {
    const p = $('mission-pick');
    return p ? p.value : '';
  }
  // Minutes and seconds since a time in seconds.
  function since(t) {
    const s = Math.max(0, Math.floor(Date.now() / 1000) - t);
    return Math.floor(s / 60) + ' min ' + (s % 60) + ' s';
  }
  // A time in seconds as the local date and time.
  function when(t) {
    return t ? new Date(t * 1000).toLocaleString() : '-';
  }
  // A role's name from the view.
  function roleName(id) {
    const r = view && view.roles.find((x) => x.id === id);
    return r ? r.title : id;
  }
  // An agent's name from the view.
  function name(id) {
    const a = view && view.agents.find((x) => x.id === id);
    return a ? a.title : id;
  }

  // Reads the Crew tab for the Mission on board and draws it.
  async function load() {
    if (!invoke || !$('mi-p-crew')) return;
    const id = mission();
    if (!id) {
      $('crew-roles').replaceChildren();
      $('crew-msg').textContent = 'Open Hangar and board a Mission to choose your crew.';
      return;
    }
    try {
      const updated = await invoke('crew_view', { id });
      if (id !== mission()) return;
      view = updated;
      $('crew-msg').textContent = '';
      draw();
    } catch (e) {
      $('crew-msg').textContent = String(e);
    }
  }

  // The running job's card: who, what, how long, and Stop.
  function liveCard(l) {
    const box = el('div', 'crew__live card');
    box.append(
      el('strong', '', name(l.agent) + ' is on the ' + roleName(l.role) + ' job'),
      el('span', '', l.title || l.item),
      el('span', 'hint crew__phase', l.phase + ', ' + since(l.started)),
    );
    const stop = el('button', 'ghost', 'Stop the job');
    stop.type = 'button';
    stop.addEventListener('click', async () => {
      stop.disabled = true;
      try {
        await invoke('crew_stop');
        stop.textContent = 'Stopping';
      } catch (e) {
        stop.textContent = String(e);
      }
    });
    box.append(stop);
    clearInterval(ticker);
    ticker = setInterval(() => {
      const p = box.querySelector('.crew__phase');
      if (p && view && view.live) p.textContent = view.live.phase + ', ' + since(view.live.started);
    }, 1000);
    return box;
  }

  // Draws the Crew tab from the view already held.
  function draw() {
    if (!view || !$('crew-roles')) return;
    const code = codeMode();
    $('crew-code').checked = code;
    $('crew-live').replaceChildren(...(view.live ? [liveCard(view.live)] : []));
    if (!view.live) clearInterval(ticker);
    $('crew-roles').replaceChildren(
      ...view.roles.map((r) => {
        const card = el('section', 'crew__role card');
        card.append(
          el('h4', '', r.title + (r.writes ? '' : ' (changes no file)')),
          el('p', 'hint', r.what + ' Time limit: ' + r.minutes + ' min.'),
        );
        const row = el('div', 'crew__pick');
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', 'Who does ' + r.title);
        const pick = async (agent) => {
          try {
            await invoke('crew_set', { id: mission(), role: r.id, agent });
            await load();
            $('crew-msg').textContent = agent
              ? name(agent) + ' selected for ' + r.title + '. Open Team board to choose work.'
              : r.title + ' is unassigned.';
            if (window.Bot && agent)
              window.Bot.come('thumb', name(agent) + ' does ' + r.title + ' now.', { kind: 'crew-pick', from: 'wave' });
          } catch (e) {
            $('crew-msg').textContent = String(e);
          }
        };
        r.agents.forEach((a) => {
          const ag = view.agents.find((x) => x.id === a) || { title: a, found: false };
          const b = el('button', 'crew__agent');
          b.type = 'button';
          b.setAttribute('aria-pressed', String(r.agent === a));
          b.append(
            el('span', '', ag.title),
            el(
              'small',
              '',
              ag.found
                ? r.agent === a
                  ? 'Picked'
                  : 'Tap to pick'
                : a === 'codex'
                  ? 'Codex worker unavailable. Check the local CLI.'
                  : 'Worker not found',
            ),
          );
          b.disabled = !ag.found && r.agent !== a;
          b.addEventListener('click', () => pick(r.agent === a ? '' : a));
          row.append(b);
        });
        card.append(row);
        if (code && r.command) {
          const pre = el('pre', 'crew__cmd', r.command);
          pre.setAttribute('aria-label', 'The command this pick runs');
          card.append(pre);
        }
        return card;
      }),
    );
    drawSpend(view.totals);
    const jobs = view.recent || [];
    $('crew-jobs').replaceChildren(
      ...(jobs.length
        ? jobs.map((j) => {
            const li = el('li', 'crew__job');
            li.dataset.r = j.result;
            li.append(
              el('strong', '', roleName(j.role) + ' by ' + name(j.agent) + ': ' + j.result),
              el(
                'span',
                'hint',
                when(j.at) +
                  ', ' +
                  j.minutes +
                  ' min, ' +
                  j.commits +
                  ' commit(s)' +
                  (j.check == null ? '' : j.check ? ', check passed' : ', check failed') +
                  ', branch ' +
                  j.branch,
              ),
            );
            if (j.usage)
              li.append(
                el(
                  'span',
                  'hint',
                  tokens(j.usage.input + j.usage.output) +
                    ' tokens' +
                    (j.usage.cost_usd != null ? ', about $' + j.usage.cost_usd.toFixed(2) : ''),
                ),
              );
            if (j.words) li.append(el('p', '', j.words));
            if (code && j.raw) {
              const d = el('details');
              d.append(el('summary', '', 'Raw output (last lines)'), el('pre', 'crew__cmd', j.raw));
              li.append(d);
            }
            return li;
          })
        : [el('li', 'hint', 'No crew jobs yet on this Mission.')]),
    );
  }

  // A token count as a short number a person reads at a glance (1.2k, 3.4M).
  function tokens(n) {
    return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n);
  }
  // Draws the Mission's crew spend: jobs, agent time, tokens and estimated cost, and what each agent reports.
  function drawSpend(t) {
    const ul = $('crew-spend');
    if (!ul) return;
    ul.replaceChildren();
    if (!t || !t.jobs) {
      $('crew-spend-note').textContent = 'Nothing yet: the first crew job starts the count.';
      return;
    }
    const tile = (v, l) => {
      const li = el('li', 'dt__kpi');
      li.append(el('strong', '', v), el('span', '', l));
      ul.append(li);
    };
    const h = Math.floor(t.minutes / 60);
    tile(String(t.jobs), 'jobs');
    tile((h ? h + ' h ' : '') + (t.minutes % 60) + ' min', 'agent time');
    tile(tokens(t.input + t.output), 'tokens (' + tokens(t.cached) + ' cached reads)');
    tile(t.reported ? '$' + t.cost_usd.toFixed(2) : 'n/a', 'estimated cost');
    const per = Object.keys(t.by_agent).map((a) => {
      const [j, m, tk, c] = t.by_agent[a];
      return (
        name(a) +
        ': ' +
        j +
        ' job(s), ' +
        m +
        ' min' +
        (tk ? ', ' + tokens(tk) + ' tokens' : ', tokens not reported') +
        (c ? ', about $' + c.toFixed(2) : '')
      );
    });
    $('crew-spend-note').textContent =
      'Since ' +
      when(t.since) +
      '. ' +
      per.join('. ') +
      '. Tokens and cost come from what each agent prints: Claude Code reports both (its cost is its own estimate, not your bill); agents that print neither count time only.';
  }

  // The Run with the crew box for one Team board item: a button per role that has an agent, the code, and Run.
  function runBox(item) {
    const box = el('div', 'ta__box crew__run');
    if (!invoke || item.status === 'resolved') return box;
    box.append(el('strong', '', 'Run with the crew'));
    const out = el('p', 'ini__ok');
    out.setAttribute('role', 'status');
    (async () => {
      let v;
      try {
        v = await invoke('crew_view', { id: mission() });
      } catch (e) {
        out.textContent = String(e);
        box.append(out);
        return;
      }
      const ready = v.roles.filter((r) => r.agent);
      if (!ready.length) {
        box.append(el('p', 'hint', 'No crew yet. On Missions, Crew tab, tap an agent for Build, Test or Review.'));
        return;
      }
      if (v.live) {
        box.append(
          el(
            'p',
            'hint',
            'A crew job is running (' +
              v.live.role +
              ' on ' +
              (v.live.title || v.live.item) +
              '). One at a time for now.',
          ),
        );
        return;
      }
      let pick = null;
      const row = el('div', 'ta__row');
      ready.forEach((r) => {
        const ag = (v.agents.find((a) => a.id === r.agent) || {}).title || r.agent;
        const b = el('button', 'ta__opt');
        b.type = 'button';
        b.setAttribute('aria-pressed', 'false');
        b.append(
          el('span', '', r.title),
          el('small', '', ag + (r.writes ? ', on branch crew/' + item.id : ', reads only')),
        );
        b.addEventListener('click', () => {
          pick = r;
          row.querySelectorAll('.ta__opt').forEach((y) => y.setAttribute('aria-pressed', y === b ? 'true' : 'false'));
          cmd.textContent = r.command;
          cmd.hidden = !codeMode();
        });
        row.append(b);
      });
      const cmd = el('pre', 'crew__cmd');
      cmd.hidden = true;
      const l = el('label', 'ta__code', '2FA Auth Code');
      const code = el('input');
      code.inputMode = 'numeric';
      code.maxLength = 6;
      code.autocomplete = 'one-time-code';
      code.placeholder = '6 digits';
      l.append(code);
      const go = el('button', 'go', 'Run');
      go.type = 'button';
      go.addEventListener('click', async () => {
        if (!pick) {
          out.textContent = 'Tap a job first: ' + ready.map((r) => r.title).join(', ') + '.';
          return;
        }
        if (!/^\d{6}$/.test(code.value.trim())) {
          out.textContent = 'Type the 6-digit 2FA Auth Code from your authenticator app.';
          code.focus();
          return;
        }
        go.disabled = true;
        out.textContent = 'Getting the folder ready.';
        try {
          await invoke('crew_run', { item: item.id, role: pick.id, code: code.value.trim() });
          out.textContent = 'Started. Follow it on Missions, Crew tab; the result comes back on this item.';
          code.value = '';
        } catch (e) {
          out.textContent = String(e);
          go.disabled = false;
        }
      });
      box.append(row, cmd, l, go, out);
    })();
    return box;
  }

  // Wires the tab, the switch and the job events.
  function wire() {
    if (!$('mi-p-crew')) return;
    $('ag-crew').onclick = () => {
      window.DS.go('missions');
      document.dispatchEvent(new CustomEvent('mi-tab', { detail: 'crew' }));
      $('mi-t-crew').focus();
    };
    $('crew-connect').onclick = () => {
      window.DS.go('keys');
      $('sec-hello').focus();
    };
    $('crew-recheck').onclick = load;
    $('crew-work').onclick = () => window.DS.go('team');
    document.addEventListener('crew-open', load);
    $('crew-code').addEventListener('change', (e) => setCode(e.target.checked));
    const L = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
    if (L)
      L('crew-changed', async () => {
        if (!invoke) return;
        try {
          const v = await invoke('crew_view', { id: mission() });
          const before = wasLive;
          wasLive = v.live;
          view = v;
          if (!$('mi-p-crew').hidden) draw();
          if (before && !v.live && window.Bot) {
            const j = (v.recent || [])[0];
            window.Bot.come(
              j && j.result === 'done' ? 'thumb' : 'wrench',
              j
                ? 'The crew finished: ' + roleName(j.role) + ', ' + j.result + '. The answer is on the Team board item.'
                : 'The crew job ended.',
              { kind: 'crew-done', from: 'wave' },
            );
          }
        } catch {
          /* the next open reads it */
        }
      });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
  window.Crew = { runBox, codeMode, setCode };
})();
