---
version: next
date: 2027-01-01
codename: Talking Samantha
base: 99fc48c15e313dd5644ad8f877b5c4c639c075f9
---
## Summary
Samantha in the headset now runs on a part that any realistic character can use. Later characters bring their own model, voice, height and outfits.

## What's new
- One talking character part handles moves, speech, captions, expressions and outfits. Samantha is the first to use it.
- It knows the 15 standard speech sounds and picks the nearest mouth when a model lacks one.
- Samantha moves like a person in the headset: weight shifts, head turns and hands that follow the voice. Each character can have its own movement personality, and Samantha is a storyteller.
- Captions stay up long enough to read, even when the voice is muted or a line has no recording.

## Changes to earlier features
- Stopping Samantha and starting another line at the same moment no longer cuts off the new line.
- Samantha no longer plays a set pose in turn while talking. The wave and the kiss still play as made.
- With reduced motion on, only breathing and a small lean remain.

## How it was validated
- A browser test made two simulated headset visits, then ran a second character, the face shape names, the real voice and the clean-up.
- The same test measured Samantha standing and talking: the hips shift, the hands and head move, and the feet stay planted.
- The same test ran on the earlier draft of this part and found the faults that were fixed.

## Quality check
- Enter VR from the Logic map, listen to the greeting, point at Samantha and leave.
- Mute Samantha, unmute and ask two questions quickly. The second answer should play to its end.

## Known issues
- Samantha's mouth still follows the loudness of the voice. Exact speech sounds need timing from the voice engine.
- The headset does not show captions yet. The part provides the words, and no screen draws them.
- The new realistic model is not in this release.
- Headset comfort, frame timing and the look on a real device still need a person.
