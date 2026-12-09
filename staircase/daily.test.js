const test = require('node:test');
const assert = require('node:assert/strict');
const daily = require('./daily.js');

test('pickDaily chooses a category with enough lengths and prefers excluding Entendre pairs', () => {
  const curated = {
    animal: new Set(['cat', 'wolf', 'tiger', 'leopard']),
    color: new Set(['red', 'blue', 'green', 'yellow', 'scarlet']),
    food: new Set(['pie', 'soup', 'bread', 'butter', 'pancake']),
  };
  const a = daily.pickDaily(curated, '2026-12-08', { a: 'animal', b: 'color' });
  assert.equal(a.category, 'food');
  assert.ok(a.lengths.length >= 3);
  assert.equal(a.scoreB, 'staircase');
});

test('hashDate is stable', () => {
  assert.equal(daily.hashDate('2026-12-08'), daily.hashDate('2026-12-08'));
  assert.notEqual(daily.hashDate('2026-12-08'), daily.hashDate('2026-12-09'));
});

test('lengthsFor omits missing lengths (Color-style gap)', () => {
  // Color-like list: 3,4,7,10 only — must not invent empty 5/6/8/9 rungs.
  const words = ['red', 'blue', 'scarlet', 'chartreuse'];
  assert.deepEqual(daily.lengthsFor(words), [3, 4, 7, 10]);
});

test('lengthsFor skips gaps entirely and ignores non-playable tokens', () => {
  const words = new Set(['cat', 'wolf', 'leopard', '123', 'a-b', '', '  ', 'ok']);
  // 3 (cat/ok), 4 (wolf), 7 (leopard) — no 5 or 6 placeholders.
  assert.deepEqual(daily.lengthsFor(words), [3, 4, 7]);
});

test('pickDaily lengths match lengthsFor for the chosen category', () => {
  // furniture: 3 bed, 4 sofa, 5 chair, 7 cabinet, 8 bookcase/armoire, 9 sideboard, 10 nightstand — no 6.
  const curated = {
    color: new Set(['red', 'blue', 'green', 'yellow', 'scarlet', 'aquamarine']),
    furniture: new Set(['bed', 'sofa', 'chair', 'cabinet', 'bookcase', 'armoire', 'sideboard', 'nightstand']),
  };
  const pick = daily.pickDaily(curated, '2026-12-08', { a: 'color', b: 'x' });
  assert.equal(pick.category, 'furniture');
  assert.deepEqual(pick.lengths, [3, 4, 5, 7, 8, 9, 10]);
  assert.ok(!pick.lengths.includes(6), 'must omit empty 6-letter rung');
});

test('forCategory uses the admin-picked category when playable', () => {
  const curated = {
    color: new Set(['red', 'blue', 'green', 'yellow', 'scarlet']),
    food: new Set(['pie', 'soup', 'bread', 'butter', 'pancake']),
  };
  const picked = daily.forCategory(curated, '2026-12-09', 'food');
  assert.equal(picked.category, 'food');
  assert.deepEqual(picked.lengths, daily.lengthsFor(curated.food));
  assert.equal(daily.forCategory(curated, '2026-12-09', 'missing'), null);
});

test('parseSchedule reads staircase archive rows', () => {
  const map = daily.parseSchedule([['date', 'category'], ['2026-12-09', 'Color'], ['2026-12-10', 'food']]);
  assert.equal(map['2026-12-09'], 'color');
  assert.equal(map['2026-12-10'], 'food');
});
