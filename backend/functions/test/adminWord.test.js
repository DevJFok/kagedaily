const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareManualWord } = require('../lib/adminWord');

const tree = [
  ['food', '', ''],
  ['food', 'fruit', ''],
  ['color', '', ''],
];

test('manual add expands ancestors and plans a create write', () => {
  const out = prepareManualWord(
    { word: 'Kiwi', categories: 'fruit', plural: 'Kiwis' },
    { tree, existingWords: {} }
  );
  assert.equal(out.ok, true);
  assert.deepEqual(out.value.categories, ['food', 'fruit']);
  assert.equal(out.value.created, true);
  assert.equal(out.value.merged, false);
  assert.deepEqual(out.value.writes.map((w) => w.word).sort(), ['kiwi', 'kiwis']);
  assert.equal(out.value.writes.find((w) => w.word === 'kiwi').plural, 'kiwis');
});

test('manual add merges categories into an existing word', () => {
  const out = prepareManualWord(
    { word: 'orange', categories: ['fruit'] },
    { tree, existingWords: { orange: { categories: ['color'], type: 'dictionary' } } }
  );
  assert.equal(out.ok, true);
  assert.deepEqual(out.value.writes[0].categories, ['color', 'food', 'fruit']);
  assert.equal(out.value.merged, true);
  assert.equal(out.value.created, false);
});

test('manual add rejects bad words and unknown categories', () => {
  assert.equal(prepareManualWord({ word: 'orange!', categories: 'fruit' }, { tree }).ok, false);
  assert.match(
    prepareManualWord({ word: 'pear', categories: 'frutt' }, { tree }).error,
    /unknown category/
  );
  assert.equal(prepareManualWord({ word: 'pear', categories: '' }, { tree }).ok, false);
});
