const test = require('node:test');
const assert = require('node:assert');
const hq = require('../lib/madeHereHq');
const { verifyScore } = require('../lib/verifyScore');
const reveal = require('../lib/madeHereReveal');

const staging = { GCLOUD_PROJECT: 'swift-implement-516522-s8' };
const live = { GCLOUD_PROJECT: 'kagedaily' };

test('two pins start on a date on staging and not at all on the live site', () => {
  assert.strictEqual(hq.hqDay('2027-01-01', staging), false);
  assert.strictEqual(hq.hqDay('2027-01-02', staging), true);
  assert.strictEqual(hq.hqDay('2027-06-01', live), false);
});

test('a product whose headquarters is next to a factory sits out', () => {
  const table = { a: { lat: 37.3, lon: -122, city: 'Cupertino', country: 'USA', continent: 'North America' }, b: { lat: 48.1, lon: 11.6, city: 'Munich', country: 'Germany', continent: 'Europe' } };
  const far = { id: 'a', locations: [{ lat: 34.7, lon: 113.6 }] };
  const same = { id: 'b', locations: [{ lat: 48.2, lon: 11.5 }, { lat: 34.9, lon: -82 }] };
  assert.strictEqual(hq.hqOf(far, table).city, 'Cupertino');
  assert.strictEqual(hq.hqOf(same, table), null);
  assert.deepStrictEqual(hq.twoPinProducts([far, same, { id: 'c', locations: [] }], table), [far]);
});

test('each pin is out of 10', () => {
  const site = [{ lat: 10, lon: 10, continent: 'Africa' }];
  assert.strictEqual(hq.grade({ lat: 10, lon: 10 }, site).score, 10);
  assert.ok(hq.grade({ lat: -40, lon: -100 }, site).score <= 1);
});

const id = Object.keys(hq.data)[0];
const site = hq.data[id];
const product = { id, name: 'One', fact: 'Made far away from the office.', locations: [{ lat: -site.lat, lon: ((site.lon + 360) % 360) - 180, city: 'Far', country: 'Away', continent: 'Asia' }] };
const day = { date: '2027-01-03', two_pins: true, products: [product] };

test('the headquarters pin never shows where the product is made', async () => {
  const kept = {};
  const pins = { first: async (u, d, key, pin) => (kept[key] = kept[key] || pin) };
  const store = { day: async () => day };
  const ask = (part, pin) => reveal.reveal({ body: { id, ...pin, date: day.date, mode: 'daily', part }, uid: 'u', today: day.date, store, pins });
  const first = await ask('hq', { lat: site.lat, lon: site.lon });
  assert.strictEqual(first.body.hq.city, site.city);
  assert.ok(!('locations' in first.body) && !('fact' in first.body));
  const second = await ask('factory', { lat: product.locations[0].lat, lon: product.locations[0].lon });
  assert.strictEqual(second.body.locations, product.locations);
  assert.deepStrictEqual(Object.keys(kept), [`${id}:hq`, id]);
  const out = await verifyScore({ game_id: 'madehere', mode: 'daily', date: day.date, uid: 'u', score: 999, proof: { pins: [{ id, lat: 0, lon: 0 }] } },
    { madeHereDay: async () => day, madeHerePins: async () => kept });
  assert.strictEqual(out.body.score, 20);
  assert.deepStrictEqual(Object.keys(out.pinKm), [id]);
});
