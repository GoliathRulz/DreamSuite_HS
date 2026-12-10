// harness/amazing3d/selfrun-report.mjs - GENERATED: the self-run loop's performance dashboard, read from its own ledgers.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/SELF-RUN.md).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMAGE = /\.(png|jpe?g|webp)$/i;
const DAY = 86400000;

function readLines(file) {
  if (!fs.existsSync(file)) return [];
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* a torn last line is left out */ }
  }
  return out;
}

export function runsOf(lines, piece, stage) {
  const runs = [];
  let run = null;
  for (const r of lines) {
    if (r.event === 'source') {
      run = { piece, stage, family: r.family || 'any', against: Array.isArray(r.against) && r.against.some((a) => IMAGE.test(String(a))) ? 'art' : 'no art',
        started: r.at || null, ended: null, verdict: 'open', attempts: 0, uncounted: 0, refused: 0, ms: [], learnedPass: false, startScore: null, bestScore: null, reason: null };
      runs.push(run);
      continue;
    }
    if (!run) continue;
    if (r.event === 'start') run.startScore = typeof r.scores === 'object' && r.scores ? minScore(r.scores) : null;
    else if (r.event === 'attempt') {
      if (r.counted) { run.attempts = Math.max(run.attempts, Number(r.attempt) || run.attempts + 1); if (Number.isFinite(r.ms)) run.ms.push(r.ms); if (r.learned) run.lastLearned = true; else run.lastLearned = false; }
      else run.uncounted++;
    } else if (r.event === 'refused') run.refused++;
    else if (r.event === 'pass' || r.event === 'escalate') {
      run.verdict = r.event; run.ended = r.at || null;
      run.attempts = Number.isFinite(r.attempts) ? r.attempts : run.attempts;
      run.bestScore = r.best && Number.isFinite(r.best.score) ? r.best.score : null;
      if (r.event === 'pass' && run.attempts > 0 && run.lastLearned) run.learnedPass = true;
      if (r.event === 'escalate') run.reason = String(r.reason || '').slice(0, 200);
    }
  }
  for (const x of runs) delete x.lastLearned;
  return runs;
}
function minScore(scores) { const v = Object.values(scores).filter(Number.isFinite); return v.length ? Math.min(...v) : null; }

export function readRuns(work) {
  const runs = [];
  if (!fs.existsSync(work)) return runs;
  for (const piece of fs.readdirSync(work, { withFileTypes: true })) {
    if (!piece.isDirectory() || piece.name === 'report') continue;
    for (const stage of fs.readdirSync(path.join(work, piece.name), { withFileTypes: true })) {
      if (!stage.isDirectory()) continue;
      const file = path.join(work, piece.name, stage.name, 'ledger.jsonl');
      if (fs.existsSync(file)) runs.push(...runsOf(readLines(file), piece.name, stage.name));
    }
  }
  return runs;
}

const round = (v, n = 1) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** n) / 10 ** n);
const pct = (a, b) => (b ? round((a / b) * 100) : null);
const median = (v) => { if (!v.length) return null; const s = v.slice().sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const avg = (v) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);

export function summarise(runs) {
  const decided = runs.filter((r) => r.verdict !== 'open');
  const passed = runs.filter((r) => r.verdict === 'pass');
  const handed = runs.filter((r) => r.verdict === 'escalate');
  const ms = runs.flatMap((r) => r.ms);
  return {
    runs: runs.length, pieces: new Set(runs.map((r) => r.piece)).size, open: runs.length - decided.length,
    passed: passed.length, handedOff: handed.length, passRate: pct(passed.length, decided.length),
    alreadyMet: passed.filter((r) => r.attempts === 0).length,
    firstTry: passed.filter((r) => r.attempts === 1).length,
    firstTryRate: pct(passed.filter((r) => r.attempts <= 1).length, decided.length),
    attemptsToPass: { average: round(avg(passed.map((r) => r.attempts))), median: median(passed.map((r) => r.attempts)) },
    attemptsAll: { average: round(avg(decided.map((r) => r.attempts))), total: runs.reduce((s, r) => s + r.attempts, 0) },
    uncounted: runs.reduce((s, r) => s + r.uncounted, 0), refused: runs.reduce((s, r) => s + r.refused, 0),
    learnedPasses: passed.filter((r) => r.learnedPass).length,
    secondsPerAttempt: round(avg(ms) == null ? null : avg(ms) / 1000),
  };
}
function groupBy(runs, key) { const m = {}; for (const r of runs) (m[r[key]] || (m[r[key]] = [])).push(r); return Object.fromEntries(Object.entries(m).sort().map(([k, v]) => [k, summarise(v)])); }
function weekOf(ms) { const d = new Date(ms); const day = (d.getUTCDay() + 6) % 7; return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)).toISOString().slice(0, 10); }

export function reportOf(runs, { now = Date.now(), weeks = 12, learned = [] } = {}) {
  const series = [];
  for (let i = weeks - 1; i >= 0; i--) series.push({ week: weekOf(now - i * 7 * DAY) });
  const byWeek = new Map(series.map((w) => [w.week, []]));
  for (const r of runs) { const t = Date.parse(r.ended || r.started); if (Number.isFinite(t) && byWeek.has(weekOf(t))) byWeek.get(weekOf(t)).push(r); }
  for (const w of series) { const s = summarise(byWeek.get(w.week)); Object.assign(w, { runs: s.runs, passed: s.passed, handedOff: s.handedOff, passRate: s.passRate, attemptsToPass: s.attemptsToPass.average }); }
  const latest = runs.slice().sort((a, b) => String(b.ended || b.started).localeCompare(String(a.ended || a.started))).slice(0, 25)
    .map((r) => ({ piece: r.piece, stage: r.stage, family: r.family, against: r.against, verdict: r.verdict, attempts: r.attempts, uncounted: r.uncounted, start: round(r.startScore, 3), best: round(r.bestScore, 3), learned: r.learnedPass, when: r.ended || r.started, reason: r.reason }));
  return {
    format: 'amazing3d-selfrun-report/1', at: new Date(now).toISOString(),
    all: summarise(runs), stages: groupBy(runs, 'stage'), families: groupBy(runs, 'family'), against: groupBy(runs, 'against'),
    learnedBook: { settings: learned.length, families: new Set(learned.map((l) => l.family)).size },
    series, latest,
  };
}

const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const show = (v, unit = '') => (v == null ? 'none yet' : v + unit);

function tiles(s) {
  const t = [
    ['Pass rate', show(s.passRate, '%'), `${s.passed} passed, ${s.handedOff} handed off of ${s.runs - s.open} decided`],
    ['Average tries to pass', show(s.attemptsToPass.average), 'median ' + show(s.attemptsToPass.median) + ' (0: already met the bar)'],
    ['Passed first time', show(s.firstTryRate, '%'), `${s.alreadyMet} needed no change, ${s.firstTry} passed on try 1`],
    ['Handed to Blender or AI', show(pct(s.handedOff, s.runs - s.open), '%'), 'after five measured tries'],
    ['Learned settings that passed', String(s.learnedPasses), 'passes carried by the learned book'],
    ['Seconds per try', show(s.secondsPerAttempt), `${s.attemptsAll.total} measured tries, ${s.uncounted} not counted`],
  ];
  return '<div class="tiles">' + t.map(([k, v, n]) => `<div class="tile"><p class="k">${escHtml(k)}</p><p class="v">${escHtml(v)}</p><p class="n">${escHtml(n)}</p></div>`).join('') + '</div>';
}
function table(title, groups, label) {
  const rows = Object.entries(groups);
  if (!rows.length) return '';
  return `<h2>${escHtml(title)}</h2><table><thead><tr><th>${escHtml(label)}</th><th>Runs</th><th>Pass rate</th><th>Avg tries to pass</th><th>First time</th><th>Handed off</th></tr></thead><tbody>` +
    rows.map(([k, s]) => `<tr><td>${escHtml(k)}</td><td>${s.runs}</td><td>${escHtml(show(s.passRate, '%'))}${bar(s.passRate)}</td><td>${escHtml(show(s.attemptsToPass.average))}</td><td>${escHtml(show(s.firstTryRate, '%'))}</td><td>${s.handedOff}</td></tr>`).join('') + '</tbody></table>';
}
const bar = (p) => (p == null ? '' : `<span class="bar" role="img" aria-label="${p}%"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></span>`);
function trend(series) {
  const W = 640, H = 180, L = 46, B = 24, T = 12, R = 22;
  const pts = series.map((w, i) => ({ x: L + (i * (W - L - R)) / Math.max(1, series.length - 1), y: w.passRate == null ? null : T + (1 - w.passRate / 100) * (H - T - B), w }));
  const line = pts.filter((p) => p.y != null).map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ');
  const grid = [0, 50, 100].map((v) => { const y = T + (1 - v / 100) * (H - T - B); return `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="g"/><text x="${L - 6}" y="${y + 4}" class="ax" text-anchor="end">${v}%</text>`; }).join('');
  const dots = pts.filter((p) => p.y != null).map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" class="d"><title>${escHtml(p.w.week)}: ${p.w.passRate}% of ${p.w.runs} runs passed, ${show(p.w.attemptsToPass)} tries on average</title></circle>`).join('');
  const labels = pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1).map((p) => `<text x="${p.x.toFixed(1)}" y="${H - 6}" class="ax" text-anchor="middle">${escHtml(p.w.week.slice(5))}</text>`).join('');
  return `<h2>Pass rate, week by week</h2><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Pass rate by week">${grid}${line ? `<path d="${line}" class="l"/>` : ''}${dots}${labels}</svg>` +
    '<table class="small"><thead><tr><th>Week of</th><th>Runs</th><th>Passed</th><th>Handed off</th><th>Pass rate</th><th>Avg tries to pass</th></tr></thead><tbody>' +
    series.filter((w) => w.runs).map((w) => `<tr><td>${escHtml(w.week)}</td><td>${w.runs}</td><td>${w.passed}</td><td>${w.handedOff}</td><td>${escHtml(show(w.passRate, '%'))}</td><td>${escHtml(show(w.attemptsToPass))}</td></tr>`).join('') + '</tbody></table>';
}

export function htmlOf(rep) {
  const latest = rep.latest.length ? '<h2>Latest runs</h2><table><thead><tr><th>Piece</th><th>Stage</th><th>Family</th><th>Against</th><th>Result</th><th>Tries</th><th>Start</th><th>Best</th><th>When</th></tr></thead><tbody>' +
    rep.latest.map((r) => `<tr><td>${escHtml(r.piece)}</td><td>${escHtml(r.stage)}</td><td>${escHtml(r.family)}</td><td>${escHtml(r.against)}</td><td class="${r.verdict}">${escHtml(r.verdict === 'escalate' ? 'handed off' : r.verdict)}${r.learned ? ' (learned)' : ''}${r.reason ? `<br><small>${escHtml(r.reason)}</small>` : ''}</td><td>${r.attempts}${r.uncounted ? ` (+${r.uncounted})` : ''}</td><td>${escHtml(show(r.start))}</td><td>${escHtml(show(r.best))}</td><td>${escHtml(String(r.when || '').slice(0, 16).replace('T', ' '))}</td></tr>`).join('') + '</tbody></table>' : '<p>No runs yet: run the self-run loop (SELF-RUN.md) and build this report again.</p>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>Amazing3D performance</title><style>
:root{color-scheme:dark;--bg:#0b1233;--panel:#121a45;--ink:#fbf3e7;--muted:#b7b3d6;--line:rgba(255,255,255,.14);--good:#00a888;--accent:#338ced;--warn:#e76624}
*{box-sizing:border-box}body{margin:0;padding:24px clamp(14px,3vw,32px);background:var(--bg);color:var(--ink);font:15px/1.45 "Segoe UI",system-ui,sans-serif}
h1{margin:0 0 4px;font-size:24px}h2{margin:28px 0 10px;font-size:17px}p{margin:0}.sub{color:var(--muted);font-size:14px}
.tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:18px}
.tile{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px}.k{color:var(--muted);font-size:13px}.v{font-size:28px;font-weight:700;margin:2px 0}.n{color:var(--muted);font-size:13px}
table{display:block;overflow-x:auto;width:100%;border-collapse:collapse;font-size:14px;background:var(--panel);border-radius:10px;overflow:hidden}thead,tbody{display:table;width:100%}th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--muted);font-weight:600}
td.pass{color:var(--good)}td.escalate{color:var(--warn)}td small{color:var(--muted)}table.small{margin-top:10px}
.bar{display:inline-block;width:70px;height:8px;margin-left:8px;border-radius:4px;background:var(--line);vertical-align:middle}.bar i{display:block;height:100%;border-radius:4px;background:var(--good)}
@media (max-width:640px){.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
svg{width:100%;max-width:720px;height:auto;background:var(--panel);border-radius:10px}.g{stroke:var(--line)}.ax{fill:var(--muted);font-size:12px}.l{fill:none;stroke:var(--accent);stroke-width:2}.d{fill:var(--accent);stroke:var(--panel);stroke-width:2}
</style></head><body>
<h1>Amazing3D performance</h1><p class="sub">The self-run loop: ${rep.all.runs} runs on ${rep.all.pieces} pieces, ${rep.all.open} still open. Built ${escHtml(rep.at.slice(0, 16).replace('T', ' '))} UTC. Learned book: ${rep.learnedBook.settings} settings over ${rep.learnedBook.families} families.</p>
${tiles(rep.all)}
${trend(rep.series)}
${table('By stage', rep.stages, 'Stage')}
${table('By family', rep.families, 'Family')}
${table('Measured against art, or not', rep.against, 'Against')}
${latest}
<p class="sub" style="margin-top:20px">A run is one model and what it is measured against, for one stage. Tries are the loop's measured attempts (0: the model already met the bar); "not counted" are attempts that gave an earlier output again or whose measure broke. Handed off: five measured tries did not pass, so it went to Blender, then AI.</p>
</body></html>
`;
}

async function main(argv) {
  const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const work = path.resolve(arg('--work') || process.env.AMAZING3D_WORK || path.join(root, '../.harness/amazing3d-selfrun'));
  const out = path.resolve(arg('--out') || path.join(work, 'report'));
  const rep = reportOf(readRuns(work), { learned: readLines(path.join(work, 'learned.jsonl')) });
  if (argv.includes('--json')) { console.log(JSON.stringify(rep, null, 2)); return 0; }
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(rep, null, 1) + '\n');
  fs.writeFileSync(path.join(out, 'report.html'), htmlOf(rep));
  console.log(`[selfrun-report] ${rep.all.runs} runs on ${rep.all.pieces} pieces: pass rate ${show(rep.all.passRate, '%')}, ${show(rep.all.attemptsToPass.average)} tries to pass on average. ${path.join(out, 'report.html')}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error('[selfrun-report] ' + (e && e.message || e)); process.exitCode = 1; });
}
