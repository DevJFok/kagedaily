const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const B = require('../lib/breachService');
const { createBreachStore } = require('../lib/breachStore');

// Made up for these tests only: real days are added through the admin page and never committed.
const SET = () => ({
  id: 'test-day', status: 'approved', target: 'Test Person', clues: ['one', 'two', 'three'], answer: 'MAPLE42!',
  defend: {
    theme: 'Test theme',
    words: ['ALPHA', 'BRAVO', 'DELTA', 'HOTEL', 'INDIA', 'ROMEO', 'TANGO', 'OSCAR', 'SIERRA', 'YANKE', 'LIMAS', 'KILOS'].map((w) => w.slice(0, 5)),
    word_weights: [2, 40, 3, 5, 2, 9, 1, 30, 4, 2, 6, 1],
    number_weights: [2, 30, 8, 9, 3, 4, 3, 40, 2, 2],
    symbol_weights: [50, 10, 12, 8, 2, 3, 6, 9, 3, 1],
  },
});
const DAY = () => B.buildDay(B.checkSet(SET()).set, '2027-01-05');
const code = (word, number, a, b) => [word, 100 + number, 200 + a, 200 + b];

test('a guess is one word, two digits and one symbol in any order', () => {
  assert.deepEqual(B.parseGuess(' maple42! '), { order: ['word', 'number', 'symbol'], word: 'MAPLE', number: '42', symbol: '!' });
  assert.deepEqual(B.parseGuess('#07cat').order, ['symbol', 'number', 'word']);
  for (const bad of ['', 'MAPLE', 'MAPLE4!', 'MAPLE421!', 'MAPLE42', 'MAPLE42!!', 'MAPLE 42!', 'A1B2!', 'CAT42é', 'X'.repeat(18) + '42!', null]) {
    assert.equal(B.parseGuess(bad), null, String(bad));
  }
});

test('marks say which parts are right and which way the number lies', () => {
  const answer = B.parseGuess('MAPLE42!');
  assert.deepEqual(B.markGuess(answer, B.parseGuess('maple42!')), { word: true, number: 'right', symbol: true, order: true });
  assert.deepEqual(B.markGuess(answer, B.parseGuess('!10oak')), { word: false, number: 'higher', symbol: true, order: false });
  assert.equal(B.markGuess(answer, B.parseGuess('MAPLE99#')).number, 'lower');
});

test('crack points fall with each guess and are nothing when it is never cracked', () => {
  const miss = { word: false, number: 'higher', symbol: false, order: false };
  const hit = { word: true, number: 'right', symbol: true, order: true };
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => B.crackPoints(Array(n).fill(miss).concat(hit))), [200, 170, 140, 110, 80, 50]);
  assert.equal(B.crackPoints(Array(6).fill(miss)), 0);
  assert.equal(B.crackOver(Array(5).fill(miss)), false);
  assert.equal(B.crackOver(Array(6).fill(miss)), true);
});

test('every defend code has its own number and either symbol order is the same order', () => {
  const day = DAY();
  assert.equal(B.totalCodes(day), 144000);
  for (const i of [0, 1, 999, 70000, 143999]) assert.equal(B.indexOf(day, B.codeAt(day, i)), i);
  assert.ok(B.validCode(day, code(0, 1, 2, 3)));
  assert.ok(B.validCode(day, [200, 0, 101, 201]));
  for (const bad of [[0, 101, 200], [0, 1, 200, 201], [12, 101, 200, 201], [0, 101, 200, 300], 'x', null]) assert.equal(B.validCode(day, bad), false);
});

test('the obvious code is found early, an unusual one late, and points run from 0 to 200', () => {
  const day = DAY();
  const obvious = B.score(day, {}, code(1, 7, 0, 0));
  const unusual = B.score(day, {}, [209, 108, 6, 204]);
  assert.ok(obvious.rank < 5 && obvious.points <= 1, String(obvious.rank));
  assert.ok(unusual.points > 150 && unusual.points <= 200, String(unusual.points));
});

test('a chip is not worth more for being first in the list', () => {
  const day = DAY();
  assert.ok(B.score(day, {}, code(1, 7, 0, 0)).rank < B.score(day, {}, code(0, 0, 0, 0)).rank);
});

test('reasons name the obvious picks, and copying another player moves a code up', () => {
  const day = DAY();
  const why = B.reasons(day, {}, code(1, 7, 0, 0));
  assert.match(why.join(' '), /order people use most/);
  assert.match(why.join(' '), /BRAVO is an obvious word/);
  assert.equal(why.length, 3);
  const rare = [209, 108, 6, 204];
  assert.match(B.reasons(day, {}, rare)[0], /dig for it/);
  const counts = B.addCode({}, rare);
  assert.ok(B.score(day, counts, rare).rank < B.score(day, {}, rare).rank);
  assert.match(B.reasons(day, counts, rare).join(' '), /Someone else/);
});

test('the admin check accepts a good day and says what is wrong with a bad one', () => {
  assert.ok(B.checkSet(SET()).ok);
  const bad = (change) => { const s = SET(); change(s); return B.checkSet(s).error; };
  assert.match(bad((s) => { s.clues = ['one']; }), /clues/);
  assert.match(bad((s) => { s.answer = 'MAPLE!'; }), /answer/);
  assert.match(bad((s) => { s.answer = 'MAPLE42^'; }), /symbol/);
  assert.match(bad((s) => { s.defend.words[0] = 'TOOLONG'; }), /5 letters/);
  assert.match(bad((s) => { s.defend.number_weights = [1]; }), /number weights/);
});

test('the browser never gets the answer, the weights or the defend round before cracking is over', () => {
  const day = DAY();
  const first = B.view(day, { guesses: [] });
  const text = JSON.stringify(first);
  assert.equal(first.phase, 'crack');
  assert.equal(first.defend, null);
  for (const secret of ['MAPLE', 'weights', 'Test theme', 'ALPHA']) assert.ok(!text.includes(secret), secret);
  const miss = { word: false, number: 'higher', symbol: false, order: false };
  const later = B.view(day, { guesses: Array(6).fill(miss) });
  assert.equal(later.phase, 'defend');
  assert.ok(!JSON.stringify(later).includes('MAPLE'));
  assert.ok(!JSON.stringify(later).includes('weights'));
  const words = later.defend.trays[0].chips;
  assert.equal(words.length, 12);
  assert.notDeepEqual(words.map((c) => c.token), [...Array(12).keys()], 'chips are shuffled');
  words.forEach((c) => assert.equal(c.text, day.defend.words[c.token]));
});

// A tiny stand-in for Firestore.
function fakeDb() {
  const docs = new Map();
  const snap = (p) => ({ exists: docs.has(p), data: () => structuredClone(docs.get(p)), id: p.split('/').pop() });
  const doc = (p) => ({ path: p, get: async () => snap(p), set: async (v, o) => { docs.set(p, o && o.merge ? { ...docs.get(p), ...v } : v); }, delete: async () => docs.delete(p) });
  return {
    docs,
    doc,
    collection: (name) => ({ get: async () => ({ docs: [...docs.keys()].filter((k) => k.startsWith(name + '/')).map(snap) }) }),
    runTransaction: async (fn) => fn({ get: async (r) => snap(r.path), set: (r, v) => docs.set(r.path, v) }),
  };
}

test('one run: marks are stored but never the typed text, then one locked code', async () => {
  const db = fakeDb();
  const store = createBreachStore(db);
  assert.equal(await store.day('2027-01-05'), null, 'no days until the admin adds one');
  await store.saveSet(B.checkSet(SET()).set);
  const day = await store.day('2027-01-05');
  assert.equal((await store.lock(day, 'u', code(1, 7, 0, 0))).status, 409, 'cannot defend before cracking');
  assert.equal((await store.guess(day, 'u', 0, B.parseGuess('SECRETWORD10#'))).status, 200);
  assert.equal((await store.guess(day, 'u', 0, B.parseGuess('MAPLE42!'))).status, 409, 'a repeat of the same turn is ignored');
  const hit = await store.guess(day, 'u', 1, B.parseGuess('MAPLE42!'));
  assert.equal(B.view(day, hit.run).crack.points, 170);
  assert.equal((await store.guess(day, 'u', 2, B.parseGuess('MAPLE42!'))).status, 409, 'no guesses after cracking it');
  const locked = await store.lock(day, 'u', code(1, 7, 0, 0));
  assert.equal(locked.status, 200);
  assert.ok(locked.replay.length >= 1);
  assert.equal((await store.lock(day, 'u', code(1, 7, 0, 1))).status, 409);
  assert.ok(!JSON.stringify([...db.docs.entries()].filter(([k]) => k.includes('_runs/'))).includes('SECRETWORD'));
});

test('no day with an answer is committed to the repo', () => {
  assert.ok(!fs.existsSync(path.join(__dirname, '../data/breach-days.json')));
});
