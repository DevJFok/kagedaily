const test = require('node:test');
const assert = require('node:assert/strict');
const { planReplace } = require('../lib/replacePlan');

test('planReplace writes new and changed docs, deletes extras, keeps identical ones', () => {
  const source = [
    { id: 'cat', data: { word: 'cat', categories: ['animal'] } },
    { id: 'dog', data: { word: 'dog', categories: ['animal', 'pet'] } },
    { id: 'emu', data: { word: 'emu', categories: ['bird'] } },
  ];
  const target = [
    { id: 'cat', data: { categories: ['animal'], word: 'cat' } },
    { id: 'dog', data: { word: 'dog', categories: ['animal'] } },
    { id: 'old', data: { word: 'old', categories: ['x'] } },
  ];
  const plan = planReplace(source, target);
  assert.deepEqual(plan.toWrite.map((d) => d.id), ['dog', 'emu']);
  assert.deepEqual(plan.toDelete, ['old']);
  assert.equal(plan.unchanged, 1);
});

test('planReplace into an empty target writes everything', () => {
  const plan = planReplace([{ id: 'a', data: { w: 1 } }], []);
  assert.equal(plan.toWrite.length, 1);
  assert.deepEqual(plan.toDelete, []);
  assert.equal(plan.unchanged, 0);
});
