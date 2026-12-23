// The window's main script, part 4: the key vault, the key steps for each service, uninstall, how a Mission runs
// locally, where the workspace goes, optional parts and the machine card. Fields that held a secret are cleared
// after use; key values never come back from the app.
// Flow: the vault opens in three panes by state (make, open, use); each action asks its own vault command; the other
// cards read and set their one setting through their own command.
// Works with: ui/app.js (the shared helpers, setup steps), ui/wizard.js (window.DS.openVault), ui/team.js,
// src-tauri/src/lib.rs (vault_*, uninstall, local_server_*, workspace_* commands).
(function () {
  'use strict';
  // What this part reads from the parts before it.
  const { $, check, invoke, prefillAuto, reduced, setupNext, shared } = window.DSApp;
  // THE KEY VAULT (Phase 1). Three panes by state: make one, open it, or use it. Fields that held a secret are cleared
  // as soon as a step ends, whether it worked or not.
  const SVGNS = 'http://www.w3.org/2000/svg';
  const vdlg = $('vault-dlg');
  const panes = ['v-create', 'v-enrol', 'v-unlock', 'v-reenrol', 'v-forget', 'v-open'];
  // Shows one vault pane and hides the others.
  function vPane(id) {
    panes.forEach((p) => {
      $(p).hidden = p !== id;
    });
  }
  // Shows or clears the vault's error line.
  function vError(err) {
    const e = $('v-error');
    e.textContent = err ? String(err) : '';
    e.hidden = !err;
  }
  // Clears the named vault input boxes.
  function vClear(...ids) {
    ids.forEach((id) => {
      $(id).value = '';
    });
  }
  // Sets the vault state pill's colour and words.
  function vState(kind, words) {
    [$('vault-state'), $('keys-vault-state')].forEach((p) => {
      p.dataset.state = kind;
      p.textContent = 'Status: ' + words;
    });
    $('sb-vault').textContent = 'Vault: ' + words.toLowerCase();
  }
  // Draws the 2FA QR code from its bits into a canvas.
  function drawQr(size, bits) {
    const svg = $('v-qr');
    const q = 2; // the quiet zone around the code, in modules
    svg.setAttribute('viewBox', '0 0 ' + (size + 2 * q) + ' ' + (size + 2 * q));
    svg.replaceChildren();
    const bg = document.createElementNS(SVGNS, 'rect');
    bg.setAttribute('width', size + 2 * q);
    bg.setAttribute('height', size + 2 * q);
    bg.setAttribute('fill', '#fff');
    svg.append(bg);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        if (bits[y * size + x] !== '1') continue;
        const r = document.createElementNS(SVGNS, 'rect');
        r.setAttribute('x', x + q);
        r.setAttribute('y', y + q);
        r.setAttribute('width', 1);
        r.setAttribute('height', 1);
        svg.append(r);
      }
  }
  // KEY STEPS. Each checked against the service's own docs on 2026-12-12; only names and steps, never a key.
  const KEY_HOW = {
    GITHUB_TOKEN: [
      'A GitHub fine-grained personal access token. Lets the app push branches and open pull requests for your agents.',
      [
        'On github.com, click your profile picture (top right), then Settings.',
        'At the bottom of the left menu: Developer settings, then Personal access tokens, then Fine-grained tokens.',
        'Click Generate new token. Name it (for example DreamSuite vault) and pick an expiry, such as 90 days.',
        'Repository access: Only select repositories, and pick just the repos the app works on.',
        'Permissions, Repository permissions: Contents set to Read and write (push), Pull requests set to Read and write (open pull requests) and Workflows set to Read and write (a project with .github/workflows files). GitHub adds Metadata, read-only, by itself.',
        'Click Generate token and copy it at once: GitHub shows it only once. Paste it in Value above.',
      ],
    ],
    RENDER_DEPLOY_HOOK: [
      "Your Render service's deploy hook: a private link that starts a deploy of that one service. Not a Render API key.",
      [
        'Sign in at dashboard.render.com and open the service the app should deploy.',
        'Open its Settings and find Deploy Hook (in the Deploy part).',
        'Copy the URL. It starts with https://api.render.com/deploy/srv- . Paste it in Value above.',
        'Treat it like a password. If it leaks, press Regenerate hook there: the old link stops working, so save the new one here.',
      ],
    ],
    RESEND_API_KEY: [
      'A Resend API key, so the app can send a test email for your agents.',
      [
        'Sign in at resend.com and open API Keys, then Create API Key.',
        'Name it (for example DreamSuite vault). Permission: Sending access (it can only send email). You can also limit it to your one domain.',
        'Create it and copy the key at once: Resend never shows it again. It starts with re_ . Paste it in Value above.',
        'Then save the From and To addresses under Security, Agent keys.',
      ],
    ],
    HARNESS_KEY: [
      "A runner key from your project's Admin, so a run can be reported to it.",
      [
        'Open the Admin (side menu, Admin, then Open the Admin) and sign in.',
        'On the Console, open Runner keys and make a new key. It asks for a fresh code from your authenticator app.',
        'Copy the key at once: it is shown only once. Paste it in Value above.',
      ],
    ],
    custom: ['Any other key: type its name in capitals, letters, numbers and _ only, for example MY_SERVICE_KEY.', []],
  };
  // Shows how to get the picked key, with its link and steps.
  function vHow() {
    const v = $('v-pick').value,
      box = $('v-how');
    $('v-name-row').hidden = v !== 'custom';
    $('v-name').required = v === 'custom';
    const h = KEY_HOW[v];
    box.hidden = !h;
    if (!h) {
      box.replaceChildren();
      return;
    }
    const p = document.createElement('p');
    p.textContent = h[0];
    const ol = document.createElement('ol');
    h[1].forEach((t) => {
      const li = document.createElement('li');
      li.textContent = t;
      ol.append(li);
    });
    box.replaceChildren(p, ...(h[1].length ? [ol] : []));
  }
  let vq = null;
  // Opens the vault with Windows Hello when it is set up.
  async function vQuick() {
    try {
      vq = await invoke('vault_quick_status');
    } catch {
      vq = null;
    }
    const q = vq || {};
    $('v-hello-row').hidden = !q.hello_on;
    $('v-or-pass').hidden = !q.hello_on;
    $('v-hello-on').hidden = !q.hello_here || q.hello_on;
    $('v-hello-off').hidden = !q.hello_on;
    // A status bar, green when on.
    $('v-quick-state').dataset.state = q.hello_on ? 'ok' : q.hello_here ? 'off' : 'warn';
    $('v-quick-state').textContent = q.hello_on
      ? 'Windows Hello is on.'
      : q.hello_here
        ? 'Windows Hello is off.'
        : 'Windows Hello is not set up on this computer (Windows Settings, Accounts, Sign-in options).';
  }
  // Shows recovery codes in a box, one per line.
  function vShowCodes(box, codes) {
    box.replaceChildren(
      ...codes.map((c) => {
        const s = document.createElement('span');
        s.textContent = c;
        return s;
      }),
    );
  }
  // Shows the 2FA enrolment: QR code, secret and recovery codes.
  function vEnrolShow(en, again) {
    drawQr(en.qr_size, en.qr);
    $('v-secret').textContent = en.secret.replace(/(.{4})/g, '$1 ').trim();
    const rec = en.recovery || [];
    $('v-enrol-rec').hidden = !rec.length;
    $('v-enrol-saved').required = !!rec.length;
    $('v-enrol-saved').checked = false;
    vShowCodes($('v-enrol-codes'), rec);
    $('v-enrol-h').textContent = again
      ? 'Add DreamSuite to your new authenticator app'
      : 'Add DreamSuite to your authenticator app';
    $('v-enrol-go').textContent = again ? 'Finish and open the vault' : 'Make the vault';
    vPane('v-enrol');
    $('v-code-enrol').focus();
  }
  // Draws the vault screen for its state: none, shut or open.
  function drawVault(st) {
    document.dispatchEvent(
      new CustomEvent('vault-state-changed', { detail: { open: !!st.open, exists: !!st.exists } }),
    );
    $('v-shut').hidden = !st.open;
    // Back to setup's next step once the vault it waited for is open (usability review: return to the pending step).
    // Move the workspace did nothing with the vault shut. The popup now opens the vault on top and carries on here once
    // it is open.
    if (st.open && placeWaitsVault) {
      const f = placeWaitsVault;
      placeWaitsVault = null;
      vdlg.close();
      f();
    }
    if (st.open && shared.setupWaitsVault) {
      shared.setupWaitsVault = false;
      if (window.DSApp.current === 'setup') {
        $('a-vault-note').hidden = true;
        setupNext(shared.lastSteps, false, true);
      }
    }
    if (st.open) {
      vState('ok', 'Open');
      vPane('v-open');
      $('v-count').textContent = st.names.length === 1 ? '1 key' : st.names.length + ' keys';
      const ul = $('v-keys');
      ul.replaceChildren();
      if (!st.names.length) {
        const li = document.createElement('li');
        li.className = 'hint';
        li.textContent = 'No keys yet. Add your first below.';
        ul.append(li);
      }
      st.names.forEach((name) => {
        const li = document.createElement('li');
        const n = document.createElement('code');
        n.textContent = name;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'linkish';
        b.textContent = 'Remove';
        b.setAttribute('aria-label', 'Remove ' + name);
        b.addEventListener('click', () =>
          vRun(() => invoke('vault_remove', { name, code: $('v-code').value.trim() }), ['v-code']),
        );
        li.append(n, b);
        ul.append(li);
      });
      const r = st.recovery_left;
      $('v-rec-left').textContent = r
        ? 'You have ' + r + ' unused recovery code' + (r === 1 ? '' : 's') + '.'
        : 'This vault has no recovery codes yet. Make some now, so a lost authenticator app never locks you out.';
      vQuick();
    } else if (st.exists) {
      vState('bad', 'Locked');
      if (!['v-reenrol', 'v-forget', 'v-enrol'].some((p) => !$(p).hidden)) vPane('v-unlock');
      vQuick();
    } else {
      vState('busy', 'Not made yet');
      vPane('v-create');
    }
    if (st.wait_s > 0) vError('Too many wrong tries. Try again in ' + st.wait_s + ' s.');
  }
  let vBusy = false;
  // Runs one vault step, showing its error, and clears the boxes after.
  async function vRun(step, clear) {
    if (vBusy) return;
    vBusy = true;
    vError('');
    vdlg.setAttribute('aria-busy', 'true');
    try {
      drawVault(await step());
    } catch (err) {
      vError(err);
    } finally {
      vClear(...clear);
      vBusy = false;
      vdlg.removeAttribute('aria-busy');
    }
  }
  // Opens the vault popup, trying Windows Hello first.
  async function openVault() {
    $('menu').open = false;
    vError('');
    vdlg.showModal();
    try {
      drawVault(await invoke('vault_status'));
    } catch (err) {
      vError(err);
    }
  }
  // UNINSTALL (uninstall.rs): two ticks, the typed word and, with a vault, a fresh code. The app closes after.
  function wireUninstall() {
    const d = $('un-dlg');
    const warn = () => {
      const w = [];
      if (!$('un-data').checked)
        w.push(
          'Your workspace folder and your key vault will be deleted. Projects inside it go too: copy any you want first.',
        );
      if (!$('un-set').checked) w.push('Your settings will be deleted.');
      $('un-warn').textContent = w.join(' ');
      $('un-warn').hidden = !w.length;
    };
    $('un-data').addEventListener('change', warn);
    $('un-set').addEventListener('change', warn);
    $('menu-uninstall').addEventListener('click', async () => {
      $('menu').open = false;
      $('un-err').hidden = true;
      $('un-say').value = '';
      $('un-code').value = '';
      $('un-data').checked = true;
      $('un-set').checked = true;
      warn();
      try {
        const v = await invoke('uninstall_view');
        $('un-ws').textContent = v.workspace ? 'Workspace: ' + v.workspace : 'No workspace folder found.';
        $('un-code-row').hidden = !v.vault;
      } catch (err) {
        $('un-ws').textContent = String(err);
      }
      d.showModal();
    });
    $('un-close').addEventListener('click', () => d.close());
    $('un-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('un-err').hidden = true;
      try {
        await invoke('uninstall_run', {
          keepData: $('un-data').checked,
          keepSettings: $('un-set').checked,
          confirm: $('un-say').value,
          code: $('un-code').value.trim(),
        });
        $('un-warn').hidden = false;
        $('un-warn').textContent = "Windows' uninstaller is starting. The app closes now.";
      } catch (err) {
        $('un-err').textContent = String(err);
        $('un-err').hidden = false;
      }
    });
  }
  wireUninstall();
  // Hooks up every vault form and button.
  function wireVault() {
    $('vault-open').addEventListener('click', openVault);
    $('vault-open-setup').addEventListener('click', openVault);
    $('vault-close').addEventListener('click', () => vdlg.close());
    vdlg.addEventListener('click', (e) => {
      if (e.target === vdlg) vdlg.close();
    });
    $('v-shut').addEventListener('click', () => vRun(() => invoke('vault_close'), []));
    $('v-create').addEventListener('submit', async (e) => {
      e.preventDefault();
      const a = $('v-pass1').value,
        b = $('v-pass2').value;
      if (a !== b) {
        vClear('v-pass1', 'v-pass2');
        vError('The two passphrases are not the same.');
        return;
      }
      if (vBusy) return;
      vBusy = true;
      vError('');
      try {
        vEnrolShow(await invoke('vault_create', { pass: a }), false);
      } catch (err) {
        vError(err);
      } finally {
        vClear('v-pass1', 'v-pass2');
        vBusy = false;
      }
    });
    $('v-enrol').addEventListener('submit', async (e) => {
      e.preventDefault();
      await vRun(() => invoke('vault_confirm', { code: $('v-code-enrol').value.trim() }), ['v-code-enrol']);
      if ($('v-open').hidden === false) {
        $('v-qr').replaceChildren();
        $('v-secret').textContent = '';
        $('v-enrol-codes').replaceChildren();
      }
    });
    $('v-unlock').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!$('v-pass').value) {
        vError('Type your passphrase, or use Windows Hello or your PIN.');
        return;
      }
      vRun(
        () => invoke('vault_unlock', { pass: $('v-pass').value, code: $('v-code-unlock').value.trim() }),
        ['v-pass', 'v-code-unlock'],
      );
    });
    $('v-add').addEventListener('submit', (e) => {
      e.preventDefault();
      const pick = $('v-pick').value;
      if (!pick) {
        vError('Pick a key first.');
        return;
      }
      const name = pick === 'custom' ? $('v-name').value.trim() : pick;
      vRun(
        () => invoke('vault_set', { name, value: $('v-value').value, code: $('v-code').value.trim() }),
        ['v-value', 'v-code'],
      ).then(() => {
        if ($('v-error').hidden) {
          vClear('v-name');
          $('v-pick').value = '';
          vHow();
        }
      });
    });
    $('v-pick').addEventListener('change', vHow);
    vdlg.querySelectorAll('[data-pane]').forEach((b) =>
      b.addEventListener('click', () => {
        vError('');
        vPane(b.dataset.pane);
      }),
    );
    const unlockCode = () => $('v-code-unlock').value.trim();
    $('v-open-hello').addEventListener('click', () => {
      if (!/^\d{6}$/.test(unlockCode())) {
        vError('Type your 2FA Auth Code first, then press Open with Windows Hello.');
        return;
      }
      vRun(() => invoke('vault_open_hello', { code: unlockCode() }), ['v-code-unlock']);
    });
    $('v-reenrol').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (vBusy) return;
      vBusy = true;
      vError('');
      try {
        vEnrolShow(await invoke('vault_reenrol', { pass: $('v-re-pass').value, recovery: $('v-re-code').value }), true);
      } catch (err) {
        vError(err);
      } finally {
        vClear('v-re-pass', 'v-re-code');
        vBusy = false;
      }
    });
    $('v-forget').addEventListener('submit', (e) => {
      e.preventDefault();
      vRun(() => invoke('vault_forget', { confirm: $('v-forget-say').value }), ['v-forget-say']).then(() => {
        if ($('v-error').hidden) vPane('v-create');
      });
    });
    const setCode = () => $('v-code-set').value.trim();
    const quickStep = (cmd, args, clear) => async () => {
      if (vBusy) return;
      vBusy = true;
      vError('');
      try {
        await invoke(cmd, { ...args(), code: setCode() });
        await vQuick();
      } catch (err) {
        vError(err);
      } finally {
        vClear('v-code-set', ...clear);
        vBusy = false;
      }
    };
    $('v-hello-on').addEventListener(
      'click',
      quickStep('vault_hello_on', () => ({}), []),
    );
    $('v-hello-off').addEventListener(
      'click',
      quickStep('vault_quick_off', () => ({ which: 'hello' }), []),
    );
    $('v-cp-go').addEventListener('click', () => {
      if ($('v-cp-new1').value !== $('v-cp-new2').value) {
        vClear('v-cp-new1', 'v-cp-new2');
        vError('The two new passphrases are not the same.');
        return;
      }
      vRun(
        () => invoke('vault_change_pass', { old: $('v-cp-old').value, new: $('v-cp-new1').value, code: setCode() }),
        ['v-cp-old', 'v-cp-new1', 'v-cp-new2', 'v-code-set'],
      ).then(() => {
        if ($('v-error').hidden) vError('Passphrase changed. Quick unlock is off: turn it on again if you use it.');
      });
    });
    $('v-rec-go').addEventListener('click', async () => {
      if (vBusy) return;
      vBusy = true;
      vError('');
      try {
        vShowCodes($('v-rec-codes'), await invoke('vault_recovery_new', { code: setCode() }));
        $('v-rec-show').hidden = false;
        drawVault(await invoke('vault_status'));
      } catch (err) {
        vError(err);
      } finally {
        vClear('v-code-set');
        vBusy = false;
      }
    });
    // Closing the window's dialog drops anything typed but not sent, and the half-made enrolment picture.
    vdlg.addEventListener('close', () => {
      vClear(
        'v-pass1',
        'v-pass2',
        'v-pass',
        'v-code-enrol',
        'v-code-unlock',
        'v-value',
        'v-code',
        'v-re-pass',
        'v-re-code',
        'v-forget-say',
        'v-code-set',
        'v-cp-old',
        'v-cp-new1',
        'v-cp-new2',
      );
      vError('');
      $('v-rec-codes').replaceChildren();
      $('v-rec-show').hidden = true;
      $('v-enrol-codes').replaceChildren();
      vPane('v-unlock');
    });
  }

  // "SET IT UP" (Phase 1). The page sends only the four answers and the code; the app picks the folder, the program and
  // the script, checks the answers and the kit, then does the steps. Each step's outcome is listed as it comes back.
  async function vaultOpen() {
    try {
      return (await invoke('vault_status')).open;
    } catch {
      return false;
    }
  }
  // HOW IT RUNS LOCALLY (local-serve.mjs through local_server_view / local_server_set): the user picks a web server
  // and a port; the app writes the setup into the project folder and says how to start it.
  const LOCAL_NAMES = { node: 'Node.js', dev: "your framework's dev server", apache: 'Apache', nginx: 'nginx' };
  // Shows what the local run setting did, in words.
  function localSay(v, did) {
    const box = $('local-now');
    box.replaceChildren();
    if (!v || !v.chosen) {
      box.textContent =
        v && v.framework
          ? 'Found ' + v.framework.name + ' in package.json, so its dev server is an option too.'
          : 'Not set yet.';
      return;
    }
    const c = v.chosen;
    const head = document.createElement('strong');
    head.textContent = 'Set: ' + (LOCAL_NAMES[c.how] || c.how) + ' on ' + c.url;
    const how = document.createElement('span');
    how.textContent =
      (c.how === 'node' || c.how === 'dev' ? ' Start it in your project folder with: ' : ' Next: ') + c.start + '.';
    box.append(head, how);
    if (did && did.length) {
      const d = document.createElement('small');
      d.textContent = 'Done: ' + did.join('; ') + '.';
      box.append(d);
    }
  }
  // Reads how the project runs locally and draws it.
  async function localLoad() {
    try {
      const v = await invoke('local_server_view');
      // The mission's own block: the port box keeps to it and starts on its first port.
      if (v && v.block) {
        const p = $('local-port');
        p.min = v.block[0];
        p.max = v.block[1];
        if (!v.chosen) p.value = v.block[0];
        $('local-block').textContent =
          "This mission's ports: " + v.block[0] + ' to ' + v.block[1] + ', on 127.0.0.1 only.';
      }
      if (v && v.chosen) {
        const r = document.querySelector('input[name="local-how"][value="' + v.chosen.how + '"]');
        if (r) r.checked = true;
        $('local-port').value = v.chosen.port;
      }
      localSay(v);
    } catch {
      $('local-now').textContent = 'Set up the project first; then pick how it runs here.';
    }
  }
  // Hooks up the Run it locally form.
  function wireLocal() {
    $('local').addEventListener('submit', async (e) => {
      e.preventDefault();
      const how = (document.querySelector('input[name="local-how"]:checked') || {}).value;
      const port = Number($('local-port').value);
      const btn = $('local-run');
      btn.disabled = true;
      $('local-now').textContent = 'Saving...';
      try {
        const r = await invoke('local_server_set', { how, port });
        if (r && r.ok) localSay(r, r.did);
        else $('local-now').textContent = (r && r.why) || 'It could not be set up.';
      } catch (err) {
        $('local-now').textContent = String(err);
      }
      btn.disabled = false;
    });
    localLoad();
  }
  // Hooks up the Let the app do it setup buttons.
  function wireAuto() {
    $('a-dismiss').onclick = () => {
      $('a-review').hidden = true;
      $('a-did').replaceChildren();
      $('enter').disabled ? $('a-run').focus() : $('enter').focus();
    };
    $('a-vault').addEventListener('click', openVault);
    ['a-project', 'a-branch', 'a-runner', 'a-proof'].forEach((id) =>
      $(id).addEventListener('change', () => prefillAuto('')),
    );
    $('ws-onedrive-change').addEventListener('click', () => $('ws-change').click());
    $('auto').addEventListener('focusin', async () => {
      $('a-vault-note').hidden = await vaultOpen();
    });
    $('auto').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!(await vaultOpen())) {
        $('a-vault-note').hidden = false;
        $('a-code').value = '';
        return;
      }
      const btn = $('a-run');
      btn.disabled = true;
      btn.textContent = 'Setting it up...';
      if (window.Bot)
        window.Bot.come('wrench', 'On it. I am setting up your project now.', { kind: 'setup', always: true });
      $('error').hidden = true;
      const ol = $('a-did');
      ol.replaceChildren();
      const job = {
        project: $('a-project').value.trim(),
        branch: $('a-branch').value.trim(),
        marker: $('a-marker').value.trim(),
        runner: $('a-runner').value,
        proof: $('a-proof').checked,
      };
      const code = $('a-code').value.trim();
      $('a-code').value = '';
      // The engine reports each step as it starts and ends (setup-progress): show it here as it happens, so a run
      // of a minute or more never looks stuck.
      const now = $('a-now');
      const summary = $('a-summary'),
        bar = $('a-progress');
      $('a-review').hidden = false;
      $('a-dismiss').hidden = true;
      summary.textContent = 'Setting up ' + job.project;
      bar.hidden = false;
      bar.removeAttribute('value');
      now.hidden = false;
      now.textContent = 'Starting...';
      let curTitle = '',
        proofStep = false;
      const onProgress = (e) => {
        const p = e && e.payload;
        const a = p && p.at;
        if (!a) return;
        if (p.kind === 'step') {
          bar.max = a.of;
          bar.value = a.n - 1;
          curTitle =
            'Step ' +
            a.n +
            ' of ' +
            a.of +
            ' / ' +
            (a.title === 'The proof'
              ? 'Running the harness self-test on this PC. No action needed. The test can take up to 15 minutes.'
              : a.title + '.');
          proofStep = a.title === 'The proof';
          if (!proofStep) curTitle = a.title;
          now.textContent = proofStep ? curTitle : 'Now: ' + a.title + ' (step ' + a.n + ' of ' + a.of + ')...';
        } else if (p.kind === 'did') {
          const li = document.createElement('li');
          li.className = a.ok ? 'ok' : 'bad';
          li.textContent = (a.ok ? 'Done: ' : 'Not done: ') + a.what;
          ol.append(li);
        } else if (p.kind === 'tick') {
          now.textContent = proofStep
            ? curTitle + ' Elapsed time ' + a.secs + ' seconds.'
            : 'Now: ' + curTitle + ', ' + a.secs + ' seconds so far.';
        }
      };
      const L = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
      const stop = L ? await L('setup-progress', onProgress).catch(() => null) : null;
      try {
        const r = await invoke('setup_run', { job, code });
        ol.replaceChildren();
        r.did.forEach((d, i) => {
          const li = document.createElement('li');
          li.className = d.ok ? 'ok' : 'bad';
          li.style.animationDelay = reduced ? '0s' : i * 120 + 'ms';
          const t = document.createElement('strong');
          const step = shared.lastSteps.find((x) => x.id === d.id);
          t.textContent = (step ? step.title : d.id) + (d.ok ? ': done. ' : ': not done. ');
          li.append(t, document.createTextNode(d.what));
          ol.append(li);
        });
        const ok = r.did.filter((d) => d.ok).length;
        summary.textContent =
          job.project +
          ' / ' +
          ok +
          ' of ' +
          r.did.length +
          ' setup tasks passed. ' +
          (ok === r.did.length ? 'Review the results below.' : 'Check the unfinished tasks below.');
        document.dispatchEvent(new Event('missions-changed'));
        await check();
      } catch (err) {
        $('error').textContent = String(err);
        $('error').hidden = false;
      } finally {
        if (stop) stop();
        if (summary.textContent.startsWith('Setting up '))
          summary.textContent = 'Setup stopped. Check the error above.';
        bar.hidden = true;
        $('a-dismiss').hidden = false;
        if (summary.offsetParent) summary.focus();
        now.hidden = true;
        btn.disabled = false;
        btn.textContent = 'Set up my project';
      }
    });
  }

  // WHERE THE WORKSPACE GOES. The app opens the system's folder dialog and holds the pick; the page only asks to
  // confirm it, with a code once a vault exists.
  let placeOpen = null;
  shared.afterPlace = null;
  // Set by the workspace popup while it waits for the vault; drawVault calls it once the vault is open.
  let placeWaitsVault = null;
  // Hooks up the workspace folder buttons.
  function wirePlace() {
    const dlg = $('place-dlg');
    let needsCode = false;
    const err = (e) => {
      $('p-error').textContent = e ? String(e) : '';
      $('p-error').hidden = !e;
    };
    // True when a vault exists and must be open for this step.
    async function needVault() {
      if (!needsCode) return false;
      const st = await invoke('vault_status');
      $('p-vault-note').hidden = st.open;
      return !st.open;
    }
    // Shows one plain status line under the buttons, or hides it.
    const say = (t) => {
      $('p-status').textContent = t || '';
      $('p-status').hidden = !t;
    };
    $('ws-change').addEventListener('click', () => openPlace(false));
    // Opens the vault over this popup; once it is open, comes back here and asks for a fresh code.
    $('p-vault-open').addEventListener('click', () => {
      placeWaitsVault = async () => {
        await needVault();
        err('');
        $('p-code-row').hidden = !needsCode;
        say('The vault is open. Type a fresh 2FA Auth Code and press ' + $('p-move').textContent + '.');
        $('p-code').focus();
      };
      openVault();
    });
    $('vault-dlg').addEventListener('close', () => {
      placeWaitsVault = null;
    });
    let picked = false;
    // Opens the workspace popup, first run or from the menu.
    async function openPlace(firstRun) {
      err('');
      $('place-step').hidden = !firstRun;
      $('p-close').hidden = firstRun;
      $('place-h').textContent = firstRun ? 'Where should your workspace go?' : 'Where your workspace goes';
      $('p-reset').textContent = firstRun ? 'Use the default folder' : 'Back to Documents';
      $('p-pick').textContent = 'Pick a folder...';
      $('p-now-l').textContent = firstRun ? 'Default' : 'Now';
      dlg.dataset.first = firstRun ? '1' : '';
      $('p-now').textContent = $('workspace').textContent;
      $('p-new').textContent = 'Not picked yet';
      // Before a pick, the main button takes the
      // default (first run: "Use the default folder"); once a folder is picked it becomes "Use this folder".
      picked = false;
      $('p-move').disabled = !firstRun;
      $('p-move').textContent = firstRun ? 'Use the default folder' : 'Move the workspace';
      $('p-reset').hidden = firstRun;
      $('p-code-row').hidden = true;
      $('p-vault-note').hidden = true;
      say('');
      try {
        needsCode = (await invoke('vault_status')).exists;
      } catch {
        needsCode = true;
      }
      $('p-onedrive').hidden = !/onedrive/i.test($('p-now').textContent);
      dlg.showModal();
    }
    placeOpen = openPlace;
    dlg.addEventListener('cancel', (e) => {
      if (dlg.dataset.first) e.preventDefault();
    });
    $('p-pick').addEventListener('click', async () => {
      err('');
      try {
        const r = await invoke('workspace_pick');
        if (!r) return; // the dialog was closed without a pick
        $('p-new').textContent = r.picked;
        $('p-onedrive').hidden = !/onedrive/i.test(r.picked);
        needsCode = r.needs_code;
        $('p-code-row').hidden = !needsCode;
        picked = true;
        $('p-move').disabled = false;
        $('p-move').textContent = dlg.dataset.first ? 'Use this folder' : 'Move the workspace';
        $('p-pick').textContent = 'Pick another folder...';
        if (dlg.dataset.first) $('p-reset').hidden = false;
        $('p-move').focus();
        await needVault();
      } catch (e) {
        err(e);
      }
    });
    // Runs a workspace command, with a vault code when one is needed.
    async function guarded(cmd) {
      err('');
      say('');
      // Every press answers: a shut vault, a missing code or a failed move each say so here.
      if (await needVault()) {
        err(
          'Nothing moved: the key vault is shut. Press Open the key vault, unlock it, then press ' +
            $('p-move').textContent +
            ' again.',
        );
        $('p-vault-open').focus();
        return;
      }
      const code = $('p-code').value.trim();
      if (needsCode && !/^[0-9]{6}$/.test(code)) {
        $('p-code-row').hidden = false;
        err('Type the 6-digit 2FA Auth Code from your authenticator app.');
        $('p-code').focus();
        return;
      }
      $('p-code').value = '';
      const label = $('p-move').textContent;
      $('p-move').disabled = true;
      $('p-reset').disabled = true;
      $('p-pick').disabled = true;
      $('p-move').textContent = 'Moving...';
      say('Checking the code and setting up the new folder...');
      dlg.setAttribute('aria-busy', 'true');
      try {
        const now = await invoke(cmd, { code });
        $('workspace').textContent = now;
        $('sb-ws').textContent = 'Workspace: ' + now;
        $('p-now').textContent = now;
        $('p-new').textContent = 'Moved. Checking the new place...';
        $('p-move').disabled = true;
        const first = !!dlg.dataset.first;
        dlg.dataset.first = '';
        dlg.close();
        if (first && shared.afterPlace) {
          const f = shared.afterPlace;
          shared.afterPlace = null;
          f();
        } else check();
      } catch (e) {
        say('');
        err(e);
        $('p-move').disabled = false;
        $('p-move').textContent = label;
      } finally {
        $('p-reset').disabled = false;
        $('p-pick').disabled = false;
        dlg.removeAttribute('aria-busy');
      }
    }
    $('p-form').addEventListener('submit', (e) => {
      e.preventDefault();
      guarded(picked ? 'workspace_set' : 'workspace_reset');
    });
    $('p-reset').addEventListener('click', () => {
      $('p-code-row').hidden = !needsCode;
      guarded('workspace_reset');
    });
    $('p-close').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg && !dlg.dataset.first) dlg.close();
    });
    dlg.addEventListener('close', () => {
      $('p-code').value = '';
    });
  }

  // OPTIONAL PARTS. One list, drawn in Optional installs and in the chooser.
  const PARTS = [
    { id: 'amazing3d', name: 'Amazing3D design studio', what: 'Pictures in, checked 3D models out', phase: 'Phase 4' },
    { id: 'resend', name: 'Email (Resend)', what: 'Sign-in and alert emails for your project', phase: 'Phase 3' },
    { id: 'ai-roles', name: 'AI roles', what: 'Reviewer and helper roles for your agents', phase: 'Phase 3' },
    {
      id: 'local-lane',
      name: 'Local model lane',
      what: 'LM Studio on your own machine, no cloud key',
      phase: 'Phase 3',
    },
    { id: 'runner', name: 'Test runner', what: "The gate's suites on a machine you pick", phase: 'Phase 3' },
    {
      id: 'speech',
      name: "Samantha's speech engine",
      what: 'She can say anything, offline, in the same voice (about 470 MB)',
      phase: 'Settings',
    },
    {
      id: 'rust',
      name: 'Rust and Cargo',
      what: 'The Rust language and its build tool, for Rust Missions and their agents',
      phase: 'Settings',
    },
  ];
  shared.chosen = [];
  shared.afterOpt = null;
  // Opens the optional installs popup.
  function openOptional(firstRun) {
    const ul = $('opt-list');
    ul.replaceChildren();
    PARTS.forEach((p) => {
      const li = document.createElement('li');
      const lab = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = p.id;
      box.checked = shared.chosen.includes(p.id);
      const t = document.createElement('span');
      t.className = 'opt__t';
      const n = document.createElement('strong');
      n.textContent = p.name;
      const w = document.createElement('span');
      w.textContent =
        p.what +
        '. ' +
        (p.id === 'speech' || p.id === 'rust'
          ? 'Install it from Settings, with a progress bar.'
          : shared.chosen.includes(p.id)
            ? 'Chosen: installs in ' + p.phase + '.'
            : 'Arrives in ' + p.phase + '.');
      t.append(n, w);
      lab.append(box, t);
      li.append(lab);
      ul.append(li);
    });
    $('opt-step').hidden = !firstRun;
    $('menu').open = false;
    $('opt-h').textContent = firstRun ? 'Which optional parts do you want?' : 'Optional installs';
    $('opt-close').hidden = firstRun;
    $('opt-save').textContent = firstRun ? 'Save and continue' : 'Save my choices';
    $('opt-error').hidden = true;
    $('opt-dlg').dataset.first = firstRun ? '1' : '';
    $('opt-dlg').showModal();
  }
  // Hooks up the optional installs boxes and button.
  function wireOptional() {
    const dlg = $('opt-dlg');
    $('opt-change').addEventListener('click', () => openOptional(false));
    $('opt-close').addEventListener('click', () => dlg.close());
    // The first run's steps cannot be skipped with Escape: the app needs the answer before it makes anything.
    dlg.addEventListener('cancel', (e) => {
      if (dlg.dataset.first) e.preventDefault();
    });
    $('opt-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      // VR is answered by its own question and the Add VR wizard, so the list keeps it as it was.
      const ids = Array.from(document.querySelectorAll('#opt-list input:checked'))
        .map((x) => x.value)
        .concat(shared.chosen.includes('vr') ? ['vr'] : []);
      try {
        shared.chosen = await invoke('optional_set', { ids });
        dlg.close();
        window.DSApp.spLoad();
        if (shared.afterOpt) {
          const f = shared.afterOpt;
          shared.afterOpt = null;
          f();
        }
      } catch (err) {
        $('opt-error').textContent = String(err);
        $('opt-error').hidden = false;
      }
    });
  }

  // MACHINE. Both commands take nothing and only read the operating system's counters.
  // Writes a byte count in B, KB, MB, GB or TB.
  function bytes(n) {
    if (n == null) return '-';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    let v = n;
    while (v >= 1024 && i < u.length - 1) {
      v /= 1024;
      i++;
    }
    return (v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)) + ' ' + u[i];
  }
  const pct = (a, b) => (b > 0 ? (a / b) * 100 : 0);
  const LEVEL = { ok: 'Plenty free', low: 'Under 10% free', critical: 'Under 5% free' };
  let readingDrive = false;
  // Drive storage in the header: the bar is the share LEFT, teal when fine, yellow under 10% free, red under 5%.
  async function loadDrive() {
    if (document.hidden || readingDrive) return;
    readingDrive = true;
    const box = $('drivebar');
    try {
      const d = await invoke('drive_space');
      if (!d.drive) {
        box.hidden = true;
        return;
      }
      const free = pct(d.drive.free, d.drive.total);
      box.hidden = false;
      box.dataset.level = d.drive.level;
      $('drive-mount').textContent = d.drive.mount;
      $('drive-state').textContent = LEVEL[d.drive.level] || '';
      $('drive-fill').style.width = Math.max(1, free).toFixed(1) + '%';
      const m = $('drive-meter');
      m.setAttribute('aria-valuenow', free.toFixed(0));
      m.setAttribute(
        'aria-valuetext',
        free.toFixed(0) + '% free, ' + bytes(d.drive.free) + ' of ' + bytes(d.drive.total),
      );
      $('drive-n').textContent = free.toFixed(0) + '% free · ' + bytes(d.drive.free) + ' of ' + bytes(d.drive.total);
      box.title = 'The drive your workspace is on (' + d.workspace + '). Yellow under 10% free, red under 5%.';
    } catch {
      box.hidden = true;
    } finally {
      readingDrive = false;
    }
  }

  // What the other parts read from this one.
  Object.assign(window.DSApp, {
    LEVEL,
    bytes,
    drawVault,
    loadDrive,
    openOptional,
    openVault,
    pct,
    placeOpen,
    vaultOpen,
    vdlg,
    wireAuto,
    wireLocal,
    wireOptional,
    wirePlace,
    wireVault,
  });
})();
