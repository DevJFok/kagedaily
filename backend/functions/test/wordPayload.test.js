const test = require('node:test');
const assert = require('node:assert');
const { buildWordPayload } = require('../lib/wordPayload');

test('word rows use the sheet header and mark every stored word approved', () => {
  const out = buildWordPayload(
    [{ word: 'acacia', categories: '6 letters,plants', plural: 'acacias', singular: null }],
    []
  );
  assert.deepStrictEqual(out.wordRows[0], ['category', 'word', 'status', 'plural form', 'singular form']);
  assert.deepStrictEqual(out.wordRows[1], [['6 letters', 'plants'], 'acacia', 'approved', 'acacias', '']);
});

test('array categories pass through normalized', () => {
  const out = buildWordPayload(
    [{ word: 'orange', categories: ['fruit', 'color', 'fruit'], plural: null, singular: null }],
    []
  );
  assert.deepStrictEqual(out.wordRows[1][0], ['color', 'fruit']);
});

test('ban rows follow the word header and skip empty entries', () => {
  const out = buildWordPayload([], [{ word: 'asd' }, { word: '' }, null]);
  assert.deepStrictEqual(out.blockRows, [['word'], ['asd']]);
});

test('entries without a word are dropped', () => {
  const out = buildWordPayload([{ word: '', categories: 'animal' }, { categories: 'animal' }], []);
  assert.strictEqual(out.wordRows.length, 1);
});
