const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { verifyScore } = require('../lib/verifyScore');

const root = path.join(__dirname, '../../..');
const shared = path.join(__dirname, '../shared');

test('the server scores with the same rules and word lists as the games', () => {
  [['madehere/scoring.js', 'madehere-scoring.js'], ['staircase/scoring.js', 'staircase-scoring.js'],
    ['word-chain/scoring.js', 'word-chain-scoring.js'], ['word-chain/daily.js', 'word-chain-daily.js'],
    ['staircase/daily.js', 'staircase-daily.js'],
    ['word-chain/extra-words.js', 'word-chain-extra.js'], ['staircase/common.txt', 'common.txt'],
    ['word-chain/uncommon.txt', 'uncommon.txt']].forEach(([game, copy]) => {
    assert.ok(fs.readFileSync(path.join(root, game)).equals(fs.readFileSync(path.join(shared, copy))), copy);
  });
});

const site = { lat: 48.2, lon: 16.37, city: 'Vienna', country: 'Austria', continent: 'Europe' };
const words = { red: ['color'], blue: ['color'], crimson: ['color'], cat: ['animal'], car: [], rat: [], tiger: [] };
const deps = (schedule = {}) => ({
  madeHerePins: async () => ({ a: { lat: 48.2, lon: 16.37 }, b: { lat: 48.2, lon: 16.37 } }),
  madeHereDay: async (date) => (date === '2026-12-25' ? { products: [{ id: 'a', locations: [site] }, { id: 'b', locations: [site] }] } : null),
  word: async (w) => (w in words ? { categories: words[w] } : null),
  scheduled: async (game) => schedule[game] || '',
});
const post = (game_id, extra) => ({ game_id, mode: 'daily', date: '2026-12-25', category_a: 'x', category_b: 'y', score: 99999, uid: 'u1', ...extra });

test('MadeHere counts only pins the server recorded, at the recorded place', async () => {
  const guess = { id: 'a', lat: 48.2, lon: 16.37 };
  const far = await verifyScore(post('madehere', { proof: { pins: [guess] } }), { ...deps(), madeHerePins: async () => ({ a: { lat: -40, lon: -70 } }) });
  const none = await verifyScore(post('madehere', { proof: { pins: [guess] } }), { ...deps(), madeHerePins: async () => ({}) });
  assert.ok(far.body.score < 20);
  assert.strictEqual(none.ok, false);
});

test('MadeHere is scored from the pins, each product once', async () => {
  const pin = { id: 'a', lat: 48.2, lon: 16.37 };
  const out = await verifyScore(post('madehere', { proof: { pins: [pin, pin, { id: 'zzz', lat: 1, lon: 1 }, { id: 'b', lat: 'x' }] } }), deps());
  assert.strictEqual(out.body.score, 20);
  assert.strictEqual(out.body.category_b, 'dailyplus');
});

test('Staircase counts only words in the category, one per step', async () => {
  const out = await verifyScore(post('staircase', { category_a: 'color', proof: { words: ['red', 'cat', 'blue', 'crimson', 'red', 'nonsense'] } }), deps());
  // red, blue, crimson: three common words, 8 each.
  assert.strictEqual(out.body.score, 24);
});

test('Staircase refuses a category other than the scheduled one', async () => {
  const out = await verifyScore(post('staircase', { category_a: 'animal', proof: { words: ['cat'] } }), deps({ staircase: 'color' }));
  assert.strictEqual(out.error, 'wrong category');
});

test('Word Chain follows the links and ignores unknown words', async () => {
  const d = deps({ 'word-chain': 'c' });
  const good = await verifyScore(post('word-chain', { proof: { chain: ['car', 'rat', 'tiger'] } }), d);
  const broken = await verifyScore(post('word-chain', { proof: { chain: ['car', 'tiger', 'rat'] } }), d);
  const invented = await verifyScore(post('word-chain', { proof: { chain: ['cqqqqqqqqr'] } }), d);
  assert.strictEqual(good.body.score, 11);
  assert.strictEqual(broken.body.score, 3);
  assert.strictEqual(invented.body.score, 0);
  assert.strictEqual(good.body.category_a, 'c');
});

test('a bare number is refused, and only daily rounds are taken', async () => {
  assert.strictEqual((await verifyScore(post('word-chain'), deps())).ok, false);
  assert.strictEqual((await verifyScore(post('staircase', { mode: 'endless', proof: { words: [] } }), deps())).ok, false);
});

test('other games pass through unchanged', async () => {
  const body = post('entendre');
  assert.strictEqual((await verifyScore(body, deps())).body, body);
});
