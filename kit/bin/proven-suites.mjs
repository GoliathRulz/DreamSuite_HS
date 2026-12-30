// Flow: Fingerprint suite inputs and determine which earlier results remain valid.
// Works with: ./config.mjs.
// harness/bin/proven-suites.mjs - RERUN ONLY THE SUITES WHOSE FILES CHANGED (HARNESS.md, "Keep a pass only when
// nothing it read has changed"; LESSONS.md P-4).
//
//   node harness/bin/proven-suites.mjs list      the gate's suites in order, one line (the workflow's loop reads it)
//   node harness/bin/proven-suites.mjs reset-paths   the folders emptied before each suite, checked (config.mjs)
//   node harness/bin/proven-suites.mjs select    before the suites: which passes this run keeps (on the hosted CI)
//   node harness/bin/proven-suites.mjs record    after the suites: what each one read, as this run's proof artifact
//
// Every suite the workflow runs is traced (harness/bin/trace-reads.cjs): which repository files it read, probed,
// listed or copied, which git ls-files it asked for, and whether it ran anything the trace cannot see into. After the
// suites, `record` writes that down with each file's git blob as the run's proof artifact. Before the suites of the
// next run, `select` reads the recent records and keeps a suite's pass only when:
//
//   - the record comes from this repository's harness workflow, made by the same workflow, tracer, chooser, settings
//     and package.json as this run (their contents are read from the CI host at the recording run's commit, not from
//     the record), on the same machine identity, read whole (`fingerprint`: Node's own binary, the runner image, the
//     system, the browser's files and the installed fonts); an identity that could not be read keeps nothing;
//   - the suite passed there, less than `freshHours` ago, and the trace saw everything it did;
//   - every file it read is byte for byte the same (the same git blob), every folder it listed holds the same names,
//     and every git ls-files it asked for answers the same.
//
// Everything else runs: a suite with no record, a changed file, a failure, a program the trace cannot follow, a run
// started by hand, a changed workflow or tool. The suites in `alwaysRun` (sign-in, accounts, money, attack probes) run
// on every push whatever the record says. A suite that runs also runs the suites whose writes it read and the suites
// that read its writes. Missing evidence or any error means every suite runs. A kept pass names the run that actually
// executed it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { NOT_AN_INPUT, CONFIG_FILE } from './config.mjs';


const hash = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);

// What a key file is worth: its whole text, except the two read in part. text null: the file is not there.
// package.json without its scripts (each suite's own script is one of its inputs) and harness.config.json without the
// settings that change no suite's answer (the suite list among them), so adding a suite reruns that suite and the ones
// whose files changed, not all of them.
export function keyValue(file, text) {
  if (text === null || text === undefined) return 'absent';
  if (file === 'package.json') {
    const pkg = JSON.parse(text);
    delete pkg.scripts;
    // engines only asks npm for a Node version; the fingerprint already holds the exact Node binary, so a change
    // to it alone keeps every pass (lesson CI-483).
    delete pkg.engines;
    return 'pkg:' + hash(JSON.stringify(pkg));
  }
  if (file === CONFIG_FILE) {
    const c = JSON.parse(text);
    for (const k of NOT_AN_INPUT) delete c[k];
    return 'cfg:' + hash(JSON.stringify(c, Object.keys(c).sort()));
  }
  const run = suiteRunPart(text);
  if (run !== null) return 'wf:' + hash(withoutSparse(run));
  return 'text:' + hash(text);
}

// The gate workflow counts only by the part that decides how a suite runs (LESSONS.md P-4): the gate job from its
// header through the suites step, without full-line comments (a #! stays in). Triggers, the steps after the suites
// (record, upload, the sender) and comments change no suite's answer, so editing them keeps every pass. Found by its
// markers, whatever the workflow file is called; null for any other file.
export const WF_JOB = '\n  harness-gate:\n';
export const WF_AFTER_SUITES = '\n      - name: Record what each suite read\n';
// Extract the suite invocation from a workflow step.
export function suiteRunPart(text) {
  const from = text.indexOf(WF_JOB), to = text.indexOf(WF_AFTER_SUITES);
  if (from < 0 || to < from) return null;
  return text.slice(from, to).split('\n').filter((l) => !/^\s*#(?!!)/.test(l)).join('\n');
}
// THE CHECKOUT LIST IS NOT THE WHOLE WORKFLOW (LESSONS.md P-32): the gate job's sparse-checkout list decides which
// files are on disk, not how a suite runs, so it leaves the workflow's value; each record carries the list it ran
// under,
// and choose reruns only the suites whose reads touch a path whose plain line was added or removed. Any other change to
// the list (a pattern, a negation, a new order) keeps no record, as before.
const SPARSE_BLOCK = /^( *)sparse-checkout: \|\n((?:\1  .*\n)*)/m;
// Strip sparse checkout details before comparison.
export function withoutSparse(part) {
  return part.replace(SPARSE_BLOCK, (m, pad) => pad + 'sparse-checkout: |\n' + pad + '  SPARSE\n');
}
/** The suites job's sparse-checkout lines, in order, or null when the job has none (or the text is not there). */
export function sparseList(text) {
  if (text === null || text === undefined) return null;
  const part = suiteRunPart(text);
  const m = part === null ? null : SPARSE_BLOCK.exec(part);
  return m ? m[2].split('\n').map((l) => l.trim()).filter(Boolean) : null;
}
const LITERAL = /^\/[A-Za-z0-9._@+ -]+(?:\/[A-Za-z0-9._@+ -]+)*\/?$/;
/**
 * What moved between two lists: [] when they are the same, the paths of the plain lines added or removed when that is
 * all that changed (the paths whose being on disk can have changed lie under them, whatever the other lines say), and
 * null for anything else (a pattern, a negation, a moved line, one list missing): the record is then not used.
 */
export function sparseFlips(was, now) {
  if (was === null && now === null) return [];
  if (!Array.isArray(was) || !Array.isArray(now)) return null;
  if (was.join('\n') === now.join('\n')) return [];
  // a line counts as moved when it appears a different number of times (a repeated line is one line said twice)
  const count = (list) => list.reduce((m, l) => m.set(l, (m.get(l) || 0) + 1), new Map());
  const ca = count(was), cb = count(now);
  const moved = [...new Set([...was, ...now])].filter((l) => ca.get(l) !== cb.get(l));
  const kept = (list) => list.filter((l) => !moved.includes(l)).join('\n');
  if (kept(was) !== kept(now)) return null;
  if (!moved.length || !moved.every((l) => LITERAL.test(l))) return null;
  return moved.map((l) => l.replace(/^\//, '').replace(/\/$/, ''));
}
/** Whether a read (a trace key) can have seen a flipped path: the path itself, a file under it, a folder above it, or
 *  any git ls-files listing (read whole, never narrowed here). A script's own npm line never can. */
export function readTouches(key, flips) {
  if (!flips.length) return null;
  const kind = key.slice(0, key.indexOf(' ')), ref = key.slice(kind.length + 1);
  if (kind === 'n') return null;
  if (kind === 'g') return flips[0];
  return flips.find((p) => ref === '.' || ref === p || ref.startsWith(p + '/') || p.startsWith(ref + '/')) || null;
}
const scriptsOf = (text) => { try { return (text && JSON.parse(text).scripts) || {}; } catch { return {}; } };

// What a trace line depends on, worked out from git's index (the same for any checkout of a commit, sparse or not).
// blobs: every tracked path with `mode:blob`; lsFiles(args, cwd): the output of git ls-files with those arguments;
// scripts: package.json's scripts (a suite's `n` input is its own npm script and the pre and post scripts npm adds).
export function makeState(blobs, lsFiles, scripts = {}, keys = {}) {
  const paths = [...blobs.keys()].sort();
  const under = (dir) => {
    if (dir === '.') return paths;
    const prefix = dir + '/';
    let lo = 0, hi = paths.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (paths[mid] < prefix) lo = mid + 1; else hi = mid; }
    const out = [];
    for (let i = lo; i < paths.length && paths[i].startsWith(prefix); i++) out.push(paths[i]);
    return out;
  };
  const cut = (dir) => (dir === '.' ? 0 : dir.length + 1);
  const value = (key) => {
    const kind = key.slice(0, key.indexOf(' '));
    const ref = key.slice(kind.length + 1);
    if (kind === 'r') return blobs.get(ref) || (under(ref).length ? 'folder' : 'absent');
    if (kind === 'd') return 'list:' + hash([...new Set(under(ref).map((p) => p.slice(cut(ref)).split('/')[0]))].join('\n'));
    if (kind === 'D') return 'tree:' + hash(under(ref).join('\n'));
    if (kind === 'C') return blobs.get(ref) || 'copy:' + hash(under(ref).map((p) => p + ' ' + blobs.get(p)).join('\n'));
    if (kind === 'g') { const { cwd, args } = JSON.parse(ref); return 'git:' + hash(lsFiles(args, cwd)); }
    if (kind === 'n') return 'npm:' + hash(JSON.stringify([scripts[ref], scripts['pre' + ref], scripts['post' + ref]]));
    throw new Error('Unknown trace line ' + key);
  };
  const memo = new Map();
  return { blobs, keys, value: (key) => { if (!memo.has(key)) memo.set(key, value(key)); return memo.get(key); } };
}

/** The key files' texts from one `git cat-file --batch` (one process, not one per file), each cut at its own length. */
export function keyTexts(root, blobs, files, env = process.env, run = execFileSync) {
  const ids = [...new Set(files.filter((f) => blobs.has(f)).map((f) => blobs.get(f).split(':')[1]))];
  const texts = new Map();
  if (ids.length) {
    const output = run('git', ['cat-file', '--batch'], { cwd: root, env, input: ids.join('\n') + '\n', timeout: 30000, maxBuffer: 64 << 20 });
    let offset = 0;
    for (const id of ids) {
      const newline = output.indexOf(10, offset);
      const header = output.toString('utf8', offset, newline).split(' ');
      const length = Number(header[2]);
      if (header[0] !== id || header[1] !== 'blob' || !Number.isSafeInteger(length) || length < 0 || newline < 0 || newline + length + 1 >= output.length) throw new Error('Incomplete key blob snapshot');
      texts.set(id, output.toString('utf8', newline + 1, newline + 1 + length));
      offset = newline + length + 2;
    }
  }
  return (f) => (blobs.has(f) ? texts.get(blobs.get(f).split(':')[1]) : null);
}

/** The state of git's index in `root` (or of the index `env.GIT_INDEX_FILE` names), with the key files' values. */
export function indexState(root, files, env = process.env) {
  const out = execFileSync('git', ['ls-files', '-s', '-z'], { cwd: root, env, maxBuffer: 256 << 20 }).toString();
  const blobs = new Map();
  for (const rec of out.split('\0')) {
    if (!rec) continue;
    const tab = rec.indexOf('\t');
    const [mode, sha] = rec.slice(0, tab).split(' ');
    blobs.set(rec.slice(tab + 1), mode + ':' + sha);
  }
  const text = keyTexts(root, blobs, [...new Set([...files, 'package.json'])], env);
  const keys = {};
  for (const f of files) { try { keys[f] = keyValue(f, text(f)); } catch (err) { keys[f] = 'unreadable'; } }
  const state = makeState(blobs, (args, cwd) => execFileSync('git', ['ls-files', ...args], { cwd: path.join(root, cwd), env, maxBuffer: 256 << 20 }).toString(),
    scriptsOf(text('package.json')), keys);
  // the gate workflow's checkout list (P-32): the key file that holds the gate job
  const wf = files.find((f) => { const t = text(f); return typeof t === 'string' && suiteRunPart(t) !== null; });
  state.sparse = wf ? sparseList(text(wf)) : null;
  return state;
}

/** The Chrome a browser check would start, in its own words, or 'none'. */
export function chromeVersion(env = process.env) {
  for (const bin of [env.CHROME_PATH, 'google-chrome', 'chromium', 'chromium-browser'].filter(Boolean)) {
    try { return execFileSync(bin, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 }).trim(); } catch { /* not this one */ }
  }
  return 'none';
}

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };

/** The browser a check would start: CHROME_PATH when it is set (and nothing else then), else the first usual name on
 * PATH. */
export function findBrowser(env = process.env) {
  if (env.CHROME_PATH) return isFile(env.CHROME_PATH) ? env.CHROME_PATH : null;
  for (const dir of String(env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) if (isFile(path.join(dir, name))) return path.join(dir, name);
  }
  return null;
}

// The machine a pass was made on, read whole (schema 2): Node's own binary, the system, the browser's files and the
// installed fonts with their configuration, since a font changes every layout check's measurements. A part that cannot
// be read leaves the identity incomplete, and an incomplete identity keeps no pass. On Windows `chrome.exe --version`
// can open the user's own browser and there is no font inventory to read, so the identity is refused before the
// browser is touched. No browser at all is an identity too ('none'), for a project with no browser checks.
/** The kernel's major.minor ("6.18" from "6.18.44-fc-v470"), or the whole string when it has no such start. */
export const kernelLine = (release) => (/^(\d+\.\d+)(?:[.\-+_]|$)/.exec(String(release)) || [null, String(release)])[1];

// Combine runtime and dependency identities for reuse decisions.
export function fingerprint(keys, files, env = process.env) {
  const fp = { schema: 2, complete: false, node: process.version, image: `${env.ImageOS || '?'} ${env.ImageVersion || '?'}` };
  try {
    if (process.platform === 'win32') throw new Error('Windows environment identity is not supported');
    const command = (bin, args) => execFileSync(bin, args, { env, encoding: 'utf8', timeout: 30000, maxBuffer: 32 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const digestFile = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    const browser = findBrowser(env);
    if (browser) {
      const real = fs.realpathSync(browser);
      // Chrome's Linux entry is a shell wrapper: the executable it starts counts too.
      const executable = path.join(path.dirname(real), 'chrome');
      fp.chrome = command(browser, ['--version']);
      fp.browser = hash(JSON.stringify([path.resolve(browser), real, digestFile(real), isFile(executable) ? digestFile(executable) : null]));
    } else { fp.chrome = 'none'; fp.browser = 'none'; }
    fp.runtime = digestFile(process.execPath);
    // Desktop bindings change headless rendering even with identical browser bytes (CI-359), and so do the
    // software renderer's settings the suites now see (CI-530); those join only when set, so a machine without
    // them keeps its passes.
    const renderer = ['SWIFTSHADER_THREADS', 'SWIFTSHADER_ANY_CHROMIUM', 'CHROMIUM_WEBGL_RENDERER', 'CHROMIUM_WEBGL_RENDERER_FIRST',
      'ANGLE_FEATURE_OVERRIDES_ENABLED', 'ANGLE_FEATURE_OVERRIDES_DISABLED'].filter(name => env[name] != null).map(name => name + '=' + env[name]);
    fp.graphics = hash(JSON.stringify(['DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR'].map(name => env[name] || '').concat(renderer)));
    // The kernel by its line (6.18), never its build tag: a cloud container's restart moved 6.18.44-fc-v445 to fc-v470
    // and every pass made before it was thrown away (LESSONS.md P-6). The userland suites run on is os-release, Node,
    // Chrome, the fonts and the runner image, all in the fingerprint whole.
    fp.os = hash(JSON.stringify([process.platform, process.arch, kernelLine(os.release()), process.platform === 'linux' ? fs.readFileSync('/etc/os-release', 'utf8') : os.version()]));
    const fonts = [...new Set(command('fc-list', ['--format=%{file}\n']).split('\n').filter(Boolean))].sort();
    const configs = command('fc-conflist', []).split('\n').map((line) => /^[+-]\s+(.+?):\s/.exec(line)?.[1]).filter(Boolean).sort();
    if (!fonts.length || !configs.length) throw new Error('font inventory unavailable');
    fp.fonts = hash(JSON.stringify([fonts.map((f) => [f, digestFile(f)]), configs.map((f) => [f, digestFile(f)]), env.FONTCONFIG_FILE || '', env.FONTCONFIG_PATH || '', env.LANG || '', env.LC_ALL || '']));
    fp.complete = true;
  } catch { /* an identity read in part never keeps a pass */ }
  for (const f of files) fp[f] = keys[f] || 'absent';
  return fp;
}

export const sameFingerprint = (a, b) => !!a && !!b && a.schema === 2 && b.schema === 2 && a.complete === true && b.complete === true
  && Object.keys(b).length === Object.keys(a).length && Object.keys(b).every((k) => a[k] === b[k]);

// One suite's trace lines: its inputs (with their values now), what it could not be traced through, and what it wrote.
export function parseTrace(text) {
  const reads = new Set(), temps = new Set(), opaque = new Set(), marks = new Map();
  const mark = (key, n) => marks.set(key, (marks.get(key) || 0) + n);
  for (const line of String(text).split('\n')) {
    const sp = line.indexOf(' ');
    if (sp < 0) continue;
    const kind = line.slice(0, sp), ref = line.slice(sp + 1);
    if (['r', 'd', 'D', 'C', 'g'].includes(kind)) reads.add(kind + ' ' + ref);
    else if (['tr', 'td', 'tD', 'tC'].includes(kind)) temps.add(kind.slice(1) + ' ' + ref);
    // Each process writes a w line once per path, and a u line when its write left the path as it found it.
    else if (kind === 'w' || kind === 'tw') mark((kind === 'w' ? 'repo ' : 'temp ') + ref, 1);
    else if (kind === 'u' || kind === 'tu') mark((kind === 'u' ? 'repo ' : 'temp ') + ref, -1);
    else if (kind === 'x') opaque.add(ref);
  }
  const writes = new Set([...marks].filter(([, n]) => n > 0).map(([k]) => k));
  return { reads, temps, writes, opaque };
}

// npm is not traced, so a suite's npm script must be node commands only: anything else it starts would read unseen.
export function scriptGap(script) {
  if (typeof script !== 'string') return 'it has no npm script';
  const other = script.split(/&&|\|\||[;|]/).map((p) => p.trim()).find((p) => !/^node\s/.test(p));
  return other === undefined ? null : 'its npm script runs ' + (other.split(/\s+/)[0] || 'an empty command');
}

/** The first trace gap of a suite's npm script, or of the pre and post scripts npm runs around it. */
export function scriptsGap(scripts, s) {
  return [scripts[s], scripts['pre' + s], scripts['post' + s]].map((x, i) => (i && x === undefined ? null : scriptGap(x))).find(Boolean) || null;
}

// The record for the suites this run executed, in the gate's order. A suite that reads a file an earlier suite wrote,
// or lists or probes a folder an earlier suite wrote into, depends on it: whenever one of them runs again, the other
// runs too. The workflow empties the resetPaths folders before every suite, so what one suite leaves there never
// reaches the next.
export function recordEntries(order, traces, results, state, runUrl, resetPaths = ['data']) {
  const writers = new Map(), under = new Map();
  const reset = (scope, ref) => scope === 'repo' && resetPaths.some((d) => ref === d || ref.startsWith(d + '/'));
  const entries = {};
  for (const s of order) {
    if (!results[s]) continue;
    const t = traces[s];
    const deps = new Set();
    if (t) {
      const reads = [...[...t.reads].filter((k) => !k.startsWith('g ')).map((k) => 'repo ' + k), ...[...t.temps].map((k) => 'temp ' + k)];
      for (const read of reads) {
        const [scope, kind] = read.split(' ', 2);
        const key = scope + ' ' + read.slice(scope.length + kind.length + 2);
        for (const by of [writers.get(key), ...(under.get(key) || [])]) if (by && by !== s) deps.add(by);
      }
    }
    const inputs = {};
    if (t) for (const k of [...t.reads, 'n ' + s].sort()) inputs[k] = state.value(k);
    entries[s] = {
      result: results[s].result, ran: runUrl, at: results[s].at, inputs,
      opaque: t ? [...t.opaque].sort() : ['no record of what it read'], deps: [...deps],
    };
    if (!t) continue;
    for (const w of t.writes) {
      const [scope] = w.split(' ', 1);
      const ref = w.slice(scope.length + 1);
      if (reset(scope, ref)) continue;
      writers.set(w, s);
      // Every folder above the written path (a temp folder's own root and '/' aside), and '.' for the repository.
      const parts = ref.split('/');
      const tops = scope === 'repo' ? ['.', ...parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'))]
        : parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/')).filter((a) => a.split('/').length > 2);
      for (const a of tops) {
        const k = scope + ' ' + a;
        if (!under.has(k)) under.set(k, new Set());
        under.get(k).add(s);
      }
    }
  }
  return entries;
}

// Which suites keep a pass. proofs: trusted records, newest first. Returns { reused: Map(suite -> entry), why: Map }.
export function choose(order, proofs, state, fp, now, freshHours = 24, always = new Set()) {
  // a record's checkout list against this run's (P-32): one that differs other than by plain lines is not used
  const flipsOf = new Map(proofs.map((p) => [p, sparseFlips(p.sparse === undefined ? null : p.sparse, state.sparse === undefined ? null : state.sparse)]));
  const usable = proofs.filter((p) => sameFingerprint(p.fingerprint, fp) && flipsOf.get(p) !== null);
  const reused = new Map(), why = new Map(), deps = new Map();
  for (const s of order) {
    let reason = always.has(s) ? 'it runs on every push (alwaysRun)'
      : usable.length ? 'no pass on record' : 'no record from a run like this one';
    // the reason is the newest record's (records come newest first), not the last one looked at (lesson CI-178)
    let said = false;
    const note = (r) => { if (!said) { reason = r; said = true; } };
    for (const p of usable) {
      const e = p.suites && p.suites[s];
      if (!e) continue;
      if (!deps.has(s)) deps.set(s, e.deps || []);
      if (always.has(s)) break;
      if (e.result !== 'pass') { note('it failed in ' + e.ran); continue; }
      if (e.opaque && e.opaque.length) { note('its trace is incomplete: ' + e.opaque[0]); continue; }
      if (!(now - Date.parse(e.at) < freshHours * 3600e3)) { note(`its pass is more than ${freshHours} hours old`); continue; }
      const changed = Object.keys(e.inputs || {}).find((k) => state.value(k) !== e.inputs[k]);
      if (changed) { note('changed: ' + changed.slice(2)); continue; }
      const flips = flipsOf.get(p);
      const seen = flips.length ? Object.keys(e.inputs || {}).map((k) => readTouches(k, flips)).find(Boolean) : null;
      if (seen) { note('the checkout list changed at ' + seen); continue; }
      reused.set(s, e);
      break;
    }
    if (!reused.has(s)) why.set(s, reason);
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const s of order) {
      if (reused.has(s)) continue;
      for (const d of deps.get(s) || []) {
        if (reused.has(d)) { reused.delete(d); why.set(d, `${s} reads what it writes`); grew = true; }
      }
      for (const r of order) {
        if (reused.has(r) && (deps.get(r) || []).includes(s)) { reused.delete(r); why.set(r, `it reads what ${s} writes`); grew = true; }
      }
    }
  }
  return { reused, why };
}

// The gate's own steps are in harness/bin/proven-gate.mjs (LESSONS.md P-4): fetching and trusting records, the
// estimate, the forecast and writing the record out. This file is a key file, so a change to it voids every kept pass;
// it holds only what makes or reads a pass, and the commands stay `node harness/bin/proven-suites.mjs ...`.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // not awaited here: the gate's file imports this one, which must finish loading first
  import('./proven-gate.mjs').then(({ cli }) => cli(process.argv)).catch((err) => { console.error(err); process.exit(1); });
}
