// The window's main script, part 5: updates, the robot's visits, the local machine tab, the screen lock, Samantha's
// speech engine, Rust and Cargo, the PC runner, start with Windows and moving to a new PC.
// Memory Guard's chart and lists live here too (memory_guard_view).
// Flow: each card reads its state from its command when its view opens or on its timer, and each button asks one
// fixed command; passphrases typed for a move are cleared after use.
// Works with: ui/app.js (the shared helpers), ui/robot.js (his visits), src-tauri/src/lib.rs (update, lock, speech,
// runner, autostart and move commands).
(function () {
  'use strict';
  // What this part reads from the parts before it.
  const { $, LEVEL, botStatus, bytes, check, drawNeeds, el, feed3d, go, invoke, pct, shared } = window.DSApp;
  // UPDATES BANNER. The app asks GitHub itself (fixed public repositories); the page gets versions only. At start, then
  // every 6 hours.
  const UPD_EVERY = 30 * 60 * 1000;
  const UPD_NOTE = {
    app: "Update now checks the owner's signature, installs and restarts the app. Anything running in the app pauses for about a minute. Otherwise it installs by itself when the screen is locked or at the next start.",
    amazing3d: "Install checks the owner's signature and every file first, and keeps your current copy for roll back.",
    rules: "Install checks the owner's signature and every file first, and keeps your current copy for roll back.",
    node: 'Updating system Node.js does not change this copy.',
    rust: 'Update runs rustup update stable: rustup downloads the newest stable Rust and Cargo from rust-lang.org and checks them.',
  };
  const listen = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
  const updRows = {};
  if (listen) {
    // rustup's own lines while Rust updates from the Updates list (rust_update).
    listen('rust-progress', (e) => {
      const p = e.payload || {};
      const row = updRows.rust;
      if (!row || p.done) return;
      row.bar.hidden = false;
      row.state.textContent = p.step;
      row.state.dataset.kind = 'busy';
    });
    listen('update-progress', (e) => {
      const p = e.payload || {};
      const row = updRows[p.id];
      if (!row) return;
      row.bar.hidden = false;
      row.state.textContent = p.error
        ? 'Not installed: ' + p.error
        : p.step + (p.pct != null && !p.done ? ' ' + p.pct + '%' : '');
      row.state.dataset.kind = p.error ? 'bad' : p.done ? 'good' : 'busy';
      const m = row.meter;
      if (p.pct != null) {
        m.removeAttribute('data-unknown');
        m.firstChild.style.width = p.pct + '%';
        m.setAttribute('aria-valuenow', String(p.pct));
      } else if (!p.done) {
        m.setAttribute('data-unknown', '');
        m.removeAttribute('aria-valuenow');
      }
      if (p.done) {
        m.removeAttribute('data-unknown');
        if (!p.error) m.firstChild.style.width = '100%';
        // An install that finished by itself (the self-patch or the update before setup) redraws the card, so it
        // never offers a version that is already in.
        if (!p.error && !row.mine) setTimeout(loadUpdates, 1500);
      }
    });
  }
  shared.lastDue = null;
  // Checks for updates and draws the updates banner.
  async function loadUpdates() {
    const list = $('upd-list');
    let items;
    try {
      items = await invoke('updates_check');
    } catch (err) {
      $('upd-ok').hidden = false;
      $('upd-none').hidden = false;
      $('upd-none').textContent = 'Updates could not be checked: ' + String(err);
      if (window.Bot) window.Bot.sit($('upd-bot'), 'idle', 72);
      return;
    }
    const due = items
      .filter((i) => i.newer && (!i.deferred || i.required) && !i.error)
      .sort((a, b) => Number(b.required) - Number(a.required));
    const appOut = items.some((i) => i.id === 'app' && i.newer && !i.error);
    const req = due.filter((i) => i.required);
    $('req-bar').hidden = !req.length;
    $('req-bar-t').textContent = req.length
      ? 'Required security update: ' + req.map((i) => i.name + ' ' + i.latest).join(', ') + '.'
      : '';
    shared.lastDue = due;
    shared.homeUpdates = due.filter((i) => i.id !== 'node');
    drawNeeds(); // Node.js arrives with the app update
    list.textContent = '';
    for (const i of due) {
      const li = document.createElement('li');
      li.className = 'upd';
      const t = document.createElement('p');
      t.className = 'upd__t';
      const b = document.createElement('strong');
      b.textContent = i.name + ' ' + i.latest;
      t.append(
        b,
        document.createTextNode(i.installed ? ' is out. You have ' + i.installed + '.' : ' is out. Not installed yet.'),
      );
      if (i.required) {
        li.classList.add('upd--req');
        const pill = document.createElement('span');
        pill.className = 'pill upd__req';
        pill.dataset.state = 'bad';
        pill.textContent = 'Required, security';
        t.prepend(pill);
      }
      const n = document.createElement('p');
      n.className = 'upd__n';
      n.textContent = (i.why ? i.why + '. ' : '') + (UPD_NOTE[i.id] || '') + ' Source: ' + i.source + '.';
      const acts = document.createElement('div');
      acts.className = 'upd__acts';
      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = "What's new";
      open.addEventListener('click', () => invoke('updates_open', { id: i.id }).catch(() => {}));
      const later = document.createElement('button');
      later.type = 'button';
      later.className = 'upd__later';
      later.textContent = 'Later';
      later.title = 'Hide this until a newer version comes out';
      later.addEventListener('click', async () => {
        try {
          await invoke('updates_later', { id: i.id });
          li.remove();
          updCount();
        } catch {
          /* keep it showing */
        }
      });
      const bar = document.createElement('div');
      bar.className = 'upd__bar';
      bar.hidden = true;
      const meter = document.createElement('div');
      meter.className = 'upd__meter';
      meter.setAttribute('role', 'progressbar');
      meter.setAttribute('aria-valuemin', '0');
      meter.setAttribute('aria-valuemax', '100');
      meter.setAttribute('aria-label', 'Installing ' + i.name);
      meter.append(document.createElement('span'));
      const state = document.createElement('p');
      state.className = 'upd__state';
      state.setAttribute('aria-live', 'polite');
      bar.append(meter, state);
      if (i.required || (i.action !== 'install' && i.id !== 'app')) later.hidden = true;
      if (i.action === 'rust') open.hidden = true;
      if (i.action === 'rust') {
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'upd__go';
        go.textContent = 'Update';
        go.addEventListener('click', async () => {
          go.disabled = true;
          bar.hidden = false;
          meter.setAttribute('data-unknown', '');
          state.textContent = 'Starting rustup';
          state.dataset.kind = 'busy';
          try {
            const v = await invoke('rust_update');
            state.textContent = 'Up to date: ' + v;
            state.dataset.kind = 'good';
            li.classList.add('upd--done');
            updCount();
          } catch (err) {
            state.textContent = 'Not updated: ' + err;
            state.dataset.kind = 'bad';
            go.textContent = 'Try again';
            go.disabled = false;
          }
          meter.removeAttribute('data-unknown');
        });
        acts.append(go);
      } else if (i.id === 'node') {
        if (!i.required) li.classList.add('upd--info');
        b.textContent = 'DreamSuite uses its own Node.js' + (i.installed ? ' ' + i.installed : '') + '.';
        t.replaceChildren(b, document.createTextNode(' Node.js ' + i.latest + ' is available upstream.'));
        n.textContent += appOut
          ? ' Check the DreamSuite update for a newer bundled version.'
          : i.required
            ? ' A security fix is required. Check for a DreamSuite update.'
            : ' No action needed. This copy updates with DreamSuite.';
      } else if (i.id === 'app') {
        const now = document.createElement('button');
        now.type = 'button';
        now.className = 'upd__go';
        now.textContent = 'Update now';
        now.addEventListener('click', async () => {
          now.disabled = true;
          later.disabled = true;
          bar.hidden = false;
          meter.setAttribute('data-unknown', '');
          state.textContent = 'Downloading and checking the signature. The app restarts when it is done.';
          state.dataset.kind = 'busy';
          try {
            const v = await invoke('app_update_install');
            if (!v) {
              state.textContent = 'No newer app is out.';
              state.dataset.kind = 'good';
            }
          } catch (err) {
            state.textContent = 'Not installed: ' + err;
            state.dataset.kind = 'bad';
            now.textContent = 'Try again';
          }
          now.disabled = false;
          later.disabled = false;
          meter.removeAttribute('data-unknown');
        });
        acts.append(now);
      } else {
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'upd__go';
        go.textContent = 'Install now';
        go.addEventListener('click', async () => {
          go.disabled = true;
          later.disabled = true;
          bar.hidden = false;
          if (updRows[i.id]) updRows[i.id].mine = true;
          state.textContent = 'Starting';
          state.dataset.kind = 'busy';
          try {
            const v = await invoke('updates_install', { id: i.id });
            // Done: the card closes itself into one "Update complete" line, which stays until the screen changes.
            li.textContent = '';
            li.className = 'upd upd--done';
            delete updRows[i.id];
            const done = document.createElement('p');
            done.className = 'upd__done';
            const tick = document.createElement('span');
            tick.setAttribute('aria-hidden', 'true');
            tick.textContent = '\u2713';
            const dn = document.createElement('strong');
            dn.textContent = i.name + ' ' + v;
            done.append(tick, dn, document.createTextNode(': Update complete'));
            li.append(done);
            updCount();
            shared.homeUpdates = shared.homeUpdates.filter((x) => x.id !== i.id);
            drawNeeds();
            if (window.Bot)
              window.Bot.come('cheer', i.name + ' ' + v + ' is in. Signature checked, every file matched.', {
                kind: 'install',
                always: true,
              });
          } catch (err) {
            state.textContent = 'Not installed: ' + err;
            state.dataset.kind = 'bad';
            go.disabled = false;
            later.disabled = false;
            go.textContent = 'Try again';
          }
        });
        acts.append(go);
      }
      if (i.id === 'node') {
        updRows[i.id] = { bar, meter, state };
        acts.append(open);
        open.hidden = true;
        li.append(t, n, acts);
        list.append(li);
        continue;
      }
      updRows[i.id] = { bar, meter, state };
      acts.append(open, later);
      li.append(t, n, acts, bar);
      list.append(li);
    }
    updCount();
  }
  // The toolbar badge and the "up to date" line follow the list, also when a row is closed.
  function updCount() {
    const n = $('upd-list').querySelectorAll('.upd:not(.upd--done):not(.upd--info)').length;
    const badge = $('upd-badge');
    badge.hidden = !n;
    badge.textContent = String(n);
    $('tb-updates').setAttribute('aria-label', n ? n + (n === 1 ? ' update ready' : ' updates ready') : 'Updates');
    const empty = $('upd-list').children.length === 0;
    $('upd-ok').hidden = !empty;
    $('upd-none').hidden = !empty;
    $('upd-none').textContent = 'Everything is up to date.';
    botStatus();
    if (empty && window.Bot) {
      const b = $('upd-bot').querySelector('.bot__img');
      if (!b) window.Bot.sit($('upd-bot'), 'thumb', 72);
      else if (b.dataset.pose !== 'thumb') window.Bot.setPose(b, 'thumb');
    }
  }
  // "Update complete" lines go away once the person changes screens.
  document.addEventListener('linetab', (e) => {
    if (e.detail === 'home') return;
    document.querySelectorAll('#upd-list .upd--done').forEach((li) => li.remove());
    updCount();
  });

  // THE HELPER ROBOT'S VISITS for what the app did by itself (robot.js). Reads the health log once a minute and
  // comes in for a restart, a self-install or an app update waiting; anything older than this start is left alone.
  function wireBot() {
    if (!window.Bot) return;
    let seen = Math.floor(Date.now() / 1000);
    const NAMES = { admin: 'the Admin', speech: "Samantha's voice" };
    // Reads the health log and tells the user when a service restarted.
    async function look() {
      if (document.hidden) return;
      let v;
      try {
        v = await invoke('health_view');
      } catch {
        return;
      }
      const fresh = (v.events || []).filter((e) => e.at > seen).sort((a, b) => a.at - b.at);
      if (fresh.length) seen = fresh[fresh.length - 1].at;
      for (const e of fresh) {
        if (NAMES[e.service] && /restarted and answering|started again/.test(e.what))
          window.Bot.come('wrench', NAMES[e.service] + ' stopped, so I restarted it. All good again.', {
            kind: 'heal-' + e.service,
          });
        else if (e.service === 'updates' && /installed by itself/.test(e.what))
          window.Bot.come('cheer', e.what.replace(/^./, (c) => c.toUpperCase()) + '.', {
            kind: 'install',
            always: true,
          });
        else if (e.service === 'updates' && /^app .* is ready/.test(e.what))
          window.Bot.come(
            'wave',
            'A new version of the app is ready. Press Update now on Home, or it installs at the next start.',
            { kind: 'app-ready' },
          );
      }
    }
    setInterval(look, 60000);
  }

  // LOCAL MACHINE TAB. Reads every 2 s while the tab is open and the window is showing; keeps the last 60 readings
  // (2 minutes) for the charts, in memory only.
  const HIST = 60;
  const hist = [];
  let pcTimer = null;
  let pcBusy = false;
  // Draws a stacked bar of harness and other use with 2px gaps.
  function stackBar(parts) {
    // parts: [{cls, share 0..100, label}], drawn left to right with 2px gaps; the rest of the track is free.
    const bar = document.createElement('div');
    bar.className = 'sbar';
    parts.forEach((p) => {
      if (p.share <= 0) return;
      const s = document.createElement('span');
      s.className = p.cls;
      s.style.width = Math.min(100, p.share).toFixed(2) + '%';
      s.title = p.label;
      bar.append(s);
    });
    return bar;
  }
  // Makes one This machine gauge with its bar and lines.
  function gauge(title, big, parts, lines) {
    const li = document.createElement('li');
    const h = document.createElement('span');
    h.className = 'kpi__l';
    h.textContent = title;
    const v = document.createElement('span');
    v.className = 'kpi__v';
    v.textContent = big;
    li.append(h, v, stackBar(parts));
    lines.forEach((t) => {
      const x = document.createElement('span');
      x.className = 'kpi__s';
      x.textContent = t;
      li.append(x);
    });
    return li;
  }
  // Draws stacked use bars over time into an SVG.
  function timeline(svg, series, maxOf, fmt) {
    // series: [{h, o}] per reading; stacked bars, harness at the bottom, rest on top, 2px apart.
    while (svg.lastChild && svg.lastChild.nodeName !== 'title') svg.removeChild(svg.lastChild);
    const W = Math.max(240, Math.round(svg.getBoundingClientRect().width) || 400),
      H = 120,
      top = 8,
      h = 88;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    const max = Math.max(maxOf, ...series.map((x) => x.h + x.o), 1e-9);
    const slot = W / HIST,
      bw = Math.max(2, slot - 2);
    svg.append(el('line', { class: 'base', x1: 0, x2: W, y1: top + h, y2: top + h }));
    series.forEach((x, i) => {
      const at = (HIST - series.length + i) * slot + 1;
      const hh = (x.h / max) * h,
        oh = (x.o / max) * h;
      const g = el('g', {});
      g.append(el('title', {}, fmt(x)));
      if (hh > 0)
        g.append(
          el('rect', {
            class: 'bar--h',
            x: at.toFixed(1),
            y: (top + h - hh).toFixed(1),
            width: bw.toFixed(1),
            height: Math.max(1, hh).toFixed(1),
          }),
        );
      if (oh > 0)
        g.append(
          el('rect', {
            class: 'bar--o',
            x: at.toFixed(1),
            y: (top + h - hh - oh - (hh > 0 ? 2 : 0)).toFixed(1),
            width: bw.toFixed(1),
            height: Math.max(1, oh).toFixed(1),
          }),
        );
      svg.append(g);
    });
    svg.append(el('text', { class: 'axis', x: 0, y: H - 4 }, '2 min ago'));
    svg.append(el('text', { class: 'axis', x: W, y: H - 4, 'text-anchor': 'end' }, 'now'));
    svg.append(el('text', { class: 'axis', x: 0, y: top + 10 }, 'top ' + fmt({ h: 0, o: max, top: true })));
  }
  // Writes an uptime in days, hours and minutes.
  function uptime(s) {
    const d = Math.floor(s / 86400),
      h = Math.floor((s % 86400) / 3600),
      m = Math.floor((s % 3600) / 60);
    return (d ? d + ' d ' : '') + h + ' h ' + m + ' min';
  }
  // Draws This machine's gauges and drives from a reading.
  function drawPc(m) {
    const memPct = pct(m.mem_used, m.mem_total),
      memH = pct(m.mem_harness, m.mem_total);
    const io = m.disk_read + m.disk_write,
      ioH = Math.min(io, m.disk_read_harness + m.disk_write_harness);
    const ws = m.drives.find((d) => d.harness);
    $('pc-sub').textContent =
      (m.cpu_brand || 'This machine') +
      ' · ' +
      m.cores_logical +
      ' threads' +
      (m.cores_physical ? ', ' + m.cores_physical + ' cores' : '') +
      ' · up ' +
      uptime(m.uptime_s);
    const g = [
      gauge(
        'CPU used',
        m.cpu.toFixed(0) + '%',
        [
          { cls: 'h', share: m.cpu_harness, label: 'The harness ' + m.cpu_harness.toFixed(1) + '%' },
          {
            cls: 'o',
            share: Math.max(0, m.cpu - m.cpu_harness),
            label: 'Rest of the machine ' + Math.max(0, m.cpu - m.cpu_harness).toFixed(1) + '%',
          },
        ],
        ['The harness ' + m.cpu_harness.toFixed(1) + '% · rest ' + Math.max(0, m.cpu - m.cpu_harness).toFixed(1) + '%'],
      ),
      gauge(
        'Memory used',
        memPct.toFixed(0) + '%',
        [
          { cls: 'h', share: memH, label: 'The harness ' + bytes(m.mem_harness) },
          {
            cls: 'o',
            share: Math.max(0, memPct - memH),
            label: 'Rest of the machine ' + bytes(Math.max(0, m.mem_used - m.mem_harness)),
          },
        ],
        [bytes(m.mem_used) + ' of ' + bytes(m.mem_total) + ' · the harness ' + bytes(m.mem_harness)],
      ),
      gauge(
        'Disk activity',
        bytes(io) + '/s',
        [
          { cls: 'h', share: pct(ioH, Math.max(io, 1)), label: 'The harness ' + bytes(ioH) + '/s' },
          { cls: 'o', share: pct(io - ioH, Math.max(io, 1)), label: 'Rest of the machine ' + bytes(io - ioH) + '/s' },
        ],
        [
          'Read ' + bytes(m.disk_read) + '/s · write ' + bytes(m.disk_write) + '/s',
          'The harness ' + bytes(ioH) + '/s (' + pct(ioH, Math.max(io, 1)).toFixed(0) + '% of it)',
        ],
      ),
    ];
    if (ws) {
      const used = ws.total - ws.free,
        wsB = Math.min(m.workspace_bytes || 0, used);
      g.push(
        gauge(
          'Workspace drive ' + ws.mount,
          pct(ws.free, ws.total).toFixed(0) + '% free',
          [
            { cls: 'h', share: pct(wsB, ws.total), label: 'Your workspace ' + bytes(wsB) },
            { cls: 'o', share: pct(used - wsB, ws.total), label: 'Everything else ' + bytes(used - wsB) },
          ],
          [
            bytes(ws.free) + ' free of ' + bytes(ws.total),
            'Your workspace ' +
              (m.workspace_bytes == null
                ? 'being counted'
                : (m.workspace_partial ? 'at least ' : '') + bytes(m.workspace_bytes)),
          ],
        ),
      );
    }
    g.push(
      gauge(
        'Network',
        bytes(m.net_rx + m.net_tx) + '/s',
        [{ cls: 'o', share: 0, label: '' }],
        ['In ' + bytes(m.net_rx) + '/s · out ' + bytes(m.net_tx) + '/s', 'Whole machine (no per-program counter)'],
      ),
    );
    g.push(
      gauge(
        'Programs running',
        String(m.processes),
        [
          { cls: 'h', share: pct(m.processes_harness, m.processes), label: 'The harness ' + m.processes_harness },
          {
            cls: 'o',
            share: pct(m.processes - m.processes_harness, m.processes),
            label: 'Rest ' + (m.processes - m.processes_harness),
          },
        ],
        [
          'The harness ' + m.processes_harness + ' · rest ' + (m.processes - m.processes_harness),
          m.swap_total ? 'Swap ' + bytes(m.swap_used) + ' of ' + bytes(m.swap_total) : 'No swap file',
        ],
      ),
    );
    $('pc-gauges').replaceChildren(...g);
    hist.push({
      cpuH: m.cpu_harness,
      cpuO: Math.max(0, m.cpu - m.cpu_harness),
      memH: memH,
      memO: Math.max(0, memPct - memH),
      ioH: ioH,
      ioO: io - ioH,
    });
    while (hist.length > HIST) hist.shift();
    drawPcCharts();
    $('cpu-now').textContent = m.cpu.toFixed(0) + '% now';
    $('mem-now').textContent = memPct.toFixed(0) + '% now';
    $('io-now').textContent = bytes(io) + '/s now';
    const cores = $('pc-cores');
    cores.replaceChildren(
      ...m.cpu_cores.map((c, i) => {
        const li = document.createElement('li');
        li.title = 'Thread ' + (i + 1) + ': ' + c.toFixed(0) + '%';
        const b = document.createElement('span');
        b.style.height = Math.max(2, c).toFixed(0) + '%';
        li.append(b);
        return li;
      }),
    );
    $('pc-drives').replaceChildren(
      ...m.drives.map((d) => {
        const li = document.createElement('li');
        li.dataset.level = d.level;
        const n = document.createElement('span');
        n.className = 'drives__n';
        n.textContent = d.mount + (d.harness ? '  (your workspace)' : '');
        const k = document.createElement('span');
        k.className = 'drives__k';
        k.textContent = [d.kind, d.file_system, d.removable ? 'removable' : ''].filter(Boolean).join(' · ');
        const usedShare = pct(d.total - d.free, d.total);
        const bar = stackBar([{ cls: 'o', share: usedShare, label: bytes(d.total - d.free) + ' used' }]);
        const t = document.createElement('span');
        t.className = 'drives__t';
        t.textContent =
          pct(d.free, d.total).toFixed(0) +
          '% free · ' +
          bytes(d.free) +
          ' of ' +
          bytes(d.total) +
          (d.level !== 'ok' ? ' · ' + LEVEL[d.level] : '');
        li.append(n, k, bar, t);
        return li;
      }),
    );
    $('pc-procs').replaceChildren(
      ...m.top.map((p) => {
        const tr = document.createElement('tr');
        const td = (t) => {
          const x = document.createElement('td');
          x.textContent = t;
          return x;
        };
        const last = document.createElement('td');
        if (p.harness) {
          const tg = document.createElement('span');
          tg.className = 'tag tag--h';
          tg.textContent = 'The harness';
          last.append(tg);
        }
        tr.append(td(p.name), td(p.cpu.toFixed(1) + '%'), td(bytes(p.memory)), last);
        return tr;
      }),
    );
    $('pc-facts').textContent = [m.os, m.host ? 'computer name ' + m.host : '', 'readings every 2 s']
      .filter(Boolean)
      .join(' · ');
  }
  // Draws This machine's timeline charts from kept readings.
  function drawPcCharts() {
    if ($('pc').hidden || !hist.length) return;
    timeline(
      $('cpu-chart'),
      hist.map((x) => ({ h: x.cpuH, o: x.cpuO })),
      100,
      (x) => (x.top ? '100%' : 'The harness ' + x.h.toFixed(1) + '%, rest ' + x.o.toFixed(1) + '%'),
    );
    timeline(
      $('mem-chart'),
      hist.map((x) => ({ h: x.memH, o: x.memO })),
      100,
      (x) => (x.top ? '100%' : 'The harness ' + x.h.toFixed(1) + '%, rest ' + x.o.toFixed(1) + '%'),
    );
    timeline(
      $('io-chart'),
      hist.map((x) => ({ h: x.ioH, o: x.ioO })),
      0,
      (x) => (x.top ? bytes(x.o) + '/s' : 'The harness ' + bytes(x.h) + '/s, rest ' + bytes(x.o) + '/s'),
    );
    for (const [id, h, o] of [
      ['cpu-chart', 'cpuH', 'cpuO'],
      ['mem-chart', 'memH', 'memO'],
      ['io-chart', 'ioH', 'ioO'],
    ])
      feed3d(
        id,
        hist.map((x) => ({
          parts: [
            { v: x[h], color: '#e8689f' },
            { v: x[o], color: '#9a86f5' },
          ],
        })),
      );
  }
  // Reads the machine's health and redraws This machine.
  async function readPc() {
    if (pcBusy || document.hidden || $('pc').hidden) return;
    pcBusy = true;
    try {
      drawPc(await invoke('machine_health'));
      $('pc-error').hidden = true;
    } catch (err) {
      $('pc-error').textContent = 'This machine could not be read: ' + String(err);
      $('pc-error').hidden = false;
    } finally {
      pcBusy = false;
    }
  }
  // MEMORY GUARD (memguard.rs). The app reads memory every 30 s for itself; this tab only shows the last 2 hours,
  // the guard's lines, what it did and the jobs it watches.
  const MG_EVERY = 30000;
  const MG_STATE = {
    ok: 'Watching: memory is fine',
    alert: 'Watching closely: memory is high',
    pause: 'Acting: jobs paused, new jobs wait',
    stop: 'Acting: ending a job to keep the PC up',
    off: 'Off: turned off in Security',
  };
  let mgTimer = null;
  let mgLast = null;
  // A reading's time as hours and minutes.
  const clock = (s) => new Date(s * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  // Draws the memory line with the guard's lines into the chart.
  function mgChart(v) {
    const svg = $('mg-chart');
    while (svg.lastChild && svg.lastChild.nodeName !== 'title') svg.removeChild(svg.lastChild);
    const W = Math.max(240, Math.round(svg.getBoundingClientRect().width) || 400),
      H = 150,
      top = 8,
      h = 116,
      left = 34;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    const y = (p) => top + h - (p / 100) * h;
    svg.append(el('line', { class: 'base', x1: left, x2: W, y1: top + h, y2: top + h }));
    const L = v.lines;
    $('mg-live-lines').textContent =
      'Resume below ' +
      L.resume +
      '%, warn at ' +
      L.alert +
      '%, pause at ' +
      L.pause +
      '% and stop at ' +
      L.stop +
      '%. Change limits in Security.';
    for (const [p, cls] of [
      [L.resume, 'gl gl--good'],
      [L.alert, 'gl gl--warn'],
      [L.pause, 'gl gl--warn'],
      [L.stop, 'gl gl--bad'],
    ]) {
      svg.append(el('line', { class: cls, x1: left, x2: W, y1: y(p).toFixed(1), y2: y(p).toFixed(1) }));
    }
    for (const p of [0, L.resume, L.stop])
      svg.append(el('text', { class: 'axis', x: left - 4, y: (y(p) + 4).toFixed(1), 'text-anchor': 'end' }, p + '%'));
    const r = v.readings;
    const span = 240;
    const x = (i) => left + ((span - r.length + i) / (span - 1)) * (W - left);
    if (r.length) {
      const pts = r.map((d, i) => x(i).toFixed(1) + ',' + y(d.share * 100).toFixed(1)).join(' ');
      svg.append(el('polyline', { class: 'mem', points: pts }));
      const last = r[r.length - 1];
      const dot = el('circle', { class: 'mem-dot', cx: x(r.length - 1), cy: y(last.share * 100), r: 4 });
      dot.append(el('title', {}, clock(last.at) + ': ' + Math.round(last.share * 100) + '% in use'));
      svg.append(dot);
    }
    svg.append(el('text', { class: 'axis', x: left, y: H - 4 }, '2 h ago'));
    svg.append(el('text', { class: 'axis', x: W, y: H - 4, 'text-anchor': 'end' }, 'now'));
  }
  // Draws Memory Guard's state, chart, action list, jobs and table.
  function mgDraw(v) {
    mgLast = v;
    const lvl = v.on ? v.level : 'off';
    $('mg-state').dataset.level = lvl;
    $('mg-state').textContent = MG_STATE[lvl] || MG_STATE.ok;
    $('mg-now').textContent = v.share == null ? '' : Math.round(v.share * 100) + '% now';
    mgChart(v);
    const li = (t) => {
      const x = document.createElement('li');
      x.textContent = t;
      return x;
    };
    const groups = v.usage || [];
    $('mg-usage').replaceChildren(
      ...(groups.length
        ? groups.map((g) =>
            li(g.group + ' / ' + g.mib + ' MiB' + (g.growing ? ' / Sustained growth. Check running work.' : '')),
          )
        : [li(v.on ? 'Waiting for the next sample.' : 'Monitoring is off.')]),
    );
    $('mg-acts').replaceChildren(
      ...(v.actions.length
        ? v.actions.slice(0, 12).map((a) => li(clock(a.at) + ': ' + a.words))
        : [li('Nothing yet: memory has stayed under its lines since the app started.')]),
    );
    $('mg-jobs').replaceChildren(
      ...(v.jobs.length
        ? v.jobs.map((j) =>
            li(j.what.charAt(0).toUpperCase() + j.what.slice(1) + (j.paused ? ' (paused)' : ' (running)')),
          )
        : [li('No DreamSuite job is running.')]),
    );
    const td = (t) => {
      const c = document.createElement('td');
      c.textContent = t;
      return c;
    };
    const p = (n) => (n == null ? 'not on this system' : Math.round(n * 100) + '%');
    $('mg-rows').replaceChildren(
      ...v.readings
        .slice(-10)
        .reverse()
        .map((d) => {
          const tr = document.createElement('tr');
          tr.append(td(clock(d.at)), td(p(d.share)), td(p(d.physical)), td(p(d.commit)));
          return tr;
        }),
    );
  }
  // Reads Memory Guard's view and redraws it.
  async function readMg() {
    if (document.hidden || $('pc').hidden) return;
    try {
      mgDraw(await invoke('memory_guard_view'));
    } catch (err) {
      $('mg-state').dataset.level = 'off';
      $('mg-state').textContent = 'Memory Guard could not be read: ' + String(err);
    }
  }
  document.addEventListener('linetab', (e) => {
    clearInterval(pcTimer);
    clearInterval(mgTimer);
    pcTimer = null;
    mgTimer = null;
    if (e.detail === 'pc') {
      readPc();
      readMg();
      pcTimer = setInterval(readPc, 2000);
      mgTimer = setInterval(readMg, MG_EVERY);
    }
  });
  new ResizeObserver(() => {
    drawPcCharts();
    if (mgLast && !$('pc').hidden) mgChart(mgLast);
  }).observe($('cpu-chart'));

  // THE SCREEN LOCK. The app keeps the lock and checks every way in (lock.rs); this page only notices the quiet time,
  // asks the app to lock, and shows the dreamy screen. Fields that held a secret are cleared as soon as a step ends.
  let lockOn = false;
  let lockMin = 30;
  shared.lastInput = Date.now();
  let lsWay = 'secret';
  let lsClock = null;
  // Shows or hides the lock screen.
  function lsShow(on) {
    const ls = $('lockscreen');
    if (on === !ls.hidden) return;
    ls.hidden = !on;
    document.querySelector('.shell-root') && (document.querySelector('.shell-root').inert = on);
    ['.toolbar', '.frame', '.statusbar'].forEach((q) => {
      const n = document.querySelector(q);
      if (n) n.inert = on;
    });
    clearInterval(lsClock);
    if (on) {
      document.querySelectorAll('dialog[open]').forEach((d) => d.close());
      const tick = () => {
        $('ls-time').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      };
      tick();
      lsClock = setInterval(tick, 15000);
      $('ls-err').hidden = true;
      $('ls-value').value = '';
      $('ls-code').value = '';
      $('ls-value').focus();
    }
  }
  // Picks how the lock screen opens: PIN or passcode, code or vault.
  function lsSetWay(way) {
    lsWay = way;
    document
      .querySelectorAll('.lockscreen__ways [role="tab"]')
      .forEach((t) => t.setAttribute('aria-selected', String(t.dataset.way === way)));
    $('ls-label').textContent =
      way === 'secret' ? 'PIN or passcode' : way === 'code' ? '2FA Auth Code' : 'Vault passphrase';
    $('ls-value').inputMode = way === 'code' ? 'numeric' : 'text';
    $('ls-code-row').hidden = way !== 'vault';
    $('ls-code').required = way === 'vault';
    $('ls-value').value = '';
    $('ls-err').hidden = true;
    $('ls-value').focus();
  }
  // Draws the screen lock settings card from its state.
  function lkDraw(st) {
    lockOn = st.on;
    lockMin = st.idle_min;
    $('lk-min').textContent = String(st.idle_min);
    const p = $('lk-state');
    p.dataset.state = st.on ? 'ok' : 'busy';
    p.style.animation = 'none';
    p.textContent = st.on ? 'On, with a ' + (st.kind === 'pin' ? 'PIN' : 'passcode') : 'Off';
    $('lk-cur-row').hidden = !st.on;
    $('lk-off').hidden = !st.on;
    $('lk-now').hidden = !st.on;
    $('lk-save').textContent = st.on ? 'Change it' : 'Turn the lock on';
    $('sb-lock') && ($('sb-lock').textContent = st.on ? 'Lock: on' : 'Lock: off');
    lsShow(st.locked);
  }
  // Shows the code row only when a vault exists.
  async function lkCodeRow() {
    try {
      const v = await invoke('vault_status');
      $('lk-code-row').hidden = !v.exists;
    } catch {
      $('lk-code-row').hidden = false;
    }
  }
  // Hooks up the screen lock settings, idle timer and lock screen.
  function wireLock() {
    ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
      document.addEventListener(
        ev,
        () => {
          shared.lastInput = Date.now();
        },
        { passive: true, capture: true },
      ),
    );
    setInterval(async () => {
      if (!lockOn || !$('lockscreen').hidden) return;
      if (Date.now() - shared.lastInput >= lockMin * 60000) {
        try {
          lkDraw(await invoke('lock_now'));
        } catch {
          /* the next check tries again */
        }
      }
    }, 20000);
    document
      .querySelectorAll('.lockscreen__ways [role="tab"]')
      .forEach((t) => t.addEventListener('click', () => lsSetWay(t.dataset.way)));
    $('ls-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('ls-go').disabled = true;
      $('ls-err').hidden = true;
      try {
        lkDraw(await invoke('lock_open', { way: lsWay, value: $('ls-value').value, code: $('ls-code').value.trim() }));
        shared.lastInput = Date.now();
        check();
      } catch (err) {
        $('ls-err').textContent = String(err);
        $('ls-err').hidden = false;
      } finally {
        $('ls-value').value = '';
        $('ls-code').value = '';
        $('ls-go').disabled = false;
        if (!$('lockscreen').hidden) $('ls-value').focus();
      }
    });
    const err = (m) => {
      $('lk-err').textContent = m ? String(m) : '';
      $('lk-err').hidden = !m;
    };
    const clear = () =>
      ['lk-new', 'lk-new2', 'lk-cur', 'lk-code'].forEach((id) => {
        $(id).value = '';
      });
    $('lk-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      err('');
      if ($('lk-new').value !== $('lk-new2').value) {
        err('The two do not match.');
        return;
      }
      const kind = document.querySelector('input[name="lk-kind"]:checked').value;
      try {
        lkDraw(
          await invoke('lock_set', {
            kind,
            secret: $('lk-new').value,
            current: $('lk-cur').value,
            code: $('lk-code').value.trim(),
          }),
        );
      } catch (x) {
        err(x);
      } finally {
        clear();
      }
    });
    $('lk-off').addEventListener('click', async () => {
      err('');
      try {
        lkDraw(await invoke('lock_off', { current: $('lk-cur').value, code: $('lk-code').value.trim() }));
      } catch (x) {
        err(x);
      } finally {
        clear();
      }
    });
    $('lk-now').addEventListener('click', async () => {
      try {
        lkDraw(await invoke('lock_now'));
      } catch (x) {
        err(x);
      }
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'settings') lkCodeRow();
    });
    invoke('lock_status')
      .then(lkDraw)
      .catch(() => {
        $('lk-state').textContent = 'Could not be read';
      });
  }

  // SAMANTHA'S SPEECH ENGINE (Settings). Install turns the part on, then the app
  // downloads the pinned files itself (nothing comes from the page) and reports each step as `speech-progress`.
  let spInfo = null;
  // Draws the speech engine card from its state.
  function spDraw(s, busy) {
    spInfo = s;
    const st = $('sp-state');
    $('sp-mb').textContent = String(s.download_mb);
    const installing = busy || s.installing;
    if (!s.offered) {
      st.dataset.state = 'bad';
      st.textContent = 'Not offered on this computer yet';
    } else if (installing) {
      st.dataset.state = 'busy';
      st.textContent = 'Installing';
    } else if (s.chosen && s.installed) {
      st.dataset.state = 'ok';
      st.textContent = 'On';
    } else if (s.installed) {
      st.dataset.state = 'busy';
      st.textContent = 'Installed, turned off';
    } else {
      st.dataset.state = 'busy';
      st.textContent = 'Off';
    }
    $('sp-install').hidden = !s.offered || installing || (s.chosen && s.installed);
    $('sp-install').textContent = s.installed ? 'Turn on' : 'Turn on and install';
    $('sp-try').hidden = !(s.chosen && s.installed) || installing;
    $('sp-remove').hidden = !(s.chosen || s.installed) || installing;
    $('sp-prog').hidden = !installing;
  }
  // RUST AND CARGO (Settings, card "Installer carries rustup, one tap"). One tap: the app checks
  // the bundled rustup-init's fingerprint and runs it with fixed arguments; rustup's own lines come as `rust-progress`.
  let rsBusy = false;
  // Draws the Rust card from rust_status.
  function rsDraw(r) {
    const st = $('rs-state');
    $('rs-ver').textContent = r.rustup;
    $('rs-host').textContent = r.offered
      ? r.msvc
        ? "Microsoft's C++ build tools are here, so Rust uses them."
        : "Without Microsoft's C++ build tools, Rust uses its GNU tools, which need no Visual Studio."
      : '';
    const busy = rsBusy || r.installing;
    if (r.installed) {
      st.dataset.state = 'ok';
      st.textContent = 'Installed: ' + r.installed;
    } else if (busy) {
      st.dataset.state = 'busy';
      st.textContent = 'Installing';
    } else if (!r.offered) {
      st.dataset.state = 'bad';
      st.textContent = 'The bundled installer is for Windows';
    } else if (!r.bundled) {
      st.dataset.state = 'bad';
      st.textContent = 'The installer is missing from this build';
    } else {
      st.dataset.state = 'busy';
      st.textContent = 'Not installed';
    }
    $('rs-install').hidden = !!r.installed || !r.offered || !r.bundled || busy;
    $('rs-prog').hidden = !busy;
  }
  // Reads Rust's state and draws its card.
  async function rsLoad() {
    try {
      rsDraw(await invoke('rust_status'));
    } catch {
      $('rs-state').textContent = 'Could not be read';
    }
  }
  // Hooks up the Rust card and the setup screen's Rust button.
  function wireRust() {
    if (!$('rs-card')) return;
    if (listen)
      listen('rust-progress', (e) => {
        const p = e.payload || {};
        $('rs-prog').hidden = false;
        $('rs-step').textContent = p.error ? p.step + ': ' + p.error : p.step;
        if (p.done) {
          rsBusy = false;
          rsLoad();
        }
      });
    // Installs Rust and Cargo with the bundled rustup (used by Settings and Setup).
    async function install() {
      $('rs-err').hidden = true;
      try {
        if (!shared.chosen.includes('rust'))
          shared.chosen = await invoke('optional_set', { ids: shared.chosen.concat(['rust']) });
        rsBusy = true;
        $('rs-prog').hidden = false;
        $('rs-install').hidden = true;
        $('rs-step').textContent = 'Starting';
        $('rs-state').dataset.state = 'busy';
        $('rs-state').textContent = 'Installing';
        const v = await invoke('rust_install');
        if (window.Bot)
          window.Bot.come(
            'cheer',
            'Rust and Cargo are in: ' + v + ". Your Rust Missions' agents can build and test now.",
            { kind: 'install', always: true },
          );
      } catch (x) {
        $('rs-err').textContent = String(x);
        $('rs-err').hidden = false;
      }
      rsBusy = false;
      rsLoad();
    }
    $('rs-install').addEventListener('click', install);
    const s = $('setup-rust');
    if (s)
      s.addEventListener('click', () => {
        go('settings', true);
        $('rs-card').scrollIntoView({ block: 'center' });
        install();
      });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'settings') rsLoad();
    });
    rsLoad();
  }
  // THE PC RUNNER: its state, and Set up, Start and Stop (runner.rs).
  $('rp-refresh').onclick = async () => {
    try {
      const rows = await invoke('runner_choices');
      $('rp-target').replaceChildren(
        new Option('Original kit routing', ''),
        ...(rows || []).map((r) => new Option(r.name + ' / ' + r.state, r.id)),
      );
      $('rp-status').textContent = rows?.length ? 'Select a runner.' : 'No linked runners in this Mission.';
    } catch (e) {
      $('rp-status').textContent = String(e);
    }
  };
  $('rp-set').onclick = async () => {
    const code = $('rp-code').value;
    $('rp-code').value = '';
    try {
      $('rp-status').textContent = await invoke('runner_route', {
        id: $('rp-target').value,
        code,
        expectedMission: $('mission-pick').value,
      });
    } catch (e) {
      $('rp-status').textContent = String(e);
    }
  };
  // Read the local worker state and supported setup options.
  async function rnLoad() {
    try {
      const i = await invoke('runner_status');
      const st = !i.offered
        ? ['off', 'Windows only for now']
        : !i.kit
          ? ['off', 'Comes with the next kit update']
          : !i.wsl
            ? ['bad', 'WSL needed']
            : !i.distro
              ? ['off', 'Not set up']
              : i.running
                ? ['ok', 'PC process running · see Runs for jobs']
                : ['off', 'Set up, stopped'];
      $('rn-state').dataset.state = st[0];
      $('rn-state').textContent = st[1];
      $('rn-repo').textContent = (i.repo ? 'For ' + i.repo + '. ' : '') + (i.note || '');
      $('rn-setup').hidden = !i.offered || !i.kit || !i.wsl;
      $('rn-setup').textContent = i.distro ? 'Set it up again' : 'Set up the runner';
      $('rn-start').hidden = !i.distro || i.running;
      $('rn-stop').hidden = !i.running;
    } catch {
      $('rn-state').textContent = 'Could not be read';
    }
  }
  // START WITH WINDOWS (lib.rs autostart_get / autostart_set): the switch shows the real setting.
  async function asLoad() {
    try {
      const a = await invoke('autostart_get');
      $('as-on').checked = !!a.on;
      $('as-msg').textContent = a.on ? (a.runner ? 'On. The PC runner starts again with it.' : 'On.') : 'Off.';
    } catch (x) {
      $('as-msg').textContent = String(x);
    }
  }
  // Hooks up the Start with Windows switch.
  function wireAutostart() {
    if (!$('as-card')) return;
    $('as-on').addEventListener('change', async () => {
      const on = $('as-on').checked;
      try {
        await invoke('autostart_set', { on });
      } catch (x) {
        $('as-on').checked = !on;
        $('as-msg').textContent = String(x);
        return;
      }
      asLoad();
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'settings') asLoad();
    });
    asLoad();
  }
  // MOVE TO A NEW PC (lib.rs move_export / move_import / move_staged / move_missions_in): passphrases are cleared from
  // the fields as soon as they are sent; Bring the Missions in shows while moved Missions wait.
  async function mvLoad() {
    try {
      const ids = await invoke('move_staged');
      $('mv-missions').hidden = !ids.length;
      if (ids.length) $('mv-missions').textContent = 'Bring the Missions in (' + ids.length + ')';
    } catch {
      /* nothing waiting */
    }
  }
  // Hooks up the Move to a new PC card.
  function wireMove() {
    if (!$('mv-card')) return;
    const msg = $('mv-msg');
    $('mv-out').addEventListener('click', async () => {
      const pass = $('mv-pass').value,
        again = $('mv-again').value,
        code = $('mv-code').value;
      $('mv-pass').value = '';
      $('mv-again').value = '';
      $('mv-code').value = '';
      msg.textContent = 'Backing up every Mission and sealing the move file. This can take a few minutes.';
      try {
        const r = await invoke('move_export', { pass, again, code });
        msg.textContent = r
          ? 'Saved ' +
            r[0] +
            ' (' +
            Math.round(r[1] / 1048576) +
            ' MB, ' +
            r[2] +
            ' Missions). Keep the move passphrase somewhere other than the file.'
          : 'Not saved: the save window was closed.';
        if (r && window.Bot)
          window.Bot.come('thumb', 'Move file made. Open it on the new PC right after installing.', {
            kind: 'move',
            always: true,
          });
      } catch (x) {
        msg.textContent = String(x);
      }
    });
    $('mv-in').addEventListener('click', async () => {
      const pass = $('mv-in-pass').value;
      $('mv-in-pass').value = '';
      msg.textContent = 'Opening the move file.';
      try {
        const ids = await invoke('move_import', { pass });
        msg.textContent = ids
          ? 'Moved in: your vault and settings. Next: open the key vault with your usual passphrase and 2FA Auth Code, pick the workspace, then press Bring the Missions in (' +
            ids.length +
            ' waiting).'
          : 'Nothing opened.';
        mvLoad();
      } catch (x) {
        msg.textContent = String(x);
      }
    });
    $('mv-missions').addEventListener('click', async () => {
      msg.textContent = 'Bringing each Mission in and checking every file.';
      try {
        const r = await invoke('move_missions_in');
        msg.textContent = r.map((x) => x[0] + ': ' + x[1]).join('. ') + '.';
        mvLoad();
      } catch (x) {
        msg.textContent = String(x);
      }
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'settings') mvLoad();
    });
    mvLoad();
  }
  // Hooks up the PC runner card.
  function wireRunner() {
    if (!$('rn-card')) return;
    if (listen)
      listen('runner-progress', (e) => {
        $('rn-prog').hidden = false;
        $('rn-step').textContent = String(e.payload || '');
      });
    const err = (x) => {
      $('rn-err').textContent = x ? String(x) : '';
      $('rn-err').hidden = !x;
    };
    // THE SETUP KEY, BEFORE AND AFTER: Set up first shows how to make a short-lived key with
    // Administration and Variables; once the runner is set up, a popup asks the owner to put the everyday key back and
    // delete the setup key, and needs a tick to close as done. Until then it stays a to do on the card (localStorage
    // ds.runner.clean, the repository and when) and pops up once each time the app starts.
    const CLEAN = 'ds.runner.clean';
    const cleanDue = () => {
      try {
        return JSON.parse(localStorage.getItem(CLEAN) || 'null');
      } catch {
        return null;
      }
    };
    // Shows or hides the card's to-do line for removing the setup permissions.
    const cleanTodo = () => {
      const due = cleanDue();
      $('rn-todo').hidden = !due;
      if (due)
        $('rn-todo-t').textContent =
          'take the runner setup permissions (Administration, Variables) away again' +
          (due.repo ? ' for ' + due.repo : '') +
          ': put your everyday key back and delete the setup key on GitHub.';
    };
    // Opens the after-setup popup with its tick cleared.
    const cleanOpen = () => {
      $('rn-clean-ok').checked = false;
      $('rn-clean-done').disabled = true;
      $('rn-clean').showModal();
    };
    $('rn-clean-ok').addEventListener('change', () => {
      $('rn-clean-done').disabled = !$('rn-clean-ok').checked;
    });
    $('rn-clean-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!$('rn-clean-ok').checked) return;
      try {
        localStorage.removeItem(CLEAN);
      } catch {
        /* nothing kept */
      }
      $('rn-clean').close();
      cleanTodo();
      if (window.Bot)
        window.Bot.come('thumb', 'Setup permissions taken away. Your everyday key is back.', { always: true });
    });
    $('rn-clean-later').addEventListener('click', () => {
      $('rn-clean').close();
      cleanTodo();
    });
    $('rn-clean-gh').addEventListener('click', () =>
      invoke('setup_fix_open', { which: 'github-tokens' }).catch((x) => err(x)),
    );
    $('rn-todo-open').addEventListener('click', cleanOpen);
    $('rn-prep-gh').addEventListener('click', () =>
      invoke('setup_fix_open', { which: 'github-tokens' }).catch((x) => err(x)),
    );
    $('rn-prep-close').addEventListener('click', () => $('rn-prep').close());
    $('rn-prep-go').addEventListener('click', () => {
      const c = $('rn-prep-code').value.trim();
      $('rn-prep-code').value = '';
      if (!/^[0-9]{6}$/.test(c)) {
        $('rn-prep-err').textContent = 'Type a fresh 6-digit 2FA Auth Code first.';
        $('rn-prep-err').hidden = false;
        $('rn-prep-code').focus();
        return;
      }
      $('rn-prep-err').hidden = true;
      $('rn-prep').close();
      runSetup(c);
    });
    cleanTodo();
    if (cleanDue())
      setTimeout(() => {
        if (!document.querySelector('dialog[open]')) cleanOpen();
      }, 4000);
    $('rn-setup').addEventListener('click', () => {
      err('');
      $('rn-prep-err').hidden = true;
      $('rn-prep').showModal();
      $('rn-prep-code').focus();
    });
    // Runs the runner setup with the typed code; on success the setup permissions become a to do and the popup opens.
    async function runSetup(code) {
      err('');
      const b = $('rn-setup');
      b.disabled = true;
      $('rn-prog').hidden = false;
      $('rn-bar').hidden = false;
      $('rn-step').textContent = 'Starting';
      try {
        const m = await invoke('runner_setup', { code });
        $('rn-step').textContent = m;
        try {
          localStorage.setItem(
            CLEAN,
            JSON.stringify({ repo: ($('rn-repo').textContent.match(/For ([^ ]+?)\./) || [])[1] || '', at: Date.now() }),
          );
        } catch {
          /* shown this time only */
        }
        cleanTodo();
        cleanOpen();
        if (window.Bot)
          window.Bot.come(
            'cheer',
            "Your PC is the gate's runner now. One more step: take the setup permissions away.",
            { kind: 'install', always: true },
          );
      } catch (x) {
        err(x);
      } finally {
        b.disabled = false;
        $('rn-bar').hidden = true;
        rnLoad();
      }
    }
    $('rn-start').addEventListener('click', async () => {
      err('');
      try {
        await invoke('runner_start');
      } catch (x) {
        err(x);
      }
      rnLoad();
    });
    $('rn-stop').addEventListener('click', async () => {
      err('');
      try {
        await invoke('runner_stop');
      } catch (x) {
        err(x);
      }
      rnLoad();
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'settings') rnLoad();
    });
    rnLoad();
  }
  // Shows or clears the speech card's error line.
  function spErr(x) {
    $('sp-err').textContent = x ? String(x) : '';
    $('sp-err').hidden = !x;
  }
  // Reads the speech engine's state and draws its card.
  async function spLoad() {
    try {
      spDraw(await invoke('speech_status'));
    } catch {
      $('sp-state').textContent = 'Could not be read';
    }
  }
  // Hooks up the speech engine buttons.
  function wireSpeech() {
    if (!$('sp-card')) return;
    if (listen)
      listen('speech-progress', (e) => {
        const p = e.payload;
        $('sp-prog').hidden = false;
        $('sp-step').textContent = p.error ? p.step + ': ' + p.error : p.step;
        if (p.pct == null) $('sp-bar').removeAttribute('value');
        else $('sp-bar').value = p.pct;
        if (p.done) spLoad();
      });
    $('sp-install').addEventListener('click', async () => {
      spErr('');
      try {
        if (!shared.chosen.includes('speech'))
          shared.chosen = await invoke('optional_set', { ids: shared.chosen.concat(['speech']) });
        if (spInfo && spInfo.installed) {
          spLoad();
          return;
        }
        spDraw(Object.assign({}, spInfo || {}, { chosen: true }), true);
        $('sp-step').textContent = 'Starting the download';
        $('sp-bar').value = 0;
        await invoke('speech_install');
      } catch (x) {
        spErr(x);
      }
      spLoad();
    });
    $('sp-remove').addEventListener('click', async () => {
      spErr('');
      try {
        shared.chosen = await invoke('optional_set', { ids: shared.chosen.filter((c) => c !== 'speech') });
        await invoke('speech_remove');
      } catch (x) {
        spErr(x);
      }
      spLoad();
    });
    $('sp-try').addEventListener('click', async () => {
      spErr('');
      $('sp-try').disabled = true;
      try {
        const b = await invoke('speech_say', {
          text: 'Hi, I am Samantha. This is my voice, made right here on your computer, with no network at all.',
        });
        const ctx = new AudioContext();
        const buf = await ctx.decodeAudioData(b instanceof ArrayBuffer ? b : new Uint8Array(b).buffer);
        const SA = window.SamAvatar;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(SA ? SA.input(ctx) : ctx.destination);
        src.onended = () => {
          $('sp-try').disabled = false;
          if (SA) SA.stop();
          ctx.close();
        };
        if (SA) SA.start();
        src.start();
      } catch (x) {
        spErr(x);
        $('sp-try').disabled = false;
      }
    });
    spLoad();
  }

  // What the other parts read from this one.
  Object.assign(window.DSApp, {
    UPD_EVERY,
    listen,
    loadUpdates,
    spLoad,
    wireAutostart,
    wireBot,
    wireLock,
    wireMove,
    wireRunner,
    wireRust,
    wireSpeech,
  });
})();
