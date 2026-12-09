// Firestore adapter for rate limits. Documents in rate_limits expire via expires_at (a TTL policy can clear them).
const admin = require('firebase-admin');

if (!admin.apps.length) admin.initializeApp();

function createRateLimitStore() {
  const firestore = admin.firestore();
  return {
    async hit(docId, limit, expiresAt) {
      const ref = firestore.doc(`rate_limits/${docId}`);
      return firestore.runTransaction(async (t) => {
        const snap = await t.get(ref);
        const count = snap.exists ? Number(snap.data().count || 0) : 0;
        if (count >= limit) return false;
        t.set(ref, { count: count + 1, expires_at: expiresAt }, { merge: true });
        return true;
      });
    },
  };
}

module.exports = { createRateLimitStore };
