const test = require('node:test');
const assert = require('node:assert');
const R = require('../lib/roundStart');

const chain = ['apple', 'eagle', 'eel', 'lemon', 'night', 'tiger', 'rose', 'egg', 'goat', 'tree'];

test('no recorded start, or a score sent impossibly soon, is refused', () => {
  assert.equal(R.timingError('staircase', { words: ['cat'] }, null, 1000), 'round start not recorded');
  assert.equal(R.timingError('word-chain', { chain }, 0, 2000), 'too fast');
  assert.equal(R.timingError('staircase', { words: ['abc', 'abcdefghij', 'abcdefghijkl'] }, 0, 500), 'too fast');
  assert.equal(R.timingError('madehere', { pins: [1, 2, 3, 4, 5] }, 0, 3000), 'too fast');
});

test('real play passes, including a full timed round and an early finish on a slow connection', () => {
  assert.equal(R.timingError('word-chain', { chain }, 0, 62000), null);
  assert.equal(R.timingError('word-chain', { chain: ['apple'] }, 0, 1500), null);
  assert.equal(R.timingError('staircase', { words: [] }, 0, 100), null);
  assert.equal(R.timingError('madehere', { pins: [1, 2, 3, 4, 5] }, 0, 20000), null);
  assert.equal(R.timingError('madehere', { pins: [1] }, 0, 86400000), null, 'MadeHere is not timed');
});

test('a timed round posted long after it started is refused', () => {
  assert.equal(R.timingError('staircase', { words: ['cat'] }, 0, 301000), 'too late');
  assert.equal(R.timingError('word-chain', { chain: ['apple'] }, 0, 299000), null);
});

test('the first start wins', async () => {
  const docs = new Map();
  const db = { doc: (p) => ({
    create: async (v) => { if (docs.has(p)) throw Object.assign(new Error('exists'), { code: 6 }); docs.set(p, v); },
    get: async () => ({ exists: docs.has(p), data: () => docs.get(p) }),
  }) };
  await R.recordStart(db, 'staircase', '2026-12-26', 'u', new Date(1000));
  await R.recordStart(db, 'staircase', '2026-12-26', 'u', new Date(9000));
  assert.equal(await R.startedAt(db, 'staircase', '2026-12-26', 'u'), 1000);
  assert.equal(await R.startedAt(db, 'staircase', '2026-12-26', 'other'), null);
});

test('archived games are marked so their score posts are refused', () => {
  const { isArchived } = require('../lib/games');
  for (const id of ['entendre', 'gallery', 'which-first', 'stock']) assert.ok(isArchived(id), id);
  for (const id of ['staircase', 'word-chain', 'madehere', 'orderup', 'breach', 'nope']) assert.ok(!isArchived(id), id);
});
