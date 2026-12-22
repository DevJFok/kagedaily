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

test('gallery which-first and word-chain daily scores are accepted', async () => {
  const store = createMemoryStore();
  const gal = await submitScore(store, daily({
    game_id: 'gallery', category_a: 'president', category_b: 'gallery',
    request_id: 'gal-1', score: 1600, uid: 'acct-g',
  }), now);
  const wf = await submitScore(store, daily({
    game_id: 'which-first', category_a: 'inventors', category_b: 'which first',
    request_id: 'wf-1', score: 700, uid: 'acct-g',
  }), now);
  const wc = await submitScore(store, daily({
    game_id: 'word-chain', category_a: 'q', category_b: 'word chain',
    request_id: 'wc-1', score: 42, uid: 'acct-g',
  }), now);
  assert.equal(gal.status, 200);
  assert.equal(wf.status, 200);
  assert.equal(wc.status, 200);
  assert.equal(store.docs.get('scores/gallery/acct-g/2026-12-02').score, 1600);
  assert.equal(store.docs.get('scores/which-first/acct-g/2026-12-02').score, 700);
  assert.equal(store.docs.get('scores/word-chain/acct-g/2026-12-02').score, 42);
  const board = store.docs.get('leaderboards/2026-12-02/players/acct-g');
  assert.equal(board.gallery, 1600);
  assert.equal(board['which-first'], 700);
  assert.equal(board['word-chain'], 42);
});

test('MadeHere daily scores are accepted only in the staging project', async () => {
  const store = createMemoryStore();
  const body = daily({
    game_id: 'madehere', category_a: 'madehere', category_b: 'daily',
    request_id: 'mh-1', score: 16494, uid: 'acct-m',
  });
  const denied = await submitScore(store, body, now);
  assert.equal(denied.status, 400);
  assert.equal(store.docs.size, 0);

  const previous = process.env.GCLOUD_PROJECT;
  process.env.GCLOUD_PROJECT = 'swift-implement-516522-s8';
  try {
    const accepted = await submitScore(store, body, now);
    assert.equal(accepted.status, 200);
    assert.equal(store.docs.get('scores/madehere/acct-m/2026-12-02').score, 16494);
    assert.equal(store.docs.get('leaderboards/2026-12-02/players/acct-m').madehere, 16494);
  } finally {
    if (previous === undefined) delete process.env.GCLOUD_PROJECT;
    else process.env.GCLOUD_PROJECT = previous;
  }
});

test('rejects invalid scores before touching the store', async () => {
  const store = createMemoryStore();
  const r = await submitScore(store, daily({ score: -5 }), now);
  assert.equal(r.status, 400);
  assert.equal(store.docs.size, 0);
});
