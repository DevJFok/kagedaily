const test = require('node:test');
const assert = require('node:assert/strict');
const scoring = require('./scoring.js');

test('guessScore maps 1..6 images to 600..100', () => {
  assert.equal(scoring.guessScore(1), 600);
  assert.equal(scoring.guessScore(2), 500);
  assert.equal(scoring.guessScore(3), 400);
  assert.equal(scoring.guessScore(4), 300);
  assert.equal(scoring.guessScore(5), 200);
  assert.equal(scoring.guessScore(6), 100);
});

test('guessScore clamps out-of-range values', () => {
  assert.equal(scoring.guessScore(0), 600);
  assert.equal(scoring.guessScore(9), 100);
});

test('totalScore adds +10 per correct medium', () => {
  assert.equal(scoring.totalScore(2, 0), 500);
  assert.equal(scoring.totalScore(2, 2), 520);
  assert.equal(scoring.totalScore(3, 3), 430);
  assert.equal(scoring.mediumBonus(0), 0);
  assert.equal(scoring.mediumBonus(4), 40);
});

test('share text includes mode, marks, score, and media hits', () => {
  const text = scoring.buildShareText({
    mode: 'daily',
    date: '2026-12-09',
    score: 430,
    imagesShown: 3,
    mediumCorrect: 2,
    mediumAsked: 3,
    url: 'https://staging.kagedaily.com/portrait/',
  });
  assert.match(text, /Portrait Daily 2026-12-09/);
  assert.match(text, /▣▣▣□□□/);
  assert.match(text, /430 · media 2\/3/);
  assert.match(text, /staging\.kagedaily\.com\/portrait\//);
});
