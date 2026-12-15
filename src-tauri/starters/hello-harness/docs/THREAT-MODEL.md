# Threat model for {{NAME}}

Every change that widens what the project can reach (a new host, port, permission, dependency or key) adds a row here
in the same change.

| Threat | Where | How it is handled |
|---|---|---|
| Secrets leak into the repository or logs | Whole project | The project needs no keys. Any future key lives only in the DreamSuite vault; files name keys, never values. |
| Untrusted input | `src/greet.js` | Inputs are turned into strings and only read; nothing is run, stored or sent. |
