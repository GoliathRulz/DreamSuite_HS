---
version: next
date: 2026-12-14
codename: Next
base: f24a29f386a7b7686886724753858caf8b7c0126
---
## Summary
DreamSuite is now open source under Apache 2.0, ready to apply for free code signing.

## What's new
- LICENSE (Apache 2.0) and NOTICE, listing every bundled part's own licence.
- A code signing policy page (docs/CODE-SIGNING-POLICY.md): what is signed, team roles and privacy, as SignPath Foundation asks.

## Changes to earlier features
- Windows: the first test no longer fails on "Checkout bytes differ". The app's Windows build had baked CRLF line endings into every mission file; the repository now keeps LF in every checkout, a test fails if any starter file has a CR, the Run the first test step repairs line-ending-only differences first (kit checkout-bytes --repair), and new missions get a .gitattributes keeping LF.
- Release notes and the manual's troubleshooting now explain that Windows Smart App Control blocks unsigned test builds, and how to install by hand meanwhile.

## How it was validated
- npm test: 147 Rust tests pass, including the new LF check on every starter file; the Windows build runs it on a Windows checkout.

## Quality check
- Not yet.

## Known issues
- Builds stay unsigned until SignPath Foundation accepts the project; Smart App Control blocks them until then.
