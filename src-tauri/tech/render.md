---
id: render
name: Render
area: Hosting
kind: service
licence: hosted service (its own terms)
osi: n/a
version: n/a
hosts: render.com, api.render.com
ports: none on this PC
keys: RENDER_DEPLOY_HOOK
sources: https://render.com/docs, https://render.com/changelog
---
## What it is
A hosting service that builds and runs web services, static sites and databases from a GitHub repository.

## In the kit
The kit comes preconfigured for Render. A deploy is started by the mission's deploy hook URL, which is a secret.

## Keys
RENDER_DEPLOY_HOOK, kept in the vault. Agents ask DreamSuite to deploy; they never see the hook.

## In a mission
A render.yaml file in the repository describes its services; the Stack panel reads it.
