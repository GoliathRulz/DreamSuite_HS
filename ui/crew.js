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
    showCode(on);
    draw();
    document.dispatchEvent(new CustomEvent('codemode', { detail: on }));
  }
  // Reflect one choice across the header and both Mission controls.
  function showCode(on) {
    $('advanced-code').checked = $('crew-code').checked = on;
    $('source-open').hidden = !on;
    $('advanced-hint').textContent = on
      ? 'Crew shows commands and job output. Missions includes chat.'
      : 'Turn on to read local code, view Crew commands and use Mission chat.';
    if (!on) $('source-reader').close();
  }
  // Only display user-picked source as text, forgetting it on close or navigation.
  function setupReader() {
    const dlg = $('source-reader'),
      file = $('source-pick'),
      box = $('source-lines'),
      info = $('source-info');
    let seq = 0;
    showCode(codeMode());
    $('advanced-code').onchange = (e) => setCode(e.target.checked);
    $('source-open').onclick = () => dlg.showModal();
    $('source-close').onclick = () => {
      dlg.onclose();
      dlg.close();
    };
    dlg.onclose = () => {
      seq++;
      file.value = '';
      box.textContent = info.textContent = '';
    };
    document.addEventListener('linetab', () => dlg.close());
    $('mission-pick').addEventListener('change', () => dlg.close());
    window.addEventListener('storage', (e) => {
      if (e.key === 'ds.codemode') {
        showCode(codeMode());
        draw();
        document.dispatchEvent(new CustomEvent('codemode', { detail: codeMode() }));
      }
    });
    file.onchange = async () => {
      const id = ++seq,
        f = file.files[0];
      box.textContent = info.textContent = '';
      if (!f) return;
      if (
        f.size > 524288 ||
        !/[.](?:[cm]?js|jsx|tsx?|rs|py|java|cpp|c|h|cs|swift|go|html|css|ino|sql|rb|php|vue|kt|sh|ps1)$/i.test(f.name)
      ) {
        info.textContent = 'Choose a supported source file such as .js, .rs or .py under 512 KB.';
        return;
      }
      try {
        const text = await f.text();
        if (seq !== id || !dlg.open) return;
        if (text.includes('\0')) throw Error('binary');
        const lines = text.split(/\r?\n/);
        info.textContent = lines.length + ' lines · read only';
        box.textContent = lines.map((line, i) => String(i + 1).padStart(5) + '  ' + line).join('\n');
        box.scrollTop = 0;
      } catch {
        if (seq === id) info.textContent = 'Unable to read that file as text.';
      }
    };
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
      $('crew-intake').open = false;
      $('crew-plan').replaceChildren();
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

  // Shortcuts select a role for inspection. They cannot submit the job or choose another provider.
  function shortcut(id) {
    return '/' + ({ captain: 'plan', coordinate: 'status', help: 'teach' }[id] || id);
  }

  // One introduction per role. These are local guidance, not a call to an AI.
  const greetings = {
    captain: "I'll turn your request into a plan and flag decisions that need you.",
    coordinate: "I'll sort out blockers, owners and the next handoff.",
    interface: "I'll check the flow, keyboard access and readability before you preview it.",
    art: "I'll shape the visual direction, from composition to the smallest icon.",
    sound: "I'll map out the music and sound cues, including quiet alternatives.",
    build: "I'll build the change on its own branch and report the checks.",
    test: "I'll turn your requirements into tests and show you what fails.",
    review: "I'll check the change for risks and missing evidence.",
    security: "I'll flag missing safeguards, risks, evidence gaps and what to verify next. Human reviewers decide.",
    performance: "I'll compare memory, CPU and response times under the same workload and flag regressions.",
    integrity: "I'll check writes, retries and sync receipts for missing records and stale screens.",
    accessibility: "I'll check complete journeys and separate automated results from manual tests still needed.",
    help: "I'll turn verified changes into Help and training.",
  };

  // Reuse the main guide's queue, narration, sound and reduced-motion preferences.
  function visit(r, message, kind) {
    if (!r || !window.Bot || !Object.hasOwn(greetings, r.id)) return;
    window.Bot.come('thumb', displayName(r) + ': ' + message, {
      specialist: r.id,
      kind: 'crew-' + kind + '-' + r.id,
      always: kind === 'hello' || kind === 'done',
    });
  }

  // Keep the assigned role and AI separate from the display name.
  function displayName(r) {
    return window.DSTheme?.name(r.id, r.bot) || r.bot;
  }
  // Tapping a robot gives a useful next action without changing a pick or submitting a job.
  function portrait(r) {
    const robot = el('button', 'crew-sprite ' + r.id);
    robot.type = 'button';
    window.DSTheme?.portrait(robot, r.id);
    robot.setAttribute('aria-label', 'Meet ' + displayName(r) + ', ' + r.title);
    robot.onclick = () => {
      const message =
        greetings[r.id] +
        ' ' +
        (r.blocked
          ? 'Pin a coding agent first.'
          : !r.agent
            ? 'Choose a default or pin an AI.'
            : 'Start the item title with ' + shortcut(r.id) + ' on the Team board.');
      $('crew-msg').textContent = displayName(r) + ': ' + message;
      visit(r, message, 'hello');
    };
    return robot;
  }

  // Draws the Crew tab from the view already held.
  function draw() {
    if (!view || !$('crew-roles')) return;
    const code = codeMode();
    $('crew-code').checked = code;
    const local = view.ollama;
    $('crew-ollama').textContent = !Array.isArray(local)
      ? 'Ollama is unavailable. Start it on this PC and choose Check Ollama.'
      : local.length
        ? 'Ollama connected. Ready for advisory roles: ' + local.join(', ') + '.'
        : 'Ollama connected. Open Local models and downloads to install a Qwen advisor.';
    const base = $('crew-default');
    base.replaceChildren(new Option('Automatic by role', ''));
    for (const agent of view.agents) {
      const option = new Option(agent.title + (agent.found ? '' : ' (worker unavailable)'), agent.id);
      option.disabled = !agent.found;
      base.add(option);
    }
    base.value = view.default || '';
    const automatic = view.roles.filter((r) => r.auto && r.agent).length;
    const pinned = view.roles.filter((r) => !r.auto && r.agent).length;
    $('crew-count').textContent =
      automatic +
      ' auto-assigned · ' +
      pinned +
      ' pinned. Each job needs your approval. Local models require a running server.';
    $('crew-live').replaceChildren(...(view.live ? [liveCard(view.live)] : []));
    if (!view.live) clearInterval(ticker);
    $('crew-roles').replaceChildren(
      ...view.roles.map((r) => {
        const card = el('section', 'crew__role card');
        card.append(
          el('h4', '', (r.bot ? displayName(r) + ' · ' : '') + r.title),
          el(
            'strong',
            'crew__status',
            r.agent ? (r.auto ? 'Auto-assigned · ' : 'Pinned · ') + name(r.agent) : 'Choose a default or pin an AI',
          ),
          el('small', 'hint', r.writes ? 'Edits the item branch' : 'Advice only'),
          el('p', 'hint', r.what + ' Time limit: ' + r.minutes + ' min.'),
        );
        const reason = el('details', 'hint');
        const why = !r.agent
          ? 'No compatible connected worker is ready. Check connections or pin an available worker.'
          : !r.auto
            ? 'You pinned this worker. Changing the default leaves it in place.'
            : view.default
              ? r.blocked
                ? 'The Mission default cannot take this role. Pin a compatible worker to continue.'
                : 'This role follows your Mission default. Pin another compatible worker to override it.'
              : r.agent.startsWith('qwen')
                ? 'An installed local model can advise without file access or paid tokens.'
                : 'This connected worker has a compatible command on this PC. Live tools come first, then idle tools in Crew order.';
        reason.append(el('summary', '', 'Why this AI?'), el('p', '', why));
        card.append(reason);
        if (r.restricted)
          card.append(
            el('p', 'hint', 'Team policy applies. Only permitted agents appear. Request an exception in Admin.'),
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
              : r.title + (view.default ? ' follows the Mission default.' : ' uses automatic matching.');
            document.getElementById('crew-choice-' + r.id)?.focus();
            if (window.Bot && agent)
              visit(r, 'I will use ' + name(agent) + ' for this role. Choose a Team board item to begin.', 'pick');
          } catch (e) {
            $('crew-msg').textContent = String(e);
          }
        };
        if (r.blocked) card.append(el('p', 'hint', 'This AI cannot edit files. Pin a coding agent to run this job.'));
        const choice = el('select');
        choice.id = 'crew-choice-' + r.id;
        choice.setAttribute('aria-label', 'AI for ' + r.title);
        for (const id of r.agents) {
          const agent = view.agents.find((x) => x.id === id);
          if (!agent) continue;
          const option = new Option(agent.title + (agent.found ? '' : ' (unavailable)'), id);
          option.disabled = !agent.found;
          choice.add(option);
        }
        const first = Array.from(choice.options).find((o) => !o.disabled);
        choice.value = r.agents.includes(r.agent) ? r.agent : first?.value || '';
        const pin = el('button', 'ghost', 'Pin AI');
        pin.type = 'button';
        const sync = () => {
          pin.disabled = !choice.value || choice.selectedOptions[0]?.disabled || (!r.auto && choice.value === r.agent);
        };
        choice.onchange = sync;
        sync();
        pin.onclick = () => pick(choice.value);
        row.append(choice, pin);
        if (!r.auto && r.agent) {
          const clear = el('button', 'ghost', view.default ? 'Use default' : 'Use automatic');
          clear.type = 'button';
          clear.onclick = () => pick('');
          row.append(clear);
        }
        card.append(row, portrait(r));
        if (code) card.append(el('code', '', shortcut(r.id)));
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
    const selectedMission = mission();
    if (!invoke || item.status === 'resolved') return box;
    box.append(el('strong', '', 'Run with the crew'));
    const out = el('p', 'ini__ok');
    out.setAttribute('role', 'status');
    (async () => {
      let v;
      try {
        v = await invoke('crew_view', { id: selectedMission });
      } catch (e) {
        out.textContent = String(e);
        box.append(out);
        return;
      }
      const ready = v.roles.filter((r) => r.agent && !r.blocked && v.agents.some((a) => a.id === r.agent && a.found));
      if (!ready.length) {
        box.append(
          el(
            'p',
            'hint',
            'No worker ready. In Missions, Crew, choose an available default AI or pin a compatible worker.',
          ),
        );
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
      const ask = String(item.title || '')
        .trim()
        .split(/\s+/)[0]
        .toLowerCase();
      const requested = ready.find((r) => shortcut(r.id) === ask);
      const studio = ready.some((r) => r.id === 'art') ? await invoke('a3d_status').catch(() => null) : null;
      const offer = el('div');
      let order = null;
      const suggested = requested || (!ask.startsWith('/') && ready.find((r) => r.id === 'captain'));
      let suggestedButton = null;
      const row = el('div', 'ta__row');
      ready.forEach((r) => {
        const ag = (v.agents.find((a) => a.id === r.agent) || {}).title || r.agent;
        const b = el('button', 'ta__opt');
        b.type = 'button';
        b.setAttribute('aria-pressed', 'false');
        b.append(
          el('span', '', (r.bot ? displayName(r) + ' · ' : '') + r.title),
          el(
            'small',
            '',
            (r.auto ? 'Auto-assigned · ' : 'Pinned · ') +
              ag +
              (r.writes ? ', on branch crew/' + item.id : ', reads only'),
          ),
        );
        b.addEventListener('click', () => {
          pick = r;
          offer.replaceChildren();
          order = null;
          if (r.id === 'art') {
            const eligible =
              studio?.chosen && studio.version && ['codex', 'claudecode', 'antigravity'].includes(r.agent);
            if (eligible) {
              const label = el('label');
              order = el('input');
              order.type = 'checkbox';
              label.append(order, document.createTextNode(' Work in Amazing3D on this branch'));
              offer.append(
                label,
                el(
                  'p',
                  'hint',
                  'Allow this AI to edit Mission files. A backup and harness check are required. Tools depend on your AI and installed kit. Sharing is separate.',
                ),
              );
              order.onchange = () => {
                cmd.hidden = order.checked || !codeMode();
                code.value = '';
              };
            } else
              offer.append(el('p', 'hint', 'Advice only. Enable Amazing3D and assign an editing AI for production.'));
          }
          row.querySelectorAll('.ta__opt').forEach((y) => y.setAttribute('aria-pressed', y === b ? 'true' : 'false'));
          cmd.textContent = r.command;
          cmd.hidden = !codeMode();
        });
        if (suggested === r) suggestedButton = b;
        row.append(b);
      });
      const cmd = el('pre', 'crew__cmd');
      cmd.hidden = true;
      if (suggestedButton) suggestedButton.click();
      if (ask.startsWith('/') && !requested)
        out.textContent = 'That shortcut is unavailable. Check the role in Crew or pick another job.';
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
          await invoke('crew_run', {
            item: item.id,
            role: pick.id,
            studio: pick.id === 'art' && order?.checked === true,
            expectedAgent: pick.agent,
            expectedMission: selectedMission,
            code: code.value.trim(),
          });
          visit(pick, 'I started the ' + pick.title + ' job. Follow my progress or stop me in Crew.', 'start');
          out.textContent = 'Started. Follow it on Missions, Crew tab; the result comes back on this item.';
          code.value = '';
        } catch (e) {
          out.textContent = String(e);
          visit(pick, 'I could not start. Check the message on this item before trying again.', 'blocked');
          go.disabled = false;
        }
      });
      box.append(row, offer, cmd, l, go, out);
    })();
    return box;
  }

  // Wires the tab, the switch and the job events.
  // The restart popup: how to restart that agent fully, then Confirm runs Test connection (after Connect).
  const LM_TOOLS =
    'Click the hammer next to the sliders at the top of the right sidebar. In Program, turn on dreamsuite-keys for this chat.';
  const RESTART = {
    claude: [
      'Quit Claude fully: in its window open the menu at the top left, then File, then Exit. If there is no Exit, open Task Manager (Ctrl+Shift+Esc), right-click Claude under Apps and press End task. Closing the window is not enough.',
      'Open Claude again from the Start menu.',
    ],
    claudecode: [
      'Close every Claude Code session that is running (type /exit, or close its terminal).',
      'Start claude again in your mission folder. Type /mcp: dreamsuite-keys should be listed.',
    ],
    codex: ['Close every Codex window or terminal session that is running.', 'Start Codex again.'],
    gemini: [
      'Close every Gemini CLI session that is running (type /quit, or close its terminal).',
      'Start gemini again. Type /mcp: dreamsuite-keys should be listed.',
    ],
    antigravity: [
      'Close every Antigravity CLI session that is running (type /quit, or close its terminal), and the Antigravity app if it is open.',
      'Start agy again.',
    ],
    lmstudio: [
      'Quit LM Studio fully (its icon by the clock, then Quit).',
      'Reopen LM Studio. Start a new chat with a model that supports tools. ' + LM_TOOLS,
    ],
  };
  // Walk through the shortest recovery for the actual provider without changing permissions.
  function repairSteps(row, setup, live, failed) {
    const agent = row.dataset.agent;
    const start = {
      claude: 'Open Claude desktop on this PC. For a Code tab, select Local and use the Claude Code row.',
      claudecode: 'Open Claude Code in your Mission folder. In the desktop Code tab choose Local.',
      codex: 'Resume the Mission in Codex on this PC. In MCP settings check that dreamsuite-keys is enabled.',
      gemini: 'Open Gemini CLI in your Mission folder. Type /mcp and check for dreamsuite-keys.',
      antigravity: 'Open Antigravity in the Mission folder and check that dreamsuite-keys is enabled.',
      lmstudio: 'Open a tool-capable chat in LM Studio. ' + LM_TOOLS,
    };
    let fix = row.querySelector('.agent-fix');
    if (!fix) {
      fix = el('details', 'agent-fix sub');
      fix.append(el('summary', '', 'Fix connection'), el('ol'));
      row.querySelector('.agent__text').append(fix);
    }
    fix.hidden = false;
    const key = [agent, setup, live, failed].join('/');
    if (fix.dataset.mode === key) return;
    fix.dataset.mode = key;
    fix.open = failed || setup === 'bad';
    fix.firstChild.textContent = failed
      ? 'Connection check failed. Follow these steps'
      : live
        ? 'Chat says “Transport closed”?'
        : 'Fix connection';
    const steps = [];
    if (setup !== 'on') {
      steps.push('Install and open the client once. Use Choose folder only if its settings are missing.');
      steps.push('Enter a fresh 2FA code in DreamSuite and select ' + (setup === 'bad' ? 'Reconnect.' : 'Connect.'));
    }
    steps.push(start[agent] || 'Open the client on this PC and enable dreamsuite-keys.');
    steps.push(
      'If the chat still cannot reach DreamSuite, save your work. Quit just that client completely, then reopen it and resume this Mission.',
    );
    steps.push(
      'Select Test connection to check setup. Select Prove it and match the two words in this chat to confirm both directions.',
    );
    steps.push(
      'If a request was interrupted, check Runs and the Team board before resending it. If the test still fails, share the agent name and time with Help desk. Never share a code or key.',
    );
    fix.lastChild.replaceChildren(...steps.map((s) => el('li', '', s)));
  }
  // Refresh just the wording and light, keeping focus on the current action.
  function connection(row, agent) {
    const setup = row.dataset.setup;
    const failed = row.dataset.check === '0';
    const live = setup === 'on' && !!agent?.live && !failed;
    row.querySelector('.agent-state').textContent =
      setup === 'bad'
        ? 'Needs repair'
        : failed
          ? 'Check failed'
          : setup !== 'on'
            ? 'Not connected'
            : !agent
              ? 'Activity unknown'
              : live
                ? 'Connected (active)'
                : row.dataset.verified === 'yes'
                  ? 'Ready · paused'
                  : 'Connected (not active)';
    row.querySelector('.agent__dot').dataset.s = live ? 'on' : setup === 'off' ? 'off' : 'wait';
    repairSteps(row, setup, live, failed);
    let work = row.querySelector('.agent-work');
    if (!work) {
      work = document.createElement('div');
      work.className = 'agent-work sub';
      row.querySelector('.agent__text').append(work);
    }
    work.textContent = live && agent.missions?.length ? 'Working in ' + agent.missions.join(', ') + '.' : '';
  }
  // Ollama is a loopback model service. Only a DreamSuite request counts as active.
  async function localStatus() {
    const button = $('ag-check-local');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const state = await invoke('ollama_status');
      $('ag-ollama').textContent = state === 'empty' ? 'Choose model in Crew' : 'Open Crew';
      $('ollama-dot').dataset.s = state === 'active' ? 'on' : state === 'off' ? 'off' : 'wait';
      $('ollama-state').textContent =
        state === 'active' ? 'Connected (active)' : state === 'off' ? 'Not connected' : 'Connected (not active)';
      $('ollama-detail').textContent =
        state === 'off'
          ? 'Start Ollama on this PC, then test the connection.'
          : state === 'empty'
            ? 'Ollama is running. Install a local Qwen model in Crew.'
            : state === 'active'
              ? 'Answering a Crew request.'
              : 'Local model ready for Crew.';
    } catch {
      $('ollama-state').textContent = 'Status unavailable';
      $('ollama-detail').textContent = 'Unlock DreamSuite and try again.';
      $('ollama-dot').dataset.s = 'off';
    } finally {
      button.disabled = false;
    }
  }

  // Connect Crew controls and refresh visible status rows.
  function wire() {
    setupReader();
    document.addEventListener('ollama-refresh', localStatus);
    $('ag-check-local').onclick = localStatus;
    document.addEventListener('lights-update', (e) => {
      if (!$('ollama-row').offsetParent) return;
      document.querySelectorAll('#sec-agents [data-agent]').forEach((row) =>
        connection(
          row,
          e.detail?.agents?.find((a) => a.id === row.dataset.agent),
        ),
      );
      localStatus();
    });
    if (!$('mi-p-crew')) return;
    $('ag-crew').onclick = () => {
      window.DS.go('missions');
      document.dispatchEvent(new CustomEvent('mi-tab', { detail: 'crew' }));
      $('mi-t-crew').focus();
    };
    $('ag-ollama').onclick = () => {
      $('ag-crew').click();
      $('ollama-settings').open = true;
      $('ollama-check').focus();
    };
    $('ollama-check').onclick = async () => {
      $('crew-ollama').textContent = 'Checking Ollama on this PC...';
      await load();
      if (!mission()) $('crew-ollama').textContent = 'Board a Mission in Hangar before choosing a local advisor.';
    };
    $('crew-connect').onclick = () => {
      window.DS.go('keys');
      $('sec-hello').focus();
    };
    $('crew-recheck').onclick = load;
    for (const reset of [false, true]) {
      const button = $(reset ? 'crew-reset-template' : 'crew-save-template');
      button.onclick = async () => {
        button.disabled = true;
        try {
          await invoke('crew_template', { id: mission(), reset });
          $('crew-msg').textContent = reset
            ? 'New Missions will auto-assign their crew.'
            : 'Saved for new Missions on this PC. Unpinned roles follow the default AI or auto-assign.';
        } catch (e) {
          $('crew-msg').textContent = String(e);
        } finally {
          button.disabled = false;
        }
      };
    }
    window.addEventListener('blur', () => {
      $('crew-intake').open = false;
      $('crew-plan').replaceChildren();
    });
    $('crew-intake').ontoggle = async () => {
      const panel = $('crew-intake');
      const plan = $('crew-plan');
      const id = mission();
      plan.replaceChildren();
      if (!panel.open) return;
      try {
        const data = await invoke('mission_intake', { id });
        if (!panel.open || id !== mission() || !document.hasFocus()) return;
        for (const [key, title] of Object.entries({
          devHost: 'DEV/TEST server',
          prodHost: 'PROD server',
          stage: 'Audience',
          client: 'Client',
          customer: 'End customer',
          uat: 'User acceptance testers',
          requirements: 'Requirements',
          stack: 'Proposed technology',
          checks: 'Checks',
          rules: 'Proposed rules',
        })) {
          const dt = document.createElement('dt');
          dt.textContent = title;
          const dd = document.createElement('dd');
          dd.textContent = data[key] || 'Follow up';
          plan.append(dt, dd);
        }
      } catch (e) {
        plan.textContent = String(e);
      }
    };
    $('crew-default').onchange = async (event) => {
      const id = mission();
      const base = event.target;
      base.disabled = true;
      try {
        await invoke('crew_set', { id, role: 'default', agent: base.value });
        await load();
        $('crew-msg').textContent = 'Default updated. Your pinned choices stayed the same.';
      } catch (e) {
        base.value = view?.default || '';
        $('crew-msg').textContent = String(e);
      } finally {
        base.disabled = false;
        base.focus();
      }
    };
    $('crew-pull').onclick = async () => {
      const auth = $('crew-auth');
      const message = $('crew-download');
      if (!/^\d{6}$/.test(auth.value)) {
        message.textContent = 'Enter a fresh six-digit code.';
        auth.focus();
        return;
      }
      const agent = $('crew-model').value;
      const code = auth.value;
      auth.value = '';
      $('crew-pull').disabled = true;
      message.textContent = 'Ollama is checking and downloading ' + name(agent) + '. This can take several minutes.';
      try {
        await invoke('crew_model_pull', { agent, code });
        await load();
        message.textContent = view?.agents.some((a) => a.id === agent && a.found)
          ? name(agent) + ' is ready on this PC.'
          : 'Download finished. Check Ollama to verify availability.';
      } catch (e) {
        message.textContent = String(e);
      } finally {
        $('crew-pull').disabled = false;
      }
    };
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
            const j = (v.recent || []).find(
              (x) => x.item === before.item && x.role === before.role && x.at >= before.started,
            );
            const role = v.roles.find((x) => x.id === before.role);
            if (before.mission === mission() && role) {
              const message = !j
                ? 'My job ended. Check Last jobs for the result.'
                : j.check === false
                  ? 'The harness check failed. Check Last jobs before continuing.'
                  : j.result === 'done'
                    ? 'My report is ready. Review the handoff on the Team board.'
                    : 'My job ended with status ' + j.result + '. Check Last jobs for details.';
              visit(role, message, 'done');
            }
          }
        } catch {
          /* the next open reads it */
        }
      });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
  document.addEventListener('ds-theme', () => {
    if (view) draw();
  });
  window.Crew = { RESTART, LM_TOOLS, connection, runBox, codeMode, setCode };
})();
