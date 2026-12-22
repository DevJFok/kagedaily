// Load approved words without one giant kagedaily_words.get().
// Staging's ~68k dictionary made that collection read fail the words Cloud Function
// (HTTP 500, text/plain). Admin category pickers still need every word's membership.
// Sequential 500-doc pages of that dictionary take ~37s from a nearby client; staging
// functions run at 0.5 CPU with a 60s timeout, so Entendre/Staircase admin loads can
// die before the category lists are returned. Larger pages plus id-range reads keep
// the same full scan inside that budget.

const { docsInCategory } = require('./adminCategoryBrowser');

const PAGE_SIZE = 1000;
const MAX_PAGES = 400;
const PLAYABLE_FIELDS = ['word', 'categories'];
const EDITOR_FIELDS = ['word', 'categories', 'plural', 'singular', 'type'];
// Split on document id so the 68k scan can run as a few concurrent range reads.
const WORD_ID_RANGES = [
  { start: '', end: 'd' },
  { start: 'd', end: 'h' },
  { start: 'h', end: 'm' },
  { start: 'm', end: 'p' },
  { start: 'p', end: 's' },
  { start: 's', end: 'v' },
  { start: 'v', end: '{' },
  { start: '{', end: '' },
];

function rowFromDoc(doc) {
  const data = doc && typeof doc.data === 'function' ? (doc.data() || {}) : (doc || {});
  const id = (doc && doc.id) || data.word || data.id || '';
  return {
    id,
    word: data.word || id,
    categories: data.categories,
    plural: data.plural || '',
    singular: data.singular || '',
    type: data.type || 'dictionary',
  };
}

function canRange(query) {
  return query
    && typeof query.startAt === 'function'
    && typeof query.endBefore === 'function';
}

function pageQuery(db, { fields, pageSize, documentId, last, start, end }) {
  let query = db.collection('kagedaily_words');
  if (fields && fields.length && typeof query.select === 'function') {
    query = query.select(...fields);
  }
  if (typeof query.orderBy === 'function') {
    query = query.orderBy(documentId || '__name__');
  }
  if (!last && start && typeof query.startAt === 'function') query = query.startAt(start);
  if (end && typeof query.endBefore === 'function') query = query.endBefore(end);
  if (typeof query.limit === 'function') query = query.limit(pageSize);
  if (last && typeof query.startAfter === 'function') query = query.startAfter(last);
  return query;
}

async function loadRangeRows(db, { fields, pageSize, documentId, start, end }) {
  const rows = [];
  let last = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const snap = await pageQuery(db, { fields, pageSize, documentId, last, start, end }).get();
    const docs = (snap && snap.docs) || [];
    for (const doc of docs) rows.push(rowFromDoc(doc));
    if (docs.length < pageSize) return rows;
    last = docs[docs.length - 1];
  }
  throw new Error('refusing partial read of kagedaily_words');
}

function rangeQueriesSupported(db) {
  try {
    return canRange(db.collection('kagedaily_words'));
  } catch (e) {
    return false;
  }
}

// Page by document id and keep only the requested fields.
async function loadWordRows(db, options) {
  const fields = (options && options.fields) || PLAYABLE_FIELDS;
  const pageSize = (options && options.pageSize) || PAGE_SIZE;
  const documentId = options && options.documentId;
  const parallel = !(options && options.parallel === false) && rangeQueriesSupported(db);
  if (!parallel) {
    return loadRangeRows(db, { fields, pageSize, documentId, start: '', end: '' });
  }
  const parts = await Promise.all(WORD_ID_RANGES.map((range) => loadRangeRows(db, {
    fields,
    pageSize,
    documentId,
    start: range.start,
    end: range.end,
  })));
  return parts.flat();
}

// Staging stores categories as arrays, so array-contains is the cheap path.
// Empty results fall back to a paged scan so legacy comma-separated strings still match.
async function loadWordsInCategory(db, category, options) {
  const key = String(category || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!key) return [];
  const snap = await db.collection('kagedaily_words').where('categories', 'array-contains', key).get();
  const rows = ((snap && snap.docs) || []).map(rowFromDoc);
  if (rows.length) return rows;
  const all = await loadWordRows(db, {
    fields: EDITOR_FIELDS,
    pageSize: options && options.pageSize,
    documentId: options && options.documentId,
  });
  return docsInCategory(all, key);
}

module.exports = {
  PAGE_SIZE,
  PLAYABLE_FIELDS,
  EDITOR_FIELDS,
  WORD_ID_RANGES,
  rowFromDoc,
  loadWordRows,
  loadWordsInCategory,
};
