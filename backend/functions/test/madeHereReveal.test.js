const test = require('node:test');
const assert = require('node:assert/strict');
const { withoutAnswer, reveal } = require('../lib/madeHereReveal');

const site = { lat: 48.2, lon: 16.37, city: 'Vienna', country: 'Austria', continent: 'Europe' };
const product = (id) => ({ id, name: id, fact: 'A fact that names Vienna.', locations: [site] });
const today = '2026-12-29';
const store = { day: async () => ({ date: today, products: [product('a')] }), catalog: async () => ['a', 'b', 'c'].map(product) };
const kept = {};
const pins = { first: async (uid, date, id, pin) => (kept[uid + id] = kept[uid + id] || pin) };
const plannedIds = async (date) => (date === '2026-12-30' ? ['b'] : []);
const ask = (body, uid = 'u1') => reveal({ body: { lat: 1, lon: 2, date: today, ...body }, uid, today, store, pins, plannedIds });

test('nothing sent before a pin names the place', () => {
  assert.deepEqual(withoutAnswer(product('a')), { id: 'a', name: 'a' });
});

test('the first daily pin is kept, so a second guess does not move it', async () => {
  assert.deepEqual((await ask({ id: 'a', mode: 'daily' })).body.pin, { lat: 1, lon: 2 });
  const again = await ask({ id: 'a', mode: 'daily', lat: 48.2, lon: 16.37 });
  assert.deepEqual(again.body.pin, { lat: 1, lon: 2 });
});

test('a daily answer needs a player, today, and a product of that day', async () => {
  assert.equal((await ask({ id: 'a', mode: 'daily' }, null)).status, 401);
  assert.equal((await ask({ id: 'a', mode: 'daily', date: '2026-12-30' })).status, 400);
  assert.equal((await ask({ id: 'c', mode: 'daily' })).status, 400);
});

test('practice and rooms cannot open today’s or an upcoming daily product', async () => {
  assert.equal((await ask({ id: 'a', mode: 'practice' })).status, 403);
  assert.equal((await ask({ id: 'b', mode: 'room' })).status, 403);
  const ok = await ask({ id: 'c', mode: 'practice' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.locations[0].city, 'Vienna');
});
