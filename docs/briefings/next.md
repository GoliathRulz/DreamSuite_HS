---
version: next
date: 2026-12-13
codename: Star System
base: e2938bb5a4ae81a14b4390f3f780b7180dfb893f
---
## Summary
The Logic map becomes a solar system you can fly through: the run is the star, every check a planet, every feed a space lane with ships on it, with comets, an asteroid belt and a nebula. It fills the screen, or a headset's virtual screen, and opens in VR where the window can reach a headset.

## What's new
- Space view on the Logic map: planets coloured and ringed by each check's state, ships flying along every feed, freighters on shared-file lanes, comets with tails, an asteroid belt, a nebula and three layers of stars, all made in code with nothing downloaded.
- Click a planet and the camera flies to it with its details beside the map; double click or Escape flies back. The view drops in from deep space when it opens.
- Charts on the Console screens: runs per day, results rings, where runs ran and the checks that failed most (Runs); the slowest checks, every result and results per check (Suites); how far changes got at each station (The line); items by type, the board now and who talks to whom (Team board); channels by status (Channels); rows per table and what they ask (Reactor); rules per area, per kind of model and held by a check (Amazing3D); checks per area and which headset plays them (VR test yard). Column charts have a 3D / Flat switch.
- Full screen for the map, made for a Meta Quest 3 showing this computer through Windows Mixed Reality Link.
- Enter VR (shown only when this window can reach a headset through WebXR): point and pull the trigger to pick a planet, squeeze and sweep to turn the system.

## Changes to earlier features
- The Logic map's 3D view is now the space view (its old glowing cloud is gone); Flat view is unchanged.
- Help's tour of the side menu no longer says the Console screens are still being built.

## How it was validated
- The chart panels were drawn with sample books on every Console screen and checked by eye; their four colours passed the palette check on the dark surface, and every panel has a legend and its totals written on the marks.
- The space view was drawn in a headless browser with a sample run of 14 suites (one failed, one running), from far out and flown in to the failed planet, with no page errors, and checked by eye.
- The full test suite passes.

## Quality check
- No new command, permission, host or file read: the scene is drawn from the same logic map answer, and every texture is painted in code.
- Colour is never the only cue: the legend, the table and the details name each state.

## Known issues
- Enter VR depends on WebXR in Windows' WebView2, which is not verified; on a Quest 3 through Windows Mixed Reality Link, use Full screen on a virtual screen today. Room-scale through Meta Horizon Link stays planned.
- Not yet checked by hand on Windows or in the headset.
