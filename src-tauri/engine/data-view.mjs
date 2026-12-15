// data-view.mjs - DreamSuite's Data page (Missions plan step 5): what the mission's run book holds and a read-only look
// at its runs. Read only: it reads the project's run book (.harness-console/console.json) and this machine's own run
// log (.harness/runs.jsonl, every precheck writes a line there even when nothing is sent to a console), cleans every
// run with the kit's own cleanRun, drops a local line the book already holds (same ref), then counts and filters. Compiled into the app; run with the bundled Node after the kit passes its
// manifest check:
//
//   node --input-type=module -e <this file> <kit folder> <project folder> <query JSON>
//
// The query is checked in Rust first (fixed words, short text, a page number). Prints one line of JSON. Key records
// are counted, never shown.
// Flow: lib.rs data_view runs it in the mission folder; ui/data.js draws the counts and the table.
// Works with: lib.rs (data_view), kit/console/book.mjs (cleanRun), ui/data.js.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [kit, target, qText] = process.argv.slice(1);
const B = await import(pathToFileURL(path.join(kit, 'console', 'book.mjs')).href);
const q = JSON.parse(qText || '{}');
const file = path.join(target, '.harness-console', 'console.json');
let book = { runs: [], deploys: [], keys: [] };
let found = false;
let bytes = 0;
try {
  bytes = fs.statSync(file).size;
  const b = JSON.parse(fs.readFileSync(file, 'utf8'));
  found = true;
  book = {
    runs: Array.isArray(b.runs) ? b.runs : [],
    deploys: Array.isArray(b.deploys) ? b.deploys : [],
    keys: Array.isArray(b.keys) ? b.keys : [],
  };
} catch (err) {
  /* no book yet */
}
const runs = [];
let dropped = 0;
for (const r of book.runs) {
  const c = B.cleanRun(r);
  if (c.ok) runs.push(c.run);
  else dropped += 1;
}
// This machine's own log: the newest 2,000 lines of at most 8 MB; a run the book already holds is counted once.
const seen = new Set(book.runs.map((r) => r && r.ref).filter(Boolean));
let local = 0;
try {
  const lf = path.join(target, '.harness', 'runs.jsonl');
  const st = fs.lstatSync(lf);
  if (st.isFile() && st.size <= 8 * 1024 * 1024) {
    for (const line of fs.readFileSync(lf, 'utf8').split('\n').filter(Boolean).slice(-2000)) {
      let r = null;
      try {
        r = JSON.parse(line);
      } catch (err) {
        dropped += 1;
        continue;
      }
      if (r && r.ref && seen.has(r.ref)) continue;
      const c = B.cleanRun(r);
      if (c.ok) {
        runs.push(c.run);
        local += 1;
        found = true;
      } else dropped += 1;
    }
  }
} catch (err) {
  /* no local log yet */
}
runs.sort((a, b) => String(b.started).localeCompare(String(a.started)));

// Counts one field's values across the runs.
const count = (key) =>
  runs.reduce((m, r) => {
    m[r[key]] = (m[r[key]] || 0) + 1;
    return m;
  }, {});
const text = String(q.text || '').toLowerCase();
// True when a run matches the query's kind, result, place and text.
const keep = (r) =>
  (!q.kind || q.kind === 'all' || r.kind === q.kind) &&
  (!q.result || q.result === 'all' || r.result === q.result) &&
  (!q.place || q.place === 'all' || r.place === q.place) &&
  (!text ||
    [r.git.branch, r.git.subject, String(r.git.pr || ''), r.git.commit, ...r.suites.map((s) => s.s)].some((v) =>
      String(v).toLowerCase().includes(text),
    ));
const hits = runs.filter(keep);
const per = 25;
const page = Math.max(0, Math.min(Number(q.page) || 0, Math.floor(Math.max(hits.length - 1, 0) / per)));
const rows = hits.slice(page * per, page * per + per).map((r) => ({
  started: r.started,
  kind: r.kind,
  place: r.place,
  result: r.result,
  seconds: r.seconds,
  branch: r.git.branch,
  subject: r.git.subject,
  pr: r.git.pr,
  commit: r.git.commit.slice(0, 7),
  machine: r.where.machine,
  suites: r.suites.length,
  failed: r.suites
    .filter((s) => s.r === 'fail')
    .map((s) => s.s)
    .slice(0, 8),
}));
console.log(
  JSON.stringify({
    found,
    bytes,
    runs: runs.length,
    local,
    dropped,
    deploys: book.deploys.length,
    keys: book.keys.length,
    oldest: runs.length ? runs[runs.length - 1].started : null,
    newest: runs.length ? runs[0].started : null,
    byKind: count('kind'),
    byResult: count('result'),
    byPlace: count('place'),
    matches: hits.length,
    page,
    pages: Math.max(1, Math.ceil(hits.length / per)),
    rows,
  }),
);
