const test = require('node:test');
const assert = require('node:assert');
const svc = require('../lib/orderupService');
const practice = require('../lib/orderupPractice');

const topic = (id, n) => ({ id, title: 'Topic ' + n, value_label: 'size', as_of: '2026', source_url: '', status: 'approved', seq: n,
  items: Array.from({ length: svc.BLOCKS }, (_, i) => ({ name: id + i, value: 100 - i, display: String(100 - i) })) });
const past = svc.buildDay([topic('a', 1), topic('b', 2)], '2026-01-01', () => 0.4);
const older = svc.buildDay([topic('c', 3), topic('d', 4)], '2025-12-31', () => 0.4);
const today = svc.buildDay([topic('c', 3), topic('e', 5)], '2026-01-02', () => 0.4);
const byDate = { '2026-01-01': past, '2025-12-31': older, '2026-01-02': today };
const deps = { today, readDay: async (d) => byDate[d], pastDays: async () => [today, past, older], random: () => 0.1 };
const call = (body) => practice.handle({ ...deps, body });

test('practice takes past topics only, never one from today', () => {
  for (let i = 0; i < 20; i++) {
    const refs = practice.pick([today, past, older], today);
    assert.equal(refs.length, 2);
    assert.ok(refs.every((r) => r < '2026-01-02' && !r.endsWith(':c') && !r.endsWith(':e')), String(refs));
  }
});

test('today and unknown topics are refused', async () => {
  for (const refs of [['2026-01-02:e'], ['2026-01-01:e'], ['2026-01-01:c'], ['nonsense'], ['2026-01-01:a', '2026-01-01:a'], [{}]]) {
    assert.equal((await call({ practice: { refs } })).status, 400, JSON.stringify(refs));
  }
});

test('a miss keeps the block and scores nothing for it; both topics can be filled', async () => {
  let res = await call(null);
  assert.equal(res.status, 200);
  assert.equal(res.body.placed, 0);
  let misses = 0;
  for (let i = 0; i < 45 && !res.body.day_over; i++) {
    const s = res.body;
    if (s.over) { res = await call({ practice: s.practice }); continue; } // the next topic
    res = await call({ practice: s.practice, round: s.round, step: s.placed + 1, index: 0 });
    assert.equal(res.status, 200);
    if (res.body.slip) misses++;
  }
  assert.equal(res.body.day_over, true);
  assert.equal(res.body.placed, 20);
  assert.ok(misses > 0 && res.body.day_score < 420);
});

test('nothing to practise in a new install', async () => {
  assert.equal((await practice.handle({ ...deps, pastDays: async () => [today], body: null })).status, 404);
});
