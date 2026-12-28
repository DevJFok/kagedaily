// Daily score statistics for the results curve. Kept as running totals, so a read never scans every score.
// Scores are counted in buckets sized to each game; `beat` is approximate to that size, with ties counted half.
const BUCKET = 100;
const GAME_BUCKETS = Object.fromEntries(require('./games').REGISTRY.map((g) => [g.id, g.stats_bucket]));

function bucketSizeFor(gameId) {
  return GAME_BUCKETS[gameId] || BUCKET;
}

// A day already started keeps the size it started with.
function sizeOf(stats, fallback) {
  if (stats && stats.n) return stats.size || BUCKET;
  return fallback || BUCKET;
}

function bucketOf(score, size) {
  return String(Math.floor(score / size) * size);
}

// Returns the stats with one more score added. Pure: does not modify `stats`.
function applyScore(stats, score, bucketSize) {
  const size = sizeOf(stats, bucketSize);
  const prev = stats || { n: 0, sum: 0, sum_sq: 0, buckets: {} };
  const buckets = { ...prev.buckets };
  const k = bucketOf(score, size);
  buckets[k] = (buckets[k] || 0) + 1;
  return { n: prev.n + 1, sum: prev.sum + score, sum_sq: prev.sum_sq + score * score, buckets, size };
}

// Summary for a player with `score`, using only scores already stored (the player's own is not yet counted).
function summarize(stats, score) {
  const n = stats && stats.n ? stats.n : 0;
  if (!n) return { n: 0, mean: null, sd: null, beat: null };
  const size = sizeOf(stats);
  const mean = stats.sum / n;
  const sd = Math.sqrt(Math.max(0, stats.sum_sq / n - mean * mean));
  const mine = Number(bucketOf(score, size));
  let below = 0, same = 0;
  const buckets = [];
  for (const [k, count] of Object.entries(stats.buckets)) {
    if (Number(k) < mine) below += count;
    else if (Number(k) === mine) same += count;
    buckets.push([Number(k) + size / 2, count]);
  }
  buckets.sort((x, y) => x[0] - y[0]);
  return { n, mean, sd, beat: (below + same / 2) / n, buckets };
}

// Games that moved to 100 points start a fresh count, so one day never mixes two scales.
const RESCALED = ['madehere', 'staircase', 'word-chain', 'orderup'];

function statsPathFor(gameId, date, a, b) {
  const scale = RESCALED.includes(gameId) && date >= '2026-12-28' ? '_100' : '';
  return `stats/${gameId}/daily/${date}_${a}_${b}${scale}`;
}

// Endless has no daily reset and always uses the same pair, so its stats cover every endless round ever played on that pair.
function endlessStatsPathFor(gameId, a, b) {
  return `stats/${gameId}/endless/${a}_${b}`;
}

module.exports = { bucketSizeFor, applyScore, summarize, statsPathFor, endlessStatsPathFor };
