const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseCategoriesField,
  normalizeCategories,
  categoriesEqual,
  fieldCategories,
} = require('../lib/categories');

test('parseCategoriesField accepts arrays and legacy comma strings', () => {
  assert.deepEqual(parseCategoriesField('color, food,fruit'), ['color', 'food', 'fruit']);
  assert.deepEqual(parseCategoriesField(['Color', 'food', ' food ']), ['color', 'food', 'food']);
  assert.deepEqual(parseCategoriesField(null), []);
  assert.deepEqual(parseCategoriesField(''), []);
});

test('normalizeCategories sorts and de-duplicates', () => {
  assert.deepEqual(normalizeCategories('fruit,color,fruit'), ['color', 'fruit']);
  assert.deepEqual(normalizeCategories(['fruit', 'color', 'fruit']), ['color', 'fruit']);
});

test('categoriesEqual compares membership only', () => {
  assert.equal(categoriesEqual('b,a', ['a', 'b']), true);
  assert.equal(categoriesEqual('a', 'b'), false);
});

test('fieldCategories reads Firestore stringValue and arrayValue', () => {
  assert.deepEqual(
    fieldCategories({ categories: { stringValue: 'color,food' } }),
    ['color', 'food']
  );
  assert.deepEqual(
    fieldCategories({
      categories: {
        arrayValue: {
          values: [{ stringValue: 'food' }, { stringValue: 'color' }],
        },
      },
    }),
    ['color', 'food']
  );
  assert.deepEqual(fieldCategories({}), []);
});
