const test = require('node:test');
const assert = require('node:assert');
const { isOffensive } = require('../lib/nameFilter');
const lb = require('../lib/leaderboardService');

test('offensive names are refused, however they are dressed up', () => {
  ['fuckyou', 'F_u_c_k', 'sh1thead', 'B1TCH99', 'fuuuuck', 'BigDick', 'ass', 'a55', 'ass_man', 'xXcuntXx', 'Hitler88', 'n1gger']
    .forEach((n) => assert.ok(isOffensive(n), n));
});

test('ordinary names are kept', () => {
  ['ClassAct', 'Dickson', 'Scunthorpe', 'Yoshitaka', 'Harshit', 'Nazir', 'Saltwater', 'Cassandra', 'Peacock', 'Grape', 'HappyMan', 'Sussex', 'Titan', 'Analyst']
    .forEach((n) => assert.ok(!isOffensive(n), n));
});

test('a refused name is not accepted as a handle', () => {
  assert.strictEqual(lb.publicHandle('sh1thead'), '');
  assert.strictEqual(lb.publicHandle('HappyMan'), 'HappyMan');
});

test('every made-up name passes the filter', () => {
  for (let n = 0; n < 200000; n++) assert.ok(!/^Player/.test(lb.randomHandle(n)), String(n));
});
