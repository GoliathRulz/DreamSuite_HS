#!/usr/bin/env node
// Flow: Find unconditional sleeps following changes to page state or viewport size.
// Works with: the harness runner and its project configuration.
// harness/bin/fixed-wait-scan.mjs - NO FIXED SLEEP AFTER A RESIZE, A NAVIGATION OR AN ANIMATION (rule T-1).
//
// After a page is resized or sent somewhere new, the thing a check reads next (the layout as drawn, the new page's
// parts) is ready when the browser has done the work, not after a set time. A fixed sleep there passes on a quiet
// machine and fails under load: three checks of one project read the screen before it had changed, only under a stress
// run, and cost one release three fixes and four reruns in a night. So a branch may not ADD a sleep within three lines
// after a resize or a navigation (added or already there), nor add a resize or navigation just before a sleep. It
// reads the branch's diff only, so the sleeps already in a project are left for their own fixes (a ratchet): wait for
// the state instead (poll the thing read next, with a deadline, and fail naming what never became true).
// An animation is the same trap in a game's time: a fixed 900 ms sleep for a 0.7 s animation failed only on a loaded
// machine, where the game runs slower than the wall. So a sleep added next to an animation (a call that starts one, or
// the word in the lines or comment around the sleep) is named too: wait for the state it ends in, or wait in the
// game's own time with game-time-wait.mjs.
//
//   node harness/bin/fixed-wait-scan.mjs [--base <ref>]   exit 0: none added; 1: one is; 2: the diff cannot be read
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Scanner path excluded from its own pattern search.
export const SELF = /(^|\/)bin\/fixed-wait-scan\.mjs$/;
// Source files eligible for timing checks.
const CODE = /\.(m?[jt]sx?|cjs|py)$/i;
// Operations that change navigation or viewport dimensions.
export const MOVE = /setDeviceMetricsOverride|setViewportSize|\bsetViewport\s*\(|Page\.navigate|\.goto\s*\(|\.reload\s*\(|Emulation\.setVisibleSize/;
// Patterns identifying fixed duration waits.
export const SLEEP = /\bsleep\s*\(\s*\d|\bwaitForTimeout\s*\(|\bdelay\s*\(\s*\d|new Promise\s*\(\s*\(?\s*\w+\s*\)?\s*=>\s*setTimeout\s*\(\s*\w+\s*,\s*\d|time\.sleep\s*\(/;
// Signals of an animation in progress.
export const ANIM = /\.animate\s*\(|\btweens?\.add\s*\(|\bclipAction\s*\(|\bplayAnim\w*\s*\(|\banimat(e|es|ed|ing|ion|ions)\b|\btweens?\b|\btransitionend\b/i;
// Nearby lines inspected for an unconditional wait.
export const WINDOW = 3;

/** The diff (unified, with context) as files, each a list of hunks, each its new-side lines as { text, added }. */
export function parseDiff(text) {
  const files = [];
  let file = null, hunk = null;
  for (const line of String(text).split('\n')) {
    if (line.startsWith('+++ ')) { const f = line.slice(4).replace(/^b\//, ''); file = f === '/dev/null' ? null : { file: f, hunks: [] }; if (file) files.push(file); hunk = null; continue; }
    if (line.startsWith('--- ') || line.startsWith('diff ') || line.startsWith('index ')) continue;
    if (line.startsWith('@@')) { hunk = []; if (file) file.hunks.push(hunk); continue; }
    if (!hunk) continue;
    if (line.startsWith('+')) hunk.push({ text: line.slice(1), added: true });
    else if (line.startsWith(' ')) hunk.push({ text: line.slice(1), added: false });
  }
  return files;
}

/** Each added fixed sleep that follows a resize or a navigation within WINDOW lines: { file, move, sleep }. */
export function findWaits(files) {
  const found = [];
  for (const f of files) {
    if (!CODE.test(f.file) || SELF.test(f.file)) continue;
    for (const h of f.hunks) {
      for (let i = 0; i < h.length; i++) {
        if (!SLEEP.test(h[i].text)) continue;
        let hit = null;
        for (let j = Math.max(0, i - WINDOW); j < i && !hit; j++) {
          if (MOVE.test(h[j].text) && (h[i].added || h[j].added)) hit = { file: f.file, move: h[j].text.trim().slice(0, 100), sleep: h[i].text.trim().slice(0, 100) };
        }
        // an animation only counts against a sleep the branch adds (the ratchet leaves the old ones to their fixes)
        for (let j = Math.max(0, i - WINDOW); j <= i && !hit; j++) {
          if (h[i].added && ANIM.test(h[j].text)) hit = { file: f.file, move: h[j].text.trim().slice(0, 100), sleep: h[i].text.trim().slice(0, 100), anim: true };
        }
        if (hit) found.push(hit);
      }
    }
  }
  return found;
}

// Describe the timing issues identified by the scanner.
export function words(found) {
  if (!found.length) return 'No fixed sleep is added after a resize, a navigation or an animation.';
  const out = [`${found.length} fixed sleep(s) added after a resize, a navigation or an animation (rule T-1): wait for the state the check reads next instead, with a deadline, and fail naming what never became true; for an animation or a game, wait in the game's own time (game-time-wait.mjs).`];
  for (const x of found) out.push(`  ${x.file}: ${x.move}  ->  ${x.sleep}`);
  return out.join('\n');
}

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
/** Run against a repository: the result for base...HEAD. */
export function check(cwd, base) {
  const mb = git(['merge-base', base, 'HEAD'], cwd).trim();
  return findWaits(parseDiff(git(['diff', '--no-color', '--no-ext-diff', '--unified=' + WINDOW, mb, 'HEAD'], cwd)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf('--base');
  const base = i > 0 ? process.argv[i + 1] : 'origin/main';
  let found;
  try { found = check(process.cwd(), base); } catch (err) { console.error(`fixed-wait-scan: cannot read the diff against ${base}: ${String(err.message || err).split('\n')[0]}`); process.exit(2); }
  console.log(words(found));
  process.exit(found.length ? 1 : 0);
}
