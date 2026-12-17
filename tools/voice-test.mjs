// Check each sentence against its audio and detect scrambled recordings even before an index is built.
// Flow: load the voice map, measure Opus granules, check sentence duration correlation and per-line digests.
// Works with: samantha-voice.mjs and the generated ui/voice folder.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

const box = { window: {} };
vm.runInNewContext(fs.readFileSync('ui/voice/lines.js', 'utf8'), box);
const { lines, hashes } = box.window.SAMANTHA_VOICE;
let x = 0,
  y = 0,
  xx = 0,
  yy = 0,
  xy = 0,
  n = 0;
const mismatches = [];
for (const [text, name] of Object.entries(lines)) {
  const data = fs.readFileSync('ui/voice/' + name);
  const end = data.lastIndexOf('OggS');
  assert.ok(end >= 0 && data[end + 5] & 4, name);
  const seconds = Number(data.readBigUInt64LE(end + 6)) / 48000;
  assert.ok(seconds > 0, name);
  if (hashes?.[text] !== crypto.createHash('sha256').update(data).digest('hex')) mismatches.push(name);
  if (name.startsWith('cat-')) continue;
  const size = text.length;
  n++;
  x += size;
  y += seconds;
  xx += size * size;
  yy += seconds * seconds;
  xy += size * seconds;
}
const fit = (n * xy - x * y) / Math.sqrt((n * xx - x * x) * (n * yy - y * y));
console.log(n, 'spoken lines, duration correlation', fit);
assert.ok(fit > 0.95, 'Recorded speech lengths no longer match the script');
assert.equal(mismatches.length, 0, 'Clip digest mismatch: ' + mismatches.slice(0, 5).join(', '));
