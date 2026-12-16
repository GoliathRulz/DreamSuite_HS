/**
 * s508-report.mjs - the Section 508 gate's report. Produced by the Harness Kit.
 *
 * Three views of one results.json: report.html (for the screen and for print: the project and build at the top,
 * no menus, rows that never split across pages, and itself built to the same rules: a language, headings in
 * order, real tables with headers), report.md (for a pull request or an agent's fix list) and acr-draft.md (the WCAG
 * table of the ITI VPAT 2.5, 508 edition, filled from the results and marked as a draft). Every text is escaped; the
 * report runs no script.
 * Flow: s508-run.mjs run() -> renderReport / renderMarkdown / renderAcr -> files in the report folder.
 * Works with: s508-run.mjs, RULES.md.
 */

// WCAG 2.0 Level A and AA, the success criteria the Revised 508 Standards name for web pages, documents and software.
export const WCAG20 = [
  ['1.1.1', 'Non-text Content', 'A'], ['1.2.1', 'Audio-only and Video-only (Prerecorded)', 'A'],
  ['1.2.2', 'Captions (Prerecorded)', 'A'], ['1.2.3', 'Audio Description or Media Alternative (Prerecorded)', 'A'],
  ['1.2.4', 'Captions (Live)', 'AA'], ['1.2.5', 'Audio Description (Prerecorded)', 'AA'],
  ['1.3.1', 'Info and Relationships', 'A'], ['1.3.2', 'Meaningful Sequence', 'A'], ['1.3.3', 'Sensory Characteristics', 'A'],
  ['1.4.1', 'Use of Color', 'A'], ['1.4.2', 'Audio Control', 'A'], ['1.4.3', 'Contrast (Minimum)', 'AA'],
  ['1.4.4', 'Resize text', 'AA'], ['1.4.5', 'Images of Text', 'AA'],
  ['2.1.1', 'Keyboard', 'A'], ['2.1.2', 'No Keyboard Trap', 'A'],
  ['2.2.1', 'Timing Adjustable', 'A'], ['2.2.2', 'Pause, Stop, Hide', 'A'],
  ['2.3.1', 'Three Flashes or Below Threshold', 'A'],
  ['2.4.1', 'Bypass Blocks', 'A'], ['2.4.2', 'Page Titled', 'A'], ['2.4.3', 'Focus Order', 'A'],
  ['2.4.4', 'Link Purpose (In Context)', 'A'], ['2.4.5', 'Multiple Ways', 'AA'], ['2.4.6', 'Headings and Labels', 'AA'],
  ['2.4.7', 'Focus Visible', 'AA'],
  ['3.1.1', 'Language of Page', 'A'], ['3.1.2', 'Language of Parts', 'AA'],
  ['3.2.1', 'On Focus', 'A'], ['3.2.2', 'On Input', 'A'], ['3.2.3', 'Consistent Navigation', 'AA'],
  ['3.2.4', 'Consistent Identification', 'AA'],
  ['3.3.1', 'Error Identification', 'A'], ['3.3.2', 'Labels or Instructions', 'A'], ['3.3.3', 'Error Suggestion', 'AA'],
  ['3.3.4', 'Error Prevention (Legal, Financial, Data)', 'AA'],
  ['4.1.1', 'Parsing', 'A'], ['4.1.2', 'Name, Role, Value', 'A'],
];
// The criteria the gate's own checks (beyond axe-core) look at; a pass on these is still only automated evidence.
const GATE_CHECKS = { '1.2.2': 'S508-CAPTIONS', '2.1.1': 'S508-KEY-REACH', '2.1.2': 'S508-KEY-TRAP', '2.2.2': 'S508-MOTION', '2.4.7': 'S508-FOCUS' };
// The manual list (RULES.md): what only a person can judge.
export const MANUAL = [
  'A real screen reader on the main flows (Narrator or NVDA on Windows, VoiceOver on Apple): does it make sense when heard?',
  'Alt text, labels and captions say the right thing, not just something.',
  'Plain words: can a tired or stressed person follow it?',
  'Time limits: every one can be turned off, changed or extended (2.2.1).',
  'Errors are named in words and the fix suggested (3.3.1, 3.3.3); legal, money or data changes can be checked, undone or confirmed (3.3.4).',
  'Audio that plays by itself for more than 3 seconds can be paused or turned down (1.4.2); audio has a transcript (1.2.1).',
  'Nothing flashes more than three times a second (2.3.1).',
];

// Escapes text for HTML.
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Escapes a table cell for Markdown.
const md = (s) => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
// The findings that count (not accepted, not notes) in one tier.
const tierOf = (r, tier) => r.findings.filter((f) => f.tier === tier && !f.accepted);

// The ACR draft's row for one criterion: Does Not Support with a failure, else Not Evaluated (automated checks only).
function acrRow(r, [sc, name, level]) {
  const fails = r.findings.filter((f) => f.sc === sc && !f.accepted && f.tier !== 'note');
  if (fails.length) return { sc, name, level, status: 'Does Not Support', note: fails.length + ' automated finding(s): ' + [...new Set(fails.map((f) => f.what))].slice(0, 2).join('; ') };
  const how = GATE_CHECKS[sc] ? 'the gate\'s ' + GATE_CHECKS[sc] + ' and axe-core' : 'axe-core where it has a rule';
  return { sc, name, level, status: 'Not Evaluated', note: 'No automated finding (' + how + ') on the screens tested; needs the manual list before it can say Supports.' };
}

// The report page: for the screen and for print.
export function renderReport(r) {
  const req = tierOf(r, 'required');
  const opt = tierOf(r, 'optional');
  const accepted = r.findings.filter((f) => f.accepted);
  const notes = r.findings.filter((f) => f.tier === 'note');
  const table = (list) => list.length
    ? '<table><thead><tr><th scope="col">Rule</th><th scope="col">WCAG</th><th scope="col">Screen</th><th scope="col">What</th><th scope="col">Where</th><th scope="col">How to fix</th></tr></thead><tbody>' +
      list.map((f) => `<tr><td>${esc(f.rule)}${f.axe ? '<br><small>' + esc(f.axe) + '</small>' : ''}</td><td>${esc(f.sc)}</td><td>${esc(f.screen)}, ${esc(f.size)}</td><td>${esc(f.what)}</td><td><code>${esc(f.target)}</code>${f.html ? '<br><small><code>' + esc(f.html) + '</code></small>' : ''}</td><td>${esc(f.fix)}${f.accepted ? '<br><strong>Accepted:</strong> ' + esc(f.accepted) : ''}</td></tr>`).join('') + '</tbody></table>'
    : '<p>None.</p>';
  const acr = WCAG20.map((c) => acrRow(r, c));
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Section 508 report: ${esc(r.name)} ${esc(r.build)}</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; color: #1a1a1a; background: #fff; margin: 24px auto; max-width: 1100px; padding: 0 16px; }
  h1 { font-size: 1.6rem; margin: 0 0 4px; } h2 { font-size: 1.25rem; margin-top: 28px; border-bottom: 2px solid #333; }
  .verdict { display: inline-block; padding: 4px 12px; border-radius: 6px; font-weight: 700; color: #fff; }
  .pass { background: #1e6b34; } .fail { background: #a1261d; }
  table { border-collapse: collapse; width: 100%; font-size: 0.9rem; } th, td { border: 1px solid #888; padding: 6px; text-align: left; vertical-align: top; }
  th { background: #eee; } code { font-size: 0.85rem; word-break: break-word; } small { color: #444; }
  .meta { color: #333; } .box { border: 1px solid #888; padding: 8px 12px; margin: 12px 0; }
  @media print { body { margin: 0; max-width: none; } h2 { break-after: avoid; } tr { break-inside: avoid; } a { color: inherit; } @page { margin: 16mm; } }
</style>
</head>
<body>
<main>
<h1>Section 508 report: ${esc(r.name)}</h1>
<p class="meta">Build ${esc(r.build || 'not given')}, run ${esc(r.runId)}, ${esc(r.started)}. Results SHA-256 <code>${esc(r.sha256)}</code>.</p>
<p><span class="verdict ${r.verdict === 'pass' ? 'pass' : 'fail'}">${r.verdict === 'pass' ? 'PASS' : 'FAIL'}</span> ${req.length} Required finding(s), ${opt.length} Optional, ${accepted.length} accepted.</p>
<div class="box"><p><strong>Tested against Section 508 (WCAG 2.0 Level A and AA), not certified.</strong> No tool can certify Section 508 conformance and there is no official Section 508 certification. Automated checks find some problems, not all: the manual list below is part of every pass.</p></div>
<h2>What was tested</h2>
<p>Screens: ${esc(r.screens.join(', '))}. Sizes: ${esc(r.sizes.join(' and '))} (the keyboard walk at desktop only). Optional rules asked for: ${esc(r.optional.length ? r.optional.join(', ') : 'none')}. Helpful features offered: ${esc(r.helpful.length ? r.helpful.join(', ') : 'none listed')}.</p>
<h2>Required</h2>${table(req)}
<h2>Optional</h2>${table(opt)}
<h2>Accepted</h2>${table(accepted)}
<h2>Notes from the run</h2>${notes.length ? '<ul>' + notes.map((n) => `<li>${esc(n.screen)}, ${esc(n.size)}: ${esc(n.what)}</li>`).join('') + '</ul>' : '<p>None.</p>'}
<h2>The manual list</h2>
<p>For a person to check and tick, with who and when, before this build can show a badge.</p>
<table><thead><tr><th scope="col">Check</th><th scope="col">Ticked by</th><th scope="col">When</th></tr></thead><tbody>${MANUAL.map((m, i) => { const t = (r.manual || {})[i + 1]; return `<tr><td>${esc(m)}</td><td>${esc(t ? t.by : '')}</td><td>${esc(t ? t.at : '')}</td></tr>`; }).join('')}</tbody></table>
<h2>Not tested, and why</h2>
<ul><li>Screens the config does not list.</li><li>Live captions and audio description (1.2.3 to 1.2.5): only a person can judge them.</li><li>Section 508 chapters 3 (functional performance), 5 (software beyond its web screens) and 6 (support documentation): outside this gate.</li></ul>
<h2>ACR draft (WCAG 2.0, VPAT 2.5 508 edition terms)</h2>
<p>A draft for a person to finish: a criterion can say Supports only after the manual list.</p>
<table><thead><tr><th scope="col">Criterion</th><th scope="col">Level</th><th scope="col">Conformance</th><th scope="col">Remarks</th></tr></thead><tbody>${acr.map((a) => `<tr><td>${esc(a.sc)} ${esc(a.name)}</td><td>${esc(a.level)}</td><td>${esc(a.status)}</td><td>${esc(a.note)}</td></tr>`).join('')}</tbody></table>
</main>
</body>
</html>
`;
}

// The same results as Markdown: a fix list an agent can work through.
export function renderMarkdown(r) {
  const rows = (list) => list.length ? '| Rule | WCAG | Screen | What | Where | Fix |\n| --- | --- | --- | --- | --- | --- |\n' + list.map((f) => `| ${md(f.rule)}${f.axe ? ' (' + md(f.axe) + ')' : ''} | ${md(f.sc)} | ${md(f.screen)}, ${md(f.size)} | ${md(f.what)} | \`${md(f.target)}\` | ${md(f.fix)} |`).join('\n') + '\n' : 'None.\n';
  return `# Section 508 report: ${r.name}

${r.verdict === 'pass' ? 'PASS' : 'FAIL'}. Build ${r.build || 'not given'}, run ${r.runId}, results SHA-256 \`${r.sha256}\`.
Tested against Section 508 (WCAG 2.0 Level A and AA), not certified. Screens: ${r.screens.join(', ')}.

## Required

${rows(tierOf(r, 'required'))}
## Optional

${rows(tierOf(r, 'optional'))}
## The manual list

${MANUAL.map((m, i) => ((r.manual || {})[i + 1] ? '- [x] ' + m + ' (' + r.manual[i + 1].by + ', ' + r.manual[i + 1].at + ')' : '- [ ] ' + m)).join('\n')}
`;
}

// The ACR draft alone, as Markdown.
export function renderAcr(r) {
  return `# Accessibility Conformance Report: DRAFT

${r.name}, build ${r.build || 'not given'}, from Section 508 gate run ${r.runId} (results SHA-256 \`${r.sha256}\`).
Terms from the ITI VPAT 2.5, 508 edition. A draft: a criterion says Supports only once a person has done the manual
list. Chapters 3, 5 and 6 of the Revised 508 Standards are not covered here.

| Criterion | Level | Conformance | Remarks |
| --- | --- | --- | --- |
${WCAG20.map((c) => acrRow(r, c)).map((a) => `| ${a.sc} ${md(a.name)} | ${a.level} | ${a.status} | ${md(a.note)} |`).join('\n')}
`;
}
