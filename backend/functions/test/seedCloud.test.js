const test = require('node:test');
const assert = require('node:assert/strict');
const { rowsOf, buildWords, buildCategories, buildArchive, encode } = require('../scripts/seed-cloud');

test('rowsOf reads the header and skips empty rows', () => {
  const rows = rowsOf([['word', 'status'], ['acura', 'approved'], ['', ''], ['adidases', 'rejected']]);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].status, 'rejected');
});

test('only approved words are seeded, with sorted categories and plural/singular', () => {
  const rows = rowsOf([
    ['category', 'word', 'type', 'status', 'Plural form', 'Singular form'],
    ['brand,car,acura', 'Acura', 'brand', 'approved', 'acuras'],
    ['brand,sportswear', 'adidases', 'brand', 'rejected', '', 'adidas'],
    ['animal', 'ab3', 'dictionary', 'approved', '', ''],
  ]);
  const words = buildWords(rows);
  assert.deepEqual(words, [{ word: 'acura', categories: 'brand,car,acura'.split(',').sort().join(','), type: 'brand', plural: 'acuras', singular: null }]);
});

test('category path is padded to three levels', () => {
  const cats = buildCategories(rowsOf([['level1', 'level2', 'level3', 'word_count', 'status'], ['Food', 'Fruit', '', '12', 'live']]));
  assert.deepEqual(cats[0].path, ['food', 'fruit', '']);
  assert.equal(cats[0].name, 'fruit');
  assert.equal(cats[0].level, 2);
});

test('archive keeps rows with a readable date and both categories', () => {
  const { good, skipped } = buildArchive(rowsOf([
    ['date', 'category_a', 'category_b'],
    ['11/18/2026', '', ''],
    ['11/192026', 'name', 'color'],
    ['12/3/2026', 'time of year', 'name'],
  ]));
  assert.deepEqual(good, [{ date: '2026-12-03', category_a: 'time of year', category_b: 'name' }]);
  assert.equal(skipped, 2);
});

test('encodes Firestore field types', () => {
  assert.deepEqual(encode('x'), { stringValue: 'x' });
  assert.deepEqual(encode(null), { nullValue: null });
  assert.deepEqual(encode(3), { integerValue: '3' });
  assert.deepEqual(encode(new Date('2026-12-03T00:00:00Z')), { timestampValue: '2026-12-03T00:00:00.000Z' });
  assert.deepEqual(encode(['a']), { arrayValue: { values: [{ stringValue: 'a' }] } });
});
