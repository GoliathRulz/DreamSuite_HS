// THE RULES STUDIO (Phase 2): rule notes on the Rules screen. Feedback tells your AI how to keep a rule; a change
// proposes new wording that your AI makes as a reviewed pull request. A loosen waits at "Needs you" until you approve
// it. Every save and answer takes a 2FA Auth Code.
// Flow: linetab "rules" -> load -> rule_note_list for the mission on board -> draw; Feedback / Propose a change on an
// open rule (app.js) -> window.RuleStudio.open(rule, kind) -> the form -> rule_note_add; the answer row ->
// rule_note_act.
// Works with: src-tauri/src/rulenotes.rs and lib.rs (rule_note_* commands), ui/app.js (the rules list, DS_PAGER),
// ui/missions.js (the mission picker), ui/samstage.js (m-rstudio), ui/robot.js.
(() => {
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  if (!invoke || !$('rs')) return;
  // A popped-out Rules window only reads: notes are written in the main window, where the 2FA Auth Code is asked.
  if (new URLSearchParams(location.search).get('pop')) {
    $('rs').hidden = true;
    return;
  }
  let mission = '';
  let notes = [];
  let rules = [];
  const page = { page: 0, size: 20 };
  const SAYS = {
    open: 'Open',
    'needs-owner': 'Needs you',
    approved: 'Approved',
    applied: 'Applied',
    dropped: 'Dropped',
  };
  const show = new Set(['open', 'needs-owner', 'approved']);
  const WAY = { tighten: 'tightens', reword: 'rewords', loosen: 'loosens' };

  // Makes an element with a class and plain text, never HTML.
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  // A short local date and time for a stored time.
  function when(at) {
    const d = new Date(at);
    return isNaN(d) ? at : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  // The mission on board, from the toolbar picker that missions.js fills.
  function current() {
    const p = $('mission-pick');
    return p ? p.value : '';
  }
  // Sends the robot in with one line.
  function bot(pose, text) {
    if (window.Bot && text) window.Bot.come(pose, text, { kind: 'rstudio', always: true, from: 'wave' });
  }

  // Loads the kit's rules for the picker and the mission's notes, then draws.
  async function load() {
    mission = current();
    $('rs-msg').textContent = '';
    $('rs-mission').textContent =
      (($('mission-pick') && $('mission-pick').selectedOptions[0]) || {}).textContent || 'this mission';
    if (!rules.length) {
      try {
        const r = await invoke('kit_rules');
        rules = r.areas.flatMap((a) => a.rules.map((x) => ({ id: x.id, title: x.title })));
        fillRules();
      } catch (e) {
        $('rs-msg').textContent = String(e);
      }
    }
    if (!mission) {
      notes = [];
      draw();
      $('rs-msg').textContent =
        'Board a mission in the Hangar first: rule notes are kept in the mission, where its AI reads them.';
      return;
    }
    try {
      notes = await invoke('rule_note_list', { id: mission });
    } catch (e) {
      notes = [];
      $('rs-msg').textContent = String(e);
    }
    draw();
    const wait = notes.filter((n) => n.status === 'needs-owner').length;
    if (wait)
      bot(
        'scan',
        wait +
          ' loosen' +
          (wait === 1 ? ' waits' : 's wait') +
          ' on your approval in the Rules studio. Your AI will not start ' +
          (wait === 1 ? 'it' : 'them') +
          ' before you approve.',
      );
  }

  // Fills the rule picker: every kit rule, then "a new rule".
  function fillRules() {
    const s = $('rs-rule');
    s.replaceChildren();
    rules.forEach((r) => {
      const o = el('option', '', r.id + ': ' + r.title);
      o.value = r.id;
      s.append(o);
    });
    const o = el('option', '', 'A new rule');
    o.value = 'new';
    s.append(o);
  }

  // Draws the state filters, the count and the notes, newest first, 20 a page.
  function draw() {
    const f = $('rs-show');
    f.replaceChildren(
      ...Object.keys(SAYS).map((k) => {
        const b = el('button', 'fchip');
        b.type = 'button';
        b.setAttribute('aria-pressed', String(show.has(k)));
        b.textContent = SAYS[k] + ' ' + notes.filter((n) => n.status === k).length;
        b.addEventListener('click', () => {
          if (show.has(k)) show.delete(k);
          else show.add(k);
          page.page = 0;
          draw();
        });
        return b;
      }),
    );
    const wait = notes.filter((n) => n.status === 'needs-owner').length;
    const open = notes.filter((n) => n.status === 'open' || n.status === 'approved').length;
    $('rs-n').textContent = wait
      ? wait + ' need' + (wait === 1 ? 's' : '') + ' you'
      : open
        ? open + ' with your AI'
        : 'Nothing open';
    const list = notes
      .filter((n) => show.has(n.status))
      .slice()
      .reverse();
    const [a, z] = window.DS_PAGER
      ? window.DS_PAGER($('rs-pager'), list.length, page, draw, 'rule notes')
      : [0, list.length];
    const ol = $('rs-list');
    if (!list.length) {
      ol.replaceChildren(el('li', 'hint', notes.length ? 'None in the states picked.' : 'No rule notes yet.'));
      return;
    }
    ol.replaceChildren(
      ...list.slice(a, z).map((n) => {
        const li = el('li', 'ct');
        li.dataset.state = n.status === 'needs-owner' ? 'needs-you' : n.status;
        const what = n.kind === 'feedback' ? 'Feedback' : 'Change, ' + (WAY[n.way] || n.way);
        const head = el('div', 'ct__head');
        head.append(
          el('span', 'pill', SAYS[n.status] || n.status),
          el('strong', '', n.rule + (n.rule_title ? ': ' + n.rule_title : ': a new rule')),
          el('span', 'hint', when(n.at)),
        );
        const dl = el('dl', 'ct__facts');
        [
          ['Kind', what],
          [n.kind === 'feedback' ? 'Feedback' : 'Why', n.words],
          ['New wording', n.wording],
        ].forEach(([k, v]) => {
          if (v) dl.append(el('dt', '', k), el('dd', '', v));
        });
        const hist = el('details', 'ct__hist');
        hist.append(el('summary', '', 'History (' + n.history.length + ')'));
        const hl = el('ol');
        n.history.forEach((h) =>
          hl.append(el('li', '', when(h.at) + ': ' + h.what + (h.words ? ', "' + h.words + '"' : ''))),
        );
        hist.append(hl);
        li.append(head, dl, act(n), hist);
        return li;
      }),
    );
  }

  // The answer row for one note: the moves its state allows, words, and the 2FA Auth Code.
  function act(n) {
    const change = n.kind === 'change';
    const moves =
      {
        open: change
          ? [
              ['applied', 'Mark applied'],
              ['dropped', 'Drop'],
            ]
          : [['dropped', 'Close']],
        'needs-owner': [
          ['approved', 'Approve the loosen'],
          ['dropped', 'Drop'],
        ],
        approved: [
          ['applied', 'Mark applied'],
          ['dropped', 'Drop'],
        ],
        applied: [['open', 'Reopen']],
        dropped: [['open', 'Reopen']],
      }[n.status] || [];
    const f = el('form', 'form ct__act');
    const words = el('input');
    words.maxLength = 600;
    words.placeholder = n.status === 'needs-owner' ? 'Why you approve or drop it' : 'Words for the record (optional)';
    const wl = el('label', 'ct__words', 'Your words');
    wl.append(words);
    const code = el('input');
    code.inputMode = 'numeric';
    code.autocomplete = 'one-time-code';
    code.maxLength = 6;
    code.placeholder = '123456';
    const cl = el('label', '', '2FA Auth Code');
    cl.append(code);
    f.append(wl, cl);
    moves.forEach(([to, label], i) => {
      const b = el('button', i ? 'ghost' : '', label);
      b.type = 'button';
      b.addEventListener('click', async () => {
        $('rs-msg').textContent = 'Saving.';
        try {
          notes = await invoke('rule_note_act', { id: mission, note: n.id, to, words: words.value, code: code.value });
          $('rs-msg').textContent = label + ': saved.';
          draw();
          bot(
            to === 'approved' ? 'thumb' : 'cheer',
            to === 'approved'
              ? 'Approved. Your AI may now make this loosen as a reviewed pull request.'
              : label + ": saved in the note's history.",
          );
        } catch (e) {
          code.value = '';
          $('rs-msg').textContent = String(e);
        }
      });
      f.append(b);
    });
    f.addEventListener('submit', (e) => e.preventDefault());
    return f;
  }

  // Shows the parts of the form the kind and way need.
  function shape() {
    const change = $('rs-kind').value === 'change';
    document.querySelector('.rs-way').hidden = !change;
    document.querySelector('.rs-wording').hidden = !change;
    $('rs-wording').required = change;
    $('rs-words-l').textContent = change ? 'Why the rule should change' : 'What your AI should do differently';
    $('rs-words').placeholder = change
      ? 'Inferred claims slipped through review twice this week.'
      : 'You keep calling work done before the phone check. Run it every time.';
  }

  // Opens the form for one rule and kind (from a rule's own buttons or the Write button).
  function open(rule, kind) {
    $('rs-new').hidden = false;
    if (rule) $('rs-rule').value = rule;
    $('rs-kind').value = kind || 'feedback';
    shape();
    $('rs').scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
    $('rs-words').focus();
  }
  window.RuleStudio = { open };

  $('rs-kind').addEventListener('change', shape);
  $('rs-way').addEventListener('change', () => {
    if ($('rs-way').value === 'loosen')
      $('rs-msg').textContent =
        'A loosen is saved as Needs you: approve it with a 2FA Auth Code before your AI may start it.';
  });
  $('rs-new-open').addEventListener('click', () => open('', 'feedback'));
  $('rs-new-cancel').addEventListener('click', () => {
    $('rs-new').hidden = true;
  });
  $('rs-new').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!mission) {
      $('rs-msg').textContent = 'Board a mission in the Hangar first.';
      return;
    }
    const change = $('rs-kind').value === 'change';
    const draft = {
      rule: $('rs-rule').value,
      kind: $('rs-kind').value,
      way: change ? $('rs-way').value : '',
      words: $('rs-words').value,
      wording: change ? $('rs-wording').value : '',
    };
    $('rs-msg').textContent = 'Saving.';
    try {
      notes = await invoke('rule_note_add', { id: mission, draft, code: $('rs-code').value });
      $('rs-new').reset();
      $('rs-new').hidden = true;
      shape();
      draw();
      const loosen = draft.way === 'loosen';
      $('rs-msg').textContent = loosen
        ? 'Saved as Needs you. Approve it below when you are sure.'
        : "Saved. Your AI reads it in the mission's .dreamsuite/RULE-NOTES.md.";
      bot(
        loosen ? 'scan' : 'thumb',
        loosen
          ? 'Saved. A loosen waits for your approval; your AI will not start it before then.'
          : 'Saved for your AI. Tell it to read .dreamsuite/RULE-NOTES.md in the mission.',
      );
    } catch (err) {
      $('rs-code').value = '';
      $('rs-msg').textContent = String(err);
    }
  });
  document.querySelectorAll('#rs [data-train]').forEach((b) =>
    b.addEventListener('click', () => {
      if (window.SamStage && window.SamStage.train) window.SamStage.train(b.dataset.train);
    }),
  );
  document.addEventListener('linetab', (e) => {
    if (e.detail === 'rules') load();
  });
  if ($('mission-pick'))
    $('mission-pick').addEventListener('change', () => {
      if (!$('rs').closest('[hidden]')) load();
    });
})();
