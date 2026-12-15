const test = require('node:test');
const assert = require('node:assert/strict');
const daily = require('./daily.js');
const puzzles = require('./puzzles.js');

test('gameDate uses America/New_York calendar day', () => {
  const evening = new Date('2026-12-09T04:30:00Z');
  assert.equal(daily.gameDate(evening), '2026-12-08');
  const morning = new Date('2026-12-09T05:30:00Z');
  assert.equal(daily.gameDate(morning), '2026-12-09');
});

test('hashDate is stable and date-sensitive', () => {
  assert.equal(daily.hashDate('2026-12-09'), daily.hashDate('2026-12-09'));
  assert.notEqual(daily.hashDate('2026-12-09'), daily.hashDate('2026-12-10'));
});

test('resolveDaily uses schedule pack ids when present', () => {
  puzzles.setStore(puzzles.FALLBACK);
  const resolved = daily.resolveDaily(puzzles, '2026-12-09');
  assert.equal(resolved.pack.id, 'presidents-v1');
  assert.equal(resolved.scheduled, 'presidents-v1');
  assert.equal(resolved.missing, false);
  assert.equal(resolved.pack.subjects.length, 3);
});

test('resolveDaily marks missing scheduled pack ids', () => {
  puzzles.setStore({
    packs: puzzles.FALLBACK.packs,
    schedule: { '2026-12-09': 'does-not-exist' },
  });
  const resolved = daily.resolveDaily(puzzles, '2026-12-09');
  assert.equal(resolved.pack, null);
  assert.equal(resolved.missing, true);
});

test('parseSchedule reads gallery archive rows', () => {
  const schedule = daily.parseSchedule([
    ['date', 'pack_id'],
    ['2026-12-15', 'presidents-v1'],
    ['bad', 'x'],
  ]);
  assert.equal(schedule['2026-12-15'], 'presidents-v1');
  assert.equal(Object.keys(schedule).length, 1);
});

test('resolveDaily prefers remote admin schedule over puzzles.json', () => {
  puzzles.setStore({
    packs: puzzles.FALLBACK.packs,
    schedule: { '2026-12-15': 'does-not-exist' },
  });
  const resolved = daily.resolveDaily(puzzles, '2026-12-15', { '2026-12-15': 'presidents-v1' });
  assert.equal(resolved.pack.id, 'presidents-v1');
  assert.equal(resolved.scheduled, 'presidents-v1');
  assert.equal(resolved.missing, false);
});

test('pickByHash is deterministic for a date', () => {
  const packs = puzzles.FALLBACK.packs;
  const a = daily.pickByHash(packs, '2026-12-09');
  const b = daily.pickByHash(packs, '2026-12-09');
  assert.equal(a.id, b.id);
});

test('matchGuess and matchTheme work on President pack', () => {
  puzzles.setStore(puzzles.FALLBACK);
  const pack = puzzles.getPackById('presidents-v1');
  assert.equal(puzzles.matchTheme(pack, 'President'), true);
  assert.equal(puzzles.matchTheme(pack, 'POTUS'), true);
  assert.equal(puzzles.matchTheme(pack, 'spies'), false);
  assert.equal(puzzles.matchGuess(pack.subjects[0], 'Trump'), true);
  assert.equal(puzzles.matchGuess(pack.subjects[1], 'Obama'), true);
  assert.equal(puzzles.matchGuess(pack.subjects[2], 'Teddy Roosevelt'), true);
  assert.equal(puzzles.matchGuess(pack.subjects[2], 'Lincoln'), false);
});

test('pack normalizes to 3 subjects × 6 images without mediums', () => {
  puzzles.setStore(puzzles.FALLBACK);
  const pack = puzzles.getPackById('presidents-v1');
  assert.equal(pack.theme.name, 'President');
  assert.equal(pack.subjects.length, 3);
  pack.subjects.forEach((s) => {
    assert.equal(s.images.length, 6);
    assert.equal(typeof s.images[0].src, 'string');
    assert.equal(s.images[0].medium, undefined);
  });
});
