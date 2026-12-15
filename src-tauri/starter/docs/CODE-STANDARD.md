# Code and release documentation standard

1. **Every source file has a header:** what the file is for, a `Flow:` line (the order things happen in it) and a
   `Works with:` line (the files it calls or is called by).
2. **Every function has a comment** directly above it saying what it does, in at least five words; where it is not
   obvious, what goes in, what comes back and what it calls.
3. **Comments never hold secrets.**
4. **Every release has a briefing** in `docs/briefings/next.md`, starting with a header (`version: next`, `date:`,
   `codename:`, `base:` the full commit of the release it follows) and these sections, in plain business language:
   `## Summary`, `## What's new`, `## Changes to earlier features`, `## How it was validated`, `## Quality check`,
   `## Known issues`. After the release it is renamed `v<version>.md`.
