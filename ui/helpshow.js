// helpshow.js - SHOW ME AND PLAY LESSON IN HELP. Adds, under the heading of each help
// section about a screen, a Show me button that opens the app on that screen and plays its walk (index.html?walk=, the
// walks in ui/walks.js), and under each section with steps a Play lesson button that opens the app with Samantha
// teaching it one step at a time (index.html?train=, SamStage.train). Built with DOM calls and textContent only.
// Flow: DOMContentLoaded -> for each .doc section: add the buttons that fit.
// Works with: ui/help.html, ui/walks.js (which screens have a walk), tools/help-pack.mjs (the same rule for steps),
// ui/demo.js (?walk=) and ui/app.js (?train=).
'use strict';
(() => {
  // Which screen each help section is about (only screens with a walk in ui/walks.js get a button).
  const SCREEN = {
    'm-dashboard': 'home',
    'm-find': 'home',
    'm-sections': 'home',
    'm-update': 'home',
    'm-agentkeys': 'keys',
    'm-team': 'team',
    'm-crew': 'team',
    'm-lock': 'settings',
    'm-speech': 'settings',
    'm-rust': 'settings',
    'm-engine': 'setup',
    'm-initiate': 'setup',
    'm-missions': 'missions',
    'm-carriers': 'missions',
    'm-contracts': 'missions',
    'm-mtrain': 'missions',
    'm-tech': 'tech',
    'm-data': 'data',
    'm-vropt': 'vr',
    'm-a3dclient': 'a3d',
    'm-ctrain': 'team',
    'm-console': 'runs',
    'm-rstudio': 'rules',
    'm-mrules': 'rules',
    'm-briefing': 'brief',
    'm-webadmin': 'admin',
    'm-webput': 'admin',
    'm-devices': 'admin',
    'm-safety': 'sec',
    'm-badges': 'sec',
    'm-logs': 'runs',
    'u-first-start': 'setup',
    'u-the-setup-wizard': 'setup',
    'u-the-studio-at-a-glance': 'home',
    'u-search-filters-and-pages': 'home',
    'u-the-sections': 'home',
    'u-the-amazing3d-studio-on-your-computer': 'a3d',
    'u-initiate-setup-project': 'setup',
    'u-vr-is-optional': 'vr',
    'u-the-key-vault': 'keys',
    'u-letting-your-agents-use-your-keys': 'keys',
    'u-the-screen-lock': 'settings',
    'u-samantha-s-speech-engine': 'settings',
    'u-rust-and-cargo': 'settings',
    'u-updates': 'home',
    'u-how-the-app-keeps-you-safe': 'sec',
  };
  // Makes one link that looks like a small button.
  function link(text, href, label) {
    const a = document.createElement('a');
    a.className = 'showme';
    a.href = href;
    a.textContent = text;
    a.setAttribute('aria-label', label);
    return a;
  }
  // Adds the buttons that fit under each section's heading.
  function add() {
    const W = window.DS_SCREEN_WALKS || {};
    document.querySelectorAll('.doc section[id]').forEach((s) => {
      const h = s.querySelector('h2');
      if (!h) return;
      const title = h.textContent;
      const row = document.createElement('p');
      row.className = 'showme-row';
      const v = SCREEN[s.id];
      if (v && W[v])
        row.append(
          link('Show me', 'index.html?walk=' + encodeURIComponent(v), 'Show me ' + W[v].title + ' in the app'),
        );
      // A section with step headings is a lesson (tools/help-pack.mjs), unless it is a manual chapter
      // (data-steps="no").
      if (s.querySelector('h3') && s.dataset.steps !== 'no')
        row.append(
          link(
            'Play lesson',
            'index.html?train=' + encodeURIComponent(s.id),
            'Play the lesson ' + title + ' with Samantha',
          ),
        );
      if (row.children.length) h.after(row);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add);
  else add();
})();
