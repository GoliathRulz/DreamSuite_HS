// Apply DreamSuite's reviewed source comments while packaging the shared harness.
// Flow: verify each upstream digest, apply line notes, then verify the documented bytes before replacing the kit.
// Works with: tools/sync-kit.mjs, tools/kit-notes/*.json and tools/first-install-test.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Identify the exact bytes on either side of a documentation change.
function digest(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

// Allow comment text only. The line numbers refer to the original source, including any shebang.
function checkLines(name, lines, entries, replacing) {
  const python = name.endsWith('.py');
  const marker = python ? /^\s*#/ : replacing ? /^\s*(?:\/\/|\/\*|\*)/ : /^\s*\/\//;
  for (const [position, text] of Object.entries(entries)) {
    const original = lines[Number(position) - 1];
    if (!/^[1-9]\d*$/.test(position) || original === undefined || original.startsWith('#!'))
      throw Error('Invalid documentation position in ' + name);
    if (
      typeof text !== 'string' ||
      /[\r\u2028\u2029]/.test(text) ||
      !text.split('\n').every((line) => marker.test(line))
    )
      throw Error('Expected only source comments in ' + name);
    if (
      replacing &&
      (!marker.test(original) || (!python && original.match(/\/\*|\*\//g)?.join() !== text.match(/\/\*|\*\//g)?.join()))
    )
      throw Error('Cannot replace executable text in ' + name);
  }
}

// Stop on source drift before the sync removes the previously verified directory.
export function annotate(name, bytes, notes) {
  if (digest(bytes) !== notes.source) throw Error('Review comments against the new upstream source for ' + name);
  const lines = bytes.toString('utf8').split('\n');
  checkLines(name, lines, notes.before, false);
  checkLines(name, lines, notes.replace, true);
  const output = lines.map((line, index) => {
    const before = notes.before[index + 1];
    return (before ? before + '\n' : '') + (notes.replace[index + 1] ?? line);
  });
  const result = Buffer.from(output.join('\n'));
  if (digest(result) !== notes.output) throw Error('Unexpected documented bytes for ' + name);
  return result;
}

// Read the local documentation catalog, keeping the separately pinned Amazing3D tree outside its scope.
export function kitNotes() {
  const directory = new URL('./kit-notes/', import.meta.url);
  const records = new Map();
  for (const file of fs
    .readdirSync(directory)
    .filter((item) => item.endsWith('.json'))
    .sort()) {
    const group = JSON.parse(fs.readFileSync(new URL(file, directory), 'utf8'));
    for (const [name, notes] of Object.entries(group)) {
      if (!/^(?:[\w-]+\/)*[\w.-]+\.(?:mjs|cjs|js|py)$/.test(name) || /^amazing3d\//i.test(name) || records.has(name))
        throw Error('Invalid or duplicate kit documentation target ' + name);
      records.set(name, notes);
    }
  }
  if (!records.size) throw Error('Empty kit documentation catalog');
  return records;
}

// Only read paths already found by the link-free source walk.
export function documentedFiles(source, names) {
  const documents = new Map();
  for (const [name, notes] of kitNotes()) {
    if (!names.has(name)) throw Error('Missing kit documentation target ' + name);
    documents.set(name, annotate(name, fs.readFileSync(path.join(source, name)), notes));
  }
  return documents;
}
