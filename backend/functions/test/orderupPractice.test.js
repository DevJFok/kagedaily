const test = require('node:test');
const assert = require('node:assert');
const svc = require('../lib/orderupService');
const practice = require('../lib/orderupPractice');

// Values halve down the list, so any five make a shrinking order.
const topic = (id, n) => ({ id, title: 'Topic ' + n, value_label: 'size', as_of: '2026', source_url: '', status: 'approved', seq: n,
  items: Array.from({ length: svc.BLOCKS }, (_, i) => ({ name: id + i, value: 1000 - i * 47, display: String(1000 - i * 47) })) });
const past = svc.buildDay([topic('a', 1), topic('b', 2)], '2026-01-01', () => 0.4);
const older = svc.buildDay([topic('c', 3), topic('d', 4)], '2025-12-31', () => 0.4);
const today = svc.buildDay([topic('c', 3), topic('e', 5)], '2026-01-02', () => 0.4);
const byDate = { '2026-01-01': past, '2025-12-31': older, '2026-01-02': today };
const deps = { today, readDay: async (d) => byDate[d], pastDays: async () => [today, past, older], random: () => 0.1 };
const call = (body) => practice.handle({ ...deps, body });

test('practice takes three past topics, never one from today', () => {
  for (let i = 0; i < 20; i++) {
    const refs = practice.pick([today, past, older], today);
    assert.equal(refs.length, 3);
    assert.ok(refs.every((r) => r < '2026-01-02' && !r.endsWith(':c') && !r.endsWith(':e')), String(refs));
  }
});

test('today, unknown and malformed topics are refused', async () => {
  for (const refs of [['2026-01-02:e'], ['2026-01-01:e'], ['2026-01-01:c'], ['nonsense'], new Array(4).fill('2026-01-01:a'), [{}]]) {
    assert.equal((await call({ practice: { refs } })).status, 400, JSON.stringify(refs));
  }
});

test('practice plays three rounds of four, with no lives', async () => {
  let res = await call(null);
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.rules, res.body.total, res.body.topics, res.body.lives], ['rounds', 4, 3, undefined]);
  let turns = 0;
  while (!res.body.day_over) {
    const s = res.body;
    res = await call({ practice: s.practice, round: s.round, step: (s.over ? 0 : s.placed) + 1, index: 0 });
    // After a round ends the browser asks for the next one.
    if (res.status === 409) res = await call({ practice: s.practice });
    else {
      assert.equal(res.status, 200);
      turns++;
      if (res.body.over && !res.body.day_over) res = await call({ practice: res.body.practice });
    }
  }
  assert.equal(turns, 12);
});

test('the same reference gives the same five blocks on every request', async () => {
  const a = await call({ practice: { refs: ['2026-01-01:a'] } });
  const b = await call({ practice: { refs: ['2026-01-01:a'] } });
  assert.deepEqual(a.body.next, b.body.next);
  assert.deepEqual(a.body.stack, b.body.stack);
});

test('nothing to practise in a new install', async () => {
  assert.equal((await practice.handle({ ...deps, pastDays: async () => [today], body: null })).status, 404);
});
