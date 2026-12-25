// INITIATE SETUP PROJECT. One window walks the user through: the questions, then each automatic step with its own
// confirmation (what happened, what comes next, what to do when it did not work). Also the VR question on first start
// and the Add VR wizard.
// Flow: open shows the questions; go runs mission_create (with the answers), setup_run (the 2FA Auth Code), then
// first_test commit, install, browser and check, one confirmed window each; a stopped setup carries on from its next
// step (resume, the mission id and step kept in localStorage). vrAsk and vrAdd call vr_choose and mission_vr_add. Every
// answer is a word from a fixed list; the app checks them again (initiate.rs).
// Works with: src-tauri/src/initiate.rs and lib.rs (the commands), ui/index.html (#ini-dlg, #vrq-dlg, #vra-dlg),
// ui/app.js (vault, recheck, the VR hiding), ui/robot.js.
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
  const THEMES = [
    ['space', 'Space Base', "Captain Zorp's surprise party on a busy space base."],
    ['street', 'Night Street', 'The night before the Dream Street Festival, shop by shop.'],
    ['sea', 'Deep Sea Station', 'A sea station opening its glass dome at dawn.'],
  ];
  const STEPS = [
    ['mission', 'Make the mission'],
    ['setup', 'Set it up'],
    ['commit', 'Save it on a branch'],
    ['install', 'Install the tools'],
    ['browser', 'Get the test browser'],
    ['check', 'Run the first test'],
  ];
  const AFTER = {
    mission: 'Next the app sets up the harness in it: git, the kit, the checks and the Reactor.',
    setup:
      'Next the app saves the mission as its first commit and opens a branch, so the test compares a change with main.',
    commit: "Next the app installs the game's tools from its package.json (npm install, a few minutes the first time).",
    install: 'Next it gets the browser the device review and the play tester drive (once per computer).',
    browser: "Last, the first test: every check in the harness runs, as your agents' changes will.",
    check:
      'Dream Street is set up and tested. The other lessons open from the Missions screen and the training manual.',
  };
  let answers = null;
  let vrHas = false;
  // Where a stopped setup picks up again: the mission's id and the next step (no keys, no codes, no answers kept).
  const SAVE = 'ds-initiate';
  const saved = () => {
    try {
      const v = JSON.parse(localStorage.getItem(SAVE) || 'null');
      return v && /^[a-z0-9-]{2,32}$/.test(v.id) && v.at >= 1 && v.at < STEPS.length ? v : null;
    } catch {
      return null;
    }
  };
  // Keeps the next step to run for this mission, or forgets it once the setup is finished.
  const remember = (next) => {
    const v = saved();
    const id = answers.id || (v && v.id);
    if (!id) return;
    if (next >= STEPS.length) localStorage.removeItem(SAVE);
    else localStorage.setItem(SAVE, JSON.stringify({ id, name: answers.name, at: next }));
  };

  // Shows one page of the window: a title, the body nodes, and its buttons.
  function page(title, nodes, buttons) {
    $('ini-h').textContent = title;
    const b = $('ini-body');
    b.textContent = '';
    b.append(...nodes);
    const a = $('ini-actions');
    a.textContent = '';
    buttons.forEach(([label, cls, fn]) => {
      const x = el('button', cls, label);
      x.type = 'button';
      x.addEventListener('click', fn);
      a.append(x);
    });
    const first = a.querySelector('button');
    if (first) first.focus();
  }
  // The steps strip on top: done, now, still to come.
  function strip(now, done) {
    const ol = el('ol', 'ini__steps');
    STEPS.forEach(([, t], i) => {
      const li = el('li', 'ini__s' + (i < done ? ' ini__s--done' : i === now ? ' ini__s--now' : ''), t);
      ol.append(li);
    });
    return ol;
  }
  // A labelled pick from a fixed list (radio buttons in a row).
  function picks(name, legend, list, value) {
    const f = el('fieldset', 'ini__picks');
    f.append(el('legend', '', legend));
    list.forEach(([v, t]) => {
      const l = el('label', 'ini__pick');
      const i = el('input');
      i.type = 'radio';
      i.name = name;
      i.value = String(v);
      i.checked = String(v) === String(value);
      l.append(i, el('span', '', t));
      f.append(l);
    });
    return f;
  }
  const val = (name) => {
    const x = document.querySelector('#ini-body input[name="' + name + '"]:checked');
    return x ? x.value : null;
  };

  // Opens the window at its welcome page.
  async function open() {
    try {
      const info = await invoke('app_info');
      vrHas = (info.optional || []).includes('vr');
    } catch {
      vrHas = false;
    }
    answers = {
      name: 'Dream Street',
      purpose: 'Our test project: a hidden-object game that proves the harness works on every device.',
      theme: 'space',
      mood: 'upbeat',
      difficulty: 'pilot',
      levels: 5,
      jokes: true,
      clutter: 'busy',
      vr: vrHas,
    };
    welcome();
    $('ini-dlg').showModal();
  }
  // Page 1: what is about to happen, in short.
  function welcome() {
    const p = el('div');
    const back = saved();
    if (back) {
      p.append(
        el(
          'p',
          'tl',
          'In short: "' +
            back.name +
            '" stopped before ' +
            STEPS[back.at][1].toLowerCase() +
            '. Carry on from there, or start a new test project.',
        ),
        strip(back.at, back.at),
      );
      page(
        'Initiate Setup Project',
        [p],
        [
          ['Carry on', 'go', () => resume(back)],
          [
            'Start a new one',
            'ghost',
            () => {
              localStorage.removeItem(SAVE);
              welcome();
            },
          ],
          ['Not now', 'ghost', () => $('ini-dlg').close()],
        ],
      );
      return;
    }
    p.append(
      el(
        'p',
        'tl',
        'In short: answer four quick questions, approve creation and setup with separate 2FA codes, and the app makes Dream Street, sets up its harness and runs its first test. Each step shows what it did before the next one starts.',
      ),
      el(
        'p',
        'hint',
        'Dream Street is the test project: a hidden-object game that has to work on a phone, a tablet and a computer. Setting it up walks every part of DreamSuite once. The other lessons come after it.',
      ),
      strip(-1, 0),
    );
    page(
      'Initiate Setup Project',
      [p],
      [
        ['Start', 'go', scope],
        ['Not now', 'ghost', () => $('ini-dlg').close()],
      ],
    );
  }
  // A local starter fills only visible design choices. The user still reviews every step.
  function presets() {
    const group = el('fieldset', 'ini__picks');
    group.append(el('legend', '', 'Optional local starters. No AI needed.'));
    const status = el('p', 'hint');
    status.setAttribute('role', 'status');
    // Never set a project path, permissions, VR, credentials or remote services from a preset.
    function add(title, levels, difficulty, theme, mood, clutter) {
      const b = el('button', 'ghost', title);
      b.type = 'button';
      b.addEventListener('click', () => {
        for (const [key, value] of Object.entries({ levels, difficulty })) {
          const input = $('ini-body').querySelector('input[name="' + key + '"][value="' + value + '"]');
          input.checked = true;
        }
        Object.assign(answers, { theme, mood, clutter });
        status.textContent =
          'Draft ready. ' +
          levels +
          ' levels, ' +
          difficulty +
          ', ' +
          THEMES.find((x) => x[0] === theme)[1] +
          ', ' +
          mood +
          ' music, ' +
          clutter +
          ' scenery. Review or change each choice before creating.';
      });
      group.append(b);
    }
    add('Quick trial', 3, 'cadet', 'sea', 'chill', 'calm');
    add('Festival', 5, 'pilot', 'street', 'upbeat', 'busy');
    add('Deep space challenge', 8, 'commander', 'space', 'spooky', 'packed');
    group.append(status);
    return group;
  }
  // Page 2: the name and the scope (how many levels, how hard).
  function scope() {
    const name = el('label', 'ini__field', 'Name your project');
    const n = el('input');
    n.id = 'ini-name';
    n.maxLength = 32;
    n.value = answers.name;
    name.append(n);
    page(
      '1 of 4: Name and scope',
      [
        name,
        presets(),
        picks(
          'levels',
          'How many levels to finish the mission?',
          [
            [3, '3, a quick test'],
            [5, '5, the usual'],
            [8, '8, the long haul'],
          ],
          answers.levels,
        ),
        picks(
          'difficulty',
          'How hard?',
          [
            ['cadet', 'Cadet'],
            ['pilot', 'Pilot'],
            ['commander', 'Commander'],
          ],
          answers.difficulty,
        ),
      ],
      [
        [
          'Next: the theme',
          'go',
          () => {
            answers.name = (n.value.trim() || 'Dream Street').slice(0, 32);
            answers.levels = Number(val('levels'));
            answers.difficulty = val('difficulty');
            theme();
          },
        ],
        ['Back', 'ghost', welcome],
      ],
    );
  }
  // Page 3: the three themes, each with a picture of the real game.
  function theme() {
    const f = el('fieldset', 'ini__themes');
    f.append(el('legend', '', 'Pick the theme. Each one is a different place, with its own story, rooms and crew.'));
    THEMES.forEach(([v, t, what]) => {
      const l = el('label', 'ini__theme');
      const i = el('input');
      i.type = 'radio';
      i.name = 'theme';
      i.value = v;
      i.checked = v === answers.theme;
      const im = el('img');
      im.src = 'initiate/' + v + '.webp';
      im.alt = '';
      l.append(i, im, el('strong', '', t), el('span', 'hint', what));
      f.append(l);
    });
    page(
      '2 of 4: The theme',
      [f],
      [
        [
          'Next: the fun stuff',
          'go',
          () => {
            answers.theme = val('theme');
            fun();
          },
        ],
        ['Back', 'ghost', scope],
      ],
    );
  }
  // Page 4: the fun extras (music, jokes, how busy), and the VR view when this computer has VR on.
  function fun() {
    const nodes = [
      picks(
        'mood',
        'The music',
        [
          ['chill', 'Chill'],
          ['upbeat', 'Upbeat'],
          ['spooky', 'Spooky'],
        ],
        answers.mood,
      ),
      picks(
        'jokes',
        "The crew's jokes when you poke them",
        [
          ['true', 'Jokes on'],
          ['false', 'Polite only'],
        ],
        String(answers.jokes),
      ),
      picks(
        'clutter',
        'How busy the place is',
        [
          ['calm', 'Calm'],
          ['busy', 'Busy'],
          ['packed', 'Packed'],
        ],
        answers.clutter,
      ),
    ];
    if (vrHas)
      nodes.push(
        picks(
          'vr',
          'A VR view to play it in your headset',
          [
            ['true', 'Yes, add it'],
            ['false', 'No VR view'],
          ],
          String(answers.vr),
        ),
      );
    nodes.push(
      el(
        'p',
        'hint',
        'Samantha and the robot hide in every level whatever you pick: finding them is part of the test.',
      ),
    );
    page('3 of 4: The fun stuff', nodes, [
      [
        'Next: check and go',
        'go',
        () => {
          answers.mood = val('mood');
          answers.jokes = val('jokes') === 'true';
          answers.clutter = val('clutter');
          answers.vr = vrHas && val('vr') !== 'false';
          review();
        },
      ],
      ['Back', 'ghost', theme],
    ]);
  }
  // Page 5: the answers in one list, and the 2FA Auth Code that lets the app set it up.
  function review() {
    const t = THEMES.find((x) => x[0] === answers.theme);
    const dl = el('dl', 'facts');
    [
      ['Name', answers.name],
      ['Theme', t[1]],
      ['Levels', String(answers.levels)],
      ['Difficulty', answers.difficulty],
      ['Music', answers.mood],
      ['Crew jokes', answers.jokes ? 'on' : 'polite only'],
      ['How busy', answers.clutter],
      ['VR view', answers.vr ? 'yes' : 'no'],
    ].forEach(([k, v]) => dl.append(el('dt', '', k), el('dd', '', v)));
    const code = el('label', 'ini__field', '2FA Auth Code');
    const c = el('input');
    c.id = 'ini-code';
    c.inputMode = 'numeric';
    c.maxLength = 6;
    c.autocomplete = 'one-time-code';
    c.placeholder = '123456';
    code.append(c);
    const vault = el('p', 'auto__vault');
    vault.hidden = true;
    vault.append(el('span', '', 'Your key vault is shut. It holds the code that guards setting up. '));
    const vb = el('button', 'go', 'Open the key vault');
    vb.type = 'button';
    vb.addEventListener('click', () => {
      $('ini-dlg').close();
      if (window.DSOpenVault) window.DSOpenVault();
    });
    vault.append(vb);
    invoke('vault_status')
      .then((v) => {
        vault.hidden = !!v.open;
      })
      .catch(() => {
        vault.hidden = false;
      });
    page(
      '4 of 4: Check and go',
      [
        el(
          'p',
          'tl',
          "In short: the app makes the mission with these answers, sets it up and tests it. You can change everything later in the game's src/mission.js.",
        ),
        dl,
        vault,
        code,
      ],
      [
        [
          'Make it and set it up',
          'go',
          () => {
            const v = c.value.trim();
            if (!/^\d{6}$/.test(v)) {
              c.focus();
              c.setCustomValidity('Type the 6 digits from your authenticator app');
              c.reportValidity();
              return;
            }
            go(v);
          },
        ],
        ['Back', 'ghost', fun],
      ],
    );
  }
  // Shows a step's confirmation window: what happened, its last lines, and what comes next (or what to do).
  function confirm(i, ok, said, tail, needs, next, retry) {
    const nodes = [
      strip(i, ok ? i + 1 : i),
      el('p', ok ? 'ini__ok' : 'ini__bad', (ok ? 'Done: ' : 'Not done: ') + said),
    ];
    if (tail && tail.length) {
      const d = el('details', 'ini__tail');
      d.append(el('summary', '', 'What it printed (last lines)'));
      const pre = el('pre');
      pre.textContent = tail.join('\n');
      d.append(pre);
      if (!ok) d.open = true;
      nodes.push(d);
    }
    if (!ok && needs) nodes.push(el('p', 'warn-line', 'What to do: ' + needs));
    if (ok) nodes.push(el('p', 'hint', AFTER[STEPS[i][0]]));
    if (window.Bot && ok)
      window.Bot.come(i === STEPS.length - 1 ? 'cheer' : 'thumb', ok ? STEPS[i][1] + ': done.' : '', {
        kind: 'ini',
        always: true,
        from: 'setup',
      });
    const last = i === STEPS.length - 1;
    page(
      STEPS[i][1],
      nodes,
      ok
        ? [
            [last ? 'Open the mission' : 'Continue', 'go', last ? finish : next],
            [
              'Stop here',
              'ghost',
              () => {
                $('ini-dlg').close();
                recheck();
              },
            ],
          ]
        : [
            ['Try again', 'go', retry],
            [
              'Stop here',
              'ghost',
              () => {
                $('ini-dlg').close();
                recheck();
              },
            ],
          ],
    );
  }
  // Shows that a step is running, with the robot at work.
  function busy(i) {
    const bar = el('div', 'progress ini__bar');
    const fill = el('span');
    bar.append(fill);
    const now = el('p', 'ini__now', 'Starting...');
    const seen = el('pre', 'ini__live');
    const clock = el('p', 'hint', '');
    const t0 = Date.now();
    page(
      STEPS[i][1],
      [
        strip(i, i),
        el(
          'p',
          'hint',
          'Working on it. The bar and the lines below move as it goes; this window says what happened when it is done.',
        ),
        bar,
        now,
        seen,
        clock,
      ],
      [],
    );
    live = { fill, now, seen, total: 0, done: 0, lines: [], t0, clock };
    bar.dataset.unknown = '';
    clearInterval(tick);
    tick = setInterval(() => {
      if (!live || live.clock !== clock || !$('ini-dlg').open) {
        clearInterval(tick);
        return;
      }
      const s = Math.round((Date.now() - t0) / 1000);
      clock.textContent = 'Running for ' + (s >= 60 ? Math.floor(s / 60) + ' min ' : '') + (s % 60) + ' s.';
    }, 1000);
  }
  let tick = 0;
  // The step's live state: the bar, what runs now and the last few printed lines (from the app's ds-first-line event).
  let live = null;
  // Reads one printed line: a precheck's suite count, the suite that starts and each that ends move the bar.
  function onLine(l) {
    if (!live || !$('ini-dlg').open) return;
    const t = String(l);
    let m = /^\[harness\] (\d+) of (\d+) suites:.*?(?:so (\d+) run)?\.?$/.exec(t);
    if (m) {
      live.total = Number(m[1]);
    }
    m = /^\[harness\] (\S+) \((.+)\)$/.exec(t);
    if (m)
      live.now.textContent =
        'Now running: ' + m[1] + (live.total ? ' (' + (live.done + 1) + ' of ' + live.total + ')' : '');
    m = /^\[harness\] (\S+) (passed in|FAILED in|stopped in|NOT RUN IN FULL|kept:)/.exec(t);
    if (m) {
      live.done++;
      live.now.textContent =
        m[1] +
        (m[2] === 'FAILED in'
          ? ' failed'
          : m[2] === 'passed in'
            ? ' passed'
            : m[2] === 'kept:'
              ? ' kept its pass'
              : ' did not finish') +
        (live.total ? ' (' + live.done + ' of ' + live.total + ' done)' : '');
    }
    if (live.total) {
      live.fill.style.width = Math.min(100, Math.round((100 * live.done) / live.total)) + '%';
      live.fill.parentNode.removeAttribute('data-unknown');
    }
    if (t.trim()) {
      live.lines.push(t.slice(0, 200));
      if (live.lines.length > 4) live.lines.shift();
      live.seen.textContent = live.lines.join('\n');
    }
  }
  {
    const L = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
    if (L) L('ds-first-line', (e) => onLine(e.payload));
  }
  // Tells the rest of the app that the mission and setup changed.
  function recheck() {
    document.dispatchEvent(new Event('missions-changed'));
    document.dispatchEvent(new Event('ds-recheck'));
  }

  // Runs the automatic steps one by one, each confirmed before the next.
  async function go(code) {
    busy(0);
    try {
      const r = await invoke('mission_create', {
        code,
        details: { stage: 'internal prototype' },
        name: answers.name,
        purpose: answers.purpose,
        repo: '',
        kind: 'dream-street',
        choices: {
          theme: answers.theme,
          mood: answers.mood,
          difficulty: answers.difficulty,
          levels: answers.levels,
          jokes: answers.jokes,
          clutter: answers.clutter,
          vr: answers.vr,
        },
      });
      answers.id = r.current;
      remember(1);
      recheck();
      confirm(
        0,
        true,
        'the mission "' + answers.name + '" is in your workspace\'s projects folder, with your answers in its game.',
        [],
        null,
        codeAgain,
        null,
      );
    } catch (e) {
      confirm(
        0,
        false,
        String(e),
        [],
        'If a mission with this name is there already, go Back and pick another name.',
        null,
        review,
      );
    }
  }
  // Step 2: the kit's setup, with the code typed on the last page.
  async function setup(code) {
    busy(1);
    try {
      const job = { project: answers.name, branch: 'main', marker: '', runner: 'local', proof: false };
      const r = await invoke('setup_run', { job, code });
      const bad = r.did.filter((d) => !d.ok);
      if (!bad.length) remember(2);
      confirm(
        1,
        !bad.length,
        bad.length
          ? bad.map((d) => d.what).join(' ')
          : r.did.length + ' steps done: ' + r.did.map((d) => d.what).join('; ') + '.',
        [],
        'Fix what it names, then press Try again for a fresh code.',
        () => step(2),
        codeAgain,
      );
      recheck();
    } catch (e) {
      confirm(
        1,
        false,
        String(e),
        [],
        'A code works once: wait for the next one in your authenticator app. If the vault is shut, open it from the toolbar padlock.',
        null,
        codeAgain,
      );
    }
  }
  // Asks for a fresh 2FA Auth Code and sets up the mission already made (it is never made twice).
  function codeAgain() {
    const code = el('label', 'ini__field', '2FA Auth Code');
    const c = el('input');
    c.id = 'ini-code';
    c.inputMode = 'numeric';
    c.maxLength = 6;
    c.autocomplete = 'one-time-code';
    c.placeholder = '123456';
    code.append(c);
    page(
      STEPS[1][1],
      [strip(1, 1), el('p', 'hint', 'Type a fresh code from your authenticator app. The vault must be open.'), code],
      [
        [
          'Set it up',
          'go',
          () => {
            const v = c.value.trim();
            if (!/^\d{6}$/.test(v)) {
              c.focus();
              return;
            }
            setup(v);
          },
        ],
        [
          'Stop here',
          'ghost',
          () => {
            $('ini-dlg').close();
            recheck();
          },
        ],
      ],
    );
  }
  // Boards the stopped mission again and carries on at its next step.
  async function resume(back) {
    answers = Object.assign(answers || {}, { id: back.id, name: back.name });
    try {
      await invoke('mission_pick', { id: back.id });
      recheck();
    } catch (e) {
      localStorage.removeItem(SAVE);
      page(
        'Initiate Setup Project',
        [el('p', 'ini__bad', 'Not done: ' + String(e) + '. Start a new test project instead.')],
        [['Start again', 'go', welcome]],
      );
      return;
    }
    if (back.at === 1) codeAgain();
    else step(back.at);
  }
  // Steps 3 to 6: the first test run, one command each.
  async function step(i) {
    busy(i);
    try {
      const r = await invoke('first_test', { step: STEPS[i][0] });
      if (r.ok) remember(i + 1);
      confirm(
        i,
        r.ok,
        r.said,
        r.tail,
        r.needs,
        () => step(i + 1),
        () => step(i),
      );
    } catch (e) {
      confirm(i, false, String(e), [], null, null, () => step(i));
    }
  }
  // The end: the mission is boarded; the robot cheers and Missions opens.
  function finish() {
    $('ini-dlg').close();
    recheck();
    const b = document.querySelector('[data-go="missions"]');
    if (b) b.click();
  }

  // THE VR QUESTION (first start) and THE ADD VR WIZARD. No: every headset screen stays hidden; it all still updates.
  function vrAsk(after) {
    $('vrq-dlg').showModal();
    const answer = async (on) => {
      try {
        await invoke('vr_choose', { on });
      } catch {
        /* asked again next start */
      }
      $('vrq-dlg').close();
      document.dispatchEvent(new Event('ds-vr'));
      if (after) after();
    };
    $('vrq-yes').onclick = () => answer(true);
    $('vrq-no').onclick = () => answer(false);
  }
  // The Add VR wizard: what VR needs, what turns on, then on, then (for Dream Street) its VR view.
  function vrAdd() {
    const dlg = $('vra-dlg');
    let n = 0;
    const pages = [
      [
        'What you need',
        "A Meta Quest 3 (or another headset) showing this computer through Windows Mixed Reality Link or Air Link. DreamSuite's VR checks themselves need no headset: they play your VR pages on a stand-in Quest 3 and Vision Pro.",
      ],
      [
        'What turns on',
        'The VR test yard in the side menu, VR mode in Settings (bigger text and Spread to screens), Enter VR on the Logic map, the headset pictures in Device review, and the automatic VR wiring: any page with an Enter VR button goes into check:vr by itself.',
      ],
      [
        'Turn it on',
        'Press Turn VR on. If the mission on board is Dream Street, the app also adds its VR view (vr.html) and wires it into the checks. For any Mission, open VR test yard to create a separate Orbit Lab. Turning VR off in Settings keeps your files.',
      ],
    ];
    // Draws the wizard's current page.
    const draw = () => {
      $('vra-h').textContent = 'Add VR: ' + (n + 1) + ' of 3, ' + pages[n][0];
      $('vra-t').textContent = pages[n][1];
      $('vra-out').textContent = '';
      $('vra-next').textContent = n < 2 ? 'Next' : 'Turn VR on';
      $('vra-back').hidden = n === 0;
    };
    $('vra-back').onclick = () => {
      n = Math.max(0, n - 1);
      draw();
    };
    $('vra-close').onclick = () => dlg.close();
    $('vra-next').onclick = async () => {
      if (n < 2) {
        n += 1;
        draw();
        return;
      }
      try {
        await invoke('vr_choose', { on: true });
        document.dispatchEvent(new Event('ds-vr'));
        let added = [];
        try {
          added = await invoke('mission_vr_add');
        } catch (e) {
          added = ['VR is on. ' + String(e)];
        }
        $('vra-out').textContent = 'Done: VR is on. ' + (added.length ? added.join('; ') + '.' : '');
        $('vra-next').textContent = 'Close';
        $('vra-next').onclick = () => dlg.close();
        $('vra-back').hidden = true;
        if (window.Bot)
          window.Bot.come('thumb', 'VR is on. The VR test yard is in the side menu now.', {
            kind: 'vr-add',
            always: true,
            from: 'settings',
          });
      } catch (e) {
        $('vra-out').textContent = 'Not done: ' + String(e);
      }
    };
    draw();
    dlg.showModal();
  }

  window.Initiate = { open, vrAsk, vrAdd };
  document.addEventListener('DOMContentLoaded', () => {
    for (const id of ['ini-open', 'mi-initiate']) {
      const b = $(id);
      if (b) b.addEventListener('click', open);
    }
    for (const id of ['vr-add', 'menu-vr-add']) {
      const b = $(id);
      if (b) b.addEventListener('click', vrAdd);
    }
    // Bind confirmation to the Mission shown. Switching Missions invalidates the request in Rust.
    const review = $('lab-review');
    const create = $('lab-create');
    const status = $('lab-result');
    if (review && create && status) {
      review.onclick = async () => {
        review.disabled = true;
        create.hidden = true;
        try {
          const list = await invoke('missions_list');
          const mission = list.missions.find((item) => item.id === list.current);
          if (!mission) throw new Error('Select a Mission in Bays first.');
          status.textContent = 'Create vr-lab in ' + mission.name + '? Existing folders will never be replaced.';
          create.hidden = false;
          create.onclick = async () => {
            create.disabled = review.disabled = true;
            status.textContent = 'Creating the room and checking the Mission setup...';
            try {
              const results = await invoke('mission_vr_add', { labMission: mission.id });
              status.textContent =
                results.join('. ') +
                '. From the Mission root run node harness/vr/run.mjs --config vr-lab/checks.json once the kit is installed.';
            } catch (error) {
              status.textContent = String(error);
            } finally {
              create.hidden = true;
              create.disabled = review.disabled = false;
              review.focus();
            }
          };
          create.focus();
        } catch (error) {
          status.textContent = String(error);
        } finally {
          review.disabled = false;
        }
      };
    }
    const off = $('vr-off');
    if (off)
      off.addEventListener('click', async () => {
        try {
          await invoke('vr_choose', { on: false });
        } catch {
          /* stays as it was */
        }
        document.dispatchEvent(new Event('ds-vr'));
      });
  });
})();
