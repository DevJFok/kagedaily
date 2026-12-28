// Takes category tags off words. The word itself always stays in the list.
const { normalizeCategories } = require('./categories');

function proposeRemovals(remove, payload) {
  const have = new Map((payload.wordRows || []).slice(1).map((r) => [r[1], normalizeCategories(r[0])]));
  return (remove || []).map(({ word, categories }) => {
    const before = have.get(word) || [];
    const after = before.filter((c) => !categories.includes(c));
    if (after.length === before.length) return null; // not tagged: nothing to do
    return { word, action: 'retag', categories: after, playableCats: after, why: 'category removed', removed: true };
  }).filter(Boolean);
}

module.exports = { proposeRemovals };
