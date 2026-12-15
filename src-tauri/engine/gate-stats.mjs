// gate-stats.mjs - DreamSuite's gate health (Goliath, 2026-12-11: "a speed chart and a QC chart ... that shows the
// KPIs for passing a gate and the success / fail rate over time"). Read only: it reads the project's run book, which
// the kit's console keeps (.harness-console/console.json), cleans every run with the kit's own cleanRun (a run of the
// wrong shape is left out, never guessed at) and counts with the kit's own stats(). Compiled into the app; run with
// the bundled Node after the kit passes its manifest check:
//
//   node --input-type=module -e <this file> <kit folder> <project folder>
//
// Prints one line of JSON. No run yet is an honest empty answer (every day a zero), never made-up numbers.
// Flow: lib.rs runs it with the bundled Node in the mission folder; it prints the gate numbers as JSON.
// Works with: engine.rs (gate_stats), kit book.mjs, ui/app.js (Gate health).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [kit, target] = process.argv.slice(1);
const { cleanRun, stats } = await import(pathToFileURL(path.join(kit, 'console', 'book.mjs')).href);
// The Flow log (kit 2.10.0, rule P-42): what the harness found in its own flow and corrected, only ever stricter.
let flowLog = null;
try { ({ flowLog } = await import(pathToFileURL(path.join(kit, 'console', 'flow.mjs')).href)); } catch (err) { flowLog = null; }
// The five measures (kit 2.11.0, rule P-44): efficiency, speed, accuracy, quality and security against their targets,
// with watch and act warnings before a measure slips (Goliath, 2026-12-13: "proactively trying to stop poor performance").
let valueOf = null;
try { ({ value: valueOf } = await import(pathToFileURL(path.join(kit, 'console', 'value.mjs')).href)); } catch (err) { valueOf = null; }
const file = path.join(target, '.harness-console', 'console.json');
let raw = [];
let deploys = [];
let found = false;
try {
  const book = JSON.parse(fs.readFileSync(file, 'utf8'));
  found = true;
  raw = Array.isArray(book.runs) ? book.runs : [];
  deploys = Array.isArray(book.deploys) ? book.deploys : [];
} catch (err) { raw = []; }
// The project's own speed allowance and measure targets, if it set any.
let cfg = {};
let branch = 'main';
try { const c = JSON.parse(fs.readFileSync(path.join(target, 'harness.config.json'), 'utf8')); cfg = { speed: c.speed || null, value: c.value || null }; branch = c.defaultBranch || 'main'; } catch (err) { cfg = {}; }
const runs = [];
let dropped = 0;
for (const r of raw) { const c = cleanRun(r); if (c.ok) runs.push(c.run); else dropped++; }
const now = Date.now();
const s = stats(runs, now);
const median = (xs) => { if (!xs.length) return null; const a = xs.slice().sort((x, y) => x - y); const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2); };
// Speed per day: the median seconds of the day's finished runs (passed or failed), split by kind.
const days = s.days.map((d) => {
  const fin = runs.filter((r) => r.started.slice(0, 10) === d.day && (r.result === 'pass' || r.result === 'fail'));
  return { day: d.day, pass: d.pass, fail: d.fail, runs: d.runs,
    gateMedian: median(fin.filter((r) => r.kind === 'gate').map((r) => r.seconds)),
    precheckMedian: median(fin.filter((r) => r.kind === 'precheck').map((r) => r.seconds)) };
});
const month = runs.filter((r) => Date.parse(r.started) >= now - 30 * 86400000);
const gates = month.filter((r) => r.kind === 'gate' && (r.result === 'pass' || r.result === 'fail'));
const firstTry = gates.filter((r) => !r.github || r.github.attempt === 1);
process.stdout.write(JSON.stringify({
  found, runs: runs.length, dropped,
  week: { runs: s.week.runs, passes: s.week.passes, fails: s.week.fails, passRate: s.week.passRate },
  month: {
    gates: gates.length, gatePasses: gates.filter((r) => r.result === 'pass').length,
    firstTries: firstTry.length, firstTryPasses: firstTry.filter((r) => r.result === 'pass').length,
    gatePassRate: gates.length ? Math.round((gates.filter((r) => r.result === 'pass').length / gates.length) * 1000) / 10 : null,
    firstTryRate: firstTry.length ? Math.round((firstTry.filter((r) => r.result === 'pass').length / firstTry.length) * 1000) / 10 : null,
    gateMedian: median(gates.map((r) => r.seconds)),
    caught: s.caught, flaky: s.flaky.length, keptMinutes: s.kept.minutes,
  },
  median: s.median,
  days,
  slowest: s.slowest.slice(0, 5),
  value: valueOf ? valueOf(runs, deploys, now, cfg, branch) : null,
  flow: flowLog ? (({ records, counts, never }) => ({ records: records.slice(0, 40), counts, never }))(flowLog(runs, now, branch)) : null,
}) + '\n');
