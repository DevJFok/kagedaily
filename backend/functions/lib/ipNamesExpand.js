// Propose IP-specific name creates from seed/ip-names-batch.json.
// Creates new entertainment child categories + approved word docs (staging by default).

const {
  autoTags,
  isPlayableWord,
  mergeCategoryList,
  norm,
  parseWordsPayload,
  categoryDocFor,
} = require('./dictionaryExpand');

function loadBatch(batch) {
  if (!batch || !Array.isArray(batch.words)) throw new Error('ip-names batch missing words[]');
  const parent = norm(batch.parent || 'entertainment');
  const categoryDocs = (batch.category_docs && batch.category_docs.length)
    ? batch.category_docs.map((c) => ({
      name: norm(c.name),
      path: (c.path || [parent, norm(c.name), '']).map(norm),
      level: c.level == null ? 2 : c.level,
      parent: c.parent == null ? parent : (c.parent ? norm(c.parent) : null),
      word_count: c.word_count || 0,
      status: c.status || 'live',
    }))
    : (batch.new_categories || []).map((name) => categoryDocFor(name, parent));
  const words = batch.words.map((row) => {
    const word = norm(row.word);
    const cats = [].concat(row.categories || []).map(norm).filter(Boolean);
    if (!cats.includes(parent)) cats.push(parent);
    return { word, categories: cats, ip: norm(row.ip || '') };
  });
  return { parent, categoryDocs, words };
}

function proposeIpNamesExpand({ batch, payload }) {
  const { parent, categoryDocs, words } = loadBatch(batch);
  const { byWord, banned } = parseWordsPayload(payload);

  const additions = [];
  const skippedExisting = [];
  const skippedInvalid = [];
  const byCategory = {};

  for (const row of words) {
    const w = row.word;
    if (!isPlayableWord(w) || banned.has(w)) {
      skippedInvalid.push(w);
      continue;
    }
    if (byWord.has(w)) {
      skippedExisting.push(w);
      continue;
    }
    const playable = mergeCategoryList(row.categories, [parent]);
    const categories = mergeCategoryList(playable, autoTags(w));
    additions.push({
      word: w,
      action: 'create',
      categories,
      playableCats: playable,
      ip: row.ip,
    });
    for (const c of playable) {
      if (c === parent) continue;
      byCategory[c] = (byCategory[c] || 0) + 1;
    }
  }

  additions.sort((a, b) => a.word.localeCompare(b.word));
  return {
    parent,
    categoryDocs,
    additions,
    counts: {
      create: additions.length,
      category_docs: categoryDocs.length,
      skipped_existing: skippedExisting.length,
      skipped_invalid: skippedInvalid.length,
      by_category: byCategory,
    },
    skippedExisting,
    skippedInvalid,
  };
}

module.exports = {
  loadBatch,
  proposeIpNamesExpand,
};
