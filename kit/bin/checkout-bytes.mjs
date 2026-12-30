// Flow: Compare checkout contents with repository bytes and flag unintended conversion.
// Works with: the harness runner and its project configuration.
// harness/bin/checkout-bytes.mjs - reject checkout line-ending conversion before byte-sensitive validation.
// CI-357 / P-4: a clean Git status can still hide CRLF bytes differing from committed LF inputs.
// inspectCheckout reads tracked Git metadata; repair restores only byte-equivalent, unchanged index content.
// Never changes Git configuration, staged content, symlinks or real edits. No network or shell interpolation.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Inspect LF-index files converted to CRLF. Optional repair refuses any source change beyond CRLF conversion. */
export function inspectCheckout(root, { repair = false } = {}) {
  // Git's EOL scan reads content. Exclude binary media/archives so a preflight never rereads the game's GB of art.
  // Text formats (including glTF, SVG, OBJ, manifests and extensionless files) remain in the scan.
  const binary = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'ico', 'avif', 'exr', 'hdr', 'psd', 'blend', 'glb', 'bin',
    'wav', 'mp3', 'ogg', 'flac', 'm4a', 'mp4', 'webm', 'mov', 'woff', 'woff2', 'ttf', 'otf',
    'zip', 'gz', 'tgz', '7z', 'pdf', 'exe', 'dll', 'wasm', 'pdb', 'sqlite', 'db'];
  const output = execFileSync('git', ['ls-files', '--stage', '--eol', '-z', '--', '.',
    ...binary.map(extension => ':(exclude,icase)*.' + extension)],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const problems = [];
  const repaired = [];
  for (const record of output.split('\0')) {
    if (!record) continue;
    const firstTab = record.indexOf('\t');
    const secondTab = record.indexOf('\t', firstTab + 1);
    const [mode, oid, stage] = record.slice(0, firstTab).split(' ');
    const eol = record.slice(firstTab + 1, secondTab).trim().split(/\s+/);
    const name = record.slice(secondTab + 1);
    if (stage !== '0' || !['100644', '100755'].includes(mode) || eol[0] !== 'i/lf' || !['w/crlf', 'w/mixed'].includes(eol[1])) continue;
    const file = path.resolve(root, name);
    const relative = path.relative(fs.realpathSync(root), fs.realpathSync(file));
    if (relative.startsWith('..') || path.isAbsolute(relative) || fs.lstatSync(file).isSymbolicLink()) throw new Error('Unsafe tracked path: ' + name);
    // Bound memory even if a generated text file is accidentally enormous.
    if (fs.statSync(file).size > 64 * 1024 * 1024) { problems.push({ file: name, reason: 'over 64 MiB; review manually' }); continue; }
    const bytes = fs.readFileSync(file);
    const normalized = Buffer.from(bytes.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
    const actual = crypto.createHash(oid.length === 64 ? 'sha256' : 'sha1')
      .update('blob ' + normalized.length + '\0').update(normalized).digest('hex');
    if (actual !== oid) { problems.push({ file: name, reason: 'contains real edits; preserve them and save with LF' }); continue; }
    if (!repair) { problems.push({ file: name, reason: 'checkout converted committed LF bytes; run checkout-bytes.mjs --repair' }); continue; }
    // Re-read immediately before mutation, so a changed editor buffer is never knowingly overwritten.
    if (!fs.readFileSync(file).equals(bytes)) throw new Error('File changed during inspection: ' + name);
    fs.writeFileSync(file, normalized);
    repaired.push(name);
  }
  return { ok: problems.length === 0, repaired, problems };
}

/** Stop before expensive checks, with an actionable diagnosis. Does not repair files or hide Git failures. */
export function requireCheckoutBytes(root) {
  const result = inspectCheckout(root);
  if (!result.ok) throw new Error('Checkout bytes differ from committed line endings: ' +
    result.problems.slice(0, 8).map(p => p.file + ': ' + p.reason).join('; ') +
    (result.problems.length > 8 ? '; ' + (result.problems.length - 8) + ' more' : ''));
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--repair')) throw new Error('usage: checkout-bytes.mjs [--repair]');
  const result = inspectCheckout(process.cwd(), { repair: args.includes('--repair') });
  console.log(JSON.stringify(result));
  process.exitCode = result.ok ? 0 : 1;
}
