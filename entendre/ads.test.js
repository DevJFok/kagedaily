// Run: node ads.test.js
const assert = require('assert');
const ads = require('./ads.js');

function test(name, fn) { fn(); console.log('pass: ' + name); }

test('ads are enabled with the production publisher ID', () => {
  assert.strictEqual(ads.enabled(), true);
  assert.strictEqual(ads.ADSENSE_CLIENT, 'ca-pub-5667804921944524');
});

test('fillSlot ignores a missing element', () => {
  assert.strictEqual(ads.fillSlot(null, null), false);
});

test('fillSlot writes an AdSense tag into a start or results container', () => {
  const kids = [];
  const el = {
    attrs: { 'data-slot': 'start' },
    hidden: true,
    getAttribute(name) { return this.attrs[name] || null; },
    setAttribute(name, value) { this.attrs[name] = value; },
    appendChild(child) { kids.push(child); },
  };
  const created = [];
  const doc = {
    head: { appendChild() {} },
    querySelector() { return null; },
    createElement(tag) {
      const node = {
        tagName: tag,
        attrs: {},
        style: {},
        setAttribute(name, value) { this.attrs[name] = value; },
      };
      created.push(node);
      return node;
    },
  };
  assert.strictEqual(ads.fillSlot(el, doc), true);
  assert.strictEqual(el.hidden, false);
  assert.strictEqual(el.getAttribute('data-filled'), '1');
  assert.strictEqual(kids.length, 1);
  assert.strictEqual(kids[0].attrs['data-ad-client'], 'ca-pub-5667804921944524');
  assert.strictEqual(kids[0].attrs['data-ad-slot'], '2647402410');
  assert.strictEqual(ads.fillSlot(el, doc), false); // already filled
});

console.log('all ads tests passed');
