const test = require('node:test');
const assert = require('node:assert/strict');
const { submitScore } = require('../lib/scoreService');
const { createMemoryStore } = require('../lib/memoryStore');

const now = new Date('2026-12-02T12:00:00Z');
const daily = (over) => ({
  date: '2026-12-02', category_a: 'food', category_b: 'animal', score: 4200, mode: 'daily',
  request_id: 'req-1', ...over,
});

test('a guest round is added once and a repeat of the same request_id is a duplicate', async () => {
  const store = createMemoryStore();
  const a = await submitScore(store, daily({ request_id: 'g-1' }), now);
  const b = await submitScore(store, daily({ request_id: 'g-1' }), now);
  assert.deepEqual(a.body, { ok: true, added: 1 });
  assert.deepEqual(b.body, { ok: true, added: 0, duplicate: true });
});

test('a signed-in account gets one daily score per date, even with a new request_id', async () => {
  const store = createMemoryStore();
  const first = await submitScore(store, daily({ uid: 'acct-1', request_id: 'r-1' }), now);
  const second = await submitScore(store, daily({ uid: 'acct-1', request_id: 'r-2', score: 9999 }), now);
  assert.equal(first.body.added, 1);
  assert.equal(second.body.duplicate, true);
  assert.equal(store.docs.get('scores/entendre/acct-1/2026-12-02').score, 4200);
});

test('a different account on the same date is not blocked', async () => {
  const store = createMemoryStore();
  await submitScore(store, daily({ uid: 'acct-1', request_id: 'r-1' }), now);
  const other = await submitScore(store, daily({ uid: 'acct-2', request_id: 'r-2' }), now);
  assert.equal(other.body.added, 1);
});

test('signed-in archive rounds are not limited to one per day', async () => {
  const store = createMemoryStore();
  const a = await submitScore(store, daily({ uid: 'acct-1', mode: 'archive', request_id: 'a-1' }), now);
  const b = await submitScore(store, daily({ uid: 'acct-1', mode: 'archive', request_id: 'a-2' }), now);
  assert.equal(a.body.added, 1);
  assert.equal(b.body.added, 1);
});

test('rejects a missing request_id and an unknown game', async () => {
  const store = createMemoryStore();
  const noId = await submitScore(store, daily({ request_id: '' }), now);
  const badGame = await submitScore(store, { ...daily(), game_id: 'other' }, now);
  assert.equal(noId.status, 400);
  assert.equal(badGame.status, 400);
});

test('staircase daily scores write under scores/staircase', async () => {
  const store = createMemoryStore();
  const r = await submitScore(store, daily({
    game_id: 'staircase', category_a: 'flower', category_b: 'staircase', request_id: 's-1', score: 30,
  }), now);
  assert.equal(r.status, 200);
  assert.equal(store.docs.get('scores/staircase/rounds/s-1').score, 30);
  assert.ok(store.docs.get('stats/staircase/daily/2026-12-02_flower_staircase'));
});

test('rejects invalid scores before touching the store', async () => {
  const store = createMemoryStore();
  const r = await submitScore(store, daily({ score: -5 }), now);
  assert.equal(r.status, 400);
  assert.equal(store.docs.size, 0);
});
