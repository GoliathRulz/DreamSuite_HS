// Verify a clean project and a repeat installation with the packaged runtime when staged.
// Flow: create an isolated repository, install twice, compare every shipped file and release the fixture.
// Works with: kit/install.mjs, kit/KIT-SOURCE.json and tools/fetch-node.mjs.
import { annotate, kitNotes } from './kit-documentation.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Use the release sidecar on Windows x64 once the packaging job has staged it.
const bundled = path.resolve('src-tauri/binaries/node-x86_64-pc-windows-msvc.exe');
// Earlier CI stages run before downloading the sidecar.
const runtime =
  process.platform === 'win32' && process.arch === 'x64' && fs.existsSync(bundled) ? bundled : process.execPath;
// The manifest records the bytes of the synchronized tools.
const manifest = JSON.parse(fs.readFileSync('kit/KIT-SOURCE.json', 'utf8'));
// Check every documented file against its reviewed digest even when the bundle manifest is regenerated.
const notes = kitNotes();
assert.equal(manifest.documentation.count, notes.size);
for (const [file, entry] of notes) {
  assert.equal(manifest.files[file], entry.output, file);
  assert.equal(file.toLowerCase().startsWith('amazing3d/'), false);
}
// Exercise fail-closed handling for stale notes, executable replacements and unexpected output.
const probe = Buffer.from('const enabled = true;\n');
const digest = createHash('sha256').update(probe).digest('hex');
const sample = { source: digest, output: digest, before: {}, replace: {} };
assert.throws(() => annotate('probe.js', Buffer.alloc(0), sample), /upstream source/);
assert.throws(() => annotate('probe.js', probe, { ...sample, replace: { 1: '// Removed' } }), /executable text/);
assert.throws(() => annotate('probe.js', probe, { ...sample, before: { 1: 'run()' } }), /only source comments/);
assert.throws(() => annotate('probe.js', probe, { ...sample, before: { 1: '// Changed' } }), /documented bytes/);
// Keep all fixture data in one unique directory.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds fresh install '));
try {
  execFileSync('git', ['init', '-q', dir]);
  fs.writeFileSync(path.join(dir, 'client.txt'), 'preserve');
  for (let i = 0; i < 2; i++) {
    execFileSync(runtime, ['kit/install.mjs', '--target', dir], { timeout: 120000 });
    for (const [file, sha] of Object.entries(manifest.files)) {
      // Only kit 2.54.0 kept distribution notices solely at the root of the bundled kit.
      const bundleOnly =
        manifest.version === '2.54.0' && ['AMAZING3D-LICENSE.txt', 'AMAZING3D-NOTICE.txt'].includes(file);
      const data = fs.readFileSync(bundleOnly ? path.join('kit', file) : path.join(dir, 'harness', file));
      assert.equal(createHash('sha256').update(data).digest('hex'), sha, file);
    }
    assert.equal(fs.readFileSync(path.join(dir, 'client.txt'), 'utf8'), 'preserve');
  }
  console.log(
    'Fresh and repeat install passed',
    path.basename(runtime),
    manifest.version,
    manifest.amazing3d.version,
    Object.keys(manifest.files).length,
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
