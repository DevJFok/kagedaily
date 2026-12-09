const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseCatsRaw,
  parseWordsPayload,
  proposeExpansion,
  autoTags,
  lengthTag,
  isLowQuality,
  assertStagingOnly,
  writesForStaging,
  STAGING_PROJECT,
  mergeCategoryList,
} = require('../lib/dictionaryExpand');

test('parseCatsRaw reads object literal from words.js snippet', () => {
  const raw = parseCatsRaw('var DICT_STR = "x";\nvar CATS_RAW = {"color":"red blue green", "fruit":"apple pear"};\n');
  assert.deepEqual(Object.keys(raw).sort(), ['color', 'fruit']);
  assert.equal(raw.color, 'red blue green');
});

test('length tags match live word list conventions', () => {
  assert.equal(lengthTag(5), '5 letters');
  assert.equal(lengthTag(11), '11 or more letters');
  assert.equal(lengthTag(12), '11 or more letters');
  assert.deepEqual(autoTags('apple'), ['5 letters', 'starts with a', 'starts with letter', 'word length']);
});

test('low-quality filter rejects scientific-looking bags', () => {
  assert.equal(isLowQuality('dog'), false);
  assert.equal(isLowQuality('aegypiidae'), true);
});

test('thin mode only fills short length buckets for mapped categories', () => {
  const catsRaw = {
    fruit: 'fig kiwi pear mango papaya coconut pineapple blackberry',
    plant: 'oak elm pine cedar sequoia',
  };
  const payload = {
    wordRows: [
      ['category', 'word', 'status', 'plural form', 'singular form'],
      ['5 letters,food,fruit,starts with a,starts with letter,word length', 'apple', 'approved', '', ''],
      ['6 letters,food,fruit,starts with b,starts with letter,word length', 'banana', 'approved', '', ''],
      ['7 letters,food,fruit,starts with c,starts with letter,word length', 'cherry', 'approved', '', ''],
      ['4 letters,plants,starts with r,starts with letter,tree,word length', 'rose', 'approved', '', ''],
    ],
    blockRows: [['word'], ['kiwi']],
  };
  const proposal = proposeExpansion({
    catsRaw,
    payload,
    mode: 'thin',
    targetPerLen: 1,
    sourceMap: [
      { source: 'fruit', target: 'fruit', ancestors: ['food'] },
      { source: 'plant', target: 'plants', ancestors: [] },
    ],
  });
  // fruit already has lengths 5,6,7 → thin target 1 only needs missing lengths from pool
  const fruitAdds = proposal.items.filter((i) => i.target.includes('fruit'));
  assert.ok(fruitAdds.every((i) => i.word !== 'kiwi'), 'banned words stay out');
  assert.ok(fruitAdds.every((i) => i.categories.includes('food')));
  assert.ok(fruitAdds.every((i) => i.categories.includes('fruit')));
  assert.ok(proposal.counts.total >= 1);
});

test('retag merges categories onto an existing word', () => {
  const catsRaw = { color: 'blue' };
  const payload = {
    wordRows: [
      ['category', 'word', 'status'],
      ['4 letters,food,starts with b,starts with letter,word length', 'blue', 'approved'],
    ],
    blockRows: [['word']],
  };
  const proposal = proposeExpansion({
    catsRaw,
    payload,
    mode: 'all',
    sourceMap: [{ source: 'color', target: 'color', ancestors: [] }],
  });
  assert.equal(proposal.items.length, 1);
  assert.equal(proposal.items[0].action, 'retag');
  assert.ok(proposal.items[0].categories.includes('color'));
  assert.ok(proposal.items[0].categories.includes('food'));
});

test('staging writes refuse production project ids', () => {
  assert.throws(() => assertStagingOnly('kagedaily'));
  assert.doesNotThrow(() => assertStagingOnly(STAGING_PROJECT));
  const writes = writesForStaging([{ word: 'oak', action: 'create', categories: ['plants', '4 letters'] }]);
  assert.equal(writes.length, 1);
  assert.match(writes[0].update.name, new RegExp(`/kagedaily_words/oak$`));
  assert.match(writes[0].update.name, /swift-implement-516522-s8/);
  assert.equal(writes[0].updateMask, undefined);
});

test('retag writes only patch categories', () => {
  const writes = writesForStaging([{ word: 'blue', action: 'retag', categories: ['color', 'food'] }]);
  assert.deepEqual(writes[0].updateMask.fieldPaths, ['categories', 'approved_at']);
  assert.equal(writes[0].update.fields.categories.stringValue, 'color,food');
  assert.equal(writes[0].update.fields.word, undefined);
});

test('mergeCategoryList sorts and de-duplicates', () => {
  assert.deepEqual(mergeCategoryList(['food', 'fruit'], ['fruit', '5 letters']), ['5 letters', 'food', 'fruit']);
});

test('parseWordsPayload builds category sets and bans', () => {
  const parsed = parseWordsPayload({
    wordRows: [
      ['category', 'word', 'status'],
      ['animal,5 letters', 'tiger', 'approved'],
      ['animal', 'zzzz', 'rejected'],
    ],
    blockRows: [['word'], ['nope']],
  });
  assert.equal(parsed.byWord.has('tiger'), true);
  assert.equal(parsed.byWord.has('zzzz'), false);
  assert.equal(parsed.byCat.get('animal').has('tiger'), true);
  assert.equal(parsed.banned.has('nope'), true);
});

test('broad mode respects per-category cap and min quality', () => {
  const catsRaw = {
    color: 'red blue green yellow orange purple indigo violet crimson scarlet azure',
  };
  const payload = {
    wordRows: [['category', 'word', 'status'], ['5 letters,food', 'apple', 'approved']],
    blockRows: [['word']],
  };
  const proposal = proposeExpansion({
    catsRaw,
    payload,
    mode: 'all',
    minQuality: 2,
    capPerCategory: 3,
    sourceMap: [{ source: 'color', target: 'color', ancestors: [] }],
  });
  assert.equal(proposal.items.length, 3);
  assert.equal(proposal.capPerCategory, 3);
  assert.equal(proposal.minQuality, 2);
});
