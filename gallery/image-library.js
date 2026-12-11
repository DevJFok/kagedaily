/* Gallery shared image library client.
 * Loads /api/gallery-images (Storage-backed metadata) and remaps card src by variance.
 * Local hosting paths stay as fallback when the library is empty or a Storage URL fails. */
(function (root) {
  'use strict';

  var byVariance = Object.create(null);
  var loaded = false;

  function publicStorageUrl(bucket, storagePath) {
    if (!bucket || !storagePath) return '';
    return 'https://firebasestorage.googleapis.com/v0/b/'
      + bucket
      + '/o/'
      + encodeURIComponent(storagePath)
      + '?alt=media';
  }

  function setEntries(images) {
    byVariance = Object.create(null);
    (images || []).forEach(function (img) {
      if (!img || !img.variance) return;
      var url = img.storageUrl
        || publicStorageUrl(img.bucket, img.storagePath)
        || '';
      byVariance[img.variance] = {
        variance: img.variance,
        label: img.label || '',
        storagePath: img.storagePath || '',
        storageUrl: url,
        id: img.id || {},
        theme: img.theme || '',
        tags: img.tags || [],
        kind: img.kind || '',
        license: img.license || '',
        sourceUrl: img.sourceUrl || '',
      };
    });
    loaded = true;
    return byVariance;
  }

  function load(opts) {
    var endpoint = (opts && opts.endpoint) || '/api/gallery-images';
    if (typeof fetch !== 'function') {
      setEntries([]);
      return Promise.resolve(byVariance);
    }
    return fetch(endpoint, { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('gallery-images ' + r.status);
        return r.json();
      })
      .then(function (j) {
        return setEntries((j && j.images) || []);
      })
      .catch(function () {
        return setEntries([]);
      });
  }

  function get(variance) {
    return variance ? (byVariance[variance] || null) : null;
  }

  function resolveSrc(entry) {
    if (!entry) return '';
    var local = entry.src || '';
    var lib = entry.variance ? get(entry.variance) : null;
    if (lib && lib.storageUrl) {
      return { src: lib.storageUrl, fallback: local, label: entry.label || lib.label || '' };
    }
    return { src: local, fallback: '', label: entry.label || '' };
  }

  function applyToImg(imgEl, entry) {
    var resolved = resolveSrc(entry);
    if (!imgEl) return resolved;
    imgEl.src = resolved.src || '';
    if (resolved.fallback && resolved.src && resolved.fallback !== resolved.src) {
      imgEl.onerror = function () {
        imgEl.onerror = null;
        imgEl.src = resolved.fallback;
      };
    }
    return resolved;
  }

  var api = {
    load: load,
    setEntries: setEntries,
    get: get,
    resolveSrc: resolveSrc,
    applyToImg: applyToImg,
    isLoaded: function () { return loaded; },
    publicStorageUrl: publicStorageUrl,
  };
  root.GalleryImageLibrary = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
