// Optional personal bookmarks live only on the learner's own authenticated Admin.
// Flow: accept bounded numbers, merge a bookmark or forget one course, always scope to the session.
// Works with: routes.mjs, db.mjs and public/learning.js.
import { q } from './db.mjs';
const invalid = () => Object.assign(new Error('Use the progress code shown in My learning.'), { status: 400 });
// Never accept a name, account selector, answer, URL or arbitrary text.
export function bookmark(input) {
  if (
    Object.keys(input).some((k) => !['code', 'action'].includes(k)) ||
    typeof input.code !== 'string' ||
    input.code.length > 22
  )
    throw invalid();
  const match = /^DU1-([1-9]|1[0-9]|2[012]|101|201|202)-(0|[1-9]|1[0-9]|20)-([0-7])-([01])$/.exec(input.code);
  if (!match || match[0] !== input.code) throw invalid();
  const [course, lesson, step, done] = match.slice(1).map(Number);
  const limit = [18, 20, 21, 22].includes(course) ? 6 : course === 19 ? 7 : 0;
  if (step > limit || (lesson && step) || (lesson && course >= 101) || (done && step !== limit)) throw invalid();
  return [course, lesson, step, !!done];
}
// Only a fixed caption choice can cross the account boundary.
export function caption(input) {
  if (
    input.action !== 'captions' ||
    Object.keys(input).some((k) => !['action', 'value'].includes(k)) ||
    !['default', 'off', 'en', 'es', 'zh-Hans', 'zh-Hant', 'ja', 'ko'].includes(input.value)
  )
    throw invalid();
  return input.value;
}
// An in-progress course already has a resume link. Recommend something new.
export function suggestion(items) {
  const started = new Set(items.map((item) => item.course));
  return [101, ...Array.from({ length: 22 }, (_, i) => i + 1), 201, 202].find((id) => !started.has(id)) ?? null;
}
// Store a preference only on request. Reset removes it completely.
async function profile(id, a) {
  if (a.action === 'captions') {
    const value = caption(a);
    if (value === 'default') await q('DELETE FROM learning_captions WHERE account=$1', [id]);
    else
      await q(
        'INSERT INTO learning_captions(account,language) VALUES($1,$2) ON CONFLICT(account) DO UPDATE SET language=EXCLUDED.language',
        [id, value],
      );
  } else if (Object.keys(a).length !== 1) throw invalid();
  const result = await q('SELECT language FROM learning_captions WHERE account=$1', [id]);
  const items = await q('SELECT course,lesson,step,done FROM course_progress WHERE account=$1 ORDER BY course', [id]);
  return { items, captions: result[0]?.language ?? 'default', next: suggestion(items) };
}
// Personal progress is self-reported. It cannot grant a role or authorize a release.
export async function learning(s, a) {
  const action = a.action || 'view';
  if (action === 'captions' || action === 'profile') return profile(s.id, a);
  if (action === 'save') {
    const fields = bookmark(a);
    await q(
      `INSERT INTO course_progress(account,course,lesson,step,done) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(account,course) DO UPDATE SET lesson=EXCLUDED.lesson,step=EXCLUDED.step,
 done=course_progress.done OR EXCLUDED.done`,
      [s.id, ...fields],
    );
  } else if (action === 'forget') {
    const [course] = bookmark(a);
    await q('DELETE FROM course_progress WHERE account=$1 AND course=$2', [s.id, course]);
  } else if (action !== 'view' || Object.keys(a).some((k) => k !== 'action')) throw invalid();
  return q('SELECT course,lesson,step,done FROM course_progress WHERE account=$1 ORDER BY course', [s.id]);
}
