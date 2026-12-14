// harness/amazing3d/help-pack.mjs - GENERATED: the help pack maker: STUDIO-GUIDE.md to studio/help-pack.js, one entry a topic.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const GUIDE = 'STUDIO-GUIDE.md';
export const PACK = 'studio/help-pack.js';
export const WORKSPACES = ['library', 'build', 'rig', 'author', 'animate', 'fit', 'versions', 'queue', 'picture'];
export const SYNONYMS = {
  delete: ['bin'], remove: ['bin'], trash: ['bin'], erase: ['bin'], recycle: ['bin'],
  download: ['export', 'files'], keep: ['save'], store: ['save'],
  animation: ['moves', 'action'], anim: ['moves', 'action'], motion: ['moves', 'action'], clip: ['moves', 'action'],
  photo: ['picture'], image: ['picture'], drawing: ['picture'], art: ['picture', 'fit'], reference: ['sheet', 'picture'],
  turnaround: ['sheet'], angle: ['views'], angles: ['views'], view: ['views'],
  naked: ['clothes', 'base'], nude: ['clothes', 'base'], undress: ['clothes', 'base'], outfit: ['clothes'],
  mesh: ['author', 'vertex'], polygon: ['triangles'], polys: ['triangles'], poly: ['triangles'], lod: ['versions'],
  mobile: ['phone'], iphone: ['phone'], ipad: ['tablet'], desktop: ['pc'], computer: ['pc'],
  hotkey: ['shortcuts', 'keys'], hotkeys: ['shortcuts', 'keys'], keyboard: ['keys', 'shortcuts'],
  monitor: ['screen'], monitors: ['screens'], undock: ['pop'], detach: ['pop'],
  bones: ['rig'], skeleton: ['rig'], joint: ['rig'], rigging: ['rig'], symmetry: ['mirror'], symmetric: ['mirror'], weight: ['weights'], skinning: ['weights'],
  terrain: ['land'], landscape: ['land'], ground: ['land'], map: ['land'],
  car: ['machine'], vehicle: ['machine'], robot: ['machine'],
  noise: ['sound'], audio: ['sound'], sfx: ['sound'], particles: ['effects'], vfx: ['effects'],
  price: ['cost'], money: ['cost'], pay: ['cost'], paid: ['cost'], charge: ['cost'],
  find: ['search'], where: ['search', 'screen'],
  broken: ['wrong'], bug: ['wrong'], error: ['wrong'], stuck: ['wrong'],
  colour: ['material', 'tint'], color: ['material', 'tint'], paint: ['material', 'tint'], metal: ['material'],
  request: ['queue'], ask: ['queue', 'help'], order: ['queue'],
  tour: ['walkthrough'], tutorial: ['walkthrough', 'guide'], manual: ['guide'],
};

const strip = (t) => t.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\s+/g, ' ').trim();
const attrs = (line) => Object.fromEntries([...line.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

export function parse(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const sections = []; const entries = []; const seen = new Set();
  let section = null; let cur = null; let block = null; let inTry = false; let devs = false;
  const close = () => { block = null; };
  const finish = () => {
    if (!cur) return;
    if (!cur.tryThis.length) throw new Error('"' + cur.title + '" has no Try this list');
    cur.text = cur.blocks.map((b) => b.p || (b.ul || b.ol || []).join(' ') || (b.table || []).map((r) => r.join(': ')).join('. ')).concat(cur.tryThis).join(' ');
    entries.push(cur); cur = null; close(); inTry = false;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^## /.test(line)) { finish(); const title = strip(line.slice(3)); devs = /^For developers$/i.test(title); section = devs ? null : { title, ids: [] }; if (section) sections.push(section); continue; }
    if (/^### /.test(line)) {
      finish();
      if (devs || !section) continue;
      const title = strip(line.slice(4)); const meta = /^<!-- help /.test(lines[i + 1] || '') ? attrs(lines[++i]) : null;
      if (!meta || !meta.id) throw new Error('"' + title + '" has no <!-- help id=".." --> line under it');
      if (seen.has(meta.id)) throw new Error('two topics are "' + meta.id + '"'); seen.add(meta.id);
      const ws = (meta.ws || 'all').split(/\s*,\s*/).filter(Boolean);
      for (const w of ws) if (w !== 'all' && !WORKSPACES.includes(w)) throw new Error('"' + title + '": no workspace "' + w + '"');
      cur = { id: meta.id, title, section: section.title, context: ws.includes('all') ? [] : ws, keywords: (meta.keys || '').split(/\s*,\s*/).filter(Boolean), blocks: [], tryThis: [], text: '' };
      section.ids.push(meta.id); continue;
    }
    if (!cur) continue;
    if (/^Try this:\s*$/.test(line)) { close(); inTry = true; continue; }
    if (inTry) { const m = /^- (.+)$/.exec(line); if (m) cur.tryThis.push(strip(m[1])); else if (/^\s{2,}\S/.test(line) && cur.tryThis.length) cur.tryThis[cur.tryThis.length - 1] += ' ' + strip(line); continue; }
    if (!line.trim()) { close(); continue; }
    let m;
    if ((m = /^\|(.+)\|\s*$/.exec(line))) {
      const cells = m[1].split('|').map(strip);
      if (cells.every((c) => /^-+$/.test(c))) continue;
      if (!block || !block.table) { block = { table: [] }; cur.blocks.push(block); }
      block.table.push(cells); continue;
    }
    if ((m = /^- (.+)$/.exec(line))) { if (!block || !block.ul) { block = { ul: [] }; cur.blocks.push(block); } block.ul.push(strip(m[1])); continue; }
    if ((m = /^\d+\. (.+)$/.exec(line))) { if (!block || !block.ol) { block = { ol: [] }; cur.blocks.push(block); } block.ol.push(strip(m[1])); continue; }
    if (/^\s{2,}\S/.test(line) && block && (block.ul || block.ol)) { const l = block.ul || block.ol; l[l.length - 1] = strip(l[l.length - 1] + ' ' + line); continue; }
    if (block && block.p != null) { block.p = strip(block.p + ' ' + line); continue; }
    block = { p: strip(line) }; cur.blocks.push(block);
  }
  finish();
  if (!entries.length) throw new Error('no help topics in the guide');
  return { sections: sections.filter((s) => s.ids.length), entries };
}

export function packText(md) {
  const { sections, entries } = parse(md);
  const data = { source: GUIDE, workspaces: WORKSPACES, sections, entries: entries.map(({ section, ...e }) => e), synonyms: SYNONYMS };
  return '/* GENERATED by harness/amazing3d/help-pack.mjs from ' + GUIDE + '. Do not edit: change the guide and run it again\n' +
    ' * (the kit selftest fails when this file is behind the guide). Amazing3D\'s help topics for How to Use and its Ask box\n' +
    ' * (Avalon, harness/amazing3d/help/): data only, no network, no storage. */\n' +
    '(function (root) { \'use strict\'; root.A3DHelpPack = ' + JSON.stringify(data, null, 1) + '; })(typeof window !== \'undefined\' ? window : globalThis);\n';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const md = fs.readFileSync(path.join(ROOT, GUIDE), 'utf8');
  const out = packText(md);
  const file = path.join(ROOT, PACK);
  if (process.argv.includes('--check')) {
    const have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (have !== out) { console.error('amazing3d help pack: ' + PACK + ' is behind ' + GUIDE + '; run node harness/amazing3d/help-pack.mjs'); process.exit(1); }
    console.log('amazing3d help pack: current (' + parse(md).entries.length + ' topics)');
  } else {
    fs.writeFileSync(file, out);
    console.log('amazing3d help pack: wrote ' + PACK + ' (' + parse(md).entries.length + ' topics)');
  }
}
