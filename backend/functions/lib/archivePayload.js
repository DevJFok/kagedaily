// Builds the daily-category archive the game reads. Same row shape as the Archive tab it replaces
// (date, category_a, category_b), so the front end's parser is reused.
const HEADER = ['date', 'category_a', 'category_b'];

function buildArchivePayload(entries) {
  const archiveRows = [HEADER];
  for (const e of entries) {
    if (!e || !e.date) continue;
    archiveRows.push([e.date, e.category_a || '', e.category_b || '']);
  }
  return { archiveRows };
}

module.exports = { buildArchivePayload };
