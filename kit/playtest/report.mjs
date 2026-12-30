// Flow: Summarize recorded interactions and produce a verdict with supporting evidence.
// Works with: ./memory.mjs.
// harness/playtest/report.mjs - WHAT A RUN FOUND, in words: the verdict, its exit code, the findings, the coverage and
// the numbers, as report.json (what the Admin's Play tests page and the desktop studio read) and report.md (what a
// person reads), in the run's folder.
//
// VERDICTS AND EXIT CODES (Autopilot's codes, kept so a script can tell them apart):
//   explore, test   0 the run finished (what it found is in the findings), 1 it could not run
//   verify          0 confirmed, 2 denied, 3 inconclusive (the run ended without settling it), 1 it could not run
//   goal            0 achieved, 1 not achieved or could not run
//
// FINDINGS, each { kind, what, where, detail, size }:
//   problem   what went wrong on its own (engine.mjs game.problems): a script error, a file that failed, a 500, a
//             request to another site, a broken picture, a browser dialog, a new window; and a run that failed to play
//   layout    with kind test, the size walk's rules on each new screen (harness/adaptive/adaptive-scan.js), each with
//             its rule id and level
//   covered   a press whose middle was under something else (the player would have pressed that instead)
//   dead      a control pressed three times or more on one screen that never changed anything
//   stuck     nothing worked for the harness's stall time
// THE NUMBERS (stats): the run's series (runtime.mjs: once a second, the project's metrics and the run's own counts),
// each move's tries, how often it worked and its time, the screens found over time, and the findings by kind.
// A finding is a lead for a person or a game's own check to look at, not a verdict on its own (the walk's rule).
import fs from 'node:fs';
import path from 'node:path';
import { writeJson } from './memory.mjs';

// Number of findings retained in the report.
const MAX_FINDINGS = 80;
// Attempts required to classify an unresponsive action.
const DEAD_TRIES = 3;

// Choose the overall result from recorded findings.
export function verdictOf(kind, end, noScript = false) {
  if (end === 'error') return { verdict: 'could not run', exit: 1 };
  // a verify or goal request for a game with no script of its own: the explorer played, so the claim stays open
  if (noScript && kind === 'verify') return { verdict: 'inconclusive', exit: 3 };
  if (noScript && kind === 'goal') return { verdict: 'not achieved', exit: 1 };
  if (kind === 'verify') return end === 'done' ? { verdict: 'confirmed', exit: 0 } : end === 'failed' ? { verdict: 'denied', exit: 2 } : { verdict: 'inconclusive', exit: 3 };
  if (kind === 'goal') return end === 'done' ? { verdict: 'achieved', exit: 0 } : { verdict: 'not achieved', exit: 1 };
  return { verdict: 'explored', exit: 0 };
}

const where = (s) => (s && (s.heads && s.heads[0] || s.path)) || '';

/** The findings of one run: see the head of this file. */
export function findingsOf({ out, harness, problems, size }) {
  const f = [];
  const seen = new Set();
  const add = (kind, what, at, detail) => {
    const k = kind + '|' + what + '|' + (at || '');
    if (seen.has(k)) return;   // the same lead on two visits of one screen is one lead
    seen.add(k);
    if (f.length < MAX_FINDINGS) f.push({ kind, what: String(what).slice(0, 240), where: String(at || '').slice(0, 80), detail: detail ? String(detail).slice(0, 240) : null, size });
  };
  for (const p of problems || []) add('problem', p.kind + ': ' + p.what, '', p.detail);
  if (out.end === 'error') add('problem', 'the run could not play: ' + out.note, '', null);
  if (out.end === 'stalled') add('stuck', out.note, '', null);
  const screens = harness && harness.screens ? [...harness.screens.values()] : [];
  for (const s of screens) {
    const l = s.layout;
    if (!l) continue;
    for (const x of l.findings || []) add('layout', x.severity + ' ' + x.rule + ': ' + x.what, where(s));
  }
  const seenCovered = new Set();
  for (const c of (harness && harness.covered) || []) {
    if (seenCovered.has(c.label)) continue;
    seenCovered.add(c.label);
    add('covered', 'pressed "' + c.label + '" ' + c.why.replace(/^pressed, but /, 'but '), '', null);
  }
  for (const [name, m] of Object.entries(out.moves || {})) {
    if (/^press_key_|^tap_canvas_|^return_to_game$/.test(name)) continue;
    if (m.tried >= DEAD_TRIES && m.worked === 0 && m.failed >= DEAD_TRIES) add('dead', name.replace(/^press_/, '').replace(/_/g, ' ') + ' never changed anything (' + m.failed + ' tries)', '', m.why[0] || null);
  }
  return f;
}

/**
 * The report of one run. o: { ref, runId, game, path, kind, size (a SIZES entry), side, commit, branch, started (ISO),
 * out (runtime's record), harness, problems, shots (file names), known (screens memory knew before), noScript (a verify
 * or goal request the game has no script for: the explorer played) }.
 */
export function buildReport(o) {
  const series = (o.out.series || []).slice();
  const metricNames = [...new Set(series.flatMap((p) => Object.keys(p.m || {})))].slice(0, 12);
  const { verdict, exit } = verdictOf(o.kind, o.out.end, o.noScript);
  const findings = findingsOf({ out: o.out, harness: o.harness, problems: o.problems, size: o.size.id });
  const moves = Object.entries(o.out.moves || {});
  const screens = o.harness && o.harness.screens ? [...o.harness.screens.entries()].map(([key, s]) => ({ key, heads: s.heads, path: s.path, t: s.t, shot: s.shot })) : [];
  const known = new Set(o.known || []);
  return {
    v: 1, tool: 'playtest',
    ref: o.ref, runId: o.runId, game: o.game, path: o.path, kind: o.kind, prompt: o.prompt || '',
    size: { id: o.size.id, label: o.size.label }, side: o.side, commit: o.commit || null, branch: o.branch || null,
    started: o.started, seconds: o.out.seconds, end: o.out.end, verdict, exit,
    note: o.noScript ? 'this game has no play script for ' + o.kind + ' runs yet (name one with --harness), so the explorer played and the claim is left open' : o.out.note,
    coverage: {
      screens: screens.length, newScreens: screens.filter((s) => !known.has(s.key)).length,
      moves: moves.reduce((t, [, m]) => t + m.tried, 0), worked: moves.reduce((t, [, m]) => t + m.worked, 0), controls: moves.length,
    },
    counts: findings.reduce((c, x) => { c[x.kind] = (c[x.kind] || 0) + 1; return c; }, {}),
    findings,
    screens: screens.slice(0, 60),
    moves: moves.sort((a, b) => b[1].tried - a[1].tried).slice(0, 40).map(([name, m]) => ({ name, tried: m.tried, worked: m.worked, failed: m.failed, ms: Math.round(m.ms / Math.max(1, m.tried)) })),
    stats: { metrics: metricNames, series, ticks: o.out.ticks, decisions: o.out.decisions },
    plan: o.out.plan,
    shots: (o.shots || []).slice(0, 40),
  };
}

// Readable category labels for recorded problems.
const KIND_WORDS = { problem: 'Problems', layout: 'Layout leads (the size walk\'s rules)', covered: 'Presses that landed on something else', dead: 'Controls that did nothing', stuck: 'Stuck' };

/** report.md: the same report in words. */
export function reportWords(r) {
  const lines = [];
  lines.push(`# Play test: ${r.game} (${r.path})`, '');
  lines.push(`${r.kind[0].toUpperCase() + r.kind.slice(1)} run on ${r.size.label}, as ${r.side}, ${r.seconds} s, started ${r.started}.`);
  if (r.commit) lines.push(`Code: ${r.branch ? r.branch + ' ' : ''}${r.commit.slice(0, 12)}.`);
  if (r.prompt) lines.push(`Asked: ${r.prompt}`);
  lines.push('', `**Verdict: ${r.verdict}** (exit ${r.exit}). It ended: ${r.end}${r.note ? ', ' + r.note : ''}.`, '');
  lines.push(`Coverage: ${r.coverage.screens} screens (${r.coverage.newScreens} never seen by an earlier run), ${r.coverage.moves} moves over ${r.coverage.controls} controls, ${r.coverage.worked} of them changed the screen.`, '');
  const kinds = Object.keys(KIND_WORDS).filter((k) => r.findings.some((f) => f.kind === k));
  if (!kinds.length) lines.push('Nothing went wrong that the play tester can see.', '');
  for (const k of kinds) {
    lines.push(`## ${KIND_WORDS[k]}`, '');
    for (const f of r.findings.filter((x) => x.kind === k)) lines.push(`- ${f.what}${f.where ? ' (on ' + f.where + ')' : ''}${f.detail ? ': ' + f.detail : ''}`);
    lines.push('');
  }
  if (r.screens.length) {
    lines.push('## Screens', '');
    for (const s of r.screens) lines.push(`- ${s.heads[0] || s.path} at ${s.t} s${s.shot ? ' (shots/' + s.shot + ')' : ''}`);
    lines.push('');
  }
  if (r.stats && r.stats.metrics.length) {
    const last = (r.stats.series[r.stats.series.length - 1] || {}).m || {};
    lines.push('## The numbers at the end', '');
    for (const k of r.stats.metrics) lines.push(`- ${k}: ${last[k] == null ? 'not read' : last[k]}`);
    lines.push('');
  }
  lines.push('Findings are leads to look at, not verdicts on their own. Every move was picked on this machine, and no outside model was asked anything.');
  return lines.join('\n') + '\n';
}

/** Writes report.json and report.md into the run's folder; returns the report. */
export function writeReport(dir, report) {
  writeJson(path.join(dir, 'report.json'), report);
  fs.writeFileSync(path.join(dir, 'report.md'), reportWords(report), { mode: 0o600 });
  return report;
}
