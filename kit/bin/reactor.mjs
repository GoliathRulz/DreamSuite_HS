// Flow: Validate decision tables and evaluate their conditions against the supplied facts.
// Works with: the harness runner and its project configuration.
// harness/bin/reactor.mjs - THE REACTOR (rule P-35): Reactive Harness Engineering's rules engine (see REACTOR.md and
// the manual's last page for who conceived it).
//
// The line's mechanical rules, the ones with a right answer from facts a script can read, as small decision tables.
// Facts in, decisions out, nothing acts: it reads git and the files, prints what the rules say to do next with the rule
// and the reason each row fired, and changes nothing. A row can only add a requirement (a step, an ask, a doc to read,
// or a refusal); no row can skip a suite, a check or a review.
//
// node harness/bin/reactor.mjs next --tables <tables.json> [--base origin/main] [--fact name=value ...] [--json]
// [--why]
//   node harness/bin/reactor.mjs lint --tables <tables.json>
// node harness/bin/reactor.mjs init --tables <tables.json>     writes the seed (templates/reactor-seed.json) to
// start from
//
// A REACTOR STARTS AS A SEED AND GROWS. A new project copies the seed: a few rows any line needs and one driving
// statement. Each lesson the project pays for later can add a row; the tables grow with the project, never all at once.
//
// DRIVING STATEMENTS ("drive" in the tables): what the people steering the line want the Reactor to push toward, in
// their words, each with who set it and what it measures ({ id, says, by, measure }). The Reactor prints them at the
// top
// of every report so the rows are read in their light; later phases rank proposed rows by them. A driving statement
// never acts on its own and never loosens a row.
//
// HUMAN IN THE LOOP: an ASK is a decision only a person makes (a goal, a cost, a step that cannot be undone), and the
// report marks it so. A REFUSE stops the agent until a person or a fix clears it. The Reactor never answers an ASK.
//
// TABLES (REACTOR.md has the full format): { start: [table names], tables: { name: { hit, rows, otherwise } } }.
//   hit        collect (every matching row adds its output), first (the top match only) or unique (at most one row may
//              match; two is an ERROR, never a guess)
//   row        { id, rule, when, then }: id is the row's own name, rule the lesson or playbook id it carries out
//   when       a condition: { always: true }, { fact: name } (truthy), { eq: [name, value] }, { gte: [name, n] },
//              { changed: glob }, { changedIn: factName } (any changed path in a list fact), { missing: glob } (no
//              changed path matches), { added: regex, in: glob } (an added line in a matching changed file), and
//              { all: [...] }, { any: [...] }, { not: c }
//   then       { kind: STEP | ASK | READ | REFUSE, text } or { case: tableName }: a case hands over to one more table,
//              one level deep only, so every table stays small enough to read and test on its own
//   otherwise  required on every table: what to say when no row matches. The careful default is to stop and ask.
//
// Pure functions first (evaluate, lint, globRe); the git facts and the command line come last.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

// Supported kinds of decision rules.
export const KINDS = Object.freeze(['STEP', 'ASK', 'READ', 'REFUSE']);
// Allowed ways to handle matching rows.
export const HITS = Object.freeze(['collect', 'first', 'unique']);
// Required syntax of a table rule identifier.
const RULE_ID = /^[A-Z]{1,12}(?:-[A-Z]{2,12})?-\d{1,4}$/;
// Condition fields that the evaluator understands.
const COND_KEYS = ['always', 'fact', 'eq', 'gte', 'changed', 'changedIn', 'missing', 'added', 'all', 'any', 'not'];

/** A glob ("tools/ci-*", "docs/**", "*.md") as a regular expression over a slash path. */
export function globRe(glob) {
  let re = '';
  const g = String(glob);
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') { re += g[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += g[i + 2] === '/' ? 2 : 1; }
    else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}

/** Whether condition `c` holds for `facts`, and why: { ok, why }. Unknown or malformed is never true. */
export function test(c, facts) {
  const f = facts || {};
  const changed = Array.isArray(f.changed) ? f.changed : [];
  if (!c || typeof c !== 'object') return { ok: false, why: 'no condition' };
  if (c.always === true) return { ok: true, why: 'always' };
  if (typeof c.fact === 'string') return { ok: !!f[c.fact], why: c.fact + ' is ' + JSON.stringify(f[c.fact] ?? null) };
  if (Array.isArray(c.eq)) return { ok: f[c.eq[0]] === c.eq[1], why: c.eq[0] + ' is ' + JSON.stringify(f[c.eq[0]] ?? null) };
  if (Array.isArray(c.gte)) {
    const v = Number(f[c.gte[0]]);
    return { ok: Number.isFinite(v) && v >= Number(c.gte[1]), why: c.gte[0] + ' is ' + (Number.isFinite(v) ? v : 'unknown') };
  }
  if (typeof c.changed === 'string') {
    const re = globRe(c.changed);
    const hit = changed.filter((p) => re.test(p));
    return { ok: hit.length > 0, why: hit.length ? 'changed ' + hit.slice(0, 3).join(', ') + (hit.length > 3 ? ' and ' + (hit.length - 3) + ' more' : '') : 'nothing changed matches ' + c.changed };
  }
  if (typeof c.changedIn === 'string') {
    const list = new Set(Array.isArray(f[c.changedIn]) ? f[c.changedIn] : []);
    const hit = changed.filter((p) => list.has(p));
    return { ok: hit.length > 0, why: hit.length ? 'changed ' + hit.join(', ') + ' (' + c.changedIn + ')' : 'no ' + c.changedIn + ' changed' };
  }
  if (typeof c.missing === 'string') {
    const re = globRe(c.missing);
    const ok = !changed.some((p) => re.test(p));
    return { ok, why: ok ? 'nothing changed matches ' + c.missing : 'a change matches ' + c.missing };
  }
  if (typeof c.added === 'string') {
    let re;
    try { re = new RegExp(c.added); } catch (err) { return { ok: false, why: 'bad pattern' }; }
    const files = typeof c.in === 'string' ? globRe(c.in) : null;
    const added = f.added && typeof f.added === 'object' ? f.added : {};
    for (const [p, lines] of Object.entries(added)) {
      if (files && !files.test(p)) continue;
      const i = (lines || []).findIndex((l) => re.test(l));
      if (i >= 0) return { ok: true, why: 'an added line in ' + p + ' matches' };
    }
    return { ok: false, why: 'no added line matches' };
  }
  if (Array.isArray(c.all)) {
    const parts = c.all.map((x) => test(x, f));
    const bad = parts.find((x) => !x.ok);
    return bad ? { ok: false, why: bad.why } : { ok: c.all.length > 0, why: parts.map((x) => x.why).join('; ') };
  }
  if (Array.isArray(c.any)) {
    const good = c.any.map((x) => test(x, f)).find((x) => x.ok);
    return good ? { ok: true, why: good.why } : { ok: false, why: 'none of ' + c.any.length + ' held' };
  }
  if (c.not) { const r = test(c.not, f); return { ok: !r.ok, why: 'not (' + r.why + ')' }; }
  return { ok: false, why: 'unknown condition' };
}

// Describe unsupported or malformed rule conditions.
function condProblems(c, where) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return [where + ': a condition must be an object'];
  const keys = Object.keys(c).filter((k) => k !== 'in');
  if (keys.length !== 1 || !COND_KEYS.includes(keys[0])) return [where + ': a condition has exactly one of ' + COND_KEYS.join(', ')];
  if (keys[0] === 'added') { try { new RegExp(c.added); } catch (err) { return [where + ': bad pattern ' + c.added]; } }
  if (keys[0] === 'all' || keys[0] === 'any') {
    if (!Array.isArray(c[keys[0]]) || !c[keys[0]].length) return [where + ': ' + keys[0] + ' needs a non-empty list'];
    return c[keys[0]].flatMap((x, i) => condProblems(x, where + '.' + keys[0] + '[' + i + ']'));
  }
  if (keys[0] === 'not') return condProblems(c.not, where + '.not');
  return [];
}

/** Every problem in a tables file, or []: the shape, ids, hit policies, otherwise, case targets and their depth. */
export function lint(spec) {
  const s = spec || {};
  const out = [];
  const tables = s.tables && typeof s.tables === 'object' ? s.tables : null;
  if (!tables) return ['no tables'];
  if (!Array.isArray(s.start) || !s.start.length) out.push('start must list the tables a run begins with');
  for (const n of s.start || []) if (!tables[n]) out.push('start names ' + n + ', which is not a table');
  if (s.drive !== undefined) {
    if (!Array.isArray(s.drive)) out.push('drive must be a list of driving statements');
    else s.drive.forEach((d, i) => {
      if (!d || !/^[a-z0-9][a-z0-9-]*$/.test(String(d.id || '')) || !String(d.says || '').trim() || !String(d.by || '').trim()) out.push('drive[' + i + ']: a driving statement needs an id, its words (says) and who set it (by)');
    });
  }
  const caseTargets = new Set();
  const ids = new Set();
  for (const [name, t] of Object.entries(tables)) {
    if (!HITS.includes(t.hit)) out.push(name + ': hit must be one of ' + HITS.join(', '));
    if (!Array.isArray(t.rows)) { out.push(name + ': rows must be a list'); continue; }
    const o = t.otherwise;
    if (!o || !KINDS.includes(o.kind) || !String(o.text || '').trim()) out.push(name + ': every table needs an otherwise with a kind and words');
    t.rows.forEach((r, i) => {
      const at = name + '[' + i + ']';
      if (!r || typeof r !== 'object') { out.push(at + ': not a row'); return; }
      if (!/^[a-z0-9][a-z0-9-]*$/.test(String(r.id || ''))) out.push(at + ': id must be lower-case words joined by -');
      else if (ids.has(r.id)) out.push(at + ': id ' + r.id + ' is used twice'); else ids.add(r.id);
      if (!RULE_ID.test(String(r.rule || ''))) out.push(at + ': rule must name the lesson or playbook id it carries out');
      out.push(...condProblems(r.when, at + '.when'));
      const th = r.then || {};
      if (th.case) { if (!tables[th.case]) out.push(at + ': case names ' + th.case + ', which is not a table'); else caseTargets.add(th.case); }
      else if (!KINDS.includes(th.kind) || !String(th.text || '').trim()) out.push(at + ': then needs a kind (' + KINDS.join(', ') + ') and words, or a case');
    });
  }
  for (const n of caseTargets) {
    if ((tables[n].rows || []).some((r) => r && r.then && r.then.case)) out.push(n + ': a table reached by a case may not hand over again (one level deep)');
  }
  return out;
}

// Evaluate a named table against the current facts.
function runTable(name, tables, facts, depth, outputs, trace) {
  const t = tables[name];
  const matched = [];
  for (const r of t.rows) {
    const v = test(r.when, facts);
    trace.push({ table: name, row: r.id, rule: r.rule, fired: v.ok, why: v.why });
    if (v.ok) { matched.push(r); if (t.hit === 'first') break; }
  }
  if (t.hit === 'unique' && matched.length > 1) {
    outputs.push({ kind: 'ERROR', table: name, rule: null, text: 'more than one row of a unique table matched (' + matched.map((r) => r.id).join(', ') + '): fix the table, and until then read the rules by hand', why: '' });
    return;
  }
  if (!matched.length) { outputs.push({ kind: t.otherwise.kind, table: name, rule: null, row: 'otherwise', text: t.otherwise.text, why: 'no row matched' }); return; }
  for (const r of matched) {
    if (r.then.case) {
      if (depth >= 1) { outputs.push({ kind: 'ERROR', table: name, rule: r.rule, text: 'a case inside a case', why: '' }); continue; }
      runTable(r.then.case, tables, facts, depth + 1, outputs, trace);
    } else {
      const last = trace.filter((x) => x.row === r.id).pop();
      outputs.push({ kind: r.then.kind, table: name, rule: r.rule, row: r.id, text: r.then.text, why: last ? last.why : '' });
    }
  }
}

/** Run the start tables over the facts: { ok, outputs, trace }. ok is false when any output is REFUSE or ERROR. */
export function evaluate(spec, facts) {
  const problems = lint(spec);
  if (problems.length) return { ok: false, outputs: problems.map((p) => ({ kind: 'ERROR', table: null, rule: null, text: 'tables: ' + p, why: '' })), trace: [] };
  const outputs = [];
  const trace = [];
  for (const n of spec.start) runTable(n, spec.tables, facts, 0, outputs, trace);
  for (const o of outputs) o.human = o.kind === 'ASK';
  return { ok: !outputs.some((o) => o.kind === 'REFUSE' || o.kind === 'ERROR'), outputs, trace, drive: Array.isArray(spec.drive) ? spec.drive : [] };
}

/** The plain-words report: each output with its rule, then what the Reactor does not cover. */
export function report(result, opts = {}) {
  const lines = [];
  for (const d of result.drive || []) lines.push('DRIVE  ' + d.says + ' (set by ' + d.by + (d.measure ? '; measured by ' + d.measure : '') + ')');
  if ((result.drive || []).length) lines.push('');
  const order = ['REFUSE', 'ERROR', 'ASK', 'STEP', 'READ'];
  const outs = [...result.outputs].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  for (const o of outs) lines.push(o.kind.padEnd(6) + ' ' + (o.rule ? '[' + o.rule + '] ' : '') + (o.human ? 'A PERSON DECIDES: ' : '') + o.text + (opts.why && o.why ? '\n         because ' + o.why : ''));
  if (opts.why) {
    lines.push('', 'Rows that did not fire:');
    for (const t of result.trace.filter((x) => !x.fired)) lines.push('  ' + t.table + '/' + t.row + ' [' + t.rule + ']: ' + t.why);
  }
  lines.push('', 'The Reactor covers only the mechanical rules in its tables. Judgement rules still apply: read the project\'s rules for the rest.');
  return lines.join('\n');
}

// ---- facts from git (read only) ----

let gitTimeout = 0;   // ms a git call may take (0: no limit); set by the shadow so its whole run stays under its cap
// Run a repository query in the selected directory.
function git(args, cwd) { return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'], ...(gitTimeout ? { timeout: gitTimeout } : {}) }); }

/** Changed paths and their added lines since the merge base with `base`, the working tree and untracked files
 * included. */
export function gitFacts(cwd, base = 'origin/main') {
  const mb = git(['merge-base', base, 'HEAD'], cwd).trim();
  const changed = new Set(git(['diff', '--name-only', mb], cwd).split('\n').filter(Boolean));
  const added = {};
  let file = null;
  for (const line of git(['diff', '-U0', '--no-color', mb], cwd).split('\n')) {
    if (line.startsWith('+++ ')) { file = line.startsWith('+++ b/') ? line.slice(6) : null; if (file) added[file] = added[file] || []; continue; }
    if (file && line.startsWith('+') && !line.startsWith('+++')) added[file].push(line.slice(1));
  }
  for (const p of git(['ls-files', '--others', '--exclude-standard'], cwd).split('\n').filter(Boolean)) {
    changed.add(p);
    try { const buf = fs.readFileSync(path.join(cwd, p)); if (!buf.includes(0)) added[p] = buf.toString('utf8').split('\n'); } catch (err) { /* unreadable: its name still counts */ }
  }
  const status = git(['status', '--porcelain'], cwd).trim();
  let branch = '';
  try { branch = git(['branch', '--show-current'], cwd).trim(); } catch (err) { /* detached */ }
  return { base, mergeBase: mb, changed: [...changed].sort(), added, clean: status === '', branch };
}

/** "--fact name=value" pairs: true, false, numbers and plain words. */
export function parseFacts(list) {
  const out = {};
  for (const kv of list || []) {
    const i = kv.indexOf('=');
    if (i < 1) continue;
    const v = kv.slice(i + 1);
    out[kv.slice(0, i)] = v === 'true' ? true : v === 'false' ? false : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
  }
  return out;
}

// ---- the shadow (phase 2): what the tables would have blocked, recorded, never enforced ----

// Destination for decisions recorded in observation mode.
const SHADOW_FILE = /^reactor-shadow-(\d{4}-\d{2}-\d{2})\.jsonl$/;
// Decisions that prevent work from proceeding.
const BLOCKS = ['REFUSE', 'ASK', 'STEP', 'ERROR'];

/**
 * One shadow run: the tables over this checkout's local git facts (no fetch, no network), under `capMs` in all. The
 * outputs that would hold a change (REFUSE, ASK, STEP, ERROR) go as ONE line appended to the day's file in `dir`
 * (reactor-shadow-YYYY-MM-DD.jsonl: appended, never rewritten), and day files older than `keepDays` are removed in the
 * same call. NEVER THROWS and never blocks: any fault, or a run past its cap, is recorded and said in one line.
 * extraFacts(gitFacts) may add the project's own facts; it runs inside the cap.
 * PHASE 3, THE HARD STOPS: `enforce` lists the REFUSE rows a person has made hard stops (each by name, after the
 * shadow).
 * When one fires, the record says `stopped` and the answer's `stops` holds it with its text, and the caller fails
 * the step.
 * Fail-open on the engine itself: a run that was skipped (slow, a git fault) stops nothing. Returns { line, record,
 * stops }.
 */
export function shadow({ spec, specPath, cwd = process.cwd(), base = 'origin/main', dir, keepDays = 30, capMs = 2000, extraFacts = null, now = Date.now, enforce = [] } = {}) {
  const t0 = now();
  const at = new Date(t0).toISOString();
  let record = { at, ms: 0 };
  let stops = [];
  try {
    gitTimeout = capMs;
    const tables = spec || JSON.parse(fs.readFileSync(specPath, 'utf8'));
    const g = gitFacts(cwd, base);
    record = Object.assign(record, { branch: g.branch || null, mergeBase: g.mergeBase.slice(0, 12), changed: g.changed.length });
    if (now() - t0 > capMs) throw Object.assign(new Error('slow'), { slow: true });
    const extra = extraFacts ? extraFacts(g) : {};
    if (now() - t0 > capMs) throw Object.assign(new Error('slow'), { slow: true });
    const result = evaluate(tables, { ...g, ...extra });
    record.would = result.outputs.filter((o) => BLOCKS.includes(o.kind)).map((o) => ({ kind: o.kind, table: o.table, row: o.row || null, rule: o.rule || null }));
    record.read = result.outputs.filter((o) => o.kind === 'READ').length;
    stops = result.outputs.filter((o) => o.kind === 'REFUSE' && o.row && enforce.includes(o.row)).map((o) => ({ row: o.row, rule: o.rule || null, text: o.text || '' }));
    if (stops.length) record.stopped = stops.map((o) => o.row);
  } catch (err) {
    record.skipped = err && (err.slow || err.code === 'ETIMEDOUT' || err.signal === 'SIGTERM') ? 'slow' : String((err && err.message) || err).split('\n')[0].slice(0, 160);
  } finally { gitTimeout = 0; }
  record.ms = now() - t0;
  if (record.ms > capMs && !record.skipped) { record.skipped = 'slow'; delete record.would; }
  if (record.skipped) { stops = []; delete record.stopped; }
  let wrote = '';
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'reactor-shadow-' + at.slice(0, 10) + '.jsonl'), JSON.stringify(record) + '\n', { mode: 0o600 });
    const cutoff = new Date(t0 - keepDays * 24 * 3600 * 1000).toISOString().slice(0, 10);
    for (const f of fs.readdirSync(dir)) { const m = SHADOW_FILE.exec(f); if (m && m[1] < cutoff) fs.rmSync(path.join(dir, f), { force: true }); }
  } catch (err) { wrote = '; not recorded: ' + String((err && err.message) || err).split('\n')[0].slice(0, 120); }
  const what = record.skipped ? 'shadow skipped: ' + record.skipped : (record.would.length ? 'would hold this change on ' + record.would.map((w) => w.kind + ' ' + (w.row || w.table)).join(', ') : 'would hold nothing');
  const held = stops.length ? ', STOPPED on ' + stops.map((o) => o.row + (o.rule ? ' [' + o.rule + ']' : '')).join(', ') : (enforce.length ? ', nothing stopped' : ', never enforced');
  return { line: '[reactor] ' + what + ' (' + record.ms + ' ms; recorded' + held + ')' + wrote, record, stops };
}

/** The shadow's tally over `dir`: runs, skipped, and per row how often it would have held a change, and on how many
 * branches. */
export function shadowTally(dir) {
  const rows = new Map();
  let runs = 0, skipped = 0, first = null, last = null;
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => SHADOW_FILE.test(f)).sort(); } catch (err) { /* none yet */ }
  for (const f of files) {
    for (const l of fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean)) {
      let r; try { r = JSON.parse(l); } catch (err) { continue; }
      runs++; first = first || r.at; last = r.at;
      if (r.skipped) { skipped++; continue; }
      for (const w of r.would || []) {
        const k = (w.row || 'otherwise') + ' ' + w.kind + (w.rule ? ' [' + w.rule + ']' : '') + ' (' + w.table + ')';
        const e = rows.get(k) || { fired: 0, branches: new Set() };
        e.fired++; if (r.branch) e.branches.add(r.branch);
        rows.set(k, e);
      }
    }
  }
  return { runs, skipped, first, last, rows: [...rows.entries()].map(([k, e]) => ({ row: k, fired: e.fired, branches: e.branches.size })).sort((a, b) => b.fired - a.fired) };
}

// Evaluate the configured rules and report their decisions.
export async function main(argv = process.argv.slice(2), extraFacts = {}) {
  const cmd = argv[0];
  const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const facts = argv.flatMap((a, i) => (a === '--fact' ? [argv[i + 1]] : []));
  const tablesPath = arg('--tables');
  if (cmd === 'shadow-report') {
    const t = shadowTally(arg('--dir') || '.reactor-shadow');
    console.log('shadow: ' + t.runs + ' runs' + (t.runs ? ' from ' + t.first + ' to ' + t.last : '') + ', ' + t.skipped + ' skipped');
    for (const r of t.rows) console.log('  ' + String(r.fired).padStart(4) + ' runs, ' + String(r.branches).padStart(3) + ' branches  ' + r.row);
    return 0;
  }
  if (cmd === 'shadow') {
    // records always; fails its caller only on a row named in --enforce (a hard stop a person chose), never on its
    // own fault
    try {
      const enforce = (arg('--enforce') || '').split(',').map((x) => x.trim()).filter(Boolean);
      const out = shadow({ specPath: tablesPath, base: arg('--base') || 'origin/main', dir: arg('--dir') || '.reactor-shadow', keepDays: Number(arg('--keep-days')) || 30, capMs: Number(arg('--cap-ms')) || 2000, enforce });
      console.log(out.line);
      for (const o of out.stops) console.log('  STOP ' + o.row + (o.rule ? ' [' + o.rule + ']' : '') + ': ' + o.text);
      return out.stops.length ? 1 : 0;
    } catch (err) { console.log('[reactor] shadow skipped: ' + String((err && err.message) || err).split('\n')[0]); }
    return 0;
  }
  if (!['next', 'lint', 'init'].includes(cmd) || !tablesPath) {
    console.log('usage: reactor.mjs next|lint|init|shadow|shadow-report --tables <tables.json> [--base origin/main] [--fact name=value] [--json] [--why] [--dir <records>] [--keep-days 30] [--cap-ms 2000]');
    return 2;
  }
  if (cmd === 'init') {
    if (fs.existsSync(tablesPath)) { console.log(tablesPath + ' is there already: init never overwrites a reactor'); return 1; }
    const seed = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'reactor-seed.json');
    fs.mkdirSync(path.dirname(path.resolve(tablesPath)), { recursive: true });
    fs.copyFileSync(seed, tablesPath);
    console.log('seeded ' + tablesPath + ': edit its driving statement, then add a row for each rule your line pays for');
    return 0;
  }
  const spec = JSON.parse(fs.readFileSync(tablesPath, 'utf8'));
  if (cmd === 'lint') {
    const p = lint(spec);
    console.log(p.length ? p.join('\n') : 'tables clean: ' + Object.keys(spec.tables).length + ' tables, ' + Object.values(spec.tables).reduce((n, t) => n + t.rows.length, 0) + ' rows');
    return p.length ? 1 : 0;
  }
  const all = { ...gitFacts(process.cwd(), arg('--base') || 'origin/main'), ...extraFacts, ...parseFacts(facts) };
  const result = evaluate(spec, all);
  console.log(argv.includes('--json') ? JSON.stringify({ ...result, facts: { ...all, added: undefined } }, null, 2) : report(result, { why: argv.includes('--why') }));
  return result.ok ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.exitCode = await main();
