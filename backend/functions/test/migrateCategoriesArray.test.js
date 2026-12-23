const test = require('node:test');
const assert = require('node:assert/strict');
const { planMigrations, writesForMigrations } = require('../scripts/migrate-categories-array');
const { STAGING_PROJECT } = require('../lib/categoryCleanup');

test('planMigrations converts string categories and skips arrays', () => {
  const { changes, alreadyArray, empty } = planMigrations([
    { id: 'orange', fields: { categories: { stringValue: 'color,food,fruit' } } },
    {
      id: 'sage',
      fields: {
        categories: {
          arrayValue: { values: [{ stringValue: 'color' }, { stringValue: 'herb' }] },
        },
      },
    },
    { id: 'empty', fields: {} },
  ]);
  assert.equal(alreadyArray, 1);
  assert.equal(empty, 1);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].word, 'orange');
  assert.deepEqual(changes[0].categories, ['color', 'food', 'fruit']);
  assert.equal(changes[0].previous, 'color,food,fruit');
});

test('writesForMigrations encode arrayValue', () => {
  const writes = writesForMigrations(
    [{ word: 'orange', categories: ['color', 'food'] }],
    STAGING_PROJECT
  );
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].updateMask.fieldPaths, ['categories']);
  assert.deepEqual(
    writes[0].update.fields.categories,
    { arrayValue: { values: [{ stringValue: 'color' }, { stringValue: 'food' }] } }
  );
});
