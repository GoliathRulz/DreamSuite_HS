// DATA: what the mission on board keeps. The run book's counts and a filtered, paged, read-only table of its runs; its
// backups, each with when it was made and its last test restore, plus Back it up now, Test restore and Restore (into
// quarantine, with a 2FA Auth Code); and the app's own data folder by name and size, never its contents. Clean up shows
// the newest tidy and runs one now. Backup safety: the second-drive copy, the weekly test and the recovery sheet
// (backup_safety, backup_sheet, backup_mirror_pick, backup_mirror_off, backup_restore_typed); the shown key is cleared
// after two minutes. Live site watch: the address (mission_site_set), Watch it now / Stop (watch_start, watch_stop),
// the checks so far and the last ten (watch_view, redrawn on watch-changed); a failing site offers Roll it back below.
// Flow: load asks data_view with the filter and draws; the backup buttons call backup_make, backup_test and
// backup_restore and draw again; Clean up now calls cleanup_run; Roll it back calls rollback_list and rollback_start.
// Everything is written with textContent.
// Works with: src-tauri/src/lib.rs (data_view, backup_*, cleanup_*, rollback_*), src-tauri/src/cleanup.rs,
// src-tauri/src/rollback.rs, src-tauri/engine/data-view.mjs, src-tauri/src/backup.rs, ui/robot.js.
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
  let page = 0;
  let pages = 1;
  let timer = null;

  // Bytes as a short size a person reads at a glance.
  function size(b) {
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
    if (b < 1073741824) return (b / 1048576).toFixed(1) + ' MB';
    return (b / 1073741824).toFixed(2) + ' GB';
  }
  // A time in seconds since 1970, or an ISO string, as the local date and time.
  function when(t) {
    if (!t) return 'never';
    const d = typeof t === 'number' ? new Date(t * 1000) : new Date(t);
    return isNaN(d) ? String(t) : d.toLocaleString();
  }
  // Seconds as minutes and seconds.
  function dur(s) {
    if (s == null) return '';
    return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s';
  }

  // One number tile of the run book's counts.
  function kpi(ul, label, value) {
    const li = el('li', 'dt__kpi');
    li.append(el('strong', '', String(value)), el('span', '', label));
    ul.append(li);
  }

  // Draws the run book's counts and its page of runs.
  function drawBook(b) {
    $('dt-book-n').textContent = b.found ? b.runs + ' runs' : 'no run book yet';
    $('dt-book-where').textContent = b.found
      ? 'From .harness-console/console.json in the mission folder (' +
        size(b.bytes) +
        ')' +
        (b.local
          ? " and this machine's own run log, .harness/runs.jsonl (" + b.local + ' runs not sent to a console)'
          : '') +
        ', runs from ' +
        when(b.oldest) +
        ' to ' +
        when(b.newest) +
        '. Read only.' +
        (b.dropped ? ' ' + b.dropped + ' records did not match the run shape and are left out.' : '')
      : "The run book starts with the mission's first harness run.";
    const ul = $('dt-kpis');
    ul.textContent = '';
    kpi(ul, 'runs', b.runs);
    kpi(ul, 'passed', (b.byResult || {}).pass || 0);
    kpi(ul, 'failed', (b.byResult || {}).fail || 0);
    kpi(ul, 'gate runs', (b.byKind || {}).gate || 0);
    kpi(ul, 'deploys', b.deploys);
    kpi(ul, 'runner keys (count only)', b.keys);
    const tb = $('dt-rows');
    tb.textContent = '';
    if (!b.rows.length) {
      const tr = el('tr');
      const td = el('td', 'stackp__none', b.runs ? 'No run matches this filter.' : 'No runs yet.');
      td.colSpan = 7;
      tr.append(td);
      tb.append(tr);
    }
    b.rows.forEach((r) => {
      const tr = el('tr', 'dt__r--' + r.result);
      const change = (r.pr ? '#' + r.pr + ' ' : '') + (r.subject || r.branch) + ' (' + r.commit + ')';
      [
        when(r.started),
        r.kind,
        r.place + (r.machine ? ', ' + r.machine : ''),
        r.result,
        dur(r.seconds),
        change,
        r.failed.join(', '),
      ].forEach((v) => tr.append(el('td', '', v)));
      tb.append(tr);
    });
    page = b.page;
    pages = b.pages;
    $('dt-page').textContent = 'Page ' + (page + 1) + ' of ' + pages + ' (' + b.matches + ' matching)';
    $('dt-prev').disabled = page <= 0;
    $('dt-next').disabled = page >= pages - 1;
  }

  // Draws the mission's backups with their buttons.
  function drawBackups(v) {
    $('dt-bk-make').disabled = !v.mission;
    $('dt-bk-n').textContent = v.mission ? v.backups.length + ' kept' : 'board a mission first';
    $('dt-bk-rule').textContent =
      'A backup copies the mission folder into backups/' +
      (v.mission || '<mission>') +
      '/ in your workspace, with a SHA-256 for every file, sealed with AES-256-GCM under a backup key kept in your vault: the vault must be open to make, test or restore one, and a copy of the folder alone shows no file names or contents. ' +
      v.skip.join(', ') +
      " are left out, since they are rebuilt from the project's own files. A backup is also made by itself before every push and every crew job that writes. The newest " +
      v.keep +
      ' are kept, plus the newest of each of the last 7 days and of each of the last 4 weeks. Test restore unpacks one beside it, checks every file and removes it again. Restore never overwrites: it unpacks into quarantine/restored/ for you to copy back what you need.';
    const ul = $('dt-bk-list');
    ul.textContent = '';
    if (v.mission && !v.backups.length) ul.append(el('li', 'stackp__none', 'No backups yet. Press Back it up now.'));
    v.backups.forEach((b) => {
      const li = el('li', 'tech__req');
      const head = el('div', 'tech__head');
      head.append(
        el('strong', '', when(b.at)),
        el(
          'span',
          'tech__area',
          b.files + ' files, ' + size(b.bytes) + (b.sealed ? ', sealed' : ', not sealed (made before 0.1.49)'),
        ),
        el(
          'span',
          'tech__origin' + (b.test_ok ? ' tech__origin--new' : ''),
          b.test_ok == null ? 'not tested' : b.test_ok ? 'restores' : 'test failed',
        ),
      );
      li.append(head);
      if (b.tested_at) li.append(el('p', 'hint', 'Last test restore ' + when(b.tested_at) + ': ' + b.test_note));
      const row = el('div', 'row tech__acts');
      const msg = el('span', 'hint');
      msg.setAttribute('role', 'status');
      const t = el('button', 'ghost', 'Test restore');
      t.type = 'button';
      t.addEventListener('click', async () => {
        t.disabled = true;
        msg.textContent = 'Unpacking and checking every file.';
        try {
          await invoke('backup_test', { name: b.name });
          await load();
          if (window.Bot)
            window.Bot.come('thumb', 'Test restore done. Check its line for the result.', {
              kind: 'backup',
              always: true,
            });
        } catch (e) {
          msg.textContent = String(e);
          t.disabled = false;
        }
      });
      const code = el('input');
      code.inputMode = 'numeric';
      code.maxLength = 6;
      code.autocomplete = 'one-time-code';
      code.placeholder = '123456';
      const lab = el('label', 'tech__code', '2FA Auth Code ');
      lab.append(code);
      const r = el('button', 'ghost', 'Restore into quarantine');
      r.type = 'button';
      r.addEventListener('click', async () => {
        const c = code.value.trim();
        code.value = '';
        if (!/^[0-9]{6}$/.test(c)) {
          msg.textContent = 'Type the 6-digit 2FA Auth Code from your authenticator app.';
          code.focus();
          return;
        }
        msg.textContent = 'Restoring and checking every file.';
        try {
          const where = await invoke('backup_restore', { name: b.name, code: c });
          msg.textContent = 'Restored into ' + where + '. Your mission folder was not touched.';
        } catch (e) {
          msg.textContent = String(e);
        }
      });
      row.append(t, lab, r, msg);
      li.append(row);
      ul.append(li);
    });
  }

  // Draws the app's own data folder by name and size.
  function drawApp(v) {
    $('dt-app-where').textContent =
      'In ' + v.app_dir + '. Names and sizes only; the vault stays encrypted and is never read here.';
    const ul = $('dt-app');
    ul.textContent = '';
    v.app.forEach((a) => {
      const li = el('li');
      li.append(el('code', '', a.name + (a.kind === 'folder' ? '/' : '')), el('span', '', size(a.bytes)));
      ul.append(li);
    });
  }

  // Reads the Data page for the current filter and page, then draws it.
  // Fills the roll back picker with main's newest changes.
  async function loadRollback() {
    const sel = $('dt-rb-pick');
    sel.replaceChildren();
    try {
      const [base, list] = await invoke('rollback_list');
      $('dt-rb-n').textContent = list.length + ' newest on ' + base;
      list.forEach((c) => {
        const o = document.createElement('option');
        o.value = c.sha;
        o.textContent =
          c.short + ' ' + new Date(c.at * 1000).toLocaleDateString() + ' ' + c.subject + (c.merge ? ' (merge)' : '');
        sel.append(o);
      });
      $('dt-rb-go').disabled = !list.length;
    } catch (e) {
      $('dt-rb-n').textContent = String(e);
      $('dt-rb-go').disabled = true;
    }
  }
  // Reads backups, clean up and roll back for the Data screen.
  async function load() {
    if (!invoke) return;
    const query = {
      kind: $('dt-kind').value,
      result: $('dt-result').value,
      place: $('dt-place').value,
      text: $('dt-text').value.trim(),
      page,
    };
    try {
      const v = await invoke('data_view', { query });
      drawBook(v.book);
      drawBackups(v);
      drawApp(v);
      drawSafetyNames(v);
      loadSafety();
      loadWatch();
    } catch (e) {
      $('dt-book-n').textContent = String(e);
    }
  }

  // Fills the recovery sheet restore's backup picker from the list just drawn.
  function drawSafetyNames(v) {
    const sel = $('dt-sf-name');
    if (!sel) return;
    sel.replaceChildren();
    v.backups.forEach((b) => {
      const o = document.createElement('option');
      o.value = b.name;
      o.textContent = when(b.at) + ' (' + b.files + ' files)';
      sel.append(o);
    });
  }
  // Reads and draws the backup safety card: copy folder, weekly test and when the sheet was last shown.
  async function loadSafety() {
    if (!$('dt-sf-n')) return;
    try {
      const s = await invoke('backup_safety');
      $('dt-sf-mirror').textContent = s.mirror ? 'on: ' + s.mirror : 'off';
      $('dt-sf-mirror-note').textContent = s.mirror_at
        ? 'Last copy ' + when(s.mirror_at) + ': ' + s.mirror_note + '.'
        : s.mirror_note ||
          'Pick a folder on a second disk or a USB drive. The copy runs after every backup and stays sealed.';
      $('dt-sf-weekly').textContent = s.weekly_due
        ? 'due: it runs after the next backup while the vault is open'
        : 'up to date';
      $('dt-sf-sheet-at').textContent = s.sheet_at ? 'last shown ' + when(s.sheet_at) : 'not made yet';
      const n = (s.mirror ? 1 : 0) + (s.weekly_due ? 0 : 1) + (s.sheet_at ? 1 : 0);
      $('dt-sf-n').textContent = n + ' of 3 in place';
    } catch (e) {
      $('dt-sf-n').textContent = String(e);
    }
  }
  // Reads the 2FA Auth Code from the card, or says what to type.
  function sfCode() {
    const c = $('dt-sf-code').value.trim();
    $('dt-sf-code').value = '';
    if (!/^[0-9]{6}$/.test(c)) {
      $('dt-sf-msg').textContent = 'Type the 6-digit 2FA Auth Code from your authenticator app first.';
      $('dt-sf-code').focus();
      return null;
    }
    return c;
  }
  let keyTimer = null;
  // Hides the shown backup key and its print button.
  function hideKey() {
    const k = $('dt-sf-key');
    k.textContent = '';
    k.hidden = true;
    $('dt-sf-print').hidden = true;
    clearTimeout(keyTimer);
  }
  // Wires the backup safety buttons.
  function wireSafety() {
    if (!$('dt-sf-pick')) return;
    const msg = $('dt-sf-msg');
    $('dt-sf-pick').addEventListener('click', async () => {
      const c = sfCode();
      if (!c) return;
      msg.textContent = 'Pick a folder on another drive in the window that opens.';
      try {
        const d = await invoke('backup_mirror_pick', { code: c });
        msg.textContent = d
          ? 'The copy goes to ' + d + ' after every backup. The first copy is done.'
          : 'No folder picked.';
        await loadSafety();
      } catch (e) {
        msg.textContent = String(e);
      }
    });
    $('dt-sf-off').addEventListener('click', async () => {
      const c = sfCode();
      if (!c) return;
      try {
        await invoke('backup_mirror_off', { code: c });
        msg.textContent = 'The copy is off. What was copied stays in that folder.';
        await loadSafety();
      } catch (e) {
        msg.textContent = String(e);
      }
    });
    $('dt-sf-show').addEventListener('click', async () => {
      const c = sfCode();
      if (!c) return;
      try {
        const k = await invoke('backup_sheet', { code: c });
        const pre = $('dt-sf-key');
        pre.textContent = 'DreamSuite backup key\n' + k + '\nMade ' + new Date().toLocaleString();
        pre.hidden = false;
        $('dt-sf-print').hidden = false;
        msg.textContent = 'Write it down or print it now. It hides itself in two minutes.';
        clearTimeout(keyTimer);
        keyTimer = setTimeout(hideKey, 120000);
        await loadSafety();
      } catch (e) {
        msg.textContent = String(e);
      }
    });
    $('dt-sf-print').addEventListener('click', () => {
      document.body.classList.add('print-key');
      window.print();
      document.body.classList.remove('print-key');
    });
    $('dt-sf-typed-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const key = $('dt-sf-typed').value;
      const name = $('dt-sf-name').value;
      $('dt-sf-typed').value = '';
      if (!name) {
        msg.textContent = 'There is no backup to restore yet.';
        return;
      }
      msg.textContent = 'Restoring and checking every file.';
      try {
        const where = await invoke('backup_restore_typed', { name, key });
        msg.textContent = 'Restored into ' + where + '. Your Mission folder was not touched.';
      } catch (e) {
        msg.textContent = String(e);
      }
    });
  }

  let botWatch = 0;
  // Reads and draws the live site watch: the saved address, the watch running now and the last ten.
  async function loadWatch() {
    if (!$('dt-lw-n')) return;
    try {
      const v = await invoke('watch_view');
      if (document.activeElement !== $('dt-lw-url')) $('dt-lw-url').value = v.url || '';
      const w = v.now;
      const box = $('dt-lw-now');
      box.replaceChildren();
      const running = w && w.verdict === 'watching';
      $('dt-lw-go').hidden = running;
      $('dt-lw-stop').hidden = !running;
      $('dt-lw-go').disabled = !v.url;
      $('dt-lw-open').hidden = !v.url;
      drawDesk(v);
      $('dt-lw-n').textContent = running ? 'watching' : w ? w.verdict : v.url ? 'ready' : 'no address yet';
      if (w) {
        const ok = w.probes.filter((p) => p.ok).length;
        const last = w.probes[w.probes.length - 1];
        box.append(
          el(
            'p',
            'hint',
            (running ? 'Watching ' : 'Last watch of ') +
              w.url +
              ' (' +
              w.why +
              '): ' +
              w.probes.length +
              ' checks, ' +
              ok +
              ' up' +
              (last
                ? ', last ' +
                  (last.ok
                    ? 'up (' + last.status + ', ' + last.ms + ' ms)'
                    : 'down (' + (last.note || last.status) + ')')
                : '') +
              (running ? ', until ' + when(w.until) : '') +
              '.',
          ),
        );
        if (w.verdict === 'failing') {
          const b = el('button', '', 'Roll it back');
          b.type = 'button';
          b.addEventListener('click', () => {
            const r = $('dt-rb-pick');
            if (r) {
              r.scrollIntoView({ behavior: 'smooth', block: 'center' });
              r.focus();
            }
          });
          box.append(
            el(
              'p',
              'hint',
              'The site went down after the deploy. Check your host first; if the new release is the cause, roll it back: pick the change below, type a 2FA Auth Code, Roll it back.',
            ),
            b,
          );
          if (window.Bot && botWatch !== w.started) {
            botWatch = w.started;
            window.Bot.come('wrench', 'The live site is failing after the deploy. I can help you roll it back below.', {
              kind: 'watch',
              always: true,
            });
          }
        }
      }
      const ul = $('dt-lw-list');
      ul.replaceChildren();
      v.recent.forEach((r) => {
        const li = el('li', 'tech__req');
        const h = el('div', 'tech__head');
        h.append(
          el('strong', '', when(r.started)),
          el('span', 'tech__area', r.why + ', ' + r.probes.length + ' checks'),
          el('span', 'tech__origin' + (r.verdict === 'healthy' ? ' tech__origin--new' : ''), r.verdict),
        );
        li.append(h);
        ul.append(li);
      });
    } catch (e) {
      $('dt-lw-n').textContent = String(e);
    }
  }
  // Shows the desktop app card's state: added already, not for an API Mission, or ready to add.
  function drawDesk(v) {
    if (!$('dt-dk')) return;
    const api = v.shape === 'api';
    $('dt-dk-n').textContent = v.desktop ? 'added' : api ? 'not for an API' : 'not added';
    $('dt-dk-form').hidden = v.desktop || api;
    if (v.desktop)
      $('dt-dk-msg').textContent =
        'This Mission has its desktop app part (a src-tauri folder). Follow docs/DESKTOP.md in the Mission for your key and first release.';
    else if (api) $('dt-dk-msg').textContent = 'An API has no pages to show in a window, so it gets no desktop app.';
    if (v.shape === 'desktop-app')
      $('dt-lw-msg').textContent =
        $('dt-lw-msg').textContent ||
        'A desktop app has no live site to watch: its users update through the signed Update bar instead. Use this only if it also has a web site.';
  }
  // Wires the desktop app card: one press with a 2FA Auth Code adds the part, and lists what it wrote.
  function wireDesk() {
    if (!$('dt-dk-form')) return;
    $('dt-dk-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const msg = $('dt-dk-msg');
      $('dt-dk-go').disabled = true;
      msg.textContent = 'Adding the desktop app...';
      try {
        const wrote = await invoke('mission_desktop_add', { code: $('dt-dk-code').value.trim() });
        msg.textContent =
          'Added ' +
          wrote.length +
          ' files. Next: open docs/DESKTOP.md in the Mission and follow Step 0 (npm install) and Step 1 (your own key). Ask your agent to commit them on a branch.';
        if (window.Bot)
          window.Bot.come(
            'cheer',
            'Your desktop app part is in. docs/DESKTOP.md walks you through your own signing key, step by step.',
            { kind: 'desktop' },
          );
        await loadWatch();
      } catch (e) {
        msg.textContent = String(e);
      }
      $('dt-dk-code').value = '';
      $('dt-dk-go').disabled = false;
    });
  }
  // Wires the live site watch: save the address, start and stop a watch, redraw on each check.
  function wireWatch() {
    if (!$('dt-lw-form')) return;
    const msg = $('dt-lw-msg');
    $('dt-lw-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        const u = await invoke('mission_site_set', { url: $('dt-lw-url').value });
        msg.textContent = u
          ? 'Saved. Deploys are watched from now on.'
          : 'Cleared: no live site watch for this Mission.';
        await loadWatch();
      } catch (e) {
        msg.textContent = String(e);
      }
    });
    $('dt-lw-go').addEventListener('click', async () => {
      try {
        await invoke('watch_start');
        msg.textContent = 'Watching for 15 minutes. You can leave this screen.';
        await loadWatch();
      } catch (e) {
        msg.textContent = String(e);
      }
    });
    $('dt-lw-open').addEventListener('click', async () => {
      try {
        await invoke('watch_site_open');
      } catch (e) {
        msg.textContent = String(e);
      }
    });
    $('dt-lw-stop').addEventListener('click', async () => {
      try {
        await invoke('watch_stop');
        msg.textContent = 'Stopping after the current check.';
      } catch (e) {
        msg.textContent = String(e);
      }
    });
    const ev = window.__TAURI__ && window.__TAURI__.event;
    if (ev)
      ev.listen('watch-changed', () => {
        if (!document.querySelector('[data-view="data"]').hidden) loadWatch();
      });
  }

  // Draws the newest clean up: what went, what it freed and the stale branches it only lists.
  function drawClean(r) {
    const ul = $('dt-cl-list');
    ul.replaceChildren();
    if (!r) {
      $('dt-cl-n').textContent = 'not run yet this session';
      return;
    }
    $('dt-cl-n').textContent = 'last ' + new Date(r.at * 1000).toLocaleString();
    const mb = Math.round(r.bytes_freed / 1048576);
    const rows = [
      r.temp_removed + ' left-behind temp folders removed',
      r.branches_removed.length +
        ' merged branches removed' +
        (r.branches_removed.length ? ': ' + r.branches_removed.slice(0, 6).join(', ') : ''),
      r.targets_cleared.length +
        ' Rust build folders cleared' +
        (r.targets_cleared.length ? ': ' + r.targets_cleared.join(', ') : ''),
      mb + ' MB freed',
    ]
      .concat(r.stale.map(([b, d]) => 'Not merged, untouched ' + d + ' days (kept): ' + b))
      .concat(r.notes);
    rows.forEach((t) => {
      const li = document.createElement('li');
      li.textContent = t;
      ul.append(li);
    });
  }
  // Hooks up the filter, the pager and Back it up now.
  function wire() {
    wireSafety();
    wireWatch();
    wireDesk();
    ['dt-kind', 'dt-result', 'dt-place'].forEach((id) =>
      $(id).addEventListener('change', () => {
        page = 0;
        load();
      }),
    );
    $('dt-text').addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        page = 0;
        load();
      }, 300);
    });
    $('dt-q').addEventListener('submit', (e) => e.preventDefault());
    $('dt-prev').addEventListener('click', () => {
      if (page > 0) {
        page -= 1;
        load();
      }
    });
    $('dt-next').addEventListener('click', () => {
      if (page < pages - 1) {
        page += 1;
        load();
      }
    });
    $('dt-bk-make').addEventListener('click', async () => {
      const b = $('dt-bk-make');
      b.disabled = true;
      $('dt-bk-msg').textContent = 'Backing up the mission folder.';
      try {
        const e = await invoke('backup_make');
        $('dt-bk-msg').textContent =
          'Backed up ' + e.files + ' files. Press Test restore to prove it comes back whole.';
        await load();
        if (window.Bot)
          window.Bot.come('cheer', 'Backed up and sealed: ' + e.files + ' files. A test restore proves it.', {
            kind: 'backup',
            always: true,
          });
      } catch (e) {
        $('dt-bk-msg').textContent = String(e);
      } finally {
        b.disabled = false;
      }
    });
    $('dt-cl-run').addEventListener('click', async () => {
      const b = $('dt-cl-run');
      b.disabled = true;
      $('dt-cl-msg').textContent = 'Cleaning up.';
      try {
        drawClean(await invoke('cleanup_run'));
        $('dt-cl-msg').textContent = 'Done.';
      } catch (e) {
        $('dt-cl-msg').textContent = String(e);
      } finally {
        b.disabled = false;
      }
    });
    invoke('cleanup_view')
      .then(drawClean)
      .catch(() => {});
    $('dt-rb').addEventListener('submit', async (e) => {
      e.preventDefault();
      const sha = $('dt-rb-pick').value;
      const code = $('dt-rb-code').value.trim();
      if (!sha) return;
      const b = $('dt-rb-go');
      b.disabled = true;
      $('dt-rb-out').hidden = true;
      $('dt-rb-msg').textContent =
        'Backing up, undoing the change on its own branch, then running the full check. This can take a few minutes.';
      try {
        const r = await invoke('rollback_start', { sha, code });
        $('dt-rb-msg').textContent =
          (r.green ? 'Green: ' : 'The check is red: ') +
          r.reverted +
          ' is undone on ' +
          r.branch +
          '.' +
          (r.green
            ? ' Push it and open a pull request; the gate checks it before it merges.'
            : ' Look at what failed below before you push.');
        $('dt-rb-out').textContent = r.summary;
        $('dt-rb-out').hidden = !r.summary;
        $('dt-rb-code').value = '';
      } catch (err) {
        $('dt-rb-msg').textContent = String(err);
      } finally {
        b.disabled = false;
      }
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'data') {
        load();
        loadRollback();
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
