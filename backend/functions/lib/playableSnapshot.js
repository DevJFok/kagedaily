// Staging games play from the published word snapshot, not a live Firestore scan.
// Admin Staircase (and the other category pickers) must judge ladders from that same list,
// and the scan is too slow for Firebase Hosting's 60s rewrite limit on the 68k staging dictionary.

const DEFAULT_STAGING_WORDS_URL = 'https://staging.kagedaily.com/dict/words.json';

const PROD_WORDS_URL = 'https://kagedaily.com/dict/words.json';
const SNAPSHOT_URLS = {
  'swift-implement-516522-s8': DEFAULT_STAGING_WORDS_URL,
  kagedaily: PROD_WORDS_URL,
};

// The published snapshot for a project, or '' when it has none (tests, emulators).
function wordsSnapshotUrl(project, env = process.env) {
  if (project === 'swift-implement-516522-s8') return stagingWordsUrl(env);
  return SNAPSHOT_URLS[project] || '';
}

function headerIndex(header, name) {
  return header.findIndex((cell) => String(cell || '').trim().toLowerCase() === name);
}

// words.json rows are [categories, word, status, plural, singular].
function wordDocsFromSnapshot(payload) {
  if (!payload || !Array.isArray(payload.wordRows) || payload.wordRows.length < 2) {
    throw new Error('snapshot is missing wordRows');
  }
  const header = payload.wordRows[0].map((cell) => String(cell || '').trim().toLowerCase());
  const categoryAt = headerIndex(header, 'category');
  const wordAt = headerIndex(header, 'word');
  const statusAt = headerIndex(header, 'status');
  if (categoryAt < 0 || wordAt < 0 || statusAt < 0) {
    throw new Error('snapshot wordRows header is incomplete');
  }
  const rows = [];
  for (const row of payload.wordRows.slice(1)) {
    if (!row) continue;
    const status = String(row[statusAt] || '').trim().toLowerCase();
    if (status && status !== 'approved') continue;
    const word = String(row[wordAt] || '').trim();
    if (!word) continue;
    rows.push({ word, categories: row[categoryAt] });
  }
  if (!rows.length) throw new Error('snapshot has no approved words');
  return rows;
}

function stagingWordsUrl(env = process.env) {
  const fromEnv = String((env && env.STAGING_WORDS_URL) || '').trim();
  return fromEnv || DEFAULT_STAGING_WORDS_URL;
}

async function loadWordDocsFromSnapshot(url, fetchImpl = fetch) {
  const res = await fetchImpl(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('snapshot HTTP ' + res.status);
  const payload = await res.json();
  return wordDocsFromSnapshot(payload);
}

module.exports = {
  DEFAULT_STAGING_WORDS_URL,
  wordDocsFromSnapshot,
  stagingWordsUrl,
  wordsSnapshotUrl,
  PROD_WORDS_URL,
  loadWordDocsFromSnapshot,
};
