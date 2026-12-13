# Architecture of {{NAME}}

{{PURPOSE}}

## Parts

- **The library** (`src/greet.js`): `greet(name)` and `countWords(text)`.
- **The tests** (`test/greet.test.js`).
- **Stack:** Node.js 22 or newer and its built-in test runner. No other dependencies.

## Flow

A caller imports the library and calls a function; it returns a string or a number. Nothing is stored and nothing
goes over the network.

## Code map

| File | What it holds | Works with |
|---|---|---|
| `src/greet.js` | `greet`, `countWords` | `test/greet.test.js` |
| `test/greet.test.js` | Six tests, one rule each | `src/greet.js` |
