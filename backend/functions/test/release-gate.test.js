const test = require('node:test');
const assert = require('node:assert');
const { released, cacheSeconds } = require('../lib/releaseGate');

const rows = [['date', 'category'], ['2026-12-24', 'brand'], ['2026-12-25', 'city'], ['2026-12-26', 'dog']];

test('future days are not listed, by the New York clock', () => {
  assert.deepStrictEqual(released(rows, new Date('2026-12-26T04:59:00Z')), rows.slice(0, 3));
  assert.deepStrictEqual(released(rows, new Date('2026-12-26T05:01:00Z')), rows);
});

test('a cached schedule expires by New York midnight', () => {
  assert.strictEqual(cacheSeconds(new Date('2026-12-26T04:59:40Z'), 300), 20);
  assert.strictEqual(cacheSeconds(new Date('2026-12-25T18:00:00Z'), 300), 300);
});
