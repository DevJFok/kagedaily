const test = require('node:test');
const assert = require('node:assert/strict');
const scoring = require('./scoring.js');

const dict = new Set(['apple', 'eel', 'lake', 'a', 'an', 'new', 'word']);

test('validateCandidate enforces chain start, dictionary, and duplicates', () => {
  const used = new Set();
  assert.equal(scoring.validateCandidate('apple', 'a', used, dict).ok, true);
  used.add('apple');
  assert.equal(scoring.validateCandidate('eel', 'e', used, dict).ok, true);
  used.add('eel');
  assert.equal(scoring.validateCandidate('zzz', 'z', used, dict).reason, 'unknown');
  assert.equal(scoring.validateCandidate('lake', 'x', used, dict).reason, 'chain');
  assert.equal(scoring.validateCandidate('apple', 'e', used, dict).reason, 'duplicate');
});

test('buildPlayDictionary keeps shared approved ∩ dictionary, drops bans and non-dict', async () => {
  const approved = new Set(['apple', 'aatrox', 'adidas', 'accents', 'spam']);
  const blocked = new Set(['spam']);
  const wordnetish = new Set(['apple', 'accent']); // accents passes via caller mock
  const isDict = (w) => w === 'accents' || wordnetish.has(w);
  const play = await scoring.buildPlayDictionary(approved, blocked, isDict);
  assert.equal(play.has('apple'), true);
  assert.equal(play.has('accents'), true);
  assert.equal(play.has('aatrox'), false, 'IP token not in dictionary filter');
  assert.equal(play.has('adidas'), false, 'brand not in dictionary filter');
  assert.equal(play.has('spam'), false, 'banned word excluded');
});

test('buildPlayDictionary without dictionary checker keeps approved minus bans', async () => {
  const play = await scoring.buildPlayDictionary(
    new Set(['oak', 'banned']),
    new Set(['banned']),
    null
  );
  assert.equal(play.has('oak'), true);
  assert.equal(play.has('banned'), false);
});

test('nextRequiredLetter uses daily letter then last letter of chain', () => {
  assert.equal(scoring.nextRequiredLetter([], 'q'), 'q');
  assert.equal(scoring.nextRequiredLetter(['apple'], 'a'), 'e');
  assert.equal(scoring.nextRequiredLetter(['apple', 'eel'], 'a'), 'l');
});

test('a word scores a point a letter', () => {
  const s = scoring.scoreFromChain(['apple', 'eagle', 'lake']);
  assert.equal(s.wordCount, 3);
  assert.equal(s.averageWordLength, 4.67);
  assert.equal(s.longestWordLength, 5);
  assert.equal(s.score, 14);
  assert.equal(scoring.scoreFromChain(Array(30).fill('elephant')).score, 100);
});

test('empty chain scores zero', () => {
  const s = scoring.scoreFromChain([]);
  assert.deepEqual(s, {
    base: 0,
    bonus: 0, themeBonus: 0, themeCount: 0,
    wordCount: 0,
    averageWordLength: 0,
    longestWordLength: 0,
    score: 0,
  });
});

test('an uncommon word earns 3 more', () => {
  const lists = { common: new Set(['cat', 'table']) };
  assert.equal(scoring.wordBonus('cat', lists).total, 0);
  assert.equal(scoring.wordBonus('tonic', lists).total, 3);
  const s = scoring.scoreFromChain(['cat', 'tonic'], 'c', lists);
  assert.equal(s.bonus, 3);
  assert.equal(s.score, 11);
});

test('scores are whole numbers and words are counted by length', () => {
  const chain = ['apple', 'engine', 'elephant', 'at'];
  assert.equal(Number.isInteger(scoring.scoreFromChain(chain).score), true);
  assert.deepEqual(scoring.lengthCounts(chain), { short: 2, mid: 1, long: 1 });
  assert.equal(scoring.shareText({ chain, dateLabel: 'Dec 24', score: 470, longest: 9, url: 'https://x/word-chain/' }),
    'Word Chain · Dec 24\n⬜ 2 · 🟨 1 · 🟩 1\n470 pts · 4 words · longest 9\nhttps://x/word-chain/');
});

test('two-letter words are never uncommon; unlisted long words are', () => {
  const lists = { common: new Set(['apple']) };
  assert.equal(scoring.wordBonus('at', lists).rarity, 0);
  assert.equal(scoring.wordBonus('apple', lists).rarity, 0);
  assert.equal(scoring.wordBonus('quokka', lists).rarity, 3);
});

test('a theme word counts its letters twice; a simple plural counts', () => {
  const has = (w) => w === 'eagle';
  const themed = (w) => scoring.isThemed(w, has);
  const chain = ['apple', 'eagle', 'engine'];
  assert.equal(scoring.scoreFromChain(chain, 'a', null).score, 16);
  const out = scoring.scoreFromChain(chain, 'a', null, themed);
  assert.equal(out.themeBonus, 5);
  assert.equal(out.score, 21);
  assert.equal(scoring.isThemed('eagles', has), true);
  assert.equal(scoring.isThemed('eagerly', has), false);
});
