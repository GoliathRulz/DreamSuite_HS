// CONSOLE SCREENS, part 2: Runs, The line, Suites and Speed, drawn from console_view's answer with the shared parts
// in ui/console-kit.js. Read only; everything is written with textContent.
// Flow: ui/console.js's load asks console_view for a section and calls its draw function here with the answer.
// Works with: ui/console-kit.js (window.DSConsole: tiles, filters, tables, charts), ui/console.js (load, draw).
(function () {
  'use strict';
  // What this part reads from the parts before it.
  const {
    C,
    PLACE,
    STATIONS,
    barsSvg,
    charts,
    columnsSvg,
    dayKey,
    drawer,
    dur,
    el,
    frame,
    held,
    lastDays,
    n,
    panel,
    pct,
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
  // RUNS: every build and run, filtered by kind, result and place, with its suites and last lines in the drawer.
  function drawRuns(d) {
    const f = held.runs.filter;
    const rs = d.runs || [];
    const pass = rs.filter((r) => r.result === 'pass').length;
    const fail = rs.filter((r) => r.result === 'fail').length;
    const rows = rs.filter(
      (r) =>
        (!f.kind || f.kind === 'all' || r.kind === f.kind) &&
        (!f.result || f.result === 'all' || r.result === f.result) &&
        (!f.place || f.place === 'all' || r.place === f.place) &&
        (!f.q ||
          [r.branch, r.subject, String(r.pr || ''), r.commit, r.machine, ...r.suites.map((s) => s.s)].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(f.q),
          )),
    );
    const { root, list, box } = frame(
      'runs',
      d.found
        ? n(rs.length, 'run') +
            ' on record, ' +
            fail +
            ' failed. Press a run for its checks, times and the last lines of each failed check.'
        : 'no runs yet. Every precheck and gate run lands here.',
      [
        ['runs', d.total || 0],
        ['active runs', d.active ?? 'Unknown'],
        ['passed', pass, 'good'],
        ['failed', fail, fail ? 'bad' : ''],
        ['pass rate', pct(pass, pass + fail)],
        ['from the local log', d.local || 0],
      ],
      [
        select(
          'Kind',
          [
            ['all', 'All'],
            ['precheck', 'Precheck'],
            ['gate', 'Gate'],
          ],
          f.kind,
          (v) => setF('runs', 'kind', v),
        ),
        select(
          'Result',
          [
            ['all', 'All'],
            ['pass', 'Pass'],
            ['fail', 'Fail'],
            ['running', 'Running'],
            ['cancelled', 'Cancelled'],
            ['skipped', 'Skipped'],
          ],
          f.result,
          (v) => setF('runs', 'result', v),
        ),
        select(
          'Where',
          [
            ['all', 'All'],
            ['local', 'This PC'],
            ['own-runner', 'Own runner'],
            ['cloud', 'Cloud'],
            ['hosted', 'Hosted'],
          ],
          f.place,
          (v) => setF('runs', 'place', v),
        ),
        search('branch, title, PR, commit or check', f.q, (v) => setF('runs', 'q', v)),
      ],
    );
    root.prepend(window.MissionRoute.breakdown(rows));
    if (rs.length) {
      const days = lastDays(14).map((dd) => ({
        k: dayKey(dd),
        label: dd.toLocaleDateString([], { month: 'short', day: 'numeric' }),
        short: dd.toLocaleDateString([], { day: 'numeric' }),
        p: 0,
        f: 0,
        o: 0,
      }));
      const at = new Map(days.map((x) => [x.k, x]));
      rs.forEach((r) => {
        const x = at.get(dayKey(r.started));
        if (!x) return;
        if (r.result === 'pass') x.p += 1;
        else if (r.result === 'fail') x.f += 1;
        else x.o += 1;
      });
      const bars = days.map((x) => ({
        label: x.label,
        short: x.short,
        parts: [
          { v: x.p, color: C.good, name: 'passed' },
          { v: x.f, color: C.bad, name: 'failed' },
          { v: x.o, color: C.other, name: 'other (running, cancelled, skipped)' },
        ],
      }));
      const [c1, t1] = with3d(
        'runs-days',
        columnsSvg(bars, 'Runs per day for 14 days, passed, failed and other'),
        bars,
      );
      const byPlace = {};
      rs.forEach((r) => {
        const k = window.MissionRoute.locationOf(r);
        byPlace[k] = byPlace[k] || { p: 0, f: 0, o: 0 };
        byPlace[k][r.result === 'pass' ? 'p' : r.result === 'fail' ? 'f' : 'o'] += 1;
      });
      const failCount = {};
      rs.forEach((r) =>
        r.suites.forEach((x) => {
          if (x.r === 'fail') failCount[x.s] = (failCount[x.s] || 0) + 1;
        }),
      );
      const worst = Object.entries(failCount)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);
      charts(root, [
        panel(
          'Runs per day, last 14 days',
          c1,
          [
            ['Passed', C.good],
            ['Failed', C.bad],
            ['Other', C.other],
          ],
          "The number over a column is that day's runs. Hover a part for its count.",
          t1,
        ),
        panel(
          'Results',
          ringSvg(
            [
              ['Passed', pass, C.good],
              ['Failed', fail, C.bad],
              ['Other', rs.length - pass - fail, C.other],
            ],
            'runs',
          ),
          [
            ['Passed', C.good],
            ['Failed', C.bad],
            ['Other', C.other],
          ],
          'Every run on record.',
        ),
        panel(
          'Where they ran',
          barsSvg(
            Object.entries(byPlace).map(([k, v]) => ({
              label: k,
              parts: [
                { v: v.p, color: C.good, name: 'passed' },
                { v: v.f, color: C.bad, name: 'failed' },
                { v: v.o, color: C.other, name: 'other' },
              ],
            })),
            'Runs by place',
          ),
          [
            ['Passed', C.good],
            ['Failed', C.bad],
            ['Other', C.other],
          ],
        ),
        worst.length
          ? panel(
              'Checks that failed most',
              barsSvg(
                worst.map(([k, v]) => ({ label: k, parts: [{ v, color: C.bad, name: 'failures' }] })),
                'Failures per check',
                '',
              ),
              null,
              'Fix the top one first: it broke the most runs.',
            )
          : null,
      ]);
    }
    list.append(
      ...table(
        'runs',
        ['Started', 'Kind', 'Where', 'Result', 'Time', 'Change', 'Failed checks'],
        rows,
        (r) => [
          when(r.started),
          r.kind,
          window.MissionRoute.locationOf(r),
          word(r.result, tone(r.result)),
          dur(r.seconds),
          (r.pr ? '#' + r.pr + ' ' : '') + (r.subject || r.branch) + ' (' + r.commit + ')',
          r.suites
            .filter((s) => s.r === 'fail')
            .map((s) => s.s)
            .join(', '),
        ],
        (r) => {
          const ul = el('ul', 'cv__suites');
          r.suites
            .slice()
            .sort((a, b) => (a.r === 'fail' ? -1 : 0) - (b.r === 'fail' ? -1 : 0) || (b.sec || 0) - (a.sec || 0))
            .forEach((s) => {
              const li = el('li');
              li.append(word(s.r, tone(s.r)), el('code', '', s.s), el('span', 'hint', s.sec != null ? dur(s.sec) : ''));
              if (s.left) li.append(el('span', 'hint', ' left ' + s.left.files + ' files behind'));
              if (s.tail) {
                const pre = el('pre', 'cv__tail');
                pre.textContent = s.tail.join('\n');
                li.append(pre);
              }
              ul.append(li);
            });
          drawer(
            box,
            (r.pr ? '#' + r.pr + ' ' : '') + (r.subject || r.branch || 'Run'),
            [
              ['Result', word(r.result, tone(r.result))],
              ['Started', when(r.started)],
              ['Took', dur(r.seconds)],
              ['Kind', r.kind],
              ['Where', window.MissionRoute.locationOf(r) + (r.os ? ' (' + r.os + ')' : '')],
              ['Branch', r.branch],
              ['Commit', r.commit],
              ['Why it ran', r.why],
              ['GitHub run', r.github ? r.github.repo + ' run ' + r.github.run + ' attempt ' + r.github.attempt : null],
              ['Checks', r.suites.length + ' (' + r.suites.filter((s) => s.r === 'fail').length + ' failed)'],
            ],
            ul,
          );
        },
      ),
    );
  }

  // THE LINE: each change and the station it reached, with what needs you on top.
  function drawLine(d) {
    const f = held.line.filter;
    const bs = d.builds || [];
    const furthest = (b) => {
      let at = null;
      STATIONS.forEach(([k]) => {
        if (b.stages && b.stages[k] && b.stages[k].light !== 'grey') at = k;
      });
      return at;
    };
    const red = bs.filter((b) => b.light === 'red').length;
    const live = bs.filter((b) => b.stages && b.stages.live && b.stages.live.light === 'green').length;
    const rows = bs.filter(
      (b) =>
        (!f.light || f.light === 'all' || b.light === f.light) &&
        (!f.q ||
          [b.title, String(b.pr || ''), b.branch].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(f.q),
          )),
    );
    const { root, list, box } = frame(
      'line',
      d.found
        ? n(bs.length, 'change') +
            ' on the line, ' +
            red +
            ' red. Each row is one change and the furthest station it reached.'
        : 'no changes yet. Each pull request and push shows here with the station it reached.',
      [
        ['changes', bs.length],
        ['red', red, red ? 'bad' : ''],
        ['live', live, 'good'],
        [
          'needs you',
          (d.needs || []).filter((n) => n.level !== 'grey').length,
          (d.needs || []).some((n) => n.level === 'red') ? 'bad' : '',
        ],
      ],
      [
        select(
          'Light',
          [
            ['all', 'All'],
            ['red', 'Red'],
            ['yellow', 'Running'],
            ['green', 'Green'],
            ['grey', 'Grey'],
          ],
          f.light,
          (v) => setF('line', 'light', v),
        ),
        search('title, pull request or branch', f.q, (v) => setF('line', 'q', v)),
      ],
    );
    if (bs.length) {
      const cnt = STATIONS.map(([k, label]) => {
        const c = { label, g: 0, r: 0, y: 0 };
        bs.forEach((b) => {
          const st = b.stages && b.stages[k];
          if (!st) return;
          if (st.light === 'green') c.g += 1;
          else if (st.light === 'red') c.r += 1;
          else if (st.light === 'yellow') c.y += 1;
        });
        return c;
      });
      const bars = cnt.map((c) => ({
        label: c.label,
        parts: [
          { v: c.g, color: C.good, name: 'green' },
          { v: c.r, color: C.bad, name: 'red' },
          { v: c.y, color: C.kept, name: 'running' },
        ],
      }));
      const [c1, t1] = with3d(
        'line-stations',
        columnsSvg(bars, 'Changes at each station: green, red and running'),
        bars,
      );
      const lights = { green: 0, red: 0, yellow: 0, grey: 0 };
      bs.forEach((b) => {
        lights[b.light || 'grey'] = (lights[b.light || 'grey'] || 0) + 1;
      });
      charts(root, [
        panel(
          'How far changes got',
          c1,
          [
            ['Green', C.good],
            ['Red', C.bad],
            ['Running', C.kept],
          ],
          'Each column is a station, left to right as a change travels. A tall red part is where the line breaks most.',
          t1,
        ),
        panel(
          'The line now',
          ringSvg(
            [
              ['Green', lights.green, C.good],
              ['Red', lights.red, C.bad],
              ['Running', lights.yellow, C.kept],
              ['Not started', lights.grey, C.none],
            ],
            'changes',
          ),
          [
            ['Green', C.good],
            ['Red', C.bad],
            ['Running', C.kept],
            ['Not started', C.none],
          ],
        ),
      ]);
    }
    if ((d.needs || []).length) {
      const ul = el('ul', 'cv__needs');
      d.needs.slice(0, 6).forEach((n) => {
        const li = el('li', 'cv__need cv__need--' + n.level);
        li.append(el('strong', '', n.title), el('span', 'hint', n.act));
        ul.append(li);
      });
      root.insertBefore(ul, root.querySelector('.cv__two'));
    }
    list.append(
      ...table(
        'line',
        ['Change', 'Light', ...STATIONS.map((s) => s[1])],
        rows,
        (b) => [
          (b.pr ? '#' + b.pr + ' ' : '') + (b.title || b.branch || b.key),
          word(b.light || 'grey', tone(b.light)),
          ...STATIONS.map(([k]) => {
            const s = b.stages && b.stages[k];
            return s ? word(s.word || s.light, tone(s.light)) : '-';
          }),
        ],
        (b) =>
          drawer(box, (b.pr ? '#' + b.pr + ' ' : '') + (b.title || 'Change'), [
            ['Branch', b.branch],
            ['Furthest station', (STATIONS.find((s) => s[0] === furthest(b)) || [0, 'none yet'])[1]],
            ...STATIONS.map(([k, label]) => {
              const s = b.stages && b.stages[k];
              return [
                label,
                s
                  ? (s.word || s.light) +
                    (s.at ? ', ' + when(s.at) : '') +
                    (s.minutes != null ? ', ' + s.minutes + ' min' : '')
                  : 'not yet',
              ];
            }),
            ['Runs', (b.runs || []).length],
          ]),
      ),
    );
  }

  // SUITES: every check of the last 30 days, slowest first, flaky and let-through marked.
  function drawSuites(d) {
    const f = held.suites.filter;
    const ss = d.suites || [];
    const rows = ss
      .filter(
        (s) =>
          (!f.only ||
            f.only === 'all' ||
            (f.only === 'flaky' && s.flaky) ||
            (f.only === 'failing' && s.fail) ||
            (f.only === 'let' && s.letThrough)) &&
          (!f.q || s.s.toLowerCase().includes(f.q)),
      )
      .sort((a, b) =>
        f.sort === 'fails' ? b.fail - a.fail : f.sort === 'runs' ? b.runs - a.runs : (b.usual || 0) - (a.usual || 0),
      );
    const fl = ss.filter((s) => s.flaky).length;
    const lt = (d.letThrough || []).length;
    const { root, list, box } = frame(
      'suites',
      ss.length
        ? n(ss.length, 'check') +
            ' ran in the last 30 days. ' +
            (fl ? fl + ' flaky: fix those first, they waste the most time.' : 'None is flaky.') +
            (lt ? ' ' + lt + ' failed at the gate after passing here (let through).' : '')
        : 'no checks have run in the last 30 days.',
      [
        ['checks', ss.length],
        ['flaky', fl, fl ? 'warn' : 'good'],
        ['let through', lt, lt ? 'bad' : 'good'],
        ['slowest usual', ss.length ? dur(Math.max(...ss.map((s) => s.usual || 0))) : '-'],
      ],
      [
        select(
          'Show',
          [
            ['all', 'All'],
            ['failing', 'Failed at least once'],
            ['flaky', 'Flaky'],
            ['let', 'Let through'],
          ],
          f.only,
          (v) => setF('suites', 'only', v),
        ),
        select(
          'Sort',
          [
            ['usual', 'Slowest first'],
            ['fails', 'Most failures'],
            ['runs', 'Most runs'],
          ],
          f.sort,
          (v) => setF('suites', 'sort', v),
        ),
        search('check name', f.q, (v) => setF('suites', 'q', v)),
      ],
    );
    if (ss.length) {
      const slow = ss
        .slice()
        .sort((a, b) => (b.usual || 0) - (a.usual || 0))
        .slice(0, 10);
      const tot = ss.reduce((a, x) => ({ p: a.p + x.pass, f: a.f + x.fail, k: a.k + x.kept, s: a.s + x.skip }), {
        p: 0,
        f: 0,
        k: 0,
        s: 0,
      });
      const bars = ss
        .slice()
        .sort((a, b) => b.runs - a.runs)
        .slice(0, 14)
        .map((x) => ({
          label: x.s,
          short: x.s.replace(/^check:/, ''),
          parts: [
            { v: x.pass, color: C.good, name: 'passed' },
            { v: x.fail, color: C.bad, name: 'failed' },
            { v: x.kept, color: C.kept, name: 'kept' },
          ],
        }));
      const [c1, t1] = with3d('suites-runs', columnsSvg(bars, 'Results per check over 30 days'), bars);
      charts(root, [
        panel(
          'Slowest checks (usual time, then the slowest on top)',
          barsSvg(
            slow.map((x) => ({
              label: x.s,
              parts: [
                { v: x.usual || 0, color: C.good, name: 'usual seconds' },
                { v: Math.max(0, (x.slowest || 0) - (x.usual || 0)), color: C.other, name: 'more on its slowest run' },
              ],
              note: dur(x.usual) + ' / ' + dur(x.slowest),
            })),
            'Usual and slowest seconds per check',
            ' s',
          ),
          [
            ['Usual time', C.good],
            ['Extra on its slowest run', C.other],
          ],
          'Speeding up the top check saves the most on every run.',
        ),
        panel(
          'Every check result, 30 days',
          ringSvg(
            [
              ['Passed', tot.p, C.good],
              ['Failed', tot.f, C.bad],
              ['Kept', tot.k, C.kept],
              ['Skipped', tot.s, C.other],
            ],
            'results',
          ),
          [
            ['Passed', C.good],
            ['Failed', C.bad],
            ['Kept', C.kept],
            ['Skipped', C.other],
          ],
          'Kept means nothing it read changed, so its pass was kept and no time was spent.',
        ),
        panel(
          'Results per check (busiest 14)',
          c1,
          [
            ['Passed', C.good],
            ['Failed', C.bad],
            ['Kept', C.kept],
          ],
          null,
          t1,
        ),
      ]);
    }
    list.append(
      ...table(
        'suites',
        ['Check', 'Usual time', 'Slowest', 'Runs', 'Failed', 'Last', 'Marks'],
        rows,
        (s) => {
          const m = el('span');
          if (s.flaky) m.append(word('flaky', 'warn'));
          if (s.letThrough) m.append(word('let through ' + s.letThrough, 'bad'));
          return [
            s.s,
            dur(s.usual),
            dur(s.slowest),
            s.runs,
            s.fail,
            s.lastResult ? word(s.lastResult, tone(s.lastResult)) : '-',
            m,
          ];
        },
        (s) => {
          const lts = (d.letThrough || []).filter((x) => x.s === s.s);
          const ul = el('ul', 'cv__suites');
          lts.forEach((x) => {
            const li = el('li');
            li.append(
              word(x.open ? 'open' : 'answered', x.open ? 'bad' : 'good'),
              el(
                'span',
                '',
                (x.pr ? '#' + x.pr : 'a push') +
                  ' on ' +
                  when(x.at) +
                  ': ' +
                  (x.how === 'passed-here'
                    ? 'passed in our check, failed at the gate'
                    : 'not run in our check, failed at the gate'),
              ),
            );
            ul.append(li);
          });
          drawer(
            box,
            s.s,
            [
              ['Runs in 30 days', s.runs],
              ['Passed', s.pass],
              ['Failed', s.fail],
              ['Kept from an earlier pass', s.kept],
              ['Skipped', s.skip],
              ['Usual time', dur(s.usual)],
              ['Slowest', dur(s.slowest)],
              ['Last ran', when(s.last)],
              [
                'Flaky',
                s.flaky
                  ? 'Yes: it failed and passed on the same code with the same tools. Flake is not a root cause: find why.'
                  : 'No',
              ],
            ],
            lts.length ? ul : null,
          );
        },
      ),
    );
  }

  // SPEED: each run against its allowance, double green for the week, and where the time went.
  function drawSpeed(d) {
    const pts = d.points || [];
    const dbl = d.double || {};
    const out = d.outside || [];
    const lim = d.limits || {};
    const { root, list, box } = frame(
      'speed',
      pts.length
        ? 'double green is ' +
            (dbl.percent == null ? 'not counted yet' : dbl.percent + '%') +
            ' this week (target ' +
            (dbl.target || lim.doubleGreenPercent) +
            '%), and ' +
            out.length +
            (out.length === 1 ? ' run' : ' runs') +
            ' went over the allowance.'
        : 'no timed runs in the last 14 days yet.',
      [
        ['runs timed (14 days)', pts.length],
        [
          'double green',
          dbl.percent == null ? '-' : dbl.percent + '%',
          dbl.percent != null && dbl.percent >= (dbl.target || 98) ? 'good' : 'warn',
        ],
        ['over allowance (7 days)', out.length, out.length ? 'warn' : 'good'],
        ['allowance', (lim.allowancePercent || 150) + '% + ' + (lim.slackMinutes || 10) + ' min'],
      ],
      null,
    );
    // The speed chart: one bar per run, its minutes against its allowance line.
    if (pts.length) {
      const W = 1000,
        H = 170,
        max = Math.max(...pts.map((p) => Math.max(p.minutes || 0, p.allowed || 0)), 1);
      const bw = Math.max(2, Math.floor((W - 40) / pts.length) - 2);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + (H + 20));
      svg.setAttribute('class', 'cv__chart');
      svg.setAttribute('role', 'img');
      const title = document.createElementNS(svg.namespaceURI, 'title');
      title.textContent = 'Minutes per run over the last 14 days; a marked bar went over its allowance';
      svg.append(title);
      pts.forEach((p, i) => {
        const x = 30 + i * (bw + 2);
        const h = Math.round(((p.minutes || 0) / max) * H);
        const r = document.createElementNS(svg.namespaceURI, 'rect');
        r.setAttribute('x', x);
        r.setAttribute('y', H - h + 4);
        r.setAttribute('width', bw);
        r.setAttribute('height', Math.max(h, 1));
        r.setAttribute('rx', 2);
        r.setAttribute(
          'class',
          p.outside ? 'cv__bar cv__bar--over' : p.result === 'fail' ? 'cv__bar cv__bar--fail' : 'cv__bar',
        );
        const t = document.createElementNS(svg.namespaceURI, 'title');
        t.textContent =
          when(p.at) +
          ': ' +
          p.minutes +
          ' min' +
          (p.allowed != null ? ' (allowed ' + p.allowed + ')' : '') +
          (p.outside ? ', over its allowance' : '');
        r.append(t);
        svg.append(r);
        if (p.allowed != null) {
          const l = document.createElementNS(svg.namespaceURI, 'line');
          const y = H - Math.round((p.allowed / max) * H) + 4;
          l.setAttribute('x1', x - 1);
          l.setAttribute('x2', x + bw + 1);
          l.setAttribute('y1', y);
          l.setAttribute('y2', y);
          l.setAttribute('class', 'cv__cap');
          svg.append(l);
        }
      });
      const lab = document.createElementNS(svg.namespaceURI, 'text');
      lab.setAttribute('x', 0);
      lab.setAttribute('y', 14);
      lab.setAttribute('class', 'cv__axis');
      lab.textContent = Math.round(max) + ' min';
      svg.append(lab);
      const fig = el('figure', 'cv__fig');
      fig.append(
        svg,
        el(
          'figcaption',
          'hint',
          "Each bar is a run; the short line over it is its allowance (its checks' usual time x " +
            (lim.allowancePercent || 150) +
            '% + ' +
            (lim.slackMinutes || 10) +
            ' min). Teal bars passed in time; lavender bars with a dashed edge went over their allowance; pink bars failed. Hover a bar for its numbers.',
        ),
      );
      root.insertBefore(fig, root.querySelector('.cv__two'));
    }
    const items = (dbl.items || [])
      .map((x) => Object.assign({ type: 'double' }, x))
      .concat(out.map((p) => Object.assign({ type: 'slow' }, p)));
    const KIND = {
      double: 'Double green',
      runner: 'Green on own runner',
      'main-red': 'Red on the default branch',
      flake: 'Flaky',
      escape: 'Passed here, failed at the gate',
      'runner-red': 'Red on own runner',
      unchecked: 'Red precheck before the gate',
      'no-precheck': 'No precheck before the gate',
    };
    list.append(
      ...table(
        'speed',
        ['What', 'When', 'Change', 'Detail'],
        items,
        (x) =>
          x.type === 'slow'
            ? [
                word('Over allowance', 'warn'),
                when(x.at),
                x.pr ? '#' + x.pr : x.kind,
                x.minutes + ' min (allowed ' + x.allowed + ')',
              ]
            : [
                word(KIND[x.kind] || x.kind, x.kind === 'double' || x.kind === 'runner' ? 'good' : 'bad'),
                when(x.at),
                x.pr ? '#' + x.pr : 'a push',
                (x.failed || []).join(', ') || (x.open ? 'open' : ''),
              ],
        (x) =>
          drawer(
            box,
            x.type === 'slow' ? 'Over its allowance' : KIND[x.kind] || x.kind,
            x.type === 'slow'
              ? [
                  ['When', when(x.at)],
                  ['Took', x.minutes + ' min'],
                  ['Usual', x.expected + ' min'],
                  ['Allowed', x.allowed + ' min'],
                  ['Where', PLACE[x.place] || x.place],
                  [
                    'Slower than usual',
                    (x.slow || []).map((s) => s.s + ' ' + dur(s.sec) + ' (usual ' + dur(s.usual) + ')').join('; ') ||
                      'no single check stands out',
                  ],
                ]
              : [
                  ['Change', x.pr ? '#' + x.pr : 'a push to the default branch'],
                  ['When', when(x.at)],
                  ['Failed checks', (x.failed || []).join(', ')],
                  ['Still open', x.open ? 'Yes' : 'No'],
                ],
          ),
      ),
    );
  }

  // What the other parts read from this one.
  Object.assign(window.DSConsole, { drawLine, drawRuns, drawSpeed, drawSuites });
})();
