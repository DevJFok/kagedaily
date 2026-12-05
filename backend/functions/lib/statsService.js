// Daily score statistics for the results curve. Kept as running totals, so a read never scans every score.
// Scores are counted in 100-point buckets; `beat` is approximate to that bucket size, with ties counted half.
const BUCKET = 100;

function bucketOf(score) {
  return String(Math.floor(score / BUCKET) * BUCKET);
}

// Returns the stats with one more score added. Pure: does not modify `stats`.
function applyScore(stats, score) {
  const prev = stats || { n: 0, sum: 0, sum_sq: 0, buckets: {} };
  const buckets = { ...prev.buckets };
  const k = bucketOf(score);
  buckets[k] = (buckets[k] || 0) + 1;
  return { n: prev.n + 1, sum: prev.sum + score, sum_sq: prev.sum_sq + score * score, buckets };
}

// Summary for a player with `score`, using only scores already stored (the player's own is not yet counted).
function summarize(stats, score) {
  const n = stats && stats.n ? stats.n : 0;
  if (!n) return { n: 0, mean: null, sd: null, beat: null };
  const mean = stats.sum / n;
  const sd = Math.sqrt(Math.max(0, stats.sum_sq / n - mean * mean));
  const mine = bucketOf(score);
  let below = 0, same = 0;
  for (const [k, count] of Object.entries(stats.buckets)) {
    if (Number(k) < Number(mine)) below += count;
    else if (k === mine) same += count;
  }
  return { n, mean, sd, beat: (below + same / 2) / n };
}

function statsPathFor(gameId, date, a, b) {
  return `stats/${gameId}/daily/${date}_${a}_${b}`;
}

// Endless has no daily reset and always uses the same pair, so its stats cover every endless round ever played on that pair.
function endlessStatsPathFor(gameId, a, b) {
  return `stats/${gameId}/endless/${a}_${b}`;
}

module.exports = { applyScore, summarize, statsPathFor, endlessStatsPathFor };
