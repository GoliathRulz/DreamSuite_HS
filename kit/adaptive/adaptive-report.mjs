// Flow: Group measured layout failures by device and render the comparison charts.
// Works with: the device matrix and adaptive layout reports.
/**
 * adaptive-report.mjs - the Adaptive Framework's report: report.html, report.pdf and lesson-drafts.md, from
 * results.json, the reviewer's notes.json and the runs before it (history/). Produced by the Harness Kit.
 *
 * notes.json (written by the reviewer, Claude or a person, after looking at every screenshot):
 *   { "summary": "one paragraph",
 * "look":  [{ "device": "iphone-14-up", "screen": "menu", "severity": "P2", "what": "...", "fix": "...",
 * "missedByScan": true, "rule": "AF-SAFE" }],
 * "ideas": [{ "title": "...", "why": "...", "area": "layout|readability|input|accessibility|performance|process",
 * "effort": "S|M|L" }],
 *     "testFixes": [{ "title": "...", "why": "..." }],
 *     "actual": { "hours": 6.5, "with": "person|ai" } }   (optional: what the fixes from the last report really took)
 */
import './browser-guard.mjs';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Rule descriptions for explaining layout failures.
export const RULES = {
  'AF-OVERLAP': { title: 'Nothing sits on a button', fix: 'Give each part its own space: lay the screen out as grid or flex areas, never a fixed position over space another part may grow into. A fixed corner of buttons reserves its measured size beside it; a sticky bar never sits over a list that scrolls under it.' },
  'AF-TEXT': { title: 'No word under the floor', fix: 'Make 13 px the smallest step of the type scale on phones and tablets (a computer is more flexible), with reading text and numbers that matter a step or two above it. 13 px is the least, never the aim: headings and titles keep their sizes. Give players a bigger-text choice that every screen holds at its largest. Out of room, wrap, scroll or move a section; never shrink words. Words drawn on a scaled canvas shrink with it, so reading text becomes page text over the canvas.' },
  'AF-TARGET': { title: 'Every control 44 px each way', fix: 'Grow controls with min-height and min-width (44 px, 48 on a touch screen), never a fixed height, and keep it in every small-screen block. An item in a scrolling row takes flex: none. A tap area on a picture gets a ::before of max(100%, 44px).' },
  'AF-INPUT': { title: 'Typing boxes 16 px or more', fix: 'One base rule: input, textarea and select at font-size 16px (as font-size, not lost under a font shorthand). This is above the 13 px reading floor on purpose: an iPhone zooms the whole page in on a smaller typing box. Never stop the zoom in the viewport line instead.' },
  'AF-OFFSCREEN': { title: 'Nothing past the edge', fix: 'Give grid and flex cells min-width: 0; turn list tables into cards on a phone; measure the page against the screen width at 320, 390 and 412 px, not only the window.' },
  'AF-SAFE': { title: 'Clear of the camera and the home bar', fix: 'Pad every edge-facing bar, sheet and panel by max(its own, env(safe-area-inset-<edge>)) with viewport-fit=cover. Only backgrounds go behind the camera. Held sideways, step in from the camera\'s side; on the far side keep buttons 18 px off the rounded edge.' },
  'AF-JUMP': { title: 'Jumps land below the camera', fix: 'scroll-padding-top: env(safe-area-inset-top) on the page and on every box that scrolls under the band.' },
  'AF-CUT': { title: 'No words cut off', fix: 'A name takes the lines it needs. Measure every box with the longest text it can show, signed in and as a guest.' },
  'AF-NAME': { title: 'Every control has a name', fix: 'An icon button carries aria-label and title; a canvas control gets a spoken name in the page\'s accessibility layer.' },
  'AF-VIEWPORT': { title: 'The viewport line', fix: 'width=device-width, initial-scale=1, viewport-fit=cover. Never maximum-scale=1 or user-scalable=no.' },
  'AF-ERROR': { title: 'Errors and missing files', fix: 'Fix errors and missing files first: a broken screen measures wrong and hides the real faults.' },
  'AF-STATE': { title: 'One living session through a turn or a fold', fix: 'Lay out again on resize; never reload, remount or start a new match for a new shape. Cancel a drag safely when the shape changes.' },
  'AF-STILL': { title: 'The screen holds still', fix: 'Give the screen a ready signal the test can wait on, and let entrances finish before anything is measured.' },
};
// Severity order for sorting the findings.
const SEV = { P1: { label: 'Blocks play', weight: 100 }, P2: { label: 'Hard to read or use', weight: 10 }, P3: { label: 'Polish', weight: 1 } };
// Chart colors keyed by severity.
const SEV_COLOR = { P1: '#c62828', P2: '#b26a00', P3: '#5f6b7a' };

/** The kinds of adaptability fault, each a fixed colour (a colour follows its category, never its rank). */
export const CATEGORIES = [
  { id: 'layout', name: 'Layout and space', rules: ['AF-OVERLAP', 'AF-OFFSCREEN'], color: '#2a78d6' },
  { id: 'read', name: 'Readability', rules: ['AF-TEXT', 'AF-CUT'], color: '#eb6834' },
  { id: 'input', name: 'Touch and typing', rules: ['AF-TARGET', 'AF-INPUT', 'AF-VIEWPORT'], color: '#1baf7a' },
  { id: 'safe', name: 'Safe areas', rules: ['AF-SAFE', 'AF-JUMP'], color: '#eda100' },
  { id: 'access', name: 'Accessibility', rules: ['AF-NAME'], color: '#e87ba4' },
  { id: 'state', name: 'State through turns', rules: ['AF-STATE'], color: '#008300' },
  { id: 'errors', name: 'Errors and loading', rules: ['AF-ERROR', 'AF-STILL'], color: '#6250d6' },
];
const catOf = (rule) => CATEGORIES.find((c) => c.rules.includes(rule)) || CATEGORIES[CATEGORIES.length - 1];

/**
 * The work estimate. A PLANNING RULE OF THUMB, NOT A MEASUREMENT: hours for one fix (the same rule on the same element,
 * wherever it shows) by a person who knows the code, grown by the screens and device shapes it spans, plus a retest.
 * "With AI" assumes Claude makes each edit and reruns the matrix while a person reviews every change. Every number is
 * a default the config's `estimate` block can change; `scale` is the one to tune once real hours are recorded.
 */
export const ESTIMATE = {
  hours: { 'AF-OVERLAP': 1.5, 'AF-OFFSCREEN': 1, 'AF-TEXT': 0.5, 'AF-CUT': 0.5, 'AF-TARGET': 0.5, 'AF-INPUT': 0.25, 'AF-VIEWPORT': 0.1, 'AF-SAFE': 1, 'AF-JUMP': 0.25, 'AF-NAME': 0.25, 'AF-STATE': 3, 'AF-ERROR': 1, 'AF-STILL': 0.5 },
  perScreen: 0.25, perShape: 0.1, retest: 0.25, look: { P1: 1, P2: 0.5, P3: 0.25 },
  aiShare: 0.15, aiReview: 0.15, low: 0.6, high: 1.6, scale: 1,
};
// Estimate the impact of the recorded layout issues.
export function estimate(ranked, notes, custom) {
  const e = Object.assign({}, ESTIMATE, custom || {}, { hours: Object.assign({}, ESTIMATE.hours, (custom && custom.hours) || {}), look: Object.assign({}, ESTIMATE.look, (custom && custom.look) || {}) });
  const byCat = {};
  let person = 0, ai = 0, fixes = 0;
  const add = (cat, h) => { const a = h * e.aiShare + e.aiReview; person += h; ai += a; fixes++; (byCat[cat] = byCat[cat] || { person: 0, ai: 0, fixes: 0 }); byCat[cat].person += h; byCat[cat].ai += a; byCat[cat].fixes++; };
  for (const g of ranked) {
    const shapes = new Set([...g.groups]).size;
    add(catOf(g.rule).id, ((e.hours[g.rule] || 0.5) * (1 + e.perScreen * (g.screens.size - 1) + e.perShape * (shapes - 1)) + e.retest) * e.scale);
  }
  for (const l of (notes.look || [])) add(l.rule ? catOf(l.rule).id : 'review', (e.look[l.severity || 'P2'] || 0.5) * e.scale);
  const r = (x) => Math.round(x * 10) / 10;
  return { fixes, person: r(person), ai: r(ai), personLow: r(person * e.low), personHigh: r(person * e.high), aiLow: r(ai * e.low), aiHigh: r(ai * e.high), byCat, model: e };
}

// ---- charts: plain SVG, drawn here so the HTML and the PDF carry the same picture -----------------------------------
const fmt = (n) => (Math.round(n * 10) / 10).toLocaleString('en-US');
// Draw the severity distribution as a ring.
function donut(slices, total, label) {
  const R = 62, r = 40, cx = 80, cy = 80;
  let a0 = -Math.PI / 2;
  const arcs = slices.filter((s) => s.n).map((s) => {
    const a1 = a0 + (s.n / total) * Math.PI * 2 - (slices.filter((x) => x.n).length > 1 ? 0.025 : 0);
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const p = (rad, ang) => `${(cx + rad * Math.cos(ang)).toFixed(2)},${(cy + rad * Math.sin(ang)).toFixed(2)}`;
    const d = s.n === total ? `M${cx - R},${cy} a${R},${R} 0 1,0 ${2 * R},0 a${R},${R} 0 1,0 ${-2 * R},0 M${cx - r},${cy} a${r},${r} 0 1,1 ${2 * r},0 a${r},${r} 0 1,1 ${-2 * r},0`
      : `M${p(R, a0)} A${R},${R} 0 ${big},1 ${p(R, a1)} L${p(r, a1)} A${r},${r} 0 ${big},0 ${p(r, a0)} Z`;
    a0 = a1 + 0.025;
    return `<path d="${d}" fill="${s.color}" fill-rule="evenodd"><title>${esc(s.name)}: ${s.n} (${Math.round((s.n / total) * 100)} %)</title></path>`;
  }).join('');
  const legend = slices.filter((s) => s.n).map((s, i) => `<g transform="translate(172,${16 + i * 21})"><rect width="11" height="11" rx="3" fill="${s.color}"/><text x="18" y="10" class="t2"><tspan class="t1" font-weight="700">${s.n}</tspan>  ${esc(s.name)} <tspan class="t3">${Math.round((s.n / total) * 100)} %</tspan></text></g>`).join('');
  return `<svg viewBox="0 0 400 ${Math.max(164, 30 + slices.filter((s) => s.n).length * 21)}" width="100%" role="img" aria-label="${esc(label)}">${arcs || `<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="#2e7d32" stroke-width="${R - r}"/>`}<text x="${cx}" y="${cy + 2}" text-anchor="middle" class="big">${total}</text><text x="${cx}" y="${cy + 18}" text-anchor="middle" class="t3">findings</text>${legend || '<text x="176" y="30" class="t2">Nothing found</text>'}</svg>`;
}
// Compare grouped results using stacked bars.
function stacks(rows, label, max) {
  // rows: [{ name, parts: [{ key, n, color }] }]: one horizontal bar each, its parts stacked with a 2 px gap
  const W = 400, L = 132, barH = 15, gap = 11, m = max || Math.max(1, ...rows.map((r) => r.parts.reduce((a, p) => a + p.n, 0)));
  const s = (W - L - 40) / m;
  const body = rows.map((r, i) => {
    const y = 6 + i * (barH + gap);
    let x = L;
    const segs = r.parts.filter((p) => p.n).map((p) => { const w = Math.max(2, p.n * s - 2); const out = `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${barH}" rx="3" fill="${p.color}"><title>${esc(r.name)}: ${p.n} ${esc(p.key)}</title></rect>`; x += w + 2; return out; }).join('');
    const tot = r.parts.reduce((a, p) => a + p.n, 0);
    return `<text x="${L - 8}" y="${y + 12}" text-anchor="end" class="t2">${esc(r.name)}</text>${segs}<text x="${(x + 4).toFixed(1)}" y="${y + 12}" class="t1" font-weight="700">${fmt(tot)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${12 + rows.length * (barH + gap)}" width="100%" role="img" aria-label="${esc(label)}"><line x1="${L}" y1="2" x2="${L}" y2="${8 + rows.length * (barH + gap) - gap}" class="axis"/>${body}</svg>`;
}
// Summarize results across the tested size ranges.
function ranges(rows, label) {
  // rows: [{ name, low, mid, high, color }]: an estimate as a range on one hours axis
  const W = 400, L = 64, m = Math.max(1, ...rows.map((r) => r.high)), s = (W - L - 112) / m;   // room on the right for "18.7 to 49.9 h"
  const body = rows.map((r, i) => {
    const y = 18 + i * 34;
    return `<text x="${L - 8}" y="${y + 4}" text-anchor="end" class="t2">${esc(r.name)}</text><rect x="${(L + r.low * s).toFixed(1)}" y="${y - 6}" width="${Math.max(3, (r.high - r.low) * s).toFixed(1)}" height="12" rx="4" fill="${r.color}" opacity=".28"><title>${esc(r.name)}: ${fmt(r.low)} to ${fmt(r.high)} hours (estimate)</title></rect><rect x="${(L + r.mid * s - 1.5).toFixed(1)}" y="${y - 9}" width="3" height="18" rx="1.5" fill="${r.color}"/><text x="${(L + r.high * s + 6).toFixed(1)}" y="${y + 4}" class="t1" font-weight="700">${fmt(r.low)} to ${fmt(r.high)} h</text>`;
  }).join('');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => { const v = m * f, x = L + v * s; return `<line x1="${x.toFixed(1)}" y1="4" x2="${x.toFixed(1)}" y2="${8 + rows.length * 34}" class="grid"/><text x="${x.toFixed(1)}" y="${18 + rows.length * 34}" text-anchor="middle" class="t3">${fmt(v)}</text>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${24 + rows.length * 34}" width="100%" role="img" aria-label="${esc(label)}">${ticks}${body}</svg>`;
}
// Plot changes across successive device scans.
function trend(runs, label) {
  // runs: [{ when, P1, P2, P3 }] oldest first: one line a level
  const W = 400, H = 150, L = 34, B = 24, T = 10, m = Math.max(1, ...runs.flatMap((r) => [r.P1, r.P2, r.P3]));
  const x = (i) => L + (runs.length === 1 ? (W - L - 20) / 2 : (i * (W - L - 20)) / (runs.length - 1)), y = (v) => H - B - (v / m) * (H - B - T);
  const lines = ['P1', 'P2', 'P3'].map((k) => `<polyline fill="none" stroke="${SEV_COLOR[k]}" stroke-width="2" stroke-linejoin="round" points="${runs.map((r, i) => x(i).toFixed(1) + ',' + y(r[k]).toFixed(1)).join(' ')}"/>${runs.map((r, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(r[k]).toFixed(1)}" r="4" fill="${SEV_COLOR[k]}" stroke="#fff" stroke-width="2"><title>${esc(r.when)}: ${r[k]} ${k}</title></circle>`).join('')}<text x="${(x(runs.length - 1) + 7).toFixed(1)}" y="${(y(runs[runs.length - 1][k]) + 4).toFixed(1)}" class="t2" font-weight="700">${k}</text>`).join('');
  const grid = [0, 0.5, 1].map((f) => `<line x1="${L}" y1="${y(m * f).toFixed(1)}" x2="${W - 20}" y2="${y(m * f).toFixed(1)}" class="grid"/><text x="${L - 6}" y="${(y(m * f) + 3).toFixed(1)}" text-anchor="end" class="t3">${Math.round(m * f)}</text>`).join('');
  const xl = runs.map((r, i) => (i === 0 || i === runs.length - 1 || runs.length <= 6) ? `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="t3">${esc(r.when)}</text>` : '').join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(label)}">${grid}${lines}${xl}</svg>`;
}
/** A screenshot with the failing parts outlined, numbered in the order they are listed. */
function shotWithMarks(shot, w, h, marks, alt) {
  if (!shot) return '<div></div>';
  const boxes = marks.map((m, i) => {
    if (!m.box || !w || !h) return '';
    const x = Math.max(0, m.box.x), y = Math.max(0, m.box.y), bw = Math.min(m.box.w, w - x), bh = Math.min(m.box.h, h - y);
    if (bw <= 0 || bh <= 0) return '';
    return `<span class="hl ${m.severity}" style="left:${(x / w * 100).toFixed(2)}%;top:${(y / h * 100).toFixed(2)}%;width:${(bw / w * 100).toFixed(2)}%;height:${(bh / h * 100).toFixed(2)}%">${m.n ? `<i>${m.n}</i>` : ''}</span>`;
  }).join('');
  return `<a class="shot" href="${esc(shot)}"><img src="${esc(shot)}" alt="${esc(alt)}" loading="lazy">${boxes}</a>`;
}
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const sig = (r, f) => [f.rule, r.device, r.screen, r.variant, f.key, String(f.what).replace(/-?\d+(\.\d+)?/g, '#')].join('|');

// Read a saved report as structured data.
function readJson(p, d) { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { return d; } }

/** Rank what to fix first: the same rule on the same element, everywhere it shows, weighted by how much it stops a
 * player. */
export function rank(results) {
  const groups = new Map();
  for (const r of results) for (const f of r.findings) {
    const k = f.rule + '|' + f.key + '|' + f.severity;
    let g = groups.get(k);
    if (!g) groups.set(k, g = { rule: f.rule, key: f.key, severity: f.severity, what: f.what, views: [], devices: new Set(), screens: new Set(), groups: new Set() });
    g.views.push({ device: r.device, screen: r.screen, shot: r.shot, what: f.what, box: f.scrolled ? null : f.box, w: r.w, h: r.h });
    g.devices.add(r.device); g.screens.add(r.screen); g.groups.add(r.group);
  }
  return [...groups.values()].map((g) => Object.assign(g, { score: SEV[g.severity].weight * g.views.length + g.devices.size }))
    .sort((a, b) => b.score - a.score);
}

/** Improvement ideas read from the pattern of the findings. */
export function ideas(results, ranked) {
  const out = [];
  const all = results.flatMap((r) => r.findings.map((f) => ({ ...f, r })));
  const n = (rule, sev) => all.filter((f) => f.rule === rule && (!sev || f.severity === sev)).length;
  const keysOf = (rule) => new Set(all.filter((f) => f.rule === rule).map((f) => f.key));
  if (n('AF-TARGET', 'P1') && keysOf('AF-TARGET').size < n('AF-TARGET', 'P1')) out.push({ area: 'input', title: 'Fix the small controls in their shared class, once', why: `${n('AF-TARGET', 'P1')} small controls come from ${keysOf('AF-TARGET').size} element kinds: a min-height and min-width in the shared button style fixes them together.` });
  if (n('AF-INPUT')) out.push({ area: 'input', title: 'One base rule for every typing box', why: `${n('AF-INPUT')} typing boxes under 16 px make an iPhone zoom the page in. A single input, textarea, select rule at 16 px ends it for every screen, present and future.` });
  if (n('AF-SAFE')) out.push({ area: 'layout', title: 'A safe-area padding token for every edge-facing part', why: `${n('AF-SAFE')} findings sit in the camera's band or the home bar. Define --safe-top, --safe-left (and the rest) as max(own, env(safe-area-inset-*)) once and use them on every bar, sheet and panel.` });
  if (n('AF-OFFSCREEN')) out.push({ area: 'layout', title: 'Guard the width at the narrowest phone', why: `${n('AF-OFFSCREEN')} findings run past the screen. Add min-width: 0 to grid and flex cells, and make 320 px a core test size.` });
  if (n('AF-TEXT')) out.push({ area: 'readability', title: 'Lift the smallest text step to 13 px', why: `${n('AF-TEXT')} words are under the floor; ${keysOf('AF-TEXT').size} element kinds. Words that live on a scaled canvas should move to page text laid over it.` });
  if (n('AF-OVERLAP')) out.push({ area: 'layout', title: 'Place by space, not by position', why: `${n('AF-OVERLAP')} overlaps. Each one is a part placed at a fixed spot over space another part grows into. Lay those screens out as grid areas and reserve fixed corners' measured size.` });
  if (n('AF-NAME')) out.push({ area: 'accessibility', title: 'Name every icon button where it is made', why: `${n('AF-NAME')} controls have no spoken name. Make the shared icon-button builder require a label.` });
  if (n('AF-ERROR', 'P1')) out.push({ area: 'reliability', title: 'Clear the console before anything else', why: `${n('AF-ERROR', 'P1')} errors were thrown while the screens were measured; an error can leave a screen half drawn.` });
  if (n('AF-STILL')) out.push({ area: 'process', title: 'Give the test a ready signal', why: `${n('AF-STILL')} views never held still. A ready flag (window.GAME_READY or a data attribute) makes the run faster and the result steadier.` });
  const slow = results.filter((r) => r.ms > 5000);
  if (slow.length) out.push({ area: 'performance', title: 'Make the slowest screens ready sooner', why: `${slow.length} views took more than 5 s from the address to a screen that holds still (the slowest: ${slow.sort((a, b) => b.ms - a.ms).slice(0, 3).map((r) => r.device + ' / ' + r.screen + ' ' + (r.ms / 1000).toFixed(1) + ' s').join(', ')}). Measured on a test machine, so compare runs, not devices: load what the first screen needs first and the rest after.` });
  const expired = all.filter((f) => f.acceptExpired).length;
  if (expired) out.push({ area: 'process', title: 'Decide again on the expired acceptances', why: `${expired} findings were accepted until a date that has passed. Fix them, or write the reason and a new date in the config.` });
  const byGroup = {};
  for (const f of all) if (f.severity === 'P1') byGroup[f.r.group] = (byGroup[f.r.group] || 0) + 1;
  const worst = Object.entries(byGroup).sort((a, b) => b[1] - a[1])[0];
  const total = Object.values(byGroup).reduce((a, b) => a + b, 0);
  if (worst && total >= 4 && worst[1] / total >= 0.5) out.push({ area: 'layout', title: `Design for the ${worst[0]} shape first`, why: `${worst[1]} of ${total} blocking findings are on ${worst[0]} screens. A layout made for that shape (controls beside the play area on a wide screen, above and below it on a tall one) will clear most of them.` });
  const shared = ranked.filter((g) => g.screens.size >= 3);
  if (shared.length) out.push({ area: 'process', title: 'Fix shared parts before screens', why: `${shared.length} findings repeat on three or more screens (${shared.slice(0, 3).map((g) => g.key).join(', ')}): each is one shared part, so one fix clears many views.` });
  return out;
}

/** What this run teaches: fixed, back again, flaky, missed by the scan, not covered. The procedure's
 * self-correction. */
export function learning(data, previous, notes) {
  const now = new Map(), was = new Map();
  for (const r of data.results) for (const f of r.findings) now.set(sig(r, f), { r, f });
  const kept = new Set(data.results.flatMap((r) => (r.accepted || []).map((f) => sig(r, f))));   // accepted is not fixed
  if (previous) for (const r of previous.results) for (const f of r.findings) was.set(sig(r, f), { r, f });
  const sameBuild = previous && data.build && previous.build === data.build;
  const fixed = [], back = [], flaky = [];
  if (previous) {
    for (const [k, v] of was) if (!now.has(k) && !kept.has(k) && data.devices.includes(v.r.device) && data.screens.includes(v.r.screen)) (sameBuild ? flaky : fixed).push(v);
    const everFixed = new Set((previous.fixedSigs || []));
    for (const [k, v] of now) if (!was.has(k)) { if (everFixed.has(k)) back.push(v); else if (sameBuild) flaky.push(v); }
  }
  const missed = (notes.look || []).filter((l) => l.missedByScan);
  const still = data.results.filter((r) => r.findings.some((f) => f.rule === 'AF-STILL'));
  return { previous: previous ? { started: previous.started, build: previous.build } : null, sameBuild: !!sameBuild, fixed, back, flaky, missed, still, notRun: data.notRun || [], applied: data.lessonsApplied || [], testFixes: notes.testFixes || [] };
}

// Turn recurring failures into suggested lessons.
function draftLessons(L, data) {
  const lines = [`# Lesson drafts from the run of ${data.started}`, '', 'Each draft becomes a lesson in your lessons file once you have checked it: what happened, the cause, the fix, and what holds it now. A draft whose fix is a change to the test (a device, a screen state, a wait, a stricter option) also goes into adaptive-lessons.json with an "apply" block, so the next run carries it automatically.', ''];
  let n = 0;
  for (const v of L.fixed) lines.push(`${++n}. FIXED ${v.f.rule} on ${v.r.device} / ${v.r.screen}: ${v.f.what}. Write what the fix was and which check now holds it.`);
  for (const v of L.back) lines.push(`${++n}. BACK AGAIN ${v.f.rule} on ${v.r.device} / ${v.r.screen}: ${v.f.what}. It was fixed before: sharpen the rule that should have held it (a "Seen again" line) and add a check that fails on it.`);
  for (const v of L.flaky) lines.push(`${++n}. FLAKY ${v.f.rule} on ${v.r.device} / ${v.r.screen}: the same build gave a different answer. Find the wait or the random input that moves it; never just run it again.`);
  for (const l of L.missed) lines.push(`${++n}. TEST GAP on ${l.device} / ${l.screen}: "${l.what}" was seen by eye, not by the scan. Add a check that fails on it, then add it to adaptive-lessons.json.`);
  for (const r of L.still) lines.push(`${++n}. WAIT ${r.device} / ${r.screen} never held still. Give the screen a ready signal and add it to the config's "ready".`);
  for (const x of L.notRun) lines.push(`${++n}. NOT RUN ${x}. Run it where it can run, or record why it cannot.`);
  for (const t of L.testFixes) lines.push(`${++n}. TEST FIX ${t.title}: ${t.why}`);
  if (L.calibrate) lines.push(`${++n}. ESTIMATE The last report estimated ${L.calibrate.est} hours ${L.calibrate.with}; the fixes took ${L.calibrate.actual}. Set estimate.scale to ${L.calibrate.scale} in the config so the next estimate starts from what really happened.`);
  if (!n) lines.push('Nothing new to learn from this run: no fix, no return, no flake, no gap.');
  lines.push('', 'Produced by the Harness Kit.');
  return lines.join('\n');
}

// Styles embedded in the standalone report.
const CSS = `
:root{--ink:#1d1b26;--muted:#5d5a6b;--line:#e4e1ec;--soft:#f6f4fa;--brand:#4a2a7a;--gold:#b8860b;--p1:#c62828;--p2:#b26a00;--p3:#5f6b7a;--ok:#2e7d32}
*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font:15px/1.5 Inter,"Segoe UI",system-ui,-apple-system,sans-serif;color:var(--ink);background:#fff}
main{max-width:1180px;margin:0 auto;padding:32px 28px 64px}
h1{font-size:34px;line-height:1.15;margin:0 0 6px;letter-spacing:-.01em}h2{font-size:22px;margin:42px 0 12px;padding-top:6px;border-top:3px solid var(--brand)}h3{font-size:17px;margin:22px 0 8px}
.kicker{font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--brand)}
.hero{background:linear-gradient(135deg,#2a1747,#4a2a7a 60%,#6b3fa8);color:#fff;border-radius:18px;padding:30px 32px;display:grid;grid-template-columns:1fr auto;gap:18px;align-items:center}
.hero .kicker{color:#e9c46a}.hero p{margin:4px 0 0;color:#ddd5ef}
.verdict{font-size:28px;font-weight:800;padding:14px 22px;border-radius:14px;text-align:center;min-width:170px}
.verdict small{display:block;font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;opacity:.85}
.v-pass{background:#e8f5e9;color:var(--ok)}.v-fail{background:#fde7e7;color:var(--p1)}.v-warn{background:#fff3e0;color:var(--p2)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px;margin:18px 0}
.card{background:var(--soft);border:1px solid var(--line);border-radius:14px;padding:14px 16px}.card b{display:block;font-size:26px}.card span{color:var(--muted);font-size:13px}
.sev{display:inline-block;font-size:12px;font-weight:700;padding:2px 8px;border-radius:999px;color:#fff;white-space:nowrap}.P1{background:var(--p1)}.P2{background:var(--p2)}.P3{background:var(--p3)}
table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}th{background:var(--soft);font-weight:700}
.heat td.c{text-align:center;font-weight:700;min-width:58px}.c0{background:#e8f5e9;color:var(--ok)}.c1{background:#fde7e7;color:var(--p1)}.c2{background:#fff3e0;color:var(--p2)}.c3{background:#eef0f3;color:var(--p3)}.cx{background:#fafafa;color:#aaa}
.fix{border:1px solid var(--line);border-left:6px solid var(--p1);border-radius:12px;padding:12px 16px;margin:10px 0;break-inside:avoid;display:grid;grid-template-columns:1fr 190px;gap:14px;align-items:start}
.fix.P2{border-left-color:var(--p2);background:#fff}.fix.P3{border-left-color:var(--p3);background:#fff}.fix.P1{background:#fff}
.fix .shot{width:190px}.shot{position:relative;display:block;line-height:0}.shot img{width:100%!important;border-radius:8px;border:1px solid var(--line);background:#111}
.hl{position:absolute;border:2px solid #ff1744;border-radius:3px;box-shadow:0 0 0 1.5px rgba(255,255,255,.85)}.hl.P2{border-color:#ff9100}.hl.P3{border-color:#90a4ae}
.hl i{position:absolute;top:-9px;left:-9px;font:700 10px/16px Inter,sans-serif;font-style:normal;background:#ff1744;color:#fff;border-radius:999px;min-width:16px;height:16px;text-align:center;padding:0 3px}.hl.P2 i{background:#ff9100}.hl.P3 i{background:#607d8b}
.order td:first-child{font-weight:800;color:var(--brand);width:28px}.order td:nth-child(3){white-space:nowrap}.order code{font-size:12px}.fix .how{color:var(--muted);font-size:13px;margin-top:6px}
.rank{font-size:12px;font-weight:800;color:var(--brand)}
.idea{border:1px solid var(--line);border-radius:12px;padding:10px 14px;margin:8px 0;break-inside:avoid}.idea b{display:block}.tag{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--brand);margin-right:8px}
.learn{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}.learn div{background:var(--soft);border-radius:12px;padding:12px 14px;border:1px solid var(--line)}.learn b{font-size:22px;display:block}
.view{display:grid;grid-template-columns:260px 1fr;gap:16px;border-top:1px solid var(--line);padding:14px 0;break-inside:avoid}.view .shot{width:260px}
.view ul{margin:6px 0 0;padding-left:18px}.view li{margin:2px 0}.ok{color:var(--ok);font-weight:700}
.note{background:#fff8e1;border:1px solid #f0d58a;border-radius:12px;padding:10px 14px}
.exec{border:1px solid var(--line);border-radius:16px;padding:16px 20px;margin:18px 0;background:#fff}
.exec h2{border:0;margin:0 0 8px;padding:0}.exec p{margin:0 0 10px}
.charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px;margin:12px 0 4px}
.chart{border:1px solid var(--line);border-radius:12px;padding:10px 12px;break-inside:avoid;background:#fcfcfb}
.chart h3{margin:0 0 6px;font-size:14px}.chart svg{display:block;font-family:Inter,"Segoe UI",system-ui,sans-serif}
.chart .t1{font-size:12.5px;fill:#0b0b0b}.chart .t2{font-size:12px;fill:#52514e}.chart .t3{font-size:11px;fill:#6b6a63}.chart .big{font-size:26px;font-weight:800;fill:#0b0b0b}
.chart .axis{stroke:#c9c7c0;stroke-width:1}.chart .grid{stroke:#ecebe6;stroke-width:1}
.legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11.5px;color:#52514e;margin-top:6px}.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
.estimate{border:2px dashed #b26a00;background:#fff8ec;border-radius:12px;padding:10px 14px;margin-top:10px;font-size:13px;break-inside:avoid}
b.flag{display:inline-block;background:#b26a00;color:#fff;font-size:11px;font-weight:700;letter-spacing:.08em;padding:2px 8px;border-radius:99px;margin-right:6px;vertical-align:1px;line-height:1.4}.chart h3 b.flag{font-size:9.5px;padding:1px 6px;margin-left:4px}
footer{margin-top:48px;padding-top:14px;border-top:1px solid var(--line);color:var(--muted);font-size:12px;display:flex;justify-content:space-between}
@media print{main{padding:0 6px}.charts{grid-template-columns:1fr 1fr}.exec{break-inside:auto;border:0;padding:0;background:none}h2{break-after:avoid}.hero{break-inside:avoid}.view .shot{width:200px}.view{grid-template-columns:200px 1fr}a{color:inherit;text-decoration:none}tr{break-inside:avoid}}
@page{size:Letter;margin:14mm 12mm 16mm}
`;

/** The lead-in: the executive summary in words, the charts, and the work estimate (clearly an estimate). */
function executive({ data, results, all, ranked, notes, hist, devs, screens, verdict, E }) {
  const n = all.length, look = (notes.look || []).length;
  const sev = (list, k) => list.filter((f) => f.severity === k).length;
  const cats = CATEGORIES.map((c) => { const f = all.filter((x) => c.rules.includes(x.rule)); return { ...c, n: f.length, P1: sev(f, 'P1'), P2: sev(f, 'P2'), P3: sev(f, 'P3') }; });
  const topCat = [...cats].sort((a, b) => b.n - a.n)[0];
  const SHAPES = [['phone upright', 'Phones upright'], ['phone sideways', 'Phones sideways'], ['tablet', 'Tablets'], ['foldable', 'Foldables'], ['desktop', 'Computers'], ['transition', 'Turns and folds']];
  const shapes = SHAPES.map(([g, name]) => { const f = results.filter((r) => r.group === g).flatMap((r) => r.findings); return { g, name, n: f.length, P1: sev(f, 'P1'), P2: sev(f, 'P2'), P3: sev(f, 'P3'), views: results.filter((r) => r.group === g).length }; }).filter((x) => x.views);
  const worst = [...shapes].sort((a, b) => b.P1 - a.P1 || b.n - a.n)[0];
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const top3 = ranked.slice(0, 3).map((g) => `${esc(g.key)} (${esc((RULES[g.rule] || {}).title || g.rule).toLowerCase()}, ${g.views.length} view${g.views.length > 1 ? 's' : ''})`);
  const words = n
    ? `<b>${verdict[0] === 'FAIL' ? 'The game does not yet fit every screen.' : verdict[0] === 'FIX' ? 'The game is playable everywhere it was measured, with work to do.' : 'The game fits every screen measured.'}</b> The run measured ${results.length} views (${devs.length} devices, ${screens.length} screens and states) and found ${n} problem${n > 1 ? 's' : ''}${look ? `, plus ${look} seen in the review` : ''}, which come down to ${ranked.length} fix${ranked.length > 1 ? 'es' : ''}: ${sev(all, 'P1')} block play, ${sev(all, 'P2')} make the game hard to read or use, and ${sev(all, 'P3')} are polish. Most are <b>${esc(topCat.name.toLowerCase())}</b> (${topCat.n} of ${n}, ${pct(topCat.n, n)} %)${worst && worst.P1 ? `, and ${esc(worst.name.toLowerCase())} carry the most that block play (${worst.P1})` : ''}. Fix first: ${top3.join('; ')}.`
    : `<b>Every rule held on every view measured.</b> ${results.length} views (${devs.length} devices, ${screens.length} screens and states) and nothing found${look ? `; the review recorded ${look} item${look > 1 ? 's' : ''}` : ''}.`;
  const est = E.fixes ? `By hand that is roughly <b>${fmt(E.personLow)} to ${fmt(E.personHigh)} hours</b> of work; with Claude making each edit and rerunning the matrix while a person reviews every change, roughly <b>${fmt(E.aiLow)} to ${fmt(E.aiHigh)} hours</b>. <b class="flag">ESTIMATE ONLY</b>` : '';
  const sevLegend = `<div class="legend">${['P1', 'P2', 'P3'].map((k) => `<span><i style="background:${SEV_COLOR[k]}"></i>${k} ${esc(SEV[k].label.toLowerCase())}</span>`).join('')}</div>`;
  const last = [...hist.slice(-9), data];
  const oneDay = new Set(last.map((d) => (d.started || '').slice(0, 10))).size === 1;
  const runs = last.map((d) => { const f = d.results.flatMap((r) => r.findings); return { when: oneDay ? (d.started || '').slice(11, 16) : (d.started || '').slice(5, 10), P1: sev(f, 'P1'), P2: sev(f, 'P2'), P3: sev(f, 'P3') }; });
  // the first row answers "what kind, how many, how much work"; the rest of the picture follows
  const charts = [
    `<div class="chart"><h3>What kind of faults</h3>${donut(cats.map((c) => ({ name: c.name, n: c.n, color: c.color })), n, 'Findings by kind')}</div>`,
    E.fixes ? `<div class="chart"><h3>The work, estimated (hours) <b class="flag">ESTIMATE ONLY</b></h3>${ranges([{ name: 'By hand', low: E.personLow, mid: E.person, high: E.personHigh, color: '#2a78d6' }, { name: 'With AI', low: E.aiLow, mid: E.ai, high: E.aiHigh, color: '#6250d6' }], 'Estimated hours of work, by hand and with AI')}<div class="legend"><span>${E.fixes} fixes</span><span>the bar is the range, the tick the middle</span></div>
      ${stacks(Object.entries(E.byCat).map(([id, v]) => ({ name: (CATEGORIES.find((c) => c.id === id) || { name: 'Seen in review' }).name, parts: [{ key: 'hours by hand', n: Math.round(v.person * 10) / 10, color: (CATEGORIES.find((c) => c.id === id) || { color: '#7a7870' }).color }] })).sort((a, b) => b.parts[0].n - a.parts[0].n), 'Estimated hours by hand, by kind')}</div>` : '',
    `<div class="chart"><h3>How severe, by kind</h3>${stacks(cats.filter((c) => c.n).map((c) => ({ name: c.name, parts: ['P1', 'P2', 'P3'].map((k) => ({ key: k, n: c[k], color: SEV_COLOR[k] })) })), 'Findings by kind and level') }${sevLegend}</div>`,
    `<div class="chart"><h3>Where they show</h3>${stacks(shapes.map((x) => ({ name: x.name, parts: ['P1', 'P2', 'P3'].map((k) => ({ key: k, n: x[k], color: SEV_COLOR[k] })) })), 'Findings by device shape and level')}${sevLegend}</div>`,
    runs.length > 1 ? `<div class="chart"><h3>Over the last ${runs.length} runs</h3>${trend(runs, 'Findings by level over the last runs')}${sevLegend}</div>` : '',
  ].filter(Boolean).join('');
  return `<section class="exec"><h2>Executive summary</h2><p>${words}</p>${est ? `<p>${est}</p>` : ''}${notes.summary ? `<p><b>The review:</b> ${esc(notes.summary)}</p>` : ''}
<div class="charts">${charts}</div>
${E.fixes ? `<div class="estimate"><b class="flag">ESTIMATE ONLY</b> These hours are a planning rule of thumb, not a measurement and not a quote. Each fix (the same rule on the same element, wherever it shows) is given a base time by its rule, grown by the screens and device shapes it spans, plus a retest; the range runs from ${E.model.low} to ${E.model.high} times the middle. "With AI" assumes Claude makes each edit and reruns the matrix (${Math.round(E.model.aiShare * 100)} % of the hand time) while a person reviews every change (${Math.round(E.model.aiReview * 60)} minutes a fix). Real time depends on the code, the team and what else changes. Record the hours a round of fixes really took in notes.json (<code>actual</code>) and the next report tells you how far off this was; set <code>estimate</code> in the config to match.</div>` : ''}</section>`;
}

// Assemble the device findings into the report page.
export async function renderReport(out, { chromium, executablePath } = {}) {
  const data = readJson(join(out, 'results.json'), null);
  if (!data) throw new Error('no results.json in ' + out);
  const notes = readJson(join(out, 'notes.json'), {});
  const histDir = join(out, 'history');
  const hist = existsSync(histDir) ? readdirSync(histDir).filter((f) => f.endsWith('.json')).sort() : [];
  const previous = hist.length ? readJson(join(histDir, hist[hist.length - 1]), null) : null;
  const results = data.results;
  const all = results.flatMap((r) => r.findings);
  const p = (s) => all.filter((f) => f.severity === s).length;
  const lookP1 = (notes.look || []).filter((l) => l.severity === 'P1').length;
  const verdict = p('P1') + lookP1 ? ['FAIL', 'v-fail', 'blocks play'] : p('P2') ? ['FIX', 'v-warn', 'hard to read or use'] : ['PASS', 'v-pass', 'every rule held'];
  const ranked = rank(results);
  const auto = ideas(results, ranked);
  const L = learning(data, previous, notes);
  const E = estimate(ranked, notes, data.estimate);
  // what the last report estimated, against the hours the review recorded since (notes.actual): the estimate learns too
  if (notes.actual && previous && previous.estimateTotals) {
    const was = previous.estimateTotals, act = notes.actual;
    const est = act.with === 'ai' ? was.ai : was.person;
    if (est > 0 && act.hours > 0) L.calibrate = { est, actual: act.hours, with: act.with === 'ai' ? 'with AI' : 'by hand', ratio: Math.round((act.hours / est) * 100) / 100, scale: Math.round(((data.estimate && data.estimate.scale) || 1) * (act.hours / est) * 100) / 100 };
  }
  data.estimateTotals = { person: E.person, ai: E.ai, fixes: E.fixes };
  writeFileSync(join(out, 'lesson-drafts.md'), draftLessons(L, data));
  // keep the signatures fixed in this run, so a finding that comes back later is called back, not new
  data.fixedSigs = [...new Set([...(previous && previous.fixedSigs || []), ...L.fixed.map((v) => sig(v.r, v.f))])];
  writeFileSync(join(out, 'results.json'), JSON.stringify(data, null, 2));

  const screens = [...new Set(results.filter((r) => r.group !== 'transition').map((r) => r.screen + (data.variants && data.variants.length > 1 ? ' / ' + r.variant : '')))];
  const devs = [...new Set(results.filter((r) => r.group !== 'transition').map((r) => r.device))];
  const cell = (dev, scr) => {
    const r = results.find((x) => x.device === dev && (x.screen + (data.variants && data.variants.length > 1 ? ' / ' + x.variant : '')) === scr);
    if (!r) return '<td class="c cx">-</td>';
    const s1 = r.findings.filter((f) => f.severity === 'P1').length, s2 = r.findings.filter((f) => f.severity === 'P2').length, s3 = r.findings.length - s1 - s2;
    const cls = s1 ? 'c1' : s2 ? 'c2' : s3 ? 'c3' : 'c0';
    return `<td class="c ${cls}" title="${esc(r.findings.map((f) => f.rule + ': ' + f.what).join('\n'))}">${s1 + s2 + s3 ? (s1 ? s1 + ' P1' : s2 ? s2 + ' P2' : s3 + ' P3') : 'PASS'}</td>`;
  };
  const devName = (id) => { const r = results.find((x) => x.device === id); return r ? `${esc(r.deviceName)} <span style="color:var(--muted)">${r.w} x ${r.h}</span>` : esc(id); };
  const ruleRows = Object.keys(RULES).map((k) => {
    const c = all.filter((f) => f.rule === k);
    if (!c.length) return '';
    return `<tr><td><b>${k}</b><br>${esc(RULES[k].title)}</td><td>${['P1', 'P2', 'P3'].map((s) => { const x = c.filter((f) => f.severity === s).length; return x ? `<span class="sev ${s}">${x} ${s}</span> ` : ''; }).join('')}</td><td>${esc(RULES[k].fix)}</td></tr>`;
  }).join('');
  const top = ranked.slice(0, 15).map((g, i) => `<div class="fix ${g.severity}"><div><div class="rank">FIX ${i + 1} <span class="sev ${g.severity}">${g.severity} ${SEV[g.severity].label}</span> ${esc(g.rule)}</div>
    <div style="font-weight:700;margin-top:4px">${esc(g.what)}</div>
    <div class="how">Seen ${g.views.length} time${g.views.length > 1 ? 's' : ''}: ${g.devices.size} device${g.devices.size > 1 ? 's' : ''} (${esc([...g.groups].join(', '))}), ${g.screens.size} screen${g.screens.size > 1 ? 's' : ''} (${esc([...g.screens].slice(0, 6).join(', '))}). Element: <code>${esc(g.key)}</code>.</div>
    <div class="how"><b>Fix:</b> ${esc((RULES[g.rule] || {}).fix || '')}</div></div>${(() => { const v = g.views.filter((x) => x.box && x.shot).sort((a, b) => a.w * a.h - b.w * b.h)[0] || g.views[0]; return shotWithMarks(v.shot, v.w, v.h, [{ box: v.box, severity: g.severity }], v.device); })()}</div>`).join('');
  const order = ranked.slice(0, 12).map((g, i) => `<tr><td>${i + 1}</td><td><span class="sev ${g.severity}">${g.severity}</span></td><td>${esc(g.rule)}</td><td><code>${esc(g.key)}</code></td><td>${g.views.length}</td><td>${g.devices.size}</td><td>${g.screens.size}</td></tr>`).join('');
  const look = (notes.look || []).map((l) => `<tr><td><span class="sev ${esc(l.severity || 'P2')}">${esc(l.severity || 'P2')}</span></td><td>${esc(l.device)}<br>${esc(l.screen)}</td><td>${esc(l.what)}${l.missedByScan ? ' <b>(missed by the scan)</b>' : ''}</td><td>${esc(l.fix || '')}</td></tr>`).join('');
  const ideaList = [...(notes.ideas || []).map((x) => ({ ...x, from: 'review' })), ...auto.map((x) => ({ ...x, from: 'pattern' }))]
    .map((x) => `<div class="idea"><span class="tag">${esc(x.area || 'idea')}</span><span class="tag" style="color:var(--muted)">${x.from === 'review' ? 'from the review' : 'from the findings'}${x.effort ? ' &middot; effort ' + esc(x.effort) : ''}</span><b>${esc(x.title)}</b>${esc(x.why || '')}</div>`).join('');
  const li = (arr, f) => arr.length ? '<ul>' + arr.slice(0, 30).map((v) => '<li>' + f(v) + '</li>').join('') + (arr.length > 30 ? `<li>and ${arr.length - 30} more</li>` : '') + '</ul>' : '<p class="ok">None.</p>';
  const views = results.map((r) => `<div class="view"><div>${shotWithMarks(r.shot, r.w, r.h, r.findings.map((f, i) => ({ box: f.scrolled ? null : f.box, severity: f.severity, n: i + 1 })), r.device)}</div><div><b>${esc(r.deviceName)}</b> <span style="color:var(--muted)">${r.w} x ${r.h}${r.measured && r.measured.insets ? ', insets ' + ['top', 'right', 'bottom', 'left'].map((k) => r.measured.insets[k]).join('/') : ''}${r.ms != null ? ', still after ' + (r.ms / 1000).toFixed(1) + ' s' : ''}</span><br>${esc(r.screen)}${data.variants && data.variants.length > 1 ? ' / ' + esc(r.variant) : ''}
    ${r.findings.length ? '<ul>' + r.findings.map((f, i) => `<li><b>${i + 1}.</b> <span class="sev ${f.severity}">${f.severity}</span> <b>${esc(f.rule)}</b> ${esc(f.what)}${f.scrolled ? ' <i>(scrolled)</i>' : ''}</li>`).join('') + '</ul>' : '<p class="ok">PASS: every rule held.</p>'}</div></div>`).join('');
  const date = (data.started || '').replace('T', ' ').slice(0, 16) + ' UTC';
  const execBlock = executive({ data, results, all, ranked, notes, hist: hist.map((f) => readJson(join(histDir, f), null)).filter(Boolean), devs, screens, verdict, E });
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(data.game)}: Adaptive Framework report</title><style>${CSS}</style></head><body><main>
<section class="hero"><div><div class="kicker">The Adaptive Framework &middot; test report</div><h1>${esc(data.game)}</h1><p>${esc(date)}${data.build ? ' &middot; build ' + esc(data.build) : ''} &middot; ${esc(data.tier)} matrix &middot; ${results.length} views</p></div>
<div class="verdict ${verdict[1]}">${verdict[0]}<small>${verdict[2]}</small></div></section>
<div class="cards"><div class="card"><b>${devs.length}</b><span>devices</span></div><div class="card"><b>${screens.length}</b><span>screens and states</span></div><div class="card"><b style="color:var(--p1)">${p('P1') + lookP1}</b><span>block play (P1)</span></div><div class="card"><b style="color:var(--p2)">${p('P2')}</b><span>hard to read or use (P2)</span></div><div class="card"><b style="color:var(--p3)">${p('P3')}</b><span>polish (P3)</span></div></div>
${notes.summary ? '' : '<p class="note">No review yet: look at every screenshot, write notes.json (the summary, what you saw, improvement ideas) and run <code>node adaptive-run.mjs report</code>. A run is not finished until someone has looked.</p>'}
${execBlock}
<h2>Where to focus fixes</h2><p>Ranked by how much each one stops a player (P1 before P2 before P3), then by how many views it spoils. One element failing on many devices is usually one shared part: fix it once. The cards below show each fix with the failing part outlined on its screenshot.</p>
${order ? `<table class="order"><tr><th>#</th><th>Level</th><th>Rule</th><th>Element</th><th>Views</th><th>Devices</th><th>Screens</th></tr>${order}</table>${ranked.length > 12 ? `<p style="color:var(--muted)">And ${ranked.length - 12} more below.</p>` : ''}` : ''}
${top || '<p class="ok">Nothing to fix.</p>'}
<h2>The matrix</h2><table class="heat"><tr><th>Device</th>${screens.map((s) => `<th>${esc(s)}</th>`).join('')}</tr>${devs.map((d) => `<tr><td>${devName(d)}</td>${screens.map((s) => cell(d, s)).join('')}</tr>`).join('')}</table>
${results.some((r) => r.group === 'transition') ? `<h3>Turns and folds</h3><table><tr><th>Turn</th><th>Screen</th><th>Result</th></tr>${results.filter((r) => r.group === 'transition').map((r) => `<tr><td>${esc(r.deviceName)}</td><td>${esc(r.screen)}</td><td>${r.findings.length ? r.findings.map((f) => `<span class="sev ${f.severity}">${f.severity}</span> ${esc(f.what)}`).join('<br>') : '<span class="ok">PASS: same session, same state</span>'}</td></tr>`).join('')}</table>` : ''}
<h2>By rule</h2>${ruleRows ? `<table><tr><th>Rule</th><th>Found</th><th>How to fix</th></tr>${ruleRows}</table>` : '<p class="ok">Every rule held on every view.</p>'}
<h2>What the review saw</h2>${look ? `<table><tr><th></th><th>Where</th><th>What</th><th>Fix</th></tr>${look}</table>` : '<p>Nothing recorded yet. The scan measures; only a look sees art cropped, a colour that carries meaning alone, contrast against a painted background, or a screen that is technically clean and still wrong.</p>'}
<h2>Improvement ideas</h2>${ideaList || '<p class="ok">None suggested.</p>'}
${(() => { const acc = results.flatMap((r) => (r.accepted || []).map((f) => ({ r, f }))); const exp = results.flatMap((r) => r.findings.filter((f) => f.acceptExpired).map((f) => ({ r, f })));
  return acc.length || exp.length ? `<h2>Accepted findings</h2><p>Findings someone decided to keep, each with the reason written down and the date it runs out. They are left out of the count and the verdict; an acceptance past its date counts again. Read these again whenever the screen changes.</p><table><tr><th>Where</th><th>Finding</th><th>Reason</th></tr>${acc.map(({ r, f }) => `<tr><td>${esc(r.device)}<br>${esc(r.screen)}</td><td><b>${esc(f.rule)}</b> ${esc(f.what)}</td><td>${esc(f.accepted)}${f.until ? ' (until ' + esc(f.until) + ')' : ''}</td></tr>`).join('')}${exp.map(({ r, f }) => `<tr><td>${esc(r.device)}<br>${esc(r.screen)}</td><td><b>${esc(f.rule)}</b> ${esc(f.what)}</td><td><span class="sev P2">expired</span> ${esc(f.acceptExpired)}</td></tr>`).join('')}</table>` : ''; })()}
<h2>Lessons and test improvements</h2><p>The procedure corrects itself: every fix becomes a lesson, every fault that returns sharpens a rule, every fault seen by eye but missed by the scan becomes a check, and every flaky answer is chased down. Drafts are in <code>lesson-drafts.md</code>; a lesson with an "apply" block in <code>adaptive-lessons.json</code> changes the next run by itself.</p>
<div class="learn"><div><b>${L.fixed.length}</b>fixed since the last run</div><div><b style="color:var(--p1)">${L.back.length}</b>back again after a fix</div><div><b style="color:var(--p2)">${L.flaky.length}</b>flaky (same build, new answer)</div><div><b style="color:var(--p2)">${L.missed.length}</b>seen by eye, missed by the scan</div><div><b>${L.applied.length}</b>lessons applied to this run</div><div><b>${L.notRun.length}</b>not run</div></div>
${L.previous ? `<p style="color:var(--muted)">Compared with the run of ${esc((L.previous.started || '').slice(0, 16).replace('T', ' '))}${L.previous.build ? ' (build ' + esc(L.previous.build) + ')' : ''}.</p>` : '<p style="color:var(--muted)">The first run here: the next one is compared with it.</p>'}
${L.applied.length ? '<h3>Lessons applied to this run</h3>' + li(L.applied, (a) => `<b>${esc(a.id)}</b> ${esc(a.title)}: ${esc(a.effect)}`) : ''}
${L.back.length ? '<h3>Back again: sharpen the rule</h3>' + li(L.back, (v) => `${esc(v.r.device)} / ${esc(v.r.screen)}: ${esc(v.f.what)}`) : ''}
${L.missed.length ? '<h3>Test gaps: add a check</h3>' + li(L.missed, (l) => `${esc(l.device)} / ${esc(l.screen)}: ${esc(l.what)}`) : ''}
${L.flaky.length ? '<h3>Flaky: find the cause</h3>' + li(L.flaky, (v) => `${esc(v.r.device)} / ${esc(v.r.screen)}: ${esc(v.f.what)}`) : ''}
${L.fixed.length ? '<h3>Fixed: write the lesson</h3>' + li(L.fixed, (v) => `${esc(v.r.device)} / ${esc(v.r.screen)}: ${esc(v.f.what)}`) : ''}
${L.calibrate ? `<h3>The estimate, checked</h3><p>The last report estimated ${fmt(L.calibrate.est)} hours ${esc(L.calibrate.with)}; the fixes took ${fmt(L.calibrate.actual)} (${L.calibrate.ratio} times). Set <code>estimate.scale</code> to ${L.calibrate.scale} in the config so the next estimate starts from what really happened.</p>` : ''}
${L.testFixes.length ? '<h3>Test improvements from the review</h3>' + li(L.testFixes, (t) => `<b>${esc(t.title)}</b>: ${esc(t.why)}`) : ''}
${L.notRun.length ? '<h3>Not run</h3>' + li(L.notRun, (x) => esc(x)) : ''}
<h2>Every view</h2>${views}
<h2>Method</h2><p>Chromium dressed as each device through the DevTools protocol: its size in CSS px, its touch screen, its user agent, its safe-area insets and, for an iPhone held sideways, the turn that says where the camera is. Each screen is brought to its state, the page is left until it holds still (loaded, fonts in, entrances finished, the layout unchanged across two looks), measured at rest and again scrolled, and photographed. Other hosts are blocked and recorded. Options: fonts ${esc(data.options.fonts)}, reduced motion ${data.options.reduceMotion ? 'on' : 'off'}, turns and folds ${data.options.transitions ? 'on' : 'off'}. Browser emulation proves browser layout only: a real phone, a native app and a person's own eyes are separate evidence, recorded separately.</p>
<footer><span>The Adaptive Framework &middot; ${esc(data.game)} &middot; ${esc(date)}</span><span>Produced by the Harness Kit</span></footer>
</main></body></html>`;
  writeFileSync(join(out, 'report.html'), html);
  if (chromium) {
    const browser = await chromium.launch(executablePath ? { executablePath } : {});
    const page = await browser.newPage();
    await page.goto(pathToFileURL(join(out, 'report.html')).href, { waitUntil: 'load' });
    await page.pdf({ path: join(out, 'report.pdf'), format: 'Letter', printBackground: true, displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="font:9px Inter,sans-serif;color:#777;width:100%;padding:0 12mm;display:flex;justify-content:space-between"><span>${esc(data.game)}: Adaptive Framework report</span><span>Produced by the Harness Kit &middot; page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
      margin: { top: '12mm', bottom: '16mm', left: '10mm', right: '10mm' } });
    await browser.close();
  }
  return { verdict: verdict[0], ranked: ranked.length, ideas: auto.length, learning: L };
}
