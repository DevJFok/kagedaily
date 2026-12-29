// Firestore adapter for the score service. Uses the Admin SDK with the function's own identity.
const admin = require('firebase-admin');
const { applyScore, bucketSizeFor } = require('./statsService');
const { scoreOf } = require('./leaderboardService');
const { saveRow } = require('./boardSummary');

if (!admin.apps.length) admin.initializeApp();

function createFirestoreStore() {
  const firestore = admin.firestore();
  return {
    async commitIfNew({ ledgerPath, dailyPath, scorePath, scoreDoc, ledgerDoc, statsPath, score, leaderboard }) {
      let row = null;
      const result = await firestore.runTransaction(async (tx) => {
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
        let otherSnaps = [];
        let profileRef = null;
        let profileSnap = null;
        let claimSnap = null;
        if (leaderboard) {
          lbRef = firestore.doc(leaderboard.entryPath);
          lbSnap = await tx.get(lbRef);
          const paths = Array.isArray(leaderboard.otherScorePaths) ? leaderboard.otherScorePaths : [];
          for (let i = 0; i < paths.length; i++) {
            const item = paths[i];
            otherSnaps.push({
              gameId: item.gameId,
              snap: await tx.get(firestore.doc(item.path)),
            });
          }
          if (leaderboard.profilePath) {
            profileRef = firestore.doc(leaderboard.profilePath);
            profileSnap = await tx.get(profileRef);
          }
          if (leaderboard.claimPath) claimSnap = await tx.get(firestore.doc(leaderboard.claimPath));
        }

        tx.set(firestore.doc(ledgerPath), ledgerDoc);
        tx.set(firestore.doc(dailyPath || scorePath), scoreDoc);
        if (statsRef) tx.set(statsRef, applyScore(statsSnap.exists ? statsSnap.data() : null, score, bucketSizeFor(String(statsPath).split('/')[1])));
        if (lbRef) {
          const otherScores = {};
          otherSnaps.forEach((o) => {
            otherScores[o.gameId] = scoreOf(o.snap.exists ? o.snap.data() : null);
          });
          const entry = leaderboard.build(
            lbSnap.exists ? lbSnap.data() : null,
            otherScores,
            profileSnap && profileSnap.exists ? profileSnap.data() : null,
            claimSnap && claimSnap.exists ? claimSnap.data() : null,
          );
          tx.set(lbRef, entry);
          row = entry;
          if (profileRef && leaderboard.profileDoc) tx.set(profileRef, leaderboard.profileDoc(entry), { merge: true });
        }
        return 'added';
      });
      if (result === 'added' && row) await saveRow(firestore, scoreDoc.date, row);
      return result;
    },
  };
}

module.exports = { createFirestoreStore };
