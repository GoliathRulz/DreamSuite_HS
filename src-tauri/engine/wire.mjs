// wire.mjs - DreamSuite sets up a mission's Reactor tables and VR checks by itself, so nobody types a command for them.
//   Compiled into the app; run with the bundled Node after the kit passes its manifest check:
//
//   node --input-type=module -e <this file> <kit folder> <project folder> vr-on|vr-off
//
// What it does, only inside the mission folder and only where nothing is there yet (it never changes a file the mission
//   already has, except to add check:vr to package.json's scripts and harness.config.json's suites): Reactor: copies
//   the kit's seed tables (templates/reactor-seed.json, from the app's own checked kit) to harness/reactor.json, once
//   the kit is installed in the mission.
//   VR: looks for pages that open a WebXR session (requestSession('immersive-vr' or 'immersive-ar'), or three.js
//     VRButton or ARButton)
//            and for each one's Enter VR control; when it finds them it writes harness.vr.json with those pages and
//            the kit's usual grab-and-move gesture, and adds check:vr. A mission with no WebXR page gets nothing:
//            VR stays optional. A WebXR page with no Enter VR control it can name is reported, never guessed.
// Prints one line of JSON: { did: [...], reactor: {...}, vr: {...} }.
// Flow: lib.rs runs it after Set it up and before the Reactor and VR test yard screens read the mission.
// Works with: lib.rs (setup_run, console_view), engine.rs (wire), kit/vr/run.mjs, kit/bin/reactor.mjs, ui/console.js.
import fs from 'node:fs';
import path from 'node:path';

const [kit, target, vrMode] = process.argv.slice(1);
// VR is wired only when the user has VR on in DreamSuite (vr-on); without it the mission's pages are left as they are.
const VR_ON = vrMode === 'vr-on';
const did = [];
const SKIP = new Set([
  'node_modules',
  '.git',
  'harness',
  '.harness',
  '.harness-console',
  '.harness-local',
  '.dreamsuite',
  'src-tauri',
  'target',
  'coverage',
  'test',
  'tests',
]);
const XR =
  /\.\s*requestSession\s*\(\s*['"]immersive-(?:vr|ar)['"]|\.requestSession\s*\(\s*mode\b|\b(?:VRButton|ARButton)\s*\.\s*createButton\b/;
const ROOTS = ['public', 'site', 'web', 'www', 'app', 'src', 'dist', 'docs'];

// Reads a text file inside the mission, or '' when it is missing, a link, too big or outside the mission.
function readText(f, max) {
  try {
    const st = fs.lstatSync(f);
    if (!st.isFile() || st.size > (max || 2 * 1024 * 1024)) return '';
    if (path.relative(target, f).startsWith('..')) return '';
    return fs.readFileSync(f, 'utf8');
  } catch (err) {
    return '';
  }
}

// Writes a JSON file the way the mission already writes it (same indent, same last newline), or two spaces when new.
function writeJson(f, j, was) {
  const indent = (/\n([ \t]+)"/.exec(was || '') || [])[1] || '  ';
  fs.writeFileSync(f, JSON.stringify(j, null, indent) + (!was || was.endsWith('\n') ? '\n' : ''));
}

// Lists the mission's HTML pages, top folder and its usual web folders, at most 4 folders deep and 400 pages.
function pages() {
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 4 || found.length >= 400) return;
    let names = [];
    try {
      names = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      return;
    }
    for (const d of names) {
      if (d.name.startsWith('.') || SKIP.has(d.name) || d.isSymbolicLink()) continue;
      const f = path.join(dir, d.name);
      if (d.isDirectory()) walk(f, depth + 1);
      else if (d.isFile() && /\.html?$/i.test(d.name)) found.push(f);
    }
  };
  walk(target, 0);
  return found;
}

// The page's own scripts: inline ones, and each local script file it loads (followed one import deep).
function scriptsOf(file, html) {
  const texts = [html];
  const dir = path.dirname(file);
  const local = (src) =>
    !/^[a-z]+:|^\/\//i.test(src)
      ? path.resolve(src.startsWith('/') ? target : dir, src.replace(/^\//, '').split(/[?#]/)[0])
      : null;
  for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    const f = local(m[1]);
    if (!f) continue;
    const js = readText(f);
    texts.push(js);
    for (const i of js.matchAll(/\bimport\s+(?:[^'"]*?from\s+)?["'](\.{1,2}\/[^"']+)["']/g))
      texts.push(readText(path.resolve(path.dirname(f), i[1])));
  }
  return texts.join('\n');
}

// Names the page's Enter VR control as a CSS selector, or null when no control can be named for sure.
function enterOf(html, code) {
  const ids = [
    ...html.matchAll(
      /<(button|a|div|span|input)\b[^>]*\bid\s*=\s*["']([A-Za-z][\w-]*)["'][^>]*>([\s\S]{0,120}?)<\/\1>/gi,
    ),
  ];
  const byId = ids.find((m) => /(enter|start|play|go)[-_]?(vr|xr)|(vr|xr)[-_]?(button|btn|enter|start)/i.test(m[2]));
  if (byId) return '#' + byId[2];
  const byText = ids.find((m) =>
    /\b(enter|play in|start|go to)\s+(vr|virtual reality)\b/i.test(m[3].replace(/<[^>]+>/g, ' ')),
  );
  if (byText) return '#' + byText[2];
  if (/\bVRButton\s*\.\s*createButton\b/.test(code)) return '#VRButton';
  return null;
}

// Seeds the Reactor's tables from the app's own kit, once the kit is installed in the mission.
function reactor() {
  const file = path.join(target, 'harness', 'reactor.json');
  if (fs.existsSync(file)) return { state: 'there' };
  if (!fs.existsSync(path.join(target, 'harness'))) return { state: 'no-kit' };
  const seed = path.join(kit, 'templates', 'reactor-seed.json');
  if (!fs.existsSync(seed)) return { state: 'no-seed' };
  fs.copyFileSync(seed, file);
  did.push('seeded harness/reactor.json from the kit');
  return { state: 'seeded' };
}

// Finds the mission's WebXR pages and wires them into the kit's VR checks as check:vr.
function vr() {
  if (!fs.existsSync(path.join(target, 'harness', 'vr', 'run.mjs'))) return { state: 'no-kit', pages: [], missing: [] };
  const xr = [],
    missing = [];
  for (const f of pages()) {
    const html = readText(f);
    if (!html) continue;
    const code = scriptsOf(f, html);
    if (!XR.test(code)) continue;
    const enter = enterOf(html, code);
    const rel = path.relative(target, f).split(path.sep).join('/');
    if (enter)
      xr.push({
        rel,
        enter,
        ar: /\bARButton\s*\.\s*createButton\b/.test(code) && /\bVRButton\b/.test(code) ? '#ARButton' : null,
      });
    else missing.push(rel);
  }
  const cfgFile = path.join(target, 'harness.vr.json');
  const had = fs.existsSync(cfgFile);
  if (!had && xr.length) {
    // The served folder: the usual web folder every page sits in, else the mission's top folder.
    const top = xr.map((p) => p.rel.split('/')[0]);
    const root = ROOTS.find((r) => top.every((t) => t === r)) || '.';
    const cut = root === '.' ? '' : root + '/';
    const cfg = {
      note: "Written by DreamSuite from the WebXR pages it found (harness/vr/README.md explains each setting). The moves are the kit's usual grab and move; change them if your page moves things another way.",
      root,
      pages: xr
        .slice(0, 20)
        .map((p) => ({
          name: path.basename(p.rel).replace(/\.html?$/i, '') || 'page',
          path: '/' + p.rel.slice(cut.length),
          enter: p.enter,
          enterAr: p.ar,
          before: [],
          probe: null,
          expect: {
            drawsControllers: true,
            drawsHands: true,
            snapTurn: null,
            sound: false,
            hiddenSound: 'silent',
            exitSound: 'any',
            minClear: 0.2,
          },
          moves: {
            scene: [{ hold: 'squeeze' }, { reach: [0, 0.15, 0] }, { release: 'squeeze' }],
            menus: [
              { reach: [0.25, -0.05, -0.25] },
              { hold: 'squeeze' },
              { reach: [0.45, -0.05, -0.25] },
              { release: 'squeeze' },
            ],
            table: [],
          },
          budget: { frameMs: null, drawCalls: null, triangles: null, leaks: 0 },
          skip: {},
        })),
    };
    writeJson(cfgFile, cfg);
    did.push('wrote harness.vr.json for ' + cfg.pages.length + (cfg.pages.length === 1 ? ' VR page' : ' VR pages'));
  }
  if (had || xr.length) {
    const pf = path.join(target, 'package.json'),
      pt = readText(pf, 1024 * 1024);
    if (pt) {
      try {
        const p = JSON.parse(pt);
        p.scripts = p.scripts || {};
        if (typeof p.scripts['check:vr'] !== 'string') {
          p.scripts['check:vr'] = 'node harness/vr/run.mjs';
          writeJson(pf, p, pt);
          did.push('added check:vr to package.json');
        }
      } catch (err) {
        /* a package.json that is not JSON is left alone */
      }
    }
    const hf = path.join(target, 'harness.config.json'),
      ht = readText(hf, 1024 * 1024);
    if (ht) {
      try {
        const h = JSON.parse(ht);
        h.suites = Array.isArray(h.suites) ? h.suites : [];
        if (!h.suites.some((x) => (typeof x === 'string' ? x : x && x.name) === 'check:vr')) {
          h.suites.push('check:vr');
          writeJson(hf, h, ht);
          did.push('added check:vr to the suites');
        }
      } catch (err) {
        /* left alone */
      }
    }
  }
  return {
    state: had ? 'there' : xr.length ? 'wired' : 'none',
    pages: xr.map((p) => p.rel),
    missing: missing.slice(0, 20),
  };
}

let r = { state: 'error' },
  v = { state: 'error', pages: [], missing: [] };
try {
  r = reactor();
} catch (err) {
  r = { state: 'error', why: String((err && err.message) || err).slice(0, 200) };
}
try {
  v = VR_ON ? vr() : { state: 'off', pages: [], missing: [] };
} catch (err) {
  v = { state: 'error', why: String((err && err.message) || err).slice(0, 200), pages: [], missing: [] };
}
process.stdout.write(JSON.stringify({ did, reactor: r, vr: v }) + '\n');
