// Flow: Measure interactive controls and report layout rule violations to the runner.
// Works with: the device matrix and adaptive layout reports.
/**
 * adaptive-scan.js - the Adaptive Framework's in-page measure. Produced by the Harness Kit.
 *
 * One function, `adaptiveScan(options)`, run inside the page under test (Playwright's page.evaluate, or CDP's
 * Runtime.evaluate). It measures what a player sees on this screen, at this size, right now, and returns findings.
 * It never changes the page. The runner (adaptive-run.mjs) calls it once per device and screen; you can also paste it
 * into a browser console and call `adaptiveScan()` by hand.
 *
 * The rules it holds (ADAPTIVE-FRAMEWORK.md, section 4, names each one):
 *   AF-OVERLAP   nothing sits on a button: no control crosses another control, words that are not its own, a picture
 *                or a drawn box, and nothing lies on top of one (more than 1.5 px both ways counts)
 *   AF-TEXT      no word under the floor (13 CSS px by default): on a touch screen (phones, tablets) a word under it is
 * P2; on a computer, which is more flexible, P3. Players make text bigger with the game's own text choice
 *   AF-TARGET    every control at least 44 x 44 CSS px; on a touch screen 48 is the design target (a warning under it)
 * AF-INPUT     every box a player types in or picks from is 16 px or more (an iPhone zooms the page in on a smaller
 * one;
 *                this is the phone's own behaviour, not the reading floor)
 *   AF-OFFSCREEN nothing past the screen's edge, the page never scrolls sideways, and a phone never shows the page
 *                zoomed out to fit
 *   AF-SAFE      controls stay inside the safe area on every edge; words stay out of the camera's band (the top when
 *                upright, the camera's side when held sideways)
 *   AF-JUMP      a page that scrolls under the camera's band keeps scroll-padding-top, so a jump lands below it
 *   AF-CUT       no words cut off by their box, and no word trimmed to "..."
 *   AF-NAME      every control has a name a screen reader can say
 *   AF-VIEWPORT  the viewport line never stops a player's own zoom
 *
 * What a player cannot see does not count: a box is cut by every scroll box and clip around it and by the screen.
 * Only the top layer is measured: with a modal open, the modal. A full-screen curtain (a loading screen) puts what is
 * under it out of play. A passing note (a toast) is not counted.
 */
function adaptiveScan(options) {
  const o = Object.assign({
    floor: 13,            // AF-TEXT: the smallest word, CSS px, at the game's normal text size
    target: 44,           // AF-TARGET: the smallest control, CSS px each way
    touchTarget: 48,      // AF-TARGET: the design target on a touch screen (a warning under it)
    inputFloor: 16,       // AF-INPUT: a typing box's text, CSS px
    slack: 1.5,           // AF-OVERLAP: two boxes must share more than this both ways to overlap
    max: 40,              // findings kept per rule
    touch: false,         // the device has a touch screen
    cameraSide: null,     // 'left' | 'right' when an iPhone is held sideways with the camera on that side
    roots: '',            // where to measure (a selector list); empty is the whole body
    modal: 'dialog[open], [aria-modal="true"]',
    passing: '',          // passing notes the scan ignores (toasts), a selector list
    ignore: '',           // layers the scan ignores entirely (a debug overlay), a selector list
    textExempt: '',       // words allowed under the floor (a selector list), each one a decision you wrote down
    targetExempt: '',     // controls allowed under the target (a selector list), each one a decision you wrote down
    canvas: null,         // optional: { buttons: [{ name, l, t, r, b }], words: [{ name, size, l, t, r, b }] } in page px
  }, options || {});

  const de = document.documentElement;
  const vw = de.clientWidth, vh = innerHeight, screenArea = vw * vh;
  const out = [];
  const count = {};
  const add = (rule, severity, what, el, box) => {
    count[rule] = (count[rule] || 0) + 1;
    if (count[rule] > o.max) return;
    const r = box || (el && el.getBoundingClientRect && el.getBoundingClientRect());
    out.push({ rule, severity, what, key: el ? keyOf(el) : what, box: r ? { x: Math.round(r.left != null ? r.left : r.l), y: Math.round(r.top != null ? r.top : r.t), w: Math.round((r.right != null ? r.right : r.r) - (r.left != null ? r.left : r.l)), h: Math.round((r.bottom != null ? r.bottom : r.b) - (r.top != null ? r.top : r.t)) } : null });
  };

  const css = new Map();
  const cs = (el) => { let c = css.get(el); if (!c) { c = getComputedStyle(el); css.set(el, c); } return c; };
  const short = (s, n) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, n);
  const keyOf = (el) => {
    if (!el || !el.tagName) return String(el);
    let k = el.tagName.toLowerCase();
    if (el.id) k += '#' + el.id;
    else if (el.className && el.className.baseVal == null && String(el.className).trim()) k += '.' + String(el.className).trim().split(/\s+/)[0];
    return k;
  };
  const name = (el) => {
    if (!el || !el.tagName) return String(el);
    const t = short(el.getAttribute('aria-label') || el.textContent || el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('placeholder'), 28);
    return keyOf(el) + (t ? ' "' + t + '"' : '');
  };
  const cut = (a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
  const box = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const some = (b) => b && b.r - b.l > 1 && b.b - b.t > 1;
  const cross = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > o.slack && Math.min(a.b, b.b) - Math.max(a.t, b.t) > o.slack;
  const matches = (el, sel) => !!(sel && el && el.closest && el.closest(sel));

  // the safe area, read from the page itself (what the browser or the emulation reports)
  const insets = (() => {
    const p = document.createElement('div');
    p.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    document.body.appendChild(p);
    const s = getComputedStyle(p);
    const v = { top: parseFloat(s.paddingTop) || 0, right: parseFloat(s.paddingRight) || 0, bottom: parseFloat(s.paddingBottom) || 0, left: parseFloat(s.paddingLeft) || 0 };
    p.remove();
    return v;
  })();
  const upright = vh > vw;

  // where an element's content can show: the screen, cut by every ancestor that clips, stopping at a fixed box
  const clips = new Map();
  const clipOf = (el) => {
    if (!el || el === de || el === document.body) return { l: 0, t: 0, r: vw, b: vh };
    if (clips.has(el)) return clips.get(el);
    const s = cs(el);
    let c = s.position === 'fixed' ? { l: 0, t: 0, r: vw, b: vh } : clipOf(el.parentElement);
    if (s.opacity === '0') c = null;
    else if (c && s.display !== 'contents' && (s.overflowX !== 'visible' || s.overflowY !== 'visible')) c = cut(c, box(el.getBoundingClientRect()));
    clips.set(el, c);
    return c;
  };
  const hidden = (el) => !el.getClientRects().length || cs(el).visibility === 'hidden' || !!el.closest('[hidden], [inert]') || matches(el, o.ignore);
  // the part of an element a player sees (each line of an inline element on its own)
  const seen = (el) => {
    if (hidden(el)) return [];
    const c = clipOf(el.parentElement);
    if (!c || cs(el).opacity === '0') return [];
    const rs = cs(el).display === 'inline' ? [...el.getClientRects()] : [el.getBoundingClientRect()];
    return rs.map((r) => cut(box(r), c)).filter(some);
  };
  // a fixed layer over nearly the whole screen that is not being measured (a loading curtain) puts what is under it
  // out of play
  const curtain = (el) => {
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      if (cs(a).position !== 'fixed') continue;
      const r = a.getBoundingClientRect();
      if (r.width * r.height >= screenArea * 0.9) return a;
    }
    return null;
  };
  const passing = (el) => matches(el, o.passing);

  // the layer being measured: the newest open modal, else the roots, else the body
  const modals = o.modal ? [...document.querySelectorAll(o.modal)].filter((d) => !hidden(d)) : [];
  const rootList = o.roots ? [...document.querySelectorAll(o.roots)] : [document.body];
  const layer = (modals.length ? [modals[modals.length - 1]] : rootList).filter((r) => r && !hidden(r));

  // Interactive elements included in touch target measurements.
  const CONTROL = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="link"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="slider"], [tabindex]:not([tabindex="-1"])';
  const controls = [];
  for (const root of layer) for (const el of root.querySelectorAll(CONTROL)) {
    if (el.closest('[inert]') || passing(el)) continue;
    if (el.parentElement && el.parentElement.closest(CONTROL) && layer.every((r) => r !== el.parentElement.closest(CONTROL) || true)) {
      // a control inside a control (a link wrapping a button) is measured as the outer one
      if (el.parentElement.closest(CONTROL) && root.contains(el.parentElement.closest(CONTROL))) continue;
    }
    const parts = seen(el);
    if (parts.length) controls.push({ el, parts });
  }
  const hits = (parts, rs) => parts.some((p) => rs.some((r) => cross(p, r)));
  const kin = (a, b) => a === b || a.contains(b) || b.contains(a);

  // ---- AF-OVERLAP ------------------------------------------------------------------------------------------------
  // 1. a control across another control
  for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
    const A = controls[i], B = controls[j];
    if (kin(A.el, B.el)) continue;
    if (hits(A.parts, B.parts)) add('AF-OVERLAP', 'P1', name(A.el) + ' over the control ' + name(B.el), A.el);
  }
  // 2. words that are not the control's own
  const words = [];
  for (const root of layer) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.textContent.trim()) continue;
      const el = n.parentElement;
      if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName) || passing(el) || !seen(el).length) continue;
      const c = clipOf(el);
      if (!c) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const rs = [...range.getClientRects()].map((r) => cut(box(r), c)).filter(some);
      if (!rs.length) continue;
      words.push({ n, el, rs });
      for (const C of controls) {
        if (C.el.contains(el)) continue;
        if (hits(C.parts, rs)) add('AF-OVERLAP', 'P1', name(C.el) + ' over the words "' + short(n.textContent, 32) + '"', C.el);
      }
    }
  }
  // 3. a picture or a drawn box that neither holds the control nor sits in it; a box nearly the size of the screen is a
  // backdrop, not a part
  const painted = (s) => {
    const bg = s.backgroundColor;
    const a = bg && bg !== 'transparent' ? (bg.match(/rgba?\(([^)]+)\)/) || [, '0,0,0,0'])[1].split(',').map(Number) : [0, 0, 0, 0];
    if ((a.length === 3 ? 1 : a[3]) > 0.05) return true;
    if (s.backgroundImage && s.backgroundImage !== 'none') return true;
    return ['Top', 'Right', 'Bottom', 'Left'].some((k) => parseFloat(s['border' + k + 'Width']) > 0 && s['border' + k + 'Style'] !== 'none' && !/rgba\([^)]*,\s*0\)$/.test(s['border' + k + 'Color']));
  };
  for (const root of layer) for (const el of root.querySelectorAll('*')) {
    if (el.matches(CONTROL) || el.closest('[inert]') || passing(el)) continue;
    const media = /^(IMG|SVG|VIDEO|CANVAS|PICTURE)$/i.test(el.tagName) && !(el.parentElement && el.parentElement.closest('svg'));
    if (!media && !painted(cs(el))) continue;
    const parts = seen(el);
    if (!parts.length) continue;
    const r = parts[0];
    if ((r.r - r.l) * (r.b - r.t) > screenArea * 0.4) continue;
    for (const C of controls) {
      if (kin(C.el, el)) continue;
      if (hits(C.parts, parts)) add('AF-OVERLAP', 'P1', name(C.el) + (media ? ' over the picture ' : ' over the box ') + name(el), C.el);
    }
  }
  // 4. something lying on top of the control: a press at its middle (and inside each rounded corner) must reach it
  const inset = (el, k) => {
    const v = cs(el)[k], R = el.getBoundingClientRect(), w = R.width, h = R.height;
    const r = Math.min(/%$/.test(v) ? (parseFloat(v) || 0) / 100 * Math.min(w, h) : parseFloat(v) || 0, w / 2, h / 2);
    return Math.max(3, Math.ceil(r * 0.3) + 1);
  };
  for (const C of controls) {
    const p = C.parts[0], a = inset(C.el, 'borderTopLeftRadius'), b = inset(C.el, 'borderBottomRightRadius');
    const fits = (k) => 2 * k <= p.r - p.l && 2 * k <= p.b - p.t;
    const pts = [[(p.l + p.r) / 2, (p.t + p.b) / 2]];
    if (fits(a)) pts.push([p.l + a, p.t + a]);
    if (fits(b)) pts.push([p.r - b, p.b - b]);
    for (const [x, y] of pts) {
      const h = document.elementFromPoint(x, y);
      if (!h || kin(C.el, h) || passing(h) || matches(h, o.ignore)) continue;
      if (curtain(h) && !layer.some((r) => r.contains(h))) continue;
      add('AF-OVERLAP', 'P1', name(C.el) + ' under ' + name(h) + ' (a press there goes to it)', C.el);
      break;
    }
  }
  // 5. fixed words outside the layer (a corner mark, a banner) lying on a control, unless the layer is drawn over them
  const zTop = (el) => { let top = el; for (let a = el; a && a !== document.body; a = a.parentElement) top = a; const z = parseInt(cs(top).zIndex, 10); return { top, z: isNaN(z) ? 0 : z }; };
  const over = (A, T) => A.top !== T.top && (A.z > T.z || (A.z === T.z && !!(T.top.compareDocumentPosition(A.top) & Node.DOCUMENT_POSITION_FOLLOWING)));
  if (layer.some((r) => r !== document.body)) {
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (!n.textContent.trim()) continue;
      const el = n.parentElement;
      if (!el || layer.some((r) => r.contains(el)) || el.closest('script, style, noscript, template, [hidden], [inert]') || passing(el) || curtain(el)) continue;
      let fixed = false;
      for (let a = el; a && !fixed; a = a.parentElement) fixed = cs(a).position === 'fixed';
      if (!fixed || !seen(el).length) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const rs = [...range.getClientRects()].map(box).filter(some);
      const T = zTop(el);
      for (const C of controls) if (hits(C.parts, rs) && !over(zTop(C.el), T)) add('AF-OVERLAP', 'P1', name(C.el) + ' under the words "' + short(n.textContent, 24) + '"', C.el);
    }
  }

  // ---- AF-TEXT and AF-CUT ----------------------------------------------------------------------------------------
  let smallest = Infinity, wordCount = 0;
  // under the floor: P2 on a touch screen (phones, tablets), P3 on a computer (more room, read closer: more flexible)
  const small = (what, el, box) => (o.touch ? add('AF-TEXT', 'P2', what, el, box) : add('AF-TEXT', 'P3', what, el, box));
  const cutSeen = new Set();
  for (const W of words) {
    const fs = parseFloat(cs(W.el).fontSize);
    wordCount++;
    if (matches(W.el, o.textExempt)) continue;
    if (fs < smallest) smallest = fs;
    if (fs < o.floor - 0.25) small('"' + short(W.n.textContent, 32) + '" is ' + Math.round(fs * 10) / 10 + ' px (floor ' + o.floor + ')', W.el);
    // words trimmed to "..." or cut off by a box that clips them
    const t = W.n.textContent.trim();
    if (/(\.\.\.|…)$/.test(t) && !cutSeen.has(W.el)) { cutSeen.add(W.el); add('AF-CUT', 'P2', '"' + short(t, 32) + '" ends in "..." (a name takes the lines it needs)', W.el); }
    for (let a = W.el; a && a !== document.body && !cutSeen.has(a); a = a.parentElement) {
      const s = cs(a);
      if (s.overflowX === 'visible' && s.overflowY === 'visible' && s.textOverflow !== 'ellipsis') continue;
      if (s.overflowX === 'auto' || s.overflowX === 'scroll' || s.overflowY === 'auto' || s.overflowY === 'scroll') break;   // a scroll box: reachable
      if (a.scrollWidth > a.clientWidth + 1 || (s.textOverflow === 'ellipsis' && a.scrollWidth > a.clientWidth)) {
        cutSeen.add(a); add('AF-CUT', 'P2', name(a) + ' cuts its words off (' + a.scrollWidth + ' px of words in ' + a.clientWidth + ')', a);
      }
      break;
    }
  }

  // ---- AF-TARGET, AF-NAME and AF-INPUT ---------------------------------------------------------------------------
  for (const C of controls) {
    const el = C.el, r = el.getBoundingClientRect();
    if (!matches(el, o.targetExempt) && !(el.tagName === 'A' && cs(el).display === 'inline' && el.closest('p, li, td'))) {
      // a link inside a sentence is part of the reading, not a control a thumb aims at (the 44 px rule is for controls)
      if (r.width < o.target - 0.5 || r.height < o.target - 0.5) add('AF-TARGET', 'P1', name(el) + ' is ' + Math.round(r.width) + ' x ' + Math.round(r.height) + ' (at least ' + o.target + ' x ' + o.target + ')', el);
      else if (o.touch && (r.width < o.touchTarget - 0.5 || r.height < o.touchTarget - 0.5)) add('AF-TARGET', 'P3', name(el) + ' is ' + Math.round(r.width) + ' x ' + Math.round(r.height) + ' on a touch screen (' + o.touchTarget + ' is the target)', el);
    }
    const label = (el.getAttribute('aria-label') || '').trim() || (el.getAttribute('aria-labelledby') ? 'x' : '') || (el.textContent || '').trim() || (el.getAttribute('title') || '').trim()
      || (el.querySelector && [...el.querySelectorAll('img[alt], svg title')].map((x) => x.getAttribute('alt') || x.textContent).join('').trim())
      || (el.labels && el.labels.length ? 'x' : '') || (el.getAttribute('placeholder') || '').trim() || (el.type === 'submit' || el.type === 'button' ? el.value : '');
    if (!label) add('AF-NAME', 'P2', keyOf(el) + ' has no name a screen reader can say (give it aria-label and title)', el);
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(checkbox|radio|range|color|button|submit|reset|image|file)$/i.test(el.type || '')) {
      const fs = parseFloat(cs(el).fontSize);
      if (fs < o.inputFloor - 0.25) add('AF-INPUT', 'P1', name(el) + ' types at ' + fs + ' px: an iPhone zooms the whole page in when it is tapped (' + o.inputFloor + ' px or more)', el);
    }
  }

  // ---- AF-OFFSCREEN ----------------------------------------------------------------------------------------------
  const sw = Math.max(de.scrollWidth, document.body ? document.body.scrollWidth : 0);
  if (sw > vw + 1) {
    const wide = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (wide.length >= 3 || hidden(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 && r.width > 0 && !(el.parentElement && el.parentElement.getBoundingClientRect().right > vw + 1)) wide.push(name(el) + ' to ' + Math.round(r.right));
    }
    add('AF-OFFSCREEN', 'P2', 'the page scrolls sideways: ' + sw + ' px wide on a ' + vw + ' px screen' + (wide.length ? ' (' + wide.join('; ') + ')' : ''), null, { l: 0, t: 0, r: sw, b: 0 });
  }
  if (o.touch && window.visualViewport && Math.abs(visualViewport.scale - 1) > 0.01) add('AF-OFFSCREEN', 'P2', 'the phone shows the page zoomed to ' + visualViewport.scale.toFixed(2) + ': it is wider than the screen', null);
  if (o.touch && screen.width && Math.max(de.scrollWidth, innerWidth) > screen.width + 1) add('AF-OFFSCREEN', 'P2', 'the page is ' + Math.max(de.scrollWidth, innerWidth) + ' px wide on a ' + screen.width + ' px screen (measure against the screen, not the window)', null);
  for (const C of controls) {
    const r = C.el.getBoundingClientRect();
    const c = clipOf(C.el.parentElement) || { l: 0, t: 0, r: vw, b: vh };
    // past the screen's edge, and not inside a box that scrolls it into reach
    const scrollsX = c.l > 0.5 || c.r < vw - 0.5;
    if (!scrollsX && (r.left < -0.5 || r.right > vw + 0.5)) add('AF-OFFSCREEN', 'P1', name(C.el) + ' runs past the screen\'s edge (' + Math.round(r.left) + '..' + Math.round(r.right) + ' of ' + vw + ')', C.el);
  }

  // ---- AF-SAFE ---------------------------------------------------------------------------------------------------
  // controls: inside the safe area on every edge. Words: below the top band when upright, off the camera's side when
  // held sideways. The far side of a sideways iPhone may be used, 18 px or more from its rounded edge.
  const safeRect = { l: insets.left, t: insets.top, r: vw - insets.right, b: vh - insets.bottom };
  if (o.cameraSide === 'left') safeRect.r = vw;    // the far side handed back: checked below by its corner rule
  if (o.cameraSide === 'right') safeRect.l = 0;
  const scrolledAway = (el) => { for (let a = el; a && a !== de; a = a.parentElement) { const p = cs(a).position; if (p === 'fixed' || p === 'sticky') return false; } return (document.scrollingElement || de).scrollTop > 0; };
  const anyInset = insets.top + insets.right + insets.bottom + insets.left > 0;
  if (anyInset) {
    for (const C of controls) {
      const p = C.parts[0];
      if (scrolledAway(C.el)) continue;
      const out = [];
      if (p.t < safeRect.t - 0.5) out.push('top ' + Math.round(p.t) + ' < ' + safeRect.t);
      if (p.l < safeRect.l - 0.5) out.push('left ' + Math.round(p.l) + ' < ' + safeRect.l);
      if (p.r > safeRect.r + 0.5) out.push('right ' + Math.round(p.r) + ' > ' + Math.round(safeRect.r));
      if (p.b > safeRect.b + 0.5) out.push('bottom ' + Math.round(p.b) + ' > ' + Math.round(safeRect.b));
      if (out.length) add('AF-SAFE', 'P1', name(C.el) + ' is outside the safe area (' + out.join(', ') + ')', C.el);
      else if (o.cameraSide) {
        const far = o.cameraSide === 'left' ? vw - p.r : p.l;
        if (far < 18) add('AF-SAFE', 'P3', name(C.el) + ' is ' + Math.round(far) + ' px from the rounded edge away from the camera (18 or more)', C.el);
      }
    }
    for (const W of words) {
      if (scrolledAway(W.el)) continue;
      for (const r of W.rs) {
        let why = '';
        if (upright && insets.top > 0 && r.t < insets.top - 0.5) why = 'under the camera\'s band (top ' + insets.top + ' px)';
        else if (o.cameraSide === 'left' && r.l < insets.left - 0.5) why = 'on the camera\'s side (left ' + insets.left + ' px)';
        else if (o.cameraSide === 'right' && r.r > vw - insets.right + 0.5) why = 'on the camera\'s side (right ' + insets.right + ' px)';
        if (why) { add('AF-SAFE', 'P2', '"' + short(W.n.textContent, 28) + '" sits ' + why, W.el); break; }
      }
    }
    // AF-JUMP: a page or box that scrolls under the band keeps room for a jump
    if (upright && insets.top > 0) {
      const boxes = [document.scrollingElement || de, ...[...document.querySelectorAll('*')].filter((el) => {
        const s = cs(el); return (s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1 && el.getBoundingClientRect().top < insets.top && !hidden(el);
      })];
      for (const el of boxes) {
        if (el.scrollHeight <= el.clientHeight + 1) continue;
        const pad = parseFloat(cs(el).scrollPaddingTop) || 0;
        if (pad < insets.top - 0.5) add('AF-JUMP', 'P3', (el === document.scrollingElement || el === de ? 'the page' : name(el)) + ' scrolls under the camera\'s band with scroll-padding-top ' + pad + ' px (a jump lands under the camera; use env(safe-area-inset-top))', el === de ? null : el);
      }
    }
  }

  // ---- AF-VIEWPORT -----------------------------------------------------------------------------------------------
  const vp = document.querySelector('meta[name="viewport"]');
  const vpc = vp ? vp.getAttribute('content') || '' : '';
  if (!vp) add('AF-VIEWPORT', 'P2', 'no viewport line: a phone draws the page at desktop width', null);
  else if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/i.test(vpc)) add('AF-VIEWPORT', 'P2', 'the viewport line stops the player\'s own zoom (' + vpc + ')', null);

  // ---- the canvas (optional): the game hands its drawn buttons and words in page px -----------------------------
  if (o.canvas) {
    const cb = (o.canvas.buttons || []).map((b) => ({ name: b.name, b }));
    const cw = (o.canvas.words || []).map((w) => ({ name: w.name, size: w.size, b: w }));
    for (let i = 0; i < cb.length; i++) for (let j = i + 1; j < cb.length; j++) {
      if (cross(cb[i].b, cb[j].b)) add('AF-OVERLAP', 'P1', 'canvas ' + cb[i].name + ' over the canvas control ' + cb[j].name, null, cb[i].b);
    }
    const inside = (a, b) => a.l >= b.l - 2 && a.r <= b.r + 2 && a.t >= b.t - 2 && a.b <= b.b + 2;
    for (const W of cw) {
      if (W.size && W.size < o.floor - 0.25) small('canvas "' + short(W.name, 28) + '" is drawn at ' + Math.round(W.size * 10) / 10 + ' px on screen (floor ' + o.floor + ')', null, W.b);
      for (const B of cb) if (cross(W.b, B.b) && !inside(W.b, B.b)) add('AF-OVERLAP', 'P1', 'canvas ' + B.name + ' over the canvas words "' + short(W.name, 28) + '"', null, B.b);
    }
    for (const B of cb) {
      const w = B.b.r - B.b.l, h = B.b.b - B.b.t;
      if (w < o.target - 0.5 || h < o.target - 0.5) add('AF-TARGET', 'P1', 'canvas ' + B.name + ' is ' + Math.round(w) + ' x ' + Math.round(h) + ' on screen (at least ' + o.target + ')', null, B.b);
      for (const C of controls) if (hits(C.parts, [B.b])) add('AF-OVERLAP', 'P1', 'the page\'s ' + name(C.el) + ' over the canvas control ' + B.name, C.el);
      if (anyInset && (B.b.t < safeRect.t - 0.5 || B.b.l < safeRect.l - 0.5 || B.b.r > safeRect.r + 0.5 || B.b.b > safeRect.b + 0.5)) add('AF-SAFE', 'P1', 'canvas ' + B.name + ' is outside the safe area', null, B.b);
    }
  }

  return {
    findings: out,
    counts: count,
    measured: { vw, vh, insets, upright, controls: controls.length, words: wordCount, smallest: smallest === Infinity ? null : Math.round(smallest * 10) / 10,
      scale: window.visualViewport ? Math.round(visualViewport.scale * 100) / 100 : 1, scrollWidth: sw, screenWidth: screen.width, modal: modals.length > 0 },
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { adaptiveScan };
