// Firestore adapter for the score service. Uses the Admin SDK with the function's own identity.
const admin = require('firebase-admin');
const { applyScore } = require('./statsService');

if (!admin.apps.length) admin.initializeApp();

function createFirestoreStore() {
  const firestore = admin.firestore();
  return {
    async commitIfNew({ ledgerPath, dailyPath, scorePath, scoreDoc, ledgerDoc, statsPath, score }) {
      return firestore.runTransaction(async (tx) => {
        // All reads come before any write, as Firestore transactions require.
        const ledger = await tx.get(firestore.doc(ledgerPath));
        if (ledger.exists) return 'duplicate';
        if (dailyPath) {
          const daily = await tx.get(firestore.doc(dailyPath));
          if (daily.exists) return 'duplicate';
        }
        const statsRef = statsPath ? firestore.doc(statsPath) : null;
        const statsSnap = statsRef ? await tx.get(statsRef) : null;
        tx.set(firestore.doc(ledgerPath), ledgerDoc);
        tx.set(firestore.doc(dailyPath || scorePath), scoreDoc);
        if (statsRef) tx.set(statsRef, applyScore(statsSnap.exists ? statsSnap.data() : null, score));
        return 'added';
      });
    },
  };
}

module.exports = { createFirestoreStore };
