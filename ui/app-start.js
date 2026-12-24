// The window's main script, last part: the Amazing3D studio client, the pop-out windows and start(), which wires
// every view, reads app_info and shows setup or the studio. It loads after every other part, so every name exists.
// Flow: start() reads app_info and the engine status, wires each part's views once, sets window.DS for the other
// scripts and opens setup or the studio; a pop-out window starts only its one view.
// Works with: every other app part (ui/app.js to ui/app-security.js), ui/wizard.js and ui/team.js (window.DS),
// ui/samstage.js (Play lesson), src-tauri/src/a3d.rs and lib.rs.
(function () {
  'use strict';
  // What this part reads from the parts before it.
  const {
    $,
    POP,
    POPS,
    UPD_EVERY,
    VIEWS,
    c3,
    c3On,
    c3Show,
    check,
    current,
    drawVault,
    go,
    invoke,
    listen,
    lm,
    lmDraw,
    loadDrive,
    loadGate,
    loadReleases,
    loadRules,
    loadUpdates,
    openOptional,
    openVault,
    placeOpen,
    ptCharts,
    ptOpen,
    reduced,
    setState,
    shared,
    showSetup,
    showStudio,
    store,
    vaultOpen,
    vrApply,
    vrOn,
    wireAdmin,
    wireAuto,
    wireAutostart,
    wireBot,
    wireDevices,
    wireGlossary,
    wireHome,
    wireLocal,
    wireLock,
    wireMap,
    wireMission,
    wireMove,
    wireOptional,
    wirePlace,
    wirePlay,
    wirePublish,
    wireRunner,
    wireRust,
    wireSec,
    wireShell,
    wireSpeech,
    wireVault,
  } = window.DSApp;
  // THE AMAZING3D STUDIO CLIENT (a3d.rs): the studio from the checked kit in up to four windows,
  // each opened, brought forward or sent to a screen from here.
  function wireA3d() {
    if (POP) return;
    // Draws one row per studio window: open or bring forward, a screen to send it to, and Fill that screen.
    async function draw() {
      let st;
      let screens = [];
      try {
        st = await invoke('a3d_status');
      } catch (err) {
        $('a3dc-msg').textContent = String(err);
        return;
      }
      try {
        screens = await invoke('screens_list');
      } catch {
        screens = [];
      }
      $('a3dc-sum').textContent =
        'In short: Amazing3D ' +
        (st.version || '(version unknown)') +
        (st.signed_release ? ', the signed release you installed,' : ', the copy built into this app,') +
        ' runs here in up to ' +
        st.max +
        ' windows. ' +
        st.windows.filter(Boolean).length +
        ' open now.';
      $('a3dc-local').hidden = !(st.chosen && st.desktop_library);
      const rows = st.windows.map((open, i) => {
        const n = i + 1;
        const row = document.createElement('div');
        row.className = 'a3dc__win';
        const t = document.createElement('strong');
        t.textContent = 'Studio window ' + n + (open ? ' (open)' : '');
        const b = document.createElement('button');
        b.type = 'button';
        b.className = n === 1 && !open ? 'go' : 'ghost';
        b.textContent = open ? 'Bring it forward' : 'Open it';
        b.addEventListener('click', async () => {
          $('a3dc-msg').textContent = '';
          try {
            await invoke('a3d_open', { n });
            draw();
          } catch (err) {
            $('a3dc-msg').textContent = String(err);
          }
        });
        const sel = document.createElement('select');
        sel.setAttribute('aria-label', 'Screen for studio window ' + n);
        sel.replaceChildren(
          ...screens.map((s) => new Option('Screen ' + (s.index + 1) + (s.primary ? ' (main)' : ''), String(s.index))),
        );
        if (screens.length > n - 1) sel.value = String(screens[n - 1].index);
        const f = document.createElement('button');
        f.type = 'button';
        f.className = 'ghost';
        f.textContent = 'Fill that screen';
        f.disabled = !open || !screens.length;
        f.addEventListener('click', async () => {
          $('a3dc-msg').textContent = '';
          try {
            await invoke('a3d_place', { n, screen: Number(sel.value) });
          } catch (err) {
            $('a3dc-msg').textContent = String(err);
          }
        });
        row.append(t, b, sel, f);
        return row;
      });
      $('a3dc-wins').replaceChildren(...rows);
    }
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'a3d') draw();
    });
    $('a3dc-library').addEventListener('click', async () => {
      $('a3dc-msg').textContent = '';
      try {
        await invoke('a3d_open', { n: 1, desktop: true });
      } catch (err) {
        $('a3dc-msg').textContent = String(err);
        await draw();
      }
    });
    const m = $('menu-a3d');
    if (m)
      m.addEventListener('click', () => {
        invoke('a3d_open', { n: 1 }).catch((err) => {
          go('a3d');
          $('a3dc-msg').textContent = String(err);
        });
      });
  }

  // Starts a popped out window showing just one view.
  async function startPop(view) {
    document.body.classList.add('pop');
    vrApply();
    window.addEventListener('storage', (e) => {
      if (e.key === 'ds.set.vr') vrApply();
    });
    document.title = 'DreamSuite: ' + VIEWS[view][0];
    wireDevices();
    wirePlay();
    wireMap();
    wireSec();
    wireHome();
    $('pop-main').addEventListener('click', () => {
      invoke('popout_back', { view }).catch((err) => {
        $('pop-msg').textContent = String(err);
      });
    });
    if (view === 'rel') loadReleases();
    if (view === 'rules') loadRules();
    if (view === 'gate') loadGate();
    try {
      const list = await invoke('missions_list');
      const mission = list.missions?.find((m) => m.id === list.current);
      window.MissionRoute.select(list.current, mission?.name);
    } catch {
      window.MissionRoute.select('', '');
    }
    go(view);
    $('popbar').hidden = false;
    const sel = $('pop-screen');
    let readingScreens = false;
    let screenKey;
    // Lists the screens for the pop out window picker.
    async function screens() {
      if (document.hidden || readingScreens) return;
      readingScreens = true;
      try {
        const list = await invoke('screens_list');
        const key = JSON.stringify(list);
        if (key === screenKey || document.hidden) return;
        screenKey = key;
        const was = sel.value;
        sel.replaceChildren(
          ...list.map(
            (s) =>
              new Option(
                'Screen ' + (s.index + 1) + (s.primary ? ' (main)' : '') + ', ' + s.width + ' x ' + s.height,
                String(s.index),
              ),
          ),
        );
        if ([...sel.options].some((o) => o.value === was)) sel.value = was;
      } catch (err) {
        $('pop-msg').textContent = String(err);
      } finally {
        readingScreens = false;
      }
    }
    document.addEventListener('visibilitychange', screens);
    screens();
    setInterval(screens, 10000); // a headset's screens come and go
    $('pop-fill').addEventListener('click', () => {
      $('pop-msg').textContent = '';
      invoke('popout_place', { view, screen: Number(sel.value) }).catch((err) => {
        $('pop-msg').textContent = String(err);
      });
    });
    const emit = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.emit;
    let sent = 0;
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
      document.addEventListener(
        ev,
        () => {
          if (emit && Date.now() - sent > 30000) {
            sent = Date.now();
            Promise.resolve(emit('ds-input', null)).catch(() => {});
          }
        },
        { passive: true, capture: true },
      ),
    );
    // the app hides popped windows when it locks; this curtain covers one that is still in view
    const curtain = async () => {
      try {
        $('pop-curtain').hidden = !(await invoke('lock_status')).locked;
      } catch {
        /* tried again soon */
      }
    };
    curtain();
    setInterval(curtain, 5000);
  }

  // Starts the window: reads app info, wires every view, shows setup or the studio.
  async function start() {
    if (!invoke) {
      setState('bad', 'No app bridge');
      return;
    }
    if (POP) {
      startPop(POP);
      return;
    }
    let info = null;
    try {
      info = await invoke('app_info');
      $('versions').textContent =
        'App ' +
        info.app_version +
        (info.app_commit ? ' (build ' + info.app_commit + ')' : '') +
        ' · Kit ' +
        (info.kit_version || 'missing');
      $('workspace').textContent = info.workspace;
      shared.chosen = info.optional || [];
    } catch (err) {
      $('versions').textContent = String(err);
    }
    // VR is optional: without the "vr" part every headset screen and button is hidden.
    const vrHide = () => {
      document.body.classList.toggle('novr', !shared.chosen.includes('vr'));
      document.body.classList.toggle('noa3d', !shared.chosen.includes('amazing3d'));
    };
    vrHide();
    document.addEventListener('ds-vr', async () => {
      try {
        const i = await invoke('app_info');
        shared.chosen = i.optional || [];
      } catch {
        /* keeps the last answer */
      }
      vrHide();
    });
    document.addEventListener('ds-recheck', () => {
      check();
    });
    // A popped window's Open in main window: this window comes forward on that section (popout_back).
    if (listen)
      listen('ds-goto', (e) => {
        if (POPS.includes(e.payload)) go(e.payload, true);
      });
    window.DSOpenVault = openVault;
    window.DS = { openVault, check, go, vaultOpen };
    $('recheck').addEventListener('click', check);
    $('runx-back').addEventListener('click', () => {
      const b = shared.runBack;
      go(b.view, true);
      requestAnimationFrame(() => {
        $('stage').scrollTop = b.top;
      });
    });
    wireShell();
    wireLock();
    wireSpeech();
    wireRust();
    wireRunner();
    wireAutostart();
    wireMove();
    wireGlossary();
    wireAdmin();
    wireDevices();
    wirePlay();
    wireMap();
    wireSec();
    wireA3d();
    if (!POP) {
      wireBot();
      wireMission();
      wireHome();
      wirePublish();
    }
    $('show-me').addEventListener('click', () => {
      const o = document.getElementById('walkoffer');
      if (o) o.remove();
      if (window.Tour) window.Tour.walk(current);
    });
    const move = $('move-private-dialog'),
      display = $('move-screen'),
      moveStatus = $('move-status');
    $('move-private').onclick = async () => {
      moveStatus.textContent = 'Checking displays...';
      display.replaceChildren();
      $('move-go').disabled = true;
      move.showModal();
      try {
        const screens = await invoke('screens_list');
        display.replaceChildren(
          ...screens.map(
            (s) =>
              new Option(
                'Screen ' + (s.index + 1) + (s.primary ? ' (main)' : '') + ' / ' + s.width + ' x ' + s.height,
                String(s.index),
              ),
          ),
        );
        $('move-go').disabled = screens.length < 2;
        moveStatus.textContent = screens.length < 2 ? 'Connect a second display, then reopen this picker.' : '';
      } catch (err) {
        moveStatus.textContent = String(err);
      }
    };
    $('move-cancel').onclick = () => move.close();
    $('move-go').onclick = async () => {
      if (display.selectedIndex < 0) return;
      try {
        await invoke('main_place', { screen: Number(display.value) });
        move.close();
      } catch (err) {
        moveStatus.textContent = String(err);
      }
    };
    $('pop-out').addEventListener('click', () => {
      $('pop-err').hidden = true;
      invoke('popout_open', { view: current }).catch((err) => {
        $('pop-err').textContent = String(err);
        $('pop-err').hidden = false;
      });
    });
    // input in a popped window counts as being here, for the screen lock's quiet time
    if (listen)
      listen('ds-input', () => {
        shared.lastInput = Date.now();
      });
    // a Mission an agent asked for and you approved: the app says so, and the hangar and the picker draw again (the
    // app's missions-changed event is passed on as the page's own missions-changed)
    if (listen) listen('missions-changed', () => document.dispatchEvent(new Event('missions-changed')));
    // AN AGENT ASKS TO USE A KEY (keyhand.rs): the card shows the oldest waiting request; a yes needs a fresh code.
    const ka = $('keyask');
    let kaNow = null;
    // Shows the next waiting agent key ask, if any.
    async function kaShow() {
      let asks;
      try {
        asks = await invoke('key_asks');
      } catch {
        asks = [];
      }
      kaNow = asks[0] || null;
      if (!kaNow) {
        ka.hidden = true;
        return;
      }
      $('ka-agent').textContent = kaNow.agent;
      $('ka-title').textContent = kaNow.title.charAt(0).toLowerCase() + kaNow.title.slice(1);
      $('ka-key').textContent = kaNow.key;
      $('ka-key-row').hidden = !kaNow.key;
      $('ka-what').textContent = kaNow.what;
      $('ka-session-row').hidden = kaNow.confirm !== 'session';
      $('ka-session').checked = false;
      $('ka-more').textContent = asks.length > 1 ? asks.length - 1 + ' more waiting.' : '';
      $('ka-err').hidden = true;
      $('ka-code').value = '';
      $('ka-code').required = true;
      if (ka.hidden && window.Narrate) window.Narrate.alert(window.Narrate.LINES.keyAsk, { shown: true });
      ka.hidden = false;
      $('ka-code').focus();
    }
    // Answers the shown key ask yes or no, with a code where needed.
    async function kaAnswer(yes) {
      if (!kaNow) return;
      try {
        await invoke('key_answer', {
          id: kaNow.id,
          yes,
          session: yes && $('ka-session').checked,
          code: yes ? $('ka-code').value : '',
        });
        kaShow();
      } catch (err) {
        $('ka-err').textContent = String(err);
        $('ka-err').hidden = false;
      }
    }
    $('ka-form').addEventListener('submit', (e) => {
      e.preventDefault();
      kaAnswer(true);
    });
    $('ka-no').addEventListener('click', () => kaAnswer(false));
    if (listen) listen('key-ask', kaShow);
    $('set-3d').checked = c3On();
    $('set-3d').addEventListener('change', () => {
      const on = $('set-3d').checked;
      store.set('set.3d', on ? '1' : '0');
      // the switch sets every chart at once; a chart's own 3D / Flat pick can change it again after
      for (const id of Object.keys(c3)) {
        store.set('c3.' + id, on ? '3d' : 'flat');
        c3Show(id);
      }
      for (const k of ['pt.flat', 'lm.flat']) store.set(k, on ? '0' : '1');
      shared.ptFlat = !on;
      shared.lmFlat = !on;
      if (ptOpen) ptCharts(ptOpen);
      if (lm) lmDraw();
    });
    vrApply();
    $('set-vr').checked = vrOn();
    $('vr-spread').hidden = !vrOn();
    $('set-vr').addEventListener('change', () => {
      const on = $('set-vr').checked;
      store.set('set.vr', on ? '1' : '0');
      vrApply();
      $('vr-spread').hidden = !on;
      $('vr-msg').textContent = '';
      // VR turns the 3D views on (the 3D switch can turn them off again)
      if (on && !$('set-3d').checked) {
        $('set-3d').checked = true;
        $('set-3d').dispatchEvent(new Event('change'));
      }
    });
    $('vr-spread').addEventListener('click', async () => {
      $('vr-msg').textContent = 'Opening...';
      try {
        const n = await invoke('vr_spread');
        $('vr-msg').textContent = n + ' windows placed. Drag any of them to another screen, or use its Screen list.';
      } catch (err) {
        $('vr-msg').textContent = String(err);
      }
    });
    if (info) {
      $('sb-versions').textContent = $('versions').textContent;
      $('sb-ws').textContent = 'Workspace: ' + info.workspace;
    }
    wireVault();
    invoke('vault_status')
      .then(drawVault)
      .catch(() => {
        $('sb-vault').textContent = 'Vault: could not be read';
      });
    wireAuto();
    wireLocal();
    wirePlace();
    wireOptional();
    loadReleases();
    loadRules();
    loadDrive();
    loadUpdates();
    setInterval(loadUpdates, UPD_EVERY);
    // Coming back to the window after 10 minutes or more looks again, so a release made meanwhile shows at once.
    let updAt = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && Date.now() - updAt > 10 * 60 * 1000) {
        updAt = Date.now();
        loadUpdates();
      }
    });
    document.addEventListener('visibilitychange', loadDrive);
    setInterval(loadDrive, 30000);
    $('enter').addEventListener('click', () => showStudio(true));
    $('enter-preview').addEventListener('click', () => showStudio(true));
    // About: the one outside page this window can open, a fixed address held in the app (open_game takes no argument).
    $('play-game').addEventListener('click', () => {
      invoke('open_game').catch((err) => {
        $('error').textContent = String(err);
        $('error').hidden = false;
      });
    });
    // About is a popup from the header button. A native
    // <dialog>: Escape closes it, focus returns to the button, and a click on the dimmed backdrop closes it too.
    const dlg = $('about-dlg');
    const menu = $('menu');
    $('about-open').addEventListener('click', () => {
      menu.open = false;
      dlg.showModal();
    });
    // Open source licenses (About): the big text loads as the app's own script the first time it is opened.
    $('about-lic').addEventListener('click', () => {
      const lic = $('lic-dlg');
      lic.showModal();
      if (window.DS_LICENSES) return;
      const sc = document.createElement('script');
      sc.src = 'licenses.js';
      sc.onload = () => ($('lic-text').textContent = window.DS_LICENSES || 'The licenses file is missing.');
      sc.onerror = () => ($('lic-text').textContent = 'The licenses file is missing.');
      document.head.append(sc);
    });
    $('lic-close').addEventListener('click', () => $('lic-dlg').close());
    $('menu-setup').addEventListener('click', () => {
      menu.open = false;
      showSetup();
    });
    // The required security update bar opens Home's Updates card.
    $('req-bar-go').addEventListener('click', () => {
      go('home', true);
      const c = $('upd-list');
      if (c) c.scrollIntoView({ block: 'center' });
    });
    // Finish setup (top bar, while setup is left) brings the setup guide back after it was closed for now.
    $('tb-finish').addEventListener('click', () => {
      if (window.Wizard) window.Wizard.open();
      else showSetup();
    });
    // Play the demo (setup screen): Samantha's grand tour on pretend data, any time.
    $('setup-demo').addEventListener('click', () => {
      if (window.Tour) window.Tour.start(null, 'first');
    });
    $('menu-initiate').addEventListener('click', () => {
      menu.open = false;
      if (window.Initiate) window.Initiate.open();
    });
    // Check for updates now: the same signed check the app runs every 30 minutes, shown in Home's Updates card, with
    // the robot saying what it found.
    $('menu-updates').addEventListener('click', async () => {
      menu.open = false;
      go('home');
      if (window.Bot) window.Bot.come('scan', 'Checking for updates now.', { kind: 'updates', always: true });
      shared.lastDue = null;
      await loadUpdates();
      if (!window.Bot) return;
      if (shared.lastDue === null)
        window.Bot.come('idle', 'Updates could not be checked just now. The Updates card says why.', {
          kind: 'updates',
          always: true,
        });
      else if (!shared.lastDue.length)
        window.Bot.come('thumb', 'You are up to date.', { kind: 'updates', always: true });
      else
        window.Bot.come(
          'cheer',
          shared.lastDue.some((i) => i.id === 'node')
            ? 'Bundled Node.js updates with DreamSuite. See the Updates card for details and any required actions.'
            : shared.lastDue.map((i) => i.name + ' ' + i.latest).join(', ') +
                ' ready. Install it from the Updates card.',
          { kind: 'updates', always: true },
        );
      const card = $('upd-list');
      if (card) card.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    });
    $('menu-play').addEventListener('click', () => {
      menu.open = false;
      $('play-game').click();
    });
    // The menu closes on Escape and on a click outside it, as a menu should.
    document.addEventListener('click', (e) => {
      if (menu.open && !menu.contains(e.target)) menu.open = false;
    });
    menu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menu.open) {
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    });
    $('about-close').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
    // FIRST RUN: ask where the workspace goes, then which optional parts, before the app makes
    // anything on disk. Each answer is kept; a later start skips what was already answered.
    const askOpt = () => {
      if (info && !info.optional_asked) {
        shared.afterOpt = check;
        openOptional(true);
      } else check();
    };
    // The VR question comes first: the first start asks whether the user has a VR headset.
    const askOptional = () => {
      if (info && !info.vr_asked && window.Initiate) window.Initiate.vrAsk(askOpt);
      else askOpt();
    };
    if (info && !info.workspace_chosen) {
      setState('busy', 'Welcome');
      $('setup-progress').textContent = 'First, two questions.';
      shared.afterPlace = askOptional;
      placeOpen(true);
    } else askOptional();
  }
  start();
  // PLAY LESSON FROM HELP: help.html's Play lesson opens index.html?train=<section>, and Samantha
  // teaches that lesson one step at a time (samstage.js); only a help section with steps plays.
  const trainId = new URLSearchParams(location.search).get('train');
  if (trainId && /^[a-z0-9-]{1,80}$/.test(trainId) && !POP)
    setTimeout(() => {
      if (window.SamStage && window.SamStage.train) window.SamStage.train(trainId);
    }, 900);
})();
