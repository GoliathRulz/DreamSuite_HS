// tools/licenses-pack.mjs - writes the open source licenses file that ships with DreamSuite: every third-party part the
// Windows app and the web Admin are built from, with its version, its license and the full license text it came with.
//
//   node tools/licenses-pack.mjs            checks the files are current (npm test); exit 1 when they are not
//   node tools/licenses-pack.mjs --write    writes ui/licenses.js (the app's About box) and web/public/licenses.txt
//
// Sources: Cargo's own metadata for the Rust libraries (Windows target for the app, Linux for the Admin's native part),
//   web/package-lock.json for the Admin's npm packages, the bundled parts NOTICE names, and licenses/ for the parts the
//   build downloads (Node.js, rustup). Identical license texts are printed once and referred to by number.
// Flow: gather each part and its license files -> number the distinct texts -> one plain text file -> compare or write.
// Works with: NOTICE, ui/app-start.js (the About box's Open source licenses), web/server/lib/routes.mjs (serves it).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The repository folder, and the two files this writes.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_TXT = path.join(ROOT, 'web', 'public', 'licenses.txt');
const OUT_JS = path.join(ROOT, 'ui', 'licenses.js');
// The pinned Node.js and rustup versions, read from the tools that download them (importing those would run them).
const pin = (file, name) =>
  fs.readFileSync(path.join(ROOT, 'tools', file), 'utf8').match(new RegExp('export const ' + name + " = '([^']+)'"))[1];
const NODE_VERSION = pin('fetch-node.mjs', 'NODE_VERSION');
const RUSTUP_VERSION = pin('fetch-rustup.mjs', 'RUSTUP_VERSION');
// Upstream license texts kept in licenses/upstream/ for packages that ship none in their package; a package of the same
// project uses its sibling's.
const UPSTREAM_SAME = {
  'webview2-com-macros': 'webview2-com',
  'webview2-com-sys': 'webview2-com',
  'wincode-derive': 'wincode',
  'napi-derive': 'napi',
  'napi-derive-backend': 'napi',
  'napi-sys': 'napi',
};
// The file names a package's license texts go by (LICENSE, LICENSE-MIT, COPYING, NOTICE, UNICODE...).
const LICENSE_NAME = /^(licen[cs]e|copying|notice|copyright|unlicense|unicode)([-._].*)?$/i;

// The bundled parts NOTICE lists, each with the license files kept beside it in this repository.
const BUNDLED = [
  ['DreamSuite Harness Studio', 'Apache-2.0', ['LICENSE', 'NOTICE']],
  ['three.js r187 (ui/vendor/three)', 'MIT', ['ui/vendor/three/LICENSE']],
  ['Character rig kit: talking people (ui/vendor/talk)', 'MIT', ['ui/vendor/talk/LICENSE']],
  ['Orbitron font', 'OFL-1.1', ['ui/fonts/OFL.txt']],
  ['Avalon', 'Apache-2.0', ['ui/avalon/LICENSE-avalon.txt']],
  ['Amazing3D', 'Apache-2.0', ['kit/AMAZING3D-LICENSE.txt', 'kit/AMAZING3D-NOTICE.txt']],
  ['Amazing3D engine: three.js', 'MIT', ['kit/amazing3d/engine/LICENSE-three.txt']],
  ['Amazing3D engine: three.quarks', 'MIT', ['kit/amazing3d/engine/LICENSE-three.quarks.txt']],
  ['Amazing3D engine: quarks.core', 'MIT', ['kit/amazing3d/engine/LICENSE-quarks.core.txt']],
  ['Amazing3D engine: howler.js', 'MIT', ['kit/amazing3d/engine/LICENSE-howler.txt']],
  ['Amazing3D engine: ZzFX', 'MIT', ['kit/amazing3d/engine/LICENSE-zzfx.txt']],
  [
    'Amazing3D ground surfaces (Poly Haven) and the adapted landscape code (THREE.Terrain, three.js Water, simplex noise)',
    'CC0-1.0 AND MIT AND public domain',
    ['kit/amazing3d/ground/CREDITS.md'],
  ],
  ['Harness Kit play tester notice (Aura Autopilot, ideas only)', 'Apache-2.0', ['kit/playtest/NOTICE.md']],
  [
    `Node.js ${NODE_VERSION} (bundled runtime)`,
    'MIT and the licenses in its file',
    [`licenses/node-${NODE_VERSION}-LICENSE`],
  ],
  [
    `rustup ${RUSTUP_VERSION} (bundled installer)`,
    'MIT OR Apache-2.0',
    [`licenses/rustup-${RUSTUP_VERSION}-LICENSE-MIT`, `licenses/rustup-${RUSTUP_VERSION}-LICENSE-APACHE`],
  ],
];

// The Rust packages one build links, from Cargo's metadata: the normal dependencies reachable from `root` on `target`.
function rustParts(manifest, root, target) {
  const r = spawnSync(
    'cargo',
    ['metadata', '--format-version', '1', '--locked', '--filter-platform', target, '--manifest-path', manifest],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 << 20 },
  );
  if (r.status !== 0) throw new Error('cargo metadata failed: ' + (r.stderr || '').slice(-400));
  const m = JSON.parse(r.stdout);
  const pkgs = new Map(m.packages.map((p) => [p.id, p]));
  const nodes = new Map(m.resolve.nodes.map((n) => [n.id, n]));
  const start = m.packages.find((p) => p.name === root);
  if (!start) throw new Error('no package ' + root + ' in ' + manifest);
  const seen = new Set();
  const todo = [start.id];
  while (todo.length) {
    const id = todo.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) todo.push(d.pkg);
  }
  const local = new Set(m.workspace_members);
  return [...seen]
    .filter((id) => !local.has(id) && pkgs.get(id).source)
    .map((id) => {
      const p = pkgs.get(id);
      const dir = path.dirname(p.manifest_path);
      const files = fs.readdirSync(dir).filter((f) => LICENSE_NAME.test(f) && fs.statSync(path.join(dir, f)).isFile());
      if (p.license_file && !files.includes(p.license_file)) files.push(p.license_file);
      return {
        name: p.name + ' ' + p.version,
        license: p.license || 'see its license file',
        from: p.repository || 'https://crates.io/crates/' + p.name,
        files: files.sort().map((f) => path.join(dir, f)),
      };
    });
}

// The npm packages the web Admin runs with (not its test tools), from its lock file and node_modules.
function npmParts() {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'package-lock.json'), 'utf8'));
  return Object.entries(lock.packages)
    .filter(([k, v]) => k && !v.dev)
    .map(([k, v]) => {
      const dir = path.join(ROOT, 'web', k);
      const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => LICENSE_NAME.test(f)) : [];
      const name = k.replace(/^.*node_modules\//, '');
      return {
        name: name + ' ' + v.version,
        license: v.license || 'see its license file',
        from: 'https://www.npmjs.com/package/' + name,
        files: files.sort().map((f) => path.join(dir, f)),
      };
    });
}

// The bundled parts, with their license files from this repository.
function bundledParts() {
  return BUNDLED.map(([name, license, files]) => ({
    name,
    license,
    from: 'this repository',
    files: files.map((f) => path.join(ROOT, f)),
  }));
}

// The whole file as text: a table of parts per section, then each distinct license text once.
function render(sections) {
  const texts = new Map();
  const missing = [];
  const out = [
    'DreamSuite Harness Studio: open source licenses',
    '',
    'DreamSuite is free and open source under the Apache License 2.0. It is built with the open source parts below.',
    'Each part keeps its own license. Its full license text, as the part ships it, is printed once at the end of this',
    'file and named by number. Written by tools/licenses-pack.mjs; never edit by hand.',
  ];
  for (const [title, parts] of sections) {
    out.push('', '='.repeat(100), title + ' (' + parts.length + ')', '='.repeat(100));
    for (const p of [...parts].sort((a, b) => a.name.localeCompare(b.name))) {
      const ids = [];
      for (const f of p.files) {
        if (!fs.existsSync(f)) throw new Error('license file missing: ' + path.relative(ROOT, f));
        const t = fs
          .readFileSync(f, 'utf8')
          .replace(/\r\n/g, '\n')
          .replace(/[ \t]+$/gm, '')
          .trim();
        const h = crypto.createHash('sha256').update(t).digest('hex');
        if (!texts.has(h)) texts.set(h, { n: texts.size + 1, t });
        ids.push('[' + texts.get(h).n + ']');
      }
      if (!ids.length) {
        const base = p.name.split(' ')[0];
        const up = path.join(ROOT, 'licenses', 'upstream', (UPSTREAM_SAME[base] || base) + '-LICENSE');
        if (fs.existsSync(up)) {
          const t = fs
            .readFileSync(up, 'utf8')
            .replace(/\r\n/g, '\n')
            .replace(/[ \t]+$/gm, '')
            .trim();
          const h = crypto.createHash('sha256').update(t).digest('hex');
          if (!texts.has(h)) texts.set(h, { n: texts.size + 1, t });
          ids.push('[' + texts.get(h).n + '] (from its source repository)');
        } else missing.push(p.name);
      }
      out.push(p.name + '  |  ' + p.license + '  |  ' + p.from + '  |  texts ' + ids.join(' '));
    }
  }
  out.push('', '='.repeat(100), 'License texts', '='.repeat(100));
  for (const { n, t } of texts.values()) out.push('', '-'.repeat(40) + ' [' + n + '] ' + '-'.repeat(40), '', t);
  return { text: out.join('\n') + '\n', missing, texts: texts.size };
}

// Builds the file, then writes it or checks the copies in the repository match.
function main() {
  const write = process.argv.includes('--write');
  const app = rustParts('src-tauri/Cargo.toml', 'dreamsuite-hs', 'x86_64-pc-windows-msvc');
  const admin = rustParts('src-tauri/Cargo.toml', 'dreamsuite-napi', 'x86_64-unknown-linux-gnu');
  const appNames = new Set(app.map((p) => p.name));
  const { text, missing, texts } = render([
    ['Bundled parts', bundledParts()],
    ['Rust libraries in the Windows app', app],
    ['Rust libraries in the web Admin (not already listed above)', admin.filter((p) => !appNames.has(p.name))],
    ['npm packages in the web Admin', npmParts()],
  ]);
  const js =
    '// Written by tools/licenses-pack.mjs: never edit by hand. The open source licenses file, for the About box.\n' +
    'window.DS_LICENSES = ' +
    JSON.stringify(text) +
    ';\n';
  if (missing.length) {
    console.log('no license text for: ' + missing.join(', ') + '; add it to licenses/upstream/<name>-LICENSE');
    process.exit(1);
  }
  const say = `licenses: ${app.length} app libraries, ${admin.length} Admin libraries, ${texts} distinct texts`;
  if (write) {
    fs.writeFileSync(OUT_TXT, text);
    fs.writeFileSync(OUT_JS, js);
    console.log(say + ', written');
    return;
  }
  const stale = [OUT_TXT, OUT_JS].filter((f, i) => !fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== [text, js][i]);
  if (stale.length) {
    console.log(
      stale.map((f) => path.relative(ROOT, f)).join(', ') + ' out of date: run node tools/licenses-pack.mjs --write',
    );
    process.exit(1);
  }
  console.log(say + ', current');
}

main();
