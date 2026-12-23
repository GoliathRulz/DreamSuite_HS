// ai.mjs - AI connections and use, from what linked PCs report: which AI is connected on which PC and Mission now,
// how stable each connection has been, what the AIs asked DreamSuite to do and how it went, and a short list of what
// to improve, worked out from the numbers with no AI. It is the leadership roll-up of the PCs' connection lights.
// What a PC sends (src-tauri/src/commands/agent_links.rs ai_report): each Mission's lights by name, connection
// events (connected, closed, lost, back, failed, with a reason from a fixed list) and AI requests (time, AI, action,
// outcome, Mission name). Never a key, a code, message text or a folder path; this file keeps only fixed words.
// Counting rules, so the numbers stay honest: a normal close, a PC shutting down or a locked app is never a drop
// (the PC records those as closed, or not at all); an offline PC shows "no data", not a failure; a refusal is a
// person saying no, counted apart from failures; a percentage from fewer than SMALL tries says how few.
// Who sees it: the ai_view switch (Owner and Admins: every Mission and PC; anyone else given it: their own Missions
// and the PCs of people on those Missions, their team). People's names show only to roles with people_view; everyone
// else sees PC names.
// Flow: link.mjs sync -> fromDevice(device, info.app, v.ai); routes.mjs web_ai -> view(s, { days }).
// Works with: lib/db.mjs (migration 12: ai_events, ai_uses, devices.ai), lib/roles.mjs (ai_view), lib/link.mjs,
// web/public/ai.js and ai.html, docs/WEB-EDITION.md ("AI connections").
import { q } from './db.mjs';
import { can, need } from './roles.mjs';

// The words a row may hold; anything else is dropped or emptied.
export const AGENTS = ['claude', 'claudecode', 'codex', 'gemini', 'antigravity', 'lmstudio', 'other'];
export const EVENTS = ['connected', 'closed', 'lost', 'back', 'failed'];
export const REASONS = [
  'app_closed',
  'locked',
  'vault_closed',
  'old_kit',
  'bad_setting',
  'wrong_project',
  'unlisted',
  'check_failed',
  'no_answer',
];
const LIGHTS = ['grey', 'yellow', 'green'];
// The names people see for each AI and each reason.
export const AGENT_NAMES = {
  claude: 'Claude chat',
  claudecode: 'Claude Code',
  codex: 'Codex',
  gemini: 'Gemini CLI',
  antigravity: 'Antigravity',
  lmstudio: 'LM Studio',
  other: 'Another program',
};
export const REASON_WORDS = {
  app_closed: 'DreamSuite was closed',
  locked: 'DreamSuite was locked',
  vault_closed: 'the key vault was closed',
  old_kit: 'the Mission has an older kit',
  bad_setting: 'the AI setting needs a fix',
  wrong_project: 'the AI worked in another Mission',
  unlisted: 'the AI is not on the Mission list',
  check_failed: 'setup check failed (follow the recovery steps in Connections)',
  no_answer: 'no answer (the AI stopped without closing)',
  '': 'no reason given',
};
// Fewest tries before a percentage is shown without "only N so far".
export const SMALL = 10;
// Days a row is kept; older rows are removed at most once an hour.
const KEEP_DAYS = 400;
// A device that synced this recently counts as online (link.mjs ONLINE_MS).
const ONLINE_MS = 45 * 1000;
// Most rows one sync may add.
const MAX_ROWS = 100;
let pruned = 0;

// A whole number between 0 and max.
const n = (x, max) => Math.max(0, Math.min(max, Math.floor(Number(x) || 0)));
// Plain text of at most max characters, without control characters.
const plain = (x, max) =>
  [...String(x == null ? '' : x)]
    .filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127)
    .join('')
    .slice(0, max);
// A word from a list, or the fallback.
const pick = (x, list, or) => (list.includes(x) ? x : or);

// Keep only fixed evidence labels. No raw settings, approval handles or rule text leave the PC.
const FLAGS = [
  'full',
  'workspace',
  'read',
  'bypass',
  'silent',
  'network',
  'allow',
  'ask',
  'deny',
  'auto',
  'edits',
  'extra',
  'custom',
  'shell',
  'files',
  'write',
];
// Validate what the PC reported, stamping receipt independently of its clock.
function snapshot(ai, now) {
  const grants = Array.isArray(ai.grants)
    ? ai.grants
        .slice(0, 500)
        .filter(
          (g) =>
            g &&
            AGENTS.includes(g.agent) &&
            ['report_run', 'open_pull_request', 'data_query'].includes(g.action) &&
            n(g.remaining, 1800) > 0,
        )
        .map((g) => ({ agent: g.agent, action: g.action, until: Math.floor(now) + n(g.remaining, 1800) }))
    : null;
  const rows = Array.isArray(ai.baseline?.rows)
    ? ai.baseline.rows
        .slice(0, 500)
        .filter(
          (r) => r && ['codex', 'claudecode'].includes(r.agent) && ['user', 'local', 'project'].includes(r.source),
        )
        .map((r) => ({
          agent: r.agent,
          source: r.source,
          mission: plain(r.mission, 80),
          state: pick(r.state, ['missing', 'read'], 'unknown'),
          flags: FLAGS.filter((f) => Array.isArray(r.flags) && r.flags.includes(f)),
          changed: n(r.changed, now + 60),
          verified: n(r.verified, now + 60),
        }))
    : [];
  return {
    grants,
    rows,
    at: n(ai.baseline?.at, now + 60),
    received: Math.floor(now),
    limited: ai.grants?.length > 500 || ai.baseline?.rows?.length > 500,
  };
}
// DEVICE SYNC: keeps a PC's lights and adds its new events and requests. Times from the PC are kept only when they
// are within the last KEEP_DAYS and not ahead of now by more than a minute.
export async function fromDevice(d, app, ai) {
  if (!ai || typeof ai !== 'object') return;
  const now = Date.now() / 1000;
  const okAt = (t) => t > now - KEEP_DAYS * 86400 && t < now + 60;
  const lights = {};
  for (const [k, v] of Object.entries(ai.agents && typeof ai.agents === 'object' ? ai.agents : {}).slice(0, 10))
    if (AGENTS.includes(k)) lights[k] = pick(v, LIGHTS, 'grey');
  // Device states are independent of Mission membership. Accept only known IDs and finite states.
  const states = Object.fromEntries(
    [...AGENTS, 'ollama'].flatMap((id) => {
      const word = ai.states?.[id];
      const allowed = id === 'ollama' ? ['active', 'idle', 'empty', 'off'] : ['active', 'idle', 'repair', 'off'];
      return allowed.includes(word) ? [[id, word]] : [];
    }),
  );
  const missions = (Array.isArray(ai.missions) ? ai.missions : []).slice(0, 50).map((m) => ({
    name: plain(m && m.name, 80),
    listed: !!(m && m.listed),
    lights: Object.fromEntries(
      Object.entries(m && m.lights && typeof m.lights === 'object' ? m.lights : {})
        .slice(0, 10)
        .filter(([k]) => AGENTS.includes(k))
        .map(([k, v]) => [k, pick(v, LIGHTS, 'grey')]),
    ),
  }));
  // A report without lights (the PC could not read them this time) keeps the last ones.
  if (ai.agents || ai.missions)
    await q('UPDATE devices SET ai = $2 WHERE id = $1', [
      d.id,
      JSON.stringify({ agents: lights, states, missions, access: snapshot(ai, now) }),
    ]);
  const version = plain(app, 20);
  for (const e of (Array.isArray(ai.events) ? ai.events : []).slice(0, MAX_ROWS)) {
    const at = n(e && e.at, 4e9);
    if (!okAt(at) || !EVENTS.includes(e.event)) continue;
    await q(
      `INSERT INTO ai_events (device, at, agent, event, reason, mission, app) VALUES ($1, to_timestamp($2), $3, $4, $5, $6, $7)
       ON CONFLICT DO NOTHING`,
      [d.id, at, pick(e.agent, AGENTS, 'other'), e.event, pick(e.reason, REASONS, ''), plain(e.mission, 80), version],
    );
  }
  for (const u of (Array.isArray(ai.uses) ? ai.uses : []).slice(0, MAX_ROWS)) {
    const at = n(u && u.at, 4e9) + n(u?.part, 999999) / 1000000;
    if (!okAt(at)) continue;
    const action = plain(u.action, 40);
    if (!/^[a-z0-9_]{1,40}$/.test(action)) continue;
    await q(
      `INSERT INTO ai_uses (device, at, agent, action, outcome, mission) VALUES ($1, to_timestamp($2), $3, $4, $5, $6)
       ON CONFLICT DO NOTHING`,
      [d.id, at, pick(u.agent, AGENTS, 'other'), action, pick(u.outcome, OUTCOMES, 'other'), plain(u.mission, 80)],
    );
  }
  if (Date.now() - pruned > 3600 * 1000) {
    pruned = Date.now();
    await q(`DELETE FROM ai_events WHERE at < now() - make_interval(days => ${KEEP_DAYS})`);
    await q(`DELETE FROM ai_uses WHERE at < now() - make_interval(days => ${KEEP_DAYS})`);
  }
}
// The outcomes a request may have.
export const OUTCOMES = [
  'done',
  'failed',
  'refused',
  'waiting',
  'asked',
  'approved',
  'denied',
  'granted',
  'reused',
  'revoked',
  'other',
];

// The PCs and Mission names this person may see: every PC and Mission for the Owner and Admins; else their own PCs,
// their teammates' PCs (people on a Mission with them) and the Missions they are on.
async function scopeFor(s) {
  const all = can(s, 'missions_make') || can(s, 'people_view');
  const missions = (
    await q(
      all
        ? 'SELECT name FROM missions WHERE archived IS NULL'
        : 'SELECT m.name FROM missions m JOIN mission_people p ON p.mission = m.id WHERE m.archived IS NULL AND p.account = $1',
      all ? [] : [s.id],
    )
  ).map((r) => r.name.toLowerCase());
  const devices = await q(
    `SELECT d.id, d.name, d.seen, d.ai, d.info, a.name AS person, d.account FROM devices d JOIN accounts a ON a.id = d.account
     WHERE d.unlinked IS NULL ${
       all
         ? ''
         : `AND (d.account = $1 OR d.account IN (SELECT p2.account FROM mission_people p2 JOIN mission_people me
              ON me.mission = p2.mission AND me.account = $1 JOIN missions mm ON mm.id = me.mission
              WHERE mm.archived IS NULL))`
     } ORDER BY d.name`,
    all ? [] : [s.id],
  );
  return { all, missions: new Set(missions), devices };
}

// Whether a row's Mission name is one this person may see (a row with no Mission: only for the Owner and Admins, or
// on the person's own PC).
function seesMission(sc, name, own) {
  if (!name) return sc.all || own;
  return sc.all || sc.missions.has(String(name).toLowerCase());
}

// A percentage with how many it is out of, and a note when there are too few to trust.
function pct(part, whole) {
  if (!whole) return { value: null, of: 0, note: 'no data yet' };
  return {
    value: Math.round((100 * part) / whole),
    of: whole,
    note: whole < SMALL ? 'only ' + whole + (whole === 1 ? ' so far' : ' so far') : '',
  };
}

// The connection sessions in a list of one PC's and one AI's events, oldest first: each from connected or back to
// closed or lost (an open one ends at `end`). Returns the time connected, the drops, the drops that came back by
// themselves and the minutes each drop lasted. Stability counts a cohort: of the connections started in the period,
// how many never dropped (startsLost counts each such connection once); drops of a connection started earlier are
// carryDrops, reported apart.
export function sessions(rows, from, end) {
  let open = null;
  let lostAt = null;
  let mine = false;
  let hurt = false;
  const out = {
    seconds: 0,
    starts: 0,
    drops: 0,
    recovered: 0,
    dropMinutes: [],
    closed: 0,
    startsLost: 0,
    carryDrops: 0,
  };
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const t = r.t;
    // SQL sorts closed before connected on a tie. With no earlier live session the pair was a quick visit.
    // If already connected, keep the order: the first client closed and a replacement is still running.
    if (open === null && r.event === 'closed' && rows[i + 1]?.t === t && rows[i + 1].event === 'connected') {
      if (t >= from) {
        out.starts++;
        out.closed++;
      }
      i++;
      continue;
    }
    if (r.event === 'connected' || r.event === 'back') {
      if (r.event === 'back' && lostAt !== null) {
        out.recovered++;
        out.dropMinutes.push(Math.round((t - lostAt) / 60));
        lostAt = null;
      }
      if (r.event === 'connected' && open === null) {
        mine = t >= from;
        hurt = false;
        if (mine) out.starts++;
      }
      if (open === null) open = t;
    } else if (r.event === 'closed' || r.event === 'lost') {
      if (open !== null) out.seconds += Math.max(0, t - Math.max(open, from));
      open = null;
      if (r.event === 'lost' && t >= from) {
        out.drops++;
        lostAt = t;
        if (!mine) out.carryDrops++;
        else if (!hurt) out.startsLost++;
        hurt = true;
      }
      if (r.event === 'closed' && t >= from) out.closed++;
    }
  }
  if (open !== null) out.seconds += Math.max(0, end - Math.max(open, from));
  return out;
}

// ANYONE WITH ai_view: the whole picture for the last `days` days (1, 7 or 30, or any 1 to 400), with the period
// before it for the up or down arrows.
export async function view(s, { days } = {}) {
  need(s, 'ai_view');
  const d = n(days, 400) || 7;
  const now = Date.now() / 1000;
  const from = now - d * 86400;
  const before = from - d * 86400;
  const sc = await scopeFor(s);
  const names = can(s, 'people_view');
  const ids = sc.devices.map((x) => x.id);
  const byId = Object.fromEntries(sc.devices.map((x) => [x.id, x]));
  const own = (dev) => byId[dev] && byId[dev].account === s.id;
  const evs = ids.length
    ? (
        await q(
          `SELECT device, extract(epoch FROM at)::float8 AS t, agent, event, reason, mission, app FROM ai_events
           WHERE device = ANY($1) AND at > to_timestamp($2) ORDER BY at, event`,
          [ids, before - 86400],
        )
      ).filter((r) => seesMission(sc, r.mission, own(r.device)))
    : [];
  const uses = ids.length
    ? (
        await q(
          `SELECT device, extract(epoch FROM at)::float8 AS t, agent, action, outcome, mission FROM ai_uses
           WHERE device = ANY($1) AND at > to_timestamp($2) ORDER BY at DESC, action, outcome`,
          [ids, before],
        )
      ).filter((r) => seesMission(sc, r.mission, own(r.device)))
    : [];
  const pcName = (id) => (byId[id] ? byId[id].name : 'a PC');
  const who = (id) => (names && byId[id] ? byId[id].person : '');
  const online = (dev) => !!dev.seen && Date.now() - new Date(dev.seen).getTime() < ONLINE_MS;

  // CONNECTED NOW: each PC this person may see, with each AI's light per Mission; an offline PC shows no data.
  const nowRows = sc.devices.map((dev) => {
    const ai = dev.ai || { agents: {}, missions: [] };
    const on = online(dev);
    const age = Date.now() - Number(ai.access?.received) * 1000;
    const fresh = on && age >= 0 && age < ONLINE_MS;
    return {
      pc: dev.name,
      person: names ? dev.person : '',
      online: on,
      reported: fresh ? ai.access.received : 0,
      seen: dev.seen,
      app: (dev.info && dev.info.app) || '',
      missions: fresh
        ? (ai.missions || [])
            .filter((m) => seesMission(sc, m.name, dev.account === s.id))
            .map((m) => ({ name: m.name, listed: m.listed, lights: m.lights }))
        : [],
      agents: fresh ? ai.agents || {} : {},
      states: fresh ? ai.states || {} : {},
    };
  });
  const setUp = new Set();
  let greenNow = 0;
  for (const [i, r] of nowRows.entries())
    for (const [a, l] of Object.entries(r.agents)) {
      if (l !== 'grey') setUp.add(sc.devices[i].id + '|' + a);
      if (l === 'green') greenNow++;
    }

  // STABILITY: for each PC and AI, the sessions in this period and the one before.
  const groups = new Map();
  for (const r of evs) {
    const k = r.device + '|' + r.agent;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const stab = [];
  let starts = 0;
  let drops = 0;
  let startsB = 0;
  let dropsB = 0;
  for (const [k, rows] of groups) {
    const [dev, agent] = k.split('|');
    const devRow = byId[dev];
    const end = devRow && devRow.seen ? Math.min(now, new Date(devRow.seen).getTime() / 1000) : now;
    const cur = sessions(rows, from, end);
    const prev = sessions(
      rows.filter((r) => r.t < from),
      before,
      from,
    );
    const failed = {};
    for (const r of rows) if (r.event === 'failed' && r.t >= from) failed[r.reason] = (failed[r.reason] || 0) + 1;
    starts += cur.starts;
    drops += cur.startsLost;
    startsB += prev.starts;
    dropsB += prev.startsLost;
    // Drops per connection for each DreamSuite version this PC ran in the period and before.
    const byApp = {};
    for (const r of rows) {
      if (!r.app) continue;
      byApp[r.app] = byApp[r.app] || { starts: 0, drops: 0 };
      if (r.event === 'connected') byApp[r.app].starts++;
      if (r.event === 'lost') byApp[r.app].drops++;
    }
    stab.push({
      pc: pcName(dev),
      person: who(dev),
      agent,
      agent_name: AGENT_NAMES[agent] || agent,
      hours: Math.round(cur.seconds / 360) / 10,
      connections: cur.starts,
      closed: cur.closed,
      drops: cur.drops,
      recovered: cur.recovered,
      drop_minutes: cur.dropMinutes,
      failed: Object.entries(failed).map(([r, c]) => ({ reason: r, words: REASON_WORDS[r] || r, count: c })),
      carry_drops: cur.carryDrops,
      stability: pct(cur.starts - cur.startsLost, cur.starts),
      by_version: Object.entries(byApp).map(([v, x]) => ({ version: v, ...x })),
    });
  }
  stab.sort((a, b) => b.drops - a.drops || a.pc.localeCompare(b.pc));

  // USE AND SUCCESS: requests by AI, Mission and action; done and failed make the success rate, refused apart.
  const history = uses.filter((u) => u.t >= from);
  const cur = history.filter(
    (u) => !['granted', 'approved', 'asked', 'waiting', 'reused', 'revoked', 'denied'].includes(u.outcome),
  );
  const prevU = uses.filter((u) => u.t < from);
  const count = (list, key) => {
    const m = {};
    for (const u of list) m[key(u)] = (m[key(u)] || 0) + 1;
    return Object.entries(m)
      .map(([k, c]) => ({ key: k, count: c }))
      .sort((a, b) => b.count - a.count);
  };
  const outcome = (list) => ({
    done: list.filter((u) => u.outcome === 'done').length,
    failed: list.filter((u) => u.outcome === 'failed').length,
    refused: list.filter((u) => u.outcome === 'refused').length,
  });
  const oc = outcome(cur);
  const ob = outcome(prevU);
  const usedAgents = new Set(cur.map((u) => u.device + '|' + u.agent));
  const neverUsed = [...setUp]
    .filter((x) => !usedAgents.has(x))
    .map((x) => x.split('|'))
    .map(([dev, a]) => ({ pc: pcName(dev), agent: a, agent_name: AGENT_NAMES[a] || a }));
  const failReasons = count(
    evs.filter((r) => r.event === 'failed' && r.t >= from),
    (r) => r.reason,
  ).map((x) => ({ ...x, words: REASON_WORDS[x.key] || x.key }));

  // WHAT TO IMPROVE: from the numbers only, worst first.
  const improve = [];
  for (const r of stab) {
    if (r.drops >= 3)
      improve.push({
        kind: 'drops',
        words: `${r.agent_name} dropped ${r.drops} times on ${r.pc}${r.recovered ? ` (${r.recovered} came back by themselves)` : ''}.`,
        fix: 'Help: If it stops working',
      });
    const v = r.by_version;
    if (v.length >= 2) {
      const [a, b] = v.slice(-2);
      const rate = (x) => (x.starts ? x.drops / x.starts : 0);
      if (b.starts >= 5 && rate(b) > rate(a) + 0.2)
        improve.push({
          kind: 'update',
          words: `${r.agent_name} on ${r.pc} drops more since DreamSuite ${b.version} (${b.drops} of ${b.starts} connections) than on ${a.version} (${a.drops} of ${a.starts}).`,
          fix: 'Report it with the versions',
        });
    }
    for (const f of r.failed)
      if (['old_kit', 'bad_setting', 'wrong_project', 'unlisted', 'check_failed'].includes(f.reason) && f.count >= 1)
        improve.push({
          kind: f.reason,
          words: `${r.agent_name} on ${r.pc} was stopped ${f.count} time${f.count === 1 ? '' : 's'}: ${f.words}.`,
          fix:
            f.reason === 'check_failed'
              ? 'On this PC open Connections, follow the repair steps, test again and confirm a hello in that chat.'
              : f.reason === 'old_kit'
                ? 'Setup: Update the kit'
                : f.reason === 'bad_setting'
                  ? 'Keys and vault: Reconnect'
                  : 'Missions: Works with',
        });
  }
  if (oc.failed >= 3 && oc.failed > oc.done)
    improve.push({
      kind: 'failures',
      words: `More requests failed (${oc.failed}) than succeeded (${oc.done}).`,
      fix: 'See Success and failure',
    });

  const trend = (a, b) => (a === null || b === null ? null : a - b);
  const stabNow = pct(starts - drops, starts);
  const stabBefore = pct(startsB - dropsB, startsB);
  const succNow = pct(oc.done, oc.done + oc.failed);
  const succBefore = pct(ob.done, ob.done + ob.failed);
  return {
    at: new Date().toISOString(),
    days: d,
    names,
    small: SMALL,
    tiles: {
      connected: { now: greenNow, set_up: setUp.size },
      success: { ...succNow, change: trend(succNow.value, succBefore.value) },
      stability: { ...stabNow, change: trend(stabNow.value, stabBefore.value) },
      fix: { count: improve.length },
    },
    now: nowRows,
    stability: stab,
    use: {
      by_agent: count(cur, (u) => u.agent).map((x) => ({ ...x, words: AGENT_NAMES[x.key] || x.key })),
      by_mission: count(cur, (u) => u.mission || '(none)'),
      by_action: count(cur, (u) => u.action),
      never_used: neverUsed,
    },
    outcomes: { ...oc, before: ob, reasons: failReasons },
    improve,
    access: sc.devices.map((dev) => {
      const a = dev.ai?.access;
      const permitted = own(dev.id) || ['owner', 'admin'].includes(s.role);
      return {
        device: dev.id,
        pc: dev.name,
        person: who(dev.id),
        online: online(dev),
        permitted,
        received: a?.received || 0,
        at: a?.at || 0,
        limited: !!a?.limited,
        grants: permitted && Array.isArray(a?.grants) ? a.grants.filter((g) => g.until > now) : null,
        rows: permitted ? a?.rows || [] : [],
      };
    }),
    activity_total: history.length,
    activity: history.slice(0, 300).map((u) => ({
      at: new Date(u.t * 1000).toISOString(),
      device: u.device,
      pc: pcName(u.device),
      person: who(u.device),
      mission: u.mission,
      agent: AGENT_NAMES[u.agent] || u.agent,
      action: u.action,
      outcome: u.outcome,
    })),
  };
}
