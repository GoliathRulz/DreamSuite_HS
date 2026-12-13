# Threat model for {{NAME}}

Every change that widens what the project can reach (a new host, port, permission, dependency or key) adds a row here
in the same change.

| Threat | Where | How it is handled |
|---|---|---|
| Secrets leak into the repository or logs | Whole project | The project needs no keys. Any future key lives only in the DreamSuite vault; files name keys, never values. |
| Someone else on the network reads or changes the log | `src/server.js` | Binds to 127.0.0.1 only (port 49220). There is no sign-in, so it must never listen on another address. |
| Personal entries end up in the repository | `data/log.json` | `data/` is in `.gitignore`. |
| A request reads files outside the page folder | `src/server.js` | Only .html, .js and .css files inside `public/` are served; anything else is 404. |
| Script injection through an entry | `public/app.js` | Entries are drawn as text, never as HTML; the page's Content Security Policy allows only its own scripts. |
| A huge request fills memory | `src/server.js` | Bodies over 16 KB are refused; entries over 4,000 characters are refused. |
