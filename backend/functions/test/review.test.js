const test = require('node:test');
const assert = require('node:assert/strict');
const { intake, DAILY_CAP } = require('../lib/intake');
const { decideReview, undoReview } = require('../lib/reviewService');

const now = new Date('2026-12-02T12:00:00Z');

function memIntake({ known = {}, banned = [], pending = [] } = {}) {
  const caps = {};
  const reviews = [];
  return {
    reviews, caps,
    async getCap(k, d) { return caps[`${k}_${d}`] || 0; },
    async addCap(k, d, n) { caps[`${k}_${d}`] = (caps[`${k}_${d}`] || 0) + n; },
    async knownWithCategories(w, cats) { return (known[w] || []).length > 0 && cats.split(',').every((c) => known[w].includes(c)); },
    async isBanned(w) { return banned.includes(w); },
    async hasPendingReview(w) { return pending.includes(w); },
    async writeReviews(rows) { reviews.push(...rows); },
  };
}

test('intake adds valid words and skips invalid, known, banned, and pending ones', async () => {
  const store = memIntake({ known: { apple: ['fruit'] }, banned: ['spam'], pending: ['pear'] });
  const r = await intake(store, {
    deviceKey: 'dev1', date: '2026-12-02', now,
    items: [
      { word: 'acura', categories: 'brand' },
      { word: 'apple', categories: 'fruit' },
      { word: 'spam', categories: 'food' },
      { word: 'pear', categories: 'fruit' },
      { word: 'a', categories: 'food' },
      { word: 'x1', categories: 'food' },
      { word: 'bread', categories: '' },
      { word: 'apple', categories: 'brand' },
    ],
  });
  assert.equal(r.body.added, 2);
  assert.equal(r.body.skipped, 6);
  assert.deepEqual(store.reviews.map((x) => x.word), ['acura', 'apple']);
  assert.deepEqual(store.reviews.map((x) => x.game), ['entendre', 'entendre']);
});

test('intake tags reviews by game so admin queues can split', async () => {
  const store = memIntake();
  const r = await intake(store, {
    deviceKey: 'dev1', date: '2026-12-02', now,
    items: [
      { word: 'rose', categories: 'flower', game: 'staircase' },
      { word: 'acura', categories: 'brand' },
      { word: 'daisy', categories: 'flower', game_id: 'staircase' },
      { word: 'other', categories: 'food', game: 'unknown' },
      { word: 'zebra', categories: 'word-chain:z', game: 'word-chain' },
    ],
  });
  assert.equal(r.body.added, 5);
  assert.deepEqual(store.reviews.map((x) => [x.word, x.game]), [
    ['rose', 'staircase'],
    ['acura', 'entendre'],
    ['daisy', 'staircase'],
    ['other', 'entendre'],
    ['zebra', 'word-chain'],
  ]);
});

test('a device is capped at the daily limit per UTC day', async () => {
  const store = memIntake();
  const letters = (i) => { let s = ''; let n = i; do { s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } while (n > 0); return 'zz' + s; };
  for (let b = 0; b < DAILY_CAP / 50; b++) {
    const items = Array.from({ length: 50 }, (_, i) => ({ word: letters(b * 50 + i), categories: 'food' }));
    await intake(store, { deviceKey: 'dev1', date: '2026-12-02', items, now });
  }
  const again = await intake(store, { deviceKey: 'dev1', date: '2026-12-02', items: [{ word: 'brand', categories: 'brand' }], now });
  assert.equal(again.status, 429);
  const nextDay = await intake(store, { deviceKey: 'dev1', date: '2026-12-03', items: [{ word: 'brand', categories: 'brand' }], now });
  assert.equal(nextDay.body.added, 1);
  assert.equal(DAILY_CAP, 200);
});

function memDecision({ review, tree = [], words = {}, banned = {} }) {
  const state = { review: { ...review }, words: { ...words }, banned: { ...banned }, tree };
  return {
    state,
    async getReview() { return state.review; },
    async loadTree() { return state.tree; },
    async getWords(forms) { const out = {}; forms.forEach((f) => { if (state.words[f]) out[f] = state.words[f]; }); return out; },
    async getBanned(w) { return !!state.banned[w]; },
    async setWord(w, d) { state.words[w] = d; },
    async setBanned(w) { state.banned[w] = true; },
    async clearBanned(w) { delete state.banned[w]; },
    async deleteWord(w) { delete state.words[w]; },
    async updateReview(id, d) { Object.assign(state.review, d); },
  };
}

const tree = [['starts with letter', '', ''], ['', 'starts with a', ''], ['', 'brand', ''], ['', 'food', ''], ['', 'fruit', '']];

test('an approved word is written with its ancestors and the review is marked done', async () => {
  const store = memDecision({ review: { word: 'acura', status: 'approve', category_to_add: 'brand' }, tree });
  const r = await decideReview(store, 'r1', now);
  assert.equal(r.result, 'approved');
  assert.equal(store.state.review.status, 'done');
  assert.equal(store.state.words.acura.type, 'brand');
});

test('an unknown category sends the review back to pending with needs_fix', async () => {
  const store = memDecision({ review: { word: 'apple', status: 'approve', category_to_add: 'frutt' }, tree });
  const r = await decideReview(store, 'r2', now);
  assert.equal(r.result, 'returned');
  assert.equal(store.state.review.status, 'pending');
  assert.equal(store.state.review.needs_fix, true);
  assert.equal(store.state.words.apple, undefined);
});

test('a reject bans the word and does not write it', async () => {
  const store = memDecision({ review: { word: 'spam', status: 'reject', category_to_add: '' }, tree });
  const r = await decideReview(store, 'r3', now);
  assert.equal(r.result, 'rejected');
  assert.equal(store.state.banned.spam, true);
});

test('a review still pending is ignored', async () => {
  const store = memDecision({ review: { word: 'pear', status: 'pending' }, tree });
  const r = await decideReview(store, 'r4', now);
  assert.equal(r.handled, false);
});

test('decideReview is idempotent once the review is done', async () => {
  const store = memDecision({ review: { word: 'acura', status: 'done', decision: 'approve' }, tree });
  const r = await decideReview(store, 'r5', now);
  assert.equal(r.result, 'already_done');
});

test('unknown category return includes a reason for the admin UI', async () => {
  const store = memDecision({ review: { word: 'apple', status: 'approve', category_to_add: 'frutt' }, tree });
  const r = await decideReview(store, 'r6', now);
  assert.equal(r.result, 'returned');
  assert.match(r.reason, /unknown category: frutt/);
});

test('undo reverses an approve so the review is pending again', async () => {
  const store = memDecision({ review: { word: 'acura', status: 'approve', category_to_add: 'brand' }, tree });
  const r = await decideReview(store, 'r7', now);
  assert.equal(r.result, 'approved');
  assert.ok(store.state.words.acura);
  const u = await undoReview(store, 'r7');
  assert.equal(u.ok, true);
  assert.equal(store.state.review.status, 'pending');
  assert.equal(store.state.words.acura, undefined);
});

test('undo reverses a reject ban', async () => {
  const store = memDecision({ review: { word: 'spam', status: 'reject' }, tree });
  await decideReview(store, 'r8', now);
  assert.equal(store.state.banned.spam, true);
  const u = await undoReview(store, 'r8');
  assert.equal(u.ok, true);
  assert.equal(store.state.banned.spam, undefined);
  assert.equal(store.state.review.status, 'pending');
});
