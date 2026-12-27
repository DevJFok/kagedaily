const test = require('node:test');
const assert = require('node:assert/strict');
const {
  categoryWords, sharedCount, sharedWords, wordsInCategory, partitionPair,
  validateArchiveChange, isHiddenTag,
  staircaseCategories, validateStaircaseArchiveChange, lengthsForWords,
  missingLadderLengths, STAIR_LADDER_RUNGS,
  validatePackArchiveChange, validateLetterArchiveChange, validateMadeHereArchiveChange,
} = require('../lib/archiveAdmin');

const words = [
  { word: 'orange', categories: 'color,food,fruit,6 letters,starts with o' },
  { word: 'lime', categories: 'color,food,fruit' },
  { word: 'red', categories: 'color' },
  { word: 'bread', categories: 'food' },
];

// Full 3–12 ladder for "color"; "animal" only has 3-letter words.
const stairWords = [
  { word: 'red', categories: 'color' },
  { word: 'blue', categories: 'color' },
  { word: 'green', categories: 'color' },
  { word: 'yellow', categories: 'color' },
  { word: 'scarlet', categories: 'color' },
  { word: 'turquoise', categories: 'color' },
  { word: 'chartreuse', categories: 'color' },
  { word: 'aquamarine', categories: 'color' },
  { word: 'ultramarine', categories: 'color' },
  { word: 'international', categories: 'color' }, // 13 — ignored for ladder
  { word: 'cat', categories: 'animal' },
  { word: 'dog', categories: 'animal' },
];

// Ensure color covers every rung 3–12 (international is 13).
const colorLens = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const colorByLen = {
  3: 'red', 4: 'blue', 5: 'green', 6: 'yellow', 7: 'scarlet',
  8: 'cerulean', 9: 'turquoise', 10: 'chartreuse', 11: 'ultramarine', 12: 'multicolored',
};
const stairWordsFull = Object.values(colorByLen).map((word) => ({ word, categories: 'color' }))
  .concat([
    { word: 'cat', categories: 'animal' },
    { word: 'dog', categories: 'animal' },
    { word: 'fox', categories: 'animal' },
  ]);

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

test('staircase categories need a valid answer for every rung 3–12', () => {
  const map = categoryWords(stairWordsFull);
  const cats = staircaseCategories(map);
  assert.deepEqual(cats.map((c) => c.name), ['color']);
  assert.equal(cats[0].lengths, STAIR_LADDER_RUNGS);
  assert.deepEqual(cats[0].length_list, colorLens);
  assert.deepEqual(lengthsForWords(map.get('animal')), [3]);
  assert.deepEqual(missingLadderLengths(map.get('animal')), [4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(missingLadderLengths(map.get('color')), []);
});

test('staircase schedule change rejects incomplete ladders', () => {
  const playable = categoryWords(stairWordsFull);
  assert.deepEqual(validateStaircaseArchiveChange({ date: '2026-12-10', category: ' Color ' }, playable),
    { ok: true, value: { date: '2026-12-10', category: 'color', lengths: STAIR_LADDER_RUNGS } });
  assert.equal(validateStaircaseArchiveChange({ date: '2026-12-10', category: 'animal' }, playable).ok, false);
  assert.match(
    validateStaircaseArchiveChange({ date: '2026-12-10', category: 'animal' }, playable).error,
    /missing rung lengths/
  );
  assert.equal(validateStaircaseArchiveChange({ date: '2026-12-10', category: '' }, playable).error, 'pick a category');
  assert.deepEqual(validateStaircaseArchiveChange({ date: '2026-12-10', clear: true }, playable),
    { ok: true, value: { date: '2026-12-10', clear: true } });
});

test('partial length coverage (old 3-rung rule) is not enough to schedule', () => {
  const partial = categoryWords(stairWords); // color missing some lengths vs full set
  const missing = missingLadderLengths(partial.get('color'));
  assert.ok(missing.length > 0);
  assert.equal(staircaseCategories(partial).length, 0);
  assert.equal(validateStaircaseArchiveChange({ date: '2026-12-10', category: 'color' }, partial).ok, false);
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

test('pack archive change accepts pack_id or clear', () => {
  assert.deepEqual(
    validatePackArchiveChange({ date: '2026-12-15', pack_id: 'presidents-v1' }),
    { ok: true, value: { date: '2026-12-15', pack_id: 'presidents-v1' } },
  );
  assert.deepEqual(
    validatePackArchiveChange({ date: '2026-12-15', clear: true }),
    { ok: true, value: { date: '2026-12-15', clear: true } },
  );
  assert.equal(validatePackArchiveChange({ date: 'bad', pack_id: 'x' }).ok, false);
  assert.equal(validatePackArchiveChange({ date: '2026-12-15', pack_id: '' }).ok, false);
  assert.equal(
    validatePackArchiveChange({ date: '2026-12-15', pack_id: 'missing' }, new Set(['presidents-v1'])).error,
    'unknown pack: missing',
  );
});

test('letter archive change accepts a–z or clear', () => {
  assert.deepEqual(
    validateLetterArchiveChange({ date: '2026-12-15', letter: 'Q' }),
    { ok: true, value: { date: '2026-12-15', letter: 'q', theme: '' } },
  );
  assert.deepEqual(
    validateLetterArchiveChange({ date: '2026-12-15', clear: true }),
    { ok: true, value: { date: '2026-12-15', clear: true } },
  );
  assert.equal(validateLetterArchiveChange({ date: '2026-12-15', letter: 'qq' }).ok, false);
  assert.equal(validateLetterArchiveChange({ date: '2026-12-15', letter: '' }).ok, false);
});

test('madehere archive change accepts five distinct product ids or clear', () => {
  const ids = ['iphone', 'lego', 'rolex', 'nutella', 'dyson'];
  assert.deepEqual(
    validateMadeHereArchiveChange({ date: '2026-12-15', product_ids: ids }),
    { ok: true, value: { date: '2026-12-15', product_ids: ids } },
  );
  assert.deepEqual(
    validateMadeHereArchiveChange({ date: '2026-12-15', clear: true }),
    { ok: true, value: { date: '2026-12-15', clear: true } },
  );
  assert.equal(validateMadeHereArchiveChange({ date: '2026-12-15', product_ids: ids.slice(0, 4) }).ok, false);
  assert.equal(validateMadeHereArchiveChange({ date: '2026-12-15', product_ids: ids.concat(['macbook']) }).ok, false);
  assert.equal(validateMadeHereArchiveChange({ date: '2026-12-15', product_ids: ['iphone', 'iphone', 'lego', 'rolex', 'dyson'] }).ok, false);
  assert.equal(validateMadeHereArchiveChange({ date: 'bad', product_ids: ids }).ok, false);
  assert.equal(validateMadeHereArchiveChange({ date: '2026-12-15', product_ids: ids }, new Set(ids)).ok, true);
  assert.equal(validateMadeHereArchiveChange({ date: '2026-12-15', product_ids: ids }, new Set(['iphone'])).ok, false);
});
