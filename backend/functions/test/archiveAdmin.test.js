const test = require('node:test');
const assert = require('node:assert/strict');
const { categoryWords, sharedCount, validateArchiveChange, isHiddenTag } = require('../lib/archiveAdmin');

const words = [
  { word: 'orange', categories: 'color,food,fruit,6 letters,starts with o' },
  { word: 'lime', categories: 'color,food,fruit' },
  { word: 'red', categories: 'color' },
  { word: 'bread', categories: 'food' },
];

test('playable categories come from approved words and skip hidden tags', () => {
  const map = categoryWords(words);
  assert.deepEqual([...map.keys()].sort(), ['color', 'food', 'fruit']);
  assert.equal(sharedCount(map, 'color', 'food'), 2);
  assert.equal(sharedCount(map, 'color', 'nothing'), 0);
  assert.equal(isHiddenTag('starts with o'), true);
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
