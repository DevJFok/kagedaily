const test = require('node:test');
const assert = require('node:assert/strict');
const { proposeRemovals } = require('../lib/wordContentRemove');

test('a tag is taken off, the other tags stay, and untagged words are left alone', () => {
  const payload = { wordRows: [['category', 'word'], [['fruit', 'food'], 'almond'], [['food'], 'pea']] };
  const out = proposeRemovals([{ word: 'almond', categories: ['fruit'] }, { word: 'pea', categories: ['fruit'] }, { word: 'zzz', categories: ['fruit'] }], payload);
  assert.deepEqual(out.map((o) => [o.word, o.categories]), [['almond', ['food']]]);
});
