// Backfill deterministic objective category tags on existing word docs (KH-33).
// Tags match dictionaryExpand.autoTags / isHiddenTag taxonomy exactly:
//   - `{n} letters` for length 1–10, or `11 or more letters` for length ≥11
//   - `starts with {firstLetter}`
//   - `starts with letter`
//   - `word length`
// Does not invent subjective categories. Prefer filling gaps over renaming.

const {
  autoTags,
  mergeCategoryList,
  parseWordsPayload,
} = require('./dictionaryExpand');
const { categoriesEqual, normalizeCategories } = require('./categories');

function proposeObjectiveBackfill({ payload }) {
  const { byWord } = parseWordsPayload(payload);
  const additions = [];
  let alreadyComplete = 0;

  for (const [word, existing] of [...byWord.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const desired = mergeCategoryList(existing.categories, autoTags(word));
    if (categoriesEqual(desired, existing.categories)) {
      alreadyComplete += 1;
      continue;
    }
    additions.push({
      word,
      action: 'retag',
      categories: desired,
      previous: normalizeCategories(existing.categories),
      added: desired.filter((c) => !existing.categories.includes(c)),
    });
  }

  return {
    additions,
    counts: {
      retag: additions.length,
      already_complete: alreadyComplete,
      scanned: byWord.size,
    },
  };
}

module.exports = {
  proposeObjectiveBackfill,
};
