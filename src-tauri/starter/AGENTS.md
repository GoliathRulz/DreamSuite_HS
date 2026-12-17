# Rules for AI agents on {{NAME}}

This mission was started by DreamSuite Harness Studio. These rules hold from the first commit. Read them, then
[docs/STARTUP.md](docs/STARTUP.md), before you change anything.

1. **Start-up first.** Until every step of [docs/STARTUP.md](docs/STARTUP.md) is done and the owner has approved the
   set-up in DreamSuite, do start-up work only. Replace each `<!-- FILL: ... -->` marker with real content; never leave
   a placeholder, never invent facts. Ask the owner when you do not know.
2. **Security beats speed.** No secrets in the repository, logs, comments, tests or chat. Keys live only in the
   DreamSuite vault; name them in [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md), never their values. Use a key only through DreamSuite's `dreamsuite-keys` tools, which ask the owner each time. If you have no
   `dreamsuite-keys` tool, stop and tell the owner: "In DreamSuite open Keys and vault, press Connect on my line under Agent connections, then restart me."
   Never push or deploy another way. Check for the tool at the start of the session, before any work, so the owner
   never learns it is missing only when the work is done. Tell the owner up front what to expect when you use it: their
   agent app may ask once to allow the `dreamsuite-keys` tool, then DreamSuite asks for their 2FA Auth Code. A chat that
   runs in the cloud (claude.ai, a Claude project thread, the phone app) cannot reach DreamSuite on the owner's computer:
   say so plainly and suggest Claude Code on that computer (the Claude desktop app's Code tab set to Local, or a terminal), a Claude project thread started with Work locally, or Push this branch in DreamSuite.
   Anything that widens what the project can reach (a new host, port, permission or dependency) gets a threat model
   row in the same change. Never loosen or skip a check without the owner's approval.
3. **Repository.** One GitHub repository: {{REPO_URL}}. `main` is protected; every change goes on its own branch and
   reaches `main` by pull request with the checks green. Never force-push `main`.
4. **Code is documented** as [docs/CODE-STANDARD.md](docs/CODE-STANDARD.md) says: every file has a header (what it is
   for, `Flow:`, `Works with:`) and every function says what it does.
5. **Every release has a briefing** in `docs/briefings/next.md` with the six sections of the standard (Summary,
   What's new, Changes to earlier features, How it was validated, Quality check, Known issues).
6. **Local services** listen on 127.0.0.1 only, inside this mission's own ports.
7. **Every claim is checked** or marked as inferred. Never an em dash or an en dash in any file.
8. **Keep the docs true.** A change updates the README, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md),
   [docs/CI-CD.md](docs/CI-CD.md) and the threat model in the same pull request when it changes what they say.
9. **One shared dictionary.** [GLOSSARY.md](GLOSSARY.md) holds this project's own words. When you and the owner settle
   what a word means, add it there at once as `- **Word**: meaning.`, and use that word every time, never a near
   match. If the owner uses a word the glossary means differently, ask before you go on. Meanings only, no notes on
   how the code works.
