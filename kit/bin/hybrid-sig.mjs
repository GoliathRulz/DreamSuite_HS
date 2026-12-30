#!/usr/bin/env node
// harness/bin/hybrid-sig.mjs - POST-QUANTUM HYBRID SIGNATURES FOR THE HARNESS (LESSONS.md S-21). A pass record, a
// receipt or a release manifest that nobody signs can be written by anyone who can write the file. This signs them
// with two algorithms at once, Ed25519 (RFC 8032) and ML-DSA-65 (FIPS 204), and a signature counts only when BOTH
// verify: a flaw later found in the newer ML-DSA still meets Ed25519, and a quantum computer that breaks Ed25519
// still meets ML-DSA. Node's own crypto only, no package (S-5); ML-DSA needs Node 24.6 or later, and the harness
// floor is 24.8 (SLH-DSA also arrives there).
//
// THE ENVELOPE, shared with any other tool that signs this way (one verifier for all of them):
//   { "v": 1, "alg": "ed25519+ml-dsa-65", "kid": "<16 hex>", "ctx": "<purpose>",
//     "ed25519": "<b64url>", "mldsa65": "<b64url>" }
//   kid      the first 16 hex of SHA-256 over the Ed25519 raw public key (32 bytes) then the ML-DSA-65 raw public key
//            (1,952 bytes)
//   ctx      what the bytes are, e.g. "harness-run/1" or "kit-manifest/1": a signature made for one purpose never
//            verifies for another
//   signed   UTF-8 "hybrid-sig/1\n" + ctx + "\n", then the message bytes; both algorithms sign exactly these bytes
//            with an EMPTY ML-DSA context (Rust's aws-lc-rs verifies only the empty context), so the purpose lives
//            in the signed bytes instead
//   base64url without padding throughout; the Ed25519 signature is 64 bytes, the ML-DSA-65 one 3,309 bytes.
//
// THE KEYS AS TEXT:
//   public   "hsp1_" + base64url(Ed25519 raw 32 || ML-DSA-65 raw 1,952)                  (not a secret; goes in git)
//   private  "hss1_" + base64url(2-byte length, Ed25519 PKCS#8 DER, ML-DSA-65 PKCS#8 DER (seed form))
// The private key file is written 0600 and never leaves the machine that signs (the runner).
//
//   node harness/bin/hybrid-sig.mjs setup-runner --trusted <file> the one step on the runner: makes its key at the
//                                                                 default path (once) and lists it in the trusted file
//   node harness/bin/hybrid-sig.mjs keygen --out <file>          make a key pair; prints the public key and its kid
//   node harness/bin/hybrid-sig.mjs public --key <file>          the public key of a private key file
//   node harness/bin/hybrid-sig.mjs sign-manifest <dir> --key <file> [--ctx kit-manifest/1] [--out <file>]
//   node harness/bin/hybrid-sig.mjs verify-manifest <dir> --trusted <file> [--sig <file>]
//   node harness/bin/hybrid-sig.mjs selftest
//
// Flow: message + purpose -> signed bytes -> Ed25519 and ML-DSA-65 signatures -> envelope; verify needs both.
// Works with: precheck (signed runs.jsonl), green-receipt.mjs --trusted, templates/trusted-keys.example.json.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Algorithm identifier expected in signed records.
export const ALG = 'ed25519+ml-dsa-65';
// the text prefix of a public key, so a key pasted in the wrong place is caught by its first letters
const PUBLIC_PREFIX = 'hsp1_';
// the text prefix of a private key file, kept apart from the public one so the two are never confused
const PRIVATE_PREFIX = 'hss1_';
// RFC 8032, an Ed25519 raw public key, used to split a joined public key
const ED_PUBLIC_BYTES = 32;
const ML_PUBLIC_BYTES = 1952;   // FIPS 204, ML-DSA-65 public key
const ML_SIG_BYTES = 3309;      // FIPS 204, ML-DSA-65 signature
// the file a signed release folder carries its signature in, left out of the list it signs
const MANIFEST_SIG = 'RELEASE-SIG.json';

/** True when this Node signs with ML-DSA (24.6 or later with OpenSSL 3.5). */
export function hasMlDsa() {
  try { crypto.generateKeyPairSync('ml-dsa-65'); return true; } catch (err) { return false; }
}

/** Stops with a plain reason when this Node cannot sign with ML-DSA. */
function needMlDsa() {
  if (!hasMlDsa()) throw new Error(`hybrid signatures need ML-DSA, which this Node (${process.version}) does not have: use Node 24.8 or later`);
}

/** The first 16 hex of SHA-256 over both raw public keys: the name an envelope gives its key. */
export function kidOf(edRaw, mlRaw) { return crypto.createHash('sha256').update(Buffer.concat([edRaw, mlRaw])).digest('hex').slice(0, 16); }

const edRawOf = (pub) => Buffer.from(pub.export({ format: 'jwk' }).x, 'base64url');
const mlRawOf = (pub) => Buffer.from(pub.export({ format: 'jwk' }).pub, 'base64url');
const edKey = (raw) => crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') }, format: 'jwk' });
const mlKey = (raw) => crypto.createPublicKey({ key: { kty: 'AKP', alg: 'ML-DSA-65', pub: raw.toString('base64url') }, format: 'jwk' });

/** A new key pair as text: { publicText, privateText, kid }. */
export function generateKeys() {
  needMlDsa();
  const ed = crypto.generateKeyPairSync('ed25519');
  const ml = crypto.generateKeyPairSync('ml-dsa-65');
  const edRaw = edRawOf(ed.publicKey), mlRaw = mlRawOf(ml.publicKey);
  const edDer = Buffer.from(ed.privateKey.export({ format: 'der', type: 'pkcs8' }));
  const mlDer = Buffer.from(ml.privateKey.export({ format: 'der', type: 'pkcs8' }));
  const len = Buffer.alloc(2); len.writeUInt16BE(edDer.length, 0);
  return {
    publicText: PUBLIC_PREFIX + Buffer.concat([edRaw, mlRaw]).toString('base64url'),
    privateText: PRIVATE_PREFIX + Buffer.concat([len, edDer, mlDer]).toString('base64url'),
    kid: kidOf(edRaw, mlRaw),
  };
}

/** A public key from its text: { ed, ml, edRaw, mlRaw, kid }. Throws with what is wrong. */
export function parsePublic(text) {
  const t = String(text || '').trim();
  if (!t.startsWith(PUBLIC_PREFIX)) throw new Error('a hybrid public key starts ' + PUBLIC_PREFIX);
  const body = t.slice(PUBLIC_PREFIX.length);
  const all = Buffer.from(body, 'base64url');
  if (all.length !== ED_PUBLIC_BYTES + ML_PUBLIC_BYTES || all.toString('base64url') !== body) throw new Error(`a hybrid public key is ${ED_PUBLIC_BYTES + ML_PUBLIC_BYTES} bytes of base64url after ${PUBLIC_PREFIX}`);
  needMlDsa();
  const edRaw = all.subarray(0, ED_PUBLIC_BYTES), mlRaw = all.subarray(ED_PUBLIC_BYTES);
  return { ed: edKey(edRaw), ml: mlKey(mlRaw), edRaw, mlRaw, kid: kidOf(edRaw, mlRaw) };
}

/** A private key from its text: { ed, ml, kid, publicText }. Throws with what is wrong, never with the key itself. */
export function parsePrivate(text) {
  const t = String(text || '').replace(/\s+/g, '');
  if (!t.startsWith(PRIVATE_PREFIX)) throw new Error('a hybrid private key starts ' + PRIVATE_PREFIX);
  needMlDsa();
  const all = Buffer.from(t.slice(PRIVATE_PREFIX.length), 'base64url');
  const edLen = all.length > 2 ? all.readUInt16BE(0) : 0;
  if (!edLen || all.length <= 2 + edLen) throw new Error('the hybrid private key does not read');
  let ed, ml;
  try {
    ed = crypto.createPrivateKey({ key: all.subarray(2, 2 + edLen), format: 'der', type: 'pkcs8' });
    ml = crypto.createPrivateKey({ key: all.subarray(2 + edLen), format: 'der', type: 'pkcs8' });
  } catch (err) { throw new Error('the hybrid private key does not read'); }
  if (ed.asymmetricKeyType !== 'ed25519' || ml.asymmetricKeyType !== 'ml-dsa-65') throw new Error('the hybrid private key is not Ed25519 + ML-DSA-65');
  const edRaw = edRawOf(crypto.createPublicKey(ed)), mlRaw = mlRawOf(crypto.createPublicKey(ml));
  return { ed, ml, kid: kidOf(edRaw, mlRaw), publicText: PUBLIC_PREFIX + Buffer.concat([edRaw, mlRaw]).toString('base64url') };
}

/** The exact bytes both algorithms sign: the label, the purpose, then the message. */
export function signedBytes(ctx, msg) {
  const c = String(ctx || '');
  if (!/^[a-z0-9][a-z0-9./-]{0,63}$/.test(c)) throw new Error('a signature purpose (ctx) is 1 to 64 of a-z 0-9 . / -');
  return Buffer.concat([Buffer.from('hybrid-sig/1\n' + c + '\n', 'utf8'), Buffer.isBuffer(msg) ? msg : Buffer.from(String(msg), 'utf8')]);
}

/** The envelope for `msg` under purpose `ctx`, signed by the private key (its text, or a parsed key). */
export function sign(msg, ctx, privateKey) {
  const k = typeof privateKey === 'string' ? parsePrivate(privateKey) : privateKey;
  const bytes = signedBytes(ctx, msg);
  return {
    v: 1, alg: ALG, kid: k.kid, ctx,
    ed25519: crypto.sign(null, bytes, k.ed).toString('base64url'),
    mldsa65: crypto.sign(null, bytes, k.ml).toString('base64url'),
  };
}

/**
 * Checks an envelope over `msg` for purpose `ctx` against trusted public keys (texts or parsed). Gives back
 * { ok, kid, why }: ok only when the key is trusted and BOTH signatures verify.
 */
export function verify(msg, ctx, env, trusted) {
  if (!env || typeof env !== 'object') return { ok: false, why: 'not signed' };
  if (env.v !== 1 || env.alg !== ALG) return { ok: false, kid: env.kid, why: 'a signature of a kind this harness does not know (' + env.alg + ')' };
  if (env.ctx !== ctx) return { ok: false, kid: env.kid, why: 'signed for "' + env.ctx + '", not "' + ctx + '"' };
  const keys = (trusted || []).map((t) => (typeof t === 'string' ? parsePublic(t) : t));
  const key = keys.find((k) => k.kid === env.kid);
  if (!key) return { ok: false, kid: env.kid, why: 'signed by key ' + env.kid + ', which is not a trusted key here' };
  let bytes, edSig, mlSig;
  try {
    bytes = signedBytes(ctx, msg);
    edSig = Buffer.from(String(env.ed25519 || ''), 'base64url');
    mlSig = Buffer.from(String(env.mldsa65 || ''), 'base64url');
  } catch (err) { return { ok: false, kid: env.kid, why: String(err.message) }; }
  if (edSig.length !== 64 || mlSig.length !== ML_SIG_BYTES) return { ok: false, kid: env.kid, why: 'a signature of the wrong length' };
  let edOk = false, mlOk = false;
  try { edOk = crypto.verify(null, bytes, key.ed, edSig); } catch (err) { edOk = false; }
  try { mlOk = crypto.verify(null, bytes, key.ml, mlSig); } catch (err) { mlOk = false; }
  if (!edOk || !mlOk) return { ok: false, kid: env.kid, why: 'the ' + (!edOk && !mlOk ? 'Ed25519 and ML-DSA signatures do' : !edOk ? 'Ed25519 signature does' : 'ML-DSA signature does') + ' not verify (the record was changed after it was signed)' };
  return { ok: true, kid: env.kid };
}

/** JSON with every object's keys sorted, so the same record always gives the same bytes. */
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value === undefined ? null : value);
}

/** Signs a JSON record in place: record.sig holds the envelope over the canonical record without `sig`. */
export function signRecord(record, ctx, privateKey) {
  const body = Object.assign({}, record); delete body.sig;
  record.sig = sign(canonical(body), ctx, privateKey);
  return record;
}

/** Checks a record signed by signRecord: { ok, kid, why }. */
export function verifyRecord(record, ctx, trusted) {
  if (!record || !record.sig) return { ok: false, why: 'not signed' };
  const body = Object.assign({}, record); delete body.sig;
  return verify(canonical(body), ctx, record.sig, trusted);
}

/** The purpose a precheck run record is signed for. */
export const RUN_CTX = 'harness-run/1';

let runKey;   // undefined: not read yet; null: no key here; else the parsed key

/** Where the runner's key lives when HARNESS_SIGNING_KEY names none: the runner account's home, outside any repo. */
export function defaultKeyFile(env = process.env) {
  return path.join(String(env.HARNESS_KEY_HOME || '').trim() || path.join(os.homedir(), '.harness'), 'runner-signing.key');
}

/**
 * The record to write to runs.jsonl: a copy of `run` signed with the runner's key when HARNESS_SIGNING_KEY names its
 * private key file, else the run as it is. A key that is named but does not read is said once and the run is written
 * unsigned, so a pass is never lost; a receipt that trusts keys then refuses it, which is the point.
 */
export function signedRun(run, env = process.env, say = (l) => console.log(l)) {
  if (runKey === undefined) {
    let file = String(env.HARNESS_SIGNING_KEY || '').trim();
    if (!file && fs.existsSync(defaultKeyFile(env))) file = defaultKeyFile(env);
    runKey = null;
    if (file) {
      try { runKey = parsePrivate(fs.readFileSync(file, 'utf8')); } catch (err) { say('[harness] HARNESS_SIGNING_KEY is set but its key does not read (' + String(err && err.message).split('\n')[0] + '): this run is written UNSIGNED, and a receipt that trusts runner keys will refuse it'); }
    }
  }
  if (!runKey) return run;
  return signRecord(JSON.parse(JSON.stringify(run)), RUN_CTX, runKey);
}

/**
 * The trusted public keys a file lists: { "keys": [ { "kid", "public", "owner", "added", "use" } ] }. Each entry's kid
 * must match its key, so a hand-edited row cannot point one name at another key. Gives back [parsed key].
 */
export function readTrusted(file, use) {
  let doc;
  try { doc = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { if (err.code === 'ENOENT') return []; throw new Error('the trusted keys file ' + file + ' does not read: ' + String(err.message).split('\n')[0]); }
  const out = [];
  for (const e of (doc && doc.keys) || []) {
    if (use && Array.isArray(e.use) && !e.use.includes(use)) continue;
    const k = parsePublic(e.public);
    if (k.kid !== e.kid) throw new Error('the trusted keys file names kid ' + e.kid + ' for a key whose kid is ' + k.kid);
    out.push(k);
  }
  return out;
}

/** Every file under `dir` (but the signature file itself) as "sha256  relative/path" lines, sorted. */
export function manifestOf(dir) {
  const lines = [];
  const walk = (d) => {
    for (const n of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(d, n.name);
      if (n.isDirectory()) walk(p);
      else if (n.isFile()) {
        const rel = path.relative(dir, p).split(path.sep).join('/');
        if (rel === MANIFEST_SIG) continue;
        lines.push(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') + '  ' + rel);
      }
    }
  };
  walk(dir);
  return lines.sort().join('\n') + '\n';
}

/** Reads the value after --name on the command line, or null. */
function opt(argv, name) { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : null; }

/** Runs nine checks that a signature holds only when both algorithms verify. */
function selftest() {
  const a = generateKeys(), b = generateKeys();
  const fails = [];
  const env = sign('a pass', 'harness-run/1', a.privateText);
  if (!verify('a pass', 'harness-run/1', env, [a.publicText]).ok) fails.push('a good signature did not verify');
  if (verify('a pass!', 'harness-run/1', env, [a.publicText]).ok) fails.push('a changed message verified');
  if (verify('a pass', 'kit-manifest/1', Object.assign({}, env, { ctx: 'kit-manifest/1' }), [a.publicText]).ok) fails.push('a signature verified for another purpose');
  if (verify('a pass', 'harness-run/1', env, [b.publicText]).ok) fails.push('an untrusted key verified');
  const onlyEd = Object.assign({}, env, { mldsa65: sign('other', 'harness-run/1', a.privateText).mldsa65 });
  if (verify('a pass', 'harness-run/1', onlyEd, [a.publicText]).ok) fails.push('a good Ed25519 with a bad ML-DSA verified');
  const onlyMl = Object.assign({}, env, { ed25519: sign('other', 'harness-run/1', a.privateText).ed25519 });
  if (verify('a pass', 'harness-run/1', onlyMl, [a.publicText]).ok) fails.push('a good ML-DSA with a bad Ed25519 verified');
  const rec = signRecord({ ref: 'r1', result: 'pass', suites: [{ s: 'x', r: 'pass' }] }, 'harness-run/1', a.privateText);
  const copy = JSON.parse(JSON.stringify(rec));
  if (!verifyRecord(copy, 'harness-run/1', [a.publicText]).ok) fails.push('a signed record did not verify after a JSON round trip');
  copy.result = 'fail'; copy.result = 'pass'; copy.suites[0].r = 'fail';
  if (verifyRecord(copy, 'harness-run/1', [a.publicText]).ok) fails.push('a record changed after signing verified');
  if (parsePrivate(a.privateText).publicText !== a.publicText) fails.push('the public key of a private key is not the same');
  for (const f of fails) console.log('FAIL ' + f);
  console.log(fails.length ? 'hybrid-sig selftest: ' + fails.length + ' failed' : 'hybrid-sig selftest: 9 checks passed (Ed25519 + ML-DSA-65, both required)');
  return fails.length ? 1 : 0;
}

/** Runs one command from the command line and returns its exit code. */
export function main(argv) {
  const [cmd, arg] = argv;
  try {
    if (cmd === 'selftest') return selftest();
    if (cmd === 'setup-runner') {
      // One step, no settings to change: the key goes to the default path the runner already reads (made once, never
      // overwritten, 0600), and its public half is added to the trusted file, ready to commit.
      const trustedFile = opt(argv, 'trusted');
      if (!trustedFile) { console.error('hybrid-sig setup-runner: --trusted <file> names the trusted keys file to add the key to'); return 2; }
      const file = opt(argv, 'out') || String(process.env.HARNESS_SIGNING_KEY || '').trim() || defaultKeyFile();
      let k, made = false;
      if (fs.existsSync(file)) k = parsePrivate(fs.readFileSync(file, 'utf8'));
      else {
        const g = generateKeys();
        fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true, mode: 0o700 });
        fs.writeFileSync(file, g.privateText + '\n', { mode: 0o600, flag: 'wx' });
        k = parsePrivate(g.privateText); made = true;
      }
      let doc = { keys: [] };
      if (fs.existsSync(trustedFile)) doc = JSON.parse(fs.readFileSync(trustedFile, 'utf8'));
      doc.keys = Array.isArray(doc.keys) ? doc.keys : [];
      const listed = doc.keys.some((e) => e.kid === k.kid);
      if (!listed) doc.keys.push({ kid: k.kid, public: k.publicText, owner: 'runner on ' + os.hostname(), added: new Date().toISOString().slice(0, 10), use: ['runner'] });
      fs.mkdirSync(path.dirname(path.resolve(trustedFile)), { recursive: true });
      fs.writeFileSync(trustedFile, JSON.stringify(doc, null, 2) + '\n');
      console.log((made ? 'Made the runner key ' : 'The runner key is already here: ') + k.kid + ' at ' + file + (made ? ' (0600; it never leaves this machine)' : ''));
      console.log((listed ? 'Already listed in ' : 'Listed in ') + trustedFile + '. Commit that file: from then on the receipt counts only runs this runner signed.');
      return 0;
    }
    if (cmd === 'keygen') {
      const out = opt(argv, 'out');
      if (!out) { console.error('hybrid-sig keygen: --out <file> names where the private key goes (0600, never in git)'); return 2; }
      if (fs.existsSync(out)) { console.error('hybrid-sig keygen: ' + out + ' exists; a new key never overwrites one'); return 2; }
      const k = generateKeys();
      fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
      fs.writeFileSync(out, k.privateText + '\n', { mode: 0o600, flag: 'wx' });
      console.log(JSON.stringify({ kid: k.kid, public: k.publicText }, null, 2));
      console.log('The private key is in ' + out + ' (0600). Put the kid and public key above in the trusted keys file.');
      return 0;
    }
    if (cmd === 'public') {
      const k = parsePrivate(fs.readFileSync(opt(argv, 'key'), 'utf8'));
      console.log(JSON.stringify({ kid: k.kid, public: k.publicText }, null, 2));
      return 0;
    }
    if (cmd === 'sign-manifest') {
      const dir = path.resolve(arg || '.');
      const ctx = opt(argv, 'ctx') || 'kit-manifest/1';
      const manifest = manifestOf(dir);
      const env = sign(manifest, ctx, fs.readFileSync(opt(argv, 'key'), 'utf8'));
      const out = opt(argv, 'out') || path.join(dir, MANIFEST_SIG);
      fs.writeFileSync(out, JSON.stringify({ files: manifest.split('\n').filter(Boolean).length, manifestSha256: crypto.createHash('sha256').update(manifest).digest('hex'), sig: env }, null, 2) + '\n');
      console.log('signed ' + dir + ' (' + manifest.split('\n').filter(Boolean).length + ' files) with key ' + env.kid + ' into ' + out);
      return 0;
    }
    if (cmd === 'verify-manifest') {
      const dir = path.resolve(arg || '.');
      const doc = JSON.parse(fs.readFileSync(opt(argv, 'sig') || path.join(dir, MANIFEST_SIG), 'utf8'));
      const ctx = (doc.sig && doc.sig.ctx) || 'kit-manifest/1';
      const v = verify(manifestOf(dir), ctx, doc.sig, readTrusted(opt(argv, 'trusted'), 'release'));
      console.log(v.ok ? 'VERIFIED: ' + dir + ' is the release key ' + v.kid + ' signed' : 'NOT VERIFIED: ' + v.why);
      return v.ok ? 0 : 1;
    }
  } catch (err) { console.error('hybrid-sig: ' + String(err && err.message)); return 2; }
  console.error('Usage: hybrid-sig.mjs setup-runner --trusted <file> | keygen --out <file> | public --key <file> | sign-manifest <dir> --key <file> | verify-manifest <dir> --trusted <file> | selftest');
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
