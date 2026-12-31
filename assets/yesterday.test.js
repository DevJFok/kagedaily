const test = require('node:test');
const assert = require('node:assert');
const y = require('./yesterday');

const rows = (...s) => s.map((v) => ({ score: v }));

test('percent is players with a lower score out of the other players', () => {
  const s = y.stats({ me: { score: 70, rank: 2 }, entries: rows(90, 70, 70, 10) }, 'staircase');
  assert.deepStrictEqual([s.score, s.rank, s.n, s.pct], [70, 2, 4, 33]);
  assert.strictEqual(y.stats({ me: { overall: 300, rank: 1 }, entries: [{ overall: 300 }, { overall: 10 }] }, 'overall').pct, 100);
  assert.strictEqual(y.stats({ me: null, entries: rows(1) }, 'staircase'), null);
});

test('one player, two players and ties', () => {
  const pct = (me, ...s) => y.stats({ me: { score: me, rank: 1 }, entries: rows(...s) }, 'madehere').pct;
  assert.strictEqual(pct(40, 40), 100);
  assert.strictEqual(pct(90, 90, 40), 100);
  assert.strictEqual(pct(40, 90, 40), 0);
  assert.strictEqual(pct(70, 70, 70), 100);
  assert.strictEqual(pct(70, 70, 70, 70), 100);
  assert.deepStrictEqual([100, 71, 70, 30, 29, 0].map((p) => y.band(p).text), ['Shadow strike', 'Shadow strike', 'Solid run', 'Solid run', 'Training day', 'Training day']);
});

test('new best only beats an earlier day, never on a first game', () => {
  assert.strictEqual(y.isNewBest({ '2026-12-30': 90 }, '2026-12-30', 90), false);
  assert.strictEqual(y.isNewBest({ '2026-12-29': 80, '2026-12-30': 90 }, '2026-12-30', 90), true);
  assert.strictEqual(y.isNewBest({ '2026-12-29': 90, '2026-12-31': 10 }, '2026-12-30', 90), false);
});

test('counters start in last place and end on the real numbers', () => {
  const s = { score: 80, rank: 2, n: 9, pct: 88 };
  assert.deepStrictEqual(y.counting(s, 0), { pct: 0, score: 0, rank: 9 });
  assert.deepStrictEqual(y.counting(s, 1), { pct: 88, score: 80, rank: 2 });
  assert.strictEqual(y.duration(91).toFixed(1), '2.5');
  assert.strictEqual(y.streak(['2026-12-29', '2026-12-30'], '2026-12-31'), 2);
});

test('the made-up preview works on staging only and covers each stamp', () => {
  assert.strictEqual(y.isDemo('staging.kagedaily.com', '?yday=demo'), true);
  assert.strictEqual(y.isDemo('kagedaily.com', '?yday=demo'), false);
  assert.strictEqual(y.isDemo('staging.kagedaily.com', ''), false);
  const stamp = (v) => y.band(y.stats(y.sample(v), v).pct).text;
  assert.deepStrictEqual(['overall', 'staircase', 'word-chain', 'madehere'].map(stamp), ['Shadow strike', 'Solid run', 'Training day', 'Shadow strike']);
  assert.strictEqual(y.stats(y.sample('orderup'), 'orderup'), null);
});

test('the ring is orange-red, then yellow-green, then green-blue', () => {
  assert.deepStrictEqual([0, 29, 30, 70, 71, 100].map((p) => y.ringColour(p)), ['#e8572a', '#e8572a', '#a8c934', '#a8c934', '#12a89d', '#12a89d']);
});
