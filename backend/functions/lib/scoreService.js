// Score submission rules, independent of storage. The store must provide
// commitIfNew({ ledgerPath, dailyPath, scorePath, scoreDoc, ledgerDoc, ... }), which writes
// all documents in one transaction and returns 'added' or 'duplicate'.
const { validateScore } = require('./validateScore');
const { statsPathFor, endlessStatsPathFor } = require('./statsService');
const {
  leaderboardEntryPath, otherGameScorePath, profilePath, buildEntry, publicHandle,
} = require('./leaderboardService');

const GAMES = ['entendre', 'staircase'];

function paths(gameId, value) {
  const base = `scores/${gameId}`;
  const ledgerPath = `${base}/requests/${value.request_id || 'none'}`;
  const dailyPath = value.uid && value.mode === 'daily' ? `${base}/${value.uid}/${value.date}` : null;
  const scorePath = dailyPath || `${base}/rounds/${value.request_id || Date.now()}`;
  return { ledgerPath, dailyPath, scorePath };
}

async function submitScore(store, body, now) {
  body = body || {};
  const gameId = String(body.game_id || 'entendre').trim().toLowerCase();
  if (!GAMES.includes(gameId)) return { status: 400, body: { ok: false, error: 'unknown game' } };

  const checked = validateScore(body);
  if (!checked.ok) return { status: 400, body: checked };
  const value = checked.value;

  if (!value.request_id) return { status: 400, body: { ok: false, error: 'missing request_id' } };

  const p = paths(gameId, value);
  const scoreDoc = {
    game_id: gameId,
    uid: value.uid || null,
    date: value.date,
    category_a: value.category_a,
    category_b: value.category_b,
    score: value.score,
    mode: value.mode,
    room: value.room,
    request_id: value.request_id,
    created_at: now,
  };
  const ledgerDoc = { request_id: value.request_id, score_path: p.scorePath, created_at: now };

  // Daily rounds count toward that day's curve; endless rounds toward the all-time endless curve for the pair.
  const statsPath = value.mode === 'daily' ? statsPathFor(gameId, value.date, value.category_a, value.category_b)
    : value.mode === 'endless' ? endlessStatsPathFor(gameId, value.category_a, value.category_b) : null;

  // Daily scores with a verified uid (Google or anonymous) refresh the homepage board for that date.
  let leaderboard = null;
  if (p.dailyPath && value.uid) {
    const handle = publicHandle(body.display_name);
    leaderboard = {
      entryPath: leaderboardEntryPath(value.date, value.uid),
      otherScorePath: otherGameScorePath(gameId, value.uid, value.date),
      profilePath: profilePath(value.uid),
      build(previous, otherScore, profile) {
        return buildEntry({
          uid: value.uid,
          name: handle,
          gameId,
          score: value.score,
          otherScore,
          previous,
          profile,
          now,
        });
      },
      profileDoc(entry) {
        return { handle: entry.name, updated_at: now };
      },
    };
  }

  const result = await store.commitIfNew({
    ...p, scoreDoc, ledgerDoc, statsPath, score: value.score, leaderboard,
  });
  if (result === 'duplicate') return { status: 200, body: { ok: true, added: 0, duplicate: true } };
  return { status: 200, body: { ok: true, added: 1 } };
}

module.exports = { submitScore, GAMES };
