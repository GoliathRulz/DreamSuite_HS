---
version: next
date: 2026-12-29
codename: Step cleanup
base: 8e9425b053ca51aa9d8474563d4e82acc0136492
---
## Summary
Replacing a 3D chart now releases its drawing resources. Hidden charts still resume when you return.

## What's new
- Finite tool steps release their child processes on exit, failure, timeout and cancellation.
- First setup offers refreshed Arduino CLI, Codex, Claude Code and Antigravity CLI versions.
- Harness Kit 2.54.0 includes a helper that stops child processes when a timed job expires.
- The embedded Amazing3D rules are updated to 1.17.16.

## Changes to earlier features
- The desktop companion viewer hides models in the Bin. Restore them in Amazing3D to see them again.
- Console charts stop scheduling frames when their canvas leaves the page.
- The flat view and the 3D controls remain available.

## How it was validated
- A browser test checks hidden, visible and removed charts for both walls and columns.
- Repeated navigation through 29 screens checked retained elements and event listeners.

## Quality check
- Test a chart by switching views repeatedly, then return to the chart and rotate it.
- Compare the generated kit with its source and verify the Amazing3D release inventory before packaging.

## Known issues
- Windows may show an unknown publisher warning while Microsoft publisher signing is pending.
- Headset comfort and frame timing still require a physical device.
