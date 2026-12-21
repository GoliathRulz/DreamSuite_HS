// Enterprise Architecture Governance inventory for authorized managers.
// Flow: choose a PC, inspect receipts and request a bounded software plan with fresh 2FA.
// Works with: missions.html, routes.mjs and server/lib/toolsets.mjs.
(function () {
  const S = window.Suite;
  const $ = (id) => document.getElementById(id);
  const panel = $('tool-panel'),
    pick = $('tool-device'),
    list = $('tool-rows'),
    say = $('tool-note'),
    auth = $('tool-auth');
  let data,
    busy = false;
  // Display a last-known report separately from permission to send a new job.
  function draw() {
    auth.value = '';
    list.replaceChildren();
    const d = data.devices.find((d) => d.id === pick.value);
    $('tool-queue').disabled = true;
    $('tool-cancel').hidden = true;
    $('tool-summary').textContent = '';
    if (!d) {
      say.textContent = 'No paired PCs.';
      return;
    }
    const job = d.job;
    const waiting = job?.state === 'queued' && job.until > Date.now();
    const running = job?.state === 'started' && job.until > Date.now();
    const status = !d.allowed ? 'Remote management off' : d.ready ? 'Connected' : 'Offline or update required';
    const freshness = d.checked
      ? (Date.now() - d.checked > 86400000 ? 'Stale inventory' : 'Last checked') +
        ' ' +
        new Date(d.checked).toLocaleString()
      : 'No inventory received';
    const report = job
      ? ' / ' +
        (job.state === 'unconfirmed' ? 'No completion receipt. Check this PC before retrying.' : job.state) +
        ' / ' +
        job.ids.join(', ')
      : '';
    say.textContent = status + ' / ' + freshness + report;
    $('tool-queue').disabled = !d.ready || waiting || running;
    $('tool-cancel').hidden = !waiting;
    let verified = 0;
    for (const t of data.catalog) {
      const row = d.rows.find((x) => x.id === t.id);
      const label = S.el('label');
      const check = S.el('input');
      check.type = 'checkbox';
      check.value = t.id + '@' + t.version;
      check.disabled = $('tool-queue').disabled;
      if (row?.state === 'verified') verified++;
      label.append(
        check,
        document.createTextNode(
          ' ' +
            t.name +
            ' / approved ' +
            t.version +
            ' / ' +
            t.license +
            ' / ' +
            (row?.state || 'unreported') +
            (row?.version ? ' ' + row.version : ''),
        ),
      );
      list.append(label);
    }
    $('tool-summary').textContent =
      verified +
      ' of ' +
      data.catalog.length +
      ' tracked versions verified on this PC. Optional tools can remain uninstalled. Legacy Gemini CLI (default npm location only): ' +
      (d.gemini ? d.gemini + ' / consider migrating to Antigravity.' : 'no version reported.');
  }
  // Refresh on demand so a status poll never resets the operator's choices.
  async function refresh(action) {
    if (busy) return;
    const device = pick.value;
    const args = {};
    if (action) {
      const code = auth.value.trim();
      auth.value = '';
      if (!/^\d{6}$/.test(code)) {
        say.textContent = 'Enter a new 2FA code.';
        auth.focus();
        return;
      }
      Object.assign(args, {
        action,
        device,
        code,
        ids: Array.from(list.querySelectorAll('input:checked'), (x) => x.value),
        job: data.devices.find((d) => d.id === device)?.job?.id,
      });
    }
    busy = true;
    pick.disabled = true;
    try {
      data = await S.invoke('web_toolsets', args);
      pick.replaceChildren(...data.devices.map((d) => new Option(d.name + ' / ' + d.id, d.id)));
      if (data.devices.some((d) => d.id === device)) pick.value = device;
      panel.hidden = false;
      draw();
    } catch (e) {
      say.textContent = String(e);
    } finally {
      busy = false;
      pick.disabled = false;
    }
  }
  pick.onchange = draw;
  $('tool-refresh').onclick = () => refresh();
  $('tool-queue').onclick = () => refresh('queue');
  $('tool-cancel').onclick = () => refresh('cancel');
  S.who
    .then((me) => {
      if (['owner', 'admin'].includes(me?.role) && S.can(me, 'devices_all')) return refresh();
    })
    .catch(S.err);
})();
