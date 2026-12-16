// link-vector.test.mjs - the desktop app and the web Admin sign and check the same text: the signature in
// link-vector.sig, made from a fixed seed, must check out with the web's own check (lib/link.mjs) here, and
// src-tauri/src/link.rs makes the very same signature in its test the_signature_matches_the_web_check.
// Flow: node --test test/ -> signedText + Node's Ed25519 verify on the fixed vector.
// Works with: web/server/lib/link.mjs, src-tauri/src/link.rs, web/test/link-vector.sig and link-vector.pq.json
// (the ML-DSA-65 half, checked with the core add-on and, on Node.js 24 or later, with Node's own ML-DSA).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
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

// The add-on the server checks with (built by npm run build-core), when it is there.
const CORE = path.join(HERE, '..', 'server', 'native', 'dreamsuite.node');

test(
  'the post-quantum half: the desktop ML-DSA-65 vector checks out on the web',
  { skip: !fs.existsSync(CORE) },
  () => {
    const v = JSON.parse(fs.readFileSync(path.join(HERE, 'link-vector.pq.json'), 'utf8'));
    const core = createRequire(import.meta.url)(CORE);
    assert.ok(core.pqVerify(v.key, v.text, v.sig), 'the add-on (AWS-LC) checks the desktop signature');
    assert.ok(!core.pqVerify(v.key, v.text + 'x', v.sig), 'other text does not check out');
    assert.ok(!core.pqVerify(v.key, v.text, v.sig.slice(0, -4)), 'a cut signature does not check out');
    // Node.js 24 and later has ML-DSA of its own: a second, independent implementation must agree both ways.
    let k;
    try {
      k = crypto.createPublicKey({ key: { kty: 'AKP', alg: 'ML-DSA-65', pub: v.key }, format: 'jwk' });
    } catch {
      return;
    }
    assert.ok(crypto.verify(null, Buffer.from(v.text), k, Buffer.from(v.sig, 'base64url')), 'Node agrees');
    const mine = crypto.generateKeyPairSync('ml-dsa-65');
    const sig = crypto.sign(null, Buffer.from('from node'), mine.privateKey).toString('base64url');
    assert.ok(core.pqVerify(mine.publicKey.export({ format: 'jwk' }).pub, 'from node', sig), 'the add-on agrees');
  },
);
