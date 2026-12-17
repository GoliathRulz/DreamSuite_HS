#!/usr/bin/env node
/**
 * run.mjs - the encryption checks' selftest: scans the sample project with planted faults and proves each rule,
 * level and waiver does what LEVELS.md says. Reads files only; no network. Produced by the Harness Kit.
 *
 *   node harness/crypto/selftest/run.mjs      (exit 0 when every case holds)
 *
 * Flow: sample/ -> scan() at each level -> expected findings. Works with: ../crypto-scan.mjs, sample/.
 */
import { scan } from '../crypto-scan.mjs';
import { state, setLevel } from '../crypto-switch.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { mkdtempSync, cpSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The sample project with planted faults. */
const SAMPLE = join(dirname(fileURLToPath(import.meta.url)), 'sample');

/** Each case: a name and a test that returns true when it holds. */
const fails = [];

/** Records a case that does not hold. */
function expect(name, ok) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) fails.push(name);
}

/** Scans a copy of the sample with its config set to the given level (or with the file removed). */
function atLevel(level) {
  const dir = mkdtempSync(join(tmpdir(), 'crypto-selftest-'));
  try {
    cpSync(SAMPLE, dir, { recursive: true });
    const cfg = level ? { level, stepDowns: [{ path: 'old', level: 'compatible', reason: 'sample step-down' }] } : null;
    if (cfg) writeFileSync(join(dir, 'crypto.config.json'), JSON.stringify(cfg));
    else rmSync(join(dir, 'crypto.config.json'));
    return scan(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const pq = scan(SAMPLE);
const ids = (r, file, sev) => r.findings.filter((f) => f.file === file && (!sev || f.severity === sev)).map((f) => f.rule);
expect('the sample asks for pq', pq.level === 'pq');
for (const id of ['F1-plaintext', 'F2-old-tls', 'F4-broken-hash', 'F5-no-cert-check', 'P1-groups-without-pq']) {
  expect(`bad.mjs blocks on ${id}`, ids(pq, 'src/bad.mjs', 'block').includes(id));
}
expect('good.mjs has no finding', ids(pq, 'src/good.mjs').length === 0);
expect('localhost http is allowed', !ids(pq, 'src/good.mjs').includes('F1-plaintext'));
expect('a checksum waiver is listed with its reason', pq.waivers.some((w) => w.file === 'src/good.mjs' && /checksum/.test(w.reason)));
expect('the stepped-down folder only warns', ids(pq, 'old/db.mjs', 'warn').includes('M1-tls12-only') && !ids(pq, 'old/db.mjs', 'block').length);
expect('the scan fails while anything blocks', pq.ok === false && pq.blocked === 5);
const modern = atLevel('modern');
expect('at modern, a group list without ML-KEM only warns', ids(modern, 'src/bad.mjs', 'warn').includes('P1-groups-without-pq'));
expect('at modern, the floor still blocks', ids(modern, 'src/bad.mjs', 'block').includes('F2-old-tls'));
const compat = atLevel('compatible');
expect('at compatible, the floor still blocks', ids(compat, 'src/bad.mjs', 'block').includes('F5-no-cert-check'));
expect('with no config file the level is pq', atLevel(null).level === 'pq');
let refused = false;
try {
  const dir = mkdtempSync(join(tmpdir(), 'crypto-selftest-'));
  try {
    writeFileSync(join(dir, 'crypto.config.json'), JSON.stringify({ level: 'pq', stepDowns: [{ path: 'x', level: 'compatible' }] }));
    scan(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
} catch {
  refused = true;
}
expect('a step-down with no reason is refused', refused);
const proj = mkdtempSync(join(tmpdir(), 'crypto-selftest-'));
try {
  expect('the switch says install first on a bare folder', setLevel(proj, 'pq').reason === 'install-first');
  mkdirSync(join(proj, 'harness', 'crypto'), { recursive: true });
  writeFileSync(join(proj, 'harness', 'crypto', 'crypto-scan.mjs'), '');
  writeFileSync(join(proj, 'harness.config.json'), JSON.stringify({ suites: ['check:x'] }));
  writeFileSync(join(proj, 'package.json'), JSON.stringify({ scripts: { 'check:x': 'true' } }));
  writeFileSync(join(proj, 'crypto.config.json'), JSON.stringify({ level: 'pq', stepDowns: [{ path: 'a', level: 'compatible', reason: 'kept' }] }));
  expect('the switch refuses a level that does not exist', setLevel(proj, 'none').reason === 'not-a-level');
  const r = setLevel(proj, 'modern');
  const saved = JSON.parse(readFileSync(join(proj, 'crypto.config.json'), 'utf8'));
  expect('the switch sets the level and keeps the step-downs', r.ok && saved.level === 'modern' && saved.stepDowns[0].reason === 'kept');
  const st = state(proj);
  expect('the switch adds the script and the suite', st.on && st.script && st.level === 'modern');
  expect('setting the same level again changes nothing', setLevel(proj, 'modern').done.length === 0);
  writeFileSync(join(proj, 'crypto.config.json'), JSON.stringify({ level: 'gov' }));
  expect('a level the kit does not know is an error, not Post-quantum', state(proj).reason === 'level-unknown');
} finally {
  rmSync(proj, { recursive: true, force: true });
}
const words = mkdtempSync(join(tmpdir(), 'crypto-selftest-'));
try {
  mkdirSync(join(words, 'src'));
  writeFileSync(
    join(words, 'src', 'plain.mjs'),
    "export function go() {}\nexport const NULLABLE = null;\nconst sql = 'id INT NOT NULL';\nexport default go;\n",
  );
  writeFileSync(join(words, 'src', 'weak.conf'), 'ssl_ciphers EXPORT:RC4:aNULL;\n');
  const r = scan(words);
  expect('the word export and SQL NULL in code are not broken ciphers', ids(r, 'src/plain.mjs').length === 0);
  expect('an EXPORT cipher string still blocks', ids(r, 'src/weak.conf', 'block').includes('F3-broken-cipher'));
} finally {
  rmSync(words, { recursive: true, force: true });
}
console.log(fails.length ? `crypto selftest: ${fails.length} case(s) failed` : 'crypto selftest: every case holds');
process.exit(fails.length ? 1 : 0);
