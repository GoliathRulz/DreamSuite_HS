// Purpose: keep the Admin image build in sync with embedded rule documents.
// Flow: check that each embedded document reaches the Rust stage before compilation.
// Works with: web/Dockerfile and src-tauri/src/rules.rs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Limit inspection to the build stage. Runtime copies arrive too late.
test('Admin Docker build supplies the embedded core rules before cargo runs', () => {
  const docker = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');
  const rules = readFileSync(new URL('../../src-tauri/src/rules.rs', import.meta.url), 'utf8');
  const stage = docker.split(/ AS core\r?\n/)[1].split(/^FROM /m)[0];
  assert.match(stage, /^RUN cargo build /m);
  const copies = stage.split(/^RUN cargo build /m)[0].split(/\r?\n/);
  const docs = new Set([...rules.matchAll(/include_str!\("\.\.\/\.\.\/(docs\/[^"]+)"\)/g)].map((m) => m[1]));
  assert.ok(docs.has('docs/RELEASE-CORE.md'));
  for (const file of docs) {
    assert.ok(copies.includes('COPY ' + file + ' ' + file), 'Missing build input ' + file);
  }
});
