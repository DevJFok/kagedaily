// Score submission rules, independent of storage. The store must provide
// commitIfNew({ ledgerPath, dailyPath, scorePath, scoreDoc, ledgerDoc, ... }), which writes
// all documents in one transaction and returns 'added' or 'duplicate'.
const { validateScore } = require('./validateScore');
const { statsPathFor, endlessStatsPathFor } = require('./statsService');
const {
  gamesFor, leaderboardEntryPath, otherGameScorePaths, profilePath, buildEntry, publicHandle,
} = require('./leaderboardService');
const { claimPath } = require('./handles');

// The most a round of each game can plausibly score. A browser posts these scores, so anything higher is refused.
const CEILING = { madehere: 100, staircase: 100, 'word-chain': 100 };
// Daily rounds are dated by the New York game day. One day either side covers a round that spans midnight.
function nearToday(date, now) {
  const day = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(t));
  return [-1, 0, 1].some((n) => day(now.getTime() + n * 86400000) === date);
}

function paths(gameId, value) {
  const base = `scores/${gameId}`;
  const ledgerPath = `${base}/requests/${value.request_id || 'none'}`;
  const dailyPath = value.uid && value.mode === 'daily' ? `${base}/${value.uid}/${value.date}` : null;
  const scorePath = dailyPath || `${base}/rounds/${value.request_id || Date.now()}`;
  return { ledgerPath, dailyPath, scorePath };
}

// options.server is set only by server code (OrderUp), never from a request.
async function submitScore(store, body, now, options = {}) {
  body = body || {};
  const gameId = String(body.game_id || 'entendre').trim().toLowerCase();
  if (!gamesFor().includes(gameId)) return { status: 400, body: { ok: false, error: 'unknown game' } };
  // OrderUp and Breach scores are worked out by the server, so a browser cannot post one.
  if ((gameId === 'orderup' || gameId === 'stock' || gameId === 'breach') && !options.server) return { status: 400, body: { ok: false, error: 'unknown game' } };

  const checked = validateScore(body);
  if (!checked.ok) return { status: 400, body: checked };
  const value = checked.value;

  if (!value.request_id) return { status: 400, body: { ok: false, error: 'missing request_id' } };
  if (!options.server) {
    if (value.score > (CEILING[gameId] || Infinity)) return { status: 400, body: { ok: false, error: 'score out of range' } };
    if (value.mode === 'daily' && !nearToday(value.date, now)) return { status: 400, body: { ok: false, error: 'wrong date' } };
  }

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
  // Each MadeHere pin's distance, from the server's own scoring. Not kept for test accounts.
  if (options.pinKm && !options.test) scoreDoc.pin_km = options.pinKm;
  const closest = options.pinKm ? Math.min(...Object.values(options.pinKm)) : undefined;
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
      otherScorePaths: otherGameScorePaths(gameId, value.uid, value.date),
      profilePath: profilePath(value.uid),
      claimPath: handle ? claimPath(handle) : null,
      build(previous, otherScores, profile, claim) {
        return buildEntry({
          uid: value.uid,
          // A name another player has chosen is not handed out again.
          name: claim && claim.uid !== value.uid ? '' : handle,
          gameId,
          score: value.score,
          otherScores,
          previous,
          profile,
          now,
          flags: { robot: options.robot, pinKm: Number.isFinite(closest) ? closest : undefined },
        });
      },
      profileDoc(entry) {
        return { handle: entry.name, handle_lower: entry.name.toLowerCase(), updated_at: now };
      },
    };
  }

  const result = await store.commitIfNew({
    ...p, scoreDoc, ledgerDoc, statsPath, score: value.score, leaderboard,
  });
  if (result === 'duplicate') return { status: 200, body: { ok: true, added: 0, duplicate: true } };
  return { status: 200, body: { ok: true, added: 1 } };
}

module.exports = { submitScore, gamesFor, nearToday };
