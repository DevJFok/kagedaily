const test = require('node:test');
const assert = require('node:assert/strict');
const { planArchive, rowsOf, isoDate } = require('../lib/archiveSync');

const valid = new Set(['animal', 'color', 'food', 'pizza topping']);

test('archive rows with known categories are written, one per date', () => {
  const rows = rowsOf([
    ['date', 'category_a', 'category_b'],
    ['12/4/2026', 'Animal', 'color'],
    ['2026-12-05', 'food', 'pizza  topping'],
    ['12/5/2026', 'animal', 'food'],
  ]);
  const plan = planArchive(rows, valid);
  assert.deepEqual(plan.good, [
    { date: '2026-12-04', category_a: 'animal', category_b: 'color' },
    { date: '2026-12-05', category_a: 'animal', category_b: 'food' },
  ]);
  assert.deepEqual(plan.remove, []);
});

test('unknown categories are reported and their dates removed', () => {
  const rows = rowsOf([
    ['date', 'category_a', 'category_b'],
    ['12/6/2026', 'animal', 'country name'],
    ['12/7/2026', '', ''],
    ['11/192026', 'animal', 'color'],
  ]);
  const plan = planArchive(rows, valid);
  assert.deepEqual(plan.good, []);
  assert.deepEqual(plan.invalid, ['2026-12-06: animal + country name']);
  assert.deepEqual(plan.remove.sort(), ['2026-12-06', '2026-12-07']);
});

test('isoDate reads m/d/yyyy and yyyy-mm-dd only', () => {
  assert.equal(isoDate('1/2/2027'), '2027-01-02');
  assert.equal(isoDate('2027-01-02'), '2027-01-02');
  assert.equal(isoDate('11/192026'), '');
});
