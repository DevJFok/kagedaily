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

test('totalScore adds bonus only when correct', () => {
  assert.equal(scoring.totalScore(2, true), 550);
  assert.equal(scoring.totalScore(2, false), 500);
  assert.equal(scoring.bonusScore(true), 50);
  assert.equal(scoring.bonusScore(false), 0);
});

test('share text includes mode, marks, and score', () => {
  const text = scoring.buildShareText({
    mode: 'daily',
    date: '2026-12-09',
    score: 450,
    imagesShown: 3,
    bonusCorrect: true,
    url: 'https://staging.kagedaily.com/portrait/',
  });
  assert.match(text, /Portrait Daily 2026-12-09/);
  assert.match(text, /▣▣▣□□□/);
  assert.match(text, /450 \+bonus/);
  assert.match(text, /staging\.kagedaily\.com\/portrait\//);
});
