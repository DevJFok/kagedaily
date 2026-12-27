const test = require('node:test');
const assert = require('node:assert');
globalThis.KD_GAMES = [{ id: 'word-chain', par: 900, on_leaderboard: true }, { id: 'madehere', par: 175, on_leaderboard: true },
  { id: 'entendre', par: null, on_leaderboard: false }];
const B = require('./bots.js');

test('the same date gives the same three marked bots, and another date different ones', () => {
  const a = B.day('2026-12-27');
  assert.deepEqual(a, B.day('2026-12-27'));
  assert.equal(a.length, 3);
  assert.ok(a.every((b) => b.name.startsWith('🤖 ')));
  assert.equal(new Set(a.map((b) => b.name)).size, 3);
  assert.notDeepEqual(a.map((b) => b.name), B.day('2026-12-28').map((b) => b.name));
  assert.ok(a[0].overall < a[1].overall && a[1].overall < a[2].overall);
  for (const b of a) assert.equal(b.overall, b.points['word-chain'] + b.points.madehere);
});

test('bots are ranked among players, and a player wins a tie', () => {
  const [low, mid, high] = B.day('2026-12-27');
  const me = { rank: 2, name: 'Me', score: mid.scores.madehere };
  const out = B.merge({ entries: [{ rank: 1, name: 'Top', score: 175 }, me], me }, 'madehere', '2026-12-27', 20);
  assert.deepEqual(out.entries.map((e) => e.name), ['Top', high.name, 'Me', mid.name, low.name]);
  assert.deepEqual(out.entries.map((e) => e.rank), [1, 2, 3, 4, 5]);
  assert.equal(out.me.rank, 3);
});

test('an empty board shows just the bots, and a cut-off board adds none below its last row', () => {
  assert.deepEqual(B.merge({ entries: [] }, 'overall', '2026-12-27', 20).entries.map((e) => e.rank), [1, 2, 3]);
  const full = [{ rank: 1, name: 'A', overall: 190 }, { rank: 2, name: 'B', overall: 189 }];
  assert.deepEqual(B.merge({ entries: full }, 'overall', '2026-12-27', 2).entries.map((e) => e.name), ['A', 'B']);
});

test('the results comparison counts the bots', () => {
  const out = B.addTo({ n: 0, beat: null, mean: null }, 900, 'word-chain', '2026-12-27');
  assert.equal(out.n, 3);
  assert.equal(out.beat, 1);
  assert.equal(out.bots, 3);
  assert.equal(B.addTo(null, 1, 'word-chain', '2026-12-27'), null);
});
