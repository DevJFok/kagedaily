const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../lib/rewards');
const { formatBoard } = require('../lib/leaderboardService');

const row = (uid, staircase, date) => ({ uid, name: uid, staircase, staircase_at: 1, date });
const days = (map) => async (d) => map[d] || [];

test('last week is the Monday to Sunday before this week', () => {
  assert.deepEqual(R.lastWeek('2026-12-28'), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
  assert.equal(R.lastWeek('2027-01-03')[0], '2026-12-21'); // a Sunday still belongs to the week that began on the 28th
});

test('streaks count days in a row and survive an unplayed today', async () => {
  const day = days({
    '2026-12-30': [row('aaa', 50)],
    '2026-12-29': [row('aaa', 50), row('bbb', 50)],
    '2026-12-28': [row('aaa', 50), row('bbb', 50)],
    '2026-12-26': [row('aaa', 50)],
  });
  const got = await R.streaks(day, '2026-12-30', ['aaa', 'bbb', 'ccc']);
  assert.deepEqual([got.get('aaa'), got.get('bbb'), got.get('ccc')], [3, 2, 0]);
});

test('the champion has the highest total last week', async () => {
  const day = days({
    '2026-12-22': [row('one', 90), row('two', 60)],
    '2026-12-23': [row('two', 60)],
    '2026-12-28': [row('one', 100)],
  });
  assert.equal((await R.champion(day, '2026-12-29')).uid, 'two');
  assert.equal(await R.champion(days({}), '2026-12-29'), null);
});

test('past days are read once while cached, today every time', async () => {
  let reads = 0;
  const day = R.cachedDays(async () => { reads++; return []; }, '2026-12-29', new Map(), 1000);
  await day('2026-12-28'); await day('2026-12-28'); await day('2026-12-29'); await day('2026-12-29');
  assert.equal(reads, 3);
});

test('board rows carry the extra fields and never the uid', () => {
  const out = formatBoard([row('aaa', 50)], 10, 'staircase', 'aaa', '2026-12-30', (uid) => ({ streak: uid === 'aaa' ? 4 : 0 }));
  assert.equal(out.entries[0].streak, 4);
  assert.equal(out.me.streak, 4);
  assert.equal(out.entries[0].uid, undefined);
});
