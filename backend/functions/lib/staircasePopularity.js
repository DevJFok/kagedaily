// Staircase word popularity: per day+category counters, incremented when a player
// accepts a word. Relative frequency within a length drives finish scoring.

const WORD_RE = /^[a-z]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CAT_RE = /^[a-z0-9][a-z0-9 _-]{0,48}$/;

function normWord(w) {
  return String(w || '').trim().toLowerCase();
}

function normCategory(c) {
  return String(c || '').trim().toLowerCase();
}

function dayDocId(date, category) {
  // Slash-free id so it can sit under staircase_popularity/{id}/…
  return `${date}__${normCategory(category).replace(/\s+/g, '_')}`;
}

function validateIncrement({ date, category, word, deviceKey }) {
  const d = String(date || '');
  const cat = normCategory(category);
  const w = normWord(word);
  const key = String(deviceKey || '').slice(0, 64);
  if (!DATE_RE.test(d)) return { ok: false, error: 'bad date' };
  if (!CAT_RE.test(cat)) return { ok: false, error: 'bad category' };
  if (!WORD_RE.test(w) || w.length < 3 || w.length > 12) return { ok: false, error: 'bad word' };
  if (!key) return { ok: false, error: 'missing device' };
  return { ok: true, value: { date: d, category: cat, word: w, deviceKey: key } };
}

// store: { runTransaction(fn), doc(path) } — thin wrapper around Firestore.
// Increments once per device+word+day+category. Returns { added, count }.
async function incrementWord(store, { date, category, word, deviceKey, now }) {
  const checked = validateIncrement({ date, category, word, deviceKey });
  if (!checked.ok) return { status: 400, body: { ok: false, error: checked.error } };
  const v = checked.value;
  const dayId = dayDocId(v.date, v.category);
  const wordPath = `staircase_popularity/${dayId}/words/${v.word}`;
  const ledgerPath = `staircase_popularity/${dayId}/seen/${v.deviceKey}_${v.word}`;

  const result = await store.runTransaction(async (tx) => {
    const ledgerRef = store.doc(ledgerPath);
    const wordRef = store.doc(wordPath);
    const [ledgerSnap, wordSnap] = await Promise.all([tx.get(ledgerRef), tx.get(wordRef)]);
    const prev = wordSnap.exists ? Number((wordSnap.data() || {}).count) || 0 : 0;
    if (ledgerSnap.exists) {
      return { added: 0, count: prev, duplicate: true };
    }
    const next = prev + 1;
    tx.set(ledgerRef, { word: v.word, device_key: v.deviceKey, created_at: now });
    tx.set(wordRef, {
      word: v.word,
      length: v.word.length,
      category: v.category,
      date: v.date,
      count: next,
      updated_at: now,
    });
    return { added: 1, count: next, duplicate: false };
  });

  return { status: 200, body: { ok: true, ...result } };
}

async function readPopularity(store, { date, category }) {
  const d = String(date || '');
  const cat = normCategory(category);
  if (!DATE_RE.test(d)) return { status: 400, body: { ok: false, error: 'bad date' } };
  if (!CAT_RE.test(cat)) return { status: 400, body: { ok: false, error: 'bad category' } };
  const dayId = dayDocId(d, cat);
  const docs = await store.list(`staircase_popularity/${dayId}/words`);
  const counts = {};
  docs.forEach((row) => {
    const w = normWord(row.id || (row.data && row.data.word));
    const n = Number(row.data && row.data.count) || 0;
    if (WORD_RE.test(w) && n > 0) counts[w] = n;
  });
  return { status: 200, body: { ok: true, date: d, category: cat, counts } };
}

module.exports = {
  validateIncrement, incrementWord, readPopularity, dayDocId, normWord, normCategory,
};
