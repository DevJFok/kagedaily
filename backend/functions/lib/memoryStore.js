// In-memory store with the same interface as the Firestore store. Used by tests only.
const { applyScore, bucketSizeFor } = require('./statsService');
const { scoreOf } = require('./leaderboardService');
function createMemoryStore() {
  const docs = new Map();
  return {
    docs,
    async commitIfNew({ ledgerPath, dailyPath, scorePath, scoreDoc, ledgerDoc, statsPath, score, leaderboard }) {
      if (docs.has(ledgerPath)) return 'duplicate';
      if (dailyPath && docs.has(dailyPath)) return 'duplicate';
      docs.set(ledgerPath, ledgerDoc);
      if (dailyPath) docs.set(dailyPath, scoreDoc);
      else docs.set(scorePath, scoreDoc);
      if (statsPath) docs.set(statsPath, applyScore(docs.get(statsPath), score, bucketSizeFor(statsPath.split('/')[1])));
      if (leaderboard) {
        const previous = docs.get(leaderboard.entryPath) || null;
        const profile = leaderboard.profilePath ? (docs.get(leaderboard.profilePath) || null) : null;
        const paths = Array.isArray(leaderboard.otherScorePaths) ? leaderboard.otherScorePaths : [];
        const otherScores = {};
        paths.forEach((item) => {
          otherScores[item.gameId] = scoreOf(docs.get(item.path) || null);
        });
        let arg = otherScores;
        if (!paths.length && leaderboard.otherScorePath) {
          arg = scoreOf(docs.get(leaderboard.otherScorePath) || null);
        }
        const entry = leaderboard.build(previous, arg, profile, leaderboard.claimPath ? docs.get(leaderboard.claimPath) || null : null);
        docs.set(leaderboard.entryPath, entry);
        if (leaderboard.profilePath && leaderboard.profileDoc) {
          docs.set(leaderboard.profilePath, { ...(profile || {}), ...leaderboard.profileDoc(entry) });
        }
      }
      return 'added';
    },
  };
}
module.exports = { createMemoryStore };
