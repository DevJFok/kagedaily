const test = require('node:test');
const assert = require('node:assert/strict');
const { productItem, topicItem, syncItems } = require('../lib/items');
const { applyMedia, withCurrentPhotos } = require('../lib/media');

function fakeDb() {
  const docs = new Map();
  const snap = (id) => ({ id, exists: docs.has(id), data: () => structuredClone(docs.get(id)) });
  return {
    docs,
    collection: () => ({
      doc: (id) => ({ get: async () => snap(id), set: async (v) => { docs.set(id, structuredClone(v)); } }),
      where: (f, op, value) => ({ get: async () => ({ docs: [...docs.keys()].filter((k) => docs.get(k)[f] === value).map(snap) }) }),
    }),
  };
}

const product = { id: 'a', name: 'A', image: 'old', image_credit: 'me', locations: [] };
const good = { a: { for: 'old', path: '/p.webp', author: 'X', licence: 'CC0', source_url: 'u', date_checked: 'd', ad_use_ok: true } };

test('our copy replaces the old address, and an owner upload wins unless the old photo failed the rule', () => {
  assert.equal(applyMedia([product], {}, good)[0].image, '/p.webp');
  assert.equal(applyMedia([product], { a: { for: 'old' } }, good)[0].image, 'old');
  assert.equal(applyMedia([product], { a: { for: 'old' } }, { a: { ...good.a, replaces: true } })[0].image, '/p.webp');
  assert.equal(applyMedia([product], {}, { a: { for: 'old', removed: 'no' } })[0].image, undefined);
  assert.equal(applyMedia([{ ...product, image: 'new' }], {}, good)[0].image, 'new');
});

test('a stored day keeps its products and takes the current pictures', () => {
  const [p] = withCurrentPhotos([{ id: 'a', name: 'Old name', image: 'old', image_page: 'x' }], [{ id: 'a', name: 'New', image: '/p.webp' }]);
  assert.deepEqual(p, { id: 'a', name: 'Old name', image: '/p.webp' });
});

test('an item with a photo is approved only with a complete record', () => {
  assert.equal(productItem(product, good).status, 'approved');
  assert.equal(productItem(product, {}).status, 'draft');
  assert.equal(topicItem({ id: 't', title: 'T', status: 'draft' }).status, 'draft');
});

test('sync writes only changes and retires what left the list', async () => {
  const db = fakeDb();
  const items = [productItem(product, good), productItem({ id: 'b', name: 'B' }, {})];
  assert.equal(await syncItems(db, 'madehere', items, { full: true }), 2);
  assert.equal(await syncItems(db, 'madehere', items, { full: true }), 0);
  assert.equal(await syncItems(db, 'madehere', items.slice(0, 1), { full: true, by: 'admin1' }), 1);
  assert.equal(db.docs.get('madehere_b').status, 'retired');
});
