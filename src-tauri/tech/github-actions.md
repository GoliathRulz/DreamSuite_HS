---
id: github-actions
name: GitHub Actions
area: Code and CI
kind: service
licence: hosted service (its own terms)
osi: n/a
version: n/a
hosts: github.com
ports: none on this PC
keys: none in DreamSuite (secrets live in the repository's settings)
sources: https://github.blog/changelog/label/actions/
---
## What it is
GitHub's machines that run a mission's checks and builds from files in .github/workflows.

## In a mission
The Stack panel finds it from the .github/workflows folder. The harness can run checks there or on your own PC.

## Upgrades
Pin each action to a version and keep its runtime current; GitHub announces runtime retirements in its changelog.
