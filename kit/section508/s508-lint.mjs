#!/usr/bin/env node
/**
 * s508-lint.mjs - the Section 508 pre-check: catches the cheap faults in changed HTML files before anything runs.
 * Produced by the Harness Kit.
 *
 *   node s508-lint.mjs --config section508.config.mjs file.html [file.html ...]
 *
 * It checks only the rules a person approved (section508.precheck in the config, from the gate's proposals in
 * s508-proposed.json): image-alt, input-image-alt, button-name, link-name, label and html-has-lang. It reads the
 * markup as text (no browser), so it sees what is written in the file, not what a script adds later: the gate is
 * still the check. Exits 1 on a finding, 0 when clean.
 * Flow: the approved rules -> each file's tags in order -> one line per finding -> exit code.
 * Works with: s508-loop.mjs (the proposals), s508-run.mjs (the gate), RULES.md.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

// An attribute's value from a tag's text, or null when it is not there.
const attr = (tag, name) => {
  const m = new RegExp('\\s' + name + '(?:\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+)))?(?=[\\s/>])', 'i').exec(tag);
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : null;
};
// True when a tag names itself for a screen reader (aria-label, aria-labelledby or title with words).
const named = (tag) => ['aria-label', 'aria-labelledby', 'title'].some((a) => (attr(tag, a) || '').trim());
// Text inside markup, tags taken out.
const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim();

// The findings for one file's markup under the approved rules.
export function lint(html, rules) {
  const on = new Set(rules);
  const out = [];
  const lineAt = (i) => html.slice(0, i).split('\n').length;
  const forIds = new Set([...html.matchAll(/<label\b[^>]*\sfor\s*=\s*["']?([^"'\s>]+)/gi)].map((m) => m[1]));
  if (on.has('html-has-lang')) {
    const h = /<html\b[^>]*>/i.exec(html);
    if (h && !(attr(h[0], 'lang') || '').trim()) out.push({ rule: 'html-has-lang', line: lineAt(h.index), what: 'the page has no language (lang on <html>)' });
  }
  let inLabel = 0;
  for (const m of html.matchAll(/<\/?([a-z][a-z0-9-]*)\b[^>]*>/gi)) {
    const tag = m[0];
    const name = m[1].toLowerCase();
    const closing = tag.startsWith('</');
    if (name === 'label') { inLabel += closing ? -1 : 1; inLabel = Math.max(0, inLabel); continue; }
    if (closing) continue;
    if (name === 'img' && on.has('image-alt') && attr(tag, 'alt') === null && !named(tag) && attr(tag, 'role') !== 'presentation') out.push({ rule: 'image-alt', line: lineAt(m.index), what: 'an image with no alt' });
    if (name === 'input') {
      const type = (attr(tag, 'type') || 'text').toLowerCase();
      if (type === 'image' && on.has('input-image-alt') && !(attr(tag, 'alt') || '').trim() && !named(tag)) out.push({ rule: 'input-image-alt', line: lineAt(m.index), what: 'an image button with no alt' });
      else if (on.has('label') && !['hidden', 'submit', 'button', 'reset', 'image'].includes(type) && !inLabel && !named(tag) && !forIds.has(attr(tag, 'id'))) out.push({ rule: 'label', line: lineAt(m.index), what: 'a field with no label' });
    }
    if ((name === 'select' || name === 'textarea') && on.has('label') && !inLabel && !named(tag) && !forIds.has(attr(tag, 'id'))) out.push({ rule: 'label', line: lineAt(m.index), what: 'a ' + name + ' with no label' });
    if ((name === 'button' && on.has('button-name')) || (name === 'a' && on.has('link-name') && attr(tag, 'href') !== null)) {
      const end = html.toLowerCase().indexOf('</' + name, m.index + tag.length);
      const inner = end < 0 ? '' : html.slice(m.index + tag.length, end);
      const altInside = /<img\b[^>]*\salt\s*=\s*["'][^"']+["']/i.test(inner) || /aria-label\s*=\s*["'][^"']+["']/i.test(inner);
      if (!named(tag) && !textOf(inner) && !altInside) out.push({ rule: name === 'a' ? 'link-name' : 'button-name', line: lineAt(m.index), what: (name === 'a' ? 'a link' : 'a button') + ' with no name' });
    }
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const ci = argv.indexOf('--config');
  const files = argv.filter((a, i) => a !== '--config' && i !== ci + 1);
  try {
    const cfg = ci >= 0 ? (await import(pathToFileURL(resolve(argv[ci + 1])).href)).default : {};
    const rules = ((cfg.section508 || {}).precheck || []).filter(Boolean);
    let n = 0;
    for (const f of files) for (const x of lint(readFileSync(f, 'utf8'), rules)) { n++; console.log(`${f}:${x.line}: ${x.rule}: ${x.what}`); }
    console.log(`Section 508 pre-check: ${n} finding(s) in ${files.length} file(s), rules: ${rules.length ? rules.join(', ') : 'none approved yet'}.`);
    process.exitCode = n ? 1 : 0;
  } catch (e) { console.error('Section 508 pre-check: ' + (e && e.message || e)); process.exitCode = 2; }
}
