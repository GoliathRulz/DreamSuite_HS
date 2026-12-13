---
id: github
name: GitHub
area: Code
kind: service
licence: hosted service (its own terms)
osi: n/a
version: n/a
hosts: github.com, api.github.com
ports: none on this PC
keys: GITHUB_TOKEN
sources: https://github.blog/changelog/
---
## What it is
Where each mission's git repository lives, one repository per mission.

## Keys
GITHUB_TOKEN, a fine-grained token for the mission's repositories only: Contents read and write (push) and Pull requests read and write. Kept in the vault; agents ask DreamSuite to push or open a pull request.

## In a mission
The mission's bay shows its repository and opens it on github.com. Only github.com addresses are taken.
