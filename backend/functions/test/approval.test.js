const test = require('node:test');
const assert = require('node:assert/strict');
const { processReviewRows, typeOf, mergeCategories, expandCategories, buildAncestors } = require('../lib/approval');

const tree = [
  ['starts with letter', '', ''],
  ['', 'starts with a', ''],
  ['word length', '', ''],
  ['', '5 letters', ''],
  ['', 'brand', ''],
  ['', 'food', ''],
  ['', 'fruit', ''],
];

const state = () => ({ tree, words: {}, banned: {} });

test('approve adds the word with its ancestors and a type', () => {
  const s = state();
  const out = processReviewRows([['acura', '', 'approve', 'brand', '', '']], s);
  assert.equal(out.add.length, 1);
  assert.equal(out.add[0].word, 'acura');
  assert.equal(out.add[0].type, 'brand');
  assert.ok(out.add[0].categories.includes('brand'));
});

test('a typo in the category keeps the row in review', () => {
  const out = processReviewRows([['apple', '', 'approve', 'frutt', '', '']], state());
  assert.equal(out.add.length, 0);
  assert.equal(out.keep.length, 1);
});

test('rejecting a word already in the list does not ban it', () => {
  const s = { ...state(), words: { apple: { categories: 'fruit', type: 'dictionary' } } };
  const out = processReviewRows([['apple', '', 'reject', '', '', '']], s);
  assert.deepEqual(out.ban, []);
});

test('reject goes to the ban list once', () => {
  const s = state();
  const out = processReviewRows([['spam', '', 'reject', '', '', ''], ['spam', '', 'reject', '', '', '']], s);
  assert.deepEqual(out.ban, ['spam']);
});

test('approve with no category stays in review', () => {
  const out = processReviewRows([['pear', '', 'approve', '', '', '']], state());
  assert.equal(out.keep.length, 1);
  assert.equal(out.add.length, 0);
});

test('plural and singular forms are added as their own rows', () => {
  const out = processReviewRows([['apples', '', 'approve', 'fruit', 'apples', 'apple']], state());
  const words = out.add.map((a) => a.word);
  assert.deepEqual(words, ['apples', 'apple']);
});

test('an existing word has its categories merged, not duplicated', () => {
  const s = state();
  s.words = { acura: { categories: 'car', type: 'brand' } };
  const out = processReviewRows([['acura', '', 'approve', 'food', '', '']], s);
  assert.equal(out.add.length, 0);
  assert.ok(s.words.acura.categories.includes('food'));
  assert.ok(s.words.acura.categories.includes('car'));
});

test('typeOf follows the Sheets order', () => {
  assert.equal(typeOf(['brand', 'name']), 'brand');
  assert.equal(typeOf(['name']), 'name');
  assert.equal(typeOf(['slang']), 'slang');
  assert.equal(typeOf(['food']), 'dictionary');
});

test('mergeCategories sorts and removes duplicates', () => {
  assert.deepEqual(mergeCategories('b,a', ['a', 'c']), ['a', 'b', 'c']);
});

test('expandCategories adds ancestors from the tree', () => {
  const anc = buildAncestors([['food', 'fruit', '']]);
  assert.deepEqual(expandCategories(['fruit'], anc), ['food', 'fruit']);
});

test('a Word Chain approval adds the word although word-chain:x is not a category', () => {
  const { processReviewRows: run } = require('../lib/approval');
  const out = run([['mother', '', 'approve', 'word-chain:m', '', '']], { tree: [['food', '', '']], words: {}, banned: {} });
  assert.equal(out.keep.length, 0);
  assert.deepEqual(out.add, [{ word: 'mother', categories: [], type: 'dictionary' }]);
  const kept = run([['rose', '', 'approve', 'word-chain:r, fodo', '', '']], { tree: [['food', '', '']], words: {}, banned: {} });
  assert.equal(kept.keep.length, 1);
});
