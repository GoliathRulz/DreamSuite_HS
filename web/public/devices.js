// devices.js - runs the Devices page (devices.html): lists every linked device with its light, Mission and jobs,
// makes a pairing code with a fresh 2FA Auth Code, asks a device for a job from the fixed list, approves a waiting job
// with THAT device's 2FA Auth Code, cancels, renames and unlinks. Everything is built as DOM text, never markup, and
// the list refreshes every 5 seconds unless the person is typing, keeping open panels and typed values.
// Each card shows the device's DreamSuite version against this Admin's (same, behind, ahead, too old). The robot
// drops in when a device comes on, goes off, links, or finishes a job, and explains Add a device the first time
// there is none (Bot.guide, once).
// Flow: load -> Suite.who (shell.js) -> (devices_own) web_devices every 5 s; the forms and buttons call the matching
// web_* command; Walk me through -> WebSam.walk('devices').
// Works with: web/public/devices.html, shell.js, websam.js, ui/robot.js, web/server/lib/link.mjs.
(function () {
  const $ = (id) => document.getElementById(id);
  const invoke = window.__TAURI__.core.invoke;
  let actions = [];
  let pairUntil = 0;
  const STATE = {
    waiting: 'Waiting for your approval',
    approved: 'Approved, on its way',
    sent: 'Running on the device',
    done: 'Done',
    failed: 'Failed',
    cancelled: 'Cancelled',
    expired: 'Ran out (24 hours)',
  };
  // Shows one sentence as the error, or hides it.
  const err = (t) => {
    $('err').textContent = t || '';
    $('err').hidden = !t;
  };
  // Makes an element with optional class and text.
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  // A short "how long ago" for a time.
  function ago(t) {
    if (!t) return 'never';
    const s = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 1000));
    return s < 60 ? s + ' s ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : new Date(t).toLocaleString();
  }
  // A 6-digit code box with a label.
  function codeBox(label) {
    const l = el('label', null, label);
    const i = el('input');
    i.inputMode = 'numeric';
    i.autocomplete = 'one-time-code';
    i.maxLength = 6;
    i.placeholder = '123456';
    i.required = true;
    l.append(i);
    return { l, i };
  }
  // Runs a command that answers with the device list and redraws it, or shows its sentence.
  let version = 0,
    pending = 0,
    polling = false;
  // Apply only the latest relevant response to this view.
  async function act(cmd, args) {
    const current = ++version;
    pending++;
    err('');
    try {
      const v = await invoke(cmd, args);
      if (version === current) draw(v);
    } catch (x) {
      err(String(x));
    } finally {
      pending--;
    }
  }
  // One job row: its title, state and result; a waiting one gets the approve box and Cancel.
  function jobRow(d, j) {
    const li = el('li', 'job job--' + j.state);
    li.append(el('b', null, j.title), el('span', 'state', ' ' + (STATE[j.state] || j.state)));
    if (j.result) li.append(el('pre', 'result', j.result));
    if (j.state === 'waiting') {
      const f = el('form', 'inline');
      const c = codeBox('2FA Auth Code for ' + d.name);
      c.i.dataset.key = 'ap-' + j.id;
      const go = el('button', null, 'Approve');
      go.type = 'submit';
      const no = el('button', 'ghost', 'Cancel');
      no.type = 'button';
      no.addEventListener('click', () => act('web_job_cancel', { job: j.id }));
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const code = c.i.value.trim();
        c.i.value = '';
        act('web_job_approve', { job: j.id, code });
      });
      f.append(c.l, go, no);
      li.append(f);
      if (!d.online)
        li.append(
          el('p', 'hint', d.name + ' is off. Approve once it shows a green light: the code is checked by that device.'),
        );
    }
    return li;
  }
  // Distinguish a prepared PC from a specific time-limited order.
  function remote(d) {
    const r = d.remote || { state: 'off' };
    const box = el('section', 'card');
    const prepared = ['ready', 'approved'].includes(r.state);
    const labels = {
      off: 'Off',
      ready: 'Set up · No work authorized',
      approved: 'Authorized · Waiting for pickup',
      claimed: 'Claimed · Awaiting result',
      passed: 'Completed · Passed',
      failed: 'Completed · Failed',
      stale: 'Changed · Prepare again',
      expired: 'Expired',
    };
    box.append(el('h4', null, 'Remote work · ' + labels[r.state]));
    if (r.id) {
      if (r.mission) box.append(el('p', null, r.mission + ' / ' + r.title + ' · ' + r.head.slice(0, 12)));
      box.append(
        el(
          'p',
          'hint',
          r.seen
            ? 'Last contact ' +
                new Date(r.seen).toLocaleString() +
                (!r.fresh && (prepared || r.state === 'claimed') ? ' · Current state unknown' : '')
            : 'Waiting for first contact',
        ),
      );
    }
    if (!prepared) {
      box.append(
        el(
          'p',
          'hint',
          r.state === 'claimed'
            ? 'This job has already been picked up. No second start is permitted.'
            : 'On the PC, open an agreed contract and select Prepare remote work.',
        ),
      );
      return box;
    }
    box.append(
      el(
        'p',
        null,
        'One local precheck only. No vault access, push or deployment. ' +
          (r.state === 'ready' ? 'Approval lasts up to 15 minutes. ' : '') +
          'Expires by ' +
          new Date(r.expires).toLocaleString(),
      ),
    );
    const { l, i } = codeBox('Fresh Admin code for ' + d.name);
    i.type = 'password';
    box.append(l);
    for (const action of r.state === 'ready' && r.fresh ? ['authorize', 'off'] : ['off']) {
      const b = el(
        'button',
        action === 'off' ? 'ghost' : '',
        action === 'off' ? 'Turn off remote authorization' : 'Authorize work',
      );
      b.type = 'button';
      b.onclick = () => {
        if (!/^\d{6}$/.test(i.value)) {
          i.focus();
          err('Enter a fresh six-digit code.');
          return;
        }
        const code = i.value;
        i.value = '';
        act('web_remote_work', { action, id: r.id, device: d.id, head: r.head, revision: r.revision, code });
      };
      box.append(b);
    }
    return box;
  }
  // Keep the dated report visible across routine device redraws.
  let ticket = 0;
  // Compare the displayed device against its expected crew rules.
  async function lessons(d) {
    const request = ++ticket;
    const panel = $('lesson-report');
    panel.hidden = false;
    panel.textContent = 'Checking ' + d.name;
    panel.focus();
    try {
      const data = await invoke('web_lesson_receipt', { device: d.id });
      if (request !== ticket) return;
      const close = el('button', null, 'Close report');
      close.onclick = () => {
        panel.hidden = true;
        ticket++;
      };
      panel.replaceChildren(
        el('h3', null, d.name + ' · ' + data.state),
        close,
        el(
          'p',
          'hint',
          'Last sync ' +
            (data.seen ? new Date(data.seen).toLocaleString() : 'unknown') +
            '. Confirmed means the PC reported the current rule set. It does not prove a model used it. Up to four recent matching lessons guide each job.',
        ),
      );
      panel.append(el('p', null, data.lessons.length ? 'Expected crew lessons' : 'No crew lessons assigned'));
      for (const item of data.lessons)
        panel.append(el('p', null, item.role + ' · ' + item.rule + ' · revision ' + item.revision));
    } catch (e) {
      if (request === ticket) panel.textContent = String(e);
    }
  }
  // One device card: light, name, what it says it is doing, job asker, jobs, rename and unlink.
  function card(d) {
    const c = el('article', 'card dev');
    const h = el('h3');
    h.append(
      el('span', 'light ' + (d.online ? 'on' : 'off'), d.online ? 'On' : 'Off'),
      document.createTextNode(' ' + d.name),
    );
    c.append(h);
    if (d.inactivity) {
      const { paused, due } = d.inactivity;
      c.append(
        el(
          'p',
          'hint',
          (paused ? 'Paused. Renew with fresh Admin 2FA. ' : '') +
            (due
              ? (paused ? 'Archive' : 'Pause') +
                ' if still inactive on ' +
                new Date(due).toLocaleDateString() +
                '. Archived computers need a new pairing code.'
              : ''),
        ),
      );
      if (paused) {
        const f = el('form'),
          auth = codeBox('Admin 2FA code for ' + d.name);
        auth.i.type = 'password';
        auth.i.dataset.key = 'renew-' + d.id;
        f.append(auth.l, el('button', null, 'Renew device'));
        f.onsubmit = (e) => {
          e.preventDefault();
          const code = auth.i.value;
          f.reset();
          act('web_device_renew', { device: d.id, code });
        };
        c.append(f);
        return c;
      }
    }
    const reportButton = el('button', null, 'What changed? Check crew lessons');
    reportButton.onclick = () => lessons(d);
    c.append(reportButton, remote(d));
    const i = d.info || {};
    h.append(window.Suite.vtag(d.version, d.vstate));
    const bits = [
      i.mission ? 'Mission: ' + i.mission : 'No Mission open',
      i.os || '',
      i.vault ? 'vault open' : 'vault closed',
      i.locked ? 'screen locked' : '',
      i.busy || '',
      d.pq ? 'signs with Ed25519 and ML-DSA (post-quantum)' : 'signs with Ed25519 only: update it to 1.9 or later',
    ].filter(Boolean);
    c.append(el('p', 'hint', bits.join(', ')), el('p', 'hint', 'Last heard from ' + ago(d.seen)));
    const report = [
      d.online ? 'Current report' : 'Last known status, PC offline',
      'Admin ' + d.adminVersion,
      d.shared ? 'Reported kit / rules / graphics ' + d.shared : 'Component versions unavailable',
      d.baseline ? 'Required kit / rules / graphics ' + d.baseline : '',
      d.changed ? (d.confirmed ? 'Policy confirmed at last sync' : 'Waiting for PC to confirm policy') : '',
      d.policy
        ? d.aligned
          ? 'Versions match. Full checks required'
          : 'Push held for version mismatch'
        : 'Standard checks',
      d.pack ? (d.runnerShared ? 'Enterprise wide · assigned Mission members' : 'Local only · station owner') : '',
      d.pack ? (d.runnerManage ? 'Runner Pack control allowed' : 'Runner Pack control blocked') : '',
      d.digest ? 'Rules receipt ' + d.digest.slice(0, 12) : 'No rules receipt',
      'PC runner: ' + (d.runner || 'unknown') + (d.runnerAllowed ? ', remote start allowed' : ', remote start blocked'),
      d.away ? 'Away updates enabled' : 'Away updates unavailable',
      d.installed
        ? 'Approved version reported installed'
        : d.target
          ? 'Approved ' + d.target + ', waiting for installation report'
          : '',
    ];
    c.append(el('p', 'hint', report.filter(Boolean).join('. ')));
    const f = el('form', 'inline');
    const sel = el('select');
    sel.setAttribute('aria-label', 'Job for ' + d.name);
    sel.dataset.key = 'ask-' + d.id;
    for (const a of actions) {
      if (a.id.endsWith('_runner') && !d.runnerActions?.includes(a.id)) continue;
      if (d.pack && !a.id.endsWith('_runner')) continue;
      const o = el('option', null, a.title);
      o.value = a.id;
      if (a.id === 'push_branch' && d.policy && (!d.aligned || !d.confirmed)) o.disabled = true;
      sel.append(o);
    }
    const ask = el('button', null, 'Ask ' + d.name);
    ask.type = 'submit';
    if (!sel.options.length) {
      ask.disabled = true;
      sel.disabled = true;
      ask.textContent = 'No available actions';
    }
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      act('web_job_ask', { id: d.id, action: sel.value });
    });
    f.append(sel, ask);
    c.append(f);
    if (d.jobs.length) {
      const ul = el('ul', 'jobs');
      for (const j of d.jobs) ul.append(jobRow(d, j));
      c.append(ul);
    }
    const more = el('details');
    more.dataset.key = 'more-' + d.id;
    more.append(el('summary', null, 'Rename or unlink'));
    const rf = el('form', 'inline');
    const rl = el('label', null, 'New name');
    const ri = el('input');
    ri.maxLength = 40;
    ri.value = d.name;
    ri.dataset.key = 'rn-' + d.id;
    rl.append(ri);
    const rb = el('button', 'ghost', 'Rename');
    rb.type = 'submit';
    rf.addEventListener('submit', (e) => {
      e.preventDefault();
      act('web_device_rename', { id: d.id, name: ri.value });
    });
    rf.append(rl, rb);
    const uf = el('form', 'inline');
    const uc = codeBox('2FA Auth Code to unlink ' + d.name);
    uc.i.dataset.key = 'ul-' + d.id;
    const ub = el('button', 'danger', 'Unlink ' + d.name);
    ub.type = 'submit';
    uf.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = uc.i.value.trim();
      uc.i.value = '';
      act('web_device_unlink', { id: d.id, code });
    });
    uf.append(uc.l, ub);
    more.append(
      rf,
      el(
        'p',
        'hint',
        'Unlinking stops this device from reaching the Admin at once. Pair it again any time with a new code.',
      ),
      uf,
    );
    c.append(more);
    return c;
  }
  // What the robot last saw: each device's light and each job's state, so he speaks only about changes.
  let seen = null;
  // The robot drops in about what changed since the last look: a device on, off or new, a job done or failed.
  function notice(v) {
    const now = { on: {}, jobs: {} };
    for (const d of v.devices) {
      now.on[d.id] = d.online;
      for (const j of d.jobs) now.jobs[j.id] = [j.state, d.name, j.title];
    }
    if (seen && window.Bot) {
      for (const d of v.devices) {
        if (!(d.id in seen.on))
          window.Bot.come('cheer', d.name + ' is linked. Welcome aboard.', { kind: 'link-' + d.id, always: true });
        else if (d.online && !seen.on[d.id])
          window.Bot.come('wave', d.name + ' is on and dialing in.', { kind: 'on-' + d.id });
        else if (!d.online && seen.on[d.id])
          window.Bot.come('idle', d.name + ' went quiet. Jobs for it wait.', { kind: 'off-' + d.id });
      }
      for (const [id, [st, dn, title]] of Object.entries(now.jobs)) {
        const was = seen.jobs[id] && seen.jobs[id][0];
        if (was && was !== st && st === 'done')
          window.Bot.come('cheer', 'Done on ' + dn + ': ' + title + '.', { kind: 'job-' + id, always: true });
        if (was && was !== st && st === 'failed')
          window.Bot.come('wrench', 'That did not work on ' + dn + ': ' + title + '. The card says why.', {
            kind: 'job-' + id,
            always: true,
          });
      }
    }
    seen = now;
  }
  // Redraws the whole device list from the answer.
  function draw(v) {
    $('idle-archive').hidden = !v.archived?.length;
    $('idle-list').replaceChildren(
      ...(v.archived || []).map((x) => el('li', null, x.name + ' · ' + new Date(x.unlinked).toLocaleDateString())),
    );
    notice(v);
    $('dev-n').textContent = String(v.devices.length);
    actions = v.actions || actions;
    // Keeps what the person opened or typed across the 5-second redraw: open "Rename or unlink" panels, typed codes,
    // a picked job and the element that had the focus.
    const keep = {};
    const open = new Set();
    const focus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.key;
    for (const x of $('list').querySelectorAll('[data-key]')) {
      if (x.tagName === 'DETAILS') {
        if (x.open) open.add(x.dataset.key);
      } else keep[x.dataset.key] = x.value;
    }
    $('list').replaceChildren(...v.devices.map(card));
    for (const x of $('list').querySelectorAll('[data-key]')) {
      if (x.tagName === 'DETAILS') x.open = open.has(x.dataset.key);
      else if (x.dataset.key in keep) x.value = keep[x.dataset.key];
      if (focus && x.dataset.key === focus) x.focus();
    }
    $('none').hidden = v.devices.length > 0;
  }
  // Refreshes the list unless the person is typing in it.
  async function refresh() {
    const editing = () =>
      document.hidden ||
      pending ||
      ($('list').contains(document.activeElement) && document.activeElement.matches('input,select,textarea'));
    if (polling || editing()) return;
    const current = version;
    polling = true;
    try {
      const v = await window.DS_WEB.poll('web_devices');
      if (current === version && !editing()) draw(v);
    } catch (x) {
      err(String(x));
    } finally {
      polling = false;
    }
  }
  $('f-pair').addEventListener('submit', async (e) => {
    e.preventDefault();
    err('');
    const code = $('pair-code').value.trim();
    $('pair-code').value = '';
    try {
      const r = await invoke('web_pair_make', { code });
      $('pair-show').textContent = r.code;
      $('pair-addr').textContent = r.address;
      $('pair-out').hidden = false;
      pairUntil = Date.now() + r.minutes * 60000;
    } catch (x) {
      err(String(x));
    }
  });
  // Counts the pairing code down and hides it when it runs out.
  setInterval(() => {
    if (!pairUntil) return;
    const s = Math.round((pairUntil - Date.now()) / 1000);
    if (s <= 0) {
      pairUntil = 0;
      $('pair-out').hidden = true;
      return;
    }
    $('pair-left').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' left';
  }, 1000);
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('devices'));
  // The first time there is no device yet, the robot explains how to add one (once; the "?" is the Walk button).
  function firstGuide(v) {
    if (v.devices.length || !window.Bot || window.Bot.seen('web-add-device')) return;
    window.Bot.guide('web-add-device', {
      title: 'Add your first device',
      pose: 'wave',
      what: 'A device is a PC, laptop or Tower running DreamSuite. Linking it lets you see it here and ask it for jobs.',
      why: "Your PCs keep their keys and do the work. This Admin only asks; you approve each job with that device's own 2FA Auth Code.",
      steps: [
        'Type your web 2FA Auth Code below and press Make a pairing code.',
        'On the PC, open DreamSuite, then Admin, then Several devices, one Admin.',
        "Type this address, a name, the pairing code and that PC's own 2FA Auth Code. Press Link this device.",
      ],
      done: 'Got it',
    });
  }
  window.Suite.who
    .then(async (w) => {
      if (!window.Suite.can(w, 'devices_own')) {
        $('member').hidden = false;
        return;
      }
      $('owner').hidden = false;
      try {
        const v = await invoke('web_devices');
        draw(v);
        firstGuide(v);
      } catch (x) {
        err(String(x));
      }
      setInterval(refresh, 5000);
      document.addEventListener('visibilitychange', refresh);
    })
    .catch((x) => err(String(x)));
})();
