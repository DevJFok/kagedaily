const test = require('node:test');
const assert = require('node:assert/strict');
const {
  tok,
  addTokens,
  parseDictStr,
  proposeDictStrHighConfidence,
} = require('../lib/dictStrHighConfidence');

test('tok strips to playable lowercase letters', () => {
  assert.equal(tok('New York'), 'newyork');
  assert.equal(tok('São'), 'so');
});

test('addTokens walks nested corpora shapes', () => {
  const set = new Set();
  addTokens(set, [{ name: 'Nile' }, 'Amazon', { members: ['Robin', 'Blue Jay'] }]);
  assert.ok(set.has('nile'));
  assert.ok(set.has('amazon'));
  assert.ok(set.has('robin'));
  assert.ok(set.has('bluejay'));
});

test('parseDictStr reads unique playable tokens', () => {
  const words = parseDictStr('var DICT_STR = "cat dog cat xyzzytoolongword aaa";\n');
  assert.deepEqual(words.sort(), ['aaa', 'cat', 'dog']);
});

test('proposeDictStrHighConfidence uses provided rules only', async () => {
  const payload = {
    wordRows: [
      ['category', 'word', 'status', 'plural form', 'singular form'],
      ['3 letters,animal,starts with d,starts with letter,word length', 'dog', 'approved', '', ''],
    ],
    blockRows: [['word'], ['boob']],
  };
  const wordsJsText = 'var DICT_STR = "dog estonia estonia boob actinium mysteryword";\n';
  const rules = [
    { why: 'ISO country / territory name', cats: ['country'], set: new Set(['estonia']) },
    { why: 'metal name', cats: ['metal'], set: new Set(['actinium']) },
  ];
  const proposal = await proposeDictStrHighConfidence({ wordsJsText, payload, rules });
  assert.equal(proposal.counts.create, 2);
  const words = proposal.additions.map((a) => a.word).sort();
  assert.deepEqual(words, ['actinium', 'estonia']);
  assert.ok(proposal.additions.every((a) => a.categories.includes('starts with letter')));
});
