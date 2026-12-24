const test = require('node:test');
const assert = require('node:assert/strict');
const p = require('../lib/madeHerePhotos');

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
function memoryDb() {
  const data = new Map();
  return {
    data,
    doc: (k) => ({
      get: async () => ({ exists: data.has(k), data: () => data.get(k) }),
      set: async (v, o) => { data.set(k, o && o.merge ? { ...data.get(k), ...v } : v); },
    }),
  };
}

test('a copy stands in only for the photo address it was made for', async () => {
  const db = memoryDb();
  const product = { id: 'a', image: 'https://commons.wikimedia.org/x.jpg' };
  const saved = await p.savePhoto(db, product, JPEG, { credit: 'Someone · CC0' }, 'u');
  assert.ok(saved.ok);
  const index = await p.readIndex(db);
  assert.match(p.applyPhotos([product], index)[0].image, /^\/api\/madehere-products\?photo=a&v=\d+$/);
  assert.equal(p.markPhotos([product], index)[0].image, product.image);
  const changed = { id: 'a', image: 'https://commons.wikimedia.org/y.jpg' };
  assert.equal(p.applyPhotos([changed], index)[0].image, changed.image);
});

test('only real pictures with a credit, from Wikimedia, are saved', async () => {
  const db = memoryDb();
  assert.equal((await p.savePhoto(db, { id: 'a' }, Buffer.from('<svg/>'), { credit: 'x' }, 'u')).ok, false);
  assert.equal((await p.savePhoto(db, { id: 'a' }, JPEG, { credit: '' }, 'u')).ok, false);
  const never = () => { throw new Error('must not fetch'); };
  assert.equal((await p.copyFromWikimedia('https://example.com/x.jpg', never)).ok, false);
  const moved = async () => ({ ok: true, url: 'https://example.com/x.jpg' });
  assert.equal((await p.copyFromWikimedia('https://commons.wikimedia.org/x.jpg', moved)).ok, false);
});
