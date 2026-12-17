#!/usr/bin/env node
/**
 * crypto-scan.mjs - checks a project's code and settings against its chosen encryption level. Produced by the
 * Harness Kit.
 *
 *   node crypto-scan.mjs <project>            (prints a summary; exit 1 when anything blocks)
 *   node crypto-scan.mjs <project> --json     (one line of JSON: level, findings, waivers, platform notes)
 *
 * The level and any step-downs come from crypto.config.json in the project (see crypto.config.example.json); with no
 * file the level is "pq". Three levels sit above a floor nobody can go below (LEVELS.md). A finding is "block" (fails
 * the check), "warn" (shown, does not fail) or "note" (a platform limit, said plainly). A line can be waived with a
 * comment on it or the line above: `crypto-level: allow <reason>`; every waiver is listed with its reason, and a floor
 * rule can never be waived. Nothing here runs the project's code or connects anywhere: it reads text files.
 * Flow: project files -> RULES (pattern per language) -> findings by level -> summary or JSON.
 * Works with: LEVELS.md (what each level means), crypto-server.mjs (checks a live server), ../start.mjs (suites).
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname, basename } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The levels from strongest to most compatible; a rule names the weakest level it still allows. */
const LEVELS = ['pq', 'modern', 'compatible'];

/** File kinds read, by extension; anything else (images, archives, lock files) is skipped. */
const CODE_EXT = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.go', '.rs', '.java', '.kt', '.cs', '.rb', '.php',
  '.conf', '.yaml', '.yml', '.toml', '.ini', '.env', '.json',
]);

/** Folders never read: dependencies, build output, version control and the kit's own reports. */
const SKIP_DIRS = new Set([
  'node_modules', '.git', 'target', 'dist', 'build', 'out', 'vendor', '.venv', 'venv', '__pycache__', 'coverage',
  's508-report', 'crypto-report',
]);

/** The largest file read (1 MiB); bigger files are generated or data, not settings. */
const MAX_BYTES = 1024 * 1024;

/**
 * Each rule: id, what it means, floor (true = never allowed at any level) or below (the weakest level that still
 * allows it is the one before this level: a rule with below 'compatible' blocks at every level, 'modern' blocks at pq
 * and modern only, 'pq' blocks at pq only), and a pattern per file kind.
 */
const RULES = [
  {
    id: 'F1-plaintext',
    floor: true,
    what: 'an unencrypted http:// or ws:// address to another machine',
    re: /['"`](?:http|ws):\/\/(?!localhost\b|127\.0\.0\.1\b|0\.0\.0\.0\b|\[::1\]|[^'"`/]*\.(?:test|example|invalid|localhost)\b|example\.(?:com|org|net)\b|www\.w3\.org\/|schemas\.)[^'"`\s]+['"`]/,
    exts: 'code',
  },
  {
    id: 'F2-old-tls',
    floor: true,
    what: 'TLS 1.0, 1.1 or SSL allowed',
    re: /TLSv1_method|TLSv1_1|['"]TLSv1(?:\.1)?['"]|PROTOCOL_TLSv1(?:_1)?\b|PROTOCOL_SSLv[23]|VersionTLS1[01]\b|VersionSSL30|SSLv3|ssl_protocols[^;\n]*\bTLSv1(?:\.1)?\b(?!\.[23])/,
    exts: 'any',
  },
  {
    id: 'F3-broken-cipher',
    floor: true,
    what: 'a broken cipher (RC4, DES, 3DES, NULL, EXPORT or anonymous)',
    // Case matters: cipher strings spell EXPORT in capitals, and code is full of the word export.
    re: /\b(?:RC4|rc4)\b|\b3DES\b|DES-CBC3|des-ede3|\b(?:DES|des)-CBC\b|aNULL|eNULL|\bEXPORT\b|\bEXP-[A-Z]|createCipheriv\(\s*['"](?:des|rc4)/,
    exts: 'any',
  },
  {
    id: 'F4-broken-hash',
    floor: true,
    what: 'MD5 or SHA-1 used for a signature, password or key (waive with a reason when it is only a checksum)',
    re: /createHash\(\s*['"](?:md5|sha1)['"]\)|createHmac\(\s*['"](?:md5|sha1)['"]|hashlib\.(?:md5|sha1)\(|crypto\/(?:md5|sha1)"|Md5::new|Sha1::new|MessageDigest\.getInstance\(\s*"(?:MD5|SHA-?1)"|RSA-SHA1|sha1WithRSA|ecdsa-with-SHA1/,
    exts: 'code',
  },
  {
    id: 'F5-no-cert-check',
    floor: true,
    what: 'certificate checking turned off',
    re: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=?\s*['"]?0|verify\s*=\s*False|InsecureSkipVerify\s*:\s*true|danger_accept_invalid_certs\(\s*true|CERT_NONE|check_hostname\s*=\s*False/,
    exts: 'any',
  },
  {
    id: 'C1-cbc',
    below: 'compatible',
    what: 'a CBC cipher suite (only AEAD suites: AES-GCM or ChaCha20-Poly1305)',
    re: /(?:ECDHE|DHE)-[A-Z0-9-]*-CBC-|TLS_[A-Z_]*_CBC_|-SHA(?:256|384)?(?=['":\s,])(?<!GCM-SHA256)(?<!GCM-SHA384)(?<!POLY1305-SHA256)|aes-\d+-cbc/i,
    exts: 'any',
  },
  {
    id: 'C2-rsa-kx',
    below: 'compatible',
    what: 'RSA key transport or static DH (no forward secrecy)',
    re: /TLS_RSA_WITH_|['":](?:AES(?:128|256)-(?:GCM-)?SHA(?:256|384)?)['":,]/,
    exts: 'any',
  },
  {
    id: 'M1-tls12-only',
    below: 'modern',
    what: 'TLS 1.2 set as the lowest version (Modern and Post-quantum need TLS 1.3)',
    re: /minVersion\s*:\s*['"]TLSv1\.2['"]|MinVersion\s*:\s*tls\.VersionTLS12|ssl_protocols[^;\n]*TLSv1\.2|PROTOCOL_TLSv1_2|minimum_version\s*=\s*ssl\.TLSVersion\.TLSv1_2/,
    exts: 'any',
  },
  {
    id: 'P1-groups-without-pq',
    below: 'pq',
    what: 'a key exchange list set without the hybrid X25519MLKEM768 group',
    re: /(?:ecdhCurve|ssl_ecdh_curve|ssl_conf_command\s+Groups|CurvePreferences|set_groups|groups)\s*[:=(]?\s*['"[]?(?![^\n]*MLKEM)[^\n]*(?:X25519|P-256|P-384|prime256v1|secp384r1|CurveP256|CurveP384)/i,
    exts: 'any',
  },
  {
    id: 'P2-go-tlsmlkem-off',
    below: 'pq',
    what: 'Go post-quantum key exchange turned off (GODEBUG tlsmlkem=0)',
    re: /tlsmlkem=0/,
    exts: 'any',
  },
];

/** The comment that waives a line, with its reason. */
const WAIVER = /crypto-level:\s*allow\s+(.{3,200})/;

/** Reads crypto.config.json, or the default (pq, no step-downs); a bad file is an error, never a silent default. */
function readConfig(root) {
  const p = join(root, 'crypto.config.json');
  if (!existsSync(p)) return { level: 'pq', stepDowns: [], from: 'default' };
  const c = JSON.parse(readFileSync(p, 'utf8'));
  if (!LEVELS.includes(c.level)) throw new Error(`crypto.config.json: level must be one of ${LEVELS.join(', ')}`);
  const stepDowns = Array.isArray(c.stepDowns) ? c.stepDowns : [];
  for (const s of stepDowns) {
    if (!s.path || !LEVELS.includes(s.level) || !s.reason || String(s.reason).trim().length < 3) {
      throw new Error('crypto.config.json: each step-down needs a path, a level and a reason');
    }
  }
  return { level: c.level, stepDowns, from: 'crypto.config.json' };
}

/** Lists the files to read under the project, skipping SKIP_DIRS, links and files over MAX_BYTES. */
function files(root, dir = root, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) files(root, p, out);
    else if (st.isFile() && st.size <= MAX_BYTES && (CODE_EXT.has(extname(name)) || /^(nginx|Caddyfile|Dockerfile|\.env)/.test(basename(name)))) out.push(p);
  }
  return out;
}

/** The level that applies to one file: the strictest step-down whose path starts the file's path,
 *  else the project's. */
function levelFor(rel, cfg) {
  const hits = cfg.stepDowns.filter((s) => rel === s.path || rel.startsWith(s.path.replace(/\/?$/, '/')));
  if (!hits.length) return { level: cfg.level, stepDown: null };
  const s = hits.sort((a, b) => b.path.length - a.path.length)[0];
  return { level: s.level, stepDown: s };
}

/** True when a rule blocks at a level: floor rules always, others at levels stronger than or equal to their limit. */
function blocks(rule, level) {
  if (rule.floor) return true;
  return LEVELS.indexOf(level) <= LEVELS.indexOf(rule.below);
}

/** Platform notes: what the project's runtime can do, read from its version files, said plainly. */
function platformNotes(root) {
  const notes = [];
  const pkgPath = join(root, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    const pins = [pkg.engines?.node, readIf(join(root, '.node-version')), readIf(join(root, '.nvmrc'))].filter(Boolean);
    const major = pins.map((v) => Number(String(v).match(/(\d+)/)?.[1])).filter((n) => n > 0);
    if (!major.length) notes.push({ id: 'node-unpinned', text: 'Node.js version not pinned: post-quantum TLS is on by default only from Node.js 24 (OpenSSL 3.5). Pin it in engines or .node-version.' });
    else if (Math.min(...major) < 24) notes.push({ id: 'node-old', pq: true, text: `Node.js ${Math.min(...major)} is pinned: post-quantum TLS needs Node.js 24 or newer.` });
  }
  const goMod = readIf(join(root, 'go.mod'));
  const goVer = goMod && goMod.match(/^go\s+1\.(\d+)/m);
  if (goVer && Number(goVer[1]) < 24) notes.push({ id: 'go-old', pq: true, text: `Go 1.${goVer[1]}: X25519MLKEM768 is on by default only from Go 1.24.` });
  if (existsSync(join(root, 'requirements.txt')) || existsSync(join(root, 'pyproject.toml'))) {
    notes.push({ id: 'python-openssl', text: "Python uses the system's OpenSSL: post-quantum TLS needs OpenSSL 3.5 or newer on the server. Use Check my server to confirm." });
  }
  return notes;
}

/** Reads a small text file, or returns null when it is not there. */
function readIf(p) {
  try {
    return readFileSync(p, 'utf8').trim();
  } catch {
    return null;
  }
}

/** Scans the project and returns the level, findings, waivers and notes. */
export function scan(root) {
  const cfg = readConfig(root);
  const findings = [];
  const waivers = [];
  for (const f of files(root)) {
    const rel = relative(root, f).split('\\').join('/');
    if (/^(?:harness|kit|tools\/harness-kit)\//.test(rel)) continue;
    const isDoc = /\.(md|txt)$/.test(rel);
    if (isDoc) continue;
    const { level, stepDown } = levelFor(rel, cfg);
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const rule of RULES) {
        if (rule.exts === 'code' && /\.(json|ya?ml|toml|ini|conf)$/.test(rel)) continue;
        if (!rule.re.test(line)) continue;
        const w = (line.match(WAIVER) || (i > 0 && lines[i - 1].match(WAIVER)) || null);
        const at = { file: rel, line: i + 1, rule: rule.id, what: rule.what, level };
        if (w && !rule.floor) {
          waivers.push({ ...at, reason: w[1].trim() });
          continue;
        }
        if (w && rule.floor && rule.id === 'F4-broken-hash') {
          waivers.push({ ...at, reason: w[1].trim(), note: 'checksum only, never security' });
          continue;
        }
        findings.push({ ...at, severity: blocks(rule, level) ? 'block' : 'warn', stepDown: stepDown?.reason || null });
      }
    });
  }
  const notes = platformNotes(root).map((n) => ({ ...n, severity: n.pq && cfg.level === 'pq' ? 'warn' : 'note' }));
  const blocked = findings.filter((x) => x.severity === 'block').length;
  return { level: cfg.level, from: cfg.from, stepDowns: cfg.stepDowns, findings, waivers, notes, blocked, ok: blocked === 0 };
}

/** Command line: prints a summary or JSON and exits 1 when anything blocks. */
function main() {
  const [root, flag] = process.argv.slice(2);
  if (!root || root.startsWith('-')) {
    console.error('usage: node crypto-scan.mjs <project> [--json]');
    process.exit(2);
  }
  const r = scan(root);
  if (flag === '--json') {
    console.log(JSON.stringify(r));
  } else {
    console.log(`Encryption level: ${r.level} (${r.from})`);
    for (const s of r.stepDowns) console.log(`  step-down: ${s.path} -> ${s.level} (${s.reason})`);
    for (const x of r.findings) console.log(`  ${x.severity.toUpperCase()} ${x.file}:${x.line} ${x.rule}: ${x.what}`);
    for (const w of r.waivers) console.log(`  waived ${w.file}:${w.line} ${w.rule}: ${w.reason}`);
    for (const n of r.notes) console.log(`  ${n.severity} ${n.id}: ${n.text}`);
    console.log(r.ok ? 'crypto: ok' : `crypto: ${r.blocked} finding(s) block the build`);
  }
  process.exit(r.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
