const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const {
  loadWordnet,
  assignCategories,
  assignCategoriesBroad,
} = require('../lib/wordnetCategoryAssign');

function wordnetDir() {
  const candidates = [
    path.resolve(__dirname, '../../../node_modules/wordnet-db/dict'),
    path.resolve(__dirname, '../node_modules/wordnet-db/dict'),
    '/tmp/wn-probe/node_modules/wordnet-db/dict',
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'index.noun'))) return c;
  }
  return null;
}

const dir = wordnetDir();
const describeWn = dir ? test : test.skip;

describeWn('wordnetCategoryAssign maps clear lemmas into live cats', () => {
  const wn = loadWordnet(dir);
  const live = new Set([
    'animal', 'bird', 'plants', 'tree', 'food', 'fruit', 'clothing', 'metal',
    'city', 'weather', 'occupation', 'shape', 'fish', 'furniture', 'weapon',
    'tool', 'sport', 'dance', 'color', 'time of year', 'body part', 'drink',
  ]);

  const cases = [
    ['sparrow', ['animal', 'bird']],
    ['shirt', ['clothing']],
    ['gold', ['metal']],
    ['paris', ['city']],
    ['rain', ['weather']],
    ['doctor', ['occupation']],
    ['triangle', ['shape']],
    ['salmon', ['animal', 'fish', 'food']],
    ['sofa', ['furniture']],
    ['rifle', ['weapon']],
    ['soccer', ['sport']],
    ['january', ['time of year']],
    ['crimson', ['color']],
  ];

  for (const [word, expect] of cases) {
    const got = assignCategories(wn, word, { liveCategories: live });
    assert.ok(got, `expected assignment for ${word}`);
    for (const c of expect) {
      assert.ok(got.categories.includes(c), `${word} should include ${c}, got ${got.categories}`);
    }
  }

  const bio = assignCategories(wn, 'bunyan', { liveCategories: live });
  assert.equal(bio, null, 'biographical proper nouns should not become occupations');
});

describeWn('assignCategoriesBroad maps communication/person leftovers', () => {
  const wn = loadWordnet(dir);
  const live = new Set([
    'talking', 'occupation', 'tool', 'entertainment', 'animal', 'plants', 'city',
  ]);
  const speechy = assignCategoriesBroad(wn, 'allegation', { liveCategories: live });
  assert.ok(speechy, 'broad should assign allegation');
  assert.ok(speechy.categories.includes('talking') || speechy.categories.includes('occupation')
    || speechy.categories.includes('entertainment') || speechy.categories.includes('tool'));
});
