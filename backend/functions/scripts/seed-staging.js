// One-off seed: loads approved words and the category tree into Firestore (staging).
// Input: one .xlsx export of the staging words sheet (File > Download > Microsoft Excel). Reads tabs word_list and categories_list.
// Usage (from backend/functions, after `gcloud auth application-default login`):
//   node scripts/seed-staging.js --xlsx C:/Users/Jarrett/Downloads/KAGEDAILY_STAGING_words.xlsx [--archive-xlsx C:/Users/Jarrett/Downloads/KAGEDAILY_STAGING_archive.xlsx]
// Safe to re-run: documents are overwritten by ID, nothing is deleted.
const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');
const XLSX = require('xlsx');

const PROJECT_ID = 'swift-implement-516522-s8';
if (!/swift-implement|kagedaily-staging/.test(PROJECT_ID)) throw new Error('unexpected project');

function arg(name) {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) throw new Error(`missing ${name}`);
  return process.argv[i + 1];
}

function readRows(wb, tab) {
  const ws = wb.Sheets[tab];
  if (!ws) throw new Error(`tab ${tab} not found in workbook`);
  const grid = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
  const [header, ...rows] = grid;
  return rows.filter((r) => r.some((v) => String(v).trim()))
    .map((r) => Object.fromEntries(header.map((h, i) => [String(h).trim(), String(r[i] ?? '').trim()])));
}

async function commitAll(db, items, build) {
  for (let i = 0; i < items.length; i += 450) {
    const batch = db.batch();
    items.slice(i, i + 450).forEach((it) => { const { ref, data } = build(it); batch.set(ref, data); });
    await batch.commit();
  }
  return items.length;
}

async function main() {
  admin.initializeApp({ projectId: PROJECT_ID });
  const db = admin.firestore();

  // Category tree: path is [level1, level2, level3] padded with ''. Doc ID is the deepest name.
  const wb = XLSX.readFile(path.resolve(arg('--xlsx')));
  const cats = readRows(wb, 'categories_list').map((r) => {
    const p = [r.level1, r.level2, r.level3].map((v) => v.toLowerCase());
    const levelIdx = p.reduce((last, v, i) => (v ? i : last), -1);
    const name = p[levelIdx];
    const path3 = [0, 1, 2].map((i) => (i <= levelIdx ? p[i] : ''));
    return { name, path: path3, level: levelIdx + 1, parent: levelIdx > 0 ? p[levelIdx - 1] : null,
      word_count: Number(r.word_count || 0), status: r.status || '' };
  }).filter((c) => c.name);
  const catCount = await commitAll(db, cats, (c) => ({
    ref: db.doc(`kagedaily_categories/${c.name}`), data: { ...c, updated_at: new Date() },
  }));

  // Words: only rows with status "approved". Other statuses are data cleanup, not seeded.
  const all = readRows(wb, 'word_list');
  const approved = all.filter((r) => r.status === 'approved' && /^[a-z]+$/.test(r.word.toLowerCase()));
  const words = approved.map((r) => ({
    word: r.word.toLowerCase(),
    categories: [...new Set(r.category.toLowerCase().split(',').map((x) => x.trim()).filter(Boolean))].sort(),
    type: r.type || 'dictionary',
    plural: r['Plural form'] || null,
    singular: r['Singular form'] || null,
  }));
  const wordCount = await commitAll(db, words, (w) => ({
    ref: db.doc(`kagedaily_words/${w.word}`), data: { ...w, approved_at: new Date(), source_request_id: null },
  }));

  // Daily archive: one document per date. Pass --archive-xlsx with the archive workbook export.
  // Rows with an unreadable date or a missing category are skipped and counted.
  let archiveCount = 0, archiveSkipped = 0;
  if (process.argv.includes('--archive-xlsx')) {
    const awb = XLSX.readFile(path.resolve(arg('--archive-xlsx')));
    const entries = readRows(awb, 'Archive').map((r) => {
      const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(r.date) || null;
      const iso = m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
        : (/^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '');
      return { date: iso, category_a: r.category_a.toLowerCase(), category_b: r.category_b.toLowerCase() };
    });
    const good = entries.filter((e) => e.date && e.category_a && e.category_b);
    archiveSkipped = entries.length - good.length;
    archiveCount = await commitAll(db, good, (e) => ({
      ref: db.doc(`kagedaily_archive/${e.date}`), data: e,
    }));
  }

  // Ban list: one word per row. These block words in intake and approval.
  const bans = readRows(wb, 'ban_list').map((r) => r.word.toLowerCase()).filter(Boolean);
  const banCount = await commitAll(db, [...new Set(bans)], (w) => ({
    ref: db.doc(`kagedaily_banned/${w}`), data: { word: w, banned_at: new Date() },
  }));

  console.log(JSON.stringify({ project: PROJECT_ID, categories: catCount, words: wordCount,
    skipped_not_approved: all.length - approved.length, banned: banCount, archive: archiveCount, archive_skipped: archiveSkipped }));
}

main().catch((e) => { console.error(e); process.exit(1); });
