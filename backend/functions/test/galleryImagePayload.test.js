const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildGalleryImagePayload,
  publicStorageUrl,
  normalizeEntry,
} = require('../lib/galleryImagePayload');

test('publicStorageUrl encodes Firebase bucket download path', () => {
  const url = publicStorageUrl('demo.appspot.com', 'gallery/images/golf.jpg');
  assert.equal(
    url,
    'https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/gallery%2Fimages%2Fgolf.jpg?alt=media'
  );
});

test('publicStorageUrl builds plain GCS public URL', () => {
  const url = publicStorageUrl('swift-implement-516522-s8-gallery', 'gallery/images/golf.jpg');
  assert.equal(
    url,
    'https://storage.googleapis.com/swift-implement-516522-s8-gallery/gallery/images/golf.jpg'
  );
});

test('normalizeEntry keeps subject id map, storagePath, and date', () => {
  const entry = normalizeEntry({
    variance: 'golf',
    theme: 'President',
    id: { trump: { nicheLevel: 1 }, obama: {} },
    tags: ['golf'],
    kind: 'location',
    label: 'Golf course',
    storagePath: 'gallery/images/golf.jpg',
    license: 'CC BY 2.0',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Fairway_(golf).jpg',
    date: '1860-01-01',
    datePrecision: 'year',
  });
  assert.equal(entry.variance, 'golf');
  assert.equal(entry.label, 'Golf course');
  assert.deepEqual(entry.id.trump, { nicheLevel: 1 });
  assert.ok(entry.id.obama);
  assert.equal(entry.storagePath, 'gallery/images/golf.jpg');
  assert.equal(entry.date, '1860-01-01');
  assert.equal(entry.datePrecision, 'year');
});

test('buildGalleryImagePayload sorts and fills storageUrl', () => {
  const payload = buildGalleryImagePayload([
    {
      id: 'white-house',
      data() {
        return {
          variance: 'white-house',
          theme: 'President',
          id: { trump: { nicheLevel: 3 }, obama: {}, 'theodore-roosevelt': {} },
          storagePath: 'gallery/images/white-house.jpg',
          label: 'White House',
        };
      },
    },
    {
      id: 'golf',
      data() {
        return {
          variance: 'golf',
          theme: 'President',
          id: { trump: { nicheLevel: 1 }, obama: {} },
          storagePath: 'gallery/images/golf.jpg',
          label: 'Golf course',
        };
      },
    },
  ], { bucket: 'swift-implement-516522-s8.firebasestorage.app' });

  assert.equal(payload.ok, true);
  assert.equal(payload.images.length, 2);
  assert.equal(payload.images[0].variance, 'golf');
  assert.equal(payload.images[1].variance, 'white-house');
  assert.match(payload.images[0].storageUrl, /golf\.jpg/);
  assert.match(payload.images[0].storageUrl, /alt=media/);
});
