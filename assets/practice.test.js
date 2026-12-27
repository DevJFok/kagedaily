const test = require('node:test');
const assert = require('node:assert');
const P = require('./practice');

test('practice is chosen by the address', () => {
  assert.equal(P.isOn('?practice=1'), true);
  assert.equal(P.isOn('?room=1&practice=1'), true);
  assert.equal(P.isOn('?practice=10'), false);
  assert.equal(P.isOn(''), false);
});

test('each kind of feedback shows once ever per game', () => {
  const data = {};
  const store = { getItem: (k) => data[k] || null, setItem: (k, v) => { data[k] = v; } };
  assert.equal(P.first('staircase', 'wrong', store), true);
  assert.equal(P.first('staircase', 'wrong', store), false);
  assert.equal(P.first('staircase', 'right', store), true);
  assert.equal(P.first('word-chain', 'wrong', store), true);
});
