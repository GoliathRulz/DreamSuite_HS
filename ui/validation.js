// Mission evidence browser. Output is rebuilt by the native side and never reads displayed details.
// Flow: open category, verify revision, inspect previous observations, request a fresh authorized copy.
// Works with: validation.rs, app-line.js, index.html and validation.css.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const box = $('review-panel'),
    note = $('review-note'),
    tabs = $('review-tabs'),
    content = $('review-content');
  const groups = [
    ['all', 'Overview', []],
    ['code', 'Code review', ['code-review']],
    ['access', 'Accessibility', ['accessibility']],
    ['ux', 'Usability', ['usability']],
    ['tests', 'Testing', ['functional', 'integration', 'regression', 'compatibility', 'vr']],
    ['speed', 'Performance', ['memory', 'cpu', 'performance', 'memory-optimization', 'cpu-optimization']],
    ['data', 'Data integrity', ['data-integrity', 'sync']],
    ['security', 'Security', ['security']],
  ];
  let snapshot = null,
    current = 0,
    seq = 0,
    busy = false;
  const node = (tag, text) => {
    const n = document.createElement(tag);
    n.textContent = text;
    return n;
  };
  const invoke = (action, scope = 'all', code = '') =>
    window.__TAURI__.core.invoke('validation_report', { action, scope, code, token: snapshot?.token || '' });
  // Never carry raw details or authorization across close, navigation or Mission selection.
  function clear() {
    seq++;
    snapshot = null;
    box.hidden = true;
    content.replaceChildren();
    $('review-code').value = '';
    note.textContent = '';
    $('review-output').hidden = true;
  }
  // The suite snapshot and the Flow log are distinct. Do not infer the cause of a fix from a later pass.
  function draw() {
    if (!snapshot) return;
    const d = snapshot.data,
      s = d.summary,
      rows = d.records,
      labels = new Map(d.labels);
    const [id, title, keys] = groups[current];
    const visible = (key) => !keys.length || keys.includes(key);
    content.replaceChildren();
    const heading = node('h4', snapshot.mission + ' / ' + title);
    const summary = node(
      'p',
      (s.complete ? 'All required checks passed' : 'Review needed') +
        ' · ' +
        s.passed +
        ' of ' +
        s.total +
        ' areas passed',
    );
    summary.className = s.complete ? 'review-good' : 'review-open';
    content.append(heading, summary, node('p', d.head ? 'Current revision ' + d.head : 'No committed revision found.'));
    const metrics = node('div', '');
    metrics.className = 'review-kpi';
    const meter = node('progress', '');
    meter.max = s.total;
    meter.value = s.passed;
    meter.setAttribute('aria-label', 'Required areas passed');
    const failures = Object.values(s.areas).filter((x) => x === 'failed').length;
    metrics.append(
      node('strong', Math.round((100 * s.passed) / s.total) + '% verified'),
      meter,
      node('span', failures + ' failed'),
      node('span', s.total - s.passed - failures + ' pending'),
    );
    content.append(metrics);
    const grid = node('ul', '');
    grid.className = 'review-grid';
    const scopes = $('review-scope');
    scopes.replaceChildren(new Option('All areas', 'all'));
    for (const [key, label] of labels) {
      scopes.add(new Option(label, key));
      if (!visible(key)) continue;
      const item = node('li', label);
      const status = node('strong', s.areas[key]);
      status.className = s.areas[key] === 'passed' ? 'review-good' : 'review-open';
      item.append(status);
      grid.append(item);
    }
    scopes.value = keys[0] || 'all';
    content.append(grid);
    content.append(
      node(
        'p',
        'Only a complete, clean run against this revision can pass. Stale means the revision or working tree changed. Missing means no matching check. Reused and skipped checks are incomplete.',
      ),
    );
    if (id === 'access')
      content.append(
        node(
          'p',
          'Open Section 508 for individual findings and manual follow-up. An automated pass cannot establish conformance.',
        ),
      );
    if (id === 'speed')
      content.append(
        node(
          'p',
          'Measurements and optimization checks are separate. Compare the same workload before and after each change.',
        ),
      );
    if (id === 'code')
      content.append(
        node(
          'p',
          'Open the correction history below to see what the harness found, what it changed and whether the change held. Check the revision in source control for the exact diff.',
        ),
      );
    if (!rows.length)
      content.append(
        node('p', 'No recorded checks yet. Run all checks on a clean commit in this Mission, then refresh.'),
      );
    const list = node('div', '');
    for (const [i, r] of rows.entries()) {
      const checks = r.checks.filter((c) => visible(c.group));
      if (!checks.length && id !== 'all') continue;
      const detail = node('details', '');
      detail.append(
        node(
          'summary',
          (i === 0 ? 'Latest · ' : '') +
            (r.at || 'Undated') +
            ' · ' +
            (r.passed ? 'Run passed' : 'Run did not pass') +
            ' · ' +
            (r.full ? 'Full' : 'Partial'),
        ),
      );
      detail.append(
        node('p', (r.sha || 'Uncommitted') + ' · ' + r.count + ' checks · ' + (r.seconds ?? 'Unknown') + ' s'),
      );
      if (r.count > r.checks.length)
        detail.append(node('p', 'Showing the first 200 checks. Inspect the full local run for the rest.'));
      const ul = node('ul', '');
      for (const c of checks) {
        const newer =
          c.status === 'failed'
            ? rows
                .slice(0, i)
                .reverse()
                .find((x) => x.checks.some((t) => t.suite === c.suite && t.status === 'passed'))
            : null;
        const item = node(
          'li',
          c.suite +
            ' · ' +
            c.status +
            (newer ? ' · Later pass ' + (newer.sha || newer.at) + '. Confirm the correction in the Flow log.' : ''),
        );
        const launch = node('button', 'View tested component');
        launch.className = 'ghost';
        launch.type = 'button';
        launch.onclick = async () => {
          try {
            await window.__TAURI__.core.invoke('mission_review', {
              request: { mission: snapshot.mission, action: 'target', suite: c.suite, sha: r.sha },
            });
            note.textContent =
              'Opened the linked component on localhost. Double-check that your server is serving the tested build.';
          } catch (e) {
            note.textContent = String(e);
          }
          note.tabIndex = -1;
          note.focus();
        };
        item.append(' ', launch);
        ul.append(item);
      }
      detail.append(ul);
      list.append(detail);
    }
    content.append(node('h4', 'Run history · up to 30 recent records'), list);
    $('review-flow').hidden = id !== 'code' && id !== 'all';
    $('review-output').hidden = false;
  }
  // Use native buttons for keyboard access and a single current category.
  function select(index) {
    current = index;
    [...tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    draw();
  }
  for (const [i, group] of groups.entries()) {
    const b = node('button', group[1]);
    b.type = 'button';
    b.className = 'ghost';
    b.onclick = () => select(i);
    tabs.append(b);
  }
  // Refresh only while requested. Discard delayed replies after navigation.
  async function refresh() {
    const request = ++seq;
    box.hidden = false;
    snapshot = null;
    content.replaceChildren();
    $('review-output').hidden = true;
    $('review-code').value = '';
    note.textContent = 'Checking current revision and recent results…';
    try {
      const result = await invoke('read');
      if (request !== seq) return;
      snapshot = result;
      select(current);
      note.textContent = 'Checked ' + new Date().toLocaleTimeString() + '. Refresh after a new run.';
    } catch (e) {
      if (request === seq) note.textContent = String(e);
    }
  }
  // A single authorized print is limited to the native allowlist. The OS owns completion and cancellation.
  async function output(action) {
    if (!snapshot || busy) return;
    const request = seq;
    const code = $('review-code').value;
    $('review-code').value = '';
    busy = true;
    try {
      const result = await invoke(action, $('review-scope').value, code);
      if (request !== seq) return;
      if (action === 'print') {
        document.documentElement.dataset.validationPrint = result;
        try {
          window.print();
        } finally {
          delete document.documentElement.dataset.validationPrint;
        }
        note.textContent = 'Print request recorded. Completion depends on the system dialog.';
      } else note.textContent = 'Saved a sanitized ' + (action === 'pdf' ? 'PDF' : 'verification page') + '.';
    } catch (e) {
      if (request === seq) note.textContent = String(e);
    } finally {
      busy = false;
    }
  }
  $('review-show').onclick = () => {
    if (box.hidden) {
      refresh();
      $('review-refresh').focus();
    } else clear();
  };
  $('review-refresh').onclick = refresh;
  $('review-flow').onclick = () => {
    const n = $('flow-list');
    if (!n.getClientRects().length) {
      note.textContent = 'No correction history reported for this Mission.';
      return;
    }
    n.tabIndex = -1;
    n.focus();
  };
  for (const action of ['print', 'pdf', 'page']) $('review-' + action).onclick = () => output(action);
  document.addEventListener('linetab', clear);
  document.addEventListener('validation-active', (e) => {
    if (!box.hidden) note.textContent = e.detail + ' active runs. Refresh for the latest completed evidence.';
  });
  window.addEventListener('afterprint', () => {
    delete document.documentElement.dataset.validationPrint;
  });
})();
