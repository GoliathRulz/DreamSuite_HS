---
version: next
date: 2026-12-15
codename: Web Ready
base: 9559a0319199ca013566c9ee98154cc37ff44c13
---
## Summary
DreamSuite 1.0.2 makes the Admin's home clear: it runs on your PC, and the setup wizard no longer asks a web question. When you want your Admin on the web, a new card on the Admin screen walks you through it with a button for each step and checks the result for you, and Samantha has two new lessons on it. The 1.0.1 build stopped before publishing (the build only took x.y.0 as a named version, now fixed), so 1.0.2 is also the first published build with everything in the 1.0.1 briefing.

## What's new
- Admin screen, Your Admin on the web (optional): type the address you want (such as https://admin.yourdomain.com) and the card makes DREAMSUITE_ORIGIN and the DNS record's name, each with Copy; buttons open Render's Deploy page for DreamSuite and Render's dashboard; Check my web Admin shows three lights (the name is found and points at public addresses, HTTPS works with a valid certificate, DreamSuite's health check answers), each red light with what to fix; Open my web Admin once all three are green.
- Setup wizard, Where your Admin lives: after the owner is made, the page says plainly that the Admin runs on this PC and that is all you need; I already have a web server only notes it for later.
- Home, Optional: put your Admin on the web: a quiet reminder after setup, with Show me how and Not now; a passed web check ends it.
- Help and Samantha: two new lessons, PC Admin or web Admin, and Put DreamSuite on the web (Render, your own domain, GoDaddy's DNS, the checks, the owner's setup code, updating).

## Changes to earlier features
- Setup wizard, GitHub settings: three settings instead of four. The Your Admin's address step (the HARNESS_URL variable) is gone: an Admin on this PC reports runs itself, and the web move will set it. A wizard left part way keeps its place.
- Render Blueprint: the smallest paid plans (web 0.5c-512mb with a 1 GB disk, database 0.1c-256mb) and automatic deploys off, so a new DreamSuite commit never reaches a running server by itself; you press Manual Deploy.
- Builds: a named release may now be any patch of the current version (1.0.2), not only x.y.0.
- docs/WEB-EDITION.md: Render's Deploy link, Your own address on Render, smaller server needs, updating by Manual Deploy.

## How it was validated
- New Rust tests: a web Admin address must be https with a bare public name; private, loopback, link-local, shared and unique-local addresses are refused, IPv4-mapped included; the name light passes only for public addresses.
- The wizard test walks the three GitHub settings and fails if the wizard still asks for HARNESS_URL.
- The web edition's own test peaked at 148 MB of memory, the figure behind the 512 MB plan; sign-in opens one vault at a time (Argon2id, 64 MiB).
- npm test: screen test with keyboard and accessibility checks, lessons test (the two new lessons with their recorded voice), wizard test, Rust tests.

## Quality check
- The web check reads only /healthz, at most 4 KB, with no cookie or key, and pins the request to the public addresses it just found; THREAT-MODEL.md has its row.
- Render plan names, the disk rules and the Deploy link format were checked on Render's documentation on 2026-12-15.

## Known issues
- The web edition is early access: sign-in, People and invites work; moving this PC's Admin to the web and linking several computers come in the next releases.
- Through a system proxy, the proxy looks the name up itself, so the address pin does not apply (the check still reads only /healthz).
- A numbered test build (1.0.<run number>, above 80 by now) would rank above named patch releases such as 1.0.2 for the updater, so releases from 1.0 on are named; no numbered 1.0 build has been published.
- Not yet tried against a live Render service: the first real run is Goliath's dreamsuitehe.com setup.
