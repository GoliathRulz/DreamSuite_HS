// Flow: Compare sparse checkout entries and report unintended changes in order.
// Works with: the harness runner and its project configuration.
// harness/bin/checkout-order.mjs - reject incidental sparse-list reordering before a paid gate (P-32).
// Reads a workflow at a Git base and on disk; writes nothing and never changes proof or selection.
// blocks extracts literal YAML sparse-checkout blocks; reordered compares retained entries, including duplicates.
// CLI: node harness/bin/checkout-order.mjs --base origin/main --workflow .github/workflows/security.yml
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Extract block-scalar checkout lists. Non-list workflow text is deliberately ignored. */
export function blocks(text) {
  const lines = String(text).split(/\r?\n/), out = [];
  for (let i = 0; i < lines.length; i++) {
    const start = /^(\s*)sparse-checkout:\s*\|[-+]?\s*$/.exec(lines[i]);
    if (!start) continue;
    const list = [];
    while (i + 1 < lines.length) {
      const line = lines[i + 1];
      if (line.trim() && line.match(/^\s*/)[0].length <= start[1].length) break;
      i++;
      if (line.trim() && !line.trim().startsWith('#')) list.push(line.trim());
    }
    out.push(list);
  }
  return out;
}

/** True if common entries changed order. Additions/removals alone do not trip this guard. */
export function reordered(before, after) {
  const common = new Set(before.filter(x => after.includes(x)));
  return JSON.stringify(before.filter(x => common.has(x))) !== JSON.stringify(after.filter(x => common.has(x)));
}

/** New literal file paths, without the leading slash, for a project's authoritative membership matcher.
 * Patterns and directory rules are not file promises; they still receive normal gate input validation. */
export function addedLiterals(before, after) {
  return after.filter(line => !before.includes(line)
    && /^\/[A-Za-z0-9._@+ -]+(?:\/[A-Za-z0-9._@+ -]+)*$/.test(line)).map(line => line.slice(1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2), value = flag => args[args.indexOf(flag) + 1];
    if (!args.includes('--base') || !args.includes('--workflow')) throw new Error('Expected --base REF --workflow PATH');
    const file = value('--workflow'), base = value('--base');
    const before = blocks(execFileSync('git', ['show', `${base}:${file}`], { encoding: 'utf8' }));
    const after = blocks(fs.readFileSync(file, 'utf8'));
    if (before.length !== after.length) throw new Error('Checkout block count changed; review the workflow structure before promotion.');
    if (before.some((list, i) => reordered(list, after[i]))) throw new Error('Retained checkout entries changed order. Preserve their order; a reorder invalidates gate reuse.');
    console.log('Checkout order preserved. Normal gate input/proof checks still apply.');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
