# Rules for AI agents working here

1. Read [docs/PLAN.md](docs/PLAN.md) and [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md) before changing anything.
2. Security beats speed and convenience, every time. A change that widens what the window can call, what the engine
   may run, or where the app may read and write needs a line in the threat model in the same change.
   The owner's standing rule: tight security is a key function of every app, so when
   an ask, the owner's included, would open a hole or weaken the app, stop and say so plainly, name the risk and offer a
   safe way or recommend not doing it, before building anything.
3. The window gets no file system, shell or network plugin. New commands take no paths, programs or flags from the
   page; the Rust side decides them.
4. `kit/` is generated (`npm run kit:sync`). Never edit it by hand.
5. Text-to-image is never part of this app or any add-on.
6. No secrets in the repository, logs or test fixtures.
7. Never an em dash or an en dash in any file. Every claim is checked or marked as inferred.
8. No dead space: every panel fits what it holds as data fills in, empty or full; nothing
   stretches to match a neighbour. Check each screen with no data, a little and a lot.
9. Optional parts (Amazing3D design studio, Resend, the LM Studio lane, VR checks, the runner, AI roles and the rest)
   install only when the user switches them on; the full dashboard and the core never depend on them.
10. Write clean code and brief every release, as [docs/CODE-STANDARD.md](docs/CODE-STANDARD.md) says: every file
    has a header with what it is for, `Flow:` and `Works with:`; every function and named constant has a comment; no
    names, quotes of asks or dates of who asked in the code; files of 1,500 lines or less, split by area; Prettier,
    rustfmt, ESLint and clippy clean; cleanup never mixed with a feature; every release has its briefing in
    `docs/briefings/next.md` (then `npm run briefings`). `npm test` holds all of it.
11. Run `npm test` before every commit.
12. Taking over or shipping a release: follow [docs/RELEASING.md](docs/RELEASING.md) (release steps, Samantha and her
    voice, Help, the help desk, tests). The approved work still to build is in the HQ repository's `notes/NEXT-WORK.md`;
    art and theme rules are in [docs/ART-AND-LOOK.md](docs/ART-AND-LOOK.md). Every x.y.0 release leaves these, the
    briefing and HQ `notes/HANDOFF.md` true, so another agent can take over with nothing but the repositories.
13. This repository is public. Details of the owner's own machines and setup (folder paths, PC names, what is or is
    not installed, local copies), plans and open faults go only in the private HQ repository, even when they are not
    secret. Here, say "see the private HQ repository".
