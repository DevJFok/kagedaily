// Daily puzzle schedule, managed on the admin page and stored in Firestore kagedaily_archive (one document per date).
// Pure helpers here; the endpoints in index.js do the reads and writes.

const { parseCategoriesField } = require('./categories');

// Starts-with tags stay hidden from daily pickers. Length tags ("9 letters", "11 or more letters") are playable
// Entendre daily categories. Same rule as isHiddenTag in entendre/remote.js.
function isHiddenTag(c) {
  return c === 'starts with letter' || c === 'word length' || /^starts with [a-z]$/.test(c);
}

function normCat(v) {
  return String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
}

// Word documents ({ categories: string[] | 'a,b,c' }) -> Map of playable category -> Set of words.
function categoryWords(wordDocs) {
  const out = new Map();
  for (const w of wordDocs) {
    if (!w || !w.word) continue;
    for (const raw of parseCategoriesField(w.categories)) {
      const c = normCat(raw);
      if (!c || isHiddenTag(c)) continue;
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

function sortedWords(set) {
  return [...(set || [])].sort();
}

// Words in one playable category (sorted). Empty when the category is missing.
function wordsInCategory(map, category) {
  return sortedWords(map && map.get(normCat(category)));
}

// Intersection of two playable categories (sorted) — Entendre “both” / AB answers.
function sharedWords(map, a, b) {
  const x = map.get(normCat(a)), y = map.get(normCat(b));
  if (!x || !y) return [];
  const out = [];
  for (const w of x) if (y.has(w)) out.push(w);
  return out.sort();
}

// Entendre answer sheet for a pair: both (AB), A-only, B-only — same partition as scoring types.
function partitionPair(map, a, b) {
  const na = normCat(a), nb = normCat(b);
  const x = (map && map.get(na)) || new Set();
  const y = (map && map.get(nb)) || new Set();
  const both = [];
  const aOnly = [];
  const bOnly = [];
  for (const w of x) (y.has(w) ? both : aOnly).push(w);
  for (const w of y) if (!x.has(w)) bOnly.push(w);
  both.sort();
  aOnly.sort();
  bOnly.sort();
  return {
    a: na,
    b: nb,
    both,
    aOnly,
    bOnly,
    counts: { both: both.length, aOnly: aOnly.length, bOnly: bOnly.length },
  };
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

// Staircase ladder is lengths 3–12; a schedulable category needs a valid answer for each rung.
// Same rule as staircase/daily.js hasFullLadder / missingLadderLengths.
const STAIR_MIN_LEN = 3;
const STAIR_MAX_LEN = 12;
// Bonus steps above 12 carry on while each next length has a word.
const STAIR_TOP_LEN = 30;
const STAIR_LADDER_RUNGS = STAIR_MAX_LEN - STAIR_MIN_LEN + 1;
// Legacy alias: full ladder size (was "at least 3 lengths").
const STAIR_MIN_RUNGS = STAIR_LADDER_RUNGS;

function lengthsForWords(words) {
  const have = {};
  for (const raw of words || []) {
    const w = String(raw || '').trim().toLowerCase();
    if (!/^[a-z]+$/.test(w)) continue;
    const n = w.length;
    if (n >= STAIR_MIN_LEN && n <= STAIR_TOP_LEN) have[n] = true;
  }
  const out = [];
  let full = true;
  for (let n = STAIR_MIN_LEN; n <= STAIR_MAX_LEN; n++) {
    if (have[n]) out.push(n);
    else full = false;
  }
  for (let n = STAIR_MAX_LEN + 1; full && have[n]; n++) out.push(n);
  return out;
}

function missingLadderLengths(words) {
  const have = {};
  for (const n of lengthsForWords(words)) have[n] = true;
  const missing = [];
  for (let n = STAIR_MIN_LEN; n <= STAIR_MAX_LEN; n++) {
    if (!have[n]) missing.push(n);
  }
  return missing;
}

// playable: Map category -> Set of words (from categoryWords).
function staircaseCategories(playable) {
  const out = [];
  for (const [name, set] of playable || []) {
    const lengths = lengthsForWords(set);
    if (missingLadderLengths(set).length) continue;
    out.push({ name, words: set.size, lengths: lengths.length, length_list: lengths });
  }
  out.sort((a, b) => (a.name < b.name ? -1 : 1));
  return out;
}

// body: { date, category } or { date, clear: true }. playable: Map from categoryWords.
function validateStaircaseArchiveChange(body, playable) {
  body = body || {};
  const date = String(body.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + 'T00:00:00Z'))) {
    return { ok: false, error: 'date must be YYYY-MM-DD' };
  }
  if (body.clear === true) return { ok: true, value: { date, clear: true } };
  const category = normCat(body.category);
  if (!category) return { ok: false, error: 'pick a category' };
  if (!playable || !playable.has(category)) return { ok: false, error: 'no words in category: ' + category };
  const set = playable.get(category);
  const missing = missingLadderLengths(set);
  if (missing.length) {
    return {
      ok: false,
      error: 'category missing rung lengths ' + missing.join(',') + ': ' + category,
    };
  }
  const lengths = lengthsForWords(set);
  return { ok: true, value: { date, category, lengths: lengths.length } };
}

function isValidDate(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date + 'T00:00:00Z'));
}

// Gallery / Which First: schedule a theme pack id per day.
// body: { date, pack_id } or { date, clear: true }.
// knownPackIds: optional Set/array of allowed ids; when omitted any non-empty pack_id is accepted
// (admin UI loads pack lists from static puzzles.json; backend does not re-parse those files).
function validatePackArchiveChange(body, knownPackIds) {
  body = body || {};
  const date = String(body.date || '').trim();
  if (!isValidDate(date)) return { ok: false, error: 'date must be YYYY-MM-DD' };
  if (body.clear === true) return { ok: true, value: { date, clear: true } };
  const packId = String(body.pack_id || body.packId || '').trim();
  if (!packId) return { ok: false, error: 'pick a pack' };
  if (knownPackIds) {
    const set = knownPackIds instanceof Set ? knownPackIds : new Set(knownPackIds);
    if (set.size && !set.has(packId)) return { ok: false, error: 'unknown pack: ' + packId };
  }
  return { ok: true, value: { date, pack_id: packId } };
}

// Word Chain: schedule a day's starting letter (a–z), theme category, or both. Empty means automatic.
// body: { date, letter, theme } or { date, clear: true }.
function validateLetterArchiveChange(body) {
  body = body || {};
  const date = String(body.date || '').trim();
  if (!isValidDate(date)) return { ok: false, error: 'date must be YYYY-MM-DD' };
  if (body.clear === true) return { ok: true, value: { date, clear: true } };
  const letter = String(body.letter || '').trim().toLowerCase();
  const theme = String(body.theme || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (letter ? !/^[a-z]$/.test(letter) : !theme) return { ok: false, error: 'letter must be a–z' };
  if (theme.length > 40 || (theme && !/^[a-z0-9 ]+$/.test(theme))) return { ok: false, error: 'not a theme category' };
  return { ok: true, value: { date, letter, theme } };
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');

// MadeHere has no categories or packs. A day's puzzle is five distinct product ids.
// body: { date, product_ids } or { date, clear: true }.
const MADEHERE_ROUNDS = 5;
const PRODUCT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validateMadeHereArchiveChange(body, knownDailyIds) {
  body = body || {};
  const date = String(body.date || '').trim();
  if (!isValidDate(date)) return { ok: false, error: 'date must be YYYY-MM-DD' };
  if (body.clear === true) return { ok: true, value: { date, clear: true } };
  let ids = body.product_ids || body.productIds || body.ids;
  if (typeof ids === 'string') ids = ids.split(',');
  if (!Array.isArray(ids)) return { ok: false, error: 'pick five products' };
  const productIds = ids.map((id) => String(id || '').trim()).filter(Boolean);
  if (productIds.length !== MADEHERE_ROUNDS) return { ok: false, error: 'pick five products' };
  const seen = new Set();
  const known = knownDailyIds instanceof Set ? knownDailyIds : (knownDailyIds ? new Set(knownDailyIds) : null);
  for (const id of productIds) {
    if (!PRODUCT_ID.test(id)) return { ok: false, error: 'invalid product: ' + id };
    if (seen.has(id)) return { ok: false, error: 'products must be distinct' };
    if (known && known.size && !known.has(id)) return { ok: false, error: 'unknown daily product: ' + id };
    seen.add(id);
  }
  return { ok: true, value: { date, product_ids: productIds } };
}

module.exports = {
  isHiddenTag, categoryWords, sharedCount, sharedWords, wordsInCategory, partitionPair,
  validateArchiveChange, normCat,
  lengthsForWords, missingLadderLengths, staircaseCategories, validateStaircaseArchiveChange,
  validatePackArchiveChange, validateLetterArchiveChange, validateMadeHereArchiveChange, LETTERS, isValidDate,
  MADEHERE_ROUNDS,
  STAIR_MIN_RUNGS, STAIR_LADDER_RUNGS, STAIR_MIN_LEN, STAIR_MAX_LEN,
};
