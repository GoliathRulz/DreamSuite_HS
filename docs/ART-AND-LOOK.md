# Art and look: keeping DreamSuite in one world

Every screen, page, course and picture stays in the same world: a dreamy space station at night. This page is the
rulebook for anyone (person or AI) adding art or changing a screen. The owner picks all new art; nothing new reaches
users until the owner has seen it and said yes.

## 1. The world

- **Space and dreams.** Deep violet night skies, soft auroras, a station with ships and a launch pad, a calm sea at
  dawn. Friendly, cinematic, hopeful; never grim, never cartoon-silly, never corporate stock.
- **Samantha** is the guide, the "Dream Archivist" (`art/samantha/README.md` is her art book: concept, seven views,
  base body, four outfits, six presenter poses, portrait). Her 2D art is used on every normal screen. Her 3D model for
  VR is not finished; build nothing that needs it.
- **The helper robot** (`ui/bot/`) shows up when the app does something by itself: idle, blink, wave, cheer, scan,
  thumb, wrench. New poses match his shape, colours and size.
- **Missions are ships** (`ui/mc/`: space, station, pad, helper, ship1 to ship6). The delivery line has one picture
  per stage (`ui/line/`). First run has three scenes (`ui/initiate/`: sea, space, street). Backdrops are
  `ui/art-*.webp` (night, aurora, dawn, dusk, hangar, sea).

## 2. Colours and type

The colour tokens live in `ui/app.css` `:root`; use them, never new hex values in a screen's own CSS.

| Token | Value | Used for |
| --- | --- | --- |
| `--bg` | `#0e0a2e` | page night |
| `--panel` | `rgba(22, 16, 62, 0.82)` | cards and panels (glass over the sky) |
| `--edge` | `rgba(217, 204, 255, 0.22)` | panel borders |
| `--ink` / `--quiet` | `#f3efff` / `#c9c2ea` | text / quieter text |
| `--accent`, `--teal` | `#8ff0e4` | buttons, links, focus |
| `--lav` / `--rose` | `#b9a3ff` / `#ff9ed8` | highlights |
| `--good` / `--warn` / `--bad` | `#7be8b4` / `#ffd68a` / `#ff8fa3` | status (always with an icon and a word) |

Headings use Orbitron (`ui/fonts/Orbitron.ttf`, SIL Open Font License); body text uses the system sans serif; code
uses the system monospace. The page background is the violet gradient in `ui/app.css`; panels are glass over it.

**Coming themes** (HQ `notes/NEXT-WORK.md` section 5): Nebula Bay (default, violet, teal and gold, closest
to today), Sunrise Port (the light theme: coral, cream and plum) and Deep Orbit (near black and ice blue). A theme
changes the token values, never the layout or the meaning of a colour. Dreamer's University uses Nebula Bay.

## 3. Rules every picture and screen follows

1. **Picture first, few words.** Details are one tap away. Approvals and security warnings stay plain text.
2. **Status is never colour alone:** icon plus word, every time (Section 508).
3. **Contrast:** text at least 4.5:1 (3:1 for large text) on its real background, measured, in every theme and in
   high contrast mode. `npm test` runs axe on every screen; a new screen must pass it empty, with a little data and
   with a lot (no dead space).
4. **Motion:** cinematic is welcome, but everything holds still when the computer asks for reduced motion, and
   effects pause during builds. No flashing more than three times a second.
5. **Files:** WebP for pictures (lossless for line art), sized to how big they are shown; SVG only for our own icons
   and figures, never for anything a user uploads (it can carry script). No picture from a hot-linked website: every
   file ships inside the app or site, under the content security policy.
6. **Fonts and art licences:** only open licences we can ship (OFL, Apache 2.0, MIT, CC0, CC BY with credit shown).
   Record every outside picture, font or sound with its licence in `docs/` or the HQ notes before using it.
7. **Original only.** No copies of another product's characters, logos or look. User branding (logo, name, header and
   navigation colours) follows the branding rules in HQ `notes/HANDOFF.md` (PNG or WebP only, re-encoded on the
   server, contrast checked, owner only with 2FA, audited); the "Built with DreamSuite HE" footer always stays.
8. **Where pictures come from:** the app and its add-ons never make pictures (no text-to-image, ever, in any kit or
   add-on). Art is made outside the app at the owner's request and the owner picks it. Screenshots for Help and
   courses are made from sample data, never a user's own work (`tools/help-shots.mjs`).

## 4. Where to look

- Colour tokens and base styles: `ui/app.css`; per area: `ui/app-*.css`; Samantha's chat: `ui/samantha.css`.
- Web Admin pages share the same pictures, voice and fonts from `ui/` (`web/public/`, `portfolio.css`).
- Art inventory with every folder and what each picture is: HQ `notes/ART-AND-COMPONENTS.md`.
- Theme drafts: https://claude.ai/artifact/NyfKMdgGF3Kc7tPdyrkNht.
- Marketing site: HQ `site/` uses the same colours, Orbitron and pictures.
