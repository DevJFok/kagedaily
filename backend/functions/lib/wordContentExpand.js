// Propose KH-41 curated word-content expands from seed/word-content-batch.json.
// Creates new category docs (e.g. things in space) + idempotent create/retag word docs.
// Categories stored/merged as sorted unique string[] (same as dict-str-low / objective).

const {
  autoTags,
  isPlayableWord,
  mergeCategoryList,
  norm,
  parseWordsPayload,
  categoryDocFor,
} = require('./dictionaryExpand');
const { categoriesEqual, normalizeCategories } = require('./categories');

function loadBatch(batch) {
  if (!batch || !Array.isArray(batch.words)) throw new Error('word-content batch missing words[]');

  const categoryDocs = (batch.category_docs && batch.category_docs.length)
    ? batch.category_docs.map((c) => {
      const name = norm(c.name);
      const parent = c.parent == null || c.parent === '' ? null : norm(c.parent);
      const path = (c.path && c.path.length)
        ? c.path.map((p) => (p == null ? '' : norm(p)))
        : (parent ? [parent, name, ''] : [name, '', '']);
      return {
        name,
        path,
        level: c.level == null ? (parent ? 2 : 1) : c.level,
        parent,
        word_count: c.word_count || 0,
        status: c.status || 'live',
      };
    })
    : (batch.new_categories || []).map((name) => categoryDocFor(name, null));

  const words = batch.words.map((row) => ({
    word: norm(row.word),
    categories: normalizeCategories(row.categories || []),
    why: String(row.why || '').trim(),
  }));

  return { categoryDocs, words };
}

function proposeWordContentExpand({ batch, payload }) {
  const { categoryDocs, words } = loadBatch(batch);
  const { byWord, banned } = parseWordsPayload(payload);

  const additions = [];
  const skippedComplete = [];
  const skippedInvalid = [];
  const byCategory = {};

  for (const row of words) {
    const w = row.word;
    if (!isPlayableWord(w) || banned.has(w)) {
      skippedInvalid.push(w);
      continue;
    }
    const desired = mergeCategoryList(row.categories, autoTags(w));
    const existing = byWord.get(w);
    if (!existing) {
      additions.push({
        word: w,
        action: 'create',
        categories: desired,
        playableCats: normalizeCategories(row.categories),
        why: row.why || 'word-content expand',
        previous: [],
      });
      for (const c of row.categories) byCategory[c] = (byCategory[c] || 0) + 1;
      continue;
    }
    const merged = mergeCategoryList(existing.categories, desired);
    if (categoriesEqual(merged, existing.categories)) {
      skippedComplete.push(w);
      continue;
    }
    additions.push({
      word: w,
      action: 'retag',
      categories: merged,
      playableCats: normalizeCategories(row.categories),
      why: row.why || 'word-content expand',
      previous: normalizeCategories(existing.categories),
    });
    for (const c of row.categories) {
      if (!existing.categories.includes(c)) {
        byCategory[c] = (byCategory[c] || 0) + 1;
      }
    }
  }

  additions.sort((a, b) => a.word.localeCompare(b.word));
  return {
    categoryDocs,
    additions,
    counts: {
      create: additions.filter((a) => a.action === 'create').length,
      retag: additions.filter((a) => a.action === 'retag').length,
      total: additions.length,
      category_docs: categoryDocs.length,
      skipped_complete: skippedComplete.length,
      skipped_invalid: skippedInvalid.length,
      batch_size: words.length,
      by_category: byCategory,
    },
    skippedComplete,
    skippedInvalid,
  };
}

module.exports = {
  loadBatch,
  proposeWordContentExpand,
};
