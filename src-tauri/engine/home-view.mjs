// home-view.mjs - DreamSuite's Home summary (Goliath, 2026-12-12: The Line's rocket "moving in relation to one of the
// runs on the line ... the one that was queued up just after the last one that was deployed", and a summary of "how
// many active runs there are; if there are pending failures being addressed and how many; if there are any items that
// need action"). Read only: it reads the project's run book (.harness-console/console.json), cleans every run with the
// kit's own cleanRun, files them under their change with the kit's own builds() and counts what needs the owner with
// the kit's own insights(). Compiled into the app; run with the bundled Node after the kit passes its manifest check:
//
//   node --input-type=module -e <this file> <kit folder> <project folder>
//
// Prints one line of JSON. No book or no run is an honest empty answer (found false, every count zero, no focus).
// Flow: lib.rs runs it with the bundled Node in the mission folder; it prints Home's summary as JSON.
// Works with: lib.rs (home_view), ui/app.js (Home, Mission Control), ui/samstage.js (her catch-up).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [kit, target] = process.argv.slice(1);
const B = await import(pathToFileURL(path.join(kit, 'console', 'book.mjs')).href);
const file = path.join(target, '.harness-console', 'console.json');
let book = { runs: [], deploys: [], keys: [] };
let found = false;
try {
  const b = JSON.parse(fs.readFileSync(file, 'utf8'));
  found = true;
  book = { runs: Array.isArray(b.runs) ? b.runs : [], deploys: Array.isArray(b.deploys) ? b.deploys : [], keys: Array.isArray(b.keys) ? b.keys : [] };
} catch (err) { /* no book yet */ }
const runs = [];
for (const r of book.runs) { const c = B.cleanRun(r); if (c.ok) runs.push(c.run); }
const t = Date.now();
const list = B.builds(runs, book.deploys, t);
const st = B.stats(runs, t);
const needs = B.insights(runs, list, st, book.keys, t);

// Where a change is on the line: the furthest stage the book knows. The book has no record of Ask, Contract or Build,
// so a change with no run yet is not on it; Smoke means live.
function station(b) {
  const s = b.stages;
  if (s.live.light === 'green') return { at: 'smoke', light: 'green', word: 'live' };
  const has = (x) => x.word !== 'none';
  if (has(s.main)) {
    if (s.main.light === 'green') return { at: 'deploy', light: s.live.light, word: s.live.word };
    return { at: 'merge', light: s.main.light, word: s.main.word };
  }
  if (has(s.pr)) return { at: 'gate', light: s.pr.light, word: s.pr.word };
  return { at: 'precheck', light: s.ours.light, word: s.ours.word };
}
// The focus: the oldest change after the newest one that went live (list is newest first). None in flight: the last
// live one, resting at Smoke.
const liveIdx = list.findIndex((b) => b.stages.live.light === 'green');
const after = (liveIdx === -1 ? list : list.slice(0, liveIdx)).filter((b) => b.stages.live.light !== 'green');
const pick = after.length ? after[after.length - 1] : (liveIdx === -1 ? null : list[liveIdx]);
const focus = pick ? Object.assign({ pr: pick.pr, title: String(pick.title).slice(0, 120), since: pick.at }, station(pick)) : null;

// MISSION CONTROL (Goliath, 2026-12-12: "a line per active run ... converge into a space station ... name that main
// build and put the build number"): every change in flight (after the newest live one), oldest first, at most 6, each
// at its furthest station; and the main build: the project's name and the commit of the newest deploy the book holds.
const flights = after.slice().reverse().slice(0, 6).map((b) => Object.assign({ pr: b.pr, title: String(b.title).slice(0, 120), since: b.at }, station(b)));
let name = path.basename(path.resolve(target));
try { const pj = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8')); if (typeof pj.name === 'string' && pj.name.trim()) name = pj.name.trim(); } catch (err) { /* the folder's name */ }
const lastDeploy = book.deploys.length ? book.deploys[book.deploys.length - 1] : null;
const main = { name: name.slice(0, 60), build: lastDeploy && typeof lastDeploy.commit === 'string' ? lastDeploy.commit.slice(0, 7) : null, at: lastDeploy ? lastDeploy.at || null : null, live: list.filter((b) => b.stages.live.light === 'green').length };
// What went live lately, newest first: the Updates card shows these with the app's own updates.
const shipped = list.filter((b) => b.stages.live.light === 'green').slice(0, 5).map((b) => ({ pr: b.pr, title: String(b.title).slice(0, 120), at: b.stages.live.at || b.at }));
const active = runs.filter((r) => r.result === 'running' && t - Date.parse(r.started) <= B.STALE_RUNNING_MS).length;
const inFlight = after.length;
const fixing = list.filter((b) => b.light === 'red').length;
const lastLive = liveIdx === -1 ? null : { title: String(list[liveIdx].title).slice(0, 120), at: list[liveIdx].stages.live.at || list[liveIdx].at };
// THE FAILED-RUN JOURNEY (usability review, 2026-12-12: "a user sees a failed gate on Home, opens the failed check,
// reads the relevant log lines, and follows the cited rule"): the newest failed run, its failed suites with their last
// lines (as the book keeps them, 30 days) and the rule ids those lines name. Key shapes are masked here, before the
// window ever sees them (the same shapes the Security scan looks for, plus private key blocks).
const KEYS = [/\bgh[pos]_[A-Za-z0-9]{36}\b/g, /\bgithub_pat_[A-Za-z0-9_]{60,}\b/g, /\bAKIA[0-9A-Z]{16}\b/g, /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, /\bsk-[A-Za-z0-9_-]{20,}\b/g, /\bre_[A-Za-z0-9_]{20,}\b/g, /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g];
// Masks anything shaped like a key in one log line.
const mask = (line) => KEYS.reduce((l, re) => l.replace(re, '[hidden: looks like a key]'), String(line));
const RULE_ID = /\b[A-Z]{1,3}-\d{1,4}\b/g;
const failRun = runs.filter((r) => r.result === 'fail').sort((a, b) => Date.parse(b.started) - Date.parse(a.started))[0] || null;
const lastFail = failRun ? (() => {
  const suites = (failRun.suites || []).filter((x) => x.r === 'fail').slice(0, 8).map((x) => ({ s: x.s, sec: x.sec ?? null, tail: (x.tail || []).slice(-30).map(mask) }));
  const rules = [...new Set(suites.flatMap((x) => x.tail.join('\n').match(RULE_ID) || []))].slice(0, 12);
  return { kind: failRun.kind, started: failRun.started, seconds: failRun.seconds ?? null, why: failRun.why || '', branch: failRun.git.branch, commit: failRun.git.commit ? String(failRun.git.commit).slice(0, 7) : null,
    subject: failRun.git.subject, pr: failRun.git.pr ?? null, machine: failRun.where.machine, suites, rules };
})() : null;
process.stdout.write(JSON.stringify({
  found, runs: runs.length,
  active, inFlight, fixing,
  needs: { red: needs.filter((n) => n.level === 'red').length, amber: needs.filter((n) => n.level === 'amber').length, all: needs.length },
  items: needs.filter((n) => n.level !== 'grey').slice(0, 5).map((n) => ({ level: n.level, title: String(n.title).slice(0, 200), act: String(n.act).slice(0, 300) })),
  week: { runs: st.week.runs, passRate: st.week.passRate },
  lastLive, focus, flights, main, shipped, lastFail,
}) + '\n');
