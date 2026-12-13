// MISSIONS (Goliath, 2026-12-13: "multiple projects under one architecture", "a cool spaceship theme ... put the robot
// in where it makes sense"). Each mission is a ship in a bay of the hangar; the helper robot says what is going on.
// The commands take names only (missions.rs checks them against the workspace's own mission folders).
// Flow: load() asks missions_list and draws the hangar; Board, Launch, Dock, Link and Approve each call one
// mission_* command and redraw (or reload when the mission changes).
// Works with: src-tauri/src/missions.rs and lib.rs (the commands), ui/index.html (the Missions view), ui/robot.js,
// ui/samstage.js (Train with Samantha).
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  let state = null; let robot = null; let newForm = null; let focus = null;
  const shipOf = (id) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 'mc/ship' + (1 + (h % 6)) + '.webp'; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // Has the robot say a line in a pose on the Missions screen.
  function say(pose, text) {
    $('mi-say').textContent = text;
    if (!window.Bot) return;
    if (!robot) robot = window.Bot.sit($('mi-robot'), pose, 112);
    else window.Bot.setPose(robot.img, pose);
  }

  // Draws the hangar bays, the toolbar picker and the launch checklist.
  function draw() {
    const l = state;
    const sw = $('mission-pick'); const tb = $('tb-mission');
    sw.textContent = '';
    l.missions.forEach((m) => { const o = el('option', '', m.name); o.value = m.id; sw.append(o); });
    if (l.legacy && !l.current) { const o = el('option', '', 'Loose project (not docked)'); o.value = ''; sw.prepend(o); }
    sw.value = l.current || '';
    tb.hidden = l.missions.length === 0;
    $('mi-adopt').hidden = !l.legacy;
    $('mi-loose').textContent = l.legacy_items.join(', ') + (l.legacy_items.length >= 8 ? ' and more' : '');
    const bays = $('mi-bays'); bays.textContent = '';
    l.missions.forEach((m, i) => {
      const on = m.id === l.current;
      const li = el('li', 'bay' + (on ? ' bay--on' : ''));
      const top = el('div', 'bay__top');
      top.append(el('span', 'bay__n', 'BAY ' + String(i + 1).padStart(2, '0')), el('span', 'bay__id', m.id));
      const img = el('img', 'bay__ship'); img.src = shipOf(m.id); img.alt = '';
      const name = el('h3', 'bay__name', m.name);
      const purpose = el('p', 'bay__purpose', m.purpose || 'No purpose written yet.');
      const repo = repoRow(m);
      const foot = el('div', 'bay__foot');
      foot.append(el('span', 'bay__status', m.status));
      const done = (m.startup || []).filter((x) => x.done).length; const all = (m.startup || []).length;
      const sb = el('button', 'ghost bay__start' + (done === all ? ' bay__start--ok' : ''), done === all ? 'Launched' : 'Start-up ' + done + '/' + all);
      sb.type = 'button'; sb.title = 'Show its launch checklist'; sb.addEventListener('click', () => { focus = m.id; drawLaunch(); $('mi-launch').scrollIntoView({ block: 'nearest' }); });
      foot.append(sb);
      if (on) foot.append(el('span', 'bay__here', 'On board'));
      else { const b = el('button', 'ghost', 'Board'); b.type = 'button'; b.setAttribute('aria-label', 'Board ' + m.name); b.addEventListener('click', () => pick(m.id, m.name)); foot.append(b); }
      li.append(top, img, name, purpose, repo, foot);
      bays.append(li);
    });
    // The open bay is the last tile, so the grid never leaves a hole beside an odd number of ships (Goliath, 2026-12-13:
    // "watch the empty spaces in layouts").
    const open = el('li', 'bay bay--open');
    const top = el('div', 'bay__top'); top.append(el('span', 'bay__n', 'BAY ' + String(l.missions.length + 1).padStart(2, '0')), el('span', 'bay__id', 'open'));
    open.append(top, newForm);
    bays.append(open);
    drawLaunch();
    const cur = l.missions.find((m) => m.id === l.current);
    if (l.legacy) say('wrench', 'Your project is parked loose in the hangar. Give it a name and I will dock it in a bay of its own.');
    else if (!l.missions.length) say('wave', 'The hangar is empty. Launch your first mission below and I will get its bay ready.');
    else if (cur) say('thumb', (l.missions.length === 1 ? 'One ship docked. ' : l.missions.length + ' ships docked. ') + 'Every screen shows ' + cur.name + '. Board another ship to switch.');
    else say('idle', 'Pick a ship to board. Every screen then shows that mission.');
  }

  // The mission's GitHub repository (Goliath, 2026-12-13): a link that opens it on github.com when the card has one; the
  // one found in the project's git settings with a Save button; otherwise a box to link one. The app builds the address
  // from the checked owner/name, so the page only names the mission.
  function repoRow(m) {
    const row = el('div', 'bay__repo');
    const gh = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.03 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.66 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0z"/></svg>';
    const repo = m.repo || m.repo_found;
    if (repo) {
      const b = el('button', 'bay__gh'); b.type = 'button'; b.innerHTML = gh; b.append(el('span', '', 'github.com/' + repo));
      b.title = 'Open ' + repo + ' on GitHub'; b.addEventListener('click', () => invoke('mission_repo_open', { id: m.id }).catch((e) => say('scan', String(e))));
      row.append(b);
      if (!m.repo) { const s = el('button', 'ghost bay__save', 'Save'); s.type = 'button'; s.title = 'Found in its git settings: save it on the card'; s.addEventListener('click', () => setRepo(m.id, repo)); row.append(s); }
      return row;
    }
    const f = el('form', 'form bay__link'); const i = el('input'); i.placeholder = 'Link GitHub: owner/name'; i.maxLength = 200; i.setAttribute('aria-label', 'GitHub repository for ' + m.name);
    const b = el('button', 'ghost', 'Link'); b.type = 'submit';
    f.append(i, b); f.addEventListener('submit', (e) => { e.preventDefault(); setRepo(m.id, i.value); });
    row.append(f);
    return row;
  }

  // The launch checklist for the mission in focus (the one on board unless another bay's Start-up was pressed): each
  // step of docs/STARTUP.md with what is still missing, and the robot naming the next step.
  function drawLaunch() {
    const l = state; const box = $('mi-launch');
    const m = l.missions.find((x) => x.id === focus) || l.missions.find((x) => x.id === l.current) || l.missions[0];
    box.hidden = !m; if (!m) return;
    focus = m.id;
    $('mi-launch-h').textContent = 'Launch checklist: ' + m.name;
    const steps = m.startup || []; const done = steps.filter((x) => x.done).length;
    $('mi-launch-n').textContent = done + ' of ' + steps.length + ' done';
    const ol = $('mi-steps'); ol.textContent = '';
    steps.forEach((st) => {
      const li = el('li', 'launch__step' + (st.done ? ' launch__step--ok' : ''));
      li.append(el('span', 'launch__mark', st.done ? 'Done' : 'To do'), el('span', 'launch__t', st.title));
      if (!st.done && st.why) li.append(el('span', 'launch__why', st.why));
      ol.append(li);
    });
    $('mi-purpose-in').value = m.purpose || '';
    const rulesOk = (steps.find((x) => x.id === 'rules') || {}).done;
    $('mi-starter').hidden = !!rulesOk;
    const ready = steps.filter((x) => x.id !== 'approved').every((x) => x.done);
    $('mi-approve').hidden = !ready || !!m.approved;
    const next = steps.find((x) => !x.done);
    if (l.missions.length && !l.legacy) {
      if (!next) say('cheer', m.name + ' is launched: every start-up step is done and approved.');
      else say('wrench', m.name + ' is at start-up step ' + (steps.indexOf(next) + 1) + ' of ' + steps.length + ': ' + next.title + '. ' + next.why);
    }
  }

  // Saves a mission's repository on its card and redraws, or says why it was refused.
  async function setRepo(id, repo) {
    try { state = await invoke('mission_repo_set', { id, repo }); draw(); say('thumb', 'Linked. Press the GitHub link on its bay to open the repository.'); } catch (e) { say('scan', String(e)); }
  }

  // Reads the mission list and draws the hangar.
  async function load() {
    if (!invoke) { say('idle', 'Missions open in the app.'); return; }
    try { state = await invoke('missions_list'); draw(); } catch (e) { say('scan', String(e)); }
  }

  // Boards another mission and reloads every screen for it.
  async function pick(id, name) {
    say('scan', 'Boarding ' + (name || id) + '.');
    try { state = await invoke('mission_pick', { id }); location.reload(); } catch (e) { say('scan', String(e)); if (state) setTimeout(draw, 4000); }
  }

  // What each starter is, shown under the picker, with a name and purpose filled in when the boxes are still empty.
  const KINDS = {
    blank: ['Your own project. The AI fills in the start-up docs with you before any code.', '', ''],
    'hello-harness': ['The smallest project there is: one function and its tests. Learn the launch checklist, checks and briefings without anything else in the way.', 'Hello Harness', 'Learn how a mission works'],
    'captains-log': ['A private journal that runs on your PC only. Write entries, tag them, search them. Shows a real server, saved data and its threat model.', "Captain's Log", 'My private ship\'s log'],
    'asteroid-run': ['A little space game: steer the ship, dodge rocks, beat your score. Shows a game loop kept apart from its tested rules.', 'Asteroid Run', 'A space dodge game'],
  };

  // Shows what the picked starter is and fills the empty name and purpose boxes with its suggestion.
  function kindChanged() {
    const k = KINDS[$('mi-new-kind').value] || KINDS.blank;
    $('mi-new-kind-hint').textContent = k[0];
    const n = $('mi-new-name'); const p = $('mi-new-purpose');
    const known = (v, i) => !v || Object.values(KINDS).some((x) => x[i] === v);
    if (known(n.value, 1)) n.value = k[1];
    if (known(p.value, 2)) p.value = k[2];
  }

  // Hooks up the picker, the new mission form and the adopt form once the page has loaded.
  function wire() {
    newForm = $('mi-new');
    $('mi-new-kind').addEventListener('change', kindChanged);
    $('mission-pick').addEventListener('change', (e) => { if (e.target.value) pick(e.target.value); });
    newForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = $('mi-new-msg'); msg.textContent = 'Launching.';
      try {
        state = await invoke('mission_create', { name: $('mi-new-name').value, purpose: $('mi-new-purpose').value, repo: $('mi-new-repo').value, kind: $('mi-new-kind').value });
        msg.textContent = ''; newForm.reset(); kindChanged(); draw();
        if (window.Bot) window.Bot.come('cheer', 'Mission launched. Its bay is ready.', { always: true });
        setTimeout(() => location.reload(), 1600);
      } catch (err) { msg.textContent = String(err); say('scan', String(err)); }
    });
    $('mi-adopt').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = $('mi-adopt-msg'); msg.textContent = 'Docking.'; say('scan', 'Moving your project into its bay.');
      try {
        state = await invoke('mission_adopt', { name: $('mi-adopt-name').value, purpose: $('mi-adopt-purpose').value, repo: $('mi-adopt-repo').value });
        msg.textContent = ''; draw();
        if (window.Bot) window.Bot.come('cheer', 'Docked. Your project is now a mission.', { always: true });
        setTimeout(() => location.reload(), 1600);
      } catch (err) { msg.textContent = String(err); say('scan', String(err)); }
    });
    $('mi-purpose').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { state = await invoke('mission_purpose_set', { id: focus, purpose: $('mi-purpose-in').value }); draw(); } catch (err) { say('scan', String(err)); }
    });
    $('mi-starter').addEventListener('click', async () => {
      try { state = await invoke('mission_starter', { id: focus }); draw(); if (window.Bot) window.Bot.come('wrench', 'Starter pack added. Files you already had were left as they were.', { always: true }); } catch (err) { say('scan', String(err)); }
    });
    $('mi-approve').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { state = await invoke('mission_approve', { id: focus, code: $('mi-approve-code').value }); $('mi-approve-code').value = ''; draw(); if (window.Bot) window.Bot.come('cheer', 'Start-up approved. This mission is cleared for launch.', { always: true }); } catch (err) { $('mi-approve-code').value = ''; say('scan', String(err)); }
    });
    $('mi-train').addEventListener('click', () => { if (window.SamStage && window.SamStage.train) window.SamStage.train('m-mtrain'); });
    document.addEventListener('linetab', (e) => { if (e.detail === 'missions') load(); });
    // Set it up can make the first mission itself; the toolbar picker reloads when it does.
    document.addEventListener('missions-changed', load);
    load();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
