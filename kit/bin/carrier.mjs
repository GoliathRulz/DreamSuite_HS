// Flow: Evaluate proposed groups of changes for conflicts before merging.
// Works with: ./config.mjs, ./carrier-settings.mjs.
// harness/bin/carrier.mjs - CARRIERS (LESSONS.md P-43): pull requests that are ready land together as one carrier,
// named
// in order (Carrier A, B ... Z, AA, AB ...), with every conflict settled when the carrier is made, not when its turn
// comes, and checked tight before its label. Ported from the proving ground's merge line (its merge-plan and
// verify-batch tools, tools/harness-kit/SOURCES.md). Group related requests and resolve conflicts
// before the combined change enters the merge queue.
//
//   node harness/bin/carrier.mjs plan 12 14 15 [--alone 14] [--json] [--no-fetch]
//        the pull requests in the line's order: each one's trial merge with the default branch (clean, or the files
//        that conflict), the stacks (one head inside a later one: the later carries it), the files more than one
//        changes, and the carriers the rules allow, each with its next name
//   node harness/bin/carrier.mjs verify <carrier branch or commit> 12 14 15 [--json]
//        TIGHT or LOOSE: the newest default branch and every carried pull request's current head are inside the
//        carrier, no conflict markers were added, and no new file is added twice
//   node harness/bin/carrier.mjs name [--json]
//        the next carrier's name, from the default branch's history ("Carrier X: ...") and the carrier-x branches
//
// A carrier holds pull requests that sit next to each other in the order, up to batchMax (5), when each merges onto
// the default branch cleanly, their trial merge one after another onto it is clean (apart from the settled-once
// files, settled by hand once per carrier), and none changes how the gate runs (the key files, P-4: a change there
// lands alone, so a red points at one change). A pull request named with --alone lands alone. A shared file rides
// when the combined trial merge is clean; the carrier's own full precheck on the combined head is what proves them
// together, before its label (P-36's green receipt).
//
// It reads git only: it fetches the heads into refs/carrier/pr/N, merges nothing onto a branch, pushes nothing and
// writes no file in the working tree (a trial merge's commit is an object no branch points at). Settings:
// harness.config.json "carrier": { "batchMax": 5, "settledOnce": ["CHANGELOG.md"], "prRef": "refs/pull/{n}/head",
// "remote": "origin" }.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT, loadConfig, keyFiles } from './config.mjs';

import { BATCH_MAX, settingsOf } from './carrier-settings.mjs';

export { BATCH_MAX, settingsOf };
// Valid positive pull request numbers for grouping.
const PR = /^[1-9][0-9]{0,6}$/;

/** The n-th carrier's name, from 0: A ... Z, then AA, AB ... AZ, BA ... (as the proving ground's line went on after
 * Z). */
export function carrierName(n) {
  let s = ''; let x = n + 1;
  while (x > 0) { const r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); }
  return s;
}

/** The number of a carrier's name (A = 0), or -1 when it is not one. */
export function nameIndex(name) {
  if (!/^[A-Z]{1,3}$/.test(name)) return -1;
  let x = 0; for (const ch of name) x = x * 26 + (ch.charCodeAt(0) - 64);
  return x - 1;
}

/** The next carrier's name after every one named in these commit subjects and branch names. */
export function nextName(subjects, branches) {
  let top = -1;
  for (const s of subjects || []) { const m = /^Carrier ([A-Z]{1,3})\b/.exec(s); if (m) top = Math.max(top, nameIndex(m[1])); }
  for (const b of branches || []) { const m = /(?:^|\/)carrier-([a-z]{1,3})(?:-|$)/.exec(b); if (m) top = Math.max(top, nameIndex(m[1].toUpperCase())); }
  return carrierName(top + 1);
}

/** True when a repository path matches a glob: * within a folder, ** across folders. */
export function matches(file, glob) {
  const re = new RegExp('^' + glob.split('**').map((p) => p.split('*').map((q) => q.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*') + '$');
  return re.test(file);
}

/**
 * The carriers the rules allow, in the line's order. prs: [{ n, files, clean, gate, stackedIn }], where clean says its
 * own trial merge onto the default branch is clean (settled-once conflicts aside), gate that it changes how the gate
 * runs, and stackedIn the later pull request that carries it as a stack. combine(list) says whether their trial merge
 * one after another is clean. Returns [{ prs, alone, why, shares }].
 */
export function batches(prs, o) {
  const max = (o && o.batchMax) || BATCH_MAX; const alone = new Set((o && o.alone) || []);
  const combine = (o && o.combine) || (() => true);
  const out = []; let cur = null;
  const close = () => { if (cur) { out.push(cur); cur = null; } };
  for (const p of prs) {
    if (p.stackedIn) continue; // rides inside the pull request that carries it
    const why = alone.has(p.n) ? 'asked to land alone' : p.gate ? 'changes how the gate runs' : !p.clean ? 'conflicts with the default branch: fix it first' : null;
    if (why) { close(); out.push({ prs: [p.n], alone: true, why, shares: [] }); continue; }
    if (cur && cur.prs.length < max && combine([...cur.prs, p.n])) { cur.prs.push(p.n); continue; }
    close(); cur = { prs: [p.n], alone: false, why: null, shares: [] };
  }
  close();
  const filesOf = new Map(prs.map((p) => [p.n, p.files || []]));
  for (const b of out) {
    const seen = new Map();
    for (const n of b.prs) for (const f of filesOf.get(n) || []) seen.set(f, (seen.get(f) || 0) + 1);
    b.shares = [...seen].filter(([, k]) => k > 1).map(([f]) => f).sort();
  }
  return out;
}

/** Runs git in the repository and returns { ok, out, code }. */
function git(args, root) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, out: (r.stdout || '').trim(), code: r.status, err: (r.stderr || '').trim() };
}

/** A trial merge of `head` onto `base` in memory: the tree's commit (or null) and the files that conflict. */
function trial(base, head, root) {
  const r = git(['merge-tree', '--write-tree', '--name-only', '--no-messages', base, head], root);
  if (r.code !== 0 && r.code !== 1) throw new Error('git merge-tree failed (git 2.38 or newer is needed): ' + r.err);
  const lines = r.out.split('\n').filter(Boolean);
  const tree = lines.shift();
  const conflicts = r.code === 1 ? lines : [];
  const c = git(['commit-tree', tree, '-p', base, '-p', head, '-m', 'carrier trial'], root);
  return { commit: c.ok ? c.out : null, conflicts };
}

/** The settled-once files left out of a conflict list. */
function hard(conflicts, settled) { return conflicts.filter((f) => !settled.some((g) => matches(f, g))); }

/** True when package.json changed outside its "scripts" between two commits (a scripts-only change is not a gate
 * change). */
function packageOutsideScripts(base, head, root) {
  const read = (c) => { const r = git(['show', c + ':package.json'], root); if (!r.ok) return null; try { const j = JSON.parse(r.out); delete j.scripts; return JSON.stringify(j); } catch { return 'unreadable'; } };
  return read(base) !== read(head);
}

/** Fetches the default branch and each pull request's head; returns the base commit and each head. */
function fetchAll(nums, s, branch, root, noFetch) {
  if (!noFetch) {
    const specs = ['+refs/heads/' + branch + ':refs/carrier/base', ...nums.map((n) => '+' + s.prRef.replace('{n}', n) + ':refs/carrier/pr/' + n)];
    const f = git(['fetch', '-q', s.remote, ...specs], root);
    if (!f.ok) throw new Error('git fetch failed: ' + f.err);
  }
  const base = git(['rev-parse', 'refs/carrier/base'], root);
  if (!base.ok) throw new Error('no fetched default branch: run without --no-fetch');
  const heads = new Map();
  for (const n of nums) { const h = git(['rev-parse', 'refs/carrier/pr/' + n], root); if (!h.ok) throw new Error('#' + n + ' has no fetched head'); heads.set(n, h.out); }
  return { base: base.out, heads };
}

/** The plan for these pull requests in this order (see the file's head). */
export function plan(nums, o) {
  const root = o.root || ROOT; const cfg = o.config; const { settings: s } = settingsOf(cfg.carrier);
  const branch = cfg.defaultBranch || 'main';
  const { base, heads } = fetchAll(nums, s, branch, root, o.noFetch);
  const keys = keyFiles(cfg).filter((f) => f !== 'package.json');
  const prs = nums.map((n) => {
    const head = heads.get(n);
    const mb = git(['merge-base', base, head], root).out;
    const files = git(['diff', '--name-only', mb, head], root).out.split('\n').filter(Boolean);
    const t = trial(base, head, root);
    const gateFiles = files.filter((f) => keys.includes(f));
    if (files.includes('package.json') && packageOutsideScripts(mb, head, root)) gateFiles.push('package.json (outside its scripts)');
    return { n, head, files, conflicts: t.conflicts, clean: hard(t.conflicts, s.settledOnce).length === 0, gate: gateFiles.length > 0, gateFiles, stackedIn: null };
  });
  for (const a of prs) for (const b of prs) {
    if (a === b || nums.indexOf(b.n) < nums.indexOf(a.n)) continue;
    if (!git(['merge-base', '--is-ancestor', a.head, base], root).ok && git(['merge-base', '--is-ancestor', a.head, b.head], root).ok) { a.stackedIn = b.n; break; }
  }
  const memo = new Map();
  const combine = (list) => {
    const k = list.join(','); if (memo.has(k)) return memo.get(k);
    let at = base; let ok = true;
    for (const n of list) { const t = trial(at, heads.get(n), root); if (!t.commit || hard(t.conflicts, s.settledOnce).length) { ok = false; break; } at = t.commit; }
    memo.set(k, ok); return ok;
  };
  const shared = new Map();
  for (const p of prs) for (const f of p.files) shared.set(f, [...(shared.get(f) || []), p.n]);
  const subjects = git(['log', '--format=%s', '-n', '2000', base], root).out.split('\n');
  const branches = git(['ls-remote', '--heads', s.remote], root).out.split('\n').map((l) => l.split('\t')[1] || '');
  const first = nextName(subjects, branches);
  const list = batches(prs, { batchMax: s.batchMax, alone: o.alone || [], combine });
  let k = nameIndex(first);
  for (const b of list) b.name = b.alone ? null : carrierName(k++);
  return { base, settings: s, prs: prs.map(({ head, ...p }) => ({ ...p, head: head.slice(0, 12) })),
    shared: [...shared].filter(([, ns]) => ns.length > 1).map(([file, ns]) => ({ file, prs: ns })), carriers: list, next: first };
}

/** TIGHT or LOOSE for a carrier: what is inside it and what is not (see the file's head). */
export function verify(carrier, nums, o) {
  const root = o.root || ROOT; const cfg = o.config; const { settings: s } = settingsOf(cfg.carrier);
  const branch = cfg.defaultBranch || 'main';
  const { base, heads } = fetchAll(nums, s, branch, root, o.noFetch);
  const head = git(['rev-parse', carrier], root);
  if (!head.ok) throw new Error(carrier + ' is not a branch or commit here');
  const H = head.out; const lines = []; let tight = true;
  const say = (ok, words) => { lines.push({ ok, words }); if (!ok) tight = false; };
  say(git(['merge-base', '--is-ancestor', base, H], root).ok, 'the newest ' + branch + ' (' + base.slice(0, 9) + ') is inside');
  for (const n of nums) say(git(['merge-base', '--is-ancestor', heads.get(n), H], root).ok, '#' + n + ' at ' + heads.get(n).slice(0, 9) + ' is inside');
  const added = git(['diff', base, H], root).out.split('\n').filter((l) => /^\+(<<<<<<< |>>>>>>> |=======$)/.test(l)).length;
  say(added === 0, added ? added + ' conflict-marker lines were added' : 'no conflict markers were added');
  const news = git(['diff', '--name-only', '--diff-filter=A', base, H], root).out.split('\n').filter(Boolean).map((f) => path.posix.basename(f));
  const dup = [...new Set(news.filter((f, i) => news.indexOf(f) !== i))];
  say(dup.length === 0, dup.length ? 'new files with the same name twice: ' + dup.join(', ') : 'no new file name is added twice');
  return { carrier: H, tight, lines };
}

/** Reads the command line and prints the answer. */
async function main(argv) {
  const cmd = argv[0]; const json = argv.includes('--json'); const noFetch = argv.includes('--no-fetch');
  const alone = []; const nums = []; let target = null;
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json' || a === '--no-fetch') continue;
    if (a === '--alone') { const n = argv[++i]; if (!PR.test(n || '')) throw new Error('--alone takes a pull request number'); alone.push(Number(n)); continue; }
    if (cmd === 'verify' && target === null) { if (!/^[A-Za-z0-9._/-]{1,200}$/.test(a) || a.startsWith('-')) throw new Error('verify takes a branch or commit first'); target = a; continue; }
    if (!PR.test(a)) throw new Error('not a pull request number: ' + a);
    nums.push(Number(a));
  }
  const config = loadConfig();
  if (cmd === 'name') {
    const s = settingsOf(config.carrier).settings;
    const subjects = git(['log', '--format=%s', '-n', '2000', 'HEAD'], ROOT).out.split('\n');
    const branches = git(['ls-remote', '--heads', s.remote], ROOT).out.split('\n').map((l) => l.split('\t')[1] || '');
    const name = nextName(subjects, branches);
    console.log(json ? JSON.stringify({ next: name }) : 'The next carrier is Carrier ' + name + '.');
    return 0;
  }
  if (!nums.length) throw new Error('name the pull requests, in the line\'s order');
  if (cmd === 'plan') {
    const p = plan(nums, { config, alone, noFetch });
    if (json) { console.log(JSON.stringify(p)); return 0; }
    console.log('Trial merges onto ' + (config.defaultBranch || 'main') + ' (' + p.base.slice(0, 9) + '):');
    for (const x of p.prs) console.log('  #' + x.n + ': ' + (x.stackedIn ? 'stacked inside #' + x.stackedIn : x.clean ? 'clean' : 'conflicts in ' + x.conflicts.join(', ')) + (x.gate ? '; changes how the gate runs (' + x.gateFiles.join(', ') + ')' : ''));
    if (p.shared.length) console.log('Files more than one changes: ' + p.shared.map((x) => x.file + ' (' + x.prs.map((n) => '#' + n).join(', ') + ')').join('; '));
    console.log('Carriers:');
    for (const b of p.carriers) console.log('  ' + (b.alone ? '#' + b.prs[0] + ' alone: ' + b.why : 'Carrier ' + b.name + ': ' + b.prs.map((n) => '#' + n).join(', ') + (b.shares.length ? ' (shares ' + b.shares.join(', ') + ')' : '')));
    console.log('Settle every conflict now, merge the carried heads in this order, run the full precheck on the combined head, then verify (P-43).');
    return 0;
  }
  if (cmd === 'verify') {
    if (!target) throw new Error('verify takes the carrier branch or commit first');
    const v = verify(target, nums, { config, noFetch });
    if (json) console.log(JSON.stringify(v));
    else { for (const l of v.lines) console.log((l.ok ? 'ok    ' : 'FAIL  ') + l.words); console.log(v.tight ? 'TIGHT' : 'LOOSE: fix each FAIL before the label'); }
    return v.tight ? 0 : 1;
  }
  throw new Error('use plan, verify or name');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (err) => { console.error('[carrier] ' + err.message); process.exit(2); });
}
