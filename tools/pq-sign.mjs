#!/usr/bin/env node
// Signs release files with the post-quantum release key (ML-DSA-65, FIPS 204), beside today's Ed25519 update
// signature. The key is the publisher's OpenSSL key (encrypted PKCS#8 PEM) and its passphrase, given only through the
// environment of a release run (GitHub secrets in the release-signing environment); this script never prints either.
// Flow: build.yml release job -> node tools/pq-sign.mjs <file>... -> <file>.mldsa beside each file (base64url);
// node tools/pq-sign.mjs --verify <public.pem> <file>... checks each <file>.mldsa against the public key (no secret).
// Works with: src-tauri/src/relkey.rs (the app's check and the signed text), docs/POST-QUANTUM.md (making the key).
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

// The first line of every signed text, so it cannot pass for another signature; matches SIGN_LABEL in relkey.rs.
const SIGN_LABEL = 'dreamsuite-release-mldsa65/1';

/** The text a release signature covers: label, file name and SHA-256 (hex) of the bytes, one per line. */
function signedText(name, bytes) {
  return `${SIGN_LABEL}\n${name}\n${createHash('sha256').update(bytes).digest('hex')}\n`;
}

/** Opens the key from the environment, refusing anything but an ML-DSA-65 private key. */
function openKey() {
  const pem = process.env.DREAMSUITE_PQ_SIGNING_KEY;
  const passphrase = process.env.DREAMSUITE_PQ_SIGNING_KEY_PASSWORD;
  if (!pem || !passphrase) throw new Error('the release-signing secrets are not set');
  const key = createPrivateKey({ key: pem, passphrase });
  if (key.asymmetricKeyType !== 'ml-dsa-65') throw new Error('the release key is not an ML-DSA-65 key');
  return key;
}

/** Checks each file's .mldsa signature against an ML-DSA-65 public key; throws on the first that does not match. */
function verifyAll(pemFile, files) {
  const key = createPublicKey(readFileSync(pemFile, 'utf8'));
  if (key.asymmetricKeyType !== 'ml-dsa-65') throw new Error('the public key is not an ML-DSA-65 key');
  for (const f of files) {
    const sig = Buffer.from(readFileSync(`${f}.mldsa`, 'utf8').trim(), 'base64url');
    if (!verify(null, Buffer.from(signedText(basename(f), readFileSync(f))), key, sig)) {
      throw new Error(`${basename(f)}: the signature does not match the public key`);
    }
    console.log(`checked ${basename(f)}`);
  }
}

const args = process.argv.slice(2);
if (args[0] === '--verify') {
  if (args.length < 3) {
    console.error('usage: node tools/pq-sign.mjs --verify <public.pem> <file>...');
    process.exit(2);
  }
  try {
    verifyAll(args[1], args.slice(2));
  } catch (e) {
    console.error(`refused: ${e.message}`);
    process.exit(1);
  }
  process.exit(0);
}
const files = args;
if (!files.length) {
  console.error('usage: node tools/pq-sign.mjs <file>...');
  process.exit(2);
}
try {
  const key = openKey();
  for (const f of files) {
    const sig = sign(null, Buffer.from(signedText(basename(f), readFileSync(f))), key);
    writeFileSync(`${f}.mldsa`, `${sig.toString('base64url')}\n`);
    console.log(`signed ${basename(f)}`);
  }
} catch (e) {
  console.error(`refused: ${e.message}`);
  process.exit(1);
}
