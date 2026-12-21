// report.js - runs the Reports page (report.html): Who's on what for every open Mission this person sees, one table
// per Mission (work, stage, owner, where, what the PC reports, handoff), with counts by stage and the time it was made.
// Print opens the browser's print window (save as PDF there); admin.css @media print shows only the report. Read only.
// Flow: Suite.who -> web_report -> draw(); Print -> window.print(); Walk me through -> WebSam.walk('report').
// Works with: web/public/report.html, shell.js, websam.js, web/public/admin.css (@media print),
// web/server/lib/work.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  const invoke = S.invoke;
  const ORDER = ['dev', 'preprod', 'prod'];
  // One table cell with text.
  const td = (t) => el('td', null, t);
  // Draws the report, one table per Mission.
  function draw(v) {
    $('r-at').textContent =
      'Made ' +
      new Date(v.at).toLocaleString() +
      '. ' +
      v.missions.length +
      ' Mission' +
      (v.missions.length === 1 ? '' : 's') +
      '.';
    document.documentElement.dataset.safePrint =
      'DreamSuite / Missions: ' +
      v.missions.length +
      ' / Completed items: ' +
      v.missions.reduce((total, m) => total + Number(m.counts.done), 0);
    $('r-none').hidden = v.missions.length > 0;
    $('r-list').replaceChildren(
      ...v.missions.map((m) => {
        const sec = el('section', 'panel gap report');
        sec.setAttribute('aria-labelledby', 'r-' + m.id);
        const h = el('h2', null, m.name);
        h.id = 'r-' + m.id;
        sec.append(h);
        sec.append(
          el(
            'p',
            'hint',
            ORDER.map((k) => m.counts[k] + ' in ' + v.stages[k]).join(', ') + ', ' + m.counts.done + ' done.',
          ),
        );
        if (m.summary) return sec;
        if (!m.items.length) {
          sec.append(el('p', 'empty', 'No open work.'));
          return sec;
        }
        const wrap = el('div', 'tablewrap');
        const t = el('table', 'log');
        const cap = el('caption', null, 'Open work on ' + m.name);
        t.append(cap);
        const hr = el('tr');
        for (const x of ['Work', 'Stage', 'Owner', 'Where', 'The PC says', 'Handoff']) {
          const th = el('th', null, x);
          th.scope = 'col';
          hr.append(th);
        }
        const thead = el('thead');
        thead.append(hr);
        t.append(thead);
        const tb = el('tbody');
        for (const i of m.items) {
          const tr = el('tr');
          const th = el('th', null, i.title);
          th.scope = 'row';
          tr.append(th);
          tr.append(
            td(i.stage_label),
            td(i.owner ? i.owner.name : 'Nobody yet'),
            td([i.device && i.device.name, i.branch && 'branch ' + i.branch].filter(Boolean).join(', ') || '-'),
            td(i.evidence.words || '-'),
            td(
              i.handoff
                ? 'To ' +
                    i.handoff.to.name +
                    ': ' +
                    i.handoff.why +
                    (i.handoff.owed ? '. Still owed: ' + i.handoff.owed : '')
                : '-',
            ),
          );
          tb.append(tr);
        }
        t.append(tb);
        wrap.append(t);
        sec.append(wrap);
        return sec;
      }),
    );
  }
  $('r-print').addEventListener('click', () => window.print());
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('report'));
  S.who
    .then(async () => {
      try {
        draw(await invoke('web_report'));
      } catch (x) {
        S.err(String(x));
      }
    })
    .catch((x) => S.err(String(x)));
})();
