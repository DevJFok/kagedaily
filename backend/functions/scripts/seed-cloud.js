// Cloud seed: loads approved words, the category tree, bans, and the daily archive into Firestore (staging)
// from the staging Google Sheets copies. Runs in the "Seed staging data" GitHub workflow, which passes a
// Google access token in SEED_TOKEN. Uses only the Sheets and Firestore REST APIs, so no key file or local tools.
// Same rules as seed-staging.js. Safe to re-run: documents are overwritten by ID.
// Duplicate IDs in the sheets are merged before writing, because Firestore rejects two writes to one document in a request.
// Archive rows whose categories no approved word has are not written, are listed in the summary, and any old copy is deleted.
// Staging by default. The production copy workflow sets SEED_PROJECT, SEED_WORDS_SHEET and SEED_ARCHIVE_SHEET.
const PROJECT_ID = process.env.SEED_PROJECT || 'swift-implement-516522-s8';
const WORDS_SHEET = process.env.SEED_WORDS_SHEET || '1iazJdPIEY1HSpf_B42T3hM9N1m7B0n2Dw6lwIp4ssPM';
const ARCHIVE_SHEET = process.env.SEED_ARCHIVE_SHEET || '1VMeVhQK16GwzaQ_x_raqZWczSsoxmfoB-3gqds3Gtzo';
const DB = `projects/${PROJECT_ID}/databases/(default)/documents`;

// Turns a Sheets grid (first row is the header) into objects, skipping empty rows. Same as readRows in seed-staging.js.
function rowsOf(grid) {
  const [header = [], ...rows] = grid || [];
  const keys = header.map((h) => String(h).trim());
  return rows.filter((r) => r.some((v) => String(v).trim()))
    .map((r) => Object.fromEntries(keys.map((k, i) => [k, String(r[i] ?? '').trim()])));
}

function normalizeCategoryList(raw) {
  return [...new Set(String(raw || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))].sort();
}

function buildWords(rows) {
  return rows.filter((r) => r.status === 'approved' && /^[a-z]+$/.test(r.word.toLowerCase())).map((r) => ({
    word: r.word.toLowerCase(),
    categories: normalizeCategoryList(r.category),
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
  const cats = normalizeCategoryList([].concat(a.categories || [], b.categories || []).join(','));
  return { ...b, categories: cats, plural: b.plural || a.plural, singular: b.singular || a.singular };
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
    if (failed.length) throw new Error(`firestore write rejected ${failed.length} documents: ${JSON.stringify(failed[0])}`);
  }
  return writes.length;
}

async function readSheets(token, spreadsheetId, ranges) {
  const q = ranges.map((r) => 'ranges=' + encodeURIComponent(r)).join('&');
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${q}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`sheets read failed: ${res.status} ${await res.text()}`);
  const body = await res.json();
  const out = {};
  for (const vr of body.valueRanges || []) out[vr.range.split('!')[0].replace(/^'|'$/g, '')] = vr.values || [];
  return out;
}

async function main() {
  const token = process.env.SEED_TOKEN;
  if (!token) throw new Error('SEED_TOKEN is not set');

  const words = await readSheets(token, WORDS_SHEET, ['word_list', 'categories_list', 'ban_list']);
  const archive = await readSheets(token, ARCHIVE_SHEET, ['Archive']);

  const wordRows = rowsOf(words.word_list);
  const approved = buildWords(wordRows);
  const cats = buildCategories(rowsOf(words.categories_list));
  const bans = [...new Set(rowsOf(words.ban_list).map((r) => r.word.toLowerCase()).filter(Boolean))];

  const catD = dedupe(cats, (c) => c.name, (a, b) => b);
  const wordD = dedupe(approved, (w) => w.word, mergeWords);

  // The game can only play a category that at least one approved word has.
  const wordCats = new Set(wordD.items.flatMap((w) => w.categories || []).filter(Boolean));
  const arc = buildArchive(rowsOf(archive.Archive), wordCats);
  const arcD = dedupe(arc.good, (e) => e.date, (a, b) => b);

  const catCount = await commit(token, writesFor('kagedaily_categories', catD.items, (c) => c.name,
    (c) => ({ ...c, updated_at: new Date() })));
  const wordCount = await commit(token, writesFor('kagedaily_words', wordD.items, (w) => w.word,
    (w) => ({ ...w, approved_at: new Date(), source_request_id: null })));
  const banCount = await commit(token, writesFor('kagedaily_banned', bans, (w) => w,
    (w) => ({ word: w, banned_at: new Date() })));
  const archiveCount = await commit(token, writesFor('kagedaily_archive', arcD.items, (e) => e.date, (e) => e));
  const archiveDeleted = await commit(token, deletesFor('kagedaily_archive', arc.dropDates));

  console.log(JSON.stringify({ project: PROJECT_ID, categories: catCount, words: wordCount,
    skipped_not_approved: wordRows.length - approved.length, banned: banCount,
    archive: archiveCount, archive_skipped: arc.skipped, archive_cleared: archiveDeleted,
    archive_invalid: arc.invalid,
    duplicates_merged: { categories: catD.duplicates, words: wordD.duplicates, archive: arcD.duplicates } }));
}

module.exports = { rowsOf, buildWords, buildCategories, buildArchive, encode, encodeFields, readSheets };

if (require.main === module) {
  main().catch((e) => { console.error(e.message || e); process.exit(1); });
}
