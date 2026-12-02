// Firestore adapters for intake and decisions. Uses the function's own identity.
const admin = require('firebase-admin');

if (!admin.apps.length) admin.initializeApp();

function db() {
  return admin.firestore();
}

function createIntakeStore() {
  const firestore = db();
  return {
    async getCap(key, date) {
      const snap = await firestore.doc(`intake_caps/${key}_${date}`).get();
      return snap.exists ? Number(snap.data().count || 0) : 0;
    },
    async addCap(key, date, n) {
      await firestore.doc(`intake_caps/${key}_${date}`).set(
        { count: admin.firestore.FieldValue.increment(n), updated_at: new Date() },
        { merge: true }
      );
    },
    async isKnownWord(word) {
      return (await firestore.doc(`kagedaily/words/${word}`).get()).exists;
    },
    async isBanned(word) {
      return (await firestore.doc(`kagedaily/banned/${word}`).get()).exists;
    },
    async hasPendingReview(word, cats) {
      const snap = await firestore.collection('kagedaily/reviews')
        .where('word', '==', word).where('categories', '==', cats).limit(1).get();
      return !snap.empty;
    },
    async writeReviews(rows) {
      const batch = firestore.batch();
      rows.forEach((r) => {
        const ref = firestore.collection('kagedaily/reviews').doc();
        batch.set(ref, { ...r, category_to_add: '', plural: '', singular: '' });
      });
      await batch.commit();
    },
  };
}

function createDecisionStore() {
  const firestore = db();
  return {
    async getReview(id) {
      const snap = await firestore.doc(`kagedaily/reviews/${id}`).get();
      return snap.exists ? snap.data() : null;
    },
    async loadTree() {
      const snap = await firestore.collection('kagedaily/categories').get();
      return snap.docs.map((d) => d.data().path || ['', '', '']);
    },
    async getWords(forms) {
      const out = {};
      await Promise.all(forms.map(async (w) => {
        const snap = await firestore.doc(`kagedaily/words/${w}`).get();
        if (snap.exists) out[w] = { categories: snap.data().categories || '', type: snap.data().type || 'dictionary' };
      }));
      return out;
    },
    async getBanned(word) {
      return (await firestore.doc(`kagedaily/banned/${word}`).get()).exists;
    },
    async setWord(word, data) {
      await firestore.doc(`kagedaily/words/${word}`).set(
        { word, categories: data.categories, type: data.type, approved_at: new Date() },
        { merge: true }
      );
    },
    async setBanned(word) {
      await firestore.doc(`kagedaily/banned/${word}`).set({ word, banned_at: new Date() }, { merge: true });
    },
    async updateReview(id, data) {
      await firestore.doc(`kagedaily/reviews/${id}`).set(data, { merge: true });
    },
  };
}

module.exports = { createIntakeStore, createDecisionStore };
