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
    const alone = nums($('cr-alone').value);
    $('cr-msg').textContent =
      'Trial merging ' + prs.length + ' pull requests. This fetches their heads; nothing is merged onto a branch.';
    try {
      const p = await invoke('carrier_run', { id: mission(), ask: { what: 'plan', prs, alone } });
      $('cr-msg').textContent = '';
      $('cr-out').hidden = false;
      $('cr-list').replaceChildren(
        ...p.carriers.map((c) => {
          const li = el('li', 'cr' + (c.alone ? ' cr--alone' : ''));
          li.append(
            el('strong', '', c.alone ? 'Alone' : 'Carrier ' + c.name),
            el('span', '', ' ' + c.prs.map((n) => '#' + n).join(', ')),
          );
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
    $('cr-plan').addEventListener('submit', plan);
    $('cr-verify').addEventListener('submit', verify);
    document.addEventListener('carriers-open', next);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
