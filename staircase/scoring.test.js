const test = require('node:test');
const assert = require('node:assert/strict');
const scoring = require('./scoring.js');

test('score counts filled rungs only (flat when no popularity)', () => {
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

test('pointsForWord rewards the most common word at a length', () => {
  const counts = { red: 10, tan: 2, blue: 8, cyan: 1 };
  assert.equal(scoring.pointsForWord('red', counts), 10); // 3-letter max
  assert.equal(scoring.pointsForWord('tan', counts), 2);
  assert.equal(scoring.pointsForWord('blue', counts), 10); // 4-letter max
  assert.equal(scoring.pointsForWord('cyan', counts), 1);
});

test('scoreForFills uses popularity when provided', () => {
  const fills = { 3: 'red', 4: 'blue' };
  const counts = { red: 10, tan: 1, blue: 2, cyan: 8 };
  // red: 10/10*10=10; blue: 2/8*10=3
  assert.equal(scoring.scoreForFills(fills, counts), 13);
});
