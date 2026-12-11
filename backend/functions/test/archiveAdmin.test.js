const test = require('node:test');
const assert = require('node:assert/strict');
const {
  categoryWords, sharedCount, sharedWords, wordsInCategory, partitionPair,
  validateArchiveChange, isHiddenTag,
  staircaseCategories, validateStaircaseArchiveChange, lengthsForWords,
} = require('../lib/archiveAdmin');

const words = [
  { word: 'orange', categories: 'color,food,fruit,6 letters,starts with o' },
  { word: 'lime', categories: 'color,food,fruit' },
  { word: 'red', categories: 'color' },
  { word: 'bread', categories: 'food' },
];

const stairWords = [
  { word: 'red', categories: 'color' },
  { word: 'blue', categories: 'color' },
  { word: 'green', categories: 'color' },
  { word: 'yellow', categories: 'color' },
  { word: 'scarlet', categories: 'color' },
  { word: 'cat', categories: 'animal' },
  { word: 'dog', categories: 'animal' },
];

test('playable categories come from approved words; length tags are included, starts-with stay hidden', () => {
  const map = categoryWords(words);
  assert.deepEqual([...map.keys()].sort(), ['6 letters', 'color', 'food', 'fruit']);
  assert.equal(sharedCount(map, 'color', 'food'), 2);
  assert.equal(sharedCount(map, 'color', 'nothing'), 0);
  assert.equal(isHiddenTag('starts with o'), true);
  assert.equal(isHiddenTag('6 letters'), false);
  assert.equal(isHiddenTag('11 or more letters'), false);
  assert.equal(isHiddenTag('pizza topping'), false);
});

test('a schedule change needs a real date and two different playable categories', () => {
  const playable = categoryWords(words);
  assert.deepEqual(validateArchiveChange({ date: '2026-12-10', category_a: 'Color', category_b: ' food ' }, playable),
    { ok: true, value: { date: '2026-12-10', category_a: 'color', category_b: 'food' } });
  assert.equal(validateArchiveChange({ date: '12/10/2026', category_a: 'color', category_b: 'food' }, playable).ok, false);
  assert.equal(validateArchiveChange({ date: '2026-12-10', category_a: 'color', category_b: 'color' }, playable).ok, false);
  assert.equal(validateArchiveChange({ date: '2026-12-10', category_a: 'color', category_b: 'country name' }, playable).error,
    'no words in category: country name');
  assert.deepEqual(validateArchiveChange({ date: '2026-12-10', clear: true }, playable),
    { ok: true, value: { date: '2026-12-10', clear: true } });
});

test('staircase categories need at least three lengths', () => {
  const map = categoryWords(stairWords);
  const cats = staircaseCategories(map);
  assert.deepEqual(cats.map((c) => c.name), ['color']);
  // red(3) blue(4) green(5) yellow(6) scarlet(7)
  assert.equal(cats[0].lengths, 5);
  assert.deepEqual(lengthsForWords(map.get('animal')), [3]);
});

test('staircase schedule change needs one playable category', () => {
  const playable = categoryWords(stairWords);
  assert.deepEqual(validateStaircaseArchiveChange({ date: '2026-12-10', category: ' Color ' }, playable),
    { ok: true, value: { date: '2026-12-10', category: 'color', lengths: 5 } });
  assert.equal(validateStaircaseArchiveChange({ date: '2026-12-10', category: 'animal' }, playable).ok, false);
  assert.equal(validateStaircaseArchiveChange({ date: '2026-12-10', category: '' }, playable).error, 'pick a category');
  assert.deepEqual(validateStaircaseArchiveChange({ date: '2026-12-10', clear: true }, playable),
    { ok: true, value: { date: '2026-12-10', clear: true } });
});

test('wordsInCategory and sharedWords return sorted lists', () => {
  const map = categoryWords(words);
  assert.deepEqual(wordsInCategory(map, 'Fruit'), ['lime', 'orange']);
  assert.deepEqual(sharedWords(map, 'color', 'food'), ['lime', 'orange']);
  assert.deepEqual(wordsInCategory(map, 'nothing'), []);
});

test('partitionPair matches Entendre AB / A-only / B-only', () => {
  const map = categoryWords(words);
  const part = partitionPair(map, 'Color', 'Food');
  assert.deepEqual(part.both, ['lime', 'orange']);
  assert.deepEqual(part.aOnly, ['red']);
  assert.deepEqual(part.bOnly, ['bread']);
  assert.deepEqual(part.counts, { both: 2, aOnly: 1, bOnly: 1 });
  assert.equal(part.counts.both, sharedCount(map, 'color', 'food'));
});
