// tools/clean-code.mjs: the clean code check. It holds the clean code standard on a repository's own
// source: file headers, function and named constant comments, no secrets, no names or history notes in code, and the
// size of files and comment lines. The same file runs in every repository that keeps the standard; what differs (the
// files left out, the names, the limits, an optional baseline) lives in the repository's code-standard.json.
// Flow: read code-standard.json, list the first-party source files (git ls-files, minus the skipped ones), check each
// file, then compare the faults with the baseline when there is one: a file may keep at most the faults the baseline
// lists for it, and a file the baseline does not list must be clean. Prints each fault as file:line and exits 1 on any
// fault over the baseline, 0 otherwise. `--write-baseline` rewrites the baseline, and refuses to let any file's count
// grow; `--all` prints every fault, baseline or not; `--files a b` checks only the named files; `--root <dir>`
// checks that folder instead of the one it is run from.
// Works with: code-standard.json (the settings), the standard it holds (its `standard` setting), the parser its
// `parser` setting names (none here), and the repository's own check script.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
// The JavaScript parser the settings name (`parser`, such as espree, a dev dependency), loaded by main(): with it,
// named constants anywhere at a file's top and multi-line template text are read exactly; with none, as in a
// repository with no packages, a constant is an UPPER_CASE const at the start of a line or one indent in.
let espree = null;

// The settings every repository starts from; code-standard.json overrides any of them.
const DEFAULTS = {
  skip: ['(^|/)node_modules/', '(^|/)vendor/', '\\.min\\.js$'],
  kinds: ['js', 'mjs', 'cjs', 'css', 'py', 'rs', 'swift'],
  names: [],
  maxLines: 1500,
  maxWidth: 120,
  minWords: 5,
  baseline: null,
  parser: null,
  standard: 'docs/CODE-STANDARD.md',
};
// A time of day in a comment, which only an ask's history would carry (an example value says "for example").
const TIME_OF_DAY = /\b\d{1,2}:\d\d ?[AP]M\b|\b\d\d:\d\dZ\b/;
// A date in a comment is history unless it is an outside fact: the day a source was checked, a timestamp or example
// value, a spec or release date, or an epoch.
const DATE = /\b(19|20)\d\d-[01]\d-[0-3]\d\b/;
const DATE_FACT = /checked|\d\dT\d\d|\bUTC\b|\bMCP\b|changelog|replaced|released|published|Julian|version|since 1970/i;
// The shapes of keys and tokens that must never sit in a source file.
const SECRET = [
  /ghp_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /\bsk-[A-Za-z0-9]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bre_[A-Za-z0-9]{20,}/,
];

// Reads code-standard.json from the repository root and merges it over the defaults; returns the settings object.
function settings(root) {
  const file = path.join(root, 'code-standard.json');
  const own = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const s = { ...DEFAULTS, ...own };
  s.skipRe = s.skip.map((r) => new RegExp(r));
  s.namesRe = s.names.map((r) => new RegExp(r, 'i'));
  return s;
}

// Lists the files this check covers: tracked and new source files of the configured kinds, minus the skipped ones.
function files(root, s) {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  });
  const ext = new RegExp(`\\.(${s.kinds.join('|')})$`);
  return out
    .split('\n')
    .filter((f) => ext.test(f) && !s.skipRe.some((r) => r.test(f)) && fs.existsSync(path.join(root, f)));
}

// Names the comment family of a file from its extension: js (also mjs, cjs, swift and rs share // comments), py, css.
function kindOf(f) {
  if (f.endsWith('.rs')) return 'rs';
  if (f.endsWith('.py')) return 'py';
  if (f.endsWith('.css')) return 'css';
  if (f.endsWith('.swift')) return 'swift';
  return 'js';
}

// Returns the comment text sitting directly above line i (skipping attributes and decorators), or ''.
function commentAbove(lines, i, kind) {
  let j = i - 1;
  const decorator = kind === 'py' ? /^\s*@/ : kind === 'swift' ? /^\s*@\w/ : /^\s*#\[/;
  while (j >= 0 && decorator.test(lines[j])) j--;
  const words = [];
  const isLine = kind === 'py' ? (l) => /^\s*#(?!!)/.test(l) : (l) => /^\s*\/\/[/!]?/.test(l);
  while (j >= 0 && isLine(lines[j])) {
    words.unshift(lines[j].replace(/^\s*(\/\/[/!]?|#)\s?/, ''));
    j--;
  }
  if (!words.length && j >= 0 && /\*\/\s*$/.test(lines[j])) {
    while (j >= 0) {
      words.unshift(lines[j].replace(/\/\*+|\*\/|^\s*\*/g, ''));
      if (/\/\*/.test(lines[j])) break;
      j--;
    }
  }
  return words.join(' ').trim();
}

// Returns a Python function's docstring when the line after its def opens one (the def's own comment in Python).
function docstringBelow(lines, i) {
  let j = i;
  while (j < lines.length && !/\)\s*(->[^:]*)?:\s*(#.*)?$/.test(lines[j])) j++;
  const next = lines[j + 1] || '';
  const m = next.match(/^\s*[rbu]?("""|''')(.*)$/);
  if (!m) return '';
  const words = [m[2]];
  if (!m[2].includes(m[1]))
    for (let k = j + 2; k < lines.length && k < j + 40; k++) {
      words.push(lines[k]);
      if (lines[k].includes(m[1])) break;
    }
  return words
    .join(' ')
    .replace(/"""|'''/g, '')
    .trim();
}

// Finds the functions in one file: their line and name. Rust test modules and test files are left out (tests name
// what they prove).
function functions(lines, kind, file) {
  const found = [];
  let inTest = (kind === 'rs' && /_tests\.rs$/.test(file)) || /(^|\/)tests?\//.test(file);
  if (inTest && kind !== 'rs') return found;
  lines.forEach((l, i) => {
    if (kind === 'rs') {
      if (/#\[cfg\(test\)\]/.test(l)) inTest = true;
      if (inTest) return;
      const m = l.match(
        /^\s*(?:pub(?:\([a-z]+\))?\s+)?(?:const\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+([a-z_][a-z0-9_]*)/,
      );
      if (m) found.push([i, m[1]]);
    } else if (kind === 'py') {
      const m = l.match(/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/);
      if (m) found.push([i, m[1]]);
    } else if (kind === 'swift') {
      const m = l.match(
        /^\s*(?:@\w+\s+)*(?:(?:public|private|fileprivate|internal|open|override|static|class)\s+)*func\s+([A-Za-z_]\w*)/,
      );
      if (m) found.push([i, m[1]]);
    } else {
      const m = l.match(/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/);
      if (m) found.push([i, m[1]]);
    }
  });
  return found;
}

// Parses a JavaScript file, as a module when it imports or exports, or returns null when it cannot be parsed.
function parseJs(text, f) {
  if (!espree) return null;
  const sourceType = f.endsWith('.mjs') || /^\s*(import|export)\s/m.test(text) ? 'module' : 'script';
  try {
    return espree.parse(text.replace(/^#!.*/, ''), { ecmaVersion: 'latest', sourceType, loc: true, tokens: true });
  } catch {
    return null;
  }
}

// The 0-based lines inside multi-line template literals: text the code writes out, not comments of this file.
function templateLines(ast) {
  const set = new Set();
  for (const t of ast ? ast.tokens : [])
    if (t.type === 'Template' && t.loc.end.line > t.loc.start.line)
      for (let l = t.loc.start.line + 1; l <= t.loc.end.line; l++) set.add(l - 1);
  return set;
}

// The 0-based lines of a file's named constants: in JavaScript an UPPER_CASE name declared at the top level or at the
// top of a wrapping function, in Rust a const or static outside the tests, in Python an UPPER_CASE name at the top
// level.
function namedConstants(lines, kind, f, ast) {
  const found = [];
  if (kind === 'rs') {
    let inTest = /_tests\.rs$/.test(f);
    lines.forEach((l, i) => {
      if (/#\[cfg\(test\)\]/.test(l)) inTest = true;
      if (!inTest && /^(pub(\([a-z]+\))? )?(const|static) [A-Z_0-9]+/.test(l)) found.push(i);
    });
    return found;
  }
  if (kind === 'py') {
    lines.forEach((l, i) => {
      if (/^[A-Z][A-Z0-9_]+\s*(:[^=]+)?=/.test(l)) found.push(i);
    });
    return found;
  }
  if (kind !== 'js') return found;
  if (!ast) {
    // no parser: an UPPER_CASE const declared at the start of a line, or one indent in (a wrapping function's top)
    lines.forEach((l, i) => {
      if (/^( {2})?(export )?(const|let|var) [A-Z][A-Z0-9_]+\s*=/.test(l)) found.push(i);
    });
    return found;
  }
  const bodies = [ast.body];
  for (const s of ast.body) {
    const c = s.type === 'ExpressionStatement' && s.expression.type === 'CallExpression' ? s.expression.callee : null;
    if (c && /FunctionExpression|ArrowFunctionExpression/.test(c.type) && c.body.type === 'BlockStatement')
      bodies.push(c.body.body);
  }
  for (const body of bodies)
    for (const s of body) {
      const d = s.type === 'ExportNamedDeclaration' && s.declaration ? s.declaration : s;
      if (
        d.type === 'VariableDeclaration' &&
        d.declarations.some((x) => x.id.type === 'Identifier' && /^[A-Z][A-Z0-9_]+$/.test(x.id.name))
      )
        found.push(d.loc.start.line - 1);
    }
  return found;
}

// True when a constant has a comment: at the end of its line, or above it or above the first line of its group (lines
// with no blank between them share the comment above the group).
function constantCommented(lines, i, kind) {
  if ((kind === 'py' ? /#\s\S/ : /\/\/ \S/).test(lines[i])) return true;
  for (let j = i - 1; j >= 0; j--) {
    if (/^\s*$/.test(lines[j])) return false;
    if (/^\s*(\/\/|\*\/|#(?!\[))|\*\/\s*$/.test(lines[j])) return true; // a line comment, or a block's end
  }
  return false;
}

// Returns the comment part of one line, or null: what follows //, /* or a leading * (or # in Python).
function commentOf(line, kind) {
  const c = line.match(kind === 'py' ? /(?:^|\s)#(?!!).*$/ : /(\/\/.*|\/\*.*|^\s*\*.*)$/);
  return c ? c[0] : null;
}

// Checks one file and returns its faults as { file, line, what } objects.
function checkFile(root, f, s) {
  const kind = kindOf(f);
  const text = fs.readFileSync(path.join(root, f), 'utf8');
  const lines = text.split('\n');
  const faults = [];
  const add = (i, what) => faults.push({ file: f, line: i + 1, what });
  const ast = kind === 'js' ? parseJs(text, f) : null;
  const inTemplate = templateLines(ast);
  if (lines.length > s.maxLines) add(0, `the file has ${lines.length} lines; split it by area (${s.maxLines} at most)`);
  lines.forEach((l, i) => {
    if (inTemplate.has(i)) return;
    if (s.namesRe.some((r) => r.test(l)))
      add(i, "a person's name: code names no one (the author is credited once, outside the code)");
    const c = commentOf(l, kind);
    if (!c) return;
    if ((TIME_OF_DAY.test(c) && !/for example|e\.g\./i.test(c)) || (DATE.test(c) && !DATE_FACT.test(c)))
      add(i, 'a history note: a comment says what and why, never who asked or when');
    if (l.length > s.maxWidth && /^\s*(\/\/|\/\*|\*|#)/.test(l))
      add(i, `a comment line of ${l.length} characters (${s.maxWidth} at most)`);
    if (SECRET.some((r) => r.test(l))) add(i, 'a comment looks like it holds a secret');
  });
  if (kind === 'css') {
    if (!/^\s*\/\*/.test(lines.find((l) => l.trim() !== '') || ''))
      add(0, 'the file must start with a comment saying what it styles');
    return faults;
  }
  for (const i of namedConstants(lines, kind, f, ast))
    if (!constantCommented(lines, i, kind)) add(i, 'a named constant needs a comment saying what it holds and why');
  let k = 0;
  while (k < lines.length && (/^\s*$/.test(lines[k]) || /^#!/.test(lines[k]) || /^\s*('|")use strict/.test(lines[k])))
    k++;
  const head = [];
  const headRe = kind === 'py' ? /^\s*(#|[rbu]?"""|[rbu]?''')/ : /^\s*(\/\/|\/\*|\*)/;
  let inDoc = false;
  while (k < lines.length && (inDoc || headRe.test(lines[k]))) {
    const quotes = (lines[k].match(/"""|'''/g) || []).length;
    if (quotes % 2 === 1) inDoc = !inDoc;
    head.push(lines[k]);
    k++;
  }
  const h = head.join('\n');
  if (!/Flow:/.test(h) || !/Works with:/.test(h))
    add(0, 'the header must say what the file is for, with "Flow:" and "Works with:" lines');
  for (const [i, name] of functions(lines, kind, f)) {
    const c = commentAbove(lines, i, kind) || (kind === 'py' ? docstringBelow(lines, i) : '');
    if (c.split(/\s+/).filter(Boolean).length < s.minWords)
      add(i, `${name}() needs a comment saying what it does (${s.minWords} words or more)`);
  }
  return faults;
}

// Counts faults by file: the shape the baseline keeps.
function countByFile(faults) {
  const out = {};
  for (const x of faults) out[x.file] = (out[x.file] || 0) + 1;
  return out;
}

// Runs the check over the repository (or the named files), compares with the baseline and exits with its verdict.
async function main() {
  const args = process.argv.slice(2);
  // The folder this check holds: `--root <dir>` when given (before any --files), else the folder it is run from.
  const root = path.resolve(args.includes('--root') ? args[args.indexOf('--root') + 1] : process.cwd());
  const s = settings(root);
  if (s.parser) espree = await import(s.parser);
  const only = args.includes('--files') ? args.slice(args.indexOf('--files') + 1) : null;
  const list = only ? only.filter((f) => fs.existsSync(path.join(root, f))) : files(root, s);
  const faults = list.flatMap((f) => checkFile(root, f, s));
  const counts = countByFile(faults);
  const baseFile = s.baseline ? path.join(root, s.baseline) : null;
  const base = baseFile && fs.existsSync(baseFile) ? JSON.parse(fs.readFileSync(baseFile, 'utf8')).files || {} : {};
  if (args.includes('--write-baseline')) {
    if (!baseFile) throw new Error('code-standard.json names no baseline file');
    const grown = Object.keys(counts).filter((f) => counts[f] > (base[f] || 0) && Object.keys(base).length);
    if (grown.length && !args.includes('--first')) {
      console.error('The baseline only shrinks. These files gained faults; fix them instead:\n' + grown.join('\n'));
      process.exitCode = 1;
      return;
    }
    const sorted = Object.fromEntries(
      Object.keys(counts)
        .sort()
        .map((f) => [f, counts[f]]),
    );
    const total = faults.length;
    const body = { note: 'Faults each file had when the clean code check began; this list only shrinks.', total };
    fs.writeFileSync(baseFile, JSON.stringify({ ...body, files: sorted }, null, 2) + '\n');
    console.log(`baseline written: ${total} fault(s) in ${Object.keys(sorted).length} file(s)`);
    return;
  }
  const over = Object.keys(counts).filter((f) => counts[f] > (base[f] || 0));
  const shown = args.includes('--all') ? faults : faults.filter((x) => over.includes(x.file));
  if (shown.length) console.error(shown.map((x) => `${x.file}:${x.line} ${x.what}`).join('\n'));
  const stale = Object.keys(base).filter((f) => !only && (counts[f] || 0) < base[f]);
  if (stale.length)
    console.log(
      `${stale.length} file(s) now have fewer faults than the baseline: run with --write-baseline to lock it in`,
    );
  if (over.length) {
    console.error(`\n${over.length} file(s) over the clean code standard. The standard: ${s.standard}`);
    process.exitCode = 1; // exitCode, not exit(): exit() can cut a long report short on a pipe
    return;
  }
  const left = Object.keys(base).length ? `; ${faults.length} older fault(s) left in the baseline` : '';
  console.log(
    `clean code: ${list.length} file(s): headers, function and constant comments, no names or history notes, files of` +
      ` ${s.maxLines} lines or less and comment lines of ${s.maxWidth} or less${left}`,
  );
}

main();
