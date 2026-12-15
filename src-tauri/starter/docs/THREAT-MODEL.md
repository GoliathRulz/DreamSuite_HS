# Threat model for {{NAME}}

Every change that widens what the project can reach (a new host, port, permission, dependency or key) adds a row here
in the same change.

| Threat | Where | How it is handled |
|---|---|---|
| Secrets leak into the repository or logs | Whole project | Keys live only in the DreamSuite vault; files and logs name keys, never values. |
| A local service is reachable from the network | Local servers | Bind to 127.0.0.1 only, inside the mission's ports. |

<!-- FILL: one row for each host the project calls, each port it opens, each key it needs and each place it stores data. -->
