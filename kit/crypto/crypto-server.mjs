#!/usr/bin/env node
/**
 * crypto-server.mjs - checks a live HTTPS server against an encryption level: which TLS versions it accepts, whether
 * it offers the hybrid post-quantum key exchange X25519MLKEM768, and the cipher it picks. Produced by the Harness Kit.
 *
 *   node crypto-server.mjs <host[:port]> [--level pq|modern|compatible] [--json]
 *
 * Needs Node.js 24 or newer (OpenSSL 3.5, the first with ML-KEM); an older Node says so and stops. It only opens TLS
 * handshakes to the host it is given, sends no request and reads no page. Exit 0 when the server meets the level, 1
 * when it does not, 2 when the check itself could not run. A network proxy that inspects TLS answers in the server's
 * place, so the certificate's issuer is printed: when it names the proxy, run the check from another network.
 * Flow: host -> four handshakes (TLS 1.3 with only X25519MLKEM768, TLS 1.3, TLS 1.2, TLS 1.1) -> verdict by level.
 * Works with: LEVELS.md (what each level asks), crypto-scan.mjs (the same levels for code and settings).
 */
import tls from 'node:tls';
import { pathToFileURL } from 'node:url';

/** The levels from strongest to most compatible, as in crypto-scan.mjs. */
const LEVELS = ['pq', 'modern', 'compatible'];

/** How long one handshake may take before it counts as refused (10 s). */
const WAIT_MS = 10_000;

/** Opens one TLS handshake with the given options and resolves with what was agreed, or the error code. */
function hello(host, port, opts) {
  return new Promise((done) => {
    const s = tls.connect({ host, port, servername: host, ...opts });
    const stop = setTimeout(() => {
      s.destroy();
      done({ ok: false, error: 'timeout' });
    }, WAIT_MS);
    s.once('secureConnect', () => {
      clearTimeout(stop);
      const c = s.getPeerCertificate();
      const issuer = [c?.issuer?.O, c?.issuer?.CN].filter(Boolean).join(', ');
      const r = { ok: true, protocol: s.getProtocol(), cipher: s.getCipher()?.name, group: s.getEphemeralKeyInfo()?.name, issuer };
      s.end();
      done(r);
    });
    s.once('error', (e) => {
      clearTimeout(stop);
      done({ ok: false, error: e.code || e.message });
    });
  });
}

/** True when this Node.js can make the post-quantum handshake at all (Node.js 24 or newer). */
function nodeCanPq() {
  return Number(process.versions.node.split('.')[0]) >= 24;
}

/** Checks the server and returns each handshake, the findings for the level and the verdict. */
export async function check(target, level = 'pq') {
  if (!LEVELS.includes(level)) throw new Error(`level must be one of ${LEVELS.join(', ')}`);
  if (!nodeCanPq()) throw new Error(`Node.js ${process.versions.node}: this check needs Node.js 24 or newer`);
  const [host, p] = target.split(':');
  const port = Number(p || 443);
  const pq = await hello(host, port, { ecdhCurve: 'X25519MLKEM768', minVersion: 'TLSv1.3' });
  const t13 = await hello(host, port, { minVersion: 'TLSv1.3' });
  const t12 = await hello(host, port, { minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' });
  const t11 = await hello(host, port, { minVersion: 'TLSv1.1', maxVersion: 'TLSv1.1', ciphers: 'DEFAULT@SECLEVEL=0' });
  const findings = [];
  const add = (severity, id, what) => findings.push({ severity, id, what });
  if (!t13.ok && !t12.ok) add('block', 'S0-no-tls', `no TLS 1.2 or 1.3 handshake worked (${t13.error || t12.error})`);
  if (t11.ok) add('block', 'S1-old-tls', 'the server still accepts TLS 1.1, below the floor');
  if (t12.ok && /CBC|^AES\d+-SHA|^DES|RC4/i.test(t12.cipher || '')) {
    add('block', 'S2-tls12-cipher', `TLS 1.2 picks ${t12.cipher}, not an AEAD suite with forward secrecy`);
  }
  if (!t13.ok) add(level === 'compatible' ? 'warn' : 'block', 'S3-no-tls13', 'the server does not offer TLS 1.3');
  if (t12.ok && level !== 'compatible') add('warn', 'S4-tls12-on', 'TLS 1.2 is still accepted (fine for older visitors)');
  if (!pq.ok) {
    add(level === 'pq' ? 'block' : 'note', 'S5-no-pq', 'the server does not offer X25519MLKEM768 (post-quantum key exchange)');
  }
  const blocked = findings.filter((f) => f.severity === 'block').length;
  return { target: `${host}:${port}`, level, node: process.versions.node, handshakes: { pq, t13, t12, t11 }, findings, ok: !blocked };
}

/** Command line: prints a summary or one line of JSON; exit 0 when the level is met. */
async function main() {
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith('--'));
  const li = args.indexOf('--level');
  const level = li >= 0 ? args[li + 1] : 'pq';
  if (!target) {
    console.error('usage: node crypto-server.mjs <host[:port]> [--level pq|modern|compatible] [--json]');
    process.exit(2);
  }
  let r;
  try {
    r = await check(target, level);
  } catch (e) {
    console.error(`crypto-server: ${e.message}`);
    process.exit(2);
  }
  if (args.includes('--json')) console.log(JSON.stringify(r));
  else {
    const h = r.handshakes;
    console.log(`${r.target} at level ${r.level}`);
    console.log(`  post-quantum: ${h.pq.ok ? `yes (${h.pq.group}, ${h.pq.protocol})` : `no (${h.pq.error})`}`);
    console.log(`  TLS 1.3: ${h.t13.ok ? `yes (${h.t13.cipher}, ${h.t13.group})` : 'no'}`);
    const who = h.t13.issuer || h.t12.issuer;
    if (who) console.log(`  certificate from: ${who} (a company proxy that inspects traffic shows its own name here)`);
    console.log(`  TLS 1.2: ${h.t12.ok ? `yes (${h.t12.cipher})` : 'no'}; TLS 1.1: ${h.t11.ok ? 'yes' : 'no'}`);
    for (const f of r.findings) console.log(`  ${f.severity.toUpperCase()} ${f.id}: ${f.what}`);
    console.log(r.ok ? 'crypto-server: meets the level' : 'crypto-server: does not meet the level');
  }
  process.exit(r.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
