// Seeds Gallery shared images into Firebase Storage + Firestore metadata (staging by default).
// Reads seed/gallery-image-catalog.json and uploads each localPath binary to storagePath.
// Mirrors seed-cloud.js: WIF access token in SEED_TOKEN, REST only, safe to re-run.
// Usage (from backend/functions, after WIF auth in CI):
//   SEED_TOKEN=... node scripts/seed-gallery-images.js
const fs = require('fs');
const path = require('path');

const PROJECT_ID = process.env.SEED_PROJECT || 'swift-implement-516522-s8';
const BUCKET = process.env.SEED_STORAGE_BUCKET || 'swift-implement-516522-s8.firebasestorage.app';
const DB = `projects/${PROJECT_ID}/databases/(default)/documents`;
const REPO_ROOT = path.resolve(__dirname, '../../..');
const CATALOG_PATH = process.env.GALLERY_CATALOG
  || path.join(REPO_ROOT, 'seed', 'gallery-image-catalog.json');

function encode(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  if (typeof v === 'object') return { mapValue: { fields: encodeFields(v) } };
  return { stringValue: String(v) };
}

function encodeFields(obj) {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, encode(v)]));
}

async function commit(token, writes) {
  for (let i = 0; i < writes.length; i += 500) {
    const res = await fetch(`https://firestore.googleapis.com/v1/${DB}:batchWrite`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes: writes.slice(i, i + 500) }),
    });
    if (!res.ok) throw new Error(`firestore write failed: ${res.status} ${await res.text()}`);
    const body = await res.json();
    const failed = (body.status || []).filter((s) => s && s.code && s.code !== 0);
    if (failed.length) throw new Error(`firestore write rejected: ${JSON.stringify(failed[0])}`);
  }
  return writes.length;
}

async function uploadObject(token, storagePath, bytes, contentType) {
  const url = 'https://storage.googleapis.com/upload/storage/v1/b/'
    + encodeURIComponent(BUCKET)
    + '/o?uploadType=media&name='
    + encodeURIComponent(storagePath);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': contentType || 'image/jpeg',
    },
    body: bytes,
  });
  if (!res.ok) throw new Error(`storage upload ${storagePath} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

function storageUrlFor(storagePath) {
  return 'https://firebasestorage.googleapis.com/v0/b/'
    + BUCKET
    + '/o/'
    + encodeURIComponent(storagePath)
    + '?alt=media';
}

function loadCatalog() {
  const raw = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  if (!Array.isArray(raw) || !raw.length) throw new Error('catalog empty');
  return raw.map((entry, i) => {
    if (!entry || !entry.variance) throw new Error(`catalog[${i}] missing variance`);
    if (!entry.storagePath) throw new Error(`catalog[${i}] missing storagePath`);
    if (!entry.localPath) throw new Error(`catalog[${i}] missing localPath`);
    if (!entry.theme) throw new Error(`catalog[${i}] missing theme`);
    if (!entry.id || typeof entry.id !== 'object') throw new Error(`catalog[${i}] missing id map`);
    return entry;
  });
}

async function main() {
  const token = process.env.SEED_TOKEN;
  if (!token) throw new Error('SEED_TOKEN is not set');
  if (!/swift-implement|kagedaily-staging/.test(PROJECT_ID)) {
    throw new Error('unexpected project: ' + PROJECT_ID);
  }

  const catalog = loadCatalog();
  const uploaded = [];
  for (const entry of catalog) {
    const abs = path.resolve(REPO_ROOT, entry.localPath);
    if (!fs.existsSync(abs)) throw new Error('missing local file: ' + entry.localPath);
    const bytes = fs.readFileSync(abs);
    await uploadObject(token, entry.storagePath, bytes, 'image/jpeg');
    uploaded.push(entry.variance);
  }

  const now = new Date();
  const writes = catalog.map((entry) => {
    const data = {
      variance: entry.variance,
      theme: entry.theme,
      id: entry.id,
      tags: Array.isArray(entry.tags) ? entry.tags : [],
      kind: entry.kind || '',
      label: entry.label || '',
      license: entry.license || '',
      sourceUrl: entry.sourceUrl || '',
      credit: entry.credit || '',
      set: entry.set || '',
      localPath: entry.localPath || '',
      storagePath: entry.storagePath,
      storageUrl: storageUrlFor(entry.storagePath),
      notes: entry.notes || '',
      updated_at: now,
    };
    return {
      update: {
        name: `${DB}/gallery_images/${entry.variance}`,
        fields: encodeFields(data),
      },
    };
  });
  await commit(token, writes);

  console.log(JSON.stringify({
    project: PROJECT_ID,
    bucket: BUCKET,
    catalog: CATALOG_PATH,
    images: catalog.length,
    uploaded,
    firestore: 'gallery_images/{variance}',
    storagePrefix: 'gallery/images/',
  }));
}

main().catch((e) => { console.error(e); process.exit(1); });
