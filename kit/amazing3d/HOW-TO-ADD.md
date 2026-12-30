# How to add Amazing3D to your harness

Amazing3D is the Harness Kit's 3D part: the studio (your library in 3D, Author, moves, sound and effects, the image set
check, How to Use with its Ask box), the rules desk, the art audit and the self-run loop. Check `REQUIREMENTS.md` first.
Written so an AI agent can follow it step by step; stop at the first step that fails and say which.

## A harness with no Harness Kit yet

1. Install the kit (`harness-kit/INSTALL.md` in the download, "Install"): `node harness-kit/install.mjs --target ../my-app`, then
   `cd ../my-app && npm run harness:selftest`.
2. Leave Amazing3D switched on: `admin.tiles.json` must not list `amazing3d` under `off`.
3. Start the Admin (`npm run harness:admin`; INSTALL.md section 9 for a server) and sign in as the owner.
4. Open the **Amazing3D** tile. The studio opens at `/amazing3d/` with an empty library.
5. The studio is for the owner and the `admin` role (they hold `amazing3d:read`); give anyone else who works on models
   the `admin` role on the Admin's Accounts tile.
6. Add your first model: put its files under `assets/models/<folder>/` and its entry in `assets/models/library.json`
   (version 1, with categories and items). Reload the studio: its library checks say what an entry still needs.
   A library with one GLB character looks like this (the three versions are the Original, PC and Phone builds):

   ```json
   {
     "version": 1,
     "categories": [{ "id": "characters", "name": "Characters", "line": "People, creatures, birds and beasts." }],
     "items": [{
       "id": "goose",
       "name": "Goose",
       "category": "characters",
       "kind": "bird",
       "format": "gltf-2",
       "base": "/assets/models/goose/",
       "entry": "goose.glb",
       "files": ["goose.glb", "goose.pc.glb", "goose.phone.glb"],
       "versions": { "original": "goose.glb", "pc": "goose.pc.glb", "phone": "goose.phone.glb",
                     "tris": { "original": 90000, "pc": 52000, "phone": 18000 } },
       "tags": ["goose", "bird", "farm", "original", "pc version", "phone version"],
       "usedIn": [],
       "source": "built from specs/goose.json with the character rig"
     }]
   }
   ```

7. Open **Help, How to Use** in the studio and type a question in the Ask box to see the guide answer.

## A harness that already has the Harness Kit

1. Upgrade the kit as usual (`UPGRADE.md`, version 2.0.0): replace `harness/`. Your settings files are never
   overwritten.
2. Restart the Admin. The Amazing3D tile now opens the studio at `/amazing3d/`; the rules desk you had is still at
   `/amazing3d.html`.
3. Follow steps 5 to 7 above.

## A server that runs an older Amazing3D of its own

Use the Amazing3D upgrade download and its `UPGRADE.md`: it carries the newest rules and art audit for your rules desk
and the kit's Amazing3D parts under `kit/`. The studio itself needs the Harness Kit's Admin to serve it; if your server
has its own admin, serve `kit/amazing3d/studio/`, `help/`, `engine/` and the files beside them under `/amazing3d/` the
way `harness/admin/amazing3d-studio.mjs` does (the code to anyone, the library and models only to signed-in staff,
read only), with no inline script allowed.

## Making a model from a picture

1. In the studio, **From a picture**: copy the prompt for Sheet 1, attach a picture of your character in your own AI
   image tool, paste and send; then Sheet 2 from Sheet 1.
2. Pick each sheet in the page. One that passes is cut into its views: download them.
3. Build the model with the character rig, then run the command the page gives to fit it to the views by itself.
4. Add the finished Original, PC and Phone files to the library (step 6 above).

`STUDIO-GUIDE.md` has every step in full, and the same words answer the Ask box.

## What is not in the kit

The request queue, the bin (Delete and Restore), picture jobs on a server, the free shelf of outside models, any paid
picture and any picture made from words. Keep your own list of models to make; in the Amazing3D app, Models makes
them from your art.
