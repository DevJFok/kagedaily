// Run: node ads.test.js
const assert = require('assert');
const ads = require('./ads.js');

function test(name, fn) { fn(); console.log('pass: ' + name); }

test('ads stay disabled until a publisher ID is set', () => {
  assert.strictEqual(ads.enabled(), false);
  assert.strictEqual(ads.ADSENSE_CLIENT, '');
});

test('fillSlot does nothing while disabled', () => {
  const el = { getAttribute: () => 'start', hidden: true };
  assert.strictEqual(ads.fillSlot(el, null), false);
  assert.strictEqual(el.hidden, true);
});

test('fillSlot ignores a missing element', () => {
  assert.strictEqual(ads.fillSlot(null, null), false);
});

console.log('all ads tests passed');
