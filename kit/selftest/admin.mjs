// Flow: Exercise admin behavior with controlled cases and report each assertion.
// Works with: ../console/auth.mjs, ../admin/team.mjs, ../admin/roles.mjs.
// harness/selftest/admin.mjs - the Admin, the Team board and the setup page, end to end, each on a free port of the
// loopback and in its own temp folder. Called by run.mjs; never touches the repository it sits in.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import * as A from '../console/auth.mjs';
import * as T from '../admin/team.mjs';
import { withProjectCapabilities, can } from '../admin/roles.mjs';
import { readProjectTile } from '../admin/tiles.mjs';
import { createAdmin } from '../admin/server.mjs';
import { createSetup, steps } from '../start.mjs';
import { statusOf, rawGet } from '../admin/security.mjs';
import { createHealth } from '../admin/health.mjs';
import { cleanMessage } from '../admin/errors.mjs';
import { cleanShot } from '../admin/inbox.mjs';

// Create a client for the isolated administrative server.
function client(base) {
  let cookie = '';
  const call = async (method, url, body, extra) => {
    const headers = Object.assign({}, cookie ? { Cookie: cookie } : {}, body !== undefined ? { 'Content-Type': 'application/json', 'X-Harness-Console': '1' } : {}, extra || {});
    const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let json = {};
    try { json = await res.json(); } catch (err) { json = {}; }
    return { status: res.status, json, headers: res.headers };
  };
  return { call, forget: () => { const c = cookie; cookie = ''; return c; }, set: (c) => { cookie = c; } };
}
const listen = async (handle) => { const s = http.createServer((q, r) => handle(q, r)); await new Promise((r) => s.listen(0, '127.0.0.1', r)); return s; };

// Exercise admin behavior against controlled fixture data.
export async function adminSelftest(check, temp) {
  // ---- the rules, without a server -----------------------------------------------------------------------------
  console.log('\nThe Admin: roles, tiles and the Team board\'s rules');
  const caps = withProjectCapabilities({ 'orders:read': ['staff'], 'security:read': ['viewer'], 'BAD': ['owner'], 'x:read': ['nobody'] });
  check('a project capability is added, the owner always holds it; a kit name, a bad name or an unknown role is refused', can(caps.table, 'staff', 'orders:read') && can(caps.table, 'owner', 'orders:read') && caps.problems.length === 3 && !can(caps.table, 'viewer', 'security:read'));
  check('an unknown capability answers no, even for the owner', !can(caps.table, 'owner', 'nothing:read'));
  const root = path.join(temp, 'admin-repo');
  const tdir = path.join(root, 'admin', 'tiles', 'orders');
  fs.mkdirSync(tdir, { recursive: true });
  fs.writeFileSync(path.join(tdir, 'index.html'), '<!doctype html><title>Orders</title><p>Orders</p>');
  fs.writeFileSync(path.join(tdir, 'server.mjs'), "export async function handle(ctx) { ctx.json(200, { ok: true, who: ctx.viewer.role, route: ctx.route }); }\n");
  const tile = { id: 'orders', name: 'Orders', line: 'Every order.', capability: 'orders:read', page: 'index.html', files: ['index.html'], routes: [{ method: 'GET', path: '/api/tiles/orders/list', capability: 'orders:read' }], server: 'server.mjs' };
  fs.writeFileSync(path.join(tdir, 'tile.json'), JSON.stringify(tile));
  check('a good project tile passes its checks', readProjectTile(root, 'orders', caps.table).ok);
  fs.writeFileSync(path.join(tdir, 'tile.json'), JSON.stringify(Object.assign({}, tile, { files: ['../secret.txt', 'index.html'], routes: [{ method: 'GET', path: '/api/admin/agents', capability: 'orders:read' }] })));
  const badTile = readProjectTile(root, 'orders', caps.table);
  check('a tile cannot list a file outside its folder or claim a route outside /api/tiles/<id>/', !badTile.ok && badTile.problems.length >= 2);
  check('a tile cannot take a kit tile\'s name', !readProjectTile(root, 'console', caps.table).ok);
  fs.writeFileSync(path.join(tdir, 'tile.json'), JSON.stringify(tile));
  fs.writeFileSync(path.join(root, 'admin.tiles.json'), JSON.stringify({ off: [], capabilities: { 'orders:read': ['admin'] }, tiles: ['orders'] }));

  {
    const items = [];
    let parties = ['owner', 'alpha', 'beta'];
    const b = T.createBoard(items, () => Date.parse('2026-01-01T00:00:00Z'), () => parties);
    const between = b.post(T.cleanItem({ to: 'beta', type: 'work', title: 'Build the form' }, 'alpha', parties).item, 'alpha').row;
    check('an item between two agents waits for the owner\'s go-ahead', T.waiting(between) && !b.needs('beta').length && b.needs('owner').length === 1);
    check('  and its recipient can neither move it nor reply until then', b.reply(between.id, T.cleanReply({ status: 'acknowledged' }).reply, 'beta').reason === 'waits-for-owner');
    check('  only the owner gives the go-ahead', b.reply(between.id, T.cleanReply({ goAhead: true }).reply, 'alpha').reason === 'not-yours' && b.reply(between.id, T.cleanReply({ goAhead: true }).reply, 'owner').ok);
    check('  then it is the recipient\'s to work', b.reply(between.id, T.cleanReply({ status: 'working' }).reply, 'beta').ok && b.needs('beta').length === 1);
    check('the identity comes from the signer: an item to oneself, or from a stranger, is refused', !T.cleanItem({ to: 'alpha', type: 'work', title: 'x' }, 'alpha', parties).ok && !T.cleanItem({ to: 'owner', type: 'work', title: 'x' }, 'mallory', parties).ok);
    check('the line writes only to the owner', !T.cleanItem({ to: 'alpha', type: 'review', title: 'x' }, T.LINE, parties).ok && T.cleanItem({ to: 'owner', type: 'review', title: 'x' }, T.LINE, parties).ok);
    check('a link with a user name in it is refused as evidence', !T.cleanEvidence({ kind: 'link', ref: 'https://user:pw' + String.fromCharCode(64) + 'example.com/x' }).ok && T.cleanEvidence({ kind: 'link', ref: 'https://example.com/x' }).ok);
    const w1 = b.post(T.cleanItem({ to: 'alpha', type: 'work', tier: 3, title: 'later' }, 'owner', parties).item, 'owner').row;
    const w2 = b.post(T.cleanItem({ to: 'alpha', type: 'work', tier: 1, title: 'now' }, 'owner', parties).item, 'owner').row;
    check('new tier 1 work goes ahead of tier 3 in the queue', w2.rank === 1 && w1.rank === 2);
    check('only the owner moves the queue', b.reply(w1.id, T.cleanReply({ place: 'top' }).reply, 'alpha').reason === 'not-yours' && b.reply(w1.id, T.cleanReply({ place: 'top' }).reply, 'owner').ok && w1.rank === 1);
  }

  // ---- the Admin, end to end -----------------------------------------------------------------------------------
  console.log('\nThe Admin, end to end');
  let clock = Date.parse('2026-01-01T12:00:00Z');
  let setupCode = '';
  const lines = [];
  const dir = path.join(temp, 'admin-book');
  const app = createAdmin({ dir, root, project: 'Selftest', now: () => clock, log: (l) => lines.push(l), onSetupCode: (c) => { setupCode = c; }, ticks: false });
  const server = await listen((q, r) => app.handle(q, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const c = client(base);
  try {
    let r = await c.call('GET', '/api/admin/home');
    check('a stranger gets no home', r.status === 401);
    const page = await fetch(base + '/');
    check('the home page has the strict policy', /script-src 'self'/.test(page.headers.get('content-security-policy') || '') && page.headers.get('x-frame-options') === 'DENY');
    check('the Console is still there, at /console/', (await fetch(base + '/console/')).status === 200);
    r = await c.call('POST', '/api/setup/start', { setup: setupCode, name: 'owner', password: 'a good long passphrase' });
    const secret = r.json.secret;
    const codeNow = () => A.codeAt(secret, Math.floor(clock / 30000));
    r = await c.call('POST', '/api/setup/finish', { setup: setupCode, code: codeNow() });
    check('the owner is made on the Console and signs the Admin in too', r.status === 200);
    r = await c.call('GET', '/api/admin/home');
    check('the home lists the Console, the Team board and the project\'s own tile', r.status === 200 && ['console', 'team', 'orders'].every((id) => r.json.tiles.some((t) => t.id === id)) && !r.json.problems.length);
    r = await c.call('POST', '/api/admin/agents', { name: 'alpha', code: codeNow() });
    check('a code already used cannot make an agent key', r.status === 403);
    clock += 30000;
    r = await c.call('POST', '/api/admin/agents', { name: 'alpha', code: codeNow() });
    const alphaKey = r.json.key;
    check('a fresh code makes an agent key, shown once', r.status === 201 && /^ha_[A-Za-z0-9_-]{43}$/.test(alphaKey) && !JSON.stringify((await c.call('GET', '/api/admin/home')).json).includes(alphaKey));
    clock += 30000;
    r = await c.call('POST', '/api/admin/agents', { name: 'beta', code: codeNow() });
    const betaKey = r.json.key;
    const as = (key) => ({ Authorization: 'Bearer ' + key });
    const anon = client(base);
    r = await anon.call('GET', '/api/team', undefined, as(alphaKey));
    check('an agent key reads the board, as itself', r.status === 200 && r.json.you === 'alpha' && r.json.parties.join() === 'owner,alpha,beta');
    r = await anon.call('GET', '/api/admin/home', undefined, as(alphaKey));
    check('an agent key opens nothing else: not the home', r.status === 401);
    r = await anon.call('POST', '/api/admin/agents', { name: 'gamma', code: '000000' }, as(alphaKey));
    check('  and makes no keys', r.status === 403);
    r = await anon.call('GET', '/api/board', undefined, as(alphaKey));
    check('  and reads no runs', r.status === 401);
    r = await fetch(base + '/api/team/items', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, as(alphaKey)), body: JSON.stringify({ item: { to: 'beta', type: 'question', title: 'Which form?', from: 'owner' } }) });
    const posted = await r.json();
    check('an agent posts as itself whatever the body says', r.status === 201 && posted.item.from === 'alpha' && posted.item.approval.state === 'waiting');
    r = await fetch(base + '/api/team/reply', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, as(betaKey)), body: JSON.stringify({ id: posted.item.id, reply: { status: 'acknowledged' } }) });
    check('the other agent waits for the owner\'s go-ahead', r.status === 409 && (await r.json()).reason === 'waits-for-owner');
    r = await c.call('POST', '/api/team/reply', { id: posted.item.id, reply: { goAhead: true }, code: codeNow() });
    check('the owner\'s go-ahead needs a fresh code', r.status === 403);
    clock += 30000;
    r = await c.call('POST', '/api/team/reply', { id: posted.item.id, reply: { goAhead: true, words: 'go' }, code: codeNow() });
    check('with one it lands', r.status === 200 && r.json.item.approval.state === 'approved');
    const saved = c.forget();
    r = await fetch(base + '/api/team/items', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: saved }, body: JSON.stringify({ code: '123456', item: { to: 'alpha', type: 'work', title: 'x' } }) });
    check('an owner POST without the page\'s header is refused (another site\'s form)', r.status === 403);
    c.set(saved);
    // the two wrong codes above count too: a wrong key or code from one address, 10 in 15 minutes
    const seen = [];
    for (let i = 0; i < 10; i++) seen.push((await anon.call('GET', '/api/team', undefined, { Authorization: 'Bearer ha_' + 'x'.repeat(43) })).status);
    r = await anon.call('GET', '/api/team', undefined, as(alphaKey));
    check('10 bad keys or codes from one address, and even a good key waits 15 minutes', seen[0] === 401 && seen[9] === 429 && r.status === 429);
    clock += FIFTEEN;
    r = await c.call('GET', '/api/tiles/orders/list');
    check('the project tile\'s declared route answers the owner, through its own code', r.status === 200 && r.json.who === 'owner' && r.json.route === '/api/tiles/orders/list');
    r = await c.call('GET', '/api/tiles/orders/other');
    check('  and an undeclared route under it is a 404', r.status === 404);
    check('  its page is served, its folder\'s other files are not', (await fetch(base + '/tiles/orders/index.html', { headers: { Cookie: saved } })).status === 200 && (await fetch(base + '/tiles/orders/server.mjs', { headers: { Cookie: saved } })).status === 404 && (await fetch(base + '/tiles/orders/tile.json', { headers: { Cookie: saved } })).status === 404);
    check('  and a stranger gets neither', (await fetch(base + '/tiles/orders/index.html')).status === 401 && (await anon.call('GET', '/api/tiles/orders/list')).status === 401);
    // a red gate run reaches the board
    clock += 30000;
    r = await c.call('POST', '/api/keys', { name: 'ci', code: codeNow() });
    const runKey = r.json.key;
    const run = { place: 'hosted', kind: 'gate', result: 'fail', started: new Date(clock).toISOString(), seconds: 60, git: { commit: 'c'.repeat(40) }, github: { run: 42, repo: 'acme/app' }, suites: [{ s: 'check:a', r: 'pass', sec: 1 }, { s: 'check:b', r: 'fail', sec: 2 }] };
    r = await anon.call('POST', '/api/harness/runs', { run }, as(runKey));
    await app.flush();
    r = await c.call('GET', '/api/team');
    const red = r.json.open.find((x) => x.from === 'line');
    check('a red gate run goes on the board as tier 1, to the owner, naming the red suite', !!red && red.tier === 1 && red.to === 'owner' && /check:b/.test(red.title) && red.evidence.some((e) => e.ref === 'https://github.com/acme/app/actions/runs/42'));
    r = await anon.call('GET', '/api/team', undefined, as(runKey));
    check('a runner key is no agent key', r.status === 401);
    // requirements channels (CHANNELS.md): the owner seeds and approves; an agent quotes, drafts and notes; one file
    // each
    clock += 30000;
    r = await c.call('POST', '/api/channels/open', { code: codeNow(), channel: { title: 'Dark mode', seed: { words: 'Give the site a dark mode.' } } });
    const chId = r.json.channel && r.json.channel.id;
    check('channels: the owner opens a seed with a fresh code', r.status === 201 && /^ch-[0-9a-f]{8}$/.test(chId) && r.json.channel.seed.where === 'the Admin');
    r = await anon.call('POST', '/api/channels/open', { channel: { title: 'x', seed: { words: 'my own idea' } } }, as(alphaKey));
    check('  an agent\'s seed must quote the owner with where and when', r.status === 400 && r.json.field === 'seed.where');
    r = await anon.call('POST', '/api/channels/note', { id: chId, note: { kind: 'pr', ref: '#12' } }, as(alphaKey));
    check('  a pull request noted before the contract is kept and marked', r.status === 200 && r.json.channel.beforeApproval === true && r.json.channel.prs[0] === 12);
    r = await anon.call('POST', '/api/channels/contract', { id: chId, contract: { scope: 'A dark theme', files: ['site/theme.css', '../etc/passwd'], done: 'It follows the system', checks: 'check:theme' } }, as(alphaKey));
    check('  a contract naming a path outside the repository is refused', r.status === 400 && r.json.field === 'files');
    r = await anon.call('POST', '/api/channels/contract', { id: chId, contract: { scope: 'A dark theme', files: ['site/theme.css'], done: 'It follows the system', checks: 'check:theme' } }, as(alphaKey));
    check('  an agent drafts the contract', r.status === 200 && r.json.channel.status === 'contract');
    r = await anon.call('POST', '/api/channels/act', { id: chId, act: { act: 'approve' } }, as(alphaKey));
    check('  only the owner approves', r.status === 403 && r.json.reason === 'owner-only');
    r = await c.call('POST', '/api/channels/act', { id: chId, act: { act: 'approve' }, code: '000000' });
    check('  and only with a fresh code', r.status === 403 && r.json.reason === 'code');
    clock += 30000;
    r = await c.call('POST', '/api/channels/act', { id: chId, act: { act: 'approve' }, code: codeNow() });
    check('  the owner approves: with a pull request already noted it is building', r.status === 200 && r.json.channel.status === 'building');
    const mergeRun = { place: 'hosted', kind: 'gate', result: 'pass', started: new Date(clock).toISOString(), seconds: 60, git: { branch: 'main', commit: 'd'.repeat(40), subject: 'Dark mode (#12)' }, github: { run: 43, repo: 'acme/app', event: 'push' }, suites: [{ s: 'check:a', r: 'pass', sec: 1 }] };
    await anon.call('POST', '/api/harness/runs', { run: mergeRun }, as(runKey));
    await anon.call('POST', '/api/harness/deploys', { commit: 'd'.repeat(40) }, as(runKey));
    await app.flush();
    r = await c.call('GET', '/api/channels');
    const ch = r.json.open.find((x) => x.id === chId);
    check('  the merge of #12 and its deploy are noted, and the channel turns live', !!ch && ch.notes.some((n) => n.kind === 'merge' && n.ref === 'd'.repeat(12)) && ch.notes.some((n) => n.kind === 'deploy') && ch.status === 'live' && r.json.waits.some((w) => w.id === chId));
    check('  each channel is its own 0600 file', fs.existsSync(path.join(dir, 'channels', chId + '.json')) && (process.platform === 'win32' || (fs.statSync(path.join(dir, 'channels', chId + '.json')).mode & 0o777) === 0o600));
    r = await anon.call('GET', '/api/channels');
    check('  a stranger reads no channel', r.status === 401);
    fs.mkdirSync(path.join(root, 'docs', 'changes'), { recursive: true });
    fs.writeFileSync(path.join(root, 'RELEASE_NOTES.md'), '# Notes\n\n## 2026-01-01: Fixes\n\n- **While You Were Out:** none\n\n## 2025-12-01: Sign in with a passkey\n\n- **For users:** You can sign in with a passkey.\n- **While You Were Out:** a short tour of the passkey button\n');
    fs.writeFileSync(path.join(root, 'docs', 'changes', 'b.md'), '# b\n\n<!-- release notes -->\n\n## 2026-01-02: Harness Kit 9.9.9 (#12)\n\n- **Channel:** ' + chId + '\n\n<!-- handoff -->\n\n## 2026-01-02: not a release\n\n- **Major:** yes\n');
    r = await c.call('GET', '/api/releases');
    check('releases: read from the notes and the change files, major ones only, newest first', r.status === 200 && r.json.major.length === 2 && r.json.minor === 1 && r.json.major[0].kit === '9.9.9' && r.json.major[0].channels[0] === chId && r.json.major[0].prs[0] === 12 && r.json.major[1].users === 'You can sign in with a passkey.');
    r = await c.call('GET', '/api/devices');
    check('device review: none yet says so', r.status === 200 && r.json.found === false && r.json.rows.length === 0);
    const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('picture')]);
    fs.mkdirSync(path.join(root, 'adaptive-report', 'shots'), { recursive: true });
    fs.writeFileSync(path.join(root, 'adaptive-report', 'shots', 'phone--start.png'), PNG);
    fs.writeFileSync(path.join(root, 'secret.png'), PNG);
    fs.writeFileSync(path.join(root, 'adaptive-report', 'results.json'), JSON.stringify({ game: 'Acme', build: 'abc', started: '2026-01-01T00:00:00Z', tier: 'core', results: [
      { device: 'phone', deviceName: 'A phone', group: 'phone upright', w: 390, h: 844, screen: 'start', variant: 'guest', shot: 'shots/phone--start.png', findings: [{ rule: 'AF-TEXT', severity: 'P1', what: '<b>tiny</b>' }] },
      { device: 'desk', deviceName: 'A desktop', group: 'desktop', w: 1440, h: 900, screen: 'start', variant: 'guest', shot: 'shots/../../secret.png', findings: [] }] }));
    fs.mkdirSync(path.join(root, 'vr-report'), { recursive: true });
    fs.writeFileSync(path.join(root, 'vr-report', 'game-quest3-enter.png'), PNG);
    r = await c.call('GET', '/api/devices');
    check('  the last walk: its rows, counts and verdict, the headset pictures listed', r.status === 200 && r.json.found && r.json.rows.length === 2 && r.json.rows[0].p1 === 1 && r.json.rows[0].shot && !r.json.rows[1].shot && r.json.verdict === 'blocked' && r.json.vr.length === 1 && r.json.vr[0].name === 'game-quest3-enter');
    const wpic = await c.call('GET', '/api/devices/shot?kind=walk&i=0');
    const vpic = await c.call('GET', '/api/devices/shot?kind=vr&i=0');
    check('  a picture by its number; a shot path that climbs out, a number past the list or another kind is not served', wpic.status === 200 && vpic.status === 200 && (await c.call('GET', '/api/devices/shot?kind=walk&i=1')).status === 404 && (await c.call('GET', '/api/devices/shot?kind=walk&i=9')).status === 404 && (await c.call('GET', '/api/devices/shot?kind=../secret&i=0')).status === 404 && (await c.call('GET', '/api/devices/shot?kind=walk&i=-1')).status === 404);
    check('  a stranger reads none of it', (await anon.call('GET', '/api/devices')).status === 401 && (await anon.call('GET', '/api/devices/shot?kind=walk&i=0')).status === 401);
    r = await c.call('GET', '/api/playtest');
    check('play tests: none yet says so', r.status === 200 && r.json.found === false && r.json.runs.length === 0);
    const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('picture')]);
    const prun = path.join(root, 'playtest-report', 'acme', 'runs', '20260101-000000-abc123');
    const plive = path.join(root, 'playtest-report', 'acme', 'runs', '20260101-000100-def456');
    fs.mkdirSync(path.join(prun, 'shots'), { recursive: true });
    fs.mkdirSync(plive, { recursive: true });
    fs.writeFileSync(path.join(prun, 'shots', '01-start.jpg'), JPG);
    fs.writeFileSync(path.join(prun, 'shots', '02-shop.jpg'), PNG);
    fs.writeFileSync(path.join(prun, 'report.json'), JSON.stringify({ v: 1, tool: 'playtest', runId: '20260101-000000-abc123', game: 'acme', kind: 'test', size: { id: 'iphone-14-up', label: 'An iPhone' }, side: 'guest', started: '2026-01-01T00:00:00Z', seconds: 40, end: 'done', verdict: 'explored', exit: 0, note: 'explored',
      coverage: { screens: 2, newScreens: 2, moves: 30, worked: 20, controls: 6 }, counts: { problem: 1, layout: 2 }, findings: [{ kind: 'problem', what: '<script>x</script>', where: '', detail: null }],
      moves: [{ name: 'press_start', tried: 3, worked: 3, failed: 0, ms: 300 }], plan: { done: [], at: null },
      stats: { metrics: ['coins'], series: [{ t: 1, own: { screens: 1, moves: 1, worked: 1 }, m: { coins: 0 } }, { t: 2, own: { screens: 2, moves: 4, worked: 3 }, m: { coins: 2, '<b>': 5, big: 'x' } }] } }));
    fs.writeFileSync(path.join(plive, 'live.json'), JSON.stringify({ game: 'acme', runId: '20260101-000100-def456', device: 'laptop-1366x768', kind: 'explore', started: '2026-01-01T00:01:00Z', problems: 0, plan: { done: [], at: null }, series: [{ t: 3, own: { screens: 1, moves: 2, worked: 1 }, m: {} }] }));
    fs.writeFileSync(path.join(root, 'playtest-report', 'latest.json'), JSON.stringify({ game: 'acme', runId: '20260101-000100-def456', state: 'playing' }));
    r = await c.call('GET', '/api/playtest');
    check('  the runs, newest first, one playing now', r.status === 200 && r.json.found && r.json.runs.length === 2 && r.json.runs[0].state === 'playing' && r.json.runs[1].verdict === 'explored' && r.json.latest.state === 'playing');
    r = await c.call('GET', '/api/playtest/run?game=acme&run=20260101-000000-abc123');
    check('  a run: its numbers over time (only names and numbers kept), findings as words, pictures counted', r.status === 200 && r.json.run.series.length === 2 && r.json.run.metrics.join() === 'coins' && r.json.run.findings[0].what === '<script>x</script>' && r.json.run.shots === 2 && r.json.run.moveList[0].ms === 300 && r.json.run.moves === 30);
    r = await c.call('GET', '/api/playtest/run?game=acme&run=20260101-000100-def456');
    check('  a run still playing reads its live file', r.status === 200 && r.json.run.state === 'playing' && r.json.run.series[0].own.moves === 2);
    check('  a picture by number, JPEG only; a bad game, run or number is not served', (await c.call('GET', '/api/playtest/shot?game=acme&run=20260101-000000-abc123&i=0')).status === 200 && (await c.call('GET', '/api/playtest/shot?game=acme&run=20260101-000000-abc123&i=1')).status === 404 && (await c.call('GET', '/api/playtest/shot?game=..&run=20260101-000000-abc123&i=0')).status === 404 && (await c.call('GET', '/api/playtest/run?game=acme&run=../../x')).status === 404);
    check('  a stranger reads none of it', (await anon.call('GET', '/api/playtest')).status === 401 && (await anon.call('GET', '/api/playtest/shot?game=acme&run=20260101-000000-abc123&i=0')).status === 401);
    r = await c.call('GET', '/api/logicmap');
    check('logic map: none yet says so', r.status === 200 && r.json.found === false && r.json.nodes.length === 0);
    fs.mkdirSync(path.join(root, '.harness'), { recursive: true });
    fs.writeFileSync(path.join(root, '.harness', 'local-map.json'), JSON.stringify({ v: 1, suites: {
      'check:a': { result: 'pass', at: '2026-01-01T00:00:00Z', inputs: { 'r src/one.js': 'x', 'r src/two.js': 'y', 'r src/third.js': 'z' }, deps: [] },
      'check:b': { result: 'fail', at: '2026-01-01T00:00:00Z', inputs: { 'r src/one.js': 'x', 'r src/two.js': 'y', 'r src/four.js': 'w' }, deps: ['check:a'] },
      'check:c': { result: 'pass', at: '2026-01-01T00:00:00Z', inputs: { 'r lone.js': 'q' }, deps: [] },
      '<img src=x>': { result: 'pass', inputs: {} } } }));
    fs.writeFileSync(path.join(root, '.harness', 'live.json'), JSON.stringify({ v: 1, ref: 'r1', kind: 'precheck', started: '2026-01-01T00:00:00Z', state: 'running', running: 'check:b', branch: 'feature', commit: 'abcdef1234567890',
      suites: [{ s: 'check:a', why: 'it read src/one.js', state: 'pass', sec: 3 }, { s: 'check:b', why: 'it read src/two.js', state: 'running', sec: null }, { s: 'check:c', why: 'no read map', state: 'waiting', sec: null }] }));
    r = await c.call('GET', '/api/logicmap');
    const lm = r.json, nb = lm.nodes && lm.nodes.find((n) => n.id === 'check:b');
    check('  a running run: each suite with its state, the one running named, counts right', r.status === 200 && lm.found && lm.run.state === 'running' && lm.run.running === 'check:b' && lm.run.commit === 'abcdef123456' && nb.state === 'running' && nb.last.result === 'fail' && lm.counts.pass === 1 && lm.counts.running === 1 && lm.counts.waiting === 1, JSON.stringify(lm).slice(0, 600));
    check('  links: a feed from the deps, a share from files read in common, none to a suite that reads alone', lm.links.some((l) => l.kind === 'feeds' && l.from === 'check:a' && l.to === 'check:b') && lm.links.some((l) => l.kind === 'shares' && l.from === 'check:a' && l.to === 'check:b' && l.files === 2) && !lm.links.some((l) => l.from === 'check:c' || l.to === 'check:c'), JSON.stringify(lm.links));
    check('  no file name from the read map and no odd suite name reaches the page', !JSON.stringify(lm.links).includes('src/') && !JSON.stringify(lm).includes('four.js') && !lm.nodes.some((n) => n.id.includes('<')) && !('inputs' in nb));
    check('  a stranger reads none of it', (await anon.call('GET', '/api/logicmap')).status === 401);
    await app.flush();
    const audit = fs.readdirSync(path.join(dir, 'audit')).map((f) => fs.readFileSync(path.join(dir, 'audit', f), 'utf8')).join('');
    check('every change is in the audit log, and no key or code ever is', /agent\.key\.made/.test(audit) && /team\.post/.test(audit) && /team\.reply/.test(audit) && /team\.red/.test(audit) && /channel\.approve/.test(audit) && !audit.includes(alphaKey) && !audit.includes(betaKey) && !audit.includes(runKey) && !audit.includes(secret));
    check('the book is kept 0600', process.platform === 'win32' || (fs.statSync(path.join(dir, 'admin.json')).mode & 0o777) === 0o600);
  } finally {
    await app.flush();
    await new Promise((r) => server.close(r));
  }

  // ---- the setup page -----------------------------------------------------------------------------------------
  console.log('\nThe setup page');
  const target = path.join(temp, 'setup-repo');
  fs.mkdirSync(target, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: target });
  let st = steps(target);
  check('a fresh repository: the machine is ready and the install is still to do', st[0].state === 'done' && st.find((s) => s.id === 'install').state === 'todo' && st.find((s) => s.id === 'ai').state === 'todo');
  let stopped = '';
  const srv = http.createServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const setup = createSetup({ target, port, code: 'the-one-time-code', stop: (why) => { stopped = why; } });
  srv.on('request', (q, r) => setup.handle(q, r));
  const sbase = 'http://127.0.0.1:' + port;
  let scookie = '';
  const scall = async (url, body, extra) => {
    const res = await fetch(sbase + url, { method: body === undefined ? 'GET' : 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'X-Harness-Setup': '1' }, scookie ? { Cookie: scookie } : {}, extra || {}), body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie'); if (set) scookie = set.split(';')[0];
    let j = {}; try { j = await res.json(); } catch (err) { j = {}; } return { status: res.status, json: j };
  };
  try {
    check('a stranger reads no step', (await scall('/api/steps')).status === 401);
    const rebind = await new Promise((resolve) => { const q = http.request({ host: '127.0.0.1', port, path: '/api/steps', headers: { Host: 'attacker.example:' + port } }, (res) => { res.resume(); resolve(res.statusCode); }); q.end(); });
    check('a request addressed to another name is refused (a renamed address cannot reach it)', rebind === 421);
    check('a wrong code is refused', (await scall('/api/open', { code: 'guess' })).status === 403);
    check('a POST without the page\'s header is refused', (await scall('/api/open', { code: 'the-one-time-code' }, { 'X-Harness-Setup': '0' })).status === 403);
    check('the code opens it', (await scall('/api/open', { code: 'the-one-time-code' })).status === 200 && (await scall('/api/steps')).status === 200);
    let r = await scall('/api/install', { dry: true });
    check('the install shows every file first and writes nothing', r.status === 200 && r.json.rows.some((x) => x.file === 'harness/') && !fs.existsSync(path.join(target, 'harness')));
    r = await scall('/api/install', { dry: false });
    check('then installs', r.status === 200 && fs.existsSync(path.join(target, 'harness', 'admin', 'server.mjs')) && fs.existsSync(path.join(target, 'harness', 'start.mjs')));
    r = await scall('/api/project', { project: 'Acme', branch: 'main', marker: 'bad marker' });
    check('a production marker that is no variable name is refused', r.status === 400);
    r = await scall('/api/project', { project: 'Acme', branch: 'main', marker: 'ACME_PRODUCTION' });
    const cfg = JSON.parse(fs.readFileSync(path.join(target, 'harness.config.json'), 'utf8'));
    check('the project step writes the settings', r.status === 200 && cfg.project === 'Acme' && cfg.refuseOnEnv.join() === 'ACME_PRODUCTION');
    r = await scall('/api/tiles', { on: ['console', 'team', 'security'] });
    const ts = JSON.parse(fs.readFileSync(path.join(target, 'admin.tiles.json'), 'utf8'));
    check('the tiles step writes admin.tiles.json', r.status === 200 && ts.off.includes('feedback') && !ts.off.includes('console'));
    check('a runner place that is not one of the three is refused', (await scall('/api/runner', { runner: 'production' })).status === 400 && (await scall('/api/runner', { runner: 'cloud' })).status === 200);
    r = await scall('/api/ai', { all: 'claude', providers: { claude: { model: 'sk-ant-' + 'z'.repeat(40) } }, roles: {} });
    check('the AI step refuses a key typed where the model name goes, and writes nothing', r.status === 400 && !fs.existsSync(path.join(target, 'ai.roles.json')));
    r = await scall('/api/ai', { all: null, providers: { claude: { model: 'model-c' } }, roles: { code: 'claude' } });
    check('  and a role left with no provider', r.status === 400 && /every role/.test(r.json.detail));
    r = await scall('/api/ai', { all: 'claude', providers: { claude: { model: 'model-c', keyEnv: 'ANTHROPIC_API_KEY' }, gemini: { model: 'model-g' } }, roles: { art: 'gemini' } });
    const air = JSON.parse(fs.readFileSync(path.join(target, 'ai.roles.json'), 'utf8'));
    check('  then writes ai.roles.json with variable names only', r.status === 200 && air.all === 'claude' && air.roles.art === 'gemini' && air.providers.gemini.keyEnv === 'GEMINI_API_KEY');
    check('device review: a project with no pages has nothing to review', steps(target).find((s) => s.id === 'devices').state === 'done' && (await scall('/api/devices', {})).status === 409);
    fs.mkdirSync(path.join(target, 'public'), { recursive: true }); fs.writeFileSync(path.join(target, 'public', 'index.html'), '<!doctype html><title>Acme</title>');
    check('  pages in public/ make it a step to do', steps(target).find((s) => s.id === 'devices').state === 'todo');
    fs.writeFileSync(path.join(target, 'adaptive.config.mjs'), '// mine\n');
    r = await scall('/api/devices', {});
    const dpkg = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8'));
    const dcfg = JSON.parse(fs.readFileSync(path.join(target, 'harness.config.json'), 'utf8'));
    check('  then writes the script, the suite and the ignore line, never over a config of yours', r.status === 200 && dpkg.scripts['check:devices'] === 'node harness/adaptive/adaptive-run.mjs --config adaptive.config.mjs' && (dcfg.suites === 'package.json' || dcfg.suites.includes('check:devices')) && /adaptive-report\//.test(fs.readFileSync(path.join(target, '.gitignore'), 'utf8')) && fs.readFileSync(path.join(target, 'adaptive.config.mjs'), 'utf8') === '// mine\n');
    check('  and the play tester\'s script, its reports kept out of git', dpkg.scripts.playtest === 'node harness/playtest/play.mjs --config adaptive.config.mjs' && /^playtest-report\/$/m.test(fs.readFileSync(path.join(target, '.gitignore'), 'utf8')));
    fs.rmSync(path.join(target, 'adaptive.config.mjs'));
    r = await scall('/api/devices', {});
    const dconf = fs.readFileSync(path.join(target, 'adaptive.config.mjs'), 'utf8');
    check('  and writes a starting config when there is none, done after', r.status === 200 && /serve: "\.\/public"/.test(dconf) && /name: "Acme"/.test(dconf) && steps(target).find((s) => s.id === 'devices').state === 'done' && (await scall('/api/devices', {})).json.done.length === 0);
    st = steps(target);
    check('the steps read back from the repository', ['install', 'project', 'tiles', 'runner', 'ai', 'devices'].every((id) => st.find((s) => s.id === id).state === 'done') && st.find((s) => s.id === 'owner').state === 'todo');
    const lost = path.join(target, 'harness', 'bin', 'version.mjs');
    const keep = fs.readFileSync(lost);
    fs.rmSync(lost);
    const inst = steps(target).find((s) => s.id === 'install');
    check('a kit file lost from harness/ leaves the install to do, and names it', inst.state === 'todo' && /1 kit file is missing \(first: bin\/version\.mjs\)/.test(inst.detail));
    fs.writeFileSync(lost, keep);
    check('  and putting it back makes it done again', steps(target).find((s) => s.id === 'install').state === 'done');
    for (let i = 0; i < 9; i++) await scall('/api/open', { code: 'wrong' + i });
    check('10 wrong codes stop it', /10 wrong codes/.test(stopped));
  } finally {
    await new Promise((r) => srv.close(r));
  }
}
const FIFTEEN = 15 * 60 * 1000 + 1;

/** A raw request, so a test can send any Origin header: { status, headers, body }. */
function raw(base, method, p, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(base);
    const q = http.request({ host: u.hostname, port: u.port, path: p, method, headers: Object.assign({}, headers || {}, body != null ? { 'Content-Length': Buffer.byteLength(body) } : {}) }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    q.on('error', reject);
    if (body != null) q.write(body);
    q.end();
  });
}

/** The Security, Server health, Page errors and Kit tiles, each against a stand-in site on this machine (S-4). */
export async function tilesSelftest(check, temp) {
  console.log('\nThe Admin\'s Security, Server health, Page errors and Kit tiles');
  // the rules first
  check('security: an unread check is never a pass, and a failure last seen still counts', statusOf([{ ok: true, level: 'warning' }, { ok: null, level: 'serious' }]) === 'incomplete' && statusOf([{ ok: null, level: 'critical', last: { ok: false } }]) === 'red' && statusOf([{ ok: true, level: 'critical' }]) === 'green');
  check('page errors: a message keeps no address, token or link query', !/example\.com\?|a{40}|x@y/.test(cleanMessage('fail for x' + String.fromCharCode(64) + 'y.org at https://example.com/a?token=1 ' + 'a'.repeat(40))));

  // a stand-in site: good headers, but it serves its .env; `spa` answers every path with the front page
  let spa = false, down = false;
  const goodHeaders = { 'Content-Security-Policy': "default-src 'self'; script-src 'self'; frame-ancestors 'none'", 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin', 'Content-Type': 'text/html' };
  const site = await listen((q, r) => {
    if (down) { r.writeHead(503); r.end(); return; }
    const p = q.url.split('?')[0];
    if (p === '/' || p === '/health' || spa) { r.writeHead(200, goodHeaders); r.end('<!doctype html><title>Home</title>'); return; }
    if (p === '/.env') { r.writeHead(200, { 'Content-Type': 'text/plain' }); r.end('SECRET=1'); return; }
    r.writeHead(404); r.end();
  });
  const siteBase = 'http://127.0.0.1:' + site.address().port;
  const root = path.join(temp, 'tiles-repo');
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'acme', dependencies: { left: '1.0.0' } }));
  fs.writeFileSync(path.join(root, 'config.js'), 'export const key = "' + 'gh' + 'p_' + 'A'.repeat(36) + '";\n');
  fs.writeFileSync(path.join(root, 'page.html'), '<!doctype html><script src="https://cdn.example.net/lib.js"></script>');
  // the site has a domain name for the certificate and DNS checks; every ask for it goes to the stand-in
  const named = 'http://site.test:' + site.address().port;
  const toLocal = (u) => String(u).replace('//site.test:', '//127.0.0.1:');
  fs.writeFileSync(path.join(root, 'admin.tiles.json'), JSON.stringify({ site: { url: named, health: '/health', errorsFrom: ['https://app.example.org'] } }));
  const dns = { resolveMx: async () => [{ exchange: 'mx.example.org' }], resolveTxt: async (n) => (n.startsWith('_dmarc.') ? [['v=DMARC1; p=reject']] : [['v=spf1 -all']]), resolveCaa: async () => [{ issue: 'letsencrypt.org' }] };
  let clock = Date.parse('2026-03-01T12:00:00Z');
  let setupCode = '';
  const dir = path.join(temp, 'tiles-book');
  const smokeWaits = { wait: 0, gap: 0 };
  let app = null;
  const admin = await listen((q, r) => app.handle(q, r));
  const base = 'http://127.0.0.1:' + admin.address().port;
  app = createAdmin({
    dir, root, project: 'Tiles', now: () => clock, log: () => {}, onSetupCode: (c) => { setupCode = c; }, ticks: false, smokeWaits,
    dns, certificate: async () => ({ days: 60, validTo: '2026-05-01T00:00:00Z', trusted: true }), git: async () => ['package.json', 'config.js', 'page.html', '.env', '.env.example'],
    self: () => base, nodeVersion: 'v22.15.0', fetch: (u, opt) => fetch(toLocal(u), opt), rawGet: (b, p, t) => rawGet(toLocal(b), p, t),
  });
  const c = client(base);
  try {
    let r = await c.call('POST', '/api/setup/start', { setup: setupCode, name: 'owner', password: 'a good long passphrase' });
    const secret = r.json.secret;
    const codeNow = () => A.codeAt(secret, Math.floor(clock / 30000));
    await c.call('POST', '/api/setup/finish', { setup: setupCode, code: codeNow() });
    r = await c.call('GET', '/api/admin/home');
    check('the home lists Security, Server health, Page errors and Kit', r.status === 200 && ['security', 'health', 'errors', 'kit'].every((id) => r.json.tiles.some((t) => t.id === id)));
    const anon = client(base);
    check('a stranger reads none of them', (await Promise.all(['/api/admin/security', '/api/admin/health', '/api/admin/errors', '/api/admin/kit'].map((u) => anon.call('GET', u)))).every((x) => x.status === 401));
    check('  and gets none of their pages\' data from the page itself', (await fetch(base + '/security.html')).status === 200 && /script-src 'self'/.test((await fetch(base + '/tiles.js')).headers.get('content-security-policy') || ''));

    // Security
    r = await c.call('POST', '/api/admin/security/run', {});
    const a = r.json.latest;
    const res = (id) => a.results.find((x) => x.id === id);
    // Windows has no Unix permission bits. It must explicitly report that single unread check, never a green.
    const windows = process.platform === 'win32';
    const unread = a.results.filter(x => x.ok == null);
    check('security: Run now reads every supported check and keeps unavailable permissions explicit', r.status === 200 && a.status === 'red' && a.complete === !windows && a.counts.unread === (windows ? 1 : 0) && (!windows || unread.length === 1 && unread[0].id === 'books-private'), JSON.stringify(unread));
    check('  a served .env is a critical finding', res('private-files').ok === false && /\.env/.test(res('private-files').detail));
    check('  a committed secrets file and a token shape are named, and an example file is not', res('tracked-secrets').ok === false && /\.env \(/.test(res('tracked-secrets').detail) && /config\.js \(a GitHub token\)/.test(res('tracked-secrets').detail) && !/\.env\.example/.test(res('tracked-secrets').detail));
    check('  the headers, the domain and the certificate pass on a good site; plain http does not', ['csp', 'hsts', 'headers', 'certificate', 'mx', 'dmarc', 'spf', 'caa', 'owner', 'admin-host', 'node'].every((id) => res(id).ok === true) && res('https').ok === false);
    check('  the Admin\'s own routes refuse a stranger, asked over this machine', res('admin-closed').ok === true && /refused/.test(res('admin-closed').detail));
    check('  a package with no lockfile and an outside script with no hash are found', res('lockfile').ok === false && res('script-integrity').ok === false && /page\.html/.test(res('script-integrity').detail));
    r = await c.call('POST', '/api/admin/security/run', {});
    check('  Run now waits ten minutes between runs', r.status === 429 && r.json.reason === 'too-soon');
    r = await c.call('GET', '/api/team');
    check('  a red audit goes on the board to the owner as tier 1', r.json.open.some((x) => x.from === 'line' && x.tier === 1 && /security audit says RED/.test(x.title)));
    r = await c.call('POST', '/api/admin/security/review', { id: a.id, note: 'fixing the .env today' });
    check('  an audit is marked reviewed, with its note', r.status === 200 && r.json.latest.reviewed && r.json.latest.reviewed.note === 'fixing the .env today');
    spa = true;
    clock += 11 * 60 * 1000;
    r = await c.call('POST', '/api/admin/security/run', {});
    check('  a site that answers every path with its front page is not read as leaking', r.status === 200 && r.json.latest.results.find((x) => x.id === 'private-files').ok === true);
    spa = false;

    // Server health and the smoke test
    const ws = createHealth({ dir: path.join(temp, 'health-book'), site: () => ({ url: siteBase, health: '/health' }), now: () => clock, ticks: false });
    let p1 = await ws.probe();
    down = true;
    await ws.probe(); clock += 60000; await ws.probe();
    let hv = await ws.view();
    check('health: an up answer, then two downs open an outage', p1.up === true && hv.now.up === false && hv.downs.length === 1 && !hv.downs[0].to);
    down = false; clock += 60000; await ws.probe();
    hv = await ws.view();
    check('  the next up closes it, and the day\'s share is counted from the probes', hv.now.up === true && !!hv.downs[0].to && hv.uptime.day > 0.4 && hv.uptime.day < 0.6);
    check('  the machine\'s memory, CPU and disk are read, and backups say they are not in this version', hv.machine.total > 0 && hv.machine.cores > 0 && hv.backups.on === false);
    await ws.flush();
    clock += 30000;
    r = await c.call('POST', '/api/keys', { name: 'ci', code: codeNow() });
    const runKey = r.json.key;
    down = true;
    r = await anon.call('POST', '/api/harness/deploys', { commit: 'd'.repeat(40) }, { Authorization: 'Bearer ' + runKey });
    for (let i = 0; i < 50 && !(await app.health.view()).smokes.length; i++) await new Promise((x) => setTimeout(x, 20));
    down = false;
    r = await c.call('GET', '/api/admin/health');
    check('  a reported deploy that never answers fails its smoke test', r.status === 200 && r.json.smokes.length === 1 && r.json.smokes[0].ok === false);
    r = await c.call('GET', '/api/team');
    check('  and goes on the board to the owner as tier 1, with its commit', r.json.open.some((x) => x.tier === 1 && /dddddd/.test(x.title) && x.evidence.some((e) => e.kind === 'commit')));

    // Page errors
    const send = (origin, body, ip) => raw(base, 'POST', '/api/errors', Object.assign({ 'Content-Type': 'text/plain', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/141.0 Safari/537.36' }, origin ? { Origin: origin } : {}, ip ? {} : {}), typeof body === 'string' ? body : JSON.stringify(body));
    const report = { v: 1, page: '/shop?id=7', kind: 'error', message: 'row 12 failed for x' + String.fromCharCode(64) + 'y.org', file: 'https://app.example.org/js/shop.js', line: 10, col: 4, stack: ['https://app.example.org/js/shop.js:10:4', 'https://other.example/x.js:1:1'] };
    r = await send('https://evil.example', report);
    check('page errors: a report from a site not listed is refused', r.status === 403 && !r.headers['access-control-allow-origin']);
    r = await raw(base, 'OPTIONS', '/api/errors', { Origin: 'https://app.example.org', 'Access-Control-Request-Method': 'POST' });
    check('  a listed site gets its preflight answered for itself alone', r.status === 204 && r.headers['access-control-allow-origin'] === 'https://app.example.org');
    r = await send('https://app.example.org', report);
    await send('https://app.example.org', Object.assign({}, report, { message: 'row 13 failed for x' + String.fromCharCode(64) + 'y.org' }));
    await send('https://app.example.org', Object.assign({}, report, { file: 'https://other.example/x.js', stack: ['https://other.example/x.js:1:1'] }));
    r = await c.call('GET', '/api/admin/errors');
    const g = r.json.groups;
    check('  a listed report is kept, folded with its twin, the other site\'s error dropped', g.length === 1 && g[0].count === 2 && g[0].file === '/js/shop.js' && g[0].stack.length === 1);
    check('  and keeps no address, no query and no User-Agent header', !/y\.org/.test(JSON.stringify(g)) && g[0].pages[0].name === '/shop' && g[0].browsers[0].name === 'Chrome 141 on Windows');
    r = await send('https://app.example.org', 'x'.repeat(5000));
    check('  a body over 4 KB is refused', r.status === 413);
    for (let i = 0; i < 30; i++) r = await send('https://app.example.org', report);
    check('  30 reports from one address in 10 minutes, then it waits', r.status === 429);
    r = await c.call('POST', '/api/admin/errors/fixed', { key: g[0].key });
    check('  marked fixed, it shows fixed', r.status === 200 && r.json.groups[0].status === 'fixed');
    check('  the reporter is served to anyone, for your site to copy', (await fetch(base + '/report-errors.js')).status === 200);

    // Kit
    r = await c.call('GET', '/api/admin/kit');
    check('kit: the installed version and its release notes', r.status === 200 && /^\d+\.\d+\.\d+$/.test(r.json.version) && r.json.entries[0].version === r.json.version && r.json.entries[0].changed.length > 0);
    await app.flush();
    const audit = fs.readdirSync(path.join(dir, 'audit')).map((f) => fs.readFileSync(path.join(dir, 'audit', f), 'utf8')).join('');
    check('every run, review and fix is in the audit log', /security\.run/.test(audit) && /security\.review/.test(audit) && /errors\.fixed/.test(audit) && /health\.smoke\.failed/.test(audit));
    check('the new books are kept 0600', process.platform === 'win32' || ['security.json', 'health.json', 'errors.json'].every((f) => (fs.statSync(path.join(dir, f)).mode & 0o777) === 0o600));
  } finally {
    await app.flush();
    app.stop();
    await new Promise((x) => admin.close(x));
    await new Promise((x) => site.close(x));
  }
}


/** Staff accounts, invite codes and the four inboxes, end to end on the loopback. */
export async function peopleSelftest(check, temp) {
  console.log('\nThe Admin\'s Accounts, Invite codes and the four inboxes');
  const png = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]).toString('base64');
  check('a screenshot must be a picture by its first bytes, not by its label', !!cleanShot(png) && !cleanShot('data:image/png;base64,' + Buffer.from('<svg onload=x>').toString('base64')) && !cleanShot('data:text/html;base64,AAAA'));
  const root = path.join(temp, 'people-repo');
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'admin.tiles.json'), JSON.stringify({ site: { url: 'https://app.example.org' } }));
  let clock = Date.parse('2026-04-01T12:00:00Z');
  let setupCode = '';
  const dir = path.join(temp, 'people-book');
  let app = null;
  const server = await listen((q, r) => app.handle(q, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  app = createAdmin({ dir, root, project: 'People', now: () => clock, log: () => {}, onSetupCode: (c) => { setupCode = c; }, ticks: false });
  const owner = client(base);
  const sam = client(base);
  const anon = client(base);
  const send = (kind, body, origin, sub) => raw(base, 'POST', '/api/public/' + kind + (sub ? '/' + sub : ''), Object.assign({ 'Content-Type': 'text/plain' }, origin === null ? {} : { Origin: origin || 'https://app.example.org' }), JSON.stringify(body));
  try {
    let r = await owner.call('POST', '/api/setup/start', { setup: setupCode, name: 'owner', password: 'a good long passphrase' });
    const secret = r.json.secret;
    const codeNow = () => A.codeAt(secret, Math.floor(clock / 30000));
    await owner.call('POST', '/api/setup/finish', { setup: setupCode, code: codeNow() });
    const tick = () => { clock += 30000; return codeNow(); };
    // after a jump of the clock past a session's 12 hours, both sign in again
    const again = async () => { await owner.call('POST', '/api/signin', { name: 'owner', password: 'a good long passphrase', code: tick() }); await sam.call('POST', '/api/staff/signin', { name: 'sam', password: 'correct horse battery staple', code: A.codeAt(samSecretRef.v, Math.floor(clock / 30000)) }); };
    const samSecretRef = { v: null };

    // Accounts
    r = await owner.call('POST', '/api/admin/accounts', { name: 'sam', role: 'staff', code: tick() });
    const join = r.json.code;
    check('accounts: the owner makes a member with a fresh code, and the join code is shown once', r.status === 201 && /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(join) && !JSON.stringify((await owner.call('GET', '/api/admin/accounts')).json).includes(join));
    check('  the same code twice is refused', (await owner.call('POST', '/api/admin/accounts', { name: 'kim', role: 'staff', code: codeNow() })).status === 403);
    r = await sam.call('POST', '/api/staff/join/start', { code: join, password: 'short' });
    check('  joining asks for a real password', r.status === 400 && r.json.reason === 'password');
    r = await sam.call('POST', '/api/staff/join/start', { code: join, password: 'correct horse battery staple' });
    const samSecret = r.json.secret;
    samSecretRef.v = samSecret;
    r = await sam.call('POST', '/api/staff/join/finish', { code: join, totp: A.codeAt(samSecret, Math.floor(clock / 30000)) });
    check('  a member joins with the code, a password and an authenticator', r.status === 200 && r.json.name === 'sam');
    check('  and the join code is spent', (await anon.call('POST', '/api/staff/join/start', { code: join, password: 'another long passphrase' })).status === 403);
    const samCode = () => A.codeAt(samSecret, Math.floor(clock / 30000));
    r = await sam.call('POST', '/api/staff/signin', { name: 'sam', password: 'wrong long passphrase', code: samCode() });
    check('  a wrong password is refused', r.status === 403);
    clock += 30000;
    r = await sam.call('POST', '/api/staff/signin', { name: 'sam', password: 'correct horse battery staple', code: samCode() });
    check('  the member signs in, with an HttpOnly, SameSite=Strict cookie', r.status === 200 && /HttpOnly; SameSite=Strict/.test(r.headers.get('set-cookie') || ''));
    r = await sam.call('GET', '/api/admin/home');
    check('  a staff member sees the inboxes, not the Console, the Team board, Accounts or the agent keys', r.status === 200 && ['contact', 'helpdesk', 'feedback', 'access'].every((id) => r.json.tiles.some((t) => t.id === id)) && !['console', 'team', 'accounts', 'security'].some((id) => r.json.tiles.some((t) => t.id === id)) && r.json.agents === null);
    check('  and is refused them by the server too', (await sam.call('GET', '/api/admin/accounts')).status === 403 && (await sam.call('GET', '/api/team')).status === 401 && (await sam.call('GET', '/api/board')).status === 401 && (await sam.call('POST', '/api/admin/agents', { name: 'x', code: samCode() })).status === 403);

    // Contact and Help desk
    r = await send('contact', { name: 'Ana', contact: 'ana at home', message: 'Hello there' }, 'https://evil.example');
    check('contact: a form from a site not listed is refused', r.status === 403);
    r = await send('contact', { name: 'Ana', contact: 'ana at home' });
    check('  a missing message is refused, naming the field', r.status === 400 && JSON.parse(r.body).field === 'message');
    r = await send('contact', { name: 'Ana', contact: 'ana at home', subject: 'Hi', message: 'Hello‮ there' });
    check('  a message is taken from a listed site, with its direction tricks taken out', r.status === 201 && r.headers['access-control-allow-origin'] === 'https://app.example.org');
    await send('contact', { name: 'Bot', contact: 'x', message: 'buy now', website: 'http://spam.example' });
    r = await sam.call('GET', '/api/admin/inbox/contact');
    check('  a robot that fills the hidden field is answered as if kept, and dropped', r.json.items.length === 1 && !/‮/.test(r.json.items[0].fields.message));
    const contactId = r.json.items[0].id;
    r = await sam.call('POST', '/api/admin/inbox/contact/update', { id: contactId, status: 'responded', note: 'Answered from our mailbox.' });
    check('  staff set its state and leave a note', r.status === 200 && r.json.item.status === 'responded' && r.json.item.notes[0].by === 'sam');
    r = await send('helpdesk', { name: 'Ana', subject: 'Cannot save', message: 'It spins.' });
    const ticket = JSON.parse(r.body);
    check('help desk: a ticket answers with its number and a private token', r.status === 201 && ticket.token && ticket.id);
    r = await sam.call('POST', '/api/admin/inbox/helpdesk/update', { id: ticket.id, reply: 'Try again now.' });
    check('  a staff reply marks it answered', r.status === 200 && r.json.item.status === 'answered');
    r = await send('helpdesk', { id: ticket.id, token: ticket.token }, undefined, 'view');
    const seen = JSON.parse(r.body);
    check('  the person reads the reply with the token, and staff stay unnamed', r.status === 200 && seen.replies[0].text === 'Try again now.' && seen.replies[0].from === 'the team' && !r.body.includes('sam'));
    check('  a wrong token reads nothing', (await send('helpdesk', { id: ticket.id, token: 'x'.repeat(43) }, undefined, 'view')).status === 404);
    r = await send('helpdesk', { id: ticket.id, token: ticket.token, message: 'Works, thanks!' }, undefined, 'reply');
    check('  the person answers back and it opens again', r.status === 200 && JSON.parse(r.body).status === 'open');

    // Feedback
    r = await send('feedback', { page: '/shop?x=1', build: '1.2.3', rating: 4, message: 'Nice', screenshot: png });
    check('feedback: taken with a screenshot', r.status === 201);
    r = await sam.call('GET', '/api/admin/inbox/feedback');
    const fb = r.json.items[0];
    const shot = await fetch(base + '/api/admin/feedback/shot?id=' + fb.id, { headers: { Cookie: (await (async () => { const c = sam.forget(); sam.set(c); return c; })()) } });
    check('  the screenshot opens for staff as a picture with a strict policy, and not for a stranger', shot.status === 200 && shot.headers.get('content-type') === 'image/png' && /default-src 'none'/.test(shot.headers.get('content-security-policy') || '') && (await fetch(base + '/api/admin/feedback/shot?id=' + fb.id)).status === 401);
    r = await send('feedback', { message: 'x', screenshot: 'data:image/png;base64,' + Buffer.from('not a png').toString('base64') });
    check('  a screenshot that is not a picture is refused', r.status === 400);

    // Access requests and invite codes
    r = await send('access', { name: 'Lee', contact: 'lee at work', about: 'I test apps.' });
    r = await sam.call('GET', '/api/admin/inbox/access');
    const reqId = r.json.items[0].id;
    check('access: a request waits', r.json.items[0].status === 'waiting');
    r = await sam.call('POST', '/api/admin/inbox/access/decide', { id: reqId, decision: 'approved', code: samCode() });
    check('  a staff member cannot approve (access:write is the owner\'s and admins\')', r.status === 403);
    r = await owner.call('POST', '/api/admin/inbox/access/decide', { id: reqId, decision: 'approved', code: tick() });
    const invite = r.json.code;
    check('  the owner approves with a fresh code: a one-use invite code, shown once', r.status === 200 && /^[A-Z0-9-]{14}$/.test(invite) && r.json.item.status === 'approved');
    r = await owner.call('POST', '/api/admin/codes/keys', { name: 'app server', code: tick() });
    const siteKey = r.json.key;
    check('codes: the owner makes a site key, shown once', r.status === 201 && /^hs_[A-Za-z0-9_-]{43}$/.test(siteKey));
    const redeem = (c, key) => fetch(base + '/api/codes/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ code: c }) });
    check('  a redemption without the key is refused', (await redeem(invite, 'hs_' + 'x'.repeat(43))).status === 401);
    r = await redeem(invite, siteKey);
    check('  your app\'s server spends the code with the key', r.status === 200 && /access request/.test((await r.json()).label));
    check('  and a one-use code works once', (await redeem(invite, siteKey)).status === 404);
    r = await owner.call('POST', '/api/admin/codes', { label: 'testers', uses: 2, days: 1, code: tick() });
    const many = r.json.code;
    clock += 2 * 86400000;
    check('  a code past its date is refused', (await redeem(many, siteKey)).status === 404);
    await again();
    r = await owner.call('GET', '/api/admin/codes');
    check('  the list keeps the codes, never the codes themselves', r.status === 200 && r.json.codes.length === 2 && !JSON.stringify(r.json).includes(invite) && !JSON.stringify(r.json).includes(siteKey));

    // forgetting, locking, disabling
    r = await sam.call('POST', '/api/admin/inbox/contact/forget', { id: contactId, code: samCode() });
    check('forgetting a person is the owner\'s', r.status === 403);
    r = await owner.call('POST', '/api/admin/inbox/contact/forget', { id: contactId, code: tick() });
    check('  and it wipes what names them, keeping the item\'s state', r.status === 200 && r.json.item.forgotten && !Object.keys(r.json.item.fields).length);
    const accs = (await owner.call('GET', '/api/admin/accounts')).json.accounts;
    r = await owner.call('POST', '/api/admin/accounts/update', { id: accs[0].id, action: 'disable', code: tick() });
    check('accounts: a disabled member\'s session ends at once', r.status === 200 && (await sam.call('GET', '/api/admin/home')).status === 401);
    await owner.call('POST', '/api/admin/accounts/update', { id: accs[0].id, action: 'enable', code: tick() });
    const mallory = client(base);
    for (let i = 0; i < 5; i++) await mallory.call('POST', '/api/staff/signin', { name: 'sam', password: 'guess number ' + i, code: '000000' });
    clock += 30000;
    r = await sam.call('POST', '/api/staff/signin', { name: 'sam', password: 'correct horse battery staple', code: samCode() });
    check('  five wrong sign-ins lock the account, even for the right password', r.status === 429 || r.status === 403);
    clock += 16 * 60000;
    r = await sam.call('POST', '/api/staff/signin', { name: 'sam', password: 'correct horse battery staple', code: samCode() });
    check('  and the lock lifts after 15 minutes', r.status === 200);

    // keeping
    clock += 366 * 86400000;
    await app.inbox.sweep();
    await again();
    r = await owner.call('GET', '/api/admin/inbox/access');
    check('an item closed past its keeping time is deleted', r.json.items.length === 0);
    await app.flush();
    const audit = fs.readdirSync(path.join(dir, 'audit')).map((f) => fs.readFileSync(path.join(dir, 'audit', f), 'utf8')).join('');
    check('every change is in the audit log, and no code, key or password is', /account\.made/.test(audit) && /account\.joined/.test(audit) && /access\.approved/.test(audit) && /code\.redeemed/.test(audit) && /contact\.forgotten/.test(audit) && !audit.includes(join) && !audit.includes(invite) && !audit.includes(siteKey) && !audit.includes('correct horse battery staple'));
    check('the new books are kept 0600', process.platform === 'win32' || ['accounts.json', 'codes.json', 'inbox-contact.json', 'inbox-helpdesk.json'].every((f) => (fs.statSync(path.join(dir, f)).mode & 0o777) === 0o600));
  } finally {
    await app.flush();
    app.stop();
    await new Promise((x) => server.close(x));
  }
}
