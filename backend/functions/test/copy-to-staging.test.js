const test = require('node:test');
const assert = require('node:assert/strict');
const { PROD, STAGING, isCopyCollection, stagingNameFor, planWrites, collectionsFromStats } = require('../scripts/copy-to-staging');

const prodDoc = (col, id) => ({ name: `projects/${PROD}/databases/(default)/documents/${col}/${id}`, fields: { word: {} } });
const stagingDoc = (col, id) => ({ name: `projects/${STAGING}/databases/(default)/documents/${col}/${id}`, fields: {} });

test('only the word collections and stats curves can be copied', () => {
  assert.equal(isCopyCollection('kagedaily_words'), true);
  assert.equal(isCopyCollection('stats/entendre/daily'), true);
  assert.equal(isCopyCollection('stats/entendre/endless'), true);
  assert.equal(isCopyCollection('scores/entendre/uid'), false);
  assert.equal(isCopyCollection('kagedaily_reviews'), false);
  assert.equal(isCopyCollection('stats/entendre/daily/extra'), false);
});

test('a production document is rewritten onto the staging project', () => {
  const name = stagingNameFor(prodDoc('kagedaily_words', 'sunflower').name);
  assert.equal(name, `projects/${STAGING}/databases/(default)/documents/kagedaily_words/sunflower`);
});

test('account scores are refused', () => {
  assert.throws(() => stagingNameFor(`projects/${PROD}/databases/(default)/documents/scores/entendre/uid/2026-12-07`));
});

test('staging documents missing from production are deleted, and only on staging', () => {
  const writes = planWrites(
    ['kagedaily_words', 'stats/entendre/daily'],
    {
      kagedaily_words: [prodDoc('kagedaily_words', 'sunflower')],
      'stats/entendre/daily': [prodDoc('stats/entendre/daily', '2026-12-07_animal_color')],
    },
    {
      kagedaily_words: [stagingDoc('kagedaily_words', 'sunflower'), stagingDoc('kagedaily_words', 'testword')],
      'stats/entendre/daily': [],
    }
  );
  assert.equal(writes.length, 3);
  assert.equal(writes[0].update.name, `projects/${STAGING}/databases/(default)/documents/kagedaily_words/sunflower`);
  assert.equal(writes[1].delete, `projects/${STAGING}/databases/(default)/documents/kagedaily_words/testword`);
  assert.equal(writes[2].update.name, `projects/${STAGING}/databases/(default)/documents/stats/entendre/daily/2026-12-07_animal_color`);
  for (const w of writes) {
    const name = w.update ? w.update.name : w.delete;
    assert.equal(name.startsWith(`projects/${STAGING}/`), true);
    assert.equal(name.startsWith(`projects/${PROD}/`), false);
  }
});

test('an empty production word list is refused', () => {
  assert.throws(() => planWrites(['kagedaily_words'], { kagedaily_words: [] }, { kagedaily_words: [] }));
});

test('stats discovery keeps the daily and endless curves', () => {
  const cols = collectionsFromStats(['daily', 'other']);
  assert.equal(cols.includes('kagedaily_words'), true);
  assert.equal(cols.includes('stats/entendre/daily'), true);
  assert.equal(cols.includes('stats/entendre/endless'), true);
  assert.equal(cols.includes('stats/entendre/other'), true);
  assert.equal(cols.includes('scores/entendre/daily'), false);
});
