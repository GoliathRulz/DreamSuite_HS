# Amazing3D: what a new install needs

Read this before you add Amazing3D to a harness (`HOW-TO-ADD.md` is the how). Each line says what needs it, so you can
leave out what you will not use. Nothing here is bought: the kit spends nothing on pictures, calls no picture AI and
makes no picture from words.

## The machine that serves the Admin

| Need | For | Check |
| --- | --- | --- |
| Node 20 or later | The Admin, which serves the studio at `/amazing3d/`, the rules desk and the help pack maker | `node --version` |
| The Harness Kit installed, with its Admin running | The studio tile: Amazing3D alone (its own download) has the desk and the self-run but no studio page | `npm run harness:admin` |
| The owner or the `admin` role (they hold `amazing3d:read`) | Seeing your project's library and models in the studio | Sign in, open the Amazing3D tile |
| Your models under `assets/models/`, listed in `assets/models/library.json` | Anything in the library. With no library file the studio opens an empty one | Open the studio; its library checks say what an entry lacks |

The studio's own code is the kit's files; the Admin serves them as they are, with a policy that lets in only the
Admin's own scripts and styles (`harness/admin/amazing3d-studio.mjs`).

## The browser that opens the studio

| Need | For | Where it is known to work |
| --- | --- | --- |
| WebGL 2 | The 3D view (the engine is three.js 0.186.1, which has no WebGL 1) | Every current desktop and phone browser with WebGL on |
| JavaScript modules | Every studio script | Every current browser |
| `<dialog>` | How to Use, Search everything, About and the image set prompts | Safari 15.4 or later (iPadOS 15.4 or later), current Chrome, Edge and Firefox |
| Pop-ups allowed for the Admin's address | Pop out a pane to another screen | Desktop browsers only; the button is hidden on touch screens |
| The Fullscreen API | Full screen view | An iPhone fills the browser window instead |
| `createImageBitmap` and a 2D canvas | From a picture: checking a sheet and cutting it into views | Current desktop and phone browsers |

The help chat (Avalon) needs nothing more: it runs in the page with no network, no storage, no fonts and no picture
files, and it holds no key.

## The machine that builds models

| Need | For |
| --- | --- |
| Python 3 with `bpy` 5.2.3 (`pip install bpy==5.2.3` in a virtual environment) or Blender 5.2, and Pillow | Building a character with the character rig (`harness/char-rig/README.md`) |
| Chrome or Chromium (Playwright's Chromium works) | The self-run loop, which measures a model against its views in a headless browser (`SELF-RUN.md`) |
| Node 20 or later | `npm run harness:selfrun`, `node harness/amazing3d/selfrun-report.mjs`, `node harness/amazing3d/help-pack.mjs` |

## The person making the image set

Any AI image tool that takes an attached picture. The person attaches a picture they already have, pastes the prompt
the studio gives, and saves what it makes; the studio checks it and cuts it into views in the browser. Nothing is sent
from the studio to any image service, and nothing in the kit makes a picture from words.
