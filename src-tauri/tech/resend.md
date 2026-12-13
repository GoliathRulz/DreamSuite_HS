---
id: resend
name: Resend
area: Email
kind: service
licence: hosted service (its own terms); the resend npm package is MIT
osi: n/a
version: n/a
hosts: api.resend.com
ports: none on this PC
keys: RESEND_API_KEY
sources: https://resend.com/changelog, https://www.npmjs.com/package/resend
---
## What it is
An email sending service, an optional add-on of the kit.

## Keys
RESEND_API_KEY, kept in the vault. Agents ask DreamSuite to send a test email; they never see the key.

## In a mission
A Node mission adds the resend package in package.json.
