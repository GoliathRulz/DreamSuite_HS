// Flow: Select environment variables for a suite and manage its child process.
// Works with: the harness runner and its project configuration.
// harness/bin/suite-env.mjs - what a suite may see of this machine, and what it leaves behind.
//
// WHAT A SUITE SEES IS A NAMED LIST (LESSONS.md R-11). A suite runs the branch's code, so it never gets the harness's
// own keys (HARNESS_KEY) or any other key on the machine: it gets the shell, locale, temp, Node, proxy and CA
// settings it needs, the harness's own HARNESS_* switches, and the names your harness.config.json lists in
// "suiteEnv". Names compare without case, as Windows does, and keep their spelling. A name that says it holds a secret
// (KEY, TOKEN, SECRET, PASSWORD, AUTH, COOKIE, SESSION, CREDENTIAL, PRIVATE) never passes, even when listed.
//
// A SUITE CLEANS UP AFTER ITSELF (LESSONS.md T-32). Each suite runs in a temp folder of its own; what it leaves there
// is counted, named in the log and on the run's row, and removed, and the run's own temp folder goes when the run ends.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// Variables available in a suite process.
export const SUITE_ENV = Object.freeze([
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LANGUAGE', 'TERM', 'TZ', 'TMPDIR', 'TEMP', 'TMP', 'PWD', 'DISPLAY',
  'CI', 'NODE_ENV', 'NODE_OPTIONS', 'NODE_EXTRA_CA_CERTS', 'NODE_COMPILE_CACHE', 'SSL_CERT_FILE', 'SSL_CERT_DIR',
  'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'ALL_PROXY', 'CHROME_PATH', 'PUPPETEER_EXECUTABLE_PATH', 'XDG_RUNTIME_DIR',
  'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME', 'COLORTERM', 'FORCE_COLOR', 'NO_COLOR',
  'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES',
  'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE', 'OS', 'CI_TRACE_FILE', 'CI_TRACE_ROOT',
]);
// Related groups of environment settings.
const FAMILY = /^(LC_[A-Z_]+|HARNESS_[A-Z0-9_]+|NPM_CONFIG_[A-Z0-9_]+)$/;
// Pattern recognizing potentially sensitive variable names.
export const SECRET_WORD = /KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH|COOKIE|SESSION|PRIVATE/;
// Certificate settings passed to child processes.
const CERT_NAMES = /^(SSL_CERT_FILE|SSL_CERT_DIR|NODE_EXTRA_CA_CERTS)$/;

/** May a suite see the variable `name`? `extra`: the names harness.config.json lists in "suiteEnv". */
export function suiteMaySee(name, extra) {
  const up = String(name).toUpperCase();
  if (SECRET_WORD.test(up) && !CERT_NAMES.test(up)) return false;
  if (SUITE_ENV.includes(up) || FAMILY.test(up)) return true;
  return (extra || []).some((e) => String(e).toUpperCase() === up);
}

/** The environment a suite gets: only the names it may see, with their own spelling. */
export function suiteEnv(env, extra) {
  const out = {};
  for (const [k, v] of Object.entries(env || {})) if (suiteMaySee(k, extra)) out[k] = v;
  return out;
}

/** What a suite left in its temp folder: { files, bytes, names } (up to five top-level names). */
export function leftIn(dir) {
  // Regular files only, as the gate's `find -type f` counts, and none of Chrome's own scratch at the top
  // ((.)org.chromium.Chromium.* or, from Google Chrome, (.)com.google.Chrome.*: its shared memory and its
  // single-instance lock). Chrome makes those, not the suite;
  // they are removed with the folder all the same (lesson CI-155).
  let files = 0, bytes = 0;
  const holding = new Set();
  const walk = (d, depth, top) => {
    let list = [];
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch (err) { return; }
    for (const e of list) {
      if (depth === 0 && /^\.?(org\.chromium\.Chromium|com\.google\.Chrome)\./.test(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < 64) walk(p, depth + 1, top || e.name); }
      else if (e.isFile()) { files++; holding.add(top || e.name); try { bytes += fs.lstatSync(p).size; } catch (err) { /* gone */ } }
    }
  };
  walk(dir, 0, null);
  return { files, bytes, names: [...holding].sort().slice(0, 5) };
}

/** Remove a folder and all in it, a few tries apart for a browser still letting go of its files. */
export function removeAll(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); return true; } catch (err) { return false; }
}

// For the suites themselves (LESSONS.md T-32): a suite that kills its browser and removes the profile at once leaves
// it behind, because the kill only sends a signal and the browser writes for a moment more. Stop, wait, then remove.
const gone = (proc) => !proc || proc.exitCode !== null || proc.signalCode !== null;
// Wait for the launched process to finish.
function waitExit(proc, ms) {
  if (gone(proc)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const t = setTimeout(() => { proc.off('exit', done); resolve(gone(proc)); }, ms);
    // Complete the wait and release pending listeners.
    function done() { clearTimeout(t); resolve(true); }
    proc.once('exit', done);
  });
}

/** Stop a child process and wait until it is gone: SIGTERM, then SIGKILL after `graceMs`. True once it has exited. */
export async function stopProcess(proc, graceMs = 3000) {
  if (gone(proc)) return true;
  try { proc.kill('SIGTERM'); } catch (err) { /* already gone */ }
  if (await waitExit(proc, graceMs)) return true;
  try { proc.kill('SIGKILL'); } catch (err) { /* already gone */ }
  return waitExit(proc, 2000);
}

/** How long removeTree waits after a folder has gone, for a late writer to bring it back (rule T-32). */
export const SETTLE_MS = 250;
/** Remove a folder, retrying for up to `ms` while late writers finish. True when it is gone. Safe in an exit
 * handler. */
export function removeTree(dir, ms = 5000) {
  if (!dir) return true;
  const until = Date.now() + ms;
  for (;;) {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }); } catch (err) { /* tried again below */ }
    // gone is gone only once a late writer has had its moment: Chrome's GPU cache and profile files can come back a
    // fraction of a second after the folder went, on a loaded machine (rule T-32)
    if (!fs.existsSync(dir)) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, SETTLE_MS); if (!fs.existsSync(dir)) return true; }
    if (Date.now() > until) return false;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  }
}

// NOTHING OUTLIVES ITS LAUNCHER (rule T-32): the first import of this file starts the launcher watchdog
// (browser-guard.mjs).
export { ORPHAN_LOG, GUARD_SOURCE, guardLauncher } from './browser-guard.mjs';

const made = new Set();
let hooked = false;
/** A new temp folder that is removed when this process exits. */
export function tempFolder(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  made.add(dir);
  if (!hooked) { hooked = true; process.on('exit', () => { for (const d of made) removeTree(d); }); }
  return dir;
}

/** The text of a call's arguments from just after its "(" to its matching ")", skipping quoted text. */
function callText(s, from) {
  let depth = 1, q = null;
  for (let i = from; i < s.length && i < from + 4000; i++) {
    const ch = s[i];
    if (q) { if (ch === '\\') i++; else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { q = ch; continue; }
    if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return s.slice(from, i);
  }
  return s.slice(from, from + 4000);
}

/** The places in a file's text where it starts Chrome (a spawn whose arguments name --user-data-dir) and stops it
 *  without stopProcess: a `.kill(` of that handle after its spawn and before the next spawn. [{ handle, line }], empty
 *  when the file cleans up as T-32 says. The precheck reads every tracked file with it and fails the run on any it
 *  names, so a new suite cannot bring the kill-then-remove race back. */
export function chromeKillsWithoutStop(text) {
  const s = String(text || '');
  const spawns = [...s.matchAll(/\bspawn\(/g)].map((m) => m.index);
  const chromes = [];
  for (const m of s.matchAll(/(?:(\w+)\s*=\s*|\w+\.push\()spawn\(/g)) {
    const at = m.index + m[0].length;
    if (/--user-data-dir/.test(callText(s, at))) chromes.push({ at: at - 'spawn('.length, handle: m[1] || null });
  }
  if (!chromes.length) return [];
  const bad = [];
  for (const c of chromes) {
    if (!c.handle) { if (!/\bstopProcess\(/.test(s)) bad.push({ handle: '(a pushed spawn)', line: s.slice(0, c.at).split('\n').length }); continue; }
    const end = spawns.find((x) => x > c.at) ?? s.length;
    const re = new RegExp('\\b' + c.handle + '\\??\\.kill\\(', 'g');
    for (const k of s.slice(c.at, end).matchAll(re)) bad.push({ handle: c.handle, line: s.slice(0, c.at + k.index).split('\n').length });
    if (!new RegExp('stopProcess\\(\\s*' + c.handle + '\\b').test(s)) bad.push({ handle: c.handle, line: s.slice(0, c.at).split('\n').length, never: true });
  }
  return bad;
}
