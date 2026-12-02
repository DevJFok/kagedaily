// Firestore adapter for the score service. Uses the Admin SDK, so it bypasses client rules.
// Untested until the service account is stored in Secret Manager and the project is deployed.
let admin = null;

function db() {
  if (!admin) {
    admin = require('firebase-admin');
    if (!admin.apps.length) {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
      if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not set');
      admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
    }
  }
  return admin.firestore();
}

function createFirestoreStore() {
  return {
    async commitIfNew({ ledgerPath, dailyPath, scorePath, scoreDoc, ledgerDoc }) {
      const firestore = db();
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
