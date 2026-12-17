// TEAM BOARD ACTIONS AND ASK AN AGENT: answering a Team board item from the app (words and a status need no code; a
// decision pick, a go-ahead and a queue move need a fresh 2FA Auth Code), and the toolbar's Ask an agent box, which
// posts a message to one agent with what the owner is looking at (names and ids only, each one removable before
// sending).
// Flow: console-board.js drawTeam puts TeamAct.panel(item) in the drawer and TeamAct.newButton on top; screens hand
// their context with TeamAct.context([...]); Send calls team_post or team_reply in lib.rs, which sign in with the
// vault-held Admin owner; the app emits team-changed and console.js reads the board again. Everything is written with
// textContent; nothing here holds a key.
// Works with: src-tauri/src/lib.rs (team_post, team_reply), ui/console-board.js (drawTeam), ui/index.html (#tb-ask,
// #ask-dlg), ui/crew.js (Crew.runBox), ui/app-start.js (window.DS.openVault), ui/robot.js (Bot.come), ui/app-tours.css
// (.ask), ui/app.css (.ta__*).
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
  // The agents every Mission may talk to, as the bridge names them; the board adds any others it has seen.
  const KNOWN = [
    ['claude-code', 'Claude Code'],
    ['codex', 'Codex'],
    ['antigravity', 'Antigravity CLI (Gemini)'],
    ['lm-studio', 'LM Studio'],
    ['claude', 'Claude (desktop)'],
  ];
  const seen = new Set();
  let extra = []; // context chips the open screen handed over

  // Remembers the parties the board has seen, so Ask an agent can offer them.
  function parties(list) {
    (list || []).forEach((p) => {
      if (p && p !== 'owner' && /^[a-z][a-z0-9-]{1,20}$/.test(p)) seen.add(p);
    });
  }
  // A screen hands what is open on it (a run id, a check name, a pull request) as short chips.
  function context(list, source) {
    context.source = source;
    context.mission = $('mission-pick')?.value;
    extra = (list || [])
      .filter(Boolean)
      .map((x) => String(x).slice(0, 80))
      .slice(0, 4);
  }

  // Turns a refusal into words, with a way to open the vault when that is what is missing.
  function fail(out, e) {
    const t = String(e);
    out.textContent = t;
    if (/Open the key vault/.test(t) && window.DS && window.DS.openVault) {
      const b = el('button', 'ghost', 'Open the vault');
      b.type = 'button';
      b.addEventListener('click', () => window.DS.openVault());
      out.append(' ', b);
    }
  }

  // The 2FA Auth Code box for the answers that need one.
  function codeBox() {
    const l = el('label', 'ta__code', '2FA Auth Code');
    const i = el('input');
    i.inputMode = 'numeric';
    i.maxLength = 6;
    i.autocomplete = 'one-time-code';
    i.placeholder = '6 digits';
    l.append(i);
    return [l, i];
  }

  // The answer box under a board item: words and status, then a decision, a go-ahead or a queue move when they apply.
  function panel(x) {
    const box = el('div', 'ta__box');
    if (!invoke) return box;
    const out = el('p', 'ini__ok');
    out.setAttribute('role', 'status');
    const send = async (reply, code) => {
      out.textContent = 'Sending.';
      try {
        await invoke('team_reply', { id: x.id, reply, code: code || null });
        out.textContent = 'Sent. The agent sees it the next time it checks its messages.';
      } catch (e) {
        fail(out, e);
      }
    };
    box.append(el('strong', '', 'Answer it'));
    const ta = el('textarea');
    ta.rows = 3;
    ta.maxLength = 3000;
    ta.placeholder = 'Your words to ' + (x.from === 'owner' ? x.to : x.from) + '. Never a key or a password.';
    const st = el('select');
    [
      ['', 'Keep the status'],
      ['acknowledged', 'Seen it'],
      ['working', 'Working on it'],
      ['ready', 'Ready'],
      ['resolved', 'Done, close it'],
    ].forEach(([v, t]) => {
      const o = el('option', '', t);
      o.value = v;
      st.append(o);
    });
    const go = el('button', 'go', 'Send the answer');
    go.type = 'button';
    go.addEventListener('click', () => {
      if (!ta.value.trim() && !st.value) {
        out.textContent = 'Write something or pick a status first.';
        return;
      }
      send({ words: ta.value.trim(), status: st.value || null });
    });
    const r1 = el('div', 'ta__row');
    r1.append(st, go);
    box.append(ta, r1);

    const waiting = x.approval && x.approval.state === 'waiting';
    const decide = x.type === 'decision' && (x.options || []).length && !x.decision;
    const queued = x.type === 'work' && x.status !== 'resolved';
    if (waiting || decide || queued) {
      const [cl, ci] = codeBox();
      const need = () => {
        const c = ci.value.trim();
        if (!/^\d{6}$/.test(c)) {
          out.textContent = 'Type the 6-digit 2FA Auth Code from your authenticator app first.';
          ci.focus();
          return null;
        }
        return c;
      };
      box.append(
        el('p', 'hint', 'These need your 2FA Auth Code, because they let an agent act or change the order of work.'),
        cl,
      );
      if (decide) {
        let pick = null;
        const row = el('div', 'ta__row');
        x.options.forEach((o, i) => {
          const b = el('button', 'ta__opt');
          b.type = 'button';
          b.setAttribute('aria-pressed', 'false');
          b.append(
            el('span', '', o.label + (x.recommended === i ? ' (recommended)' : '')),
            el('small', '', o.consequence || ''),
          );
          b.addEventListener('click', () => {
            pick = i;
            row.querySelectorAll('.ta__opt').forEach((y) => y.setAttribute('aria-pressed', y === b ? 'true' : 'false'));
          });
          row.append(b);
        });
        const d = el('button', 'go', 'Decide');
        d.type = 'button';
        d.addEventListener('click', () => {
          if (pick == null) {
            out.textContent = 'Pick one of the options first.';
            return;
          }
          const c = need();
          if (c) send({ words: ta.value.trim(), choice: pick }, c);
        });
        box.append(row, d);
      }
      if (waiting) {
        const row = el('div', 'ta__row');
        const y = el('button', 'go', 'Go ahead');
        y.type = 'button';
        const n = el('button', 'ghost', 'Not now');
        n.type = 'button';
        y.addEventListener('click', () => {
          const c = need();
          if (c) send({ words: ta.value.trim(), goAhead: true }, c);
        });
        n.addEventListener('click', () => {
          const c = need();
          if (c) send({ words: ta.value.trim(), goAhead: false }, c);
        });
        row.append(el('span', 'hint', 'This item waits for you before the agent may act: '), y, n);
        box.append(row);
      }
      if (queued) {
        const row = el('div', 'ta__row');
        row.append(el('span', 'hint', 'Its place in the work queue: '));
        [
          ['top', 'To the top'],
          ['up', 'Up one'],
          ['down', 'Down one'],
          ['bottom', 'To the bottom'],
        ].forEach(([p, t]) => {
          const b = el('button', 'ghost', t);
          b.type = 'button';
          b.addEventListener('click', () => {
            const c = need();
            if (c) send({ place: p }, c);
          });
          row.append(b);
        });
        box.append(row);
      }
    }
    box.append(out);
    if (window.Crew) box.append(window.Crew.runBox(x));
    return box;
  }

  // The Team board's own New message button, which opens Ask an agent with nothing extra attached.
  function newButton() {
    const b = el('button', 'go', 'New message');
    b.type = 'button';
    b.addEventListener('click', () => open(true));
    return b;
  }

  // Opens Ask an agent with the Mission, the screen and whatever the screen handed over.
  function open(bare) {
    const dlg = $('ask-dlg');
    if (!dlg) return;
    const to = $('ask-to');
    const was = to.value;
    to.textContent = '';
    const all = KNOWN.slice();
    seen.forEach((p) => {
      if (!all.some(([v]) => v === p)) all.push([p, p]);
    });
    all.forEach(([v, t]) => {
      const o = el('option', '', t);
      o.value = v;
      to.append(o);
    });
    if (was) to.value = was;
    const chips = [];
    const m = $('mission-pick');
    const mt = m && m.selectedOptions[0] ? m.selectedOptions[0].textContent.trim() : '';
    if (mt) chips.push('Mission: ' + mt);
    const v = $('view-title');
    if (v && v.textContent.trim()) chips.push('Screen: ' + v.textContent.trim());
    if (!bare && context.source?.getClientRects().length && context.mission === m?.value) chips.push(...extra);
    const ul = $('ask-chips');
    ul.textContent = '';
    chips.forEach((c) => {
      const li = el('li');
      const b = el('button', '', c);
      b.type = 'button';
      b.setAttribute('aria-label', 'Take off: ' + c);
      b.addEventListener('click', () => li.remove());
      li.append(b);
      ul.append(li);
    });
    $('ask-out').textContent = '';
    dlg.showModal();
    $('ask-title').focus();
  }

  // Sends the Ask an agent message to the board.
  async function submit(e) {
    e.preventDefault();
    const out = $('ask-out');
    const title = $('ask-title').value.trim();
    if (!title) {
      out.textContent = 'Give it a one-line title.';
      return;
    }
    const ctx = [...$('ask-chips').querySelectorAll('button')].map((b) => b.textContent);
    $('ask-send').disabled = true;
    out.textContent = 'Sending.';
    try {
      await invoke('team_post', {
        post: {
          to: $('ask-to').value,
          kind: $('ask-kind').value,
          tier: Number($('ask-tier').value),
          title,
          body: $('ask-body').value,
          context: ctx,
        },
      });
      $('ask-title').value = '';
      $('ask-body').value = '';
      $('ask-dlg').close();
      if (window.Bot)
        window.Bot.come(
          'thumb',
          'Sent to ' + $('ask-to').selectedOptions[0].textContent + '. Its answer shows on the Team board.',
          { kind: 'ask-sent', from: 'wave' },
        );
    } catch (err) {
      fail(out, err);
    } finally {
      $('ask-send').disabled = false;
    }
  }

  // Wires the toolbar button and the dialog once the page is ready.
  function wire() {
    const b = $('tb-ask');
    if (!b) return;
    if (!invoke || new URLSearchParams(location.search).get('pop')) {
      b.hidden = true;
      return;
    }
    b.addEventListener('click', () => open(false));
    $('ask-form').addEventListener('submit', submit);
    $('ask-close').addEventListener('click', () => $('ask-dlg').close());
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
  window.TeamAct = { panel, newButton, context, parties, open };
})();
