#!/usr/bin/env node
// Flow: Inspect recorded lessons for missing information and overdue reviews.
// Works with: the harness runner and its project configuration.
// lessons-check.mjs - keeps a lessons file usable: short, current and checked (this project's lesson DC-11, the
// kit's rule D-12).
//
// The three weak spots it closes:
// 1. Size. A lessons file that only grows becomes more than a session can read (one reached 590 KB). A lesson holds
// its rule, why
//      and what holds it, at most CAP characters; its history goes to a linked file. A session reads the short index
//      (docs/lessons/INDEX.md, made by this tool) and then only its own area.
//   2. Staleness. A lesson that names a check or a file that no longer exists is red, here, in every run.
//   3. Lessons with no check. Each has a due date in docs/lessons/REVIEWS.md; the Friday cleanup re-checks the ones
//      due (`--due`), writes a check where it can, and moves the date on. A due review is said in every run; only the
//      weekly `--due` run fails on it, so no pull request is held up by a lesson it did not touch.
// Lessons that broke the size or "what holds it" rule before this tool are listed in docs/lessons/BACKLOG.json, and
// the weekly cleanup works the list down; a listed lesson that now complies must leave the list.
//
// Usage: node tools/lessons-check.mjs [--write] [--due] [--file docs/LESSONS-LEARNED.md] [--dir docs/lessons]
// [--root .]
// --write  rewrite docs/lessons/INDEX.md (and add a REVIEWS.md line, due in 28 days, for any unchecked lesson
// missing one)
//   --due    exit 1 when a review is due (the weekly cleanup)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CAP = 1600;              // characters in one lesson, from its "- **ID." to its end
// Review interval for recorded project lessons.
export const REVIEW_DAYS = 28;

/** The lessons of a lessons file: [{ id, title, body, line }] in file order. Both forms: "- **CI-7. Title.** ..." and
 *  "### WP-13: Title". A lesson runs to the next lesson, the next heading or a blank line followed by a heading. */
export function parseLessons(text) {
  // Windows checkouts use CRLF; a trailing CR must not hide headings from the anchored parser (D-12).
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let cur = null;
  const close = () => { if (cur) { cur.body = cur.body.replace(/\s+$/, ''); out.push(cur); cur = null; } };
  lines.forEach((l, i) => {
    const b = /^- \*\*([A-Z]{1,6}-\d+[a-z]?)\.\s*(.*)$/.exec(l);
    const h = /^#{2,4} ([A-Z]{1,6}-\d+[a-z]?)[:.]\s*(.*)$/.exec(l);
    if (b || h) {
      close();
      const m = b || h;
      const title = (b ? (/^(.*?)\*\*/.exec(m[2]) || [, m[2]])[1] : m[2]).trim().replace(/\.$/, '');
      cur = { id: m[1], title, body: l, line: i + 1 };
      return;
    }
    if (/^#/.test(l)) { close(); return; }
    if (cur) cur.body += '\n' + l;
  });
  close();
  return out;
}

const merged = (l) => /^- \*\*[A-Z]{1,6}-\d+[a-z]?\. Merged into /.test(l.body);
/** What holds a lesson: the text after its *Held by:*, or null. */
export const heldBy = (l) => { const m = /\*Held\s+by:?\*:?\s*([\s\S]*?)(?:\*Merged in|\*Seen again|$)/.exec(l.body); return m ? m[1].trim() : null; };
/** The checks and repository files a lesson names as what holds it. A name followed by "once #N merges" is not yet
 * due. */
export function namedHolders(held) {
  const text = String(held || '').replace(/`[^`]*`\s*(?:\(|,)?\s*once #\d+ merges/g, '');
  const checks = [...new Set([...text.matchAll(/(?<![\w-])(check:[a-z0-9]+(?:[:-][a-z0-9]+)*)/g)].map((m) => m[1]))];
  const files = [...new Set([...text.matchAll(/`((?:tools|server|js|docs|apps|harness|scripts|\.github)\/[^`\s]+?)`/g)]
    .map((m) => m[1].replace(/[.,;:)]+$/, '')).filter((f) => !/[*<>{}]/.test(f)))];
  return { checks, files };
}
/** A lesson is checked when what holds it names a check or a test file; otherwise only a document or a habit does. */
export const isChecked = (held) => { const n = namedHolders(held); return n.checks.length > 0 || n.files.some((f) => /(^|\/)(verify-|check-)|selftest|\.test\./.test(f)); };

/** One line a lesson in the index. */
const indexLine = (l) => `- ${l.id} ${isChecked(heldBy(l)) ? '[check]' : heldBy(l) ? '[doc]' : '[none]'} ${l.title.length > 110 ? l.title.slice(0, 107) + '...' : l.title}`;
/** The index: one line a lesson, grouped by area in the order areas first appear, ids in number order. */
export function makeIndex(lessons, source) {
  const areas = [];
  const by = new Map();
  for (const l of lessons) { const a = l.id.split('-')[0]; if (!by.has(a)) { by.set(a, []); areas.push(a); } by.get(a).push(l); }
  const num = (id) => Number(/-(\d+)/.exec(id)[1]) + (/[a-z]$/.test(id) ? 0.5 : 0);
  let out = `# Lessons: the index\n\nMade by \`node tools/lessons-check.mjs --write\` from \`${source}\`; do not edit it by hand. One line a lesson:\nits id, what holds it ([check] a check runs it, [doc] only a document or a habit, [none] nothing named yet) and its\nrule. Read your area here, then the full text of the lessons you need (search the file for "**ID.").\n`;
  for (const a of areas) {
    out += `\n## ${a}\n\n`;
    for (const l of by.get(a).sort((x, y) => num(x.id) - num(y.id))) out += indexLine(l) + '\n';
  }
  return out;
}

/** REVIEWS.md: "- ID due YYYY-MM-DD" lines. */
export function readReviews(text) {
  const m = new Map();
  for (const r of String(text || '').matchAll(/^- ([A-Z]{1,6}-\d+[a-z]?) due (\d{4}-\d{2}-\d{2})\s*$/gm)) m.set(r[1], r[2]);
  return m;
}

/** Everything wrong with a lessons file. ctx: { scripts: Set, exists(file), backlog: { oversize: [], noHeldBy: [] },
 *  reviews: Map, today: 'YYYY-MM-DD', index: string|null, source }. { problems: [], due: [], dupes: [] } */
export function audit(text, ctx) {
  const lessons = parseLessons(text);
  const problems = [], due = [];
  const seen = new Map();
  for (const l of lessons) seen.set(l.id, (seen.get(l.id) || 0) + 1);
  const dupes = [...seen].filter(([, n]) => n > 1).map(([id]) => id);
  for (const id of dupes) problems.push(`${id} is used by ${seen.get(id)} lessons: one keeps it, the others take the next free number`);
  const live = lessons.filter((l) => !merged(l));
  const ids = new Set(lessons.map((l) => l.id));
  const over = new Set(ctx.backlog.oversize || []), nohold = new Set(ctx.backlog.noHeldBy || []);
  for (const l of live) {
    const held = heldBy(l);
    if (l.body.length > CAP && !over.has(l.id)) problems.push(`${l.id} is ${l.body.length} characters, over ${CAP}: keep the rule, why and what holds it, and move the history to docs/lessons/history/${l.id}.md with a link`);
    if (l.body.length <= CAP && over.has(l.id)) problems.push(`${l.id} is within ${CAP} characters now: take it off the oversize list in docs/lessons/BACKLOG.json`);
    if (!held && !nohold.has(l.id)) problems.push(`${l.id} does not say what holds it: end it with *Held by:* the check, file or convention that does`);
    if (held && nohold.has(l.id)) problems.push(`${l.id} says what holds it now: take it off the noHeldBy list in docs/lessons/BACKLOG.json`);
    const n = namedHolders(held);
    for (const c of n.checks) if (!ctx.scripts.has(c)) problems.push(`${l.id} is held by ${c}, which package.json no longer has: name the check that holds it now`);
    for (const f of n.files) if (!ctx.exists(f)) problems.push(`${l.id} is held by ${f}, which is not in the repository: name what holds it now`);
    if (!isChecked(held)) {
      const d = ctx.reviews.get(l.id);
      if (!d) problems.push(`${l.id} has no check, so it needs a review date: run node tools/lessons-check.mjs --write`);
      else if (d <= ctx.today) due.push(`${l.id} (due ${d})`);
    }
  }
  for (const m of String(text).matchAll(/^- \*\*([A-Z]{1,6}-\d+[a-z]?), seen again/gm)) problems.push(`a note on ${m[1]} stands on its own in another lesson's place: put it inside ${m[1]} as a *Seen again* line`);
  for (const id of [...over, ...nohold]) if (!ids.has(id)) problems.push(`docs/lessons/BACKLOG.json lists ${id}, which the lessons file does not have`);
  for (const id of ctx.reviews.keys()) if (!ids.has(id)) problems.push(`docs/lessons/REVIEWS.md lists ${id}, which the lessons file does not have`);
  if (ctx.index !== null && ctx.index !== makeIndex(lessons, ctx.source)) problems.push('docs/lessons/INDEX.md is not current: run node tools/lessons-check.mjs --write');
  return { problems, due, dupes, lessons: live.length };
}

const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
  // Project root containing lesson sources.
  const ROOT = path.resolve(arg('--root', path.join(path.dirname(fileURLToPath(import.meta.url)), '..')));
  // Location of the lesson text to check.
  const SRC = arg('--file', 'docs/LESSONS-LEARNED.md'), REL = arg('--dir', 'docs/lessons'), DIR = path.join(ROOT, REL);
  const read = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (err) { return null; } };
  const text = read(SRC);
  const today = new Date().toISOString().slice(0, 10);
  const scripts = new Set(Object.keys(JSON.parse(read('package.json')).scripts || {}));
  const backlog = JSON.parse(read(REL + '/BACKLOG.json') || '{}');
  let reviewsText = read(REL + '/REVIEWS.md') || '';
  const reviews = readReviews(reviewsText);
  if (process.argv.includes('--write')) {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(path.join(DIR, 'INDEX.md'), makeIndex(parseLessons(text), SRC));
    const add = parseLessons(text).filter((l) => !merged(l) && !isChecked(heldBy(l)) && !reviews.has(l.id));
    if (add.length) {
      reviewsText = reviewsText.replace(/\s*$/, '\n') + add.map((l) => `- ${l.id} due ${addDays(today, REVIEW_DAYS)}`).join('\n') + '\n';
      fs.writeFileSync(path.join(DIR, 'REVIEWS.md'), reviewsText);
      for (const l of add) reviews.set(l.id, addDays(today, REVIEW_DAYS));
    }
  }
  const r = audit(text, { scripts, exists: (f) => fs.existsSync(path.join(ROOT, f)), backlog, reviews, today, index: read(REL + '/INDEX.md') ?? '', source: SRC });
  const backlogSize = (backlog.oversize || []).length + (backlog.noHeldBy || []).length;
  console.log(`\nThe lessons file: ${r.lessons} lessons, ${Math.round(text.length / 1024)} KB; backlog ${(backlog.oversize || []).length} over ${CAP} characters, ${(backlog.noHeldBy || []).length} saying nothing holds them; ${r.due.length} review${r.due.length === 1 ? '' : 's'} due.`);
  if (r.due.length) console.log(`  due for review (the Friday cleanup): ${r.due.slice(0, 20).join(', ')}${r.due.length > 20 ? ', ...' : ''}`);
  for (const p of r.problems) console.log('  FAIL ' + p);
  if (!r.problems.length) console.log(`  ok   every lesson that names a check or file names one that exists, none outside the backlog is over ${CAP} characters or says nothing holds it, the index is current${backlogSize ? '' : ', and the backlog is empty'}`);
  process.exit(r.problems.length || (process.argv.includes('--due') && r.due.length) ? 1 : 0);
}
