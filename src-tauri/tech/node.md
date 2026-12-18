---
id: node
name: Node.js
area: Runtime
kind: bundled
licence: MIT
osi: yes
version: v26.15.1 (bundled with DreamSuite)
hosts: none of its own
ports: none of its own; a mission's server picks from the mission's port block
keys: none
sources: https://nodejs.org/en/about/previous-releases, https://github.com/nodejs/node/releases
---
## What it is
The JavaScript runtime that runs the harness engine inside DreamSuite and most mission servers and build tools.

## In DreamSuite
DreamSuite ships its own copy, checked by its SHA-256 hash when the app is built (tools/fetch-node.mjs). The engine runs with a time limit, inside the workspace folder only.

## In a mission
A mission names the Node version it needs in package.json under engines.node. The Stack panel reads it from there.

## Keys
None. A mission's own server keys go in the vault under names the mission card lists.

## Upgrades
A new Node version arrives with a DreamSuite release, after its hash is pinned and the tests pass.
