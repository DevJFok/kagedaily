const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../lib/stockService');
const data = require('../lib/stockData');
const { gamesFor } = require('../lib/leaderboardService');
const { submitScore } = require('../lib/scoreService');

test('the stock game runs in our two projects and its score cannot be sent by a browser', async () => {
  assert.ok(gamesFor({ GCLOUD_PROJECT: 'swift-implement-516522-s8' }).includes('stock'));
  assert.ok(gamesFor({ GCLOUD_PROJECT: 'kagedaily' }).includes('stock'));
  assert.ok(!gamesFor({ GCLOUD_PROJECT: 'someone-else' }).includes('stock'));
  const r = await submitScore({ commitIfNew: async () => 'added' }, { game_id: 'stock' }, new Date());
  assert.equal(r.status, 400);
});

test('a day has five rounds on trading days, ending before the puzzle date, with longer windows', () => {
  const day = s.buildDay('2026-12-24');
  assert.deepEqual(s.buildDay('2026-12-24'), day);
  assert.equal(day.rounds.length, 5);
  day.rounds.forEach((r, i) => {
    const [lo, hi] = s.ROUNDS[i].days;
    assert.ok(r.closes.length - 1 >= lo && r.closes.length - 1 <= hi);
    assert.equal(r.closes.length, r.dates.length);
    assert.equal(r.dates[r.dates.length - 1], '2026-12-23');
    assert.ok(r.dates.every(data.isTradingDay));
    assert.ok(r.closes.every((c) => c > 0));
  });
});

test('no company repeats within twelve days', () => {
  for (let tier = 0; tier < 5; tier++) {
    const seen = new Set();
    for (let i = 0; i < 12; i++) seen.add(s.pickFor(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10), tier).ticker);
    assert.equal(seen.size, 12);
  }
});

test('closer guesses score more and later rounds are worth more', () => {
  assert.equal(s.scoreGuess(0, 100, 100), 100);
  assert.equal(s.scoreGuess(4, 100.4, 100), 300);
  assert.equal(s.scoreGuess(0, 110, 100), 0);
  assert.ok(s.scoreGuess(1, 103, 100) > s.scoreGuess(1, 108, 100));
  assert.equal(s.ROUNDS.reduce((a, r) => a + r.max, 0), 1000);
});

test('nothing about an answer reaches the browser before its guess is locked', () => {
  const day = s.buildDay('2026-12-24');
  let run = s.freshRun();
  let v = s.view(day, run);
  assert.equal(v.rounds[0].closes, undefined);
  assert.equal(v.rounds[0].actual, undefined);
  assert.equal(v.rounds[1].ticker, undefined);
  assert.equal(s.judge(run, 1, 50, 100).status, 409);
  assert.equal(s.judge(run, 0, NaN, 100).status, 400);
  run = s.judge(run, 0, 123.456, day.rounds[0].closes[0]).run;
  v = s.view(day, run);
  assert.equal(v.rounds[0].guess, 123.46);
  assert.ok(v.rounds[0].closes.length > 1);
  assert.equal(v.rounds[1].closes, undefined);
  assert.equal(v.day_over, false);
  for (let i = 1; i < 5; i++) run = s.judge(run, i, day.rounds[i].closes.at(-1), day.rounds[i].closes[0]).run;
  v = s.view(day, run);
  assert.equal(v.day_over, true);
  assert.equal(v.day_score, s.totalScore(day, run));
  assert.ok(v.day_score >= 900);
});

test('every shared company points at real MadeHere products', () => {
  const { companies, makes } = require('../lib/companies');
  companies.forEach((c) => assert.equal(makes(c.ticker).length, c.products.length, c.ticker));
});
