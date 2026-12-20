// Load approved words without one giant kagedaily_words.get().
// Staging's ~68k dictionary made that collection read fail the words Cloud Function
// (HTTP 500, text/plain). Admin category pickers still need every word's membership.

const { docsInCategory } = require('./adminCategoryBrowser');

const PAGE_SIZE = 500;
const MAX_PAGES = 400;
const PLAYABLE_FIELDS = ['word', 'categories'];
const EDITOR_FIELDS = ['word', 'categories', 'plural', 'singular', 'type'];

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

function pageQuery(db, { fields, pageSize, documentId, last }) {
  let query = db.collection('kagedaily_words');
  if (fields && fields.length && typeof query.select === 'function') {
    query = query.select(...fields);
  }
  if (typeof query.orderBy === 'function') {
    query = query.orderBy(documentId || '__name__');
  }
  if (typeof query.limit === 'function') query = query.limit(pageSize);
  if (last && typeof query.startAfter === 'function') query = query.startAfter(last);
  return query;
}

// Page by document id and keep only the requested fields.
async function loadWordRows(db, options) {
  const fields = (options && options.fields) || PLAYABLE_FIELDS;
  const pageSize = (options && options.pageSize) || PAGE_SIZE;
  const documentId = options && options.documentId;
  const rows = [];
  let last = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const snap = await pageQuery(db, { fields, pageSize, documentId, last }).get();
    const docs = (snap && snap.docs) || [];
    for (const doc of docs) rows.push(rowFromDoc(doc));
    if (docs.length < pageSize) return rows;
    last = docs[docs.length - 1];
  }
  throw new Error('refusing partial read of kagedaily_words');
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
  rowFromDoc,
  loadWordRows,
  loadWordsInCategory,
};
