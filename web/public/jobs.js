// jobs.js - runs the Jobs and deploys page (jobs.html): every job of the last 30 days on every device, newest first,
// as a table built from text, with a device filter and a state filter. Asking and approving stay on Devices.
// Flow: Suite.who (shell.js) -> (devices_own) web_jobs now and every 10 seconds -> draw(); the filters redraw at once;
// Walk me through -> WebSam.walk('jobs').
// Works with: web/public/jobs.html, shell.js, websam.js, web/server/lib/link.mjs (history).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  const WORDS = {
    waiting: 'Waiting for your approval',
    approved: 'Approved, on its way',
    sent: 'Running on the device',
    done: 'Done',
    failed: 'Failed',
    cancelled: 'Cancelled',
    expired: 'Ran out (24 hours)',
  };
  const GROUP = {
    waiting: 'waiting',
    approved: 'running',
    sent: 'running',
    done: 'done',
    failed: 'failed',
    cancelled: 'failed',
    expired: 'failed',
  };
  let last = { jobs: [] };
  // Draws the table from the last answer and the two filters.
  function draw() {
    const dev = $('j-dev').value;
    const st = $('j-state').value;
    const names = [...new Set(last.jobs.map((j) => j.device))].sort();
    const keep = $('j-dev').value;
    $('j-dev').replaceChildren(
      el('option', null, 'All devices'),
      ...names.map((n) => {
        const o = el('option', null, n);
        o.value = n;
        return o;
      }),
    );
    $('j-dev').firstChild.value = '';
    $('j-dev').value = names.includes(keep) ? keep : '';
    const rows = last.jobs.filter((j) => (!dev || j.device === dev) && (!st || GROUP[j.state] === st));
    $('j-rows').replaceChildren(
      ...rows.map((j) => {
        const tr = el('tr');
        const end = el('td');
        end.append(el('span', 'state', WORDS[j.state] || j.state));
        if (j.result) end.append(el('pre', 'result', j.result));
        tr.append(
          el('td', null, new Date(j.made).toLocaleString()),
          el('td', null, j.device + (j.unlinked ? ' (unlinked)' : '')),
          el('td', null, j.title),
          end,
        );
        return tr;
      }),
    );
    $('j-none').hidden = rows.length > 0;
  }
  // Asks for the jobs again and redraws, unless the person is choosing in a filter.
  let reading = false;
  // Apply only the latest relevant response to this view.
  async function refresh() {
    if (document.hidden || reading) return;

    if (document.activeElement && document.activeElement.tagName === 'SELECT') return;
    reading = true;
    try {
      const next = await window.DS_WEB.poll('web_jobs');
      if (document.hidden || document.activeElement?.tagName === 'SELECT') return;
      last = next;
      S.err('');
      draw();
    } catch (x) {
      S.err(String(x));
    } finally {
      reading = false;
    }
  }
  $('j-dev').addEventListener('change', draw);
  $('j-state').addEventListener('change', draw);
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('jobs'));
  S.who
    .then((w) => {
      if (!S.can(w, 'devices_own')) {
        S.err('Your role does not run jobs. Ask an Admin if you need to.');
        return;
      }
      refresh();
      document.addEventListener('visibilitychange', refresh);
      setInterval(refresh, 10000);
    })
    .catch((x) => S.err(String(x)));
})();
