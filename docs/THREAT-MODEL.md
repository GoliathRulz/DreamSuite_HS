# Threat model (Phase 0)

STRIDE over what exists today. Each row says how it is held and where. A change that widens anything here updates this
file in the same change (AGENTS.md rule 2).

| Threat | Where | How it is held now | Owed |
|---|---|---|---|
| Spoofing: a page that is not ours calls the app | Window | Only bundled code reaches the commands (Tauri default); no remote URL is granted any command; CSP allows scripts from the app only | Phase 1: no navigation away from the bundled page |
| Tampering: a kit file is changed or planted | `kit/` in the install | Every engine call checks every file's SHA-256 against `KIT-SOURCE.json`; extra files and links refused | Phase 1: sign `KIT-SOURCE.json` itself, so the record cannot be rewritten with the files |
| Tampering: a swapped Node download | Build | SHA-256 checked against nodejs.org's list | Check the list's own signature |
| Tampering: a malicious update | Updates | Not built yet | Tauri updater with an offline signing key |
| Repudiation: an action nobody can trace | All | Phase 0 takes no action that changes anything | Phase 1: append-only, hash-chained audit log |
| Information disclosure: keys leak to the engine or an agent | Engine | No keys exist yet; the engine's environment is cleared to nine named variables | Phase 1: vault; keys only into the one child process for one call |
| Denial of service: the engine hangs | Engine | 30 s limit, then the process is stopped and waited for | |
| Elevation: the page picks a program, path or flag | Commands | The two commands take no arguments; the Rust side fixes program, script, flags and target | Keep it so for every new command |
| Elevation: a path escapes the workspace | Workspace | Plain relative paths only; any link on the way refused; the real path must stay under the real root | Agents' own tools: see PHASE-0.md facts; Locked mode |
