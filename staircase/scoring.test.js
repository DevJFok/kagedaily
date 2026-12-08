const test = require('node:test');
const assert = require('node:assert/strict');
const scoring = require('./scoring.js');

test('score counts filled rungs only', () => {
  assert.equal(scoring.scoreForFills({ 4: 'lily', 5: 'tulip' }), 20);
  assert.equal(scoring.scoreForFills({}), 0);
});

test('isValidWord checks category membership and length', () => {
  const words = new Set(['lily', 'tulip', 'orchid']);
  assert.equal(scoring.isValidWord('lily', words, 4), true);
  assert.equal(scoring.isValidWord('LILY', words, 4), true);
  assert.equal(scoring.isValidWord('tulip', words, 4), false);
  assert.equal(scoring.isValidWord('rose', words, 4), false);
});
