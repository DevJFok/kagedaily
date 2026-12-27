const test = require('node:test');
const assert = require('node:assert');
const H = require('./home');

const games = [{ id: 'a' }, { id: 'b' }];
const ids = (done) => H.slides(games, (g) => done.includes(g.id)).map((s) => s.id);

test('the leaderboard slide appears only after a first game, and nothing is left when all are done', () => {
  assert.deepEqual(ids([]), ['a', 'b']);
  assert.deepEqual(ids(['a']), ['b', 'board']);
  assert.deepEqual(ids(['a', 'b']), []);
});

test('the countdown runs to midnight in New York', () => {
  assert.equal(H.toMidnight(new Date('2026-12-27T04:59:59Z')), 1);
  assert.equal(H.clock(H.toMidnight(new Date('2026-12-27T05:00:00Z'))), '24:00:00');
  assert.equal(H.clock(3661), '01:01:01');
});
