const test = require('node:test');
const assert = require('node:assert');
const superseded = require('../data/madehere-superseded.json');
const { liveProducts, seedProducts } = require('../lib/madeHereCatalog');

const seed = seedProducts().find((p) => p.id === 'havaianas');
const old = superseded.havaianas;
const stored = {
  ...seed,
  fact: old.fact,
  locations: old.cities.map((city) => ({ city, country: 'Brazil', continent: 'South America', lat: -7, lon: -35 })),
};

test('a stored record with superseded factory data is served corrected', () => {
  const [p] = liveProducts([stored]);
  assert.strictEqual(p.fact, seed.fact);
  assert.deepStrictEqual(p.locations, seed.locations);
});

test('an edited stored record is left alone', () => {
  const edited = { ...stored, fact: 'An admin rewrote where this one is made.' };
  const [p] = liveProducts([edited]);
  assert.strictEqual(p.fact, edited.fact);
  assert.deepStrictEqual(p.locations, edited.locations);
});

test('the saved catalog copy is rebuilt when only the corrections change', () => {
  const { catalogSeedKey } = require('../lib/madeHereCatalog');
  const before = catalogSeedKey([]);
  const city = old.cities[0];
  old.cities[0] = 'Somewhere else';
  try {
    assert.notStrictEqual(catalogSeedKey([]), before);
  } finally {
    old.cities[0] = city;
  }
});
