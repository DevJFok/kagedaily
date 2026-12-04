// In-memory store with the same interface as the Firestore store. Used by tests only.
const { applyScore } = require('./statsService');
function createMemoryStore() {
  const docs = new Map();
  return {
    docs,
    async commitIfNew({ ledgerPath, dailyPath, scorePath, scoreDoc, ledgerDoc, statsPath, score }) {
      if (docs.has(ledgerPath)) return 'duplicate';
      if (dailyPath && docs.has(dailyPath)) return 'duplicate';
      docs.set(ledgerPath, ledgerDoc);
      if (dailyPath) docs.set(dailyPath, scoreDoc);
      else docs.set(scorePath, scoreDoc);
      if (statsPath) docs.set(statsPath, applyScore(docs.get(statsPath), score));
      return 'added';
    },
  };
}
module.exports = { createMemoryStore };
