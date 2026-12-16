/**
 * s508-loop.mjs - the Section 508 gate's fix loop, tick list and lessons. Produced by the Harness Kit.
 *
 * After each run: every Required finding is sorted as mechanical (an AI may fix it: a missing language, a focus
 * ring, a landmark) or judgment (a person decides: the words of alt text or a label, a brand colour, captions,
 * motion). fix-contract.md hands the mechanical ones to the AI with their fix hints; a finding still there after two
 * fix runs, and every judgment one, waits for a person. A finding that was there and is gone becomes a proposed
 * pre-check row (s508-proposed.json in the project), which a person approves by naming it in the config's
 * section508.precheck; s508-lint.mjs then catches it in the changed files before anything runs. The manual list is
 * ticked per build in s508-manual.json, with who ticked and when.
 * Flow: s508-run.mjs run -> update(out, results, project) -> fix-contract.md, attempts.json, s508-proposed.json;
 *   s508-run.mjs tick -> s508-manual.json.
 * Works with: s508-run.mjs, s508-lint.mjs, s508-report.mjs (MANUAL), RULES.md.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { MANUAL } from './s508-report.mjs';

// axe-core rules whose fix is mechanical: an AI may make it without a person deciding words, colours or meaning.
export const MECHANICAL = new Set(['html-has-lang', 'html-lang-valid', 'valid-lang', 'bypass', 'region', 'landmark-one-main', 'landmark-unique', 'list', 'listitem', 'definition-list', 'dlitem', 'duplicate-id', 'duplicate-id-active', 'duplicate-id-aria', 'meta-viewport', 'meta-refresh', 'scrollable-region-focusable', 'nested-interactive', 'aria-allowed-attr', 'aria-required-attr', 'aria-required-children', 'aria-required-parent', 'aria-valid-attr', 'aria-valid-attr-value', 'aria-hidden-focus', 'frame-title', 'th-has-data-cells', 'td-headers-attr']);
// The gate's own rules an AI may fix by itself: a focus ring and a reachable control.
const MECHANICAL_GATE = new Set(['S508-FOCUS', 'S508-KEY-REACH', 'S508-KEY-TRAP']);
// axe-core rules the pre-check (s508-lint.mjs) can catch in a changed file before any run.
export const LINTABLE = new Set(['image-alt', 'button-name', 'label', 'html-has-lang', 'link-name', 'input-image-alt']);
// Fix runs a mechanical finding gets before it waits for a person.
const TRIES = 2;

// A finding's identity across runs: the same rule on the same element of the same screen.
export const keyOf = (f) => [f.rule, f.axe || '', f.screen, f.size, f.target || ''].join('|');
// Mechanical or judgment, for one finding.
export const kindOf = (f) => (f.axe ? MECHANICAL.has(f.axe) : MECHANICAL_GATE.has(f.rule)) ? 'mechanical' : 'judgment';
// Reads a JSON file, or the fallback when it is missing or broken.
function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

// Writes the fix contract, counts the tries and proposes pre-check rows; returns what it did.
export function update(out, results, project, previous) {
  const now = results.findings.filter((f) => f.tier === 'required' && !f.accepted);
  const tries = readJson(join(out, 'attempts.json'), {});
  const next = {};
  for (const f of now) next[keyOf(f)] = (tries[keyOf(f)] || 0) + 1;
  writeFileSync(join(out, 'attempts.json'), JSON.stringify(next, null, 2));
  const forAi = now.filter((f) => kindOf(f) === 'mechanical' && next[keyOf(f)] <= TRIES);
  const forPerson = now.filter((f) => !forAi.includes(f));
  const line = (f) => `- [ ] ${f.rule}${f.axe ? ' (' + f.axe + ')' : ''}, WCAG ${f.sc || '-'}, ${f.screen} at ${f.size}: ${f.what}. Where: \`${f.target || '-'}\`. Fix: ${f.fix || 'see the rule'}${next[keyOf(f)] > 1 ? ' (fix run ' + next[keyOf(f)] + ')' : ''}`;
  writeFileSync(join(out, 'fix-contract.md'), `# Section 508 fix contract, run ${results.runId}

For the AI: fix only the items under "Fix these", then run the gate again with --only-failed. Do not change words,
colours or media yourself: those wait for a person. An item still here after ${TRIES} fix runs moves to the person.

## Fix these

${forAi.length ? forAi.map(line).join('\n') : 'Nothing.'}

## Waits for a person

${forPerson.length ? forPerson.map((f) => line(f) + (kindOf(f) === 'mechanical' ? ' (still here after ' + TRIES + ' fix runs)' : ' (judgment)')).join('\n') : 'Nothing.'}
`);
  // Fixed since the last run: propose a pre-check row for each rule the lint can catch.
  const fixed = previous ? previous.findings.filter((p) => p.tier === 'required' && !p.accepted && !now.some((f) => keyOf(f) === keyOf(p))) : [];
  const propFile = join(project, 's508-proposed.json');
  const proposed = readJson(propFile, { rows: [] });
  let added = 0;
  for (const f of fixed) {
    if (!f.axe || !LINTABLE.has(f.axe) || proposed.rows.some((r) => r.rule === f.axe)) continue;
    proposed.rows.push({ rule: f.axe, sc: f.sc, why: f.what + ' (fixed on ' + f.screen + ' in run ' + results.runId + ')', state: 'proposed', approve: 'add "' + f.axe + '" to section508.precheck in the config' });
    added++;
  }
  if (added) writeFileSync(propFile, JSON.stringify(proposed, null, 2));
  return { forAi: forAi.length, forPerson: forPerson.length, fixed: fixed.length, proposed: added };
}

// Ticks one item of the manual list for this build, with who and when; returns the build's ticks.
export function tick(project, build, n, by) {
  if (!build) throw new Error('tick needs the build under test (config build, or --build)');
  const i = Number(n) - 1;
  if (!(i >= 0 && i < MANUAL.length)) throw new Error('tick takes 1 to ' + MANUAL.length);
  if (!by || by === true) throw new Error('tick needs --by "<who checked it>"');
  const file = join(project, 's508-manual.json');
  const all = readJson(file, {});
  all[build] = all[build] || {};
  all[build][i + 1] = { by: String(by).slice(0, 80), at: new Date().toISOString() };
  writeFileSync(file, JSON.stringify(all, null, 2));
  return all[build];
}

// The ticks recorded for one build (empty when none).
export function ticks(project, build) {
  const file = join(project, 's508-manual.json');
  return existsSync(file) ? readJson(file, {})[build] || {} : {};
}
