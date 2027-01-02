const test = require('node:test');
const assert = require('node:assert');
const { ranking } = require('./friends');

const people = [
  { id: 'a', me: true, name: 'Ann', overall: 100, points: { madehere: 60, staircase: 40 }, streaks: { all: 3 } },
  { id: 'b', name: 'Bo', overall: 100, points: { staircase: 100 }, streaks: {} },
  { id: 'c', name: 'Cy', overall: null, points: {}, streaks: {} },
];

test('friends are ranked by today’s score, ties share a place, not played goes last', () => {
  assert.deepEqual(ranking(people, 'all').map((r) => [r.name, r.rank]), [['Ann', 1], ['Bo', 1], ['Cy', null]]);
  assert.deepEqual(ranking(people, 'madehere').map((r) => [r.name, r.score]), [['Ann', 60], ['Bo', null], ['Cy', null]]);
});
