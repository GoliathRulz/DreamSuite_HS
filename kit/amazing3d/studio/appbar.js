// harness/amazing3d/studio/appbar.js - GENERATED: the studio's menu bar, toolbars, status bar, keys and phone menu.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
/*
 * studio/appbar.js - THE APPLICATION LAYOUT: a menu bar and toolbars like a desktop application,
 * in place of buttons all over the page; toolbars show and hide from the View menu; Ctrl S, help, about and the
 * version are in the menus.
 *
 * On top of the studio shell (studio/studio.js, which runs first): a title and menu bar (File, Edit, View, Model,
 * Animate, Queue, Window, Help), icon toolbars that View, Toolbars shows or hides (remembered in this browser, for each of
 * phone, tablet and PC), panels that View, Panels shows or hides, inspector sections that fold, a status bar and the
 * keyboard shortcuts. A phone gets one Menu button and a sheet instead of the bar.
 * A right click on a toolbar shows or hides toolbars and puts one along the top, along the bottom or floating (its grip
 * drags it, the arrow keys move it), kept per device; a right click on a menu command adds it to My tools, a toolbar
 * of words that runs that command through its menu each time.
 *
 * Flow: every menu item and toolbar button presses the studio's own control, found by id at the moment it is used, so
 * what a command does stays in one place (studio/amazing3d.js and its modules). It adds no 3D and moves no canvas
 * (PZ-89/PZ-91). Only the Light picker and the weather controls move, into the View and Weather toolbars; they keep
 * their ids. Nothing is saved but the layout, in this browser.
 * Works with: studio/studio.js (A3DStudio), studio/amazing3d.js (the controls), docs/amazing3d/STUDIO-GUIDE.md,
 * tools/verify-amazing3d.mjs (holds it).
 */
(function (global) {
  'use strict';
  const doc = global.document;
  const main = doc && doc.getElementById('a3d');
  const S = global.A3DStudio;
  if (!main || !S) return;
  // the studio's own release (its date): the About box shows it beside the Rig Kit and three.js versions
  const RELEASE = '2026.12.09';
  const $ = (id) => doc.getElementById(id);
  const h = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const isMac = /Mac|iPhone|iPad/.test(global.navigator.platform || '');
  const CTRL = isMac ? 'Cmd' : 'Ctrl', ALT = isMac ? 'Option' : 'Alt';
  const store = { get(k) { try { return JSON.parse(global.localStorage.getItem(k) || 'null'); } catch { return null; } }, set(k, v) { try { global.localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: not kept */ } } };
  const layout = () => doc.documentElement.dataset.a3dLayout || 'pc';
  doc.documentElement.classList.add('a3m');

  // ---- what a control can do now: there, not switched off, not inside something hidden ----
  const usable = (el) => !!el && !el.disabled && !el.closest('[hidden]');
  const all = (sel) => (S.queryAll ? S.queryAll(sel) : [...doc.querySelectorAll(sel)]);   // panes popped into their own windows too
  // set only on a change, so the page's own watcher (below) never wakes for the bars' own updates
  const setAttr = (el, n, v) => { if (el.getAttribute(n) !== v) el.setAttribute(n, v); };
  const setHidden = (el, v) => { if (el.hidden !== v) el.hidden = v; };
  const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const press = (el) => { if (usable(el)) { el.click(); return true; } return false; };
  const ws = () => S.state().ws;
  const authorOn = () => ws() === 'author';
  const A = () => global.A3DAuthor || null;
  const M = () => global.A3DModel || null;

  // ---- icons (24 by 24 strokes, the mockup's set) ----
  const ICON = {
    new: 'M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14h6', open: 'M3 7h6l2 2h10v10H3z', import: 'M12 3v12M7 10l5 5 5-5M4 19h16',
    save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7', export: 'M12 15V3M7 8l5-5 5 5M4 19h16', undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
    redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3', rework: 'M4 20l4-1 11-11-3-3L5 16zM14 7l3 3', pop: 'M14 4h6v6M20 4l-8 8M18 14v6H4V6h6',
    fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', grid: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16M15 4v16',
    wire: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 3v18M4 7.5l16 9M20 7.5l-16 9', spin: 'M20 12a8 8 0 11-3-6.2M17 2v4h-4',
    shadow: 'M12 4a5 5 0 110 10 5 5 0 010-10zM4 20h16M7 17h10', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M9 9h6v6H9z',
    play: 'M8 5v14l11-7z', stop: 'M6 6h12v12H6z', rewind: 'M11 19l-8-7 8-7zM21 19l-8-7 8-7z', search: 'M11 4a7 7 0 110 14 7 7 0 010-14zM20 20l-4-4',
    menu: 'M4 6h16M4 12h16M4 18h16', look: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 110 6 3 3 0 010-6z', raise: 'M12 19V5M6 11l6-6 6 6',
    lower: 'M12 5v14M6 13l6 6 6-6', smooth: 'M3 15c3-6 6-6 9 0s6 6 9 0', flatten: 'M3 16h18M6 12h12', paint: 'M4 20c3 0 4-2 4-4l9-9-3-3-9 9c-2 0-4 1-4 4zM14 4l3 3',
    walk: 'M13 4a2 2 0 110 4 2 2 0 010-4zM10 21l2-6 3 3v3M8 12l3-3 3 2 3 1M12 15l-1-5',
  };
  const SVG = 'http://www.w3.org/2000/svg';
  function icon(name) {
    const svg = doc.createElementNS(SVG, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    const p = doc.createElementNS(SVG, 'path'); p.setAttribute('d', ICON[name] || ICON.fit); svg.appendChild(p); return svg;
  }

  // ---- the commands: one place for each, used by the menus, the toolbars and the keys ----
  function status(text) { say.textContent = text || ''; if (text) { clearTimeout(status.t); status.t = setTimeout(() => { say.textContent = ''; }, 6000); } }
  const view = (id) => $(id);
  function saveTarget() {
    if (authorOn()) return A() && A().has() ? $('au-save') : null;
    const order = ws() === 'animate' ? ['sfx-keep', 'body-save', 'phys-save', 'land-save'] : ['body-save', 'phys-save', 'land-save', 'sfx-keep'];
    for (const id of order) if (usable($(id))) return $(id);
    return null;
  }
  const SAVE_SAYS = { 'au-save': 'Saved the editable project (a download).', 'body-save': 'Saved the body settings.', 'phys-save': 'Saved the physics.', 'land-save': 'Saved the land file (a download).', 'sfx-keep': 'Kept the cue file in this browser.' };
  function doSave() {
    const t = saveTarget();
    if (!t) { status(authorOn() ? 'Nothing to save yet: import or open a working copy first.' : 'Nothing to save here: open a piece and change it first.'); return; }
    t.click(); status(SAVE_SAYS[t.id] || 'Saved.');
  }
  const dl = (fmt) => doc.querySelector('#insp-dl button[data-format="' + fmt + '"]');
  function exportTarget(fmt) {
    if (authorOn()) return fmt === 'glb' && A() && A().has() ? $('au-export') : null;
    if (fmt === 'glb' && !$('land-box').hidden) return $('land-glb');
    return dl(fmt);
  }
  function doExport(fmt) { const t = exportTarget(fmt); if (!press(t)) status('No ' + fmt.toUpperCase() + ' to export here: open a piece that has one.'); }
  function openLibrary() { S.setWorkspace('library'); const f = $('find'); if (f) { f.focus(); f.select(); } }
  function newCopy() { S.setWorkspace('author'); press($('au-new-scene')); }
  function importFile() { S.setWorkspace('author'); const i = $('au-original'); if (i) i.click(); }
  function undo() { if (authorOn() && A()) press($('au-undo')) || status('Nothing to undo.'); else status('Undo and Redo work in Author, on a working copy.'); }
  function redo() { if (authorOn() && A()) press($('au-redo')) || status('Nothing to redo.'); else status('Undo and Redo work in Author, on a working copy.'); }
  function fitView() { if (authorOn()) press($('au-fit')); else press($('btn-fit')); }
  function moveButton(re) { for (const b of all('#moves-list [data-move]')) if (re.test(b.textContent.trim())) return b; return null; }
  function playOrStop() {
    if (authorOn()) { press($('au-play')); return; }
    if (usable($('move-stop')) && $('moves-ctl') && !$('moves-ctl').hidden) { $('move-stop').click(); return; }
    const sel = movePick.value && all('#moves-list [data-move]').find((b) => b.dataset.move === movePick.value);
    const first = sel || all('#moves-list [data-move]')[0];
    if (!press(first)) status('This piece has no moves to play.');
  }
  function paneOf(w) { return { library: '.a3d-lib', build: '.a3d-insp', rig: '.a3s-panel[data-ws="rig"]', animate: '.a3d-moves', fit: '.a3s-panel[data-ws="fit"]', versions: '.a3s-panel[data-ws="versions"]', queue: '#queue', picture: '#pic' }[w] || null; }
  function popCurrent() { const p = paneOf(ws()); if (!p || !S.canPop) { status(S.canPop ? 'This workspace has no pane to pop out: Author keeps its own view.' : 'Pop-out windows need a computer browser.'); return; } S.popOut(p); }
  function scrollTo(id) { const el = $(id); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }
  function goSection(w, id) { S.setWorkspace(w); setTimeout(() => scrollTo(id), 0); }

  // ---- the layout kept for this device: toolbars, panels and folded sections ----
  const BARS = [['standard', 'Standard'], ['view', 'View'], ['weather', 'Weather and light'], ['moves', 'Moves (Library and Animate)'], ['brushes', 'Brushes (a land)'], ['author', 'Author (in Author)'], ['mine', 'My tools']];
  const PANELS = [['lib', 'Library', '.a3d-lib'], ['insp', 'Inspector', '.a3d-insp'], ['moves', 'Moves', '.a3d-moves'], ['sfx', 'Sound and FX', '.a3d-sfx'], ['aishare', 'AI and Blender use', '#aishare']];
  const DEFAULT = {
    pc: { bars: { standard: true, view: true, weather: false, moves: true, brushes: true, author: true, mine: true } },
    tablet: { bars: { standard: true, view: true, weather: false, moves: true, brushes: true, author: true, mine: true } },
    phone: { bars: { standard: false, view: true, weather: false, moves: false, brushes: true, author: true, mine: true } },
  };
  const KEY = 'a3d:app:v1';
  let saved = store.get(KEY) || {};
  function lay() { const l = layout(); const d = DEFAULT[l] || DEFAULT.pc; const s = saved[l] || {}; return { bars: Object.assign({}, d.bars, s.bars), off: Object.assign({}, s.off) }; }
  function keep(fn) { const l = layout(); const cur = lay(); fn(cur); saved[l] = cur; store.set(KEY, saved); applyLayout(); }
  const folds = () => saved.folds || { 'inspector:tags': true, 'inspector:materials': true, 'inspector:files': true };
  function setFold(key, on) { const f = Object.assign({}, folds()); f[key] = on; saved.folds = f; store.set(KEY, saved); }

  // ---- the top: title and menu bar, then the toolbars, then the studio's workspace tabs ----
  const top = h('div', 'a3m-top');
  const menubar = h('div', 'a3m-menubar');
  const brand = h('div', 'a3m-brand'); const logo = doc.createElementNS(SVG, 'svg'); logo.setAttribute('viewBox', '0 0 24 24'); logo.setAttribute('aria-hidden', 'true');
  const lp = doc.createElementNS(SVG, 'path'); lp.setAttribute('d', 'M12 2l9 5v10l-9 5-9-5V7zM12 22V12M3 7l9 5 9-5'); logo.appendChild(lp);
  brand.append(logo, h('span', null, 'AMAZING3D'));
  const menus = h('div', 'a3m-menus'); menus.setAttribute('role', 'menubar'); menus.setAttribute('aria-label', 'Amazing3D');
  const right = h('div', 'a3m-right');
  const kindLab = h('label', 'a3m-kind'); kindLab.append(h('span', null, 'Working on'));
  const kindPick = h('select'); kindPick.id = 'a3m-kind';
  for (const k of S.KINDS) { const o = h('option', null, k.name); o.value = k.id; kindPick.appendChild(o); }
  kindPick.addEventListener('change', () => S.setKind(kindPick.value, true));
  kindLab.appendChild(kindPick);
  const findBtn = h('button', 'a3m-find'); findBtn.type = 'button'; findBtn.title = 'Search everything (' + CTRL + ' K)'; // its name is its words, Search everything and the keys (WCAG 2.5.3)
  findBtn.append(icon('search'), h('span', null, 'Search everything'), h('kbd', null, CTRL + ' K')); findBtn.addEventListener('click', () => S.openPalette());
  const sheetBtn = h('button', 'a3m-sheet-btn'); sheetBtn.type = 'button'; sheetBtn.append(icon('menu'), h('span', null, 'Menu')); sheetBtn.setAttribute('aria-haspopup', 'dialog');
  right.append(kindLab, findBtn, sheetBtn);
  menubar.append(brand, menus, right);
  top.appendChild(menubar);

  // the toolbars: each a row of icon buttons; a button presses the studio's own control
  const bars = {};
  function toolbar(id, label) { const t = h('div', 'a3m-bar'); t.setAttribute('role', 'toolbar'); t.setAttribute('aria-label', label); t.dataset.bar = id; bars[id] = t; top.appendChild(t); return t; }
  const proxies = [];   // [button, () => target element or null, pressedToo]
  function ib(bar, name, label, run, target, pressed) {
    const b = h('button', 'a3m-ib'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.appendChild(icon(name));
    b.addEventListener('click', () => { run(); refreshSoon(); }); bar.appendChild(b);
    if (target) proxies.push([b, target, pressed]);
    return b;
  }
  const sep = (bar) => { const s = h('span', 'a3m-sep'); s.setAttribute('aria-hidden', 'true'); bar.appendChild(s); };
  const standard = toolbar('standard', 'Standard');
  ib(standard, 'new', 'New working copy (' + CTRL + ' ' + ALT + ' N)', newCopy);
  ib(standard, 'open', 'Open from the library (' + CTRL + ' O)', openLibrary);
  ib(standard, 'import', 'Import a GLB into Author (' + CTRL + ' Shift O)', importFile);
  ib(standard, 'save', 'Save (' + CTRL + ' S)', doSave, () => saveTarget());
  ib(standard, 'export', 'Export GLB (' + CTRL + ' E)', () => doExport('glb'), () => exportTarget('glb'));
  sep(standard);
  ib(standard, 'undo', 'Undo (' + CTRL + ' Z), in Author', undo, () => (authorOn() ? $('au-undo') : null));
  ib(standard, 'redo', 'Redo (' + CTRL + ' Y), in Author', redo, () => (authorOn() ? $('au-redo') : null));
  sep(standard);
  ib(standard, 'rework', 'Rework request', () => press($('btn-rework')), () => $('btn-rework'));
  const popBtn = ib(standard, 'pop', 'Pop out this workspace’s pane to another screen', popCurrent, () => (S.canPop && paneOf(ws()) ? main : null));

  const viewBar = toolbar('view', 'View');
  ib(viewBar, 'fit', 'Fit (F)', fitView, () => (authorOn() ? $('au-fit') : $('btn-fit')));
  ib(viewBar, 'grid', 'Grid (G)', () => press($('btn-grid')), () => (authorOn() ? null : $('btn-grid')), true);
  ib(viewBar, 'wire', 'Wireframe (W)', () => press($('btn-wire')), () => (authorOn() ? null : $('btn-wire')), true);
  ib(viewBar, 'spin', 'Turntable (T)', () => press($('btn-spin')), () => (authorOn() ? null : $('btn-spin')), true);
  ib(viewBar, 'shadow', 'Shadows', () => press($('btn-shadow')), () => (authorOn() ? null : $('btn-shadow')), true);
  ib(viewBar, 'full', 'Full screen view (Shift F)', () => press($('btn-full')), () => (authorOn() ? null : $('btn-full')), true);
  sep(viewBar);
  const lightLab = $('light-pick') && $('light-pick').closest('label');
  if (lightLab) { lightLab.classList.add('a3m-field'); viewBar.appendChild(lightLab); }

  const weatherBar = toolbar('weather', 'Weather and light');
  const wx = main.querySelector('.a3d-weather');
  if (wx) { wx.classList.add('a3m-wx'); weatherBar.appendChild(wx); }

  const movesBar = toolbar('moves', 'Moves');
  const moveLab = h('label', 'a3m-field'); moveLab.append(h('span', null, 'Move')); const movePick = h('select'); movePick.id = 'a3m-move'; moveLab.appendChild(movePick); movesBar.appendChild(moveLab);
  ib(movesBar, 'play', 'Play the move (Space)', () => { const b = all('#moves-list [data-move]').find((x) => x.dataset.move === movePick.value); if (!press(b)) status('Pick a move first.'); }, () => all('#moves-list [data-move]')[0] || null);
  ib(movesBar, 'stop', 'Stop the move', () => press($('move-stop')), () => ($('moves-ctl') && !$('moves-ctl').hidden ? $('move-stop') : null));
  function drawMoves() {
    const list = all('#moves-list [data-move]'); const was = movePick.value;
    const sig = list.map((b) => b.dataset.move).join('|'); if (movePick.dataset.sig === sig) { syncMove(list); return; }
    movePick.dataset.sig = sig; movePick.textContent = '';
    for (const b of list) { const o = h('option', null, b.textContent.trim()); o.value = b.dataset.move; movePick.appendChild(o); }
    if (list.some((b) => b.dataset.move === was)) movePick.value = was;
    syncMove(list);
  }
  function syncMove(list) { const on = list.find((b) => b.getAttribute('aria-pressed') === 'true'); if (on) movePick.value = on.dataset.move; }

  const brushBar = toolbar('brushes', 'Brushes');
  const BRUSH = [['look', 'Look'], ['raise', 'Raise'], ['lower', 'Lower'], ['smooth', 'Smooth'], ['flatten', 'Flatten'], ['paint', 'Paint']];
  for (const [id, name] of BRUSH) { const t = () => doc.querySelector('[data-land-tool="' + id + '"]'); ib(brushBar, id, name + ' brush', () => press(t()), t, true); }
  sep(brushBar);
  ib(brushBar, 'walk', 'Walk the land (W A S D, Esc to stop)', () => press($('land-walk')), () => $('land-walk'), true);

  const authorBar = toolbar('author', 'Author');
  ib(authorBar, 'fit', 'Fit the working copy (F)', () => press($('au-fit')), () => $('au-fit'));
  ib(authorBar, 'play', 'Play the action (Space)', () => press($('au-play')), () => $('au-play'));
  ib(authorBar, 'rewind', 'Rewind the action', () => press($('au-rewind')), () => $('au-rewind'));

  toolbar('mine', 'My tools');

  // the studio's own bar (kinds, workspace tabs, its tools) joins the top as the workspace strip
  const studioBar = main.querySelector('.a3s-bar');
  if (studioBar) { studioBar.classList.add('a3m-tabs'); top.appendChild(studioBar); }
  main.prepend(top);

  // ---- the status bar ----
  const statusBar = h('footer', 'a3m-status'); statusBar.setAttribute('aria-label', 'Status');
  const sPiece = h('span', 'a3m-s-piece'), sWs = h('span'), sCount = h('span'), say = h('span', 'a3m-s-say'), sKit = h('span', 'a3m-s-kit'), sRel = h('span', null, 'Amazing3D ' + RELEASE);
  say.setAttribute('role', 'status'); say.setAttribute('aria-live', 'polite');
  statusBar.append(sPiece, sWs, sCount, say, sKit, sRel);
  main.appendChild(statusBar);

  // ---- the menus ----
  const item = (label, run, o) => Object.assign({ label, run }, o || {});
  const check = (label, on, run, o) => item(label, run, Object.assign({ check: true, on: !!on }, o || {}));
  const SEP = { sep: true };
  const head = (label) => ({ head: label });
  const pressed = (id) => { const e = $(id); return !!e && e.getAttribute('aria-pressed') === 'true'; };
  const has = (el) => usable(el);
  const MENUS = [
    ['File', () => [
      item('New working copy', newCopy, { key: CTRL + ' ' + ALT + ' N' }),
      item('Open from the library', openLibrary, { key: CTRL + ' O' }),
      item('Import a GLB into Author', importFile, { key: CTRL + ' Shift O' }),
      item('Author a working copy of the open piece', () => S.authorCopy(), { off: !(M() && M().open()) }),
      item('Reopen an Author project', () => { S.setWorkspace('author'); const p = $('au-project'); if (p) p.click(); }),
      SEP,
      item('Save', doSave, { key: CTRL + ' S', off: !saveTarget() }),
      head('Export'),
      item('GLB', () => doExport('glb'), { key: CTRL + ' E', off: !usable(exportTarget('glb')) }),
      item('OBJ', () => doExport('obj'), { off: authorOn() || !usable(exportTarget('obj')) }),
      item('STL', () => doExport('stl'), { off: authorOn() || !usable(exportTarget('stl')) }),
      item('3MF (for printing)', () => doExport('3mf'), { off: authorOn() || !usable(exportTarget('3mf')) }),
      item('Original GLB from Author', () => press($('au-save-original')), { off: !(authorOn() && A() && A().has()) }),
      SEP,
      item('Move to the bin', () => press($('btn-delete')), { key: 'Del', off: authorOn() || !has($('btn-delete')) }),
      item('Restore from the bin', () => press($('btn-restore')), { off: !has($('btn-restore')) }),
      item('Open the bin', () => { S.setWorkspace('library'); press(doc.querySelector('[data-shelf="bin"]')); }, { off: !has(doc.querySelector('[data-shelf="bin"]')) }),
      SEP,
      item('Leave for the entry screen', () => press($('btn-home'))),
    ]],
    ['Edit', () => [
      item('Undo', undo, { key: CTRL + ' Z', off: !(authorOn() && usable($('au-undo'))) }),
      item('Redo', redo, { key: CTRL + ' Y', off: !(authorOn() && usable($('au-redo'))) }),
      SEP,
      item('Reset the body', () => press($('body-reset')), { off: !has($('body-reset')) }),
      item('Fix the pose', () => press($('rules-fix')), { off: !has($('rules-fix')) }),
      item('Reset the physics', () => press($('phys-reset')), { off: !has($('phys-reset')) }),
      item('Start the cues again from their kinds', () => press($('sfx-reset')), { off: !has($('sfx-reset')) }),
      SEP,
      item('Rework request', () => press($('btn-rework')), { off: !has($('btn-rework')) }),
    ]],
    ['View', () => {
      const l = lay(); const a = authorOn();
      return [
        item('Fit', fitView, { key: 'F' }),
        check('Grid', pressed('btn-grid'), () => press($('btn-grid')), { key: 'G', off: a }),
        check('Wireframe', pressed('btn-wire'), () => press($('btn-wire')), { key: 'W', off: a }),
        check('Turntable', pressed('btn-spin'), () => press($('btn-spin')), { key: 'T', off: a }),
        check('Shadows', pressed('btn-shadow'), () => press($('btn-shadow')), { off: a }),
        item('Full screen view', () => press($('btn-full')), { key: 'Shift F', off: a }),
        head('Light'),
      ].concat(['day', 'dusk', 'night'].map((v) => check(v[0].toUpperCase() + v.slice(1), $('light-pick') && $('light-pick').value === v, () => { const p = $('light-pick'); if (p) { p.value = v; p.dispatchEvent(new Event('change', { bubbles: true })); } }, { radio: true, off: a })))
        .concat([head('Toolbars')])
        .concat(BARS.map(([id, name]) => check(name, l.bars[id], () => keep((c) => { c.bars[id] = !c.bars[id]; }), { keep: true })))
        .concat(layout() === 'phone' ? [] : [item('Move a toolbar or add your own tools: right-click a toolbar', () => {}, { off: true })])
        .concat([head('Panels')])
        .concat(PANELS.map(([id, name]) => check(name, !l.off[id], () => keep((c) => { c.off[id] = !c.off[id]; }), { keep: true })))
        .concat([SEP, item('Fold every inspector section', () => foldAll(true)), item('Open every inspector section', () => foldAll(false)),
          item('Reset the layout', () => { delete saved[layout()]; delete saved.folds; delete saved.place; delete saved.at; store.set(KEY, saved); placeBars(); applyLayout(); applyFolds(); status('The layout is back to how it started on this device.'); })]);
    }],
    ['Model', () => [
      head('Kind of work')].concat(S.KINDS.map((k) => check(k.name, S.state().kind === k.id, () => S.setKind(k.id, true), { radio: true }))).concat([
      SEP,
      item('Build: body, face, physics or the land', () => S.setWorkspace('build')),
      item('Author a working copy', () => S.authorCopy(), { off: !(M() && M().open()) }),
      item('Materials', () => { S.setWorkspace('library'); openSection('inspector:materials'); }, { off: !doc.querySelector('#inspector:not([hidden])') }),
      item('Library gate', () => { S.setWorkspace('library'); scrollTo('insp-gate'); }, { off: !doc.querySelector('#inspector:not([hidden])') }),
      item('Rig Kit rules for this build', () => press($('gate-rules')), { off: !has($('gate-rules')) }),
      SEP,
      item('Fit to Art (the self-run)', () => S.setWorkspace('fit')),
      item('Versions: Original, PC and Phone', () => S.setWorkspace('versions')),
    ])],
    ['Animate', () => {
      const sig = moveButton(/^Embedded: attack$/i), pow = moveButton(/^Embedded: power$/i);
      return [
        item(authorOn() ? 'Play the action' : 'Play or stop the move', playOrStop, { key: 'Space', off: authorOn() ? !usable($('au-play')) : !all('#moves-list [data-move]').length }),
        item('Stop', () => press($('move-stop')), { off: authorOn() || !($('moves-ctl') && !$('moves-ctl').hidden) }),
        item('Signature attack', () => { S.setWorkspace('animate'); press(sig); }, { off: !sig }),
        item('Power attack', () => { S.setWorkspace('animate'); press(pow); }, { off: !pow }),
        SEP,
        item('Moves and Sound and FX', () => S.setWorkspace('animate')),
        item('Sound and FX cues', () => goSection('animate', 'sfx')),
        item('Author a new action', () => S.authorCopy(), { off: !(M() && M().open()) }),
      ];
    }],
    ['Queue', () => [
      item('Request queue', () => goSection('queue', 'queue')),
      item('AI and Blender use', () => goSection('queue', 'aishare'), { off: !$('aishare') || $('aishare').hidden }),
      item('Add a request', () => { goSection('queue', 'q-add'); setTimeout(() => { const n = $('q-add-name'); if (n) n.focus(); }, 0); }, { off: !$('queue') || $('queue').hidden }),
      item('Rework request for the open piece', () => press($('btn-rework')), { off: !has($('btn-rework')) }),
      SEP,
      item('From a picture', () => S.setWorkspace('picture')),
    ]],
    ['Window', () => {
      const out = [head('Workspaces')].concat(S.WORKSPACES.map((w) => check(w.name, ws() === w.id, () => S.setWorkspace(w.id), { radio: true })));
      out.push(SEP, head('Pop out to another screen'));
      for (const [sel, name] of S.PANES) out.push(item(name, () => S.popOut(sel), { off: !S.canPop }));
      out.push(SEP, item('Put every pane back', () => S.putBackAll(), { off: !S.canPop }));
      // the browser's own Window Management API (Chrome and Edge): asking for the screens is what asks the person to
      // let this site place windows on every screen, so a popped pane reopens on the screen it was left on
      if (S.canPop && typeof global.getScreenDetails === 'function') out.push(item('Let panes open on my other screens', allowScreens));
      return out;
    }],
    ['Help', () => [
      item('How to Use', () => S.openHelp(), { key: '?' }),
      item('Walkthrough', () => S.startTour()),
      item('Keyboard shortcuts', () => openKeys()),
      item('Search everything', () => S.openPalette(), { key: CTRL + ' K' }),
      item('Image set prompts', () => press($('btn-guide'))),
      SEP,
      item('What’s new', () => openNews()),
      item('About Amazing3D', () => openAbout()),
    ]],
  ];

  // the menu bar: the ARIA menubar pattern (arrows along the bar and down a menu, Esc closes, a click outside closes)
  const menuBtns = [];
  const pop = h('div', 'a3m-menu'); pop.setAttribute('role', 'menu'); pop.hidden = true; doc.body.appendChild(pop);
  let openAt = -1;
  MENUS.forEach(([name], i) => {
    const b = h('button', 'a3m-mb', name); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false'); b.tabIndex = i === 0 ? 0 : -1;
    b.id = 'a3m-menu-' + name.toLowerCase();
    b.addEventListener('click', () => (openAt === i ? closeMenu(true) : openMenu(i, false)));
    b.addEventListener('mouseenter', () => { if (openAt >= 0 && openAt !== i) openMenu(i, false); });
    b.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = (i + (e.key === 'ArrowRight' ? 1 : MENUS.length - 1)) % MENUS.length; if (openAt >= 0) openMenu(n, true); else focusBar(n); e.preventDefault(); }
      else if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { openMenu(i, true); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { openMenu(i, true, true); e.preventDefault(); }
    });
    menus.appendChild(b); menuBtns.push(b);
  });
  function focusBar(i) { menuBtns.forEach((b, j) => { b.tabIndex = j === i ? 0 : -1; }); menuBtns[i].focus(); }
  function drawItems(box, list, after, row) {
    box.textContent = '';
    for (const it of list) {
      if (it.sep) { const s = h('div', 'a3m-msep'); s.setAttribute('role', 'separator'); box.appendChild(s); continue; }
      if (it.head) { const s = h('div', 'a3m-mhead', it.head); s.setAttribute('role', 'presentation'); box.appendChild(s); continue; }
      const b = h(row || 'button', 'a3m-mi'); b.type = 'button';
      b.setAttribute('role', it.check ? (it.radio ? 'menuitemradio' : 'menuitemcheckbox') : 'menuitem');
      if (it.check) b.setAttribute('aria-checked', String(it.on));
      if (it.off) b.setAttribute('aria-disabled', 'true');
      b.tabIndex = -1;
      b.append(h('span', 'a3m-tick', it.check && it.on ? (it.radio ? '●' : '✓') : ''), h('span', 'a3m-ml', it.label), h('span', 'a3m-mk', it.key || ''));
      b.addEventListener('click', () => { if (it.off) return; if (!it.keep) after(); it.run(); refreshSoon(); if (it.keep) after(true); });
      box.appendChild(b);
    }
  }
  function openMenu(i, focus, last) {
    closeMenu(false);
    openAt = i; const b = menuBtns[i]; b.setAttribute('aria-expanded', 'true'); focusBar(i);
    pop.setAttribute('aria-labelledby', b.id); pop.dataset.menu = MENUS[i][0];
    drawItems(pop, MENUS[i][1](), (stay) => { if (stay) { const at = [...pop.querySelectorAll('.a3m-mi')].indexOf(doc.activeElement); openMenu(i, false); const items = pop.querySelectorAll('.a3m-mi'); if (items[at]) items[at].focus(); } else closeMenu(true); });
    pop.hidden = false;
    placeMenu();
    if (focus) { const items = [...pop.querySelectorAll('.a3m-mi')]; const t = last ? items[items.length - 1] : items[0]; if (t) t.focus(); }
  }
  function placeMenu() {
    const r = menuBtns[openAt].getBoundingClientRect();
    pop.style.left = Math.max(6, Math.min(global.innerWidth - pop.offsetWidth - 6, r.left)) + 'px';
    pop.style.top = (r.bottom + 4) + 'px';
    pop.style.maxHeight = Math.max(160, global.innerHeight - r.bottom - 16) + 'px';
  }
  function closeMenu(refocus) {
    if (openAt < 0) return;
    const b = menuBtns[openAt]; b.setAttribute('aria-expanded', 'false'); pop.hidden = true; pop.textContent = ''; openAt = -1;
    if (refocus) b.focus();
  }
  pop.addEventListener('keydown', (e) => {
    const items = [...pop.querySelectorAll('.a3m-mi')], at = items.indexOf(doc.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const n = at < 0 ? 0 : (at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; items[n].focus(); e.preventDefault(); }
    else if (e.key === 'Home' || e.key === 'End') { items[e.key === 'Home' ? 0 : items.length - 1].focus(); e.preventDefault(); }
    else if (e.key === 'Escape') { closeMenu(true); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const i = openAt; openMenu((i + (e.key === 'ArrowRight' ? 1 : MENUS.length - 1)) % MENUS.length, true); e.preventDefault(); }
    else if (e.key === 'Tab') closeMenu(false);
  });
  doc.addEventListener('pointerdown', (e) => { if (openAt >= 0 && !pop.contains(e.target) && !menus.contains(e.target)) closeMenu(false); });
  // a window that changes size keeps the open menu under its button
  global.addEventListener('resize', () => { if (openAt >= 0) placeMenu(); });

  // ---- toolbars where the person wants them (along the top, along the bottom or floating), a right click on any of
  // them to show, hide or move them, and My tools: any menu command, added by a right click on it in its menu ----
  const PLACES = [['top', 'Along the top'], ['bottom', 'Along the bottom'], ['float', 'Floating, to drag anywhere']];
  const bottomDock = h('div', 'a3m-bottom');
  main.insertBefore(bottomDock, statusBar);
  const floats = {};   // toolbar id -> its floating holder, made the first time it floats
  // a phone has no room to float or split them: there every toolbar stays along the top
  const placeOf = (id) => (layout() === 'phone' ? 'top' : (saved.place && saved.place[id]) || 'top');
  /** Puts one toolbar at the top, bottom or floating, and keeps that. */
  function setPlace(id, p) { saved.place = Object.assign({}, saved.place, { [id]: p }); store.set(KEY, saved); placeBars(); applyLayout(); }
  // keeps a floating toolbar on the screen, however the window has changed size since it was put there
  function clampFloat(f) {
    const r = f.getBoundingClientRect(), x = Math.max(0, Math.min(global.innerWidth - Math.max(r.width, 60), r.left)), y = Math.max(0, Math.min(global.innerHeight - Math.max(r.height, 30), r.top));
    f.style.left = x + 'px'; f.style.top = y + 'px';
    return { x: Math.round(x), y: Math.round(y) };
  }
  /** Makes (once) the floating holder with its grip for one toolbar. */
  function floatHolder(id, label) {
    if (floats[id]) return floats[id];
    const f = h('div', 'a3m-float'); f.dataset.bar = id;
    const grip = h('button', 'a3m-grip'); grip.type = 'button'; grip.setAttribute('aria-label', 'Move the ' + label + ' toolbar: drag it, or use the arrow keys');
    grip.title = 'Drag to move. Arrow keys move it too.';
    const at = (saved.at && saved.at[id]) || { x: 80, y: 160 };
    f.style.left = at.x + 'px'; f.style.top = at.y + 'px';
    const keepAt = () => { saved.at = Object.assign({}, saved.at, { [id]: clampFloat(f) }); store.set(KEY, saved); };
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault(); grip.setPointerCapture(e.pointerId);
      const r = f.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const move = (m) => { f.style.left = (m.clientX - dx) + 'px'; f.style.top = (m.clientY - dy) + 'px'; };
      const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); keepAt(); };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up);
    });
    grip.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 40 : 10, d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (!d) return; e.preventDefault();
      f.style.left = (parseFloat(f.style.left) + d[0]) + 'px'; f.style.top = (parseFloat(f.style.top) + d[1]) + 'px'; keepAt();
    });
    f.appendChild(grip); doc.body.appendChild(f); floats[id] = f;
    return f;
  }
  // puts each toolbar where it was asked to go, keeping their order along the top and the bottom
  function placeBars() {
    const tabs = main.querySelector('.a3m-tabs');
    for (const [id, label] of BARS) {
      const b = bars[id]; if (!b) continue;
      const p = placeOf(id);
      if (p === 'float') { const f = floatHolder(id, label); if (b.parentElement !== f) f.appendChild(b); clampFloat(f); }
      else if (p === 'bottom') bottomDock.appendChild(b);
      else top.insertBefore(b, tabs && tabs.parentElement === top ? tabs : null);
    }
    for (const [id, f] of Object.entries(floats)) setHidden(f, placeOf(id) !== 'float');
  }
  global.addEventListener('resize', () => { for (const f of Object.values(floats)) if (!f.hidden) clampFloat(f); });

  // My tools: menu commands the person picked, each run by its menu and words at the moment it is pressed, so it does
  // what the menu does now (and says so when that cannot be done here)
  const mine = () => (Array.isArray(saved.mine) ? saved.mine : []);
  /** Runs a My tools command through its menu, as the menu would now. */
  function runMine(menu, label) {
    const m = MENUS.find(([n]) => n === menu); const it = m && m[1]().find((x) => x.label === label);
    if (!it) { status(label + ' is not in the ' + menu + ' menu now.'); return; }
    if (it.off) { status(label + ' cannot be done here now.'); return; }
    it.run(); refreshSoon();
  }
  /** Redraws the My tools buttons when the kept list has changed. */
  function drawMine() {
    const bar = bars.mine; if (!bar) return;
    const sig = JSON.stringify(mine()); if (bar.dataset.sig === sig) return; bar.dataset.sig = sig;
    bar.textContent = '';
    for (const [menu, label] of mine()) {
      const b = h('button', 'a3m-tb', label); b.type = 'button'; b.title = menu + ', ' + label + '. Right-click to remove it.';
      b.dataset.menu = menu; b.dataset.label = label;
      b.addEventListener('click', () => runMine(menu, label));
      bar.appendChild(b);
    }
  }
  /** Adds a menu command to My tools and shows that toolbar. */
  function addMine(menu, label) {
    if (mine().some(([m, l]) => m === menu && l === label)) { status(label + ' is already in My tools.'); return; }
    saved.mine = mine().concat([[menu, label]]); const l = layout(); saved[l] = Object.assign({}, saved[l]); saved[l].bars = Object.assign({}, lay().bars, { mine: true });
    store.set(KEY, saved); drawMine(); applyLayout(); status('Added ' + label + ' to My tools. Right-click it there to remove it.');
  }
  /** Takes a command off My tools and redraws the toolbar. */
  function dropMine(menu, label) { saved.mine = mine().filter(([m, l]) => !(m === menu && l === label)); store.set(KEY, saved); drawMine(); applyLayout(); status('Took ' + label + ' off My tools.'); }

  // the right-click menu: a menu of its own at the pointer, with the same items and keys as the menu bar's
  const ctx = h('div', 'a3m-menu a3m-ctx'); ctx.setAttribute('role', 'menu'); ctx.setAttribute('aria-label', 'Toolbars'); ctx.hidden = true; doc.body.appendChild(ctx);
  let ctxList = null, ctxAt = null;
  /** Opens the right-click menu at the pointer, kept on the screen. */
  function openCtx(x, y, list) {
    closeMenu(false); ctxList = list; ctxAt = [x, y];
    drawItems(ctx, list(), (stay) => { if (stay) openCtx(x, y, list); else closeCtx(); });
    ctx.hidden = false;
    ctx.style.left = Math.max(6, Math.min(global.innerWidth - ctx.offsetWidth - 6, x)) + 'px';
    ctx.style.top = Math.max(6, Math.min(global.innerHeight - ctx.offsetHeight - 6, y)) + 'px';
    const first = ctx.querySelector('.a3m-mi:not([aria-disabled])'); if (first) first.focus();
  }
  /** Closes the right-click menu and empties its items. */
  function closeCtx() { ctx.hidden = true; ctx.textContent = ''; ctxList = null; }
  ctx.addEventListener('keydown', (e) => {
    const items = [...ctx.querySelectorAll('.a3m-mi')], at = items.indexOf(doc.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const n = at < 0 ? 0 : (at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; items[n].focus(); e.preventDefault(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { closeCtx(); e.preventDefault(); }
  });
  doc.addEventListener('pointerdown', (e) => { if (!ctx.hidden && !ctx.contains(e.target)) closeCtx(); });
  /** Builds the right-click menu's items for the toolbar that was clicked. */
  function barMenu(barId, mineBtn) {
    return () => {
      const l = lay(); const out = [head('Toolbars')].concat(BARS.map(([id, name]) => check(name, l.bars[id], () => keep((c) => { c.bars[id] = !c.bars[id]; }), { keep: true })));
      if (barId) {
        const name = (BARS.find(([id]) => id === barId) || [])[1] || 'This toolbar';
        out.push(head('Put ' + name + ' toolbar'));
        for (const [p, words] of PLACES) out.push(check(words, placeOf(barId) === p, () => setPlace(barId, p), { radio: true, keep: true }));
      }
      if (mineBtn) out.push(SEP, item('Take ' + mineBtn.dataset.label + ' off My tools', () => dropMine(mineBtn.dataset.menu, mineBtn.dataset.label)));
      out.push(SEP, item('Add a command to My tools: right-click it in any menu', () => {}, { off: true }));
      return out;
    };
  }
  /** Opens the toolbar menu for a right click on any toolbar. */
  function onBarContext(e) {
    const bar = e.target.closest && e.target.closest('.a3m-bar');
    if (!bar && !top.contains(e.target) && !bottomDock.contains(e.target)) return;
    if (e.target.closest('.a3m-menus, .a3m-right, input, select, textarea')) return;
    e.preventDefault();
    openCtx(e.clientX, e.clientY, barMenu(bar && bar.dataset.bar, e.target.closest('.a3m-tb')));
  }
  top.addEventListener('contextmenu', onBarContext); bottomDock.addEventListener('contextmenu', onBarContext);
  doc.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('.a3m-float')) onBarContext(e); });
  // a right click on a command in a menu adds it to My tools
  pop.addEventListener('contextmenu', (e) => {
    const mi = e.target.closest('.a3m-mi'); if (!mi || !pop.dataset.menu) return;
    e.preventDefault(); const label = mi.querySelector('.a3m-ml').textContent; const menu = pop.dataset.menu;
    closeMenu(true); addMine(menu, label);
  });

  // the phone's sheet: every menu as a group, the same items
  const sheet = h('dialog', 'a3m-sheet'); sheet.setAttribute('aria-label', 'Menu');
  const sheetBody = h('div', 'a3m-sheet-body'); const sheetClose = h('button', 'a3m-sheet-close', 'Close'); sheetClose.type = 'button';
  sheetClose.addEventListener('click', () => sheet.close()); sheet.append(sheetClose, sheetBody); doc.body.appendChild(sheet);
  let sheetOpen = null;
  function drawSheet() {
    sheetBody.textContent = '';
    for (const [name, list] of MENUS) {
      const d = h('details'); if (sheetOpen === name) d.open = true; d.addEventListener('toggle', () => { if (d.open) sheetOpen = name; });
      d.appendChild(h('summary', null, name)); const box = h('div', 'a3m-sheet-items'); box.setAttribute('role', 'menu'); box.setAttribute('aria-label', name);
      drawItems(box, list(), (stay) => { if (stay) drawSheet(); else sheet.close(); }); d.appendChild(box); sheetBody.appendChild(d);
    }
  }
  sheetBtn.addEventListener('click', () => { drawSheet(); if (!sheet.open) sheet.showModal(); });

  /** Asks the browser once for every screen; says how many it found, or how to allow it later. */
  function allowScreens() {
    global.getScreenDetails().then((d) => status(d.screens.length + (d.screens.length === 1 ? ' screen' : ' screens') + ' found. A popped pane now opens on the screen you left it on.'),
      () => status('Not allowed. To allow it later: the site settings by the address bar, Window management.'));
  }

  // ---- the boxes Help opens: keys, what's new, about ----
  function box(cls, title, fill) {
    const d = h('dialog', 'a3m-box ' + cls); const t = h('h2', null, title); t.id = 'a3m-' + cls + '-title'; d.setAttribute('aria-labelledby', t.id); d.appendChild(t);
    const body = h('div', 'a3m-box-body'); d.appendChild(body);
    const close = h('button', 'a3m-box-close', 'Close'); close.type = 'button'; close.addEventListener('click', () => d.close()); d.appendChild(close);
    doc.body.appendChild(d); return () => { body.textContent = ''; fill(body); if (!d.open) d.showModal(); close.focus(); };
  }
  const KEYS = [
    ['File', [[CTRL + ' ' + ALT + ' N', 'New working copy (in Author)'], [CTRL + ' O', 'Open from the library (the library search)'], [CTRL + ' Shift O', 'Import a GLB into Author'], [CTRL + ' S', 'Save what this workspace edits'], [CTRL + ' E', 'Export the open piece as GLB']]],
    ['Edit', [[CTRL + ' Z', 'Undo, in Author'], [CTRL + ' Y or ' + CTRL + ' Shift Z', 'Redo, in Author'], ['Del', 'Move the open piece to the bin (asks first)']]],
    ['View', [['F', 'Fit'], ['G', 'Grid'], ['W', 'Wireframe'], ['T', 'Turntable'], ['Shift F', 'Full screen view; Esc comes back'], ['Space', 'Play or stop the move (in Author, the action)']]],
    ['Help', [['?', 'How to Use'], [CTRL + ' K', 'Search everything'], ['Tab, then the arrows', 'Into the menu bar and along it; Down opens a menu'], ['Esc', 'Close a menu, the search, the guide or the walkthrough']]],
    ['Mouse and touch', [['Drag', 'Turn the view'], ['Right-drag or two fingers', 'Move the view'], ['Scroll or pinch', 'Zoom']]],
  ];
  const openKeys = box('keys', 'Keyboard shortcuts', (b) => {
    for (const [g, rows] of KEYS) { b.appendChild(h('h3', null, g)); const dl0 = h('dl'); for (const [k, v] of rows) { const dt = h('dt'); dt.appendChild(h('kbd', null, k)); dl0.append(dt, h('dd', null, v)); } b.appendChild(dl0); }
    b.appendChild(h('p', null, 'Letters work when the cursor is not in a text box. The browser keeps a few keys for itself (' + CTRL + ' N, ' + CTRL + ' T and ' + CTRL + ' W), so New is ' + CTRL + ' ' + ALT + ' N.'));
  });
  const NEWS = [
    'A menu bar: File, Edit, View, Model, Animate, Queue, Window and Help, each command with its key beside it.',
    'Toolbars of icons: Standard, View, Weather and light, Moves, Brushes and Author. View, Toolbars shows or hides each one, remembered on this device.',
    'View, Panels shows or hides the Library, the Inspector, the Moves, Sound and FX, and AI and Blender use. Inspector sections fold.',
    'Author is now a workspace here (it was its own page): File, Author a working copy brings the open piece in as a copy. The Original never changes.',
    'Keys: ' + CTRL + ' S saves, ' + CTRL + ' O opens, ' + CTRL + ' E exports, ' + CTRL + ' Z and ' + CTRL + ' Y undo and redo in Author, F G W T for the view. Help, Keyboard shortcuts lists them all.',
    'Toolbars go where you want them: right-click any toolbar to show or hide toolbars, or to put one along the top, along the bottom or floating anywhere (drag its grip; the arrow keys move it too). Right-click any menu command to add it to My tools.',
    'A status bar: the open piece, the workspace, the library count and the versions.',
    'On a phone, one Menu button opens every menu as a sheet.',
    'From a picture asks for the image set up front: seven views on two sheets, made by your own AI from our prompts (Copy prompt), checked as you drop them. Top and bottom, and the clothes-off base body, are optional. A full set needs no paid AI.',
    'How to Use is the whole guide: every topic with Try this examples, and an Ask box (Powered by Avalon) that answers in the page, with nothing sent anywhere.',
  ];
  const openNews = box('news', 'What’s new in Amazing3D ' + RELEASE, (b) => { const ul = h('ul'); for (const t of NEWS) ul.appendChild(h('li', null, t)); b.appendChild(ul); });
  const openAbout = box('about', 'About Amazing3D', (b) => {
    const v = M() && M().versions ? M().versions() : {};
    b.appendChild(h('p', 'a3m-about-word', 'Amazing 3D At Your Fingertips'));
    const dl0 = h('dl');
    const row = (k, val) => { dl0.append(h('dt', null, k), h('dd', null, val)); };
    row('Amazing3D studio', RELEASE);
    row('Rig Kit', v.kit || 'not read yet');
    row('three.js', v.three ? 'r' + v.three : 'not read yet');
    row('This device', layout() === 'pc' ? 'PC layout' : layout() === 'tablet' ? 'Tablet layout' : 'Phone layout');
    row('Pop-out windows', S.canPop ? 'Yes, in this browser' : 'Not on this device');
    row('Full screen', doc.fullscreenEnabled ? 'Yes' : 'The view fills the window instead');
    b.appendChild(dl0);
    b.appendChild(h('p', null, 'Models: the games’ own files and Poly Haven’s CC0 shelf. Sound and effects: howler, zzfx and three.quarks (MIT), built in.'));
  });

  // ---- folding inspector sections: the heading or its arrow folds what follows it, remembered here ----
  const SECS = [];
  function secKey(h3) { const owner = h3.parentElement && h3.parentElement.closest('[id]'); return ((owner && owner.id) || 'page') + ':' + h3.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'); }
  function makeSections() {
    const root = $('inspector'); if (!root) return;
    for (const h3 of root.querySelectorAll('h3')) {
      if (h3.closest('.a3m-sec')) continue;
      const key = secKey(h3);
      const wrap = h('div', 'a3m-sec'); h3.before(wrap); wrap.appendChild(h3);
      const arrow = h('button', 'a3m-fold'); arrow.type = 'button'; arrow.setAttribute('aria-label', 'Fold ' + h3.textContent.trim()); wrap.appendChild(arrow);
      const toggle = () => { const on = arrow.getAttribute('aria-expanded') === 'true'; setFold(key, on); applyFolds(); };
      arrow.addEventListener('click', toggle); h3.addEventListener('click', toggle);
      wrap.dataset.key = key; SECS.push({ wrap, arrow, key, h3 });
    }
  }
  function sectionBody(wrap) {
    const out = []; let n = wrap.nextElementSibling;
    while (n && !n.classList.contains('a3m-sec') && !n.querySelector('.a3m-sec')) { out.push(n); n = n.nextElementSibling; }
    return out;
  }
  function applyFolds() {
    const f = folds();
    for (const s of SECS) {
      const shut = !!f[s.key];
      setAttr(s.arrow, 'aria-expanded', String(!shut)); setAttr(s.arrow, 'aria-label', (shut ? 'Open ' : 'Fold ') + s.h3.textContent.trim());
      if (s.wrap.classList.contains('is-shut') !== shut) s.wrap.classList.toggle('is-shut', shut);
      for (const el of sectionBody(s.wrap)) if (el.classList.contains('a3m-folded') !== shut) el.classList.toggle('a3m-folded', shut);
    }
  }
  function foldAll(on) { const f = {}; for (const s of SECS) f[s.key] = on; saved.folds = f; store.set(KEY, saved); applyFolds(); }
  function openSection(key) { setFold(key, false); applyFolds(); const s = SECS.find((x) => x.key === key); if (s) s.wrap.scrollIntoView({ block: 'nearest' }); }

  // ---- applying the layout and keeping the bars true to the controls ----
  function applyLayout() {
    const l = lay(); const w = ws();
    const off = PANELS.filter(([id]) => l.off[id]).map(([id]) => id).join(' ');
    doc.documentElement.dataset.a3mOff = off;
    const landOpen = $('land-box') && !$('land-box').hidden;
    const hasMoves = all('#moves-list [data-move]').length > 0;
    const show = {
      standard: l.bars.standard, view: l.bars.view && w !== 'author', weather: l.bars.weather && w !== 'author',
      moves: l.bars.moves && hasMoves && (w === 'library' || w === 'animate'),
      brushes: l.bars.brushes && landOpen && (w === 'library' || w === 'build'),
      author: l.bars.author && w === 'author',
      mine: l.bars.mine && mine().length > 0,
    };
    for (const [id, b] of Object.entries(bars)) setHidden(b, !show[id]);
    for (const [id, f] of Object.entries(floats)) setHidden(f, main.hidden || placeOf(id) !== 'float' || !show[id]);
  }
  function refresh() {
    rafAt = 0;
    drawMine(); applyLayout(); drawMoves();
    for (const [b, target, pr] of proxies) {
      const t = target();
      const ok = t === main ? true : usable(t);
      if (b.disabled !== !ok) b.disabled = !ok;
      if (pr) setAttr(b, 'aria-pressed', String(!!t && t !== main && t.getAttribute('aria-pressed') === 'true'));
    }
    setHidden(popBtn, !S.canPop);
    const name = $('insp-name') && $('inspector') && !$('inspector').hidden ? $('insp-name').textContent.trim() : '';
    setText(sPiece, authorOn() ? (A() && A().has() ? 'Author: a working copy' : 'Author: nothing open') : (name || 'Nothing open'));
    const W = S.WORKSPACES.find((x) => x.id === ws()); setText(sWs, W ? W.name : '');
    setText(sCount, ($('count') && $('count').textContent) || '');
    const kit = $('rules-ver') && $('rules-ver').textContent; setText(sKit, kit ? kit.split(',')[0] : '');
    if (kindPick.value !== S.state().kind) kindPick.value = S.state().kind;
    makeSections(); applyFolds();
  }
  let rafAt = 0;
  function refreshSoon() { if (!rafAt) rafAt = (global.requestAnimationFrame || setTimeout)(refresh); }
  if (typeof global.MutationObserver === 'function') {
    // the bars' and the status bar's own changes never wake it (they would wake it for ever)
    new global.MutationObserver((recs) => { if (recs.some((r) => !top.contains(r.target) && !statusBar.contains(r.target))) refreshSoon(); }).observe(main, { subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-selected', 'disabled', 'hidden', 'data-a3d-ws', 'data-a3d-kind'], childList: true });
    new global.MutationObserver(() => { placeBars(); refreshSoon(); }).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-a3d-layout'] });
  }
  for (const id of ['light-pick']) { const e = $(id); if (e) e.addEventListener('change', refreshSoon); }

  // ---- the keys ----
  const typing = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  const textTyping = (el) => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(button|checkbox|radio|range|color|file|submit|reset)$/.test(el.type)));
  doc.addEventListener('keydown', (e) => {
    if (main.hidden || e.defaultPrevented || e.isComposing) return;
    if (doc.querySelector('dialog[open]')) return;   // a box of its own (search, help, a rework request) has the keys
    const k = String(e.key || ''), lower = k.toLowerCase(), mod = e.ctrlKey || e.metaKey, at = doc.activeElement;
    if (mod) {
      let fn = null;
      if (e.altKey && !e.shiftKey && e.code === 'KeyN') fn = newCopy;
      else if (!e.altKey && !e.shiftKey && lower === 's') fn = doSave;
      else if (!e.altKey && !e.shiftKey && lower === 'o') fn = openLibrary;
      else if (!e.altKey && e.shiftKey && lower === 'o') fn = importFile;
      else if (!e.altKey && !e.shiftKey && lower === 'e') fn = () => doExport('glb');
      else if (!e.altKey && !textTyping(at) && ((lower === 'z' && !e.shiftKey))) fn = undo;
      else if (!e.altKey && !textTyping(at) && ((lower === 'y' && !e.shiftKey) || (lower === 'z' && e.shiftKey))) fn = redo;
      if (fn) { e.preventDefault(); closeMenu(false); fn(); refreshSoon(); }
      return;
    }
    if (typing(at) || e.altKey) return;
    if (pressed('land-walk') && /^(w|a|s|d|arrow)/.test(lower)) return;   // walking the land: W A S D are the feet
    if (openAt >= 0) return;
    let fn = null;
    if (k === '?') fn = () => S.openHelp();
    else if (!e.shiftKey && lower === 'f') fn = fitView;
    else if (e.shiftKey && lower === 'f') fn = () => { if (!authorOn()) press($('btn-full')); };
    else if (!e.shiftKey && !authorOn() && lower === 'g') fn = () => press($('btn-grid'));
    else if (!e.shiftKey && !authorOn() && lower === 'w') fn = () => press($('btn-wire'));
    else if (!e.shiftKey && !authorOn() && lower === 't') fn = () => press($('btn-spin'));
    else if (k === 'Delete' && !authorOn()) fn = () => { if (!press($('btn-delete'))) status('Only a piece of ours that you may delete goes to the bin.'); };
    else if (k === ' ' && (!at || at === doc.body || at.tagName === 'CANVAS' || at === main)) fn = playOrStop;
    if (fn) { e.preventDefault(); fn(); refreshSoon(); }
  });

  // ---- the old address of the author (author.html sends people to #author): straight into the Author workspace ----
  function hashGo() {
    if (global.location.hash !== '#author') return;
    const go = () => { if (main.hidden) { const enter = $('entry-go'); if (enter && !$('entry').hidden) enter.click(); } S.setWorkspace('author'); };
    if (main.hidden && $('entry') && $('entry').hidden) { const o = new global.MutationObserver(() => { if (!$('entry').hidden || !main.hidden) { o.disconnect(); go(); } }); o.observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] }); }
    else go();
  }
  global.addEventListener('hashchange', hashGo);
  hashGo();

  placeBars();
  refresh();
  global.A3DApp = { RELEASE, MENUS: MENUS.map(([n]) => n), BARS: BARS.map(([id]) => id), PANELS: PANELS.map(([id]) => id), layout: lay, refresh, openMenu: (name) => openMenu(MENUS.findIndex(([n]) => n === name), true), closeMenu: () => closeMenu(false), save: doSave, status: () => say.textContent, openKeys, openAbout, openNews, place: setPlace, addMine, mine };
})(typeof window !== 'undefined' ? window : globalThis);
