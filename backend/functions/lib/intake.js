// Word intake from players. Ported from doPost in apps-script/Code.gs.
// Each device can submit up to DAILY_CAP words per UTC day.
const DAILY_CAP = 50;
const BATCH_MAX = 50;

function norm(v) {
  return String(v == null ? '' : v).trim().toLowerCase();
}

// store: { getCap(key, date), addCap(key, date, n), isKnownWord(w), isBanned(w), hasPendingReview(w, cats), writeReviews(rows) }
async function intake(store, { deviceKey, date, items, now }) {
  if (!deviceKey || !Array.isArray(items) || !items.length) {
    return { status: 400, body: { ok: false, error: 'nothing to add' } };
  }
  const used = await store.getCap(deviceKey, date);
  const room = DAILY_CAP - used;
  if (room <= 0) return { status: 429, body: { ok: false, error: 'daily limit reached' } };

  const rows = [];
  const seen = {};
  let skipped = 0;
  for (const item of items.slice(0, BATCH_MAX)) {
    const word = norm(item && item.word);
    const cats = norm(item && item.categories);
    const key = `${word}|${cats}`;
    const valid = /^[a-z]+$/.test(word) && word.length >= 2 && word.length <= 30 && cats && rows.length < room;
    if (!valid || seen[key]) { skipped++; continue; }
    if ((await store.isBanned(word)) || (await store.isKnownWord(word)) || (await store.hasPendingReview(word, cats))) {
      skipped++;
      continue;
    }
    seen[key] = true;
    rows.push({ word, categories: cats, status: 'pending', created_at: now });
  }
  if (rows.length) {
    await store.writeReviews(rows);
    await store.addCap(deviceKey, date, rows.length);
  }
  return { status: 200, body: { ok: true, added: rows.length, skipped } };
}

module.exports = { intake, DAILY_CAP, BATCH_MAX };
