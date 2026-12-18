// THE REQUIRED SETUP WIZARD. One popup covers the app while a required setup step is left. Each page says in one line
// what it is and why, the robot explains, and the app does the work: the owner only creates the vault, types 2FA Auth
// Codes and presses GitHub's own buttons. AI roles are optional.
// Flow: app.js check calls Wizard.need(steps) after every status read; the wizard picks the first page not done, and
// each action calls one command and then DS.check again, which redraws it or closes it once everything is done.
// Works with: ui/app-start.js (window.DS: openVault, check, go), lib.rs commands setup_run, admin_owner_setup,
// move_import (moving from another PC, on the vault page), admin_runner_key, mission_repo_new, mission_repo_set,
// mission_repo_page, mission_first_push, mission_label_make, setup_fix_open, vault_set, agent_connect_view,
// agent_connect; ui/app-tours.css (.wiz*). Every value the page sends is a name, a code or a typed key.
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const SETUP_IDS = ['machine', 'install', 'project', 'tiles', 'runner', 'devices', 'proof'];
  const PAGES = [
    { id: 'vault', title: 'Your key vault' },
    { id: 'setup', title: 'Set up your project' },
    { id: 'owner', title: 'Your Admin' },
    { id: 'agents', title: 'Your AI helpers' },
    { id: 'github', title: 'Put it on GitHub' },
    { id: 'settings', title: 'GitHub settings' },
  ];
  let dlg = null;
  let body = null;
  let rail = null;
  let steps = [];
  let busy = false;
  let agentsSeen = false;
  let ownerTried = false;
  let shown = null;
  let closed = false;
  // True while a finished page waits for its Next: the app's status reads then leave it as it is, so the results stay
  // on screen until the person presses Next (they used to jump to the next page by themselves).
  let holding = false;
  // Set when GitHub says the saved key cannot see the repository: the key part opens again to take a new one.
  let keyRedo = false;

  // Makes one element with an optional class and text.
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  // Makes a button with its label and click action.
  function btn(label, cls, act) {
    const b = el('button', cls || '', label);
    b.type = 'button';
    b.addEventListener('click', act);
    return b;
  }
  // Makes the labelled 2FA Auth Code box every protected action uses.
  function codeBox() {
    const l = el('label', 'wiz__code', '2FA Auth Code');
    const i = el('input');
    i.inputMode = 'numeric';
    i.maxLength = 6;
    i.pattern = '[0-9]{6}';
    i.autocomplete = 'one-time-code';
    l.append(i);
    return { label: l, input: i };
  }
  // The state of one kit step by its id ('todo' when the kit did not list it).
  function stateOf(id) {
    const s = steps.find((x) => x.id === id);
    if (id === 'proof' && proofLater() && (!s || s.state === 'todo')) return 'later';
    return s ? s.state : 'todo';
  }
  // A WAY THROUGH: when only the proof is left and it failed, the owner may use the app now; the proof stays on Home's
  // What needs you until it passes, and a pass clears this.
  function proofLater() {
    try {
      return localStorage.getItem('ds.proofLater') === '1';
    } catch {
      return false;
    }
  }
  // True while a page still has work the owner must finish.
  async function pageLeft(id) {
    if (window.Solo?.active && window.Solo.optional(id)) return false;
    if (id === 'vault') {
      try {
        const v = await invoke('vault_status');
        return !(v.exists && v.open);
      } catch {
        return true;
      }
    }
    if (id === 'setup') return SETUP_IDS.some((x) => stateOf(x) === 'todo');
    if (id === 'owner') return stateOf('owner') === 'todo';
    if (id === 'agents') return !agentsSeen && !localStorage.getItem('ds.wiz.agents');
    if (id === 'github') {
      if (stateOf('github') !== 'todo') return false;
      const f = await githubFacts();
      return !(f.m && f.repo && f.hasKey && f.pushed);
    }
    if (id === 'settings') return stateOf('github') === 'todo';
    return false;
  }
  // True when every required step is done (AI roles never count).
  function allDone() {
    return (
      steps.length > 0 && steps.every((x) => x.state === 'done' || x.id === 'ai' || (x.id === 'proof' && proofLater()))
    );
  }

  // Builds the popup once: the robot, the step rail on the left and the page on the right.
  function make() {
    dlg = el('dialog', 'about vault wiz');
    dlg.id = 'wiz-dlg';
    dlg.setAttribute('aria-labelledby', 'wiz-h');
    // Close for now: Esc or the button puts it away; the screens past setup stay hidden until it is done, and Finish
    // setup in the top bar brings it back. Never while an action is running.
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      if (!busy) closeForNow();
    });
    const head = el('div', 'about__head wiz__head');
    const img = el('img', 'wiz__bot');
    img.src = 'bot/wave.webp';
    img.alt = '';
    img.width = 72;
    img.height = 72;
    const ht = el('div');
    const h = el('h2', '', "Let's get you set up");
    h.id = 'wiz-h';
    ht.append(h, el('p', 'tl', 'In short: a few minutes, the app does the work, you only do the security parts.'));
    const acts = el('div', 'wiz__acts');
    acts.append(
      btn('Play the demo', 'ghost', () => {
        if (busy) return;
        closeForNow();
        if (window.Tour) window.Tour.start(null, 'first');
      }),
      btn('Close for now', 'ghost', () => {
        if (!busy) closeForNow();
      }),
    );
    head.append(img, ht, acts);
    rail = el('ol', 'wiz__rail');
    body = el('div', 'wiz__body');
    const main = el('div', 'wiz__main');
    main.append(rail, body);
    dlg.append(head, main);
    document.body.append(dlg);
  }
  // Sets the robot's picture for the page (wave, wrench, thumb, cheer, scan).
  function pose(p) {
    const i = dlg.querySelector('.wiz__bot');
    if (i) i.src = 'bot/' + p + '.webp';
  }
  // Draws the step rail with done, now and next marks.
  async function drawRail(now) {
    rail.replaceChildren();
    for (const p of PAGES) {
      if (window.Solo?.active && window.Solo.optional(p.id)) continue;
      const left = await pageLeft(p.id);
      const li = el('li', 'wiz__step' + (p.id === now ? ' is-now' : left ? '' : ' is-done'), p.title);
      if (!left && p.id !== now) li.prepend(el('span', 'wiz__tick', '✓ '));
      rail.append(li);
    }
  }
  // Starts one page: its title, its one-line summary and the robot's words.
  function page(title, short, robot) {
    body.replaceChildren();
    body.append(el('h3', 'wiz__h', title), el('p', 'tl', 'In short: ' + short));
    if (robot) {
      const say = el('p', 'wiz__say');
      say.append(el('strong', '', 'Robot: '), document.createTextNode(robot));
      body.append(say);
    }
  }
  // Shows a line of status, good or bad, under the page.
  function status(text, bad) {
    let s = body.querySelector('.wiz__status');
    if (!s) {
      s = el('p', 'wiz__status');
      s.setAttribute('role', 'status');
      body.append(s);
    }
    s.textContent = text;
    s.classList.toggle('is-bad', !!bad);
    s.hidden = !text;
  }
  // Runs one action with the buttons held, then asks the app for its state again.
  async function run(b, label, fn) {
    if (busy) return;
    busy = true;
    const was = b.textContent;
    b.disabled = true;
    b.textContent = label;
    status('');
    try {
      await fn();
    } catch (err) {
      status(String(err), true);
      pose('scan');
    } finally {
      busy = false;
      b.disabled = false;
      b.textContent = was;
    }
  }
  // A Next button once a page's work is done: it takes the owner to the next page with work left. Pages never jump on
  // their own, so the results stay readable first.
  function nextRow(label) {
    holding = true;
    const row = el('div', 'about__actions wiz__next');
    const b = btn(label, 'go', () => {
      if (!busy) show();
    });
    row.append(b);
    body.append(row);
    b.focus();
  }
  // Refreshes the kit's steps and redraws (or closes) the wizard.
  async function refresh() {
    if (window.DS) await window.DS.check();
  }

  // PAGE 1: the key vault. Its own popup opens on top; closing it brings this page back.
  async function vaultPage() {
    let v = { exists: false, open: false };
    try {
      v = await invoke('vault_status');
    } catch {
      /* treated as no vault */
    }
    page(
      'Your key vault',
      v.exists
        ? 'open your vault so the app can keep going.'
        : 'make a locked box for your keys, guarded by a code from your phone.',
      v.exists
        ? 'Your vault is shut. Unlock it with your passphrase (or Windows Hello) and the 2FA Auth Code from your authenticator app.'
        : 'First, a safe for your keys. You pick a passphrase, then scan a picture with an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password...). From then on, anything risky asks for the 6-digit code it shows. Nobody, not even an AI, can use your keys without it.',
    );
    const ul = el('ul', 'wiz__list');
    [
      'A passphrase you will remember (12 characters or more).',
      'An authenticator app on your phone.',
      'Write down the recovery codes it shows and keep them somewhere safe.',
    ].forEach((t) => ul.append(el('li', '', t)));
    if (!v.exists) body.append(ul);
    const b = btn(v.exists ? 'Unlock my vault' : 'Make my vault', 'go', () => {
      if (window.DS) window.DS.openVault();
    });
    body.append(el('div', 'about__actions'));
    body.lastChild.append(b);
    if (!v.exists) {
      // Moving from another PC: open the move file instead of making a new vault (lib.rs move_import).
      const mv = el('details', 'wiz__move');
      mv.append(el('summary', '', 'Moving from another PC? Open your move file instead'));
      const pass = el('input');
      pass.type = 'password';
      pass.maxLength = 256;
      pass.autocomplete = 'off';
      const lab = el('label', '', 'Move passphrase ');
      lab.append(pass);
      const say = el('p', 'hint');
      say.setAttribute('role', 'status');
      const go = btn('Open the move file', 'ghost', async () => {
        const p = pass.value;
        pass.value = '';
        say.textContent = 'Opening the move file.';
        try {
          const ids = await invoke('move_import', { pass: p });
          if (ids) {
            say.textContent =
              'Moved in. Now unlock your vault with your usual passphrase and 2FA Auth Code; your ' +
              ids.length +
              ' Missions come in from Settings, Move to a new PC.';
            vaultPage();
          } else say.textContent = 'Nothing opened.';
        } catch (e) {
          say.textContent = String(e);
        }
      });
      mv.append(lab, go, say);
      body.append(mv);
    }
    b.focus();
  }
  // Sends the robot to watch the vault popup: once it closes, the wizard checks again.
  function watchVault() {
    const v = document.getElementById('vault-dlg');
    if (v && !v.dataset.wiz) {
      v.dataset.wiz = '1';
      v.addEventListener('close', () => {
        if (dlg && dlg.open) refresh();
      });
    }
  }

  // The project name the setup uses: the Mission on board, else the workspace folder's name.
  async function projectName() {
    try {
      const l = await invoke('missions_list');
      const m = l && l.missions.find((x) => x.id === l.current);
      if (m) return m.name.slice(0, 80);
    } catch {
      /* no missions yet */
    }
    try {
      const s = await invoke('engine_status');
      return (String(s.workspace).split(/[\\/]/).filter(Boolean).pop() || 'My project').slice(0, 80);
    } catch {
      return 'My project';
    }
  }
  // The setup job the wizard sends: the owner's answers are the easy defaults (checks on GitHub's machines, proof on).
  async function job(github) {
    return {
      project: await projectName(),
      branch: 'main',
      marker: '',
      runner: 'hosted',
      proof: true,
      github: !!github,
    };
  }

  // PAGE 2: "Set it all up for me": one code and the app installs the kit, makes the project, and runs the proof.
  async function setupPage() {
    page(
      'Set up your project',
      'one code and the app does the rest. It takes a few minutes.',
      'I install the harness, make your project folder, turn on its tiles, pick where checks run and run a first proof that it all works. You just type the code.',
    );
    const left = steps.filter((x) => SETUP_IDS.includes(x.id) && x.state === 'todo').map((x) => x.title);
    const todo = el('ul', 'wiz__list');
    left.forEach((t) => todo.append(el('li', '', t)));
    todo.hidden = !left.length;
    body.append(todo);
    const solo = el('input');
    solo.type = 'checkbox';
    solo.id = 'wiz-solo';
    const choice = el(
      'label',
      'wiz__solo',
      ' Solo / Localhost only. Build and preview on this PC without Admin, GitHub or a paid server. Cloud AI can still cost money.',
    );
    choice.prepend(solo);
    choice.hidden = true;
    body.append(choice);
    window.Solo?.available().then((ok) => {
      choice.hidden = !ok;
      solo.checked = ok && window.Solo.active;
    });
    const c = codeBox();
    // Live progress: the bar fills step by step, the line under it says what runs now (the proof counts its seconds),
    // and each result lands in the list as it comes.
    const prog = el('div', 'wiz__prog');
    prog.hidden = true;
    const bar = el('div', 'wiz__bar wiz__bar--steps');
    const fill = el('span');
    bar.append(fill);
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', 'Setup progress');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    const now = el('p', 'hint wiz__now');
    now.setAttribute('aria-live', 'polite');
    prog.append(bar, now);
    const did = el('ol', 'wiz__did');
    const setFill = (n, of) => {
      const pct = Math.max(4, Math.min(100, Math.round((100 * n) / Math.max(1, of))));
      fill.style.width = pct + '%';
      bar.setAttribute('aria-valuenow', String(pct));
    };
    let curTitle = '';
    const onProgress = (e) => {
      const p = e && e.payload;
      if (!p || !p.at) return;
      const a = p.at;
      if (p.kind === 'step') {
        curTitle = a.title;
        setFill(a.n - 1, a.of);
        now.textContent =
          'Now: ' +
          a.title +
          ' (step ' +
          a.n +
          ' of ' +
          a.of +
          ')' +
          (a.id === 'proof' ? '. The kit runs its own checks on this computer; this takes a minute or two.' : '...');
      } else if (p.kind === 'did') {
        setFill(a.n, a.of);
        did.append(el('li', a.ok ? 'ok' : 'bad', (a.ok ? '✓ ' : '✗ ') + a.what));
      } else if (p.kind === 'tick') {
        now.textContent =
          'Now: ' +
          curTitle +
          ', ' +
          a.secs +
          ' seconds so far. The kit runs its own checks on this computer; this takes a minute or two.';
      }
    };
    const go = btn('Set it all up for me', 'go', () =>
      run(go, 'Setting it up...', async () => {
        const code = c.input.value.trim();
        c.input.value = '';
        if (!/^[0-9]{6}$/.test(code)) throw new Error('Type the 6-digit 2FA Auth Code from your authenticator app.');
        pose('wrench');
        did.replaceChildren();
        setFill(0, 1);
        now.textContent = 'Starting...';
        prog.hidden = false;
        // While it runs, the list of what is left and the preflight give way to the live progress, kept in view. The
        // code box and the button step aside too; they come back only when a retry needs a new code.
        todo.hidden = true;
        pre.hidden = true;
        row.hidden = true;
        prog.scrollIntoView({ block: 'nearest' });
        status('Working. Leave this open; it takes a few minutes.');
        const L = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
        const stop = L ? await L('setup-progress', onProgress) : null;
        let r;
        try {
          const plan = await job(false);
          const local = window.Solo?.prototype || (solo.checked && !choice.hidden);
          if (local) {
            if (!window.Solo.prototype && !(await window.Solo.available()))
              throw Error('Check your Admin link before choosing Solo.');
            plan.runner = 'local';
          }
          solo.disabled = true;
          r = await invoke('setup_run', { job: plan, code });
          if (local && !r.did.some((x) => !x.ok && x.id !== 'proof')) await window.Solo.remember();
        } catch (err) {
          row.hidden = false;
          throw err;
        } finally {
          solo.disabled = false;
          if (stop) stop();
        }
        did.replaceChildren();
        r.did.forEach((d) => did.append(el('li', d.ok ? 'ok' : 'bad', (d.ok ? '✓ ' : '✗ ') + d.what)));
        document.dispatchEvent(new Event('missions-changed'));
        const bad = r.did.filter((d) => !d.ok);
        setFill(1, 1);
        now.textContent = bad.length ? '' : 'All done.';
        if (bad.length) {
          pose('scan');
          row.hidden = false;
          const onlyProof = bad.every((d) => d.id === 'proof');
          status(
            bad.length +
              (bad.length === 1 ? ' step' : ' steps') +
              ' did not finish (marked ✗ above); the app already tried the fixes it knows. Every step that passed is kept: type a new 2FA Auth Code and press Set it all up for me again to try the rest.' +
              (onlyProof
                ? " Your project is set up; only the kit's own self-check failed on this computer, so you can start using DreamSuite now and run the proof again later from Home."
                : ' If it fails the same way, press Copy the details and send them to your agent or to us.'),
            true,
          );
          copyRow(r, onlyProof);
        } else {
          try {
            localStorage.removeItem('ds.proofLater');
          } catch {
            /* nothing kept */
          }
          pose('thumb');
          status('Your project is set up.');
        }
        const st = body.querySelector('.wiz__status');
        if (st) st.scrollIntoView({ block: 'nearest' });
        await refresh();
        if (!bad.length) nextRow(window.Solo?.active ? 'Next: Your AI helpers' : 'Next: Your Admin');
      }),
    );
    const row = el('div', 'about__actions');
    row.append(c.label, go);
    // PREFLIGHT (preflight.rs): what this computer needs, checked before anything runs, each gap with its fix. A gap
    // that would fail setup holds the button until it is fixed; a warning only says so.
    const pre = el('ul', 'wiz__pre');
    pre.setAttribute('aria-label', 'Before setup');
    // Asks the app for the checks again and draws each one with its fix.
    async function preflight() {
      let list;
      try {
        list = await invoke('setup_preflight');
      } catch {
        list = [];
      }
      pre.replaceChildren();
      list.forEach((k) => {
        const li = el('li', 'wiz__pre-' + k.state);
        li.append(el('span', '', (k.state === 'ok' ? '✓ ' : k.state === 'warn' ? '⚠ ' : '✗ ') + k.say));
        if (k.fix === 'git-install')
          li.append(
            btn('Install Git for me', 'go', () =>
              run(go, 'Installing Git...', async () => {
                const code = c.input.value.trim();
                c.input.value = '';
                if (!/^[0-9]{6}$/.test(code))
                  throw new Error('Type the 6-digit 2FA Auth Code first, then press Install Git for me.');
                pose('wrench');
                status("Installing Git with Windows' own installer (winget). This takes a minute or two.");
                status(await invoke('setup_fix_git', { code }));
                await preflight();
              }),
            ),
            btn('Open the Git download page', 'ghost', () =>
              invoke('setup_fix_open', { which: 'git' }).catch((e) => status(String(e), true)),
            ),
          );
        else if (k.fix === 'git-page')
          li.append(
            btn('Open the Git download page', 'ghost', () =>
              invoke('setup_fix_open', { which: 'git' }).catch((e) => status(String(e), true)),
            ),
          );
        else if (k.fix === 'workspace') li.append(btn('Pick another workspace', 'ghost', () => closeForNow()));
        pre.append(li);
      });
      const stop = list.some((k) => k.state === 'stop');
      go.disabled = stop;
      go.title = stop ? 'Fix the item marked ✗ first' : '';
      if (stop) {
        const again = btn('Check again', 'ghost', preflight);
        const li = el('li');
        li.append(again);
        pre.append(li);
      }
    }
    body.append(pre, row, prog, did);
    preflight();
    // A Copy the details button after a failed step: the steps and their results as plain text, never a key.
    function copyRow(r, onlyProof) {
      const row2 = el('div', 'about__actions');
      const b = btn('Copy the details', 'ghost', async () => {
        const text =
          'DreamSuite setup\n' + r.did.map((d) => (d.ok ? 'ok   ' : 'FAIL ') + d.id + ': ' + d.what).join('\n');
        try {
          await navigator.clipboard.writeText(text);
          b.textContent = 'Copied';
        } catch {
          b.textContent = 'Could not copy';
        }
      });
      row2.append(b);
      if (onlyProof)
        row2.append(
          btn('Use DreamSuite now, run the proof later', 'go', async () => {
            try {
              localStorage.setItem('ds.proofLater', '1');
            } catch {
              /* asked again next start */
            }
            await refresh();
            if (window.Wizard) window.Wizard.show();
          }),
        );
      body.append(row2);
    }
    c.input.focus();
  }

  // WHERE YOUR ADMIN LIVES: said plainly once the owner is made, with no question to answer. The web is optional and
  // comes later from the Admin screen's card.
  function whereItLives() {
    const box = el('div', 'wiz__part is-now');
    box.append(
      el('h4', '', 'Where your Admin lives'),
      el('p', 'hint', 'Your Admin runs on this PC. That is all you need to start.'),
      el(
        'p',
        'hint',
        'It is open while DreamSuite is open. To use it from your phone when you are away, you can put it on the web later: the Admin screen has a card, Your Admin on the web, that walks you through it.',
      ),
    );
    const said = el('p', 'hint');
    const r = el('div', 'wiz__row');
    r.append(
      btn('I already have a web server', 'ghost', () => {
        try {
          localStorage.setItem('ds.web.want', '1');
        } catch {
          /* asked again on Home */
        }
        said.textContent =
          'Noted. Finish setup here first (your PC Admin is what the web one starts from); then Home shows Put your Admin on the web, and the Admin screen walks you through it.';
      }),
    );
    box.append(r, said);
    body.append(box);
  }
  // PAGE 3: the Admin owner. The app makes it, keeps it in the vault, and signs in by itself.
  async function ownerPage() {
    page(
      'Your Admin',
      'the app makes your Admin sign-in and keeps it in your vault. Nothing to type.',
      'Your project has an Admin page: its control room. It needs an owner with a password and a code. I make both, lock them in your vault and sign you in myself whenever the vault is open.',
    );
    const b = btn('Make it for me', 'go', () =>
      run(b, 'Making it...', async () => {
        pose('wrench');
        const say = await invoke('admin_owner_setup');
        status(say);
        pose('thumb');
        row.hidden = true;
        await refresh();
        whereItLives();
        nextRow('Next: Your AI helpers');
      }),
    );
    const row = el('div', 'about__actions');
    row.append(b);
    body.append(row);
    // As much as possible without the owner: the first time this page shows, the app just does it.
    if (!ownerTried) {
      ownerTried = true;
      b.click();
    }
  }

  // PAGE 4: connect the AI helpers found on this computer, one code each.
  async function agentsPage() {
    page(
      'Your AI helpers',
      'let Claude, Codex or another helper ask the app for keys, never see them.',
      'I found the AI helpers below. Connect lets a helper ask DreamSuite to do key jobs (push code, open a pull request) while you approve each one with a code. The helper never sees a key.',
    );
    let list = [];
    try {
      list = await invoke('agent_connect_view');
    } catch (err) {
      status(String(err), true);
    }
    const found = list.filter((a) => a.installed);
    if (!found.length)
      body.append(
        el(
          'p',
          'hint',
          'No AI helper was found on this computer yet. That is fine: install one later and connect it from Agents.',
        ),
      );
    // One row per helper: its own 2FA Auth Code box beside its Connect button, so each connect clearly takes a fresh
    // code; once connected the box goes and the button becomes Test, whose result shows below.
    const ul = el('ul', 'wiz__agents');
    const out = el('div', 'wiz__tests');
    out.setAttribute('aria-live', 'polite');
    // Shows one helper's test result under the list.
    const said = (a, ok, text) => {
      const p = el('p', ok ? 'wiz__test ok' : 'wiz__test bad', (ok ? '✓ ' : '✗ ') + a.title + ': ' + text);
      out.append(p);
      p.scrollIntoView({ block: 'nearest' });
    };
    // Draws one helper's row: light, name, then a code box and Connect, or Test once connected.
    const rowFor = (a, li) => {
      li.replaceChildren(el('span', 'wiz__light is-' + a.status), el('span', 'wiz__aname', a.title));
      if (a.status === 'on') {
        li.append(el('span', 'pill', 'Connected'));
        const t = btn('Test', 'ghost', () =>
          run(t, 'Testing...', async () => {
            try {
              said(a, true, await invoke('agent_test', { agent: a.id }));
            } catch (err) {
              said(a, false, String(err));
            }
          }),
        );
        li.append(t);
        return;
      }
      const c = codeBox();
      const b = btn('Connect', 'go', () =>
        run(b, 'Connecting...', async () => {
          const code = c.input.value.trim();
          c.input.value = '';
          if (!/^[0-9]{6}$/.test(code))
            throw new Error('Type a fresh 2FA Auth Code beside ' + a.title + ' first (each code works once).');
          status(await invoke('agent_connect', { agent: a.id, code }));
          pose('thumb');
          a.status = 'on';
          rowFor(a, li);
        }),
      );
      li.append(c.label, b);
    };
    found.forEach((a) => {
      const li = el('li', 'wiz__agent');
      rowFor(a, li);
      ul.append(li);
    });
    if (found.length)
      body.append(
        ul,
        el(
          'p',
          'hint',
          'Each Connect takes its own fresh 2FA Auth Code. Restart a helper after connecting it so it sees DreamSuite.',
        ),
        out,
      );
    const go = () => {
      agentsSeen = true;
      try {
        localStorage.setItem('ds.wiz.agents', '1');
      } catch {
        /* kept for this run */
      }
      show();
    };
    const next = btn('Next: Put it on GitHub', 'go', go);
    const row = el('div', 'about__actions');
    row.append(next);
    // A helper that is found but not connected cannot push or open a pull request for a Mission, so Next waits for one
    // Connect; skipping says why.
    if (found.length && !found.some((a) => a.status === 'on')) {
      next.disabled = true;
      const hint = el(
        'p',
        'hint',
        'Connect at least one helper to go on: without it, your helper cannot push code or open a pull request for your Mission.',
      );
      const skip = btn('Skip: I will connect one later from Agents', 'ghost', go);
      row.append(skip);
      body.append(hint);
      const watch = setInterval(() => {
        if (!next.isConnected) {
          clearInterval(watch);
          return;
        }
        if (found.some((a) => a.status === 'on')) {
          next.disabled = false;
          hint.remove();
          skip.remove();
          clearInterval(watch);
        }
      }, 500);
    }
    body.append(row);
  }

  // One numbered part of a GitHub page. Only the part to do now is open: done parts fold to one line with a tick, later
  // parts show only their name, dimmed, until their turn.
  function part(n, title, state) {
    const box = el('section', 'wiz__part is-' + state);
    box.append(el('h4', '', (state === 'done' ? '✓ ' : n + '. ') + title));
    body.append(box);
    return box;
  }
  // What the GitHub pages need to know about the current Mission: its repository, the GitHub key and the first push.
  async function githubFacts() {
    let l = null;
    try {
      l = await invoke('missions_list');
    } catch (err) {
      return { err: String(err) };
    }
    const m = l && l.missions.find((x) => x.id === l.current);
    if (!m) return { m: null };
    let keys = [];
    try {
      const v = await invoke('vault_status');
      keys = v.names || [];
    } catch {
      /* none */
    }
    return {
      m,
      repo: m.repo || m.repo_found,
      hasKey: keys.includes('GITHUB_TOKEN'),
      pushed: !!(m.pushed || m.repo_found),
    };
  }
  // PAGE 5: put the project on GitHub in three parts, one at a time; the app opens each GitHub page already filled in.
  async function githubPage() {
    page(
      'Put it on GitHub',
      "your project's online home, in three short parts, one at a time.",
      "GitHub is where your project lives online. I open each GitHub page for you with everything filled in; you press GitHub's own buttons and type codes. The three GitHub settings come on the next page.",
    );
    const f = await githubFacts();
    if (f.err) {
      status(f.err, true);
      return;
    }
    const m = f.m;
    if (!m) {
      body.append(el('p', 'warn-line', 'Your project is not set up yet. Go back one step.'));
      return;
    }
    const { repo, hasKey, pushed } = f;
    const now = !repo ? 1 : !hasKey || keyRedo ? 2 : !pushed ? 3 : 4;
    const st = (n) => (n < now ? 'done' : n === now ? 'now' : 'later');
    // Part 1: the repository.
    const p1 = part(1, 'Make the repository', st(1));
    if (repo) p1.append(el('p', 'hint', 'github.com/' + repo));
    else {
      p1.append(
        el(
          'p',
          'hint',
          "A repository is your project's home on GitHub. Press the button: GitHub opens with the name filled in and Private picked. Press GitHub's green Create repository, then copy the address from your browser and paste it here.",
        ),
      );
      const open = btn('Open GitHub', 'go', () =>
        invoke('mission_repo_new', { id: m.id }).catch((e) => status(String(e), true)),
      );
      const fm = el('form', 'wiz__row');
      const i = el('input');
      i.placeholder = 'Paste the address, like github.com/you/my-project';
      i.maxLength = 200;
      const save = el('button', 'ghost', 'Save');
      save.type = 'submit';
      fm.append(i, save);
      fm.addEventListener('submit', (e) => {
        e.preventDefault();
        run(save, 'Saving...', async () => {
          await invoke('mission_repo_set', { id: m.id, repo: i.value.trim() });
          githubPage();
        });
      });
      p1.append(open, fm);
    }
    // Part 2: the GitHub key, kept in the vault.
    const p2 = part(2, 'Give the app a GitHub key', st(2));
    if (now === 2) {
      // A key that cannot see the repository: say so here, where the fix is.
      if (keyRedo === 'workflows')
        p2.append(
          el(
            'p',
            'warn-line',
            'Your saved GitHub key has no Workflows permission, and your project has workflow files. Make a new key with Contents, Pull requests and Workflows set to Read and write, then save it here. It replaces the old one in your vault.',
          ),
        );
      else if (keyRedo)
        p2.append(
          el(
            'p',
            'warn-line',
            'Your saved GitHub key cannot see github.com/' +
              repo +
              '. Make a new key that includes it (the repository has to exist before the key is made, and be picked under Only select repositories), then save it here. It replaces the old one in your vault.',
          ),
        );
      else
        p2.append(
          el('p', 'hint', 'A GitHub key lets the app send your code up for you. It goes straight into your vault.'),
        );
      p2.append(
        btn("Open GitHub's new key page (filled in for you)", 'go', () =>
          invoke('setup_fix_open', { which: 'github-token' }).catch((e) => status(String(e), true)),
        ),
      );
      const how = el('ol', 'wiz__how');
      [
        'Press the button above: GitHub opens its new key page with the name and the three permissions (Contents, Pull requests, Workflows: Read and write) already filled in.',
        'Under Repository access pick Only select repositories, then pick ' +
          (String(repo).split('/').pop() || 'this project') +
          '. Expiration: GitHub picks 30 days; choose longer if you like. When it runs out, make a new one the same way and save it in Keys and vault.',
        'Press Generate token at the bottom, copy the key (GitHub shows it once) and paste it below with a 2FA Auth Code.',
      ].forEach((t) => how.append(el('li', '', t)));
      const k = el('input');
      k.type = 'password';
      k.placeholder = 'Paste the GitHub key';
      k.autocomplete = 'off';
      k.maxLength = 400;
      const c = codeBox();
      const keep = btn('Keep it in my vault', 'go', () =>
        run(keep, 'Keeping it...', async () => {
          const value = k.value.trim();
          const code = c.input.value.trim();
          k.value = '';
          c.input.value = '';
          if (!value) throw new Error('Paste the GitHub key first.');
          await invoke('vault_set', { name: 'GITHUB_TOKEN', value, code });
          keyRedo = false;
          githubPage();
        }),
      );
      const row = el('div', 'wiz__row');
      row.append(k, c.label, keep);
      p2.append(how, row);
    }
    // Part 3: send the project up (only into a repository that is still empty).
    const p3 = part(3, 'Send your project up', st(3));
    if (now === 3) {
      p3.append(
        el(
          'p',
          'hint',
          'The app sends your project to the new repository. It only ever does this into an empty repository, so nothing on GitHub can be overwritten.',
        ),
      );
      const c = codeBox();
      const up = btn('Send it up', 'go', () =>
        run(up, 'Sending...', async () => {
          const code = c.input.value.trim();
          c.input.value = '';
          let said;
          try {
            said = await invoke('mission_first_push', { code });
          } catch (err) {
            // The key cannot see the repository: open the key part again with what to do, instead of a dead end.
            // A key GitHub no longer takes (expired, deleted or mistyped) is the same way out.
            if (/answered 401|Bad credentials|Authentication failed/.test(String(err))) {
              keyRedo = true;
              await githubPage();
              status(
                'GitHub did not take your saved key (expired, deleted or mistyped). Part 2 is open again: make a new key.',
                true,
              );
              keyHelp(repo);
              return;
            }
            if (/does not show/.test(String(err))) {
              keyRedo = true;
              await githubPage();
              status(
                'Your GitHub key cannot see this repository yet. Part 2 is open again: make a new key that includes it.',
                true,
              );
              keyHelp(repo);
              return;
            }
            // GitHub refuses workflow files from a key without the Workflows permission: same way out, its own words.
            if (/workflow` scope|without `workflow`/.test(String(err))) {
              keyRedo = 'workflows';
              await githubPage();
              status(
                'Your GitHub key needs the Workflows permission. Part 2 is open again: make a new key that has it.',
                true,
              );
              keyHelp(repo, 'workflows');
              return;
            }
            throw err;
          }
          status(said);
          pose('thumb');
          document.dispatchEvent(new Event('missions-changed'));
          // The push also made the ready-for-ci label: GitHub settings step 1 is then done already.
          if (/ready-for-ci label/.test(String(said)) && setsDone() < 1) setSets(1);
          // Waits a moment for GitHub to show the push, then redraws (the next part opens).
          await new Promise((r) => setTimeout(r, 1500));
          githubPage();
        }),
      );
      const row = el('div', 'wiz__row');
      row.append(c.label, up);
      p3.append(row);
    }
    if (now === 4) {
      pose('thumb');
      status('Your project is on GitHub.');
      nextRow('Next: GitHub settings');
    }
  }

  // PAGE 6: GitHub's three settings, one at a time: open the page, do what it says, then Done takes you to the next.
  const SETTINGS = [
    {
      page: 'labels',
      title: 'A label for the checks',
      open: 'Open Labels',
      what: 'The checks run on GitHub when a pull request gets the ready-for-ci label. Type a 2FA Auth Code and press Make it for me; the app makes it with your GitHub key. (By hand instead: Open Labels, New label, name it ready-for-ci, Create label, then Done, next.)',
      label: true,
    },
    {
      page: 'secrets',
      title: 'Your runner key',
      open: 'Open Secrets',
      what: 'Make the key below, copy it, then on GitHub press New repository secret, name it HARNESS_KEY, paste the key and press Add secret.',
      key: true,
    },
    {
      page: 'branches',
      title: 'Protect main',
      open: 'Open Branches',
      what: "Add classic branch protection rule, pattern main, tick Require a pull request before merging and Require status checks to pass, add harness-gate, press Create. If harness-gate is not in GitHub's list yet (it shows once a first check has run), create the rule without it now and add it after your first pull request's checks.",
    },
  ];
  // Your Admin's web address (the HARNESS_URL variable) is no longer asked here: the Admin starts on this computer,
  // which reports runs itself, and Move my Admin to the web sets it later. How many of the three settings are done on
  // this computer (kept so a restart resumes at the right one).
  function setsDone() {
    try {
      // A count saved when there were four settings (Variables was third) moves back one past Variables.
      const old = localStorage.getItem('ds.wiz.sets');
      if (old !== null && localStorage.getItem('ds.wiz.sets3') === null) {
        const n = Number(old) || 0;
        localStorage.setItem('ds.wiz.sets3', String(n >= 3 ? n - 1 : n));
        localStorage.removeItem('ds.wiz.sets');
      }
      return Math.min(SETTINGS.length, Number(localStorage.getItem('ds.wiz.sets3') || 0));
    } catch {
      return 0;
    }
  }
  // Remembers how many settings are done.
  function setSets(n) {
    try {
      localStorage.setItem('ds.wiz.sets3', String(n));
    } catch {
      /* kept for this run */
    }
  }
  // Draws the GitHub settings page with only the current setting open.
  async function settingsPage() {
    page(
      'GitHub settings',
      'three small settings on GitHub, one at a time.',
      'Last stretch. For each one I open the right GitHub page; you do what it says there, come back and press Done.',
    );
    const f = await githubFacts();
    if (f.err) {
      status(f.err, true);
      return;
    }
    const m = f.m;
    if (!m || !f.repo) {
      body.append(el('p', 'warn-line', 'Put your project on GitHub first. Go back one step.'));
      return;
    }
    const done = setsDone();
    SETTINGS.forEach((x, n) => {
      const box = part(n + 1, x.title, n < done ? 'done' : n === done ? 'now' : 'later');
      if (n !== done) return;
      box.append(el('p', 'hint', x.what));
      const acts = el('div', 'wiz__row');
      acts.append(
        btn(x.open, 'ghost', () =>
          invoke('mission_repo_page', { id: m.id, page: x.page }).catch((e) => status(String(e), true)),
        ),
      );
      if (x.label) {
        // The label, made by the app with the vault's GitHub key (lib.rs mission_label_make).
        const lc = codeBox();
        const mk = btn('Make it for me', 'go', () =>
          run(mk, 'Making it...', async () => {
            const code = lc.input.value.trim();
            lc.input.value = '';
            if (!/^[0-9]{6}$/.test(code)) throw new Error('Type the 6-digit 2FA Auth Code first.');
            const said = await invoke('mission_label_make', { code });
            pose('thumb');
            setSets(n + 1);
            await settingsPage();
            status('Done: ' + said + '.');
          }),
        );
        const lr = el('div', 'wiz__row');
        lr.append(lc.label, mk);
        box.append(lr);
      }
      if (x.key) {
        // The runner key: the app makes it on your Admin and shows it once to copy, with its own code.
        const kc = codeBox();
        const shownKey = el('input');
        shownKey.readOnly = true;
        shownKey.hidden = true;
        shownKey.className = 'wiz__secret';
        const copy = btn('Copy', 'ghost', async () => {
          try {
            await navigator.clipboard.writeText(shownKey.value);
            status('Copied. Paste it in GitHub now; it is not shown again.');
          } catch {
            shownKey.select();
          }
        });
        copy.hidden = true;
        const mk = btn('Make the key', 'go', () =>
          run(mk, 'Making it (about 30 s)...', async () => {
            const code = kc.input.value.trim();
            kc.input.value = '';
            shownKey.value = await invoke('admin_runner_key', { code });
            shownKey.hidden = false;
            copy.hidden = false;
            kc.label.hidden = true;
            mk.hidden = true;
            // Copied for the owner straight away, so the next press is Open Secrets and a paste.
            try {
              await navigator.clipboard.writeText(shownKey.value);
              status(
                'Made and copied. Press Open Secrets, then New repository secret, name it HARNESS_KEY, paste and press Add secret. The key is cleared from here in two minutes.',
              );
            } catch {
              status('Made. Press Copy, then Open Secrets. The key is cleared from here in two minutes.');
            }
            // Shown once, then cleared from the page.
            setTimeout(() => {
              shownKey.value = '';
              shownKey.hidden = true;
              copy.hidden = true;
            }, 120000);
          }),
        );
        const kr = el('div', 'wiz__row');
        kr.append(kc.label, mk, shownKey, copy);
        box.append(kr);
      }
      box.append(acts);
      const last = n === SETTINGS.length - 1;
      if (!last) {
        // Done takes the owner to the next setting (ghost beside the label's own Make it for me button).
        acts.append(
          btn('Done, next', x.label ? 'ghost' : 'go', () => {
            setSets(n + 1);
            settingsPage();
          }),
        );
      } else {
        // The last one saves all three with one code, and the page closes out with Next.
        const fc = codeBox();
        const fin = btn('Done, save all three', 'go', () =>
          run(fin, 'Saving...', async () => {
            const code = fc.input.value.trim();
            fc.input.value = '';
            const r = await invoke('setup_run', { job: await job(true), code });
            await refresh();
            const bad = ((r && r.did) || []).filter((d) => !d.ok);
            if (bad.length) {
              status(
                'Not finished: ' +
                  bad.map((d) => d.what).join('; ') +
                  '. Fix that one, type a new 2FA Auth Code and press Done, save all three again.',
                true,
              );
              return;
            }
            setSets(SETTINGS.length);
            acts.hidden = true;
            body.querySelectorAll('.wiz__back').forEach((x) => {
              x.hidden = true;
            });
            pose('thumb');
            status('GitHub is set up.');
            nextRow('Next: Finish');
          }),
        );
        acts.append(fc.label, fin);
      }
    });
    if (done > 0) {
      const back = btn('Back one setting', 'ghost', () => {
        setSets(done - 1);
        settingsPage();
      });
      const r = el('div', 'about__actions wiz__back');
      r.append(back);
      body.append(r);
    }
  }

  // The last page: what to do next, with the Claude guide.
  function donePage() {
    rail.replaceChildren();
    PAGES.forEach((p) => {
      if (window.Solo?.active && window.Solo.optional(p.id)) return;
      const li = el('li', 'wiz__step is-done', p.title);
      li.prepend(el('span', 'wiz__tick', '✓ '));
      rail.append(li);
    });
    pose('cheer');
    page(
      'You are all set',
      'setup is done. Your first Mission is ready for your AI helper.',
      'Nice work. To start Claude on your Mission, open the Missions screen and press Start Claude on its bay: I show you the two things to copy.',
    );
    const row = el('div', 'about__actions');
    row.append(
      btn('Show me my Missions', 'go', () => {
        close();
        if (window.DS) window.DS.go('missions');
      }),
      btn('Open DreamSuite', 'ghost', close),
    );
    body.append(row);
  }
  // Closes the wizard once every required step is done.
  function close() {
    if (dlg && dlg.open) dlg.close();
  }
  // Puts the wizard away until Finish setup or the next start; the app shows only the screens open during setup.
  function closeForNow() {
    closed = true;
    close();
    if (window.DS) window.DS.go('setup');
  }
  // A popup with what to do when GitHub says the saved key cannot see the repository. Opens over the wizard; Got it
  // closes it.
  function keyHelp(repo, why) {
    const old = document.getElementById('wiz-key-dlg');
    if (old) old.remove();
    const d = el('dialog', 'about vault');
    d.id = 'wiz-key-dlg';
    d.setAttribute('aria-labelledby', 'wiz-key-h');
    d.setAttribute('role', 'alertdialog');
    const head = el('div', 'about__head');
    const h = el(
      'h2',
      '',
      why === 'workflows'
        ? 'Your GitHub key needs the Workflows permission'
        : 'Your GitHub key cannot see this repository',
    );
    h.id = 'wiz-key-h';
    head.append(h);
    const name =
      String(repo || '')
        .split('/')
        .pop() || 'your project';
    const ol = el('ol', 'wiz__how');
    [
      "Press Open GitHub's new key page below (or on github.com: your picture, Settings, Developer settings, Personal access tokens, Fine-grained tokens, Generate new token).",
      'Name it DreamSuite. Resource owner: your account.',
      'Repository access: Only select repositories, then pick ' +
        name +
        '. The repository has to exist before the key is made.',
      'Repository permissions: Contents, Pull requests and Workflows, each Read and write (the button fills these in).',
      'Press Generate token and copy it (GitHub shows it once).',
      'Back here, part 2 is open again: paste the key, type a 2FA Auth Code and press Keep it in my vault. It replaces the old key.',
      'Then press Send it up again.',
    ].forEach((t) => ol.append(el('li', '', t)));
    const acts = el('div', 'about__actions');
    acts.append(
      btn("Open GitHub's new key page", 'go', () =>
        invoke('setup_fix_open', { which: 'github-token' }).catch((e) => status(String(e), true)),
      ),
      btn('Got it', 'ghost', () => {
        d.close();
        d.remove();
      }),
    );
    d.addEventListener('cancel', () => d.remove());
    const said =
      why === 'workflows'
        ? 'Your project has GitHub workflow files (.github/workflows), and GitHub only takes those from a key with the Workflows permission.'
        : 'GitHub says the key saved in your vault has no access to github.com/' + (repo || '') + '.';
    d.append(head, el('p', 'hint', said + ' Nothing was sent and nothing is lost. Follow these steps:'), ol, acts);
    document.body.append(d);
    d.showModal();
  }
  // Brings the wizard back after Close for now (Finish setup in the top bar).
  function open() {
    closed = false;
    show();
  }

  // Picks the first page with work left and draws it.
  async function show() {
    if (!dlg) make();
    holding = false;
    watchVault();
    let now = null;
    for (const p of PAGES) {
      if (await pageLeft(p.id)) {
        now = p.id;
        break;
      }
    }
    if (!now) {
      if (allDone() && shown) donePage();
      else close();
      return;
    }
    shown = now;
    pose(now === 'vault' ? 'wave' : now === 'github' || now === 'settings' ? 'scan' : 'idle');
    await drawRail(now);
    if (now === 'vault') await vaultPage();
    else if (now === 'setup') await setupPage();
    else if (now === 'owner') await ownerPage();
    else if (now === 'agents') await agentsPage();
    else if (now === 'github') await githubPage();
    else await settingsPage();
    if (!dlg.open) dlg.showModal();
  }
  // Called by app.js after each status read: opens, redraws or closes the wizard.
  function need(list) {
    steps = Array.isArray(list) ? list : [];
    if (allDone() && !(dlg && dlg.open)) return;
    if (busy || closed) return;
    if (holding && dlg && dlg.open) return;
    // The first load shows the demo tour first; it reloads the page at its end and the wizard opens then.
    if (window.Tour && (window.Tour.active() || window.Tour.wanted())) {
      if (!window.Tour.active()) window.Tour.start();
      return;
    }
    show();
  }

  window.Wizard = { need, show, open };
  // The first status read can finish before this file loads: app.js leaves its steps here for it.
  if (window.DS_WIZ_STEPS) {
    const st = window.DS_WIZ_STEPS;
    window.DS_WIZ_STEPS = null;
    need(st);
  }
})();
