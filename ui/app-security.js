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
    // Draws the agent connection cards with their lights.
    async function agents() {
      let list;
      try {
        list = await invoke('agent_connect_view');
      } catch (err) {
        $('sec-agents').textContent = String(err);
        return;
      }
      $('sec-agents').replaceChildren(
        ...list.map((a) => {
          const row = document.createElement('div');
          row.className = 'agent';
          // Green only once the agent itself has called in with a check code; set up but not proven is amber.
          const proof = proofs()[a.id];
          const proven = a.status === 'on' && !!proof;
          const dot = document.createElement('span');
          dot.className = 'agent__dot';
          dot.dataset.s = a.status === 'on' && !proven ? 'wait' : a.status;
          dot.setAttribute(
            'aria-label',
            proven
              ? 'Connected and proven'
              : a.status === 'on'
                ? 'Set up, not proven yet'
                : a.status === 'bad'
                  ? 'Needs attention'
                  : 'Not set up',
          );
          const name = document.createElement('strong');
          name.textContent = a.title;
          const why = document.createElement('span');
          why.className = 'sub';
          why.textContent = proven
            ? 'Connected and proven: ' +
              proof.client +
              ' called DreamSuite on ' +
              new Date(proof.at * 1000).toLocaleString() +
              '.'
            : a.status === 'on'
              ? 'Set up, not proven yet: restart ' + a.title + ', then press Prove it. ' + a.reason
              : a.reason;
          const said = document.createElement('p');
          said.className = 'agent__said';
          said.hidden = !agentSaid[a.id];
          if (agentSaid[a.id]) {
            said.textContent = agentSaid[a.id][1];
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
          btns.append(main, prove, test, where);
          row.append(dot, text, btns);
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
        "Open LM Studio again. If the tool is off, turn on dreamsuite-keys in the chat's tools.",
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
    // Runs Connect, Disconnect or Test for one agent with its robot flow.
    async function flow(a, cmd, args) {
      const d = $('ag-restart');
      const connect = cmd === 'agent_connect';
      const verb = connect ? (a.status === 'bad' ? 'Reconnecting' : 'Connecting') : 'Disconnecting';
      $('ag-restart-h').textContent = verb + ' ' + a.title;
      $('ag-flow').replaceChildren();
      $('ag-restart-box').hidden = true;
      $('ag-flow-end').hidden = true;
      $('ag-restart-ok').hidden = true;
      $('ag-restart-later').textContent = 'Close';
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
          s4('ok', t);
          agentSaid[a.id] = ['1', t];
        } catch (err) {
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
    // Proven connections, kept on this computer: { agent id: { client, at } } from the agent's own connection_check.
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
      $('ag-restart-h').textContent = 'Proving ' + a.title;
      $('ag-flow').replaceChildren();
      $('ag-restart-box').hidden = true;
      $('ag-flow-end').hidden = true;
      $('ag-restart-ok').hidden = true;
      $('ag-restart-later').textContent = 'Close';
      const bot = window.Bot ? window.Bot.sit($('ag-bot'), 'wrench', 84) : null;
      d.showModal();
      proveSteps(a, (p) => {
        if (bot && window.Bot) window.Bot.setPose(bot.img, p);
      });
    }
    // CONNECTION PROOF: a one-time code, the line to type into the agent, and green only when the agent's own
    // session sends it back (lib.rs agent_proof_start, agent_proof_status; keyhand.rs connection_check).
    async function proveSteps(a, pose) {
      pose('scan');
      const s5 = flowStep('Waiting for ' + a.title + ' to call DreamSuite');
      let code;
      try {
        code = await invoke('agent_proof_start');
      } catch (err) {
        s5('bad', String(err));
        return;
      }
      const line = 'Run the DreamSuite connection check with code ' + code;
      $('ag-restart-say').textContent =
        'Last step, the real proof: type this into ' +
        a.title +
        ' (in a new chat or session started after the restart):';
      const li1 = document.createElement('li');
      const pre = document.createElement('code');
      pre.className = 'ag-proof__line';
      pre.textContent = line;
      const cp = document.createElement('button');
      cp.type = 'button';
      cp.className = 'ghost';
      cp.textContent = 'Copy';
      cp.addEventListener('click', () => {
        try {
          navigator.clipboard.writeText(line);
          cp.textContent = 'Copied';
        } catch {
          /* select by hand */
        }
      });
      li1.append(pre, ' ', cp);
      const li2 = document.createElement('li');
      li2.textContent =
        'If ' +
        a.title +
        ' asks to allow the dreamsuite-keys tool, allow it. Nothing runs and no key is used: it only sends the code back.';
      const li3 = document.createElement('li');
      li3.textContent = 'This box turns green by itself when the call arrives. The code works for 10 minutes.';
      $('ag-restart-steps').replaceChildren(li1, li2, li3);
      $('ag-restart-box').hidden = false;
      const d = $('ag-restart');
      const t0 = Date.now();
      const tick = async () => {
        if (!d.open) return;
        let st;
        try {
          st = await invoke('agent_proof_status');
        } catch {
          st = null;
        }
        const seen = st && st[1];
        if (seen) {
          proofSet(a.id, seen);
          s5('ok', '', seen.client + ' called DreamSuite with the code');
          pose('cheer');
          $('ag-restart-box').hidden = true;
          $('ag-flow-end').textContent =
            a.title +
            ' is connected and proven: ' +
            seen.client +
            ' reached DreamSuite from its own session. Its keys tool works.';
          $('ag-flow-end').dataset.ok = '1';
          $('ag-flow-end').hidden = false;
          $('ag-restart-later').textContent = 'Done';
          agents();
          return;
        }
        if ((st && !st[0]) || Date.now() - t0 > 600000) {
          s5('bad', 'no call arrived in 10 minutes');
          pose('idle');
          $('ag-restart-box').hidden = true;
          $('ag-flow-end').textContent =
            'Not proven: ' +
            a.title +
            ' did not call DreamSuite. Check it was fully restarted (or start a new session), then press Prove it again. In Claude Code or Gemini CLI, /mcp shows whether dreamsuite-keys is listed.';
          $('ag-flow-end').dataset.ok = '0';
          $('ag-flow-end').hidden = false;
          $('ag-restart-later').textContent = 'Close';
          return;
        }
        setTimeout(tick, 1500);
      };
      setTimeout(tick, 1500);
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
      approved: ['Approved by code', 'ok'],
      'turned on': ['Phone approvals on', ''],
      'turned off': ['Phone approvals off', ''],
    };
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'keys') keys();
    });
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
      if (!$('relay-on').disabled) $('relay-on').checked = !!kv.relay;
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
      const sw = box === 'sec-relay' ? $('relay-on') : $('line-on');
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
    // PHONE APPROVALS (lib.rs relay_set) and LINE STATUS WHILE LOCKED (lib.rs line_lock_set), each with a fresh code.
    codeSwitch(
      'sec-relay',
      'relay-code',
      'relay-say',
      'relay_set',
      'On: agents can carry your code for one request.',
      'Off: every approval waits for you here.',
    );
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
      $('sec-app-up').textContent = view.app_update_waiting
        ? 'App ' + view.app_update_waiting + ' is ready to install.'
        : '';
      $('sec-app-now').hidden = !view.app_update_waiting;
    }
    $('sec-patch').addEventListener('change', async () => {
      try {
        await invoke('auto_patch_set', { on: $('sec-patch').checked });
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
    const mgShow = async () => {
      try {
        $('mg-on').checked = !!(await invoke('memory_guard_view')).on;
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
