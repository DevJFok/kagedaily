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
