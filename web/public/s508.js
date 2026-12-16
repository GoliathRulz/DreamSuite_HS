// s508.js - runs the Section 508 reports page (s508.html): the runs table (filter by Mission), then one report open at
// a time with its head line, whether its hash still holds, counts by tier, its findings, the manual list with who
// ticked each item, and the badge gallery when the run passed with every item ticked (each badge made by the server
// from the stored run, shown as a data: picture, as the page's CSP allows, with a Download button).
// Built with DOM calls and textContent only.
// Flow: Suite.who -> web_s508_list -> rows; Open -> web_s508_report -> draw; a badge -> web_s508_badge -> picture.
// Works with: web/public/s508.html, s508.css, shell.js, websam.js, web/server/lib/s508.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  // Every run the server listed, for the Mission filter.
  let runs = [];
  // The plain words for a tier.
  const TIER = { required: 'Required', optional: 'Optional', helpful: 'Helpful', note: 'Note' };

  // The result as words and a mark, so it never rests on colour alone.
  function verdict(v) {
    const s = el('span', '', v === 'pass' ? '✔ Passed' : '✖ Failed');
    s.dataset.verdict = v;
    return s;
  }
  // Draws the runs table for the Mission picked.
  function drawRuns() {
    const pick = $('s5-mission').value;
    const shown = runs.filter((r) => !pick || r.mission === pick);
    $('s5-rows').replaceChildren(
      ...shown.map((r) => {
        const tr = el('tr');
        const open = el('button', 'ghost', 'Open');
        open.type = 'button';
        open.setAttribute('aria-label', 'Open the report of ' + r.missionName + ', run ' + r.runId);
        open.addEventListener('click', () => openReport(r.id));
        const td = (x) => {
          const c = el('td');
          c.append(x instanceof Node ? x : document.createTextNode(String(x)));
          return c;
        };
        tr.append(
          td(r.missionName),
          td(r.build || 'not set'),
          td(verdict(r.verdict)),
          td(r.runId + ', ' + new Date(r.started).toLocaleString()),
          td(r.ticked + ' of 7 ticked'),
          td(open),
        );
        return tr;
      }),
    );
    $('s5-none').hidden = shown.length > 0;
  }
  // Fills the Mission filter from the runs.
  function drawFilter() {
    const sel = $('s5-mission');
    const was = sel.value;
    const seen = new Map(runs.map((r) => [r.mission, r.missionName]));
    sel.replaceChildren(new Option('Every Mission', ''), ...[...seen].map(([id, name]) => new Option(name, id)));
    sel.value = seen.has(was) ? was : '';
  }
  // Draws one badge picture from its SVG text, with a Download button.
  function badgeFigure(id, d) {
    const f = el('figure');
    const b = el('button', 'ghost', 'Show badge ' + d.n + ': ' + d.name);
    b.type = 'button';
    b.addEventListener('click', () =>
      S.invoke('web_s508_badge', { id, design: d.n }).then(
        (x) => {
          const url = 'data:image/svg+xml;base64,' + btoa(String.fromCharCode(...new TextEncoder().encode(x.svg)));
          const img = el('img');
          img.src = url;
          img.alt =
            'Badge ' + d.n + ', ' + d.name + ': Section 508 tested, WCAG 2.0 AA. Tested against, not certified.';
          const a = el('a', 'ghost', 'Download ' + x.file);
          a.href = url;
          a.download = x.file;
          f.replaceChildren(img, a);
          if (window.Narrate) window.Narrate.alert('Badge ' + d.n + ' is ready to download.');
        },
        (e) => S.err(String(e)),
      ),
    );
    f.append(b);
    return f;
  }
  // Draws the open report: head, trust line, tiles, findings, manual list, badges.
  function draw(v) {
    const r = v.run;
    $('s5-r-t').textContent = 'Report: ' + v.mission + ', build ' + (r.build || 'not set');
    $('s5-head').replaceChildren(
      verdict(r.verdict),
      document.createTextNode(
        ' ' +
          r.name +
          ', run ' +
          r.runId +
          ', ' +
          new Date(r.started).toLocaleString() +
          ', ' +
          r.screens.length +
          ' screen(s) at ' +
          r.sizes.join(' and ') +
          (v.device ? ', sent by ' + v.device : '') +
          '.',
      ),
    );
    $('s5-trust').textContent = v.verified
      ? 'Kept exactly as sent. Its SHA-256 (' + r.sha256 + ') still matches its findings, and it can never be edited.'
      : 'Its SHA-256 no longer matches its findings: do not rely on this report.';
    const open = v.findings.filter((f) => !f.accepted && f.tier !== 'note');
    const count = (t) => open.filter((f) => f.tier === t).length;
    $('s5-tiles').replaceChildren(
      ...[
        ['Required', count('required')],
        ['Optional', count('optional')],
        ['Accepted', v.findings.filter((f) => f.accepted).length],
        ['Screens', r.screens.length],
        ['Manual list', v.manual.filter((m) => m.by).length + ' of 7'],
      ].map(([words, n]) => {
        const li = el('li');
        li.append(el('b', '', String(n)), el('span', '', words));
        return li;
      }),
    );
    $('s5-find').replaceChildren(
      ...v.findings
        .filter((f) => f.tier !== 'note')
        .map((f) => {
          const tr = el('tr');
          [
            (TIER[f.tier] || f.tier) + (f.accepted ? ' (accepted: ' + f.accepted + ')' : ''),
            f.screen + ' (' + f.size + ')',
            f.rule + (f.sc ? ' (' + f.sc + ')' : ''),
            f.what,
            f.target,
            f.fix,
          ].forEach((t) => tr.append(el('td', '', t)));
          return tr;
        }),
    );
    const any = v.findings.some((f) => f.tier !== 'note');
    $('s5-clean').hidden = any;
    $('s5-find-wrap').hidden = !any;
    $('s5-manual').replaceChildren(
      ...v.manual.map((m) => {
        const li = el('li', '', m.text);
        li.append(
          el('span', 'who', m.by ? 'Ticked by ' + m.by + ', ' + new Date(m.at).toLocaleString() : 'Not ticked yet.'),
        );
        return li;
      }),
    );
    $('s5-badge-why').textContent = v.badge.ok
      ? 'This run passed and every manual item is ticked: pick a design. Each badge names this run, so anyone can trace it here.'
      : 'No badge from this run: ' + v.badge.why + '.';
    $('s5-gallery').replaceChildren(...(v.badge.ok ? v.badge.designs.map((d) => badgeFigure(v.id, d)) : []));
    $('s5-report').hidden = false;
  }
  // Opens one report and moves focus to it.
  function openReport(id) {
    return S.invoke('web_s508_report', { id }).then(
      (v) => {
        draw(v);
        $('s5-r-t').setAttribute('tabindex', '-1');
        $('s5-r-t').focus();
      },
      (e) => S.err(String(e)),
    );
  }
  // Asks for the runs and draws them.
  function load() {
    return S.invoke('web_s508_list').then(
      (v) => {
        runs = v.reports;
        drawFilter();
        drawRuns();
      },
      (e) => S.err(String(e)),
    );
  }

  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('s508'));
  S.who.then((me) => {
    if (!me) return;
    $('s5-mission').addEventListener('change', drawRuns);
    $('s5-filter').addEventListener('submit', (e) => e.preventDefault());
    $('s5-print').addEventListener('click', () => window.print());
    load();
  });
})();
