#!/usr/bin/env node
/**
 * validate.mjs - THE VALIDATION REPORT: every test a build went through, what it tested, how it came out, its risk and
 * what fixes it, in one file the Admin's Validation center reads. Produced by the Harness Kit.
 *
 *   node harness/validation/validate.mjs [--root .] [--build <id>] [--out validation-report/report.json] [--json]
 *
 * It reads what the project's own checks already wrote; it runs nothing but the kit's encryption scan (which only reads
 * files). Sources, each optional:
 *   - .harness/runs.jsonl: the newest precheck run. Each suite is one test; a suite from an older commit than HEAD is
 *     "old", a skipped one "skipped". Its area comes from harness.config.json
 *     "validation": { "areas": { suite: area } },
 *     else from its name (secur, secret, audit, crypto, csp, auth, sign -> security; 508, a11y, access -> a11y).
 *   - s508-report/results.json: each Section 508 finding (required = High, optional = Low, notes left out).
 *   - crypto.config.json present: the encryption scan; a blocking finding is High, a warning Low.
 *   - validation-report/audit.json: `npm audit --json` output, written by the project (network is the project's call).
 * A finding about a leaked key, a way round sign-in or a failed installer signature is marked noException.
 * The report is hashed (SHA-256 over every field but sha256), so the Admin can prove it is unchanged since it was made.
 *
 * Flow: sources -> items -> scoring.mjs score() -> report.json. Works with: scoring.mjs, README.md, the Admin's
 * Validation center (it scores again with the exceptions it holds), selftest/run.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { score, AREAS } from './scoring.mjs';

/** The report's format version. */
export const VERSION = 1;
/** Words in a suite name that make it a security test, and an accessibility test. */
const SECURITY_WORDS = /secur|secret|audit|crypto|csp|auth|sign/i;
const A11Y_WORDS = /508|a11y|access/i;
/** Words in a finding that mean it can never be excepted. */
const NO_EXCEPTION = /secret|leak|key-?shaped|credential|auth-?bypass|sign-?in bypass|installer.?sig|signature (failed|mismatch)/i;

/** Reads a JSON file, or null. */
function readJson(f) {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
}

/** The git commit at HEAD, or ''. */
function head(root) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

/** A suite's area: the config's word for it, else its name. */
export function areaOf(suite, areas = {}) {
  if (AREAS.includes(areas[suite])) return areas[suite];
  if (A11Y_WORDS.test(suite)) return 'a11y';
  if (SECURITY_WORDS.test(suite)) return 'security';
  return 'function';
}

/** The risk of a failed suite in an area. */
const suiteRisk = (area) => (area === 'function' ? 'medium' : 'high');

/** Items from the newest finished precheck run in runs.jsonl. */
export function fromRuns(text, commit, areas) {
  const runs = String(text || '')
    .split('\n')
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter((r) => r && r.kind === 'precheck' && Array.isArray(r.suites) && r.result !== 'running');
  const run = runs[runs.length - 1];
  if (!run) return { items: [], run: null };
  const old = commit && run.git && run.git.commit && run.git.commit !== commit;
  const items = run.suites.map((s) => {
    const area = areaOf(s.s, areas);
    const outcome = old ? 'old' : s.r === 'pass' || s.r === 'kept' ? 'pass' : s.r === 'fail' ? 'fail' : 'skipped';
    return {
      key: 'suite:' + s.s,
      area,
      test: s.s,
      what: 'the project check ' + s.s + (s.r === 'kept' ? ' (kept: nothing it reads changed since it passed)' : ''),
      outcome,
      risk: outcome === 'pass' ? 'low' : suiteRisk(area),
      detail: old ? 'ran on an older commit than this build' : '',
      fix: outcome === 'fail' ? 'run it locally, fix the cause and run it again' : '',
      noException: NO_EXCEPTION.test(s.s),
    };
  });
  return { items, run: { ref: run.ref, started: run.started, commit: (run.git && run.git.commit) || '' } };
}

/** Items from a Section 508 results.json. */
export function from508(r) {
  if (!r || !Array.isArray(r.findings)) return [];
  const out = [{ key: 's508:run', area: 'a11y', test: 'Section 508 gate', what: (r.screens || []).length + ' screens at ' + (r.sizes || []).join(', '), outcome: r.verdict === 'pass' ? 'pass' : 'fail', risk: r.verdict === 'pass' ? 'low' : 'high', detail: '', fix: '', noException: false }];
  for (const f of r.findings) {
    if (f.tier !== 'required' && f.tier !== 'optional') continue;
    out.push({
      key: 's508:' + f.rule + ':' + (f.screen || '') + ':' + (f.target || '').slice(0, 80),
      area: 'a11y',
      test: f.rule + (f.sc ? ' (WCAG ' + f.sc + ')' : ''),
      what: String(f.what || '').slice(0, 300),
      outcome: 'fail',
      risk: f.tier === 'required' ? 'high' : 'low',
      detail: [f.screen, f.size, f.target].filter(Boolean).join(' | ').slice(0, 300),
      fix: String(f.fix || '').slice(0, 300),
      noException: false,
    });
  }
  return out;
}

/** Items from the encryption scan's result. */
export function fromCrypto(r) {
  if (!r || !Array.isArray(r.findings)) return [];
  const out = [{ key: 'crypto:scan', area: 'security', test: 'Encryption level scan', what: 'code and settings held to level ' + r.level, outcome: r.ok ? 'pass' : 'fail', risk: r.ok ? 'low' : 'high', detail: '', fix: '', noException: false }];
  for (const f of r.findings)
    out.push({
      key: 'crypto:' + f.rule + ':' + f.file + ':' + f.line,
      area: 'security',
      test: 'Encryption rule ' + f.rule,
      what: String(f.what || '').slice(0, 300),
      outcome: 'fail',
      risk: f.severity === 'block' ? 'high' : 'low',
      detail: f.file + ':' + f.line,
      fix: f.stepDown ? 'listed step-down: ' + f.stepDown : 'use what the level allows (harness/crypto/LEVELS.md)',
      noException: false,
    });
  return out;
}

/** Items from `npm audit --json` output (npm 7 and later). */
export function fromAudit(a) {
  if (!a || typeof a.vulnerabilities !== 'object') return [];
  const v = Object.values(a.vulnerabilities);
  const out = [{ key: 'audit:packages', area: 'security', test: 'Known security holes in packages', what: 'every package checked against the npm advisory database', outcome: v.length ? 'fail' : 'pass', risk: v.length ? 'high' : 'low', detail: v.length + ' with an advisory', fix: '', noException: false }];
  for (const x of v) {
    const sev = ['critical', 'high', 'moderate', 'low', 'info'].includes(x.severity) ? x.severity : 'medium';
    out.push({
      key: 'audit:' + x.name,
      area: 'security',
      test: 'Package ' + x.name,
      what: 'a known security hole in ' + x.name + ' ' + (x.range || ''),
      outcome: 'fail',
      risk: sev === 'moderate' ? 'medium' : sev,
      detail: (Array.isArray(x.via) ? x.via.map((y) => (typeof y === 'string' ? y : y.title)).join('; ') : '').slice(0, 300),
      fix: x.fixAvailable ? 'update ' + x.name + (x.fixAvailable.version ? ' to ' + x.fixAvailable.version : '') : 'no fix released yet: plan a replacement or an exception',
      noException: false,
    });
  }
  return out;
}

/** The SHA-256 the report carries: over every field but sha256, as JSON. */
export function hashOf(r) {
  const { sha256, ...rest } = r;
  return crypto.createHash('sha256').update(JSON.stringify(rest)).digest('hex');
}

/** Builds the report for a project folder. */
export async function build(root, opts = {}) {
  const cfg = readJson(path.join(root, 'harness.config.json')) || {};
  const areas = (cfg.validation && cfg.validation.areas) || {};
  const commit = head(root);
  let runsText = '';
  try {
    runsText = fs.readFileSync(path.join(root, '.harness', 'runs.jsonl'), 'utf8');
  } catch {
    runsText = '';
  }
  const runs = fromRuns(runsText, commit, areas);
  const items = [...runs.items, ...from508(readJson(path.join(root, 's508-report', 'results.json'))), ...fromAudit(readJson(path.join(root, 'validation-report', 'audit.json')))];
  if (fs.existsSync(path.join(root, 'crypto.config.json'))) {
    const { scan } = await import(pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'crypto', 'crypto-scan.mjs')).href);
    items.push(...fromCrypto(scan(root)));
  }
  const started = new Date().toISOString();
  const r = {
    v: VERSION,
    runId: started.replace(/\D/g, '').slice(0, 14) + '-' + crypto.randomBytes(3).toString('hex'),
    name: String(cfg.name || path.basename(path.resolve(root))).slice(0, 120),
    build: String(opts.build || commit.slice(0, 12) || 'unknown').slice(0, 80),
    commit,
    started,
    precheck: runs.run,
    items,
    scores: score(items),
  };
  r.sha256 = hashOf(r);
  return r;
}

/** Command line: writes the report and prints the scores. */
async function main() {
  const a = process.argv.slice(2);
  const arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  const root = path.resolve(arg('--root', '.'));
  const out = path.resolve(root, arg('--out', 'validation-report/report.json'));
  const r = await build(root, { build: arg('--build', '') });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(r, null, 2) + '\n');
  if (a.includes('--json')) return console.log(JSON.stringify(r.scores));
  const s = r.scores;
  console.log('Validation ' + r.build + ': overall ' + (s.overall ?? '-') + ' (' + s.color + ')' + (s.withExceptions ? ', with exceptions' : ''));
  for (const k of AREAS) console.log('  ' + k + ': ' + (s.areas[k].score ?? '-') + ' (' + s.areas[k].color + ') ' + s.areas[k].passed + '/' + s.areas[k].counted + ' passed' + (s.areas[k].why ? '; ' + s.areas[k].why : ''));
  console.log('Written: ' + path.relative(root, out));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main().catch((e) => {
  console.error('validate: ' + (e.message || e));
  process.exit(2);
});
