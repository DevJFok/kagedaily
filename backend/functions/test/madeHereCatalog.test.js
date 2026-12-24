const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  seedProducts, validateProduct, liveProducts, dailyIds,
} = require('../lib/madeHereCatalog');

const liveSeed = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../madehere/products.json'), 'utf8'));
const bundled = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/madehere-products.json'), 'utf8'));

test('bundled MadeHere seed matches the play catalog', () => {
  assert.deepEqual(bundled.products.map((p) => p.id), liveSeed.products.map((p) => p.id));
  assert.equal(seedProducts().length, liveSeed.products.length);
  assert.ok(seedProducts().every((p) => p.id && p.name && p.fact && p.locations.length >= 1));
});

test('product authoring requires id, name, fact, and real site coordinates', () => {
  const good = {
    id: 'test-widget',
    name: 'Test widget',
    emoji: '🔧',
    fact: 'This widget is assembled in two named plants with real coordinates.',
    locations: [
      { lat: 35.68, lon: 139.76, city: 'Tokyo', country: 'Japan' },
      { lat: 48.86, lon: 2.35, city: 'Paris', country: 'France', continent: 'Europe' },
    ],
  };
  const ok = validateProduct(good);
  assert.equal(ok.ok, true);
  assert.equal(ok.value.locations[0].continent, 'Asia');
  assert.equal(ok.value.practiceOnly, false);

  assert.equal(validateProduct({ ...good, id: 'Bad Id' }).ok, false);
  assert.equal(validateProduct({ ...good, name: '' }).ok, false);
  assert.equal(validateProduct({ ...good, fact: 'too short' }).ok, false);
  assert.equal(validateProduct({ ...good, locations: [] }).ok, false);
  assert.equal(validateProduct({
    ...good,
    locations: [{ lat: 0, lon: 0, city: 'Nowhere', country: 'Ocean' }, good.locations[1]],
  }).ok, false);
  assert.equal(validateProduct({
    ...good,
    locations: [{ lat: 120, lon: 10, city: 'Bad', country: 'Bad' }, good.locations[1]],
  }).ok, false);
});

test('daily schedule ids come from non-practice catalog products', () => {
  const ids = dailyIds(seedProducts());
  assert.ok(ids.has('iphone-17'));
  assert.equal(ids.has('brompton'), false);
});

test('retired broad products are not served and old records get the seed photo', () => {
  const seedPhone = seedProducts().find((p) => p.id === 'iphone-17');
  const oldLego = { ...seedProducts().find((p) => p.id === 'lego') };
  delete oldLego.image;
  const live = liveProducts([{ ...seedPhone, id: 'iphone' }, seedPhone, oldLego]);
  assert.deepEqual(live.map((p) => p.id), ['iphone-17', 'lego']);
  assert.match(live[1].image, /^https:\/\/commons\.wikimedia\.org\//);
});

test('product photos must come from Wikimedia and carry a credit', () => {
  const base = seedProducts().find((p) => p.id === 'lego');
  assert.equal(validateProduct({ ...base, image: 'https://example.com/a.jpg' }).ok, false);
  assert.equal(validateProduct({ ...base, image_credit: '' }).ok, false);
  assert.equal(validateProduct(base).value.image, base.image);
});
