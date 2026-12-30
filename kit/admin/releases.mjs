// Flow: Parse dated sections from project notes and extract changes for the release list.
// Works with: the administrative dashboard and project state.
// harness/admin/releases.mjs - MAJOR RELEASES (CHANNELS.md 2c, rule P-35): the release notes the project already
// writes,
// read by the Admin (/releases.html), never a second copy. Each major release: its title, its date, what changed for
// users, what a returning user is shown, why it counts as major, the pull requests and channels it carries.
//
// THE FILES: harness.config.json "releases": { "file": "RELEASE_NOTES.md", "changes": "docs/changes" } (both optional;
// these are the defaults, and the changes folder is read only when it exists). A change file holds its release notes
// under a line `<!-- release notes -->` (and its handoff under `<!-- handoff -->`), so each pull request writes a new
// file and the shared log never conflicts (rule P-19); they read as if folded in, newest first.
//
// A section heading accepts YYYY-MM-DD before the title or in parentheses after it. It is MAJOR when it says
// so (`- **Major:** yes`), when its `- **While You Were Out:**` (or `- **Returning users:**`) line is anything but
// "none" or "no ...", when it names a new version of the kit (`Harness Kit 2.4.0`), or when it migrates data (a
// `- **Migration:**` line, or "migrate" in its title); `- **Major:** no` keeps it minor. `- **For users:**` (or
// `- **For players:**`) is the line for users; `- **Channel:** ch-0123abcd` names its channels.
import fs from 'node:fs';
import path from 'node:path';

// Number of recent releases offered for review.
export const MAX_RELEASES = 60;
// Text budget for release summaries.
const MAX_TEXT = 600;
// Byte limit when reading release notes.
const MAX_FILE = 4 * 1024 * 1024;
// Maximum changes included per release.
const MAX_CHANGES = 400;
// Pattern for headings beginning with the release date.
const HEAD_ISO_FIRST = /^## (\d{4}-\d{2}-\d{2}):?\s+(.*\S)\s*$/;
// Pattern for headings ending with a parenthesized date.
const HEAD_DATE_LAST = /^## (.*\S)\s+\((\d{4}-\d{2}-\d{2})\b[^()]*\)\s*$/;
// Matcher for labelled entries in a release.
const LINE = (name) => new RegExp('^- \\*\\*(?:' + name + '):\\*\\*\\s*(.*)$', 'i');
// Allowed identifier for channel references.
const CHANNEL_ID = /\bch-[0-9a-f]{8}\b/g;
// Markers delimiting release sections in shared documents.
const MARK = /^<!-- (release notes|handoff) -->[ \t]*$/;
// Relative path syntax for locating release notes.
export const SAFE_REL = /^[A-Za-z0-9._-][A-Za-z0-9._/-]{0,200}$/;

// Convert release markup to readable plain text.
function plain(md) {
  return String(md || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/`+([^`]*)`+/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}
const clip = (t, max) => (t.length <= max ? t : t.slice(0, max - 3).replace(/\s+\S*$/, '') + '...');
// Extract an individual change from a list item.
function bullet(lines, i) {
  let out = lines[i];
  for (let j = i + 1; j < lines.length && /^\s{2,}\S/.test(lines[j]); j++) out += ' ' + lines[j].trim();
  return out;
}

/** Every dated section in `markdown`: [{ title, date, users, returning, major, why, prs, channels, kit }], in order. */
export function parseReleases(markdown) {
  const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let cur = null;
  const close = () => { if (cur) { finish(cur); out.push(cur); } cur = null; };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^## /.test(l)) {
      close();
      let m = HEAD_ISO_FIRST.exec(l), title, date;
      if (m) { date = m[1]; title = m[2]; } else if ((m = HEAD_DATE_LAST.exec(l))) { title = m[1]; date = m[2]; } else continue;
      cur = { title: plain(title), date, head: l, body: [], users: '', returning: '', majorSaid: null, migration: false, channels: [] };
      continue;
    }
    if (!cur) continue;
    cur.body.push(l);
    let m;
    if (LINE('For users|For players').test(l)) cur.users = clip(plain(bullet(lines, i).replace(LINE('For users|For players'), '$1')), MAX_TEXT);
    else if ((m = LINE('While You Were Out|Returning users').exec(l))) cur.returning = clip(plain(bullet(lines, i).replace(LINE('While You Were Out|Returning users'), '$1')), MAX_TEXT);
    else if ((m = LINE('Major').exec(l))) cur.majorSaid = /^(yes|true|major)\b/i.test(m[1].trim());
    else if (LINE('Migration').test(l)) cur.migration = true;
    else if ((m = LINE('Channels?').exec(l))) cur.channels.push(...(m[1].match(CHANNEL_ID) || []));
  }
  close();
  return out;
}

// Commit the collected changes for one release.
function finish(r) {
  const all = r.head + '\n' + r.body.join('\n');
  const kit = (/\bHarness Kit (\d+\.\d+\.\d+)\b/.exec(all) || [])[1] || null;
  const migration = r.migration || /\bmigrat(e|es|ion)\b/i.test(r.title);
  const changesUse = !!r.returning && !/^(none|no)\b/i.test(r.returning);
  const why = [];
  if (r.majorSaid === true) why.push('called major');
  if (changesUse) why.push('changes what users see or do');
  if (kit) why.push('Harness Kit ' + kit);
  if (migration) why.push('migrates data');
  r.major = r.majorSaid === false ? false : why.length > 0;
  r.why = r.majorSaid === false ? ['called minor'] : why;
  r.kit = kit;
  r.prs = [...new Set((all.match(/(?:^|[^\w&])#(\d{1,6})\b/g) || []).map((x) => Number(x.replace(/\D/g, ''))))].slice(0, 20);
  r.channels = [...new Set(r.channels)];
  delete r.body; delete r.head; delete r.majorSaid; delete r.migration;
}

/** A change file's release notes part ('' when it has none). */
export function releasePart(textIn) {
  const out = [];
  let at = null;
  for (const line of String(textIn || '').replace(/\r\n?/g, '\n').split('\n')) {
    const m = MARK.exec(line);
    if (m) { at = m[1]; continue; }
    if (at === 'release notes') out.push(line);
  }
  return out.join('\n').trim();
}

/** The page's view: { major: [newest MAX_RELEASES], minor: count, total }, newest first by date. */
export function releasesView(markdown) {
  const all = parseReleases(markdown).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const major = all.filter((r) => r.major);
  return { major: major.slice(0, MAX_RELEASES), minor: all.length - major.length, total: all.length };
}

/** The settings, checked: a path outside the repository, or of the wrong shape, keeps its default and says so. */
export function settingsOf(raw) {
  const out = { file: 'RELEASE_NOTES.md', changes: 'docs/changes' }; const problems = [];
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  for (const k of ['file', 'changes']) {
    if (r[k] == null) continue;
    if (typeof r[k] === 'string' && SAFE_REL.test(r[k]) && !r[k].split('/').includes('..') && !r[k].startsWith('.git')) out[k] = r[k];
    else problems.push('releases.' + k + ': a plain path inside the repository');
  }
  return { settings: out, problems };
}

/** A reader over the repository's notes, read again when a file changed (by its size and time). () => view. */
export function createReleases(root, raw) {
  const { settings } = settingsOf(raw);
  const file = path.join(root, settings.file), dir = path.join(root, settings.changes);
  let key = null, cached = null;
  const stamp = (f) => { try { const s = fs.statSync(f); return s.size + ':' + s.mtimeMs; } catch (err) { return '-'; } };
  return function read() {
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => /\.md$/.test(n) && n !== 'README.md').sort().slice(0, MAX_CHANGES); } catch (err) { names = []; }
    const k = stamp(file) + '|' + names.map((n) => n + '=' + stamp(path.join(dir, n))).join(',');
    if (k === key && cached) return cached;
    const read1 = (f) => { try { const s = fs.statSync(f); return s.isFile() && s.size <= MAX_FILE ? fs.readFileSync(f, 'utf8') : ''; } catch (err) { return ''; } };
    const parts = names.map((n) => releasePart(read1(path.join(dir, n)))).filter(Boolean);
    cached = Object.assign(releasesView(parts.join('\n\n') + '\n\n' + read1(file)), { file: settings.file, changes: settings.changes });
    key = k;
    return cached;
  };
}
