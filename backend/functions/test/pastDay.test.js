const test = require('node:test');
const assert = require('node:assert');
const { validPast, publicDay } = require('../lib/pastDay');

test('only past dates can be read', () => {
  assert.equal(validPast('2026-12-30', '2026-12-31'), true);
  assert.equal(validPast('2026-12-31', '2026-12-31'), false);
  assert.equal(validPast('2027-01-01', '2026-12-31'), false);
  assert.equal(validPast('2026-13-01', '2027-01-20'), false);
  assert.equal(validPast(undefined, '2026-12-31'), false);
});

test('blocks come highest first, with nothing but what the page shows', () => {
  const day = { date: '2026-12-30', topics: [{ topic_id: 'x', title: 'T', value_label: 'V', as_of: 'Dec 2026', source_url: 'u',
    items: [{ name: 'low', value: 1, display: '1' }, { name: 'high', value: 9, display: '9', icon: 'flag:jp', hint: 'h' }] }] };
  const [t] = publicDay(day);
  assert.deepEqual(t.items, [{ name: 'high', display: '9', icon: 'flag:jp' }, { name: 'low', display: '1', icon: '🔹' }]);
  assert.deepEqual(Object.keys(t), ['title', 'value_label', 'as_of', 'items']);
});
