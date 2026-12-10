# The plan

The approved design plan (Goliath, 2026-12-10, Tauri 2, free and open source) is a Claude Doc:
https://claude.ai/artifact/9X8r7gEja1q2RNLDsa7WUR. A PDF copy of the version approved on 2026-12-10 is kept in the
project's shared files (`harness-studio/harness-studio-plan-2026-12-10.pdf`).

In one paragraph: one signed desktop app that installs and runs the whole Harness Kit on the user's own machine.
Guided setup; an encrypted key vault (Argon2id, AES-256-GCM) behind an authenticator code; one workspace folder it never
leaves, with its own subfolders; one MCP server through which Claude Code, Codex and LM Studio connect; GitHub and
Render built in, everything else (Resend, AI roles, LM Studio lane, the Amazing3D design studio, VR checks, runner) as optional installs the user switches on;
a full animated dashboard of the delivery line, agents, vault, workspace, learning and quality, with no dead space as data fills in. Text-to-image is never part of it.

| Phase | What | Gate |
|---|---|---|
| 0 | Signed window starting the bundled kit; open facts checked | Installs and runs on Windows; facts written with sources |
| 1 | Vault, two-factor, workspace, setup screens, signed setup scripts | A clean Windows install finishes with no manual step; attack tests pass |
| 2 | MCP server, the three agents, the Line dashboard | Each agent opens a pull request through the app with every hold firing |
| 3 | GitHub, Render, Resend, other hosts, kit add-ons | Empty folder to deployed on Render with a passing smoke test |
| 4 | Amazing3D desktop | Picture set to audited Original, PC and Phone versions in the app |
| 5 | Hardening, outside test, macOS and Linux, public release | Zero open high or critical findings |
| 6 | Goliath's own harness moves onto the app, then D: and E: become one drive | Watch 7 days, side by side, switch, retire after 14 days |
