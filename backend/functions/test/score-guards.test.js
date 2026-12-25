const test = require('node:test');
const assert = require('node:assert');
const { submitScore } = require('../lib/scoreService');
const { createMemoryStore } = require('../lib/memoryStore');

const now = new Date('2026-12-25T18:00:00Z');
const post = (over) => submitScore(createMemoryStore(), {
  game_id: 'word-chain', date: '2026-12-25', category_a: 'word chain', category_b: 'daily',
  score: 500, mode: 'daily', request_id: 'r', ...over,
}, now);

test('a score above the game ceiling is refused', async () => {
  assert.strictEqual((await post({ score: 100000 })).status, 400);
  assert.strictEqual((await post({ game_id: 'staircase', score: 901 })).status, 400);
  assert.strictEqual((await post({ game_id: 'madehere', score: 201 })).status, 400);
  assert.strictEqual((await post({ game_id: 'madehere', score: 200 })).status, 200);
});

test('a daily score must be dated within a day of the game day', async () => {
  assert.strictEqual((await post({ date: '2030-01-01' })).status, 400);
  assert.strictEqual((await post({ date: '9999-99-99' })).status, 400);
  assert.strictEqual((await post({ date: '2026-12-24' })).status, 200);
  assert.strictEqual((await post({ date: '2026-12-26' })).status, 200);
});
