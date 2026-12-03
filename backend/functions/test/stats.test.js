const test = require('node:test');
const assert = require('node:assert');
const { applyScore, summarize } = require('../lib/statsService');
const { submitScore } = require('../lib/scoreService');
const { createMemoryStore } = require('../lib/memoryStore');

test('summary is taken from earlier scores only', () => {
  let s = null;
  [100, 200, 300].forEach((x) => { s = applyScore(s, x); });
  const r = summarize(s, 250);
  assert.strictEqual(r.n, 3);
  assert.strictEqual(r.mean, 200);
  assert.ok(Math.abs(r.sd - Math.sqrt(20000 / 3)) < 1e-9);
  assert.strictEqual(r.beat, 0.5); // beats 100 outright; 200 shares the bucket, counted half
});

test('no earlier scores gives an empty summary', () => {
  assert.deepStrictEqual(summarize(null, 10), { n: 0, mean: null, sd: null, beat: null });
});

test('applyScore does not change the stats it was given', () => {
  const before = applyScore(null, 50);
  applyScore(before, 60);
  assert.strictEqual(before.n, 1);
});

test('daily scores update stats once; a repeated request does not', async () => {
  const store = createMemoryStore();
  const body = { date: '2026-12-02', category_a: 'animal', category_b: 'brand', score: 250, mode: 'daily', request_id: 'r1' };
  await submitScore(store, body, new Date());
  await submitScore(store, { ...body, request_id: 'r2', score: 150 }, new Date());
  await submitScore(store, body, new Date());
  const st = store.docs.get('stats/entendre/daily/2026-12-02_animal_brand');
  assert.strictEqual(st.n, 2);
  assert.strictEqual(st.sum, 400);
});

test('room and endless scores do not touch the daily stats', async () => {
  const store = createMemoryStore();
  await submitScore(store, { date: '2026-12-02', category_a: 'animal', category_b: 'brand', score: 90, mode: 'endless', request_id: 'e1' }, new Date());
  assert.strictEqual(store.docs.get('stats/entendre/daily/2026-12-02_animal_brand'), undefined);
});
