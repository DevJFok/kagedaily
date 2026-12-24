'use strict';

var assert = require('assert');
var scoring = require('./scoring.js');

var nyc = { lat: 40.7128, lon: -74.006 };
var london = { lat: 51.5074, lon: -0.1278 };
var km = scoring.haversineKm(nyc, london);
assert.ok(km > 5500 && km < 5700, 'NYC-London ~5570 km, got ' + km);

assert.strictEqual(scoring.distanceScore(0), scoring.MAX_ROUND);
assert.strictEqual(scoring.distanceScore(25), scoring.MAX_ROUND);
assert.ok(scoring.outOf100(scoring.distanceScore(500)) === 82);
assert.ok(scoring.outOf100(scoring.distanceScore(1500)) === 55);
assert.ok(scoring.outOf100(scoring.distanceScore(3000)) === 30);
assert.ok(scoring.distanceScore(20000) < 5);
[[100, '🎯'], [99, '🔥'], [95, '🔥'], [94, '👑'], [85, '👑'], [84, '👏'], [70, '👏'], [69, '👍'], [50, '👍'], [49, '😐'], [25, '😐'], [24, '😬'], [0, '😬']]
  .forEach(function (c) { assert.strictEqual(scoring.emojiFor(c[0]), c[1], 'emoji for ' + c[0]); });
assert.strictEqual(scoring.outOf100(4999), 99);

var product = {
  locations: [
    { lat: 35.0, lon: 139.0, city: 'Tokyo', country: 'Japan', continent: 'Asia' },
    { lat: 34.05, lon: -118.25, city: 'Los Angeles', country: 'United States', continent: 'North America' },
  ],
};
var near = scoring.nearestSite({ lat: 35.1, lon: 139.1 }, product.locations);
assert.strictEqual(near.site.city, 'Tokyo');
assert.ok(near.km < 25);

var scored = scoring.scorePin({ lat: 35.0, lon: 139.0, continent: 'Asia' }, product);
assert.ok(scored.score >= scoring.MAX_ROUND);
assert.strictEqual(scoring.continentOf(40.7, -74), 'North America');
assert.strictEqual(scoring.continentOf(48.8, 2.3), 'Europe');

console.log('madehere/scoring.test.js ok');
