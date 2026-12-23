// Builds the Gallery image-library payload from Firestore docs.
// Each doc id is the variance slug; fields match seed/gallery-image-catalog.json.

function publicStorageUrl(bucket, storagePath) {
  if (!bucket || !storagePath) return '';
  // Firebase default buckets use the firebasestorage download URL.
  if (/\.firebasestorage\.app$|\.appspot\.com$/.test(bucket)) {
    return 'https://firebasestorage.googleapis.com/v0/b/'
      + bucket
      + '/o/'
      + encodeURIComponent(storagePath)
      + '?alt=media';
  }
  // Plain GCS public object URL (staging gallery seed bucket).
  return 'https://storage.googleapis.com/'
    + bucket
    + '/'
    + String(storagePath).split('/').map(encodeURIComponent).join('/');
}

function normalizeEntry(raw, docId) {
  if (!raw || typeof raw !== 'object') return null;
  const variance = String(raw.variance || docId || '').trim();
  if (!variance) return null;
  const storagePath = String(raw.storagePath || ('gallery/images/' + variance + '.jpg')).trim();
  const id = (raw.id && typeof raw.id === 'object' && !Array.isArray(raw.id)) ? raw.id : {};
  const tags = Array.isArray(raw.tags) ? raw.tags.map(String) : [];
  const date = String(raw.date || '').trim();
  const datePrecision = String(raw.datePrecision || '').trim();
  return {
    variance,
    theme: String(raw.theme || ''),
    id,
    tags,
    kind: String(raw.kind || ''),
    label: String(raw.label || ''),
    license: String(raw.license || ''),
    sourceUrl: String(raw.sourceUrl || ''),
    credit: String(raw.credit || ''),
    set: String(raw.set || ''),
    localPath: String(raw.localPath || ''),
    storagePath,
    storageUrl: String(raw.storageUrl || ''),
    date,
    datePrecision,
  };
}

function buildGalleryImagePayload(docs, opts) {
  const bucket = (opts && opts.bucket) || '';
  const images = [];
  for (const doc of docs || []) {
    const data = doc && typeof doc.data === 'function' ? doc.data() : doc;
    const id = doc && doc.id ? doc.id : (data && data.variance);
    const entry = normalizeEntry(data, id);
    if (!entry) continue;
    if (!entry.storageUrl) entry.storageUrl = publicStorageUrl(bucket, entry.storagePath);
    images.push(entry);
  }
  images.sort((a, b) => (a.variance < b.variance ? -1 : a.variance > b.variance ? 1 : 0));
  return { ok: true, images };
}

module.exports = { buildGalleryImagePayload, publicStorageUrl, normalizeEntry };
