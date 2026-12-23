const test = require('node:test');
const assert = require('node:assert/strict');
const library = require('./image-library.js');

test('resolveSrc prefers Storage URL when variance is seeded', () => {
  library.setEntries([
    {
      variance: 'golf',
      label: 'Golf course',
      storagePath: 'gallery/images/golf.jpg',
      storageUrl: 'https://firebasestorage.googleapis.com/v0/b/demo/o/gallery%2Fimages%2Fgolf.jpg?alt=media',
    },
  ]);
  const resolved = library.resolveSrc({
    src: 'images/trump-items/trump-golf.jpg',
    label: 'Golf course',
    variance: 'golf',
  });
  assert.match(resolved.src, /golf\.jpg/);
  assert.equal(resolved.fallback, 'images/trump-items/trump-golf.jpg');
});

test('resolveSrc falls back to local when library empty', () => {
  library.setEntries([]);
  const resolved = library.resolveSrc({
    src: 'images/trump-items/trump-tower.jpg',
    label: 'Trump Tower',
    variance: 'trump-tower',
  });
  assert.equal(resolved.src, 'images/trump-items/trump-tower.jpg');
  assert.equal(resolved.fallback, '');
});

test('publicStorageUrl builds alt=media URL', () => {
  assert.equal(
    library.publicStorageUrl('bucket.firebasestorage.app', 'gallery/images/white-house.jpg'),
    'https://firebasestorage.googleapis.com/v0/b/bucket.firebasestorage.app/o/gallery%2Fimages%2Fwhite-house.jpg?alt=media'
  );
});
