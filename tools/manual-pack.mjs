// manual-pack.mjs - THE FULL MANUAL AND TRAINING COURSE IN HELP. Turns
// docs/USER-MANUAL.md and docs/TRAINING.md into sections of ui/help.html, between the manual-pack markers, so every
// chapter and every lesson is in the app's Help and the web Admin's Help (both read ui/help.html through help-pack.js),
// searchable, voiced by Samantha, and each lesson's numbered steps are a lesson she can teach step by step.
//
//   node tools/manual-pack.mjs           (writes ui/help.html)
//   node tools/manual-pack.mjs --check   (exits 1 when ui/help.html is behind the two Markdown files)
//
// Flow: read both files, cut them at their "## " chapters, turn each chapter's Markdown into plain HTML (headings,
// paragraphs, lists, code, tables as lists, pictures from ui/help/img/), write the sections and their contents list
// between the markers in ui/help.html. Built from text only: every character from the files is escaped first.
// Works with: docs/USER-MANUAL.md, docs/TRAINING.md, ui/help.html, ui/help/img/, tools/help-pack.mjs,
// tools/samantha-voice.mjs, tools/lessons-test.mjs (checks it is current).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The help page, its pictures, the docs address links point to, and the marks the pack writes.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HELP = path.join(ROOT, 'ui', 'help.html');
const IMG = path.join(ROOT, 'ui', 'help', 'img');
const GH = 'https://github.com/GoliathRulz/DreamSuite_HS/blob/main/docs/';
const MARK = {
  toc: ['<!-- manual-pack:toc -->', '<!-- /manual-pack:toc -->'],
  body: ['<!-- manual-pack:sections -->', '<!-- /manual-pack:sections -->'],
};

// Escapes text for HTML, so nothing in the Markdown can become markup by itself.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Turns a heading into a short id part: lower case letters, digits and dashes.
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

// Turns one line of Markdown text into HTML: code, bold, italics and links (other docs go to GitHub, chapter links to
// their Help section). Text is escaped before any tag is added.
function inline(s, anchors) {
  const codes = [];
  let t = s.replace(/`([^`]+)`/g, (_, c) => {
    codes.push(c);
    return '\u0000' + (codes.length - 1) + '\u0000';
  });
  t = esc(t);
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, words, href) => {
    const h = href.replace(/&amp;/g, '&');
    if (h.startsWith('#'))
      return anchors[h.slice(1)] ? '<a href="#' + anchors[h.slice(1)] + '">' + words + '</a>' : words;
    if (/^https:\/\//.test(h)) return '<a href="' + esc(h) + '" target="_blank" rel="noopener">' + words + '</a>';
    if (/^[A-Za-z0-9_./-]+\.md(#[a-z0-9-]+)?$/.test(h)) {
      if (/^(USER-MANUAL|TRAINING)\.md$/.test(h)) return words;
      return '<a href="' + GH + esc(h) + '" target="_blank" rel="noopener">' + words + '</a>';
    }
    return words;
  });
  // eslint-disable-next-line no-control-regex -- marks a placeholder with NUL characters that no real text holds
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => '<code>' + esc(codes[+i]) + '</code>');
}

// A picture from the manual: its new home is ui/help/img/<name>.webp (made by tools/help-shots.mjs).
function picture(alt, src) {
  const name = path.basename(src).replace(/\.(jpe?g|png|webp)$/i, '');
  if (!fs.existsSync(path.join(IMG, name + '.webp')))
    throw new Error(
      'manual-pack: no picture ui/help/img/' + name + '.webp for ' + src + ' (run node tools/help-shots.mjs)',
    );
  return (
    '<figure class="shot"><img src="help/img/' +
    name +
    '.webp" alt="' +
    esc(alt) +
    '" loading="lazy"><figcaption>' +
    esc(alt) +
    '</figcaption></figure>'
  );
}

// Turns a table into a list: two columns as a term and its meaning, more as one line each.
function table(rows, anchors) {
  const cells = rows.map((r) =>
    r
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => c.trim()),
  );
  const [head, , ...body] = cells;
  if (head.length === 2)
    return (
      '<dl class="mtable">' +
      body.map((c) => '<dt>' + inline(c[0], anchors) + '</dt><dd>' + inline(c[1], anchors) + '</dd>').join('') +
      '</dl>'
    );
  return (
    '<ul class="mtable">' +
    body
      .map(
        (c) =>
          '<li>' +
          c
            .map((x, i) => (i ? esc(head[i]) + ': ' : '<strong>') + inline(x, anchors) + (i ? '' : '</strong>'))
            .join('. ') +
          '</li>',
      )
      .join('') +
    '</ul>'
  );
}

// Turns a block of Markdown lines into HTML. Lessons (steps true) make each top-level numbered item a step heading, so
// Samantha can teach it one step at a time.
function blocks(lines, anchors, steps) {
  const out = [];
  let i = 0;
  const para = [];
  const flush = () => {
    if (para.length) {
      out.push('<p>' + inline(para.join(' '), anchors) + '</p>');
      para.length = 0;
    }
  };
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) {
      flush();
      i++;
      continue;
    }
    let m;
    if (/^\s*```/.test(l)) {
      flush();
      const ind = l.match(/^\s*/)[0].length;
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        code.push(lines[i].slice(Math.min(ind, lines[i].match(/^\s*/)[0].length)));
        i++;
      }
      i++;
      out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>');
      continue;
    }
    if ((m = /^(#{3,4})\s+(.*)$/.exec(l))) {
      flush();
      out.push('<h4>' + inline(m[2], anchors) + '</h4>');
      i++;
      continue;
    }
    if ((m = /^!\[([^\]]*)\]\(([^)]+)\)\s*$/.exec(l))) {
      flush();
      out.push(picture(m[1], m[2]));
      i++;
      continue;
    }
    if (/^\|/.test(l)) {
      flush();
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      out.push(table(rows, anchors));
      continue;
    }
    if (/^>\s?/.test(l)) {
      flush();
      const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ''));
      out.push('<div class="in-short">' + blocks(q, anchors, false) + '</div>');
      continue;
    }
    if ((m = /^(\s*)(\d+\.|[-*])\s+/.exec(l)) && m[1].length === 0) {
      flush();
      const ordered = /\d/.test(m[2]);
      const items = [];
      while (i < lines.length) {
        // Blank lines between two items of the same list keep it one list.
        let k = i;
        while (k < lines.length && !lines[k].trim()) k++;
        const s = /^(\d+\.|[-*])\s+(.*)$/.exec(lines[k] || '');
        if (!s || /\d/.test(s[1]) !== ordered || (k > i && !items.length)) break;
        i = k;
        const body = [s[2]];
        body.n = parseInt(s[1], 10) || items.length + 1;
        i++;
        while (
          i < lines.length &&
          (/^\s{2,}\S/.test(lines[i]) || (!lines[i].trim() && i + 1 < lines.length && /^\s{2,}\S/.test(lines[i + 1])))
        ) {
          const x = lines[i++];
          body.push(x.replace(/^ {1,4}/, ''));
        }
        const n = body.n;
        const tidy = body.slice();
        tidy.n = n;
        items.push(tidy);
      }
      if (steps && ordered) {
        items.forEach((b) => out.push('<h3>Step ' + b.n + '</h3>' + blocks(b, anchors, false)));
      } else {
        const tag = ordered ? 'ol' : 'ul';
        out.push(
          '<' +
            tag +
            '>' +
            items
              .map((b) => '<li>' + blocks(b, anchors, false).replace(/^<p>([\s\S]*?)<\/p>/, '$1') + '</li>')
              .join('') +
            '</' +
            tag +
            '>',
        );
      }
      continue;
    }
    para.push(l.trim());
    i++;
  }
  flush();
  return out.join('\n');
}

// The words before a file's first chapter (its title line left out), as lines.
const intro = (file) =>
  fs
    .readFileSync(file, 'utf8')
    .replace(/\r\n/g, '\n')
    .split(/^## /m)[0]
    .split('\n')
    .filter((l) => !/^# /.test(l));

// Cuts a Markdown file into its "## " chapters: title and lines.
function chapters(file) {
  const parts = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split(/^## /m).slice(1);
  return parts.map((p) => {
    const [title, ...rest] = p.split('\n');
    return { title: title.trim(), lines: rest };
  });
}

// Builds the sections and the contents list for both files.
function build() {
  const man = chapters(path.join(ROOT, 'docs', 'USER-MANUAL.md')).filter((c) => c.title !== 'Contents');
  const course = chapters(path.join(ROOT, 'docs', 'TRAINING.md'));
  const anchors = {};
  const mid = (c) => 'u-' + slug(c.title.replace(/^\d+[a-z]?\.\s*/, ''));
  const tid = (c) => 't-' + slug(c.title.replace(/\s*\(.*\)$/, ''));
  for (const c of man) {
    anchors[slug(c.title)] = mid(c);
    for (const l of c.lines) {
      const h = /^###+\s+(.*)$/.exec(l);
      if (h) anchors[slug(h[1])] = mid(c);
    }
  }
  for (const c of course) anchors[slug(c.title)] = tid(c);
  const words = (t) => [...new Set(t.toLowerCase().match(/[a-z0-9]{4,}/g) || [])].slice(0, 12).join(' ');
  const sec = (id, title, html, kind, lesson) =>
    '      <section id="' +
    id +
    '" class="mpack" data-pack="' +
    kind +
    '"' +
    (lesson ? '' : ' data-steps="no"') +
    ' data-words="' +
    words(title) +
    '">\n        <h2>' +
    inline(title, anchors) +
    '</h2>\n' +
    html +
    '\n      </section>';
  const lessonOf = (c) => /^Lesson \d+/.test(c.title);
  const body = [
    '      <section id="u-manual" class="mpack mpack--part" data-steps="no" data-words="manual user guide full chapters"><h2>The full user\'s manual</h2><p>Every chapter of the user\'s manual, word for word, with pictures of the real screens. The short guides above answer quick questions; these chapters have every detail.</p>' +
      blocks(intro(path.join(ROOT, 'docs', 'USER-MANUAL.md')), anchors, false) +
      '</section>',
    ...man.map((c) => sec(mid(c), c.title, blocks(c.lines, anchors, false), 'manual', false)),
    '      <section id="t-course" class="mpack mpack--part" data-steps="no" data-words="training course lessons learn practice samples"><h2>The training course</h2><p>Seventeen lessons, from finding your way to running your line from anywhere. Press Play lesson on any lesson and Samantha teaches it one step at a time.</p>' +
      blocks(intro(path.join(ROOT, 'docs', 'TRAINING.md')), anchors, false) +
      '</section>',
    ...course.map((c) => sec(tid(c), c.title, blocks(c.lines, anchors, lessonOf(c)), 'course', lessonOf(c))),
  ].join('\n');
  const li = (id, t) => '        <li><a href="#' + id + '">' + esc(t) + '</a></li>';
  const toc = [
    '      <h2>Full manual</h2>',
    '      <ol>',
    ...man.map((c) => li(mid(c), c.title.replace(/^\d+[a-z]?\.\s*/, ''))),
    '      </ol>',
    '      <h2>Training course</h2>',
    '      <ol>',
    ...course.map((c) => li(tid(c), c.title.replace(/\s*\(.*\)$/, ''))),
    '      </ol>',
  ].join('\n');
  return { toc, body };
}

// Puts text between a pair of markers in the page, which must each be there once.
function put(page, [a, b], text) {
  const i = page.indexOf(a);
  const j = page.indexOf(b);
  if (i < 0 || j < i || page.indexOf(a, i + 1) >= 0)
    throw new Error('manual-pack: ui/help.html needs the markers ' + a + ' and ' + b + ' once each');
  return page.slice(0, i + a.length) + '\n' + text + '\n' + page.slice(j);
}

const { toc, body } = build();
const before = fs.readFileSync(HELP, 'utf8');
const after = put(put(before, MARK.toc, toc), MARK.body, body);
if (process.argv.includes('--check')) {
  if (after !== before) {
    console.error(
      'manual-pack: ui/help.html is behind docs/USER-MANUAL.md or docs/TRAINING.md: run node tools/manual-pack.mjs',
    );
    process.exit(1);
  }
  console.log('manual-pack: the full manual and training course in Help are current');
} else {
  fs.writeFileSync(HELP, after);
  console.log('manual-pack: wrote ' + (body.match(/<section /g) || []).length + ' sections into ui/help.html');
}
