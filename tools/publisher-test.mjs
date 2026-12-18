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
console.log('Publisher workflow ordering checked');
