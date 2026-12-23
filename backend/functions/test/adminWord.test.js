const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareManualWord, prepareWordEdit } = require('../lib/adminWord');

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

test('edit adds and removes categories without inventing a new primary word', () => {
  const out = prepareWordEdit(
    { word: 'orange', addCategories: 'fruit', removeCategories: ['color'] },
    { tree, existingWords: { orange: { categories: ['color', 'food'], type: 'dictionary' } } }
  );
  assert.equal(out.ok, true);
  assert.deepEqual(out.value.categories, ['food', 'fruit']);
  assert.equal(out.value.writes[0].created, false);
});

test('edit sets plural form and plans a sibling create', () => {
  const out = prepareWordEdit(
    { word: 'berry', plural: 'berries' },
    { tree, existingWords: { berry: { categories: ['food', 'fruit'], type: 'dictionary' } } }
  );
  assert.equal(out.ok, true);
  assert.equal(out.value.plural, 'berries');
  assert.equal(out.value.writes.find((w) => w.word === 'berry').plural, 'berries');
  assert.equal(out.value.writes.find((w) => w.word === 'berries').created, true);
});

test('edit requires an existing word and known add categories', () => {
  assert.match(
    prepareWordEdit({ word: 'ghost', addCategories: 'fruit' }, { tree, existingWords: {} }).error,
    /not in database/
  );
  assert.match(
    prepareWordEdit(
      { word: 'pear', addCategories: 'frutt' },
      { tree, existingWords: { pear: { categories: ['food'], type: 'dictionary' } } }
    ).error,
    /unknown category/
  );
});
