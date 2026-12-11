'use strict';

var scoring = require('./scoring');
var assert = require('assert');

assert.strictEqual(scoring.normalizeAnswer('Before'), 'before');
assert.strictEqual(scoring.normalizeAnswer('AFTER'), 'after');
assert.strictEqual(scoring.isCorrect('before', 'before'), true);
assert.strictEqual(scoring.isCorrect('after', 'before'), false);

var perfect = scoring.scoreFromResults([
  { correct: true }, { correct: true }, { correct: true },
]);
assert.strictEqual(perfect.score, 300);
assert.strictEqual(perfect.correct, 3);
assert.strictEqual(perfect.wrong, 0);

var mixed = scoring.scoreFromResults([
  { correct: true }, { correct: false }, { correct: true },
]);
assert.strictEqual(mixed.score, 200);
assert.strictEqual(mixed.wrong, 1);

var line = scoring.revealLine({
  a: { year: 1969 },
  b: { year: 1903 },
});
assert.ok(line.indexOf('1903') >= 0);
assert.ok(line.indexOf('1969') >= 0);

console.log('which-first/scoring.test.js ok');
