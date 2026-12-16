// CONSOLE SCREENS, part 3: Team board, Channels, Reactor, Amazing3D rules and the VR test yard, drawn from
// console_view's answer. Read only, except the Team board, whose items are answered through ui/team.js.
// Flow: ui/console.js's load asks console_view for a section and calls its draw function here with the answer.
// Works with: ui/console-kit.js (window.DSConsole), ui/console.js (load, draw), ui/team.js (TeamAct).
(function () {
  'use strict';
  // What this part reads from the parts before it.
  const {
    C,
    PLACE,
    barsSvg,
    charts,
    columnsSvg,
    drawer,
    el,
    frame,
    held,
    n,
    panel,
    ringSvg,
    search,
    select,
    setF,
    table,
    tone,
    when,
    with3d,
    word,
  } = window.DSConsole;
  // TEAM BOARD: items between the owner and the AI agents, answered here with TeamAct (decisions take a 2FA Auth Code).
  function drawTeam(d) {
    const f = held.team.filter;
    const its = (d.items || []).slice().reverse();
    const waiting = its.filter((x) => x.approval && x.approval.state === 'waiting').length;
    const open = its.filter((x) => x.status !== 'resolved').length;
    const st = f.status || 'open';
    const rows = its.filter(
      (x) =>
        (st === 'all' || (st === 'open' ? x.status !== 'resolved' : x.status === st)) &&
        (!f.type || f.type === 'all' || x.type === f.type) &&
        (!f.q ||
          [x.title, x.body, x.from, x.to].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(f.q),
          )),
    );
    const { root, list, box } = frame(
      'team',
      its.length
        ? n(open, 'open item') + ', ' + waiting + ' waiting for your go-ahead. Press an item to answer it.'
        : 'the board is empty. Press New message to ask an agent something; agents post here too.',
      [
        ['open', open],
        ['waiting for you', waiting, waiting ? 'warn' : 'good'],
        ['resolved', its.length - open],
      ],
      [
        select(
          'Status',
          [['open', 'Open'], ['all', 'All'], ...d.statuses.map((s) => [s, s[0].toUpperCase() + s.slice(1)])],
          f.status || 'open',
          (v) => setF('team', 'status', v),
        ),
        select('Type', [['all', 'All'], ...d.types.map((s) => [s, s[0].toUpperCase() + s.slice(1)])], f.type, (v) =>
          setF('team', 'type', v),
        ),
        search('title, words or agent', f.q, (v) => setF('team', 'q', v)),
      ],
    );
    const T = window.TeamAct;
    if (T) {
      T.parties(its.flatMap((x) => [x.from, x.to]));
      const top = root.querySelector('.cv__top');
      if (top) top.append(T.newButton());
    }
    if (its.length) {
      const types = d.types
        .map((t) => ({
          label: t,
          o: its.filter((x) => x.type === t && x.status !== 'resolved').length,
          r: its.filter((x) => x.type === t && x.status === 'resolved').length,
        }))
        .filter((x) => x.o + x.r);
      const who = {};
      its.forEach((x) => {
        const k = (x.from || '?') + ' to ' + (x.to || '?');
        who[k] = (who[k] || 0) + 1;
      });
      charts(root, [
        panel(
          'Items by type',
          barsSvg(
            types.map((x) => ({
              label: x.label,
              parts: [
                { v: x.o, color: C.kept, name: 'open' },
                { v: x.r, color: C.good, name: 'resolved' },
              ],
            })),
            'Team board items by type',
          ),
          [
            ['Open', C.kept],
            ['Resolved', C.good],
          ],
        ),
        panel(
          'The board now',
          ringSvg(
            [
              ['Waiting for you', waiting, C.bad],
              ['Open', open - waiting, C.kept],
              ['Resolved', its.length - open, C.good],
            ],
            'items',
          ),
          [
            ['Waiting for you', C.bad],
            ['Open', C.kept],
            ['Resolved', C.good],
          ],
        ),
        panel(
          'Who talks to whom',
          barsSvg(
            Object.entries(who)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 8)
              .map(([k, v]) => ({ label: k, parts: [{ v, color: C.other, name: 'items' }] })),
            'Items between each pair',
          ),
          null,
          'The busiest pairs, by items posted.',
        ),
      ]);
    }
    list.append(
      ...table(
        'team',
        ['Item', 'Type', 'From', 'To', 'Status', 'Updated'],
        rows,
        (x) => [
          x.title,
          x.type,
          x.from,
          x.to,
          word(
            x.approval && x.approval.state === 'waiting' ? 'needs go-ahead' : x.status,
            x.approval && x.approval.state === 'waiting' ? 'warn' : tone(x.status),
          ),
          when(x.updatedAt || x.at),
        ],
        (x) => {
          const ul = el('ul', 'cv__suites');
          (x.history || [])
            .slice()
            .reverse()
            .forEach((h) => {
              const li = el('li');
              li.append(
                el('span', 'hint', when(h.at)),
                el('strong', '', ' ' + (h.name || h.by) + ' '),
                el('span', '', h.kind + (h.status ? ' to ' + h.status : '') + (h.words ? ': ' + h.words : '')),
              );
              ul.append(li);
            });
          const more = el('div');
          more.append(ul);
          if (T) more.append(T.panel(x));
          drawer(
            box,
            x.title,
            [
              ['Type', x.type],
              ['Tier', x.tier],
              ['From', x.from],
              ['To', x.to],
              ['Status', x.status],
              ['Go-ahead', x.approval ? x.approval.state : 'not needed'],
              ['Decided', x.decision ? x.decision.label : ''],
              ['Words', x.body],
              ['Opened', when(x.at)],
            ],
            more,
          );
        },
      ),
    );
  }

  // CHANNELS: the owner's words in, the AI's contract, the owner's decision, and the pull requests that came of it.
  function drawChan(d) {
    const f = held.chan.filter;
    const cs = d.channels || [];
    const open = cs.filter((c) => (d.open || []).includes(c.status)).length;
    const wait = cs.filter((c) => c.status === 'contract').length;
    const cst = f.status || 'open';
    const rows = cs.filter(
      (c) =>
        (cst === 'all' || (cst === 'open' ? (d.open || []).includes(c.status) : c.status === cst)) &&
        (!f.q ||
          [c.title, c.seed].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(f.q),
          )),
    );
    const { root, list, box } = frame(
      'chan',
      cs.length
        ? n(open, 'channel') + ' open, ' + n(wait, 'contract') + ' waiting for your approval in the Admin.'
        : 'no requirements channels yet. Open one in the Admin with your words; the AI drafts the contract.',
      [
        ['open', open],
        ['contract waiting', wait, wait ? 'warn' : 'good'],
        ['closed or dropped', cs.length - open],
      ],
      [
        select(
          'Status',
          [['open', 'Open'], ['all', 'All'], ...d.statuses.map((s) => [s, s[0].toUpperCase() + s.slice(1)])],
          f.status || 'open',
          (v) => setF('chan', 'status', v),
        ),
        search('title or your words', f.q, (v) => setF('chan', 'q', v)),
      ],
    );
    if (cs.length) {
      const order = d.statuses || [];
      const col = {
        seed: C.other,
        contract: C.bad,
        approved: C.kept,
        building: C.kept,
        live: C.good,
        closed: C.none,
        dropped: C.none,
      };
      charts(root, [
        panel(
          'Channels by status',
          barsSvg(
            order.map((st) => ({
              label: st,
              parts: [{ v: cs.filter((c) => c.status === st).length, color: col[st] || C.other, name: 'channels' }],
            })),
            'Channels in each status',
          ),
          null,
          'From your words (seed) to the contract, your approval, the build and live.',
        ),
        panel(
          'Open now',
          ringSvg(
            [
              ['Contract waiting for you', wait, C.bad],
              ['Other open', open - wait, C.kept],
              ['Closed or dropped', cs.length - open, C.none],
            ],
            'channels',
          ),
          [
            ['Contract waiting for you', C.bad],
            ['Other open', C.kept],
            ['Closed or dropped', C.none],
          ],
        ),
      ]);
    }
    list.append(
      ...table(
        'chan',
        ['Channel', 'Status', 'Tier', 'Pull requests', 'Updated'],
        rows,
        (c) => [
          c.title,
          word(c.status, c.status === 'contract' ? 'warn' : tone(c.status)),
          c.tier,
          (c.prs || []).length,
          when(c.updatedAt || c.openedAt),
        ],
        (c) => {
          const ul = el('ul', 'cv__suites');
          (c.notes || [])
            .slice()
            .reverse()
            .slice(0, 30)
            .forEach((n) => {
              const li = el('li');
              li.append(
                el('span', 'hint', when(n.at)),
                el('strong', '', ' ' + (n.kind || 'note') + ' '),
                el('span', '', n.text || n.words || ''),
              );
              ul.append(li);
            });
          const contract = c.contract
            ? typeof c.contract === 'string'
              ? c.contract
              : c.contract.text || c.contract.summary || JSON.stringify(c.contract)
            : 'not drafted yet';
          drawer(
            box,
            c.title,
            [
              ['Status', c.status],
              ['Your words', c.seed],
              ['Contract', contract],
              ['Opened', when(c.openedAt) + (c.openedBy ? ' by ' + c.openedBy : '')],
              ['Pull requests', (c.prs || []).map((p) => '#' + (p.pr || p)).join(', ')],
              ['Work before approval', c.beforeApproval ? 'Yes: work started before you approved' : 'No'],
            ],
            ul,
          );
        },
      ),
    );
  }

  // REACTOR: the decision tables, every row in plain words, and what the linter says about their shape.
  function drawReactor(d) {
    const f = held.reactor.filter;
    const rows = [];
    (d.tables || []).forEach((t) => t.rows.forEach((r) => rows.push(Object.assign({ table: t.name, hit: t.hit }, r))));
    const shown = rows.filter(
      (r) =>
        (!f.table || f.table === 'all' || r.table === f.table) &&
        (!f.kind || f.kind === 'all' || (r.then && r.then.kind === f.kind)) &&
        (!f.q || JSON.stringify(r).toLowerCase().includes(f.q)),
    );
    const wr = (d.wired_by_app || {}).reactor || {};
    const { root, list, box } = frame(
      'reactor',
      d.found
        ? (d.tables || []).length +
            ((d.tables || []).length === 1 ? ' table' : ' tables') +
            ' with ' +
            rows.length +
            ' rows' +
            (wr.state === 'seeded' ? ", started for you from the kit's seed just now" : '') +
            '. ' +
            ((d.problems || []).length
              ? (d.problems || []).length + ' shape problems to fix (listed below).'
              : 'Their shape is sound.')
        : "No reactor tables yet. They start by themselves, from the kit's seed, once Set it up (Home) puts the kit in this mission. Nothing to type.",
      [
        ['tables', (d.tables || []).length],
        ['rows', rows.length],
        ['refuse rows', rows.filter((r) => r.then && r.then.kind === 'REFUSE').length],
        [
          'shape problems',
          d.found ? (d.problems || []).length : '-',
          !d.found ? '' : (d.problems || []).length ? 'bad' : 'good',
        ],
      ],
      [
        select('Table', [['all', 'All'], ...(d.tables || []).map((t) => [t.name, t.name])], f.table, (v) =>
          setF('reactor', 'table', v),
        ),
        select(
          'Asks',
          [
            ['all', 'All'],
            ['STEP', 'Step'],
            ['ASK', 'Ask'],
            ['READ', 'Read'],
            ['REFUSE', 'Refuse'],
          ],
          f.kind,
          (v) => setF('reactor', 'kind', v),
        ),
        search('row, rule or words', f.q, (v) => setF('reactor', 'q', v)),
      ],
    );
    if (rows.length) {
      const K = [
        ['REFUSE', 'Refuse', C.bad],
        ['ASK', 'Ask', C.other],
        ['STEP', 'Step', C.kept],
        ['READ', 'Read', C.good],
      ];
      const bars = (d.tables || []).map((t) => ({
        label: t.name,
        parts: K.map(([k, nm, c]) => ({
          v: t.rows.filter((r) => r.then && r.then.kind === k).length,
          color: c,
          name: nm,
        })),
      }));
      const [c1, t1] = with3d('reactor-tables', columnsSvg(bars, 'Rows per table by what they ask'), bars);
      charts(root, [
        panel(
          'Rows per table',
          c1,
          K.map(([, nm, c]) => [nm, c]),
          'Refuse rows stop a change; Ask rows need you.',
          t1,
        ),
        panel(
          'What the rows ask',
          ringSvg(
            K.map(([k, nm, c]) => [nm, rows.filter((r) => r.then && r.then.kind === k).length, c]),
            'rows',
          ),
          K.map(([, nm, c]) => [nm, c]),
        ),
      ]);
    }
    const extra = el('div');
    if ((d.problems || []).length) {
      const ul = el('ul', 'cv__needs');
      d.problems.forEach((p) => {
        const li = el('li', 'cv__need cv__need--red');
        li.append(el('strong', '', p));
        ul.append(li);
      });
      extra.append(ul);
    }
    if ((d.drive || []).length) {
      const ul = el('ul', 'cv__needs');
      d.drive.forEach((x) => {
        const li = el('li', 'cv__need cv__need--grey');
        li.append(
          el('strong', '', 'Driving: ' + (x.says || x.id)),
          el('span', 'hint', (x.by ? 'by ' + x.by : '') + (x.measure ? ', measured by ' + x.measure : '')),
        );
        ul.append(li);
      });
      extra.append(ul);
    }
    root.insertBefore(extra, root.querySelector('.cv__two'));
    list.append(
      ...table(
        'reactor',
        ['Table', 'Row', 'Rule', 'Asks', 'Says'],
        shown,
        (r) => [
          r.table,
          r.id,
          r.rule,
          r.then
            ? word(r.then.kind || 'case', r.then.kind === 'REFUSE' ? 'bad' : r.then.kind === 'ASK' ? 'warn' : 'grey')
            : '-',
          r.then ? r.then.text || (r.then.case ? 'hands over to ' + r.then.case : '') : '',
        ],
        (r) => {
          const pre = el('pre', 'cv__tail');
          pre.textContent = JSON.stringify(r.when, null, 2);
          drawer(box, r.id || 'Row', [
            ['Table', r.table + ' (' + r.hit + ')'],
            ['Rule it carries out', r.rule],
            ['Asks', r.then && r.then.kind],
            ['Says', r.then && r.then.text],
            ['Hands over to', r.then && r.then.case],
            ['When (facts it reads)', pre],
          ]);
        },
      ),
    );
  }

  // AMAZING3D: every 3D rule, searchable by words, kind and area; the build checklist on top; where they came from.
  function drawA3d(d) {
    const f = held.a3d.filter;
    const ws = (f.q || '').split(/\s+/).filter(Boolean);
    const rows = d.rows.filter(
      (r) =>
        (!f.kind || f.kind === 'all' || r.kinds.includes(f.kind) || r.kinds.includes('any')) &&
        (!f.area || f.area === 'all' || r.area === f.area) &&
        ws.every((w) => [r.id, r.title, r.area].concat(r.tags, r.topics).join(' ').toLowerCase().includes(w)),
    );
    const src = d.source || {};
    const { root, list, box } = frame(
      'a3d',
      d.count +
        ' 3D rules, each one paid for by a real model, and an ' +
        ((d.checklist && d.checklist.steps) || []).length +
        '-step build checklist. Search a word, pick your kind of model, press a rule for what holds it.',
      [
        ['rules', d.count],
        ['areas', (d.lists.areas || []).length],
        ['model kinds', (d.kinds || []).length],
        ['from rig kit', src.rigKit ? src.rigKit.commit : '-'],
      ],
      [
        select(
          'Kind of model',
          [
            ['all', 'All'],
            ...(d.kinds || []).filter((k) => k !== 'any').map((k) => [k, k[0].toUpperCase() + k.slice(1)]),
          ],
          f.kind,
          (v) => setF('a3d', 'kind', v),
        ),
        select('Area', [['all', 'All'], ...(d.lists.areas || []).map((a) => [a, a])], f.area, (v) =>
          setF('a3d', 'area', v),
        ),
        search('face, hands, hair, paint...', f.q, (v) => setF('a3d', 'q', v)),
      ],
    );
    if (d.checklist && (d.checklist.steps || []).length) {
      const det = el('details', 'card cv__check');
      det.append(el('summary', '', 'The build checklist (' + d.checklist.steps.length + ' steps)'));
      const ol = el('ol');
      d.checklist.steps.forEach((x) => {
        const li = el('li');
        li.append(el('strong', '', x.title + ': '), el('span', '', x.text));
        ol.append(li);
      });
      det.append(ol);
      root.insertBefore(det, root.querySelector('.cv__two'));
    }
    {
      const areas = {};
      d.rows.forEach((r) => {
        areas[r.area] = (areas[r.area] || 0) + 1;
      });
      const bars = Object.entries(areas)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 14)
        .map(([k, v]) => ({
          label: k,
          short: k.length > 9 ? k.slice(0, 8) + '…' : k,
          parts: [{ v, color: C.kept, name: 'rules' }],
        }));

      const kinds = (d.kinds || [])
        .filter((k) => k !== 'any')
        .map((k) => [k, d.rows.filter((r) => r.kinds.includes(k)).length])
        .sort((a, b) => b[1] - a[1]);
      const held = d.rows.filter((r) => r.held && !/written/i.test(r.held)).length;
      charts(root, [
        panel(
          'Rules per area (largest 14)',
          barsSvg(
            bars.map((b) => ({ label: b.label, parts: b.parts })),
            'Amazing3D rules per area',
          ),
          null,
          'The biggest areas hold the most hard-won lessons.',
        ),
        panel(
          'Rules for each kind of model',
          barsSvg(
            kinds.map(([k, v]) => ({ label: k, parts: [{ v, color: C.good, name: 'rules' }] })),
            'Rules per kind of model',
          ),
          null,
          'A rule for any model counts under every kind.',
        ),
        panel(
          'Held by a check',
          ringSvg(
            [
              ['Held by a check or step', held, C.good],
              ['Written rule only', d.rows.length - held, C.other],
            ],
            'rules',
          ),
          [
            ['Held by a check or step', C.good],
            ['Written rule only', C.other],
          ],
        ),
      ]);
    }
    list.append(
      ...table(
        'a3d',
        ['Rule', 'Area', 'Says', 'For'],
        rows,
        (r) => [r.id, r.area, r.title, r.kinds.join(', ')],
        (r) =>
          drawer(box, r.id + ': ' + r.title, [
            ['Area', r.area],
            ['For models', r.kinds.join(', ')],
            ['Tags', (r.tags || []).join(', ')],
            ['Topics', (r.topics || []).join(', ')],
            ['Held by', r.held || 'a written rule only'],
          ]),
      ),
    );
  }

  // VR TEST YARD: every check the kit plays on its stand-in Quest 3 and Vision Pro, whether the mission has them wired,
  // its VR pages, and the runs that played check:vr. The checks run in the precheck and the gate, never from here.
  function drawVr(d) {
    const f = held.vr.filter;
    const ws = (f.q || '').split(/\s+/).filter(Boolean);
    const H = d.headsets || {};
    const w = d.wired || {};
    const ready = w.config && w.script && w.suite;
    const wv = (d.wired_by_app || {}).vr || {};
    const last = (d.runs || [])[0];
    const lastR = last
      ? last.suites.some((x) => x.r === 'fail')
        ? 'fail'
        : last.suites.some((x) => x.r === 'pass')
          ? 'pass'
          : 'kept'
      : null;
    const rows = (d.checks || []).filter(
      (c) =>
        (!f.area || f.area === 'all' || c.area === f.area) &&
        (!f.level || f.level === 'all' || c.level === f.level) &&
        (!f.hs || f.hs === 'all' || !c.headsets || c.headsets.includes(f.hs)) &&
        ws.every((x) => [c.id, c.area, c.name, c.rule].join(' ').toLowerCase().includes(x)),
    );
    const areas = [...new Set((d.checks || []).map((c) => c.area))];
    const short = ready
      ? n((d.pages || []).length, 'VR page') +
        ' played on the ' +
        Object.values(H).join(' and ') +
        ' stand-ins in every precheck and gate. ' +
        (last
          ? 'The newest VR run ' +
            (lastR === 'fail'
              ? 'failed: its last lines are open below.'
              : lastR === 'pass'
                ? 'passed.'
                : 'kept an earlier pass.')
          : 'No VR run is in the book yet.')
      : !w.runner
        ? 'The VR checks set themselves up once Set it up (Home) puts the kit in this mission. Nothing to type.'
        : wv.state === 'none' && !(wv.missing || []).length
          ? 'No page in this mission uses WebXR, so there is nothing to play in VR. VR stays optional: when a page gets an Enter VR button, this screen wires it into every precheck and gate by itself.'
          : 'A page uses WebXR, but its Enter VR button has no name the app can find. The note below says which page and what to do.';
    const { root, list, box } = frame(
      'vr',
      short,
      [
        ['checks', (d.checks || []).length],
        ['must pass', (d.checks || []).filter((c) => c.level === 'must').length],
        ['VR pages', (d.pages || []).length],
        ['newest VR run', lastR || '-', lastR === 'fail' ? 'bad' : lastR === 'pass' ? 'good' : ''],
      ],
      [
        select('Area', [['all', 'All'], ...areas.map((a) => [a, a[0].toUpperCase() + a.slice(1)])], f.area, (v) =>
          setF('vr', 'area', v),
        ),
        select(
          'Level',
          [
            ['all', 'All'],
            ['must', 'Must pass'],
            ['should', 'Should (warns)'],
          ],
          f.level,
          (v) => setF('vr', 'level', v),
        ),
        select('Headset', [['all', 'Both'], ...Object.entries(H)], f.hs, (v) => setF('vr', 'hs', v)),
        search('pinch, sound, recentre...', f.q, (v) => setF('vr', 'q', v)),
      ],
    );
    const extra = el('div');
    if (ready && wv.state === 'wired') {
      const p = el(
        'p',
        'hint',
        'DreamSuite set this up for you just now: ' +
          (wv.pages || []).join(', ') +
          ' in harness.vr.json, and check:vr in package.json and the suites. Commit them with your next change.',
      );
      extra.append(p);
    }
    if ((wv.missing || []).length) {
      const ul = el('ul', 'cv__needs');
      wv.missing.forEach((pg) => {
        const li = el('li', 'cv__need cv__need--yellow');
        li.append(
          el('strong', '', pg + ' uses WebXR, but its Enter VR button has no id the app can find'),
          el(
            'span',
            'hint',
            'Give that button an id with vr in it, such as id="enter-vr" (or ask your AI agent to). This screen then wires the page in by itself.',
          ),
        );
        ul.append(li);
      });
      extra.append(ul);
    }
    if ((d.pages || []).length) {
      const ul = el('ul', 'cv__needs');
      d.pages.forEach((pg) => {
        const li = el('li', 'cv__need cv__need--grey');
        li.append(
          el('strong', '', (pg.name || 'page') + ' ' + pg.path),
          el(
            'span',
            'hint',
            'on ' +
              pg.headsets.map((h) => H[h] || h).join(' and ') +
              (pg.skips.length ? '; skips ' + pg.skips.join(', ') : ''),
          ),
        );
        ul.append(li);
      });
      extra.append(ul);
    }
    if ((d.runs || []).length) {
      const det = el('details', 'card cv__check');
      det.append(el('summary', '', 'VR runs (' + d.runs.length + ', newest first)'));
      const ol = el('ol');
      d.runs.slice(0, 20).forEach((r) => {
        const li = el('li');
        const bad = r.suites.find((x) => x.r === 'fail');
        li.append(
          word(bad ? 'fail' : (r.suites[0] || {}).r || '-', tone(bad ? 'fail' : (r.suites[0] || {}).r)),
          el(
            'span',
            '',
            ' ' +
              when(r.started) +
              ', ' +
              (PLACE[r.place] || r.place) +
              ', ' +
              (r.pr ? 'pull request ' + r.pr : r.branch || r.commit),
          ),
        );
        if (bad && bad.tail) {
          const pre = el('pre', 'cv__tail');
          pre.textContent = bad.tail.join('\n');
          li.append(pre);
        }
        ol.append(li);
      });
      det.append(ol);
      if (lastR === 'fail') det.open = true;
      extra.append(det);
    }
    root.insertBefore(extra, root.querySelector('.cv__two'));
    if ((d.checks || []).length) {
      const bars = areas.map((a) => ({
        label: a,
        parts: [
          { v: d.checks.filter((c) => c.area === a && c.level === 'must').length, color: C.bad, name: 'must pass' },
          {
            v: d.checks.filter((c) => c.area === a && c.level === 'should').length,
            color: C.other,
            name: 'should (warns)',
          },
        ],
      }));
      const [c1, t1] = with3d('vr-areas', columnsSvg(bars, 'VR checks per area, must and should'), bars);
      const both = d.checks.filter((c) => !c.headsets && !c.once).length,
        q = d.checks.filter((c) => c.headsets && c.headsets.length === 1 && c.headsets[0] === 'quest3').length,
        vp = d.checks.filter((c) => c.headsets && c.headsets.length === 1 && c.headsets[0] === 'visionpro').length,
        once = d.checks.filter((c) => c.once).length;
      charts(root, [
        panel(
          'Checks per area',
          c1,
          [
            ['Must pass', C.bad],
            ['Should (warns)', C.other],
          ],
          'From getting in, through frames and hands, to sound.',
          t1,
        ),
        panel(
          'Which headset plays them',
          ringSvg(
            [
              ['Both stand-ins', both, C.kept],
              ['Quest 3 only', q, C.good],
              ['Vision Pro only', vp, C.other],
              ['Once a page, no headset', once, C.none],
            ],
            'checks',
          ),
          [
            ['Both stand-ins', C.kept],
            ['Quest 3 only', C.good],
            ['Vision Pro only', C.other],
            ['Once a page', C.none],
          ],
        ),
      ]);
    }
    list.append(
      ...table(
        'vr',
        ['Check', 'Area', 'Level', 'Headsets', 'Holds'],
        rows,
        (c) => [
          c.id,
          c.area,
          word(c.level === 'must' ? 'must' : 'should', c.level === 'must' ? 'bad' : 'warn'),
          c.once ? 'once a page' : (c.headsets || Object.keys(H)).map((h) => H[h] || h).join(', '),
          c.name,
        ],
        (c) =>
          drawer(box, c.id, [
            ['What it holds', c.name],
            ['Level', c.level === 'must' ? 'Must pass: a failure fails the run' : 'Should: a miss only warns'],
            [
              'Played on',
              c.once
                ? 'once a page, no headset needed'
                : (c.headsets || Object.keys(H)).map((h) => H[h] || h).join(' and '),
            ],
            ['The rule it comes from', c.rule],
            [
              'What it cannot prove',
              "How it looks in the lenses, how fast the headset's own chip draws it, or comfort: only a person in the headset can say those.",
            ],
          ]),
      ),
    );
  }

  // What the other parts read from this one.
  Object.assign(window.DSConsole, { drawA3d, drawChan, drawReactor, drawTeam, drawVr });
})();
