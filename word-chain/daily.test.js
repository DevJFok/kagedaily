const test = require('node:test');
const assert = require('node:assert/strict');
const daily = require('./daily.js');

test('gameDate uses America/New_York YYYY-MM-DD', () => {
  // December is EST (UTC−5): 04:00Z is still Dec 10 in New York; 12:00Z is Dec 11.
  assert.equal(daily.gameDate(new Date('2026-12-11T04:00:00Z')), '2026-12-10');
  assert.equal(daily.gameDate(new Date('2026-12-11T12:00:00Z')), '2026-12-11');
});

test('letterForDate is deterministic a–z', () => {
  const a = daily.letterForDate('2026-12-11');
  const b = daily.letterForDate('2026-12-11');
  assert.equal(a, b);
  assert.match(a, /^[a-z]$/);
  assert.notEqual(daily.letterForDate('2026-12-11'), daily.letterForDate('2026-12-12'));
});

test('resolveDaily returns date + letter', () => {
  const d = daily.resolveDaily('2026-03-01');
  assert.equal(d.date, '2026-03-01');
  assert.match(d.letter, /^[a-z]$/);
});
