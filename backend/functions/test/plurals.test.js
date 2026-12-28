const test = require('node:test');
const assert = require('node:assert');
const staircase = require('../shared/staircase-scoring');
const wordChain = require('../shared/word-chain-scoring');
const { intake } = require('../lib/intake');

test('regular plurals reach their singular, and look-alikes do not', () => {
  for (const [w, s] of [['cats', 'cat'], ['boxes', 'box'], ['cherries', 'cherry'], ['wolves', 'wolf'], ['tomatoes', 'tomato'], ['horses', 'horse'], ['glasses', 'glass']]) {
    assert.ok(staircase.singulars(w).includes(s), w);
    assert.deepStrictEqual(wordChain.singulars(w), staircase.singulars(w));
  }
  assert.ok(!staircase.singulars('cares').includes('car'));
  assert.ok(!staircase.singulars('fishs').includes('fish'));
  assert.ok(staircase.isValidWord('wolves', new Set(['wolf']), 6));
  assert.ok(!staircase.isValidWord('cares', new Set(['car']), 5));
});

test('refused words are counted, repeats and banned included', async () => {
  const counted = [];
  const store = {
    getCap: async () => 0, addCap: async () => {}, isBanned: async () => true,
    knownWithCategories: async () => false, hasPendingReview: async () => false, writeReviews: async () => {},
    tallyRefused: async (date, rows) => counted.push(...rows),
  };
  await intake(store, { deviceKey: 'k', date: '2026-12-28', now: new Date(), items: [{ word: 'zzz', categories: 'car' }, { word: 'zzz', categories: 'car' }] });
  assert.strictEqual(counted.length, 2);
});
