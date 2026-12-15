# {{NAME}}

{{PURPOSE}}

Your own captain's log: write dated entries with a mood, tag them with #words, search them and filter by tag. It is
a DreamSuite starter mission, built to learn the harness with a small web app that keeps real data.

Repository: {{REPO_URL}}

## Getting started

You need Node.js 22 or newer.

- `npm test` runs the store and API tests.
- `npm run serve` starts the log on http://127.0.0.1:49220/ (this computer only). Your entries are kept in
  `data/log.json`, which never enters the repository.

## Ideas for your first changes

- Export the log as a Markdown file, with a test.
- Edit an entry after writing it.
- Show a count of entries per mood as a small chart.

## How it is built

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the parts and the code map, [docs/CI-CD.md](docs/CI-CD.md) for
the checks and releases, and [AGENTS.md](AGENTS.md) for the rules every AI agent follows here.
