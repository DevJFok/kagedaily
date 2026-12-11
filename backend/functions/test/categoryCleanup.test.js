const test = require('node:test');
const assert = require('node:assert/strict');
const {
  planWordRetags,
  planArchiveRemaps,
  writesForWordRetags,
  writesForArchiveRemaps,
  deletesForOrphanCategories,
  unmappedCatsRawReview,
  STAGING_PROJECT,
} = require('../lib/categoryCleanup');
const { SOURCE_MAP } = require('../lib/dictionaryExpand');

test('plant retags to plants and drops plant', () => {
  const changes = planWordRetags([
    { id: 'sage', categories: 'color,name,plant' },
    { id: 'oak', categories: 'plants,tree' },
  ]);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].word, 'sage');
  assert.deepEqual(changes[0].categories, ['color', 'name', 'plants']);
  assert.equal(changes[0].categories.includes('plant'), false);
});

test('first name retags into name and keeps female name on jaimie', () => {
  const changes = planWordRetags([
    { id: 'jaimie', categories: 'female name,first name,name' },
  ]);
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].categories, ['female name', 'name']);
});

test('jaimie ensure restores female name and name if stripped', () => {
  const changes = planWordRetags([
    { id: 'jaimie', categories: '6 letters,starts with j' },
  ]);
  assert.equal(changes.length, 1);
  assert.ok(changes[0].categories.includes('female name'));
  assert.ok(changes[0].categories.includes('name'));
});

test('archive remaps first name to name on either side', () => {
  const changes = planArchiveRemaps([
    { date: '2026-12-05', category_a: 'first name', category_b: 'bird' },
    { date: '2026-12-15', category_a: 'food', category_b: 'first name' },
    { date: '2026-12-08', category_a: 'plants', category_b: 'movie title' },
  ]);
  assert.equal(changes.length, 2);
  assert.equal(changes[0].category_a, 'name');
  assert.equal(changes[0].category_b, 'bird');
  assert.equal(changes[1].category_a, 'food');
  assert.equal(changes[1].category_b, 'name');
});

test('staging writes stay on staging project', () => {
  const w = writesForWordRetags([{ word: 'sage', categories: ['plants'] }]);
  assert.match(w[0].update.name, new RegExp(STAGING_PROJECT));
  assert.deepEqual(
    w[0].update.fields.categories,
    { arrayValue: { values: [{ stringValue: 'plants' }] } }
  );
  const a = writesForArchiveRemaps([{ date: '2026-12-05', category_a: 'name', category_b: 'bird' }]);
  assert.match(a[0].update.name, /kagedaily_archive\/2026-12-05$/);
  const d = deletesForOrphanCategories(['plant', 'first name']);
  assert.equal(d.length, 2);
  assert.match(d[0].delete, /kagedaily_categories\/plant$/);
});

test('unmapped CATS_RAW keys become review proposals', () => {
  const review = unmappedCatsRawReview(
    { animal: 'dog', country: 'france spain', weapon: 'sword' },
    ['animal', 'plants'],
    SOURCE_MAP
  );
  const names = review.map((r) => r.proposed_category);
  assert.ok(names.includes('country'));
  assert.ok(names.includes('weapon'));
  assert.equal(names.includes('animal'), false);
});
