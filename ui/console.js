// CONSOLE SCREENS, last part: picks the screen for a section, loads console_view for it, has the robot say what
// matters, and listens for the Line's tabs and team changes.
// Flow: go in app.js fires linetab with the section; load asks console_view and calls that screen's draw function
// (ui/console-ops.js, ui/console-board.js); filters and the pager redraw from the answer already held.
// Works with: ui/console-kit.js, ui/console-ops.js, ui/console-board.js (window.DSConsole), src-tauri/src/lib.rs
// (console_view), ui/robot.js (Bot.come).
(function () {
  'use strict';
  // What this part reads from the parts before it.
  const {
    SECTIONS,
    drawA3d,
    drawChan,
    drawLine,
    drawReactor,
    drawRuns,
    drawSpeed,
    drawSuites,
    drawTeam,
    drawVr,
    el,
    held,
    invoke,
  } = window.DSConsole;
  const DRAW = {
    a3d: drawA3d,
    runs: drawRuns,
    line: drawLine,
    suites: drawSuites,
    speed: drawSpeed,
    team: drawTeam,
    chan: drawChan,
    reactor: drawReactor,
    vr: drawVr,
  };
  // Draws a section from the answer already held.
  function draw(section) {
    const h = held[section];
    if (!h || !h.data) return;
    try {
      DRAW[section](h.data);
    } catch (e) {
      const r = document.getElementById('cv-' + section);
      r.textContent = '';
      r.append(el('p', 'error', 'This screen could not be drawn: ' + String(e)));
    }
  }

  // Asks the app for a section's numbers, then draws it; the robot sums up what needs looking at.
  async function load(section) {
    if (!invoke) return;
    held[section] = held[section] || { data: null, page: 0, filter: {}, open: null };
    const root = document.getElementById('cv-' + section);
    if (!root) return;
    if (!held[section].data) {
      root.textContent = '';
      root.append(el('p', 'hint', "Reading the mission's books."));
    }
    try {
      const stamp = (held[section].ticket || 0) + 1;
      held[section].ticket = stamp;
      const data = await invoke('console_view', { section });
      if (held[section].ticket !== stamp) return;
      held[section].data = data;
      draw(section);
      botSays(section, held[section].data);
    } catch (e) {
      root.textContent = '';
      root.append(el('p', 'error', String(e)));
    }
  }

  // The helper robot's one line for a screen when something there needs looking at, at most once in 10 minutes.
  function botSays(section, d) {
    if (!window.Bot) return;
    let say = null;
    let pose = 'scan';
    if (section === 'runs' && d.runs && d.runs[0] && d.runs[0].result === 'fail') {
      say = "The newest run failed. Press it to read the failed check's last lines.";
      pose = 'wrench';
    }
    if (section === 'suites' && (d.suites || []).some((s) => s.flaky)) {
      {
        const n = d.suites.filter((s) => s.flaky).length;
        say = n + (n === 1 ? ' flaky check. Fix it first.' : ' flaky checks. Fix the slowest one first.');
      }
      pose = 'wrench';
    }
    if (section === 'speed' && d.double && d.double.percent != null && d.double.percent >= d.double.target) {
      say = 'Double green is on target this week.';
      pose = 'thumb';
    }
    if (section === 'line' && (d.builds || []).some((b) => b.light === 'red')) {
      say = 'A change on the line is red. Its row says which station.';
      pose = 'wrench';
    }
    if (section === 'team' && (d.items || []).some((x) => x.approval && x.approval.state === 'waiting')) {
      say = 'An agent is waiting for your go-ahead. Press its row to answer.';
      pose = 'wave';
    }
    if (section === 'reactor' && (d.problems || []).length) {
      say = 'The reactor tables have shape problems. They are listed on top.';
      pose = 'wrench';
    }
    if (section === 'vr' && d.runs && d.runs[0] && d.runs[0].suites.some((x) => x.r === 'fail')) {
      say = 'The newest VR run failed. Its last lines are open on top.';
      pose = 'wrench';
    }
    if (section === 'vr' && d.wired && !d.wired.config) {
      say = 'VR checks are not set up here yet. Four short steps are listed on top.';
      pose = 'wave';
    }
    if (say) window.Bot.come(pose, say, { kind: 'console-' + section, from: 'wave' });
  }

  // Loads a screen each time it is opened.
  function wire() {
    document.addEventListener('runner-labels', () => {
      const runs = document.getElementById('cv-runs');
      if (runs.getClientRects().length && !runs.contains(document.activeElement)) draw('runs');
    });
    setInterval(() => {
      const runs = document.getElementById('cv-runs');
      if (!document.hidden && runs.getClientRects().length && !runs.contains(document.activeElement)) load('runs');
    }, 60000);
    document.addEventListener('linetab', (e) => {
      if (SECTIONS.includes(e.detail)) load(e.detail);
    });
    const L = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
    if (L)
      L('team-changed', () => {
        if (held.team && held.team.data) load('team');
      });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();

  // What the other parts read from this one.
  Object.assign(window.DSConsole, { draw });
})();
