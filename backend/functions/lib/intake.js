// Word intake from players. Ported from doPost in apps-script/Code.gs.
// Each device can submit up to DAILY_CAP words per UTC day.
const DAILY_CAP = 200;
const BATCH_MAX = 50;

function norm(v) {
  return String(v == null ? '' : v).trim().toLowerCase();
}

function gameOf(item) {
  const g = norm(item && (item.game || item.game_id));
  if (g === 'staircase') return 'staircase';
  if (g === 'word-chain' || g === 'wordchain') return 'word-chain';
  return 'entendre';
}

// store: { getCap(key, date), addCap(key, date, n), knownWithCategories(w, cats), isBanned(w), hasPendingReview(w, cats), writeReviews(rows) }
async function intake(store, { deviceKey, date, items, now }) {
  if (!deviceKey || !Array.isArray(items) || !items.length) {
    return { status: 400, body: { ok: false, error: 'nothing to add' } };
  }
  const used = await store.getCap(deviceKey, date);
  const room = DAILY_CAP - used;
  if (room <= 0) return { status: 429, body: { ok: false, error: 'daily limit reached' } };

  // Every refused word is counted, repeats included, so coverage can be measured. Words only, no player data.
  const refused = items.slice(0, BATCH_MAX).map((item) => ({ word: norm(item && item.word), game: gameOf(item) }))
    .filter((r) => /^[a-z]{2,30}$/.test(r.word)).slice(0, room);
  if (refused.length && store.tallyRefused) {
    // A failed count never stops the words from reaching review.
    try { await store.tallyRefused(date, refused); } catch (e) { console.error('refused tally failed', e && e.message); }
  }

  const rows = [];
  const seen = {};
  let skipped = 0;
  for (const item of items.slice(0, BATCH_MAX)) {
    const word = norm(item && item.word);
    const cats = norm(item && item.categories);
    const game = gameOf(item);
    const key = `${game}|${word}|${cats}`;
    const valid = /^[a-z]+$/.test(word) && word.length >= 2 && word.length <= 30 && cats && rows.length < room;
    if (!valid || seen[key]) { skipped++; continue; }
    // A word already in the list is skipped only when it carries every category the player submitted.
    // If the player thinks it fits a category it doesn't have yet, it goes to review.
    if ((await store.isBanned(word)) || (await store.knownWithCategories(word, cats)) || (await store.hasPendingReview(word, cats))) {
      skipped++;
      continue;
    }
    seen[key] = true;
    // game tags the source admin queue; approve/reject still write the shared word/ban stores.
    rows.push({ word, categories: cats, status: 'pending', created_at: now, game });
  }
  if (rows.length) {
    await store.writeReviews(rows);
    await store.addCap(deviceKey, date, rows.length);
  }
  return { status: 200, body: { ok: true, added: rows.length, skipped } };
}

module.exports = { intake, DAILY_CAP, BATCH_MAX };
