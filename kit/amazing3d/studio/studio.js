// harness/amazing3d/studio/studio.js - GENERATED: the studio's workspaces, search, walkthrough and pop-outs.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
/*
 * studio/studio.js - THE STUDIO SHELL: an easy, modular studio of workspaces and panels, not tools
 * on top of tools, laid out for a phone (controls in menus), a tablet and a PC (all the space), for characters,
 * objects, complex machines and landscapes, with a How to Use guide and a walkthrough.
 *
 * It adds no new 3D and moves no canvas (WebKit blanks a WebGL canvas moved to another parent, PZ-89/PZ-91). It lays
 * the studio's own sections out as WORKSPACES, one tab each: Library, Build, Rig, Animate, Fit to Art, Versions, Queue
 * and From a picture, and a KIND switch (Characters, Objects, Complex Machines, Landscapes) that opens the library door
 * for that kind. On top: a search of everything (Ctrl K or Cmd K), pop-out panes for a second screen (any number at
 * once, each window titled and reopened where it was left), a seven-step walkthrough (first visit, or from the help
 * button; skip any time; steady under reduced motion) and the How to Use guide.
 *
 * Flow: the page loads it after studio/amazing3d.js; it builds the workspace tabs and panels, then follows the open piece
 * (a3d:open-piece) and the device size. Inside the Amazing3D app (a same-origin message from the page holding it),
 * Fit to Art and the Queue point to the app's Models window.
 * Works with: studio/amazing3d.js (the page's own buttons and events), studio/appbar.js (the menus, which run after it),
 * docs/amazing3d/STUDIO-GUIDE.md (says the same), tools/verify-amazing3d-studio.mjs (holds it). Nothing is saved but
 * the walkthrough seen, the last workspace and the pop-out places, in this browser.
 */
(function (global) {
  'use strict';
  const doc = global.document;
  if (!doc || !doc.getElementById('a3d')) return;
  const $ = (id) => doc.getElementById(id);
  const h = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const store = { get(k) { try { return global.localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { global.localStorage.setItem(k, v); } catch { /* private mode: not kept */ } } };
  const reduceMotion = typeof global.matchMedia === 'function' && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- THE DEVICE: phone, tablet or PC, from the screen and the pointer, again on every resize ----
  /** The layout for a window of this size and pointer (pure). */
  function layoutFor(width, height, coarse) {
    const short = Math.min(width, height);
    if (width <= 720 || (coarse && short <= 500)) return 'phone';
    if (width <= 1180 || coarse) return 'tablet';
    return 'pc';
  }
  function setLayout() {
    const coarse = typeof global.matchMedia === 'function' && global.matchMedia('(pointer: coarse)').matches;
    doc.documentElement.dataset.a3dLayout = layoutFor(global.innerWidth, global.innerHeight, coarse);
  }

  // ---- THE WORKSPACES and THE KINDS ----
  const WORKSPACES = [
    { id: 'library', name: 'Library', tip: 'Find a piece, see it in 3D and read its facts.' },
    { id: 'build', name: 'Build', tip: 'Shape it: body sliders, face and skin; brushes and water on a land; physics on an object or machine.' },
    { id: 'rig', name: 'Rig', tip: 'Rig the open piece: its skeleton, the mirror check, added bones in plain words, fingers, skin weights and moves.' },
    { id: 'author', name: 'Author', tip: 'Edit a working copy: parts, transforms, materials, vertices and new actions. The Original never changes.' },
    { id: 'animate', name: 'Animate', tip: 'Play every move, give it sound and effects, check clothes in motion, then author new ones.' },
    { id: 'fit', name: 'Fit to Art', tip: 'The self-run: up to five tries against the art, then help.' },
    { id: 'versions', name: 'Versions', tip: 'The Original, PC and Phone files and their budgets.' },
    { id: 'queue', name: 'Queue', tip: 'Every 3D piece asked for, and where it stands.' },
    { id: 'picture', name: 'From a picture', tip: 'Your seven-view image set in (made by your own AI from our prompts); a free match first; no paid AI with a full set.' },
  ];
  const KINDS = [
    { id: 'characters', name: 'Characters', build: 'Body, face and skin', tiers: 'a character or creature: PC 60,000 triangles, Phone 20,000', stages: ['fit', 'tiers'] },
    { id: 'objects', name: 'Objects', build: 'Physics: mass, collider, bounce', tiers: 'an object or building: the kit S113 budget for its kind', stages: ['tiers'] },
    { id: 'machines', name: 'Complex Machines', build: 'Physics and moving parts', tiers: 'a vehicle or machine: PC 80,000 triangles, Phone 30,000', stages: ['tiers'] },
    { id: 'lands', name: 'Landscapes', build: 'Sculpt, paint, water and walk', tiers: 'a land: made from its seed on the device, so it has no file versions', stages: [] },
  ];
  const main = $('a3d');
  const state = { ws: null, kind: store.get('a3d:studio:kind') || 'characters', lib: null, piece: null, pip: null };

  // the studio bar, between the header and the grid
  const bar = h('nav', 'a3s-bar'); bar.setAttribute('aria-label', 'Studio');
  const kinds = h('div', 'a3s-kinds'); kinds.setAttribute('role', 'group'); kinds.setAttribute('aria-label', 'Kind of work');
  kinds.appendChild(h('span', 'a3s-kinds-label', 'Working on'));
  for (const k of KINDS) { const b = h('button', null, k.name); b.type = 'button'; b.dataset.kind = k.id; b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', () => setKind(k.id, true)); kinds.appendChild(b); }
  const tabs = h('div', 'a3s-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Workspaces');
  for (const w of WORKSPACES) { const b = h('button', null, w.name); b.type = 'button'; b.id = 'a3s-tab-' + w.id; b.dataset.ws = w.id; b.title = w.tip; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', 'false'); b.addEventListener('click', () => setWorkspace(w.id)); tabs.appendChild(b); }
  tabs.addEventListener('keydown', (e) => {   // arrow keys move along the tabs (the ARIA tabs pattern)
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const shown = [...tabs.querySelectorAll('button:not([hidden])')], i = shown.indexOf(doc.activeElement); if (i < 0) return;
    const next = shown[(i + (e.key === 'ArrowRight' ? 1 : shown.length - 1)) % shown.length]; next.focus(); next.click(); e.preventDefault();
  });
  const tools = h('div', 'a3s-tools');
  const tool = (id, text, title, fn) => { const b = h('button', null, text); b.type = 'button'; b.id = id; b.title = title; b.addEventListener('click', fn); tools.appendChild(b); return b; };
  const searchBtn = tool('a3s-search', 'Search', 'Search everything (Ctrl K)', () => openPalette()); searchBtn.appendChild(h('span', 'a3s-key', /Mac|iPhone|iPad/.test(global.navigator.platform || '') ? 'Cmd K' : 'Ctrl K'));
  tool('a3s-viewmenu', 'View options', 'Weather, light and the view tools', () => { main.dataset.a3sViewmenu = main.dataset.a3sViewmenu === 'open' ? '' : 'open'; }).classList.add('a3s-viewmenu');
  tool('a3s-tour-btn', 'Walkthrough', 'Seven steps round the studio', () => startTour());
  tool('a3s-help-btn', 'How to Use', 'The guide to every workspace', () => openHelp());
  bar.append(kinds, tabs, tools);
  const hero = main.querySelector('.a3d-hero'); hero.after(bar);

  // the studio's own panels: Animate (beside the moves), Fit to Art and Versions, in the grid's right column
  const grid = main.querySelector('.a3d-grid');
  function panel(ws, title) {
    const s = h('section', 'a3d-frame a3s-panel'); s.dataset.ws = ws; s.setAttribute('aria-labelledby', 'a3s-' + ws + '-title');
    const head = h('div', 'a3s-row'); const t = h('h2', null, title); t.id = 'a3s-' + ws + '-title'; head.appendChild(t); s.appendChild(head);
    grid.appendChild(s); return s;
  }
  const animate = panel('animate', 'Animate');
  animate.append(h('p', null, 'Play every move of the open piece below the view: its walks, its waiting moves, its attacks and the twelve test moves that check a new skeleton for glitches. Clothes are checked in every move.'));
  const anRow = h('div', 'a3s-row'); const author = h('button', null, 'Author a working copy'); author.type = 'button'; author.addEventListener('click', () => authorCopy()); anRow.appendChild(author); animate.appendChild(anRow);
  animate.append(h('p', null, 'The Author workspace opens a working copy of the open piece with its own timeline, keys and rig, and never changes the library.'));

  // the Rig workspace's panel: studio/rig.js fills it
  panel('rig', 'Rig');

  const fit = panel('fit', 'Fit to Art');
  const fitPiece = h('p'); const fitStages = h('ul'); const fitCmd = h('code', 'a3s-cmd'); const fitRow = h('div', 'a3s-row'); const fitCopy = h('button', null, 'Copy the command'); fitCopy.type = 'button'; fitRow.appendChild(fitCopy);
  const fitSay = h('p'); fitSay.setAttribute('role', 'status');
  fit.append(fitPiece, h('h3', null, 'How it works'), h('p', null, 'Amazing3D fixes a model on its own: it renders the model, compares it with the art from the front, side and back, changes it, and tries again, up to five times. Each try is kept in a ledger, and what worked is learned for the next model of that family. Only after five tries does it ask for help: the kit’s own Blender scripts first, then AI with a spending OK.'),
    h('h3', null, 'Stages for this kind'), fitStages, h('h3', null, 'Run it on your build machine'), fitCmd, fitRow, fitSay);
  fitCopy.addEventListener('click', () => copy(fitCmd.textContent, fitSay));
  // Inside the Amazing3D app the same steps run on this computer from its Models window, so the pane offers that
  // instead of a command: the app says it is there, and only a message from the page that holds this one counts.
  const fitApp = h('button', 'go', 'Open Models in the app'); fitApp.type = 'button'; fitApp.hidden = true;
  const fitAppSay = h('p', null, 'In this app, Models does it on your own computer: Make it all turns art into a finished model with its PC and Phone versions, and Checks lays it over the art.'); fitAppSay.hidden = true;
  fit.insertBefore(fitAppSay, fitCmd.previousSibling); fit.insertBefore(fitApp, fitCmd.previousSibling);
  fitApp.addEventListener('click', () => global.parent.postMessage({ a3d: 'open-models' }, global.location.origin));
  global.addEventListener('message', (ev) => {
    if (ev.source !== global.parent || global.parent === global || ev.origin !== global.location.origin || !ev.data || ev.data.a3d !== 'app') return;
    fitApp.hidden = false; fitAppSay.hidden = false; fitCmd.hidden = true; fitRow.hidden = true; fitCmd.previousSibling.hidden = true;
    const inApp = doc.getElementById('queue-app'); if (inApp) inApp.hidden = false;
  });

  const versions = panel('versions', 'Versions');
  const verPiece = h('p'); const verList = h('div', 'a3s-tiers'); const verRule = h('p');
  versions.append(verPiece, verList, h('h3', null, 'The rule'), verRule, h('p', null, 'Every model keeps its full build as the Original and ships a PC and a Phone version; the game picks one by device. Faces keep their triangles: the cuts come from where players do not look.'));

  // a section the page hides until its data answers says so in its workspace, never a blank tab
  for (const [ws, id, text] of [['queue', 'queue', 'The request queue has not answered yet. It opens here once the server answers.'], ['picture', 'pic', 'From a picture has not answered yet: the job queue opens here once the server answers.']]) {
    const d = h('p', 'a3d-frame a3s-down', text); d.dataset.ws = ws; d.dataset.for = id; main.appendChild(d);
    const sec = $(id); if (sec && typeof global.MutationObserver === 'function') new global.MutationObserver(() => { d.hidden = !sec.hidden; }).observe(sec, { attributes: true, attributeFilter: ['hidden'] });
    if (sec) d.hidden = !sec.hidden;
  }

  // the phone's bottom bar and its More menu
  const NAV = [['library', 'Library', 'M4 5h4v14H4zM10 5h4v14h-4zM16 6l3.5-1 3 13-3.5 1z'], ['build', 'Build', 'M14 3l7 7-9 9H5v-7zM3 21h18'], ['animate', 'Animate', 'M8 5v14l11-7z'], ['queue', 'Queue', 'M4 6h16M4 12h16M4 18h10'], ['more', 'More', 'M5 12h.01M12 12h.01M19 12h.01']];
  const nav = h('nav', 'a3s-nav'); nav.setAttribute('aria-label', 'Workspaces');
  const svgNS = 'http://www.w3.org/2000/svg';
  for (const [id, name, d] of NAV) {
    const b = h('button'); b.type = 'button'; b.dataset.nav = id;
    const svg = doc.createElementNS(svgNS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    const p = doc.createElementNS(svgNS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2'); p.setAttribute('stroke-linecap', 'round'); svg.appendChild(p);
    b.append(svg, h('span', null, name));
    b.addEventListener('click', () => { if (id === 'more') { more.hidden = !more.hidden; return; } more.hidden = true; setWorkspace(id); });
    nav.appendChild(b);
  }
  const more = h('div', 'a3s-more'); more.hidden = true;
  for (const w of WORKSPACES.filter((x) => !['library', 'build', 'animate', 'queue'].includes(x.id))) { const b = h('button', null, w.name); b.type = 'button'; b.dataset.ws = w.id; b.addEventListener('click', () => { more.hidden = true; setWorkspace(w.id); }); more.appendChild(b); }
  for (const [text, fn] of [['Search', () => openPalette()], ['Walkthrough', () => startTour()], ['How to Use', () => openHelp()]]) { const b = h('button', null, text); b.type = 'button'; b.addEventListener('click', () => { more.hidden = true; fn(); }); more.appendChild(b); }
  doc.body.append(nav, more);

  function setWorkspace(id) {
    const w = WORKSPACES.find((x) => x.id === id) || WORKSPACES[0];
    state.ws = w.id; main.dataset.a3dWs = w.id; store.set('a3d:studio:ws', w.id);
    for (const b of tabs.querySelectorAll('button')) { const on = b.dataset.ws === w.id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
    for (const b of nav.querySelectorAll('button')) { const on = b.dataset.nav === w.id || (b.dataset.nav === 'more' && !['library', 'build', 'animate', 'queue'].includes(w.id)); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    if (w.id === 'build') { const k = KINDS.find((x) => x.id === state.kind); $('a3s-tab-build').textContent = 'Build'; $('a3s-tab-build').title = k ? k.build : w.tip; }
    drawFit(); drawVersions();
    global.dispatchEvent(new Event('resize'));   // the view measures its new size (amazing3d.js watches the canvas too)
  }
  function setKind(id, open) {
    const k = KINDS.find((x) => x.id === id) || KINDS[0];
    state.kind = k.id; main.dataset.a3dKind = k.id; store.set('a3d:studio:kind', k.id);
    for (const b of kinds.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.kind === k.id));
    $('a3s-tab-build').title = k.build;
    // the entry screen's own door opens the studio on that kind (studio/amazing3d.js enter(): Landscapes opens the lands)
    if (open) { const door = doc.querySelector('[data-door="' + k.id + '"]'); if (door) door.click(); }
    drawFit(); drawVersions();
  }
  // a door picked on the entry screen sets the kind here too
  for (const d of doc.querySelectorAll('[data-door]')) d.addEventListener('click', () => { if (state.kind !== d.dataset.door) setKind(d.dataset.door, false); });

  // ---- THE OPEN PIECE: its name in the inspector names it; the library file says its files ----
  // the links sit in an inert <template>, so they are read from its content (a plain querySelector never finds them)
  const filesTpl = doc.getElementById('a3d-files');
  const libLink = filesTpl && filesTpl.content ? filesTpl.content.querySelector('a[data-file="library"]') : null;
  if (libLink && typeof global.fetch === 'function') global.fetch(libLink.getAttribute('href'), { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((lib) => { state.lib = lib && Array.isArray(lib.items) ? lib : null; pieceChanged(); }).catch(() => { state.lib = null; });
  function pieceChanged() {
    const name = ($('insp-name') && !$('inspector').hidden) ? $('insp-name').textContent.trim() : '';
    const it = state.lib && name ? state.lib.items.find((x) => x.name === name) || null : null;
    state.piece = it || (name ? { name } : null);
    drawFit(); drawVersions();
  }
  if ($('insp-name') && typeof global.MutationObserver === 'function') new global.MutationObserver(pieceChanged).observe($('insp-name'), { childList: true, characterData: true, subtree: true });

  /** The self-run line for a piece and stage (pure): the art files are named by the piece's id, as the queue's sheets are. */
  function selfRunLine(id, stage) {
    const p = id || '<piece>';
    return 'npm run harness:selfrun -- --piece ' + p + ' --stage ' + stage + ' --model <path to ' + p + '.glb>' + (stage === 'fit' ? ' --front <front.png> --side <side.png> --back <back.png>' : '');
  }
  function drawFit() {
    const k = KINDS.find((x) => x.id === state.kind) || KINDS[0], p = state.piece;
    fitPiece.textContent = p ? 'Open: ' + p.name + (p.id ? ' (' + p.id + ')' : '') + '.' : 'Open a piece in the Library to run it here.';
    fitStages.textContent = '';
    const STAGE_TEXT = { fit: 'fit: the outline against the front, side and back art, band by band, until each view overlaps it enough', tiers: 'tiers: the PC and Phone versions cut to their budgets, the outline kept and the face unchanged' };
    if (!k.stages.length) fitStages.appendChild(h('li', null, 'A land is made from its seed and shaped with the brushes, so it has no self-run yet. Build and walk it in the Build workspace.'));
    for (const s of k.stages) fitStages.appendChild(h('li', null, STAGE_TEXT[s]));
    fitCmd.textContent = k.stages.length ? k.stages.map((s) => selfRunLine(p && p.id, s)).join('\n') : 'No self-run for a land.';
    fitCopy.hidden = !k.stages.length; fitSay.textContent = '';
  }
  const tierCache = new Map();
  function exists(url) {
    if (!tierCache.has(url)) tierCache.set(url, global.fetch(url, { method: 'HEAD', credentials: 'same-origin' }).then((r) => r.ok, () => null));
    return tierCache.get(url);
  }
  function drawVersions() {
    const k = KINDS.find((x) => x.id === state.kind) || KINDS[0], p = state.piece;
    verRule.textContent = 'For ' + k.tiers + '.';
    verList.textContent = '';
    const glb = p && p.base && p.entry && /\.glb$/i.test(p.entry) ? p.base + p.entry : null;
    verPiece.textContent = !p ? 'Open a piece in the Library to see its versions.' : glb ? p.name + ':' : p.name + ' is not a single model file, so it has no Original, PC and Phone files.';
    if (!glb) return;
    for (const [label, url, what] of [['Original', glb, 'The full build, kept as made'], ['PC', glb.replace(/\.glb$/i, '.pc.glb'), 'For a computer'], ['Phone', glb.replace(/\.glb$/i, '.phone.glb'), 'For a phone, a tablet or a headset']]) {
      const row = h('div', 'a3s-tier'), mark = h('i', null, 'Checking'); mark.dataset.state = 'wait';
      row.append(h('b', null, label), h('span', null, what), mark); verList.appendChild(row);
      exists(url).then((ok) => { mark.dataset.state = ok ? 'yes' : ok === false ? 'no' : 'wait'; mark.textContent = ok ? 'Made' : ok === false ? 'Not made yet' : 'Not read'; });
    }
  }
  function copy(text, say) {
    (global.navigator.clipboard ? global.navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard')))
      .then(() => { say.textContent = 'Copied.'; }, () => { say.textContent = 'Select the text and copy it by hand.'; });
  }

  // ---- POP-OUT PANES for a second screen: every pane can pop out (the queue on one screen and the viewer on another),
  // each window titled with what the pane is.
  // A pane moves into a window of its own (window.open on this site's blank page, so it keeps its buttons and data);
  // any number at once, each with a title bar naming it and Put back. Where it stood, the page says where it went,
  // with Show it and Put back, so a pane is never lost. A browser that blocks the window says so on the button.
  const PANES = [['.a3d-lib', 'Library'], ['.a3d-insp', 'Inspector'], ['.a3d-moves', 'Moves'], ['.a3d-sfx', 'Sound and FX'], ['.a3s-panel[data-ws="rig"]', 'Rig'],
    ['.a3s-panel[data-ws="fit"]', 'Fit to Art'], ['.a3s-panel[data-ws="versions"]', 'Versions'], ['#queue', 'Request queue'],
    ['#aishare', 'AI and Blender use'], ['#pic', 'From a picture']];
  const canPop = typeof global.open === 'function' && !global.matchMedia('(pointer: coarse)').matches;
  const popped = new Map();   // section -> { win, holder, timer }
  /** While panes live in their own windows, the page's own lookups by id still find what is in them. */
  const byId = doc.getElementById.bind(doc), one = doc.querySelector.bind(doc);
  doc.getElementById = (id) => { const e = byId(id); if (e) return e; for (const p of popped.values()) { const f = p.win.document.getElementById(id); if (f) return f; } return null; };
  doc.querySelector = (sel) => { const e = one(sel); if (e) return e; for (const p of popped.values()) { const f = p.win.document.querySelector(sel); if (f) return f; } return null; };
  // where each pane's window was last (left, top, width, height on the whole desktop), kept in this browser, so a pane
  // opens again where it was put: on the second screen too where the browser allows it (Window, Let panes open on my
  // other screens asks for Chrome's and Edge's window management; without it the browser may keep it on this screen)
  const PLACE_KEY = 'a3d:pop-places:v1';
  const places = (() => { try { return JSON.parse(global.localStorage.getItem(PLACE_KEY) || '{}') || {}; } catch { return {}; } })();
  /** Notes where a pane's window is now, while it is still open. */
  function notePlace(title, win) {
    try {
      if (win.closed || !(win.outerWidth > 0)) return;
      const at = { x: win.screenX, y: win.screenY, w: win.outerWidth, h: win.outerHeight };
      const was = places[title];
      if (was && was.x === at.x && was.y === at.y && was.w === at.w && was.h === at.h) return;
      places[title] = at; global.localStorage.setItem(PLACE_KEY, JSON.stringify(places));
    } catch { /* private mode or a closed window: not kept */ }
  }
  function putBack(section) {
    const p = popped.get(section); if (!p) return;
    notePlace(p.title, p.win);
    popped.delete(section); clearInterval(p.timer);
    p.holder.replaceWith(section);
    if (!p.win.closed) p.win.close();
  }
  function popOut(section, title, button) {
    if (popped.has(section)) { popped.get(section).win.focus(); return; }
    const r = section.getBoundingClientRect();
    const was = places[title];
    const w = was ? was.w : Math.round(Math.min(Math.max(r.width, 520), 1400)), hh = was ? was.h : Math.round(Math.min(Math.max(r.height + 60, 560), 1000));
    const where = was ? ',left=' + was.x + ',top=' + was.y : '';
    const win = global.open('', 'a3d-pane-' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), 'popup,width=' + w + ',height=' + hh + where);
    if (!win) { button.textContent = 'Pop-out blocked: allow pop-ups for this site'; return; }
    const pd = win.document;
    pd.title = title + ' (Amazing3D)';
    pd.documentElement.lang = doc.documentElement.lang || 'en';
    pd.documentElement.dataset.a3dLayout = 'pc';
    for (const link of doc.querySelectorAll('link[rel="stylesheet"]')) pd.head.appendChild(pd.importNode(link, true));
    pd.body.className = doc.body.className + ' a3s-popwin';
    const bar = pd.createElement('header'); bar.className = 'a3s-popbar';
    const name = pd.createElement('h1'); name.textContent = title;
    const from = pd.createElement('span'); from.textContent = 'Amazing3D, in its own window';
    const back = pd.createElement('button'); back.type = 'button'; back.className = 'a3s-popback'; back.textContent = 'Put back';
    back.title = 'Put ' + title + ' back in the Amazing3D page';
    back.addEventListener('click', () => putBack(section));
    bar.append(name, from, back); pd.body.appendChild(bar);
    const holder = h('div', 'a3d-frame a3s-popped ' + (section.classList[1] || ''));
    if (section.dataset.ws) holder.dataset.ws = section.dataset.ws;
    holder.append(h('p', null, title + ' is open in its own window.'));
    const show = h('button', 'a3s-pop', 'Show it'); show.type = 'button'; show.addEventListener('click', () => win.focus());
    const home = h('button', 'a3s-pop', 'Put back'); home.type = 'button'; home.addEventListener('click', () => putBack(section));
    holder.append(show, home);
    section.before(holder);
    section.hidden = false;
    pd.body.appendChild(pd.adoptNode(section));
    // closing the window by its own X puts the pane back too (pagehide where the browser sends it, a check each second)
    // the same check notes where the window has been moved to, so a window shut by its own X still opens there again
    const timer = setInterval(() => { if (win.closed) putBack(section); else notePlace(title, win); }, 1000);
    popped.set(section, { win, holder, timer, title });
    win.addEventListener('pagehide', () => setTimeout(() => { if (win.closed) putBack(section); }, 0));
    win.focus();
  }
  global.addEventListener('pagehide', () => { for (const p of popped.values()) { notePlace(p.title, p.win); if (!p.win.closed) p.win.close(); } });
  for (const [sel, title] of PANES) {
    const section = main.querySelector(sel) || doc.querySelector(sel); if (!section) continue;
    const b = h('button', 'a3s-pop', 'Pop out'); b.type = 'button'; b.title = 'Open ' + title + ' in its own window, to drag to another screen'; b.hidden = !canPop;
    b.addEventListener('click', () => popOut(section, title, b));
    b.classList.add('a3s-pop-top');
    // at the top, beside the pane's heading, where it is seen (the first build put it after the corner rivets, at the bottom)
    const head = section.querySelector(':scope > h2, :scope > h3, :scope > header');
    section.insertBefore(b, head || section.firstElementChild);
  }

  // ---- AUTHOR A WORKING COPY: the open library model, as a copy, in the Author workspace (studio/author.js) ----
  async function authorCopy() {
    setWorkspace('author');
    const model = global.A3DModel, author = global.A3DAuthor;
    if (!model || !author) return;
    const open = model.open();
    if (!open) return;
    if (!open.glb) { const st = $('au-status'); if (st) { st.textContent = open.name + ' is not a single GLB model, so it cannot be authored here yet. Import a GLB instead.'; st.dataset.error = 'true'; } return; }
    try { author.open(open.id, await model.glb()); } catch (err) { const st = $('au-status'); if (st) { st.textContent = 'Could not copy ' + open.name + ': ' + (err && err.message ? err.message : 'unknown error') + '.'; st.dataset.error = 'true'; } }
  }

  // ---- THE SEARCH (Ctrl K / Cmd K): workspaces, kinds, view switches, help and every piece in the library ----
  const pal = h('dialog', 'a3s-palette'); pal.setAttribute('aria-label', 'Search Amazing3D');
  const palIn = h('input'); palIn.type = 'search'; palIn.placeholder = 'Search pieces, workspaces and tools...'; palIn.setAttribute('aria-label', 'Search');
  const palList = h('ul'); palList.setAttribute('role', 'listbox'); const palNone = h('p', null, 'Nothing matches.'); palNone.hidden = true;
  pal.append(palIn, palList, palNone); doc.body.appendChild(pal);
  function commands() {
    const out = WORKSPACES.map((w) => ({ name: w.name, hint: 'Workspace', run: () => setWorkspace(w.id) }))
      .concat(KINDS.map((k) => ({ name: k.name, hint: 'Kind of work', run: () => setKind(k.id, true) })))
      .concat([['btn-fit', 'Fit the view'], ['btn-grid', 'Grid on or off'], ['btn-wire', 'Wireframe on or off'], ['btn-spin', 'Turntable on or off'], ['btn-shadow', 'Shadows on or off'], ['btn-full', 'Full screen view']].filter(([id]) => $(id)).map(([id, name]) => ({ name, hint: 'View', run: () => $(id).click() })))
      .concat([{ name: 'Walkthrough', hint: 'Help', run: () => startTour() }, { name: 'How to Use', hint: 'Help', run: () => openHelp() }]);
    // every topic of the guide (amazing3d-help-pack.js), opened at that topic
    const pack = global.A3DHelpPack; if (pack) for (const e of pack.entries) out.push({ name: e.title, hint: 'Help', run: () => openHelp(e.id) });
    if (state.lib) for (const it of state.lib.items) out.push({ name: it.name, hint: it.kind || it.category, run: () => { setWorkspace('library'); doc.dispatchEvent(new CustomEvent('a3d:open-piece', { detail: { ref: it.id, name: it.name } })); } });
    return out;
  }
  /** The commands whose words hold every word typed, best first, at most 40 (pure). */
  function match(list, q) {
    const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    return list.filter((c) => { const t = (c.name + ' ' + c.hint).toLowerCase(); return words.every((w) => t.includes(w)); })
      .sort((a, b) => (words.length && a.name.toLowerCase().startsWith(words[0]) ? 0 : 1) - (words.length && b.name.toLowerCase().startsWith(words[0]) ? 0 : 1)).slice(0, 40);
  }
  let palItems = [], palAt = 0;
  function drawPalette() {
    palItems = match(commands(), palIn.value); palList.textContent = ''; palNone.hidden = palItems.length > 0; palAt = Math.min(palAt, Math.max(0, palItems.length - 1));
    palItems.forEach((c, i) => { const li = h('li'); const b = h('button'); b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(i === palAt));
      b.append(h('span', null, c.name), h('small', null, c.hint)); b.addEventListener('click', () => { pal.close(); c.run(); }); li.appendChild(b); palList.appendChild(li); });
  }
  palIn.addEventListener('input', () => { palAt = 0; drawPalette(); });
  palIn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { palAt = (palAt + (e.key === 'ArrowDown' ? 1 : palItems.length - 1)) % Math.max(1, palItems.length); drawPalette(); e.preventDefault(); }
    else if (e.key === 'Enter' && palItems[palAt]) { const c = palItems[palAt]; pal.close(); c.run(); e.preventDefault(); }
  });
  function openPalette() { palIn.value = ''; palAt = 0; drawPalette(); if (!pal.open) pal.showModal(); palIn.focus(); }
  doc.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === 'k' && !main.hidden) { e.preventDefault(); openPalette(); }
  });

  // ---- THE WALKTHROUGH: seven steps, skippable, once on the first visit ----
  // the application layout (studio/appbar.js) puts the menus, the kind picker and the search on its top bar
  const app = (sel, old) => () => [...doc.querySelectorAll(sel)].find((e) => e.offsetParent !== null) || old;
  const STEPS = [
    { at: app('.a3m-menus, .a3m-sheet-btn', null), title: 'The menus', text: 'File, Edit, View, Model, Animate, Queue, Window and Help hold every command, with its key beside it. View, Toolbars shows or hides each toolbar; on a phone, Menu holds them all.' },
    { at: app('.a3m-kind', kinds), title: 'Pick the kind of work', text: 'Characters, Objects, Complex Machines or Landscapes. Each opens its own shelf and its own tools.' },
    { at: () => tabs, title: 'One workspace at a time', text: 'Library, Build, Rig, Author, Animate, Fit to Art, Versions, Queue and From a picture. Each shows only what that work needs.' },
    { at: () => main.querySelector('.a3d-lib'), ws: 'library', title: 'The library', text: 'Search names, tags and notes. Pick a piece and it opens in the view.' },
    { at: () => main.querySelector('.a3d-stage'), ws: 'library', title: 'The view', text: 'Drag to turn, right-drag or two fingers to move, scroll or pinch to zoom. The buttons on the view do the same; the one at its top left shows the view alone, full screen.' },
    { at: () => fit, ws: 'fit', title: 'Fit to Art', text: 'Amazing3D fixes a model on its own: up to five tries against the art, then it asks for help.' },
    { at: app('.a3m-find', tools), title: 'Search and help', text: 'Ctrl K (Cmd K on a Mac) finds any piece or tool. This walkthrough, How to Use and the keyboard shortcuts are in the Help menu.' },
  ];
  let tour = null;
  function startTour() {
    endTour(); const layer = h('div', 'a3s-tour'); const ring = h('div', 'a3s-tour-ring'); const card = h('div', 'a3s-tour-card'); card.setAttribute('role', 'dialog'); card.setAttribute('aria-live', 'polite');
    layer.append(ring, card); doc.body.appendChild(layer); tour = { layer, ring, card, i: 0, back: state.ws }; showStep(0);
  }
  function showStep(i) {
    if (!tour) return; tour.i = i; const s = STEPS[i];
    if (s.ws) setWorkspace(s.ws); else if (state.ws !== tour.back && i < 3) setWorkspace(tour.back || 'library');
    const el = s.at(); const r = el && el.getBoundingClientRect && el.offsetParent !== null ? el.getBoundingClientRect() : null;
    if (r) { if (!reduceMotion) el.scrollIntoView({ block: 'nearest' }); const q = el.getBoundingClientRect(); Object.assign(tour.ring.style, { left: q.left - 6 + 'px', top: q.top - 6 + 'px', width: q.width + 12 + 'px', height: q.height + 12 + 'px', display: '' }); }
    else tour.ring.style.display = 'none';
    tour.card.textContent = '';
    const head = h('h3', null, s.title), body = h('p', null, s.text), row = h('div', 'a3s-row'), count = h('small', null, (i + 1) + ' of ' + STEPS.length);
    const skip = h('button', null, 'Skip'); skip.type = 'button'; skip.addEventListener('click', () => endTour(true));
    const back = h('button', null, 'Back'); back.type = 'button'; back.disabled = i === 0; back.addEventListener('click', () => showStep(i - 1));
    const next = h('button', null, i === STEPS.length - 1 ? 'Done' : 'Next'); next.type = 'button'; next.addEventListener('click', () => (i === STEPS.length - 1 ? endTour(true) : showStep(i + 1)));
    const btns = h('div', 'a3s-row'); btns.append(skip, back, next); row.append(count, btns); tour.card.append(head, body, row);
    const vw = global.innerWidth, vh = global.innerHeight, cw = Math.min(340, vw - 24);
    let x = r ? r.left : (vw - cw) / 2, y = r ? r.bottom + 14 : vh / 3;
    if (r && y + 200 > vh) y = Math.max(12, r.top - 214);
    x = Math.max(12, Math.min(vw - cw - 12, x));
    Object.assign(tour.card.style, { left: x + 'px', top: y + 'px' });
    next.focus();
  }
  function endTour(seen) { if (!tour) return; tour.layer.remove(); const back = tour.back; tour = null; if (seen) store.set('a3d:tour:v1', 'seen'); if (back && back !== state.ws) setWorkspace(back); }
  doc.addEventListener('keydown', (e) => { if (tour && e.key === 'Escape') endTour(true); });

  // ---- HOW TO USE: the box; studio/help.js fills it with every topic of docs/amazing3d/STUDIO-GUIDE.md and the
  // Ask box (Avalon), from amazing3d-help-pack.js. One source: the guide. ----
  const help = h('dialog', 'a3s-help'); help.setAttribute('aria-labelledby', 'a3s-help-title');
  const helpT = h('h2', null, 'How to Use Amazing3D'); helpT.id = 'a3s-help-title'; help.appendChild(helpT);
  const helpBody = h('div', 'a3s-help-body'); helpBody.id = 'a3s-help-body';
  helpBody.appendChild(h('p', null, 'The guide did not load. It is docs/amazing3d/STUDIO-GUIDE.md in the repository.'));
  help.appendChild(helpBody);
  const helpRow = h('div', 'a3s-row'); const helpTour = h('button', null, 'Start the walkthrough'); helpTour.type = 'button'; helpTour.addEventListener('click', () => { help.close(); startTour(); });
  const helpClose = h('button', null, 'Close'); helpClose.type = 'button'; helpClose.addEventListener('click', () => help.close()); helpRow.append(helpTour, helpClose); help.appendChild(helpRow);
  doc.body.appendChild(help);
  function openHelp(topic) { if (global.A3DHelp) { global.A3DHelp.open(topic); return; } if (!help.open) help.showModal(); }

  // ---- start: the layout now and on every resize; the workspace and kind as last left; the walkthrough once ----
  setLayout(); global.addEventListener('resize', setLayout);
  setKind(state.kind, false);
  setWorkspace(store.get('a3d:studio:ws') || 'library');
  // the first time the studio itself shows (after the entry screen), the walkthrough offers itself once
  const firstTour = () => { if (!main.hidden && store.get('a3d:tour:v1') !== 'seen' && !global.AMAZING3D_NO_TOUR) { obs && obs.disconnect(); startTour(); } };
  const obs = typeof global.MutationObserver === 'function' ? new global.MutationObserver(firstTour) : null;
  if (obs) obs.observe(main, { attributes: true, attributeFilter: ['hidden'] });

  global.A3DStudio = { layoutFor, selfRunLine, match, setWorkspace, setKind, state: () => ({ ws: state.ws, kind: state.kind, piece: state.piece && state.piece.name }), WORKSPACES, KINDS, canPop,
    openPalette, startTour, openHelp, authorCopy, popOut: (sel) => { const p = PANES.find(([s0]) => s0 === sel); const sec = p && (main.querySelector(sel) || doc.querySelector(sel)); const b = sec && sec.querySelector(':scope > .a3s-pop'); if (b) b.click(); },
    putBackAll: () => { for (const sec of [...popped.keys()]) putBack(sec); }, PANES,
    /** Every match on the page and in the panes popped into their own windows. */
    queryAll: (sel) => { const out = [...doc.querySelectorAll(sel)]; for (const p of popped.values()) if (!p.win.closed) out.push(...p.win.document.querySelectorAll(sel)); return out; } };
})(typeof window !== 'undefined' ? window : globalThis);
