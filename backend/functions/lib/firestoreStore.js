// Firestore adapter for the score service. Uses the Admin SDK with the function's own identity.
const admin = require('firebase-admin');

if (!admin.apps.length) admin.initializeApp();

function createFirestoreStore() {
  const firestore = admin.firestore();
  return {
    async commitIfNew({ ledgerPath, dailyPath, scorePath, scoreDoc, ledgerDoc }) {
      return firestore.runTransaction(async (tx) => {
        const ledger = await tx.get(firestore.doc(ledgerPath));
        if (ledger.exists) return 'duplicate';
        if (dailyPath) {
          const daily = await tx.get(firestore.doc(dailyPath));
          if (daily.exists) return 'duplicate';
        }
        tx.set(firestore.doc(ledgerPath), ledgerDoc);
        tx.set(firestore.doc(dailyPath || scorePath), scoreDoc);
        return 'added';
      });
    },
  };
}

module.exports = { createFirestoreStore };
