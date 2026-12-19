// SECTION 508: the screen for the kit's Section 508 gate on the Mission on board. The switch (off by default) puts the
// gate in the Mission's checks or takes it out (files kept); the latest run shows its verdict, its findings and the fix
// loop; a person ticks the manual list for that build; a badge is made only from a passing, ticked run.
// Flow: the screen opening -> s508_view; switch -> s508_switch; Tick -> s508_tick; Make badge -> s508_badge.
// Works with: src-tauri/src/commands/s508.rs, kit section508/ (s508-switch.mjs), ui/index.html (#v-s508).
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  // The name a person ticks with, kept on this computer only.
  const BY_KEY = 'ds.s508.by';
  // The latest view the kit gave.
  let view = null;

  // Says a result in the screen's message line and to a screen reader.
  function say(text) {
    $('s5-msg').textContent = text;
    if (window.Narrate) window.Narrate.alert(text);
  }
  // Makes an element with text.
  function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text != null) e.textContent = String(text);
    if (cls) e.className = cls;
    return e;
  }
  // Plain words for the kit's refusal codes.
  function why(reason) {
    return (
      {
        'install-first': 'Set up the Harness Kit in this Mission first (Setup, Let the app do it).',
        'no-pages': 'This Mission has no pages yet (no index.html in public, site, web or the top folder).',
        'no-run': 'No gate run yet: run your checks once with the gate on.',
        'no-build': 'The run has no build: set build in the gate config.',
      }[reason] || reason
    );
  }

  // Draws the switch, the run, the findings, the manual list and the badges.
  function draw() {
    const v = view;
    $('s5-on').checked = !!v.on;
    $('s5-state').textContent = !v.installed
      ? 'The kit is not set up in this Mission yet.'
      : v.on
        ? 'On: the gate runs with your checks (' + (v.config || 'no config yet') + ').'
        : 'Off: nothing runs. Turning it off keeps every file and report.';
    const r = v.run;
    const summary = $('s5-summary');
    summary.replaceChildren();
    const manual = v.manual || [];
    for (const [title, value] of [
      ['Future checks', !v.installed ? 'Setup needed' : v.on ? 'Enabled' : 'Off'],
      [
        'Last automated test',
        !r ? 'No report' : r.verdict === 'pass' ? 'Passed' : r.verdict === 'fail' ? 'Failed' : 'Unknown',
      ],
      ['Screens tested', r ? r.screens.length : 'Pending'],
      ['Manual review', r ? manual.filter((item) => item.by).length + ' of ' + manual.length : 'Pending'],
    ]) {
      const tile = el('li');
      tile.append(el('span', value, 'kpi__v'), el('span', title, 'kpi__l'));
      summary.appendChild(tile);
    }
    $('s5-next').textContent = !v.installed
      ? 'Install the kit in Setup to begin.'
      : !v.on
        ? 'Enable the switch below to include accessibility in future checks. Saved results stay visible.'
        : !v.script
          ? 'The check:508 script is missing. Review the Mission setup before running checks.'
          : 'Run npm run check:508 in the Mission folder, then refresh results here. The switch alone does not run a test.';
    $('s5-run').hidden = !r;
    $('s5-none').hidden = !!r;
    if (!r) return;
    $('s5-from').textContent =
      (r.verdict === 'pass' ? 'Passed' : r.verdict === 'fail' ? 'Failed' : 'Unknown') +
      ': build ' +
      (r.build || 'not set') +
      ', ' +
      new Date(r.started).toLocaleString() +
      ', ' +
      r.screens.length +
      ' screen(s) at ' +
      r.sizes.join(' and ') +
      '. Run ' +
      r.runId +
      '.';
    $('s5-from').dataset.state = r.verdict === 'pass' ? 'ok' : 'bad';
    const k = $('s5-kpis');
    k.replaceChildren();
    const loop = v.loop || {};
    [
      ['Required', v.counts.required, v.counts.required ? 'bad' : 'ok'],
      ['Optional', v.counts.optional, ''],
      ['Accepted', v.counts.accepted, ''],
      ['For the AI', loop.forAi == null ? '-' : loop.forAi, ''],
      ['For a person', loop.forPerson == null ? '-' : loop.forPerson, ''],
      ['Fixed since last', loop.fixed == null ? '-' : loop.fixed, ''],
    ].forEach(([label, value, state]) => {
      const li = el('li');
      if (state) li.dataset.state = state;
      li.append(el('span', value, 'kpi__v'), el('span', label, 'kpi__l'));
      k.appendChild(li);
    });
    const rows = $('s5-rows');
    rows.replaceChildren();
    $('s5-count').textContent =
      'Showing ' + v.findings.length + ' open items (up to 200). Full report in s508-report/results.json.';
    v.findings.forEach((f) => {
      const tr = el('tr');
      [f.screen + ' (' + f.size + ')', f.rule + (f.sc ? ' (' + f.sc + ')' : ''), f.what, f.target, f.fix].forEach((t) =>
        tr.appendChild(el('td', t)),
      );
      rows.appendChild(tr);
    });
    $('s5-findings').hidden = !v.findings.length;
    const man = $('s5-manual');
    man.replaceChildren();
    v.manual.forEach((m) => {
      const li = el('li');
      li.appendChild(el('span', m.text));
      if (m.by) li.appendChild(el('span', 'Ticked by ' + m.by + ', ' + new Date(m.at).toLocaleString(), 's5-done'));
      else {
        const b = el('button', 'Tick item ' + m.n, 'ghost');
        b.type = 'button';
        b.addEventListener('click', () => tick(m.n));
        li.appendChild(b);
      }
      man.appendChild(li);
    });
    const pick = $('s5-design');
    if (!pick.options.length) v.designs.forEach((d) => pick.appendChild(new Option(d.n + '. ' + d.name, String(d.n))));
    const made = $('s5-badges');
    made.replaceChildren();
    v.badges.forEach((b) =>
      made.appendChild(
        el('li', b.file + (b.stale ? ': out of date, a later run failed. Make it again after a pass.' : ': current')),
      ),
    );
  }
  let request = 0;
  // Read the current Mission and discard stale replies.
  async function load() {
    const id = ++request;
    $('s5-err').hidden = true;
    try {
      const result = await invoke('s508_view');
      if (id !== request) return;
      view = result;
      draw();
    } catch (err) {
      if (id !== request) return;
      $('s5-summary').replaceChildren();
      $('s5-run').hidden = true;
      $('s5-none').hidden = true;
      $('s5-state').textContent = 'Gate status unavailable';
      $('s5-next').textContent = 'Refresh results to try again.';
      $('s5-err').textContent = String(err);
      $('s5-err').hidden = false;
    }
  }
  // Ticks one manual item with the typed name.
  async function tick(n) {
    const by = $('s5-by').value.trim();
    if (!by) {
      say('Type your name first, so the report says who checked it.');
      $('s5-by').focus();
      return;
    }
    try {
      localStorage.setItem(BY_KEY, by);
    } catch {
      /* this visit only */
    }
    const r = await invoke('s508_tick', { item: n, by }).catch((e) => ({ ok: false, reason: String(e) }));
    say(r.ok ? 'Item ' + n + ' ticked. ' + r.ticked + ' of 7 done for this build.' : why(r.reason));
    await load();
  }
  // Makes the picked badge and shows it.
  async function badge() {
    const n = Number($('s5-design').value || 1);
    const r = await invoke('s508_badge', { design: n }).catch((e) => ({ ok: false, reason: String(e) }));
    const img = $('s5-preview');
    if (!r.ok) {
      img.hidden = true;
      say('No badge: ' + why(r.reason) + '.');
      return;
    }
    img.src = 'data:image/svg+xml;base64,' + btoa(String.fromCharCode(...new TextEncoder().encode(r.svg)));
    img.alt = 'Badge ' + n + ': Section 508 tested, WCAG 2.0 AA. Tested against, not certified.';
    img.hidden = false;
    say('Badge made: ' + r.file + ' in this Mission. It names this run, so anyone can trace it to its report.');
    await load();
  }

  // Hooks up the screen once the page is ready.
  function wire() {
    if (!invoke || !$('v-s508')) return;
    try {
      $('s5-by').value = localStorage.getItem(BY_KEY) || '';
    } catch {
      /* nothing kept */
    }
    $('s5-on').addEventListener('change', async () => {
      const on = $('s5-on').checked;
      const r = await invoke('s508_switch', { on }).catch((e) => ({ ok: false, reason: String(e) }));
      if (!r.ok) {
        $('s5-on').checked = !on;
        say(why(r.reason));
        return;
      }
      say(
        on
          ? 'Section 508 gate on' + (r.done.length ? ': ' + r.done.join(', ') : '') + '. It needs ' + r.needs + ' once.'
          : 'Section 508 gate off. Every file and report is kept.',
      );
      await load();
    });
    $('s5-make').addEventListener('click', badge);
    $('s5-again').addEventListener('click', load);
    document.addEventListener('linetab', (e) => {
      request++;
      if (e.detail === 's508') {
        $('s5-summary').replaceChildren();
        $('s5-run').hidden = true;
        $('s5-msg').textContent = '';
        load();
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
