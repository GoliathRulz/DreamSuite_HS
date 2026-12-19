// playtest.mjs - DreamSuite's Play tester screen (Studio 2 step 4). Read only: the kit's own reader
//   (admin/playtest.mjs) reads the project's playtest-report/ (the runs, one run's numbers over time and findings, its
//   pictures by number). Compiled into the app; run with the bundled Node after the kit passes its manifest check:
//
//   node --input-type=module -e <this file> <kit folder> <project folder> view
//   node --input-type=module -e <this file> <kit folder> <project folder> run <game> <run id>
//   node --input-type=module -e <this file> <kit folder> <project folder> shot <game> <run id> <number>
//
// Prints one line of JSON: the view, { run } (null when there is no such run) or { jpg: <base64> } (or null).
// Flow: lib.rs runs it with the bundled Node in the mission folder; it prints the play test numbers as JSON.
// Works with: engine.rs (playtest_line), kit admin/playtest.mjs, ui/app.js (Play tester).
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// The kit, project and run asked for, the kit's play tester, and the only game and run names it accepts.
const [kit, target, what, game, run, n] = process.argv.slice(1);
const P = await import(pathToFileURL(path.join(kit, 'admin', 'playtest.mjs')).href);
const GAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const RUN = /^\d{8}-\d{6}-[0-9a-f]{6}$/;
const ok = GAME.test(String(game)) && RUN.test(String(run));
// Read only a bounded summary. Never import a project's setup scripts.
function summary(...parts) {
  let file = target;
  try {
    for (const part of parts) {
      file = path.join(file, part);
      if (fs.lstatSync(file).isSymbolicLink()) return {};
    }
    const st = fs.statSync(file);
    return st.isFile() && st.size <= 4194304 ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  } catch {
    return {};
  }
}
if (what === 'view') {
  const scripts = summary('package.json')?.scripts || {};
  const results = summary('adaptive-report', 'results.json')?.results;
  process.stdout.write(
    JSON.stringify({
      ...P.playtestView(target),
      gameCheck: !!scripts['playtest:game'],
      configured: !!scripts.playtest,
      deviceChecks: Array.isArray(results) ? results.length : 0,
    }) + '\n',
  );
} else if (what === 'run' && ok) process.stdout.write(JSON.stringify({ run: P.playtestRun(target, game, run) }) + '\n');
else if (what === 'shot' && ok && /^\d{1,2}$/.test(String(n))) {
  const b = P.playtestShot(target, game, run, Number(n));
  process.stdout.write(JSON.stringify({ jpg: b ? b.toString('base64') : null }) + '\n');
} else {
  process.stdout.write(JSON.stringify({ error: 'usage' }) + '\n');
  process.exitCode = 2;
}
