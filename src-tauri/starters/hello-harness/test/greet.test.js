// Tests for src/greet.js: each names the rule it proves.
// Flow: node --test runs every test in turn. Works with: src/greet.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { greet, countWords } from '../src/greet.js';

test('greets a name', () => {
  assert.equal(greet('Ada'), 'Hello, Ada!');
});
test('trims the name', () => {
  assert.equal(greet('  Ada  '), 'Hello, Ada!');
});
test('an empty name gets the default', () => {
  assert.equal(greet(''), 'Hello, dreamer!');
  assert.equal(greet(), 'Hello, dreamer!');
});
test('counts words', () => {
  assert.equal(countWords('the quick brown fox'), 4);
});
test('counts no words in an empty string', () => {
  assert.equal(countWords(''), 0);
});
test('keeps words with apostrophes whole', () => {
  assert.equal(countWords("it's a dream"), 3);
});
