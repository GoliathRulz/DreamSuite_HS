// Flow: Exercise harness ask behavior with controlled cases and report each assertion.
// Works with: ../bin/harness-ask.mjs.
// harness/selftest/harness-ask.mjs - W-20: Ask the harness finds the lesson or section that answers, says where it is,
// and makes nothing up. Builds its own small sources in a temp folder; no network, no model.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lessonsOf, sectionsOf, readSources, ask, engine } from '../bin/harness-ask.mjs';

// Exercise harness ask behavior against controlled fixture data.
export function harnessAskSelftest(check) {
  const Avalon = engine();
  check('ask: the Avalon engine loads in Node (harness/ai/avalon.js)', typeof Avalon.build === 'function' && typeof Avalon.ask === 'function');
  const lessons = '# Lessons\n\n- **P-1. A red run is fixed, not retried.** Find the failing suite, fix it,\n  prove the fix locally.\n- **W-2. Spend tokens like money.** Easy work is done directly.\n\n## Later\n';
  const ls = lessonsOf(lessons, 'L.md');
  check('ask: a lessons file gives one answer a lesson, with its id, title and line', ls.length === 2 && ls[0].id === 'P-1' && ls[0].title === 'A red run is fixed, not retried.' && ls[0].line === 3 && /prove the fix locally/.test(ls[0].text));
  const doc = '# Guide\n\n## Labels\n\nA pull request gets its label only after the receipt is green.\n\n```\nlabel everything\n```\n\n## Empty\n';
  const ss = sectionsOf(doc, 'G.md');
  check('ask: a Markdown file gives one answer a heading, code blocks and empty sections left out', ss.length === 1 && ss[0].title === 'Labels' && !/everything/.test(ss[0].text));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-ask-'));
  try {
    // P-50: a project whose package.json says "type": "module" (a fresh Vite or Node project) still gets the engine.
    fs.mkdirSync(path.join(dir, 'esm', 'ai'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'esm', 'package.json'), '{ "type": "module" }\n');
    fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'ai', 'avalon.js'), path.join(dir, 'esm', 'ai', 'avalon.js'));
    const inModule = engine(path.join(dir, 'esm', 'ai', 'avalon.js'));
    check('ask: the engine loads in a "type": "module" project too (P-50)', typeof inModule.build === 'function' && typeof inModule.ask === 'function');
    fs.writeFileSync(path.join(dir, 'L.md'), lessons);
    fs.mkdirSync(path.join(dir, 'new'));
    fs.writeFileSync(path.join(dir, 'new', 'P-9.md'), '- **P-9. A flaky suite is fixed at its root.** Never retried until green.\n');
    fs.writeFileSync(path.join(dir, 'G.md'), doc);
    const config = { sources: [{ path: 'L.md', kind: 'lessons' }, { path: 'new/', kind: 'lessons' }, { path: 'G.md', kind: 'sections' }, { path: 'gone.md', kind: 'sections' }], synonyms: { flake: ['flaky'] } };
    const r = readSources(config, dir);
    check('ask: a folder reads every .md in it, and a missing source is named, never guessed', r.entries.length === 4 && r.missing.join() === 'gone.md');
    const a = ask('failing suite retried', { config, root: dir, Avalon });
    check('ask: the answer is the lesson that says it, with its file and line', a.length >= 1 && a[0].id === 'P-1' && a[0].file === 'L.md' && a[0].line === 3, JSON.stringify(a[0]));
    const b = ask('when does a pull request get its label', { config, root: dir, Avalon });
    check('ask: a doc section answers too', b.length >= 1 && b[0].title === 'Labels' && b[0].file === 'G.md');
    const c = ask('flake', { config, root: dir, Avalon });
    check('ask: the project\'s synonyms count', c.length >= 1 && c[0].id === 'P-9');
    check('ask: a question nothing answers gets no answer, not a near guess', ask('purple elephant budget', { config, root: dir, Avalon }).length === 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
