# Orbit Lab | Mission rules for the crew

Flow: run the baseline, adapt one interaction, rerun and record evidence.
Works with: lab.js, checks.json and the Mission's harness/vr/README.md.

1. Captain: keep the existing flat experience available. Identify the primary task and an equivalent
   keyboard or touch action. Record which headset and input paths the Mission supports.
2. Builder: enter only after a press. Refusal must leave a usable page. Render both eyes using the
   session clock and current pose. Handle handoff between controllers and hands, a transient pinch
   without a gamepad, lost tracking, recentring, system menus, exit and re-entry.
3. Art director: review front, back, left and right captures. Cover the full room, hide seams and
   keep artwork proportions within one percent. Reuse the shared sky when applicable. Check scale,
   reachable panels and readable labels. Avoid flashing, forced motion and head-locked scenery.
4. Run 'node vr-lab/layout.js' to check initial control centres from 1.2 and 1.65 m eye heights.
   Use 0.6 to 3.5 m reach, 40 degrees either side, 45 down to 15 up and a 2 degree minimum
   nominal target size. Verify actual viewing angles in the headset, including after repositioning.
   For text, aim for at least 0.277 degrees x-height. Keep exit and recenter reachable.
   Measure against the chosen refresh rate, for example 11.1 ms per frame at 90 Hz.
5. Accessibility: test seated and standing reach, both hands, snap turning, reduced motion,
   captions for speech and non-colour feedback. Record failures and alternatives.
6. QA: from the Mission root run 'node harness/vr/run.mjs --config vr-lab/checks.json'.
   Inspect both headset profiles, skipped checks and leaks. Record the revision and results in the
   Mission. If a root configuration already exists, adapt the lab page path to its served root
   before adding the entry. Never replace other pages. Rerun the complete check:vr suite.
7. Device review: record headset model, browser, tester, sustained frame timing, visual clarity,
   comfort, controls and sound on real hardware. Mark anything untested as pending. Simulator
   results alone cannot clear hardware acceptance. Repeat after changes and keep the evidence local.
