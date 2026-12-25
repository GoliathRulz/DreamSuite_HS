// CARRIERS: the Missions tab that plans carriers with the mission's own kit (P-43), shows each carrier as one pack, and
// verifies a carrier branch before its label. The page sends numbers and a branch name only; Rust checks both before
// the kit runs. Text is drawn with textContent.
// Flow: opening the tab asks carrier_run name; Plan carriers asks carrier_run plan; Verify asks carrier_run verify.
// Works with: src-tauri/src/engine.rs (CarrierAsk, carrier) and lib.rs (carrier_run), kit harness/bin/carrier.mjs,
// ui/comms.js (the Missions tabs), ui/index.html (the Carriers panel), ui/robot.js (his visits).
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

  // The mission on board, from the toolbar picker.
  const mission = () => ($('mission-pick') || {}).value || '';
  // Reads pull request numbers from a box: any run of digits, in order, each once.
  const nums = (s) => [...new Set((s.match(/\d+/g) || []).map(Number))];

  let pulls = [],
    page = 1;
  const separate = new Set();
  // Keep selection order independent of the title filter.
  function drawPulls() {
    const term = $('cr-search').value.trim().toLowerCase();
    const selected = nums($('cr-prs').value);
    const shown = pulls.filter((p) => ('#' + p.number + ' ' + p.title).toLowerCase().includes(term));
    $('cr-found-pr').textContent = shown.length + ' of ' + pulls.length + ' loaded · ' + selected.length + ' selected';
    $('cr-results').replaceChildren(
      ...shown.map((p) => {
        const row = el('div', 'cr-pr');
        const choice = el('label', '', '#' + p.number + ' ' + p.title + (p.draft ? ' (draft)' : ''));
        const split = el('label', '', 'Land separately');
        const main = el('input'),
          solo = el('input');
        main.type = solo.type = 'checkbox';
        solo.setAttribute('aria-label', 'Land #' + p.number + ' separately');
        main.checked = selected.includes(p.number);
        solo.checked = separate.has(p.number);
        choice.prepend(main);
        split.prepend(solo);
        row.append(choice, split);
        const change = () => {
          if (!main.checked) solo.checked = false;
          if (solo.checked) separate.add(p.number);
          else separate.delete(p.number);
          const order = new Set(nums($('cr-prs').value));
          if (main.checked) order.add(p.number);
          else order.delete(p.number);
          $('cr-prs').value = [...order].join(' ');
          invalidate();
          $('cr-found-pr').textContent = order.size + ' selected';
        };
        main.onchange = change;
        solo.onchange = () => {
          if (solo.checked) main.checked = true;
          change();
        };
        return row;
      }),
    );
  }
  // An explicit click reads only the active repository. Never send the result to an agent automatically.
  async function lookup(more) {
    const id = mission();
    $('cr-refresh').disabled = $('cr-more').disabled = true;
    $('cr-found-pr').textContent = 'Loading open pull requests...';
    try {
      const n = more ? page + 1 : 1;
      const result = await invoke('carrier_pulls', { id, page: n });
      if (mission() !== id) return;
      page = n;
      pulls = [...new Map((more ? pulls : []).concat(result).map((p) => [p.number, p])).values()];
      $('cr-more').hidden = result.length < 50;
      drawPulls();
    } catch (error) {
      $('cr-found-pr').textContent = String(error);
    } finally {
      $('cr-refresh').disabled = $('cr-more').disabled = false;
    }
  }
  let trial = null;
  let generation = 0;
  // Keep only numeric references and counts. Never send paths or titles from repository results.
  function selection() {
    const prs = nums($('cr-prs').value);
    return JSON.stringify([mission(), prs, prs.filter((n) => separate.has(n))]);
  }
  // A changed mission or selection invalidates pending work as well as the visible result.
  function invalidate() {
    generation++;
    trial = null;
    $('cr-out').hidden = true;
    $('cr-plan-state').textContent = 'No current trial';
    $('cr-vprs').value = '';
    $('cr-msg').textContent = '';
  }
  // A planning hint cannot establish readiness, authorize work or replace a fresh gate.
  function localBrief(p) {
    const list = (rows) =>
      rows
        .filter(Number.isSafeInteger)
        .map((n) => '#' + n)
        .join(', ') || 'none';
    const focus = (pred) => list(p.prs.filter(pred).map((x) => x.n));
    return (
      'Local trial only. Groups: ' +
      p.carriers.map((c) => list(c.prs)).join(' / ') +
      '. Conflicts: ' +
      focus((x) => !x.clean && !x.stackedIn) +
      '. Gate changes: ' +
      focus((x) => x.gate) +
      '. Stacked: ' +
      focus((x) => x.stackedIn) +
      '. Shared paths: ' +
      p.shared.length +
      '. Recheck current heads and blockers. Review exceptions and dependencies only. Do not merge, approve, deploy or edit.'
    );
  }
  // The owner chooses an agent and reviews the request in the existing Team board editor.
  function askPlanner() {
    const title = $('ask-title'),
      body = $('ask-body');
    if (!mission()) return ($('cr-msg').textContent = 'Choose a Mission in Bays first.');
    if (title.value || body.value) {
      $('cr-msg').textContent = 'Finish your existing draft first. It has been kept.';
      return window.TeamAct.open(true);
    }
    const ids = nums($('cr-prs').value);
    title.value = 'Plan Carriers for ' + $('mission-pick').selectedOptions[0].textContent;
    body.value =
      'Review the active Mission and its release rules. Check open pull requests' +
      (ids.length ? ' in this order: ' + ids.map((n) => '#' + n).join(', ') : '') +
      '. Exclude drafts and blocked requests. Propose named Carriers in landing order. Explain conflicts, checks and dependencies. Isolate gate changes and these requests: ' +
      (ids.filter((n) => separate.has(n)).join(', ') || 'none selected') +
      '. Report on the Team board. Do not change files, merge, approve or deploy.';
    if (trial && trial.key === selection() && performance.now() - trial.time < 300000) {
      body.value = trial.summary;
      title.value = 'Review Carrier trial for ' + $('mission-pick').selectedOptions[0].textContent;
    }
    window.TeamAct.open(true);
  }
  // Asks the mission's kit for the next carrier name and shows it.
  async function next() {
    if (!mission()) {
      $('cr-next').textContent = '';
      $('cr-msg').textContent = 'Board a mission in the Hangar first.';
      return;
    }
    try {
      const r = await invoke('carrier_run', { id: mission(), ask: { what: 'name' } });
      $('cr-next').textContent = 'Next: Carrier ' + r.next;
    } catch (e) {
      $('cr-next').textContent = '';
      $('cr-msg').textContent = String(e);
    }
  }

  // Plans carriers for the numbers typed and draws each carrier as a pack, then the trial merges and shared files.
  async function plan(e) {
    e.preventDefault();
    const prs = nums($('cr-prs').value);
    const alone = prs.filter((n) => separate.has(n));
    if (!prs.length) return ($('cr-msg').textContent = 'Select at least one pull request first.');
    invalidate();
    const run = generation;
    const key = selection();
    $('cr-list').replaceChildren();
    $('cr-out').hidden = true;
    $('cr-plan-state').textContent = 'Checking the selection...';
    $('cr-msg').textContent =
      'Trial merging ' + prs.length + ' pull requests. This fetches their heads; nothing is merged onto a branch.';
    try {
      const p = await invoke('carrier_run', { id: mission(), ask: { what: 'plan', prs, alone } });
      if (run !== generation || key !== selection()) return;
      trial = { key, time: performance.now(), summary: localBrief(p) };
      $('cr-msg').textContent = 'Local trial complete. No AI used. Verify the groups or ask for a focused review.';
      $('cr-out').hidden = false;
      $('cr-plan-state').textContent = p.carriers.length + ' groups · ' + prs.length + ' pull requests · Trial only';
      $('cr-list').replaceChildren(
        ...p.carriers.map((c) => {
          const li = el('li', 'cr-pack' + (c.alone ? ' separate' : ''));
          li.append(
            el('strong', '', c.alone ? 'Land separately' : 'Carrier ' + c.name),
            el('span', '', ' ' + c.prs.map((n) => '#' + n).join(', ')),
          );
          const use = el('button', 'ghost', 'Use for verification');
          use.type = 'button';
          use.onclick = () => {
            $('cr-vprs').value = c.prs.join(' ');
            $('cr-branch').focus();
          };
          li.append(use);
          if (c.why) li.append(el('p', 'hint', c.why));
          if (c.shares && c.shares.length)
            li.append(
              el(
                'p',
                'hint',
                'Shares ' + c.shares.join(', ') + ": the carrier's own full precheck proves them together.",
              ),
            );
          return li;
        }),
      );
      $('cr-trials').replaceChildren(
        ...p.prs.map((x) => {
          const li = el('li', x.clean ? 'ok' : 'bad');
          li.textContent =
            '#' +
            x.n +
            ': ' +
            (x.stackedIn
              ? 'stacked inside #' + x.stackedIn
              : x.clean
                ? 'clean'
                : 'conflicts in ' + x.conflicts.join(', ')) +
            (x.gate ? '; changes how the gate runs (' + x.gateFiles.join(', ') + ')' : '');
          return li;
        }),
      );
      $('cr-shared').replaceChildren(
        ...(p.shared.length
          ? p.shared.map((x) => el('li', '', x.file + ' (' + x.prs.map((n) => '#' + n).join(', ') + ')'))
          : [el('li', 'hint', 'None.')]),
      );
      $('cr-vprs').value = (p.carriers.find((c) => !c.alone) || { prs: [] }).prs.join(' ');
      const bad = p.prs.filter((x) => !x.clean && !x.stackedIn).length;
      if (window.Bot)
        window.Bot.come(
          bad ? 'wrench' : 'cheer',
          p.carriers.length +
            (p.carriers.length === 1 ? ' carrier planned' : ' carriers planned') +
            (bad ? ', ' + bad + ' with conflicts to settle first.' : ', every trial merge clean.'),
          { kind: 'carrier', always: true },
        );
    } catch (err) {
      if (run !== generation || key !== selection()) return;
      $('cr-plan-state').textContent = 'Trial failed';
      $('cr-msg').textContent = String(err);
    }
  }

  // Verifies a carrier branch holds the newest default branch and every carried head, with no conflict markers.
  async function verify(e) {
    e.preventDefault();
    $('cr-msg').textContent = 'Verifying.';
    try {
      const v = await invoke('carrier_run', {
        id: mission(),
        ask: { what: 'verify', branch: $('cr-branch').value.trim(), prs: nums($('cr-vprs').value) },
      });
      $('cr-msg').textContent = v.tight
        ? 'TIGHT: ready for its label.'
        : 'LOOSE: fix each line marked red before the label.';
      if (window.Bot)
        window.Bot.come(
          v.tight ? 'cheer' : 'wrench',
          v.tight ? 'Tight. That carrier is ready for its label.' : 'Loose. The red lines say what to fix first.',
          { kind: 'carrier', always: true },
        );
      $('cr-verdict').replaceChildren(
        ...v.lines.map((l) => el('li', l.ok ? 'ok' : 'bad', (l.ok ? 'ok  ' : 'FAIL  ') + l.words)),
      );
    } catch (err) {
      $('cr-msg').textContent = String(err);
    }
  }

  // Hooks up the two forms and the tab's first look.
  function wire() {
    if (!$('cr-plan')) return;
    $('cr-ai').onclick = askPlanner;
    $('cr-refresh').onclick = () => lookup(false);
    $('cr-more').onclick = () => lookup(true);
    $('cr-search').oninput = drawPulls;
    $('cr-prs').oninput = () => {
      invalidate();
      for (const n of separate) if (!nums($('cr-prs').value).includes(n)) separate.delete(n);
      drawPulls();
    };
    $('cr-plan').addEventListener('submit', plan);
    $('cr-verify').addEventListener('submit', verify);
    $('mission-pick').addEventListener('change', () => {
      invalidate();
      separate.clear();
      pulls = [];
      $('cr-prs').value = '';
      drawPulls();
    });
    document.addEventListener('carriers-open', next);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
