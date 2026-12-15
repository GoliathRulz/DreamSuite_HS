# Threat model for {{NAME}}

Every change that widens what the project can reach (a new host, port, permission, dependency or key) adds a row here
in the same change.

| Threat | Where | How it is handled |
|---|---|---|
| Secrets leak into the repository or logs | Whole project | The project needs no keys. Any future key lives only in the DreamSuite vault; files name keys, never values. |
| The local server is reachable from the network, or serves files outside the project | `serve.mjs` | Binds to 127.0.0.1 only (port 49212); serves only .html, .js, .css and .webp files inside the project folder. |
| A page script or picture loads from elsewhere | `index.html` | Its Content Security Policy allows scripts, styles and images from the page's own address only, and no forms or plugins. |
| Text typed on the title screen ends up as code | `src/logic.js`, `src/game.js` | Names are cleaned and cut to 32 characters, and only ever drawn as canvas text, never put into the page as HTML. |
| Sound plays without the player choosing | `src/audio.js` | Sound starts only after the first tap or key, as browsers require, and both music and effects have mute buttons. |
| Stored data | The browser | Only the title screen choices and sound switches, in the browser's local storage. Nothing is sent anywhere. |
| A forged or changed update reaches players | Desktop app updates | The app reads one fixed address (`latest.json` on this repository's `updater` release, written in by the desktop workflow from the repository it runs in) over HTTPS and installs an update only when its signature matches the public key built into the app; the private key is only in the owner's keeping and the Actions secrets. Installing also needs Windows Hello. |
| Someone else at the computer opens or changes the saved game | Desktop app, `src-tauri/src/save.rs` | The saved game is sealed with AES-256-GCM under a data key that is itself sealed under a key made from a Windows Hello signature (kept in the computer's TPM where one is present). A changed file is refused, never loaded. |
| The page asks the app for more than the game needs | `capabilities/main.json`, `src-tauri/src/lib.rs` | The window may call five commands and nothing else: no file system, shell, network, updater or opener permission. Saves take two numbers, checked by Rust; no command takes a path or a program. |
| Code from elsewhere runs in the app's window | `tauri.conf.json`, `tools/pack-desktop.mjs` | The window's policy allows the app's own files and its IPC address only; check:desktop fails when the packed page would load anything from the internet. |
