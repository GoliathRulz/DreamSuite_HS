---
version: next
date: 2026-12-15
codename: Push Ready
base: bda8d635da693b68dd493a02a0f4aa18ee9ed99a
---
## Summary
DreamSuite 1.0.1: when an AI helper cannot push (it has no dreamsuite-keys tool), Missions now shows the branch waiting on your PC and lets you push it yourself with your 2FA Auth Code, and the helper's instructions name the real screen to connect it. This version also carries the first early-access build of DreamSuite's web edition: install it on your own server (Docker Compose, Render or by hand) with Node.js 26 and PostgreSQL 18, sign in with your password and 2FA Auth Code, and invite people.

## What's new
- Agent connections, Prove it: after Connect and a restart, DreamSuite shows a one-time 6-digit code and the line to type into the agent; the agent sends it back through its new connection_check tool, and only then is the light green, naming the agent that called. Set up but not proven is amber. Five wrong codes end the check.
- Missions, Copy project instructions: one button copies text that says this is a DreamSuite project, names the repository and folder, says where the work runs (on this computer, or from a cloud Claude project through Remote Control on this computer), and has the helper check its keys tool before any work and say up front which prompts to expect.
- Agent connections says plainly that only agents on this computer can connect; a Claude chat in the cloud cannot.
- Missions, Work waiting on this PC: shown when the Mission's branch has commits no GitHub branch holds. Type your 2FA Auth Code and press Push this branch: the same push an agent asks for (green receipt, backup, secrets scan, Mission rules, never main). Open Agent connections goes to the screen that connects a helper.
- Web edition (early access): sign-in, owner setup with a one-time setup code printed on the server console, invites, the People page with the audit log, and each account's sealed vault. Full requirements and setup: docs/WEB-EDITION.md.
- The shared DreamSuite core is now its own Rust crate, used by the desktop app and by the web edition's Node.js add-on.

## Changes to earlier features
- A new Mission's AGENTS.md and start text told the helper to say "open Agents, press Connect for me", which names no real screen. They now say "open Keys and vault, press Connect on my line under Agent connections, then restart me". Missions made before keep their own AGENTS.md; Help, Troubleshooting covers it.
- The desktop code moved into the shared core without changing what it does.

## How it was validated
- Rust tests for the connection check (code once, while waiting, five wrong codes end it, a bad code never reaches the app) and the bridge's tool list; the real bridge binary was driven over MCP stdio and passed the code to a stand-in app. A real Claude Code could not sign in on the build machine, so the first live Prove it is the owner's.
- Samantha's voice tool now keeps every clip whose words did not change (1,841 kept, 16 spoken: under 2 minutes instead of about 75).
- A Rust test for the waiting-work read: main is never offered, a branch with two local commits is, and nothing is once a remote holds them. The screen test draws the new section with demo data (keyboard and axe).
- The web edition's end-to-end test against a real PostgreSQL 18 and the built core add-on: owner setup with the console code, 2FA confirm, sign in and out, wrong-try waits, an invite used once, CSRF and Origin refusals, and commands not in the web edition yet answered 501.
- The by-hand checker (npm run check) on Node.js 26 and PostgreSQL 18, and the Docker image built from web/Dockerfile.
- npm test, with the Rust tests now run across the workspace (core, app and add-on).

## Quality check
- connection_check runs nothing and touches no key; THREAT-MODEL row added (spoofing a green light).
- The owner's push runs the agents' push_branch unchanged through key_execute, after a fresh 2FA Auth Code with the app unlocked; THREAT-MODEL row added. The state read takes no argument and runs git only.
- Every web edition entry point has a row in docs/THREAT-MODEL.md (Web edition section); one row that depends on Render's proxy is marked INFERRED.
- Every refusal at sign-in reads the same, so it does not say which part was wrong.

## Known issues
- Early access: most screens still answer "not in the web edition yet". Agents over HTTPS, the sandboxed runner, the signed updater and passkeys are the next phases (docs/WEB-EDITION.md).
- Windows desktop builds are not signed yet (SignPath Foundation is the plan), so SmartScreen may warn.
