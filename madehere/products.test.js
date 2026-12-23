'use strict';

var assert = require('assert');
var data = require('./products.json');

assert.ok(Array.isArray(data.products));
assert.ok(data.products.length >= 15 && data.products.length <= 30);

var ids = {};
data.products.forEach(function (p) {
  assert.ok(p.id && !ids[p.id], 'unique id ' + p.id);
  ids[p.id] = true;
  assert.ok(p.name);
  assert.ok(p.emoji || p.image);
  assert.ok(p.fact && p.fact.length > 20);
  assert.ok(p.locations.length >= 2 && p.locations.length <= 4, p.id + ' needs 2-4 sites');
  p.locations.forEach(function (loc) {
    assert.ok(typeof loc.lat === 'number' && loc.lat >= -90 && loc.lat <= 90);
    assert.ok(typeof loc.lon === 'number' && loc.lon >= -180 && loc.lon <= 180);
    assert.ok(loc.city && loc.country);
  });
});

var daily = data.products.filter(function (p) { return !p.practiceOnly; });
assert.ok(daily.length >= 15 && daily.length <= 20, 'starter daily set 15-20, got ' + daily.length);

console.log('madehere/products.test.js ok');
