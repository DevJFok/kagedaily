// Firestore adapter for the score service. Uses the Admin SDK with the function's own identity.
const admin = require('firebase-admin');
const { applyScore } = require('./statsService');
const { scoreOf } = require('./leaderboardService');

if (!admin.apps.length) admin.initializeApp();

function createFirestoreStore() {
  const firestore = admin.firestore();
  return {
    async commitIfNew({ ledgerPath, dailyPath, scorePath, scoreDoc, ledgerDoc, statsPath, score, leaderboard }) {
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

        let lbRef = null;
        let lbSnap = null;
        let otherSnap = null;
        let profileRef = null;
        let profileSnap = null;
        if (leaderboard) {
          lbRef = firestore.doc(leaderboard.entryPath);
          lbSnap = await tx.get(lbRef);
          otherSnap = await tx.get(firestore.doc(leaderboard.otherScorePath));
          if (leaderboard.profilePath) {
            profileRef = firestore.doc(leaderboard.profilePath);
            profileSnap = await tx.get(profileRef);
          }
        }

        tx.set(firestore.doc(ledgerPath), ledgerDoc);
        tx.set(firestore.doc(dailyPath || scorePath), scoreDoc);
        if (statsRef) tx.set(statsRef, applyScore(statsSnap.exists ? statsSnap.data() : null, score));
        if (lbRef) {
          const entry = leaderboard.build(
            lbSnap.exists ? lbSnap.data() : null,
            scoreOf(otherSnap.exists ? otherSnap.data() : null),
            profileSnap && profileSnap.exists ? profileSnap.data() : null,
          );
          tx.set(lbRef, entry);
          if (profileRef && leaderboard.profileDoc) tx.set(profileRef, leaderboard.profileDoc(entry), { merge: true });
        }
        return 'added';
      });
    },
  };
}

module.exports = { createFirestoreStore };
