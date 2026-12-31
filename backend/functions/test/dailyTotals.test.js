const test = require('node:test');
const assert = require('node:assert');
const T = require('../lib/dailyTotals');

test('counts starts and finishes, and leaves the robot and admins out', () => {
  const starts = [
    { game: 'staircase', uid: 'a' }, { game: 'staircase', uid: 'b' }, { game: 'staircase', uid: 'robot' },
    { game: 'word-chain', uid: 'boss' }, { game: 'madehere', uid: 'quit', test: true }, { game: 'madehere', uid: 'a' },
  ];
  const rows = [
    { uid: 'a', staircase: 0, madehere: 40, 'word-chain': null, orderup: 2 },
    { uid: 'robot', robot: true, staircase: 10 },
    { uid: 'boss', 'word-chain': 90 },
  ];
  const runs = [
    { uid: 'a', rounds: [{ over: true }] }, { uid: 'b', rounds: [{ over: false }] },
    { uid: 'bot2', test: true, rounds: [{ over: true }] },
  ];
  assert.deepEqual(T.countTotals({ starts, runs, rows, admins: new Set(['boss']) }), {
    staircase: { started: 2, finished: 1 },
    'word-chain': { started: 0, finished: 0 },
    madehere: { started: 1, finished: 1 },
    orderup: { started: 2, finished: 1 },
  });
});

test('only real dates from the last 60 days are answered', () => {
  assert.equal(T.validDate('2026-12-29', '2026-12-30'), true);
  assert.equal(T.validDate('2026-12-30', '2026-12-30'), true);
  for (const bad of ['2026-12-31', '2026-10-01', '2026-13-01', '2026-02-30', 'today', '']) assert.equal(T.validDate(bad, '2026-12-30'), false, bad);
});

test('themes report what was played, then what was scheduled, and nothing invented for old days', () => {
  const { themesFor } = require('../lib/dailyTotals');
  const base = { autoStaircase: () => 'tree', autoWordChain: () => 'color' };
  const played = themesFor({ ...base, date: '2026-12-30',
    stairStats: [{ id: '2026-12-30_vehicle_staircase_100', count: 1 }, { id: '2026-12-30_city_staircase_100', count: 9 }],
    stairScheduled: 'vehicle', chainStats: [{ id: '2026-12-30_b_word chain_100', count: 3 }], chain: {},
    orderUp: { topics: [{ title: 'Largest moons', items: [{ value: 5 }] }] },
    madeHere: { products: [{ name: 'Lamy Safari', locations: [{ lat: 1 }] }] } });
  assert.deepEqual(played, { staircase: 'city', 'word-chain': { letter: 'b', theme: 'color' }, orderup: ['Largest moons'], madehere: ['Lamy Safari'] });
  assert.equal(themesFor({ ...base, date: '2026-12-31', stairScheduled: 'Body Part' }).staircase, 'body part');
  const old = themesFor({ ...base, date: '2026-12-20' });
  assert.deepEqual(old, { staircase: null, 'word-chain': { letter: null, theme: null }, orderup: [], madehere: [] });
});

test('a named player counts although their account and rounds are marked as test ones', () => {
  const rows = [{ uid: 'h', name: 'HappyMan', 'word-chain': 100, madehere: 45 }, { uid: 'boss', name: 'Boss', madehere: 1 }];
  const starts = [{ uid: 'h', game: 'madehere', test: true }];
  const runs = [{ uid: 'h', test: true, rounds: [{ over: true }] }];
  const got = T.countTotals({ starts, runs, rows, admins: new Set(['h', 'boss']), counted: T.countedUids(rows, [undefined]) });
  assert.deepEqual(got.madehere, { started: 1, finished: 1 });
  assert.deepEqual(got['word-chain'], { started: 0, finished: 1 });
  assert.deepEqual(got.orderup, { started: 1, finished: 1 });
});
