const test = require('node:test');
const assert = require('node:assert/strict');
const scoring = require('./scoring.js');

test('rung score is 10 + word length', () => {
  assert.equal(scoring.BASE_POINTS, 10);
  assert.equal(scoring.pointsForWord('cat'), 13); // 3 → 13
  assert.equal(scoring.pointsForWord('hippopotamus'), 22); // 12 → 22
  assert.equal(scoring.pointsForWord('lily'), 14);
  assert.equal(scoring.pointsForWord(''), 0);
});

test('score counts filled rungs only', () => {
  // lily(4)=14 + tulip(5)=15
  assert.equal(scoring.scoreForFills({ 4: 'lily', 5: 'tulip' }), 29);
  assert.equal(scoring.scoreForFills({}), 0);
});

test('isValidWord checks category membership and length', () => {
  const words = new Set(['lily', 'tulip', 'orchid']);
  assert.equal(scoring.isValidWord('lily', words, 4), true);
  assert.equal(scoring.isValidWord('LILY', words, 4), true);
  assert.equal(scoring.isValidWord('tulip', words, 4), false);
  assert.equal(scoring.isValidWord('rose', words, 4), false);
});

test('scoreForFills ignores popularity counts (length formula only)', () => {
  const fills = { 3: 'red', 4: 'blue' };
  const counts = { red: 10, tan: 1, blue: 2, cyan: 8 };
  // red: 13, blue: 14 — counts argument accepted but unused
  assert.equal(scoring.scoreForFills(fills, counts), 27);
});

test('an uncommon word earns the bonus', () => {
  const rare = (w) => w === 'okapi';
  assert.equal(scoring.pointsForWord('okapi', true), 20);
  assert.equal(scoring.scoreForFills({ 3: 'cat', 5: 'okapi' }, rare), 13 + 20);
});

test('the example word is the most played common one, else the commonest', () => {
  const common = new Map([['horse', 1], ['tiger', 2]]);
  const words = ['okapi', 'tiger', 'horse'];
  assert.equal(scoring.exampleWord(words, 5, common, null), 'horse');
  assert.equal(scoring.exampleWord(words, 5, common, { tiger: 3, okapi: 9 }), 'tiger');
  assert.equal(scoring.exampleWord(['okapi', 'genet'], 5, common, { okapi: 1 }), 'okapi');
  assert.equal(scoring.exampleWord(words, 7, common, null), '');
});
