const test = require('node:test');
const assert = require('node:assert/strict');
const { proposeObjectiveBackfill } = require('../lib/objectiveCategories');
const { autoTags } = require('../lib/dictionaryExpand');

test('autoTags taxonomy matches live objective tags', () => {
  assert.deepEqual(autoTags('cinema'), [
    '6 letters',
    'starts with c',
    'starts with letter',
    'word length',
  ]);
  assert.deepEqual(autoTags('amontillado'), [
    '11 or more letters',
    'starts with a',
    'starts with letter',
    'word length',
  ]);
});

test('proposeObjectiveBackfill fills gaps without renaming subjective cats', () => {
  const payload = {
    wordRows: [
      ['category', 'word', 'status', 'plural form', 'singular form'],
      [['entertainment'], 'cinema', 'approved', '', ''],
      [
        ['6 letters', 'entertainment', 'starts with c', 'starts with letter', 'word length'],
        'comedy',
        'approved',
        '',
        '',
      ],
      [['name'], 'ally', 'approved', '', ''],
    ],
    blockRows: [['word']],
  };
  const proposal = proposeObjectiveBackfill({ payload });
  assert.equal(proposal.counts.already_complete, 1);
  assert.equal(proposal.counts.retag, 2);
  const byWord = Object.fromEntries(proposal.additions.map((a) => [a.word, a]));
  assert.equal(byWord.cinema.action, 'retag');
  assert.deepEqual(byWord.cinema.added.sort(), [
    '6 letters',
    'starts with c',
    'starts with letter',
    'word length',
  ]);
  assert.ok(byWord.cinema.categories.includes('entertainment'));
  assert.ok(byWord.ally.categories.includes('name'));
  assert.ok(byWord.ally.categories.includes('4 letters'));
  assert.ok(byWord.ally.categories.includes('starts with a'));
});
