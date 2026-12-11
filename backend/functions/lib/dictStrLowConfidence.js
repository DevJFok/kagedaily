// Propose low-confidence DICT_STR placements from seed/dict-str-low-batch.json (KH-17).
// Idempotent: create missing words; retag when proposed/objective cats are incomplete.

const {
  autoTags,
  isPlayableWord,
  mergeCategoryList,
  norm,
  parseWordsPayload,
} = require('./dictionaryExpand');
const { categoriesEqual, normalizeCategories } = require('./categories');

function loadBatch(batch) {
  if (!batch || !Array.isArray(batch.words)) throw new Error('dict-str-low batch missing words[]');
  return batch.words.map((row) => {
    const word = norm(row.word);
    const categories = normalizeCategories(row.categories || []);
    return {
      word,
      categories,
      why: String(row.why || '').trim(),
    };
  });
}

function proposeDictStrLowConfidence({ batch, payload }) {
  const rows = loadBatch(batch);
  const { byWord, banned } = parseWordsPayload(payload);

  const additions = [];
  const skippedComplete = [];
  const skippedInvalid = [];

  for (const row of rows) {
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
        why: row.why || 'low-confidence proposal',
        previous: [],
      });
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
      why: row.why || 'low-confidence proposal',
      previous: normalizeCategories(existing.categories),
    });
  }

  additions.sort((a, b) => a.word.localeCompare(b.word));
  return {
    additions,
    counts: {
      create: additions.filter((a) => a.action === 'create').length,
      retag: additions.filter((a) => a.action === 'retag').length,
      total: additions.length,
      skipped_complete: skippedComplete.length,
      skipped_invalid: skippedInvalid.length,
      batch_size: rows.length,
    },
    skippedComplete,
    skippedInvalid,
  };
}

module.exports = {
  loadBatch,
  proposeDictStrLowConfidence,
};
