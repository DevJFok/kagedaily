const test = require('node:test');
const assert = require('node:assert/strict');
const scoring = require('./scoring.js');

test('totalScore rewards fewer guesses; perfect 4 → 1800', () => {
  assert.equal(scoring.totalScore(4, 3), 1800);
  assert.equal(scoring.totalScore(5, 3), 1700);
  assert.equal(scoring.totalScore(6, 3), 1600);
  assert.equal(scoring.totalScore(21, 3), 100);
  assert.equal(scoring.totalScore(100, 3), 100);
});

test('totalScore defaults to all persons solved for backward compat', () => {
  assert.equal(scoring.totalScore(4), 1800);
});

test('missing persons reduce the ceiling', () => {
  assert.equal(scoring.totalScore(4, 2), 1300); // −500
  assert.equal(scoring.totalScore(4, 1), 800);
  assert.equal(scoring.totalScore(4, 0), 300);
  assert.equal(scoring.totalScore(10, 2), 700);
});

test('potentialScore counts the upcoming guess on a full-solve path', () => {
  assert.equal(scoring.potentialScore(3), 1800);
  assert.equal(scoring.potentialScore(4), 1700);
  assert.equal(scoring.potentialScore(0), 1800);
});

test('share marks show three rounds of six', () => {
  assert.equal(scoring.shareMarks([2, 0, 0]), '▣▣□□□□ □□□□□□ □□□□□□');
  assert.equal(scoring.shareMarks([6, 6, 3]), '▣▣▣▣▣▣ ▣▣▣▣▣▣ ▣▣▣□□□');
});

test('person marks encode solved / gave up / open', () => {
  assert.equal(scoring.personMarks([true, false, true], [false, true, false]), '✓✗✓');
  assert.equal(scoring.personMarks([false, false, false], [false, false, false]), '———');
});

test('share text includes people marks, guesses and theme, not types', () => {
  const text = scoring.buildShareText({
    mode: 'daily',
    date: '2026-12-10',
    score: 1100,
    totalGuesses: 12,
    themeSolved: true,
    personSolved: [true, true, false],
    personGivenUp: [false, false, true],
    revealedPerSet: [3, 2, 6],
    url: 'https://staging.kagedaily.com/portrait/',
  });
  assert.match(text, /Portrait Daily 2026-12-10/);
  assert.match(text, /▣▣▣□□□ ▣▣□□□□ ▣▣▣▣▣▣/);
  assert.match(text, /people ✓✓✗/);
  assert.match(text, /12 guesses · theme ✓ · 1100/);
  assert.doesNotMatch(text, /types /);
  assert.match(text, /staging\.kagedaily\.com\/portrait\//);
});

test('give-up penalty constant is six guess-equivalents', () => {
  assert.equal(scoring.GIVE_UP_GUESS_PENALTY, 6);
  assert.equal(scoring.POST_REVEAL_MAX_GUESSES, 3);
  assert.equal(scoring.MISSING_PERSON_PENALTY, 500);
});
