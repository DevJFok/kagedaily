const test = require('node:test');
const assert = require('node:assert/strict');
const { podiumFor } = require('../lib/podium');
const { buildEntry } = require('../lib/leaderboardService');

const row = (uid, score, extra) => ({ uid, name: uid, madehere: score, total: score, madehere_at: 1, ...extra });
const docs = [row('a', 90, { madehere_km: 4 }), row('b', 90, { madehere_km: 900 }), row('t', 100, { test: true, madehere_km: 1 }),
  row('c', 50, { madehere_km: 30 }), row('d', 40, { madehere_km: 70 }), row('e', 30, {})];

test('ties share a place, test rows push nobody down, outside the top three is null', () => {
  assert.deepEqual(podiumFor(docs, 'madehere', 'a', '2027-01-01'), { place: 1, pin_place: 1, pin_km: 4 });
  assert.equal(podiumFor(docs, 'madehere', 'b', '2027-01-01').place, 1);
  assert.deepEqual(podiumFor(docs, 'madehere', 'c', '2027-01-01'), { place: 3, pin_place: 2, pin_km: 30 });
  assert.deepEqual(podiumFor(docs, 'madehere', 'd', '2027-01-01'), { place: null, pin_place: 3, pin_km: 70 });
  assert.equal(podiumFor(docs, 'madehere', 'e', '2027-01-01').place, null);
  // A test account still sees where it would have landed.
  assert.equal(podiumFor(docs, 'madehere', 't', '2027-01-01').place, 1);
});

test('the closest pin and the test mark survive later games', () => {
  const now = new Date('2027-01-01T12:00:00Z');
  const first = buildEntry({ uid: 'u', gameId: 'madehere', score: 50, now, flags: { test: true, pinKm: 12.3 } });
  const later = buildEntry({ uid: 'u', gameId: 'staircase', score: 60, previous: first, now });
  assert.equal(later.madehere_km, 12.3);
  assert.equal(later.test, true);
});
