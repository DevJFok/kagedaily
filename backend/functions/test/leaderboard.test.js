const test = require('node:test');
const assert = require('node:assert/strict');
const {
  GAMES, gamesFor, publicHandle, randomHandle, buildEntry, formatEntries, formatBoard, overallScore, dayMax,
  dayMaxes, normalizeLimit, normalizeView, leaderboardEntryPath, otherGameScorePath, profilePath,
  gameScorePath, rankAll,
} = require('../lib/leaderboardService');
const { submitScore } = require('../lib/scoreService');
const { createMemoryStore } = require('../lib/memoryStore');

const now = new Date('2026-12-09T12:00:00Z');

test('GAMES lists every homepage daily game', () => {
  assert.deepEqual(GAMES, ['entendre', 'staircase', 'gallery', 'which-first', 'word-chain']);
});

test('MadeHere joins the leaderboard on both projects', () => {
  assert.deepEqual(gamesFor({ GCLOUD_PROJECT: 'kagedaily' }), GAMES.concat(['madehere', 'orderup', 'stock']));
  assert.deepEqual(gamesFor({}), GAMES.concat(['madehere']));
  assert.deepEqual(
    gamesFor({ GCLOUD_PROJECT: 'swift-implement-516522-s8' }),
    GAMES.concat(['madehere', 'orderup', 'breach', 'stock']),
  );
});

test('publicHandle accepts chosen handles and rejects junk', () => {
  assert.equal(publicHandle('SwiftOtter12'), 'SwiftOtter12');
  assert.equal(publicHandle('ab'), '');
  assert.equal(publicHandle('1abc'), '1abc'); // no start-with-a-letter rule
  assert.equal(publicHandle('Alex Rivera'), '');
  assert.equal(publicHandle(''), '');
});

test('randomHandle returns a valid handle', () => {
  assert.equal(publicHandle(randomHandle(42)), randomHandle(42));
  assert.ok(publicHandle(randomHandle()));
});

test('buildEntry merges other games and keeps a chosen handle', () => {
  const row = buildEntry({
    uid: 'u1', name: 'SamLee', gameId: 'entendre', score: 4200,
    otherScores: { staircase: 55, gallery: 900, 'which-first': null, 'word-chain': 12 },
    previous: null, now,
  });
  assert.equal(row.name, 'SamLee');
  assert.equal(row.entendre, 4200);
  assert.equal(row.staircase, 55);
  assert.equal(row.gallery, 900);
  assert.equal(row['which-first'], null);
  assert.equal(row['word-chain'], 12);
  assert.equal(row.total, 4200 + 55 + 900 + 12);
});

test('buildEntry prefers previous/profile handle when none is supplied', () => {
  const row = buildEntry({
    uid: 'u1', name: '', gameId: 'staircase', score: 40,
    otherScores: { entendre: 1000 },
    previous: null, profile: { handle: 'PatQuest' }, now,
  });
  assert.equal(row.name, 'PatQuest');
  assert.equal(row.entendre, 1000);
  assert.equal(row.staircase, 40);
});

test('buildEntry keeps previous scores when other score docs are missing', () => {
  const row = buildEntry({
    uid: 'u1', name: 'KeepMe', gameId: 'gallery', score: 1500,
    otherScores: { entendre: null, staircase: null },
    previous: { entendre: 200, staircase: 30, gallery: 100, 'which-first': 400, 'word-chain': null },
    now,
  });
  assert.equal(row.gallery, 1500);
  assert.equal(row.entendre, 200);
  assert.equal(row.staircase, 30);
  assert.equal(row['which-first'], 400);
});

test('overall equal-weight ranking ignores raw Word Chain scale', () => {
  const docs = [
    { name: 'HiEnt', 'word-chain': 90, staircase: 10, total: 100 },
    { name: 'Balanced', 'word-chain': 45, staircase: 50, total: 95 },
    { name: 'HiStr', 'word-chain': 11, staircase: 100, total: 111 },
  ];
  const maxes = dayMaxes(docs);
  // Each game counts its own score out of 100: HiStr 111, HiEnt 100, Balanced 95.
  assert.ok(overallScore(docs[2], maxes) > overallScore(docs[1], maxes));
  const ranked = formatEntries(docs, 10, 'overall');
  assert.deepEqual(ranked.map((r) => r.name), ['HiStr', 'HiEnt', 'Balanced']);
  assert.equal(ranked[0].uid, undefined);
});

test('a tie goes to whoever got there first', () => {
  const rows = [{ name: 'Late', madehere: 100, madehere_at: 2000 }, { name: 'Early', madehere: 100, madehere_at: 1000 }];
  assert.deepEqual(rankAll(rows, 'madehere').map((r) => r.name), ['Early', 'Late']);
  assert.deepEqual(rankAll(rows, 'overall').map((r) => r.name), ['Early', 'Late']);
});

test('per-game views rank that game only', () => {
  const docs = [
    { name: 'AlphaOne', 'word-chain': 100, staircase: 90, madehere: 50 },
    { name: 'BetaTwo', 'word-chain': 200, staircase: 10, madehere: null },
    { name: 'ChiThree', 'word-chain': null, staircase: 50, madehere: 180 },
  ];
  const ent = formatEntries(docs, 10, 'word-chain');
  assert.equal(ent.length, 2);
  assert.equal(ent[0].name, 'BetaTwo');
  assert.equal(ent[0].score, 200);
  const str = formatEntries(docs, 10, 'staircase');
  assert.equal(str[0].name, 'AlphaOne');
  assert.equal(str[0].score, 90);
  const gal = formatEntries(docs, 10, 'madehere');
  assert.equal(gal[0].name, 'ChiThree');
  assert.equal(gal[0].score, 180);
});

test('normalizeLimit and normalizeView', () => {
  assert.equal(normalizeLimit(undefined), 20);
  assert.equal(normalizeLimit(999), 500);
  assert.equal(normalizeView('Staircase'), 'staircase');
  assert.equal(normalizeView('madehere'), 'madehere');
  assert.equal(normalizeView('word-chain'), 'word-chain');
  assert.equal(normalizeView('nope'), 'overall');
  // Archived games are no longer board views.
  assert.equal(normalizeView('which-first'), 'overall');
  assert.equal(normalizeView('entendre'), 'overall');
});

test('signed-in daily scores write a leaderboard entry, profile, and merge games', async () => {
  const store = createMemoryStore();
  await submitScore(store, {
    game_id: 'entendre', date: '2026-12-09', category_a: 'food', category_b: 'animal',
    score: 4200, mode: 'daily', uid: 'acct-1', request_id: 'e-1', display_name: 'AlexKim',
  }, now);
  assert.deepEqual(store.docs.get(leaderboardEntryPath('2026-12-09', 'acct-1')), {
    uid: 'acct-1', name: 'AlexKim',
    entendre: 4200, staircase: null, gallery: null, 'which-first': null, 'word-chain': null, madehere: null,
    entendre_at: now.getTime(),
    total: 4200, updated_at: now,
  });
  assert.equal(store.docs.get(profilePath('acct-1')).handle, 'AlexKim');

  await submitScore(store, {
    game_id: 'staircase', date: '2026-12-09', category_a: 'flower', category_b: 'staircase',
    score: 70, mode: 'daily', uid: 'acct-1', request_id: 's-1', display_name: 'AlexKim',
  }, now);
  assert.equal(store.docs.get(otherGameScorePath('staircase', 'acct-1', '2026-12-09')).score, 4200);
  assert.deepEqual(store.docs.get(leaderboardEntryPath('2026-12-09', 'acct-1')), {
    uid: 'acct-1', name: 'AlexKim',
    entendre: 4200, staircase: 70, gallery: null, 'which-first': null, 'word-chain': null, madehere: null,
    entendre_at: now.getTime(), staircase_at: now.getTime(),
    total: 4270, updated_at: now,
  });

  await submitScore(store, {
    game_id: 'gallery', date: '2026-12-09', category_a: 'president', category_b: 'gallery',
    score: 1600, mode: 'daily', uid: 'acct-1', request_id: 'g-1', display_name: 'AlexKim',
  }, now);
  await submitScore(store, {
    game_id: 'which-first', date: '2026-12-09', category_a: 'inventors', category_b: 'which first',
    score: 700, mode: 'daily', uid: 'acct-1', request_id: 'w-1', display_name: 'AlexKim',
  }, now);
  await submitScore(store, {
    game_id: 'word-chain', date: '2026-12-09', category_a: 'q', category_b: 'word chain',
    score: 42, mode: 'daily', uid: 'acct-1', request_id: 'c-1', display_name: 'AlexKim',
  }, now);
  assert.equal(store.docs.get(gameScorePath('gallery', 'acct-1', '2026-12-09')).score, 1600);
  assert.deepEqual(store.docs.get(leaderboardEntryPath('2026-12-09', 'acct-1')), {
    uid: 'acct-1', name: 'AlexKim',
    entendre: 4200, staircase: 70, gallery: 1600, 'which-first': 700, 'word-chain': 42, madehere: null,
    entendre_at: now.getTime(), staircase_at: now.getTime(), gallery_at: now.getTime(), 'which-first_at': now.getTime(), 'word-chain_at': now.getTime(),
    total: 4200 + 70 + 1600 + 700 + 42, updated_at: now,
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
    docs.push({ uid: 'u' + i, name: 'Player' + i + 'x', 'word-chain': 1000 - i * 10, staircase: 10 + i });
  }
  docs.push({ uid: 'me', name: 'MeHandle', 'word-chain': 100, staircase: 1 });
  const board = formatBoard(docs, 3, 'word-chain', 'me');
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

test('dayMax still works for a single field', () => {
  assert.equal(dayMax([{ entendre: 3 }, { entendre: 9 }], 'entendre'), 9);
});

test('MadeHere rows saved on the old scale are ranked on the 100-point scale', () => {
  const rows = rankAll([{ name: 'Old', madehere: 13100 }, { name: 'New', madehere: 80 }], 'madehere');
  assert.deepEqual(rows.map((r) => [r.name, r.score]), [['New', 80], ['Old', 50]]);
});

test('each game is worth 0-100 against its par', () => {
  const { gamePoints } = require('../lib/leaderboardService');
  assert.equal(gamePoints(8, 8, 100), 8); // the day's best no longer earns full marks below par
  assert.equal(gamePoints(70, 70, 100), 70);
  assert.equal(gamePoints(1247, 1247, 900), 100);
  assert.equal(gamePoints(72, 1247, 100), 72);
  assert.equal(gamePoints(0, 0, 100), 0);
  assert.equal(gamePoints(null, 50, 100), 0);
});

test('the labels the games post scores under pass score validation', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { isValidCategoryName } = require('../lib/validateScore');
  const src = fs.readFileSync(path.join(__dirname, '../../../madehere/app.js'), 'utf8');
  const [, a, b] = src.match(/game: 'madehere', date: state\.date, a: '([^']+)', b: '([^']+)'/);
  assert.ok(isValidCategoryName(a), a);
  assert.ok(isValidCategoryName(b), b);
});

test('rows from the changeover day keep their rank on the 100-point scale', () => {
  const rows = rankAll([
    { name: 'OldChain', 'word-chain': 450 },
    { name: 'NewChain', 'word-chain': 60, 'word-chain_at': 5 },
  ], 'word-chain', '2026-12-28');
  assert.deepEqual(rows.map((r) => [r.name, r.score]), [['NewChain', 60], ['OldChain', 50]]);
  assert.equal(rankAll([{ name: 'Later', madehere: 90 }], 'madehere', '2026-12-29')[0].score, 90);
});
