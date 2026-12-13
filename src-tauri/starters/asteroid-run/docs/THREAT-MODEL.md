# Threat model for {{NAME}}

Every change that widens what the project can reach (a new host, port, permission, dependency or key) adds a row here
in the same change.

| Threat | Where | How it is handled |
|---|---|---|
| Secrets leak into the repository or logs | Whole project | The project needs no keys. Any future key lives only in the DreamSuite vault; files name keys, never values. |
| The local server is reachable from the network, or serves files outside the project | `serve.mjs` | Binds to 127.0.0.1 only (port 49210); serves only .html, .js and .css files inside the project folder. |
| A page script loads code from elsewhere | `index.html` | Its Content Security Policy allows scripts and styles from the page's own address only. |
| Stored data | The browser | Only the best score, in the browser's local storage. Nothing is sent anywhere. |
