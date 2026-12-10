const test = require('node:test');
const assert = require('node:assert/strict');
const scoring = require('./scoring.js');

test('totalScore rewards fewer guesses; perfect 4 → 1800', () => {
  assert.equal(scoring.totalScore(4), 1800);
  assert.equal(scoring.totalScore(5), 1700);
  assert.equal(scoring.totalScore(6), 1600);
  assert.equal(scoring.totalScore(21), 100);
  assert.equal(scoring.totalScore(100), 100);
});

test('potentialScore counts the upcoming guess', () => {
  assert.equal(scoring.potentialScore(3), 1800);
  assert.equal(scoring.potentialScore(4), 1700);
});

test('share marks show three rounds of six', () => {
  assert.equal(scoring.shareMarks([2, 0, 0]), '▣▣□□□□ □□□□□□ □□□□□□');
  assert.equal(scoring.shareMarks([6, 6, 3]), '▣▣▣▣▣▣ ▣▣▣▣▣▣ ▣▣▣□□□');
});

test('share text includes guesses and theme, not types', () => {
  const text = scoring.buildShareText({
    mode: 'daily',
    date: '2026-12-10',
    score: 1600,
    totalGuesses: 6,
    themeSolved: true,
    revealedPerSet: [3, 2, 6],
    url: 'https://staging.kagedaily.com/portrait/',
  });
  assert.match(text, /Portrait Daily 2026-12-10/);
  assert.match(text, /▣▣▣□□□ ▣▣□□□□ ▣▣▣▣▣▣/);
  assert.match(text, /6 guesses · theme ✓ · 1600/);
  assert.doesNotMatch(text, /types /);
  assert.match(text, /staging\.kagedaily\.com\/portrait\//);
});
