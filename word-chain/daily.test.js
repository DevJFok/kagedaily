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

test('parseSchedule reads word-chain archive rows', () => {
  const schedule = daily.parseSchedule([
    ['date', 'letter'],
    ['2026-12-15', 'Q'],
    ['2026-12-16', 'zz'],
  ]);
  assert.equal(schedule['2026-12-15'], 'q');
  assert.equal(schedule['2026-12-16'], undefined);
});

test('resolveDaily prefers admin letter over hash pick', () => {
  const hashed = daily.letterForDate('2026-12-15');
  const resolved = daily.resolveDaily('2026-12-15', { '2026-12-15': 'z' });
  assert.equal(resolved.letter, 'z');
  assert.equal(resolved.scheduled, 'z');
  assert.notEqual(resolved.letter, hashed);
});

test('every letter a to z can be the automatic pick', () => {
  const seen = new Set();
  for (let i = 0; i < 400; i++) seen.add(daily.letterForDate(new Date(Date.UTC(2028, 0, 1 + i)).toISOString().slice(0, 10)));
  assert.equal(seen.size, 26);
});
