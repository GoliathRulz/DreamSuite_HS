---
version: next
date: 2026-12-16
codename: Next Up
base: e625c1329f7f258adbe23ef5aa65f307dc34f357
---
## Summary
Work since 1.6.2, filled in as it lands.

Update: filled in with the release (order, steps by hand, database changes).

## What's new
- Samantha in VR: press Enter VR or Passthrough on the Logic map and she stands to the right of it as a 3D figure, in her coat and crescent moon earring. She waves and gives her greeting and quick catch-up in her recorded voice, with her lips following it, and changes pose while she talks. Point at her and pull the trigger, or press H: she blows a kiss or waves, and says a line. Normal screens keep her art, and her 3D files are read only when a headset session starts.
- The Logic map in VR: comet tails were drawn at full size while the rest of the map shrank, so they covered the planets with big white clouds. They now shrink with it.
- Samantha in VR, how it was checked: a new test (`tools/sam3d-test.mjs`, in `npm test`) enters VR twice in the kit's stand-in Meta Quest 3 under the app's own content policy, which is unchanged. Not yet tried in a real headset.
- Samantha in VR, known issues: the corners of her mouth look slightly dark when it opens, seen only from very close; by the numbers her face matches her art from the front and less closely from the side and three-quarters (the owner has seen and accepted it); the installer grows by about 11 MB, with VR on or off.

## Changes to earlier features
- Nothing yet.

## How it was validated
- Not yet: filled in with the release.

## Quality check
- Not yet: filled in with the release.

## Known issues
- Carried from 1.6.2 until fixed: see v1.6.2.
