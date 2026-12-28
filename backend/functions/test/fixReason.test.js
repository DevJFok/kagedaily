const test = require('node:test');
const assert = require('node:assert');
const { fixReason, knownCategories } = require('../lib/approval');

const tree = [];

test('a Word Chain letter tag on its own needs no fix', () => {
  assert.equal(fixReason('word-chain:q', tree), '');
});
test('an unknown category is named', () => {
  assert.equal(fixReason('word-chain:q, zzznot', tree), 'unknown category: zzznot');
});
test('an empty field asks for a category', () => {
  assert.equal(fixReason('  ', tree), 'add a category');
});
