// help-shape.mjs - HELP IS NOT A WALL OF TEXT. Opens ui/help.html in Chromium (its own scripts run, so the folds and
// buttons are as a person sees them) and counts, for each section: the parts (the section's top, then each h3 part) of
// more than 80 words with no In short summary and no short first sentence to stand as its gist, whether a section of
// more than 300 words has no picture (an img, an svg or a diagram), and the sentences Samantha has no recorded clip for
// (Read it to me skips those). The counts may only go down: tools/help-shape-baseline.json holds what is still owed,
// and a count above it fails.
//
//   node tools/help-shape.mjs                   (check; npm test runs this)
//   node tools/help-shape.mjs --write-baseline  (after fixing: write the lower counts)
//
// Flow: load the page -> count per section -> compare with the baseline -> print each section over it -> exit 1.
// Works with: ui/help.html, ui/helpshow.js (the folds and Read it to me, the same 80 words), ui/voice/lines.js,
// tools/manual-pack.mjs (writes the manual's sections), tools/samantha-voice.mjs (records the clips).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// The repository, the page, the baseline file, and the two limits.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HELP = path.join(ROOT, 'ui', 'help.html');
const BASE = path.join(ROOT, 'tools', 'help-shape-baseline.json');
const SUMMARY_WORDS = 80;
const PICTURE_WORDS = 300;

const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright');
const browser = await chromium.launch();
let found;
try {
  const page = await browser.newPage();
  await page.goto('file://' + HELP);
  await page.waitForFunction(() => document.querySelector('.readme'));
  found = await page.evaluate(
    ([SUMMARY, PICTURE]) => {
      const V = (window.SAMANTHA_VOICE && window.SAMANTHA_VOICE.lines) || {};
      const keys = Object.keys(V);
      const has = (t) => !!V[t] || keys.some((k) => k.startsWith(t));
      const words = (n) => {
        const c = n.cloneNode(true);
        c.querySelectorAll('pre, .showme-row, summary').forEach((x) => x.remove());
        return (c.textContent.match(/\S+/g) || []).length;
      };
      const out = {};
      document.querySelectorAll('.doc section[id]').forEach((s) => {
        const parts = [[]];
        const flat = [];
        s.querySelectorAll(':scope > *, :scope > details.more > *').forEach((n) => {
          if (n.tagName === 'DETAILS' || n.tagName === 'SUMMARY' || n.tagName === 'H2') return;
          if (n.classList.contains('showme-row')) return;
          flat.push(n);
        });
        flat.forEach((n) => {
          if (n.tagName === 'H3') parts.push([]);
          parts[parts.length - 1].push(n);
        });
        const summary = parts.filter((p) => {
          const w = p.reduce((a, n) => a + words(n), 0);
          return w > SUMMARY && !p.some((n) => n.classList.contains('in-short') || n.classList.contains('gist'));
        }).length;
        const total = words(s);
        const picture = total > PICTURE && !s.querySelector('img, svg, .diagram, figure') ? 1 : 0;
        let clips = 0;
        s.querySelectorAll('p, dd, dt, li, blockquote').forEach((n) => {
          if (n.closest('.showme-row')) return;
          const c = n.cloneNode(true);
          c.querySelectorAll('pre').forEach((x) => x.remove());
          (c.textContent.match(/[^.!?]+[.!?]*\s*/g) || []).forEach((x) => {
            const t = x.replace(/\s+/g, ' ').trim();
            if (t && /[A-Za-z]/.test(t) && !has(t)) clips++;
          });
        });
        out[s.id] = { summary, picture, clips };
      });
      return out;
    },
    [SUMMARY_WORDS, PICTURE_WORDS],
  );
} finally {
  await browser.close();
}

const ids = Object.keys(found).sort();
const sum = (k) => ids.reduce((n, id) => n + found[id][k], 0);
if (process.argv.includes('--write-baseline')) {
  const owed = {};
  ids.forEach((id) => {
    const f = found[id];
    if (f.summary || f.picture || f.clips) owed[id] = f;
  });
  fs.writeFileSync(BASE, JSON.stringify(owed, null, 2) + '\n');
  console.log('help-shape: baseline written, ' + Object.keys(owed).length + ' sections still owe something');
  process.exit(0);
}
const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : {};
const bad = [];
ids.forEach((id) => {
  const b = base[id] || { summary: 0, picture: 0, clips: 0 };
  for (const k of ['summary', 'picture', 'clips'])
    if (found[id][k] > b[k]) bad.push(id + ': ' + k + ' ' + found[id][k] + ' (owed at most ' + b[k] + ')');
});
const msg =
  'parts without a summary ' +
  sum('summary') +
  ', long sections without a picture ' +
  sum('picture') +
  ', sentences without a clip ' +
  sum('clips');
if (bad.length) {
  bad.forEach((x) => console.error('help-shape: ' + x));
  console.error(
    'help-shape: ' +
      msg +
      '. Add an In short summary, a picture or re-record the voice (tools/samantha-voice.mjs); the counts only go down.',
  );
  process.exit(1);
}
console.log('help-shape: ' + msg + ', none above the baseline');
