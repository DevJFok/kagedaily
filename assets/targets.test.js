const test = require('node:test');
const assert = require('node:assert');
globalThis.KD_GAMES = [{ id: 'word-chain', par: 900 }, { id: 'madehere', par: 175 }, { id: 'entendre', par: null }];
const T = require('./targets.js');

test('targets are in each game’s own score', () => {
  assert.deepEqual(T.list('word-chain').map((t) => t.score), [270, 495, 675]);
  assert.deepEqual(T.list('madehere').map((t) => t.score), [53, 97, 132]);
  assert.deepEqual(T.list(null, 4).map((t) => t.score), [120, 220, 300]);
  assert.deepEqual(T.list('entendre'), []);
});

test('reached targets are ticked', () => {
  assert.equal(T.line(T.list(null, 4), 220), 'Easy 120 ✓ · Medium 220 ✓ · Hard 300');
  assert.equal(T.line(T.list(null, 4)), 'Easy 120 · Medium 220 · Hard 300');
});
