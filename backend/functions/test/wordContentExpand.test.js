const test = require('node:test');
const assert = require('node:assert/strict');
const {
  loadBatch,
  proposeWordContentExpand,
} = require('../lib/wordContentExpand');

test('loadBatch builds top-level things in space category doc', () => {
  const loaded = loadBatch({
    new_categories: ['things in space'],
    category_docs: [{
      name: 'things in space',
      path: ['things in space', '', ''],
      level: 1,
      parent: null,
      word_count: 0,
      status: 'live',
    }],
    words: [
      { word: 'Asteroid', categories: ['Things In Space'], why: 'space' },
      { word: 'Mayor', categories: ['Occupation'], why: 'job' },
    ],
  });
  assert.equal(loaded.categoryDocs[0].name, 'things in space');
  assert.equal(loaded.categoryDocs[0].parent, null);
  assert.deepEqual(loaded.categoryDocs[0].path, ['things in space', '', '']);
  assert.equal(loaded.words[0].word, 'asteroid');
  assert.deepEqual(loaded.words[0].categories, ['things in space']);
  assert.deepEqual(loaded.words[1].categories, ['occupation']);
});

test('proposeWordContentExpand creates, retags, skips complete + invalid', () => {
  const payload = {
    wordRows: [
      ['category', 'word', 'status', 'plural form', 'singular form'],
      [
        ['occupation', '5 letters', 'starts with m', 'starts with letter', 'word length'],
        'mayor',
        'approved',
        '',
        '',
      ],
      [
        ['city', '8 letters', 'starts with a', 'starts with letter', 'word length'],
        'asteroid',
        'approved',
        '',
        '',
      ],
    ],
    blockRows: [['word'], ['bannedword']],
  };
  const batch = {
    category_docs: [{
      name: 'things in space',
      path: ['things in space', '', ''],
      level: 1,
      parent: null,
      word_count: 0,
      status: 'live',
    }],
    words: [
      { word: 'mayor', categories: ['occupation'] },
      { word: 'asteroid', categories: ['things in space'] },
      { word: 'nebula', categories: ['things in space'] },
      { word: 'bannedword', categories: ['things in space'] },
      { word: 'zz', categories: ['things in space'] },
    ],
  };
  const proposal = proposeWordContentExpand({ batch, payload });
  assert.equal(proposal.counts.skipped_complete, 1); // mayor already has occupation
  assert.equal(proposal.counts.create, 1); // nebula
  assert.equal(proposal.counts.retag, 1); // asteroid gains things in space
  assert.equal(proposal.counts.skipped_invalid, 2);
  assert.equal(proposal.counts.category_docs, 1);

  const byWord = Object.fromEntries(proposal.additions.map((a) => [a.word, a]));
  assert.equal(byWord.nebula.action, 'create');
  assert.ok(byWord.nebula.categories.includes('things in space'));
  assert.ok(byWord.nebula.categories.includes('starts with letter'));
  assert.ok(byWord.nebula.categories.includes('6 letters'));

  assert.equal(byWord.asteroid.action, 'retag');
  assert.ok(byWord.asteroid.categories.includes('things in space'));
  assert.ok(byWord.asteroid.categories.includes('city'));
});
