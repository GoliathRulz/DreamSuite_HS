// Flow: Match changed files to feature boundaries and decide which checks apply.
// Works with: the harness runner and its project configuration.
// bin/scope-skip.mjs - A FEATURE'S SUITES RUN ONLY WHEN THE CHANGE TOUCHES WHAT LAUNCHES THAT FEATURE (rule P-37).
//
// Some suites test one feature through a heavy, slow or fragile path (a headset in a browser, a device lab, a GPU) and
// read a lot of shared code on the way, so a change anywhere in that shared code picks them although the feature did
// not
// move. The owner may name such a feature's suites and what launches it (a scope); then a change that touches nothing
// in the scope does not run them. Pure functions; the project wires them into its precheck and its gate.
//
// A scope (JSON): { "suites": ["check:x-vr", ...], "pathWords": ["vr", "xr"], "files": ["a/exact.js", "*/vendor/x.js"],
//   "tokens": ["navigator.xr", ...] }. A changed file is in scope when a word of its path (split at / _ . -) is one of
//   pathWords, when it matches a files entry (a leading "*/" matches any folder), or when its text before or after the
//   change holds a token (so adding or removing the code that launches the feature both count). The scope file itself
//   and a changed script line of a scoped suite count too. "notes": ["docs/changes/", ...] names folders (or files) of
// notes, handoffs and lessons: a note launches nothing, so its NAME never counts (a handoff file named for a VR fix is
//   not the VR fix), though a listed launch file there still does (kit lesson P-38).
//
// What it never does: skip a suite that is not in the scope; skip when the change list is unknown; skip a suite whose
// newest record is not a pass (a red stays red until it passes); or decide anything for a run that checks every suite.
// The project keeps a refresh or a full run that still runs them, so their passes do not go stale for ever.

/** The words of a path, lower case: "js/village-vr.js" -> ["js", "village", "vr", "js"]. */
export const pathWords = (file) => String(file).toLowerCase().split(/[\/_.\-]+/).filter(Boolean);

const globOk = (pattern, file) => (pattern.startsWith('*/') ? file === pattern.slice(2) || file.endsWith(pattern.slice(1)) : file === pattern);

/**
 * Why this change touches the scope, or null when it does not.
 * changed: the changed paths. scope: the scope object. text(rev, file): a file's text at 'base' or 'head', null when
 * absent. scopeFile: the scope's own path. scriptsBase/scriptsHead: the suite scripts before and after (objects).
 * changed === null (unknown) counts as touched: nothing is skipped on a guess.
 */
export function scopeTouched(changed, scope, { text = () => null, scopeFile = null, scopeFileNew = false, scriptsBase = {}, scriptsHead = {} } = {}) {
  if (!Array.isArray(changed)) return 'the change list is unknown';
  const words = new Set((scope.pathWords || []).map((w) => String(w).toLowerCase()));
  const files = scope.files || [];
  const tokens = scope.tokens || [];
  // ignore: the rule's own code, named for the feature but launching nothing (the scope's tool, its kit part).
  const ignore = scope.ignore || [];
  const notes = scope.notes || [];
  for (const f of changed) {
    // The rule's own bookkeeping is not the feature: the change that brings the scope file in, or a
    // new suite's script line, launches nothing. An edit of a scope that was already there still counts.
    if (scopeFile && f === scopeFile) { if (scopeFileNew) continue; return f + ' (the scope itself)'; }
    if (ignore.some((p) => globOk(p, f))) continue;
    // A note's name says what it is about, not what it launches (P-38): "notes" folders never count by a path word.
    const isNote = notes.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p));
    const w = isNote ? null : pathWords(f).find((x) => words.has(x));
    if (w) return f + ' (its path names "' + w + '")';
    if (files.some((p) => globOk(p, f))) return f + ' (a file that launches it)';
  }
  // tokenIn: the file endings the tokens are read in (code that can launch it); none listed reads every file. A
  // document
  // that names the launch call launches nothing.
  const tokenIn = scope.tokenIn || null;
  if (tokens.length) {
    for (const f of changed) {
      if (tokenIn && !tokenIn.some((e) => f.endsWith(e))) continue;
      if (ignore.some((p) => globOk(p, f)) || (scopeFile && f === scopeFile)) continue;
      for (const rev of ['head', 'base']) {
        const t = text(rev, f);
        if (typeof t !== 'string') continue;
        const tok = tokens.find((k) => t.includes(k));
        if (tok) return f + ' (' + (rev === 'head' ? 'it holds ' : 'it held ') + tok + ')';
      }
    }
  }
  for (const s of scope.suites || []) {
    if (scriptsBase[s] && scriptsBase[s] !== (scriptsHead[s] || null)) return 'the script line of ' + s;
  }
  return null;
}

/**
 * Split picked suites into those that run and those the scope leaves out. touched: scopeTouched's answer.
 * lastResult(s): the suite's newest recorded result ('pass', 'fail' or undefined for none); a 'fail' always runs (a red
 * stays red), a pass or no record at all is left out (a new suite waits for the first change that touches its feature,
 * the owner's rule). Returns { run: [...], left: [{ s, why }] }.
 */
export function splitByScope(picked, scope, touched, lastResult = () => 'pass') {
  const inScope = new Set(scope.suites || []);
  const run = [], left = [];
  for (const s of picked) {
    if (!inScope.has(s) || touched) { run.push(s); continue; }
    const r = lastResult(s);
    if (r !== undefined && r !== null && r !== 'pass') { run.push(s); continue; }
    left.push({ s, why: 'the change touches nothing that launches it, and its last result is ' + (r === 'pass' ? 'a pass' : 'none yet') });
  }
  return { run, left };
}
