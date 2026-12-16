// POPPED WINDOWS ONLY LOOK. In a popped-out window (?pop=<section>) this wraps the app bridge before any other script
// reads it: a command on the read list goes through, any other is answered at once with a plain "use the main window"
// message instead of the bridge's permission error. The real guard is the window's capability
// (src-tauri/capabilities/popout.json); this only makes its refusals readable.
// Flow: loaded first (index.html), checks ?pop=, swaps window.__TAURI__.core for a copy whose invoke checks READS.
// Works with: ui/app.js (startPop, the Open in main window button), src-tauri/capabilities/popout.json (same list),
// src-tauri/src/popout.rs (its test names the same permissions).
(function () {
  'use strict';
  if (!new URLSearchParams(location.search).get('pop')) return;
  const READS = [
    'app_info',
    'kit_releases',
    'kit_rules',
    'mission_rules',
    'glossary_view',
    'gate_stats',
    'devices_view',
    'devices_shot',
    'playtest_view',
    'playtest_run',
    'playtest_shot',
    'logicmap_view',
    'console_view',
    'drive_space',
    'machine_health',
    'memory_guard_view',
    'lock_status',
    'screens_list',
    'popout_place',
    'popout_back',
    'home_view',
    'needs_view',
    'missions_list',
    'contract_list',
    'comms_view',
    'data_view',
    'security_view',
    'health_view',
    'tech_view',
    'mission_releases',
    'mission_stack_view',
    'rule_note_list',
    'speech_status',
    'updates_installed',
  ];
  const T = window.__TAURI__;
  if (!T || !T.core || typeof T.core.invoke !== 'function') return;
  const raw = T.core.invoke.bind(T.core);
  // Passes a read through; answers anything that changes something with where to do it instead.
  const invoke = (cmd, args) =>
    READS.includes(cmd)
      ? raw(cmd, args)
      : Promise.reject(new Error('This window only shows. To change it, press Open in main window at the top.'));
  const core = Object.assign({}, T.core, { invoke });
  try {
    T.core = core;
  } catch {
    /* a read-only bridge: the capability's own refusal shows instead */
  }
  if (T.core !== core) {
    try {
      Object.defineProperty(T, 'core', { value: core });
    } catch {
      /* as above */
    }
  }
})();
