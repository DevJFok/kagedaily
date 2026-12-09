const test = require('node:test');
const assert = require('node:assert/strict');
const daily = require('./daily.js');
const puzzles = require('./puzzles.js');

test('gameDate uses America/New_York calendar day', () => {
  // 2026-12-09 04:30 UTC is still Dec 8 evening in New York.
  const evening = new Date('2026-12-09T04:30:00Z');
  assert.equal(daily.gameDate(evening), '2026-12-08');
  // 2026-12-09 05:30 UTC is Dec 9 00:30 in New York (EST).
  const morning = new Date('2026-12-09T05:30:00Z');
  assert.equal(daily.gameDate(morning), '2026-12-09');
});

test('hashDate is stable and date-sensitive', () => {
  assert.equal(daily.hashDate('2026-12-09'), daily.hashDate('2026-12-09'));
  assert.notEqual(daily.hashDate('2026-12-09'), daily.hashDate('2026-12-10'));
});

test('resolveDaily uses schedule when present', () => {
  puzzles.setStore({
    subjects: puzzles.FALLBACK.subjects,
    schedule: { '2026-12-09': 'eiffel-tower' },
  });
  const resolved = daily.resolveDaily(puzzles, '2026-12-09');
  assert.equal(resolved.subject.id, 'eiffel-tower');
  assert.equal(resolved.scheduled, 'eiffel-tower');
  assert.equal(resolved.missing, false);
});

test('resolveDaily marks missing scheduled ids', () => {
  puzzles.setStore({
    subjects: puzzles.FALLBACK.subjects,
    schedule: { '2026-12-09': 'does-not-exist' },
  });
  const resolved = daily.resolveDaily(puzzles, '2026-12-09');
  assert.equal(resolved.subject, null);
  assert.equal(resolved.missing, true);
});

test('pickByHash is deterministic for a date', () => {
  const subjects = puzzles.FALLBACK.subjects;
  const a = daily.pickByHash(subjects, '2026-12-09');
  const b = daily.pickByHash(subjects, '2026-12-09');
  assert.equal(a.id, b.id);
});

test('matchGuess accepts name and aliases', () => {
  puzzles.setStore(puzzles.FALLBACK);
  const subject = puzzles.getById('mona-lisa');
  assert.equal(puzzles.matchGuess(subject, 'Mona Lisa'), true);
  assert.equal(puzzles.matchGuess(subject, 'la gioconda'), true);
  assert.equal(puzzles.matchGuess(subject, 'van gogh'), false);
});
