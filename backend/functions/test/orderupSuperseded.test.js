const test = require('node:test');
const assert = require('node:assert');
const { refreshed } = require('../lib/orderupStore');
const seed = require('../lib/orderupPool').seedTopics().find((t) => t.id === 'highest-grossing-films');

test('a stored film figure the seed has replaced takes the new one, and other edits stay', () => {
  const stored = { ...seed, items: seed.items.map((i) => (i.name === 'Frozen 2' ? { ...i, value: 1450026933, display: '$1,450,026,933' } : i)) };
  stored.items[0] = { ...stored.items[0], name: 'Renamed in admin' };
  const items = refreshed(stored, seed).items;
  assert.strictEqual(items.find((i) => i.name === 'Frozen 2').value, 1451651316);
  assert.strictEqual(items[0].name, 'Renamed in admin');
});
