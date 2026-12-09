// Cross-game daily leaderboard. One entry per signed-in account per game day.
// Updated when a daily score is saved; guests never appear (no account to rank).
const GAMES = ['entendre', 'staircase'];
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

function leaderboardPlayersPath(date) {
  return `leaderboards/${date}/players`;
}

function leaderboardEntryPath(date, uid) {
  return `${leaderboardPlayersPath(date)}/${uid}`;
}

function otherGame(gameId) {
  return gameId === 'staircase' ? 'entendre' : 'staircase';
}

function otherGameScorePath(gameId, uid, date) {
  return `scores/${otherGame(gameId)}/${uid}/${date}`;
}

// First name only, letters/spaces/hyphens/apostrophes, capped. Falls back to "Player".
function publicName(raw) {
  const first = String(raw == null ? '' : raw).trim().split(/\s+/)[0] || '';
  const cleaned = first.replace(/[^\p{L}\p{M}'’-]/gu, '').slice(0, 24);
  return cleaned || 'Player';
}

function scoreOf(doc) {
  if (!doc || typeof doc !== 'object') return null;
  if (typeof doc.score === 'number' && Number.isFinite(doc.score)) return doc.score;
  if (typeof doc.total === 'number' && Number.isFinite(doc.total)) return doc.total;
  return null;
}

// Builds the entry written under leaderboards/{date}/players/{uid}.
function buildEntry({ uid, name, gameId, score, otherScore, previous, now }) {
  const entendre = gameId === 'entendre' ? score : otherScore;
  const staircase = gameId === 'staircase' ? score : otherScore;
  const e = typeof entendre === 'number' ? entendre : null;
  const s = typeof staircase === 'number' ? staircase : null;
  const prevName = previous && typeof previous.name === 'string' ? previous.name : '';
  return {
    uid,
    name: publicName(name || prevName),
    entendre: e,
    staircase: s,
    total: (e || 0) + (s || 0),
    updated_at: now,
  };
}

function compareEntries(a, b) {
  const ta = typeof a.total === 'number' ? a.total : 0;
  const tb = typeof b.total === 'number' ? b.total : 0;
  if (tb !== ta) return tb - ta;
  const gamesA = (a.entendre != null ? 1 : 0) + (a.staircase != null ? 1 : 0);
  const gamesB = (b.entendre != null ? 1 : 0) + (b.staircase != null ? 1 : 0);
  if (gamesB !== gamesA) return gamesB - gamesA;
  return String(a.name || '').localeCompare(String(b.name || ''));
}

function normalizeLimit(raw) {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, n);
}

// Public rows for the homepage: no uid.
function formatEntries(docs, limit) {
  const sorted = docs.slice().sort(compareEntries).slice(0, normalizeLimit(limit));
  return sorted.map((row, i) => ({
    rank: i + 1,
    name: publicName(row.name),
    entendre: typeof row.entendre === 'number' ? row.entendre : null,
    staircase: typeof row.staircase === 'number' ? row.staircase : null,
    total: typeof row.total === 'number' ? row.total : 0,
  }));
}

module.exports = {
  GAMES,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  leaderboardPlayersPath,
  leaderboardEntryPath,
  otherGame,
  otherGameScorePath,
  publicName,
  scoreOf,
  buildEntry,
  compareEntries,
  normalizeLimit,
  formatEntries,
};
