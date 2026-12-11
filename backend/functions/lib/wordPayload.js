// Builds the word list the game reads from Firestore. Same row shape as the Sheets tabs it replaces
// (word_list and ban_list), so the front end keeps one parser for both sources.
// category cell is a string[] of category ids (legacy comma strings are normalized on the way out).
const { normalizeCategories } = require('./categories');

const HEADER = ['category', 'word', 'status', 'plural form', 'singular form'];

function buildWordPayload(words, banned) {
  const wordRows = [HEADER];
  for (const w of words) {
    if (!w || !w.word) continue;
    wordRows.push([normalizeCategories(w.categories), w.word, 'approved', w.plural || '', w.singular || '']);
  }
  const blockRows = [['word']];
  for (const b of banned) {
    if (b && b.word) blockRows.push([b.word]);
  }
  return { wordRows, blockRows };
}

module.exports = { buildWordPayload };
