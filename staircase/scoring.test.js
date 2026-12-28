const test = require('node:test');
const assert = require('node:assert/strict');
const scoring = require('./scoring.js');

test('a step scores 8, whatever the length', () => {
  assert.equal(scoring.BASE_POINTS, 8);
  assert.equal(scoring.pointsForWord('cat'), 8);
  assert.equal(scoring.pointsForWord('hippopotamus'), 8);
  assert.equal(scoring.pointsForWord(''), 0);
});

test('score counts filled rungs only and stops at 100', () => {
  assert.equal(scoring.scoreForFills({ 4: 'lily', 5: 'tulip' }), 16);
  assert.equal(scoring.scoreForFills({}), 0);
  const many = {};
  for (let n = 3; n <= 20; n++) many[n] = 'x'.repeat(n);
  assert.equal(scoring.scoreForFills(many), 100);
});

test('isValidWord checks category membership and length', () => {
  const words = new Set(['lily', 'tulip', 'orchid']);
  assert.equal(scoring.isValidWord('lily', words, 4), true);
  assert.equal(scoring.isValidWord('LILY', words, 4), true);
  assert.equal(scoring.isValidWord('tulip', words, 4), false);
  assert.equal(scoring.isValidWord('rose', words, 4), false);
});

test('scoreForFills ignores popularity counts', () => {
  assert.equal(scoring.scoreForFills({ 3: 'red', 4: 'blue' }, { red: 10, blue: 2 }), 16);
});

test('an uncommon word earns the bonus', () => {
  const rare = (w) => w === 'okapi';
  assert.equal(scoring.pointsForWord('okapi', true), 10);
  assert.equal(scoring.scoreForFills({ 3: 'cat', 5: 'okapi' }, rare), 18);
});

test('the example word is the most played common one, else the commonest', () => {
  const common = new Map([['horse', 1], ['tiger', 2]]);
  const words = ['okapi', 'tiger', 'horse'];
  assert.equal(scoring.exampleWord(words, 5, common, null), 'horse');
  assert.equal(scoring.exampleWord(words, 5, common, { tiger: 3, okapi: 9 }), 'tiger');
  assert.equal(scoring.exampleWord(['okapi', 'genet'], 5, common, { okapi: 1 }), 'okapi');
  assert.equal(scoring.exampleWord(words, 7, common, null), '');
});
