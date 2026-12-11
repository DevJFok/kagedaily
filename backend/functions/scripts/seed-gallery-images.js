// Seeds Gallery shared images into GCS + Firestore metadata (staging by default).
// Reads seed/gallery-image-catalog.json and uploads each localPath binary to storagePath.
// Uses a project GCS bucket the deployer can create (Firebase Storage API is not enabled yet
// on staging; .firebasestorage.app buckets need that API + console init).
// Mirrors seed-cloud.js: WIF access token in SEED_TOKEN, REST only, safe to re-run.
// Usage (from backend/functions, after WIF auth in CI):
//   SEED_TOKEN=... node scripts/seed-gallery-images.js
const fs = require('fs');
const path = require('path');

const PROJECT_ID = process.env.SEED_PROJECT || 'swift-implement-516522-s8';
// Plain GCS bucket (creatable with roles/storage.admin). Not the Firebase default bucket.
const BUCKET = process.env.SEED_STORAGE_BUCKET || 'swift-implement-516522-s8-gallery';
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

async function gcsJson(token, method, url, body) {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { json = { raw: text }; }
  return { ok: res.ok, status: res.status, json, text };
}

async function ensureBucket(token) {
  const get = await gcsJson(token, 'GET',
    'https://storage.googleapis.com/storage/v1/b/' + encodeURIComponent(BUCKET));
  if (get.ok) return { created: false };
  if (get.status !== 404) {
    throw new Error(`bucket get failed: ${get.status} ${get.text}`);
  }
  const create = await gcsJson(
    token,
    'POST',
    'https://storage.googleapis.com/storage/v1/b?project=' + encodeURIComponent(PROJECT_ID),
    {
      name: BUCKET,
      location: 'US',
      storageClass: 'STANDARD',
      iamConfiguration: { uniformBucketLevelAccess: { enabled: true } },
    }
  );
  if (!create.ok) throw new Error(`bucket create failed: ${create.status} ${create.text}`);
  return { created: true };
}

async function ensurePublicRead(token) {
  const url = 'https://storage.googleapis.com/storage/v1/b/'
    + encodeURIComponent(BUCKET) + '/iam';
  const current = await gcsJson(token, 'GET', url);
  if (!current.ok) throw new Error(`bucket iam get failed: ${current.status} ${current.text}`);
  const policy = current.json || {};
  const bindings = Array.isArray(policy.bindings) ? policy.bindings.slice() : [];
  const role = 'roles/storage.objectViewer';
  const member = 'allUsers';
  let binding = bindings.find((b) => b.role === role);
  if (!binding) {
    binding = { role, members: [] };
    bindings.push(binding);
  }
  const members = new Set(binding.members || []);
  if (members.has(member)) return { updated: false };
  members.add(member);
  binding.members = [...members];
  const next = { ...policy, bindings };
  const set = await gcsJson(token, 'PUT', url, next);
  if (!set.ok) throw new Error(`bucket iam set failed: ${set.status} ${set.text}`);
  return { updated: true };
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
      'Cache-Control': 'public, max-age=86400',
    },
    body: bytes,
  });
  if (!res.ok) throw new Error(`storage upload ${storagePath} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

function storageUrlFor(storagePath) {
  // Public GCS object URL (works for the staging gallery bucket).
  return 'https://storage.googleapis.com/'
    + BUCKET
    + '/'
    + storagePath.split('/').map(encodeURIComponent).join('/');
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
    if (!entry.date) throw new Error(`catalog[${i}] missing date`);
    if (!entry.datePrecision) throw new Error(`catalog[${i}] missing datePrecision`);
    return entry;
  });
}

async function main() {
  const token = process.env.SEED_TOKEN;
  if (!token) throw new Error('SEED_TOKEN is not set');
  if (!/swift-implement|kagedaily-staging/.test(PROJECT_ID)) {
    throw new Error('unexpected project: ' + PROJECT_ID);
  }

  const bucketState = await ensureBucket(token);
  const iamState = await ensurePublicRead(token);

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
      storageBucket: BUCKET,
      storageUrl: storageUrlFor(entry.storagePath),
      date: entry.date || '',
      datePrecision: entry.datePrecision || '',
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
    bucketCreated: bucketState.created,
    publicReadUpdated: iamState.updated,
    catalog: CATALOG_PATH,
    images: catalog.length,
    uploaded,
    firestore: 'gallery_images/{variance}',
    storagePrefix: 'gallery/images/',
  }));
}

main().catch((e) => { console.error(e); process.exit(1); });
