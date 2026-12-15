# Security policy for {{NAME}}

## Reporting a problem

Report a security problem privately through GitHub's private vulnerability reporting on the repository ({{REPO_URL}}), never in a public issue.

## How keys are kept

This project's code needs no keys: the game runs in the browser and keeps only your title screen choices and sound switches in that browser.

The desktop app's one secret is the owner's update signing key. It lives only in the owner's keeping and in the
repository's Actions secrets (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`); the app carries only
the public half, so it can check an update but never make one.

Keys and passwords, if the project ever needs any, live only in the owner's DreamSuite vault (encrypted, opened with a 2FA code). The repository, logs and documents name keys, never their values.
