const test = require('node:test');
const assert = require('node:assert');
const { streak, best } = require('./popups');

test('streak counts days in a row ending today', () => {
  assert.equal(streak(['2026-12-25', '2026-12-26', '2026-12-27'], '2026-12-27'), 3);
  assert.equal(streak(['2026-12-25', '2026-12-27'], '2026-12-27'), 1);
  assert.equal(streak([], '2026-12-27'), 0);
});

test('best is the highest of the saved scores and this one', () => {
  assert.equal(best({ a: 10, b: 72 }, 40), 72);
  assert.equal(best({}, 40), 40);
});
