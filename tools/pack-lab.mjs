// Pack reviewed client files for an isolated Test Lab host, never the project tree.
// Flow: read the operator's explicit allowlist and write one private JSON bundle.
// Works with: web/server/lib/lab.mjs and docs/TEST-LAB.md.
import { readFileSync, writeFileSync, realpathSync, statSync } from 'node:fs';
import { relative, resolve, isAbsolute } from 'node:path';
import { createLab } from '../web/server/lib/lab.mjs';

// Require a new output file and explicit test plans.
const [manifest, out] = process.argv.slice(2);
if (!manifest || !out) throw Error('Use node tools/pack-lab.mjs plan.json new-pack.json');
const { admin, plans } = JSON.parse(readFileSync(manifest, 'utf8'));
let remaining = 23 * 1024 * 1024;
// Reject links escaping a reviewed static output directory and limit memory before reading files.
const packed = plans.map(({ root, origin, testers, story, paths }) => {
  const base = realpathSync(root);
  const files = Object.create(null);
  for (const name of paths) {
    const path = realpathSync(resolve(base, name)),
      local = relative(base, path);
    if (isAbsolute(local) || local.startsWith('..') || local.replaceAll('\\', '/') !== name || !statSync(path).isFile())
      throw Error('Unsafe asset path');
    remaining -= statSync(path).size;
    if (remaining < 0) throw Error('Use a smaller preview');
    files['/' + name] = readFileSync(path, 'base64');
  }
  return { origin, story, testers, files };
});
const lab = createLab(
  { origin: admin },
  packed.map((p) => ({
    ...p,
    assets: new Map(Object.entries(p.files).map(([k, v]) => [k, Buffer.from(v, 'base64')])),
  })),
);
const data = JSON.stringify(packed);
if (Buffer.byteLength(data) > 32 * 1024 * 1024) throw Error('Use a smaller preview');
writeFileSync(out, data, { flag: 'wx', mode: 0o600 });
for (const plan of lab.hosts.values()) console.log(plan.host, plan.build);
