'use strict';

var assert = require('assert');
var daily = require('./daily.js');
var data = require('./products.json');

assert.strictEqual(daily.GAME_TZ, 'America/New_York');
assert.match(daily.gameDate(new Date('2026-12-22T04:30:00Z')), /^\d{4}-\d{2}-\d{2}$/);
// 04:30 UTC on 22 Dec is still 21 Dec in New York (EST, UTC-5).
assert.strictEqual(daily.gameDate(new Date('2026-12-22T04:30:00Z')), '2026-12-21');
assert.strictEqual(daily.gameDate(new Date('2026-12-22T05:30:00Z')), '2026-12-22');

var a = daily.pickDaily(data.products, '2026-12-22').map(function (p) { return p.id; });
var b = daily.pickDaily(data.products, '2026-12-22').map(function (p) { return p.id; });
assert.deepStrictEqual(a, b);
assert.strictEqual(a.length, 5);
assert.strictEqual(new Set(a).size, 5);
a.forEach(function (id) {
  var p = data.products.find(function (x) { return x.id === id; });
  assert.ok(p && !p.practiceOnly);
});

var next = daily.pickDaily(data.products, '2026-12-23').map(function (p) { return p.id; });
assert.notDeepStrictEqual(a, next);

assert.ok(daily.practicePool(data.products).length > daily.dailyPool(data.products).length);

var scheduledIds = ['iphone-17', 'lego', 'rolex-submariner', 'nutella', 'dyson-v15-detect'];
var schedule = daily.parseSchedule([
  ['date', 'ids'],
  ['2026-12-24', scheduledIds.join(',')],
  ['bad', 'iphone-17'],
]);
assert.deepStrictEqual(schedule['2026-12-24'], scheduledIds);
assert.strictEqual(schedule.bad, undefined);
var resolved = daily.resolveDaily(data.products, '2026-12-24', schedule);
assert.strictEqual(resolved.scheduled, true);
assert.strictEqual(resolved.missing, false);
assert.deepStrictEqual(resolved.products.map(function (p) { return p.id; }), scheduledIds);
var fallback = daily.resolveDaily(data.products, '2026-12-22', schedule);
assert.strictEqual(fallback.scheduled, false);
assert.deepStrictEqual(fallback.products.map(function (p) { return p.id; }), a);
var broken = daily.resolveDaily(data.products, '2026-12-24', { '2026-12-24': ['iphone-17', 'missing'] });
assert.strictEqual(broken.missing, true);
assert.deepStrictEqual(broken.products.map(function (p) { return p.id; }), daily.pickDaily(data.products, '2026-12-24').map(function (p) { return p.id; }));
assert.strictEqual(daily.productsFromIds(data.products, ['golf-mk8', 'lego', 'rolex-submariner', 'nutella', 'dyson-v15-detect']), null);

var streak = daily.nextStreak({ count: 3, lastDate: '2026-12-21' }, '2026-12-22');
assert.strictEqual(streak.count, 4);
var reset = daily.nextStreak({ count: 3, lastDate: '2026-12-20' }, '2026-12-22');
assert.strictEqual(reset.count, 1);

console.log('madehere/daily.test.js ok');
