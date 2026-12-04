// Cloud seed: loads approved words, the category tree, bans, and the daily archive into Firestore (staging)
// from the staging Google Sheets copies. Runs in the "Seed staging data" GitHub workflow, which passes a
// Google access token in SEED_TOKEN. Uses only the Sheets and Firestore REST APIs, so no key file or local tools.
// Same rules as seed-staging.js. Safe to re-run: documents are overwritten by ID.
// Duplicate IDs in the sheets are merged before writing, because Firestore rejects two writes to one document in a request.
// Archive rows whose categories no approved word has are not written, are listed in the summary, and any old copy is deleted.
const PROJECT_ID = 'swift-implement-516522-s8';
const WORDS_SHEET = '1iazJdPIEY1HSpf_B42T3hM9N1m7B0n2Dw6lwIp4ssPM';
const ARCHIVE_SHEET = '1VMeVhQK16GwzaQ_x_raqZWczSsoxmfoB-3gqds3Gtzo';
const DB = `projects/${PROJECT_ID}/databases/(default)/documents`;

// Turns a Sheets grid (first row is the header) into objects, skipping empty rows. Same as readRows in seed-staging.js.
function rowsOf(grid) {
  const [header = [], ...rows] = grid || [];
  const keys = header.map((h) => String(h).trim());
  return rows.filter((r) => r.some((v) => String(v).trim()))
    .map((r) => Object.fromEntries(keys.map((k, i) => [k, String(r[i] ?? '').trim()])));
}

function buildWords(rows) {
  return rows.filter((r) => r.status === 'approved' && /^[a-z]+$/.test(r.word.toLowerCase())).map((r) => ({
    word: r.word.toLowerCase(),
    categories: r.category.toLowerCase().split(',').map((x) => x.trim()).filter(Boolean).sort().join(','),
    type: r.type || 'dictionary',
    plural: r['Plural form'] || null,
    singular: r['Singular form'] || null,
  }));
}

function buildCategories(rows) {
  return rows.map((r) => {
    const p = [r.level1, r.level2, r.level3].map((v) => v.toLowerCase());
    const levelIdx = p.reduce((last, v, i) => (v ? i : last), -1);
    const name = p[levelIdx];
    return {
      name,
      path: [0, 1, 2].map((i) => (i <= levelIdx ? p[i] : '')),
      level: levelIdx + 1,
      parent: levelIdx > 0 ? p[levelIdx - 1] : null,
      word_count: Number(r.word_count || 0),
      status: r.status || '',
    };
  }).filter((c) => c.name);
}

// Rows with an unreadable date (only m/d/yyyy or yyyy-mm-dd) or a missing category are skipped.
// When validCats is given, rows whose categories are not in it are skipped too and listed in invalid.
// dropDates: readable dates with no good row, so any old copy of them can be deleted.
function buildArchive(rows, validCats) {
  const entries = rows.map((r) => {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(r.date) || null;
    const iso = m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
      : (/^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '');
    return { date: iso, category_a: (r.category_a || '').toLowerCase(), category_b: (r.category_b || '').toLowerCase() };
  });
  const complete = entries.filter((e) => e.date && e.category_a && e.category_b);
  const known = (c) => !validCats || validCats.has(c);
  const good = complete.filter((e) => known(e.category_a) && known(e.category_b));
  const invalid = complete.filter((e) => !(known(e.category_a) && known(e.category_b)))
    .map((e) => `${e.date}: ${e.category_a} + ${e.category_b}`);
  const goodDates = new Set(good.map((e) => e.date));
  const dropDates = [...new Set(entries.filter((e) => e.date && !goodDates.has(e.date)).map((e) => e.date))];
  return { good, skipped: entries.length - good.length, invalid, dropDates };
}

// Keeps one item per document ID. Items with the same ID are combined with merge(earlier, later).
function dedupe(items, idOf, merge) {
  const byId = new Map();
  for (const it of items) {
    const id = idOf(it);
    byId.set(id, byId.has(id) ? merge(byId.get(id), it) : it);
  }
  return { items: [...byId.values()], duplicates: items.length - byId.size };
}

// Same word on two rows: keep the union of categories and any plural or singular form either row has.
function mergeWords(a, b) {
  const cats = [...new Set([...a.categories.split(','), ...b.categories.split(',')].filter(Boolean))].sort();
  return { ...b, categories: cats.join(','), plural: b.plural || a.plural, singular: b.singular || a.singular };
}

function encode(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  if (typeof v === 'object') return { mapValue: { fields: encodeFields(v) } };
  return { stringValue: String(v) };
}
function encodeFields(obj) {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, encode(v)]));
}

// Builds Firestore update writes. An update replaces the whole document, like set() in the Admin SDK.
function writesFor(collection, items, idOf, dataOf) {
  return items.map((it) => ({
    update: { name: `${DB}/${collection}/${idOf(it)}`, fields: encodeFields(dataOf(it)) },
  }));
}

function deletesFor(collection, ids) {
  return ids.map((id) => ({ delete: `${DB}/${collection}/${id}` }));
}

async function commit(token, writes) {
  for (let i = 0; i < writes.length; i += 500) {
    const res = await fetch(`https://firestore.googleapis.com/v1/${DB}:batchWrite`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes: writes.slice(i, i + 500) }),
    });
    if (!res.ok) throw new Error(`firestore write failed: ${res.status} ${await res.text()}`);
    const body = await res.json();
    const failed = (body.status || []).filter((s) => s && s.code && s.code !== 0);
    if (failed.length) throw new Error(`firestore write rejected ${failed.length} documents: ${JSON.stringify(failed[0])}
