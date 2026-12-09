// In-memory store with the same interface as the Firestore store. Used by tests only.
const { applyScore } = require('./statsService');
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
      if (statsPath) docs.set(statsPath, applyScore(docs.get(statsPath), score));
      if (leaderboard) {
        const previous = docs.get(leaderboard.entryPath) || null;
        const other = docs.get(leaderboard.otherScorePath) || null;
        const profile = leaderboard.profilePath ? (docs.get(leaderboard.profilePath) || null) : null;
        const entry = leaderboard.build(previous, scoreOf(other), profile);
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
