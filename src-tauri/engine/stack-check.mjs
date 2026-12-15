// stack-check.mjs - the mission's stack check (Missions doc, "Adding new tech", step 4 "Held by the harness"): fails
// when the project's files use tech outside the platform's catalogue, tech its mission card does not list, or a version
// other than the one the card pins. DreamSuite writes this file into the mission as .dreamsuite/stack-check.mjs, with
// .dreamsuite/catalogue.json (the catalogue plus tech approved through the new-tech path), whenever the owner saves the
// stack; the harness runs it as the suite check:stack on every precheck and gate.
//
//   node .dreamsuite/stack-check.mjs            the check (exit 0 pass, 1 fail)
//   node .dreamsuite/stack-check.mjs --install  adds check:stack to package.json and harness.config.json
//   node .dreamsuite/stack-check.mjs --list     prints what the files name, as JSON (the app's tests compare it)
//
// It reads only small plain files in the mission folder (no link, at most 256 KB each), runs nothing and calls no
// network. Its rules match src-tauri/src/stack.rs detect(), which a Rust test holds.
// Flow: lib.rs mission_stack_save writes it and runs --install; the kit's precheck runs it as check:stack.
// Works with: src-tauri/src/stack.rs (detect), src-tauri/src/missions.rs (the card), lib.rs (stack_check_files).
import fs from 'node:fs';
import path from 'node:path';

const dir = process.cwd();
const arg = process.argv[2] || '';

// Reads a small plain file inside the mission, never through a link and never over 256 KB; null otherwise.
function small(rel) {
  try {
    const f = path.join(dir, rel);
    const st = fs.lstatSync(f);
    if (!st.isFile() || st.size > 256 * 1024) return null;
    return fs.readFileSync(f, 'utf8');
  } catch (err) {
    return null;
  }
}

// True when a relative path is a real folder (no link).
function realDir(rel) {
  try {
    return fs.lstatSync(path.join(dir, rel)).isDirectory();
  } catch (err) {
    return false;
  }
}

// Lists the tech the project's files name, first file wins, in the same order as stack.rs detect().
function detect() {
  const out = [];
  const add = (id, version, file) => {
    if (!out.some((f) => f.id === id)) out.push({ id, version: String(version || '').trim(), found_in: file });
  };
  const pj = small('package.json');
  if (pj !== null) {
    let j = {};
    try {
      j = JSON.parse(pj);
    } catch (err) {
      j = {};
    }
    add('node', j.engines && typeof j.engines.node === 'string' ? j.engines.node : '', 'package.json');
    const known = [
      ['three', 'threejs'],
      ['pg', 'postgresql'],
      ['postgres', 'postgresql'],
      ['resend', 'resend'],
      ['@tauri-apps/api', 'tauri'],
      ['@tauri-apps/cli', 'tauri'],
      ['react', 'React'],
      ['vite', 'Vite'],
      ['next', 'Next.js'],
      ['express', 'Express'],
      ['fastify', 'Fastify'],
      ['better-sqlite3', 'SQLite'],
      ['mongodb', 'MongoDB'],
      ['mysql2', 'MySQL'],
    ];
    for (const d of ['dependencies', 'devDependencies']) {
      const map = j[d] && typeof j[d] === 'object' && !Array.isArray(j[d]) ? j[d] : null;
      if (!map) continue;
      for (const [pkg, id] of known) if (typeof map[pkg] === 'string') add(id, map[pkg], 'package.json');
    }
  }
  const tauriToml = small('src-tauri/Cargo.toml');
  const cargo = tauriToml !== null ? tauriToml : small('Cargo.toml');
  if (cargo !== null) {
    const file = fs.existsSync(path.join(dir, 'src-tauri', 'Cargo.toml')) ? 'src-tauri/Cargo.toml' : 'Cargo.toml';
    add('rust', '', file);
    const l = cargo.split('\n').find((x) => x.trimStart().startsWith('tauri ') || x.trimStart().startsWith('tauri='));
    if (l !== undefined) add('tauri', l.split('"')[1] || '', file);
  }
  const req = small('requirements.txt');
  const py =
    req !== null
      ? ['requirements.txt', req]
      : small('pyproject.toml') !== null
        ? ['pyproject.toml', small('pyproject.toml')]
        : null;
  if (py) {
    add('Python', '', py[0]);
    const low = py[1].toLowerCase();
    for (const [pkg, id] of [
      ['django', 'Django'],
      ['flask', 'Flask'],
      ['fastapi', 'FastAPI'],
      ['psycopg', 'postgresql'],
    ])
      if (low.includes(pkg)) add(id, '', py[0]);
  }
  const gomod = small('go.mod');
  if (gomod !== null) {
    const v = gomod
      .split('\n')
      .map((x) => x.replace(/\r$/, ''))
      .find((x) => x.startsWith('go '));
    add('Go', v ? v.slice(3) : '', 'go.mod');
  }
  const docker = small('Dockerfile');
  if (docker !== null) {
    add('Docker', '', 'Dockerfile');
    const l = docker.split('\n').find((x) => x.toLowerCase().startsWith('from node:'));
    if (l !== undefined) add('node', l.slice(10).split(/[- ]/)[0], 'Dockerfile');
  }
  if (small('render.yaml') !== null) add('render', '', 'render.yaml');
  if (realDir('.github/workflows')) add('github-actions', '', '.github/workflows');
  return out;
}

// The name the app gives approved tech: lower case, runs of other characters as one dash (missions.rs slug).
function slug(s) {
  return String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 32)
    .replace(/-+$/, '');
}

// Reads one of the mission's .dreamsuite files as JSON, or stops the check with a plain reason.
function readCard(name) {
  const t = small(path.join('.dreamsuite', name));
  if (t === null) {
    console.log(
      '[check:stack] FAIL: .dreamsuite/' + name + ' is missing. Save the stack in DreamSuite (Missions, Stack).',
    );
    process.exit(1);
  }
  try {
    return JSON.parse(t);
  } catch (err) {
    console.log('[check:stack] FAIL: .dreamsuite/' + name + ' does not read as JSON.');
    process.exit(1);
  }
}

// Adds check:stack to package.json's scripts and harness.config.json's suites, keeping each file's order and indent.
function install() {
  const did = [];
  for (const [file, edit] of [
    [
      'package.json',
      (j) => {
        j.scripts = j.scripts || {};
        if (j.scripts['check:stack']) return false;
        j.scripts['check:stack'] = 'node .dreamsuite/stack-check.mjs';
        return true;
      },
    ],
    [
      'harness.config.json',
      (j) => {
        if (!Array.isArray(j.suites) || j.suites.includes('check:stack')) return false;
        j.suites.push('check:stack');
        return true;
      },
    ],
  ]) {
    const t = small(file);
    if (t === null) continue;
    let j;
    try {
      j = JSON.parse(t);
    } catch (err) {
      continue;
    }
    if (!edit(j)) continue;
    const indent = (/\n([ \t]+)"/.exec(t) || [])[1] || '  ';
    fs.writeFileSync(path.join(dir, file), JSON.stringify(j, null, indent) + (t.endsWith('\n') ? '\n' : ''));
    did.push(file);
  }
  console.log(JSON.stringify({ did }));
}

if (arg === '--list') {
  console.log(JSON.stringify(detect()));
  process.exit(0);
}
if (arg === '--install') {
  install();
  process.exit(0);
}

const card = readCard('mission.json');
const cat = readCard('catalogue.json');
const allowed = new Set((Array.isArray(cat.allowed) ? cat.allowed : []).map(String));
const onCard = new Map(
  (Array.isArray(card.stack) ? card.stack : []).map((i) => [String(i.id), String(i.version || '')]),
);
const fails = [];
for (const f of detect()) {
  const id = allowed.has(f.id) ? f.id : allowed.has(slug(f.id)) ? slug(f.id) : null;
  if (!id) {
    fails.push(
      f.id +
        ' (named in ' +
        f.found_in +
        ') is outside the catalogue: ask for it through New tech in DreamSuite (Catalogue).',
    );
    continue;
  }
  if (!onCard.has(id)) {
    fails.push(
      f.id +
        ' (named in ' +
        f.found_in +
        ') is not on the mission card: save the stack again in DreamSuite (Missions, Stack).',
    );
    continue;
  }
  const pinned = onCard.get(id);
  if (pinned && f.version && pinned !== f.version)
    fails.push(f.id + ' is pinned at ' + pinned + ' on the card but ' + f.found_in + ' says ' + f.version + '.');
}
if (fails.length) {
  for (const x of fails) console.log('[check:stack] FAIL: ' + x);
  process.exit(1);
}
console.log(
  '[check:stack] pass: every piece of tech the files name is in the catalogue, on the card and at its pinned version.',
);
