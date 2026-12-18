// Prepare the NSIS marker before publisher signing, with one exact replacement.
// Flow: require the pinned Tauri placeholder, patch only its fixed-width value, then read back.
// Works with: build.yml, publisher-test.mjs and test-windows-install.ps1.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
// Use the same marker as the Tauri NSIS bundler, before any signatures exist.
export function prepare(bytes) {
  const token = Buffer.from('__TAURI_BUNDLE_TYPE_VAR_UNK');
  const offset = bytes.indexOf(token);
  if (offset < 0 || offset !== bytes.lastIndexOf(token)) throw Error('Expected one unpatched Tauri bundle type');
  const out = Buffer.from(bytes);
  out.write('__TAURI_BUNDLE_TYPE_VAR_NSS', offset, token.length, 'ascii');
  return out;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = 'src-tauri/target/release/dreamsuite-hs.exe';
  const bytes = prepare(readFileSync(file));
  writeFileSync(file, bytes);
  assert.ok(readFileSync(file).equals(bytes));
}
