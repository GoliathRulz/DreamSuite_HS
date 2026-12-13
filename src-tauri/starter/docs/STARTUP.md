# Start-up checklist for {{NAME}}

DreamSuite hands this checklist to the AI for every new mission. Do the steps in order. DreamSuite shows which are
done on the mission's bay; the mission is not live until every step passes and the owner approves it.

1. **Mission card.** The purpose is set on the mission's bay in DreamSuite (it writes [MISSION.md](../MISSION.md));
   the stack, each part with a pinned version, is written under Parts in [ARCHITECTURE.md](ARCHITECTURE.md). Ask the
   owner what you cannot find out.
2. **Repository.** The GitHub repository ({{REPO_URL}}) exists and is linked on the mission's card, `main` is
   protected, changes arrive by pull request with checks, `.gitignore` keeps secrets and build output out, and a
   licence is chosen with the owner.
3. **Start-up documents.** Fill every `<!-- FILL: ... -->` in [README.md](../README.md),
   [ARCHITECTURE.md](ARCHITECTURE.md) (with the code map), [CI-CD.md](CI-CD.md), [THREAT-MODEL.md](THREAT-MODEL.md) and
   [SECURITY.md](../SECURITY.md).
4. **Security.** Every key the project needs is named (never its value) in the threat model; the owner
   puts each value in the DreamSuite vault. Local services bind to 127.0.0.1. Dependencies are pinned.
5. **Checks.** The harness is set up from DreamSuite's Setup screen; tests, the documentation check and the security
   checks run on every change and pass.
6. **First briefing.** `docs/briefings/next.md` describes the first release with the six sections of
   [CODE-STANDARD.md](CODE-STANDARD.md).
7. **Owner approval.** The owner reviews the set-up and presses Approve start-up on the mission's bay.
