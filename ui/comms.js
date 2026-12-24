// CONTRACTS AND THE COMMUNICATION BOARD: the Missions tabs. Contracts are work an agent cannot finish without the
// operator, answered here with a 2FA Auth Code; the communication board is the kit Admin's Team board, read only, with
// summary bullets, who talks to whom, filters and pages. Every string is drawn with textContent, never as markup.
// Flow: tabs switch panels; the needs flags (nav, tabs, bays) come from needs_view every 30 seconds; Contracts calls
// contract_list, contract_add and contract_act; the board calls comms_view; Answer in the Admin calls admin_open; the
// Settings switch calls notify_set.
// Works with: src-tauri/src/comms.rs and lib.rs (the commands and the needs watcher), ui/missions.js (the hangar),
// ui/app-start.js (window.DS_PAGER, Home's What needs you), ui/index.html (the Missions view), ui/robot.js (his
// visits).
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
  let tab = 'hangar';
  let mission = '';
  let contracts = [];
  let board = null;
  let needs = null;
  const ctShow = new Set(['needs-you']);
  const ctPage = { page: 0, size: 10 };
  const cbPage = { page: 0, size: 20 };
  const LATE_MS = 12 * 3600000;
  const STATE_SAYS = { 'needs-you': 'Needs you', agreed: 'Agreed', done: 'Done', dropped: 'Dropped' };
  const when = (iso) => {
    const t = Date.parse(iso);
    return isNaN(t) ? '' : new Date(t).toLocaleString();
  };

  // Switches the Missions tabs and loads the one opened.
  function setTab(t, focus) {
    tab = t;
    document.querySelectorAll('.mi-tabs [role="tab"]').forEach((b) => {
      const on = b.dataset.tab === t;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    $('mi-p-hangar').hidden = t !== 'hangar';
    $('mi-p-contracts').hidden = t !== 'contracts';
    $('mi-p-comms').hidden = t !== 'comms';
    $('mi-p-carriers').hidden = t !== 'carriers';
    if ($('mi-p-crew')) $('mi-p-crew').hidden = t !== 'crew';
    if (t === 'carriers') document.dispatchEvent(new CustomEvent('carriers-open'));
    if (t === 'crew') document.dispatchEvent(new CustomEvent('crew-open'));
    if (t === 'contracts') loadContracts();
    else if (t === 'comms') loadBoard();
  }

  // The mission on board, from the toolbar picker that missions.js fills.
  function current() {
    const p = $('mission-pick');
    return p ? p.value : '';
  }

  // Reads the needs counts and lights the flags: the Missions nav item, the two tabs and the window title.
  async function flags() {
    try {
      needs = await invoke('needs_view');
    } catch {
      return;
    }
    const id = current();
    const [c, b] = needs.by_mission[id] || [0, 0];
    const put = (node, n) => {
      if (!node) return;
      node.hidden = !n;
      node.textContent = String(n);
    };
    put($('mi-n-contracts'), c + b);
    put($('mi-n-comms'), b);
    let nb = document.querySelector('.nav__b[data-go="missions"] .badge');
    if (!nb) {
      const host = document.querySelector('.nav__b[data-go="missions"] .nav__ico');
      if (host) {
        nb = el('span', 'badge');
        nb.hidden = true;
        host.style.position = 'relative';
        host.append(nb);
      }
    }
    put(nb, needs.total);
    if (nb) nb.title = needs.total ? needs.total + ' waiting on you across your missions' : '';
    document.title = (needs.total ? '(' + needs.total + ') ' : '') + document.title.replace(/^\(\d+\) /, '');
  }

  // Read the PC board again without destroying drafts or moving keyboard focus.
  let sequence = 0;
  // Ignore late reports after a Mission switch.
  async function refreshReports() {
    const id = mission;
    const ticket = ++sequence;
    if (!id || tab !== 'contracts') return;
    let snapshot;
    try {
      snapshot = await invoke('comms_view', { id });
    } catch {
      snapshot = null;
    }
    if (ticket !== sequence || id !== current() || tab !== 'contracts') return;
    board = snapshot;
    drawAsks();
    document.querySelectorAll('.ct-reports').forEach(renderReports);
  }

  // The board owns replies. No second writable copy of the contract or the progress log.
  function renderReports(box) {
    const rows = (board?.items || []).filter(
      (i) => i.from === 'You' && i.title.startsWith('Contract ' + box.dataset.id + ' · '),
    );
    const content = rows.map((row) => [row.title, row.to, row.status, row.history]);
    const signature = JSON.stringify(content);
    if (box.dataset.version === signature) return;
    box.dataset.version = signature;
    box.replaceChildren(
      ...rows.map((row) => {
        const report = el('div', 'ct__hist');
        report.append(el('strong', '', row.title.split(' · ')[1] + ' · ' + row.to + ' · ' + row.status));
        for (const line of row.history || []) report.append(el('p', 'hint', line.who + ' · ' + line.what));
        return report;
      }),
    );
  }

  // Show the effective worker before authorizing a single agreed revision.
  function handoff(c) {
    const id = mission;
    const section = el('div');
    const reports = el('div', 'ct-reports');
    reports.dataset.id = c.id;
    reports.setAttribute('aria-live', 'polite');
    section.append(reports);
    renderReports(reports);
    if (c.status !== 'agreed') return section;
    const open = el('button', 'ghost ct-send-open', 'Send to crew');
    open.type = 'button';
    const panel = el('div', 'form ct__act');
    const msg = el('p', 'hint');
    msg.setAttribute('role', 'status');
    section.append(open, panel, msg);
    panel.hidden = true;
    open.onclick = async () => {
      if (!panel.hidden) {
        panel.hidden = true;
        panel.replaceChildren();
        open.textContent = 'Send to crew';
        return;
      }
      open.disabled = true;
      msg.textContent = 'Checking the assigned crew…';
      try {
        const crew = await invoke('crew_view', { id });
        if (id !== current()) return;
        const roles = crew.roles.filter((r) => r.agent && !r.blocked);
        if (!roles.length) throw new Error('Choose a worker on the Crew tab first.');
        const select = el('select', 'ct-worker');
        const roleLabel = el('label', '', 'Role and AI');
        roleLabel.append(select);
        select.add(new Option('Choose a role', ''));
        for (const r of roles) {
          const worker = crew.agents.find((a) => a.id === r.agent);
          select.add(new Option(r.title + ' · ' + (worker?.title || r.agent) + (r.auto ? ' (auto)' : ''), r.id));
        }
        const code = el('input', 'ct-send-code');
        code.inputMode = 'numeric';
        code.maxLength = 6;
        code.autocomplete = 'one-time-code';
        const label = el('label', '', '2FA Auth Code');
        label.append(code);
        const send = el('button', 'go ct-send-now', 'Send assignment');
        send.type = 'button';
        const note = el(
          'p',
          'hint',
          'Share these requirements and checks with the selected AI. Keep secrets out of contracts. Your decision history stays private. You still approve completion.',
        );
        const order = el('fieldset');
        const enable = el('input');
        enable.type = 'checkbox';
        const allow = el('label', '', 'Allow Captain to assign helpers');
        allow.prepend(enable);
        const options = el('div');
        const helpers = roles
          .filter((r) => r.id !== 'captain' && !r.auto)
          .map((r) => {
            const check = el('input');
            check.type = 'checkbox';
            const name = el('label', '', r.title + ' · ' + r.agent);
            name.prepend(check);
            options.append(name);
            return { r, check };
          });
        order.append(
          el('legend', '', 'Optional order'),
          allow,
          el(
            'p',
            'hint',
            'Only selected pinned roles can receive this version. No automatic execution or release. Resend without helpers to withdraw this order. Existing deliveries remain.',
          ),
          options,
        );
        if (!helpers.length) {
          enable.disabled = true;
          options.append(el('p', 'hint', 'Pin a helper on Crew first.'));
        }
        options.hidden = helpers.length > 0;
        order.hidden = true;
        enable.onchange = () => {
          options.hidden = !enable.checked;
        };
        select.onchange = () => {
          order.hidden = select.value !== 'captain';
          enable.checked = false;
          options.hidden = helpers.length > 0;
        };
        panel.replaceChildren(note, roleLabel, order, label, send);
        panel.hidden = false;
        open.textContent = 'Cancel assignment';
        msg.textContent = '';
        select.focus();
        send.onclick = async () => {
          const pick = roles.find((r) => r.id === select.value);
          if (!pick || id !== current()) {
            msg.textContent = 'Check the Mission and select a role.';
            return;
          }
          const grants = Object.fromEntries(
            helpers
              .filter((h) => h.check.checked && enable.checked && pick.id === 'captain')
              .map((h) => [h.r.id, h.r.agent]),
          );
          if (enable.checked && !Object.keys(grants).length) {
            msg.textContent = 'Choose at least one helper or turn off this order.';
            return;
          }
          send.disabled = open.disabled = true;
          msg.textContent = 'Opening the local Team board and confirming delivery. This can take a minute.';
          try {
            const pending = invoke('contract_send', {
              request: { id, contract: c, role: pick.id, agent: pick.agent, helpers: grants },
              code: code.value,
            });
            code.value = '';
            const receipt = await pending;
            panel.hidden = true;
            panel.replaceChildren();
            open.textContent = 'Send to crew';
            msg.textContent =
              'Queued ' +
              receipt +
              '. Ask your connected AI to check_messages and reply_message, or use Run with the crew on the Team board.';
            await refreshReports();
          } catch (e) {
            msg.textContent = String(e);
          } finally {
            send.disabled = open.disabled = false;
            code.value = '';
          }
        };
      } catch (e) {
        msg.textContent = String(e);
      } finally {
        open.disabled = false;
      }
    };
    return section;
  }

  // Loads the contracts of the mission on board and draws them.
  async function loadContracts() {
    mission = current();
    $('ct-msg').textContent = '';
    $('ct-mission').textContent = ($('mission-pick').selectedOptions[0] || {}).textContent || 'this mission';
    if (!mission) {
      contracts = [];
      drawContracts();
      $('ct-msg').textContent = 'Board a mission in the Hangar first.';
      return;
    }
    try {
      const id = mission;
      const list = await invoke('contract_list', { id });
      if (id !== current() || id !== mission) return;
      contracts = list;
    } catch (e) {
      contracts = [];
      $('ct-msg').textContent = String(e);
    }
    board = null;
    drawContracts();
    await refreshReports();
  }

  // Draws the contract list for the chosen states, newest first, one page at a time.
  function drawContracts() {
    document.querySelectorAll('[data-ct]').forEach((b) => {
      const n = contracts.filter((c) => c.status === b.dataset.ct).length;
      b.setAttribute('aria-pressed', String(ctShow.has(b.dataset.ct)));
      b.replaceChildren(document.createTextNode(STATE_SAYS[b.dataset.ct]), el('span', '', String(n)));
    });
    const open = contracts.filter((c) => c.status === 'needs-you').length;
    $('ct-n').textContent =
      open === 1 ? 'One decision needs you' : open ? open + ' decisions need you' : 'No decisions waiting';
    $('ct-summary').textContent = open
      ? 'Review the request and the checks your crew will run once you decide.'
      : 'A contract records a decision the crew needs from you and how it will check the result.';
    const list = contracts
      .filter((c) => ctShow.has(c.status))
      .slice()
      .reverse();
    const [a, z] = window.DS_PAGER
      ? window.DS_PAGER($('ct-pager'), list.length, ctPage, drawContracts, 'contracts')
      : [0, list.length];
    const ol = $('ct-list');
    if (!list.length) {
      ol.replaceChildren(
        el(
          'li',
          'hint',
          contracts.length
            ? 'None in the states picked.'
            : 'No contracts yet. Write one when work needs your choice, key or approval.',
        ),
      );
      return;
    }
    ol.replaceChildren(
      ...list.slice(a, z).map((c) => {
        const li = el('li', 'ct');
        li.dataset.state = c.status;
        // Past ActionHub's 12 hour answer wait, a waiting contract turns red (SOTC WAITING ON YOU, RHE W-14).
        if (c.status === 'needs-you' && Date.now() - Date.parse(c.at) > LATE_MS) li.dataset.late = 'true';
        const head = el('div', 'ct__head');
        head.append(
          el('span', 'pill', li.dataset.late ? 'Waiting over 12 h' : STATE_SAYS[c.status] || c.status),
          el('strong', '', c.title),
          el('span', 'hint', when(c.at)),
        );
        const dl = el('dl', 'ct__facts');
        [
          ['You give', c.need],
          ['Scope', c.scope],
          ['Done means', c.done],
          ['Checks', c.checks],
          ['Waits on', c.waits_on],
        ].forEach(([k, v]) => {
          if (v) dl.append(el('dt', '', k), el('dd', '', v));
        });
        const hist = el('details', 'ct__hist');
        hist.append(el('summary', '', 'History (' + c.history.length + ')'));
        const hl = el('ol');
        c.history.forEach((h) =>
          hl.append(el('li', '', when(h.at) + ': ' + h.what + (h.words ? ', "' + h.words + '"' : ''))),
        );
        hist.append(hl);
        li.append(head, dl, handoff(c), actForm(c), hist);
        return li;
      }),
    );
  }

  // The answer row for one contract: the moves its state allows, words, and the 2FA Auth Code.
  function actForm(c) {
    const moves =
      {
        'needs-you': [
          ['agreed', 'Agree'],
          ['admin-review', 'Send to my web Admin for 2FA review'],
          ['dropped', 'Drop'],
        ],
        agreed: [
          ['prepare-remote', 'Prepare remote work'],
          ['done', 'Mark done'],
          ['needs-you', 'Reopen'],
        ],
        done: [['needs-you', 'Reopen']],
        dropped: [['needs-you', 'Reopen']],
      }[c.status] || [];
    const f = el('form', 'form ct__act');
    const words = el('input');
    words.maxLength = 600;
    words.placeholder =
      c.status === 'needs-you'
        ? 'Your answer: the choice, where the key went, what you approved'
        : 'Words for the record (optional)';
    const wl = el('label', 'ct__words', 'Your words');
    wl.append(words);
    const code = el('input');
    code.inputMode = 'numeric';
    code.autocomplete = 'one-time-code';
    code.maxLength = 6;
    code.placeholder = '123456';
    const cl = el('label', '', '2FA Auth Code');
    cl.append(code);
    const offer = el('input');
    offer.type = 'checkbox';
    const order = el(
      'label',
      '',
      'Offer one precheck in Admin. Only for trusted, committed code. Runs the project tests once with the local reporting key if you approve that option on your phone.',
    );
    order.prepend(offer);
    if (c.status === 'needs-you')
      f.append(
        order,
        el(
          'p',
          'hint',
          'Away later? Send this open contract to your paired Admin with your PC code. Your requirements and checks are shared for 24 hours. Keep secrets out. Your private notes stay here. Review in Admin Home under Waiting for you. Keep the PC online and unlocked to sync.',
        ),
      );
    if (c.status === 'agreed')
      f.append(
        el(
          'p',
          'hint',
          'Prepare remote work for one trusted, committed revision with PC 2FA. Confirm Set up in Admin → Devices before locking DreamSuite. Leave the app running. Within 24 hours, authorize one local precheck there or turn it off. The app stays locked. No push, deployment or vault key is included. Restart cancels local access.',
        ),
      );
    f.append(wl, cl);
    moves.forEach(([to, label], i) => {
      const b = el('button', i ? 'ghost' : '', label);
      b.type = 'button';
      b.addEventListener('click', async () => {
        $('ct-msg').textContent = 'Saving.';
        try {
          contracts = await invoke('contract_act', {
            id: mission,
            contract: c.id,
            to: to === 'admin-review' && offer.checked ? 'admin-check' : to,
            words: ['prepare-remote', 'admin-review'].includes(to) ? JSON.stringify(c) : words.value,
            code: code.value,
          });
          if (to === 'agreed') ctShow.add('agreed');
          $('ct-msg').textContent =
            to === 'prepare-remote'
              ? 'Waiting for signed sync. Check this PC in Admin → Devices before you lock it.'
              : to === 'admin-review'
                ? 'Queued. Confirm it appears in Admin before leaving.'
                : to === 'agreed'
                  ? 'Agreed. Choose Send to crew to assign the work.'
                  : label + ': saved.';
          drawContracts();
          flags();
          bot(
            to === 'done' ? 'cheer' : 'thumb',
            to === 'done' ? 'Contract done. I added it to its history.' : label + ": saved in the contract's history.",
          );
        } catch (e) {
          code.value = '';
          $('ct-msg').textContent = String(e);
        }
      });
      f.append(b);
    });
    f.addEventListener('submit', (e) => e.preventDefault());
    return f;
  }

  // Lists Team board items that wait on the operator, with the Admin as the place to answer.
  function drawAsks() {
    const items = board && board.items ? board.items.filter((i) => i.waiting_owner) : [];
    $('ct-agents-none').hidden = items.length > 0;
    $('ct-asks').replaceChildren(
      ...items.slice(0, 20).map((i) => {
        const li = el('li', 'ct-ask');
        li.dataset.tier = String(i.tier);
        li.append(
          el('span', 'pill', i.kind),
          el('strong', '', i.title),
          el('span', 'hint', i.from + ' to ' + i.to + ', ' + when(i.updated)),
        );
        const b = el('button', 'ghost', 'Answer in the Admin');
        b.type = 'button';
        b.addEventListener('click', openAdmin);
        li.append(b);
        return li;
      }),
    );
  }

  // Opens the kit Admin, where Team board answers are made behind its own sign-in and code.
  async function openAdmin() {
    try {
      await invoke('admin_open');
    } catch (e) {
      const m = tab === 'comms' ? $('cb-n') : $('ct-msg');
      m.textContent = String(e);
    }
  }

  // The helper robot sums up a tab at most once in 10 minutes, and cheers a saved step.
  const botAt = {};
  // Sends the robot in with one line, holding back a summary seen in the last ten minutes.
  function bot(pose, text, kind) {
    if (!window.Bot || !text) return;
    if (kind) {
      if (botAt[kind] && Date.now() - botAt[kind] < 600000) return;
      botAt[kind] = Date.now();
    }
    window.Bot.come(pose, text, { kind: kind || 'comms-step', always: true, from: 'wave' });
  }

  // Loads the mission's Team board and draws the bullets, pairs and items.
  async function loadBoard() {
    mission = current();
    if (!mission) {
      board = null;
      drawBoard();
      return;
    }
    try {
      board = await invoke('comms_view', { id: mission });
    } catch (e) {
      board = null;
      $('cb-n').textContent = String(e);
    }
    drawBoard();
    if (board && board.found && board.bullets.length && !$('mi-p-comms').hidden)
      bot('scan', 'Board check: ' + board.bullets[0], 'sum-comms');
  }

  // Draws the communication board: bullets, who talks to whom, and the filtered, paged items with their history.
  function drawBoard() {
    const found = !!(board && board.found);
    $('cb-none').hidden = found;
    $('cb-pairs-wrap').hidden = !found || !board.pairs.length;
    $('cb-bullets').replaceChildren(...(found ? board.bullets : []).map((b) => el('li', '', b)));
    if (!found) {
      $('cb-list').replaceChildren();
      $('cb-pager').replaceChildren();
      $('cb-n').textContent = '';
      return;
    }
    $('cb-pairs').replaceChildren(
      ...board.pairs.slice(0, 12).map(([f, t, n, o]) => {
        const tr = el('tr');
        tr.append(el('td', '', f), el('td', '', t), el('td', '', String(n)), el('td', '', String(o)));
        return tr;
      }),
    );
    const who = $('cb-who');
    const keep = who.value;
    const people = ['You'].concat(board.agents, board.items.some((i) => i.from === 'The line') ? ['The line'] : []);
    who.replaceChildren(
      el('option', '', 'Anyone'),
      ...people.map((p) => {
        const o = el('option', '', p);
        o.value = p;
        return o;
      }),
    );
    who.firstChild.value = '';
    who.value = people.includes(keep) ? keep : '';
    const q = $('cb-q').value.trim().toLowerCase();
    const st = $('cb-status').value;
    const kind = $('cb-kind').value;
    const mine = $('cb-mine').getAttribute('aria-pressed') === 'true';
    const list = board.items.filter(
      (i) =>
        (st === 'open' ? i.status !== 'resolved' : !st || i.status === st) &&
        (!who.value || i.from === who.value || i.to === who.value) &&
        (!kind || i.kind === kind) &&
        (!mine || i.waiting_owner) &&
        (!q || (i.title + ' ' + i.body + ' ' + i.from + ' ' + i.to).toLowerCase().includes(q)),
    );
    $('cb-n').textContent = list.length + ' of ' + board.items.length;
    const [a, z] = window.DS_PAGER
      ? window.DS_PAGER($('cb-pager'), list.length, cbPage, drawBoard, 'items')
      : [0, list.length];
    $('cb-list').replaceChildren(
      ...list.slice(a, z).map((i) => {
        const li = el('li', 'cb');
        li.dataset.tier = String(i.tier);
        li.dataset.state = i.status;
        const head = el('div', 'ct__head');
        head.append(el('span', 'pill', 'Tier ' + i.tier), el('span', 'pill', i.kind), el('strong', '', i.title));
        if (i.waiting_owner) head.append(el('span', 'pill cb__you', 'Waiting on you'));
        const meta = el(
          'p',
          'hint',
          i.from + ' to ' + i.to + ' · ' + i.status + ' · posted ' + when(i.at) + ' · last moved ' + when(i.updated),
        );
        li.append(head, meta);
        if (i.body) li.append(el('p', 'cb__body', i.body));
        if (i.evidence.length) {
          const ev = el('ul', 'cb__ev');
          i.evidence.forEach((e) => ev.append(el('li', '', e)));
          li.append(ev);
        }
        if (i.history.length) {
          const d = el('details', 'ct__hist');
          d.append(el('summary', '', 'Conversation (' + i.history.length + ')'));
          const ol = el('ol');
          i.history.forEach((h) => ol.append(el('li', '', when(h.at) + ', ' + h.who + ': ' + h.what)));
          d.append(ol);
          li.append(d);
        }
        return li;
      }),
    );
  }

  // Saves a new contract from the form.
  async function addContract(e) {
    e.preventDefault();
    $('ct-msg').textContent = 'Saving.';
    const draft = {
      title: $('ct-title').value,
      need: $('ct-need').value,
      scope: $('ct-scope').value,
      done: $('ct-done').value,
      checks: $('ct-checks').value,
      waits_on: $('ct-waits').value,
    };
    try {
      contracts = await invoke('contract_add', { id: mission, draft, code: $('ct-code').value });
      $('ct-new').reset();
      $('ct-new-open').hidden = false;
      $('ct-new').hidden = true;
      $('ct-msg').textContent = 'Contract saved. It waits for your answer under Needs you.';
      ctShow.add('needs-you');
      drawContracts();
      flags();
      bot('thumb', 'Contract written. It waits for your answer under Needs you.');
    } catch (err) {
      $('ct-code').value = '';
      $('ct-msg').textContent = String(err);
    }
  }

  // Hooks up the tabs, filters and forms once the page has loaded, and starts the 30 second flag refresh.
  function wire() {
    document.querySelectorAll('.ct-train').forEach((b) =>
      b.addEventListener('click', () => {
        if (window.SamStage && window.SamStage.train) window.SamStage.train(b.dataset.train);
      }),
    );
    if (!$('mi-p-contracts')) return;
    window.__TAURI__?.event?.listen?.('contract-reviewed', ({ payload }) => {
      if (payload === mission) loadContracts();
    });
    window.__TAURI__?.event?.listen?.('team-changed', refreshReports);
    setInterval(() => {
      if (!document.hidden && !$('mi-p-contracts').hidden && $('mi-p-contracts').getClientRects().length)
        refreshReports();
    }, 15000);
    const tabs = [...document.querySelectorAll('.mi-tabs [role="tab"]')];
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => setTab(b.dataset.tab));
      b.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (d) {
          e.preventDefault();
          setTab(tabs[(i + d + tabs.length) % tabs.length].dataset.tab, true);
        }
      });
    });
    document.querySelectorAll('[data-ct]').forEach((b) =>
      b.addEventListener('click', () => {
        if (ctShow.has(b.dataset.ct)) ctShow.delete(b.dataset.ct);
        else ctShow.add(b.dataset.ct);
        ctPage.page = 0;
        drawContracts();
      }),
    );
    // Draft only. The existing contract workflow handles approval, permissions and assignment.
    $('ct-orbit')?.addEventListener('click', async () => {
      $('ct-code').value = '';
      const studio = await invoke('a3d_status').catch(() => null);
      if ($('ct-new').hidden) return;
      const art =
        studio?.chosen && studio.version
          ? ' Use Amazing3D for a read-only audit of approved models, rig, textures, PC and Phone budgets. Record missing tools. Request a separate art order for edits.'
          : '';
      const fields = {
        title: 'Orbit Lab interaction review',
        need: 'Which Mission action should work in VR? Captain, confirm the task and record the existing non-VR baseline before editing.',
        scope:
          'Read vr-lab/RULES.md. Adapt one action in vr-lab only. Builder handles input and session lifecycle. Art director checks scale, seams and reach. No uploads or new dependencies.' +
          art,
        done: 'Keyboard, touch, controller and pinch reach the same outcome. Accessibility checks non-colour cues and focus. Security reviews permissions. A person confirms comfort on each real device.',
        checks:
          'Run node vr-lab/layout.js and node harness/vr/run.mjs --config vr-lab/checks.json. QA records per-device results, skips, fixes, retests and outstanding hardware work. Never publish from this contract.',
        waits: 'Confirm scope and kit installation. Preserve current work and existing VR settings.',
      };
      for (const [name, value] of Object.entries(fields)) {
        const input = $('ct-' + name);
        if (!input.value.trim()) input.value = value;
      }
      $('ct-code').value = '';
      $('ct-need').focus();
    });
    $('ct-new-open').addEventListener('click', () => {
      $('ct-new').hidden = false;
      $('ct-new-open').hidden = true;
      $('ct-n').textContent = 'New contract';
      $('ct-summary').textContent = 'Describe one decision so your crew knows when it can proceed.';
      $('ct-title').focus();
    });
    $('ct-new-cancel').addEventListener('click', () => {
      $('ct-new').hidden = true;
      $('ct-code').value = '';
      $('ct-new-open').hidden = false;
      drawContracts();
      $('ct-new-open').focus();
    });
    $('ct-new').addEventListener('submit', addContract);
    $('cb-admin').addEventListener('click', openAdmin);
    ['cb-q', 'cb-status', 'cb-who', 'cb-kind'].forEach((id) =>
      $(id).addEventListener(id === 'cb-q' ? 'input' : 'change', () => {
        cbPage.page = 0;
        drawBoard();
      }),
    );
    $('cb-mine').addEventListener('click', () => {
      const b = $('cb-mine');
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      cbPage.page = 0;
      drawBoard();
    });
    document.addEventListener('mi-tab', (e) => setTab(e.detail));
    document.addEventListener('missions-changed', () => {
      if (tab !== 'hangar') setTab(tab);
      flags();
    });
    $('mission-pick').addEventListener('change', () =>
      setTimeout(() => {
        if (tab !== 'hangar') setTab(tab);
        flags();
      }, 300),
    );
    const nt = $('nt-on');
    if (nt)
      nt.addEventListener('change', async () => {
        try {
          await invoke('notify_set', { on: nt.checked });
          $('nt-msg').textContent = nt.checked ? 'On.' : 'Off. The flags in the app still light.';
        } catch (e) {
          $('nt-msg').textContent = String(e);
          nt.checked = !nt.checked;
        }
      });
    flags().then(() => {
      if (nt && needs) nt.checked = !!needs.notify;
    });
    setInterval(() => {
      flags();
      if (tab === 'comms' && !$('mi-p-comms').hidden && document.visibilityState === 'visible') loadBoard();
    }, 30000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
