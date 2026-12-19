// The window's main script, part 7: the Security section: services and the health log, the three scans, agent
// connections and their proof, self-patching and rolling an update back. Text is set with textContent only (never
// HTML); key values never come back from the app.
// Flow: go() in app.js opens Security; health_view and security_view are read and drawn; a scan runs only on a
// button press and its result is drawn when it ends.
// Works with: ui/app.js (the shared helpers), ui/badges.js, src-tauri/src/security.rs and lib.rs (the commands).
(function () {
  'use strict';
  // What this part reads from the parts before it.
  const { $, bars, botSum, feed3d, invoke, openVault, pager, shared, shortDay, store, vdlg } = window.DSApp;
  // SECURITY. health_view: services and the health log; security_view / security_scan: the three scans (security.rs).
  // Text only; every number comes from the app.
  function wireSec() {
    const SEV = [
      ['ch', 'Critical or high', (a) => a.severity === 'critical' || a.severity === 'high'],
      ['m', 'Medium', (a) => a.severity === 'medium'],
      ['l', 'Low', (a) => a.severity === 'low'],
      ['o', 'Not rated', (a) => !['critical', 'high', 'medium', 'low'].includes(a.severity)],
    ];
    const SVC = { admin: 'The Admin', speech: "Samantha's speech engine" };
    const STATE = {
      ok: ['Running', 'ok'],
      restarting: ['Restarting', 'busy'],
      stopped: ['Not running', ''],
      gaveup: ['Stopped: needs you', 'bad'],
    };
    let tab = 'over',
      view = null,
      health = null,
      timer = null;
    const osPg = { page: 0, size: 10 },
      runPg = { page: 0, size: 10 },
      logPg = { page: 0, size: 20 };
    let osShow = 'adv',
      logShow = 'all';
    const td = (t) => {
      const c = document.createElement('td');
      c.textContent = t == null ? '' : String(t);
      return c;
    };
    const row = (...cells) => {
      const r = document.createElement('tr');
      r.append(...cells.map((c) => (c instanceof Node ? c : td(c))));
      return r;
    };
    const when = (at) =>
      at
        ? new Date(at * 1000).toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })
        : '';
    // Switches the Security tab and draws it.
    function setTab(t, focus) {
      tab = t;
      document.querySelectorAll('.sec__tabs [role="tab"]').forEach((b) => {
        const on = b.dataset.tab === t;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        if (on && focus) b.focus();
      });
      document.querySelectorAll('.sec__tabs [role="tabpanel"]').forEach((p) => {
        p.hidden = p.id !== 'sec-p-' + t;
      });
      store.set('sec.tab', t);
      draw();
    }
    document.querySelectorAll('.sec__tabs [role="tab"]').forEach((b, i, all) => {
      b.addEventListener('click', () => setTab(b.dataset.tab));
      b.addEventListener('keydown', (e) => {
        const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (k) {
          e.preventDefault();
          setTab(all[(i + k + all.length) % all.length].dataset.tab, true);
        }
      });
    });
    // Draws a row of filter chips and marks the current one.
    function chips(box, items, cur, pick) {
      box.replaceChildren(
        ...items.map(([v, label]) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'area';
          b.textContent = label;
          b.setAttribute('aria-pressed', String(v === cur));
          b.addEventListener('click', () => pick(v));
          return b;
        }),
      );
    }
    // WHERE IS THE ISSUE: every red
    // number takes you to the tab that shows it, and a failed check there says what to do, with a button where the app
    // can do it.
    function issueTab(t) {
      return !t ? null : t.self_bad ? 'self' : t.run_hits ? 'runs' : t.critical + t.high ? 'os' : null;
    }
    // Draws the Security tab's number tiles.
    function kpis() {
      const t = view && view.last && view.last.totals;
      const ch = t ? t.critical + t.high : 0;
      const items = t
        ? [
            [t.self_ok + ' of ' + (t.self_ok + t.self_bad), 'self checks pass', t.self_bad ? 'bad' : 'ok', 'self'],
            [
              t.osv_error ? 'not checked' : String(t.advisories),
              'open source advisories',
              t.osv_error ? '' : ch ? 'bad' : 'ok',
              'os',
            ],
            [String(ch), 'critical or high', ch ? 'bad' : 'ok', 'os'],
            [String(t.packages), 'open source packages checked', ''],
            [String(t.run_files), 'run files scanned', ''],
            [String(t.run_hits), 'keys found in runs', t.run_hits ? 'bad' : 'ok', 'runs'],
          ]
        : [['none yet', 'scans', '']];
      $('sec-kpis').replaceChildren(
        ...items.map(([v, l, st, go]) => {
          const li = document.createElement('li');
          if (st) li.dataset.state = st;
          const a = document.createElement('span');
          a.className = 'kpi__v';
          a.textContent = v;
          const b = document.createElement('span');
          b.className = 'kpi__l';
          b.textContent = l;
          if (st === 'bad' && go) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'kpi__go';
            const m = document.createElement('span');
            m.className = 'kpi__more';
            m.textContent = 'Show me and how to fix it';
            btn.append(a, b, m);
            btn.addEventListener('click', () => setTab(go, true));
            li.append(btn);
          } else li.append(a, b);
          return li;
        }),
      );
    }
    // Draws Security's charts over time.
    function charts() {
      const hist = ((view && view.history) || []).slice(-12);
      const days = hist.map((h) => ({ day: new Date(h.at * 1000).toISOString().slice(0, 10), h }));
      const layers = [
        { cls: 'sev-ch', value: (d) => d.h.critical + d.h.high },
        { cls: 'sev-m', value: (d) => d.h.medium },
        { cls: 'sev-l', value: (d) => d.h.low },
        { cls: 'sev-o', value: (d) => d.h.other },
      ];
      if (days.length) {
        bars(
          $('sec-trend'),
          days,
          layers,
          (d) => d.h.advisories + ' advisories (' + (d.h.critical + d.h.high) + ' critical or high), ' + when(d.h.at),
        );
        feed3d(
          'sec-trend',
          days.map((d) => ({
            label: when(d.h.at),
            parts: [
              { v: d.h.critical + d.h.high, color: '#e86a7e' },
              { v: d.h.medium, color: '#c08a30' },
              { v: d.h.low, color: '#9a86f5' },
              { v: d.h.other, color: '#2fa8c8' },
            ],
          })),
        );
      }
      const ev = (health && health.events) || [];
      const today = new Date();
      const out = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        out.push({ day: d.toISOString().slice(0, 10), n: 0 });
      }
      for (const e of ev) {
        if (!/restarted|came back|repaired|started again|built-in kit/.test(e.what)) continue;
        const k = new Date(e.at * 1000).toISOString().slice(0, 10);
        const hit = out.find((x) => x.day === k);
        if (hit) hit.n += 1;
      }
      const total = out.reduce((t, d) => t + d.n, 0);
      $('sec-heal-now').textContent = total ? total + ' in 14 days' : 'none in 14 days';
      bars($('sec-heal'), out, [{ cls: 'sev-l', value: (d) => d.n }], (d) => d.n + ' restarts or repairs');
      feed3d(
        'sec-heal',
        out.map((d) => ({ label: shortDay(d.day), parts: [{ v: d.n, color: '#9a86f5' }] })),
      );
    }
    // Draws Security's watched services table.
    function services() {
      const list = (health && health.services) || [];
      $('sec-svc').replaceChildren(
        ...list.map((s) => {
          const li = document.createElement('li');
          const n = document.createElement('strong');
          n.textContent = SVC[s.name] || s.name;
          const [label, st] = STATE[s.state] || [s.state, ''];
          const p = document.createElement('span');
          p.className = 'pill';
          if (st) p.dataset.state = st;
          p.textContent = label;
          const r = document.createElement('span');
          r.className = 'sub';
          r.textContent =
            s.restarts === 1 ? 'Restarted once by the app' : 'Restarted ' + s.restarts + ' times by the app';
          li.append(n, p, r);
          return li;
        }),
      );
    }
    // What to do when a self check fails, by its name (lib.rs security_scan). Only the app's own fixed commands.
    const FIXES = {
      'Built-in kit': {
        say: 'The kit shipped inside the app does not match its manifest, so the app will not run it. Install DreamSuite again from its newest release page, which puts back a whole, signed copy. Your settings and vault are kept.',
      },
      'Installed update': {
        say: 'An Amazing3D or rules update on this computer no longer matches its signed file list, so the built-in copy is used and nothing unsafe runs. Roll back below, or install the update again from the updates banner.',
      },
      'Speech engine': {
        say: "One of the files of Samantha's speech engine does not match its pinned fingerprint, so it is not used. Reinstalling downloads a clean copy and checks every file again.",
        label: 'Reinstall the speech engine',
        act: async () => {
          await invoke('speech_remove');
          await invoke('speech_install');
        },
      },
      Settings: {
        say: 'The settings file could not be read. The app puts back its last good copy by itself at the next check: press Scan now.',
        label: 'Scan now',
        act: async () => {},
      },
    };
    // Draws Security's self check list and roll back buttons.
    function self() {
      rollbacks();
      const c = (view && view.last && view.last.checks) || [];
      $('sec-self').replaceChildren(
        ...(c.length
          ? c.map((x) => {
              const p = document.createElement('span');
              p.className = 'pill';
              p.dataset.state = x.ok ? 'ok' : 'bad';
              p.textContent = x.ok ? 'Pass' : 'Fail';
              const cell = document.createElement('td');
              cell.append(p);
              if (x.ok) return row(x.name, cell, x.files || '', x.detail);
              const d = document.createElement('td');
              const why = document.createElement('p');
              why.className = 'fail__why';
              why.textContent = x.detail;
              const fix = FIXES[x.name] || {
                say: 'Press Scan now to check again. If it still fails, reinstall DreamSuite from its newest release.',
              };
              const how = document.createElement('p');
              how.className = 'fail__fix';
              how.textContent = 'What to do: ' + fix.say;
              d.append(why, how);
              if (fix.act) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'go';
                b.textContent = fix.label;
                const note = document.createElement('span');
                note.className = 'sub';
                note.setAttribute('role', 'status');
                b.addEventListener('click', async () => {
                  b.disabled = true;
                  note.textContent = ' Working...';
                  try {
                    await fix.act();
                    note.textContent = ' Done. Checking again...';
                    $('sec-scan').click();
                  } catch (err) {
                    note.textContent = ' ' + String(err);
                    b.disabled = false;
                  }
                });
                d.append(b, note);
              }
              return row(x.name, cell, x.files || '', d);
            })
          : [row('No scan yet', '', '', 'Press Scan now.')]),
      );
    }
    // ROLL BACK: the installed Amazing3D and rules copies, with the kept one and a button to go back to it.
    async function rollbacks() {
      let list;
      try {
        list = await invoke('updates_installed');
      } catch {
        list = [];
      }
      const ul = $('sec-rb');
      ul.replaceChildren(
        ...list.map((c) => {
          const li = document.createElement('li');
          const n = document.createElement('strong');
          n.textContent = c.name;
          const v = document.createElement('span');
          v.className = 'sub';
          v.textContent = c.current
            ? 'In use: v' + c.current + (c.previous ? '. Kept: v' + c.previous : '. No earlier copy kept')
            : 'The built-in copy (no update installed)';
          li.append(n, v);
          if (c.current && c.previous) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'ghost';
            b.textContent = 'Roll back to v' + c.previous;
            const say = document.createElement('span');
            say.className = 'sub';
            say.setAttribute('aria-live', 'polite');
            b.addEventListener('click', async () => {
              b.disabled = true;
              say.textContent = 'Checking the kept copy...';
              try {
                const to = await invoke('updates_roll_back', { id: c.id });
                say.textContent = 'Back on v' + to + '.';
                setTimeout(rollbacks, 1500);
              } catch (err) {
                say.textContent = String(err);
                b.disabled = false;
              }
            });
            li.append(b, say);
          }
          return li;
        }),
      );
    }
    // Draws Security's package advisories and package list.
    function os() {
      const L = view && view.last;
      const adv = (L && L.advisories) || [],
        pk = (L && L.packages) || [];
      $('sec-os-sum').textContent = !L
        ? 'No scan yet.'
        : L.osv_error
          ? 'The open source check could not reach OSV: ' + L.osv_error + '. The other scans ran.'
          : adv.length +
            (adv.length === 1 ? ' advisory affects ' : ' advisories affect ') +
            'the ' +
            pk.length +
            ' open source packages the app is built from.';
      chips(
        $('sec-os-f'),
        [
          ['adv', 'Advisories (' + adv.length + ')'],
          ['all', 'All packages (' + pk.length + ')'],
        ],
        osShow,
        (v) => {
          osShow = v;
          osPg.page = 0;
          os();
        },
      );
      const q = $('sec-os-q').value.trim().toLowerCase();
      const hit = (x) =>
        !q || [x.name, x.version, x.from, x.id || '', x.summary || ''].join(' ').toLowerCase().includes(q);
      const rows =
        osShow === 'adv'
          ? adv.filter(hit)
          : pk.filter(hit).map((p) => ({ ...p, ids: adv.filter((a) => a.name === p.name && a.version === p.version) }));
      const [a, b] = pager($('sec-os-pg'), rows.length, osPg, os, 'packages');
      $('sec-os').replaceChildren(
        ...rows.slice(a, b).map((x) => {
          const list = osShow === 'adv' ? [x] : x.ids;
          const sev = document.createElement('td');
          list.slice(0, 1).forEach((v) => {
            const t = document.createElement('span');
            const k = SEV.find(([, , f]) => f(v));
            t.className = 'sevtag sev-' + k[0];
            t.textContent = k[1];
            sev.append(t);
          });
          return row(
            x.name,
            x.version,
            x.from,
            list.map((v) => v.id + (v.summary ? ': ' + v.summary : '')).join('; ') || 'none',
            sev,
            list
              .map((v) => v.fixed)
              .filter(Boolean)
              .join(', '),
          );
        }),
      );
      if (!rows.length)
        $('sec-os').replaceChildren(
          row(
            osShow === 'adv' && L && !L.osv_error ? 'None: no advisory affects these versions.' : 'Nothing to show.',
            '',
            '',
            '',
            '',
            '',
          ),
        );
    }
    // Draws Security's run log key findings.
    function runs() {
      const L = view && view.last;
      const r = (L && L.runs) || [];
      $('sec-runs-sum').textContent = !L
        ? 'No scan yet.'
        : L.totals.run_files +
          ' run files read' +
          (L.vault_checked
            ? ', vault keys included'
            : ' (open the vault before a scan to look for your own keys too)') +
          ': ' +
          (r.length ? r.length + ' findings.' : 'no keys found.');
      const [a, b] = pager($('sec-runs-pg'), r.length, runPg, runs, 'findings');
      $('sec-runs').replaceChildren(
        ...(r.length
          ? r.slice(a, b).map((x) => row(x.project, x.file, x.line, x.kind))
          : [row('Nothing found.', '', '', '')]),
      );
    }
    // Draws Security's event log with its filter.
    function log() {
      const ev = ((health && health.events) || []).filter((e) => logShow === 'all' || e.service === logShow);
      const parts = [...new Set(((health && health.events) || []).map((e) => e.service))].sort();
      chips(
        $('sec-log-f'),
        [['all', 'All'], ...parts.map((p) => [p, SVC[p] || p[0].toUpperCase() + p.slice(1)])],
        logShow,
        (v) => {
          logShow = v;
          logPg.page = 0;
          log();
        },
      );
      const [a, b] = pager($('sec-log-pg'), ev.length, logPg, log, 'events');
      $('sec-log').replaceChildren(
        ...(ev.length
          ? ev.slice(a, b).map((e) => row(when(e.at), SVC[e.service] || e.service, e.what))
          : [row('Nothing yet.', '', '')]),
      );
    }
    // HOW TO CONNECT: one popup, a tab per agent, each command built from the app's own path.
    // Claude Code and Codex: their documented `mcp add <name> -- <command>`; Codex config.toml table; LM Studio follows
    // Cursor's mcp.json notation (lmstudio.ai/docs/app/mcp); Gemini CLI `gemini mcp add -s user <name> <command>
    // [args]` and its settings.json mcpServers (google-gemini/gemini-cli docs/tools/mcp-server.md), no `trust`, so it
    // still asks.
    function connectFill(cmd) {
      const exe = String(cmd || '')
        .replace(/\s+--mcp$/, '')
        .replace(/^"|"$/g, '');
      if (!exe) return;
      $('cn-claude').textContent =
        'claude mcp add --transport stdio --scope user dreamsuite-keys -- "' + exe + '" --mcp';
      $('cn-codex').textContent = 'codex mcp add dreamsuite-keys -- "' + exe + '" --mcp';
      $('cn-codex-toml').textContent = "[mcp_servers.dreamsuite-keys]\ncommand = '" + exe + '\'\nargs = ["--mcp"]';
      $('cn-desk').textContent = JSON.stringify(
        { mcpServers: { 'dreamsuite-keys': { command: exe, args: ['--mcp'] } } },
        null,
        2,
      );
      $('cn-gemini').textContent = 'gemini mcp add -s user dreamsuite-keys "' + exe + '" --mcp';
      $('cn-gemini-json').textContent = JSON.stringify(
        { mcpServers: { 'dreamsuite-keys': { command: exe, args: ['--mcp'] } } },
        null,
        2,
      );
      // Antigravity CLI's shared config (antigravity.google/docs/cli/gcli-migration): the same mcpServers notation.
      $('cn-agy').textContent = JSON.stringify(
        { mcpServers: { 'dreamsuite-keys': { command: exe, args: ['--mcp'] } } },
        null,
        2,
      );
      $('cn-lms').textContent = JSON.stringify(
        { mcpServers: { 'dreamsuite-keys': { command: exe, args: ['--mcp'] } } },
        null,
        2,
      );
    }
    // CONNECT BUTTONS: a light per agent (grey not set up, green connected, red broken with the
    // reason), one button that reads Connect, Disconnect or Reconnect, and Test connection with its result underneath.
    const agentSaid = {};
    // The vault must be open (the 2FA secret lives in it). Closed: the vault box opens on this screen; once it is open
    // the user types the NEXT code (a code is never accepted twice) and presses the button again. No screen change.
    let afterVault = null;
    vdlg.addEventListener('close', async () => {
      const a = afterVault;
      afterVault = null;
      if (!a) return;
      let open = false;
      try {
        open = (await invoke('vault_status')).open;
      } catch {
        /* the vault said why */
      }
      agentSaid[a.id] = open
        ? [
            '1',
            'The vault is open. Type your NEXT 2FA Auth Code (the one you used to open it will not work twice), then press the button again.',
          ]
        : ['0', 'The vault is still closed, so nothing was changed.'];
      agents();
      $('ag-code').focus();
    });
    // Runs an action that needs the vault open and a code.
    async function withCode(a, run) {
      let open = false;
      try {
        open = (await invoke('vault_status')).open;
      } catch {
        /* shown below */
      }
      if (!open) {
        afterVault = a;
        openVault();
        return;
      }
      const code = $('ag-code').value.trim();
      if (!/^\d{6}$/.test(code)) {
        agentSaid[a.id] = ['0', 'Type your 2FA Auth Code in the box above first.'];
        agents();
        $('ag-code').focus();
        return;
      }
      run(code);
    }
    const addGuide = window.clientGuides($, invoke, agents);
    // Draws the agent connection cards with their lights.
    async function agents() {
      let list;
      try {
        list = await invoke('agent_connect_view');
      } catch (err) {
        $('sec-agents').textContent = String(err);
        return;
      }
      // The live connections (lights.js reads the same): green only while the AI's DreamSuite tool is running now.
      let lit = null;
      try {
        lit = await invoke('agent_lights');
      } catch {
        lit = null;
      }
      document.dispatchEvent(new Event('ollama-refresh'));
      $('sec-agents').replaceChildren(
        ...list.map((a) => {
          const row = document.createElement('div');
          row.className = 'agent';
          // Three lights: grey not set up, yellow set up but not connected now (or its setting needs a fix), green
          // connected now. The hello proof is told in words beside it.
          const proof = proofs()[a.id];
          const proven = a.status === 'on' && !!proof;
          const la = lit && lit.agents.find((x) => x.id === a.id);
          const live = a.status === 'on' && !!(la && la.live);
          const dot = document.createElement('span');
          dot.className = 'agent__dot';
          dot.dataset.s = a.status === 'off' ? 'off' : live ? 'on' : 'wait';
          dot.setAttribute('aria-hidden', 'true');
          row.dataset.agent = a.id;
          row.dataset.setup = a.status;
          const name = document.createElement('strong');
          name.textContent =
            a.title + (a.id === 'gemini' ? ' (legacy)' : a.id === 'antigravity' ? ' (recommended)' : '');
          const why = document.createElement('span');
          why.className = 'sub';

          const proofWords = proven
            ? ' Proven: ' + proof.client + ' said hello on ' + new Date(proof.at * 1000).toLocaleString() + '.'
            : ' Not proven yet: press Prove it.';
          why.textContent = a.status === 'on' ? proofWords : a.reason;
          if (a.id === 'claude' && !proven)
            why.textContent +=
              " Regular Claude chats and Cowork run on Anthropic's servers on Pro, Max and Ultra plans (since October 2026), so they cannot reach DreamSuite: for Claude, connect Claude Code and use the desktop app's Code tab set to Local.";
          if (a.id === 'claude' && a.status === 'on' && proofs().claudecode && !proven)
            why.textContent =
              'Your Claude Code tab is proven. This separate row is for desktop chat. Use the Code tab set to Local for this Mission.';
          const said = document.createElement('p');
          said.className = 'agent__said';
          said.hidden = !agentSaid[a.id];
          if (agentSaid[a.id]) {
            said.textContent = agentSaid[a.id][1].replace(
              'Test confirmed, operational:',
              'Settings test passed. This checks setup only.',
            );
            said.dataset.ok = agentSaid[a.id][0];
          }
          const main = document.createElement('button');
          main.type = 'button';
          main.className = a.status === 'on' ? 'ghost' : 'go';
          main.textContent = a.status === 'on' ? 'Disconnect' : a.status === 'bad' ? 'Reconnect' : 'Connect';
          main.disabled = !a.installed;
          const test = document.createElement('button');
          test.type = 'button';
          test.className = 'ghost';
          test.textContent = 'Test connection';
          test.disabled = a.status === 'off';
          const prove = document.createElement('button');
          prove.type = 'button';
          prove.className = proven ? 'ghost' : 'go';
          prove.textContent = 'Prove it';
          prove.hidden = a.status !== 'on';
          prove.addEventListener('click', () => proveFlow(a));
          // CHOOSE FOLDER: the OS folder window picks it (agent_folder_pick); the page sends no path.
          const where = document.createElement('button');
          where.type = 'button';
          where.className = 'ghost';
          where.textContent = a.chosen ? 'Use usual folder' : 'Choose folder';
          where.title = a.file;
          where.hidden = a.id === 'claudecode';
          where.addEventListener('click', () =>
            withCode(a, async (code) => {
              try {
                const r = await invoke(a.chosen ? 'agent_folder_reset' : 'agent_folder_pick', { agent: a.id, code });
                if (r) agentSaid[a.id] = ['1', r];
              } catch (err) {
                agentSaid[a.id] = ['0', String(err)];
              }
              $('ag-code').value = '';
              agents();
            }),
          );
          const go = async (cmd, args) => {
            main.disabled = test.disabled = true;
            if (cmd !== 'agent_test') {
              $('ag-code').value = '';
              flow(a, cmd, args);
              return;
            }
            try {
              agentSaid[a.id] = ['1', await invoke(cmd, args)];
            } catch (err) {
              agentSaid[a.id] = ['0', String(err)];
            }
            agents();
          };
          main.addEventListener('click', () =>
            withCode(a, (code) => go(a.status === 'on' ? 'agent_disconnect' : 'agent_connect', { agent: a.id, code })),
          );
          test.addEventListener('click', () => {
            said.hidden = false;
            said.dataset.ok = '';
            said.textContent = 'Testing...';
            go('agent_test', { agent: a.id });
          });
          const text = document.createElement('div');
          text.className = 'agent__text';
          text.append(name, why, said);
          const btns = document.createElement('div');
          btns.className = 'agent__btns';
          const state = document.createElement('strong');
          state.className = 'agent-state';
          btns.append(state, main, prove, test, where);
          addGuide(btns, a.id);
          row.append(dot, text, btns);
          window.Crew.connection(row, la);
          return row;
        }),
      );
    }
    // The restart popup: how to restart that agent fully, then Confirm runs Test connection (after Connect).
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
        'Open LM Studio again. In the right sidebar, open Program. Enable dreamsuite-keys and use a new chat with a model that supports tools.',
      ],
    };
    // The status box: each step working, done or failed, the robot posing along, then "restart it" and Confirm.
    function flowStep(text) {
      const li = document.createElement('li');
      li.dataset.s = 'work';
      li.textContent = text;
      $('ag-flow').append(li);
      return (state, more, whole) => {
        li.dataset.s = state;
        if (whole) li.textContent = whole;
        else if (more) li.textContent = text + ': ' + more;
      };
    }
    // Reset shared controls and invalidate callbacks from the previous dialog.
    let dialogId = 0;
    // Hide agent-specific controls before showing another service.
    function resetDialog() {
      $('ag-flow').replaceChildren();
      $('ag-ways').replaceChildren();
      for (const id of ['ag-ways', 'ag-cloud-note', 'ag-restart-box', 'ag-flow-end', 'ag-restart-ok', 'ag-match'])
        $(id).hidden = true;
      $('ag-restart-later').textContent = 'Close';
      return ++dialogId;
    }
    // Runs Connect, Disconnect or Test for one agent with its robot flow.
    async function flow(a, cmd, args) {
      const d = $('ag-restart');
      const connect = cmd === 'agent_connect';
      const verb = connect ? (a.status === 'bad' ? 'Reconnecting' : 'Connecting') : 'Disconnecting';
      $('ag-restart-h').textContent = verb + ' ' + a.title;
      const current = resetDialog();
      const bot = window.Bot ? window.Bot.sit($('ag-bot'), 'wrench', 84) : null;
      const pose = (p) => {
        if (bot && window.Bot) window.Bot.setPose(bot.img, p);
      };
      d.showModal();
      const s1 = flowStep('Checking your 2FA Auth Code and the key vault');
      const s2 = flowStep(
        (connect ? 'Adding dreamsuite-keys to ' : 'Removing dreamsuite-keys from ') +
          a.title +
          "'s settings, keeping a backup",
      );
      let said;
      try {
        said = await invoke(cmd, args);
      } catch (err) {
        if (current !== dialogId) return;
        const e = String(err);
        const codeBad = /match|code|vault|wrong tries/i.test(e) && !/settings file|JSON|TOML|installed/i.test(e);
        if (codeBad) {
          s1('bad', e);
          s2('skip');
        } else {
          s1('ok');
          s2('bad', e);
        }
        agentSaid[a.id] = ['0', e];
        pose('idle');
        $('ag-flow-end').textContent = 'Nothing was changed. Fix what it says, then try again.';
        $('ag-flow-end').dataset.ok = '0';
        $('ag-flow-end').hidden = false;
        agents();
        return;
      }
      s1('ok');
      s2('ok');
      agentSaid[a.id] = ['1', said];
      proofSet(a.id, null);
      agents();
      pose('thumb');
      if (current !== dialogId || !d.open) return;
      const s3 = flowStep('Ready: restart ' + a.title);
      $('ag-restart-say').textContent = a.title + ' reads its settings only when it starts, so restart it now:';
      $('ag-restart-steps').replaceChildren(
        ...(RESTART[a.id] || []).concat('Come back here and press the button below.').map((t) => {
          const li = document.createElement('li');
          li.textContent = t;
          return li;
        }),
      );
      $('ag-restart-box').hidden = false;
      $('ag-restart-ok').hidden = false;
      $('ag-restart-later').textContent = 'Later';
      $('ag-restart-ok').textContent = connect ? 'I restarted it: confirm and test' : 'I restarted it: confirm';
      $('ag-restart-ok').onclick = async () => {
        $('ag-restart-ok').hidden = true;
        $('ag-restart-box').hidden = true;
        s3('ok', '', a.title + ' restarted');
        if (!connect) {
          pose('cheer');
          $('ag-flow-end').textContent = a.title + ' is disconnected.';
          $('ag-flow-end').dataset.ok = '1';
          $('ag-flow-end').hidden = false;
          $('ag-restart-later').textContent = 'Done';
          return;
        }
        pose('scan');
        const s4 = flowStep('Testing the connection');
        try {
          const t = await invoke('agent_test', { agent: a.id });
          if (current !== dialogId || !d.open) return;
          s4('ok', t);
          agentSaid[a.id] = ['1', t];
        } catch (err) {
          if (current !== dialogId) return;
          s4('bad', String(err));
          agentSaid[a.id] = ['0', String(err)];
          pose('idle');
          $('ag-flow-end').textContent = 'The test did not pass. Check what it says, then press Test connection again.';
          $('ag-flow-end').dataset.ok = '0';
          $('ag-flow-end').hidden = false;
          $('ag-restart-later').textContent = 'Close';
          agents();
          return;
        }
        agents();
        proveSteps(a, pose);
      };
      $('ag-restart-later').onclick = () => d.close();
    }
    $('ag-restart-later').onclick = () => $('ag-restart').close();
    // Proven connections, kept on this computer: { agent id: { client, at } }, set when the user presses They match.
    function proofs() {
      try {
        return JSON.parse(localStorage.getItem('ds.agent.proof') || '{}') || {};
      } catch {
        return {};
      }
    }
    // Saves or clears one agent's proof (Disconnect clears it; a new Connect must be proven again).
    function proofSet(id, v) {
      const p = proofs();
      if (v) p[id] = v;
      else delete p[id];
      try {
        localStorage.setItem('ds.agent.proof', JSON.stringify(p));
      } catch {
        /* storage off */
      }
    }
    // Prove it on a connected agent's row: the same check as after Connect, in the connecting box.
    function proveFlow(a) {
      const d = $('ag-restart');
      $('ag-restart-h').textContent = a ? 'Proving ' + a.title : 'Say hello to your AI';
      resetDialog();
      const bot = window.Bot ? window.Bot.sit($('ag-bot'), 'wrench', 84) : null;
      d.showModal();
      proveSteps(a, (p) => {
        if (bot && window.Bot) window.Bot.setPose(bot.img, p);
      });
    }
    // Missing tools cannot establish where a chat runs.
    const HELLO_LINE =
      'Tell DreamSuite hello, using the dreamsuite-keys tool on my PC. Call say_hello with hello set to Hello DreamSuite. Return only the two proof words from the tool. If unavailable, say tool unavailable. Never guess the words.';
    // Where a user talks to Claude, each with its own steps (Claude's own button names, code.claude.com/docs/en/desktop
    // and /claude-projects). A regular Claude chat or Cowork runs on Anthropic's servers and cannot reach this PC.
    const CLAUDE_WAYS = [
      {
        id: 'open',
        title: 'Claude Code, opened for you (easiest)',
        open: true,
        steps: [
          'Connect the Claude Code row on this screen first (2FA Auth Code, then Connect).',
          "Press Open Claude Code here. A terminal opens in your Mission's folder with the hello already typed.",
          'Press Enter in that window. If Claude asks to use dreamsuite-keys, allow it.',
          'Come back here: the hello appears by itself. Check that the two words match, and press They match.',
        ],
      },
      {
        id: 'tab',
        title: 'The Code tab in the Claude desktop app',
        steps: [
          'Connect the Claude Code row on this screen first (2FA Auth Code, then Connect).',
          'Open the Claude desktop app and click the Code tab.',
          'Start a new session. A session that was already open may not see DreamSuite.',
          'Near the message box, set where Claude runs to Local, not Cloud.',
          "Choose your Mission's folder.",
          'Paste the line below and send it. If Claude asks to use dreamsuite-keys, allow it.',
          'Come back here: the hello appears by itself. Check that the two words match, and press They match.',
        ],
      },
      {
        id: 'project',
        title: 'A Claude project',
        steps: [
          'Connect the Claude Code row on this screen first: a project thread on this PC runs as Claude Code.',
          "Once per PC, in the Claude desktop app's settings: set Remote Control to Continue and start new sessions, and add your Mission's folder to Folders. Keep the app open and the PC awake.",
          'In the project, press + beside the message box and choose Work locally (in the desktop app: Work in a local folder).',
          'Paste the line below and send it.',
          'If a card asks for the folder, check that it is the right one and press Allow once.',
          'Look for the laptop icon at the top of the thread: it means the thread runs on this PC.',
          'Come back here: the hello appears by itself. Check that the two words match, and press They match.',
        ],
      },
    ];
    // Which Agent connections row a client is, by the name its MCP client gives (INFERRED from the public index
    // npm mcp-client-capabilities 0.0.14 and our own tests; a label, never proof). Unknown senders prove no row.
    function rowOf(client) {
      const c = String(client || '').toLowerCase();
      if (c.includes('claude-code')) return 'claudecode';
      if (c.includes('codex')) return 'codex';
      if (c.includes('antigravity')) return 'antigravity';
      if (c.includes('gemini')) return 'gemini';
      if (c.includes('lm') && c.includes('studio')) return 'lmstudio';
      if (c.includes('claude')) return 'claude';
      return '';
    }
    // CONNECTION PROOF: Prove it waits for the agent's hello (keyhand.rs say_hello); the hello shows here with who sent
    // it and two proof words the agent shows in its chat too. The user presses They match, and only then is the light
    // green, on the row of the agent that actually answered.
    async function proveSteps(a, pose) {
      const current = dialogId;
      pose('scan');
      const title = a ? a.title : 'your AI';
      const s5 = flowStep('Waiting for ' + title + ' to say hello');
      try {
        await invoke('agent_proof_start');
      } catch (err) {
        s5('bad', String(err));
        return;
      }
      if (current !== dialogId || !$('ag-restart').open) return;
      const claudeish = !a || a.id === 'claudecode' || a.id === 'claude';
      $('ag-restart-say').textContent = claudeish
        ? 'DreamSuite works with Claude when Claude is running on this PC. Where do you want to use it?'
        : 'Last step, the real proof: in ' + a.title + ' on this PC (a new session started after Connect):';
      const steps = $('ag-restart-steps');
      const lineLi = () => {
        const li = document.createElement('li');
        const pre = document.createElement('code');
        pre.className = 'ag-proof__line';
        pre.textContent = HELLO_LINE;
        const cp = document.createElement('button');
        cp.type = 'button';
        cp.className = 'ghost';
        cp.textContent = 'Copy';
        cp.addEventListener('click', () => {
          try {
            navigator.clipboard.writeText(HELLO_LINE);
            cp.textContent = 'Copied';
          } catch {
            /* select by hand */
          }
        });
        li.append(pre, ' ', cp);
        return li;
      };
      const plain = (t) => {
        const li = document.createElement('li');
        li.textContent = t;
        return li;
      };
      const show = (way) => {
        const list = way
          ? way.steps
          : [
              'Paste the line below and send it. Allow dreamsuite-keys if asked.',
              'Come back here: the hello appears by itself. Check that the two words match, and press They match.',
            ];
        const items = list.map(plain);
        if (way && way.open) {
          const li = document.createElement('li');
          const go = document.createElement('button');
          go.type = 'button';
          go.className = 'go';
          go.textContent = 'Open Claude Code here';
          const said = document.createElement('span');
          said.className = 'sub';
          said.setAttribute('role', 'status');
          go.addEventListener('click', async () => {
            said.textContent = 'Opening Claude Code...';
            try {
              await invoke('agent_claude_open');
              said.textContent = 'Claude Code is opening in a new window. Press Enter there.';
            } catch (err) {
              said.textContent = String(err);
            }
          });
          li.append(go, ' ', said);
          items.splice(2, 0, li);
        }
        steps.replaceChildren(...items, lineLi());
      };
      const pick = $('ag-ways');
      pick.replaceChildren();
      pick.hidden = !claudeish;
      if (claudeish) {
        CLAUDE_WAYS.forEach((w, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'agway';
          b.setAttribute('aria-pressed', String(i === 0));
          b.textContent = w.title;
          b.addEventListener('click', () => {
            pick.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
            show(w);
          });
          pick.append(b);
        });
        show(CLAUDE_WAYS[0]);
      } else show(null);
      $('ag-cloud-note').hidden = !claudeish;
      $('ag-restart-box').hidden = false;
      $('ag-match').hidden = true;
      const d = $('ag-restart');
      const t0 = Date.now();
      let hinted = false;
      const tick = async () => {
        if (!d.open || current !== dialogId) return;
        let st;
        try {
          st = await invoke('agent_proof_status');
        } catch {
          st = null;
        }
        if (!d.open || current !== dialogId) return;
        const seen = st && st[1];
        if (seen) {
          gotHello(a, seen, s5, pose);
          return;
        }
        if (!hinted && Date.now() - t0 > 30000) {
          hinted = true;
          $('ag-flow-end').textContent = !claudeish
            ? 'Still waiting for ' +
              title +
              '. ' +
              (a.id === 'lmstudio'
                ? 'Open Program, enable dreamsuite-keys and use a model with tool support in a new chat.'
                : 'Start a new session on this PC and check that dreamsuite-keys is enabled.')
            : "Nothing yet. Check three things: is Claude set to Local (not Cloud)? Did you start a new session after pressing Connect? Is dreamsuite-keys allowed? A regular Claude chat or Cowork runs on Anthropic's servers and cannot reach this PC. Still waiting.";
          $('ag-flow-end').dataset.ok = '0';
          $('ag-flow-end').hidden = false;
        }
        if ((st && !st[0]) || Date.now() - t0 > 600000) {
          s5('bad', 'no hello arrived in 10 minutes');
          pose('idle');
          $('ag-restart-box').hidden = true;
          $('ag-flow-end').textContent =
            'Not proven: no hello reached DreamSuite. Check the agent runs on this PC, started after Connect, and lists the say_hello tool under dreamsuite-keys. Then press Prove it again.';
          $('ag-flow-end').dataset.ok = '0';
          $('ag-flow-end').hidden = false;
          $('ag-restart-later').textContent = 'Close';
          return;
        }
        setTimeout(tick, 1500);
      };
      setTimeout(tick, 1500);
    }
    // A hello arrived: show who said what and the proof words; They match turns the answering agent's row green.
    function gotHello(a, seen, s5, pose) {
      const row = rowOf(seen.client);
      s5('ok', '', seen.client + ' said hello');
      pose('cheer');
      $('ag-restart-box').hidden = true;
      $('ag-flow-end').hidden = true;
      $('ag-match-who').textContent = seen.client + ' says: ' + (seen.hello || 'hello');
      $('ag-match-words').textContent = seen.words;
      const other = a && row && row !== a.id;
      $('ag-match-note').textContent = other
        ? seen.client + ' answered, not ' + a.title + '. If the words match, its own row turns green.'
        : 'Do these two words match the ones in your chat?';
      if (a?.id === 'claude' && row === 'claudecode')
        $('ag-match-note').textContent =
          'Claude Code answered from a local session. Matching these words proves the Code row. Desktop chat is separate.';
      $('ag-match').hidden = false;
      $('ag-match-yes').onclick = () => {
        if (row) proofSet(row, seen);
        $('ag-match').hidden = true;
        $('ag-flow-end').textContent = row
          ? 'Connected and proven: ' +
            seen.client +
            ' reached DreamSuite from its own session. Nothing ran and no key was used.'
          : 'Proven: ' +
            seen.client +
            ' reached DreamSuite. It is not one of the agents listed here, so no row changes.';
        if (row === 'claudecode')
          $('ag-flow-end').textContent =
            'Connected and proven: Claude Code. The desktop app chat is a separate connection. You can use the local Code tab now. Green means connected now. A closed session returns to yellow.';
        $('ag-flow-end').dataset.ok = '1';
        $('ag-flow-end').hidden = false;
        $('ag-restart-later').textContent = 'Done';
        agents();
      };
      $('ag-match-no').onclick = () => {
        $('ag-match').hidden = true;
        $('ag-flow-end').textContent =
          'Not proven: another program said hello first. Nothing ran and no key was used. Press Prove it to try again, and say hello only from your own chat.';
        $('ag-flow-end').dataset.ok = '0';
        $('ag-flow-end').hidden = false;
        $('ag-restart-later').textContent = 'Close';
      };
    }
    // A key's last failed use, read from the audit log, in plain words. Only the newest outcome per key counts: a later
    // success clears it.
    function keyHealth(audit, actions) {
      const keyOf = Object.fromEntries((actions || []).map((a) => [a.id, a.key]));
      const last = {};
      (audit || [])
        .slice()
        .sort((x, y) => y.at - x.at)
        .forEach((r) => {
          const k = keyOf[r.action];
          if (k && !last[k] && r.outcome !== 'refused') last[k] = r;
        });
      const words = (d) =>
        /answered 401|Bad credentials|Authentication failed|403/i.test(d)
          ? 'The service refused the key: it may have expired, been deleted or lack a permission. Make a new one and Add or replace it in the key vault.'
          : /Render answered 404/i.test(d)
            ? 'Render did not find the deploy hook: it may have been regenerated. Copy the new one into the key vault.'
            : /not in the vault|no key/i.test(d)
              ? 'The key is not in the vault yet. Add it in the key vault.'
              : 'Read the detail, fix it, then ask again.';
      const bad = Object.entries(last).filter(([, r]) => r.outcome === 'failed');
      $('sec-key-health').replaceChildren(
        ...bad.map(([k, r]) => {
          const p = document.createElement('p');
          p.className = 'agent__said';
          p.dataset.ok = '0';
          p.textContent = k + ': last use failed (' + when(r.at) + '). ' + words(r.detail) + ' Detail: ' + r.detail;
          return p;
        }),
      );
    }
    // Hooks up the agent connection buttons.
    function wireConnect() {
      $('sec-hello').addEventListener('click', () => proveFlow(null));
      const d = $('connect-dlg');
      $('sec-keys-how').addEventListener('click', () => {
        $('connect-say').textContent = '';
        d.showModal();
      });
      $('connect-close').addEventListener('click', () => d.close());
      d.addEventListener('click', (e) => {
        if (e.target === d) d.close();
      });
      const tabs = [...$('connect-tabs').querySelectorAll('[role=tab]')];
      tabs.forEach((t) =>
        t.addEventListener('click', () => {
          tabs.forEach((x) => x.setAttribute('aria-selected', String(x === t)));
          d.querySelectorAll('.connect__pane').forEach((p) => {
            p.hidden = p.dataset.agent !== t.dataset.agent;
          });
        }),
      );
      d.querySelectorAll('[data-copy]').forEach((b) =>
        b.addEventListener('click', async () => {
          const pre = $(b.dataset.copy);
          try {
            await navigator.clipboard.writeText(pre.textContent);
            $('connect-say').textContent = 'Copied. Paste it with Ctrl V.';
          } catch {
            const r = document.createRange();
            r.selectNodeContents(pre);
            const sel = getSelection();
            sel.removeAllRanges();
            sel.addRange(r);
            $('connect-say').textContent = 'Selected. Press Ctrl C to copy it.';
          }
        }),
      );
    }
    wireConnect();
    // AGENT KEYS (keyhand.rs): the fixed list, the command for an agent's config, paused agents, the test email's
    // addresses and the audit log.
    const keyPg = { page: 0, size: 20 };
    let kv = null;
    const OUT = {
      done: ['Done', 'ok'],
      failed: ['Failed', 'bad'],
      refused: ['Refused', ''],
      waiting: ['Waiting for code', ''],
      approved: ['Approved once by code', 'ok'],
      granted: ['Granted for 30 minutes', 'ok'],
      revoked: ['Revoked', ''],
      denied: ['Denied', ''],
      reused: ['Used session approval', ''],
      asked: ['Requested', ''],
    };
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'keys') keys();
    });
    const accessView = window.wireAgentAccess(keys);
    // Draws Keys and vault's actions, paused agents and audit log.
    async function keys() {
      try {
        kv = await invoke('key_view');
      } catch (err) {
        kv = null;
        $('sec-keys-acts').replaceChildren(row(String(err), '', '', ''));
        return;
      }
      $('sec-keys-acts').replaceChildren(
        ...kv.actions.map((a) =>
          row(a.title, a.key, a.confirm === 'code' ? 'Code each time' : 'Code, or 30 minutes for that agent', a.what),
        ),
      );
      $('sec-keys-cmd').textContent = kv.mcp_command;
      connectFill(kv.mcp_command);
      agents();
      accessView(kv);
      keyHealth(kv.audit, kv.actions);
      const pz = $('sec-keys-paused');
      pz.replaceChildren(
        ...kv.paused.map((name) => {
          const p = document.createElement('p');
          p.className = 'hint';
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'ghost';
          b.textContent = 'Resume ' + name;
          b.addEventListener('click', async () => {
            try {
              await invoke('key_resume', { agent: name });
              keys();
            } catch (err) {
              p.append(' ' + String(err));
            }
          });
          p.append(name + ' is paused after three refusals in a row. ', b);
          return p;
        }),
      );
      if (!$('line-on').disabled) $('line-on').checked = !!kv.line_locked;
      if (kv.mail && !$('km-from').value) {
        $('km-from').value = kv.mail[0];
        $('km-to').value = kv.mail[1];
      }
      const rows = kv.audit;
      const [a, b] = pager($('sec-keys-pg'), rows.length, keyPg, keys, 'requests');
      $('sec-keys-log').replaceChildren(
        ...(rows.length
          ? rows.slice(a, b).map((r) => {
              const [label, st] = OUT[r.outcome] || [r.outcome, ''];
              const p = document.createElement('span');
              p.className = 'pill';
              if (st) p.dataset.state = st;
              p.textContent = label;
              const c = document.createElement('td');
              c.append(p);
              const act = (kv.actions.find((x) => x.id === r.action) || {}).title || r.action;
              return row(when(r.at), r.agent, act, c, r.detail);
            })
          : [row('No agent has asked yet.', '', '', '', '')]),
      );
    }
    // A switch that takes a fresh code: the code box comes first; pressing the switch saves at once with that
    // code, and the switch shows what the app holds, never a flip that was not saved.
    const codeSwitch = (box, codeId, sayId, cmd, onText, offText) => {
      $(box).addEventListener('submit', (e) => e.preventDefault());
      const sw = $('line-on');
      sw.addEventListener('change', async () => {
        const want = sw.checked;
        sw.checked = !want;
        const say = $(sayId);
        const code = $(codeId).value.trim();
        $(codeId).value = '';
        if (!/^[0-9]{6}$/.test(code)) {
          say.textContent = 'Type a fresh 6-digit 2FA Auth Code in the box first, then press the switch.';
          $(codeId).focus();
          return;
        }
        sw.disabled = true;
        say.textContent = 'Saving...';
        try {
          const on = await invoke(cmd, { on: want, code });
          sw.checked = !!on;
          say.textContent = on ? onText : offText;
        } catch (err) {
          say.textContent = String(err);
        } finally {
          sw.disabled = false;
        }
      });
    };
    codeSwitch(
      'sec-line',
      'line-code',
      'line-say',
      'line_lock_set',
      'On: agents can read the line while the screen is locked.',
      'Off: agents read the line only while the app is unlocked.',
    );
    // 2FA ACTION RECORD: saved as a CSV where the owner picks, with a fresh code (lib.rs code_record_export).
    $('sec-rec').addEventListener('submit', async (e) => {
      e.preventDefault();
      const say = $('rec-say');
      const code = $('rec-code').value;
      $('rec-code').value = '';
      try {
        const r = await invoke('code_record_export', { code });
        say.textContent = r
          ? 'Saved ' + r[2] + ' rows to ' + r[0] + '. SHA-256 ' + r[1] + '.'
          : 'Not saved: the save window was closed.';
      } catch (err) {
        say.textContent = String(err);
      }
    });
    $('sec-keys-mail').addEventListener('submit', async (e) => {
      e.preventDefault();
      const say = $('km-say');
      try {
        await invoke('key_mail_set', { from: $('km-from').value, to: $('km-to').value, code: $('km-code').value });
        say.textContent = 'Saved.';
        $('km-code').value = '';
      } catch (err) {
        say.textContent = String(err);
      }
    });
    // Draws the auto patch switch and update list.
    function patch() {
      if (!view) return;
      $('sec-patch').checked = !!view.auto_patch;
      $('sec-away').checked = !!view.away_updates;
      $('sec-away').disabled = !view.auto_patch;
      $('sec-managed').textContent = view.managed_status || '';
      $('sec-app-up').textContent = view.app_update_waiting
        ? 'App ' + view.app_update_waiting + ' is ready to install.'
        : '';
      $('sec-app-now').hidden = !view.app_update_waiting;
    }
    for (const id of ['sec-patch', 'sec-away'])
      $(id).addEventListener('change', async () => {
        try {
          await invoke('auto_patch_set', { on: $('sec-patch').checked, away: $('sec-away').checked });
          $('sec-err').hidden = true;
        } catch (err) {
          $('sec-err').textContent = String(err);
          $('sec-err').hidden = false;
        }
        read();
      });
    // Memory Guard's switch: on saves at once; off needs a fresh 2FA Auth Code typed first. It shows what the app
    // holds, never a flip that was not saved.
    $('sec-mg').addEventListener('submit', (e) => e.preventDefault());
    // Shows whether Memory Guard is on.
    const limits = ['resume', 'alert', 'pause', 'stop'];
    $('mem-save').onclick = async () => {
      const code = $('mg-code').value.trim();
      $('mg-code').value = '';
      const lines = limits.map((k) => Number($('mem-' + k).value));
      const say = $('mg-set-say');
      if (!/^\d{6}$/.test(code)) {
        say.textContent = 'Enter a fresh 2FA Auth Code.';
        $('mg-code').focus();
        return;
      }
      try {
        const state = await invoke('memory_guard_set', { on: true, code, lines });
        say.textContent = limits.every((k, i) => state.lines[k] === lines[i])
          ? 'These limits are active.'
          : 'Request saved for Admin sync. Current limits stay in effect until approved.';
      } catch (e) {
        say.textContent = String(e);
      }
    };
    const mgShow = async () => {
      try {
        const view = await invoke('memory_guard_view');
        $('mg-on').checked = !!view.on;
        if (view.lines) limits.forEach((k) => ($('mem-' + k).value = view.lines[k]));
      } catch {
        /* the switch keeps what it showed */
      }
    };
    mgShow();
    $('mg-on').addEventListener('change', async () => {
      const sw = $('mg-on');
      const want = sw.checked;
      sw.checked = !want;
      const code = $('mg-code').value.trim();
      $('mg-code').value = '';
      if (!want && !/^[0-9]{6}$/.test(code)) {
        $('mg-set-say').textContent =
          'Turning it off loosens a safety guard: type a fresh 6-digit 2FA Auth Code first.';
        $('mg-code').focus();
        return;
      }
      sw.disabled = true;
      $('mg-set-say').textContent = 'Saving...';
      try {
        const v = await invoke('memory_guard_set', { on: want, code });
        sw.checked = !!v.on;
        $('mg-set-say').textContent = v.on
          ? 'On: Memory Guard watches this PC every 30 seconds.'
          : 'Off: paused jobs carry on now, and nothing is paused or ended for memory.';
      } catch (err) {
        $('mg-set-say').textContent = String(err);
      } finally {
        sw.disabled = false;
      }
    });
    $('sec-app-now').addEventListener('click', async () => {
      $('sec-app-now').disabled = true;
      $('sec-app-up').textContent = 'Downloading and checking the signature... the app restarts when it is done.';
      try {
        const v = await invoke('app_update_install');
        if (!v) $('sec-app-up').textContent = 'No newer app is out.';
      } catch (err) {
        $('sec-err').textContent = String(err);
        $('sec-err').hidden = false;
      }
      $('sec-app-now').disabled = false;
    });
    // Draws Security's header shields and last scan line.
    function head() {
      patch();
      const t = view && view.last && view.last.totals;
      const busy = view && view.running;
      // Platform status: a required security update counts against it until it is installed.
      const reqN = (shared.lastDue || []).filter((i) => i.required).length;
      const bad = t && (t.self_bad || t.run_hits || t.critical + t.high || reqN);
      $('sec-state').dataset.state = busy ? 'busy' : !t ? 'busy' : bad ? 'bad' : 'ok';
      $('sec-state').textContent =
        'Platform status: ' +
        (busy
          ? 'scanning...'
          : !t
            ? 'not scanned yet'
            : reqN
              ? 'required security update'
              : bad
                ? 'needs you'
                : 'all clear');
      const go = !busy && issueTab(t);
      $('sec-show').hidden = !go;
      $('sec-show').dataset.tab = go || '';
      $('sec-when').textContent = t ? 'Last scan ' + when(t.at) + ' · scans every 6 hours' : 'Scans every 6 hours';
      $('sec-scan').disabled = !!busy;
    }
    // Draws the Security screen's current tab.
    function draw() {
      head();
      if (tab === 'over') {
        kpis();
        charts();
      } else if (tab === 'svc') services();
      else if (tab === 'self') self();
      else if (tab === 'os') os();
      else if (tab === 'runs') runs();
      else if (tab === 'keys') keys();
      else log();
    }
    // Reads the security and health views and redraws Security.
    async function read() {
      try {
        [view, health] = await Promise.all([invoke('security_view'), invoke('health_view')]);
        $('sec-err').hidden = true;
      } catch (err) {
        $('sec-err').textContent = String(err);
        $('sec-err').hidden = false;
      }
      draw();
      const t = view && view.last && view.last.totals;
      if (t)
        botSum(
          'sec',
          t.self_bad || t.critical || t.high || t.run_hits ? 'wrench' : 'thumb',
          t.self_ok +
            ' of ' +
            (t.self_ok + t.self_bad) +
            ' self checks pass, ' +
            (t.osv_error
              ? 'the open source check could not reach its database'
              : t.advisories + (t.advisories === 1 ? ' advisory' : ' advisories') + ' in ' + t.packages + ' packages') +
            ', ' +
            t.run_hits +
            (t.run_hits === 1 ? ' key found' : ' keys found') +
            ' in your runs.',
        );
    }
    $('sec-os-q').addEventListener('input', () => {
      osPg.page = 0;
      os();
    });
    $('sec-show').addEventListener('click', () => {
      const t = $('sec-show').dataset.tab;
      if (t) setTab(t, true);
    });
    $('sec-scan').addEventListener('click', async () => {
      $('sec-scan').disabled = true;
      $('sec-state').dataset.state = 'busy';
      $('sec-state').textContent = 'Scanning...';
      if (window.Bot)
        window.Bot.come('scan', 'Scanning the app, its open source and your runs. One moment.', { kind: 'scan' });
      try {
        await invoke('security_scan');
        $('sec-err').hidden = true;
      } catch (err) {
        $('sec-err').textContent = String(err);
        $('sec-err').hidden = false;
      }
      read();
    });
    document.addEventListener('linetab', (e) => {
      clearInterval(timer);
      if (e.detail === 'sec') {
        read();
        timer = setInterval(read, 10000);
      }
    });
    const saved = store.get('sec.tab');
    setTab(['over', 'svc', 'self', 'os', 'runs', 'log'].includes(saved) ? saved : 'over');
  }

  // What the other parts read from this one.
  Object.assign(window.DSApp, { wireSec });
})();
