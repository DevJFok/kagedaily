'use strict';

var daily = require('./daily');
var assert = require('assert');

assert.strictEqual(typeof daily.gameDate(new Date('2026-12-11T12:00:00Z')), 'string');
assert.match(daily.gameDate(new Date('2026-12-11T12:00:00Z')), /^\d{4}-\d{2}-\d{2}$/);

var packs = [
  { id: 'a', pairs: [1, 2, 3] },
  { id: 'b', pairs: [1, 2, 3] },
];
var api = {
  packs: function () { return packs; },
  schedule: function () { return { '2026-12-11': 'b' }; },
  getPackById: function (id) { return packs.find(function (p) { return p.id === id; }) || null; },
};

var pinned = daily.resolveDaily(api, '2026-12-11');
assert.strictEqual(pinned.pack.id, 'b');
assert.strictEqual(pinned.scheduled, 'b');

var hashed = daily.resolveDaily({
  packs: function () { return packs; },
  schedule: function () { return {}; },
  getPackById: function () { return null; },
}, '2026-12-12');
assert.ok(hashed.pack);
assert.strictEqual(hashed.scheduled, '');

console.log('which-first/daily.test.js ok');
