// harness/amazing3d/studio/picture.js - the kit's own From a picture workspace (Harness Kit 2.0.0). Not generated: the
// kit's studio has no jobs server, so this page checks your image set in the browser, cuts each sheet that passes into
// its views (one PNG a view, the key background made see-through), and gives you the self-run command that fits your
// model to them. Nothing is uploaded, nothing is stored, and no picture is ever made from words: your own AI image tool
// makes the sheets from a picture you already have (harness/amazing3d/STUDIO-GUIDE.md, "From a picture"). Needs
// window.A3DViewSet (viewset.js) loaded first.
(function () {
  'use strict';
  const VS = window.A3DViewSet;
  const $ = (id) => document.getElementById(id);
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const MAX_CHECK = 1600;   // pictures are read at most this wide for the check; the check counts figures, not detail
  const idOf = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'my-character';

  async function pixels(file, full) {
    const bmp = await createImageBitmap(file);
    const scale = full ? 1 : Math.min(1, MAX_CHECK / bmp.width);
    const w = Math.max(1, Math.round(bmp.width * scale)), hgt = Math.max(1, Math.round(bmp.height * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = hgt;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, w, hgt);
    if (bmp.close) bmp.close();
    return { rgba: g.getImageData(0, 0, w, hgt).data, w, h: hgt };
  }

  // how strongly a pixel leans toward the key colour (the sheet check's own measure)
  const leanOf = (key) => (key === 'magenta' ? (r, g, b) => Math.min(r, b) - g : (r, g, b) => g - Math.max(r, b));
  /** One canvas a view: each figure's columns, trimmed to its rows, the key made see-through. Pure but for canvases. */
  function cutViews(p, key, s) {
    const lean = leanOf(key);
    const figs = VS.figures(p.rgba, p.w, p.h, key);
    if (figs.length !== s.views.length) return null;
    return figs.map((f, i) => {
      const pad = Math.round(p.w * 0.01), x0 = Math.max(0, f.from - pad), x1 = Math.min(p.w - 1, f.to + pad);
      let y0 = p.h, y1 = -1;
      for (let y = 0; y < p.h; y++) for (let x = x0; x <= x1; x++) { const k = (y * p.w + x) * 4; if (lean(p.rgba[k], p.rgba[k + 1], p.rgba[k + 2]) < 40) { if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      if (y1 < 0) return null;
      y0 = Math.max(0, y0 - pad); y1 = Math.min(p.h - 1, y1 + pad);
      const w = x1 - x0 + 1, hh = y1 - y0 + 1;
      const c = document.createElement('canvas'); c.width = w; c.height = hh;
      const g = c.getContext('2d'); const img = g.createImageData(w, hh);
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
        const k = ((y + y0) * p.w + (x + x0)) * 4, o = (y * w + x) * 4;
        const r = p.rgba[k], gg = p.rgba[k + 1], b = p.rgba[k + 2];
        img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = lean(r, gg, b) >= 40 ? 0 : 255;
      }
      g.putImageData(img, 0, 0);
      return { view: s.views[i], label: s.labels[i], canvas: c };
    });
  }

  function copyButton(label, text, say) {
    const b = h('button', null, label); b.type = 'button';
    b.addEventListener('click', () => {
      const done = () => { say.textContent = 'Copied. Paste it into your own AI image tool with the picture attached.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text()).then(done, () => { say.textContent = 'Select the prompt and copy it by hand.'; });
      else say.textContent = 'Select the prompt and copy it by hand.';
    });
    return b;
  }

  function build(root) {
    if (!VS || !root) return;
    const state = { key: 'green', picked: {} };
    const say = h('p', 'a3d-note'); say.setAttribute('role', 'status');
    const steps = h('ol', 'a3d-set-steps');
    for (const s of VS.STEPS) steps.appendChild(h('li', null, s));
    const name = h('input'); name.type = 'text'; name.maxLength = 60; name.placeholder = 'My character'; name.id = 'kp-name';
    const nameRow = h('label'); nameRow.append(h('span', null, 'Name'), name);
    const keyRow = h('label'); const keySel = h('select'); keySel.id = 'kp-key';
    for (const k of ['green', 'magenta']) { const o = h('option', null, k === 'green' ? 'Green background' : 'Magenta background'); o.value = k; keySel.appendChild(o); }
    keyRow.append(h('span', null, 'Background'), keySel);
    const sheets = h('div', 'a3d-set');
    const cmds = h('pre', 'a3d-prompt'); cmds.id = 'kp-cmds';
    const cmdSay = h('p', 'a3d-note');

    const prompts = [];
    for (const s of VS.SHEETS) {
      const box = h('fieldset', 'a3d-sheet');
      box.appendChild(h('legend', null, s.title + (s.required ? '' : ' (optional)')));
      box.appendChild(h('p', 'a3d-note', 'Attach ' + s.attach + ', then paste this prompt. It shows ' + s.labels.join(', ') + ', left to right.'));
      const pre = h('pre', 'a3d-prompt'); pre.id = 'kp-p-' + s.id; pre.tabIndex = 0; // a scrolling prompt the keyboard can reach (WCAG 2.1.1)
      prompts.push([pre, s.id]);
      box.appendChild(pre);
      box.appendChild(copyButton('Copy prompt', () => VS.prompt(s.id, state.key), say));
      const file = h('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/webp';
      const lab = h('label'); lab.append(h('span', null, 'The picture your AI made'), file);
      const res = h('p', 'a3d-note'); res.setAttribute('aria-live', 'polite');
      const views = h('div', 'a3d-dl'); views.setAttribute('role', 'group'); views.setAttribute('aria-label', 'Views to download');
      file.addEventListener('change', async () => {
        const f = file.files && file.files[0];
        delete state.picked[s.id];
        views.textContent = '';
        if (!f) { res.textContent = ''; show(); return; }
        res.textContent = 'Checking...';
        try {
          const p = await pixels(f);
          const r = VS.checkSheet(s.id, p.rgba, p.w, p.h);
          res.textContent = (r.ok ? 'Looks right: ' : 'Not yet: ') + r.say;
          if (r.ok) {
            const cut = cutViews(await pixels(f, true), r.key, s);
            if (!cut || cut.some((x) => !x)) res.textContent = 'Not yet: the views could not be cut apart cleanly. Ask your AI again with the prompt as it is.';
            else {
              state.picked[s.id] = { key: r.key, views: cut.map((x) => x.view) };
              for (const v of cut) {
                const b = h('button', null, 'Download ' + v.label); b.type = 'button';
                b.addEventListener('click', () => v.canvas.toBlob((blob) => {
                  if (!blob) return;
                  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
                  a.download = idOf(name.value) + '-' + (s.bare ? 'bare-' : '') + v.view + '.png';
                  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                }, 'image/png'));
                views.appendChild(b);
              }
            }
          }
        } catch (err) { res.textContent = 'This picture could not be read: ' + (err && err.message ? err.message : 'unknown'); }
        show();
      });
      box.append(lab, res, views);
      sheets.appendChild(box);
    }

    function show() {
      for (const [pre, id] of prompts) pre.textContent = VS.prompt(id, state.key);
      const id = idOf(name.value);
      const turn = state.picked.turn;
      cmds.textContent = turn
        ? 'npm run harness:selfrun -- --piece ' + id + ' --stage fit --model <path to ' + id + '.glb> --front ' + id + '-front.png --side ' + id + '-side.png --back ' + id + '-back.png'
        : '(check Sheet 1 above; the command appears here)';
      cmdSay.textContent = VS.complete('character', state.picked)
        ? 'The set is complete. Download each view, build the model (harness/char-rig/README.md), then run this in your project to fit it to the views.'
        : 'Sheet 1 and Sheet 2 are needed for a complete set.';
    }
    keySel.addEventListener('change', () => { state.key = keySel.value; show(); });
    name.addEventListener('input', show);

    const form = h('div', 'a3d-pic-form');
    form.append(nameRow, keyRow);
    root.append(steps, form, sheets, h('h3', null, 'Fit your model to the views'), cmds, cmdSay, say);
    show();
  }

  // the Guide button's dialog: the two required prompts, ready to copy (the kit's own; never a paid picture)
  function guide(box) {
    if (!VS || !box) return;
    const say = $('guide-copied');
    for (const id of ['turn', 'quarter']) {
      const s = VS.sheet(id);
      box.appendChild(h('h4', null, s.title));
      box.appendChild(h('p', null, 'Attach ' + s.attach + '.'));
      const pre = h('pre', 'a3d-prompt', VS.prompt(id, 'green'));
      box.appendChild(pre);
      box.appendChild(copyButton('Copy', () => VS.prompt(id, 'green'), say || h('p')));
    }
  }

  const start = () => { build($('kp-root')); guide($('guide-body')); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
