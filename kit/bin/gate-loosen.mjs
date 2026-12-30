#!/usr/bin/env node
// Flow: Inspect changes to required checks and identify reduced coverage.
// Works with: the harness runner and its project configuration.
// harness/bin/gate-loosen.mjs - A CHANGE THAT LOOSENS A GATE IS NAMED BEFORE ITS LABEL (rule P-29).
//
// The one who wants green is the one who wrote the change, so a raised time limit, a skipped test, a new exemption or a
// suite taken out of the list must never ride in unseen. This reads the branch's diff against its base and names every
// change of those kinds. When it names one, the branch must also add one line, anywhere in its diff (the handoff, the
// change notes, the pull request template's copy), in this shape:
//
//   Gate loosening OK: owner <who, when, where they said it>; reviewed by <an agent or person who did not write it>
//
// It is a tripwire, not a lock: the author can type that line, so the owner's own label, given after reading it, stays
// the control. What it buys is that no loosening reaches that moment unnamed. It reads git only and changes nothing.
//
// node harness/bin/gate-loosen.mjs [--base <ref>] [--gate-paths <prefix>,<prefix>]   exit 0: nothing loosened, or
// each one is OK'd; 1: one is not
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const OK_LINE = /Gate loosening OK:\s*owner\s+[^<\s].*;\s*reviewed by\s+[^<\s]/i;   // a template line ("<who>") is never an OK
// This file names the markers it looks for, so its own lines are never read as a loosening.
export const SELF = /(^|\/)bin\/gate-loosen\.mjs$/;
const DOCS = /\.(md|markdown|html?|txt|pdf|png|jpe?g|webp|svg)$/i;
// A marker that turns a check off, or narrows a run to one test, wherever it is added.
const MARKERS = [
  [/\b(?:it|test|describe|context|suite)\.skip\s*\(/, 'a test is skipped'],
  [/\bx(?:it|test|describe)\s*\(/, 'a test is skipped'],
  [/\b(?:it|test|describe)\.only\s*\(/, 'a run is narrowed to one test (.only)'],
  [/\b(?:it|test|describe)\.todo\s*\(/, 'a test is turned into a to-do'],
  [/continue-on-error:\s*true/, 'a workflow step may fail without failing the run'],
  [/^\s*if:\s*(?:false|\$\{\{\s*false\s*\}\})\s*$/, 'a workflow step or job is switched off'],
  [/--passWithNoTests|--pass-with-no-tests/, 'a run passes with no tests'],
  [/eslint-disable/, 'a lint rule is turned off'],
  [/@ts-(?:nocheck|ignore|expect-error)/, 'a type check is turned off'],
  [/#\s*nosec\b|\bnolint\b|#\s*noqa\b/, 'a security or lint finding is silenced'],
  [/\b(?:allow-?list|exempt(?:ion)?s?|waiver)\b/i, 'an allowlist or exemption entry is added'],
];
// A number whose rise loosens a check, and one whose fall does.
const RISE = /time-?out|limit|budget|\bmax|retr(?:y|ies)|tolerance|floor|factor|fresh|stale|grace|allow/i;
const FALL = /\bmin(?:imum)?\b|coverage|threshold|strict/i;
const nums = (s) => (s.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
// A setting's name ("timeout-minutes:", "BUDGET_FACTOR =", "\"freshHours\":") and its numbers with any end comment cut,
// so a value rewritten as an expression ("120" to "${{ x && 180 || 120 }}") is still compared with what it was.
export const keyOf = (l) => { const m = /^\s*(?:export\s+)?(?:const\s+|let\s+|var\s+)?["']?([A-Za-z_][\w.-]*)["']?\s*[:=](?!=)/.exec(l); return m ? m[1] : null; };
const valueNums = (l) => nums(l.replace(/^[^:=]*[:=]/, '').replace(/\s(#|\/\/).*$/, ''));
const shape = (s) => s.replace(/-?\d+(?:\.\d+)?/g, '#').replace(/\s+/g, ' ').trim();

/** The files of a unified diff: [{ file, status, added: [lines], removed: [lines], hunks: [{ removed, added }] }]. */
export function parseDiff(text) {
  const files = [];
  let f = null, h = null;
  for (const line of String(text || '').split('\n')) {
    const g = /^diff --git a\/(.+) b\/(.+)$/.exec(line);
    if (g) { f = { file: g[2], status: 'M', added: [], removed: [], hunks: [] }; files.push(f); h = null; continue; }
    if (!f) continue;
    if (/^deleted file mode/.test(line)) f.status = 'D';
    else if (/^new file mode/.test(line)) f.status = 'A';
    else if (/^@@/.test(line)) { h = { removed: [], added: [] }; f.hunks.push(h); }
    else if (h && line.startsWith('+') && !line.startsWith('+++')) { f.added.push(line.slice(1)); h.added.push(line.slice(1)); }
    else if (h && line.startsWith('-') && !line.startsWith('---')) { f.removed.push(line.slice(1)); h.removed.push(line.slice(1)); }
  }
  return files;
}

// THE GATE'S OWN FILES: the workflows, the harness and its settings, the tests and package.json. A project adds its own
// (its check scripts' folder) with --gate-paths, path prefixes split by commas (no regex on a command line, where a
// Windows shell reads | as a pipe). Only there does a lint marker, an exemption or a raised number
// loosen the line; in the product's code a "max" is a game rule, not a gate (measured on 40 merges: CHANGELOG 1.11.0).
export const GATE_FILES = /^\.github\/|(^|\/)harness\.config\.json$|(^|\/)harness\/|(^|\/)(tests?|__tests__|specs?|checks?)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)package\.json$/;
const SKIPS = 4;   // the first four markers turn a test off wherever it is; the rest count only in the gate's own files
const COMMENT = /^\s*(\/\/|#|\*|\/\*|<!--)/;
const LONG = 400;  // a longer line is generated data (a read map, a word index), never a hand-made loosening

/** The loosenings in a parsed diff, and whether an OK line was added: { found: [{ file, why, line }], ok }. */
export function findLoosening(files, { baseConfig = null, headConfig = null, gateFiles = null } = {}) {
  const found = [];
  let ok = false;
  const isGate = (file) => GATE_FILES.test(file) || (!!gateFiles && gateFiles.test(file));
  for (const f of files) {
    if (f.added.some((l) => OK_LINE.test(l))) ok = true;
    if (SELF.test(f.file)) continue;
    if (f.status === 'D' && /(^|\/)(tests?|specs?|__tests__|checks?)\/|\.(test|spec)\.[cm]?[jt]sx?$/.test(f.file)) found.push({ file: f.file, why: 'a test file is removed', line: '' });
    if (DOCS.test(f.file)) continue;
    const gate = isGate(f.file);
    for (const l of f.added) {
      if (l.length > LONG || COMMENT.test(l)) continue;
      const list = gate ? MARKERS : MARKERS.slice(0, SKIPS);
      for (const [re, why] of list) if (re.test(l)) { found.push({ file: f.file, why, line: l.trim().slice(0, 160) }); break; }
      if (gate && /\.ya?ml$/.test(f.file) && /\|\|\s*true\s*$/.test(l)) found.push({ file: f.file, why: 'a command\'s failure is ignored (|| true)', line: l.trim().slice(0, 160) });
    }
    if (!gate) continue;
    // A line changed only in its numbers, whose key says a rise (or a fall) loosens it.
    for (const h of f.hunks) {
      const short = h.removed.filter((l) => l.length <= LONG);
      const before = new Map(short.map((l) => [shape(l), nums(l)]));
      const byKey = new Map(short.filter(keyOf).map((l) => [keyOf(l), valueNums(l)]));
      for (const l of h.added) {
        if (COMMENT.test(l) || l.length > LONG) continue;
        let up = false, down = false, key = '';
        const was = before.get(shape(l)), k = keyOf(l);
        if (was) {
          const now = nums(l);
          key = l.replace(/-?\d+(?:\.\d+)?/g, ' ');
          up = now.some((n, i) => n > was[i]); down = now.some((n, i) => n < was[i]);
        } else if (k && byKey.has(k) && byKey.get(k).length && valueNums(l).length) {
          const a = Math.max(...byKey.get(k)), b = Math.max(...valueNums(l));
          key = k; up = b > a; down = b < a;
        } else continue;
        if ((up && RISE.test(key)) || (down && FALL.test(key))) found.push({ file: f.file, why: up ? 'a limit is raised' : 'a minimum is lowered', line: l.trim().slice(0, 160) });
      }
    }
  }
  // The harness's own settings: a suite out of the list, out of alwaysRun, newly off the gate, or a pass kept longer.
  if (baseConfig && headConfig) {
    const gone = (k) => (baseConfig[k] || []).filter((s) => !(headConfig[k] || []).includes(s));
    for (const s of gone('suites')) found.push({ file: 'harness.config.json', why: 'a suite is taken out of the gate', line: s });
    for (const s of gone('alwaysRun')) found.push({ file: 'harness.config.json', why: 'a suite no longer runs on every push', line: s });
    for (const s of Object.keys(headConfig.offGate || {})) if (!(s in (baseConfig.offGate || {}))) found.push({ file: 'harness.config.json', why: 'a suite is moved off the gate', line: s });
    if (Number(headConfig.freshHours) > Number(baseConfig.freshHours)) found.push({ file: 'harness.config.json', why: 'a kept pass stays fresh longer', line: `freshHours ${baseConfig.freshHours} to ${headConfig.freshHours}` });
  }
  return { found, ok };
}

/** A test for the path prefixes given as "a/,b/c-": true when a file starts with one of them. */
export function gatePaths(list) {
  const pre = String(list || '').split(',').map((x) => x.trim()).filter(Boolean);
  return { test: (file) => pre.some((x) => file.startsWith(x)) };
}

/** The words for a result. */
export function words({ found, ok }) {
  if (!found.length) return 'No change on this branch loosens a gate.';
  const out = [`${found.length} change(s) on this branch loosen a gate (rule P-29):`];
  for (const x of found) out.push(`  ${x.file}: ${x.why}${x.line ? ': ' + x.line : ''}`);
  out.push(ok ? 'An OK line is on the branch: "Gate loosening OK: owner ...; reviewed by ...". The owner reads it before the label.'
    : 'Each needs the owner\'s go-ahead and a review by someone who did not write it, recorded on the branch as one line:\n  Gate loosening OK: owner <who, when, where>; reviewed by <who>\nor take the loosening out. Never write that line for an owner who has not said it.');
  return out.join('\n');
}

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const configAt = (ref, cwd) => { try { return JSON.parse(ref ? git(['show', ref + ':harness.config.json'], cwd) : fs.readFileSync(path.join(cwd, 'harness.config.json'), 'utf8')); } catch (err) { return null; } };

/** Run against a repository: the result for base...HEAD. */
export function check(cwd, base, gateFiles = null) {
  const mb = git(['merge-base', base, 'HEAD'], cwd).trim();
  const files = parseDiff(git(['diff', '--no-color', '--no-ext-diff', '--unified=0', mb, 'HEAD'], cwd));
  return findLoosening(files, { baseConfig: configAt(mb, cwd), headConfig: configAt('HEAD', cwd), gateFiles });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf('--base');
  const base = i > 0 ? process.argv[i + 1] : 'origin/main';
  const j = process.argv.indexOf('--gate-paths');
  let r;
  try { r = check(process.cwd(), base, j > 0 ? gatePaths(process.argv[j + 1]) : null); } catch (err) { console.error(`gate-loosen: cannot read the diff against ${base}: ${String(err.message || err).split('\n')[0]}`); process.exit(2); }
  console.log(words(r));
  process.exit(r.found.length && !r.ok ? 1 : 0);
}
