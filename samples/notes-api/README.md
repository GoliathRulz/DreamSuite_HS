# notes-api (training sample 2)

A small JSON API for notes, in memory: `GET /notes`, `POST /notes` with `{ "title", "text" }`, `GET /notes/:id`,
`DELETE /notes/:id`. Titles are 1 to 80 characters, notes up to 2,000, request bodies up to 16 KiB.

- `npm start` serves it on http://127.0.0.1:3000/notes (only on this computer).
- `check:notes` tests the store (`src/notes.js`); `check:api` tests the server (`src/server.js`, which uses the store).

Used in Lesson 4 of [docs/TRAINING.md](../../docs/TRAINING.md): change only the server and the harness runs only
`check:api`; change the store and both run.
