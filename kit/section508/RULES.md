# The Section 508 rules

What this is: the rules the Section 508 gate (`s508-run.mjs`) tests a project against, in three tiers, each rule with
the WCAG success criterion it comes from. It is off until a project turns it on (`README.md`, "Turning it on").

## Why

Section 508 of the Rehabilitation Act requires US federal agencies to make the information and communication
technology they build, buy or use accessible to people with disabilities. The Revised 508 Standards (36 CFR 1194,
in force since January 2018) do that by pointing at WCAG 2.0 Level A and AA for web pages, documents and software.
Outside government it is still the clearest public yardstick, and a buyer in government usually asks for an
Accessibility Conformance Report (ACR).

## Honest limits

- No tool can certify Section 508 conformance, and the US government has no official Section 508 logo or
  certification. A pass here means "tested against", never "certified" or "compliant by law".
- Automated checks find a real share of problems, not all of them. The manual list (below) is part of every pass.
- The gate tests what the config shows it: every screen and state the project lists. A screen nobody listed was not
  tested, and the report says which screens were.

## Tiers

| Tier | What it means |
| --- | --- |
| Required | Fails the gate. Blocks the label and any badge. |
| Optional | The project picks which to require (`optional` in the config); the rest are reported and never block. |
| Helpful | Features for users. Never block; listed so a project can offer them. |

## Required

| Rule | WCAG 2.0 | How it is checked |
| --- | --- | --- |
| S508-SCAN | Every A and AA criterion axe-core covers (1.1.1, 1.3.1, 1.4.1, 1.4.3, 2.4.1, 2.4.2, 2.4.4, 3.1.1, 3.1.2, 3.3.2, 4.1.1, 4.1.2 and more) | axe-core with the `wcag2a` and `wcag2aa` tags on every screen, at a desktop and a phone size. Each finding names the rule, the criterion, the element and a fix hint. |
| S508-KEY-REACH | 2.1.1 Keyboard | The Tab key alone reaches every visible control that a mouse can use. |
| S508-KEY-TRAP | 2.1.2 No Keyboard Trap | Tab never sticks on one control while others are left. |
| S508-FOCUS | 2.4.7 Focus Visible | Each control looks different when it has the keyboard's focus (outline, ring, border, background or underline). |
| S508-MOTION | 2.2.2 Pause, Stop, Hide | Anything that moves for more than 5 seconds stops when the user asks for reduced motion, or the page has a pause control the config names. |
| S508-CAPTIONS | 1.2.2 Captions (Prerecorded) | Every video has a captions or subtitles track. Whether the captions say the right thing is on the manual list. |
| S508-ACR | (reporting) | Every run writes an ACR draft (the WCAG table of the ITI VPAT 2.5, 508 edition) from its results, marked as a draft. |

## Optional

| Rule | WCAG | How it is checked |
| --- | --- | --- |
| S508-WCAG21 | WCAG 2.1 and 2.2 A and AA | axe-core with the `wcag21a`, `wcag21aa` and `wcag22aa` tags (target size, label in name and more). |
| S508-REFLOW | 1.4.10 Reflow (2.1) | At 320 CSS pixels wide no screen scrolls sideways. |
| S508-REDUCED | 2.3.3 Animation from Interactions (2.1, AAA) | With reduced motion asked for, nothing on the screen is still animating. |

## Helpful (never block)

A built-in reader, narration levels, a high contrast theme, a text size control, a pause-all-motion control and a
reading ruler. The gate does not test these; a project lists the ones it offers in the config's `helpful`, and the
report shows them. `addons/` is a ready drop-in for five of them (text size, high contrast, pause all motion, reading
ruler, narration levels); the selftest checks it passes this gate with every add-on on.

## The manual list

Machines cannot judge meaning. Each pass lists these for a person to tick, with who ticked and when:

1. A real screen reader on the main flows (Narrator or NVDA on Windows, VoiceOver on Apple): does it make sense when
   heard?
2. Alt text, labels and captions say the right thing, not just something.
3. Plain words: can a tired or stressed person follow it?
4. Time limits: every one can be turned off, changed or extended (2.2.1).
5. Errors: a mistake is named in words and the fix suggested (3.3.1, 3.3.3), and legal, money or data changes can be
   checked, undone or confirmed (3.3.4).
6. Audio: anything that plays by itself for more than 3 seconds can be paused or turned down (1.4.2); audio has a
   transcript (1.2.1).
7. Nothing flashes more than three times a second (2.3.1).
