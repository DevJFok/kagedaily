const test = require('node:test');
const assert = require('node:assert');
const H = require('./home');

test('the four tabs hold the games the owner listed', () => {
  assert.deepEqual(H.TABS.map((t) => [t.id, t.games]), [
    ['trending', ['madehere', 'word-chain']],
    ['word', ['staircase', 'word-chain']],
    ['trivia', ['madehere', 'orderup']],
    ['all', ['staircase', 'word-chain', 'madehere', 'orderup']],
  ]);
});

test('the rank arrow follows which way the place moved', () => {
  assert.equal(H.rankMove(null, 5), '');
  assert.equal(H.rankMove({ rank: 9 }, 5), 'up');
  assert.equal(H.rankMove({ rank: 5 }, 7), 'down');
  assert.equal(H.rankMove({ rank: 7, move: 'down' }, 7), 'down');
});

test('the countdown runs to midnight in New York', () => {
  assert.equal(H.toMidnight(new Date('2026-12-27T04:59:59Z')), 1);
  assert.equal(H.clock(H.toMidnight(new Date('2026-12-27T05:00:00Z'))), '24:00:00');
  assert.equal(H.clock(3661), '01:01:01');
});
