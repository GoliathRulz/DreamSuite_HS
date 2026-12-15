# Architecture of {{NAME}}

{{PURPOSE}}

## Parts

- **The store** (`src/log.js`): entries with a stardate, a mood, tags and text, kept in `data/log.json`, written
  through a temporary file so a crash never leaves half a log.
- **The web server** (`src/server.js`): serves the page and a JSON API on 127.0.0.1 only.
- **The page** (`public/`): write, search, filter by tag and delete, through the API.
- **Stack:** Node.js 22 or newer, its built-in `http` and `fs` modules; any current browser. No other dependencies.

## Flow

The page calls `GET /api/entries?q=&tag=` to list entries, `POST /api/entries` with `{text, mood}` to add one and
`DELETE /api/entries/:id` to remove one. The server checks each request (bodies over 16 KB refused) and calls the
store, which saves the whole log after every change.

## Code map

| File | What it holds | Works with |
|---|---|---|
| `src/log.js` | `openLog` (add, list, get, remove), `stardate`, `tagsOf` | `src/server.js`, `test/log.test.js` |
| `src/server.js` | `createServer`: static files from `public/` and the entries API | `src/log.js`, `public/`, `test/api.test.js` |
| `public/index.html`, `public/app.js`, `public/style.css` | The page | `src/server.js` (the API) |
| `test/log.test.js`, `test/api.test.js` | Store and API tests | `src/log.js`, `src/server.js` |
