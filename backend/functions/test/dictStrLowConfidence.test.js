const test = require('node:test');
const assert = require('node:assert/strict');
const {
  loadBatch,
  proposeDictStrLowConfidence,
} = require('../lib/dictStrLowConfidence');

test('loadBatch normalizes words and categories', () => {
  const rows = loadBatch({
    words: [
      { word: 'Amontillado', categories: ['Food', 'drink', 'food'], why: 'ambiguous' },
    ],
  });
  assert.equal(rows[0].word, 'amontillado');
  assert.deepEqual(rows[0].categories, ['drink', 'food']);
});

test('proposeDictStrLowConfidence creates, retags, and skips complete', () => {
  const payload = {
    wordRows: [
      ['category', 'word', 'status', 'plural form', 'singular form'],
      [
        ['11 or more letters', 'drink', 'food', 'starts with a', 'starts with letter', 'word length'],
        'amontillado',
        'approved',
        '',
        '',
      ],
      [['animal'], 'backswimmer', 'approved', '', ''],
    ],
    blockRows: [['word'], ['bannedword']],
  };
  const batch = {
    words: [
      { word: 'amontillado', categories: ['food', 'drink'] },
      { word: 'backswimmer', categories: ['animal', 'insect'] },
      { word: 'balloonfish', categories: ['animal', 'fish'] },
      { word: 'bannedword', categories: ['animal'] },
      { word: 'zz', categories: ['animal'] },
    ],
  };
  const proposal = proposeDictStrLowConfidence({ batch, payload });
  assert.equal(proposal.counts.skipped_complete, 1);
  assert.equal(proposal.counts.create, 1);
  assert.equal(proposal.counts.retag, 1);
  assert.equal(proposal.counts.skipped_invalid, 2);

  const byWord = Object.fromEntries(proposal.additions.map((a) => [a.word, a]));
  assert.equal(byWord.balloonfish.action, 'create');
  assert.ok(byWord.balloonfish.categories.includes('animal'));
  assert.ok(byWord.balloonfish.categories.includes('fish'));
  assert.ok(byWord.balloonfish.categories.includes('starts with letter'));
  assert.ok(byWord.balloonfish.categories.includes('11 or more letters'));

  assert.equal(byWord.backswimmer.action, 'retag');
  assert.ok(byWord.backswimmer.categories.includes('insect'));
  assert.ok(byWord.backswimmer.categories.includes('11 or more letters'));
  assert.ok(byWord.backswimmer.categories.includes('starts with b'));
});
