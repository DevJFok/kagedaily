'use strict';

var scoring = require('./scoring');
var assert = require('assert');
var fs = require('fs');
var path = require('path');

assert.strictEqual(scoring.ROUNDS, 5);
assert.strictEqual(scoring.POINTS_PER_CORRECT, 100);
assert.strictEqual(scoring.ROUND_MULTIPLIER_STEP, 0.2);

assert.strictEqual(scoring.roundMultiplier(0), 1.0);
assert.strictEqual(scoring.roundMultiplier(1), 1.2);
assert.strictEqual(scoring.roundMultiplier(2), 1.4);
assert.strictEqual(scoring.roundMultiplier(3), 1.6);
assert.strictEqual(scoring.roundMultiplier(4), 1.8);

assert.strictEqual(scoring.pointsForRound(0), 100);
assert.strictEqual(scoring.pointsForRound(1), 120);
assert.strictEqual(scoring.pointsForRound(2), 140);
assert.strictEqual(scoring.pointsForRound(3), 160);
assert.strictEqual(scoring.pointsForRound(4), 180);
assert.strictEqual(scoring.maxScoreForRounds(5), 700);

assert.strictEqual(scoring.normalizeAnswer('a'), 'a');
assert.strictEqual(scoring.normalizeAnswer('B'), 'b');
assert.strictEqual(scoring.normalizeAnswer('Before'), 'b');
assert.strictEqual(scoring.normalizeAnswer('AFTER'), 'a');
assert.strictEqual(scoring.isCorrect('a', 'a'), true);
assert.strictEqual(scoring.isCorrect('b', 'a'), false);
assert.strictEqual(scoring.isCorrect('before', 'b'), true);

assert.strictEqual(
  scoring.answerFromDates({ date: '1969-07-20' }, { date: '1903-12-17' }),
  'b'
);
assert.strictEqual(
  scoring.answerFromDates({ date: '1903-12-17' }, { date: '1969-07-20' }),
  'a'
);
assert.strictEqual(
  scoring.answerFromDates({ year: 1989 }, { year: 1912 }),
  'b'
);

assert.strictEqual(
  scoring.formatDisplayDate({ date: '1455-01-01', datePrecision: 'year' }),
  '1455'
);
assert.strictEqual(
  scoring.formatDisplayDate({ date: '1989-11-09', datePrecision: 'day' }),
  'November 9, 1989'
);
assert.strictEqual(
  scoring.formatDisplayDate({ date: '1880-01-01', datePrecision: 'circa' }),
  'c. 1880'
);

var perfect = scoring.scoreFromResults([
  { correct: true }, { correct: true }, { correct: true },
  { correct: true }, { correct: true },
]);
assert.strictEqual(perfect.score, 700);
assert.strictEqual(perfect.correct, 5);
assert.strictEqual(perfect.maxScore, 700);
assert.strictEqual(perfect.wrong, 0);

var mixed = scoring.scoreFromResults([
  { correct: true }, { correct: false }, { correct: true },
  { correct: true }, { correct: false },
]);
// R1 100 + R3 140 + R4 160
assert.strictEqual(mixed.score, 400);
assert.strictEqual(mixed.wrong, 2);

var lateOnly = scoring.scoreFromResults([
  { correct: false }, { correct: false }, { correct: false },
  { correct: false }, { correct: true },
]);
assert.strictEqual(lateOnly.score, 180);

var line = scoring.revealLine({
  a: { date: '1969-07-20', datePrecision: 'day' },
  b: { date: '1903-12-17', datePrecision: 'day' },
});
assert.ok(line.indexOf('1903') >= 0);
assert.ok(line.indexOf('1969') >= 0);
assert.ok(line.indexOf('B (') === 0);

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
