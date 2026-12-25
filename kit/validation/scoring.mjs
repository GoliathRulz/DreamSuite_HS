/**
 * scoring.mjs - THE VALIDATION STANDARD as code: how a validation report's items become three area scores (security,
 * function, accessibility), an overall score and green or red, the same way in every project, the Admin included.
 * Produced by the Harness Kit. Pure functions: no files, no network.
 *
 * The rules (README.md says them in words):
 *   - Only a pass counts as passed. A skipped test, a test from an older build ("old") and a failed test
 *     are not passed.
 *   - A failed item with an approved exception that has not run out is "excepted": still not passed, so the score stays
 *     honest, but it no longer turns the area red. An item marked noException (a leaked key, a way round sign-in, a
 *     failed installer signature) can never be excepted.
 *   - An area is red while any failed Critical or High item is open (not excepted), whatever its score.
 *   - The overall score is the lowest of the three areas; overall is red when any area is red.
 *   - "info" items are listed but never scored.
 *
 * Flow: validate.mjs -> items -> score(items, exceptions) -> report.scores; the Admin calls score() again with the
 * exceptions it holds. Works with: validate.mjs, README.md, selftest/run.mjs.
 */

/** The three areas, in the order they are shown. */
export const AREAS = ['security', 'function', 'a11y'];
/** Each area's name for people. */
export const AREA_NAMES = { security: 'Security', function: 'Bugs and functionality', a11y: 'Section 508' };
/** Risk levels, most serious first. */
export const RISKS = ['critical', 'high', 'medium', 'low', 'info'];
/** What a test came to. */
export const OUTCOMES = ['pass', 'fail', 'skipped', 'old'];

/** True when an exception is approved and has not run out on the given day (YYYY-MM-DD, today by default). */
export function activeException(x, day = new Date().toISOString().slice(0, 10)) {
  return !!(x && x.state === 'approved' && /^\d{4}-\d{2}-\d{2}$/.test(String(x.ends || '')) && x.ends >= day);
}

/**
 * Scores items: { areas: { security|function|a11y: { score, passed, counted, open, excepted, color } }, overall,
 * color, withExceptions }. `exceptions` is a list of { key, state, ends }; only active ones count.
 */
export function score(items, exceptions = [], day) {
  const excepted = new Set(exceptions.filter((x) => activeException(x, day)).map((x) => x.key));
  const areas = {};
  for (const a of AREAS) {
    const mine = (items || []).filter((i) => i.area === a && i.risk !== 'info');
    let passed = 0;
    let open = 0;
    let exc = 0;
    let serious = 0;
    for (const i of mine) {
      if (i.outcome === 'pass') {
        passed++;
        continue;
      }
      if (i.outcome === 'fail' && !i.noException && excepted.has(i.key)) {
        exc++;
        continue;
      }
      open++;
      if (i.outcome === 'fail' && (i.risk === 'critical' || i.risk === 'high')) serious++;
    }
    const s = mine.length ? Math.floor((passed * 100) / mine.length) : null;
    areas[a] = { score: s, passed, counted: mine.length, open, excepted: exc, color: serious || s === null ? 'red' : 'green' };
    if (s === null) areas[a].why = 'nothing was tested in this area';
    else if (serious) areas[a].why = serious + ' open Critical or High ' + (serious === 1 ? 'finding' : 'findings');
  }
  const scores = AREAS.map((a) => areas[a].score).filter((x) => x !== null);
  const overall = scores.length === AREAS.length ? Math.min(...scores) : null;
  const red = AREAS.some((a) => areas[a].color === 'red');
  return { areas, overall, color: red ? 'red' : 'green', withExceptions: AREAS.some((a) => areas[a].excepted > 0) };
}

/** Whether an exception may be asked for an item: never for a noException item or one that did not fail. */
export function mayExcept(item) {
  if (!item || item.outcome !== 'fail') return 'only a failed test can have an exception';
  if (item.noException) return 'this kind of finding (a leaked key, a way round sign-in or a failed installer signature) is never excepted: it is fixed';
  return '';
}
