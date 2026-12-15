# hello-harness (training sample 1)

A tiny greeting library: `greet(name)` and `countWords(text)` in `src/greet.js`, six tests in `test/`.

- `npm test` runs the tests.
- `check:unit` is the same run, named as a harness suite (suites are npm scripts that start with `check:`).

Used in Lesson 3 of [docs/TRAINING.md](../../docs/TRAINING.md): copy it out, `git init`, install the kit, set
`"suites": ["check:unit"]` in `harness.config.json`, then break and fix a greeting on a branch.
