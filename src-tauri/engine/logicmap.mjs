// logicmap.mjs - DreamSuite's Logic map screen (Studio 2 step 5; Goliath, 2026-12-11: a live map of a run, the suites
// running and their status, linked by how they tie together). Read only: the kit's own reader (admin/logicmap.mjs)
// reads the project's .harness/live.json and .harness/local-map.json and gives suite names, states and counts, never a
// file name from the read map. Compiled into the app; run with the bundled Node after the kit passes its manifest check:
//
//   node --input-type=module -e <this file> <kit folder> <project folder>
//
// Prints one line of JSON: the map.
// Flow: lib.rs runs it with the bundled Node in the mission folder; it prints the run's map as JSON.
// Works with: lib.rs (logicmap_view), kit admin/logicmap.mjs, ui/app.js (Logic map).
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [kit, target] = process.argv.slice(1);
const L = await import(pathToFileURL(path.join(kit, 'admin', 'logicmap.mjs')).href);
process.stdout.write(JSON.stringify(L.logicView(target)) + '\n');
