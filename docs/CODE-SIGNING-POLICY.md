# Code signing policy

**In short:** Windows code signing is in progress. When it is done, only builds made by this repository's GitHub
Actions from its own source will be signed. The app sends nothing to anyone unless a feature listed below needs it.

**Status:** Windows code signing: in progress. Until it is done, Windows may show a warning when you install (choose
More info, check the name, then Run anyway; the SHA-256 of each installer is in its release notes). Every update is
checked with DreamSuite's own signature.

In detail: every update is signed with the project's own update key (Ed25519), and a post-quantum release
key (ML-DSA-65) is being added beside it: see [POST-QUANTUM.md](POST-QUANTUM.md).

## What will be signed

- Only the Windows installer and app built by `.github/workflows/build.yml` in
  [GoliathRulz/DreamSuite_HS](https://github.com/GoliathRulz/DreamSuite_HS), from source in this repository.
- Every signing request will be approved by an approver below. Nothing built on a personal computer is signed.
- Third-party programs shipped beside the app (the Node.js runtime) keep their own publisher's signature or ship
  unsigned; they are not signed as ours. Their licences are in [NOTICE](../NOTICE).
- The product name in every signed file is "DreamSuite Harness Studio" and the version is the build's version
  (`x.y.z`, from `package.json`), set by the build.

## Team roles

| Role | Who |
|---|---|
| Author (writes changes) | The owner, [GoliathRulz](https://github.com/GoliathRulz), and AI coding agents working under the owner's direction; every agent change arrives as a pull request or a commit on a working branch |
| Reviewer | [GoliathRulz](https://github.com/GoliathRulz): reviews every change before it reaches `main` |
| Approver (approves each signing) | [GoliathRulz](https://github.com/GoliathRulz) |

Every member uses two-step (multi-factor) sign in on GitHub and on the signing service, once one is chosen.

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
