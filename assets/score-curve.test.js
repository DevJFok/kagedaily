const test = require('node:test');
const assert = require('node:assert/strict');
const curve = require('./score-curve.js');

test('the curve has a shape for the first player and says so', () => {
  const m = curve.model({ n: 0 }, 50);
  assert.ok(Math.max(...m.ys) > 0 && m.hi > 50);
  assert.match(curve.message({ n: 0 }), /first player/);
  assert.match(curve.message({ n: 1, beat: 1 }), /100% of 1 other player /);
  assert.match(curve.message(null), /Couldn/);
});
