# Threat model (Phase 0, Phase 1 vault)

STRIDE over what exists today. Each row says how it is held and where. A change that widens anything here updates this
file in the same change (AGENTS.md rule 2).

| Threat | Where | How it is held now | Owed |
|---|---|---|---|
| Spoofing: a page that is not ours calls the app | Window | Only bundled code reaches the commands (Tauri default); no remote URL is granted any command; CSP allows scripts from the app only | Phase 1: no navigation away from the bundled page |
| Tampering: a kit file is changed or planted | `kit/` in the install | Every engine call checks every file's SHA-256 against `KIT-SOURCE.json`; extra files and links refused | Phase 1: sign `KIT-SOURCE.json` itself, so the record cannot be rewritten with the files |
| Tampering: a swapped Node download | Build | SHA-256 checked against nodejs.org's list | Check the list's own signature |
| Tampering: a malicious update | Updates | Not built yet | Tauri updater with an offline signing key |
| Repudiation: an action nobody can trace | All | Phase 0 takes no action that changes anything | Phase 1: append-only, hash-chained audit log |
| Information disclosure: keys leak to the engine or an agent | Engine | The engine's environment is cleared to nine named variables; no key is passed to it yet | Phase 1 (setup steps): keys only into the one child process for one call (`Vault::with_key`) |
| Information disclosure: the vault file is copied | `vault.json` in the app's data folder (not the workspace agents read) | Argon2id (64 MiB, t 3, p 4, RFC 9106 second recommendation) derives the key from the passphrase; AES-256-GCM with a fresh 12-byte nonce on every save; the header (format, settings, salt) is the AAD, so a changed setting does not open; written whole to a temporary file, then renamed | A same-user process can read the file while it is shut, but needs the passphrase; while it is open the key is in this process's memory (zeroized on shut and drop) |
| Information disclosure: key values reach the page | Vault commands | Values go in (`vault_set`) and never come back: the window only ever gets names, open or shut and a wait time | Keep it so |
| Spoofing: someone at the unlocked computer adds, swaps or removes a key | Vault commands | Opening, adding and removing each need a fresh TOTP code (RFC 6238, SHA1, 30 s, 6 digits, one step either side); a code is never accepted twice; the vault shuts after 15 minutes idle | Phase 1: Windows Hello as a second choice (unverified in the webview, see PLAN) |
| Spoofing: guessing the passphrase or code | Vault commands | Three wrong tries start a wait that doubles each time (1 s up to 300 s), held in the app, not the page; passphrase 12 to 256 characters | The wait resets when the app restarts: the file's Argon2id cost still limits offline guessing |
| Tampering: "Set it up" writes into the user's project | `setup_run` | Needs the vault open and a fresh code; the answers are checked in Rust (name, branch, marker, runner) and again by the kit's own setup handler, which the app's script calls in its own process (no port is opened); the script is compiled into the app, not read from disk; the kit passes its manifest check first; the folder is fixed (`projects` in the workspace); 16 minute limit; the same nine variables only, no keys | Git is found on PATH, as the kit's own setup finds it |
| Elevation: a vault command picks the file or the settings | Vault commands | The commands take only a passphrase, a 6-digit code, a key name (`[A-Z_][A-Z0-9_]{0,63}`) and a value (up to 16 KiB); the file's place and the Argon2id settings are fixed in Rust | Keep it so |
| Denial of service: the engine hangs | Engine | 30 s limit, then the process is stopped and waited for | |
| Elevation: the page picks a program, path or flag | Commands | The read and engine commands take no arguments; the Rust side fixes program, script, flags and target | Keep it so for every new command |
| Elevation: a path escapes the workspace | Workspace | Plain relative paths only; any link on the way refused; the real path must stay under the real root | Agents' own tools: see PHASE-0.md facts; Locked mode |
