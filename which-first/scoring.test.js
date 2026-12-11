'use strict';

var scoring = require('./scoring');
var assert = require('assert');
var fs = require('fs');
var path = require('path');

assert.strictEqual(scoring.ROUNDS, 5);
assert.strictEqual(scoring.POINTS_PER_CORRECT, 100);

assert.strictEqual(scoring.normalizeAnswer('Before'), 'before');
assert.strictEqual(scoring.normalizeAnswer('AFTER'), 'after');
assert.strictEqual(scoring.isCorrect('before', 'before'), true);
assert.strictEqual(scoring.isCorrect('after', 'before'), false);

assert.strictEqual(
  scoring.answerFromDates({ date: '1969-07-20' }, { date: '1903-12-17' }),
  'before'
);
assert.strictEqual(
  scoring.answerFromDates({ date: '1903-12-17' }, { date: '1969-07-20' }),
  'after'
);
assert.strictEqual(
  scoring.answerFromDates({ year: 1989 }, { year: 1912 }),
  'before'
);

var perfect = scoring.scoreFromResults([
  { correct: true }, { correct: true }, { correct: true },
  { correct: true }, { correct: true },
]);
assert.strictEqual(perfect.score, 500);
assert.strictEqual(perfect.correct, 5);
assert.strictEqual(perfect.maxScore, 500);
assert.strictEqual(perfect.wrong, 0);

var mixed = scoring.scoreFromResults([
  { correct: true }, { correct: false }, { correct: true },
  { correct: true }, { correct: false },
]);
assert.strictEqual(mixed.score, 300);
assert.strictEqual(mixed.wrong, 2);

var line = scoring.revealLine({
  a: { date: '1969-07-20' },
  b: { date: '1903-12-17' },
});
assert.ok(line.indexOf('1903') >= 0);
assert.ok(line.indexOf('1969') >= 0);

var puzzles = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
var pack = puzzles.packs[0];
assert.strictEqual(pack.pairs.length, scoring.ROUNDS);

var prevGap = Infinity;
pack.pairs.forEach(function (pair, i) {
  var fromDates = scoring.answerFromDates(pair.a, pair.b);
  assert.ok(fromDates, 'pair ' + pair.id + ' needs comparable dates');
  assert.strictEqual(
    fromDates,
    scoring.normalizeAnswer(pair.answer),
    'hard-coded answer must match date order for ' + pair.id
  );
  assert.strictEqual(scoring.expectedAnswer(pair), fromDates);
  assert.ok(pair.a.variance, 'missing variance on A round ' + (i + 1));
  assert.ok(pair.b.variance, 'missing variance on B round ' + (i + 1));
  assert.ok(fs.existsSync(path.join(__dirname, pair.a.src)), pair.a.src);
  assert.ok(fs.existsSync(path.join(__dirname, pair.b.src)), pair.b.src);

  var da = new Date(scoring.dateSortKey(pair.a) + 'T00:00:00Z');
  var db = new Date(scoring.dateSortKey(pair.b) + 'T00:00:00Z');
  var gap = Math.abs(db - da);
  assert.ok(gap < prevGap || i === 0, 'round ' + (i + 1) + ' should be harder (closer dates) than previous');
  prevGap = gap;
});

console.log('which-first/scoring.test.js ok');
