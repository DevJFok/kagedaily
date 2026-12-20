// Off-request dictionary snapshot: dump Firestore words + bans to the same
// { wordRows, blockRows } JSON the games already load from /api/words.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { fieldCategories } = require('./categories');
const { buildWordPayload } = require('./wordPayload');
const { STAGING_PROJECT, PROD_PROJECT, assertProjectAllowed } = require('./dictionaryExpand');

const DEFAULT_MIN_WORDS = 1000;

function fieldString(fields, key) {
  const f = fields && fields[key];
  if (!f) return '';
  if (f.stringValue != null) return f.stringValue;
  return '';
}

function wordsFromDocs(docs) {
  return (docs || []).map((d) => ({
    word: fieldString(d.fields, 'word') || d.id,
    categories: fieldCategories(d.fields),
    plural: fieldString(d.fields, 'plural') || null,
    singular: fieldString(d.fields, 'singular') || null,
  }));
}

function bansFromDocs(docs) {
  return (docs || []).map((d) => ({ word: fieldString(d.fields, 'word') || d.id }));
}

function snapshotCounts(payload) {
  const wordRows = payload && payload.wordRows ? payload.wordRows : [];
  const blockRows = payload && payload.blockRows ? payload.blockRows : [];
  return {
    words: Math.max(0, wordRows.length - 1),
    bans: Math.max(0, blockRows.length - 1),
  };
}

function assertSnapshot(payload, { minWords = DEFAULT_MIN_WORDS } = {}) {
  if (!payload || !Array.isArray(payload.wordRows) || !Array.isArray(payload.blockRows)) {
    throw new Error('snapshot is missing wordRows/blockRows');
  }
  const counts = snapshotCounts(payload);
  if (counts.words < minWords) {
    throw new Error(`snapshot has ${counts.words} words; refusing to publish below ${minWords}`);
  }
  return counts;
}

async function listCollection(token, project, collection, allowProd) {
  assertProjectAllowed(project, { allowProd });
  const docs = [];
  let pageToken = '';
  const base = `projects/${project}/databases/(default)/documents/${collection}`;
  for (let page = 0; page < 400; page++) {
    const url = `https://firestore.googleapis.com/v1/${base}?pageSize=300`
      + (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`list ${collection} failed: ${res.status} ${await res.text()}`);
    const body = await res.json();
    for (const d of body.documents || []) {
      docs.push({ id: d.name.split('/').pop(), fields: d.fields || {} });
    }
    pageToken = body.nextPageToken || '';
    if (!pageToken) return docs;
  }
  throw new Error('refusing partial read of ' + collection);
}

async function loadPayloadFromFirestore({ token, projectId, allowProd, publicWords }) {
  if (!token && !publicWords) throw new Error('SEED_TOKEN is required to export the words snapshot');
  if (!token && publicWords && projectId !== STAGING_PROJECT) {
    throw new Error('public word reads are staging-only');
  }
  const wordDocs = await listCollection(token, projectId, 'kagedaily_words', allowProd);
  let banDocs = [];
  if (token) {
    banDocs = await listCollection(token, projectId, 'kagedaily_banned', allowProd);
  } else if (!publicWords) {
    throw new Error('SEED_TOKEN is required to read bans');
  }
  return buildWordPayload(wordsFromDocs(wordDocs), bansFromDocs(banDocs));
}

function writeSnapshot(outPath, payload, { gzipFile = false } = {}) {
  const resolved = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const json = JSON.stringify(payload);
  fs.writeFileSync(resolved, json);
  const gz = zlib.gzipSync(Buffer.from(json), { level: 9 });
  let gzipPath = '';
  if (gzipFile) {
    gzipPath = resolved.endsWith('.gz') ? resolved : resolved + '.gz';
    fs.writeFileSync(gzipPath, gz);
  }
  return {
    path: resolved,
    bytes: Buffer.byteLength(json),
    gzipPath,
    gzipBytes: gz.length,
    ...snapshotCounts(payload),
  };
}

module.exports = {
  DEFAULT_MIN_WORDS,
  STAGING_PROJECT,
  PROD_PROJECT,
  fieldString,
  wordsFromDocs,
  bansFromDocs,
  snapshotCounts,
  assertSnapshot,
  listCollection,
  loadPayloadFromFirestore,
  writeSnapshot,
};
