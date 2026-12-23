# Orbit Lab

Flow: build a room, try two projects and assign a crew task.
Works with: VR test yard, Contracts and vr-lab/RULES.md.

**Build a new room in any Mission.** Unlock the vault, board the Mission, turn VR on and open **VR test yard**.
Press **Choose this Mission**, read its name, then **Create Orbit Lab**. This adds a separate `vr-lab` folder.
It stops if the folder exists. It does not turn the existing app into a VR app or publish anything.
Use a local server to open `/vr-lab/index.html`. Switch the beacon with the keyboard or enter VR on a
compatible headset. Use HTTPS when connecting from another device.

**Try both sample projects.** Open Signal Relay to match five signals or Docking School to centre and
lock five ships. In VR aim at a pad and pinch or pull the trigger. On a screen use Tab and Enter.
Select again after finishing to restart. Check initial reach by running `node vr-lab/layout.js`.
In Contracts open New contract and choose **Draft a VR task for the crew**. Check existing fields,
edit the proposed scope and assign the right crew through the normal approval process.

**Give the crew a starting task.** Ask the Captain to read `vr-lab/RULES.md`, map one existing action
to the beacon and keep its keyboard equivalent. Ask the Art director to check the room in four directions.
With the kit installed, run `node harness/vr/run.mjs --config vr-lab/checks.json` from the Mission root.
Review both simulated profiles, then check reach, legibility, comfort and speed on real hardware.
If you have your own `harness.vr.json`, review its served root and page list before counting the lab in
`check:vr`. The separate lab check works without changing an existing list.
