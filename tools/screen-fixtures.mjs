// Sample answers for the automated screen test (tools/screen-test.mjs): made-up runs, checks, team items and the rest,
// shaped exactly like what src-tauri/engine/console-view.mjs prints, so the screens can be drawn "full" with no
// mission. Every value here is test data; nothing is read from a real project and no key or secret appears.
// Flow: screen-test.mjs calls fixtures(now) once and hands the result to the page's mocked invoke; the a3d and vr
// sections are added there from the kit itself, because those come from kit files, not from a mission's books.
// Works with: tools/screen-test.mjs, ui/console.js (draws these), src-tauri/engine/console-view.mjs (the real shape).

// Builds the console_view answers for the sections that read a mission's books, with times counted back from now.
export function fixtures(now) {
  const iso = (m) => new Date(now - m * 60000).toISOString();
  const runs = Array.from({ length: 27 }, (_, i) => ({
    id: 'r' + i,
    started: iso(i * 90),
    kind: i % 3 ? 'precheck' : 'gate',
    place: i % 3 ? 'local' : 'own-runner',
    result: i === 0 || i === 7 ? 'fail' : 'pass',
    seconds: 200 + i * 13,
    why: 'push',
    branch: 'feature-' + i,
    subject: 'Change number ' + i,
    pr: 40 + i,
    commit: 'abc' + (1000 + i),
    machine: 'Test machine',
    os: 'win32',
    github: null,
    suites: [
      {
        s: 'check:unit',
        r: i === 0 || i === 7 ? 'fail' : 'pass',
        sec: 40,
        tail: i === 0 ? ['AssertionError: expected Goodbye to be Hello', '    at greet.test.js:4'] : undefined,
      },
      { s: 'check:lint', r: 'pass', sec: 12 },
      { s: 'check:e2e', r: 'kept', sec: 160 },
    ],
  }));
  const suite = (s, pass, fail, kept, usual, flaky, letThrough, lastResult) => ({
    s,
    runs: 27,
    pass,
    fail,
    kept,
    skip: 0,
    usual,
    slowest: Math.round(usual * 1.4),
    last: iso(1),
    lastResult,
    flaky,
    letThrough,
  });
  return {
    runs: { section: 'runs', found: true, total: 27, local: 18, dropped: 0, runs },
    suites: {
      section: 'suites',
      found: true,
      suites: [
        suite('check:e2e', 20, 2, 5, 160, true, 1, 'pass'),
        suite('check:unit', 25, 2, 0, 40, false, 0, 'fail'),
        suite('check:lint', 27, 0, 0, 12, false, 0, 'pass'),
      ],
      flaky: [{ s: 'check:e2e' }],
      letThrough: [{ s: 'check:e2e', pr: 51, at: iso(300), how: 'passed-here', open: true }],
      slowest: [],
    },
    speed: {
      section: 'speed',
      found: true,
      limits: { allowancePercent: 150, slackMinutes: 10, doubleGreenPercent: 98 },
      points: runs
        .slice()
        .reverse()
        .map((r, i) => ({
          run: r.id,
          at: r.started,
          kind: r.kind,
          place: r.place,
          pr: r.pr,
          result: r.result,
          minutes: 3 + (i % 5) * 1.5 + (i === 20 ? 14 : 0),
          expected: 4,
          allowed: 16,
          outside: i === 20,
          suites: 3,
          slow: i === 20 ? [{ s: 'check:e2e', sec: 900, usual: 160 }] : [],
        })),
      outside: [
        {
          run: 'r6',
          at: iso(500),
          place: 'local',
          pr: 46,
          minutes: 23,
          expected: 4,
          allowed: 16,
          outside: true,
          slow: [{ s: 'check:e2e', sec: 900, usual: 160 }],
        },
      ],
      double: {
        counted: 9,
        green: 8,
        percent: 88.9,
        target: 98,
        counts: {},
        items: [
          { pr: 51, kind: 'escape', at: iso(300), failed: ['check:e2e'], open: true },
          { pr: 50, kind: 'double', at: iso(400), failed: [], open: false },
        ],
      },
      needs: [],
    },
    line: {
      section: 'line',
      found: true,
      branch: 'main',
      builds: runs.slice(0, 12).map((r, i) => ({
        key: 'pr:' + r.pr,
        pr: r.pr,
        title: r.subject,
        branch: r.branch,
        light: i === 0 ? 'red' : i < 3 ? 'yellow' : 'green',
        runs: [r.id],
        stages: {
          ours: { light: 'green', word: 'pass', at: r.started },
          pr: { light: i === 0 ? 'red' : 'green', word: i === 0 ? 'fail' : 'pass', at: r.started },
          main: { light: i > 2 ? 'green' : 'grey', word: i > 2 ? 'pass' : 'none' },
          live: { light: i > 4 ? 'green' : 'grey', word: i > 4 ? 'live' : 'none' },
        },
      })),
      needs: [
        {
          level: 'red',
          title: 'The default branch\'s gate failed on "Change number 0"',
          act: "Open the run, read the failed suite's last lines, fix it on a branch.",
        },
      ],
    },
    team: {
      section: 'team',
      found: true,
      types: ['handoff', 'question', 'dependency', 'decision', 'review', 'work'],
      statuses: ['new', 'acknowledged', 'working', 'ready', 'resolved'],
      items: [
        {
          id: 't1',
          at: iso(60),
          updatedAt: iso(30),
          from: 'claude',
          to: 'owner',
          type: 'decision',
          tier: 1,
          status: 'new',
          title: 'Pick the database for the notes API',
          body: 'Postgres or SQLite?',
          options: [
            { label: 'SQLite', consequence: 'One file, nothing to run; fine for one person.' },
            { label: 'Postgres', consequence: 'A server to run; ready for many users.' },
          ],
          recommended: 0,
          decision: null,
          approval: null,
          history: [{ at: iso(60), by: 'claude', name: 'Claude', kind: 'opened' }],
        },
        {
          id: 't3',
          at: iso(45),
          updatedAt: iso(40),
          from: 'claude-code',
          to: 'codex',
          type: 'work',
          tier: 2,
          status: 'new',
          title: 'Write the tests for the notes API',
          body: 'The routes are done on the branch notes-api.',
          approval: { state: 'waiting' },
          history: [{ at: iso(45), by: 'claude-code', name: 'claude-code', kind: 'opened' }],
        },
        {
          id: 't2',
          at: iso(600),
          updatedAt: iso(500),
          from: 'codex',
          to: 'claude',
          type: 'handoff',
          tier: 2,
          status: 'resolved',
          title: 'Lint fixes handed over',
          body: '',
          approval: null,
          history: [],
        },
      ],
    },
    chan: {
      section: 'chan',
      found: true,
      statuses: ['seed', 'contract', 'approved', 'building', 'live', 'closed', 'dropped'],
      open: ['seed', 'contract', 'approved', 'building', 'live'],
      channels: [
        {
          id: 'ch-1',
          title: 'Dark mode for the notes page',
          tier: 2,
          status: 'contract',
          seed: 'I want a dark mode',
          openedBy: 'owner',
          openedAt: iso(900),
          updatedAt: iso(100),
          contract: { text: 'Add a dark theme switch, saved per user.' },
          prs: [],
          notes: [{ at: iso(100), kind: 'note', text: 'Contract drafted' }],
        },
      ],
    },
    reactor: {
      section: 'reactor',
      found: true,
      problems: [],
      start: ['before-push'],
      drive: [
        {
          id: 'x',
          says: 'Apply every mechanical rule the same way every time.',
          by: 'the project owner',
          measure: 'rules missed per week',
        },
      ],
      tables: [
        {
          name: 'before-push',
          hit: 'collect',
          rows: [
            {
              id: 'conflict-marker',
              rule: 'SEED-1',
              when: { added: '^<<<<<<<' },
              then: { kind: 'REFUSE', text: 'A conflict marker is in an added line.' },
            },
            {
              id: 'dirty-tree',
              rule: 'SEED-2',
              when: { not: { fact: 'clean' } },
              then: { kind: 'STEP', text: 'The working tree is not clean.' },
            },
          ],
        },
      ],
    },
  };
}
