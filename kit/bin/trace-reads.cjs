// Flow: Record files accessed by a running suite for later dependency comparisons.
// Works with: the harness runner and its project configuration.
// harness/bin/trace-reads.cjs - WHAT A CHECK READS. The harness's pass reuse rests on this file (HARNESS.md, "Keep a
// pass only when nothing it read has changed").
//
// The workflow and the precheck preload this file into every Node process a suite starts
// (NODE_OPTIONS=--require=...). It writes one line for each repository path the process reads, probes or lists, so
// harness/bin/proven-suites.mjs can tell the next run whether anything a suite depends on changed. A suite whose
// files are all unchanged keeps its pass; anything this file cannot see into makes the suite run every time.
//
// It only watches: every patched function calls the original with the same arguments and returns what it returns.
// Lines: r PATH (read or probe: content or presence), d DIR (lists the folder), D DIR (lists everything under it),
// C DIR (copies everything under it), w PATH (writes, creates, renames or deletes), u PATH (withdraws one w: at its
// end the process found PATH as it was before its first write), g ARGS (git ls-files with these arguments), x WHY (a
// program, a read or a network address this file cannot follow). Paths in the temp folder get a t in front (tr, tw,
// td, tD) and only show which suite reads what another suite wrote.
'use strict';

// Destination for recorded file dependencies.
const OUT = process.env.CI_TRACE_FILE;
// Root against which traced paths are resolved.
const ROOT = process.env.CI_TRACE_ROOT;
// npm itself only starts the suite's shell; the node processes that shell starts trace themselves.
const isNpm = /(^|[\\/])(npm|npx)(-cli\.js)?$/.test(process.argv[1] || '');
if (OUT && ROOT && !isNpm) start();

// Begin collecting file reads for the selected suite.
function start() {
  const fs = require('fs');
  const path = require('path');
  const os = require('os');
  const { fileURLToPath } = require('url');
  const cp = require('child_process');
  const crypto = require('crypto');
  const Module = require('module');
  // Tracer filename excluded from its own record.
  const SELF = __filename;
  const root = path.resolve(ROOT);
  const temps = [...new Set([process.env.TMPDIR, process.env.RUNNER_TEMP, os.tmpdir()].filter(Boolean)
    .map((p) => path.resolve(p)))].filter((p) => p !== root && !root.startsWith(p + path.sep) && p !== path.parse(p).root);
  const writeSync = fs.writeSync;
  const statSync = fs.statSync, readFileSync = fs.readFileSync;
  const fd = fs.openSync(OUT, 'a');
  const seen = new Set();
  const emit = (line) => {
    if (seen.has(line)) return;
    seen.add(line);
    try { writeSync(fd, line + '\n'); } catch { /* the record is best effort; a lost line only means a rerun */ }
  };

  const where = (p) => {
    let s;
    if (typeof p === 'string') s = p;
    else if (Buffer.isBuffer(p)) s = p.toString();
    else if (p && typeof p === 'object' && typeof p.href === 'string') s = p.href;
    else return null;
    if (s.startsWith('file:')) { try { s = fileURLToPath(s); } catch { return null; } }
    const abs = path.resolve(s);
    if (abs === root) return { temp: false, rel: '.' };
    if (abs.startsWith(root + path.sep)) return { temp: false, rel: abs.slice(root.length + 1).split(path.sep).join('/') };
    if (temps.some((t) => abs === t || abs.startsWith(t + path.sep))) return { temp: true, rel: abs.split(path.sep).join('/') };
    return null;
  };
  // What a path is before a write: absent, a folder, or a file and its contents.
  const stamp = (abs) => {
    let st;
    try { st = statSync(abs); } catch { return 'absent'; }
    if (st.isDirectory()) return 'folder';
    if (st.size > 64 << 20) return `file ${st.size} ${st.mtimeMs}`;
    try { return 'file ' + crypto.createHash('sha1').update(readFileSync(abs)).digest('hex'); } catch { return 'unreadable'; }
  };
  const unchanged = (abs, was) => (was === 'absent' ? stamp(abs) === 'absent' : was !== 'unreadable' && stamp(abs) === was);
  const firstWrite = new Map();
  const note = (kind, p) => {
    const at = where(p);
    if (!at) return;
    if (!at.temp && (at.rel === '.git' || at.rel.startsWith('.git/'))) return emit('x read inside .git');
    const line = (at.temp ? 't' : '') + kind + ' ' + at.rel;
    if (kind === 'w' && !firstWrite.has(line)) {
      const abs = path.resolve(at.temp ? at.rel : path.join(root, at.rel));
      firstWrite.set(line, { abs, was: stamp(abs) });
    }
    emit(line);
  };
  // A write that left no mark (a folder that was already there, a probe file written and removed) is withdrawn when the
  // process ends. A process that dies first keeps every w line, so a lost withdrawal only means another rerun.
  process.on('exit', () => {
    for (const [line, { abs, was }] of firstWrite) {
      try { if (unchanged(abs, was)) emit(line.replace(/^(t?)w /, '$1u ')); } catch { /* keep the w line */ }
    }
  });

  // Wrap obj[name] so `before(args)` sees (and, for child processes, may extend) the arguments first.
  const wrap = (obj, name, before) => {
    const orig = obj && obj[name];
    if (typeof orig !== 'function' || orig.ciTraced) return;
    const traced = function (...args) {
      try { before(args); } catch { /* never change what the suite sees */ }
      return new.target ? Reflect.construct(orig, args, new.target) : orig.apply(this, args);
    };
    for (const key of Reflect.ownKeys(orig)) {
      if (['length', 'name', 'prototype', 'arguments', 'caller'].includes(key)) continue;
      try { Object.defineProperty(traced, key, Object.getOwnPropertyDescriptor(orig, key)); } catch { /* read-only */ }
    }
    if (orig.prototype) traced.prototype = orig.prototype;
    Object.defineProperty(traced, 'ciTraced', { value: true });
    obj[name] = traced;
  };
  const first = (kind) => (a) => note(kind, a[0]);
  const listing = (a) => note(a[1] && typeof a[1] === 'object' && a[1].recursive ? 'D' : 'd', a[0]);
  const opened = (flags) => (a) => {
    const f = typeof a[flags] === 'function' ? 'r' : a[flags];
    const writes = typeof f === 'number' ? (f & (fs.constants.O_WRONLY | fs.constants.O_RDWR)) !== 0 : /[wa+]/.test(String(f || 'r'));
    const reads = typeof f === 'number' ? (f & fs.constants.O_WRONLY) === 0 : /[r+]/.test(String(f || 'r'));
    if (reads) note('r', a[0]);
    if (writes) note('w', a[0]);
  };
  const both = (a) => { note('r', a[0]); note('w', a[1]); };
  const moved = (a) => { note('w', a[0]); note('w', a[1]); };
  const copied = (a) => { note(a[2] && typeof a[2] === 'object' && a[2].recursive ? 'C' : 'r', a[0]); note('w', a[1]); };

  const reads = ['readFile', 'stat', 'lstat', 'access', 'readlink', 'realpath', 'exists'];
  const writes = ['writeFile', 'appendFile', 'mkdir', 'rm', 'rmdir', 'unlink', 'truncate', 'utimes', 'chmod'];
  for (const name of reads) { wrap(fs, name, first('r')); wrap(fs, name + 'Sync', first('r')); wrap(fs.promises, name, first('r')); }
  for (const name of writes) { wrap(fs, name, first('w')); wrap(fs, name + 'Sync', first('w')); wrap(fs.promises, name, first('w')); }
  wrap(fs.realpath, 'native', first('r'));
  wrap(fs.realpathSync, 'native', first('r'));
  wrap(fs, 'createReadStream', first('r'));
  wrap(fs, 'createWriteStream', first('w'));
  for (const target of [fs, fs.promises]) {
    wrap(target, 'readdir', listing);
    wrap(target, 'opendir', listing);
    wrap(target, 'open', opened(1));
    wrap(target, 'rename', moved);
    wrap(target, 'copyFile', both);
    wrap(target, 'cp', copied);
    wrap(target, 'symlink', both);
    wrap(target, 'link', both);
  }
  for (const target of [fs, fs.promises]) wrap(target, 'glob', () => emit('x reads with fs.glob'));
  wrap(fs, 'globSync', () => emit('x reads with fs.glob'));
  wrap(fs, 'readdirSync', listing);
  wrap(fs, 'opendirSync', listing);
  wrap(fs, 'openSync', opened(1));
  wrap(fs, 'renameSync', moved);
  wrap(fs, 'copyFileSync', both);
  wrap(fs, 'cpSync', copied);
  wrap(fs, 'symlinkSync', both);
  wrap(fs, 'linkSync', both);
  Module.syncBuiltinESMExports();

  // Every module import and require, for both module systems (Node 22.15 and later). Without the hook every suite runs.
  if (typeof Module.registerHooks === 'function') {
    const warn = process.emitWarning;
    process.emitWarning = () => {};
    try {
      Module.registerHooks({ load(url, context, next) { if (url.startsWith('file:')) note('r', url); return next(url, context); } });
    } finally { process.emitWarning = warn; }
  } else emit('x this Node cannot report module loads');

  // Child processes: node children trace themselves (their environment is kept or given the trace settings), Chrome
  // reads the suite's own pages through the suite's servers, and git ls-files is recorded with its arguments. Anything
  // else is a program this file cannot see into, so the suite runs every time.
  const traceEnv = (env) => {
    // NODE_OPTIONS eats a Windows path's backslashes and splits it at a space: forward slashes, in quotes.
    const preloadPath = SELF.replace(/\\/g, '/');
    if (!env || (env.CI_TRACE_FILE === OUT && String(env.NODE_OPTIONS || '').replace(/\\/g, '/').includes(preloadPath))) return env;
    return { ...env, CI_TRACE_FILE: OUT, CI_TRACE_ROOT: ROOT, NODE_OPTIONS: `${env.NODE_OPTIONS || ''} --require=${JSON.stringify(preloadPath)}`.trim() };
  };
  const isNode = (cmd) => cmd === process.execPath || /(^|[\\/])node(\.exe)?$/i.test(cmd);
  const isChrome = (cmd) => /chrom|msedge|headless_shell/i.test(path.basename(cmd));
  const judge = (cmd, args, cwd) => {
    cmd = String(cmd);
    const base = path.basename(cmd);
    if (isNode(cmd)) return true;
    if (isChrome(cmd)) { if (args.some((a) => /^file:/i.test(String(a)))) emit('x Chrome opened a file: address'); return false; }
    const dir = where(cwd || process.cwd());
    if (base === 'git' && args[0] === 'ls-files' && dir && !dir.temp && args.slice(1).every((a) => !/^-/.test(a) || ['-t', '-z', '--'].includes(a))) {
      emit('g ' + JSON.stringify({ cwd: dir.rel, args: args.slice(1).map(String) }));
      return false;
    }
    emit('x runs ' + (base === 'git' ? 'git ' + (args[0] || '') : base));
    return false;
  };
  // spawn(cmd, args?, options?) and the same for spawnSync, execFile and execFileSync.
  const fileCall = (a) => {
    const args = Array.isArray(a[1]) ? a[1] : [];
    const at = Array.isArray(a[1]) ? 2 : 1;
    const opts = a[at] && typeof a[at] === 'object' ? a[at] : null;
    const followed = opts && opts.shell ? shellLine([a[0], ...args].join(' ')) : judge(a[0], args, opts && opts.cwd);
    if (followed && opts && opts.env) a[at] = { ...opts, env: traceEnv(opts.env) };
  };
  // exec(command, options?) and execSync: a shell line; a line that is only node commands is followed.
  const shellLine = (line) => {
    const parts = String(line).split(/&&|\|\||;/).map((s) => s.trim()).filter(Boolean);
    if (parts.length && parts.every((p) => isNode(p.split(/\s+/)[0]))) return true;
    emit('x runs a shell line: ' + String(line).slice(0, 80));
    return false;
  };
  const shellCall = (a) => {
    const opts = a[1] && typeof a[1] === 'object' ? a[1] : null;
    if (shellLine(a[0]) && opts && opts.env) a[1] = { ...opts, env: traceEnv(opts.env) };
  };
  const forkCall = (a) => {
    const at = Array.isArray(a[1]) ? 2 : 1;
    const opts = a[at] && typeof a[at] === 'object' ? a[at] : null;
    if (opts && opts.env) a[at] = { ...opts, env: traceEnv(opts.env) };
  };
  // The network: the suite's own servers (loopback) and a package address pinned to an exact version
  // (name@1.2.3) never change without a commit; any other address can, so the suite runs every time.
  const net = (u) => {
    let url;
    try { url = new URL(typeof u === 'string' ? u : u && typeof u.href === 'string' ? u.href : u && typeof u.url === 'string' ? u.url : ''); } catch { return; }
    if (!/^(https?|wss?):$/.test(url.protocol)) return;
    if (/^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i.test(url.hostname)) return;
    if (/@\d+\.\d+\.\d+(\/|$)/.test(url.pathname)) return;
    emit('x reads ' + url.host + ' from the network');
  };
  const netOptions = (a) => {
    if (typeof a[0] === 'string' || (a[0] && typeof a[0].href === 'string')) return net(a[0]);
    const o = a[0] || {};
    const host = String(o.hostname || o.host || 'localhost').replace(/:\d+$/, '');
    if (!/^(localhost|127(\.\d{1,3}){3}|::1|\[::1\])$/i.test(host)) emit('x reads ' + host + ' from the network');
  };
  if (typeof globalThis.fetch === 'function') wrap(globalThis, 'fetch', (a) => net(a[0]));
  for (const mod of ['http', 'https']) { const m = require(mod); wrap(m, 'request', netOptions); wrap(m, 'get', netOptions); }

  for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) wrap(cp, name, fileCall);
  wrap(cp, 'exec', shellCall);
  wrap(cp, 'execSync', shellCall);
  wrap(cp, 'fork', forkCall);
  Module.syncBuiltinESMExports();
}
