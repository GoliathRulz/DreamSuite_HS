// Flow: Select a project role and send the supplied prompt through its configured provider.
// Works with: ./roles.mjs.
// harness/ai/ask.mjs - ask the AI for a role from a terminal, a script or the runner (npm run harness:ai -- ...):
//
//   npm run harness:ai -- check              each role's provider and model, and whether its key variable is set
//   npm run harness:ai -- check --live       the same, then one tiny ask per provider to prove the key and model work
//   npm run harness:ai -- qc "Review this"   ask the QC role; the answer goes to stdout, the token counts to stderr
//   git diff | npm run harness:ai -- qc --system harness/ai/qc.txt --max 4000      the prompt from stdin
//
// The key is read from the environment variable ai.roles.json names, and never printed. Each ask's token counts go to
// the Admin's folder (.harness-console/ai-usage-YYYY-MM.jsonl, or HARNESS_CONSOLE_DATA), where the AI roles tile shows
// them. Exit codes: 0 answered, 1 refused or failed, 2 not set up.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRoles, rolesView, ask, AI_ROLES, FILE } from './roles.mjs';

// Harness directory containing the model adapters.
const KIT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// Project directory used for role configuration.
const ROOT = process.env.HARNESS_ROOT ? path.resolve(process.env.HARNESS_ROOT) : path.dirname(KIT);
// Usage ledger location for recording provider requests.
const USAGE = process.env.HARNESS_CONSOLE_DATA ? path.resolve(process.env.HARNESS_CONSOLE_DATA) : path.join(ROOT, '.harness-console');
// Readable explanations for unsuccessful role requests.
const SAID = { 'no-provider': 'No provider is named for this role.', 'no-key': 'The key variable is not set.', refused: 'The provider declined to answer.', 'no-answer': 'The provider did not answer.', empty: 'The prompt is empty.', 'too-long': 'The prompt is too long.', 'bad-answer': 'The provider\'s answer could not be read.' };

// Collect the prompt from standard input.
function readStdin() { try { return fs.readFileSync(0, 'utf8'); } catch (err) { return ''; } }

// Run the selected role and report its answer.
async function main(argv) {
  const r = readRoles(ROOT);
  const cmd = argv[0];
  if (!cmd || cmd === '--help' || cmd === '-h') { process.stdout.write('npm run harness:ai -- check [--live] | <' + AI_ROLES.map((x) => x.id).join('|') + '> [prompt] [--system file] [--max N]\n'); return 0; }
  if (!r.found) { process.stderr.write(FILE + ' is not there yet: the setup page (npm run harness:setup) makes it, or see harness/ai/README.md.\n'); return 2; }
  r.problems.forEach((p) => process.stderr.write('problem: ' + p + '\n'));
  if (cmd === 'check') {
    const view = rolesView(r.config);
    let ready = r.problems.length === 0;
    for (const v of view) {
      process.stdout.write(v.name.padEnd(5) + ' ' + (v.provider ? v.provider + ' (' + v.model + '), key in ' + v.keyEnv + ': ' + (v.keySet ? 'set' : 'NOT SET') : 'no provider named') + '\n');
      if (!v.provider || !v.keySet) ready = false;
    }
    if (argv.includes('--live')) {
      const seen = new Set();
      for (const v of view) {
        if (!v.provider || !v.keySet || seen.has(v.provider)) continue;
        seen.add(v.provider);
        const a = await ask(r.config, v.id, { prompt: 'Reply with the one word: ready', maxTokens: 256 }, { usageDir: USAGE });
        process.stdout.write('live ' + v.provider + ': ' + (a.ok ? 'answered' : 'failed, ' + (SAID[a.reason] || a.reason) + (a.detail ? ' (' + a.detail + ')' : '')) + '\n');
        if (!a.ok) ready = false;
      }
    }
    process.stdout.write(ready ? 'Every role is ready.\n' : 'Not every role is ready yet.\n');
    return ready ? 0 : 2;
  }
  if (!AI_ROLES.some((x) => x.id === cmd)) { process.stderr.write('unknown role or command: ' + cmd + '\n'); return 2; }
  let system = '', max = 4096; const words = [];
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--system') system = fs.readFileSync(argv[++i], 'utf8');
    else if (argv[i] === '--max') max = Number(argv[++i]);
    else words.push(argv[i]);
  }
  const prompt = words.length ? words.join(' ') : readStdin();
  const a = await ask(r.config, cmd, { system, prompt, maxTokens: max }, { usageDir: USAGE });
  if (!a.ok) { process.stderr.write((SAID[a.reason] || 'Failed: ' + a.reason) + (a.detail ? ' ' + a.detail : '') + '\n'); return a.reason === 'no-provider' || a.reason === 'no-key' ? 2 : 1; }
  process.stdout.write(a.text + (a.text.endsWith('\n') ? '' : '\n'));
  process.stderr.write(a.provider + ' (' + a.model + '): ' + (a.usage ? a.usage.in + ' tokens in, ' + a.usage.out + ' out' : 'no token counts') + (a.stop === 'cut-short' ? '; the answer was cut short by --max' : '') + '\n');
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (err) => { process.stderr.write('ai: ' + (err && err.message) + '\n'); process.exitCode = 1; });
}
export { main };
