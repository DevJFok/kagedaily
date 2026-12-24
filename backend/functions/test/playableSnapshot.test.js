const test = require('node:test');
const assert = require('node:assert/strict');
const { categoryWords, staircaseCategories, validateStaircaseArchiveChange } = require('../lib/archiveAdmin');
const { wordDocsFromSnapshot, loadWordDocsFromSnapshot, stagingWordsUrl } = require('../lib/playableSnapshot');

function ladderRows(category) {
  const rows = [['category', 'word', 'status', 'plural form', 'singular form']];
  const words = ['cat', 'lion', 'tiger', 'monkey', 'giraffe', 'elephant', 'alligator', 'chimpanzee', 'caterpillar', 'hippopotamus'];
  for (const word of words) rows.push([[category, word.length + ' letters'], word, 'approved', '', '']);
  rows.push([['animal'], 'pendingwolf', 'pending', '', '']);
  rows.push([['animal'], 'ox', 'approved', '', '']); // length 2, ignored by the ladder
  return { wordRows: rows, blockRows: [['word']] };
}

test('snapshot rows become the same approved word docs the category map expects', () => {
  const docs = wordDocsFromSnapshot(ladderRows('animal'));
  assert.equal(docs.length, 11);
  assert.equal(docs.some((row) => row.word === 'pendingwolf'), false);
  const map = categoryWords(docs);
  const cats = staircaseCategories(map);
  assert.deepEqual(cats.map((c) => c.name), ['animal']);
  assert.equal(cats[0].lengths, 10);
  assert.equal(validateStaircaseArchiveChange({ date: '2026-12-30', category: 'animal' }, map).ok, true);
});

test('snapshot schedule save still rejects a category missing a rung', () => {
  const payload = ladderRows('animal');
  payload.wordRows = payload.wordRows.filter((row) => row[1] !== 'hippopotamus');
  const map = categoryWords(wordDocsFromSnapshot(payload));
  assert.equal(staircaseCategories(map).length, 0);
  const checked = validateStaircaseArchiveChange({ date: '2026-12-30', category: 'animal' }, map);
  assert.equal(checked.ok, false);
  assert.match(checked.error, /missing rung lengths 12/);
});

test('snapshot loader reads the published word list', async () => {
  const payload = ladderRows('fruit');
  const docs = await loadWordDocsFromSnapshot('https://example.test/dict/words.json', async (url) => {
    assert.equal(url, 'https://example.test/dict/words.json');
    return { ok: true, status: 200, json: async () => payload };
  });
  assert.equal(staircaseCategories(categoryWords(docs))[0].name, 'fruit');
});

test('staging words url can be overridden', () => {
  assert.equal(stagingWordsUrl({}), 'https://staging.kagedaily.com/dict/words.json');
  assert.equal(stagingWordsUrl({ STAGING_WORDS_URL: 'https://example.test/words.json' }), 'https://example.test/words.json');
});

test('each project reads its own published word snapshot', () => {
  const { wordsSnapshotUrl } = require('../lib/playableSnapshot');
  assert.strictEqual(wordsSnapshotUrl('kagedaily', {}), 'https://kagedaily.com/dict/words.json');
  assert.strictEqual(wordsSnapshotUrl('swift-implement-516522-s8', {}), 'https://staging.kagedaily.com/dict/words.json');
  assert.strictEqual(wordsSnapshotUrl('demo-test', {}), '');
});
