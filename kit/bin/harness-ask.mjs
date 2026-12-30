// Flow: Index the project lessons and rank matches for a question.
// Works with: the harness runner and its project configuration.
// harness/bin/harness-ask.mjs - ASK THE HARNESS: which lesson or rule covers this? (rule W-20)
//
// Why: an agent is told to read its rules before it builds. A project's lessons file and its CI doc grow past what any
// session can read (here a 1.5 MB lessons file and a 100 KB CI doc), so a session either reads a big slice, spending
// tokens on text that does not apply, or skips it and misses the rule that does. This asks first: a question in, the
// few lessons and doc sections that answer it out, each with its id, file and line, in about 2 KB. Then the session
// reads only those.
//
// How: the Avalon engine (`harness/ai/avalon.js`, the same file the Avalon kit ships) answers by search over the
// project's own text. No model, no network, no key, no storage, so it costs nothing and cannot make anything up: every
// answer is a passage that is really there, quoted with where it is.
//
//   node harness/bin/harness-ask.mjs "what must happen before a label"     the best 5 answers
//   node harness/bin/harness-ask.mjs --limit 8 --json "flaky suite"        more answers, as JSON
// node harness/bin/harness-ask.mjs --config docs/harness-ask.json ...    another source list (default harness.ask.json)
//
// The source list (JSON): { "sources": [{ "path": "docs/LESSONS.md", "kind": "lessons" }, { "path": "docs/new/",
// "kind": "lessons" }, { "path": "docs/CI.md", "kind": "sections" }], "synonyms": { "pr": ["pull request"] } }.
//   lessons   a "- **ID. Title.** text" list (the kit's LESSONS.md shape): one answer a lesson, its id and title kept
//   sections  any Markdown file: one answer a heading and the text under it, down to the next heading
//   A folder reads every .md file in it. A missing source is named on stderr and skipped, never guessed.
//
// What it never does: decide anything. An answer is where to read, not a ruling; the lesson itself is the rule.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Directory of this module for resolving adjacent files.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
/**
 * The Avalon engine beside the kit (harness/ai/avalon.js); a project may name its own with AVALON_ENGINE. In a project
 * whose package.json says "type": "module", Node loads the file as a module, where it has no module.exports (the
 * engine came back empty and the selftest threw, P-50): the file is then run on its own in a fresh context, where it
 * hands its API to that context's Avalon, the way it does in a page.
 */
export function engine(file = process.env.AVALON_ENGINE || path.join(HERE, '..', 'ai', 'avalon.js')) {
  const at = path.resolve(file);
  let m = null;
  try { m = require(at); } catch (e) { if (e.code !== 'ERR_REQUIRE_ESM') throw e; }
  if (m && typeof m.build === 'function') return m;
  const box = {};
  vm.runInNewContext(fs.readFileSync(at, 'utf8'), box, { filename: at });
  if (box.Avalon && typeof box.Avalon.build === 'function') return box.Avalon;
  throw new Error('the Avalon engine at ' + at + ' gave no build(): is it the Avalon kit\'s avalon.js?');
}

// Pattern identifying a lesson and its rule number.
const LESSON = /^- \*\*([A-Z][A-Z0-9]*-\d+)\.\s*(.*?)\*\*\s*(.*)$/;
// Section headings used to organize searchable content.
const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const plain = (s) => String(s).replace(/`([^`]*)`/g, '$1').replace(/\*\*|__/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

/** The lessons of one file's text: [{ id, title, text, line }]. A lesson runs until the next one or a heading. */
export function lessonsOf(text, file) {
  const out = [];
  let cur = null;
  String(text).split(/\r?\n/).forEach((line, i) => {
    const m = LESSON.exec(line);
    if (m) { cur = { id: m[1], title: plain(m[2]), text: plain(m[3]), file, line: i + 1 }; out.push(cur); return; }
    if (!cur) return;
    if (HEADING.test(line) || /^- \*\*/.test(line)) { cur = null; return; }
    if (line.trim()) cur.text += ' ' + plain(line);
  });
  return out;
}

/** The sections of a Markdown text: [{ id, title, text, line }], the id being file#heading. Code blocks are kept
 * out. */
export function sectionsOf(text, file) {
  const out = [];
  let cur = null, fence = false;
  String(text).split(/\r?\n/).forEach((line, i) => {
    if (/^\s*```/.test(line)) { fence = !fence; return; }
    if (fence) return;
    const m = HEADING.exec(line);
    if (m) { cur = { id: file + '#' + plain(m[2]).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), title: plain(m[2]), text: '', file, line: i + 1 }; out.push(cur); return; }
    if (cur && line.trim()) cur.text += (cur.text ? ' ' : '') + plain(line);
  });
  return out.filter((s) => s.text);
}

/** Every entry the source list names, read from `root`. Returns { entries, missing }. */
export function readSources(config, root) {
  const entries = [], missing = [];
  for (const src of (config && config.sources) || []) {
    const full = path.resolve(root, src.path);
    let files = [];
    try {
      files = fs.statSync(full).isDirectory() ? fs.readdirSync(full).filter((f) => f.endsWith('.md')).sort().map((f) => path.join(full, f)) : [full];
    } catch { missing.push(src.path); continue; }
    for (const f of files) {
      const rel = path.relative(root, f).split(path.sep).join('/');
      const text = fs.readFileSync(f, 'utf8');
      const got = src.kind === 'lessons' ? lessonsOf(text, rel) : sectionsOf(text, rel);
      for (const e of got) entries.push({ id: e.id, title: e.title, text: e.text, keywords: [e.id], ref: { file: e.file, line: e.line } });
    }
  }
  return { entries, missing };
}

/** Builds the pack once: { pack, missing, size }. */
export function harnessPack(config, root, Avalon = engine()) {
  const { entries, missing } = readSources(config, root);
  return { pack: Avalon.build(entries, { synonyms: (config && config.synonyms) || {} }), missing, size: entries.length };
}

/** The answers to a question: [{ id, title, file, line, snippet }]. */
export function ask(question, { config, root = process.cwd(), limit = 5, Avalon = engine(), built = null } = {}) {
  const b = built || harnessPack(config, root, Avalon);
  return Avalon.ask(b.pack, question, { limit }).map((r) => ({ id: r.entry.id, title: r.entry.title, file: r.entry.ref.file, line: r.entry.ref.line, snippet: Avalon.snippet(r.entry.text, question, 240) }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // A reader that stops early (`| head`) is not an error: say nothing and stop.
  process.stdout.on('error', (err) => { if (err.code === 'EPIPE') process.exit(0); throw err; });
  const argv = process.argv.slice(2);
  const opt = (k, d) => { const i = argv.indexOf(k); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
  const flag = (k) => { const i = argv.indexOf(k); if (i < 0) return false; argv.splice(i, 1); return true; };
  const json = flag('--json');
  const root = path.resolve(opt('--root', process.cwd()));
  const configFile = opt('--config', 'harness.ask.json');
  const limit = Math.max(1, Math.min(20, Number(opt('--limit', 5)) || 5));
  const question = argv.join(' ').trim();
  if (!question) { console.error('usage: node harness/bin/harness-ask.mjs [--config file] [--limit n] [--json] "<question>"'); process.exit(2); }
  let config;
  try { config = JSON.parse(fs.readFileSync(path.resolve(root, configFile), 'utf8')); }
  catch (err) { console.error('[ask] no source list at ' + configFile + ' (' + String(err.message).split('\n')[0] + '): see the header of this file'); process.exit(2); }
  const built = harnessPack(config, root);
  for (const m of built.missing) console.error('[ask] source not found, skipped: ' + m);
  const answers = ask(question, { config, root, limit, built });
  if (json) { process.stdout.write(JSON.stringify({ question, searched: built.size, answers }, null, 2) + '\n'); }
  else if (!answers.length) { process.stdout.write('No lesson or section matches at least half of "' + question + '" (' + built.size + ' searched). Try other words, or read the file the rule would live in.\n'); }
  else {
    process.stdout.write(answers.length + ' of ' + built.size + ' searched. Read these, not the whole file:\n');
    for (const a of answers) process.stdout.write('\n' + (a.id.includes('#') ? 'Section: ' : a.id + '  ') + a.title + '\n  ' + a.file + ':' + a.line + '\n  ' + a.snippet + '\n');
  }
}
