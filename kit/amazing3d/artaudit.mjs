// harness/amazing3d/artaudit.mjs - GENERATED from the Character Rig Kit's art audit (its pure check). Never edit by hand:
// a new kit release brings a new copy (harness/amazing3d/README.md, "Where the rules come from").
export const AUDIT_VIEWS = ['front', 'side', 'back'];
export const AUDIT_PARTS = ['silhouette', 'proportions', 'head shape', 'face', 'face profile', 'expression and look', 'eyes', 'mouth', 'ears', 'back of head',
  'hair or fur, feathers, scales', 'colour match', 'surface paint and markings', 'texture', 'arms', 'hands', 'legs and feet', 'tail', 'clothing', 'accessories and props', 'extra parts'];
export const EXTRA_COUNTS = ['hands', 'feet', 'fingers', 'toes'];
export const SIDE_STRICT = ['head shape', 'face', 'face profile', 'ears', 'arms', 'expression and look'];
export const ARM_AT = ['shoulder', 'upper arm', 'elbow', 'forearm', 'wrist'];
export const ARM_TOL = 0.05;
export const ARM_LEN_TOL = 0.05;
export const ARM_SEGS = ['upper arm', 'forearm'];
export const HAND_POS_TOL = 0.03;
export const HINGE_MAX = 10;
export const HAND_AT = ['palm width', 'hand length', 'finger length', 'thumb length'];
export const HAND_SIDE_AT = ['palm thickness', 'finger thickness'];
export const HAND_TOL = 0.05;
export const FOOT_AT = ['foot width', 'toe length'];
export const FOOT_SIDE_AT = ['foot length', 'foot height'];
export const FOOT_TOL = 0.05;
export const OUTLINE_MIN = 0.85;
export const ITEM_PARTS = ['clothing', 'accessories and props'];
export const ITEM_TOL = 0.05;
export function signedOff(r) {
  const s = r && r.approved;
  return !!(s && String(s.by || '').trim() && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(s.at || '')) && String(s.why || '').trim().length >= 20);
}
export const AUDIT_VERDICTS = ['match', 'fixed', 'mismatch', 'n/a'];

/** Check an audit object. opt.sha: the model file's sha256; opt.exists(path): whether a picture is there (left out, not checked). */
export function auditCheck(a, opt = {}) {
  const fails = [], open = [];
  if (!a || typeof a !== 'object') return { ok: false, fails: ['S150 no art audit: every character is audited against its art, view by view and part by part, before delivery (S247)'], open };
  const views = Object.keys(a.art || {});
  for (const v of AUDIT_VIEWS) if (!views.includes(v)) fails.push('S150 the audit has no ' + v + ' view of the art: every view the art has is audited, front, side and back at least');
  if (opt.exists) for (const v of views) if (!opt.exists(a.art[v])) fails.push('S150 the ' + v + ' art "' + a.art[v] + '" is not there');
  if (opt.sha && a.sha256 !== opt.sha) fails.push('S150 the audit is of another build (its sha256 is not the model\'s): audit the build being delivered');
  const rows = Array.isArray(a.rows) ? a.rows : [], key = (v, p) => v + ' / ' + p, have = new Map();
  for (const r of rows) have.set(key(r.view, r.part), r);
  const missing = [];
  for (const v of views) for (const p of AUDIT_PARTS) {
    const r = have.get(key(v, p)); if (!r) { missing.push(key(v, p)); continue; }
    if (!AUDIT_VERDICTS.includes(r.verdict)) { fails.push('S150 ' + key(v, p) + ': verdict "' + r.verdict + '" is not one of ' + AUDIT_VERDICTS.join(', ')); continue; }
    const so = signedOff(r);   // L693: the owner's signed exception for this row
    if (r.verdict === 'mismatch' && !so) { open.push(key(v, p) + (r.model ? ': ' + r.model : '') + (r.art ? ' (art: ' + r.art + ')' : '')); continue; }
    const strict = v === 'side' && SIDE_STRICT.includes(p);
    if (r.verdict === 'n/a') { if (!r.why) fails.push('S150 ' + key(v, p) + ' is n/a with no reason');
      else if (p === 'extra parts') fails.push('S1131 ' + key(v, p) + ' is n/a: every view is looked over for parts the art does not have');
      else if (strict && !((p === 'ears' || p === 'arms') && /^the art has no/i.test(r.why))) fails.push('S150 ' + key(v, p) + ' is n/a: the side view of the ' + p + ' is always audited (an owner rule)');
      continue; }
    if (strict && !r.overlay) fails.push('S150 ' + key(v, p) + ': no outline overlay on the art\'s own side view (`overlay`)');
    else if (strict && opt.exists && !opt.exists(r.overlay)) fails.push('S150 ' + key(v, p) + ': its overlay "' + r.overlay + '" is not there');
    if (p === 'arms' && (v === 'front' || v === 'side') && !/^(bug|insect|robot)$/i.test(a.kind || '')) {
      const W = Array.isArray(r.widths) ? r.widths : [], miss = ARM_AT.filter((at) => !W.some((w) => w.at === at && w.art > 0 && w.model > 0));
      if (miss.length) fails.push('S1113 ' + key(v, p) + ': no art and model arm ' + (v === 'side' ? 'thickness' : 'width') + ' at ' + miss.join(', ') + ' (`widths`: [{at, art, model}] in metres)');
      for (const w of W) if (w.art > 0 && w.model > 0 && Math.abs(w.model / w.art - 1) > ARM_TOL + 1e-9 && !so) fails.push('S1113 ' + key(v, p) + ' at the ' + w.at + ': the model is ' + Math.round(100 * w.model / w.art) + '% of the art (within ' + Math.round(100 * ARM_TOL) + '%), ' + (w.model < w.art ? 'too skinny' : 'too thick'));
      if (v === 'front') { const L = r.length || {}; if (!(L.art > 0 && L.model > 0)) fails.push('S1113 ' + key(v, p) + ': no art and model arm length, shoulder to wrist (`length`: {art, model} in metres)');
        else if (Math.abs(L.model / L.art - 1) > ARM_LEN_TOL + 1e-9 && !so) fails.push('S1113 ' + key(v, p) + ': the arm is ' + Math.round(100 * L.model / L.art) + '% of the art\'s length (within ' + Math.round(100 * ARM_LEN_TOL) + '%), ' + (L.model > L.art ? 'too long' : 'too short')); }
      if (r.smooth !== true) fails.push('S1113 ' + key(v, p) + ': the shoulder, elbow and wrist joins are not marked smooth (`smooth: true`, no step where the pieces meet)');
      for (const sg of ARM_SEGS) { const X = W.filter((w) => w.at === sg && w.by === 'across');
        if (!X.length) fails.push('S1134 ' + key(v, p) + ': the ' + sg + ' width is not measured across the arm by the tool (tools/artmeasure.py `joints`, widths `by: "across"`)');
        for (const w of X) if (!(w.art > 0 && w.model > 0)) fails.push('S1134 ' + key(v, p) + ': the ' + sg + ' across reads nothing (' + JSON.stringify(w) + '): its joints miss the arm'); }
      if (v === 'front') { const S = Array.isArray(r.segs) ? r.segs : [];
        for (const sg of ARM_SEGS) if (!S.some((x) => x.seg === sg && x.art > 0 && x.model > 0)) fails.push('S1134 ' + key(v, p) + ': no art and model ' + sg + ' length (`segs`, from the joints)');
        for (const x of S) if (x.art > 0 && x.model > 0 && Math.abs(x.model / x.art - 1) > ARM_LEN_TOL + 1e-9 && !so) fails.push('S1134 ' + key(v, p) + ': the ' + (x.side ? x.side + ' ' : '') + x.seg + ' is ' + Math.round(100 * x.model / x.art) + '% of the art\'s length (within ' + Math.round(100 * ARM_LEN_TOL) + '%), ' + (x.model > x.art ? 'too long' : 'too short'));
        const H = Array.isArray(r.hands_at) ? r.hands_at : [];
        if (!H.length) fails.push('S1134 ' + key(v, p) + ': no hand position against the art (`hands_at`, from the joints)');
        for (const h of H) { const d = [0, 1].map((k) => Math.abs((h.model || [])[k] - (h.art || [])[k])); if (d.some((x) => !(x <= HAND_POS_TOL + 1e-9)) && !so) fails.push('S1134 ' + key(v, p) + ': the ' + (h.side ? h.side + ' ' : '') + 'hand stands ' + d.map((x) => Math.round(100 * x)).join(', ') + '% of the height off the art\'s (across, up; within ' + Math.round(100 * HAND_POS_TOL) + '%)'); }
        const G = r.hinge || {}; if (!(typeof G.deg === 'number')) fails.push('S1134 ' + key(v, p) + ': no elbow hinge reading (`hinge`: {deg, by: "glbhinge"}, tools/glbhinge.py --report over every view and clip)');
        else if (G.deg > HINGE_MAX) fails.push('S1134 ' + key(v, p) + ': an elbow bends ' + G.deg + ' degrees off its hinge (at most ' + HINGE_MAX + '; tools/glbhinge.py fixes it)'); } }
    if (p === 'hands' && (v === 'front' || v === 'side')) {
      const at = v === 'side' ? HAND_SIDE_AT : HAND_AT, D = Array.isArray(r.dims) ? r.dims : [], miss = at.filter((x) => !D.some((d) => d.at === x && ((d.art > 0 && d.model > 0) || (x === 'thumb length' && d.art === 0 && d.model === 0 && String(d.none || '').trim().length >= 10))));
      if (miss.length) fails.push('S1114 ' + key(v, p) + ': no art and model ' + miss.join(', ') + ' (`dims`: [{at, art, model}] in metres)');
      for (const d of D) if (d.art > 0 && d.model > 0 && Math.abs(d.model / d.art - 1) > HAND_TOL + 1e-9 && !so) fails.push('S1114 ' + key(v, p) + ', ' + d.at + ': the model is ' + Math.round(100 * d.model / d.art) + '% of the art (within ' + Math.round(100 * HAND_TOL) + '%), ' + (d.model > d.art ? 'too big (balloon hands)' : 'too small'));
      if (v === 'front') { const F = r.fingers || {}; if (!(F.art > 0 && F.model > 0)) fails.push('S1114 ' + key(v, p) + ': no finger count, art and model (`fingers`: {art, model}, thumb included)');
        else if (F.art !== F.model) fails.push('S1114 ' + key(v, p) + ': the art has ' + F.art + ' fingers, the model ' + F.model); }
      if (r.works !== true) fails.push('S1114 ' + key(v, p) + ': the hand is not marked working (`works: true`: open, fist and grip played on it, props gripped)'); }
    if (p === 'legs and feet' && (v === 'front' || v === 'side')) {
      const at = v === 'side' ? FOOT_SIDE_AT : FOOT_AT, D = Array.isArray(r.dims) ? r.dims : [], miss = at.filter((x) => !D.some((d) => d.at === x && d.art > 0 && d.model > 0));
      if (miss.length) fails.push('S1116 ' + key(v, p) + ': no art and model ' + miss.join(', ') + ' (`dims`: [{at, art, model}] in metres)');
      for (const d of D) if (d.art > 0 && d.model > 0 && Math.abs(d.model / d.art - 1) > FOOT_TOL + 1e-9 && !so) fails.push('S1116 ' + key(v, p) + ', ' + d.at + ': the model is ' + Math.round(100 * d.model / d.art) + '% of the art (within ' + Math.round(100 * FOOT_TOL) + '%), ' + (d.model > d.art ? 'too big' : 'too small'));
      if (r.shod !== true) {
        if (v === 'front') { const T = r.toes || {}; if (!(T.art > 0 && T.model > 0)) fails.push('S1116 ' + key(v, p) + ': no toe count, art and model (`toes`: {art, model}; `shod: true` when the art draws boots)');
          else if (T.art !== T.model) fails.push('S1116 ' + key(v, p) + ': the art has ' + T.art + ' toes, the model ' + T.model); }
        if (r.split !== true) fails.push('S1116 ' + key(v, p) + ': the toes are not marked split (`split: true`: each toe shaped, split lines in the fur, never a blob foot)'); } }
    if (ITEM_PARTS.includes(p) && v === 'front') {
      const I = Array.isArray(r.items) ? r.items : [];
      if (!I.length) fails.push('S1115 ' + key(v, p) + ': no add-ons listed (`items`: [{name, art, model, fits, clean, material}]; n/a only when the art has none)');
      for (const it of I) { const n = key(v, p) + ', ' + (it.name || 'an unnamed item');
        if (!(it.art > 0 && it.model > 0)) fails.push('S1115 ' + n + ': no art and model size in metres');
        else if (Math.abs(it.model / it.art - 1) > ITEM_TOL + 1e-9 && !so) fails.push('S1115 ' + n + ': the model is ' + Math.round(100 * it.model / it.art) + '% of the art (within ' + Math.round(100 * ITEM_TOL) + '%), ' + (it.model < it.art ? 'too small' : 'too big'));
        if (it.fits !== true) fails.push('S1115 ' + n + ': not marked fitting (`fits: true`: where the art puts it, on the body, no float or gap)');
        if (it.clean !== true) fails.push('S1115 ' + n + ': not marked clean (`clean: true`: no clip in any frame, S517)');
        if (!String(it.material || '').trim()) fails.push('S1115 ' + n + ': no `material` (what it reads as: leather, brass, cotton...)'); } }
    if (p === 'extra parts') {
      if (!Array.isArray(r.extras)) fails.push('S1131 ' + key(v, p) + ': no `extras` list (what the model shows that the art does not; [] when nothing)');
      else if (r.extras.length) fails.push('S1131 ' + key(v, p) + ': the model has what the art does not, an immediate fail until removed: ' + r.extras.join('; '));
      if (v === 'front') { const C = r.counts || {};
        for (const k of EXTRA_COUNTS) { const c = C[k] || {};
          if (!(Number.isInteger(c.art) && Number.isInteger(c.model))) fails.push('S1131 ' + key(v, p) + ': no ' + k + ' count, art and model (`counts.' + k + '`: {art, model}, 0 when the art has none)');
          else if (c.art !== c.model) fails.push('S1131 ' + key(v, p) + ': the art has ' + c.art + ' ' + k + ', the model ' + c.model); } } }
    if (p === 'silhouette' && AUDIT_VIEWS.includes(v)) {
      if (!(typeof r.overlap === 'number' && r.overlap > 0)) fails.push('S1117 ' + key(v, p) + ': no measured outline overlap (`overlap`, from tools/artmeasure.py --audit)');
      else if (r.overlap < OUTLINE_MIN) {
        const ac = r.art_conflict, fol = ac && rows.find((q) => q.view === ac.follows && q.part === 'silhouette');
        if (ac && ac.decided && ac.why && fol && fol !== r && typeof fol.overlap === 'number' && fol.overlap >= OUTLINE_MIN) {}
        else if (so) {}   // L693: measured, below the line, and signed off by the owner
        else fails.push('S1117 ' + key(v, p) + ': the outlines overlap ' + Math.round(100 * r.overlap) + '% (at least ' + Math.round(100 * OUTLINE_MIN) + '%): reshape to the art (rig/creature.py "conform", L500)' + (ac ? '; an art_conflict needs decided, why and a followed view whose outline passes' : '')); } }
    if (p === 'expression and look' && !r.closeup) fails.push('S150 ' + key(v, p) + ': no face close-up beside the art\'s face (`closeup`)');
    else if (p === 'expression and look' && opt.exists && !opt.exists(r.closeup)) fails.push('S150 ' + key(v, p) + ': its close-up "' + r.closeup + '" is not there');
    if (!r.art || !r.model) fails.push('S150 ' + key(v, p) + ': says ' + r.verdict + ' without what the art shows and what the model shows');
    if (r.verdict === 'fixed' && !/^(S\d{3}|L\d{3}|new:\s*\S.{10,})/.test(String(r.rule || '').trim())) fails.push('S150 ' + key(v, p) + ': fixed with no rule: name the S rule that covers it, or "new: what to look for and how to fix it"');
    if (!r.evidence) fails.push('S150 ' + key(v, p) + ': ' + r.verdict + ' with no side-by-side picture');
    else if (opt.exists && !opt.exists(r.evidence)) fails.push('S150 ' + key(v, p) + ': its side-by-side "' + r.evidence + '" is not there');
  }
  const B = a.below;
  if (!B || !B.evidence) fails.push('S1131 no look from below (`below`: {evidence, extras: []}): a leftover between the legs hides from every side view');
  else { if (opt.exists && !opt.exists(B.evidence)) fails.push('S1131 the view from below "' + B.evidence + '" is not there');
    if (!Array.isArray(B.extras)) fails.push('S1131 below: no `extras` list ([] when nothing)');
    else if (B.extras.length) fails.push('S1131 below: the model has what the art does not, an immediate fail until removed: ' + B.extras.join('; ')); }
  if (missing.length) fails.push('S150 ' + missing.length + ' parts not audited: ' + missing.slice(0, 12).join('; ') + (missing.length > 12 ? ' ...' : ''));
  if (open.length) fails.push('S150 ' + open.length + ' mismatches with the art still open, an immediate fail until fixed: ' + open.slice(0, 8).join('; ') + (open.length > 8 ? ' ...' : ''));
  return { ok: !fails.length, fails, open, rows: rows.length };
}
