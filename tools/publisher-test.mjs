// Guard the order of publisher signatures, package creation and updater signatures.
// Flow: reject missing protections before a release can touch production credentials.
// Works with: build.yml, mac-verify.yml and the Windows publisher verifier.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Require a complete release sequence in order.
function ordered(text, steps) {
  let offset = 0;
  for (const step of steps) {
    const i = text.indexOf(step, offset);
    assert.ok(i >= 0, 'Missing or out of order: ' + step);
    offset = i + step.length;
  }
}
const win = readFileSync('.github/workflows/build.yml', 'utf8');
ordered(win, [
  'tauri build --no-bundle',
  'tools/prepare-nsis.mjs',
  'tools/test-windows-install.ps1',
  'publisher:',
  "github.ref == 'refs/heads/main'",
  'environment: windows-publisher',
  'id-token: write',
  'Azure/login@',
  'Azure/artifact-signing-action@',
  'verify-publisher.ps1',
  'tauri bundle',
  'Azure/artifact-signing-action@',
  'verify-publisher.ps1',
  'tauri signer sign',
  'needs: publisher',
  'tools/pq-sign.mjs "$asset"',
  'gh release create "$tag"',
]);
assert.equal(win.match(/timestamp-rfc3161: http:\/\/timestamp.acs.microsoft.com/g)?.length, 2);
assert.equal(win.match(/timestamp-digest: SHA256/g)?.length, 2);
assert.doesNotMatch(win, /continue-on-error|Run anyway/);
assert.equal(win.match(/tauri bundle --no-binary-patching --bundles nsis/g)?.length, 2);
// The one named release may lack Authenticode, never its updater or release signatures.
assert.match(win, /pending_209:\s+description:[^\n]+\s+type: boolean\s+default: false/);
const { pendingPublisher } = await import('./pending-publisher.mjs');
const allowed = {
  version: '2.0.9',
  named: '2.0.9',
  release: 'true',
  test: 'false',
  ref: 'refs/heads/main',
  configured: false,
};
assert.ok(pendingPublisher(allowed));
for (const mismatch of [
  { version: '2.0.1' },
  { named: '2.0.1' },
  { version: '2.0.1', named: '2.0.1' },
  { version: '2.0.2', named: '2.0.2' },
  { version: '2.0.2' },
  { named: '2.0.2' },
  { version: '2.0.3', named: '2.0.3' },
  { version: '2.0.3' },
  { named: '2.0.3' },
  { version: '2.0.4', named: '2.0.4' },
  { version: '2.0.4' },
  { named: '2.0.4' },
  { version: '2.0.5', named: '2.0.5' },
  { version: '2.0.5' },
  { named: '2.0.5' },
  { version: '2.0.6', named: '2.0.6' },
  { version: '2.0.7', named: '2.0.7' },
  { version: '2.0.8', named: '2.0.8' },
  { version: '2.0.10', named: '2.0.10' },
  { version: '2.0.10' },
  { named: '' },
  { named: '2.0.10' },
  { release: 'false' },
  { test: 'true' },
  { ref: 'refs/heads/dev' },
  { configured: true },
]) {
  assert.equal(pendingPublisher({ ...allowed, ...mismatch }), false);
}
ordered(win, [
  'environment: windows-publisher',
  'tools/pending-publisher.mjs',
  'Azure/login@',
  'verify-publisher.ps1 -Stage final',
  'tools/test-windows-install.ps1',
  'tauri signer sign',
  'tools/pq-sign.mjs "$pack"',
  'gh release create "$tag"',
]);
assert.equal(win.match(/if: \$\{\{ !inputs.pending_209 \}\}/g)?.length, 6);
assert.match(win, /Windows publisher signing is pending/);
const mac = readFileSync('.github/workflows/mac-verify.yml', 'utf8');
ordered(mac, [
  'cargo test',
  'tauri build',
  'hdiutil verify',
  'needs: native',
  "github.ref == 'refs/heads/main'",
  'environment: mac-release',
  'sign-mac.sh',
  'actions/upload-artifact@',
]);
const script = readFileSync('tools/sign-mac.sh', 'utf8');
ordered(script, [
  'set -euo pipefail',
  'pkcs12 -in "$private/sign.p12" -noout',
  'security import',
  'PBE-SHA1-3DES',
  'security import "$private/import.p12"',
  'unset APPLE_CERTIFICATE_PASSWORD',
  'codesign',
  'hdiutil create',
  'notarytool submit',
  'stapler staple',
  'stapler validate',
  'spctl',
  'shasum',
]);
assert.doesNotMatch(script, /-nomacver|set -x|-nodes.*>[^&]/);
// Apple lipo consumes all arguments after -verify_arch as architecture names.
for (const source of [mac, script]) {
  assert.doesNotMatch(source, /lipo -verify_arch/);
  assert.match(source, /lipo "[^"]+" -verify_arch "/);
}
// Clean installs run in separate jobs without access to the signing environment.
ordered(mac, ['install:', 'needs: sign', 'verified-mac-downloads', 'tools/test-mac-install.sh']);
const install = readFileSync('tools/test-mac-install.sh', 'utf8');
ordered(install, [
  'shasum',
  'stapler validate',
  'hdiutil attach',
  'ditto',
  'hdiutil detach',
  'codesign --verify',
  'spctl --assess',
  'swift ',
]);
assert.doesNotMatch(install, /spctl --master-disable|xattr -[cd]|sudo/);
const { prepare } = await import('./prepare-nsis.mjs');
const input = Buffer.from('before__TAURI_BUNDLE_TYPE_VAR_UNKafter');
assert.equal(prepare(input).toString(), 'before__TAURI_BUNDLE_TYPE_VAR_NSSafter');
assert.throws(() => prepare(Buffer.from('missing')));
assert.throws(() => prepare(Buffer.concat([input, input])));
assert.throws(() => prepare(prepare(input)));
assert.match(win, /tools\/check-tower-status.mjs/);
assert.match(mac, /tools\/check-tower-status.mjs/);
const { approved } = await import('./check-tower-status.mjs');
const evidence = {
  sha: 'test',
  statuses: [
    {
      context: 'DreamSuite/Tower',
      state: 'success',
      creator: { login: 'owner' },
      created_at: new Date().toISOString(),
    },
  ],
};
assert.ok(approved(evidence, 'test', 'owner'));
assert.ok(!approved(evidence, 'test', 'other'));
assert.ok(!approved(evidence, 'different', 'owner'));
assert.ok(!approved(evidence, 'test', 'owner', Date.now() + 73 * 3600000));
assert.ok(!approved({ sha: 'test', statuses: [] }, 'test', 'owner'));
// GitHub's combined status omits the creator. Verify the matching detailed record.
const { verifiedStatus } = await import('./check-tower-status.mjs');
const full = { ...evidence.statuses[0], id: 17 };
const combined = { sha: 'test', statuses: [{ ...full, creator: undefined }] };
assert.ok(verifiedStatus(combined, [full], 'test', 'owner'));
assert.ok(!verifiedStatus(combined, [{ ...full, id: 18 }, full], 'test', 'owner'));
assert.ok(!verifiedStatus(combined, [{ ...full, creator: undefined }], 'test', 'owner'));
assert.ok(!verifiedStatus(combined, [{ ...full, state: 'pending' }], 'test', 'owner'));
assert.ok(!verifiedStatus(combined, [full], 'other', 'owner'));
assert.ok(!verifiedStatus(combined, [], 'test', 'owner'));
evidence.statuses[0].state = 'failure';
assert.ok(!approved(evidence, 'test', 'owner'));
console.log('Publisher workflow ordering checked');
