---
version: next
date: 2026-12-13
codename: First Words
base: 0000000000000000000000000000000000000000
---
## Summary
The first release of {{NAME}}: a tiny greeting library with tests, started from DreamSuite's Hello Harness starter to learn the harness step by step.

## What's new
- `greet(name)` says hello to a name, with a friendly default for an empty one.
- `countWords(text)` counts the words in a sentence.

## Changes to earlier features
- None: this is the first release.

## How it was validated
- The six tests pass (`npm test`): greeting, trimming, the default, counting words, an empty sentence and words with apostrophes.

## Quality check
- Every rule of the library has a test, so a change that breaks one is caught before it ships.
- It stores nothing and reaches nothing outside the computer.

## Known issues
- None known.
