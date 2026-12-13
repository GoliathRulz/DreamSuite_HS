// devices.mjs - DreamSuite's Device review (Studio 2 step 3; Goliath, 2026-12-11: automatic for any project with an
// interface). Read only: the kit's own reader (admin/devices.mjs) reads the project's last device size walk
// (adaptive-report/) and the headset stand-ins' pictures (vr-report/). Compiled into the app; run with the bundled Node
// after the kit passes its manifest check:
//
//   node --input-type=module -e <this file> <kit folder> <project folder> view
//   node --input-type=module -e <this file> <kit folder> <project folder> shot walk|vr <number>
//
// Prints one line of JSON: the view, or { png: <base64> } (or { png: null } when there is no such picture).
// Flow: lib.rs runs it with the bundled Node in the mission folder; it prints the device review as JSON.
// Works with: lib.rs (devices_view), kit admin/devices.mjs, ui/app.js (Device review).
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [kit, target, what, kind, n] = process.argv.slice(1);
const D = await import(pathToFileURL(path.join(kit, 'admin', 'devices.mjs')).href);
if (what === 'view') process.stdout.write(JSON.stringify(D.devicesView(target)) + '\n');
else if (what === 'shot' && (kind === 'walk' || kind === 'vr') && /^\d{1,4}$/.test(String(n))) {
  const b = D.devicesShot(target, kind, Number(n));
  process.stdout.write(JSON.stringify({ png: b ? b.toString('base64') : null }) + '\n');
} else { process.stdout.write(JSON.stringify({ error: 'usage' }) + '\n'); process.exitCode = 2; }
