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
// Personal progress is self-reported. It cannot grant a role or authorize a release.
export async function learning(s, a) {
  const action = a.action || 'view';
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
