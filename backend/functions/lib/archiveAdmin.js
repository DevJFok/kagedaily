// Daily puzzle schedule, managed on the admin page and stored in Firestore kagedaily_archive (one document per date).
// Pure helpers here; the endpoints in index.js do the reads and writes.

// Tags kept on words for future modes, never used as daily categories. Same rule as isHiddenTag in entendre/remote.js.
function isHiddenTag(c) {
  return c === 'starts with letter' || c === 'word length' || /^starts with [a-z]$/.test(c) || /^(\d+ letters|11 or more letters)$/.test(c);
}

function normCat(v) {
  return String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
}

// Word documents ({ categories: 'a,b,c' }) -> Map of playable category -> Set of words.
function categoryWords(wordDocs) {
  const out = new Map();
  for (const w of wordDocs) {
    if (!w || !w.word) continue;
    for (const c of String(w.categories || '').split(',').map(normCat).filter(Boolean)) {
      if (isHiddenTag(c)) continue;
      if (!out.has(c)) out.set(c, new Set());
      out.get(c).add(w.word);
    }
  }
  return out;
}

function sharedCount(map, a, b) {
  const x = map.get(a), y = map.get(b);
  if (!x || !y) return 0;
  let n = 0;
  for (const w of x) if (y.has(w)) n++;
  return n;
}

// Checks one schedule change from the admin page. body: { date, category_a, category_b } or { date, clear: true }.
function validateArchiveChange(body, playable) {
  body = body || {};
  const date = String(body.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + 'T00:00:00Z'))) {
    return { ok: false, error: 'date must be YYYY-MM-DD' };
  }
  if (body.clear === true) return { ok: true, value: { date, clear: true } };
  const a = normCat(body.category_a), b = normCat(body.category_b);
  if (!a || !b) return { ok: false, error: 'pick both categories' };
  if (a === b) return { ok: false, error: 'pick two different categories' };
  if (!playable.has(a)) return { ok: false, error: 'no words in category: ' + a };
  if (!playable.has(b)) return { ok: false, error: 'no words in category: ' + b };
  return { ok: true, value: { date, category_a: a, category_b: b } };
}

module.exports = { isHiddenTag, categoryWords, sharedCount, validateArchiveChange, normCat };
