// Flow: Gather service evidence, classify results and record review decisions.
// Works with: ../console/book.mjs, ./store.mjs.
// harness/admin/security.mjs - THE SECURITY TILE: the project's security posture, checked on the 1st of every month
// and whenever the owner asks (Run now), with a running log that keeps every audit.
//
//   GET  /api/admin/security          (security:read)  the latest audit, the log, the checks, the schedule
//   GET  /api/admin/security?audit=ID (security:read)  one audit from the log, in full
//   POST /api/admin/security/run      (security:read)  runs it now: one at a time, once every ten minutes
//   POST /api/admin/security/review   (security:read)  { id, note }: marks an audit read and reviewed
//
// THE CHECKS (CHECKS below) are drawn from the OWASP Top 10 (2021), in five groups. Nothing is taken on trust: the
// Admin's own doors are read from its books, the repository from git and the disk, the live site by asking it the way
// a stranger would (its front page, its private files, the Admin's API with no sign-in), and the certificate and the
// mail records from the internet. A check that could not be read (no site address set, no network, no git) is NOT
// READ: never a pass. It keeps what it last said, so an outage never erases a known finding.
//
// THE STANDARDS. Each check names its level (critical, serious, warning), the NIST FIPS 199 potential impact that
// level stands for (high, moderate, low) and the objectives it protects (confidentiality, integrity, availability).
// An audit's STATUS is the high water mark (FIPS 200): red (a critical fails), stop (a serious fails), yellow (a
// warning
// fails), green only when every check was read and holds, else incomplete. Each check also names the ISO/IEC 27001:2022
// Annex A controls it checks a part of. The words are "follows", never a certificate.
//
// THE BOOK: security.json in the Admin's folder (0600, written atomically, harness/admin/store.mjs). KEEP audits.
// A red or stop audit goes on the Team board to the owner (tier 1 for red, tier 2 for stop) through `onFinding`.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import dnsp from 'node:dns/promises';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { text } from '../console/book.mjs';
import { createStore } from './store.mjs';

// Number of assessments retained for comparison.
export const KEEP = 240;
// Minimum interval between requested assessments.
export const RUN_GAP_MS = 10 * 60 * 1000;
export const STALE_DAYS = 35;              // the monthly run plus a few days' grace: older evidence is not a pass
// Cadence for recurring security assessments.
const TICK_MS = 60 * 60 * 1000;
// Delay before the first scheduled review.
const FIRST_TICK_MS = 10 * 60 * 1000;
// Time limit for a single security probe.
const PROBE_TIMEOUT_MS = 5000;
// Deadline for external network requests.
const NET_TIMEOUT_MS = 8000;
// Certificate lifetime that triggers an early warning.
const CERT_WARN_DAYS = 21;
// Remaining lifetime that makes renewal urgent.
const CERT_SERIOUS_DAYS = 7;
// Minimum transport policy lifetime in seconds.
const HSTS_MIN_S = 180 * 86400;
// Inactivity threshold for reporting unused keys.
const KEY_IDLE_DAYS = 90;
// Length limit for review notes.
const MAX_NOTE = 300;
// Milliseconds per day for comparing timestamps.
const DAY_MS = 86400000;
const SCAN_FILES = 20000;                  // tracked files the secret scan looks at, at most
const SCAN_BYTES = 512 * 1024;             // and the biggest it reads

/** Node's release lines and the day each stops getting security fixes (the Node.js release schedule). */
export const NODE_EOL = Object.freeze({
  18: '2025-04-30', 19: '2023-06-01', 20: '2026-04-30', 21: '2024-06-01', 22: '2027-04-30', 23: '2025-06-01',
  24: '2028-04-30', 25: '2026-06-01', 26: '2029-04-30',
});
const NODE_WARN_DAYS = 90;

// Recognized assessment outcome values.
export const STATUSES = ['green', 'incomplete', 'yellow', 'stop', 'red'];
// Severity levels used to prioritize findings.
export const LEVELS = ['critical', 'serious', 'warning'];
// Impact descriptions assigned to each severity.
const IMPACT = Object.freeze({ warning: 'low', serious: 'moderate', critical: 'high' });
// Ordering used to compare impact levels.
const IMPACT_RANK = Object.freeze({ low: 1, moderate: 2, high: 3 });
// Objectives addressed by the configured controls.
const OBJECTIVES = Object.freeze({ c: 'confidentiality', i: 'integrity', a: 'availability' });
// Standards references associated with the controls.
export const ISO = Object.freeze({
  '5.14': 'Information transfer', '5.15': 'Access control', '5.17': 'Authentication information', '5.18': 'Access rights',
  '5.21': 'Managing information security in the ICT supply chain', '8.2': 'Privileged access rights',
  '8.3': 'Information access restriction', '8.4': 'Access to source code', '8.5': 'Secure authentication',
  '8.8': 'Management of technical vulnerabilities', '8.9': 'Configuration management', '8.20': 'Networks security',
  '8.21': 'Security of network services', '8.24': 'Use of cryptography', '8.26': 'Application security requirements',
  '8.28': 'Secure coding',
});
// Application security categories for mapping findings.
export const OWASP = Object.freeze({
  A01: 'Broken Access Control', A02: 'Cryptographic Failures', A05: 'Security Misconfiguration',
  A06: 'Vulnerable and Outdated Components', A07: 'Identification and Authentication Failures',
  A08: 'Software and Data Integrity Failures',
});

// Related controls grouped for presentation.
export const GROUPS = Object.freeze([
  { id: 'access', name: 'Who gets in', about: 'The Admin\'s own doors: its owner, where it listens, and the keys that open it.' },
  { id: 'secrets', name: 'Keys and stored data', about: 'The Admin\'s books on disk, and secrets in the repository.' },
  { id: 'surface', name: 'What the world can see', about: 'The live site asked for its pages and private files the way a stranger would, and its certificate.' },
  { id: 'domain', name: 'Mail and the domain', about: 'The domain\'s mail and certificate records, read from the internet.' },
  { id: 'code', name: 'The code it runs on', about: 'Node\'s support, the lockfile and outside scripts.' },
]);

/** Every check: its group, level, objectives, ISO controls, OWASP risk, and what to do when it fails. */
export const CHECKS = Object.freeze([
  { id: 'owner', group: 'access', level: 'critical', cia: 'cia', iso: ['8.5', '8.2'], owasp: 'A07', name: 'The Admin has its owner, with an authenticator',
    fix: 'Open the Admin and make the owner with the setup code its terminal printed. Until then whoever has that code can become the owner.' },
  { id: 'admin-host', group: 'access', level: 'serious', cia: 'cia', iso: ['8.20', '8.21'], owasp: 'A05', name: 'The Admin listens only on this machine',
    fix: 'Set HARNESS_ADMIN_HOST back to 127.0.0.1 and put the Admin behind your https proxy (harness/admin/README.md, "Putting it online").' },
  { id: 'admin-closed', group: 'access', level: 'critical', cia: 'cia', iso: ['5.15', '8.3'], owasp: 'A01', name: 'The Admin\'s API refuses a stranger',
    fix: 'A route answered with no sign-in. Every route in harness/admin/server.mjs names a capability; a project tile\'s route is declared in its tile.json.' },
  { id: 'idle-keys', group: 'access', level: 'warning', cia: 'ci', iso: ['5.18', '5.17'], owasp: 'A07', name: 'No key left unused for 90 days',
    fix: 'Cancel each key named here (Console for runner keys, the Admin home for agent keys) and make a new one when it is needed again.' },
  { id: 'books-private', group: 'secrets', level: 'serious', cia: 'c', iso: ['8.3', '8.24'], owasp: 'A01', name: 'The Admin\'s books are readable only by its user',
    fix: 'chmod 700 the Admin\'s folder and chmod 600 every file in it (harness/admin/README.md, "Where things are kept").' },
  { id: 'books-ignored', group: 'secrets', level: 'critical', cia: 'c', iso: ['8.4', '5.17'], owasp: 'A01', name: 'The Admin\'s books are never committed',
    fix: 'Add the Admin\'s folder (.harness-console/) to .gitignore. If git already tracks it, take it out (git rm -r --cached) and change every key it held.' },
  { id: 'tracked-secrets', group: 'secrets', level: 'critical', cia: 'c', iso: ['5.17', '8.4'], owasp: 'A02', name: 'No secret is committed to the repository',
    fix: 'Each file named here holds a key or a secrets file. Cancel the key where it was made first (a key in git history is a key anyone with a copy holds), then take the file out and put the key in the host\'s environment (LESSONS.md S-3).' },
  { id: 'https', group: 'surface', level: 'critical', cia: 'ci', iso: ['8.24', '8.20'], owasp: 'A02', name: 'The site is served over https',
    fix: 'Put the site behind https and set its address in admin.tiles.json "site.url" with https://.' },
  { id: 'csp', group: 'surface', level: 'serious', cia: 'ci', iso: ['8.26', '8.28'], owasp: 'A05', name: 'The Content-Security-Policy is enforced',
    fix: 'Send a Content-Security-Policy header (not report-only) on every page, with no unsafe-inline scripts and no whole outside host in script-src.' },
  { id: 'hsts', group: 'surface', level: 'serious', cia: 'c', iso: ['8.24', '8.20'], owasp: 'A02', name: 'Browsers are told to use https only (HSTS)',
    fix: 'Send Strict-Transport-Security: max-age=31536000; includeSubDomains on every https answer.' },
  { id: 'headers', group: 'surface', level: 'warning', cia: 'ci', iso: ['8.26'], owasp: 'A05', name: 'No sniffing, no framing, a referrer policy, windows kept apart',
    fix: 'Send X-Content-Type-Options: nosniff, frame-ancestors (or X-Frame-Options), a Referrer-Policy and Cross-Origin-Opener-Policy: same-origin.' },
  { id: 'private-files', group: 'surface', level: 'critical', cia: 'c', iso: ['8.3', '5.15'], owasp: 'A01', name: 'Private files are never served',
    fix: 'The files named here came back to a stranger. Serve the site from its own folder only, never the repository\'s top, and deploy.' },
  { id: 'certificate', group: 'surface', level: 'critical', cia: 'ca', iso: ['8.24'], owasp: 'A02', name: 'The https certificate is valid for three weeks or more',
    fix: 'Most hosts renew it on their own. If it is close or gone, check the domain still points at the host and the host\'s certificate settings.' },
  { id: 'mx', group: 'domain', level: 'warning', cia: 'a', iso: ['5.14', '8.21'], owasp: null, name: 'Mail to the domain can arrive (MX)',
    fix: 'At your DNS: point MX at a mailbox you read, or set admin.tiles.json "site.mail" to false if the project takes no mail.' },
  { id: 'dmarc', group: 'domain', level: 'serious', cia: 'ci', iso: ['5.14', '8.21'], owasp: null, name: 'DMARC quarantines or rejects forged mail',
    fix: 'At your DNS: a TXT record at _dmarc with v=DMARC1; p=quarantine (or p=reject). A domain that sends no mail wants it too.' },
  { id: 'spf', group: 'domain', level: 'warning', cia: 'i', iso: ['5.14'], owasp: null, name: 'The domain says who may send its mail (SPF)',
    fix: 'At your DNS: a TXT record at the root, v=spf1 -all if the domain sends no mail, or listing the service that does.' },
  { id: 'caa', group: 'domain', level: 'warning', cia: 'ci', iso: ['8.24'], owasp: null, name: 'Only chosen certificate authorities may issue for it (CAA)',
    fix: 'At your DNS: CAA records naming the authorities your host uses (its docs list them). Without one, any authority may issue.' },
  { id: 'node', group: 'code', level: 'serious', cia: 'cia', iso: ['8.8'], owasp: 'A06', name: 'Node.js still gets security fixes',
    fix: 'Move to a supported Node.js release line: package.json engines and the host\'s Node version, then deploy.' },
  { id: 'lockfile', group: 'code', level: 'warning', cia: 'i', iso: ['5.21', '8.9'], owasp: 'A06', name: 'Outside packages are pinned by a lockfile',
    fix: 'Commit package-lock.json (or your package manager\'s lockfile) so every install gets the same versions, and look at their advisories monthly.' },
  { id: 'script-integrity', group: 'code', level: 'serious', cia: 'i', iso: ['5.21', '8.28'], owasp: 'A08', name: 'Every outside script carries an integrity hash',
    fix: 'Serve each script named here from your own site (LESSONS.md S-5), or add integrity="sha384-..." and crossorigin="anonymous" to its tag.' },
]);
const CHECK = new Map(CHECKS.map((c) => [c.id, c]));
for (const c of CHECKS) {
  for (const k of c.iso) if (!ISO[k]) throw new Error('security.mjs: ' + c.id + ' names ISO control ' + k + ', which is not in ISO');
  if (c.owasp && !OWASP[c.owasp]) throw new Error('security.mjs: ' + c.id + ' names ' + c.owasp + ', which is not in OWASP');
  if (!GROUPS.some((g) => g.id === c.group)) throw new Error('security.mjs: ' + c.id + ' is in no group');
}

/** Paths a stranger must never get from the site; admin.tiles.json "site.private" adds the project's own. */
export const PRIVATE_PROBES = Object.freeze(['/.env', '/.git/config', '/.git/HEAD', '/.npmrc', '/harness.config.json', '/admin.tiles.json', '/.harness-console/console.json', '/%2e%2e/package.json']);
/** The Admin's own routes asked with no sign-in: each must answer 401 or 403. */
export const ADMIN_PROBES = Object.freeze(['/api/admin/home', '/api/admin/audit', '/api/admin/security', '/api/team', '/api/board']);
/** Tracked file names that are secrets by their name alone. */
const SECRET_NAMES = /(^|\/)(\.env(\.[a-z0-9_-]+)?|id_(rsa|dsa|ecdsa|ed25519)|[^/]+\.(pem|p12|pfx|key|keystore|jks)|credentials\.json|service-account[^/]*\.json|\.npmrc|\.pypirc|\.netrc)$/i;
const SECRET_NAME_OK = /(^|\/)\.env\.(example|sample|template)$/i;
/** Key shapes that are secrets wherever they sit (built from parts, so this file holds none of them). */
const SECRET_SHAPES = [
  ['a private key', new RegExp('-----BEGIN (RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----')],
  ['a GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['an AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['an AI provider key', /\bsk-(ant-|proj-)?[A-Za-z0-9_-]{32,}\b/],
  ['a Slack token', /\bxox[abpr]-[A-Za-z0-9-]{20,}\b/],
  ['a Stripe live key', /\b(sk|rk)_live_[A-Za-z0-9]{20,}\b/],
  ['a harness key', /\b(hk|ha)_[A-Za-z0-9_-]{43}\b/],
];
const SKIP_DIRS = new Set(['node_modules', '.git', 'harness', 'vendor', 'dist', 'build', 'coverage']);

const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
const list = (xs, max) => { const m = max || 5; return xs.length <= m ? xs.join(', ') : xs.slice(0, m).join(', ') + ' and ' + (xs.length - m) + ' more'; };
const monthKey = (t) => new Date(t).toISOString().slice(0, 7);
const nextMonthStart = (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); };

/** Failing: it failed now, or it could not be read now and failed when it was last read. */
const failing = (r) => r.ok === false || (r.ok !== true && !!r.last && r.last.ok === false);
// Derive an overall status from individual checks.
export function statusOf(results) {
  const rs = Array.isArray(results) ? results : [];
  const failed = (lv) => rs.some((r) => failing(r) && r.level === lv);
  if (failed('critical')) return 'red';
  if (failed('serious')) return 'stop';
  if (failed('warning')) return 'yellow';
  return rs.length && rs.every((r) => r.ok === true) ? 'green' : 'incomplete';
}
// Determine whether every required check has finished.
export function completeOf(results) { const rs = Array.isArray(results) ? results : []; return rs.length > 0 && rs.every((r) => r.ok === true || r.ok === false); }
// Group the recorded checks by outcome.
export function countsOf(results) {
  const out = { critical: 0, serious: 0, warning: 0, passed: 0, unread: 0, carried: 0 };
  for (const r of results) {
    if (r.ok === true) { out.passed++; continue; }
    if (r.ok !== false) out.unread++;
    if (failing(r)) { out[r.level]++; if (r.ok !== false) out.carried++; }
  }
  return out;
}
/** FIPS 199's security category: each objective's highest impact among the checks that failed (null: none failed). */
export function categoryOf(results) {
  const out = { confidentiality: null, integrity: null, availability: null };
  for (const r of results) {
    const c = CHECK.get(r.id);
    if (!failing(r) || !c) continue;
    const imp = IMPACT[r.level];
    for (const k of c.cia) { const o = OBJECTIVES[k]; if (!out[o] || IMPACT_RANK[imp] > IMPACT_RANK[out[o]]) out[o] = imp; }
  }
  return out;
}
// Describe the available security checks and their scope.
export function catalog() {
  return {
    groups: GROUPS.map((g) => Object.assign({}, g)),
    checks: CHECKS.map((c) => ({
      id: c.id, group: c.group, level: c.level, name: c.name, impact: IMPACT[c.level],
      cia: c.cia.split('').map((k) => OBJECTIVES[k]), iso: c.iso.map((k) => ({ id: k, name: ISO[k] })),
      owasp: c.owasp ? { id: c.owasp, name: OWASP[c.owasp] } : null, fix: c.fix,
    })),
  };
}
/** A domain name for the checks that need one, from the site's address, or null (those checks are then not read). */
export function hostOf(raw) {
  try { const u = new URL(String(raw || '').trim()); return u.hostname && u.hostname.indexOf('.') > 0 && !/^[\d.]+$/.test(u.hostname) ? u.hostname.toLowerCase() : null; } catch (err) { return null; }
}
export const isLoopback = (h) => ['127.0.0.1', '::1', 'localhost', '[::1]'].includes(String(h || '').toLowerCase());

// Bound the wait for an individual check.
function withTimeout(promise, ms) {
  let t;
  return Promise.race([promise, new Promise((resolve, reject) => { t = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), ms); })])
    .finally(() => clearTimeout(t));
}

/** A GET with the path sent exactly as written (fetch folds /../ and %2e%2e away), the body's first 64 KB kept. */
export function rawGet(base, p, timeoutMs) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(base); } catch (err) { return resolve(null); }
    const mod = u.protocol === 'https:' ? https : http;
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const req = mod.request({ host: u.hostname, port: u.port || undefined, path: p, method: 'GET', timeout: timeoutMs || PROBE_TIMEOUT_MS, headers: { 'user-agent': 'harness security audit' } }, (res) => {
      const chunks = []; let size = 0;
      res.on('data', (c) => { if (size < 65536) { chunks.push(c); size += c.length; } });
      res.on('end', () => finish({ status: res.statusCode, body: Buffer.concat(chunks).subarray(0, 65536), headers: { get: (k) => { const v = res.headers[String(k).toLowerCase()]; return v == null ? null : String(v); } } }));
      res.on('error', () => finish(null));
    });
    req.on('timeout', () => { req.destroy(); finish(null); });
    req.on('error', () => finish(null));
    req.end();
  });
}

/** Days left on a host's https certificate, from a TLS handshake. Rejects when it cannot be read. */
export function certificateDays(host, nowMs) {
  return new Promise((resolve, reject) => {
    let done = false;
    const sock = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false, timeout: NET_TIMEOUT_MS }, () => {
      const cert = sock.getPeerCertificate();
      const authorized = sock.authorized;
      const why = sock.authorizationError;
      sock.end();
      if (done) return;
      done = true;
      const to = Date.parse(cert && cert.valid_to);
      if (!Number.isFinite(to)) return reject(new Error('no certificate'));
      resolve({ days: Math.floor((to - nowMs) / DAY_MS), validTo: new Date(to).toISOString(), trusted: authorized, why: why ? String(why) : null });
    });
    sock.on('timeout', () => { if (!done) { done = true; sock.destroy(); reject(new Error('timeout')); } });
    sock.on('error', (err) => { if (!done) { done = true; reject(err); } });
  });
}

/** The files git tracks, or null when git cannot say. */
export function gitFiles(root) {
  return new Promise((resolve) => {
    execFile('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 64 * 1024 * 1024, timeout: 20000, windowsHide: true }, (err, out) => {
      resolve(err ? null : String(out).split('\0').filter(Boolean));
    });
  });
}

/**
 * The audit. `o`:
 *   dir        the Admin's folder (the book goes in it, and its files are the ones checked for their modes)
 *   root       the repository
 *   site       () -> admin.tiles.json "site" ({ url, mail, private })
 *   facts      () -> { owner: bool, host, trustProxy, agentKeys: [{name, at, lastAt, revokedAt}], runnerKeys: [...] }
 *   self       () -> 'http://127.0.0.1:PORT' once the Admin listens, else null
 *   onFinding  (audit) -> called after a red or stop audit is written
 *   fetch, rawGet, dns, certificate, git (root -> files), now, log, nodeVersion, ticks (false: no schedule)
 */
export function createSecurity(opts) {
  const o = opts || {};
  if (!o.dir || !o.root) throw new Error('the Security tile needs the Admin\'s folder (dir) and the repository (root)');
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const log = typeof o.log === 'function' ? o.log : () => {};
  const siteOf = typeof o.site === 'function' ? o.site : () => ({});
  const factsOf = typeof o.facts === 'function' ? o.facts : () => ({});
  const selfBase = typeof o.self === 'function' ? o.self : () => null;
  const doFetch = o.fetch || (typeof fetch === 'function' ? fetch : null);
  const doRaw = typeof o.rawGet === 'function' ? o.rawGet : rawGet;
  const dns = o.dns || dnsp;
  const certFn = typeof o.certificate === 'function' ? o.certificate : certificateDays;
  const git = typeof o.git === 'function' ? o.git : gitFiles;
  const nodeVersion = o.nodeVersion || process.version;
  const store = createStore(path.join(o.dir, 'security.json'), { v: 1, lastMonthly: null, audits: [] }, log);
  for (const a of store.get().audits) settle(a);
  let running = null, lastManualAt = 0, timer = null, first = null;

  // ---- reading the facts ------------------------------------------------------------------------------------------
  /** The site asked the way a stranger would: { status, headers, body } or null. Follows three same-site redirects. */
  async function ask(base, p, follow) {
    if (!base) return null;
    if (/\/\.\.?\/|%2e/i.test(p) || !doFetch) { try { return await doRaw(base, p, PROBE_TIMEOUT_MS); } catch (err) { return null; } }
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), PROBE_TIMEOUT_MS);
    try {
      let at = p;
      for (let hop = 0; ; hop++) {
        const res = await doFetch(base + at, { method: 'GET', redirect: 'manual', signal: ctl.signal, headers: { 'user-agent': 'harness security audit' } });
        let body = Buffer.alloc(0);
        try { body = Buffer.from(await res.arrayBuffer()).subarray(0, 65536); } catch (err) { /* the body is not needed */ }
        const next = res.headers && typeof res.headers.get === 'function' ? res.headers.get('location') : null;
        if (follow && hop < 3 && res.status >= 300 && res.status < 400 && next && /^\/(?!\/)/.test(next)) { at = next; continue; }
        return { status: res.status, headers: res.headers, body };
      }
    } catch (err) {
      return null;
    } finally { clearTimeout(t); }
  }
  // Collect the requested DNS record type.
  async function records(kind, name) {
    const fn = dns && dns['resolve' + kind];
    if (typeof fn !== 'function') return null;
    try { return await withTimeout(fn.call(dns, name), NET_TIMEOUT_MS); } catch (err) {
      const code = err && err.code;
      return code === 'ENOTFOUND' || code === 'ENODATA' || code === 'NOTFOUND' || code === 'NODATA' ? [] : null;
    }
  }
  const txtOf = (rows) => (rows || []).map((r) => (Array.isArray(r) ? r.join('') : String(r)));
  const sum = (b) => crypto.createHash('sha256').update(b || Buffer.alloc(0)).digest('hex');

  /** Tracked files that are secrets by name or hold a key's shape: [{ file, why }], or null when git cannot say. */
  async function trackedSecrets(files) {
    if (!files) return null;
    const found = [];
    for (const f of files.slice(0, SCAN_FILES)) {
      if (SECRET_NAMES.test(f) && !SECRET_NAME_OK.test(f)) { found.push({ file: f, why: 'a secrets file' }); continue; }
      if (f.split('/').some((part) => SKIP_DIRS.has(part))) continue;
      let st;
      try { st = await fsp.stat(path.join(o.root, f)); } catch (err) { continue; }
      if (!st.isFile() || st.size > SCAN_BYTES) continue;
      let body;
      try { body = await fsp.readFile(path.join(o.root, f)); } catch (err) { continue; }
      if (body.includes(0)) continue;
      const s = body.toString('utf8');
      const hit = SECRET_SHAPES.find(([, re]) => re.test(s));
      if (hit) found.push({ file: f, why: hit[0] });
    }
    return found;
  }
  /** The Admin's folder and books: anything another user could read. null on a system with no file modes. */
  function loosePerms() {
    if (process.platform === 'win32') return null;
    const loose = [];
    try {
      if ((fs.statSync(o.dir).mode & 0o077) !== 0) loose.push(path.basename(o.dir) + '/');
      const walk = (d, depth) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const full = path.join(d, e.name);
          if (e.isDirectory() && depth < 3) { if ((fs.statSync(full).mode & 0o077) !== 0) loose.push(path.relative(o.dir, full) + '/'); walk(full, depth + 1); }
          else if (e.isFile() && (fs.statSync(full).mode & 0o077) !== 0) loose.push(path.relative(o.dir, full));
        }
      };
      walk(o.dir, 0);
    } catch (err) { return null; }
    return loose;
  }
  /** Is the Admin's folder kept out of git? true, false, or null when git cannot say. */
  function booksIgnored(files) {
    return new Promise((resolve) => {
      const rel = path.relative(o.root, o.dir).split(path.sep).join('/');
      if (!rel || rel.startsWith('..')) return resolve(true);
      if (files && files.some((f) => f === rel || f.startsWith(rel + '/'))) return resolve(false);
      execFile('git', ['check-ignore', '-q', rel + '/admin.json'], { cwd: o.root, timeout: 10000, windowsHide: true }, (err) => {
        if (!err) return resolve(true);
        resolve(err.code === 1 ? false : null);
      });
    });
  }
  /** Pages in the repository that load an outside script with no integrity hash. */
  function outsideScripts() {
    const found = [];
    const walk = (dir, depth) => {
      if (depth > 6) return;
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (err) { return; }
      for (const e of entries) {
        if (e.name.startsWith('.')) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name.toLowerCase())) walk(full, depth + 1); continue; }
        if (!/\.html?$/i.test(e.name)) continue;
        let html;
        try { html = fs.readFileSync(full, 'utf8'); } catch (err) { continue; }
        for (const tag of html.match(/<script\b[^>]*>/gi) || []) {
          if (!/\bsrc\s*=\s*["']?(https?:)?\/\//i.test(tag)) continue;
          if (!/\bintegrity\s*=\s*["']sha(256|384|512)-/i.test(tag)) found.push(path.relative(o.root, full).split(path.sep).join('/'));
        }
      }
    };
    walk(o.root, 0);
    return Array.from(new Set(found)).sort();
  }

  // ---- the checks ------------------------------------------------------------------------------------------------
  // Collect evidence for the configured security checks.
  async function gather() {
    const t = now();
    const out = {};
    const put = (id, ok, detail, level) => { out[id] = { id, ok, level: level || CHECK.get(id).level, detail: text(detail, 400) }; };
    const f = factsOf() || {};
    const site = siteOf() || {};

    // Who gets in.
    put('owner', f.owner === true, f.owner === true ? 'Made, with a password and an authenticator; every write asks for a fresh code.' : 'No owner yet: whoever holds the setup code can become it.');
    if (isLoopback(f.host)) put('admin-host', true, 'It listens on ' + f.host + (f.trustProxy ? ', behind your proxy.' : '.'));
    else put('admin-host', false, 'It listens on ' + (f.host || 'every address') + ', so anything on that network reaches it without your proxy.');
    const closed = [];
    let asked = 0;
    const self = selfBase();
    for (const p of ADMIN_PROBES) {
      const r = self ? await ask(self, p) : null;
      if (!r) continue;
      asked++;
      if (r.status !== 401 && r.status !== 403) closed.push(p + ' (' + r.status + ')');
    }
    if (!asked) put('admin-closed', null, 'The Admin could not ask itself over this machine.');
    else put('admin-closed', closed.length === 0, closed.length ? 'Answered with no sign-in: ' + list(closed) + '.' : plural(asked, 'route') + ' asked with no sign-in; every one refused.');
    const idle = [];
    const keys = (f.runnerKeys || []).map((k) => ({ kind: 'runner key', k })).concat((f.agentKeys || []).map((k) => ({ kind: 'agent key', k })));
    for (const { kind, k } of keys) {
      if (k.revokedAt) continue;
      const last = Date.parse(k.lastAt || k.at);
      if (Number.isFinite(last) && t - last > KEY_IDLE_DAYS * DAY_MS) idle.push(kind + ' "' + text(k.name, 40) + '"');
    }
    put('idle-keys', idle.length === 0, idle.length ? 'Unused for ' + KEY_IDLE_DAYS + ' days or more: ' + list(idle) + '.' : plural(keys.filter((x) => !x.k.revokedAt).length, 'key') + ' in use, none idle.');

    // Keys and stored data.
    const loose = loosePerms();
    if (loose === null) put('books-private', null, 'This system has no file modes to read (Windows): keep the folder in your own user\'s profile.');
    else put('books-private', loose.length === 0, loose.length ? 'Another user could read: ' + list(loose) + '.' : 'The folder is 0700 and every book 0600.');
    let files = null;
    let secrets = null;
    try { files = await git(o.root); secrets = await trackedSecrets(files); } catch (err) { secrets = null; }
    const ignored = await booksIgnored(files);
    if (ignored === null) put('books-ignored', null, 'git could not say whether the Admin\'s folder is ignored.');
    else put('books-ignored', ignored, ignored ? 'Its folder is outside git or ignored, and nothing in it is tracked.' : 'git would commit the Admin\'s folder (or already does).');
    if (secrets === null) put('tracked-secrets', null, 'git could not list the tracked files.');
    else put('tracked-secrets', secrets.length === 0, secrets.length ? 'Committed: ' + list(secrets.map((x) => x.file + ' (' + x.why + ')')) + '.' : 'None found in the tracked files.');

    // What the world can see.
    let base = null;
    try { const u = new URL(String(site.url || '')); if (u.protocol === 'https:' || u.protocol === 'http:') base = u.origin; } catch (err) { base = null; }
    const noSite = 'No site address is set (admin.tiles.json "site.url"), so there is no site to ask.';
    if (!base) for (const id of ['https', 'csp', 'hsts', 'headers', 'private-files']) put(id, null, noSite);
    else {
      put('https', base.startsWith('https://'), base.startsWith('https://') ? base + ' is https.' : base + ' is plain http: everything it sends can be read on the way.');
      const home = await ask(base, '/', true);
      if (!home) for (const id of ['csp', 'hsts', 'headers']) put(id, null, 'The site could not be asked for its front page.');
      else {
        const csp = home.headers.get('content-security-policy');
        const reportOnly = home.headers.get('content-security-policy-report-only');
        const scriptSrc = csp ? (csp.split(';').map((s) => s.trim()).find((s) => /^script-src\b/i.test(s)) || (csp.split(';').map((s) => s.trim()).find((s) => /^default-src\b/i.test(s)) || '')) : '';
        const inline = /'unsafe-inline'/.test(scriptSrc) && !/'nonce-|'sha(256|384|512)-/.test(scriptSrc);
        const wide = scriptSrc.split(/\s+/).filter((x) => /^(https?:)?\/\/[^/'\s]+\/?$/i.test(x) || /^https?:$/i.test(x) || x === '*');
        put('csp', !!csp && !inline && !wide.length, csp ? (inline ? 'Enforced, but scripts may run inline.' : wide.length ? 'Enforced, but it trusts every file on ' + wide.join(', ') + '.' : 'Enforced.') : reportOnly ? 'Report-only: it blocks nothing.' : 'No policy on the front page.');
        const hsts = home.headers.get('strict-transport-security') || '';
        const age = Number((/max-age=(\d+)/i.exec(hsts) || [])[1] || 0);
        put('hsts', age >= HSTS_MIN_S, hsts ? (age >= HSTS_MIN_S ? 'max-age ' + Math.round(age / 86400) + ' days' + (/includesubdomains/i.test(hsts) ? ', subdomains too.' : '.') : 'max-age is only ' + Math.round(age / 86400) + ' days (180 or more is the ask).') : 'No Strict-Transport-Security header.');
        const missing = [];
        if ((home.headers.get('x-content-type-options') || '').toLowerCase() !== 'nosniff') missing.push('X-Content-Type-Options: nosniff');
        if (!/deny|sameorigin/i.test(home.headers.get('x-frame-options') || '') && !/frame-ancestors\s+('none'|'self')/i.test(csp || reportOnly || '')) missing.push('framing (X-Frame-Options or frame-ancestors)');
        if (!home.headers.get('referrer-policy')) missing.push('Referrer-Policy');
        if (!/^same-origin\b/i.test(home.headers.get('cross-origin-opener-policy') || '')) missing.push('Cross-Origin-Opener-Policy: same-origin');
        put('headers', missing.length === 0, missing.length ? 'Missing: ' + missing.join(', ') + '.' : 'nosniff, framing refused, a referrer policy, other windows kept apart.');
      }
      // A site that answers every path with its front page (a single-page app) is not leaking: a 200 counts only when
      // its body differs from what a path that cannot exist gets back.
      const nowhere = await ask(base, '/harness-audit-' + crypto.randomBytes(6).toString('hex'));
      const fallback = nowhere && nowhere.status >= 200 && nowhere.status < 300 ? sum(nowhere.body) : null;
      const probes = PRIVATE_PROBES.concat((Array.isArray(site.private) ? site.private : []).filter((p) => typeof p === 'string' && /^\/[^\s]{1,200}$/.test(p)).slice(0, 40));
      const leaked = [];
      let n = 0;
      for (const p of probes) {
        const r = await ask(base, p);
        if (!r) continue;
        n++;
        if (r.status >= 200 && r.status < 300 && (!fallback || sum(r.body) !== fallback)) leaked.push(p);
      }
      if (!n) put('private-files', null, 'The site could not be asked for its files.');
      else put('private-files', leaked.length === 0, leaked.length ? 'Served to a stranger: ' + list(leaked) + '.' : plural(n, 'private path') + ' asked for; none came back.');
    }

    const host = hostOf(site.url);
    if (!host) for (const id of ['certificate', 'mx', 'dmarc', 'spf', 'caa']) put(id, null, base ? 'The site\'s address has no domain name to read.' : noSite);
    else {
      try {
        const cert = await withTimeout(Promise.resolve(certFn(host, t)), NET_TIMEOUT_MS + 1000);
        const days = Number(cert && cert.days);
        if (!Number.isFinite(days)) throw new Error('no answer');
        const until = cert.validTo ? ' (until ' + String(cert.validTo).slice(0, 10) + ')' : '';
        if (cert.trusted === false) put('certificate', false, host + '\'s certificate is not trusted' + (cert.why ? ': ' + cert.why : '') + '.', 'critical');
        else if (days < 0) put('certificate', false, host + '\'s certificate has expired' + until + '.', 'critical');
        else if (days < CERT_SERIOUS_DAYS) put('certificate', false, plural(days, 'day') + ' left on ' + host + '\'s certificate' + until + '.', 'serious');
        else if (days < CERT_WARN_DAYS) put('certificate', false, plural(days, 'day') + ' left on ' + host + '\'s certificate' + until + '.', 'warning');
        else put('certificate', true, plural(days, 'day') + ' left on ' + host + '\'s certificate' + until + '.');
      } catch (err) { put('certificate', null, host + '\'s certificate could not be read (' + text(err && err.message, 80) + ').'); }
      if (site.mail === false) put('mx', true, 'This project takes no mail (admin.tiles.json "site.mail" is false).');
      else {
        const mx = await records('Mx', host);
        if (mx === null) put('mx', null, 'The DNS for ' + host + ' could not be asked.');
        else put('mx', mx.length > 0, mx.length ? 'Mail for ' + host + ' goes to ' + list(mx.map((r) => r.exchange).filter(Boolean)) + '.' : host + ' has no mail record: mail to it bounces.');
      }
      const dmarc = await records('Txt', '_dmarc.' + host);
      if (dmarc === null) put('dmarc', null, 'The DNS for _dmarc.' + host + ' could not be asked.');
      else {
        const rec = txtOf(dmarc).find((s) => /^v=DMARC1/i.test(s.trim()));
        const policy = rec ? ((/;\s*p=(\w+)/i.exec(rec) || [])[1] || '').toLowerCase() : '';
        put('dmarc', policy === 'quarantine' || policy === 'reject', rec ? 'p=' + (policy || '(none)') + (policy === 'quarantine' || policy === 'reject' ? '.' : ': forged mail is only reported.') : 'No DMARC record at _dmarc.' + host + '.');
      }
      const txt = await records('Txt', host);
      if (txt === null) put('spf', null, 'The DNS for ' + host + ' could not be asked.');
      else { const spf = txtOf(txt).find((s) => /^v=spf1\b/i.test(s.trim())); put('spf', !!spf, spf ? text(spf, 120) : 'No SPF record at the root of ' + host + '.'); }
      const caa = await records('Caa', host);
      if (caa === null) put('caa', null, 'The DNS for ' + host + ' could not be asked.');
      else put('caa', caa.length > 0, caa.length ? 'Issue limited to ' + list(caa.map((r) => r.issue || r.issuewild).filter(Boolean)) + '.' : 'No CAA record: any authority may issue for ' + host + '.');
    }

    // The code it runs on.
    const major = Number((/^v?(\d+)/.exec(String(nodeVersion)) || [])[1]);
    const eol = NODE_EOL[major] ? Date.parse(NODE_EOL[major] + 'T00:00:00Z') : null;
    if (!eol) put('node', major > 26 ? true : null, major > 26 ? 'Node ' + nodeVersion + ', newer than this list.' : 'Node ' + nodeVersion + ' is not on the release list.');
    else if (eol <= t) put('node', false, 'Node ' + nodeVersion + ': its security fixes ended ' + NODE_EOL[major] + '.', 'serious');
    else if (eol - t < NODE_WARN_DAYS * DAY_MS) put('node', false, 'Node ' + nodeVersion + ': security fixes end ' + NODE_EOL[major] + '.', 'warning');
    else put('node', true, 'Node ' + nodeVersion + ', fixed until ' + NODE_EOL[major] + '.');
    let pkg = null;
    try { pkg = JSON.parse(fs.readFileSync(path.join(o.root, 'package.json'), 'utf8')); } catch (err) { pkg = null; }
    if (!pkg) put('lockfile', null, 'package.json could not be read.');
    else {
      const deps = Object.keys(Object.assign({}, pkg.dependencies || {}, pkg.devDependencies || {}, pkg.optionalDependencies || {}));
      const lock = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb'].find((x) => fs.existsSync(path.join(o.root, x)));
      put('lockfile', !deps.length || !!lock, !deps.length ? 'No outside packages.' : lock ? plural(deps.length, 'package') + ', pinned by ' + lock + '.' : plural(deps.length, 'package') + ' and no lockfile: each install may get other versions.');
    }
    let scripts = null;
    try { scripts = outsideScripts(); } catch (err) { scripts = null; }
    if (scripts === null) put('script-integrity', null, 'The pages could not be read.');
    else put('script-integrity', scripts.length === 0, scripts.length ? 'An outside script with no integrity hash in ' + list(scripts) + '.' : 'Every outside script on every page carries one.');

    return CHECKS.map((c) => out[c.id]);
  }

  /** A check unread this time keeps what it last said (`last`), so a failure it last showed still counts. */
  function carry(results, prev) {
    const before = new Map(prev && Array.isArray(prev.results) ? prev.results.map((r) => [r.id, r]) : []);
    return results.map((r) => {
      if (r.ok === true || r.ok === false) return r;
      const p = before.get(r.id);
      const last = !p ? null : (p.ok === true || p.ok === false) ? { ok: p.ok, at: prev.at, detail: text(p.detail, 300) } : (p.last || null);
      return last ? Object.assign({}, r, { last }) : r;
    });
  }
  // Finalize the assessment from the collected evidence.
  function settle(a) {
    if (!a || !Array.isArray(a.results)) return a;
    a.status = statusOf(a.results); a.complete = completeOf(a.results); a.counts = countsOf(a.results); a.category = categoryOf(a.results);
    return a;
  }

  /** One audit, written to the book. `why` is 'monthly' or 'manual'; `by` the name of who asked. */
  async function run(why, by) {
    if (running) return running;
    running = (async () => {
      const startedAt = now();
      const audits = store.get().audits;
      const results = carry(await gather(), audits.length ? audits[audits.length - 1] : null);
      const audit = settle({
        id: 'a' + startedAt.toString(36) + crypto.randomBytes(2).toString('hex'), at: new Date(startedAt).toISOString(),
        why: why === 'monthly' ? 'monthly' : 'manual', by: why === 'monthly' ? null : text(by, 60) || 'the owner', results, reviewed: null,
      });
      try {
        await store.change((bk) => {
          bk.audits.push(audit);
          if (bk.audits.length > KEEP) bk.audits = bk.audits.slice(-KEEP);
          if (audit.why === 'monthly') bk.lastMonthly = monthKey(startedAt);
        });
      } catch (err) { log('[security] the audit could not be written: ' + (err && err.message)); }
      log('[security] ' + audit.why + ' audit: ' + audit.status.toUpperCase() + ' (' + audit.counts.critical + ' critical, ' + audit.counts.serious + ' serious, ' + audit.counts.warning + ' warning, ' + audit.counts.passed + ' passed, ' + audit.counts.unread + ' not read)');
      if ((audit.status === 'red' || audit.status === 'stop') && typeof o.onFinding === 'function') { try { await o.onFinding(audit); } catch (err) { log('[security] the finding could not go on the board: ' + (err && err.message)); } }
      return audit;
    })();
    try { return await running; } finally { running = null; }
  }
  /** The monthly run, as soon as the month has turned (a host that was down on the 1st catches up at its next tick). */
  async function tick() {
    if (store.damaged() || running) return null;
    if (store.get().lastMonthly === monthKey(now())) return null;
    try { return await run('monthly'); } catch (err) { log('[security] the monthly audit failed: ' + (err && err.message)); return null; }
  }
  // Schedule the initial review and subsequent scans.
  function start() {
    if (o.ticks === false || timer) return;
    first = setTimeout(() => { tick(); }, FIRST_TICK_MS);
    timer = setInterval(() => { tick(); }, TICK_MS);
    first.unref(); timer.unref();
  }
  // Cancel both pending and recurring review timers.
  function stop() { if (first) clearTimeout(first); if (timer) clearInterval(timer); first = null; timer = null; }

  // Reduce an assessment to dashboard totals.
  function summary(a) {
    return { id: a.id, at: a.at, why: a.why, by: a.by, status: a.status, complete: a.complete, counts: a.counts, category: a.category, reviewed: a.reviewed,
      failing: (a.results || []).filter(failing).map((r) => ({ id: r.id, level: r.level, carried: r.ok !== false || undefined })) };
  }
  // Prepare the current security assessment for display.
  function view() {
    const t = now();
    const bk = store.get();
    const latest = bk.audits.length ? bk.audits[bk.audits.length - 1] : null;
    const stale = !!latest && !(t - Date.parse(latest.at) <= STALE_DAYS * DAY_MS);
    return {
      ok: true, status: !latest ? 'grey' : stale && latest.status === 'green' ? 'incomplete' : latest.status,
      complete: !!latest && !stale && latest.complete, stale, staleDays: STALE_DAYS, latest,
      log: bk.audits.slice().reverse().map(summary), catalog: catalog(), levels: LEVELS.map((lv) => ({ id: lv, impact: IMPACT[lv] })),
      nextMonthly: new Date(bk.lastMonthly === monthKey(t) ? nextMonthStart(t) : t).toISOString(),
      runFrom: lastManualAt && t - lastManualAt < RUN_GAP_MS ? new Date(lastManualAt + RUN_GAP_MS).toISOString() : null,
      running: !!running, damaged: store.damaged(),
      standards: { fips199: 'NIST FIPS 199', iso27001: 'ISO/IEC 27001:2022 Annex A', owasp: 'OWASP Top 10 (2021)' },
    };
  }
  /** One audit in full, or null. */
  const audit = (id) => store.get().audits.find((x) => x.id === id) || null;
  /** Run now, from the page: { ok, audit } or { ok: false, reason, from }. */
  async function runNow(by) {
    if (store.damaged()) return { ok: false, reason: 'book-damaged' };
    if (running) return { ok: false, reason: 'running' };
    const t = now();
    if (lastManualAt && t - lastManualAt < RUN_GAP_MS) return { ok: false, reason: 'too-soon', from: new Date(lastManualAt + RUN_GAP_MS).toISOString() };
    lastManualAt = t;
    return { ok: true, audit: await run('manual', by) };
  }
  // Record a reviewer decision against a finding.
  async function review(id, by, note) {
    if (!audit(id)) return { ok: false, reason: 'not-found' };
    const reviewed = { by: text(by, 60) || 'the owner', at: new Date(now()).toISOString(), note: text(note, MAX_NOTE) };
    await store.change((bk) => { bk.audits.find((x) => x.id === id).reviewed = reviewed; });
    return { ok: true, reviewed };
  }
  return { run, runNow, review, tick, start, stop, view, audit, flush: () => store.flush(), damaged: () => store.damaged() };
}
