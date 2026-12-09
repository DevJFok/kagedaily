const test = require('node:test');
const assert = require('node:assert/strict');
const {
  publicHandle, randomHandle, buildEntry, formatEntries, formatBoard, overallScore, dayMax,
  normalizeLimit, normalizeView, leaderboardEntryPath, otherGameScorePath, profilePath,
} = require('../lib/leaderboardService');
const { submitScore } = require('../lib/scoreService');
const { createMemoryStore } = require('../lib/memoryStore');

const now = new Date('2026-12-09T12:00:00Z');

test('publicHandle accepts chosen handles and rejects junk', () => {
  assert.equal(publicHandle('SwiftOtter12'), 'SwiftOtter12');
  assert.equal(publicHandle('ab'), '');
  assert.equal(publicHandle('1abc'), '');
  assert.equal(publicHandle('Alex Rivera'), '');
  assert.equal(publicHandle(''), '');
});

test('randomHandle returns a valid handle', () => {
  assert.equal(publicHandle(randomHandle(42)), randomHandle(42));
  assert.ok(publicHandle(randomHandle()));
});

test('buildEntry merges the other game and keeps a chosen handle', () => {
  const row = buildEntry({
    uid: 'u1', name: 'SamLee', gameId: 'entendre', score: 4200, otherScore: 55, previous: null, now,
  });
  assert.equal(row.name, 'SamLee');
  assert.equal(row.entendre, 4200);
  assert.equal(row.staircase, 55);
  assert.equal(row.total, 4255);
});

test('buildEntry prefers previous/profile handle when none is supplied', () => {
  const row = buildEntry({
    uid: 'u1', name: '', gameId: 'staircase', score: 40, otherScore: 1000,
    previous: null, profile: { handle: 'PatQuest' }, now,
  });
  assert.equal(row.name, 'PatQuest');
  assert.equal(row.entendre, 1000);
  assert.equal(row.staircase, 40);
});

test('overall equal-weight ranking ignores raw Entendre scale', () => {
  const docs = [
    { name: 'HiEnt', entendre: 9000, staircase: 10, total: 9010 },
    { name: 'Balanced', entendre: 4500, staircase: 50, total: 4550 },
    { name: 'HiStr', entendre: 1000, staircase: 100, total: 1100 },
  ];
  const maxE = dayMax(docs, 'entendre');
  const maxS = dayMax(docs, 'staircase');
  assert.equal(maxE, 9000);
  assert.equal(maxS, 100);
  // Balanced: 0.5 + 0.5 = 1.0; HiEnt: 1 + 0.1 = 1.1; HiStr: ~0.11 + 1 = 1.11
  assert.ok(overallScore(docs[2], maxE, maxS) > overallScore(docs[1], maxE, maxS));
  const ranked = formatEntries(docs, 10, 'overall');
  assert.equal(ranked[0].name, 'HiStr');
  assert.equal(ranked[1].name, 'HiEnt');
  assert.equal(ranked[2].name, 'Balanced');
  assert.equal(ranked[0].uid, undefined);
});

test('entendre and staircase views rank that game only', () => {
  const docs = [
    { name: 'AlphaOne', entendre: 100, staircase: 90 },
    { name: 'BetaTwo', entendre: 200, staircase: 10 },
    { name: 'ChiThree', entendre: null, staircase: 50 },
  ];
  const ent = formatEntries(docs, 10, 'entendre');
  assert.equal(ent.length, 2);
  assert.equal(ent[0].name, 'BetaTwo');
  assert.equal(ent[0].score, 200);
  const str = formatEntries(docs, 10, 'staircase');
  assert.equal(str[0].name, 'AlphaOne');
  assert.equal(str[0].score, 90);
});

test('normalizeLimit and normalizeView', () => {
  assert.equal(normalizeLimit(undefined), 20);
  assert.equal(normalizeLimit(999), 50);
  assert.equal(normalizeView('Staircase'), 'staircase');
  assert.equal(normalizeView('nope'), 'overall');
});

test('signed-in daily scores write a leaderboard entry, profile, and merge both games', async () => {
  const store = createMemoryStore();
  await submitScore(store, {
    game_id: 'entendre', date: '2026-12-09', category_a: 'food', category_b: 'animal',
    score: 4200, mode: 'daily', uid: 'acct-1', request_id: 'e-1', display_name: 'AlexKim',
  }, now);
  assert.deepEqual(store.docs.get(leaderboardEntryPath('2026-12-09', 'acct-1')), {
    uid: 'acct-1', name: 'AlexKim', entendre: 4200, staircase: null, total: 4200, updated_at: now,
  });
  assert.equal(store.docs.get(profilePath('acct-1')).handle, 'AlexKim');

  await submitScore(store, {
    game_id: 'staircase', date: '2026-12-09', category_a: 'flower', category_b: 'staircase',
    score: 70, mode: 'daily', uid: 'acct-1', request_id: 's-1', display_name: 'AlexKim',
  }, now);
  assert.equal(store.docs.get(otherGameScorePath('staircase', 'acct-1', '2026-12-09')).score, 4200);
  assert.deepEqual(store.docs.get(leaderboardEntryPath('2026-12-09', 'acct-1')), {
    uid: 'acct-1', name: 'AlexKim', entendre: 4200, staircase: 70, total: 4270, updated_at: now,
  });
});

test('anonymous daily uid also writes a leaderboard entry', async () => {
  const store = createMemoryStore();
  await submitScore(store, {
    date: '2026-12-09', category_a: 'food', category_b: 'animal',
    score: 100, mode: 'daily', uid: 'anon-1', request_id: 'a-1', display_name: 'QuietFox22',
  }, now);
  assert.equal(store.docs.get(leaderboardEntryPath('2026-12-09', 'anon-1')).name, 'QuietFox22');
});

test('guest daily scores without uid do not write a leaderboard entry', async () => {
  const store = createMemoryStore();
  await submitScore(store, {
    date: '2026-12-09', category_a: 'food', category_b: 'animal',
    score: 100, mode: 'daily', request_id: 'g-1',
  }, now);
  assert.equal([...store.docs.keys()].some((k) => k.startsWith('leaderboards/')), false);
});

test('formatBoard returns me with full-board rank outside the visible limit', () => {
  const docs = [];
  for (let i = 0; i < 5; i++) {
    docs.push({ uid: 'u' + i, name: 'Player' + i + 'x', entendre: 1000 - i * 10, staircase: 10 + i });
  }
  docs.push({ uid: 'me', name: 'MeHandle', entendre: 100, staircase: 1 });
  const board = formatBoard(docs, 3, 'entendre', 'me');
  assert.equal(board.entries.length, 3);
  assert.equal(board.me.name, 'MeHandle');
  assert.equal(board.me.rank, 6);
  assert.equal(board.me.score, 100);
  assert.equal(board.me.uid, undefined);
});

test('formatBoard me is null when uid has no row for that view', () => {
  const docs = [
    { uid: 'u1', name: 'OnlyEnt', entendre: 50, staircase: null },
  ];
  const board = formatBoard(docs, 10, 'staircase', 'u1');
  assert.equal(board.me, null);
  assert.equal(board.entries.length, 0);
});
