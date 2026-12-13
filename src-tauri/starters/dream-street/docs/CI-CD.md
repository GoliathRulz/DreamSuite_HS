# Checks and releases for {{NAME}}

## Checks on every change

- `npm test` (also `check:unit`): the rule tests in `test/`. Run it before every commit.
- The harness's own checks, once Setup has run on this mission in DreamSuite.
- DreamSuite's device review: the game is looked at on phone, tablet and desktop sizes. Nothing may scroll sideways,
  and every button must be easy to tap.

## Release path

Every change goes on its own branch, reaches `main` by pull request with every check green, and every release carries
its briefing (`docs/briefings/next.md`, see [CODE-STANDARD.md](CODE-STANDARD.md) section 4).

A release is the files themselves: anyone with the repository runs `npm run serve` to play it. Publishing it on a web
host is a later step, decided with the owner.
