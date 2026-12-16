/**
 * s508-badge.mjs - the Section 508 badges: ten designs, made only from a passing run. Produced by the Harness Kit.
 *
 * A badge says "Section 508 tested", WCAG 2.0 AA, the build and the date of the run it came from, and carries that
 * run's id and SHA-256 in its title and metadata, so anyone can trace it to its report. It is made only when the run
 * passed and every item of the manual list was ticked for that build; a later run that fails marks the badge out of
 * date (stale()). Never "certified" or "compliant": no tool can certify Section 508 conformance.
 * Flow: s508-run.mjs badge -> canBadge(results, ticks) -> svg(results, design) -> s508-badge-<n>.svg.
 * Works with: s508-run.mjs, s508-loop.mjs (ticks), s508-report.mjs (MANUAL).
 */
import { MANUAL } from './s508-report.mjs';

// The ten designs: shape (wide, round or small), colours (ground, rim, ink, accent) and a short name.
export const DESIGNS = [
  { name: 'Night wide', shape: 'wide', bg: '#1b1f3a', rim: '#8ff0e4', ink: '#f4f6ff', acc: '#8ff0e4' },
  { name: 'Day wide', shape: 'wide', bg: '#ffffff', rim: '#1b4f9c', ink: '#101828', acc: '#1b4f9c' },
  { name: 'Forest wide', shape: 'wide', bg: '#0f3b2e', rim: '#b8f2c8', ink: '#f2fff6', acc: '#b8f2c8' },
  { name: 'Plum wide', shape: 'wide', bg: '#2a1d78', rim: '#cdb8ff', ink: '#f3efff', acc: '#cdb8ff' },
  { name: 'Ink wide', shape: 'wide', bg: '#111111', rim: '#ffffff', ink: '#ffffff', acc: '#ffd24a' },
  { name: 'Night round', shape: 'round', bg: '#1b1f3a', rim: '#8ff0e4', ink: '#f4f6ff', acc: '#8ff0e4' },
  { name: 'Day round', shape: 'round', bg: '#ffffff', rim: '#1b4f9c', ink: '#101828', acc: '#1b4f9c' },
  { name: 'Gold round', shape: 'round', bg: '#2b1f05', rim: '#f5c242', ink: '#fff5d6', acc: '#f5c242' },
  { name: 'Night small', shape: 'small', bg: '#1b1f3a', rim: '#8ff0e4', ink: '#f4f6ff', acc: '#8ff0e4' },
  { name: 'Day small', shape: 'small', bg: '#ffffff', rim: '#1b4f9c', ink: '#101828', acc: '#1b4f9c' },
];

// Escapes text for SVG.
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Why a badge cannot be made from these results, or '' when it can.
export function canBadge(results, ticked) {
  if (!results || results.verdict !== 'pass') return 'the latest run did not pass';
  if (!results.build) return 'the run has no build (set build in the config)';
  const missing = MANUAL.map((_, i) => i + 1).filter((n) => !(ticked || {})[n]);
  if (missing.length) return 'the manual list is not done for build ' + results.build + ' (items ' + missing.join(', ') + ' not ticked)';
  return '';
}

// True when a badge made from run `badgeRun` is out of date against the latest results.
export function stale(badgeRun, latest) {
  return !!latest && latest.runId !== badgeRun && latest.verdict !== 'pass';
}

// The badge's SVG for one design (0 to 9).
export function svg(results, design) {
  const d = DESIGNS[design];
  if (!d) throw new Error('design index is 0 to ' + (DESIGNS.length - 1));
  const day = String(results.started || '').slice(0, 10);
  const title = `Section 508 tested: WCAG 2.0 Level AA, ${results.name} ${results.build}, ${day}. Run ${results.runId}. Tested against, not certified.`;
  const meta = `<metadata>{"runId":"${esc(results.runId)}","sha256":"${esc(results.sha256)}","build":"${esc(results.build)}","date":"${esc(day)}"}</metadata>`;
  const mark = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${d.acc}"/><circle cx="${cx}" cy="${cy - r * 0.45}" r="${r * 0.15}" fill="${d.bg}"/><path d="M${cx - r * 0.55} ${cy - r * 0.2} H${cx + r * 0.55} M${cx} ${cy - r * 0.2} V${cy + r * 0.2} M${cx} ${cy + r * 0.2} L${cx - r * 0.3} ${cy + r * 0.65} M${cx} ${cy + r * 0.2} L${cx + r * 0.3} ${cy + r * 0.65}" stroke="${d.bg}" stroke-width="${Math.max(2, r * 0.12)}" stroke-linecap="round" fill="none"/>`;
  const font = 'font-family="Segoe UI, system-ui, sans-serif"';
  if (d.shape === 'round') return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160" role="img" aria-labelledby="t"><title id="t">${esc(title)}</title>${meta}
<circle cx="80" cy="80" r="76" fill="${d.bg}" stroke="${d.rim}" stroke-width="4"/>${mark(80, 52, 24)}
<text x="80" y="100" text-anchor="middle" fill="${d.ink}" ${font} font-size="17" font-weight="800">SECTION 508</text>
<text x="80" y="118" text-anchor="middle" fill="${d.acc}" ${font} font-size="12" font-weight="700">WCAG 2.0 AA TESTED</text>
<text x="80" y="134" text-anchor="middle" fill="${d.ink}" ${font} font-size="10">${esc(results.build)} ${esc(day)}</text></svg>\n`;
  if (d.shape === 'small') return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 40" width="180" height="40" role="img" aria-labelledby="t"><title id="t">${esc(title)}</title>${meta}
<rect x="1" y="1" width="178" height="38" rx="8" fill="${d.bg}" stroke="${d.rim}" stroke-width="2"/>${mark(20, 20, 13)}
<text x="40" y="18" fill="${d.ink}" ${font} font-size="12" font-weight="800">SECTION 508 TESTED</text>
<text x="40" y="32" fill="${d.acc}" ${font} font-size="10">WCAG 2.0 AA, ${esc(day)}</text></svg>\n`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 120" width="360" height="120" role="img" aria-labelledby="t"><title id="t">${esc(title)}</title>${meta}
<rect x="2" y="2" width="356" height="116" rx="22" fill="${d.bg}" stroke="${d.rim}" stroke-width="3"/>${mark(62, 60, 40)}
<text x="118" y="50" fill="${d.ink}" ${font} font-size="28" font-weight="800" letter-spacing="1">SECTION 508</text>
<text x="118" y="76" fill="${d.acc}" ${font} font-size="17" font-weight="700">WCAG 2.0 AA tested</text>
<text x="118" y="98" fill="${d.ink}" ${font} font-size="13">${esc(results.build)}, ${esc(day)}</text></svg>\n`;
}
