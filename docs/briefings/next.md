---
version: next
date: 2026-12-15
codename: Web Edition
base: bda8d635da693b68dd493a02a0f4aa18ee9ed99a
---
## Summary
The first early-access build of DreamSuite's web edition: install it on your own server (Docker Compose, Render or by hand) with Node.js 26 and PostgreSQL 18, sign in with your password and 2FA Auth Code, and invite people. The desktop app is unchanged.

## What's new
- Web edition (early access): sign-in, owner setup with a one-time setup code printed on the server console, invites, the People page with the audit log, and each account's sealed vault. Full requirements and setup: docs/WEB-EDITION.md.
- The shared DreamSuite core is now its own Rust crate, used by the desktop app and by the web edition's Node.js add-on.

## Changes to earlier features
- None for the desktop app: the code moved into the shared core without changing what it does (every test still passes).

## How it was validated
- The web edition's end-to-end test against a real PostgreSQL 18 and the built core add-on: owner setup with the console code, 2FA confirm, sign in and out, wrong-try waits, an invite used once, CSRF and Origin refusals, and commands not in the web edition yet answered 501.
- The by-hand checker (npm run check) on Node.js 26 and PostgreSQL 18, and the Docker image built from web/Dockerfile.
- npm test, with the Rust tests now run across the workspace (core, app and add-on).

## Quality check
- Every web edition entry point has a row in docs/THREAT-MODEL.md (Web edition section); one row that depends on Render's proxy is marked INFERRED.
- Every refusal at sign-in reads the same, so it does not say which part was wrong.

## Known issues
- Early access: most screens still answer "not in the web edition yet". Agents over HTTPS, the sandboxed runner, the signed updater and passkeys are the next phases (docs/WEB-EDITION.md).
- Windows desktop builds are not signed yet (SignPath Foundation is the plan), so SmartScreen may warn.
