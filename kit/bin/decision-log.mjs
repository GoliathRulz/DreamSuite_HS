#!/usr/bin/env node
// Flow: Normalize decisions and append the supporting evidence in column order.
// Works with: the harness runner and its project configuration.
// harness/bin/decision-log.mjs - A DECISION TRAIL FOR LONG AND UNATTENDED WORK (rule W-18, after pstack's
// "show me your work"). One tab-separated row per decision: when, the phase, what was decided, why, a pointer to the
// evidence (a run, a commit, a log line; never prose), and the result. A reviewer who did not do the work reads the
// trail instead of the whole session, which costs a fraction of the tokens.
//
// Rows are only ever added. A wrong row is never edited or removed: add a row that supersedes it ("supersedes <ts>")
// with what really happened. A cell is one line with no tab, and one that starts with = + - or @ gets a leading ' so
// a spreadsheet opening the file never runs it as a formula. The trail lives under .harness/decisions/ (kept out of
// git) unless a reviewer needs it committed.
//
//   node harness/bin/decision-log.mjs add <file> <phase> <decision> <why> <evidence> <result>
//   node harness/bin/decision-log.mjs check <file>       every row has its six cells and a time; exit 1 if not
//   node harness/bin/decision-log.mjs tail <file> [n]    the last n rows (10), for a catch-up
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Ordered fields recorded for each decision.
export const COLUMNS = ['ts', 'phase', 'decision', 'why', 'evidence', 'result'];
// Column labels written before the first record.
export const HEADER = COLUMNS.join('\t');
// Length limit for one decision field.
export const MAX_CELL = 500;

/** One cell made safe: one line, no tab, capped, and never read as a formula. */
export function cell(v) {
  let s = String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > MAX_CELL) s = s.slice(0, MAX_CELL - 1) + '…';
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/** The row for a decision, stamped now (or at `at`). */
export function row(fields, at = new Date()) {
  return [at.toISOString(), ...fields.slice(0, 5).map(cell), ...Array(Math.max(0, 5 - fields.length)).fill('')].join('\t');
}

/** Add a row; the header is written first when the file is new. Appends only. */
export function add(file, fields, at) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  try { fs.writeFileSync(file, HEADER + '\n', { flag: 'wx' }); } catch (err) { if (err.code !== 'EEXIST') throw err; }
  const line = row(fields, at);
  fs.appendFileSync(file, line + '\n');
  return line;
}

/** The faults in a trail's text: [] when every row is whole. */
export function problems(text) {
  const lines = String(text || '').split('\n').filter((l) => l.length);
  const out = [];
  if (lines[0] !== HEADER) out.push('line 1 is not the header: ' + HEADER.replace(/\t/g, ' | '));
  lines.slice(1).forEach((l, i) => {
    const c = l.split('\t');
    if (c.length !== COLUMNS.length) out.push(`line ${i + 2} has ${c.length} cells, not ${COLUMNS.length}`);
    else if (Number.isNaN(Date.parse(c[0]))) out.push(`line ${i + 2} has no time in its first cell`);
    else if (!c[2]) out.push(`line ${i + 2} records no decision`);
  });
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, file, ...rest] = process.argv.slice(2);
  if (cmd === 'add' && file && rest.length >= 1) console.log(add(file, rest));
  else if (cmd === 'check' && file) {
    const p = problems(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
    console.log(p.length ? p.join('\n') : 'The trail is whole.');
    process.exit(p.length ? 1 : 0);
  } else if (cmd === 'tail' && file) {
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    console.log([lines[0], ...lines.slice(1).slice(-(Number(rest[0]) || 10))].join('\n'));
  } else {
    console.error('usage: node harness/bin/decision-log.mjs add <file> <phase> <decision> <why> <evidence> <result> | check <file> | tail <file> [n]');
    process.exit(2);
  }
}
