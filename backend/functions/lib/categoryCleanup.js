// Staging naming cleanups for KH-7.
// 1) plant → plants (retag words; drop orphan plant tag)
// 2) first name → name (retag words; remap Entendre archive days)
// street names / nyc street names are intentionally left as parent/child — no merge.

const STAGING_PROJECT = 'swift-implement-516522-s8';
const PROD_PROJECT = 'kagedaily';

function norm(v) {
  return String(v == null ? '' : v).trim().toLowerCase();
}

function parseCategoriesField(raw) {
  return String(raw || '').split(',').map(norm).filter(Boolean);
}

function joinCategories(list) {
  return [...new Set(list.map(norm).filter(Boolean))].sort().join(',');
}

function planWordRetags(wordDocs) {
  // wordDocs: [{ id, categories: string, ... }]
  const changes = [];
  for (const doc of wordDocs) {
    const word = norm(doc.id || doc.word);
    const before = parseCategoriesField(doc.categories);
    let after = before.slice();
    let reason = [];

    if (after.includes('plant')) {
      after = after.filter((c) => c !== 'plant');
      if (!after.includes('plants')) after.push('plants');
      reason.push('plant→plants');
    }
    if (after.includes('first name')) {
      after = after.filter((c) => c !== 'first name');
      if (!after.includes('name')) after.push('name');
      reason.push('first name→name');
    }
    // jaimie must remain a real female name (never strip female name / name when cleaning first name).
    if (word === 'jaimie') {
      if (!after.includes('female name')) { after.push('female name'); reason.push('ensure female name'); }
      if (!after.includes('name')) { after.push('name'); reason.push('ensure name'); }
    }

    after = [...new Set(after)].sort();
    if (after.join(',') === before.slice().sort().join(',')) continue;
    changes.push({
      word,
      action: 'retag',
      reason: reason.join(','),
      previous: before.slice().sort(),
      categories: after,
    });
  }
  return changes;
}

function planArchiveRemaps(archiveDocs) {
  // archiveDocs: [{ date, category_a, category_b }]
  const changes = [];
  for (const doc of archiveDocs) {
    const date = String(doc.date || doc.id || '').trim();
    let a = norm(doc.category_a);
    let b = norm(doc.category_b);
    const before = { category_a: a, category_b: b };
    let changed = false;
    if (a === 'first name') { a = 'name'; changed = true; }
    if (b === 'first name') { b = 'name'; changed = true; }
    if (!changed || !date) continue;
    changes.push({
      date,
      action: 'remap',
      previous: before,
      category_a: a,
      category_b: b,
    });
  }
  return changes;
}

function encodeValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encodeValue) } };
  if (typeof v === 'object') {
    return {
      mapValue: {
        fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encodeValue(x)])),
      },
    };
  }
  return { stringValue: String(v) };
}

function assertProjectAllowed(projectId, { allowProd = false } = {}) {
  if (projectId === STAGING_PROJECT) return;
  if (projectId === PROD_PROJECT) {
    if (!allowProd) throw new Error('refusing to write to production without allowProd');
    return;
  }
  throw new Error(`refusing project ${projectId}; expected ${STAGING_PROJECT} or ${PROD_PROJECT}`);
}

function assertStagingOnly(projectId) {
  assertProjectAllowed(projectId, { allowProd: false });
  if (projectId !== STAGING_PROJECT) throw new Error(`refusing write: want ${STAGING_PROJECT}, got ${projectId}`);
}

function writesForWordRetags(changes, projectId = STAGING_PROJECT, now = new Date(), { allowProd = false } = {}) {
  assertProjectAllowed(projectId, { allowProd });
  const db = `projects/${projectId}/databases/(default)/documents`;
  return changes.map((c) => ({
    update: {
      name: `${db}/kagedaily_words/${c.word}`,
      fields: {
        categories: encodeValue(c.categories.join(',')),
        approved_at: encodeValue(now),
      },
    },
    updateMask: { fieldPaths: ['categories', 'approved_at'] },
  }));
}

function writesForArchiveRemaps(changes, projectId = STAGING_PROJECT, { allowProd = false } = {}) {
  assertProjectAllowed(projectId, { allowProd });
  const db = `projects/${projectId}/databases/(default)/documents`;
  return changes.map((c) => ({
    update: {
      name: `${db}/kagedaily_archive/${c.date}`,
      fields: {
        date: encodeValue(c.date),
        category_a: encodeValue(c.category_a),
        category_b: encodeValue(c.category_b),
      },
    },
    updateMask: { fieldPaths: ['date', 'category_a', 'category_b'] },
  }));
}

// Drop orphan category docs so they are not offered as known tree names.
function deletesForOrphanCategories(names, projectId = STAGING_PROJECT, { allowProd = false } = {}) {
  assertProjectAllowed(projectId, { allowProd });
  const db = `projects/${projectId}/databases/(default)/documents`;
  return names.map((name) => ({ delete: `${db}/kagedaily_categories/${name}` }));
}

const ORPHAN_CATEGORY_DOCS = ['plant', 'first name'];

// CATS_RAW keys that are not mapped into a live playable category by dictionaryExpand SOURCE_MAP.
function unmappedCatsRawReview(catsRaw, livePlayableCats, sourceMap) {
  const mappedSources = new Set(sourceMap.map((e) => e.source));
  const live = new Set([...livePlayableCats].map(norm));
  const out = [];
  for (const key of Object.keys(catsRaw || {}).sort()) {
    if (mappedSources.has(key)) continue;
    if (live.has(norm(key))) continue; // already a live category name
    const words = String(catsRaw[key] || '').split(/\s+/).map(norm).filter((w) => /^[a-z]+$/.test(w) && w.length >= 3 && w.length <= 12);
    const uniq = [...new Set(words)];
    out.push({
      proposed_category: key,
      sample_words: uniq.slice(0, 12),
      candidate_count: uniq.length,
      why: 'Present in bundled CATS_RAW / offline puzzle pool, but not among current live Firestore playable categories. Needs manual review before any import.',
    });
  }
  return out;
}

module.exports = {
  STAGING_PROJECT,
  PROD_PROJECT,
  ORPHAN_CATEGORY_DOCS,
  norm,
  parseCategoriesField,
  joinCategories,
  planWordRetags,
  planArchiveRemaps,
  writesForWordRetags,
  writesForArchiveRemaps,
  deletesForOrphanCategories,
  unmappedCatsRawReview,
  assertStagingOnly,
  assertProjectAllowed,
  encodeValue,
};
