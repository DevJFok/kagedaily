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
    assert.equal(refs.length, 1);
    assert.ok(refs.every((r) => r < '2026-01-02' && !r.endsWith(':c') && !r.endsWith(':e')), String(refs));
  }
});

test('today and unknown topics are refused', async () => {
  for (const refs of [['2026-01-02:e'], ['2026-01-01:e'], ['2026-01-01:c'], ['nonsense'], ['2026-01-01:a', '2026-01-01:b'], [{}]]) {
    assert.equal((await call({ practice: { refs } })).status, 400, JSON.stringify(refs));
  }
});

test('practice runs on lives: misses cost one and the game ends at none', async () => {
  let res = await call(null);
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.placed, res.body.lives], [0, 5]);
  for (let i = 0; i < 20 && !res.body.day_over; i++) {
    const s = res.body;
    res = await call({ practice: s.practice, round: s.round, step: s.placed + 1, index: 0 });
    assert.equal(res.status, 200);
    assert.equal(res.body.lives <= 5, true);
  }
  assert.equal(res.body.day_over, true);
  assert.ok(res.body.lives === 0 || res.body.placed === 20);
  assert.ok(res.body.day_score < 100);
});

test('a made-up practice run is held inside the rules', () => {
  assert.deepEqual(practice.heldRound({ placed: 99, lives: 50, correct: 3, streak: 9, points: 9999 }),
    { placed: 0, lives: 5, correct: 0, streak: 0, points: 0, over: false, won: false });
});

test('nothing to practise in a new install', async () => {
  assert.equal((await practice.handle({ ...deps, pastDays: async () => [today], body: null })).status, 404);
});
