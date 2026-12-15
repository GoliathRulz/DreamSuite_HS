---
version: next
date: 2026-12-15
codename: Two Desks
base: 8c0344670b412bdf94d778edbb09f4bfb8fb9fef
---
## Summary
Several devices, one Admin: link this PC, your laptop and your Tower to your web Admin, see them all from your phone, and run a job on any of them with that device's own 2FA Auth Code. Each device dials out to the web, so nothing on the internet reaches into your PCs, and keys stay in each device's vault.

## What's new
- Admin screen card "Several devices, one Admin": link this device with the web Admin's address, a name, a one-use pairing code and this vault's 2FA Auth Code; shows whether the link is on and the last jobs; Unlink this device.
- Web Admin Devices page (its home after sign-in, phone first): every linked device with its light, Mission, version and vault state; Add a device makes an 8-character pairing code (10 minutes, one use); ask a device for a job (push this branch, open a pull request, deploy to Render, send a test email) and approve it with that device's code; rename and unlink.
- The link: each device makes its own Ed25519 key (kept in its vault as DREAMSUITE_LINK_KEY); every call is signed, numbered and time-limited, so a copied or changed call is refused; a job's code lives only in the server's memory for 90 seconds and is checked by the device's own vault.
- Help and Samantha lesson "Several devices, one Admin", a manual section, docs/WEB-EDITION.md section and troubleshooting, four threat-model rows, and a tick-box guide for laptop plus Tower.

## Changes to earlier features
- Web edition image: installs libatomic1, which Node.js 26 needs on Debian slim; without it the Render build stopped at npm ci ("libatomic.so.1: cannot open shared object file").
- Web sign-in page: the authenticator step no longer shows (blank) before Next; hidden parts of the web pages now really hide.
- Web sign-in now opens the Devices page; the People page has the same top bar.

## How it was validated
- npm test (briefings, code docs, screen test with axe and keyboard, lessons test with the new lesson's recorded voice, wizard walks, Rust tests incl. link.rs).
- Web tests against PostgreSQL 18 and the real core: pairing (wrong address refused, a code works once), signed sync, copied, changed and unsigned calls refused, a job collected at once by a waiting sync, no code in the database or audit log, an off device cannot be approved, rename, unlink from either side.
- The desktop's own link code against a real web Admin (web/test/link-e2e.mjs): paired, synced, ran an approved job, reported it and unlinked. A fixed test vector proves the Rust signature checks out with the web's Node check.
- Pages checked in Chromium at 430 px: setup with QR and recovery codes, Devices with a linked device and a waiting job.

## Quality check
- The link adds no listening port on the PC and no key on the web; every new reach has its threat-model row. Jobs come only from the app's fixed key actions with their usual guards.

## Known issues
- Not yet tested on two real Windows PCs: the owner's laptop plus Tower walk (tick-box guide) is the first.
- The link runs only while DreamSuite is open with its vault open on that device.
