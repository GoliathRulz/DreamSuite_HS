# Code signing policy

Except for Windows 2.0.3, Windows releases require Microsoft Artifact Signing and a trusted timestamp for the app, Runner Pack and installer.
See [Publisher setup](PUBLISHER-SETUP.md). This applies to new builds through this workflow. Older downloads retain
their original status. Inspect the publisher and signature in Windows before installing any download.

The updater also checks Ed25519. Release assets carry separate ML-DSA-65 signatures. See [POST-QUANTUM.md](POST-QUANTUM.md).
Mac release candidates require Developer ID signatures, notarization and Gatekeeper verification on both architectures.

## What will be signed

- Only the Windows installer, Runner Pack and app built by `.github/workflows/build.yml` in
  [GoliathRulz/DreamSuite_HS](https://github.com/GoliathRulz/DreamSuite_HS), from source in this repository.
- Every signing request will be approved by an approver below. Nothing built on a personal computer is signed.
- Third-party programs shipped beside the app (the Node.js runtime) keep their own publisher's signature or ship
  unsigned; they are not signed as ours. Their licences are in [NOTICE](../NOTICE).
- The versioned release files are checked before upload. Third-party runtimes retain their original identities.

## Team roles

| Role | Who |
|---|---|
| Author (writes changes) | The owner, [GoliathRulz](https://github.com/GoliathRulz), and AI coding agents working under the owner's direction; every agent change arrives as a pull request or a commit on a working branch |
| Reviewer | [GoliathRulz](https://github.com/GoliathRulz): reviews every change before it reaches `main` |
| Approver (approves each signing) | [GoliathRulz](https://github.com/GoliathRulz) |

Every member uses two-step (multi-factor) sign in on GitHub and on the signing service.

## Privacy

DreamSuite collects nothing for its owner: there is no telemetry, no analytics and no account with us. It talks to
other services only for the features below, each over HTTPS:

| Service | When | What it sends |
|---|---|---|
| GitHub (github.com, api.github.com, codeload.github.com) | Checking and installing updates; GitHub actions you start (push a branch, open a pull request) | Which versions exist; for your own actions, what you asked to send. [GitHub privacy](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement) |
| Open-Meteo (geocoding-api.open-meteo.com, api.open-meteo.com) | Only after you type a town for Samantha's weather | The town you typed, then its latitude and longitude. [Open-Meteo terms](https://open-meteo.com/en/terms) |
| OSV (api.osv.dev) | When you run the open source security scan | Package names and versions the app uses (already public in this repository) |
| npm registry and GitHub releases | Only after you turn on Samantha's speech engine | Requests for fixed, hash-checked files |
| Render (api.render.com), Resend (api.resend.com) | Only when you press Deploy or Send a test email | What that action needs, with your own key from your vault |
| Node.js (nodejs.org) and Rust (static.rust-lang.org) | Routine update checks; installing Rust only when you press Install | Requests for public version lists and fixed, hash-checked files |
| Your own web Admin (the address you pair it with) | Only after you link this PC to your web Admin | This PC's name, app version and job results, signed with this PC's own key; never a key from the vault |
| Your own Mission's website | Only when you turn on the live site watch for it | Plain page requests to the address you gave |

Every service sees your computer's IP address, as any website would. Keys stay in the app's encrypted vault on your
computer and are never sent anywhere but the one service they belong to. The full list of hosts and why each is
allowed is in [THREAT-MODEL.md](THREAT-MODEL.md).

## Windows 2.0.6 publisher notice

While Microsoft setup is pending, the named 2.0.6 release alone can use the explicit pending_206 input on main.
The protected publisher review, Tower evidence, clean install, Ed25519 and ML-DSA-65 signatures still apply.
Windows may show Unknown publisher. Keep SmartScreen enabled and follow local policy. Verify the file hash against
the public validation page. A configured provider, a different version or a signing failure cannot select this path.
