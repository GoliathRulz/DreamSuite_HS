#!/usr/bin/env node
// Flow: Compare completed checks with the current revision and required evidence.
// Works with: ./hybrid-sig.mjs.
// harness/bin/green-receipt.mjs - NO LABEL, NO PUSH ONTO A LABELLED PULL REQUEST, WITHOUT A GREEN RECEIPT (LESSONS.md
// P-36). A release batch needed three gate runs: its label went on while the local pass was still running, a single
// suite's red was read by eye as a pass, a known environment red was waved through, and pull requests were folded in
// after the local pass, so the gate was the first to run their code together. The rule existed in words; this file
// is the rule as a check, so a red cannot be misread and a stale pass cannot be reused.
//
//   node harness/bin/green-receipt.mjs                         the working tree's HEAD (it must be clean)
//   node harness/bin/green-receipt.mjs --commit <rev>          a carrier's pushed head (no checkout needed)
//   ... --runs .harness/runs.jsonl                             the precheck log to read (default: .harness/runs.jsonl)
// ... --base origin/main                                     the base a changed-files run must have been measured
// against
//   ... --accepted docs/environment-reds.json                  owner-accepted environment reds (see below)
// ... --flaky flaky.json                                     suites flaky on the gate: each needs a pass under --stress
//   ... --stress-how "<command>"                               the command a red line names for that stress pass
//   ... --trusted harness/keys/trusted.json                    runner keys whose signed runs count (S-21; see below)
//   ... --json                                                 the verdict as JSON (exit code unchanged)
//
// A RECEIPT is the newest finished precheck run on the exact git tree being labelled or pushed, made from a clean
// working tree. It is GREEN only when all of these hold:
//   1. it ran every suite, or the changed-files set measured against the current merge base (a run of named suites is
//      a focused check, never a preflight);
//   2. it finished: no suite stopped, skipped a part or was not run in full, and no suite left a sparse-checkout fault;
//   3. no suite failed, except one listed in the accepted file for this place (cloud, local, tower), with the owner's
//      go-ahead, the evidence that it passes on the gate, and an expiry date not yet passed;
//   4. every picked suite on the flaky list passed under load (--stress) on this tree.
// Anything else is RED, said in one block that starts and ends with the verdict, and the exit code is 1.
// Folding a pull request in, merging the default branch in, or any commit after the pass changes the tree, so the
// receipt is stale by construction: the preflight runs again on the new head.
//
// SIGNED RUNS (S-21). With a trusted keys file that lists at least one runner key, a run counts only when it carries a
// hybrid signature (Ed25519 + ML-DSA-65, harness/bin/hybrid-sig.mjs) by one of those keys that still verifies: an
// edited runs.jsonl line, or a line written by hand, is left out and said. With no such file, or an empty one, runs
// count as before, so a project turns this on by listing its runner's key.
//
// THE ACCEPTED FILE: { "entries": [ { "suite", "place", "why", "owner", "accepted", "gateGreen", "expires" } ] }.
// An entry counts only with all seven filled and expires (YYYY-MM-DD) today or later. Nothing else loosens a receipt,
// and a new or renewed entry is a gate loosening: it needs the owner's go-ahead and a second reviewer (P-29).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verifyRecord, readTrusted, RUN_CTX } from './hybrid-sig.mjs';

const git = (root, ...a) => { try { return execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (err) { return ''; } };

/** The precheck runs in a runs.jsonl text, oldest first; lines that do not parse are left out. */
export function readRuns(text) {
  const out = [];
  for (const l of String(text || '').split('\n')) {
    if (!l.trim()) continue;
    try { const r = JSON.parse(l); if (r && r.kind === 'precheck' && r.git) out.push(r); } catch (err) { /* a torn line */ }
  }
  return out;
}

/** How a run chose its suites: 'all', 'named' or 'changed'. Runs recorded before scope existed are read from `why`. */
export function modeOf(run) {
  if (run.scope && run.scope.mode) return run.scope.mode;
  const w = String(run.why || '');
  if (/^every suite/.test(w)) return 'all';
  if (/^the named suites/.test(w)) return 'named';
  return 'changed';
}

/** The accepted entries that count for this place today: [{ suite, ... }]; and the ones that do not, with why. */
export function acceptedFor(doc, place, today) {
  const ok = [], not = [];
  for (const e of (doc && doc.entries) || []) {
    const miss = ['suite', 'place', 'why', 'owner', 'accepted', 'gateGreen', 'expires'].filter((k) => !String(e[k] || '').trim());
    if (miss.length) { not.push({ suite: e.suite, why: 'not accepted yet (' + miss.join(', ') + ' empty)' }); continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.expires)) { not.push({ suite: e.suite, why: 'expires is not YYYY-MM-DD' }); continue; }
    if (e.expires < today) { not.push({ suite: e.suite, why: 'expired ' + e.expires + ': renew it with fresh gate evidence' }); continue; }
    if (e.place !== place) continue;
    ok.push(e);
  }
  return { ok, not };
}

/**
 * The verdict for one tree. opts: { runs, tree, mergeBase, place, accepted (doc), flaky ([suite]), stressHow, today,
 * clean,
 * trusted ([parsed runner key]) }.
 * Returns { green, run, reds: [line], notes: [line] }.
 */
export function judgeReceipt(opts) {
  const o = opts || {};
  const reds = [], notes = [];
  let runs = o.runs || [];
  const refused = [];
  if (o.trusted && o.trusted.length) {
    runs = runs.filter((r) => {
      const v = verifyRecord(r, RUN_CTX, o.trusted);
      if (!v.ok && r.git && r.git.tree === o.tree) refused.push('run ' + r.ref + ' left out: ' + v.why);
      return v.ok;
    });
    for (const line of refused) notes.push(line);
  }
  if (o.clean === false) reds.push('the working tree has uncommitted changes: commit them, then run the preflight on that commit (a receipt is for a commit, not a working tree)');
  const onTree = runs.filter((r) => r.git && r.git.tree === o.tree && !r.git.dirty && r.result !== 'running');
  // The receipt is the newest preflight on the tree; a run of named suites (a focused check, or a --stress run of the
  // flaky suites) only adds evidence beside it.
  const preflights = onTree.filter((r) => modeOf(r) !== 'named');
  const run = preflights.length ? preflights[preflights.length - 1] : onTree.length ? onTree[onTree.length - 1] : null;
  if (!run) {
    const last = runs.length ? runs[runs.length - 1] : null;
    const going = runs.some((r) => r.git && r.git.tree === o.tree && r.result === 'running');
    if (refused.length) reds.push('no run on this tree is signed by a trusted runner key (' + refused.length + ' left out, see the notes): run the preflight on the runner that holds the key (HARNESS_SIGNING_KEY)');
    else reds.push(going ? 'the preflight on this tree is still running: wait for it to finish (a label on a running pass is no receipt)'
      : 'no finished preflight on this tree (' + String(o.tree).slice(0, 9) + ')' + (last ? '; the newest run was on commit ' + String(last.git.commit || '').slice(0, 9) + (last.git.dirty ? ' with uncommitted changes' : '') + ', so something was committed, folded or merged after it' : '') + ': run the preflight on this head');
    return { green: false, run: null, reds, notes };
  }
  const mode = modeOf(run);
  if (mode === 'named') reds.push('the newest run on this tree ran named suites only (' + (run.suites || []).map((s) => s.s).slice(0, 6).join(', ') + '): a focused check is not a preflight; run the changed-files set or every suite');
  if (mode === 'changed') {
    const mb = run.scope && run.scope.mergeBase;
    if (!mb) reds.push('the run does not record the base it was measured against (a runner older than this rule): run the preflight again');
    else if (o.mergeBase && mb !== o.mergeBase) reds.push('the run measured changes against ' + mb.slice(0, 9) + ', but the merge base is now ' + String(o.mergeBase).slice(0, 9) + ': run the preflight again');
  }
  if (run.result === 'cancelled') reds.push('the run was stopped before it finished');
  const acc = acceptedFor(o.accepted, run.place || 'local', o.today || new Date().toISOString().slice(0, 10));
  for (const n of acc.not) notes.push('accepted-reds entry ' + n.suite + ': ' + n.why);
  const acceptedSet = new Set(acc.ok.map((e) => e.suite));
  for (const row of run.suites || []) {
    if (row.r === 'pass' || row.r === 'kept') continue;
    if (row.r === 'fail' && acceptedSet.has(row.s)) {
      const e = acc.ok.find((x) => x.suite === row.s);
      notes.push(row.s + ' red here, accepted for ' + e.place + ' by ' + e.owner + ' (' + e.accepted + '); gate green: ' + e.gateGreen + '; expires ' + e.expires);
      continue;
    }
    const tail = (row.tail || []).filter((x) => String(x).trim()).slice(-1)[0];
    reds.push(row.s + ' ' + (row.r === 'skip' ? 'NOT RUN IN FULL' : 'FAILED') + (tail ? ': ' + String(tail).slice(0, 160) : ''));
  }
  for (const f of run.sparse || []) reds.push(f.s + ' read ' + f.n + ' file(s) the gate\'s checkout leaves out');
  const flaky = new Set(o.flaky || []);
  if (flaky.size) {
    const picked = (run.suites || []).map((x) => x.s).filter((s) => flaky.has(s));
    for (const s of picked) {
      // a stress run's kept row is a pass under the same load whose every read file is unchanged (P-36)
      const underLoad = onTree.some((r) => r.stress && (r.suites || []).some((x) => x.s === s && (x.r === 'pass' || x.r === 'kept')));
      if (!underLoad) reds.push(s + ' is flaky on the gate and has no pass under load on this tree: run ' + (o.stressHow || 'the precheck\'s stress pass of the flaky suites') + ' (it keeps a pass under the same load when nothing the suite read changed; a run of named suites keeps nothing)');
    }
  }
  if (run.result === 'fail' && !reds.length && !notes.some((n) => / red here, accepted/.test(n))) reds.push('the run ended red (' + (run.why || 'no reason recorded') + ')');
  return { green: reds.length === 0, run, reds, notes };
}

/** The verdict as the block a person or an agent reads: it starts and ends with the one word that matters. */
export function sayReceipt(v, tree) {
  const word = v.green ? 'GREEN' : 'RED';
  const bar = '='.repeat(72);
  const lines = [bar, 'PREFLIGHT RECEIPT: ' + word + (v.green ? '' : ' (' + v.reds.length + ' reason' + (v.reds.length === 1 ? '' : 's') + ')') + ' for tree ' + String(tree).slice(0, 9)];
  if (v.run) lines.push('run ' + v.run.ref + ' on ' + (v.run.place || 'local') + ', ' + String(v.run.started || '').slice(0, 16).replace('T', ' ') + 'Z, commit ' + String(v.run.git.commit || '').slice(0, 9) + ', ' + modeOf(v.run) + ': ' + (v.run.suites || []).filter((x) => x.r === 'pass').length + ' passed, ' + (v.run.suites || []).filter((x) => x.r === 'kept').length + ' kept');
  for (const r of v.reds) lines.push('  RED   ' + r);
  for (const n of v.notes) lines.push('  note  ' + n);
  lines.push(v.green ? 'GREEN: this head may take the label (or the push onto its labelled pull request).' : 'RED: do not label, do not push onto a labelled pull request. Fix, then run the preflight again on the new head.');
  lines.push(bar);
  return lines.join('\n');
}

// Parse the requested receipt options from arguments.
function args(argv) {
  const o = { commit: null, runs: null, base: null, accepted: null, flaky: null, stressHow: null, trusted: null, json: false, root: process.cwd() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--commit') o.commit = argv[++i];
    else if (a === '--runs') o.runs = argv[++i];
    else if (a === '--base') o.base = argv[++i];
    else if (a === '--accepted') o.accepted = argv[++i];
    else if (a === '--flaky') o.flaky = argv[++i];
    else if (a === '--stress-how') o.stressHow = argv[++i];
    else if (a === '--trusted') o.trusted = argv[++i];
    else if (a === '--root') o.root = path.resolve(argv[++i]);
    else if (a === '--json') o.json = true;
    else { console.error('green-receipt: unknown argument ' + a); process.exit(2); }
  }
  return o;
}

// Evaluate and report the evidence for this revision.
export function main(argv) {
  const o = args(argv);
  const root = git(o.root, 'rev-parse', '--show-toplevel') || o.root;
  const rev = o.commit || 'HEAD';
  const tree = git(root, 'rev-parse', rev + '^{tree}');
  if (!tree) { console.error('green-receipt: cannot read the tree of ' + rev); return 2; }
  const runsFile = o.runs ? path.resolve(root, o.runs) : path.join(root, '.harness', 'runs.jsonl');
  let text = '';
  try { text = fs.readFileSync(runsFile, 'utf8'); } catch (err) { /* no runs: red below */ }
  const base = o.base || (git(root, 'rev-parse', '--verify', '-q', 'origin/main') ? 'origin/main' : 'main');
  const readJson = (f) => { if (!f) return null; try { return JSON.parse(fs.readFileSync(path.resolve(root, f), 'utf8')); } catch (err) { console.error('green-receipt: cannot read ' + f + ': ' + String(err.message).split('\n')[0]); process.exit(2); } };
  const accepted = readJson(o.accepted);
  const flakyDoc = readJson(o.flaky);
  const flaky = Array.isArray(flakyDoc) ? flakyDoc : (flakyDoc && flakyDoc.suites) || [];
  const clean = o.commit ? true : !git(root, 'status', '--porcelain', '--untracked-files=normal');
  let trusted = [];
  if (o.trusted) { try { trusted = readTrusted(path.resolve(root, o.trusted), 'runner'); } catch (err) { console.error('green-receipt: ' + String(err.message)); return 2; } }
  const v = judgeReceipt({ runs: readRuns(text), tree, mergeBase: git(root, 'merge-base', rev, base), accepted, flaky, clean, stressHow: o.stressHow, trusted });
  if (o.json) console.log(JSON.stringify({ green: v.green, tree, run: v.run && v.run.ref, reds: v.reds, notes: v.notes }));
  else console.log(sayReceipt(v, tree));
  return v.green ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
