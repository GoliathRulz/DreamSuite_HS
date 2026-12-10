// harness/amazing3d/desk.mjs - THE AMAZING3D RULES DESK: every 3D rule the Character Rig Kit has paid for, searchable,
// and the art audit's own verdict on an audit you paste. Zero dependencies; reads only its own folder.
//
//   node harness/amazing3d/desk.mjs find <words> [--kind character] [--area <area>] [--tag <tag>]   rules that match
//   node harness/amazing3d/desk.mjs rule <id>                                                   one rule
//   node harness/amazing3d/desk.mjs checklist                                                   the build checklist
//   node harness/amazing3d/desk.mjs audit <audit.json>                                          the audit's verdict
//   node harness/amazing3d/desk.mjs version                                                     where the rules came from
//
// The Admin's Amazing3D tile calls the same functions (harness/admin/server.mjs). npm run harness:3d runs this file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { auditCheck, AUDIT_VIEWS, AUDIT_PARTS } from './artaudit.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const AUDIT_MAX_BYTES = 128 * 1024;
let cache = null;

/** The rules file, read once: { count, kinds, rows, checklist }. */
export function load() {
  if (!cache) cache = JSON.parse(fs.readFileSync(path.join(HERE, 'rules.json'), 'utf8'));
  return cache;
}

/** Where the rules, the audit and the engine came from (source.json). */
export function source() { return JSON.parse(fs.readFileSync(path.join(HERE, 'source.json'), 'utf8')); }

/** The areas, kinds and tags a search may name. */
export function lists() {
  const r = load();
  const set = (f) => [...new Set(r.rows.flatMap(f))].sort();
  return { kinds: r.kinds, areas: set((x) => [x.area]), tags: set((x) => x.tags) };
}

/** Rules matching every word (in id, title, area, tags, topics), and the kind, area or tag when given; best first. */
export function find(words, opt = {}) {
  const r = load();
  const ws = String(words || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 12);
  const out = [];
  for (const row of r.rows) {
    if (opt.kind && !(row.kinds.includes(opt.kind) || row.kinds.includes('any'))) continue;
    if (opt.area && row.area !== opt.area) continue;
    if (opt.tag && !row.tags.includes(opt.tag)) continue;
    const hay = [row.id, row.title, row.area].concat(row.tags, row.topics).join(' ').toLowerCase();
    let score = 0;
    for (const w of ws) { if (!hay.includes(w)) { score = -1; break; } score += row.title.toLowerCase().includes(w) ? 2 : 1; }
    if (score >= 0) out.push([score, row]);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out.map((x) => x[1]).slice(0, opt.limit || 50);
}

/** One rule by id, or null. */
export function rule(id) { return load().rows.find((x) => x.id === String(id).toUpperCase()) || null; }

/** The build checklist: { rules, steps }. */
export function checklist() { return load().checklist; }

/** The art audit's verdict on an audit (an object, or its JSON text up to 128 KB): { ok, verdict, fails, open }. */
export function audit(input) {
  let a = input;
  if (typeof input === 'string') {
    if (Buffer.byteLength(input) > AUDIT_MAX_BYTES) return { ok: false, reason: 'too-big' };
    try { a = JSON.parse(input); } catch { return { ok: false, reason: 'not-json' }; }
  }
  if (!a || typeof a !== 'object' || Array.isArray(a)) return { ok: false, reason: 'not-an-audit' };
  let r;
  try { r = auditCheck(a); } catch (err) { return { ok: false, reason: 'not-an-audit', detail: String(err.message).slice(0, 200) }; }
  return { ok: true, result: r, views: AUDIT_VIEWS, parts: AUDIT_PARTS };
}

function line(x) { return x.id + '  ' + x.title + '  [' + x.area + (x.held ? '; held by ' + x.held : '') + ']'; }

export function main(argv = process.argv.slice(2)) {
  const [cmd, ...rest] = argv;
  const opt = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
  const words = rest.filter((x, i) => !x.startsWith('--') && !(i > 0 && rest[i - 1].startsWith('--'))).join(' ');
  if (cmd === 'find') { const hits = find(words, { kind: opt('--kind'), area: opt('--area'), tag: opt('--tag') }); hits.forEach((x) => console.log(line(x))); console.log(hits.length + ' of ' + load().count + ' rules'); return 0; }
  if (cmd === 'rule') { const x = rule(words); if (!x) { console.error('no rule ' + words); return 1; } console.log(JSON.stringify(x, null, 2)); return 0; }
  if (cmd === 'checklist') { const c = checklist(); c.steps.forEach((s) => console.log(s.n + '. ' + (s.title ? s.title + ': ' : '') + s.text)); return 0; }
  if (cmd === 'audit') { const r = audit(fs.readFileSync(words, 'utf8')); console.log(JSON.stringify(r.ok ? r.result : r, null, 2)); return r.ok ? 0 : 1; }
  if (cmd === 'version') { console.log(JSON.stringify(source(), null, 2)); return 0; }
  console.error('use: find <words> | rule <id> | checklist | audit <file.json> | version');
  return 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.exitCode = main();
