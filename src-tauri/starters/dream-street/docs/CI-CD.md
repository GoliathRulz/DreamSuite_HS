# Checks and releases for {{NAME}}

## Checks on every change

- `npm test` (also `check:unit`): the rule tests in `test/`. Run it before every commit.
- The harness's own checks, once Setup has run on this mission in DreamSuite.
- DreamSuite's device review: the game is looked at on phone, tablet and desktop sizes. Nothing may scroll sideways,
  and every button must be easy to tap.

- `npm run check:desktop`: the page packed for the desktop app loads nothing from the internet and its policy adds
  only the app's own address.
- `cargo test --manifest-path src-tauri/Cargo.toml`: the saved game's seal, the window's permissions and policy.

## Release path

Every change goes on its own branch, reaches `main` by pull request with every check green, and every release carries
its briefing (`docs/briefings/next.md`, see [CODE-STANDARD.md](CODE-STANDARD.md) section 4).

The desktop app is released by hand: Actions > desktop > Run workflow. It runs every test on Windows, builds the
installer, signs its update with the owner's key from the repository's secrets, publishes a prerelease and updates
`latest.json` on the release tagged `updater`, the one address the app reads. Only the newest two builds are kept.
Before the first release the owner makes the key once on their own computer ([DESKTOP.md](DESKTOP.md) says why each step matters)
(`npx @tauri-apps/cli signer generate -w <path>/dream-street.key`), adds `TAURI_SIGNING_PRIVATE_KEY` and
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` as Actions secrets, and puts the public key in `src-tauri/tauri.conf.json`
(`plugins.updater.pubkey`). The workflow stops until all three are there.
DreamSuite's signing key card does all of this in one step, and also makes a post-quantum key (ML-DSA-65):
`RELEASE_PQ_SIGNING_KEY` as a secret and `keys/release-mldsa65.pub.pem` to commit. With both, each release also
carries `<installer>.mldsa`, checked against that file before it is published; with one and not the other, the release
stops.

A release of the web game is the files themselves: anyone with the repository runs `npm run serve` to play it. Publishing it on a web
host is a later step, decided with the owner.
