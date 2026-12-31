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

test('stamps: three players or more, and none when everyone tied', () => {
  assert.strictEqual(y.stampFor({ pct: 100, n: 2 }), null);
  assert.strictEqual(y.stampFor({ pct: 0, n: 3, tiedAll: true }), null);
  assert.strictEqual(y.stampFor({ pct: null, n: 1 }), null);
  assert.deepStrictEqual([71, 70, 30, 29].map((p) => y.stampFor({ pct: p, n: 3 }).text), ['Shadow strike', 'Solid run', 'Solid run', 'Training day']);
  assert.strictEqual(y.stats({ me: { score: 100, rank: 1 }, entries: rows(100, 100, 100) }, 'madehere').tiedAll, true);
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
