const test = require('node:test');
const assert = require('node:assert/strict');
const { proposeIpNamesExpand, loadBatch } = require('../lib/ipNamesExpand');

test('loadBatch dual-tags entertainment parent', () => {
  const loaded = loadBatch({
    parent: 'entertainment',
    new_categories: ['league of legends'],
    words: [{ word: 'Lucian', categories: ['league of legends'], ip: 'league of legends' }],
  });
  assert.equal(loaded.words[0].word, 'lucian');
  assert.ok(loaded.words[0].categories.includes('entertainment'));
  assert.ok(loaded.words[0].categories.includes('league of legends'));
  assert.equal(loaded.categoryDocs[0].name, 'league of legends');
  assert.equal(loaded.categoryDocs[0].parent, 'entertainment');
});

test('proposeIpNamesExpand skips existing and adds auto tags', () => {
  const payload = {
    wordRows: [
      ['category', 'word', 'status', 'plural form', 'singular form'],
      ['3 letters,female name,name,starts with z,starts with letter,word length', 'zoe', 'approved', '', ''],
    ],
    blockRows: [['word']],
  };
  const batch = {
    parent: 'entertainment',
    category_docs: [{
      name: 'league of legends',
      path: ['entertainment', 'league of legends', ''],
      level: 2,
      parent: 'entertainment',
      word_count: 0,
      status: 'live',
    }],
    words: [
      { word: 'zoe', categories: ['entertainment', 'league of legends'], ip: 'league of legends' },
      { word: 'lucian', categories: ['entertainment', 'league of legends'], ip: 'league of legends' },
      { word: 'zac', categories: ['entertainment', 'league of legends'], ip: 'league of legends' },
    ],
  };
  const proposal = proposeIpNamesExpand({ batch, payload });
  assert.equal(proposal.counts.create, 2);
  assert.equal(proposal.counts.skipped_existing, 1);
  assert.deepEqual(proposal.additions.map((a) => a.word).sort(), ['lucian', 'zac']);
  assert.ok(proposal.additions.every((a) => a.categories.includes('starts with letter')));
  assert.ok(proposal.additions.every((a) => a.playableCats.includes('entertainment')));
});
