// Enforces docs/CODE-STANDARD.md sections 1 to 6 on the app's own source: headers, function and constant comments,
// no secrets, no names or history notes, and file and comment line sizes.
// Flow: list the first-party source files (git ls-files, minus generated and vendored ones), then for each file check
// its header, every function's and named constant's comment, every comment for secrets, names and history notes, the
// file's length and each comment line's length; print each fault with file:line and exit 1 on any fault, 0 when clean.
// Works with: npm test (package.json runs it before cargo test); docs/CODE-STANDARD.md is the rule it holds.
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import * as espree from 'espree';

// Files this check leaves out (generated or vendored), the fewest words a comment needs, and the shapes of secrets.
const SKIP = [
  /^kit\//,
  /^ui\/vendor\//,
  /^ui\/avalon\//,
  /^ui\/help-pack\.js$/,
  /^ui\/licenses\.js$/,
  /^ui\/voice\//,
  /^ui\/sam3d\//,
  /^samples\//,
  /^node_modules\//,
  /^art\/samantha\/codex-prototype\//,
]; // the last: another agent's scripts, kept as it handed them in
const MIN_WORDS = 5;
// The longest a file may be, and the widest a comment line may be (the formatters hold code lines to the same width).
const MAX_LINES = 1500;
const MAX_WIDTH = 120;
// A person's name in code (the author is credited once, in AUTHORS and the README), and a time of day, which only an
// ask's history would carry.
const NAMES = [/\bGoliath\b/i, /\bFrenchik\b/i];
const TIME_OF_DAY = /\b\d{1,2}:\d\d ?[AP]M\b/;
// A date in a comment is history unless it is an outside fact: the day a source was checked, a timestamp or example
// value, a spec or release date, or an epoch.
const DATE = /\b(19|20)\d\d-[01]\d-[0-3]\d\b/;
const DATE_FACT = /checked|\d\dT\d\d|\bUTC\b|\bMCP\b|changelog|replaced|released|published|Julian|version|since 1970/i;
const SECRET = [
  /ghp_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /\bsk-[A-Za-z0-9]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bre_[A-Za-z0-9]{20,}/,
];

// Lists the files this check covers: tracked and new Rust, JavaScript, Python and CSS files, minus the skipped ones.
function files(root) {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  });
  return out
    .split('\n')
    .filter((f) => /\.(rs|js|mjs|py|css)$/.test(f) && !SKIP.some((r) => r.test(f)) && fs.existsSync(root + '/' + f));
}

// Returns the comment text sitting directly above line i (skipping attributes and blank-free decorators), or ''.
function commentAbove(lines, i, kind) {
  let j = i - 1;
  while (j >= 0 && /^\s*#\[/.test(lines[j])) j--;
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

// Finds the functions in one file: their line and name. Rust test modules are left out (tests name what they prove),
// both inline ones and a module's tests kept in a file of their own (<module>_tests.rs).
function functions(lines, kind, file) {
  const found = [];
  let inTest = kind === 'rs' && /_tests\.rs$/.test(file);
  lines.forEach((l, i) => {
    if (kind === 'rs') {
      if (/#\[cfg\(test\)\]/.test(l)) inTest = true;
      if (inTest) return;
      const m = l.match(
        /^\s*(?:pub(?:\([a-z]+\))?\s+)?(?:const\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+([a-z_][a-z0-9_]*)/,
      );
      if (m) found.push([i, m[1]]);
    } else if (kind === 'py') {
      const m = l.match(/^\s*def\s+([A-Za-z_]\w*)/);
      if (m) found.push([i, m[1]]);
    } else {
      const m = l.match(/^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/);
      if (m) found.push([i, m[1]]);
    }
  });
  return found;
}

// Parses a JavaScript file, as a module when it imports or exports, or returns null when it cannot be parsed.
function parseJs(text, f) {
  const sourceType = f.endsWith('.mjs') || /^\s*(import|export)\s/m.test(text) ? 'module' : 'script';
  try {
    return espree.parse(text, { ecmaVersion: 'latest', sourceType, loc: true, tokens: true });
  } catch {
    return null;
  }
}

// The lines inside multi-line template literals: text the code writes out, not comments of this file.
function templateLines(ast) {
  const set = new Set();
  for (const t of ast ? ast.tokens : [])
    if (t.type === 'Template' && t.loc.end.line > t.loc.start.line)
      for (let l = t.loc.start.line + 1; l <= t.loc.end.line; l++) set.add(l - 1);
  return set;
}

// The 0-based lines of a file's named constants: in JavaScript an UPPER_CASE name declared at the top level or at the
// top of a wrapping function, in Rust a const or static outside the tests.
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
  if (kind !== 'js' || !ast) return found;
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
function constantCommented(lines, i) {
  if (/\/\/ \S/.test(lines[i])) return true;
  for (let j = i - 1; j >= 0; j--) {
    if (/^\s*$/.test(lines[j])) return false;
    if (/^\s*(\/\/|\*\/|#(?!\[))/.test(lines[j])) return true;
  }
  return false;
}

// Checks one file and returns its faults as "file:line what" strings.
function checkFile(root, f) {
  const kind = f.endsWith('.rs') ? 'rs' : f.endsWith('.py') ? 'py' : f.endsWith('.css') ? 'css' : 'js';
  const text = fs.readFileSync(root + '/' + f, 'utf8');
  const lines = text.split('\n');
  const faults = [];
  const ast = kind === 'js' ? parseJs(text, f) : null;
  const inTemplate = templateLines(ast);
  if (lines.length > MAX_LINES)
    faults.push(`${f}:1 the file has ${lines.length} lines; split it by area (${MAX_LINES} at most)`);
  lines.forEach((l, i) => {
    if (inTemplate.has(i)) return;
    if (NAMES.some((r) => r.test(l))) faults.push(`${f}:${i + 1} a person's name: code names no one (see AUTHORS)`);
    const c = l.match(kind === 'py' ? /#(?!!).*$/ : /(\/\/.*|\/\*.*|^\s*\*.*)$/);
    if (!c) return;
    if (TIME_OF_DAY.test(c[1]) || (DATE.test(c[1]) && !DATE_FACT.test(c[1])))
      faults.push(`${f}:${i + 1} a history note: a comment says what and why, never who asked or when`);
    if (l.length > MAX_WIDTH && /^\s*(\/\/|\/\*|\*|#)/.test(l))
      faults.push(`${f}:${i + 1} a comment line of ${l.length} characters (${MAX_WIDTH} at most)`);
  });
  if (kind === 'css') {
    if (!/^\s*\/\*/.test(lines.find((l) => l.trim() !== '') || ''))
      faults.push(`${f}:1 the file must start with a comment saying what it styles`);
    return faults;
  }
  for (const i of namedConstants(lines, kind, f, ast))
    if (!constantCommented(lines, i))
      faults.push(`${f}:${i + 1} a named constant needs a comment saying what it holds and why`);
  let k = 0;
  while (k < lines.length && (/^\s*$/.test(lines[k]) || /^#!/.test(lines[k]) || /^\s*('|")use strict/.test(lines[k])))
    k++;
  const head = [];
  const headRe = kind === 'py' ? /^\s*#/ : /^\s*(\/\/|\/\*|\*)/;
  while (k < lines.length && headRe.test(lines[k])) {
    head.push(lines[k]);
    k++;
  }
  const h = head.join('\n');
  if (!/Flow:/.test(h) || !/Works with:/.test(h))
    faults.push(`${f}:1 the header must say what the file is for, with "Flow:" and "Works with:" lines`);
  for (const [i, name] of functions(lines, kind, f)) {
    const c = commentAbove(lines, i, kind);
    if (c.split(/\s+/).filter(Boolean).length < MIN_WORDS)
      faults.push(`${f}:${i + 1} ${name}() needs a comment above it saying what it does (${MIN_WORDS} words or more)`);
  }
  lines.forEach((l, i) => {
    if (/(\/\/|#|\/\*|\*)/.test(l) && SECRET.some((r) => r.test(l)))
      faults.push(`${f}:${i + 1} a comment or line looks like it holds a secret`);
  });
  return faults;
}

// Runs the check over the repository and exits with its verdict.
function main() {
  const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
  const all = files(root).flatMap((f) => checkFile(root, f));
  if (all.length) {
    console.error(all.join('\n'));
    console.error(`\n${all.length} clean code fault(s). The standard: docs/CODE-STANDARD.md`);
    process.exit(1);
  }
  console.log(
    'clean code: every file has its header, every function and named constant its comment, no names or history notes,' +
      ` files of ${MAX_LINES} lines or less and comment lines of ${MAX_WIDTH} or less`,
  );
}

main();
