// Hourly copy of the Archive sheet into Firestore kagedaily_archive, so edits to the sheet reach the game without a
// release. Runs as the scheduled function archiveSync, under the project's own service account, which must be a
// Viewer on that project's archive sheet. Only the archive is synced: words and bans also change through approvals
// in Firestore, so the sheet must not overwrite them.
// A row is written only when it has a readable date (m/d/yyyy or yyyy-mm-dd) and both categories exist with words.
// A date with no usable row is removed, so the game falls back cleanly instead of showing a stale pair.
const SHEETS = {
  'swift-implement-516522-s8': '1VMeVhQK16GwzaQ_x_raqZWczSsoxmfoB-3gqds3Gtzo', // staging archive copy
  kagedaily: '1t81EHCzezSIF8Q1jeZd-gbf0b27fS6DhG-0VT88TpLw', // production archive
};
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';

function rowsOf(grid) {
  const [header = [], ...rows] = grid || [];
  const keys = header.map((h) => String(h).trim().toLowerCase());
  return rows.filter((r) => r.some((v) => String(v).trim()))
    .map((r) => Object.fromEntries(keys.map((k, i) => [k, String(r[i] ?? '').trim()])));
}

function isoDate(s) {
  s = String(s == null ? '' : s).trim();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function cat(v) {
  return String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
}

// rows: objects with date, category_a, category_b. validCats: Set of playable category names.
// Returns the rows to write (one per date, the last row wins), rows rejected for unknown categories, and dates to remove.
function planArchive(rows, validCats) {
  const byDate = new Map();
  const invalid = [];
  const seen = new Set();
  for (const r of rows) {
    const date = isoDate(r.date);
    if (!date) continue;
    seen.add(date);
    const a = cat(r.category_a), b = cat(r.category_b);
    if (!a || !b) continue;
    if (!validCats.has(a) || !validCats.has(b)) { invalid.push(`${date}: ${a} + ${b}`); continue; }
    byDate.set(date, { date, category_a: a, category_b: b });
  }
  const good = [...byDate.values()];
  const remove = [...seen].filter((d) => !byDate.has(d));
  return { good, invalid, remove };
}

// An access token for the function's own service account, with the Sheets scope.
async function sheetsToken() {
  const res = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token?scopes='
    + encodeURIComponent(SHEETS_SCOPE), { headers: { 'Metadata-Flavor': 'Google' } });
  if (!res.ok) throw new Error(`token request failed: ${res.status}`);
  return (await res.json()).access_token;
}

async function readArchiveSheet(sheetId) {
  const token = await sheetsToken();
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Archive`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`sheets read failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return (await res.json()).values || [];
}

async function syncArchive(projectId) {
  const sheetId = SHEETS[projectId];
  if (!sheetId) return { skipped: 'no archive sheet for project ' + projectId };
  const admin = require('firebase-admin');
  const db = admin.firestore();

  // Playable categories: those with at least one word, as counted in categories_list.
  const catSnap = await db.collection('kagedaily_categories').get();
  const validCats = new Set(catSnap.docs.map((d) => d.data())
    .filter((c) => c && c.name && Number(c.word_count || 0) > 0).map((c) => c.name));

  const plan = planArchive(rowsOf(await readArchiveSheet(sheetId)), validCats);
  const ops = plan.good.map((e) => ({ type: 'set', id: e.date, data: e }))
    .concat(plan.remove.map((d) => ({ type: 'delete', id: d })));
  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + 400)) {
      const ref = db.collection('kagedaily_archive').doc(op.id);
      if (op.type === 'set') batch.set(ref, op.data); else batch.delete(ref);
    }
    await batch.commit();
  }
  return { written: plan.good.length, removed: plan.remove.length, invalid: plan.invalid };
}

module.exports = { syncArchive, planArchive, rowsOf, isoDate, SHEETS };
