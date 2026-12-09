const test = require('node:test');
const assert = require('node:assert/strict');
const {
  publicName, buildEntry, formatEntries, compareEntries, normalizeLimit,
  leaderboardEntryPath, otherGameScorePath,
} = require('../lib/leaderboardService');
const { submitScore } = require('../lib/scoreService');
const { createMemoryStore } = require('../lib/memoryStore');

const now = new Date('2026-12-09T12:00:00Z');

test('publicName keeps a first name and strips junk', () => {
  assert.equal(publicName('Alex Rivera'), 'Alex');
  assert.equal(publicName('  Marie-Claire  '), 'Marie-Claire');
  assert.equal(publicName(''), 'Player');
  assert.equal(publicName('!!!'), 'Player');
});

test('buildEntry merges the other game score into a cross-game row', () => {
  const row = buildEntry({
    uid: 'u1', name: 'Sam Lee', gameId: 'entendre', score: 4200, otherScore: 55, previous: null, now,
  });
  assert.deepEqual(row, {
    uid: 'u1', name: 'Sam', entendre: 4200, staircase: 55, total: 4255, updated_at: now,
  });
});

test('buildEntry keeps a previous name when none is supplied', () => {
  const row = buildEntry({
    uid: 'u1', name: '', gameId: 'staircase', score: 40, otherScore: 1000,
    previous: { name: 'Pat' }, now,
  });
  assert.equal(row.name, 'Pat');
  assert.equal(row.entendre, 1000);
  assert.equal(row.staircase, 40);
  assert.equal(row.total, 1040);
});

test('formatEntries ranks by combined total and hides uid', () => {
  const entries = formatEntries([
    { name: 'Bo', entendre: 100, staircase: null, total: 100 },
    { name: 'Ann', entendre: 50, staircase: 80, total: 130 },
    { name: 'Cy', entendre: 130, staircase: null, total: 130 },
  ], 10);
  assert.equal(entries[0].name, 'Ann');
  assert.equal(entries[0].rank, 1);
  assert.equal(entries[1].name, 'Cy');
  assert.equal(entries[2].total, 100);
  assert.equal(entries[0].uid, undefined);
});

test('normalizeLimit clamps to 1..50', () => {
  assert.equal(normalizeLimit(undefined), 20);
  assert.equal(normalizeLimit(3), 3);
  assert.equal(normalizeLimit(999), 50);
});

test('signed-in daily scores write a leaderboard entry and merge both games', async () => {
  const store = createMemoryStore();
  await submitScore(store, {
    game_id: 'entendre', date: '2026-12-09', category_a: 'food', category_b: 'animal',
    score: 4200, mode: 'daily', uid: 'acct-1', request_id: 'e-1', display_name: 'Alex Kim',
  }, now);
  assert.deepEqual(store.docs.get(leaderboardEntryPath('2026-12-09', 'acct-1')), {
    uid: 'acct-1', name: 'Alex', entendre: 4200, staircase: null, total: 4200, updated_at: now,
  });

  await submitScore(store, {
    game_id: 'staircase', date: '2026-12-09', category_a: 'flower', category_b: 'staircase',
    score: 70, mode: 'daily', uid: 'acct-1', request_id: 's-1', display_name: 'Alex Kim',
  }, now);
  assert.equal(store.docs.get(otherGameScorePath('staircase', 'acct-1', '2026-12-09')).score, 4200);
  assert.deepEqual(store.docs.get(leaderboardEntryPath('2026-12-09', 'acct-1')), {
    uid: 'acct-1', name: 'Alex', entendre: 4200, staircase: 70, total: 4270, updated_at: now,
  });
});

test('guest daily scores do not write a leaderboard entry', async () => {
  const store = createMemoryStore();
  await submitScore(store, {
    date: '2026-12-09', category_a: 'food', category_b: 'animal',
    score: 100, mode: 'daily', request_id: 'g-1',
  }, now);
  assert.equal(store.docs.has(leaderboardEntryPath('2026-12-09', 'undefined')), false);
  assert.equal([...store.docs.keys()].some((k) => k.startsWith('leaderboards/')), false);
});

test('compareEntries prefers more games when totals tie', () => {
  assert.ok(compareEntries(
    { total: 100, entendre: 100, staircase: null, name: 'A' },
    { total: 100, entendre: 50, staircase: 50, name: 'B' },
  ) > 0);
});
