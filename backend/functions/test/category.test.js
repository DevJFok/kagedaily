const test = require('node:test');
const assert = require('node:assert');
const { validateScore, normCategory } = require('../lib/validateScore');

const base = { date: '2026-12-02', score: 20, mode: 'daily', request_id: 'x1', category_b: 'vegetable' };

test('category names may contain single spaces', () => {
  const r = validateScore({ ...base, category_a: 'pizza topping' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.value.category_a, 'pizza topping');
});

test('extra spaces are collapsed, case is lowered', () => {
  assert.strictEqual(normCategory('  Pizza   Topping '), 'pizza topping');
});

test('digits glued into words and punctuation are still rejected; length tags are allowed', () => {
  assert.strictEqual(validateScore({ ...base, category_a: 'pizza1' }).ok, false);
  assert.strictEqual(validateScore({ ...base, category_a: 'pizza-topping' }).ok, false);
  assert.strictEqual(validateScore({ ...base, category_a: '9 letters' }).ok, true);
  assert.strictEqual(validateScore({ ...base, category_a: '11 or more letters' }).ok, true);
});
