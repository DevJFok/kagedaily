const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildCategoryBrowser, categoryDetail, wordMembershipRows, docsInCategory,
} = require('../lib/adminCategoryBrowser');

test('buildCategoryBrowser nests children and prefers live counts', () => {
  const nodes = buildCategoryBrowser(
    [
      { name: 'Food', level: 1, parent: null, path: ['food', '', ''], word_count: 1 },
      { name: 'fruit', level: 2, parent: 'food', path: ['food', 'fruit', ''], word_count: 0 },
      { name: 'citrus', level: 3, parent: 'fruit', path: ['food', 'fruit', 'citrus'], word_count: 0 },
    ],
    new Map([['food', 10], ['fruit', 4], ['citrus', 2]])
  );
  assert.equal(nodes.length, 3);
  const food = nodes.find((n) => n.name === 'food');
  assert.equal(food.level, 1);
  assert.equal(food.words, 10);
  assert.deepEqual(food.children.map((c) => c.name), ['fruit']);
  const fruit = categoryDetail(nodes, 'Fruit');
  assert.equal(fruit.known, true);
  assert.equal(fruit.parent, 'food');
  assert.deepEqual(fruit.children.map((c) => c.name), ['citrus']);
});

test('wordMembershipRows sorts and normalizes membership', () => {
  const rows = wordMembershipRows([
    { word: 'Banana', categories: 'fruit, food', plural: 'Bananas', type: 'Dictionary' },
    { word: 'apple', categories: ['food', 'fruit'], singular: '', type: 'dictionary' },
  ]);
  assert.deepEqual(rows.map((r) => r.word), ['apple', 'banana']);
  assert.deepEqual(rows[1].categories, ['food', 'fruit']);
  assert.equal(rows[1].plural, 'bananas');
});

test('docsInCategory matches array and legacy comma fields', () => {
  const docs = [
    { word: 'oak', categories: ['plant', 'tree'] },
    { word: 'rose', categories: 'plant,flower' },
    { word: 'car', categories: ['vehicle'] },
  ];
  assert.deepEqual(docsInCategory(docs, 'Plant').map((d) => d.word).sort(), ['oak', 'rose']);
});
