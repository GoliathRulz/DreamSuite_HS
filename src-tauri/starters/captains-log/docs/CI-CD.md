# Checks and releases for {{NAME}}

## Checks on every change

- `npm test` (also `check:unit`): the store and API tests in `test/`. Run it before every commit.
- The harness's own checks, once Setup has run on this mission in DreamSuite.

## Release path

Every change goes on its own branch, reaches `main` by pull request with every check green, and every release carries
its briefing (`docs/briefings/next.md`, see [CODE-STANDARD.md](CODE-STANDARD.md) section 4).

A release runs on your own computer with `npm run serve`. Hosting it for others would need sign-in and is a later
step, decided with the owner.
