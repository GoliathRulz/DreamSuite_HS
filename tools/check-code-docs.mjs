// Enforces docs/CODE-STANDARD.md sections 1 to 3 on the app's own source.
// Flow: list the first-party source files (git ls-files, minus generated and vendored ones), then for each file check
// its header, every function's comment and every comment for secrets; print each fault with file:line and exit 1 on any
// fault, 0 when clean.
// Works with: npm test (package.json runs it before cargo test); docs/CODE-STANDARD.md is the rule it holds.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const SKIP = [
  /^kit\//,
  /^ui\/vendor\//,
  /^ui\/avalon\//,
  /^ui\/help-pack\.js$/,
  /^ui\/voice\//,
  /^samples\//,
  /^node_modules\//,
  /^art\/samantha\/codex-prototype\//,
]; // the last: another agent's scripts, kept as it handed them in
const MIN_WORDS = 5;
const SECRET = [
  /ghp_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /\bsk-[A-Za-z0-9]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bre_[A-Za-z0-9]{20,}/,
];

// Lists the files this check covers: tracked and new Rust, JavaScript and Python files, minus the skipped ones.
function files(root) {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  });
  return out
    .split('\n')
    .filter((f) => /\.(rs|js|mjs|py)$/.test(f) && !SKIP.some((r) => r.test(f)) && fs.existsSync(root + '/' + f));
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

// Checks one file and returns its faults as "file:line what" strings.
function checkFile(root, f) {
  const kind = f.endsWith('.rs') ? 'rs' : f.endsWith('.py') ? 'py' : 'js';
  const text = fs.readFileSync(root + '/' + f, 'utf8');
  const lines = text.split('\n');
  const faults = [];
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
  const root = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
  const all = files(root).flatMap((f) => checkFile(root, f));
  if (all.length) {
    console.error(all.join('\n'));
    console.error(`\n${all.length} code documentation fault(s). The standard: docs/CODE-STANDARD.md`);
    process.exit(1);
  }
  console.log('code documentation: every file has its header and every function its comment');
}

main();
