const test = require('node:test');
const assert = require('node:assert');
const { convert, migrate } = require('./scale100');

test('old scores move to the 100-point scale, once', () => {
  assert.equal(convert('madehere', 150), 75);
  assert.equal(convert('orderup', 420), 100);
  assert.equal(convert('word-chain', 450), 50);
  assert.equal(convert('staircase', 180), 100);
  const data = { madehere_scores: '{"2026-12-20":150}', madehere_high: '200' };
  const storage = { getItem: (k) => data[k] || null, setItem: (k, v) => { data[k] = v; } };
  migrate(storage);
  migrate(storage);
  assert.equal(data.madehere_scores, '{"2026-12-20":75}');
  assert.equal(data.madehere_high, '100');
});
