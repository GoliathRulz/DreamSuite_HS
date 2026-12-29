// harness/amazing3d/studio/sound.js - GENERATED: the studio's Sound panel: a model's cue file, heard and seen as it moves.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/SOUND-AND-FX.md).
import { FORMAT, SOUNDS, FX, WHERE, DEFAULTS, TONES, cuesForClip, faults, cuePathFor } from '../cues-data.js';
import { createCuePlayer, loadCues, playSound, unlock } from '../cues.js';

const doc = document;
const $ = (id) => doc.getElementById(id);
const h = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } }, del(k) { try { localStorage.removeItem(k); } catch { /* not kept */ } } };
const MAX_RECORD_S = 3, MAX_UPLOAD = 500 * 1024, WAV_RATE = 22050;
const VIEW_KEY = 'a3d:sfx:view', PREVIEW_KEY = 'a3d:sfx:preview', SVG = 'http://www.w3.org/2000/svg';
const LANE_GAP = 0.08, MARK_PX = 60;   // cues closer than this (a share of the line, or a mark's width) take a lane of their own, so none hides another
const ICON = {
  full: 'M4 5h16v14H4zM4 10h16M10 10v9',
  compact: 'M4 9h16v6H4z',
  hide: 'M6 9l6 6 6-6',
  sound: 'M4 9h4l5-4v14l-5-4H4zM16 8a5 5 0 010 8M18.5 5.5a8.5 8.5 0 010 13',
  fx: 'M12 2l2.2 6.3L20 10l-5.8 1.7L12 18l-2.2-6.3L4 10l5.8-1.7zM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9z',
  play: 'M7 4l13 8-13 8z',
};

const host = $('sfx');
const stage = doc.a3dStage;
if (host && stage) start();

function start() {
  const S = { file: null, clip: 'attack', sel: -1, url: null, player: null, dirty: false, live: 0, head: -1, len: 1, mute: false, fxOff: false, tab: 'cues' };
  const views = ['full', 'compact', 'hidden'];
  const phone = () => doc.documentElement.dataset.a3dLayout === 'phone';
  S.view = views.includes(store.get(VIEW_KEY)) ? store.get(VIEW_KEY) : phone() ? 'compact' : 'full';
  try { const p = JSON.parse(store.get(PREVIEW_KEY) || '{}'); S.mute = !!p.mute; S.fxOff = !!p.fxOff; } catch { /* defaults */ }

  const title = host.querySelector('h2');
  const bar = h('div', 'a3d-sfx-bar');
  const summary = h('span', 'a3d-sfx-sum'); summary.id = 'sfx-summary';
  const seg = h('div', 'a3d-sfx-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'How much of Sound and FX to show');
  const viewBtns = {};
  for (const [v, label, tip, d] of [['full', 'Full', 'Every control', ICON.full], ['compact', 'Compact', 'Just the clip, Play and its timeline', ICON.compact], ['hidden', 'Hide', 'Fold the panel away (its sound and effects still play)', ICON.hide]]) {
    const b = iconButton(label, 'sfx-view-' + v, d, () => setView(v)); b.title = tip; viewBtns[v] = b; seg.appendChild(b);
  }
  const muteBtn = iconButton('Sound', 'sfx-mute', ICON.sound, () => { S.mute = !S.mute; savePreview(); });
  const fxBtn = iconButton('Effects', 'sfx-fxoff', ICON.fx, () => { S.fxOff = !S.fxOff; if (S.popts) S.popts.effects = !S.fxOff; savePreview(); });
  muteBtn.title = 'Hear the preview here (the model\'s file is not changed)'; fxBtn.title = 'See the effects in the preview here (the model\'s file is not changed)';
  const tools = h('div', 'a3d-sfx-tools'); tools.append(muteBtn, fxBtn, seg);
  bar.append(title || h('h2', null, 'Sound and FX'), summary, tools);
  host.insertBefore(bar, host.querySelector('.rv') ? null : host.firstChild);

  const note = h('p', 'a3d-sfx-note', 'Open a character to give its moves sound and effects.');
  const body = h('div', 'a3d-sfx-body'); body.hidden = true;
  host.append(note, body);

  const fileLine = h('p', 'a3d-sfx-file');
  const badge = h('span', 'a3d-sfx-badge');
  const fileRow = h('div', 'a3d-sfx-row a3d-sfx-full'); fileRow.append(badge, fileLine);
  const kindsRow = h('div', 'a3d-sfx-row a3d-sfx-kinds a3d-sfx-full');
  const sel = (label, id, options, onChange) => {
    const l = h('label', 'a3d-sfx-field'); l.appendChild(h('span', null, label)); const s = h('select'); s.id = id;
    for (const [v, t] of options) { const o = h('option', null, t); o.value = v; s.appendChild(o); }
    s.addEventListener('change', () => onChange(s.value)); l.appendChild(s); return { l, s };
  };
  const kindOpts = Object.keys(DEFAULTS).map((k) => [k, k]);
  const attackSel = sel('Signature', 'sfx-attack', kindOpts, (v) => { S.file.attack = v; changed(); });
  const powerSel = sel('Power', 'sfx-power', kindOpts, (v) => { S.file.power = v; changed(); });
  const toneSel = sel('Tone', 'sfx-tone', [['', 'none']].concat(TONES.map((t) => [t, t])), (v) => { if (v) S.file.tone = v; else delete S.file.tone; changed(); });
  kindsRow.append(attackSel.l, powerSel.l, toneSel.l);

  const deck = h('div', 'a3d-sfx-deck');
  const clipRow = h('div', 'a3d-sfx-row');
  const clipSel = sel('Clip', 'sfx-clip', [], (v) => { S.clip = v; S.sel = -1; draw(); });
  const playBtn = iconButton('Play with sound and FX', 'sfx-play', ICON.play, () => playClip()); playBtn.classList.add('a3d-sfx-go');
  const own = h('span', 'a3d-sfx-own');
  clipRow.append(clipSel.l, playBtn, own);
  const lineWrap = h('div', 'a3d-sfx-linewrap');
  const ruler = h('div', 'a3d-sfx-ruler'); for (const p of [0, 25, 50, 75, 100]) { const t = h('span', null, p + '%'); t.style.left = p + '%'; ruler.appendChild(t); }
  const line = h('div', 'a3d-sfx-line'); line.id = 'sfx-line'; line.setAttribute('role', 'group'); line.setAttribute('aria-label', 'Cues on the clip, left to right. Click an empty spot to add a cue there; drag a cue, or use its arrow keys, to move it');
  const head = h('div', 'a3d-sfx-head'); head.hidden = true;
  lineWrap.append(ruler, line);
  const legend = h('p', 'a3d-sfx-legend a3d-sfx-full');
  legend.append(dot('snd'), h('span', null, 'sound'), dot('fx'), h('span', null, 'effect'), h('span', null, 'Click the line to add, drag to move.'));
  deck.append(clipRow, lineWrap, legend);

  const tabs = h('div', 'a3d-sfx-tabs a3d-sfx-full'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Sound and FX');
  const pages = {};
  const tabBtns = {};
  for (const [id, label] of [['cues', 'Cues'], ['sounds', 'Its sounds'], ['save', 'Save']]) {
    const t = h('button', 'a3d-sfx-tab', label); t.type = 'button'; t.id = 'sfx-tab-' + id; t.setAttribute('role', 'tab');
    t.addEventListener('click', () => { S.tab = id; layout(); });
    tabs.appendChild(t); tabBtns[id] = t;
    const pg = h('div', 'a3d-sfx-page a3d-sfx-full'); pg.setAttribute('role', 'tabpanel'); pg.setAttribute('aria-labelledby', t.id); pages[id] = pg;
  }
  const list = h('div', 'a3d-sfx-list'); list.id = 'sfx-list';
  const cueRow = h('div', 'a3d-sfx-row');
  cueRow.append(button('Add a cue', 'sfx-add', () => addCue()), button('Use the defaults for this clip', 'sfx-defaults', () => { if (S.file.clips) delete S.file.clips[S.clip]; S.sel = -1; changed(); }));
  pages.cues.append(list, cueRow);

  const soundsList = h('div', 'a3d-sfx-sounds'); soundsList.id = 'sfx-sounds';
  const soundsRow = h('div', 'a3d-sfx-row');
  const recBtn = button('Record (3 s)', 'sfx-record', () => record());
  const upload = h('input'); upload.type = 'file'; upload.accept = 'audio/*'; upload.id = 'sfx-upload'; upload.hidden = true;
  upload.addEventListener('change', () => { const f = upload.files && upload.files[0]; upload.value = ''; if (f) addUpload(f); });
  soundsRow.append(recBtn, button('Upload a sound', 'sfx-upload-btn', () => upload.click()), upload);
  const presetRow = h('div', 'a3d-sfx-row');
  const presetSel = sel('Hear a preset', 'sfx-preset', Object.entries(SOUNDS).map(([k, v]) => [k, v.label]), () => {});
  presetRow.append(presetSel.l, button('Play', 'sfx-preset-play', () => hear(presetSel.s.value)));
  pages.sounds.append(soundsList, soundsRow, presetRow);

  const saveRow = h('div', 'a3d-sfx-row');
  saveRow.append(button('Keep in this browser', 'sfx-keep', () => keep()), button('Download the cue file', 'sfx-download', () => download()), button('Copy', 'sfx-copy', () => copy()), button('Start again from its kinds', 'sfx-reset', () => reset()));
  pages.save.append(h('p', 'a3d-sfx-note', 'Kept work stays in this browser. The cue file goes beside the model\'s GLB, and every game then plays it.'), saveRow);
  const status = h('p', 'a3d-sfx-status'); status.id = 'sfx-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  body.append(fileRow, kindsRow, deck, tabs, pages.cues, pages.sounds, pages.save, status);

  function iconButton(label, id, d, fn) { const b = button('', id, fn); b.classList.add('a3d-sfx-ib'); b.append(icon(d), h('span', null, label)); return b; }
  function icon(d) { const svg = doc.createElementNS(SVG, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); const p = doc.createElementNS(SVG, 'path'); p.setAttribute('d', d); svg.appendChild(p); return svg; }
  function dot(kind) { return h('i', 'a3d-sfx-dot a3d-sfx-dot--' + kind); }
  function setView(v) { S.view = v; store.set(VIEW_KEY, v); layout(); }
  function savePreview() { store.set(PREVIEW_KEY, JSON.stringify({ mute: S.mute, fxOff: S.fxOff })); layout(); }
  function layout() {
    host.dataset.view = S.view;
    for (const v of views) viewBtns[v].setAttribute('aria-pressed', String(v === S.view));
    muteBtn.setAttribute('aria-pressed', String(!S.mute)); fxBtn.setAttribute('aria-pressed', String(!S.fxOff));
    muteBtn.lastChild.textContent = S.mute ? 'Sound off' : 'Sound'; fxBtn.lastChild.textContent = S.fxOff ? 'Effects off' : 'Effects';
    for (const [id, t] of Object.entries(tabBtns)) { const on = id === S.tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; pages[id].hidden = !on; }
  }
  function button(text, id, fn) { const b = h('button', 'a3d-btn', text); b.type = 'button'; b.id = id; b.addEventListener('click', fn); return b; }
  function say(text, bad) { status.textContent = text; status.classList.toggle('bad', !!bad); }
  const key = () => 'a3d:cues:' + (S.file && S.file.id);
  function changed() { S.dirty = true; draw(); }

  async function open() {
    stopPlayer();
    const url = stage.url, model = stage.model;
    S.url = url;
    if (!model || !url) { body.hidden = true; note.hidden = false; summary.textContent = ''; note.textContent = model ? 'This piece is not a GLB model: sound and effects go on GLB models.' : 'Open a character to give its moves sound and effects.'; host.dataset.state = 'none'; return; }
    const id = (cuePathFor(url).split('/').pop() || 'model').replace(/\.cues\.json$/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const kept = store.get('a3d:cues:' + id);
    let file = null, from = '';
    if (kept) { try { const f = JSON.parse(kept); if (!faults(f).length) { file = f; from = 'kept in this browser'; } } catch { /* a broken copy is left */ } }
    if (!file) { file = await loadCues(url, null); if (file) from = 'its cue file'; }
    if (S.url !== url) return;   // another piece opened meanwhile
    if (!file) { file = { format: FORMAT, id, attack: 'lunge', power: 'roar' }; from = 'new: no cue file yet, so the plain lunge and a roar'; }
    S.file = file; S.dirty = false; S.sel = -1; S.clip = 'attack';
    fileLine.textContent = stage.name + ': ' + cuePathFor(new URL(url).pathname) + ' (' + from + ')';
    host.dataset.state = from.startsWith('new') ? 'new' : from === 'its cue file' ? 'file' : 'kept';
    badge.textContent = { new: 'New', file: 'Its cue file', kept: 'Kept here' }[host.dataset.state]; badge.dataset.state = host.dataset.state;
    note.hidden = true; body.hidden = false;
    if (!S.lamp) { S.lamp = new stage.THREE.PointLight(0xffffff, 0); S.lamp.name = 'fx-lamp'; }
    if (!S.lamp.parent) stage.scene.add(S.lamp);
    S.popts = { scene: stage.scene, object3d: model, height: heightOf(model), file: S.file, volume: () => (S.mute ? 0 : 1), effects: !S.fxOff, lamp: S.lamp };
    S.player = createCuePlayer(stage.THREE, S.popts);
    stage.onFrame = (dt) => tick(dt);
    draw();
  }
  function heightOf(model) { const T = stage.THREE; const b = new T.Box3().setFromObject(model); return Math.max(0.05, b.max.y - Math.min(0, b.min.y)); }
  function stopPlayer() { S.head = -1; head.hidden = true; if (S.player) { S.player.dispose(); S.player = null; S.popts = null; } stage.onFrame = null; stage.hold(false); }

  function clipsOf() {
    const names = new Set(['attack', 'power']);
    for (const c of stage.clips()) if (c.name) names.add(c.name);
    for (const c of Object.keys(S.file.clips || {})) names.add(c);
    return [...names];
  }
  function draw() {
    if (!S.file) return;
    S.player && S.player.setFile(S.file);
    attackSel.s.value = S.file.attack || 'lunge'; powerSel.s.value = S.file.power || 'roar'; toneSel.s.value = S.file.tone || '';
    clipSel.s.textContent = '';
    for (const c of clipsOf()) { const o = h('option', null, c + (S.file.clips && S.file.clips[c] ? ' (its own cues)' : c === 'attack' || c === 'power' ? ' (defaults)' : '')); o.value = c; clipSel.s.appendChild(o); }
    clipSel.s.value = S.clip;
    const cues = cuesForClip(S.file, S.clip);
    own.textContent = S.file.clips && S.file.clips[S.clip] ? 'Its own cues' : cues.length ? 'The defaults for ' + (S.clip === 'power' ? S.file.power : S.file.attack) : 'No cues yet';
    summary.textContent = stage.name + ': ' + (S.file.attack || 'lunge') + ', ' + (S.file.power || 'roar') + (S.file.tone ? ', ' + S.file.tone : '') + ' | ' + S.clip + ', ' + cues.length + (cues.length === 1 ? ' cue' : ' cues');
    line.textContent = '';
    const lanes = [], gapAt = line.clientWidth > 0 ? Math.max(LANE_GAP, MARK_PX / line.clientWidth) : LANE_GAP;
    cues.forEach((c, i) => {
      let lane = lanes.findIndex((x) => c.at - x >= gapAt); if (lane < 0) lane = lanes.length; lanes[lane] = c.at;
      const m = h('button', 'a3d-sfx-mark' + (i === S.sel ? ' on' : '')); m.type = 'button';
      if (c.sound) m.appendChild(dot('snd')); if (c.fx) m.appendChild(dot('fx')); m.appendChild(h('span', null, String(i + 1)));
      m.style.left = (c.at * 100).toFixed(1) + '%'; m.style.top = (4 + lane * 34) + 'px';
      m.title = describe(c); m.setAttribute('aria-label', 'Cue ' + (i + 1) + ': ' + describe(c) + '. Arrow keys move it.');
      m.addEventListener('click', (e) => { e.stopPropagation(); if (m.dataset.moved) return; S.sel = S.sel === i ? -1 : i; draw(); });
      m.addEventListener('keydown', (e) => { const k = { ArrowLeft: -0.01, ArrowRight: 0.01 }[e.key]; if (!k) return; e.preventDefault(); moveCue(i, cues[i].at + k * (e.shiftKey ? 5 : 1), true); });
      m.addEventListener('pointerdown', (e) => drag(e, m, i));
      line.appendChild(m);
    });
    line.style.height = (8 + Math.max(1, lanes.length) * 34) + 'px';
    line.appendChild(head);
    list.textContent = '';
    cues.forEach((c, i) => list.appendChild(row(c, i)));
    if (!cues.length) list.appendChild(h('p', 'a3d-sfx-note', 'No cues on this clip: click the line above, or Add a cue.'));
    soundsList.textContent = '';
    for (const [id, snd] of Object.entries(S.file.sounds || {})) {
      const r = h('div', 'a3d-sfx-row');
      r.append(h('span', null, id + (snd.wav ? ' (' + Math.round(snd.wav.length * 0.75 / 1024) + ' KB)' : ' (recipe)')), button('Play', 'sfx-own-play-' + id, () => hear(id)), button('Remove', 'sfx-own-del-' + id, () => { delete S.file.sounds[id]; changed(); }));
      soundsList.appendChild(r);
    }
    if (!soundsList.childNodes.length) soundsList.appendChild(h('p', 'a3d-sfx-note', 'None yet: record one or upload one, then pick it as a cue\'s sound.'));
    const bad = faults(S.file);
    host.dataset.faults = String(bad.length);
    if (bad.length) say('Fix before keeping: ' + bad[0], true); else if (S.dirty) say('Changed. Keep it in this browser or download the cue file.'); else say('');
  }
  function describe(c) { return [c.sound && (SOUNDS[c.sound] ? SOUNDS[c.sound].label : c.sound), c.fx && FX[c.fx] && FX[c.fx].label, c.where].filter(Boolean).join(', ') + ' at ' + Math.round(c.at * 100) + '%'; }
  function editable() {
    S.file.clips = S.file.clips || {};
    if (!S.file.clips[S.clip]) S.file.clips[S.clip] = cuesForClip(S.file, S.clip);
    return S.file.clips[S.clip];
  }
  function row(c, i) {
    const open = i === S.sel;
    const r = h('div', 'a3d-sfx-cue' + (open ? ' on' : ''));
    const set = (k, v) => { const list = editable(); if (v === '' || v == null) delete list[i][k]; else list[i][k] = v; S.sel = i; changed(); };
    const top = h('button', 'a3d-sfx-cuehead'); top.type = 'button'; top.id = 'sfx-cue-' + i; top.setAttribute('aria-expanded', String(open));
    const n = h('span', 'a3d-sfx-n', String(i + 1)); if (c.sound) n.appendChild(dot('snd')); if (c.fx) n.appendChild(dot('fx'));
    top.append(n, h('span', 'a3d-sfx-what', describe(c)));
    top.addEventListener('click', () => { S.sel = open ? -1 : i; draw(); });
    const quick = h('span', 'a3d-sfx-quick');
    quick.append(button('Try', 'sfx-try-' + i, () => tryCue(c)), button('Remove', 'sfx-del-' + i, () => { editable().splice(i, 1); S.sel = -1; changed(); }));
    const headRow = h('div', 'a3d-sfx-cuetop'); headRow.append(top, quick);
    r.appendChild(headRow);
    if (!open) return r;
    const at = h('input'); at.type = 'range'; at.min = '0'; at.max = '1'; at.step = '0.01'; at.value = String(c.at); at.setAttribute('aria-label', 'Cue ' + (i + 1) + ' beat');
    at.addEventListener('change', () => moveCue(i, Number(at.value)));
    const atOut = h('output', null, Math.round(c.at * 100) + '%'); at.addEventListener('input', () => { atOut.textContent = Math.round(at.value * 100) + '%'; });
    const pick = (label, value, options, k) => { const l = h('label', 'a3d-sfx-field'); l.appendChild(h('span', null, label)); const s = h('select'); s.setAttribute('aria-label', 'Cue ' + (i + 1) + ' ' + label); for (const [v, t] of options) { const o = h('option', null, t); o.value = v; s.appendChild(o); } s.value = value || ''; s.addEventListener('change', () => set(k, s.value)); l.appendChild(s); return l; };
    const sounds = [['', 'no sound']].concat(Object.entries(SOUNDS).map(([k, v]) => [k, v.label]), Object.keys(S.file.sounds || {}).map((k) => [k, k + ' (its own)']));
    const fx = [['', 'no effect']].concat(Object.entries(FX).map(([k, v]) => [k, v.label]));
    const size = h('label', 'a3d-sfx-field'); size.appendChild(h('span', null, 'Size'));
    const scale = h('input'); scale.type = 'number'; scale.min = '0.2'; scale.max = '4'; scale.step = '0.1'; scale.value = String(c.scale || 1); scale.setAttribute('aria-label', 'Cue ' + (i + 1) + ' size'); scale.addEventListener('change', () => set('scale', Number(scale.value) === 1 ? '' : Number(scale.value)));
    size.appendChild(scale);
    const beat = h('label', 'a3d-sfx-field a3d-sfx-beat'); beat.append(h('span', null, 'Beat'), at, atOut);
    const grid = h('div', 'a3d-sfx-grid');
    grid.append(beat, pick('Sound', c.sound, sounds, 'sound'), pick('Effect', c.fx, fx, 'fx'), pick('Where', c.where || 'foe', WHERE.map((w) => [w, w]), 'where'), size);
    r.appendChild(grid);
    return r;
  }
  function moveCue(i, at, focus) {
    const l = editable(), c = l[i]; c.at = Math.round(Math.max(0, Math.min(1, at)) * 100) / 100;
    l.sort((a, b) => a.at - b.at); S.sel = l.indexOf(c); changed();
    if (focus) { const m = line.querySelectorAll('.a3d-sfx-mark')[S.sel]; if (m) m.focus(); }
  }
  function drag(e, m, i) {
    if (e.button !== 0) return;
    const box = line.getBoundingClientRect(), x0 = e.clientX; let at = null;
    m.setPointerCapture(e.pointerId); delete m.dataset.moved;
    const move = (ev) => { if (Math.abs(ev.clientX - x0) < 4 && at == null) return; at = Math.max(0, Math.min(1, (ev.clientX - box.left) / box.width)); m.style.left = (at * 100).toFixed(1) + '%'; m.dataset.moved = '1'; };
    const up = () => { m.removeEventListener('pointermove', move); m.removeEventListener('pointerup', up); m.removeEventListener('pointercancel', up); if (at != null) moveCue(i, at); };
    m.addEventListener('pointermove', move); m.addEventListener('pointerup', up); m.addEventListener('pointercancel', up);
  }
  line.addEventListener('click', (e) => {
    if (e.target !== line || !S.file) return;
    const box = line.getBoundingClientRect(); addCue(Math.round(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * 100) / 100);
  });
  function addCue(at = 0.5) { const l = editable(), c = { at, sound: 'thud', fx: 'impact', where: 'foe' }; l.push(c); l.sort((a, b) => a.at - b.at); S.sel = l.indexOf(c); S.tab = 'cues'; layout(); changed(); }
  function reset() { S.file = { format: FORMAT, id: S.file.id, attack: S.file.attack, power: S.file.power, ...(S.file.tone ? { tone: S.file.tone } : {}) }; S.sel = -1; changed(); }

  function clipLength(name) { const c = stage.clips().find((x) => x.name === name); return c ? c.duration : name === 'power' ? 2.2 : 1.6; }
  async function playClip() {
    await unlock();
    const c = stage.clips().find((x) => x.name === S.clip);
    if (c) stage.play(c.id);   // the model plays the clip; its cues follow on the same clock
    S.player.play(S.clip, clipLength(S.clip)); S.live = clipLength(S.clip) + 1.2; S.head = 0; S.len = clipLength(S.clip);
    stage.hold(true);
    host.dataset.played = S.clip;
    say(c ? 'Playing ' + S.clip + ' with its sound and effects.' : 'This model has no clip called ' + S.clip + ': its cues play on their own.');
  }
  async function tryCue(c) {
    await unlock();
    const name = '__try';
    const file = { ...S.file, clips: { ...(S.file.clips || {}), [name]: [{ ...c, at: 0 }] } };
    S.player.setFile(file); S.player.play(name, 1); S.live = 1.6; stage.hold(true);
    setTimeout(() => S.player && S.player.setFile(S.file), 50);
  }
  async function hear(name) { await unlock(); const s = await playSound(name, { file: S.file, volume: 1 }); if (!s) say('No sound: the browser has not let this page play sound yet (tap the page once), or the device is muted.', true); }
  function tick(dt) {
    if (!S.player) return;
    S.player.update(dt);
    if (S.head >= 0) { S.head += dt / Math.max(0.1, S.len); if (S.head > 1) { S.head = -1; head.hidden = true; } else { head.hidden = false; head.style.left = (S.head * 100).toFixed(2) + '%'; } }
    if (S.live > 0) { S.live -= dt; if (S.live <= 0 && !stage.move) stage.hold(false); }
    const m = stage.move;
    if (m && m.id.startsWith('clip:')) {
      const c = stage.clips().find((x) => x.id === m.id);
      if (c) { S.loopT = (S.loopT || 0) + dt; if (S.loopT >= c.duration) { S.loopT -= c.duration; if (c.name === S.clip) { S.player.play(S.clip, c.duration); S.head = 0; S.len = c.duration; } } }
    } else S.loopT = 0;
  }

  async function record() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder !== 'function') { say('This browser cannot record here.', true); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { say('The microphone was not allowed.', true); return; }
    const chunks = []; const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start(); say('Recording for ' + MAX_RECORD_S + ' seconds...'); recBtn.disabled = true;
    setTimeout(() => { try { rec.stop(); } catch { /* already stopped */ } }, MAX_RECORD_S * 1000);
    await done; stream.getTracks().forEach((t) => t.stop()); recBtn.disabled = false;
    await addAudio(await new Blob(chunks).arrayBuffer(), 'rec');
  }
  async function addUpload(f) {
    if (f.size > MAX_UPLOAD) { say('That file is ' + Math.round(f.size / 1024) + ' KB: a sound here is up to 500 KB.', true); return; }
    await addAudio(await f.arrayBuffer(), 'upload');
  }
  async function addAudio(bytes, prefix) {
    let buf;
    try { const AC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext; const c = new AC(1, WAV_RATE, WAV_RATE); buf = await c.decodeAudioData(bytes.slice(0)); } catch { say('That sound could not be read.', true); return; }
    const n = Math.min(Math.round(buf.duration * WAV_RATE), MAX_RECORD_S * 2 * WAV_RATE);
    const AC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    const off = new AC(1, Math.max(1, n), WAV_RATE); const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
    const out = await off.startRendering();
    const wav = toWav(out.getChannelData(0), WAV_RATE);
    S.file.sounds = S.file.sounds || {};
    let i = 1; while (S.file.sounds[prefix + '-' + i]) i++;
    const id = prefix + '-' + i; S.file.sounds[id] = { wav: toBase64(wav) };
    say('Added ' + id + ': pick it as a cue\'s sound.'); changed();
  }
  function toWav(samples, rate) {
    const b = new ArrayBuffer(44 + samples.length * 2), v = new DataView(b);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
    return new Uint8Array(b);
  }
  function toBase64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }

  const text = () => JSON.stringify(S.file, null, 1) + '\n';
  function ready() { const bad = faults(S.file); if (bad.length) { say('Fix before keeping: ' + bad[0], true); return false; } return true; }
  function keep() { if (!ready()) return; if (store.set(key(), text())) { S.dirty = false; host.dataset.state = 'kept'; say('Kept in this browser. Download the cue file to put it beside the model for every game.'); } else say('This browser would not keep it (private mode, or full).', true); }
  function download() {
    if (!ready()) return;
    const a = h('a'); a.download = S.file.id + '.cues.json'; a.href = URL.createObjectURL(new Blob([text()], { type: 'application/json' }));
    doc.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    say('Downloaded ' + S.file.id + '.cues.json: it goes beside the model\'s GLB (' + cuePathFor(new URL(S.url).pathname) + ').');
  }
  async function copy() { if (!ready()) return; try { await navigator.clipboard.writeText(text()); say('Copied the cue file.'); } catch { say('The browser would not copy; use Download.', true); } }

  doc.addEventListener('a3d:stage', (e) => {
    const what = e.detail && e.detail.what;
    if (what === 'piece') open();
    else if (what === 'release') { stopPlayer(); S.file = null; S.url = null; body.hidden = true; note.hidden = false; host.dataset.state = 'none'; }
    else if (what === 'move' && S.player) {
      const m = stage.move, c = m && stage.clips().find((x) => x.id === m.id);
      if (c) { S.clip = c.name; S.loopT = 0; S.player.play(c.name, c.duration); S.head = 0; S.len = c.duration; draw(); }
    }
  });
  if (globalThis.ResizeObserver) { let w = 0; new ResizeObserver(() => { if (line.clientWidth !== w) { w = line.clientWidth; if (S.file) draw(); } }).observe(line); }
  layout();
  if (stage.model) open();
}
