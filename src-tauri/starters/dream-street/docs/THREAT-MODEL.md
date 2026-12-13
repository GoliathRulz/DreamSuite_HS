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
