const test = require('node:test');
const assert = require('node:assert');
const { buildArchivePayload } = require('../lib/archivePayload');

test('archive rows use the Archive tab header', () => {
  const out = buildArchivePayload([{ date: '2026-12-02', category_a: 'animal', category_b: 'brand' }]);
  assert.deepStrictEqual(out.archiveRows, [['date', 'category_a', 'category_b'], ['2026-12-02', 'animal', 'brand']]);
});

test('entries without a date are dropped', () => {
  const out = buildArchivePayload([{ category_a: 'animal' }, null]);
  assert.strictEqual(out.archiveRows.length, 1);
});
