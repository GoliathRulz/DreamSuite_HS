// link-vector.test.mjs - the desktop app and the web Admin sign and check the same text: the signature in
// link-vector.sig, made from a fixed seed, must check out with the web's own check (lib/link.mjs) here, and
// src-tauri/src/link.rs makes the very same signature in its test the_signature_matches_the_web_check.
// Flow: node --test test/ -> signedText + Node's Ed25519 verify on the fixed vector.
// Works with: web/server/lib/link.mjs, src-tauri/src/link.rs, web/test/link-vector.sig.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { signedText, pairText } from '../server/lib/link.mjs';

// This test's folder.
const HERE = path.dirname(fileURLToPath(import.meta.url));

test('the desktop signature for the fixed vector checks out on the web', () => {
  const seed = Buffer.alloc(32, 7);
  const priv = crypto.createPrivateKey({
    key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]),
    format: 'der',
    type: 'pkcs8',
  });
  const pub = crypto.createPublicKey(priv);
  assert.equal(pub.export({ format: 'jwk' }).x, '6kpsY-KcUgq-9VB7Ey7F-ZVHdq6-vnuSQh7qaRRG0iw');
  const text = signedText(
    'POST',
    '/api/link/sync',
    '0123456789abcdef01234567',
    42,
    1800000000,
    crypto.createHash('sha256').update('{}').digest('hex'),
  );
  const sig = Buffer.from(fs.readFileSync(path.join(HERE, 'link-vector.sig'), 'utf8').trim(), 'base64url');
  assert.ok(crypto.verify(null, Buffer.from(text), pub, sig));
  assert.ok(!crypto.verify(null, Buffer.from(text.replace('42', '43')), pub, sig), 'another number does not check out');
  assert.equal(
    pairText('abcd-ef23', 'Tower', 'https://a.example'),
    'dreamsuite-pair/1\nABCDEF23\nTower\nhttps://a.example',
  );
});
