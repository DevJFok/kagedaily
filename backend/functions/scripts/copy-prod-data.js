// Copies player data from the current live setup into the production project "kagedaily", before the switch.
//   1. Accounts: Google sign-in accounts from Firebase project entendre-cbf01, with the same account IDs, so players
//      keep their accounts and past scores.
//   2. Account scores: Realtime Database scores/{uid}/{date} in entendre-cbf01 -> Firestore scores/entendre/{uid}/{date}.
//   3. Results-curve history: every daily round in the Historical_Scores tab -> Firestore stats/entendre/daily/{date}_{a}_{b}.
// Runs in the "Copy production data" GitHub workflow, which passes a Google access token in SEED_TOKEN.
// Reads the old project only. Safe to re-run before the switch: it rebuilds the same documents.
const { rowsOf, encodeFields, readSheets } = require('./seed-cloud');
const { applyScore, statsPathFor } = require('../lib/statsService');
const { normCategory, CATEGORY } = require('../lib/validateScore');

const OLD_PROJECT = 'entendre-cbf01';
const OLD_DB_URL = 'https://entendre-cbf01-default-rtdb.firebaseio.com';
const NEW_PROJECT = 'kagedaily';
const ARCHIVE_SHEET = '1t81EHCzezSIF8Q1jeZd-gbf0b27fS6DhG-0VT88TpLw';
const DB = `projects/${NEW_PROJECT}/databases/(default)/documents`;
const IDT = 'https://identitytoolkit.googleapis.com/v1';

function isoDate(s) {
  s = String(s == null ? '' : s).trim();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

// Keeps what an imported Google account needs. Anonymous accounts (rooms) are not copied.
function importableUser(u) {
  const providers = (u.providerUserInfo || []).filter((p) => p.providerId === 'google.com' && p.rawId);
  if (!providers.length) return null;
  const out = {
    localId: u.localId,
    email: u.email,
    emailVerified: !!u.emailVerified,
    displayName: u.displayName,
    photoUrl: u.photoUrl,
    disabled: !!u.disabled,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    customAttributes: u.customAttributes,
    providerUserInfo: providers.map((p) => ({
      providerId: 'google.com', rawId: p.rawId, email: p.email, displayName: p.displayName, photoUrl: p.photoUrl,
    })),
  };
  Object.keys(out).forEach((k) => out[k] === undefined && delete out[k]);
  return out;
}

// Old account score { score, a, b, at } -> the same document the score API writes for a signed-in daily round.
function scoreDocFor(uid, date, v) {
  if (!v || typeof v.score !== 'number' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return {
    game_id: 'entendre', uid, date,
    category_a: normCategory(v.a), category_b: normCategory(v.b),
    score: v.score, mode: 'daily', room: '00001',
    request_id: `migrated-${uid}-${date}`,
    created_at: typeof v.at === 'number' ? new Date(v.at) : new Date(),
    migrated: true,
  };
}

// Historical_Scores rows -> { 'stats path': stats } for daily rounds, using the same running totals as the score API.
function buildStats(rows) {
  const out = {};
  let used = 0, skipped = 0;
  for (const r of rows) {
    const mode = String(r.mode || '').trim().toLowerCase();
    const date = isoDate(r.date);
    const a = normCategory(r.category_a), b = normCategory(r.category_b);
    const score = Number(r.Score !== undefined ? r.Score : r.score);
    if (mode !== 'daily' || !date || !CATEGORY.test(a) || !CATEGORY.test(b)
      || !Number.isFinite(score) || score < 0 || score > 100000) { skipped++; continue; }
    const p = statsPathFor('entendre', date, a, b);
    out[p] = applyScore(out[p] || null, Math.round(score));
    used++;
  }
  return { stats: out, used, skipped };
}

async function call(token, url, opts) {
  const res = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts && opts.headers) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${opts && opts.method || 'GET'} ${url.split('?')[0]} failed: ${res.status} ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : {};
}

async function commit(token, writes) {
  for (let i = 0; i < writes.length; i += 500) {
    const body = await call(token, `https://firestore.googleapis.com/v1/${DB}:batchWrite`,
      { method: 'POST', body: JSON.stringify({ writes: writes.slice(i, i + 500) }) });
    const failed = (body.status || []).filter((s) => s && s.code && s.code !== 0);
    if (failed.length) throw new Error(`firestore write rejected ${failed.length} documents: ${JSON.stringify(failed[0])}`);
  }
  return writes.length;
}

async function copyAccounts(token) {
  const users = [];
  let pageToken = '';
  do {
    const q = 'maxResults=1000' + (pageToken ? '&nextPageToken=' + encodeURIComponent(pageToken) : '');
    const body = await call(token, `${IDT}/projects/${OLD_PROJECT}/accounts:batchGet?${q}`);
    users.push(...(body.users || []));
    pageToken = body.nextPageToken || '';
  } while (pageToken);
  const toImport = users.map(importableUser).filter(Boolean);
  let imported = 0, errors = [];
  for (let i = 0; i < toImport.length; i += 1000) {
    const body = await call(token, `${IDT}/projects/${NEW_PROJECT}/accounts:batchCreate`,
      { method: 'POST', body: JSON.stringify({ users: toImport.slice(i, i + 1000), allowOverwrite: true }) });
    const errs = body.error || [];
    errors = errors.concat(errs);
    imported += toImport.slice(i, i + 1000).length - errs.length;
  }
  return { found: users.length, google: toImport.length, imported, errors: errors.slice(0, 5) };
}

async function copyScores(token) {
  const res = await fetch(`${OLD_DB_URL}/scores.json`, { headers: { Authorization: `Bearer ${token}` } });
  const text = await res.text();
  if (!res.ok) throw new Error(`old score read failed: ${res.status} ${text.slice(0, 500)}`);
  const all = JSON.parse(text) || {};
  const writes = [];
  let skipped = 0;
  for (const [uid, days] of Object.entries(all)) {
    for (const [date, v] of Object.entries(days || {})) {
      const doc = scoreDocFor(uid, date, v);
      if (!doc) { skipped++; continue; }
      writes.push({ update: { name: `${DB}/scores/entendre/${uid}/${date}`, fields: encodeFields(doc) } });
    }
  }
  return { accounts: Object.keys(all).length, scores: await commit(token, writes), skipped };
}

async function copyStats(token) {
  const sheets = await readSheets(token, ARCHIVE_SHEET, ['Historical_Scores']);
  const { stats, used, skipped } = buildStats(rowsOf(sheets.Historical_Scores));
  const writes = Object.entries(stats).map(([p, s]) => ({ update: { name: `${DB}/${p}`, fields: encodeFields(s) } }));
  return { daily_rounds: used, skipped_rows: skipped, games: await commit(token, writes) };
}

async function main() {
  const token = process.env.SEED_TOKEN;
  if (!token) throw new Error('SEED_TOKEN is not set');
  const accounts = await copyAccounts(token);
  const scores = await copyScores(token);
  const stats = await copyStats(token);
  console.log(JSON.stringify({ from: OLD_PROJECT, to: NEW_PROJECT, accounts, scores, stats }));
}

module.exports = { importableUser, scoreDocFor, buildStats, isoDate };

if (require.main === module) {
  main().catch((e) => { console.error(e.message || e); process.exit(1); });
}
