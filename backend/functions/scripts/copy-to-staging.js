// Copies production Firestore into staging, on demand. Reads project kagedaily and writes only
// project swift-implement-516522-s8. The staging deploy account needs roles/datastore.viewer on
// kagedaily; that role cannot write to production. Accounts, account scores and reviews are not copied.
// Runs from the "Copy production to staging" workflow, which passes a Google access token in SEED_TOKEN.
const PROD = 'kagedaily';
const STAGING = 'swift-implement-516522-s8';
const ROOT_COLLECTIONS = ['kagedaily_words', 'kagedaily_categories', 'kagedaily_banned', 'kagedaily_archive'];
const STATS_PARENT = 'stats/entendre';

function docPrefix(project) {
  return `projects/${project}/databases/(default)/documents/`;
}

function assertCopyDirection() {
  if (PROD !== 'kagedaily') throw new Error('refusing to read from anywhere but production');
  if (STAGING === 'kagedaily' || STAGING === PROD) throw new Error('refusing to write to production');
}

// A collection this copy is allowed to touch. Stats are only the curve documents under stats/entendre.
function isCopyCollection(col) {
  if (ROOT_COLLECTIONS.includes(col)) return true;
  const parts = String(col).split('/');
  return parts.length === 3 && parts[0] === 'stats' && parts[1] === 'entendre' && /^[A-Za-z0-9_-]+$/.test(parts[2]);
}

function relativePath(project, name) {
  const prefix = docPrefix(project);
  if (!String(name).startsWith(prefix)) throw new Error('document is not in ' + project);
  return name.slice(prefix.length);
}

function collectionOf(relative) {
  const parts = String(relative).split('/');
  if (parts.length < 2 || parts.length % 2 !== 0) throw new Error('not a document path: ' + relative);
  return parts.slice(0, -1).join('/');
}

function stagingNameFor(prodName) {
  assertCopyDirection();
  const rel = relativePath(PROD, prodName);
  if (!isCopyCollection(collectionOf(rel))) throw new Error('refusing to copy ' + rel);
  return docPrefix(STAGING) + rel;
}

// Full replacement of each allowed collection: write every production document, delete staging
// documents that production does not have. Every write name is on the staging project.
function planWrites(collections, prodByCollection, stagingByCollection) {
  assertCopyDirection();
  const writes = [];
  for (const col of collections) {
    if (!isCopyCollection(col)) throw new Error('refusing to copy ' + col);
    const prodDocs = prodByCollection[col] || [];
    if (col === 'kagedaily_words' && prodDocs.length === 0) throw new Error('refusing to copy: production word list is empty');
    const prodIds = new Set();
    for (const doc of prodDocs) {
      const rel = relativePath(PROD, doc.name);
      if (collectionOf(rel) !== col) throw new Error('document is outside ' + col);
      prodIds.add(rel.split('/').pop());
      writes.push({ update: { name: stagingNameFor(doc.name), fields: doc.fields || {} } });
    }
    for (const doc of stagingByCollection[col] || []) {
      const rel = relativePath(STAGING, doc.name);
      if (collectionOf(rel) !== col) throw new Error('staging document is outside ' + col);
      if (!prodIds.has(rel.split('/').pop())) writes.push({ delete: docPrefix(STAGING) + rel });
    }
  }
  for (const w of writes) {
    const name = w.update ? w.update.name : w.delete;
    if (!name.startsWith(docPrefix(STAGING))) throw new Error('refusing to write outside staging');
    if (name.startsWith(docPrefix(PROD))) throw new Error('refusing to write to production');
  }
  return writes;
}

function collectionsFromStats(subcollectionIds) {
  const cols = ROOT_COLLECTIONS.slice();
  for (const id of subcollectionIds || []) {
    const col = `${STATS_PARENT}/${id}`;
    if (isCopyCollection(col) && !cols.includes(col)) cols.push(col);
  }
  if (!cols.includes(`${STATS_PARENT}/daily`)) cols.push(`${STATS_PARENT}/daily`);
  if (!cols.includes(`${STATS_PARENT}/endless`)) cols.push(`${STATS_PARENT}/endless`);
  return cols;
}

async function call(token, url, opts) {
  const res = await fetch(url, {
    ...opts,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts && opts.headers) },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${(opts && opts.method) || 'GET'} ${url.split('?')[0]} failed: ${res.status} ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : {};
}

async function listDocuments(token, project, collectionPath) {
  assertCopyDirection();
  if (project !== PROD && project !== STAGING) throw new Error('refusing to read ' + project);
  if (!isCopyCollection(collectionPath)) throw new Error('refusing to read ' + collectionPath);
  const docs = [];
  let pageToken = '';
  for (let page = 0; page < 100; page++) {
    const url = `https://firestore.googleapis.com/v1/${docPrefix(project)}${collectionPath}?pageSize=300`
      + (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const body = await call(token, url);
    docs.push(...(body.documents || []).map((d) => ({ name: d.name, fields: d.fields || {} })));
    pageToken = body.nextPageToken || '';
    if (!pageToken) return docs;
  }
  throw new Error('refusing a partial read of ' + collectionPath);
}

async function listStatsSubcollections(token) {
  const ids = [];
  let pageToken = '';
  for (let page = 0; page < 10; page++) {
    const body = await call(token, `https://firestore.googleapis.com/v1/${docPrefix(PROD)}${STATS_PARENT}:listCollectionIds`, {
      method: 'POST',
      body: JSON.stringify({ pageSize: 300, pageToken }),
    });
    ids.push(...(body.collectionIds || []));
    pageToken = body.nextPageToken || '';
    if (!pageToken) return ids;
  }
  throw new Error('refusing a partial read of stats subcollections');
}

async function commitStaging(token, writes) {
  assertCopyDirection();
  for (let i = 0; i < writes.length; i += 500) {
    const slice = writes.slice(i, i + 500);
    for (const w of slice) {
      const name = w.update ? w.update.name : w.delete;
      if (!name.startsWith(docPrefix(STAGING))) throw new Error('refusing to write outside staging');
    }
    const body = await call(token, `https://firestore.googleapis.com/v1/${docPrefix(STAGING).slice(0, -1)}:batchWrite`, {
      method: 'POST',
      body: JSON.stringify({ writes: slice }),
    });
    const failed = (body.status || []).filter((s) => s && s.code && s.code !== 0);
    if (failed.length) throw new Error(`staging write rejected ${failed.length} documents: ${JSON.stringify(failed[0])}`);
  }
  return writes.length;
}

async function main() {
  assertCopyDirection();
  const token = process.env.SEED_TOKEN;
  if (!token) throw new Error('SEED_TOKEN is not set');
  const collections = collectionsFromStats(await listStatsSubcollections(token));
  const prod = {};
  for (const col of collections) prod[col] = await listDocuments(token, PROD, col);
  const staging = {};
  for (const col of collections) staging[col] = await listDocuments(token, STAGING, col);
  const writes = planWrites(collections, prod, staging);
  const written = await commitStaging(token, writes);
  const counts = Object.fromEntries(collections.map((col) => [col, prod[col].length]));
  console.log(JSON.stringify({ read: PROD, write: STAGING, counts, writes: written }));
}

module.exports = {
  PROD, STAGING, isCopyCollection, stagingNameFor, planWrites, collectionsFromStats, assertCopyDirection,
};

if (require.main === module) {
  main().catch((e) => { console.error(e.message || e); process.exit(1); });
}
