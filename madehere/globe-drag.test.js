'use strict';

var assert = require('assert');
var test = require('node:test');
var globe = require('./globe.js');

function north(q) {
  // Same basis as globe.js: +Y is north.
  var x = q[0], y = q[1], z = q[2], w = q[3];
  var xx = x * x, yy = y * y, zz = z * z;
  var xy = x * y, yz = y * z, wx = w * x, wz = w * z;
  return {
    x: 2 * (xy - wz),
    y: 1 - 2 * (xx + zz),
  };
}

function initialQuat() {
  function mul(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
  }
  function axis(x, y, z, ang) {
    var h = ang * 0.5, s = Math.sin(h);
    return [x * s, y * s, z * s, Math.cos(h)];
  }
  return mul(axis(1, 0, 0, 0.35), axis(0, 1, 0, -0.6));
}

var q = initialQuat();
var start = north(q);
assert.ok(Math.abs(start.x) < 1e-6, 'opening view starts north-up');
assert.ok(start.y > 0.9);

var scale = Math.PI / 400;
var moves = [
  [80, 0], [-40, 30], [20, -50], [60, 25], [-90, -15], [10, 70], [-30, 40],
];
moves.forEach(function (m) {
  q = globe.dragRotate(q, m[0], m[1], scale);
  var n = north(q);
  assert.ok(Math.abs(n.x) < 1e-5, 'drag must not accumulate roll, north.x=' + n.x);
  assert.ok(n.y > 0.2, 'north stays up after drag, north.y=' + n.y);
});

var lat = globe.centerLatitude(q);
assert.ok(Math.abs(lat) <= 78.0001, 'pitch stays short of the pole, lat=' + lat);

var pitched = q;
for (var i = 0; i < 40; i++) pitched = globe.dragRotate(pitched, 0, 40, scale);
assert.ok(Math.abs(globe.centerLatitude(pitched)) <= 78.0001);
var n2 = north(pitched);
assert.ok(Math.abs(n2.x) < 1e-5);
assert.ok(n2.y > 0);

console.log('madehere/globe-drag.test.js ok');

test('a held press still pins, a drag does not', () => {
  const { isPin } = require('./map.js');
  assert.equal(isPin(80, 4), true);
  assert.equal(isPin(5000, 0), true);
  assert.equal(isPin(600, 30), true);
  assert.equal(isPin(80, 30), false);
  assert.equal(isPin(600, 60), false);
});
