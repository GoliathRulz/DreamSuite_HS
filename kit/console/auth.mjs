// Flow: Check login credentials and prepare authenticator enrollment data.
// Works with: the console dashboard and run ledger.
// harness/console/auth.mjs - the console's locks: passwords, two-factor codes, sessions and runner keys. Node's own
// crypto only, no package (LESSONS.md S-5).
//
// PASSWORDS are kept as scrypt hashes (N 2^15, r 8, p 1, a 16-byte salt), compared in constant time. TWO-FACTOR is a
// standard authenticator code (RFC 6238: SHA-1, 30 seconds, 6 digits), one step either side for a slow clock, and a
// code already used is refused (the last step used is kept). SESSIONS and RUNNER KEYS are 32 random bytes; the console
// keeps only their SHA-256, so a copied book opens nothing.
import crypto from 'node:crypto';

// Password derivation parameters shared by enrollment and login.
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
// Minimum length accepted for a new password.
export const MIN_PASSWORD = 12;

// Derive a stored password verifier with a fresh salt.
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 64, SCRYPT);
  return { salt: salt.toString('base64'), hash: hash.toString('base64') };
}

// Compare the supplied password with the stored verifier.
export function checkPassword(password, rec) {
  if (!rec || typeof rec.salt !== 'string' || typeof rec.hash !== 'string') return false;
  const want = Buffer.from(rec.hash, 'base64');
  const got = crypto.scryptSync(String(password), Buffer.from(rec.salt, 'base64'), want.length, SCRYPT);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/** A password the console takes: 12 characters or more, not all one character, and not the account's name. */
export function passwordProblem(password, name) {
  const p = String(password || '');
  if (p.length < MIN_PASSWORD) return 'at least ' + MIN_PASSWORD + ' characters';
  if (p.length > 200) return '200 characters at most';
  if (/^(.)\1*$/.test(p)) return 'not one character repeated';
  if (name && p.toLowerCase().includes(String(name).toLowerCase())) return 'not containing the account name';
  return null;
}

// Alphabet for encoding authenticator enrollment secrets.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
// Encode the authenticator secret for manual entry.
export function base32(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
// Decode the enrollment text into secret bytes.
export function unbase32(text) {
  const clean = String(text || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error('not base32');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

// Generate a secret for a new authenticator.
export function newTotpSecret() { return base32(crypto.randomBytes(20)); }

/** The 6-digit code for `step` (RFC 4226 over the 30-second step). */
export function codeAt(secret, step) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', unbase32(secret)).update(msg).digest();
  const off = mac[mac.length - 1] & 15;
  const n = ((mac[off] & 127) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(n % 1000000).padStart(6, '0');
}

/**
 * Checks a code against the secret at `now`, one step either side. Returns the step it matched, or null. A step at or
 * before `lastStep` is refused, so a code is good once.
 */
export function checkCode(secret, code, now, lastStep) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const step = Math.floor(now / 30000);
  for (const s of [step - 1, step, step + 1]) {
    if (lastStep != null && s <= lastStep) continue;
    const want = Buffer.from(codeAt(secret, s));
    if (crypto.timingSafeEqual(want, Buffer.from(c))) return s;
  }
  return null;
}

// Build the enrollment URI for an authenticator.
export function otpauthUri(secret, account, issuer) {
  const label = encodeURIComponent(issuer) + ':' + encodeURIComponent(account);
  return 'otpauth://totp/' + label + '?secret=' + secret + '&issuer=' + encodeURIComponent(issuer) + '&algorithm=SHA1&digits=6&period=30';
}

export const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
// Compare two stored digest values safely.
export function sameHash(a, b) {
  const x = Buffer.from(String(a), 'hex'), y = Buffer.from(String(b), 'hex');
  return x.length === 32 && y.length === 32 && crypto.timingSafeEqual(x, y);
}
export const newToken = () => crypto.randomBytes(32).toString('base64url');
// Required format of a console access key.
export const KEY_SHAPE = /^hk_[A-Za-z0-9_-]{43}$/;
export const newRunnerKey = () => 'hk_' + crypto.randomBytes(32).toString('base64url');
/** A one-time setup code for the first owner, shown in the console's own log: 12 letters and digits in three groups. */
export function newSetupCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(12);
  let s = '';
  for (let i = 0; i < 12; i++) s += abc[bytes[i] % abc.length] + (i === 3 || i === 7 ? '-' : '');
  return s;
}
